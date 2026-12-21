/**
 * 3D 建模扣积分（2026-12-21 站长裁定：3D 建模对一般登录用户开放并扣积分；价见 shared/manhua3dPricing）。
 *
 * 设计要点：
 * - createManhua3dTask / retryManhua3dTask 会在同一调用里同步推进到上游提交，所以扣费必须在调用它们之前完成：
 *   先用与任务模块同一算法预算 taskId（expectedManhua3dTaskId / readManhua3dRetryBillingPlan），
 *   该 taskId 已有回执 = 幂等复用，不扣；否则以 `manhua3d:<taskId>` 为幂等扣费键扣积分，扣成功才建任务。
 *   并发双击同一任务：扣费键在 DB 唯一索引兜死，只扣一次；任务模块按 taskId 排他建单，只出站一次。
 * - 余额不足：扣费抛错，任务模块根本不被调用，上游零出站。
 * - 管理员 / 监管不扣（与 routers.ts isAdminUser 同口径）。
 * - 退款：上游明确拒收或任务明确 failed → 按扣费键原路退回，退款键 `refund:manhua3d:<taskId>` 幂等，只退一次；
 *   reconcile_manual（结果不明）绝不退。failed 的发现点：提交返回、getStatus / 空间演员续查、建单异常后的回执核对，
 *   以及服务端背景 worker（manhua3dTask runManhua3dWorkerTick）——用户不再打开页面也会在到终态当轮退款。
 * - 扣费 / 退款账本 = stripe_usage_logs 的 chargeKey 行（按 taskId 派生），不改 3D 任务回执结构。
 */
import { TRPCError } from "@trpc/server";
import { deductCreditsAmount, refundChargeByKey } from "../credits.js";
import { manhua3dBuildCredits } from "../../shared/manhua3dPricing.js";
import {
  createManhua3dTask,
  expectedManhua3dTaskId,
  getManhua3dTask,
  readExistingManhua3dTask,
  readManhua3dRetryBillingPlan,
  retryManhua3dTask,
  type Manhua3dTaskView,
} from "./manhua3dTask.js";

export const MANHUA_3D_BUILD_ACTION = "manhua3dBuild";
export const MANHUA_3D_BUILD_REFUND_ACTION = "manhua3dBuildRefund";

export type Manhua3dBillingUser = { id: number; role?: string | null };
export type Manhua3dCreateInput = Parameters<typeof createManhua3dTask>[0];

export type Manhua3dBillingDeps = {
  deduct: typeof deductCreditsAmount;
  refundByKey: typeof refundChargeByKey;
  create: typeof createManhua3dTask;
  retry: typeof retryManhua3dTask;
  get: typeof getManhua3dTask;
  readExisting: typeof readExistingManhua3dTask;
  expectedTaskId: typeof expectedManhua3dTaskId;
  retryPlan: typeof readManhua3dRetryBillingPlan;
};

/** 惰性取生产依赖：模块加载时不碰任务模块的导出（部分 mock 的路由测试只给了用到的那几个）。 */
function productionDeps(): Manhua3dBillingDeps {
  return {
    deduct: deductCreditsAmount,
    refundByKey: refundChargeByKey,
    create: createManhua3dTask,
    retry: retryManhua3dTask,
    get: getManhua3dTask,
    readExisting: readExistingManhua3dTask,
    expectedTaskId: expectedManhua3dTaskId,
    retryPlan: readManhua3dRetryBillingPlan,
  };
}

export function manhua3dChargeKey(taskId: string): string {
  return `manhua3d:${taskId}`;
}
export function manhua3dRefundKey(taskId: string): string {
  return `refund:${manhua3dChargeKey(taskId)}`;
}

export function isManhua3dBillingExempt(user: Manhua3dBillingUser): boolean {
  return user.role === "admin" || user.role === "supervisor";
}

/** 已确认退过（或无扣费可退）的任务，进程内记一笔，避免每次轮询 failed 任务都读账。 */
const settledRefunds = new Set<string>();
export function resetManhua3dBillingCacheForTests(): void {
  settledRefunds.clear();
}

/**
 * 背景 worker 用的严格结算（2026-12-21）：调用方（manhua3dTask worker）已确认回执为明确 failed。
 * 按同一扣费键 / 退款键退款——与查询路径共用 `refund:manhua3d:<taskId>`，DB 唯一索引兜死只退一次；
 * 无扣费（管理员、旧任务）退 0 也算结算完成。退款异常照抛，由 worker 不记 billingSettledAt、下一轮重试。
 */
