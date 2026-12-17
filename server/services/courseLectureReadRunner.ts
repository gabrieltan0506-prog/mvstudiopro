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
  COURSE_LECTURE_FRAMES_RESPONSE_SCHEMA,
  COURSE_LECTURE_FRAMES_TEMP_ROOT,
  COURSE_LECTURE_FRAMES_TOKENS_PER_IMAGE,
  COURSE_LECTURE_READ_MAX_OUTPUT_TOKENS,
  COURSE_LECTURE_READ_PROMPT_VERSION,
  COURSE_LECTURE_RESPONSE_SCHEMA,
  COURSE_LECTURE_TRANSCRIPT_RESPONSE_SCHEMA,
  buildCourseLectureFramesPrompt,
  buildCourseLectureReadPrompt,
  buildCourseLectureRepairPrompt,
  buildCourseLectureTranscriptPrompt,
  courseLectureFramesTempPrefix,
  isCourseLectureSafetyBlock,
  mergeCourseLectureFrameBatches,
  planCourseLectureFrameBatches,
  validateCourseLectureFramesResult,
  validateCourseLectureTranscriptResult,
  countCourseLectureItems,
  reconcileCourseLectureFramesAudioCounts,
  type CourseLectureFramesMergeLog,
  type CourseLectureFramesResult,
  type CourseLectureReadMode,
  type CourseLectureTranscriptResult,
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
  COURSE_LECTURE_FRAMES_DEFAULT_MAX_BYTES_PER_REQUEST,
  COURSE_LECTURE_FRAMES_DEFAULT_MAX_INPUT_TOKENS,
  COURSE_LECTURE_FRAMES_FALLBACK_DEFAULT_FPS,
  COURSE_LECTURE_FRAMES_MAX_IMAGES_PER_REQUEST,
  COURSE_LECTURE_SAFETY_ESCALATION_MODEL_DEFAULT,
} from "../../shared/courseLectureRead";
import { geminiModelForCall, isGeminiModelId, isGeminiProTierModel } from "../../shared/geminiModelConfig";
import { nativeDeepReadModelMayOmitAudioTokens } from "../../shared/manhuaNativeAudioAnalysis";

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
  /** 抽帧读法的媒体依赖（只在 SAFETY 拦截后使用）；缺省 = 不可用，被拦的片直接记失败。 */
  framesMedia?: CourseLectureFramesMediaDeps;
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
    generationConfig: generationConfig({ temperature: input.temperature, thinkingLevel: input.thinkingLevel, schema: COURSE_LECTURE_RESPONSE_SCHEMA, audioTimestamp: true }),
  };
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

export type CourseLectureFramesSettings = {
  fps: number;
  maxFrames: number;
  maxBytes: number;
  maxInputTokens: number;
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
  /** 抽帧读法里某一步仍被 SAFETY 拦截时换用的模型；null = 不升级（未配置或与主模型相同）。 */
  safetyEscalationModel: string | null;
  frames: CourseLectureFramesSettings;
};

/**
 * 抽帧读法的媒体依赖（真实实现在探针入口：ffprobe / ffmpeg 读该片签名 https，帧与音轨传 GCS 临时前缀）。
 * 只处理临时媒体；JSON 证据从不经过这里。
 */
export type CourseLectureFramesMediaDeps = {
  probeDurationSec(gsUri: string, signal?: AbortSignal): Promise<number>;
  /** 按 fps 抽整段静帧（JPEG），按时间顺序返回；atSec = 序号 / fps（本段内绝对秒）。 */
  extractFrames(input: { gsUri: string; fps: number; signal?: AbortSignal }): Promise<Array<{ atSec: number; buffer: Buffer }>>;
  /** 导出整段音轨：16kHz 单声道 mp3（仓库听音现行取舍，同 growth/analyzeVideo）。 */
  extractAudio(input: { gsUri: string; signal?: AbortSignal }): Promise<Buffer>;
  /** 只增上传临时媒体（同名已存在须抛错）。 */
  uploadTemp(objectName: string, buffer: Buffer, contentType: string, signal?: AbortSignal): Promise<void>;
  /** 清理本次上传的临时媒体（调用方保证只传临时根目录下的对象名）。 */
  deleteTemp(objectNames: readonly string[]): Promise<void>;
};

type SafetyLadder = { video?: string };

export type CourseLectureFramesAudioStepRecord = {
  step: string;
  /** 解码后、校验前的原始条数（只记本步相关的类目）。 */
  decodedCounts: Record<string, number>;
  model: string;
  escalated: boolean;
  route: CourseLectureRoute;
  usage: GeminiCarbonUsage;
  modalityTokens: Record<string, number>;
  finishReason?: string;
  rawEvidence: CourseLectureEvidenceRef;
  counts: Record<string, number>;
};

export type CourseLectureFramesAudioRecord = {
  durationSec: number;
  framesFps: number;
  frameCount: number;
  tempPrefix: string;
  mediaManifest: CourseLectureEvidenceRef;
  audio: CourseLectureFramesAudioStepRecord & { safetyZh: string[] };
  frames: {
    /** read = 全部批读成；partial = 前面若干批读成、后面被拦未读；unread = 第 1 批就被拦。 */
    status: "read" | "partial" | "unread";
    reasonZh?: string;
    /** 被拦未读的批次区间（0 起批号、秒数区间与帧数）。 */
    unread?: { fromBatch: number; toBatch: number; fromSec: number; toSec: number; frameCount: number; reasonZh: string };
    batches: Array<CourseLectureFramesAudioStepRecord & { decodedCounts: { boards: number; charts: number }; index: number; total: number; firstSec: number; lastSec: number; frameCount: number }>;
    safetyZh: string[];
    merged?: CourseLectureEvidenceRef;
    mergeLog?: CourseLectureFramesMergeLog;
  };
};

export type CourseLectureParsedRecord = {
  schema: "course-lecture-read/parsed@v1";
  course: string;
  stem: string;
  lessonLabel: string;
  segment: number;
  source: { gsUri: string } & CourseLectureSegmentTask["source"];
  /** 读法：video = 整段视频直读；frames-audio = 整段被 SAFETY 拦截后改为音轨转写 + 静帧读画面文字。 */
  readMode: CourseLectureReadMode;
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
  /** 本段全部发（含失败、重试、修复、被拦、升级）的用量合计。 */
  totalUsage: GeminiCarbonUsage;
  modalityTokens: Record<string, number>;
  finishReason?: string;
  elapsedMs: number;
  attemptId: string;
  rawEvidence: CourseLectureEvidenceRef;
  counts: CourseLectureItemCounts;
  failuresZh: string[];
  /** 触发抽帧读法的拦截记录（只在 frames-audio 时有）。 */
  safety?: SafetyLadder;
  framesAudio?: CourseLectureFramesAudioRecord;
  result: unknown;
};

export class CourseLectureSegmentFailed extends Error {
  constructor(readonly reasonZh: string, readonly failuresZh: string[], readonly totalUsage: GeminiCarbonUsage, readonly terminal = false) {
    super(reasonZh);
    this.name = "CourseLectureSegmentFailed";
  }
}

/**
 * 脱敏：把任何 http(s) 地址（含 V4 签名 X-Goog-Credential / X-Goog-Signature）换成 <signed-url>。
 * 写证据、failuresZh、日志前的第二道保险（第一道在探针入口的 ffmpeg 错误包装）。
 */
