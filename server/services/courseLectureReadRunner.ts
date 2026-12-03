/**
 * 课程讲座视频直读（隔离探针 probes/course-lecture-read 的调用层与编排）。
 *
 * 为什么不直接用现有调用层（均只读参考，不改动）：
 * - 模板学习 manhuaNativeDeepReadRunner（冻结契约）：Vertex gs:// + videoMetadata.fps，但非流式、30 分钟总时限、冻结 prompt/schema/温度梯度。
 * - 听音两跳 gemini-audio.geminiAudioJsonWithFallback：Vertex → EvoLink、429 退避 2s/5s/10s，但非流式、固定 timeoutMs、不收 thinkingConfig。
 * - Carbon 共用层 geminiCarbonCall：流式 + 心跳等待 + 证据，但媒体 part 不带 videoMetadata.fps。
 * 本文件只组合它们的已有口径：Vertex gs:// 直读 + videoMetadata.fps（同模板学习请求体，影片 part 在前、提示词在后），
 * 流式 SSE 与「有心跳就等」（复用 Carbon 层的流还原 / 正文读取 / 用量读取与心跳、总上限常量），
 * 限流 / 断流同通道退避重试 3 次（复用两跳 GEMINI_TWO_HOP_RATE_LIMIT_BACKOFF_MS），用尽再换下一通道（Vertex → EvoLink，
 * 同模板学习与听音两跳的媒体通道顺序；EvoLink 读签名 https 且忽略 fps，结果标 degraded）。
 *
 * 证据（硬规则）：每发 request / raw（上游流原文）在任何解析之前先只增写入 GCS；解码、拒收、parsed 另存对象；
 * 证据写不进 GCS 时不解析，把流原文移入探针目录的永久 spool；任何路径都不删除、不覆盖证据 JSON。
 */
import { createHash, randomUUID } from "node:crypto";
import {
  GEMINI_CARBON_HEARTBEAT_TIMEOUT_MS,
  GEMINI_CARBON_TEXT_TIMEOUT_MS,
  mergeGeminiCarbonStream,
  readGeminiCarbonText,
} from "./geminiCarbonCall";
import { estimateGeminiCarbonTokens, planGeminiCarbonCreate } from "./geminiCarbonTiming";
import { readGeminiUsage, addGeminiUsage, EMPTY_GEMINI_USAGE, type GeminiCarbonUsage } from "../../shared/geminiCarbon";
import { GEMINI_TWO_HOP_RATE_LIMIT_BACKOFF_MS, GEMINI_TRANSCRIPTION_TEMPERATURE } from "../gemini-audio";
import {
  COURSE_LECTURE_READ_MAX_OUTPUT_TOKENS,
  COURSE_LECTURE_READ_PROMPT_VERSION,
  COURSE_LECTURE_RESPONSE_SCHEMA,
  buildCourseLectureReadPrompt,
  buildCourseLectureRepairPrompt,
  courseLectureParsedObjectName,
  courseLectureRunPrefix,
  courseLectureSegmentKeyPrefix,
  courseLectureSourcePrefix,
  findCourseLectureSegmentGaps,
  normalizeCourseLectureStem,
  parseCourseLectureLessonRange,
  partitionCourseLectureForResume,
  planCourseLectureSegments,
  resolveCourseLectureReadModel,
  runCourseLectureWithConcurrency,
  selectCourseLectureSegments,
  summarizeCourseLectureProgress,
  validateCourseLectureSegmentResult,
  type CourseLectureItemCounts,
  type CourseLectureProgressRow,
  type CourseLectureReadConfig,
  type CourseLectureRoute,
  type CourseLectureSegment,
} from "../../shared/courseLectureRead";

/* ────────────────── 常量 ────────────────── */

/** 实弹口径：模板学习原生精读 Vertex location 为 global（NATIVE_DEEP_READ_VERTEX_LOCATION，冻结文件内常量，此处同值）。 */
export const COURSE_LECTURE_VERTEX_LOCATION_DEFAULT = "global";
/** 单段回包上限（同模板学习 NATIVE_RESPONSE_CAP_CHARS = 8MB）：超过显式失败，不截断。 */
export const COURSE_LECTURE_RESPONSE_CAP_BYTES = 8 * 1024 * 1024;
/** 创建期估算：Gemini 3 视频默认约 70 token/帧（kb/channels.md 0830 实测），音频约 32 token/秒。只用于定创建期等待，不参与计费。 */
const VIDEO_TOKENS_PER_FRAME = 70;
const AUDIO_TOKENS_PER_SEC = 32;
/** Retry-After 单次封顶 30 秒（同知识手册审校链口径）。 */
const RETRY_AFTER_CAP_MS = 30_000;

/* ────────────────── 类型 ────────────────── */

export type CourseLectureEvidenceRef = { objectName: string; bytes: number; sha256: string };

export type CourseLectureFetchResponse = {
  status: number;
  headers: { get(name: string): string | null };
  body: { getReader(): { read(): Promise<{ done: boolean; value?: Uint8Array }>; cancel?(reason?: unknown): Promise<void> } } | null;
  text(): Promise<string>;
};
export type CourseLectureFetch = (url: string, init: { method: "POST"; headers: Record<string, string>; body: string; signal: AbortSignal }) => Promise<CourseLectureFetchResponse>;

/** 流式原文暂存（真实实现写本机临时目录）：commit = 已入 GCS，可删；preserve = 移入永久 spool（证据，永不删）。 */
export type CourseLectureStreamSpool = {
  append(text: string): void;
  commit(): Promise<void>;
  preserve(reasonZh: string): Promise<void>;
};

