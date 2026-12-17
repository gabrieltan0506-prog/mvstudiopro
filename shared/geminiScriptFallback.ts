import { geminiModelDomainDefault, resolveGeminiModel, type GeminiModelEnv } from "./geminiModelConfig";

/**
 * Canvas geminiScript：Pro 瞬时 503/429 时回退 Flash（角色卡历史上易挂）。
 * 主路径与回退都走 **Vertex IAM**（`aiplatform` + Bearer），禁止改成 `GEMINI_API_KEY` /
 * `generativelanguage`。密钥在 Fly，不在本机。
 * 对外错误文案仍只说「算力紧张」，不泄漏模型名。
 */

/** 画布文案主模型缺省：取领域 geminiScript 的领域缺省（2026-12-17 起 gemini-4-neon，此前写死 3.1 Pro Preview）。 */
export const GEMINI_SCRIPT_DEFAULT_MODEL = geminiModelDomainDefault("geminiScript");
/**
 * 备援模型在 env 全未设时的缺省（领域 geminiScriptFallback 无领域缺省 = 全局兜底 gemini-4-hydrogen）。
 * 2026-12-17 前写死 gemini-3-flash-preview；实际备援以 resolveGeminiScriptFallbackModel 现读 env 为准。
 */
export const GEMINI_SCRIPT_FALLBACK_MODEL = geminiModelDomainDefault("geminiScriptFallback");

/**
 * 高档主模型（3.1 Pro 系，或 2026-12-17 起接替它的 gemini-4-neon）失败后可换的备援模型
 * （不写死，领域 geminiScriptFallback：GEMINI_SCRIPT_FALLBACK_MODEL → GEMINI_DEFAULT_MODEL → gemini-4-hydrogen）；其余不换，避免无意义二次请求。
 */
export function resolveGeminiScriptFallbackModel(primary: string | undefined | null, env?: GeminiModelEnv): string | null {
  const m = String(primary || "").trim();
  if (!m) return resolveGeminiModel("geminiScriptFallback", env);
  if (/gemini-3\.1.*pro/i.test(m) || /^gemini-3\.1-pro/i.test(m) || /^gemini-4-neon(?:-|$)/i.test(m)) {
    return resolveGeminiModel("geminiScriptFallback", env);
  }
  return null;
}
