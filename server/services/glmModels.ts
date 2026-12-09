/**
 * GLM 5.3 系列的**唯一**模型名与供应商锁定定义（0911 用户令）。
 *
 * 背景：`deepseek/deepseek-v4-pro-0813` 三天后下架，全站调用它的地方一律换成 GLM 5.3；
 * OpenRouter 侧同一 slug 会被路由到二十多家转售方，参数支持与产出质量不一致，
 * 所以主路锁 Z.AI 自营（allow_fallbacks:false ——宁可这跳直接失败换下一家，也不静默落到别家），
 * 换不动再落 EvoLink 的同款 `glm-5.3`。
 *
 * 参数契约（EvoLink 官方文档）：glm-5.3 / glm-5.3-flash **恒开思考、关不掉**，
 * reasoning_effort 只有 low / high / max 真正生效（medium→high、xhigh→max、minimal/none→low，
 * 不报错但会被降级）；输出上限 131,072（思维链计入）；只有 glm-5.3-flash 吃图。
 *
 * 只走这两家：OpenRouter（锁 Z.AI 自营）与 EvoLink。阿里云百炼的智谱 GLM 不接（0911 用户令）。
 *
 * @see https://evolink.ai/docs/en/api-manual/language-series/glm/chat-completions/chat-completions-reference
 */

/** OpenRouter 主路（文本旗舰，131 万上下文） */
export const GLM_53_OPENROUTER_MODEL = "z-ai/glm-5.3" as const;
/** EvoLink 兜底（同款文本旗舰） */
export const GLM_53_EVOLINK_MODEL = "glm-5.3" as const;
/** 原生视觉的 Flash 版（读图链用） */
export const GLM_53_FLASH_OPENROUTER_MODEL = "z-ai/glm-5.3-flash" as const;
export const GLM_53_FLASH_EVOLINK_MODEL = "glm-5.3-flash" as const;

/** 顾问 FlashX 高速版本；保留其他业务的 Flash 标识。 */
export const GLM_53_FLASHX_OPENROUTER_MODEL = "z-ai/glm-5.3-flashx" as const;
export const GLM_53_FLASHX_EVOLINK_MODEL = "glm-5.3-flashx" as const;

/**
 * GLM 5.4（2026-12-09 站长裁定：图文手册标准档与各段兜底）。
 * 一律 EvoLink 优先、OpenRouter 在后；恒开思考、reasoning_effort 只认 low/high/max，
 * 不传按 max 计费 → 每个调用点必须显式传；不要传 thinking.type=disabled。
 * 吃图（image_url HTTPS）、上下文 1M、max_tokens ≤ 131072（思考计入）。
 */
export const GLM_54_EVOLINK_MODEL = "glm-5.4" as const;
export const GLM_54_OPENROUTER_MODEL = "z-ai/glm-5.4" as const;

/** OpenRouter 上把 GLM 锁到 Z.AI 自营 */
export const OPENROUTER_GLM_PROVIDER_LOCK = {
  order: ["Z.AI"],
  allow_fallbacks: false,
  require_parameters: true,
} as const;

/** OpenRouter 上把 DeepSeek 锁到 DeepSeek 自营 */
export const OPENROUTER_DEEPSEEK_PROVIDER_LOCK = {
  order: ["DeepSeek"],
  allow_fallbacks: false,
} as const;

/** 这个模型名是不是 GLM 5.3 系（含 flash、含 EvoLink 与 OpenRouter 两种写法） */
export function isGlm53Model(modelId?: string | null): boolean {
  const v = String(modelId || "").trim().toLowerCase();
  return v === GLM_53_OPENROUTER_MODEL || v === GLM_53_EVOLINK_MODEL
    || v === GLM_53_FLASH_OPENROUTER_MODEL || v === GLM_53_FLASH_EVOLINK_MODEL
    || v === GLM_53_FLASHX_OPENROUTER_MODEL || v === GLM_53_FLASHX_EVOLINK_MODEL;
}

/** GLM 5.4（EvoLink 与 OpenRouter 两种写法） */
export function isGlm54Model(modelId?: string | null): boolean {
  const v = String(modelId || "").trim().toLowerCase();
  return v === GLM_54_EVOLINK_MODEL || v === GLM_54_OPENROUTER_MODEL;
}

/** 恒开思考、关不掉的 GLM（5.3 系 + 5.4）；思考档映射一律用 glm53ReasoningEffort */
export function isGlmAlwaysThinkingModel(modelId?: string | null): boolean {
  return isGlm53Model(modelId) || isGlm54Model(modelId);
}

/** GLM 5.3 / 5.4 的思考档：只有 low/high/max 真正生效，其余一律按 high 发 */
export function glm53ReasoningEffort(requested?: string | null): "low" | "high" | "max" {
  const v = String(requested || "").trim().toLowerCase();
  return v === "low" || v === "max" ? v : "high";
}