export type CourseLectureCallDeps = {
  fetch: CourseLectureFetch;
  vertexAuthHeaders(): Promise<Record<string, string>>;
  vertexProjectId(): string;
  vertexLocation: string;
  evolinkBaseUrl: string;
  /** 只在 EvoLink 通道请求时读取；未配置返回空串（该通道判未配置并跳过）。 */
  evolinkApiKey(): string;
  vertexConfigured(): boolean;
  signGsUri(gsUri: string, expiresSeconds: number): string;
  sleep(ms: number, signal?: AbortSignal): Promise<void>;
  now(): number;
  openSpool?(tag: string): CourseLectureStreamSpool;
};

export type CourseLectureRunnerDeps = {
  env: Record<string, string | undefined>;
  bucket: string;
  listObjectNames(prefix: string): Promise<string[]>;
  statObject(objectName: string): Promise<{ generation: string; byteLength?: number; crc32c?: string; etag?: string }>;
  objectExists(objectName: string): Promise<boolean>;
  /** 只增写入（同名已存在必须抛错）；返回对象名、字节数、SHA-256。 */
  saveEvidence(objectName: string, value: unknown): Promise<CourseLectureEvidenceRef>;
  readJson(objectName: string): Promise<unknown>;
  /** 进度可覆盖写（不是模型证据）。 */
  writeProgress(objectName: string, value: unknown): Promise<void>;
  /** 本机 live.json（工作流跟踪读取）。 */
  writeLive?(stage: string, summary: Record<string, unknown>): Promise<void>;
  call: CourseLectureCallDeps;
  log(line: string): void;
};

/* ────────────────── 请求体 ────────────────── */

export function buildCourseLectureRequestBody(input: {
  fileUri: string; fps: number; prompt: string; temperature: number; thinkingLevel: "LOW" | "MEDIUM" | "HIGH";
}): Record<string, unknown> {
  return {
    contents: [{
      role: "user",
      parts: [
        // 定稿口径（同模板学习）：影片 part 在前，提示词 part 在后；视频自带音轨，fileData 引用即一并读入。
        { fileData: { fileUri: input.fileUri, mimeType: "video/mp4" }, videoMetadata: { fps: input.fps } },
        { text: input.prompt },
      ],
    }],
    generationConfig: {
      temperature: input.temperature,
      maxOutputTokens: COURSE_LECTURE_READ_MAX_OUTPUT_TOKENS,
      candidateCount: 1,
      audioTimestamp: true,
      responseMimeType: "application/json",
      responseSchema: COURSE_LECTURE_RESPONSE_SCHEMA,
      // includeThoughts：思考摘要随流返回，既是心跳也是证据（同 Carbon 层）。
      thinkingConfig: { thinkingLevel: input.thinkingLevel, includeThoughts: true },
    },
  };
}

/** 证据里的请求摘要：媒体只记 gs://，不记签名 URL。 */
function requestEvidence(body: Record<string, unknown>, gsUri: string) {
  const clone = JSON.parse(JSON.stringify(body)) as { contents: Array<{ parts: Array<Record<string, unknown>> }> };
  for (const part of clone.contents[0]!.parts) {
    const fileData = part.fileData as { fileUri?: string } | undefined;
    if (fileData) fileData.fileUri = gsUri;
  }
  return clone;
}

export function estimateCourseLectureInputTokens(prompt: string, fps: number, maxSegmentSec: number): number {
  return estimateGeminiCarbonTokens(prompt) + Math.ceil(maxSegmentSec * (fps * VIDEO_TOKENS_PER_FRAME + AUDIO_TOKENS_PER_SEC));
}

/* ────────────────── 流式单发 ────────────────── */

class StreamStall extends Error {
  constructor(readonly phase: "create" | "heartbeat" | "ceiling" | "cap", readonly partial: string) { super(phase); this.name = "StreamStall"; }
}
class StreamBroken extends Error {
  constructor(readonly gotData: boolean, readonly causeMessage: string, readonly partial: string) { super(causeMessage); this.name = "StreamBroken"; }
}

async function streamOnce(
  deps: CourseLectureCallDeps,
  target: { url: string; headers: Record<string, string>; body: unknown },
  limits: { createMs: number; heartbeatMs: number; ceilingMs: number; signal?: AbortSignal },
  spool: CourseLectureStreamSpool | undefined,
): Promise<{ status: number; rawText: string; segments: number; firstDataMs: number | null; retryAfterMs?: number }> {
  const controller = new AbortController();
  let stall: StreamStall["phase"] | undefined;
  let gotData = false;
  let rawText = "";
  let bytes = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const arm = (ms: number, phase: "create" | "heartbeat") => {
    clearTimeout(timer);
    timer = setTimeout(() => { stall = phase; controller.abort(); }, ms);
  };
  const ceiling = setTimeout(() => { stall = "ceiling"; controller.abort(); }, limits.ceilingMs);
  const onOuterAbort = () => controller.abort(limits.signal?.reason);
  if (limits.signal?.aborted) onOuterAbort();
  limits.signal?.addEventListener("abort", onOuterAbort, { once: true });
  const started = deps.now();
  try {
    arm(limits.createMs, "create");
    const response = await deps.fetch(target.url, {
      method: "POST",
      headers: { ...target.headers, "Content-Type": "application/json", Accept: "text/event-stream" },
      body: JSON.stringify(target.body),
      signal: controller.signal,
    });
    const retryAfter = Number(response.headers.get("retry-after"));
    const retryAfterMs = Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(RETRY_AFTER_CAP_MS, retryAfter * 1000) : undefined;
    let segments = 0;
    let firstDataMs: number | null = null;
    const reader = response.body?.getReader();
    const decoder = new TextDecoder();
    if (reader) {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value?.length) continue;
        if (firstDataMs === null) firstDataMs = deps.now() - started;
        gotData = true;
        segments += 1;
        bytes += value.length;
        const chunk = decoder.decode(value, { stream: true });
        rawText += chunk;
        spool?.append(chunk);
        if (bytes > COURSE_LECTURE_RESPONSE_CAP_BYTES) { stall = "cap"; controller.abort(); await reader.cancel?.().catch(() => {}); throw new Error("cap"); }
        arm(limits.heartbeatMs, "heartbeat");
      }
      const tail = decoder.decode();
      rawText += tail;
      if (tail) spool?.append(tail);
    } else {
      rawText = await response.text();
      if (rawText) { gotData = true; segments = 1; firstDataMs = deps.now() - started; spool?.append(rawText); }
    }
    return { status: response.status, rawText, segments, firstDataMs, retryAfterMs };
  } catch (error) {
    if (limits.signal?.aborted) throw new StreamBroken(gotData, `已中止：${String((limits.signal.reason as Error)?.message || limits.signal.reason || "")}`.slice(0, 160), rawText);
    if (stall) throw new StreamStall(stall, rawText);
    throw new StreamBroken(gotData, String((error as Error)?.message || error).slice(0, 160), rawText);
  } finally {
    clearTimeout(timer);
    clearTimeout(ceiling);
    limits.signal?.removeEventListener("abort", onOuterAbort);
  }
}

