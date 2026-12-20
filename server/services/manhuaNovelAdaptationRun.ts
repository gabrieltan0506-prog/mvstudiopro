import { createHash, randomUUID } from "node:crypto";
import {
  migrateNovelModelPreference,
  novelLaneOfPreference,
  type NovelGenerationSettings,
  type NovelLane,
  type NovelLegacyModelPreference,
  type NovelModelPreference,
} from "../../shared/novelWorkspace";
import {
  extractFirstChoicePlainText,
  type InvokeResult,
} from "../_core/llm";
import {
  getEvolinkApiKey,
  getOpenRouterChatHeaders,
  OPENROUTER_CHAT_COMPLETIONS_URL,
  EVOLINK_CHAT_COMPLETIONS_URL,
} from "./gpt56CopywritingGateway";
import { getOpenRouterApiKey } from "./openrouterGptImage2";
import {
  GLM_54_EVOLINK_MODEL,
  GLM_54_OPENROUTER_MODEL,
  OPENROUTER_GLM_PROVIDER_LOCK,
} from "./glmModels";
import {
  readGlmSseStream,
  assertSseContentSafety,
  GLM_STREAM_IDLE_TIMEOUT_MS,
} from "./sseChatStream";
import {
  callClaudeOpus,
  claudeOpusConfigured,
  ClaudeOpusError,
  resolveClaudeOpusTierModel,
  type ClaudeOpusRequest,
  type ClaudeOpusResult,
} from "./claudeOpusCall";
import {
  callKnowledgeVertexHydrogen,
  knowledgeHydrogenConfigured,
  knowledgeHydrogenRealDeps,
  KnowledgeHydrogenError,
  KNOWLEDGE_HYDROGEN_VERTEX_MODEL,
  type KnowledgeHydrogenDeps,
  type KnowledgeHydrogenRequest,
  type KnowledgeHydrogenResult,
} from "./knowledgeVertexHydrogen";
import {
  buildNovelizationPrompt,
  novelAdaptationSchema,
  inspectFragmentedDialogue,
  NATURAL_DIALOGUE_RULES,
  type ManhuaNovelAdaptation,
} from "../../shared/manhuaNovelAdaptation";
import type { ManhuaNovelExcerpt } from "../../shared/manhuaNovelSource";
import { parseNovelModelJson } from "../../shared/novelJson";
import { runNovelAdaptationDecisionCheck, type NovelAdaptationDecisionAdvisory } from "./novelAdaptationDecisionCheck";

/**
 * 2026-12-20 站长裁定：小说（小说工作台 + 编剧室小说改编 / 连载扩写）三条线路整组换掉，本层是共用调用层。
 * - 卓越 opus：Claude Opus 5.5 官方 → GLM 5.4（EvoLink → OpenRouter）→ Hydrogen（Vertex）。
 * - 优秀 glm54（含「自动」）：GLM 5.4 EvoLink → OpenRouter → Hydrogen。
 * - 完美 hydrogen：Hydrogen（Vertex，单跳，不走 OpenRouter）→ GLM 5.4 EvoLink → OpenRouter。
 * 换下一跳的条件：明确的拒绝（HTTP 非 2xx，408 / 504 除外；流内错误帧且此前没有任何输出；非流式异常回包；Opus 拒答），
 * 或「写坏」（已完整结束但截断、空回、内容拦截、校验不过）。
 * 不换跳：未决响应（连接超时、断线、缺结束帧、已有输出后的错误帧）——上游可能仍在执行 / 已计费，不重投；证据写入失败也不换跳。
 * 旧偏好值（glm / deepseek / carbon）在入口迁移。返回值带 tier（实际成功的线路），供按实际档位计价。
 */
export type NovelRouteAttempt = {
  attempt: number;
  requestId: string;
  model: string;
  /** anthropic = Opus 官方；vertex = Hydrogen；evolink / openrouter = GLM 5.4。gemini_api 只见于 1111–1219 的旧线路三回执。 */
  gateway: "openrouter" | "evolink" | "gemini_api" | "vertex" | "anthropic";
  /** 这一跳属于哪条线路（旧回执缺省）。 */
  tier?: NovelLane;
};
export type NovelRouteEvent =
  | { phase: "input"; route: NovelRouteAttempt; request: Record<string, unknown> }
  | { phase: "response"; route: NovelRouteAttempt; status: number; contentType: string; raw: string; receivedBytes: number }
  | { phase: "failure"; route: NovelRouteAttempt; message: string; status?: number; receivedBytes: number; willFallback: boolean }
  | { phase: "selected"; route: NovelRouteAttempt };

