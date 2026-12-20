/**
 * Claude Opus 5.5 官方直连（2026-12-20 站长裁定：图文手册卓越档、小说卓越档；只走官方 Messages API）。
 *
 * - 型号不写死：env CLAUDE_OPUS_TIER_MODEL，缺省 claude-opus-5-5（不读 ANTHROPIC_MODEL，那是旧调用层的全局覆盖）。
 * - 请求体复用调用层 buildAnthropicRequestBody（system 顶层、图片 URL 块、不带采样参数、effort 走 output_config）；这里只加流式。
 * - 流式 SSE：长稿不被非流式总时限掐断；空闲超时内没有任何帧即中止。原始 SSE 在解析之前交给 saveEvidence 落档。
 * - 失败如实抛 ClaudeOpusError（status / retryable），由调用方按裁定落到 GLM 5.4 → Hydrogen；本层不静默换模型。
 * - 凭证只读服务端环境 ANTHROPIC_API_KEY。
 */
import { buildAnthropicRequestBody, type Message } from "../_core/llm";

export const CLAUDE_OPUS_TIER_MODEL_ENV = "CLAUDE_OPUS_TIER_MODEL" as const;
export const CLAUDE_OPUS_TIER_MODEL_DEFAULT = "claude-opus-5-5" as const;
/** 官方目录价（美元 / 百万 token，2026-12 核对）；仅用于成本展示，不参与扣费。 */
export const CLAUDE_OPUS_PRICE_USD_PER_M = { input: 4, output: 20 } as const;
/** 同步 Messages API 单次输出上限。 */
export const CLAUDE_OPUS_MAX_OUTPUT_TOKENS = 128_000;
export const CLAUDE_OPUS_IDLE_TIMEOUT_MS = 180_000;
const MESSAGES_URL = "https://api.anthropic.com/v1/messages";

export function resolveClaudeOpusTierModel(env: Record<string, string | undefined> = process.env): string {
  const value = String(env[CLAUDE_OPUS_TIER_MODEL_ENV] || "").trim();
  return /^claude-[a-z0-9][a-z0-9.-]{0,62}$/.test(value) ? value : CLAUDE_OPUS_TIER_MODEL_DEFAULT;
}

export function claudeOpusConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(String(env.ANTHROPIC_API_KEY || "").trim());
}

export class ClaudeOpusError extends Error {
  constructor(message: string, readonly status: number, readonly retryable: boolean) {
    super(message);
    this.name = "ClaudeOpusError";
  }
}

export type ClaudeOpusRequest = {
  /** OpenAI 形消息（system 可在内；图片用 image_url 块，https 地址）。 */
  messages: Message[];
  maxTokens?: number;
  effort?: "low" | "medium" | "high" | "xhigh" | "max";
  signal?: AbortSignal;
  /** 总时限；缺省不设（靠空闲超时）。 */
  timeoutMs?: number;
  idleTimeoutMs?: number;
  model?: string;
  /** request / raw / parsed 证据落点；raw 在解析之前调用。抛错即中止本次调用。 */
  saveEvidence?: (name: "request" | "raw" | "parsed", value: unknown) => Promise<unknown>;
  onBytes?: (bytes: number) => void | Promise<void>;
};

export type ClaudeOpusResult = {
  text: string;
  model: string;
  gateway: "anthropic";
  stopReason: string | null;
  usage: { inputTokens: number; outputTokens: number };
  /** 上游原始 SSE 文本。 */
  rawText: string;
};

type Deps = { fetch: typeof fetch; apiKey: () => string };
const realDeps = (): Deps => ({
  fetch: (...args) => fetch(...args),
  apiKey: () => {
    const key = String(process.env.ANTHROPIC_API_KEY || "").trim();
    if (!key) throw new ClaudeOpusError("missing_env_ANTHROPIC_API_KEY", 0, false);
    return key;
  },
});

export function buildClaudeOpusBody(request: ClaudeOpusRequest): Record<string, unknown> {
  const model = request.model || resolveClaudeOpusTierModel();
  const body = buildAnthropicRequestBody(
    { messages: request.messages, maxTokens: request.maxTokens, reasoningEffort: request.effort },
    model,
  );
  // buildAnthropicRequestBody 的上限按非流式定（64k）；流式放到官方同步上限。
  if (typeof request.maxTokens === "number" && Number.isFinite(request.maxTokens) && request.maxTokens > 0) {
    body.max_tokens = Math.min(CLAUDE_OPUS_MAX_OUTPUT_TOKENS, Math.max(Number(body.max_tokens) || 0, Math.floor(request.maxTokens)));
  }
  // 站长 2026-12-20：拒答就换模型——不让官方自动换别的 Claude 型号重跑，拒答如实返回，由调用方落 GLM 5.4。
  const { fallbacks: _fallbacks, ...rest } = body;
  return { ...rest, stream: true };
}

