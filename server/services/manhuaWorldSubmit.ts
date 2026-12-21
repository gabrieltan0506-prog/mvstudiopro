/**
 * 3D 世界面向用户的提交 / 重试（路由层共用：manhuaWorld、imageWorld）。
 *
 * 顺序（沿用 3D 建模 manhua3dBilling 的纪律）：
 *   1. 按开关与身份解析实际模型（resolveManhuaWorldSubmitModel）；planManhuaWorldTask 算出幂等 taskId（不建单、不出站）；
 *   2. 该 taskId 已有回执 = 幂等复用，不扣；
 *   3. 只有 Atlas 档才扣（chargeManhuaWorld；MANHUA_WORLD_CHARGE_ENABLED 关闭或管理员 / 监管时为 0），扣成功才建任务；
 *   4. 建单抛错且回执不存在（确定没出站）→ 退；回执存在且 failed → 退；结果不明（reconcile_manual）绝不退。
 *   任务之后在背景明确失败时，由 manhuaWorldTask.markFailed 按同一 taskId 幂等退（worker 兜底重试退款）。
 */
import { manhuaWorldModelTier, isManhuaWorldAtlasModel } from "../../shared/manhuaWorld3d.js";
import { chargeManhuaWorld, refundManhuaWorld } from "./manhuaWorldBilling.js";
import { resolveManhuaWorldSubmitModel } from "./manhuaWorldProvider.js";
import {
  createManhuaWorldTask,
  planManhuaWorldTask,
  readExistingManhuaWorldTask,
  readManhuaWorldRetryBillingPlan,
  retryManhuaWorldTask,
  type ManhuaWorldCreateInput,
  type ManhuaWorldTaskView,
} from "./manhuaWorldTask.js";

export type ManhuaWorldSubmitUser = { id: number; role?: string | null };

export type ManhuaWorldSubmitDeps = {
  charge: typeof chargeManhuaWorld;
  refund: typeof refundManhuaWorld;
  create: typeof createManhuaWorldTask;
  retry: typeof retryManhuaWorldTask;
  plan: typeof planManhuaWorldTask;
  readExisting: typeof readExistingManhuaWorldTask;
  retryPlan: typeof readManhuaWorldRetryBillingPlan;
  resolveModel: typeof resolveManhuaWorldSubmitModel;
};
type Deps = ManhuaWorldSubmitDeps;

/** 惰性取生产依赖：部分 mock 任务模块的路由测试只给了用到的那几个导出 */
function productionDeps(): Deps {
  return {
    charge: chargeManhuaWorld,
    refund: refundManhuaWorld,
    create: createManhuaWorldTask,
    retry: retryManhuaWorldTask,
    plan: planManhuaWorldTask,
    readExisting: readExistingManhuaWorldTask,
    retryPlan: readManhuaWorldRetryBillingPlan,
    resolveModel: resolveManhuaWorldSubmitModel,
  };
}

function privileged(user: ManhuaWorldSubmitUser): boolean {
  return user.role === "admin" || user.role === "supervisor";
}

async function refundQuietly(deps: Deps, userId: number, taskId: string, reason: string): Promise<void> {
  await deps.refund({ userId, taskId, reason }).catch((error) => console.error("[manhuaWorldSubmit] refund failed", taskId, error instanceof Error ? error.message : String(error)));
}

/** 建单前就会抛的错误：上游不可能已出站 */
const PRE_RECORD_ERRORS = /^(invalid_user_id|invalid_manhua_world_task_input|invalid_manhua_world_depth_meta:.*|manhua_world_service_unavailable|manhua_world_layout_unavailable|manhua_world_task_store_unavailable)$/;

async function chargeThenRun(
  deps: Deps,
  user: ManhuaWorldSubmitUser,
  plan: { taskId: string; atlas: boolean; tier: "standard" | "draft" },
  run: () => Promise<ManhuaWorldTaskView | null>,
): Promise<ManhuaWorldTaskView | null> {
  const charged = plan.atlas ? (await deps.charge({ userId: user.id, taskId: plan.taskId, tier: plan.tier, isAdminOrSupervisor: privileged(user) })).charged : 0;
  let view: ManhuaWorldTaskView | null;
  try {
    view = await run();
  } catch (error) {
    if (charged > 0) {
      const message = error instanceof Error ? error.message : String(error);
      let existing: ManhuaWorldTaskView | null | undefined;
      try {
        existing = await deps.readExisting(plan.taskId, user.id);
      } catch {
        existing = undefined;
      }
      if (existing === null || (existing === undefined && PRE_RECORD_ERRORS.test(message))) await refundQuietly(deps, user.id, plan.taskId, "3D 世界未能提交");
      else if (existing?.status === "failed") await refundQuietly(deps, user.id, plan.taskId, existing.errorZh || "3D 世界生成失败");
    }
    throw error;
  }
  if (view?.status === "failed" && plan.atlas) await refundQuietly(deps, user.id, view.taskId, view.errorZh || "3D 世界生成失败");
  return view;
}

export async function submitManhuaWorldForUser(
  user: ManhuaWorldSubmitUser,
  input: Omit<ManhuaWorldCreateInput, "userId">,
  deps: Deps = productionDeps(),
): Promise<ManhuaWorldTaskView> {
  const model = deps.resolveModel(input.model, user);
  const full: ManhuaWorldCreateInput = { ...input, userId: user.id, model };
  const plan = deps.plan(full);
  const existing = await deps.readExisting(plan.taskId, user.id);
  if (existing) return existing;
  const view = await chargeThenRun(deps, user, { taskId: plan.taskId, atlas: isManhuaWorldAtlasModel(plan.model), tier: manhuaWorldModelTier(plan.model) }, () => deps.create(full));
  return view as ManhuaWorldTaskView;
}

export async function retryManhuaWorldForUser(user: ManhuaWorldSubmitUser, previousTaskId: string, deps: Deps = productionDeps()): Promise<ManhuaWorldTaskView | null> {
  const plan = await deps.retryPlan(previousTaskId, user.id);
  if (!plan) return null;
  // 非 failed：交任务模块抛原错误（不扣）
  if (plan.status !== "failed") return deps.retry(previousTaskId, user.id);
  const existing = await deps.readExisting(plan.nextTaskId, user.id);
  if (existing) return deps.retry(previousTaskId, user.id);
  return chargeThenRun(
    deps,
    user,
    { taskId: plan.nextTaskId, atlas: plan.provider === "atlas", tier: manhuaWorldModelTier(plan.model) },
    () => deps.retry(previousTaskId, user.id),
  );
}