export type NovelStageTrace = {
  /** 新值或旧值（旧值入口迁移）；缺省 / auto 按优秀档。 */
  modelPreference?: NovelModelPreference | NovelLegacyModelPreference;
  onBytes?: (bytes:number)=>Promise<void>;
  onRaw?: (raw:string)=>Promise<void>;
  onRouteEvent?: (event: NovelRouteEvent) => Promise<void>;
  /** Opus / Hydrogen 每跳 request / raw / parsed 永久证据的落点（raw 在解析之前写；缺省 GCS novel-model-evidence/<日期>/<uuid>/）。 */
  saveEvidence?: (name: string, value: unknown) => Promise<unknown>;
  /** 结果校验：抛错＝写坏，换下一跳（最后一跳仍写坏则整次失败）。json 阶段另有缺省校验：必须能解析出 JSON 对象。 */
  validate?: (text: string) => unknown;
};

export type NovelStageCall = (
  prompt: string,
  json: boolean,
  requestId: string,
  trace?: NovelStageTrace
) => Promise<{ text: string; model: string; settings?: NovelGenerationSettings; route?: NovelRouteAttempt; tier?: NovelLane }>;

/** GLM 5.4 单次输出上限（思考计入；官方上限 131072）。 */
export const NOVEL_GLM54_MAX_TOKENS = 65_536;
/** Opus 5.5 单次输出上限（流式；思考计入）。 */
export const NOVEL_OPUS_MAX_TOKENS = 64_000;
/** Hydrogen 单次输出上限（思考计入）。 */
export const NOVEL_HYDROGEN_MAX_OUTPUT_TOKENS = 65_536;
/** Opus 不支持 response_format：json 阶段靠提示词要求只回 JSON。 */
export const NOVEL_OPUS_JSON_SUFFIX = "\n\n【输出格式】只输出一个合法的 JSON 对象本身：不要代码块标记，不要任何前后说明文字。";
/** 全部线路都失败时给用户的提示：不含模型 / 通道名；明确未扣点、旧稿保留、可重试。 */
export const NOVEL_ALL_ROUTES_FAILED_ZH = "创作线路暂时不可用（已尝试全部备用线路），旧稿保留，本次未扣点，请稍后重试";
/** @deprecated 旧线路三提示（保留导出供旧引用）。 */
export const NOVEL_CARBON_UNAVAILABLE_ZH = NOVEL_ALL_ROUTES_FAILED_ZH;
const NOVEL_PENDING_ZH = "创作模型响应未完成，旧稿保留，未自动重试";

type NovelHop =
  | { tier: "opus"; kind: "opus" }
  | { tier: "glm54"; kind: "chat"; gateway: "evolink" | "openrouter"; model: string }
  | { tier: "hydrogen"; kind: "hydrogen" };
const GLM54_HOPS: NovelHop[] = [
  { tier: "glm54", kind: "chat", gateway: "evolink", model: GLM_54_EVOLINK_MODEL },
  { tier: "glm54", kind: "chat", gateway: "openrouter", model: GLM_54_OPENROUTER_MODEL },
];
const OPUS_HOP: NovelHop = { tier: "opus", kind: "opus" };
const HYDROGEN_HOP: NovelHop = { tier: "hydrogen", kind: "hydrogen" };

/** 各线路的完整跳序（未过滤配置）。 */
export function novelStageHopPlan(preference: unknown): Array<{ tier: NovelLane; gateway: NovelRouteAttempt["gateway"]; model?: string }> {
  return planHops(novelLaneOfPreference(preference)).map(hop =>
    hop.kind === "chat" ? { tier: hop.tier, gateway: hop.gateway, model: hop.model }
      : hop.kind === "opus" ? { tier: hop.tier, gateway: "anthropic" as const } : { tier: hop.tier, gateway: "vertex" as const });
}
function planHops(lane: NovelLane): NovelHop[] {
  if (lane === "opus") return [OPUS_HOP, ...GLM54_HOPS, HYDROGEN_HOP];
  if (lane === "hydrogen") return [HYDROGEN_HOP, ...GLM54_HOPS];
  return [...GLM54_HOPS, HYDROGEN_HOP];
}