export async function settleManhua3dFailedTaskRefundStrict(
  userId: number,
  taskId: string,
  deps: Pick<Manhua3dBillingDeps, "refundByKey"> = productionDeps()
): Promise<{ refunded: number }> {
  const result = await deps.refundByKey({
    userId,
    chargeKey: manhua3dChargeKey(taskId),
    reason: "3D 建模失败·退回积分",
    actionForLog: MANHUA_3D_BUILD_REFUND_ACTION,
    refundKey: manhua3dRefundKey(taskId),
  });
  settledRefunds.add(`${userId}:${taskId}`);
  return result;
}

/** 任务明确 failed 时按扣费键原路退回（幂等）；其他状态（含 reconcile_manual）一律不动。退款异常只记日志，不影响查询。 */
export async function settleManhua3dTaskRefund(
  userId: number,
  view: Pick<Manhua3dTaskView, "taskId" | "status"> | null | undefined,
  deps: Manhua3dBillingDeps = productionDeps()
): Promise<void> {
  if (!view || view.status !== "failed") return;
  const cacheKey = `${userId}:${view.taskId}`;
  if (settledRefunds.has(cacheKey)) return;
  try {
    await deps.refundByKey({
      userId,
      chargeKey: manhua3dChargeKey(view.taskId),
      reason: "3D 建模失败·退回积分",
      actionForLog: MANHUA_3D_BUILD_REFUND_ACTION,
      refundKey: manhua3dRefundKey(view.taskId),
    });
    settledRefunds.add(cacheKey);
  } catch (error) {
    console.error(
      "[manhua3dBilling] refund failed; will retry on next status read",
      view.taskId,
      error
    );
  }
}

/** 这些错误在建任务回执之前抛出，上游不可能已出站，可放心退款。 */
const PRE_RECORD_ERRORS =
  /^(invalid_user_id|invalid_manhua_3d_task_input|invalid_manhua_3d_multiview_input|manhua3d_service_unavailable|manhua3d_retry_reconcile_forbidden|manhua3d_retry_not_failed)$/;

async function refundIfNeverSubmitted(
  userId: number,
  taskId: string,
  error: unknown,
  deps: Manhua3dBillingDeps
): Promise<void> {
  const message = error instanceof Error ? error.message : String(error);
  let existing: Manhua3dTaskView | null | undefined;
  try {
    existing = await deps.readExisting(taskId, userId);
  } catch {
    existing = undefined; // 回执读不到：除非是建单前错误，否则结果不明，不退
  }
  const neverSubmitted =
    existing === null ||
    (existing === undefined && PRE_RECORD_ERRORS.test(message));
  if (neverSubmitted) {
    await settleManhua3dTaskRefund(userId, { taskId, status: "failed" }, deps);
  } else if (existing?.status === "failed") {
    await settleManhua3dTaskRefund(userId, existing, deps);
  }
}

async function chargeThenRun(
  user: Manhua3dBillingUser,
  plan: { taskId: string; credits: number; label: string },
  run: () => Promise<Manhua3dTaskView | null>,
  deps: Manhua3dBillingDeps
): Promise<Manhua3dTaskView | null> {
  const exempt = isManhua3dBillingExempt(user);
  if (!exempt) {
    try {
      await deps.deduct(
        user.id,
        plan.credits,
        MANHUA_3D_BUILD_ACTION,
        `${plan.label}（${plan.credits} 积分）`,
        {
          chargeKey: manhua3dChargeKey(plan.taskId),
        }
      );
    } catch (error) {
      const code = (error as { code?: string } | null)?.code;
      if (code === "INSUFFICIENT_CREDITS") {
        throw new TRPCError({
          code: "PAYMENT_REQUIRED",
          message: `积分不足：本次3D建模需 ${plan.credits} 积分，未提交建模，请充值后再试`,
        });
      }
      console.error("[manhua3dBilling] deduct failed", plan.taskId, error);
      throw new TRPCError({
        code: "SERVICE_UNAVAILABLE",
        message: "积分扣除暂不可用，未提交建模，请稍后再试",
      });
    }
  }
  let view: Manhua3dTaskView | null;
  try {
    view = await run();
  } catch (error) {
    if (!exempt)
      await refundIfNeverSubmitted(user.id, plan.taskId, error, deps);
    throw error;
  }
  if (view && view.taskId !== plan.taskId) {
    console.error(
      "[manhua3dBilling] taskId drift between billing and task module",
      plan.taskId,
      view.taskId
    );
  }
  await settleManhua3dTaskRefund(user.id, view, deps);
  return view;
}