/* ────────────────── 单段：通道顺序 + 重试 + 证据 ────────────────── */

export type CourseLectureSegmentTask = {
  segment: CourseLectureSegment;
  fps: number;
  gsUri: string;
  keyPrefix: string;
  source: { generation: string; byteLength?: number; crc32c?: string; etag?: string; digest: string };
};

export type CourseLectureReadSettings = {
  model: string;
  modelSource: string;
  routes: readonly CourseLectureRoute[];
  thinkingLevel: "LOW" | "MEDIUM" | "HIGH";
  temperature: number;
  maxSegmentSec: number;
  backoffMs: readonly number[];
  heartbeatMs: number;
  ceilingMs: number;
};

export type CourseLectureParsedRecord = {
  schema: "course-lecture-read/parsed@v1";
  course: string;
  stem: string;
  lessonLabel: string;
  segment: number;
  source: { gsUri: string } & CourseLectureSegmentTask["source"];
  model: string;
  modelSource: string;
  route: CourseLectureRoute;
  fps: number;
  fpsHonored: boolean;
  degraded?: string;
  promptVersion: string;
  promptSha256: string;
  thinkingLevel: string;
  temperature: number;
  usage: GeminiCarbonUsage;
  /** 本段全部发（含失败、重试、修复）的用量合计。 */
  totalUsage: GeminiCarbonUsage;
  modalityTokens: Record<string, number>;
  finishReason?: string;
  elapsedMs: number;
  attemptId: string;
  rawEvidence: CourseLectureEvidenceRef;
  counts: CourseLectureItemCounts;
  failuresZh: string[];
  result: unknown;
};

export class CourseLectureSegmentFailed extends Error {
  constructor(readonly reasonZh: string, readonly failuresZh: string[], readonly totalUsage: GeminiCarbonUsage, readonly terminal = false) {
    super(reasonZh);
    this.name = "CourseLectureSegmentFailed";
  }
}