export type NovelStageDeps = {
  evolinkKey: () => string;
  openRouterKey: () => string;
  opusConfigured: () => boolean;
  hydrogenConfigured: () => boolean;
  callOpus: (request: ClaudeOpusRequest) => Promise<ClaudeOpusResult>;
  /** fetch 由本层包一层（原始回包先落档再解析）。 */
  callHydrogen: (request: KnowledgeHydrogenRequest, deps: KnowledgeHydrogenDeps) => Promise<KnowledgeHydrogenResult>;
  hydrogenDeps: () => KnowledgeHydrogenDeps;
  defaultSaver: () => Promise<(name: string, value: unknown) => Promise<unknown>>;
};
const realNovelStageDeps: NovelStageDeps = {
  evolinkKey: () => getEvolinkApiKey(),
  openRouterKey: () => getOpenRouterApiKey(),
  opusConfigured: () => claudeOpusConfigured(),
  hydrogenConfigured: () => knowledgeHydrogenConfigured(),
  callOpus: request => callClaudeOpus(request),
  callHydrogen: (request, deps) => callKnowledgeVertexHydrogen(request, deps),
  hydrogenDeps: () => knowledgeHydrogenRealDeps(),
  defaultSaver: async () => {
    const { createGeminiCarbonGcsSaver } = await import("./geminiCarbonCall");
    return createGeminiCarbonGcsSaver(novelModelEvidencePrefix());
  },
};

/** 缺省证据目录（调用方没给落点时）：novel-model-evidence/<日期>/<uuid>。 */
export function novelModelEvidencePrefix(now = new Date()): string {
  return `novel-model-evidence/${now.toISOString().slice(0, 10)}/${randomUUID()}`;
}

async function persistNovelTrace(write: (() => Promise<void>) | undefined) {
  if (!write) return;
  try { await write(); } catch {
    throw evidenceWriteFailed();
  }
}
const evidenceWriteFailed = () => Object.assign(new Error("创作记录保存失败，停止本次生成"), { code: "NOVEL_EVIDENCE_WRITE_FAILED" });

/** 拒绝帧前已有正文、推理或工具输出时，不能把中途错误当成未生成。 */
function streamHasOutput(raw: string): boolean {
  return raw.split(/\r?\n/).some(line => {
    if (!line.trim().startsWith("data:")) return false;
    const data = line.trim().slice(5).trim();
    if (!data || data === "[DONE]") return false;
    try {
      const frame = JSON.parse(data);
      return (frame.choices || []).some((choice: { delta?: Record<string, unknown>; message?: Record<string, unknown> }) =>
        [choice.delta, choice.message].some(value => value &&
          ["content", "reasoning", "reasoning_content", "reasoning_details", "tool_calls", "refusal"].some(key => {
            const output = value[key];
            return typeof output === "string" ? output.length > 0 : Array.isArray(output) ? output.length > 0 : Boolean(output);
          })));
    } catch {
      // 无法核对的数据帧属于未决响应，不能据此重复调用。
      return true;
    }
  });
}

/** 一跳的失败结论：fallback = 可以换下一跳（确定未成 / 写坏）；否则整次失败、不重投。 */
type HopFailure = { error: unknown; fallback: boolean; status?: number; message: string };
/** 写坏（已完整结束，但内容不能用）：一律可换下一跳。 */
class NovelWrittenBadError extends Error {
  constructor(message: string) { super(message); this.name = "NovelWrittenBadError"; }
}

async function runValidate(text: string, json: boolean, validate: NovelStageTrace["validate"]) {
  if (!text.trim()) throw new NovelWrittenBadError("创作结果为空，旧稿保留");
  if (json) {
    let value: unknown;
    try {
      value = parseNovelModelJson(text).value;
    } catch {
      throw new NovelWrittenBadError("创作结果不是完整 JSON，旧稿保留");
    }
    if (!value || typeof value !== "object") throw new NovelWrittenBadError("创作结果不是 JSON 对象，旧稿保留");
  }
  if (validate) {
    try { await validate(text); } catch (error) {
      throw new NovelWrittenBadError(`创作结果未通过校验：${error instanceof Error ? error.message.slice(0, 120) : "格式不符"}`);
    }
  }
}

