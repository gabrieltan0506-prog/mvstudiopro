import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { SubmitRejectedError, SubmitUnknownError } from "./submitOutcomeErrors.js";
import {
  createManhua3dTask,
  expectedManhua3dTaskId,
  getManhua3dTask,
  readExistingManhua3dTask,
  readManhua3dRetryBillingPlan,
  resetManhua3dTaskDependenciesForTests,
  retryManhua3dTask,
  setManhua3dTaskDependenciesForTests,
} from "./manhua3dTask.js";
import {
  getManhua3dTaskWithRefund,
  paidManhua3dCreatorFor,
  resetManhua3dBillingCacheForTests,
  retryPaidManhua3dTask,
  submitPaidManhua3dTask,
  type Manhua3dBillingDeps,
} from "./manhua3dBilling.js";
import {
  MANHUA_3D_DETAILED_BUILD_CREDITS,
  MANHUA_3D_STANDARD_BUILD_CREDITS,
} from "../../shared/manhua3dPricing.js";

/** 内存版积分账：与 credits.ts 同语义——同 chargeKey 只扣一次，同 refundKey 只退一次，余额不足抛 INSUFFICIENT_CREDITS。 */
function fakeLedger(balance = 100) {
  const charges = new Map<string, number>();
  const refunds = new Set<string>();
  const state = { balance };
  const deduct = vi.fn(async (_userId: number, amount: number, _action: string, _desc?: string, opts?: { chargeKey?: string }) => {
    const key = String(opts?.chargeKey);
    if (charges.has(key)) return { success: true, cost: charges.get(key)!, remainingBalance: -1, source: "personal" as const, alreadyCharged: true };
    if (state.balance < amount) throw Object.assign(new Error("Credits 不足"), { code: "INSUFFICIENT_CREDITS" });
    state.balance -= amount;
    charges.set(key, amount);
    return { success: true, cost: amount, remainingBalance: state.balance, source: "personal" as const };
  });
  const refundByKey = vi.fn(async (input: { chargeKey: string; refundKey: string }) => {
    const cost = charges.get(input.chargeKey);
    if (!cost) return { refunded: 0 };
    if (!refunds.has(input.refundKey)) {
      refunds.add(input.refundKey);
      state.balance += cost;
    }
    return { refunded: cost };
  });
  const deps: Manhua3dBillingDeps = {
    deduct: deduct as unknown as Manhua3dBillingDeps["deduct"],
    refundByKey: refundByKey as unknown as Manhua3dBillingDeps["refundByKey"],
    create: createManhua3dTask,
    retry: retryManhua3dTask,
    get: getManhua3dTask,
    readExisting: readExistingManhua3dTask,
    expectedTaskId: expectedManhua3dTaskId,
    retryPlan: readManhua3dRetryBillingPlan,
  };
  return { deps, deduct, refundByKey, charges, refunds, state };
}

const user = { id: 7, role: "user" };
const input = {
  userId: 7,
  assetRef: "character:black-horse",
  sourceVersion: "sha256:source-v1",
  sourceImageUrl: "https://assets.test/black-horse-front.png",
};
const running = () => vi.fn().mockResolvedValue({ state: "running", status: "processing" });