/** 解析官方 SSE：拼正文、取用量与停止原因；流内 error 事件抛错。 */
export function parseClaudeOpusSse(rawText: string): Omit<ClaudeOpusResult, "gateway" | "rawText"> {
  let text = "";
  let model = "";
  let stopReason: string | null = null;
  let inputTokens = 0;
  let outputTokens = 0;
  let sawStop = false;
  for (const line of rawText.split(/\r?\n/)) {
    if (!line.startsWith("data:")) continue;
    const data = line.slice(5).trim();
    if (!data) continue;
    let frame: any;
    try { frame = JSON.parse(data); } catch { continue; }
    if (frame?.type === "error") {
      const type = String(frame.error?.type || "error");
      throw new ClaudeOpusError(`Claude 流内错误：${type}`, type === "overloaded_error" ? 529 : 500, type !== "invalid_request_error");
    }
    if (frame?.type === "message_start") {
      model = String(frame.message?.model || "");
      inputTokens = Number(frame.message?.usage?.input_tokens) || 0;
      outputTokens = Number(frame.message?.usage?.output_tokens) || 0;
    } else if (frame?.type === "content_block_delta" && frame.delta?.type === "text_delta" && typeof frame.delta.text === "string") {
      text += frame.delta.text;
    } else if (frame?.type === "message_delta") {
      if (frame.delta?.stop_reason !== undefined) stopReason = frame.delta.stop_reason === null ? null : String(frame.delta.stop_reason);
      if (Number.isFinite(Number(frame.usage?.output_tokens))) outputTokens = Number(frame.usage.output_tokens);
      if (Number.isFinite(Number(frame.usage?.input_tokens)) && Number(frame.usage.input_tokens) > 0) inputTokens = Number(frame.usage.input_tokens);
    } else if (frame?.type === "message_stop") {
      sawStop = true;
    }
  }
  if (!sawStop) throw new ClaudeOpusError("Claude 流未正常结束", 200, true);
  return { text, model, stopReason, usage: { inputTokens, outputTokens } };
}

export async function callClaudeOpus(request: ClaudeOpusRequest, deps: Deps = realDeps()): Promise<ClaudeOpusResult> {
  const body = buildClaudeOpusBody(request);
  const apiKey = deps.apiKey();
  await request.saveEvidence?.("request", body);
  const controller = new AbortController();
  const onAbort = () => controller.abort(request.signal?.reason);
  if (request.signal?.aborted) onAbort(); else request.signal?.addEventListener("abort", onAbort, { once: true });
  const idleMs = request.idleTimeoutMs ?? CLAUDE_OPUS_IDLE_TIMEOUT_MS;
  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  let timedOut = false;
  const armIdle = () => {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => { timedOut = true; controller.abort(); }, idleMs);
  };
  const totalTimer = request.timeoutMs && request.timeoutMs > 0
    ? setTimeout(() => { timedOut = true; controller.abort(); }, request.timeoutMs)
    : undefined;
  let rawText = "";
  try {
    armIdle();
    const response = await deps.fetch(MESSAGES_URL, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      signal: controller.signal,
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      await request.saveEvidence?.("raw", { status: response.status, text: errorText });
      throw new ClaudeOpusError(`Claude HTTP ${response.status}`, response.status, response.status === 408 || response.status === 429 || response.status >= 500);
    }
    if (!response.body) throw new ClaudeOpusError("Claude 回包没有正文流", response.status, true);
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let bytes = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      armIdle();
      bytes += value.byteLength;
      rawText += decoder.decode(value, { stream: true });
      await request.onBytes?.(bytes);
    }
    rawText += decoder.decode();
    // 原始回包先落档，再解析。
    await request.saveEvidence?.("raw", { status: response.status, text: rawText });
    const parsed = parseClaudeOpusSse(rawText);
    await request.saveEvidence?.("parsed", parsed);
    if (parsed.stopReason === "refusal") throw new ClaudeOpusError("Claude 安全分类器拒答", 200, false);
    // 只收所请求的型号：回包自报别的型号一律当失败，交调用方换下一跳。
    if (parsed.model && !parsed.model.startsWith(String(body.model))) throw new ClaudeOpusError("Claude 回包型号与请求不符", 200, false);
    return { ...parsed, model: parsed.model || String(body.model), gateway: "anthropic", rawText };
  } catch (error) {
    if (error instanceof ClaudeOpusError) throw error;
    if (request.signal?.aborted) throw error;
    if (timedOut) {
      // 已收到的半截流也是证据。
      if (rawText) await request.saveEvidence?.("raw", { status: 0, partial: true, text: rawText }).catch(() => undefined);
      throw new ClaudeOpusError("Claude 请求超时", 0, true);
    }
    throw new ClaudeOpusError(`Claude 请求失败：${error instanceof Error ? error.message.slice(0, 160) : "未知错误"}`, 0, true);
  } finally {
    if (idleTimer) clearTimeout(idleTimer);
    if (totalTimer) clearTimeout(totalTimer);
    request.signal?.removeEventListener("abort", onAbort);
  }
}
