import { z } from "zod";

/**
 * /canvas 编剧室（连载扩写、小说改编；其他文字步骤见 manhuaWriterAuxModel）的创作线路。
 *
 * 2026-12-20 站长裁定：三条线路整组换掉（与小说工作台同一调用层 callNovelStage，前台只露线路名）：
 * - 线路一（glm54）：GLM 5.4，EvoLink → OpenRouter，失败落 Hydrogen；每集 6 积分。
 * - 线路二（hydrogen）：Gemini 4 Hydrogen（Vertex），失败落 GLM 5.4；每集 6 积分。
 * - 线路三（opus）：Claude Opus 5.5 官方 API，失败依次落 GLM 5.4 → Hydrogen；每集 80 积分。
 * 降档收费（裁定 4a）：按实际成功的那一档收、且不高于所选档（选线路三而由 GLM 5.4 / Hydrogen 成功，每集收 6）。
 * 旧值（glm / deepseek / carbon）仍接受并迁移：glm → glm54、deepseek → hydrogen、carbon → opus。
 */
export const MANHUA_WRITER_MODELS = [
  { id: "glm54", label: "线路一" },
  { id: "hydrogen", label: "线路二" },
  { id: "opus", label: "线路三" },
] as const;
export type ManhuaWriterModel = (typeof MANHUA_WRITER_MODELS)[number]["id"];
/** 已退役的旧线路值 → 新值。 */
export const MANHUA_WRITER_LEGACY_MODELS = { glm: "glm54", deepseek: "hydrogen", carbon: "opus" } as const;
export type ManhuaWriterLegacyModel = keyof typeof MANHUA_WRITER_LEGACY_MODELS;
/** 入参可带旧值；服务端一律先迁移。 */
export type ManhuaWriterModelInput = ManhuaWriterModel | ManhuaWriterLegacyModel;
export function migrateManhuaWriterModel(value: ManhuaWriterModelInput): ManhuaWriterModel;
export function migrateManhuaWriterModel<T>(value: T): T | ManhuaWriterModel;
export function migrateManhuaWriterModel(value: unknown) {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(MANHUA_WRITER_LEGACY_MODELS, value)
    ? MANHUA_WRITER_LEGACY_MODELS[value as ManhuaWriterLegacyModel]
    : value;
}
/** 连载扩写 / 小说改编的线路入参：新值与旧值都收，输出新值。 */
export const manhuaWriterModelSchema = z
  .enum(["glm54", "hydrogen", "opus", "glm", "deepseek", "carbon"])
  .transform(value => migrateManhuaWriterModel(value) as ManhuaWriterModel);
/** 线路三（卓越）只用于扩写 / 改编；其他文字步骤只认线路一 / 二。 */
export type ManhuaWriterAuxModel = Exclude<ManhuaWriterModel, "opus">;
/** 其他文字步骤（试写、单集优化、分镜文字等）的线路入参：新值与旧值都收，输出线路一 / 二。 */
export const manhuaWriterAuxModelSchema = z
  .enum(["glm54", "hydrogen", "glm", "deepseek"])
  .transform(value => migrateManhuaWriterModel(value) as ManhuaWriterAuxModel);
export const MANHUA_WRITER_EPISODE_CREDITS = 6;
/**
 * 线路三（卓越，Opus 5.5）每集积分：站长 2026-12-20 裁定由 25 上调到 80，目标毛利约 70%。
 * 估算依据：Opus 5.5 官方价输入 $4 / 输出 $20 每百万 token（思考计入输出）；画布每集约 $0.24–0.36；
 * 1 积分 ≈ $0.0147，80 积分 ≈ $1.18 → 毛利约 69–80%，按 70% 取整。待上线后用真实用量复核。
 */
export const MANHUA_WRITER_OPUS_EPISODE_CREDITS = 80;
/** @deprecated 旧名（线路三原为 Carbon 占位价），值同 MANHUA_WRITER_OPUS_EPISODE_CREDITS。 */
export const MANHUA_WRITER_CARBON_EPISODE_CREDITS = MANHUA_WRITER_OPUS_EPISODE_CREDITS;
export const MANHUA_WRITER_GENERATION_MIN = 3;
/** 不含模型名的线路说明（前台按钮 title / 选项旁提示用）。 */
export const MANHUA_WRITER_MODEL_HINTS: Record<ManhuaWriterModel, string> = {
  glm54: "速度快",
  hydrogen: "稳定备用",
  opus: "推理更强、更慢、积分更高；仅用于连载扩写与小说改编",
};
export function manhuaWriterModelLabel(model: ManhuaWriterModelInput | string): string {
  // 前台与扣费记录只露中性线路名（模型名是商业机密，与 ManhuaEpisodeOptimization「线路一／二」同口径）
  const lane = migrateManhuaWriterModel(model);
  return lane === "opus" ? "线路三" : lane === "hydrogen" ? "线路二" : "线路一";
}
export function manhuaWriterEpisodeCredits(model: ManhuaWriterModelInput = "glm54"): number {
  return migrateManhuaWriterModel(model) === "opus" ? MANHUA_WRITER_OPUS_EPISODE_CREDITS : MANHUA_WRITER_EPISODE_CREDITS;
}
/**
 * 按实际成功的线路结算的每集价（裁定 4a）：实际档与所选档取低；实际线路未知按所选档。
 * 选线路三（80）由 GLM 5.4 或 Hydrogen 成功 → 6；选线路一 / 二落到别档 → 仍 6。
 */
export function manhuaWriterChargedEpisodeCredits(selected: ManhuaWriterModelInput, actual?: ManhuaWriterModelInput): number {
  const chosen = manhuaWriterEpisodeCredits(selected);
  return actual ? Math.min(chosen, manhuaWriterEpisodeCredits(actual)) : chosen;
}
/**
 * 一次扩写 / 改编里实际成功的各次调用的线路 → 结算线路：取其中价位最高的一档（已实际用到），再与所选档取低（见上）。
 * 没有记录（空）返回 undefined，按所选档计。
 */
export function manhuaWriterSettledModel(used: readonly ManhuaWriterModelInput[]): ManhuaWriterModel | undefined {
  let best: ManhuaWriterModel | undefined;
  for (const value of used) {
    const lane = migrateManhuaWriterModel(value);
    if (!best || manhuaWriterEpisodeCredits(lane) > manhuaWriterEpisodeCredits(best)) best = lane;
  }
  return best;
}
/** 其他文字步骤的线路：线路三只用于扩写 / 改编，这些步骤明示改用线路一（界面提示里写明）。 */
export function manhuaWriterAuxModel(model: ManhuaWriterModelInput): ManhuaWriterAuxModel {
  const lane = migrateManhuaWriterModel(model);
  return lane === "opus" ? "glm54" : lane;
}
export function manhuaWriterExpansionQuote(episodeCount: number, fromEpisode = 0, model: ManhuaWriterModelInput = "glm54", actual?: ManhuaWriterModelInput) {
  const total = Math.min(6, Math.max(MANHUA_WRITER_GENERATION_MIN, Math.floor(episodeCount) || 3));
  const start = Math.min(total, Math.max(0, Math.floor(fromEpisode) || 0));
  const episodes = start > 0 ? total - start + 1 : total;
  return { episodes, credits: episodes * manhuaWriterChargedEpisodeCredits(model, actual) };
}
