/**
 * 3D 世界两档（正式 / 草稿）前台辅助（2026-12-21，世界段改接新世界服务）。
 *
 * - 档位 → 提交给服务端的模型 id：与服务端 shared/manhuaWorld3d.ts / shared/imageWorld.ts 的新模型列举对齐
 *   （"atlas-refined" / "atlas-draft"）。服务端列举改完前，此处以类型断言过渡，只有这一个映射点。
 * - 价格只读 shared/manhuaWorldAtlasPricing.ts；服务端扣费开关关闭（默认）时不显示扣费。
 * - 进度四步骤：读世界记录上可选的 step 字段（pose / generate / splats / mesh）；缺省时只标「排队或进行中」。
 * 本文件只放标识符；用户可见文案见 shared 常量，均为中性口径。
 */
import {
  MANHUA_WORLD_PROGRESS_STEPS,
  MANHUA_WORLD_TIER_DISPLAY,
  manhuaWorldCredits,
  type ManhuaWorldProgressStepKey,
  type ManhuaWorldTier,
} from "@shared/manhuaWorldAtlasPricing";

export const MANHUA_WORLD_TIER_MODEL_ID = {
  standard: "atlas-refined",
  draft: "atlas-draft",
} as const satisfies Record<ManhuaWorldTier, string>;

export type ManhuaWorldTierModelId = (typeof MANHUA_WORLD_TIER_MODEL_ID)[ManhuaWorldTier];

export function manhuaWorldModelIdForTier(tier: ManhuaWorldTier): ManhuaWorldTierModelId {
  return MANHUA_WORLD_TIER_MODEL_ID[tier];
}

/** 旧记录（任意模型 id）推回档位：含 draft 的算草稿，其余算正式。 */
export function manhuaWorldTierOfModel(model: string | undefined | null): ManhuaWorldTier {
  return /draft/i.test(String(model || "")) ? "draft" : "standard";
}

/** 服务端在权限查询里回报扣费开关（字段可缺省，缺省 = 关闭）。 */
export function manhuaWorldChargeEnabledFrom(data: unknown): boolean {
  return Boolean(data && typeof data === "object" && (data as { chargeEnabled?: unknown }).chargeEnabled === true);
}

/** 档位说明一行：开关关闭时不出现积分。 */
export function manhuaWorldTierSummaryZh(tier: ManhuaWorldTier, chargeEnabled: boolean): string {
  const d = MANHUA_WORLD_TIER_DISPLAY[tier];
  const base = `${d.label}：预计${d.etaText}。${d.hint}。`;
  return chargeEnabled ? `${base}本次 ${manhuaWorldCredits(tier)} 积分，明确失败原路退回。` : base;
}

export function manhuaWorldTierOptionZh(tier: ManhuaWorldTier, chargeEnabled: boolean): string {
  const d = MANHUA_WORLD_TIER_DISPLAY[tier];
  return chargeEnabled ? `${d.label}（${d.etaText} · ${manhuaWorldCredits(tier)} 积分）` : `${d.label}（${d.etaText}）`;
}

const STEP_KEYS = MANHUA_WORLD_PROGRESS_STEPS.map(s => s.key) as readonly string[];

/** 当前步骤序号（0–3）；读不到返回 -1。兼容 step / progressStep 两种字段名。 */
export function manhuaWorldProgressStepIndex(world: unknown): number {
  if (!world || typeof world !== "object") return -1;
  const o = world as { step?: unknown; progressStep?: unknown };
  const raw = String(o.step ?? o.progressStep ?? "") as ManhuaWorldProgressStepKey | "";
  return STEP_KEYS.indexOf(raw);
}

export { MANHUA_WORLD_PROGRESS_STEPS, type ManhuaWorldTier };

/** 布局深度全景本轮关闭的提示（新世界服务没有对应能力）。 */
export const MANHUA_WORLD_LAYOUT_PAUSED_ZH =
  "「按白模站位生成场景」本轮暂停：新的场景生成方式暂不支持按站位布局出图。请改用场景参考图生成，人物站位在白模中安排；已生成的场景不受影响。";