function sha256Hex(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

function readModalityTokens(payload: unknown): Record<string, number> {
  const details = (payload as { usageMetadata?: { promptTokensDetails?: Array<{ modality?: unknown; tokenCount?: unknown }> } } | null)?.usageMetadata?.promptTokensDetails;
  const out: Record<string, number> = {};
  if (!Array.isArray(details)) return out;
  for (const row of details) {
    const key = String(row?.modality ?? "").toUpperCase();
    if (key) out[key] = (out[key] ?? 0) + (Number(row?.tokenCount) || 0);
  }
  return out;
}

function isRateLimited(status: number, payload: unknown): boolean {
  if (status === 429) return true;
  const error = (payload as { error?: { status?: unknown; code?: unknown } } | null)?.error;
  return String(error?.status || "").toUpperCase() === "RESOURCE_EXHAUSTED" || Number(error?.code) === 429;
}

function routeConfigured(route: CourseLectureRoute, deps: CourseLectureCallDeps): boolean {
  return route === "vertex" ? deps.vertexConfigured() : Boolean(deps.evolinkApiKey());
}

/**
 * 读一个分片：按 routes 顺序逐通道。
 * - 限流（429 / RESOURCE_EXHAUSTED）、5xx、创建失败、心跳中断、中途断流：同通道按 backoffMs 退避重试（缺省 3 次），用尽换下一通道。
 * - 其余 4xx、上游错误包、MAX_TOKENS、空回、没有读到音轨：直接换下一通道。
 * - 写坏（JSON 解析 / 校验不过）：同通道带拒因修复重写一次，仍不过换下一通道。
 * - 安全拦截：终止本段（不换通道绕审核）。
 * 证据顺序：request → raw（流原文，解析之前）→ decoded → rejected / parsed.json。
 */
export async function readCourseLectureSegment(
  task: CourseLectureSegmentTask,
  settings: CourseLectureReadSettings,
  deps: Pick<CourseLectureRunnerDeps, "saveEvidence" | "call" | "log" | "bucket">,
  signal?: AbortSignal,
): Promise<{ record: CourseLectureParsedRecord; parsedRef: CourseLectureEvidenceRef }> {
  const call = deps.call;
  const attemptId = `${new Date(call.now()).toISOString().replace(/[-:]/g, "").replace(/\..*$/, "")}-${randomUUID().slice(0, 8)}`;
  const attemptPrefix = `${task.keyPrefix}/attempts/${attemptId}`;
  let seq = 0;
  const save = async (name: string, value: unknown) => {
    seq += 1;
    const ref = await deps.saveEvidence(`${attemptPrefix}/${String(seq).padStart(3, "0")}-${name}.json`, value);
    deps.log(`[evidence] gs://${deps.bucket}/${ref.objectName} bytes=${ref.bytes} sha256=${ref.sha256}`);
    return ref;
  };
  const basePrompt = buildCourseLectureReadPrompt({
    course: task.segment.course, lessonLabel: task.segment.lessonLabel, segment: task.segment.segment, maxSegmentSec: settings.maxSegmentSec,
  });
  const promptSha256 = sha256Hex(basePrompt);
  const createPlan = planGeminiCarbonCreate({
    inputTokens: estimateCourseLectureInputTokens(basePrompt, task.fps, settings.maxSegmentSec), successFirstDataMs: [], recentCreateFailed: [],
  });
  const failures: string[] = [];
  let totalUsage: GeminiCarbonUsage = { ...EMPTY_GEMINI_USAGE };
  const started = call.now();
  const label = `${task.segment.stem}@fps${task.fps}`;

  for (let routeIndex = 0; routeIndex < settings.routes.length; routeIndex += 1) {
    const route = settings.routes[routeIndex]!;
    if (!routeConfigured(route, call)) {
      failures.push(`${route}（未配置，跳过）`);
      await save(`${route}-skipped`, { route, reasonZh: "未配置" });
      continue;
    }
    let transientRetries = 0;
    let repairReason: string | undefined;
    let repairUsed = false;
    for (let shot = 1; ; shot += 1) {
      signal?.throwIfAborted();
      const prompt = repairReason ? buildCourseLectureRepairPrompt(basePrompt, repairReason) : basePrompt;
      const fileUri = route === "vertex" ? task.gsUri : call.signGsUri(task.gsUri, 3600);
      const body = buildCourseLectureRequestBody({ fileUri, fps: task.fps, prompt, temperature: settings.temperature, thinkingLevel: settings.thinkingLevel });
      const tag = `${route}-shot${shot}${repairReason ? "-repair" : ""}`;
      await save(`${tag}-request`, {
        route, model: settings.model, modelSource: settings.modelSource, fps: task.fps, fpsHonored: route === "vertex",
        promptVersion: COURSE_LECTURE_READ_PROMPT_VERSION, promptSha256: sha256Hex(prompt), repairOf: repairReason ?? null,
        source: { gsUri: task.gsUri, ...task.source }, body: requestEvidence(body, task.gsUri),
        limits: { createMs: createPlan.createTimeoutMs, createBasis: createPlan.basis, heartbeatMs: settings.heartbeatMs, ceilingMs: settings.ceilingMs },
      });
      const target = route === "vertex"
        ? {
          url: `${call.vertexLocation === "global" ? "https://aiplatform.googleapis.com" : `https://${call.vertexLocation}-aiplatform.googleapis.com`}`
            + `/v1/projects/${encodeURIComponent(call.vertexProjectId())}/locations/${encodeURIComponent(call.vertexLocation)}`
            + `/publishers/google/models/${encodeURIComponent(settings.model)}:streamGenerateContent?alt=sse`,
          headers: await call.vertexAuthHeaders(),
          body,
        }
        : {
          url: `${call.evolinkBaseUrl}/v1beta/models/${encodeURIComponent(settings.model)}:streamGenerateContent?alt=sse`,
          headers: { Authorization: `Bearer ${call.evolinkApiKey()}` },
          body,
        };
      const spool = call.openSpool?.(`${task.segment.stem}-fps${task.fps}-${attemptId}-${tag}`);
      const shotStarted = call.now();
      let outcome: Awaited<ReturnType<typeof streamOnce>>;
      try {
        outcome = await streamOnce(call, target, { createMs: createPlan.createTimeoutMs, heartbeatMs: settings.heartbeatMs, ceilingMs: settings.ceilingMs, signal }, spool);
      } catch (error) {
        const stall = error instanceof StreamStall ? error : undefined;
        const broken = error instanceof StreamBroken ? error : undefined;
        const partial = stall?.partial ?? broken?.partial ?? "";
        const reason = stall?.phase === "create" ? `创建失败：${Math.round(createPlan.createTimeoutMs / 1000)} 秒内没有任何回应`
          : stall?.phase === "heartbeat" ? `心跳中断：连续 ${Math.round(settings.heartbeatMs / 1000)} 秒没有数据`
          : stall?.phase === "ceiling" ? `触及总上限（${Math.round(settings.ceilingMs / 60_000)} 分钟）`
          : stall?.phase === "cap" ? `回包超过 ${COURSE_LECTURE_RESPONSE_CAP_BYTES} 字节上限`
          : `${broken?.gotData ? "中途断流" : "创建失败"}：${broken?.causeMessage ?? String((error as Error)?.message || error).slice(0, 160)}`;
        // 已收到的部分流也是付费产出：先落证据（含 partial 原文），落不下就移入永久 spool。
        try {
          await save(`${tag}-error`, { route, model: settings.model, reasonZh: reason, elapsedMs: call.now() - shotStarted, partialRawStream: partial, partialBytes: Buffer.byteLength(partial) });
          await spool?.commit();
        } catch (saveError) {
          await spool?.preserve(`错误证据写入失败：${String((saveError as Error)?.message || saveError).slice(0, 160)}`);
          throw new CourseLectureSegmentFailed(`证据写入失败，已停止本段（流原文已移入永久 spool）`, [...failures, `${route}（${reason}）`], totalUsage, true);
        }
        if (signal?.aborted) throw new CourseLectureSegmentFailed("已中止", [...failures, `${route}（已中止）`], totalUsage, true);
        if (stall?.phase === "cap" || stall?.phase === "ceiling") { failures.push(`${route}（${reason}）`); break; }
        if (transientRetries < settings.backoffMs.length) {
          const wait = settings.backoffMs[transientRetries]!;
          transientRetries += 1;
          deps.log(`[courseLectureRead] ${label} ${route} ${reason}，${wait}ms 后同通道重试（${transientRetries}/${settings.backoffMs.length}）`);
          await call.sleep(wait, signal);
          continue;
        }
        failures.push(`${route}（${reason}，同通道已重试 ${settings.backoffMs.length} 次）`);
        break;
      }
      // ── 证据：流原文先落 GCS，之后才解析 ──
      let rawRef: CourseLectureEvidenceRef;
      try {
        rawRef = await save(`${tag}-raw`, {
          route, model: settings.model, fps: task.fps, status: outcome.status, elapsedMs: call.now() - shotStarted,
          firstDataMs: outcome.firstDataMs, streamSegments: outcome.segments, rawBytes: Buffer.byteLength(outcome.rawText), rawStream: outcome.rawText,
        });
        await spool?.commit();
      } catch (saveError) {
        await spool?.preserve(`raw 证据写入失败：${String((saveError as Error)?.message || saveError).slice(0, 160)}`);
        throw new CourseLectureSegmentFailed("raw 证据写入失败，未解析（流原文已移入永久 spool）", failures, totalUsage, true);
      }
      const payload = mergeGeminiCarbonStream(outcome.rawText);
      const usage = readGeminiUsage(payload);
      totalUsage = addGeminiUsage(totalUsage, usage);
      const modalityTokens = readModalityTokens(payload);
      const finishReason = String((payload as { candidates?: Array<{ finishReason?: unknown }> } | null)?.candidates?.[0]?.finishReason ?? "") || undefined;
      const reject = async (reasonZh: string, extra: Record<string, unknown> = {}) => {
        await save(`${tag}-rejected`, { route, model: settings.model, reasonZh, status: outcome.status, finishReason, usage, modalityTokens, ...extra });
      };
      if (isRateLimited(outcome.status, payload) || (outcome.status >= 500 && outcome.status <= 599)) {
        const reasonZh = isRateLimited(outcome.status, payload) ? `限流（HTTP ${outcome.status}）` : `HTTP ${outcome.status}`;
        await reject(reasonZh);
        if (transientRetries < settings.backoffMs.length) {
          const wait = Math.max(settings.backoffMs[transientRetries]!, outcome.retryAfterMs ?? 0);
          transientRetries += 1;
          deps.log(`[courseLectureRead] ${label} ${route} ${reasonZh}，${wait}ms 后同通道重试（${transientRetries}/${settings.backoffMs.length}）`);
          await call.sleep(wait, signal);
          continue;
        }
        failures.push(`${route}（${reasonZh}，同通道已重试 ${settings.backoffMs.length} 次）`);
        break;
      }
      if (outcome.status < 200 || outcome.status >= 300) { await reject(`HTTP ${outcome.status}`); failures.push(`${route}（HTTP ${outcome.status}）`); break; }
      if (payload === null) { await reject("回包不是 JSON / SSE"); failures.push(`${route}（回包不是 JSON）`); break; }
      const providerError = (payload as { error?: { message?: unknown } }).error;
      if (providerError && !(payload as { candidates?: unknown[] }).candidates?.length) {
        const reasonZh = `上游错误包：${String(providerError.message || "").slice(0, 160)}`;
        await reject(reasonZh); failures.push(`${route}（${reasonZh}）`); break;
      }
      const blockReason = (payload as { promptFeedback?: { blockReason?: unknown } }).promptFeedback?.blockReason;
      if ((finishReason && /SAFETY|PROHIBITED|BLOCKLIST|RECITATION|SPII/.test(finishReason)) || blockReason) {
        const reasonZh = `被拦截（${String(finishReason || blockReason)}）`;
        await reject(reasonZh);
        throw new CourseLectureSegmentFailed(`${reasonZh}，不换通道绕审核`, [...failures, `${route}（${reasonZh}）`], totalUsage, true);
      }
      const text = readGeminiCarbonText(payload);
      if (finishReason === "MAX_TOKENS") { const r = text ? "输出达上限被截断（MAX_TOKENS）" : "思考用完输出上限、正文为空（MAX_TOKENS）"; await reject(r); failures.push(`${route}（${r}）`); break; }
      if (!text) { await reject("空回"); failures.push(`${route}（空回）`); break; }
      // 硬门禁（kb/channels.md）：有音轨时 AUDIO token 必须 > 0；回执带了模态明细却没有音频 = 没听到声音，判废。
      if (Object.keys(modalityTokens).length && !(modalityTokens.AUDIO > 0)) {
        await reject("回执显示没有读到音轨（AUDIO token = 0）"); failures.push(`${route}（没有读到音轨）`); break;
      }
      let decoded: unknown;
      try {
        decoded = JSON.parse(text.replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/i, "").trim());
      } catch (error) {
        const reasonZh = `JSON 解析失败：${String((error as Error)?.message || error).slice(0, 200)}`;
        await reject(reasonZh, { textBytes: Buffer.byteLength(text), textHead: text.slice(0, 400), textTail: text.slice(-400) });
        if (!repairUsed) { repairUsed = true; repairReason = reasonZh; continue; }
        failures.push(`${route}·修复（${reasonZh}）`); break;
      }
      await save(`${tag}-decoded`, { route, model: settings.model, finishReason, usage, modalityTokens, decoded });
      let validated: ReturnType<typeof validateCourseLectureSegmentResult>;
      try {
        validated = validateCourseLectureSegmentResult(decoded, { maxSegmentSec: settings.maxSegmentSec });
      } catch (error) {
        const reasonZh = String((error as Error)?.message || error).slice(0, 1200);
        await reject(reasonZh);
        if (!repairUsed) { repairUsed = true; repairReason = reasonZh; deps.log(`[courseLectureRead] ${label} ${route} 写坏，同通道带拒因修复一次`); continue; }
        failures.push(`${route}·修复（写坏）`); break;
      }
      const degraded = route === "vertex" ? undefined : "evolink_ignores_fps";
      const record: CourseLectureParsedRecord = {
        schema: "course-lecture-read/parsed@v1",
        course: task.segment.course, stem: task.segment.stem, lessonLabel: task.segment.lessonLabel, segment: task.segment.segment,
        source: { gsUri: task.gsUri, ...task.source },
        model: settings.model, modelSource: settings.modelSource, route, fps: task.fps, fpsHonored: route === "vertex",
        ...(degraded ? { degraded } : {}),
        promptVersion: COURSE_LECTURE_READ_PROMPT_VERSION, promptSha256, thinkingLevel: settings.thinkingLevel, temperature: settings.temperature,
        usage, totalUsage, modalityTokens, finishReason, elapsedMs: call.now() - started, attemptId, rawEvidence: rawRef,
        counts: validated.counts, failuresZh: failures, result: validated.value,
      };
      const parsedName = courseLectureParsedObjectName(task.keyPrefix);
      const parsedRef = await deps.saveEvidence(parsedName, record);
      deps.log(`[evidence] gs://${deps.bucket}/${parsedRef.objectName} bytes=${parsedRef.bytes} sha256=${parsedRef.sha256}`);
      return { record, parsedRef };
    }
  }
  await save("exhausted", { failuresZh: failures, totalUsage, elapsedMs: call.now() - started });
  throw new CourseLectureSegmentFailed(`全部通道失败：${failures.join("；")}`, failures, totalUsage);
}

