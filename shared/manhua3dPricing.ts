/**
 * 3D 建模积分价（2026-12-21 站长裁定：3D 建模对一般登录用户开放并扣积分）——单一真源，前后端共用。
 *
 * 定价依据（1 积分 ≈ $0.0903，目标毛利约 70%）：
 * - 单图建模（标准几何）：上游约 $0.48/次 → 0.48 / 0.0903 / (1 − 0.70) ≈ 17.7 → 18 积分/单；
 * - 精细几何建模（多视角建模、代码动画空间演员）：上游约 $0.66/次 → 0.66 / 0.0903 / 0.30 ≈ 24.4 → 24 积分/人。
 * 多视角的视角图（改图）在出图时已按画布改图另行扣积分，不含在建模价里。
 * 管理员 / 监管不扣；上游明确拒收或任务明确失败原路退回；结果不明（待人工核对）不退也不再扣。
 */
export const MANHUA_3D_STANDARD_BUILD_CREDITS = 18;
export const MANHUA_3D_DETAILED_BUILD_CREDITS = 24;

/** 精细几何（多视角建模或显式 detailed 几何）按 24 积分，其余按 18 积分。 */
export function manhua3dBuildCredits(input: { detailedGeometry: boolean }): number {
  return input.detailedGeometry
    ? MANHUA_3D_DETAILED_BUILD_CREDITS
    : MANHUA_3D_STANDARD_BUILD_CREDITS;
}
