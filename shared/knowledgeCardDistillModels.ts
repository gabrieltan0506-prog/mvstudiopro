/**
 * 图文手册前台三档（2026-12-09 站长裁定两档；2026-12-20 加卓越档）：
 * - 标准 = GLM 5.4（`glm-5.4`）
 * - 优良 = Gemini 4 Hydrogen（`gemini-4-hydrogen`，只走 Vertex；打不通落 GLM 5.4）
 * - 卓越 = Claude Opus 5.5（`claude-opus-5-5`，官方 API；失败落 GLM 5.4 → Gemini 4 Hydrogen）
 * 档位只决定「统稿、派生精华版、审校、对话顾问」四段由谁做；分段读档各档固定 GLM 5.3 FlashX → GLM 5.4；
 * 联网检索各档一律只走 Vertex Hydrogen。
 * 旧档位 ID（deepseek-v4.1-flash-1017 / glm-5.3-flashx）仍接受：新请求迁到新档，旧回执与旧稿按原 ID 结算、可读。
 */

/** 标准档：GLM 5.4（EvoLink id；OpenRouter 侧 z-ai/glm-5.4） */
export const KNOWLEDGE_CARD_DISTILL_MODEL_GLM54 = "glm-5.4" as const;
/** 优良档：Gemini 4 Hydrogen（Vertex） */
export const KNOWLEDGE_CARD_DISTILL_MODEL_HYDROGEN = "gemini-4-hydrogen" as const;
/** 卓越档：Claude Opus 5.5（官方 API，2026-12-20 站长裁定）。与已下架的旧「超凡」claude-opus-5 不是同一档。 */
export const KNOWLEDGE_CARD_DISTILL_MODEL_OPUS55 = "claude-opus-5-5" as const;

/** 旧标准档 DeepSeek V4.1 Flash 1017：已退出档位与读档，只作旧 ID（新请求迁到 GLM 5.4） */
export const KNOWLEDGE_CARD_DISTILL_MODEL_DEEPSEEK = "deepseek-v4.1-flash-1017" as const;
/** GLM 5.3 FlashX：旧优良档 ID（新请求迁到 Hydrogen）；仍是分段读档内部固定型号 */
export const KNOWLEDGE_CARD_DISTILL_MODEL_GLM = "glm-5.3-flashx" as const;
/** @deprecated 旧 DeepSeek V4 Flash（0911 换 V4.1）；resolve 时迁到 V4.1 */
export const KNOWLEDGE_CARD_DISTILL_MODEL_DEEPSEEK_V4 = "deepseek-v4-flash" as const;
/** @deprecated GPT-5.6 Sol 已下架（0910 用户令：不要用 Sol）；resolve 时迁到 DeepSeek */
export const KNOWLEDGE_CARD_DISTILL_MODEL_SOL = "gpt-5.6-sol" as const;

/** @deprecated 旧默认 Terra；resolve 时迁到 DeepSeek */
export const KNOWLEDGE_CARD_DISTILL_MODEL_TERRA = "gpt-5.6-terra" as const;
/** @deprecated 旧「超凡」档（Claude Opus 5）已下架；resolve 时迁到标准档（GLM 5.4），历史页价 36/29 不变。不是卓越档 claude-opus-5-5。 */
export const KNOWLEDGE_CARD_DISTILL_MODEL_CLAUDE_RETIRED = "claude-opus-5" as const;
/** @deprecated 旧「均衡」档（Kimi K3）已下架；resolve 时迁到 DeepSeek */
export const KNOWLEDGE_CARD_DISTILL_MODEL_KIMI_RETIRED = "moonshotai/kimi-k3" as const;

/** 所有仍接受的输入 id（含已下架旧值，供路由 schema 与迁移用） */
export const KNOWLEDGE_CARD_DISTILL_MODEL_ACCEPTED_INPUTS = [
  KNOWLEDGE_CARD_DISTILL_MODEL_GLM54,
  KNOWLEDGE_CARD_DISTILL_MODEL_HYDROGEN,
  KNOWLEDGE_CARD_DISTILL_MODEL_OPUS55,
  KNOWLEDGE_CARD_DISTILL_MODEL_DEEPSEEK,
  KNOWLEDGE_CARD_DISTILL_MODEL_GLM,
  "deepseek-v4.1-flash",
  "glm-5.3-flash",
  KNOWLEDGE_CARD_DISTILL_MODEL_DEEPSEEK_V4,
  KNOWLEDGE_CARD_DISTILL_MODEL_SOL,
  "qwen3.8-max", // 历史 ID：Qwen 已彻底拿掉，只供旧回执 / 旧选择识别与历史价
  KNOWLEDGE_CARD_DISTILL_MODEL_TERRA,
  "qwen/qwen3.8-max", // 同上
  KNOWLEDGE_CARD_DISTILL_MODEL_CLAUDE_RETIRED,
  KNOWLEDGE_CARD_DISTILL_MODEL_KIMI_RETIRED,
] as const;

