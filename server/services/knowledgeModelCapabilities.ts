import {
  GLM_54_EVOLINK_MODEL,
  GLM_54_OPENROUTER_MODEL,
  GLM_53_FLASHX_OPENROUTER_MODEL,
  GLM_53_FLASHX_EVOLINK_MODEL,
  OPENROUTER_DEEPSEEK_PROVIDER_LOCK,
  OPENROUTER_GLM_PROVIDER_LOCK,
} from "./glmModels";
import {
  KNOWLEDGE_HYDROGEN_CONTEXT_TOKENS,
  KNOWLEDGE_HYDROGEN_MAX_OUTPUT_TOKENS,
  KNOWLEDGE_VERTEX_GEMINI_CHAIN,
} from "./knowledgeVertexHydrogen";

export const KNOWLEDGE_DEEPSEEK_OPENROUTER_MODEL = "deepseek/deepseek-v4.1-flash-1017";
export const KNOWLEDGE_DEEPSEEK_EVOLINK_MODEL = "deepseek-v4.1-flash-1017";
// 不设应用层输出额度；实际发送前按模型容量和剩余上下文收敛。
export const KNOWLEDGE_UNCAPPED_OUTPUT_REQUEST = Number.MAX_SAFE_INTEGER;
export type KnowledgeModelChannel = "openrouter" | "evolink";
/** Hydrogen 只走 Vertex；不并入 KnowledgeModelChannel（那是 OpenRouter/EvoLink 双通道分流用的）。 */
export type KnowledgeModelCapabilityChannel = KnowledgeModelChannel | "vertex";
export type KnowledgePublicationRoute = { id: string; channel: KnowledgeModelChannel; model: string };

/** 优良档 Hydrogen（Vertex）回执 ID；与历史只读的 "vertex" 回执分开，避免旧回执被当成 Hydrogen 回放。 */
export const KNOWLEDGE_HYDROGEN_ROUTE_ID = "hydrogen-vertex" as const;
/** 追加裁定：Hydrogen 失败先 Neon、再 Carbon（同为 Vertex）；实际成功型号各记各的回执 ID。 */
export const KNOWLEDGE_NEON_ROUTE_ID = "neon-vertex" as const;
export const KNOWLEDGE_CARBON_ROUTE_ID = "carbon-vertex" as const;
export const KNOWLEDGE_VERTEX_GEMINI_ROUTE_IDS = [KNOWLEDGE_HYDROGEN_ROUTE_ID, KNOWLEDGE_NEON_ROUTE_ID, KNOWLEDGE_CARBON_ROUTE_ID] as const;
export function isKnowledgeVertexGeminiModel(model: string): boolean {
  return (KNOWLEDGE_VERTEX_GEMINI_CHAIN as readonly string[]).includes(model);
}
/**
 * 卓越档 Claude Opus 5.5（站长 2026-12-20）：只走官方 API（通道名 anthropic，凭证只在服务端）。
 * 付费出口白名单只认这一个型号，不因 env 覆盖增加模型。上下文按 1M 计（未实测；超出时上游 4xx，按明确失败切 GLM 5.4）。
 */
export const KNOWLEDGE_OPUS55_MODEL = "claude-opus-5-5" as const;
export const KNOWLEDGE_OPUS55_CONTEXT_TOKENS = 1_000_000;
export const KNOWLEDGE_OPUS55_MAX_OUTPUT_TOKENS = 128_000;
/** 首发 + 3 次重试（同 GLM 5.4 路由位规矩）；回执 ID 新起，不与旧「超凡」claude-opus-5 混用。 */
export const KNOWLEDGE_OPUS55_ROUTE_IDS = ["opus55-anthropic", "opus55-anthropic-retry-1", "opus55-anthropic-retry-2", "opus55-anthropic-retry-3"] as const;
export function isKnowledgeOpusModel(model: string): boolean {
  return model === KNOWLEDGE_OPUS55_MODEL;
}
/**
 * Anthropic 官方通道回包自报的型号：只认 Opus 5.5（含带日期后缀的快照名，与 claudeOpusCall 的核对一致）。
 * 12-20 起不再送官方 fallbacks，拒答与型号不符都由调用层抛错、换下一跳；别的 Claude 型号一律判型号不符。
 */
