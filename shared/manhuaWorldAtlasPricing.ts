/**
 * 漫剧 3D 世界（Atlas 两档）积分价——单一真源，前后端共用（2026-12-21）。
 *
 * 背景：Marble 2027-01-08 停服，世界段改接 Atlas；入口维持只开放付费会员。
 * 是否真的扣积分由服务端环境变量 MANHUA_WORLD_CHARGE_ENABLED 控制（默认关闭 = 只验付费会员、不扣积分），
 * 前端只在服务端告知开关已开时才显示扣费。
 *
 * 定价公式（与 shared/manhua3dPricing.ts 同一条）：积分 = 上游美元 ÷ 0.0903 ÷ (1 − 0.70)，约每 $1 ≈ 36.9 积分，毛利约七成。
 * 上游推算（每个世界）：
 * - 重建：正式 $5.00、草稿 $0.50 —— 官方公开价（posedImages2Splats 页，失败不收费）；
 * - 以下为假设，待付费试打后按平台账单校正：
 *   估相机深度 ≈ $0.002/张、转网格 ≈ $0.50、提示词增强 ×2 ≈ $0.04、生新视角（10–12 格）先抓 ≤ $1。
 * - 正式整包 ≈ $6.0–6.6 → 222–243 积分 → 定 240；草稿整包 ≈ $1.5–2.0 → 56–74 积分 → 定 75。
 */
export type ManhuaWorldTier = "standard" | "draft";

export const MANHUA_WORLD_TIERS: readonly ManhuaWorldTier[] = ["standard", "draft"] as const;

/** 正式世界（精修重建）积分价。 */
export const MANHUA_WORLD_STANDARD_CREDITS = 240;
/** 草稿世界（快速重建）积分价。 */
export const MANHUA_WORLD_DRAFT_CREDITS = 75;

export function manhuaWorldCredits(tier: ManhuaWorldTier): number {
  return tier === "draft" ? MANHUA_WORLD_DRAFT_CREDITS : MANHUA_WORLD_STANDARD_CREDITS;
}

/** 前台展示用：档位名称与预估时长（中性口径，不露供应商）。 */
export const MANHUA_WORLD_TIER_DISPLAY: Record<
  ManhuaWorldTier,
  { label: string; etaText: string; hint: string }
> = {
  standard: {
    label: "正式",
    etaText: "约 18–30 分钟",
    hint: "精细重建，适合定稿与成片；耗时较长，可离开页面稍后回来查看",
  },
  draft: {
    label: "草稿",
    etaText: "约 1–3 分钟",
    hint: "快速出一版看构图与空间关系，细节较粗",
  },
};

/** 长任务进度四步骤（前台展示用，中性口径）。 */
export const MANHUA_WORLD_PROGRESS_STEPS = [
  { key: "pose", label: "解析画面与景深" },
  { key: "generate", label: "补全环绕视角" },
  { key: "splats", label: "重建三维世界" },
  { key: "mesh", label: "生成碰撞地面" },
] as const;

export type ManhuaWorldProgressStepKey = (typeof MANHUA_WORLD_PROGRESS_STEPS)[number]["key"];