describe("manhua3dBilling", () => {
  let dir = "";
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "manhua3d-billing-test-"));
    vi.stubEnv("MANHUA_3D_TASK_DIR", dir);
    vi.stubEnv("WAVESPEED_API_KEY", "test-key");
    resetManhua3dBillingCacheForTests();
  });
  afterEach(async () => {
    resetManhua3dTaskDependenciesForTests();
    vi.unstubAllEnvs();
    await fs.rm(dir, { recursive: true, force: true });
  });

  it("预算的 taskId 与任务模块实际建出的一致（单图默认 / 显式选项 / 多视角 / 重试）", async () => {
    const submit = vi.fn(async () => ({ predictionId: "p1" }));
    const submitMultiview = vi.fn(async () => ({ predictionId: "p2" }));
    setManhua3dTaskDependenciesForTests({ isConfigured: () => true, submit: vi.fn().mockRejectedValue(new SubmitRejectedError("bad")), submitMultiview, poll: running() });
    const plain = await createManhua3dTask(input);
    expect(expectedManhua3dTaskId(input)).toBe(plain.taskId);
    const legacy = { ...input, options: { delight: false, autoSize: false, geometryQuality: "detailed" as const } };
    expect(expectedManhua3dTaskId(legacy)).toBe((await createManhua3dTask(legacy)).taskId);
    const mv = { ...input, multiviewImageUrls: ["https://a.test/f.png", "https://a.test/l.png"], multiviewVersion: "views:v1", options: { geometryQuality: "detailed" as const, textureQuality: "standard" as const } };
    expect(expectedManhua3dTaskId(mv)).toBe((await createManhua3dTask(mv)).taskId);
    setManhua3dTaskDependenciesForTests({ isConfigured: () => true, submit, submitMultiview, poll: running() });
    const plan = await readManhua3dRetryBillingPlan(plain.taskId, 7);
    expect(plan).toMatchObject({ status: "failed", detailedGeometry: false });
    expect((await retryManhua3dTask(plain.taskId, 7))?.taskId).toBe(plan?.nextTaskId);
    expect(await readManhua3dRetryBillingPlan(plain.taskId, 8)).toBeNull();
  });

  it("新任务扣一次 18 积分且扣在上游提交之前；同输入再提交 = 复用，不再扣", async () => {
    const ledger = fakeLedger();
    const order: string[] = [];
    const realDeduct = ledger.deps.deduct;
    ledger.deps.deduct = (async (...args: Parameters<Manhua3dBillingDeps["deduct"]>) => {
      order.push("deduct");
      return realDeduct(...args);
    }) as Manhua3dBillingDeps["deduct"];
    const submit = vi.fn(async () => { order.push("submit"); return { predictionId: "p1" }; });
    setManhua3dTaskDependenciesForTests({ isConfigured: () => true, submit, poll: running() });
    const first = await submitPaidManhua3dTask(user, input, ledger.deps);
    expect(first.status).toBe("running");
    expect(order).toEqual(["deduct", "submit"]);
    expect(ledger.state.balance).toBe(100 - MANHUA_3D_STANDARD_BUILD_CREDITS);
    const again = await submitPaidManhua3dTask(user, input, ledger.deps);
    expect(again.taskId).toBe(first.taskId);
    expect(ledger.deduct).toHaveBeenCalledTimes(1);
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("并发双击同一任务：只扣一笔、只出站一次", async () => {
    const ledger = fakeLedger();
    const submit = vi.fn(async () => ({ predictionId: "p1" }));
    setManhua3dTaskDependenciesForTests({ isConfigured: () => true, submit, poll: running() });
    await Promise.all([submitPaidManhua3dTask(user, input, ledger.deps), submitPaidManhua3dTask(user, input, ledger.deps)]);
    expect(ledger.charges.size).toBe(1);
    expect(ledger.state.balance).toBe(100 - MANHUA_3D_STANDARD_BUILD_CREDITS);
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("余额不足：中文错误，不建任务、不出站", async () => {
    const ledger = fakeLedger(5);
    const submit = vi.fn(async () => ({ predictionId: "p1" }));
    setManhua3dTaskDependenciesForTests({ isConfigured: () => true, submit, poll: running() });
    await expect(submitPaidManhua3dTask(user, input, ledger.deps)).rejects.toMatchObject({
      code: "PAYMENT_REQUIRED",
      message: expect.stringContaining("积分不足"),
    });
    expect(submit).not.toHaveBeenCalled();
    expect(await readExistingManhua3dTask(expectedManhua3dTaskId(input), 7)).toBeNull();
  });

  it("管理员 / 监管不扣", async () => {
    const ledger = fakeLedger();
    setManhua3dTaskDependenciesForTests({ isConfigured: () => true, submit: vi.fn(async () => ({ predictionId: "p1" })), poll: running() });
    await submitPaidManhua3dTask({ id: 7, role: "admin" }, input, ledger.deps);
    await submitPaidManhua3dTask({ id: 7, role: "supervisor" }, { ...input, assetRef: "character:other" }, ledger.deps);
    expect(ledger.deduct).not.toHaveBeenCalled();
  });

  it("上游明确拒收 → failed → 原路退款恰好一次（后续轮询不再退）", async () => {
    const ledger = fakeLedger();
    setManhua3dTaskDependenciesForTests({ isConfigured: () => true, submit: vi.fn().mockRejectedValue(new SubmitRejectedError("bad image")), poll: running() });
    const view = await submitPaidManhua3dTask(user, input, ledger.deps);
    expect(view.status).toBe("failed");
    expect(ledger.state.balance).toBe(100);
    await getManhua3dTaskWithRefund(view.taskId, 7, ledger.deps);
    resetManhua3dBillingCacheForTests();
    await getManhua3dTaskWithRefund(view.taskId, 7, ledger.deps);
    expect(ledger.refunds.size).toBe(1);
    expect(ledger.state.balance).toBe(100);
  });

  it("上游任务轮询到 failed：查询时退款一次", async () => {
    const ledger = fakeLedger();
    const poll = vi.fn()
      .mockResolvedValueOnce({ state: "running", status: "processing" })
      .mockResolvedValue({ state: "failed", status: "failed", error: "upstream failed" });
    setManhua3dTaskDependenciesForTests({ isConfigured: () => true, submit: vi.fn(async () => ({ predictionId: "p1" })), poll });
    const view = await submitPaidManhua3dTask(user, input, ledger.deps);
    expect(view.status).toBe("running");
    expect(ledger.state.balance).toBe(100 - MANHUA_3D_STANDARD_BUILD_CREDITS);
    const after = await getManhua3dTaskWithRefund(view.taskId, 7, ledger.deps);
    expect(after?.status).toBe("failed");
    await getManhua3dTaskWithRefund(view.taskId, 7, ledger.deps);
    expect(ledger.refunds.size).toBe(1);
    expect(ledger.state.balance).toBe(100);
  });

  it("提交结果不明（reconcile_manual）不退款", async () => {
    const ledger = fakeLedger();
    setManhua3dTaskDependenciesForTests({ isConfigured: () => true, submit: vi.fn().mockRejectedValue(new SubmitUnknownError("socket hang up")), poll: running() });
    const view = await submitPaidManhua3dTask(user, input, ledger.deps);
    expect(view.status).toBe("reconcile_manual");
    await getManhua3dTaskWithRefund(view.taskId, 7, ledger.deps);
    expect(ledger.refundByKey).not.toHaveBeenCalled();
    expect(ledger.state.balance).toBe(100 - MANHUA_3D_STANDARD_BUILD_CREDITS);
  });

  it("建单前失败（服务未配置）：扣后立即退回，余额不变", async () => {
    const ledger = fakeLedger();
    setManhua3dTaskDependenciesForTests({ isConfigured: () => false });
    await expect(submitPaidManhua3dTask(user, input, ledger.deps)).rejects.toThrow("manhua3d_service_unavailable");
    expect(ledger.state.balance).toBe(100);
    expect(ledger.refunds.size).toBe(1);
  });

  it("重试明确失败的任务按新任务扣费；对待核对任务重试不扣并保留原错误", async () => {
    const ledger = fakeLedger();
    const submit = vi.fn().mockRejectedValueOnce(new SubmitRejectedError("bad")).mockResolvedValue({ predictionId: "p2" });
    setManhua3dTaskDependenciesForTests({ isConfigured: () => true, submit, poll: running() });
    const failed = await submitPaidManhua3dTask(user, input, ledger.deps);
    expect(failed.status).toBe("failed");
    const retried = await retryPaidManhua3dTask(user, failed.taskId, ledger.deps);
    expect(retried?.status).toBe("running");
    expect(ledger.state.balance).toBe(100 - MANHUA_3D_STANDARD_BUILD_CREDITS);
    expect(ledger.charges.has(`manhua3d:${retried?.taskId}`)).toBe(true);
    // 同一重试请求重复点：复用，不再扣
    await retryPaidManhua3dTask(user, failed.taskId, ledger.deps);
    expect(ledger.charges.size).toBe(2);
    expect(await retryPaidManhua3dTask({ id: 8, role: "user" }, failed.taskId, ledger.deps)).toBeNull();

    setManhua3dTaskDependenciesForTests({ isConfigured: () => true, submit: vi.fn().mockRejectedValue(new SubmitUnknownError("?")), poll: running() });
    const unknown = await submitPaidManhua3dTask(user, { ...input, assetRef: "character:b" }, ledger.deps);
    const before = ledger.deduct.mock.calls.length;
    await expect(retryPaidManhua3dTask(user, unknown.taskId, ledger.deps)).rejects.toThrow("manhua3d_retry_reconcile_forbidden");
    expect(ledger.deduct.mock.calls.length).toBe(before);
  });

  it("多视角 / 空间演员（精细几何）按 24 积分扣", async () => {
    const ledger = fakeLedger();
    setManhua3dTaskDependenciesForTests({ isConfigured: () => true, submit: vi.fn(async () => ({ predictionId: "p1" })), submitMultiview: vi.fn(async () => ({ predictionId: "p2" })), poll: running() });
    await submitPaidManhua3dTask(user, { ...input, multiviewImageUrls: ["https://a.test/f.png", "https://a.test/l.png"], multiviewVersion: "views:v1", options: { geometryQuality: "detailed", textureQuality: "standard" } }, ledger.deps);
    expect(ledger.state.balance).toBe(100 - MANHUA_3D_DETAILED_BUILD_CREDITS);
    const createActor = paidManhua3dCreatorFor(user, ledger.deps);
    await createActor({ ...input, assetRef: "ink:p:actor:0", options: { geometryQuality: "detailed", textureQuality: "standard", delight: true, autoSize: true, quad: false } });
    expect(ledger.state.balance).toBe(100 - 2 * MANHUA_3D_DETAILED_BUILD_CREDITS);
  });
  it("一般用户不能提交 8K 贴图或拆部件（管理员可以），拒绝时不扣费不出站", async () => {
    const submit = vi.fn(async () => ({ predictionId: "p-x" }));
    setManhua3dTaskDependenciesForTests({ isConfigured: () => true, submit, poll: running() });
    const ledger = fakeLedger();
    await expect(submitPaidManhua3dTask(user, { ...input, options: { textureQuality: "extreme" } } as never, ledger.deps)).rejects.toThrow("manhua3d_option_not_available");
    await expect(submitPaidManhua3dTask(user, { ...input, options: { generateParts: true } } as never, ledger.deps)).rejects.toThrow("manhua3d_option_not_available");
    expect(ledger.deduct).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
    await submitPaidManhua3dTask({ id: 1, role: "admin" }, { ...input, userId: 1, options: { textureQuality: "extreme" } } as never, ledger.deps);
    expect(ledger.deduct).not.toHaveBeenCalled();
  });
});
