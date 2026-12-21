/**
 * 漫剧 3D 世界（Atlas 正式 / 草稿两档）扣积分与退款（2026-12-21）。
 *
 * 开关：环境变量 MANHUA_WORLD_CHARGE_ENABLED（"1" / "true" / "on" / "yes" 为开）。默认关闭 = 不扣（chargeManhuaWorld 为 no-op），
 * 行为与现在相同：世界段只验付费会员、不扣站内积分。退款不看开关：账上有该 taskId 的扣费记录就退。价格真源 shared/manhuaWorldAtlasPricing.ts。
 *
 * 用法（与 3D 建模 manhua3dBilling 同一套）：
 * - 先扣后建：调用方先预算出 taskId，再 chargeManhuaWorld，扣成功才向上游建任务；扣费抛错 = 上游零出站。
 * - 幂等：扣费键 `manhuaWorld:<taskId>`（DB 唯一索引兜死，并发双击 / 重放只扣一次，重放回报原扣额）。
 * - 管理员 / 监管免扣（isAdminOrSupervisor=true 时返回 charged=0，不读账）。
 * - 明确失败才退：只有上游明确拒收或任务明确 failed 时，调用方才调 refundManhuaWorld；结果不明（网络断、待人工核对）绝不退。
 * - 防重复退：退款键 `refund:manhuaWorld:<taskId>` 幂等（DB 兜底）+ 进程内已结算集合（免得每次轮询都读账）。
 *   没有扣费记录（管理员、开关关闭时建的旧任务）退 0 也算结算完成。退款异常照抛，调用方不记结算、下一轮重试。
 */
import { TRPCError } from "@trpc/server";
import { deductCreditsAmount, refundChargeByKey } from "../credits.js";
import {
  MANHUA_WORLD_TIER_DISPLAY,
  manhuaWorldCredits,
  type ManhuaWorldTier,
} from "../../shared/manhuaWorldAtlasPricing.js";

export const MANHUA_WORLD_BUILD_ACTION = "manhuaWorldBuild";
export const MANHUA_WORLD_BUILD_REFUND_ACTION = "manhuaWorldBuildRefund";

export type ManhuaWorldBillingDeps = {
  deduct: typeof deductCreditsAmount;
  refundByKey: typeof refundChargeByKey;
  env: () => string | undefined;
};

function productionDeps(): ManhuaWorldBillingDeps {
  return {
    deduct: deductCreditsAmount,
    refundByKey: refundChargeByKey,
    env: () => process.env.MANHUA_WORLD_CHARGE_ENABLED,
  };
}

export function isManhuaWorldChargeEnabled(
  raw: string | undefined = process.env.MANHUA_WORLD_CHARGE_ENABLED
): boolean {
  return /^(1|true|on|yes)$/i.test(String(raw ?? "").trim());
}

export function manhuaWorldChargeKey(taskId: string): string {
  return `manhuaWorld:${taskId}`;
}
export function manhuaWorldRefundKey(taskId: string): string {
  return `refund:${manhuaWorldChargeKey(taskId)}`;
}

const settledRefunds = new Set<string>();
export function resetManhuaWorldBillingCacheForTests(): void {
  settledRefunds.clear();
}

function normalizeTaskId(taskId: string): string {
  const id = String(taskId ?? "").trim();
  if (!id) throw new Error("invalid_manhua_world_task_id");
  return id;
}

/**
 * 建世界前扣积分。开关关闭或管理员 / 监管 → { charged: 0 }，不碰账。
 * 余额不足 → PAYMENT_REQUIRED；其他扣费异常 → SERVICE_UNAVAILABLE；两者都表示「未提交」，调用方不得建任务。
 * 同 taskId 重复调用只扣一次，返回原扣额。
 */
export async function chargeManhuaWorld(
  input: {
    userId: number;
    taskId: string;
    tier: ManhuaWorldTier;
    isAdminOrSupervisor: boolean;
  },
  deps: ManhuaWorldBillingDeps = productionDeps()
): Promise<{ charged: number }> {
  if (!isManhuaWorldChargeEnabled(deps.env())) return { charged: 0 };
  if (input.isAdminOrSupervisor) return { charged: 0 };
  if (!Number.isInteger(input.userId) || input.userId <= 0) {
    throw new Error("invalid_user_id");
  }
  const taskId = normalizeTaskId(input.taskId);
  const tier: ManhuaWorldTier = input.tier === "draft" ? "draft" : "standard";
  const credits = manhuaWorldCredits(tier);
  const label = `3D 世界·${MANHUA_WORLD_TIER_DISPLAY[tier].label}`;
  try {
    const result = await deps.deduct(
      input.userId,
      credits,
      MANHUA_WORLD_BUILD_ACTION,
      `${label}（${credits} 积分）`,
      { chargeKey: manhuaWorldChargeKey(taskId) }
    );
    const cost = Number((result as { cost?: number } | null)?.cost);
    return { charged: Number.isFinite(cost) && cost >= 0 ? cost : credits };
  } catch (error) {
    const code = (error as { code?: string } | null)?.code;
    if (code === "INSUFFICIENT_CREDITS") {
      throw new TRPCError({
        code: "PAYMENT_REQUIRED",
        message: `积分不足：本次3D世界需 ${credits} 积分，未提交生成，请充值后再试`,
      });
    }
    console.error("[manhuaWorldBilling] deduct failed", taskId, error);
    throw new TRPCError({
      code: "SERVICE_UNAVAILABLE",
      message: "积分扣除暂不可用，未提交生成，请稍后再试",
    });
  }
}

/**
 * 明确失败（上游拒收 / 任务 failed）后原路退回。
 * 不看开关（2026-12-21）：开关只管「要不要扣」；只要账上有这个 taskId 的扣费记录就照退——
 * 扣费后才关掉开关的任务，失败时照样退回。没有扣费记录（开关关闭时建的、管理员）退 0 也算结算。
 * 幂等：同 taskId 只退一次（退款键 DB 兜底 + 进程内已结算集合）。退款异常照抛，由调用方下一轮重试。
 */
export async function refundManhuaWorld(
  input: { userId: number; taskId: string; reason: string },
  deps: ManhuaWorldBillingDeps = productionDeps()
): Promise<void> {
  const taskId = normalizeTaskId(input.taskId);
  const cacheKey = `${input.userId}:${taskId}`;
  if (settledRefunds.has(cacheKey)) return;
  const reason = String(input.reason ?? "").trim() || "3D 世界生成失败";
  await deps.refundByKey({
    userId: input.userId,
    chargeKey: manhuaWorldChargeKey(taskId),
    reason: `${reason}·退回积分`.slice(0, 200),
    actionForLog: MANHUA_WORLD_BUILD_REFUND_ACTION,
    refundKey: manhuaWorldRefundKey(taskId),
  });
  settledRefunds.add(cacheKey);
}