/**
 * 每页积分：按档位沿用 2026-11-06 价——标准30/24、优良34/28（12-09 换模型不调价）；卓越36/29（站长 12-20）；旧ID单独保留历史价。
 */
export const KNOWLEDGE_CARD_PAGE_CREDITS_BY_MODEL = {
  [KNOWLEDGE_CARD_DISTILL_MODEL_GLM54]: { full: 30, discount: 24 },
  [KNOWLEDGE_CARD_DISTILL_MODEL_HYDROGEN]: { full: 34, discount: 28 },
  [KNOWLEDGE_CARD_DISTILL_MODEL_OPUS55]: { full: 36, discount: 29 },
} as const;

/**
 * 提炼费（一次性，与页费分开收）。
 *
 * 只在**纯文本且超过 `KNOWLEDGE_CARD_SKIP_DISTILL_MAX_CHARS`** 时向用户明示并收取；
 * 上传文档的路径不收，那里提炼是抽文的必要环节、成本已含在页费里。
 */
export const KNOWLEDGE_CARD_DISTILL_FEE_BY_MODEL = {
  [KNOWLEDGE_CARD_DISTILL_MODEL_GLM54]: 50,
  [KNOWLEDGE_CARD_DISTILL_MODEL_HYDROGEN]: 30,
  // 卓越档提炼费（站长 2026-12-20）
  [KNOWLEDGE_CARD_DISTILL_MODEL_OPUS55]: 75,
} as const;

export function knowledgeCardDistillFeeForModel(raw?: string | null): number {
  return KNOWLEDGE_CARD_DISTILL_FEE_BY_MODEL[resolveKnowledgeCardDistillModel(raw)];
}

export const KNOWLEDGE_CARD_DISTILL_MODEL_OPTIONS = [
  {
    id: KNOWLEDGE_CARD_DISTILL_MODEL_GLM54,
    labelZh: "标准 · GLM 5.4",
    creditsFull: KNOWLEDGE_CARD_PAGE_CREDITS_BY_MODEL[KNOWLEDGE_CARD_DISTILL_MODEL_GLM54].full,
  },
  {
    id: KNOWLEDGE_CARD_DISTILL_MODEL_HYDROGEN,
    labelZh: "优良 · Gemini 4 Hydrogen",
    creditsFull: KNOWLEDGE_CARD_PAGE_CREDITS_BY_MODEL[KNOWLEDGE_CARD_DISTILL_MODEL_HYDROGEN].full,
  },
  {
    id: KNOWLEDGE_CARD_DISTILL_MODEL_OPUS55,
    labelZh: "卓越 · Claude Opus 5.5",
    creditsFull: KNOWLEDGE_CARD_PAGE_CREDITS_BY_MODEL[KNOWLEDGE_CARD_DISTILL_MODEL_OPUS55].full,
  },
] as const;

export type KnowledgeCardDistillModelId = (typeof KNOWLEDGE_CARD_DISTILL_MODEL_OPTIONS)[number]["id"];

export function isKnowledgeCardDistillEvolinkModel(modelId?: string | null): boolean {
  const v = String(modelId || "").trim();
  return (
    v === KNOWLEDGE_CARD_DISTILL_MODEL_GLM54
    || v === KNOWLEDGE_CARD_DISTILL_MODEL_DEEPSEEK
    || v === KNOWLEDGE_CARD_DISTILL_MODEL_GLM
    || v === KNOWLEDGE_CARD_DISTILL_MODEL_DEEPSEEK_V4
  );
}

/** @deprecated 用 isKnowledgeCardDistillEvolinkModel */
export function isKnowledgeCardDistillEvolinkTerra(modelId?: string | null): boolean {
  return String(modelId || "").trim() === KNOWLEDGE_CARD_DISTILL_MODEL_TERRA;
}