export function isKnowledgeAnthropicReturnedModel(model: string): boolean {
  return model === KNOWLEDGE_OPUS55_MODEL || model.startsWith(`${KNOWLEDGE_OPUS55_MODEL}-`);
}

function routesFor(family: "deepseek" | "glm" | "glm54", providers: readonly KnowledgeModelChannel[]): KnowledgePublicationRoute[] {
  return providers.flatMap(provider => Array.from({ length: 4 }, (_, attempt) => ({
    id: `${family === "glm" ? "glm-" : family === "glm54" ? "glm54-" : ""}${provider}${attempt === 0 ? "" : `-retry-${attempt}`}`,
    channel: provider,
    model: family === "deepseek"
      ? (provider === "openrouter" ? KNOWLEDGE_DEEPSEEK_OPENROUTER_MODEL : KNOWLEDGE_DEEPSEEK_EVOLINK_MODEL)
      : family === "glm"
        ? (provider === "openrouter" ? GLM_53_FLASHX_OPENROUTER_MODEL : GLM_53_FLASHX_EVOLINK_MODEL)
        : (provider === "openrouter" ? GLM_54_OPENROUTER_MODEL : GLM_54_EVOLINK_MODEL),
  })));
}

/**
 * 2026-12-09：审校 / 顾问的 OpenRouter·EvoLink 路由只剩 GLM 5.4（DeepSeek、FlashX 退出）。
 * 同一通道首次加最多三次重试，耗尽后才切另一通道。指定 channel 时该通道先（并行分流用）；
 * 不指定时的默认顺序 = EvoLink 先、OpenRouter 后（GLM 一律 EvoLink 优先）。
 * 优良档的 Hydrogen（Vertex）在这些路由之前由调用方先打，失败才进这里。
 */
export function knowledgePublicationRoutesForChannel(channel: KnowledgeModelChannel): KnowledgePublicationRoute[] {
  const alternate: KnowledgeModelChannel = channel === "openrouter" ? "evolink" : "openrouter";
  return routesFor("glm54", [channel, alternate]);
}

export const KNOWLEDGE_PUBLICATION_ROUTE_ORDER = knowledgePublicationRoutesForChannel("evolink");
/** 12-09 前的 DeepSeek / GLM 5.3 FlashX 路由：只供旧回执回放与核对，不再用于新调用。 */
export const KNOWLEDGE_PUBLICATION_LEGACY_ROUTES: readonly KnowledgePublicationRoute[] = [
  ...routesFor("deepseek", ["openrouter", "evolink"]),
  ...routesFor("glm", ["openrouter", "evolink"]),
];
// 包含现行路由与旧路由全部ID；恢复时先回放已有成功/未知回执。
export const KNOWLEDGE_PUBLICATION_ALL_ROUTES: readonly KnowledgePublicationRoute[] = [
  ...KNOWLEDGE_PUBLICATION_ROUTE_ORDER,
  ...KNOWLEDGE_PUBLICATION_LEGACY_ROUTES,
];
export const KNOWLEDGE_PUBLICATION_RECEIPT_ROUTES = [
  ...KNOWLEDGE_OPUS55_ROUTE_IDS,
  ...KNOWLEDGE_VERTEX_GEMINI_ROUTE_IDS,
  ...KNOWLEDGE_PUBLICATION_ALL_ROUTES.map(route => route.id),
  "vertex", // 只读历史未知回执，不再调用。
] as const;