/** 复用小说调用层；按线路跳序逐跳尝试，确定未成或写坏才换下一跳，未决响应不重投。 */
export function createNovelStageCall(deps: NovelStageDeps = realNovelStageDeps): NovelStageCall {
  return async (prompt, json, requestId, trace) => {
    const lane = novelLaneOfPreference(migrateNovelModelPreference(trace?.modelPreference ?? "auto"));
    const openRouterKey = deps.openRouterKey(), evolinkKey = deps.evolinkKey();
    const hops = planHops(lane).filter(hop =>
      hop.kind === "opus" ? deps.opusConfigured()
        : hop.kind === "hydrogen" ? deps.hydrogenConfigured()
          : hop.gateway === "openrouter" ? Boolean(openRouterKey) : Boolean(evolinkKey));
    if (!hops.length) throw new Error("创作模型尚未连接");
    const emit = (event: NovelRouteEvent) => persistNovelTrace(trace?.onRouteEvent ? () => trace.onRouteEvent!(event) : undefined);
    const stageTag = createHash("sha256").update(requestId).digest("hex").slice(0, 12);
    let saver: ((name: string, value: unknown) => Promise<unknown>) | undefined = trace?.saveEvidence;
    const getSaver = async () => (saver ??= await deps.defaultSaver());
    let last: HopFailure | undefined;
    for (let index = 0; index < hops.length; index++) {
      const hop = hops[index];
      const hasNext = index + 1 < hops.length;
      const route: NovelRouteAttempt = {
        attempt: index + 1,
        requestId: `${requestId}:${index}`,
        model: hop.kind === "chat" ? hop.model : hop.kind === "opus" ? resolveClaudeOpusTierModel() : KNOWLEDGE_HYDROGEN_VERTEX_MODEL,
        gateway: hop.kind === "chat" ? hop.gateway : hop.kind === "opus" ? "anthropic" : "vertex",
        tier: hop.tier,
      };
      const outcome = hop.kind === "chat"
        ? await runChatHop({ hop, route, prompt, json, trace, emit, key: hop.gateway === "openrouter" ? openRouterKey : evolinkKey })
        : hop.kind === "opus"
          ? await runOpusHop({ route, prompt, json, trace, emit, deps, saver: await getSaver(), hopDir: `${stageTag}/${route.attempt}-opus-${randomUUID().slice(0, 8)}` })
          : await runHydrogenHop({ route, prompt, json, trace, emit, deps, saver: await getSaver(), hopDir: `${stageTag}/${route.attempt}-hydrogen-${randomUUID().slice(0, 8)}` });
      if ("text" in outcome) {
        await emit({ phase: "selected", route });
        return { ...outcome, route, tier: hop.tier };
      }
      const willFallback = outcome.fallback && hasNext;
      await emit({ phase: "failure", route, message: outcome.message, status: outcome.status, receivedBytes: outcome.receivedBytes, willFallback });
      last = outcome;
      if (!outcome.fallback) throw outcome.error;
    }
    // 全部跳都确定失败：抛中性提示（不含模型 / 通道名），原始错误挂在 cause。
    throw Object.assign(new Error(NOVEL_ALL_ROUTES_FAILED_ZH), {
      code: "NOVEL_ALL_ROUTES_FAILED",
      retryable: true,
      status: last?.status,
      cause: last?.error,
    });
  };
}

type HopContext = {
  route: NovelRouteAttempt;
  prompt: string;
  json: boolean;
  trace: NovelStageTrace | undefined;
  emit: (event: NovelRouteEvent) => Promise<void>;
};
type HopSuccess = { text: string; model: string; settings: NovelGenerationSettings };
type HopOutcome = HopSuccess | (HopFailure & { receivedBytes: number });