/* ────────────────── 编排：列举 → 筛选 → 续跑分拣 → 并发读 → 进度 ────────────────── */

export type CourseLectureTrialRow = {
  stem: string; fps: number; status: "read" | "skipped(已有结果)" | "failed"; route?: string; degraded?: string; model?: string;
  inputTokens?: number; outputTokens?: number; thoughtsTokens?: number; totalTokens?: number; modalityTokens?: Record<string, number>;
  elapsedMs?: number; counts?: CourseLectureItemCounts; parsedObject?: string; reasonZh?: string;
};

export type CourseLectureRunOutcome = {
  runId: string;
  model: string;
  modelSource: string;
  progressObject: string;
  totals: ReturnType<typeof summarizeCourseLectureProgress>["totals"];
  failures: ReturnType<typeof summarizeCourseLectureProgress>["failures"];
  trial?: CourseLectureTrialRow[];
};

export function resolveCourseLectureSettings(config: CourseLectureReadConfig, env: Record<string, string | undefined>, warn?: (m: string) => void): CourseLectureReadSettings {
  const { model, source } = resolveCourseLectureReadModel({ model: config.model, modelDomain: config.modelDomain }, env, warn);
  return {
    model, modelSource: source, routes: config.routes, thinkingLevel: config.thinkingLevel,
    temperature: config.temperature ?? GEMINI_TRANSCRIPTION_TEMPERATURE,
    maxSegmentSec: config.maxSegmentSec,
    backoffMs: config.backoffMs ?? GEMINI_TWO_HOP_RATE_LIMIT_BACKOFF_MS,
    heartbeatMs: config.heartbeatMs ?? GEMINI_CARBON_HEARTBEAT_TIMEOUT_MS,
    ceilingMs: GEMINI_CARBON_TEXT_TIMEOUT_MS,
  };
}

