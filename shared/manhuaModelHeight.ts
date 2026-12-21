/**
 * 2026-12-21 站长裁定：人物在舞台 / 绑骨 / 白模预演里按模型实际尺寸摆放，不再一律缩放成 1.7 米。
 *
 * 实际尺寸来源：建模时打开按真实尺寸输出（H3.5 auto_size），GLB 落盘时从包围盒量出高度（米），记在任务回执 glbHeightM。
 * 旧模型（归一化单位）没有 glbHeightM，才退回 1.7 米。
 *
 * 夹到 0.5–3.0 米：与 Blender 侧 previs_rigged_model.import_rigged_model 和绑骨设置
 * （shared/manhuaAutoRig autoRigSettingsSchema.targetHeight）的合法区间一致，超出会被拒。
 * 已知限制：体型超过 3 米的巨型生物（巨兽、坐骑）会被夹到 3 米；要放开须同时改 Python 端区间与绑骨链路校准。
 */
export const MANHUA_MODEL_HEIGHT_FALLBACK_M = 1.7;
export const MANHUA_MODEL_HEIGHT_MIN_M = 0.5;
export const MANHUA_MODEL_HEIGHT_MAX_M = 3.0;
/** 回执里能接受的量测值上限（远超就是单位错，不采信） */
const MEASURED_HEIGHT_SANITY_MAX_M = 100;

/** 量出来的高度是否可信（有限、为正、不离谱） */
export function trustedModelHeightM(value: unknown): number | undefined {
  const n = Number(value);
  if (value === null || value === undefined || value === "" || !Number.isFinite(n)) return undefined;
  if (n <= 0 || n > MEASURED_HEIGHT_SANITY_MAX_M) return undefined;
  return Math.round(n * 10_000) / 10_000;
}

/** 摆人 / 绑骨用的身高（米）：优先显式值，其次量测值，最后才 1.7；一律夹到 0.5–3.0 */
export function resolveManhuaModelHeightM(...candidates: unknown[]): number {
  for (const candidate of candidates) {
    const trusted = trustedModelHeightM(candidate);
    if (trusted !== undefined) {
      return Math.min(MANHUA_MODEL_HEIGHT_MAX_M, Math.max(MANHUA_MODEL_HEIGHT_MIN_M, trusted));
    }
  }
  return MANHUA_MODEL_HEIGHT_FALLBACK_M;
}