/**
 * 2026-11-06 核对官方文档及自营端点；EvoLink 的 DeepSeek 按十进制 384000 限制。
 * 2026-11-09 复核：OpenRouter DeepSeek 自营端点 max_completion_tokens=393216（与此处一致，非误配）。
 * vision：OpenRouter 模型表 DeepSeek V4.1 Flash 与 GLM 5.3 FlashX 均 text+image；EvoLink 文档两者均支持 image_url（公网 URL 须 60s 内拉完）。
 * 审校链模型/通道顺序由请求的 executionFamily/executionChannel 决定（见 knowledgePublicationAdvisor：GLM@EvoLink→GLM@OR→DeepSeek@EvoLink→DeepSeek@OR）。
 */
export function knowledgeModelCapabilities(model: string, channel: KnowledgeModelCapabilityChannel) {
  // Hydrogen / Neon / Carbon：上下文 1M、输出上限 65536、吃图，只走 Vertex
  if (isKnowledgeVertexGeminiModel(model)) {
    if (channel !== "vertex") throw new Error(`${model} 只走 Vertex`);
    return {
      model,
      contextTokens: KNOWLEDGE_HYDROGEN_CONTEXT_TOKENS,
      outputTokens: KNOWLEDGE_HYDROGEN_MAX_OUTPUT_TOKENS,
      provider: null,
      vision: true,
    };
  }
  if (channel === "vertex") throw new Error("Vertex 通道只接 Gemini 4 Hydrogen / Neon / Carbon");
  // 12-09：GLM 5.4（EvoLink 官方文档：上下文 1M、max_tokens ≤ 131072 含思考、吃 image_url）
  if ([GLM_54_EVOLINK_MODEL, GLM_54_OPENROUTER_MODEL].includes(model as typeof GLM_54_EVOLINK_MODEL)) {
    return {
      model: channel === "openrouter" ? GLM_54_OPENROUTER_MODEL : GLM_54_EVOLINK_MODEL,
      contextTokens: 1_000_000,
      outputTokens: 131_072,
      provider: OPENROUTER_GLM_PROVIDER_LOCK,
      vision: true,
    };
  }
  if (["deepseek-v4.1-flash", KNOWLEDGE_DEEPSEEK_EVOLINK_MODEL, KNOWLEDGE_DEEPSEEK_OPENROUTER_MODEL].includes(model)) {
    return {
      model: channel === "openrouter" ? KNOWLEDGE_DEEPSEEK_OPENROUTER_MODEL : KNOWLEDGE_DEEPSEEK_EVOLINK_MODEL,
      contextTokens: channel === "openrouter" ? 1_048_576 : 1_000_000,
      outputTokens: channel === "openrouter" ? 393_216 : 384_000,
      provider: OPENROUTER_DEEPSEEK_PROVIDER_LOCK,
      vision: true,
    };
  }
  if (["glm-5.3-flash", GLM_53_FLASHX_EVOLINK_MODEL, GLM_53_FLASHX_OPENROUTER_MODEL].includes(model)) {
    return {
      model: channel === "openrouter" ? GLM_53_FLASHX_OPENROUTER_MODEL : GLM_53_FLASHX_EVOLINK_MODEL,
      contextTokens: channel === "openrouter" ? 1_048_576 : 1_000_000,
      outputTokens: 131_072,
      provider: OPENROUTER_GLM_PROVIDER_LOCK,
      vision: true,
    };
  }
  throw new Error("图文整理仅支持 GLM 5.4、Gemini 4 Hydrogen（及旧稿的 DeepSeek V4.1 Flash 1017 / GLM 5.3 FlashX）");
}

export function knowledgeOutputBudget(model: string, channel: KnowledgeModelCapabilityChannel, requested: number, inputTokens = 0) {
  if (!Number.isFinite(requested) || requested < 1 || !Number.isFinite(inputTokens) || inputTokens < 0)
    throw new Error("图文整理容量参数无效，未提交请求");
  const limits = knowledgeModelCapabilities(model, channel);
  const available = limits.contextTokens - Math.ceil(inputTokens);
  if (available < 1) throw new Error("本批原稿超过模型上下文容量，请拆分后再整理；未截断原文");
  return Math.min(Math.floor(requested), limits.outputTokens, available);
}
