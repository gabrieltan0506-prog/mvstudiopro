/**
 * 小说工作台送出前的积分文案（2026-12-20 降档收费）。
 *
 * 服务端按「实际成功的那一档」结算、且不高于所选档（shared/novelStepBilling 的 actual 参数）。
 * 送出前只能给所选档的报价，所以当这次可能由更便宜的档位完成时，文案写成「最多 N 积分」并注明按实际结算；
 * 所选已是最低档（或不收费）时仍写原来的「本次 N 积分」。只写中性口径，不提模型与供应商。
 */
import {
  NOVEL_STEP_COST_LABEL,
  novelChargedLaneCredits,
  novelStepCredits,
  type NovelStepBillingInput,
} from "@shared/novelStepBilling";
import { NOVEL_LANES, migrateNovelModelPreference, type NovelLane } from "@shared/novelWorkspace";

/** 最便宜的线路（各档实际结算的下限）。 */
const cheapestLane = (now: Date | number): NovelLane =>
  NOVEL_LANES.reduce((low, lane) =>
    novelChargedLaneCredits(lane, undefined, now) < novelChargedLaneCredits(low, undefined, now) ? lane : low
  );

export const NOVEL_COST_SETTLE_NOTE = "按实际完成的线路结算，可能更少";

/** 报价 + 可能的最低实扣 → 文案。 */
export function novelCostRangeLabel(max: number, min: number) {
  return min < max ? `本次最多 ${max} 积分（${NOVEL_COST_SETTLE_NOTE}）` : NOVEL_STEP_COST_LABEL(max);
}

/** 一次工作台请求的送出前文案。 */
export function novelStepCostLabel(input: NovelStepBillingInput, now: Date | number = Date.now()) {
  const low = cheapestLane(now);
  return novelCostRangeLabel(
    novelStepCredits(input, now),
    novelStepCredits(input, now, { main: low, review: low, revise: low })
  );
}

/** 多线路审稿对比（每条线路各审一次）的送出前文案。 */
export function novelReviewCompareCostLabel(
  lanes: readonly string[],
  quoted: number,
  now: Date | number = Date.now()
) {
  const low = cheapestLane(now);
  const min = Array.from(new Set(lanes.map(lane => migrateNovelModelPreference(lane)))).reduce(
    (sum, lane) => sum + novelChargedLaneCredits(lane, low, now),
    0
  );
  return novelCostRangeLabel(quoted, min);
}

/**
 * 批次配置比对：旧草稿里存的批次配置串可能带旧线路值（glm / deepseek / carbon），
 * 读出草稿时线路已迁成新值，直接比字符串会误判「配置已改变」。这里把存档串里的线路值迁移后再比。
 * 配置串结构见 NovelAdaptation 的 queueConfiguration：第 4 项（下标 3）是写作线路。
 */
export function sameNovelQueueConfiguration(stored: string, current: string) {
  if (stored === current) return true;
  try {
    const parsed = JSON.parse(stored);
    if (!Array.isArray(parsed) || parsed.length < 4) return false;
    const migrated = [...parsed];
    migrated[3] = migrateNovelModelPreference(parsed[3]);
    return JSON.stringify(migrated) === current;
  } catch {
    return false;
  }
}