/** 单图 / 多视角建模（含代码动画空间演员）：新任务先扣积分再建；已有任务复用不扣。 */
export async function submitPaidManhua3dTask(
  user: Manhua3dBillingUser,
  input: Manhua3dCreateInput,
  deps: Manhua3dBillingDeps = productionDeps()
): Promise<Manhua3dTaskView> {
  // 18 / 24 积分按 standard 或 detailed 贴图定价；8K 贴图与拆部件上游最高 $0.90/次，
  // 且 8K 贴图超出绑骨/预演贴图预算（探针 20261221082539-1c56f2cc），一般用户不开放这两项。
  if (
    !isManhua3dBillingExempt(user) &&
    (input.options?.textureQuality === "extreme" || input.options?.generateParts === true)
  ) {
    throw new Error("manhua3d_option_not_available");
  }
  const taskId = deps.expectedTaskId({ ...input, userId: user.id });
  const existing = await deps.readExisting(taskId, user.id);
  if (existing) {
    const view = await deps.create({ ...input, userId: user.id });
    await settleManhua3dTaskRefund(user.id, view, deps);
    return view;
  }
  const multiview = (input.multiviewImageUrls || []).length > 0;
  const credits = manhua3dBuildCredits({
    detailedGeometry:
      multiview || input.options?.geometryQuality === "detailed",
  });
  const view = await chargeThenRun(
    user,
    { taskId, credits, label: multiview ? "3D 多视角建模" : "3D 建模" },
    () => deps.create({ ...input, userId: user.id }),
    deps
  );
  return view as Manhua3dTaskView;
}

/** 明确失败任务的重试 = 新的上游任务，照价扣；非 failed 状态交任务模块抛原错误（不扣）。 */
export async function retryPaidManhua3dTask(
  user: Manhua3dBillingUser,
  previousTaskId: string,
  deps: Manhua3dBillingDeps = productionDeps()
): Promise<Manhua3dTaskView | null> {
  const plan = await deps.retryPlan(previousTaskId, user.id);
  if (!plan) return null;
  if (plan.status !== "failed") return deps.retry(previousTaskId, user.id);
  const existing = await deps.readExisting(plan.nextTaskId, user.id);
  if (existing) {
    const view = await deps.retry(previousTaskId, user.id);
    await settleManhua3dTaskRefund(user.id, view, deps);
    return view;
  }
  return chargeThenRun(
    user,
    {
      taskId: plan.nextTaskId,
      credits: manhua3dBuildCredits({
        detailedGeometry: plan.detailedGeometry,
      }),
      label: "3D 重试建模",
    },
    () => deps.retry(previousTaskId, user.id),
    deps
  );
}

/**
 * 重试报价（只读，不扣不建）：按原任务实际模式给出重试的积分价，前端确认框只显示这一个数。
 * 与 retryPaidManhua3dTask 同一判定（readManhua3dRetryBillingPlan.detailedGeometry → manhua3dBuildCredits）。
 * 非本人任务回 null；管理员 / 监管 exempt=true（照样回价，前端显示免扣）。
 */
export async function quoteManhua3dRetry(
  user: Manhua3dBillingUser,
  previousTaskId: string,
  deps: Pick<Manhua3dBillingDeps, "retryPlan"> = productionDeps()
): Promise<{ taskId: string; credits: number; detailedGeometry: boolean; exempt: boolean } | null> {
  const plan = await deps.retryPlan(previousTaskId, user.id);
  if (!plan) return null;
  return {
    taskId: previousTaskId,
    credits: manhua3dBuildCredits({ detailedGeometry: plan.detailedGeometry }),
    detailedGeometry: plan.detailedGeometry,
    exempt: isManhua3dBillingExempt(user),
  };
}

/** 查询并在观察到 failed 终态时幂等退款。签名与 getManhua3dTask 相同，可直接替换注入。 */
export async function getManhua3dTaskWithRefund(
  taskId: string,
  userId: number,
  deps: Manhua3dBillingDeps = productionDeps()
): Promise<Manhua3dTaskView | null> {
  const view = await deps.get(taskId, userId);
  await settleManhua3dTaskRefund(userId, view, deps);
  return view;
}

/** 给代码动画空间演员注入用：签名同 createManhua3dTask，扣费主体固定为当前登录用户。 */
export function paidManhua3dCreatorFor(
  user: Manhua3dBillingUser,
  deps: Manhua3dBillingDeps = productionDeps()
): typeof createManhua3dTask {
  return input =>
    submitPaidManhua3dTask(user, { ...input, userId: user.id }, deps);
}