/** 列举并解析分片；prepare 与 run 共用。 */
export async function planCourseLectureTasks(
  config: CourseLectureReadConfig,
  settings: CourseLectureReadSettings,
  deps: Pick<CourseLectureRunnerDeps, "listObjectNames" | "statObject" | "objectExists" | "bucket" | "log">,
): Promise<{ tasks: CourseLectureSegmentTask[]; skipped: CourseLectureSegmentTask[]; toRead: CourseLectureSegmentTask[]; listed: number; ignored: string[]; gaps: string[] }> {
  const prefix = courseLectureSourcePrefix(config.course);
  const names = await deps.listObjectNames(prefix);
  const { segments, ignored, } = planCourseLectureSegments(config.course, names);
  const gaps = findCourseLectureSegmentGaps(segments);
  deps.log(`[courseLectureRead] 列举 ${names.length} 个对象：分片 ${segments.length}，非分片 ${ignored.length}，缺段 ${gaps.length}`);
  for (const name of ignored) deps.log(`[courseLectureRead] 非分片对象（不读）：${name}`);
  for (const gap of gaps) deps.log(`[courseLectureRead] 缺段：${gap}`);
  let picked: CourseLectureSegment[];
  let fpsList: number[];
  if (config.mode === "trial") {
    picked = selectCourseLectureSegments(segments, { stems: [normalizeCourseLectureStem(config.segment!)] });
    fpsList = config.compareFps !== undefined ? [config.fps, config.compareFps] : [config.fps];
  } else {
    picked = selectCourseLectureSegments(segments, {
      lessons: config.lessons !== undefined ? parseCourseLectureLessonRange(config.lessons) : undefined,
      stems: config.segments,
    });
    fpsList = [config.fps];
  }
  if (!picked.length) throw new Error("没有符合条件的分片");
  const tasks = await runCourseLectureWithConcurrency(picked, 5, async (segment) => {
    const stat = await deps.statObject(segment.objectName);
    const source = {
      generation: stat.generation,
      ...(stat.byteLength !== undefined ? { byteLength: stat.byteLength } : {}),
      ...(stat.crc32c ? { crc32c: stat.crc32c } : {}),
      ...(stat.etag ? { etag: stat.etag } : {}),
    };
    const digest = sha256Hex(JSON.stringify({ bucket: deps.bucket, objectName: segment.objectName, ...source }));
    return fpsList.map((fps): CourseLectureSegmentTask => ({
      segment, fps, gsUri: `gs://${deps.bucket}/${segment.objectName}`,
      keyPrefix: courseLectureSegmentKeyPrefix({ course: config.course, stem: segment.stem, generation: stat.generation, model: settings.model, fps }),
      source: { ...source, digest },
    }));
  });
  const flat: CourseLectureSegmentTask[] = [];
  for (const settled of tasks) {
    if (settled.status === "rejected") throw settled.reason;
    flat.push(...settled.value);
  }
  const existing = new Set<string>();
  const checks = await runCourseLectureWithConcurrency(flat, 5, async (task) => {
    const name = courseLectureParsedObjectName(task.keyPrefix);
    if (await deps.objectExists(name)) existing.add(name);
  });
  for (const settled of checks) if (settled.status === "rejected") throw settled.reason;
  const { toRead, skipped } = partitionCourseLectureForResume(flat, existing);
  return { tasks: flat, toRead, skipped, listed: names.length, ignored, gaps };
}