export function redactCourseLectureUrls(text: string): string {
  return String(text ?? "").replace(/https?:\/\/\S+/gi, "<signed-url>").replace(/X-Goog-(?:Credential|Signature)=[^\s&"']+/gi, "<signed-url>");
}

/** 上游非 2xx 回包的诊断摘录：error.message（含 status）优先，否则原文；先脱敏签名地址，压空白，截前 300 字。 */
export function courseLectureHttpErrorExcerpt(payload: unknown, rawText: string): string {
  const error = (payload as { error?: { message?: unknown; status?: unknown } } | null)?.error;
  const text = error && (error.message || error.status) ? `${error.status ? `${String(error.status)} ` : ""}${String(error.message ?? "")}` : String(rawText ?? "");
  return redactCourseLectureUrls(text).replace(/\s+/g, " ").trim().slice(0, 300);
}

function sha256Hex(text: string | Buffer): string {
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

function addModalityTokens(a: Record<string, number>, b: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = { ...a };
  for (const key of Object.keys(b)) out[key] = (out[key] ?? 0) + b[key]!;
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

/** 共用 generationConfig：JSON + 原生 Schema + 思考摘要随流返回（既是心跳也是证据）。 */
function generationConfig(input: { temperature: number; thinkingLevel: string; schema: Record<string, unknown>; audioTimestamp: boolean }) {
  return {
    temperature: input.temperature,
    maxOutputTokens: COURSE_LECTURE_READ_MAX_OUTPUT_TOKENS,
    candidateCount: 1,
    ...(input.audioTimestamp ? { audioTimestamp: true } : {}),
    responseMimeType: "application/json",
    responseSchema: input.schema,
    thinkingConfig: { thinkingLevel: input.thinkingLevel, includeThoughts: true },
  };
}

/* ── 通用单步：按 routes 逐通道发，重试 / 修复 / 证据口径同原视频直读 ── */

type ShotContext = {
  task: CourseLectureSegmentTask;
  settings: CourseLectureReadSettings;
  deps: Pick<CourseLectureRunnerDeps, "saveEvidence" | "call" | "log" | "bucket">;
  signal?: AbortSignal;
  attemptId: string;
  save(name: string, value: unknown): Promise<CourseLectureEvidenceRef>;
  /** 本段全部步骤的通道失败记录（带步骤前缀）。 */
  failures: string[];
  usage: { value: GeminiCarbonUsage };
};

type ShotSpec<T> = {
  /** 证据名与日志里的步骤标识：video / audio / audio-escalated / frames-b1of2 / frames-b1of2-escalated。 */
  step: string;
  model: string;
  basePrompt: string;
  inputTokens: number;
  /** 由媒体 gs:// → 本通道可读地址的映射构造请求体（证据用 gs:// 恒等映射另构一份，不记签名 URL）。 */
  body(uriFor: (gsUri: string) => string, prompt: string): Record<string, unknown>;
  requestMeta(route: CourseLectureRoute): Record<string, unknown>;
  /**
   * 回执带模态明细时必须有 AUDIO token（有音轨的步骤）。
   * Q3（站长 2026-12-17）：本步模型属回执可不单列 AUDIO 的一类（Hydrogen 等，同模板学习 nativeDeepReadModelMayOmitAudioTokens）时豁免，
   * 内容门禁照跑，decoded 证据记 audioTokensReported:false。
   */
  requireAudio: boolean;
  validate(decoded: unknown): { value: T; counts: Record<string, number> };
};

type ShotOk<T> = {
  kind: "ok"; route: CourseLectureRoute; model: string; value: T; counts: Record<string, number>; rawRef: CourseLectureEvidenceRef;
  usage: GeminiCarbonUsage; modalityTokens: Record<string, number>; finishReason?: string; promptSha256: string;
  /** 解码后、校验前的原始条数（跨步骤对账用；不由校验结果推出）。 */
  decodedCounts: CourseLectureItemCounts;
};
type ShotResult<T> = ShotOk<T> | { kind: "safety"; route: CourseLectureRoute; reasonZh: string } | { kind: "failed"; reasonZh: string };

/**
 * 读一步：按 routes 顺序逐通道。
 * - 限流（429 / RESOURCE_EXHAUSTED）、5xx、创建失败、心跳中断、中途断流：同通道按 backoffMs 退避重试（缺省 3 次），用尽换下一通道。
 * - 其余 4xx、上游错误包、MAX_TOKENS、空回、没有读到音轨：直接换下一通道。
 * - 写坏（JSON 解析 / 校验不过）：同通道带拒因修复重写一次，仍不过换下一通道。
 * - SAFETY 拦截：记 rejected 与 safety-blocked 证据后返回 kind=safety（不换通道绕审核，由调用方按站长裁定处理）。
 * - 其它拦截（PROHIBITED_CONTENT / BLOCKLIST / RECITATION / SPII）：终止本段（同原口径）。
 * 证据顺序：request → raw（流原文，解析之前）→ decoded → rejected；全部通道失败写 <step>-exhausted。
 */
async function runCourseLectureShots<T>(ctx: ShotContext, spec: ShotSpec<T>): Promise<ShotResult<T>> {
  const { call } = ctx.deps;
  const { settings, signal } = ctx;
  const createPlan = planGeminiCarbonCreate({ inputTokens: spec.inputTokens, successFirstDataMs: [], recentCreateFailed: [] });
  const stepFailures: string[] = [];
  const fail = (text: string) => { stepFailures.push(text); ctx.failures.push(`${spec.step}·${text}`); };
  const label = `${ctx.task.segment.stem}@fps${ctx.task.fps} ${spec.step}`;
  const promptSha256 = sha256Hex(spec.basePrompt);

  for (let routeIndex = 0; routeIndex < settings.routes.length; routeIndex += 1) {
    const route = settings.routes[routeIndex]!;
    if (!routeConfigured(route, call)) {
      fail(`${route}（未配置，跳过）`);
      await ctx.save(`${spec.step}-${route}-skipped`, { step: spec.step, route, reasonZh: "未配置" });
      continue;
    }
    let transientRetries = 0;
    let repairReason: string | undefined;
    let repairUsed = false;
    for (let shot = 1; ; shot += 1) {
      signal?.throwIfAborted();
      const prompt = repairReason ? buildCourseLectureRepairPrompt(spec.basePrompt, repairReason) : spec.basePrompt;
      const uriFor = route === "vertex" ? (gsUri: string) => gsUri : (gsUri: string) => call.signGsUri(gsUri, 3600);
      const body = spec.body(uriFor, prompt);
      const tag = `${spec.step}-${route}-shot${shot}${repairReason ? "-repair" : ""}`;
      await ctx.save(`${tag}-request`, {
        step: spec.step, route, model: spec.model, modelSource: spec.model === settings.model ? settings.modelSource : "config.safetyEscalationModel",
        ...spec.requestMeta(route),
        promptVersion: COURSE_LECTURE_READ_PROMPT_VERSION, promptSha256: sha256Hex(prompt), repairOf: repairReason ?? null,
        source: { gsUri: ctx.task.gsUri, ...ctx.task.source }, body: spec.body((gsUri) => gsUri, prompt),
        limits: { createMs: createPlan.createTimeoutMs, createBasis: createPlan.basis, heartbeatMs: settings.heartbeatMs, ceilingMs: settings.ceilingMs },
      });
      const target = route === "vertex"
        ? {
          url: `${call.vertexLocation === "global" ? "https://aiplatform.googleapis.com" : `https://${call.vertexLocation}-aiplatform.googleapis.com`}`
            + `/v1/projects/${encodeURIComponent(call.vertexProjectId())}/locations/${encodeURIComponent(call.vertexLocation)}`
            + `/publishers/google/models/${encodeURIComponent(spec.model)}:streamGenerateContent?alt=sse`,
          headers: await call.vertexAuthHeaders(),
          body,
        }
        : {
          url: `${call.evolinkBaseUrl}/v1beta/models/${encodeURIComponent(spec.model)}:streamGenerateContent?alt=sse`,
          headers: { Authorization: `Bearer ${call.evolinkApiKey()}` },
          body,
        };
      const spool = call.openSpool?.(`${ctx.task.segment.stem}-fps${ctx.task.fps}-${ctx.attemptId}-${tag}`);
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
          : `${broken?.gotData ? "中途断流" : "创建失败"}：${redactCourseLectureUrls(broken?.causeMessage ?? String((error as Error)?.message || error)).slice(0, 160)}`;
        // 已收到的部分流也是付费产出：先落证据（含 partial 原文），落不下就移入永久 spool。
        try {
          await ctx.save(`${tag}-error`, { step: spec.step, route, model: spec.model, reasonZh: reason, elapsedMs: call.now() - shotStarted, partialRawStream: partial, partialBytes: Buffer.byteLength(partial) });
          await spool?.commit();
        } catch (saveError) {
          await spool?.preserve(`错误证据写入失败：${String((saveError as Error)?.message || saveError).slice(0, 160)}`);
          throw new CourseLectureSegmentFailed(`证据写入失败，已停止本段（流原文已移入永久 spool）`, [...ctx.failures, `${spec.step}·${route}（${reason}）`], ctx.usage.value, true);
        }
        if (signal?.aborted) throw new CourseLectureSegmentFailed("已中止", [...ctx.failures, `${spec.step}·${route}（已中止）`], ctx.usage.value, true);
        if (stall?.phase === "cap" || stall?.phase === "ceiling") { fail(`${route}（${reason}）`); break; }
        if (transientRetries < settings.backoffMs.length) {
          const wait = settings.backoffMs[transientRetries]!;
          transientRetries += 1;
          ctx.deps.log(`[courseLectureRead] ${label} ${route} ${reason}，${wait}ms 后同通道重试（${transientRetries}/${settings.backoffMs.length}）`);
          await call.sleep(wait, signal);
          continue;
        }
        fail(`${route}（${reason}，同通道已重试 ${settings.backoffMs.length} 次）`);
        break;
      }
      // ── 证据：流原文先落 GCS，之后才解析 ──
      let rawRef: CourseLectureEvidenceRef;
      try {
        rawRef = await ctx.save(`${tag}-raw`, {
          step: spec.step, route, model: spec.model, status: outcome.status, elapsedMs: call.now() - shotStarted,
          firstDataMs: outcome.firstDataMs, streamSegments: outcome.segments, rawBytes: Buffer.byteLength(outcome.rawText), rawStream: outcome.rawText,
        });
        await spool?.commit();
      } catch (saveError) {
        await spool?.preserve(`raw 证据写入失败：${String((saveError as Error)?.message || saveError).slice(0, 160)}`);
        throw new CourseLectureSegmentFailed("raw 证据写入失败，未解析（流原文已移入永久 spool）", ctx.failures, ctx.usage.value, true);
      }
      const payload = mergeGeminiCarbonStream(outcome.rawText);
      const usage = readGeminiUsage(payload);
      ctx.usage.value = addGeminiUsage(ctx.usage.value, usage);
      const modalityTokens = readModalityTokens(payload);
      const finishReason = String((payload as { candidates?: Array<{ finishReason?: unknown }> } | null)?.candidates?.[0]?.finishReason ?? "") || undefined;
      const reject = async (reasonZh: string, extra: Record<string, unknown> = {}) => {
        await ctx.save(`${tag}-rejected`, { step: spec.step, route, model: spec.model, reasonZh, status: outcome.status, finishReason, usage, modalityTokens, ...extra });
      };
      if (isRateLimited(outcome.status, payload) || (outcome.status >= 500 && outcome.status <= 599)) {
        const reasonZh = isRateLimited(outcome.status, payload) ? `限流（HTTP ${outcome.status}）` : `HTTP ${outcome.status}`;
        await reject(reasonZh);
        if (transientRetries < settings.backoffMs.length) {
          const wait = Math.max(settings.backoffMs[transientRetries]!, outcome.retryAfterMs ?? 0);
          transientRetries += 1;
          ctx.deps.log(`[courseLectureRead] ${label} ${route} ${reasonZh}，${wait}ms 后同通道重试（${transientRetries}/${settings.backoffMs.length}）`);
          await call.sleep(wait, signal);
          continue;
        }
        fail(`${route}（${reasonZh}，同通道已重试 ${settings.backoffMs.length} 次）`);
        break;
      }
      if (outcome.status < 200 || outcome.status >= 300) {
        // 非 2xx：把上游错误正文（优先 error.message，否则原文）脱敏后截前 300 字写进拒因与失败原因，便于诊断（原文仍在 raw 证据里）。
        const excerpt = courseLectureHttpErrorExcerpt(payload, outcome.rawText);
        const reasonZh = `HTTP ${outcome.status}${excerpt ? `：${excerpt}` : ""}`;
        await reject(reasonZh, { bodyExcerpt: excerpt });
        ctx.deps.log(`[courseLectureRead] ${label} ${route} ${reasonZh}`);
        fail(`${route}（${reasonZh}）`);
        break;
      }
      if (payload === null) { await reject("回包不是 JSON / SSE"); fail(`${route}（回包不是 JSON）`); break; }
      const providerError = (payload as { error?: { message?: unknown } }).error;
      if (providerError && !(payload as { candidates?: unknown[] }).candidates?.length) {
        const reasonZh = `上游错误包：${String(providerError.message || "").slice(0, 160)}`;
        await reject(reasonZh); fail(`${route}（${reasonZh}）`); break;
      }
      const blockReason = (payload as { promptFeedback?: { blockReason?: unknown } }).promptFeedback?.blockReason;
      if ((finishReason && /SAFETY|PROHIBITED|BLOCKLIST|RECITATION|SPII/i.test(finishReason)) || blockReason) {
        const reasonZh = `被拦截（${String(finishReason || blockReason)}）`;
        await reject(reasonZh);
        if (isCourseLectureSafetyBlock(finishReason, blockReason)) {
          ctx.failures.push(`${spec.step}·${route}（${reasonZh}）`);
          await ctx.save(`${spec.step}-safety-blocked`, { step: spec.step, route, model: spec.model, promptVersion: COURSE_LECTURE_READ_PROMPT_VERSION, reasonZh, finishReason: finishReason ?? null, blockReason: blockReason ?? null });
          ctx.deps.log(`[courseLectureRead] ${label} ${route} 被 SAFETY 拦截（model=${spec.model}）`);
          return { kind: "safety", route, reasonZh };
        }
        throw new CourseLectureSegmentFailed(`${reasonZh}，不换通道绕审核`, [...ctx.failures, `${spec.step}·${route}（${reasonZh}）`], ctx.usage.value, true);
      }
      const text = readGeminiCarbonText(payload);
      if (finishReason === "MAX_TOKENS") { const r = text ? "输出达上限被截断（MAX_TOKENS）" : "思考用完输出上限、正文为空（MAX_TOKENS）"; await reject(r); fail(`${route}（${r}）`); break; }
      if (!text) { await reject("空回"); fail(`${route}（空回）`); break; }
      // 硬门禁（kb/channels.md）：有音轨时 AUDIO token 必须 > 0；回执带了模态明细却没有音频 = 没听到声音，判废。
      // Q3（站长 2026-12-17）：回执可不单列 AUDIO 的模型（Hydrogen 等）豁免此门，后面的解析与内容校验照跑。
      const audioTokensReported = modalityTokens.AUDIO > 0;
      if (spec.requireAudio && Object.keys(modalityTokens).length && !audioTokensReported && !nativeDeepReadModelMayOmitAudioTokens(spec.model)) {
        await reject("回执显示没有读到音轨（AUDIO token = 0）"); fail(`${route}（没有读到音轨）`); break;
      }
      let decoded: unknown;
      try {
        decoded = JSON.parse(text.replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/i, "").trim());
      } catch (error) {
        const reasonZh = `JSON 解析失败：${String((error as Error)?.message || error).slice(0, 200)}`;
        await reject(reasonZh, { textBytes: Buffer.byteLength(text), textHead: text.slice(0, 400), textTail: text.slice(-400) });
        if (!repairUsed) { repairUsed = true; repairReason = reasonZh; continue; }
        fail(`${route}·修复（${reasonZh}）`); break;
      }
      await ctx.save(`${tag}-decoded`, { step: spec.step, route, model: spec.model, finishReason, usage, modalityTokens, ...(spec.requireAudio ? { audioTokensReported } : {}), decoded });
      let validated: { value: T; counts: Record<string, number> };
      try {
        validated = spec.validate(decoded);
      } catch (error) {
        const reasonZh = String((error as Error)?.message || error).slice(0, 1200);
        await reject(reasonZh);
        if (!repairUsed) { repairUsed = true; repairReason = reasonZh; ctx.deps.log(`[courseLectureRead] ${label} ${route} 写坏，同通道带拒因修复一次`); continue; }
        fail(`${route}·修复（写坏）`); break;
      }
      return { kind: "ok", route, model: spec.model, value: validated.value, counts: validated.counts, rawRef, usage, modalityTokens, finishReason, promptSha256, decodedCounts: countCourseLectureItems(decoded) };
    }
  }
  await ctx.save(`${spec.step}-exhausted`, { step: spec.step, model: spec.model, failuresZh: stepFailures, totalUsage: ctx.usage.value });
  return { kind: "failed", reasonZh: `全部通道失败：${stepFailures.join("；")}` };
}

/** 抽帧读法里的一步：先用配置的原模型；仍被 SAFETY 拦截且配置了升级模型时，换升级模型再试一次（站长 2026-12-03 裁定）。 */
async function runWithSafetyEscalation<T>(
  ctx: ShotContext,
  step: string,
  makeSpec: (model: string, stepTag: string) => ShotSpec<T>,
): Promise<(ShotOk<T> & { escalated: boolean; safetyZh: string[] }) | { kind: "safety"; safetyZh: string[] } | { kind: "failed"; reasonZh: string; safetyZh: string[] }> {
  const first = await runCourseLectureShots(ctx, makeSpec(ctx.settings.model, step));
  if (first.kind === "ok") return { ...first, escalated: false, safetyZh: [] };
  if (first.kind === "failed") return { ...first, safetyZh: [] };
  const safetyZh = [`${step}（${ctx.settings.model}）${first.reasonZh}`];
  const escalation = ctx.settings.safetyEscalationModel;
  if (!escalation) return { kind: "safety", safetyZh: [...safetyZh, "未配置升级模型（safetyEscalationModel 为空或与主模型相同），不再重试"] };
  ctx.deps.log(`[courseLectureRead] ${ctx.task.segment.stem}@fps${ctx.task.fps} ${step} 换升级模型 ${escalation} 重试`);
  const second = await runCourseLectureShots(ctx, makeSpec(escalation, `${step}-escalated`));
  if (second.kind === "ok") return { ...second, escalated: true, safetyZh };
  if (second.kind === "failed") return { ...second, safetyZh };
  return { kind: "safety", safetyZh: [...safetyZh, `${step}-escalated（${escalation}）${second.reasonZh}`] };
}

/* ── 单段入口 ── */

export type CourseLectureReadOptions = {
  /**
   * 续跑时发现本段此前整段直读已被 SAFETY 拦截（同一 keyPrefix 下的证据）：跳过整段直读，直接走抽帧读法。
   * 点名重读（config.segments / trial）不传，从整段直读重新开始。
   */
  priorVideoSafety?: { evidence: string; reasonZh: string };
};

/**
 * 读一个分片：
 * 1. 整段视频直读（配置的模型，按 routes 通道顺序；非 SAFETY 的失败处理同原口径，不触发下述读法）。
 * 2. 只在 SAFETY 拦截时改为「抽帧 + 音轨」：ffmpeg 抽帧（缺省每 2 秒 1 帧）与导出 16kHz 单声道 mp3 → 传 GCS 临时前缀 →
 *    音轨交原模型逐字转写（只要 transcript）；静帧按单批上限分批交原模型读画面文字（只要 boards / charts），按时间合并去重。
 *    任一步仍被 SAFETY 拦截 → 该步换 safetyEscalationModel 再试一次；音轨还被拦 = 该片失败；只有静帧被拦 = 保留逐字稿、
 *    boards / charts 置空、failuresZh 注明「画面未读」、标 degraded=frames_unread。
 *    合成 parsed：rules / cases / unclearSpans 为空数组（之后由蒸馏环节从逐字稿提），segmentSummaryZh 为空字符串，readMode=frames-audio。
 * 每一步每一发 request / raw / decoded / rejected 分开只增存证，证据名带步骤前缀（video- / audio- / frames-bKofN-，升级模型加 -escalated）。
 */
export async function readCourseLectureSegment(
  task: CourseLectureSegmentTask,
  settings: CourseLectureReadSettings,
  deps: Pick<CourseLectureRunnerDeps, "saveEvidence" | "call" | "log" | "bucket" | "framesMedia">,
  signal?: AbortSignal,
  options: CourseLectureReadOptions = {},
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
  const ctx: ShotContext = { task, settings, deps, signal, attemptId, save, failures: [], usage: { value: { ...EMPTY_GEMINI_USAGE } } };
  const started = call.now();
  const segmentInfo = { course: task.segment.course, lessonLabel: task.segment.lessonLabel, segment: task.segment.segment, maxSegmentSec: settings.maxSegmentSec };

  let videoSafety: string;
  if (options.priorVideoSafety) {
    videoSafety = `此前整段直读已被安全拦截（${options.priorVideoSafety.reasonZh}，证据 ${options.priorVideoSafety.evidence}），本次跳过整段直读`;
    await save("video-skipped-prior-safety", { step: "video", model: settings.model, priorEvidence: options.priorVideoSafety.evidence, reasonZh: options.priorVideoSafety.reasonZh });
    ctx.failures.push(`video·${videoSafety}`);
    deps.log(`[courseLectureRead] ${task.segment.stem}@fps${task.fps} 此前整段直读被 SAFETY 拦截，直接走抽帧读法`);
  } else {
    const basePrompt = buildCourseLectureReadPrompt(segmentInfo);
    const video = await runCourseLectureShots(ctx, {
      step: "video",
      model: settings.model,
      basePrompt,
      inputTokens: estimateCourseLectureInputTokens(basePrompt, task.fps, settings.maxSegmentSec),
      body: (uriFor, prompt) => buildCourseLectureRequestBody({ fileUri: uriFor(task.gsUri), fps: task.fps, prompt, temperature: settings.temperature, thinkingLevel: settings.thinkingLevel }),
      requestMeta: (route) => ({ fps: task.fps, fpsHonored: route === "vertex" }),
      requireAudio: true,
      validate: (decoded) => validateCourseLectureSegmentResult(decoded, { maxSegmentSec: settings.maxSegmentSec }),
    });
    if (video.kind === "failed") throw new CourseLectureSegmentFailed(video.reasonZh, ctx.failures, ctx.usage.value);
    if (video.kind === "ok") {
      const degraded = video.route === "vertex" ? undefined : "evolink_ignores_fps";
      const record: CourseLectureParsedRecord = {
        schema: "course-lecture-read/parsed@v1",
        course: task.segment.course, stem: task.segment.stem, lessonLabel: task.segment.lessonLabel, segment: task.segment.segment,
        source: { gsUri: task.gsUri, ...task.source },
        readMode: "video",
        model: settings.model, modelSource: settings.modelSource, route: video.route, fps: task.fps, fpsHonored: video.route === "vertex",
        ...(degraded ? { degraded } : {}),
        promptVersion: COURSE_LECTURE_READ_PROMPT_VERSION, promptSha256: video.promptSha256, thinkingLevel: settings.thinkingLevel, temperature: settings.temperature,
        usage: video.usage, totalUsage: ctx.usage.value, modalityTokens: video.modalityTokens, finishReason: video.finishReason,
        elapsedMs: call.now() - started, attemptId, rawEvidence: video.rawRef,
        counts: video.counts as CourseLectureItemCounts, failuresZh: ctx.failures, result: video.value,
      };
      return saveParsed(task, record, deps);
    }
    videoSafety = `整段直读（${settings.model}）${video.reasonZh}`;
  }
  return readCourseLectureFramesAudio(ctx, videoSafety, started);
}

async function saveParsed(
  task: CourseLectureSegmentTask,
  record: CourseLectureParsedRecord,
  deps: Pick<CourseLectureRunnerDeps, "saveEvidence" | "log" | "bucket">,
): Promise<{ record: CourseLectureParsedRecord; parsedRef: CourseLectureEvidenceRef }> {
  const parsedRef = await deps.saveEvidence(courseLectureParsedObjectName(task.keyPrefix), record);
  deps.log(`[evidence] gs://${deps.bucket}/${parsedRef.objectName} bytes=${parsedRef.bytes} sha256=${parsedRef.sha256}`);
  return { record, parsedRef };
}

const pad = (n: number, width: number) => String(n).padStart(width, "0");

async function readCourseLectureFramesAudio(
  ctx: ShotContext & { deps: ShotContext["deps"] & Pick<CourseLectureRunnerDeps, "framesMedia"> },
  videoSafety: string,
  started: number,
): Promise<{ record: CourseLectureParsedRecord; parsedRef: CourseLectureEvidenceRef }> {
  const { task, settings, deps, signal } = ctx;
  const label = `${task.segment.stem}@fps${task.fps}`;
  const media = deps.framesMedia;
  if (!media) {
    await ctx.save("frames-audio-unavailable", { reasonZh: "未接入抽帧依赖", videoSafety });
    throw new CourseLectureSegmentFailed(`${videoSafety}；本环境未接入抽帧依赖，无法改用抽帧读法`, ctx.failures, ctx.usage.value, true);
  }
  /** 抽帧读法内的失败统一出口：先留证据（原因已脱敏），再抛带「整段直读被拦」前因与总用量（含被拦那次直读）的失败。 */
  const failWith = async (evidenceName: string, reasonZh: string, extra: Record<string, unknown> = {}, terminal = false): Promise<never> => {
    const safeReason = redactCourseLectureUrls(reasonZh);
    if (signal?.aborted) throw new CourseLectureSegmentFailed("已中止", [...ctx.failures, "已中止"], ctx.usage.value, true);
    await ctx.save(evidenceName, { reasonZh: safeReason, videoSafety, ...extra });
    ctx.failures.push(safeReason);
    throw new CourseLectureSegmentFailed(`${videoSafety}；${safeReason}`, ctx.failures, ctx.usage.value, terminal);
  };
  const errText = (error: unknown) => redactCourseLectureUrls(String((error as Error)?.message || error)).slice(0, 300);
  const segmentInfo = { course: task.segment.course, lessonLabel: task.segment.lessonLabel, segment: task.segment.segment, maxSegmentSec: settings.maxSegmentSec };
  let tempPrefix = "";
  const uploaded: string[] = [];
  const gs = (objectName: string) => `gs://${deps.bucket}/${objectName}`;
  deps.log(`[courseLectureRead] ${label} 改用抽帧读法（${settings.frames.fps} 帧/秒 + 16kHz 单声道音轨）`);
  try {
    // ── 媒体：时长 → 抽帧 + 音轨（失败留 frames-audio-media-failed）──
    let durationSec = 0;
    let frames: Array<{ atSec: number; buffer: Buffer }> = [];
    let audio: Buffer = Buffer.alloc(0);
    try {
      tempPrefix = courseLectureFramesTempPrefix({ course: task.segment.course, stem: task.segment.stem, generation: task.source.generation, attemptId: ctx.attemptId });
      durationSec = await media.probeDurationSec(task.gsUri, signal);
    } catch (error) {
      await failWith("frames-audio-media-failed", `取分片时长失败：${errText(error)}`);
    }
    if (!(durationSec > 0) || durationSec > settings.maxSegmentSec) {
      await failWith("frames-audio-media-failed", `分片时长 ${durationSec} 秒无效或超过本段上限 maxSegmentSec=${settings.maxSegmentSec} 秒，不抽帧`, { durationSec });
    }
    try {
      frames = await media.extractFrames({ gsUri: task.gsUri, fps: settings.frames.fps, signal });
      audio = await media.extractAudio({ gsUri: task.gsUri, signal });
      if (!audio.length) throw new Error("音轨为空");
    } catch (error) {
      await failWith("frames-audio-media-failed", `抽帧 / 导出音轨失败：${errText(error)}`, { durationSec });
    }
    let batches: ReturnType<typeof planCourseLectureFrameBatches> = [];
    try {
      const framesPromptProbe = buildCourseLectureFramesPrompt({ ...segmentInfo, frameCount: frames.length, fps: settings.frames.fps, firstSec: 0, lastSec: durationSec, batch: { index: 0, total: 2 } });
      batches = planCourseLectureFrameBatches({
        frames: frames.map((f) => ({ atSec: f.atSec, bytes: f.buffer.length })),
        maxFrames: settings.frames.maxFrames, maxBytes: settings.frames.maxBytes, maxInputTokens: settings.frames.maxInputTokens,
        // 每帧另有一行时间标注（约 12 token）；提示词按最长一版估。
        promptTokens: estimateGeminiCarbonTokens(framesPromptProbe) + frames.length * 12,
      });
    } catch (error) {
      await failWith("frames-audio-media-failed", `静帧分批失败：${errText(error)}`, { durationSec, frameCount: frames.length });
    }

    // ── 上传临时媒体（失败留 frames-audio-upload-failed）──
    const frameRows: Array<{ index: number; atSec: number; objectName: string; bytes: number; sha256: string }> = [];
    const audioObject = `${tempPrefix}/audio.mp3`;
    try {
      for (let i = 0; i < frames.length; i += 1) {
        signal?.throwIfAborted();
        const objectName = `${tempPrefix}/frames/f${pad(i, 5)}.jpg`;
        await media.uploadTemp(objectName, frames[i]!.buffer, "image/jpeg", signal);
        uploaded.push(objectName);
        frameRows.push({ index: i, atSec: frames[i]!.atSec, objectName, bytes: frames[i]!.buffer.length, sha256: sha256Hex(frames[i]!.buffer) });
      }
      await media.uploadTemp(audioObject, audio, "audio/mpeg", signal);
      uploaded.push(audioObject);
    } catch (error) {
      await failWith("frames-audio-upload-failed", `临时媒体上传失败：${errText(error)}`, { uploadedCount: uploaded.length, frameCount: frames.length });
    }
    const manifest = await ctx.save("frames-audio-media", {
      videoSafety, durationSec, framesFps: settings.frames.fps, tempPrefix, tempMediaCleanup: "读完即清（临时媒体；本清单与全部 JSON 证据永久保留）",
      frames: frameRows,
      audio: { objectName: audioObject, bytes: audio.length, sha256: sha256Hex(audio), codec: "mp3", sampleRate: 16000, channels: 1 },
      batches: batches.map((b) => ({ index: b.index, total: b.total, firstSec: b.firstSec, lastSec: b.lastSec, frameCount: b.frameIndices.length })),
      limits: settings.frames,
    });
    deps.log(`[courseLectureRead] ${label} 抽帧 ${frames.length} 张，分 ${batches.length} 批；音轨 ${audio.length} 字节`);

    // ── 第一步：音轨逐字转写 ──
    const transcriptPrompt = buildCourseLectureTranscriptPrompt(segmentInfo);
    const audioStep = await runWithSafetyEscalation(ctx, "audio", (model, stepTag): ShotSpec<CourseLectureTranscriptResult> => ({
      step: stepTag, model, basePrompt: transcriptPrompt,
      inputTokens: estimateGeminiCarbonTokens(transcriptPrompt) + Math.ceil(durationSec * AUDIO_TOKENS_PER_SEC),
      body: (uriFor, prompt) => ({
        contents: [{ role: "user", parts: [{ fileData: { fileUri: uriFor(gs(audioObject)), mimeType: "audio/mpeg" } }, { text: prompt }] }],
        generationConfig: generationConfig({ temperature: settings.temperature, thinkingLevel: settings.thinkingLevel, schema: COURSE_LECTURE_TRANSCRIPT_RESPONSE_SCHEMA, audioTimestamp: true }),
      }),
      requestMeta: () => ({ media: "audio/mpeg 16kHz mono", audioGsUri: gs(audioObject), durationSec }),
      requireAudio: true,
      validate: (decoded) => {
        const value = validateCourseLectureTranscriptResult(decoded, { maxSegmentSec: settings.maxSegmentSec });
        return { value, counts: { transcript: value.transcript.length } };
      },
    }));
    if (audioStep.kind === "failed") throw new CourseLectureSegmentFailed(`${videoSafety}；音轨转写${audioStep.reasonZh}`, ctx.failures, ctx.usage.value);
    if (audioStep.kind === "safety") {
      await ctx.save("frames-audio-failed", { videoSafety, audioSafety: audioStep.safetyZh });
      throw new CourseLectureSegmentFailed(`${videoSafety}；音轨转写仍被安全拦截：${audioStep.safetyZh.join("；")}；该片记失败`, ctx.failures, ctx.usage.value, true);
    }
    deps.log(`[courseLectureRead] ${label} 音轨转写完成 逐字稿=${audioStep.counts.transcript}${audioStep.escalated ? "（升级模型）" : ""}`);

    // ── 第二步：静帧分批读画面文字；第 k 批仍被拦 → 第 k 批起未读，已读批次保留 ──
    const batchRecords: CourseLectureFramesAudioRecord["frames"]["batches"] = [];
    const batchValues: CourseLectureFramesResult[] = [];
    let unread: CourseLectureFramesAudioRecord["frames"]["unread"];
    let framesSafety: string[] = [];
    let modalityTotal = { ...audioStep.modalityTokens };
    let usageTotal = audioStep.usage;
    const tolerance = 1 / settings.frames.fps;
    for (const batch of batches) {
      const stepName = `frames-b${batch.index + 1}of${batch.total}`;
      const prompt = buildCourseLectureFramesPrompt({
        ...segmentInfo, frameCount: batch.frameIndices.length, fps: settings.frames.fps, firstSec: batch.firstSec, lastSec: batch.lastSec,
        batch: { index: batch.index, total: batch.total },
      });
      const result = await runWithSafetyEscalation(ctx, stepName, (model, stepTag): ShotSpec<CourseLectureFramesResult> => ({
        step: stepTag, model, basePrompt: prompt,
        inputTokens: estimateGeminiCarbonTokens(prompt) + batch.frameIndices.length * (COURSE_LECTURE_FRAMES_TOKENS_PER_IMAGE + 12),
        body: (uriFor, text) => ({
          contents: [{
            role: "user",
            parts: [
              // 定稿口径：媒体在前、提示词在后；每张静帧前一行标注本段内绝对秒。只引用 gs://（或签名 https），不内联 base64。
              ...batch.frameIndices.flatMap((i) => [
                { text: `[静帧 ${frameRows[i]!.atSec} 秒]` },
                { fileData: { fileUri: uriFor(gs(frameRows[i]!.objectName)), mimeType: "image/jpeg" } },
              ]),
              { text },
            ],
          }],
          generationConfig: generationConfig({ temperature: settings.temperature, thinkingLevel: settings.thinkingLevel, schema: COURSE_LECTURE_FRAMES_RESPONSE_SCHEMA, audioTimestamp: false }),
        }),
        requestMeta: () => ({ media: "image/jpeg 静帧", framesFps: settings.frames.fps, batch: { index: batch.index, total: batch.total, firstSec: batch.firstSec, lastSec: batch.lastSec, frameCount: batch.frameIndices.length } }),
        requireAudio: false,
        validate: (decoded) => {
          const value = validateCourseLectureFramesResult(decoded, { minSec: Math.max(0, batch.firstSec - tolerance), maxSec: Math.min(settings.maxSegmentSec, batch.lastSec + tolerance) });
          return { value, counts: { boards: value.boards.length, charts: value.charts.length } };
        },
      }));
      if (result.kind === "failed") throw new CourseLectureSegmentFailed(`${videoSafety}；读画面第 ${batch.index + 1}/${batch.total} 批${result.reasonZh}`, ctx.failures, ctx.usage.value);
      framesSafety = framesSafety.concat(result.safetyZh);
      if (result.kind === "safety") {
        const rest = batches.slice(batch.index);
        const fromSec = rest[0]!.firstSec;
        const toSec = rest[rest.length - 1]!.lastSec;
        const range = rest.length > 1 ? `第 ${batch.index + 1}–${batch.total} 批` : `第 ${batch.index + 1}/${batch.total} 批`;
        unread = {
          fromBatch: batch.index, toBatch: batch.total - 1, fromSec, toSec, frameCount: rest.reduce((n, b) => n + b.frameIndices.length, 0),
          reasonZh: `画面未读：${range}（${fromSec}–${toSec} 秒）静帧仍被安全拦截（${result.safetyZh.join("；")}）`
            + (batch.index > 0 ? `；已读第 1–${batch.index} 批的板书与命盘保留` : "；boards / charts 为空"),
        };
        break;
      }
      batchValues.push(result.value);
      usageTotal = addGeminiUsage(usageTotal, result.usage);
      modalityTotal = addModalityTokens(modalityTotal, result.modalityTokens);
      batchRecords.push({
        step: stepName, model: result.model, escalated: result.escalated, route: result.route, usage: result.usage, modalityTokens: result.modalityTokens,
        finishReason: result.finishReason, rawEvidence: result.rawRef, counts: result.counts,
        decodedCounts: { boards: result.decodedCounts.boards, charts: result.decodedCounts.charts },
        index: batch.index, total: batch.total, firstSec: batch.firstSec, lastSec: batch.lastSec, frameCount: batch.frameIndices.length,
      });
    }
    if (unread) {
      ctx.failures.push(unread.reasonZh);
      await ctx.save("frames-unread", {
        reasonZh: unread.reasonZh, safetyZh: framesSafety, batchesReadBeforeBlock: batchRecords.length,
        unreadBatches: { from: unread.fromBatch + 1, to: unread.toBatch + 1, total: batches.length, fromSec: unread.fromSec, toSec: unread.toSec, frameCount: unread.frameCount },
        readBatchDecodedCounts: batchRecords.map((b) => ({ batch: b.index + 1, ...b.decodedCounts })),
      });
      deps.log(`[courseLectureRead] ${label} 画面部分未读（第 ${unread.fromBatch + 1}–${unread.toBatch + 1} 批被拦），已读 ${batchRecords.length} 批保留`);
    }
    let boardsCharts: CourseLectureFramesResult = { boards: [], charts: [] };
    let mergeLog: CourseLectureFramesMergeLog | undefined;
    let mergedRef: CourseLectureEvidenceRef | undefined;
    if (batchValues.length) {
      try {
        const merged = mergeCourseLectureFrameBatches(batchValues);
        boardsCharts = merged.value;
        mergeLog = merged.log;
      } catch (error) {
        await failWith("frames-audio-merge-failed", `读画面结果合并失败：${errText(error)}`);
      }
      mergedRef = await ctx.save("frames-merged", { log: mergeLog, value: boardsCharts, batchesMerged: batchValues.length });
      deps.log(`[courseLectureRead] ${label} 读画面合并 板书 ${mergeLog!.boardsIn}→${mergeLog!.boardsOut} 命盘 ${mergeLog!.chartsIn}→${mergeLog!.chartsOut}`);
    }

    // ── 合成本段 parsed，并与各步原始 decoded 条数跨步骤对账 ──
    const composed = {
      segmentSummaryZh: "",
      transcript: audioStep.value.transcript,
      boards: boardsCharts.boards,
      charts: boardsCharts.charts,
      rules: [], cases: [], unclearSpans: [],
    };
    let validated: ReturnType<typeof validateCourseLectureSegmentResult> | undefined;
    try {
      validated = validateCourseLectureSegmentResult(composed, { maxSegmentSec: settings.maxSegmentSec });
    } catch (error) {
      await failWith("frames-audio-composed-rejected", `合成结果校验不过：${errText(error)}`, { composed });
    }
    const countProblems = reconcileCourseLectureFramesAudioCounts({
      composed: validated!.counts,
      audioDecoded: audioStep.decodedCounts.transcript,
      batchDecoded: batchRecords.map((b) => b.decodedCounts),
      mergeLog,
    });
    if (countProblems.length) {
      await failWith("frames-audio-count-mismatch", `条数对账不一致：${countProblems.join("；")}`, {
        composedCounts: validated!.counts, audioDecoded: audioStep.decodedCounts.transcript,
        batchDecoded: batchRecords.map((b) => ({ batch: b.index + 1, ...b.decodedCounts })), mergeLog,
      });
    }
    const anyEscalated = audioStep.escalated || batchRecords.some((b) => b.escalated);
    const record: CourseLectureParsedRecord = {
      schema: "course-lecture-read/parsed@v1",
      course: task.segment.course, stem: task.segment.stem, lessonLabel: task.segment.lessonLabel, segment: task.segment.segment,
      source: { gsUri: task.gsUri, ...task.source },
      readMode: "frames-audio",
      model: settings.model,
      modelSource: anyEscalated ? `${settings.modelSource}+safetyEscalation:${settings.safetyEscalationModel}` : settings.modelSource,
      route: audioStep.route, fps: task.fps, fpsHonored: false,
      ...(unread ? { degraded: "frames_unread" } : {}),
      promptVersion: COURSE_LECTURE_READ_PROMPT_VERSION, promptSha256: audioStep.promptSha256, thinkingLevel: settings.thinkingLevel, temperature: settings.temperature,
      usage: usageTotal, totalUsage: ctx.usage.value, modalityTokens: modalityTotal, finishReason: audioStep.finishReason,
      elapsedMs: deps.call.now() - started, attemptId: ctx.attemptId, rawEvidence: audioStep.rawRef,
      counts: validated!.counts, failuresZh: ctx.failures,
      safety: { video: videoSafety },
      framesAudio: {
        durationSec, framesFps: settings.frames.fps, frameCount: frames.length, tempPrefix, mediaManifest: manifest,
        audio: {
          step: "audio", model: audioStep.model, escalated: audioStep.escalated, route: audioStep.route, usage: audioStep.usage, modalityTokens: audioStep.modalityTokens,
          finishReason: audioStep.finishReason, rawEvidence: audioStep.rawRef, counts: audioStep.counts, safetyZh: audioStep.safetyZh,
          decodedCounts: { transcript: audioStep.decodedCounts.transcript },
        },
        frames: {
          status: unread ? (batchRecords.length ? "partial" : "unread") : "read", ...(unread ? { reasonZh: unread.reasonZh, unread } : {}),
          batches: batchRecords, safetyZh: framesSafety,
          ...(mergedRef ? { merged: mergedRef } : {}), ...(mergeLog ? { mergeLog } : {}),
        },
      },
      result: validated!.value,
    };
    return await saveParsed(task, record, deps);
  } finally {
    // 只清本次上传的临时媒体（必须在临时根目录下）；JSON 证据从不在此列。清理失败只记日志。
    const deletable = uploaded.filter((name) => name.startsWith(`${COURSE_LECTURE_FRAMES_TEMP_ROOT}/`));
    if (deletable.length) {
      try { await media.deleteTemp(deletable); deps.log(`[courseLectureRead] ${label} 已清理临时媒体 ${deletable.length} 个`); }
      catch (error) { deps.log(`[courseLectureRead] ${label} 临时媒体清理失败（不影响结果，前缀 ${tempPrefix}）：${errText(error).slice(0, 160)}`); }
    }
  }
}

/**
 * 续跑：查本段（同一 keyPrefix = 同模型 / fps / 提示词版本）此前是否整段直读被 SAFETY 拦截过。
 * 认两种证据：新版 `NNN-video-safety-blocked.json`；改版前的 `NNN-vertex|evolink-shotN-rejected.json` 且 reasonZh 为「被拦截（SAFETY）」。
 */
export async function findCourseLectureVideoSafetyPrior(
  keyPrefix: string,
  deps: Pick<CourseLectureRunnerDeps, "listObjectNames" | "readJson">,
): Promise<{ evidence: string; reasonZh: string } | undefined> {
  const names = (await deps.listObjectNames(`${keyPrefix}/attempts/`)).slice().sort();
  const marker = names.find((name) => /\/\d{3}-video-safety-blocked\.json$/.test(name));
  if (marker) {
    const value = (await deps.readJson(marker)) as { reasonZh?: unknown } | null;
    return { evidence: marker, reasonZh: String(value?.reasonZh || "被拦截（SAFETY）") };
  }
  for (const name of names) {
    if (!/\/\d{3}-(?:vertex|evolink)-shot\d+(?:-repair)?-rejected\.json$/.test(name)) continue;
    const value = (await deps.readJson(name)) as { reasonZh?: unknown } | null;
    if (String(value?.reasonZh ?? "") === "被拦截（SAFETY）") return { evidence: name, reasonZh: "被拦截（SAFETY）" };
  }
  return undefined;
}

/* ────────────────── 编排：列举 → 筛选 → 续跑分拣 → 并发读 → 进度 ────────────────── */

export type CourseLectureTrialRow = {
  stem: string; fps: number; status: "read" | "skipped(已有结果)" | "failed"; readMode?: string; route?: string; degraded?: string; model?: string;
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
  const escalation = String(config.safetyEscalationModel ?? COURSE_LECTURE_SAFETY_ESCALATION_MODEL_DEFAULT).trim();
  if (escalation && !isGeminiModelId(escalation)) throw new Error(`safetyEscalationModel 不是合法的 Gemini 模型标识：${escalation}`);
  if (escalation && isGeminiProTierModel(escalation)) warn?.(`[courseLectureRead] 升级模型 ${escalation} 属 Pro 级：Pro 级需用户事先批准`);
  // 升级模型同样经被取代型号别名（站长 2026-12-17：3.8 Flash 已由 Hydrogen 取代）：只决定这次调用送哪个型号。
  const escalationForCall = escalation ? geminiModelForCall(escalation) : "";
  if (escalationForCall !== escalation) warn?.(`[courseLectureRead] 升级模型 ${escalation} 已由新型号取代（站长 2026-12-17 裁定），改用 ${escalationForCall}`);
  return {
    model, modelSource: source, routes: config.routes, thinkingLevel: config.thinkingLevel,
    temperature: config.temperature ?? GEMINI_TRANSCRIPTION_TEMPERATURE,
    maxSegmentSec: config.maxSegmentSec,
    backoffMs: config.backoffMs ?? GEMINI_TWO_HOP_RATE_LIMIT_BACKOFF_MS,
    heartbeatMs: config.heartbeatMs ?? GEMINI_CARBON_HEARTBEAT_TIMEOUT_MS,
    ceilingMs: GEMINI_CARBON_TEXT_TIMEOUT_MS,
    safetyEscalationModel: escalationForCall && escalationForCall !== model ? escalationForCall : null,
    frames: {
      fps: config.framesFallbackFps ?? COURSE_LECTURE_FRAMES_FALLBACK_DEFAULT_FPS,
      maxFrames: config.framesFallbackMaxFramesPerRequest ?? COURSE_LECTURE_FRAMES_MAX_IMAGES_PER_REQUEST,
      maxBytes: config.framesFallbackMaxBytesPerRequest ?? COURSE_LECTURE_FRAMES_DEFAULT_MAX_BYTES_PER_REQUEST,
      maxInputTokens: config.framesFallbackMaxInputTokens ?? COURSE_LECTURE_FRAMES_DEFAULT_MAX_INPUT_TOKENS,
    },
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
  deps.log(`[courseLectureRead] run=${runId} mode=${options.prepareOnly ? "prepare" : config.mode} model=${settings.model}(${settings.modelSource}) fps=${config.fps}${config.compareFps !== undefined ? `/${config.compareFps}` : ""} 并发=${config.concurrency} 通道=${settings.routes.join("→")} 思考=${settings.thinkingLevel} 温度=${settings.temperature} SAFETY 后抽帧=${settings.frames.fps}帧/秒 升级模型=${settings.safetyEscalationModel ?? "无"}`);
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
  const named = new Set<string>(config.mode === "trial" ? [normalizeCourseLectureStem(config.segment!)] : (config.segments ?? []).map(normalizeCourseLectureStem));
  await runCourseLectureWithConcurrency(plan.toRead, config.concurrency, async (task) => {
    if (signal?.aborted) return;
    const row = rows.get(task)!;
    row.status = "running";
    void pushProgress("running");
    try {
      // 续跑：此前整段直读被 SAFETY 拦截过的片直接走抽帧读法；点名重读（segments / trial）从整段直读重新开始。
      const prior = named.has(task.segment.stem.toLowerCase()) ? undefined : await findCourseLectureVideoSafetyPrior(task.keyPrefix, deps);
      const { record, parsedRef } = await readCourseLectureSegment(task, settings, deps, signal, prior ? { priorVideoSafety: prior } : {});
      usageTotal.value = addGeminiUsage(usageTotal.value, record.totalUsage);
      parsedByTask.set(task, { record, objectName: parsedRef.objectName });
      row.status = "done";
      row.route = record.route;
      row.readMode = record.readMode;
      if (record.degraded) row.degraded = record.degraded;
      deps.log(`[courseLectureRead] 完成 ${task.segment.stem}@fps${task.fps} ${record.readMode} ${record.route} in=${record.usage.inputTokens} out=${record.usage.outputTokens} thoughts=${record.usage.thoughtsTokens} 条数=${JSON.stringify(record.counts)}`);
    } catch (error) {
      const reasonZh = redactCourseLectureUrls(error instanceof CourseLectureSegmentFailed ? error.reasonZh : String((error as Error)?.message || error)).slice(0, 300);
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
        stem: task.segment.stem, fps: task.fps, status, readMode: record.readMode ?? "video", route: record.route, degraded: record.degraded, model: record.model,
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
  const header = ["fps", "状态", "读法", "通道", "输入", "其中视频", "其中音频", "其中文字", "输出", "思考", "合计", "耗时s", "逐字稿", "板书", "命盘", "规则", "实例", "存疑"];
  const lines = rows.map((r) => [
    String(r.fps), r.status, r.readMode ?? "-", `${r.route ?? "-"}${r.degraded ? "(降级)" : ""}`,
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
