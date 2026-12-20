/**
 * 小说工作台 · 各环节价格（积分），前台显示与服务端扣费同读这一处。
 *
 * 口径（只用站长已定的数字，不另起一套）：
 * - 每次调用创作服务按档位收费：卓越 100 / 优秀 10 / 完美 5（2026-12-20 站长裁定换线路，卓越由 40 上调到 100、目标毛利约 70%；卓越特价已过期），
 *   真源 NOVEL_ADVISOR_TIER_OPTIONS + resolveNovelAdvisorTierPrice。「自动」按优秀档计。
 * - 降档收费（2026-12-20 裁定 4a）：按「实际成功的那一档」收，且不高于所选档——选卓越而由 GLM 5.4 成功收 10、由 Hydrogen 成功收 5；
 *   选便宜档而落到别档，按所选档与实际档取低。请求进入时按所选档预检余额，成功后按实际档结算（novelStepCredits 的 actual 参数）。
 * - 审稿改稿 = 审稿一次 + 改稿一次，各按各自线路计；只审稿 / 按所选意见改稿只收对应的一次。
 * - 爆款仿写：底稿拆解每次 NOVEL_IMITATION_SKELETON_CREDITS；仿写每集不低于 NOVEL_IMITATION_EPISODE_CREDITS。
 * - 创意环节（前两次免费、第三次起 20）由 novelCreativePremise 单独计，这里返回 0。
 */
import { NOVEL_IMITATION_EPISODE_CREDITS, NOVEL_IMITATION_SKELETON_CREDITS } from "./novelImitation";
import {
  NOVEL_ADVISOR_TIER_OPTIONS,
  migrateNovelModelPreference,
  novelLaneTierCredits,
  novelRevisePreference,
  type NovelLane,
  type NovelTestInput,
} from "./novelWorkspace";

/** 偏好值（含旧值 glm / deepseek / carbon，自动迁移）。 */
type Preference = NovelTestInput["modelPreference"] | string;

/** 某条线路在 now 时刻的单次价格；「自动」/ 缺省按优秀档。未知线路抛错。 */
export function novelLaneCredits(preference: Preference, now: Date | number = Date.now()) {
  const migrated = migrateNovelModelPreference(preference);
  if (migrated && migrated !== "auto" && !NOVEL_ADVISOR_TIER_OPTIONS.some(option => option.value === migrated))
    throw new Error(`未知线路：${String(preference)}`);
  return novelLaneTierCredits(migrated, now);
}

/**
 * 按实际成功的线路结算（裁定 4a）：实际档价与所选档价取低；实际线路未知（未记录）时按所选档。
 * 例：选卓越（100）由 GLM 5.4 成功 → 10；由 Hydrogen 成功 → 5；选完美（5）落到 GLM 5.4 → 仍 5。
 */
export function novelChargedLaneCredits(selected: Preference, actual: NovelLane | undefined, now: Date | number = Date.now()) {
  const chosen = novelLaneCredits(selected, now);
  return actual ? Math.min(chosen, novelLaneCredits(actual, now)) : chosen;
}

/** 一次请求里主调用实际成功的线路（审稿改稿分审稿 / 改稿两步）；未记录的按所选档计。 */
export type NovelStepActualLanes = { main?: NovelLane; review?: NovelLane; revise?: NovelLane };

export type NovelStepBillingInput = Pick<
  NovelTestInput,
  | "stage"
  | "advisorIntent"
  | "modelPreference"
  | "reviewModelPreference"
  | "rewriteModelPreference"
  | "reviseMode"
  | "reviewOverride"
> & { imitation?: unknown };

/**
 * 一次工作台请求的价格；创意环节返回 0（另有计次规则）。
 * 不带 actual = 按所选档（请求进入时预检余额用）；带 actual = 按实际成功的线路结算（不高于所选档）。
 */
export function novelStepCredits(input: NovelStepBillingInput, now: Date | number = Date.now(), actual?: NovelStepActualLanes) {
  if (input.stage === "advice" && input.advisorIntent === "creative_premises") return 0;
  if (input.stage === "revise") {
    const review = novelChargedLaneCredits(novelRevisePreference(input, "review"), actual?.review, now);
    const revise = novelChargedLaneCredits(novelRevisePreference(input, "revise"), actual?.revise, now);
    if (input.reviseMode === "review_only") return review;
    if (input.reviewOverride) return revise;
    return review + revise;
  }
  const lane = novelChargedLaneCredits(input.modelPreference, actual?.main, now);
  if (input.stage === "chapter" && input.imitation) return Math.max(NOVEL_IMITATION_EPISODE_CREDITS, lane);
  return lane;
}

/** 底稿结构拆解每次的价格（同一底稿 + 线路命中缓存不再收）。 */
export function novelImitationSkeletonCredits() {
  return NOVEL_IMITATION_SKELETON_CREDITS;
}

export const NOVEL_STEP_CHARGE_ACTION = "novelWorkspaceStep";
export const NOVEL_STEP_NEED_CREDITS = (credits: number) => `本次需要 ${credits} 积分，余额不足，请充值后再提交`;
export const NOVEL_STEP_UNPAID = "积分不足，本次结果未交付，请充值后重新提交";
export const NOVEL_STEP_COST_LABEL = (credits: number) => `本次 ${credits} 积分`;

export function novelStepChargeKey(userId: number, requestId: string) {
  return `novel-step:${userId}:${requestId}`;
}