export async function runCourseLectureRead(
  config: CourseLectureReadConfig,
  options: { runId: string; deps: CourseLectureRunnerDeps; signal?: AbortSignal; prepareOnly?: boolean },
): Promise<CourseLectureRunOutcome> {
  const { deps, runId, signal } = options;
  const settings = resolveCourseLectureSettings(config, deps.env, (m) => deps.log(m));
  const runPrefix = courseLectureRunPrefix(config.course, runId);
  const progressObject = `${runPrefix}/progress.json`;
  deps.log(`[courseLectureRead] run=${runId} mode=${options.prepareOnly ? "prepare" : config.mode} model=${settings.model}(${settings.modelSource}) fps=${config.fps}${config.compareFps !== undefined ? `/${config.compareFps}` : ""} 并发=${config.concurrency} 通道=${settings.routes.join("→")} 思考=${settings.thinkingLevel} 温度=${settings.temperature}`);
  await deps.writeLive?.("planning", { runId });
  const plan = await planCourseLectureTasks(config, settings, deps);
  const rows = new Map<CourseLectureSegmentTask, CourseLectureProgressRow>();
  for (const task of plan.tasks) {
    rows.set(task, { stem: task.segment.stem, lessonLabel: task.segment.lessonLabel, fps: task.fps, status: plan.skipped.includes(task) ? "skipped" : "pending" });
  }
  const startedAt = new Date(deps.call.now()).toISOString();
  const usageTotal = { value: { ...EMPTY_GEMINI_USAGE } as GeminiCarbonUsage };
  let progressChain: Promise<void> = Promise.resolve();
  const snapshot = (stage: string) => {
    const summary = summarizeCourseLectureProgress(Array.from(rows.values()));
    return {
      schema: "course-lecture-read/progress@v1", runId, course: config.course, mode: options.prepareOnly ? "prepare" : config.mode, stage,
      model: settings.model, modelSource: settings.modelSource, fps: config.fps, compareFps: config.compareFps ?? null, routes: settings.routes,
      concurrency: config.concurrency, promptVersion: COURSE_LECTURE_READ_PROMPT_VERSION,
      startedAt, updatedAt: new Date(deps.call.now()).toISOString(),
      listed: plan.listed, ignoredObjects: plan.ignored, gaps: plan.gaps,
      totals: summary.totals, lessons: summary.lessons, failures: summary.failures, degraded: summary.degraded,
      usage: usageTotal.value,
      segments: Array.from(rows.values()),
    };
  };
  const pushProgress = (stage: string) => {
    const value = snapshot(stage);
    progressChain = progressChain.then(async () => {
      try { await deps.writeProgress(progressObject, value); } catch (error) { deps.log(`[courseLectureRead] 进度写入失败（不影响读片）：${String((error as Error)?.message || error).slice(0, 160)}`); }
      try { await deps.writeLive?.(stage, { runId, progressObject: `gs://${deps.bucket}/${progressObject}`, ...value.totals }); } catch { /* live.json 失败不影响读片 */ }
    });
    return progressChain;
  };
  deps.log(`[courseLectureRead] 待读 ${plan.toRead.length}，已有结果跳过 ${plan.skipped.length}`);
  if (options.prepareOnly) {
    const planRef = await deps.saveEvidence(`${runPrefix}/plan.json`, {
      ...snapshot("prepared"),
      tasks: plan.tasks.map((t) => ({ stem: t.segment.stem, fps: t.fps, gsUri: t.gsUri, keyPrefix: t.keyPrefix, source: t.source, skip: plan.skipped.includes(t) })),
    });
    deps.log(`[evidence] gs://${deps.bucket}/${planRef.objectName} bytes=${planRef.bytes} sha256=${planRef.sha256}`);
    await pushProgress("prepared");
    await progressChain;
    const summary = summarizeCourseLectureProgress(Array.from(rows.values()));
    return { runId, model: settings.model, modelSource: settings.modelSource, progressObject, totals: summary.totals, failures: summary.failures };
  }
  await pushProgress("running");
  const parsedByTask = new Map<CourseLectureSegmentTask, { record: CourseLectureParsedRecord; objectName: string }>();
  const failedReason = new Map<CourseLectureSegmentTask, string>();
  await runCourseLectureWithConcurrency(plan.toRead, config.concurrency, async (task) => {
    if (signal?.aborted) return;
    const row = rows.get(task)!;
    row.status = "running";
    void pushProgress("running");
    try {
      const { record, parsedRef } = await readCourseLectureSegment(task, settings, deps, signal);
      usageTotal.value = addGeminiUsage(usageTotal.value, record.totalUsage);
      parsedByTask.set(task, { record, objectName: parsedRef.objectName });
      row.status = "done";
      row.route = record.route;
      if (record.degraded) row.degraded = record.degraded;
      deps.log(`[courseLectureRead] 完成 ${task.segment.stem}@fps${task.fps} ${record.route} in=${record.usage.inputTokens} out=${record.usage.outputTokens} thoughts=${record.usage.thoughtsTokens} 条数=${JSON.stringify(record.counts)}`);
    } catch (error) {
      const reasonZh = error instanceof CourseLectureSegmentFailed ? error.reasonZh : String((error as Error)?.message || error).slice(0, 300);
      if (error instanceof CourseLectureSegmentFailed) usageTotal.value = addGeminiUsage(usageTotal.value, error.totalUsage);
      row.status = signal?.aborted ? "pending" : "failed";
      row.reasonZh = reasonZh;
      failedReason.set(task, reasonZh);
      deps.log(`[courseLectureRead] 失败 ${task.segment.stem}@fps${task.fps}：${reasonZh.slice(0, 300)}`);
    }
    await pushProgress("running");
  });
  const summary = summarizeCourseLectureProgress(Array.from(rows.values()));
  const finalStage = signal?.aborted ? "stopped" : summary.totals.failed ? "finished_with_failures" : "finished";
  await pushProgress(finalStage);
  await progressChain;
  let trial: CourseLectureTrialRow[] | undefined;
  if (config.mode === "trial") {
    trial = [];
    for (const task of plan.tasks) {
      const fresh = parsedByTask.get(task);
      let record: CourseLectureParsedRecord | undefined = fresh?.record;
      let status: CourseLectureTrialRow["status"] = fresh ? "read" : "failed";
      const parsedObject = courseLectureParsedObjectName(task.keyPrefix);
      if (!record && plan.skipped.includes(task)) {
        record = (await deps.readJson(parsedObject)) as CourseLectureParsedRecord;
        status = "skipped(已有结果)";
      }
      trial.push(record ? {
        stem: task.segment.stem, fps: task.fps, status, route: record.route, degraded: record.degraded, model: record.model,
        inputTokens: record.usage.inputTokens, outputTokens: record.usage.outputTokens, thoughtsTokens: record.usage.thoughtsTokens, totalTokens: record.usage.totalTokens,
        modalityTokens: record.modalityTokens, elapsedMs: record.elapsedMs, counts: record.counts, parsedObject: `gs://${deps.bucket}/${parsedObject}`,
      } : { stem: task.segment.stem, fps: task.fps, status, reasonZh: failedReason.get(task) ?? "未完成" });
    }
    for (const line of formatCourseLectureTrialTable(trial)) deps.log(line);
    const ref = await deps.saveEvidence(`${runPrefix}/trial-summary.json`, { runId, model: settings.model, rows: trial });
    deps.log(`[evidence] gs://${deps.bucket}/${ref.objectName} bytes=${ref.bytes} sha256=${ref.sha256}`);
  }
  return { runId, model: settings.model, modelSource: settings.modelSource, progressObject, totals: summary.totals, failures: summary.failures, ...(trial ? { trial } : {}) };
}