function mapKnownModelId(v: string): KnowledgeCardDistillModelId | null {
  if (v === KNOWLEDGE_CARD_DISTILL_MODEL_GLM54) return KNOWLEDGE_CARD_DISTILL_MODEL_GLM54;
  if (v === KNOWLEDGE_CARD_DISTILL_MODEL_HYDROGEN) return KNOWLEDGE_CARD_DISTILL_MODEL_HYDROGEN;
  if (v === KNOWLEDGE_CARD_DISTILL_MODEL_OPUS55) return KNOWLEDGE_CARD_DISTILL_MODEL_OPUS55;
  // 12-09：旧标准（DeepSeek）→ GLM 5.4；旧优良（GLM 5.3 FlashX）→ Hydrogen
  if (v === KNOWLEDGE_CARD_DISTILL_MODEL_DEEPSEEK) return KNOWLEDGE_CARD_DISTILL_MODEL_GLM54;
  if (v === KNOWLEDGE_CARD_DISTILL_MODEL_GLM) return KNOWLEDGE_CARD_DISTILL_MODEL_HYDROGEN;
  if (v === "deepseek-v4.1-flash") return KNOWLEDGE_CARD_DISTILL_MODEL_GLM54;
  if (v === "glm-5.3-flash") return KNOWLEDGE_CARD_DISTILL_MODEL_HYDROGEN;
  // 更早的下架档位：沿原档位语义迁到新档（原 DeepSeek 档 → 标准，原 GLM 档 → 优良）
  if (v === KNOWLEDGE_CARD_DISTILL_MODEL_DEEPSEEK_V4) return KNOWLEDGE_CARD_DISTILL_MODEL_GLM54;
  // Qwen 历史 ID（不可调用）：沿原「轻量 → GLM 档」语义迁到优良档
  if (v === "qwen3.8-max" || v === "qwen/qwen3.8-max") return KNOWLEDGE_CARD_DISTILL_MODEL_HYDROGEN;
  if (v === KNOWLEDGE_CARD_DISTILL_MODEL_SOL) return KNOWLEDGE_CARD_DISTILL_MODEL_GLM54;
  if (v === KNOWLEDGE_CARD_DISTILL_MODEL_TERRA) return KNOWLEDGE_CARD_DISTILL_MODEL_GLM54;
  if (v === KNOWLEDGE_CARD_DISTILL_MODEL_CLAUDE_RETIRED) return KNOWLEDGE_CARD_DISTILL_MODEL_GLM54;
  if (v === KNOWLEDGE_CARD_DISTILL_MODEL_KIMI_RETIRED) return KNOWLEDGE_CARD_DISTILL_MODEL_GLM54;
  return null;
}

export function resolveKnowledgeCardDistillModel(raw?: string | null): KnowledgeCardDistillModelId {
  const direct = mapKnownModelId(String(raw || "").trim());
  if (direct) return direct;
  const envDefault = String(
    (typeof process !== "undefined" && process.env?.KNOWLEDGE_CARD_DISTILL_MODEL) || "",
  ).trim();
  return mapKnownModelId(envDefault) || KNOWLEDGE_CARD_DISTILL_MODEL_GLM54;
}

/** 已下架档位的历史页价：旧 receipt 出图仍按原档结算，不因下架改价 */
const RETIRED_PAGE_CREDITS: Record<string, { full: number; discount: number }> = {
  // 12-09 退出档位的旧标准 / 旧优良：旧回执按原 ID 结算
  [KNOWLEDGE_CARD_DISTILL_MODEL_DEEPSEEK]: { full: 30, discount: 24 },
  [KNOWLEDGE_CARD_DISTILL_MODEL_GLM]: { full: 34, discount: 28 },
  "deepseek-v4.1-flash": { full: 30, discount: 24 },
  "glm-5.3-flash": { full: 24, discount: 19 },
  "qwen/qwen3.8-max": { full: 24, discount: 19 },
  [KNOWLEDGE_CARD_DISTILL_MODEL_SOL]: { full: 30, discount: 24 },
  // 旧「轻量」（Qwen，历史 ID）与旧 DeepSeek V4 的历史 receipt 按原价结算，不因换档改价
  "qwen3.8-max": { full: 24, discount: 19 },
  [KNOWLEDGE_CARD_DISTILL_MODEL_DEEPSEEK_V4]: { full: 30, discount: 24 },
  [KNOWLEDGE_CARD_DISTILL_MODEL_CLAUDE_RETIRED]: { full: 36, discount: 29 },
  [KNOWLEDGE_CARD_DISTILL_MODEL_KIMI_RETIRED]: { full: 27, discount: 22 },
};

export function knowledgeCardPageCreditsForModel(raw?: string | null): { full: number; discount: number } {
  const retired = RETIRED_PAGE_CREDITS[String(raw || "").trim()];
  if (retired) return retired;
  const id = resolveKnowledgeCardDistillModel(raw);
  return KNOWLEDGE_CARD_PAGE_CREDITS_BY_MODEL[id];
}

/** 仅用于服务端已保存的任务/回执：保留原档位价格身份，不用于新请求选档。 */
export function preserveStoredKnowledgeCardModel(stored: unknown, fallback?: string | null): string {
  const value = typeof stored === "string" ? stored.trim() : "";
  return KNOWLEDGE_CARD_DISTILL_MODEL_ACCEPTED_INPUTS.some(id => id === value)
    ? value
    : resolveKnowledgeCardDistillModel(fallback);
}

/** 当前稿件展示原记录，不把旧模型名称伪装为新模型。 */
export function knowledgeCardRecordedModelLabel(raw?: string | null): string {
  const value = String(raw || "").trim();
  const current = KNOWLEDGE_CARD_DISTILL_MODEL_OPTIONS.find(option => option.id === value);
  return current?.labelZh || (value ? `原读档模型：${value}` : "未记录读档模型");
}