/** GLM 5.4 一跳（EvoLink / OpenRouter，SSE）。 */
async function runChatHop(ctx: HopContext & { hop: Extract<NovelHop, { kind: "chat" }>; key: string }): Promise<HopOutcome> {
  const { hop, route, prompt, json, trace, emit } = ctx;
  const isOpenRouter = hop.gateway === "openrouter";
  const controller = new AbortController();
  const request = {
    model: hop.model,
    messages: [{ role: "user", content: prompt }],
    stream: true,
    max_tokens: NOVEL_GLM54_MAX_TOKENS,
    // GLM 5.4 恒开思考：档位必须显式传（不传按 max 计费），不发 thinking 开关。
    ...(isOpenRouter
      ? { provider: OPENROUTER_GLM_PROVIDER_LOCK, reasoning: { effort: "high" } }
      : { reasoning_effort: "high" }),
    ...(json ? { response_format: { type: "json_object" } } : {}),
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  let responseStatus: number | undefined;
  let contentType = "";
  let receivedBytes = 0;
  let explicitRejection = false;
  let determinate = false;
  let completedRaw: string | undefined;
  let rawBody = "";
  const rawChunks: Buffer[] = [];
  let responseRecorded = false;
  const recordResponse = async () => {
    if (responseRecorded || responseStatus == null) return;
    responseRecorded = true;
    await emit({ phase: "response", route, status: responseStatus, contentType,
      raw: rawBody || Buffer.concat(rawChunks).toString("utf8"), receivedBytes });
  };
  try {
    await emit({ phase: "input", route, request });
    // 只限制等响应头；成功流由原 reader 按真实字节续期。
    timer = setTimeout(() => controller.abort(new Error("模型连接超时")), GLM_STREAM_IDLE_TIMEOUT_MS);
    const response = await fetch(isOpenRouter ? OPENROUTER_CHAT_COMPLETIONS_URL : EVOLINK_CHAT_COMPLETIONS_URL, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${ctx.key}`,
        ...(isOpenRouter ? getOpenRouterChatHeaders() : {}),
        "x-request-id": route.requestId,
      },
      body: JSON.stringify(request),
    });
    responseStatus = response.status;
    contentType = response.headers.get("content-type") || "";
    if (!response.ok) {
      rawBody = await response.text();
      receivedBytes = Buffer.byteLength(rawBody);
      explicitRejection = true;
      throw Object.assign(new Error(`创作模型HTTP ${response.status}`), { status: response.status });
    }
    if (!response.body || !contentType.includes("text/event-stream")) {
      rawBody = await response.text();
      receivedBytes = Buffer.byteLength(rawBody);
      // 非 SSE 回包已完整收到（确定未生成正文）：可换下一跳。
      determinate = true;
      throw new Error("创作模型返回格式异常，旧稿保留");
    }
    clearTimeout(timer);
    const body = response.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, output) {
        rawChunks.push(Buffer.from(chunk));
        receivedBytes += chunk.byteLength;
        output.enqueue(chunk);
      },
    }));
    const raw = await readGlmSseStream(body, 2 * 1024 * 1024, {
      strictCompletion: true,
      onComplete: async raw => {
        completedRaw = raw;
        await persistNovelTrace(trace?.onRaw ? () => trace.onRaw!(raw) : undefined);
      },
      onBytes: trace?.onBytes ? bytes => persistNovelTrace(() => trace.onBytes!(bytes)) : undefined,
      onErrorFrame(error) {
        explicitRejection = true;
        const code = Number(error.code ?? error.status);
        throw Object.assign(new Error("创作模型流返回错误，旧稿保留"), {
          status: Number.isInteger(code) && code >= 400 && code <= 599 ? code : 400,
        });
      },
    });
    const result = JSON.parse(raw) as InvokeResult;
    determinate = true;
    assertSseContentSafety(result.choices?.[0]?.finish_reason);
    if (result.choices?.[0]?.finish_reason !== "stop") throw new NovelWrittenBadError("创作结果未完整结束，旧稿保留");
    const text = extractFirstChoicePlainText(result).trim();
    await runValidate(text, json, trace?.validate);
    await recordResponse();
    return { text, model: result.model || hop.model, settings: { reasoning: "high", maxTokens: NOVEL_GLM54_MAX_TOKENS } };
  } catch (error) {
    controller.abort();
    await recordResponse();
    const failure = error as { code?: string; status?: number; message?: string };
    if (failure.code === "NOVEL_EVIDENCE_WRITE_FAILED") return { error, fallback: false, message: failure.message || "", receivedBytes };
    // 流已完整结束（有结束原因）：截断 / 内容拦截 / 非正常结束都属确定结果，可换下一跳；缺结束帧属未决。
    if (!determinate && completedRaw !== undefined && !explicitRejection) {
      try {
        const reason = (JSON.parse(completedRaw) as InvokeResult).choices?.[0]?.finish_reason;
        determinate = Boolean(reason);
      } catch { /* 未决 */ }
    }
    const status = Number(failure.status);
    const rejectedCleanly = explicitRejection && ![408, 504].includes(status) &&
      !streamHasOutput(rawBody || Buffer.concat(rawChunks).toString("utf8"));
    return { error, fallback: determinate || rejectedCleanly, status: failure.status, message: failure.message || "创作模型调用失败", receivedBytes };
  } finally {
    clearTimeout(timer);
  }
}

/** 一跳的证据落点：名字带跳目录（同一前缀多次调用只增不覆盖）；写失败记旗标，交由调用层按「证据写入失败」停手。 */
function hopEvidence(saver: (name: string, value: unknown) => Promise<unknown>, hopDir: string) {
  const state = { failed: false, lastRaw: "" };
  const save = async (name: string, value: unknown) => {
    if (name === "raw" && value && typeof value === "object" && typeof (value as { text?: unknown }).text === "string")
      state.lastRaw = (value as { text: string }).text;
    try { await saver(`${hopDir}/${name}`, value); } catch (error) {
      state.failed = true;
      throw error;
    }
  };
  return { state, save };
}

/** Opus 5.5 一跳（官方 Messages API，流式）。 */
async function runOpusHop(ctx: HopContext & { deps: NovelStageDeps; saver: (name: string, value: unknown) => Promise<unknown>; hopDir: string }): Promise<HopOutcome> {
  const { route, prompt, json, trace, emit, deps } = ctx;
  const { state, save } = hopEvidence(ctx.saver, ctx.hopDir);
  let traceFailed = false;
  let receivedBytes = 0;
  const content = json ? prompt + NOVEL_OPUS_JSON_SUFFIX : prompt;
  try {
    await emit({ phase: "input", route, request: { model: route.model, maxTokens: NOVEL_OPUS_MAX_TOKENS, effort: "high", stream: true, json, promptSha256: createHash("sha256").update(content).digest("hex"), promptChars: content.length } });
    const result = await deps.callOpus({
      messages: [{ role: "user", content }],
      maxTokens: NOVEL_OPUS_MAX_TOKENS,
      effort: "high",
      saveEvidence: (name, value) => save(name, value),
      onBytes: async bytes => {
        receivedBytes = bytes;
        if (!trace?.onBytes) return;
        try { await trace.onBytes(bytes); } catch (error) { traceFailed = true; throw error; }
      },
    });
    await emit({ phase: "response", route, status: 200, contentType: "text/event-stream", raw: result.rawText, receivedBytes: Buffer.byteLength(result.rawText) });
    await persistNovelTrace(trace?.onRaw ? () => trace.onRaw!(result.rawText) : undefined);
    if (result.stopReason === "max_tokens") throw new NovelWrittenBadError("创作结果超出长度上限被截断，旧稿保留");
    const text = result.text.trim();
    await runValidate(text, json, trace?.validate);
    return { text, model: result.model, settings: { reasoning: "high", maxTokens: NOVEL_OPUS_MAX_TOKENS } };
  } catch (error) {
    if (state.failed || traceFailed || (error as { code?: string })?.code === "NOVEL_EVIDENCE_WRITE_FAILED") {
      const failure = evidenceWriteFailed();
      return { error: failure, fallback: false, message: failure.message, receivedBytes };
    }
    if (error instanceof NovelWrittenBadError) return { error, fallback: true, status: 200, message: error.message, receivedBytes };
    if (error instanceof ClaudeOpusError) {
      if (state.lastRaw) await emit({ phase: "response", route, status: error.status, contentType: "", raw: state.lastRaw, receivedBytes: Buffer.byteLength(state.lastRaw) }).catch(() => undefined);
      // 拒答：不重试同模型，直接换下一跳。
      if (/拒答/.test(error.message)) return { error, fallback: true, status: error.status, message: "创作模型拒绝作答", receivedBytes };
      // 流内错误：此前没有任何正文输出才算确定未成；已有输出属未决（下方）。
      if (/流内错误/.test(error.message)) {
        if (!/content_block_delta/.test(state.lastRaw)) return { error, fallback: true, status: error.status, message: "创作模型流返回错误", receivedBytes };
      } else if (/HTTP \d{3}/.test(error.message) && error.status >= 400 && ![408, 504].includes(error.status)) {
        // HTTP 明确拒绝（408 / 504 无未执行证明，除外）。
        return { error, fallback: true, status: error.status, message: `创作模型HTTP ${error.status}`, receivedBytes };
      }
      // 超时 / 断线 / 缺结束帧 / 已有输出后的错误：未决，不重投。
      const pending = Object.assign(new Error(NOVEL_PENDING_ZH), { status: error.status, cause: error });
      return { error: pending, fallback: false, status: error.status, message: NOVEL_PENDING_ZH, receivedBytes };
    }
    const pending = Object.assign(new Error(NOVEL_PENDING_ZH), { cause: error });
    return { error: pending, fallback: false, message: NOVEL_PENDING_ZH, receivedBytes };
  }
}

/** Hydrogen 一跳（Vertex 单型号；原始回包先落档再解析，解析结果另存）。 */
async function runHydrogenHop(ctx: HopContext & { deps: NovelStageDeps; saver: (name: string, value: unknown) => Promise<unknown>; hopDir: string }): Promise<HopOutcome> {
  const { route, prompt, json, trace, emit, deps } = ctx;
  const { state, save } = hopEvidence(ctx.saver, ctx.hopDir);
  let receivedBytes = 0;
  let status: number | undefined;
  const base = deps.hydrogenDeps();
  const hydrogenDeps: KnowledgeHydrogenDeps = {
    ...base,
    fetch: async (url, init) => {
      await save("request", JSON.parse(String(init?.body ?? "{}")));
      const response = await base.fetch(url, init);
      const text = await response.text();
      status = response.status;
      receivedBytes = Buffer.byteLength(text);
      await save("raw", { status: response.status, text });
      return new Response(text, { status: response.status, headers: response.headers });
    },
  };
  const request: KnowledgeHydrogenRequest = {
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    maxOutputTokens: NOVEL_HYDROGEN_MAX_OUTPUT_TOKENS,
    thinkingLevel: "HIGH",
    ...(json ? { responseMimeType: "application/json" as const } : {}),
    model: KNOWLEDGE_HYDROGEN_VERTEX_MODEL,
  };
  try {
    await emit({ phase: "input", route, request: { model: route.model, maxOutputTokens: request.maxOutputTokens, thinkingLevel: request.thinkingLevel, json, promptSha256: createHash("sha256").update(prompt).digest("hex"), promptChars: prompt.length } });
    const result = await deps.callHydrogen(request, hydrogenDeps);
    await save("parsed", { text: result.text, model: result.model, finishReason: result.finishReason, usage: result.usage });
    await emit({ phase: "response", route, status: 200, contentType: "application/json", raw: result.rawText, receivedBytes });
    await persistNovelTrace(trace?.onBytes ? () => trace.onBytes!(receivedBytes) : undefined);
    await persistNovelTrace(trace?.onRaw ? () => trace.onRaw!(result.rawText) : undefined);
    const text = result.text.trim();
    await runValidate(text, json, trace?.validate);
    return { text, model: result.model || KNOWLEDGE_HYDROGEN_VERTEX_MODEL, settings: { reasoning: "high", maxTokens: NOVEL_HYDROGEN_MAX_OUTPUT_TOKENS } };
  } catch (error) {
    if (state.failed || (error as { code?: string })?.code === "NOVEL_EVIDENCE_WRITE_FAILED") {
      const failure = evidenceWriteFailed();
      return { error: failure, fallback: false, message: failure.message, receivedBytes };
    }
    if (error instanceof NovelWrittenBadError) return { error, fallback: true, status: 200, message: error.message, receivedBytes };
    if (error instanceof KnowledgeHydrogenError) {
      if (state.lastRaw) await emit({ phase: "response", route, status: status ?? error.status, contentType: "application/json", raw: state.lastRaw, receivedBytes }).catch(() => undefined);
      // status 200：截断 / 空回 / 回包不是 JSON＝写坏；HTTP 明确拒绝（408 / 504 除外）可换跳；status 0＝超时 / 断线，未决。
      if (error.status === 200) return { error, fallback: true, status: 200, message: "创作结果不完整", receivedBytes };
      if (error.status >= 400 && ![408, 504].includes(error.status)) return { error, fallback: true, status: error.status, message: `创作模型HTTP ${error.status}`, receivedBytes };
      const pending = Object.assign(new Error(NOVEL_PENDING_ZH), { status: error.status, cause: error });
      return { error: pending, fallback: false, status: error.status, message: NOVEL_PENDING_ZH, receivedBytes };
    }
    const pending = Object.assign(new Error(NOVEL_PENDING_ZH), { cause: error });
    return { error: pending, fallback: false, message: NOVEL_PENDING_ZH, receivedBytes };
  }
}

/** 小说共用调用层（生产依赖）。 */
export const callNovelStage: NovelStageCall = (prompt, json, requestId, trace) =>
  createNovelStageCall()(prompt, json, requestId, trace);

export async function runManhuaNovelAdaptation(
  input: {
    source: ManhuaNovelExcerpt;
    topic: string;
    brief: string;
    template: string;
    episodeCount: number;
    requestId: string;
    scriptPrompt: (novel: ManhuaNovelAdaptation) => string;
    /** 剧本阶段的结构校验（抛错＝写坏，调用层换下一跳）；编剧室传分集完整性检查。 */
    validateScript?: (markdown: string) => unknown;
  },
  call: NovelStageCall = callNovelStage,
  /** 1113 参考自查（NOVEL_ADAPTATION_DECISION_CHECK=1 才执行，缺省关闭）：与剧本阶段并行，永不抛错、不阻断、不改稿、不扣费。 */
  advisoryCheck: typeof runNovelAdaptationDecisionCheck = runNovelAdaptationDecisionCheck
) {
  if (!input.template.trim()) throw new Error("请先选择故事模板");
  const novelPrompt = buildNovelizationPrompt(input);
  // 小说阶段：解析不了或结构不符＝写坏，交调用层换下一跳（碎句另有集中修订，不在这里判）。
  const validateNovel = (text: string) => {
    const parsed = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ""));
    novelAdaptationSchema.parse({ ...(parsed as object), model: "check", sourceSha256: "0".repeat(64), templateSha256: "0".repeat(64) });
  };
  let first = await call(novelPrompt, true, `${input.requestId}:novel`, { validate: validateNovel });
  let data: unknown;
  try {
    data = JSON.parse(first.text.replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch {
    throw new Error("小说返回格式不完整，旧稿保留");
  }
  let novel = novelAdaptationSchema.parse({
    ...(data as object),
    model: first.model,
    sourceSha256: createHash("sha256").update(input.source.text).digest("hex"),
    templateSha256: createHash("sha256").update(input.template).digest("hex"),
  });
  if (inspectFragmentedDialogue(novel.text).fragmented) {
    first = await call(
      novelPrompt +
        "\n【集中修订】下稿几乎全为五字以内碎句。保持事件、人物和模板，重写完整有目的的对话回合，不添加无意义字词凑长度；返回同样JSON。\n" +
        JSON.stringify(novel),
      true,
      `${input.requestId}:novel-repair`,
      { validate: validateNovel }
    );
    let repaired: unknown;
    try {
      repaired = JSON.parse(
        first.text.replace(/^```(?:json)?\s*|\s*```$/g, "")
      );
    } catch {
      throw new Error("小说修订格式不完整，旧稿保留");
    }
    novel = novelAdaptationSchema.parse({
      ...(repaired as object),
      model: first.model,
      sourceSha256: novel.sourceSha256,
      templateSha256: novel.templateSha256,
    });
    if (inspectFragmentedDialogue(novel.text).fragmented)
      throw new Error("小说对白修订仍未通过，旧稿保留，本次未扣点");
  }
  // 小说已定稿：参考自查在后台与剧本阶段并行，结果只附在返回值与证据里，不参与任何通过 / 失败判定。
  const advisory: Promise<NovelAdaptationDecisionAdvisory | null> = Promise.resolve()
    .then(() => advisoryCheck({ source: input.source, novel, requestId: input.requestId }))
    .catch(() => null);
  const scriptPrompt =
    input.scriptPrompt(novel) +
    "\n\n【对白质量复核】\n" +
    NATURAL_DIALOGUE_RULES;
  const scriptTrace = input.validateScript ? { validate: input.validateScript } : undefined;
  let second = await call(scriptPrompt, false, `${input.requestId}:script`, scriptTrace);
  if (inspectFragmentedDialogue(second.text).fragmented) {
    second = await call(
      scriptPrompt +
        "\n【集中修订】下稿几乎全是碎句。保留完整分集结构、时长、事件和表演，按模板改好自然对话；不要动标明锁定的旧段。返回完整修订稿。\n" +
        JSON.stringify(second.text),
      false,
      `${input.requestId}:script-repair`,
      scriptTrace
    );
    if (inspectFragmentedDialogue(second.text).fragmented)
      throw new Error("剧情对白修订仍未通过，旧稿保留，本次未扣点");
  }
  const adaptationAdvisory = await advisory;
  return { markdown: second.text, novel, scriptModel: second.model, ...(adaptationAdvisory ? { adaptationAdvisory } : {}) };
}