/** trial A/B 并排表（只含计数与用量，不含正文）。 */
export function formatCourseLectureTrialTable(rows: readonly CourseLectureTrialRow[]): string[] {
  const header = ["fps", "状态", "通道", "输入", "其中视频", "其中音频", "其中文字", "输出", "思考", "合计", "耗时s", "逐字稿", "板书", "命盘", "规则", "实例", "存疑"];
  const lines = rows.map((r) => [
    String(r.fps), r.status, `${r.route ?? "-"}${r.degraded ? "(降级)" : ""}`,
    String(r.inputTokens ?? "-"), String(r.modalityTokens?.VIDEO ?? "-"), String(r.modalityTokens?.AUDIO ?? "-"), String(r.modalityTokens?.TEXT ?? "-"),
    String(r.outputTokens ?? "-"), String(r.thoughtsTokens ?? "-"), String(r.totalTokens ?? "-"),
    r.elapsedMs !== undefined ? (r.elapsedMs / 1000).toFixed(1) : "-",
    String(r.counts?.transcript ?? "-"), String(r.counts?.boards ?? "-"), String(r.counts?.charts ?? "-"),
    String(r.counts?.rules ?? "-"), String(r.counts?.cases ?? "-"), String(r.counts?.unclearSpans ?? "-"),
  ]);
  const out = [`[trial] ${rows[0]?.stem ?? ""} model=${rows.find((r) => r.model)?.model ?? "-"}`, `[trial] ${header.join(" | ")}`];
  for (const line of lines) out.push(`[trial] ${line.join(" | ")}`);
  for (const r of rows) if (r.reasonZh) out.push(`[trial] fps=${r.fps} 未完成：${r.reasonZh.slice(0, 300)}`);
  return out;
}
