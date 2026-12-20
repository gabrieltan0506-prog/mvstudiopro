/** 小说工作台 · 各环节计费（1112）：全部 mock，不连库、不调模型。 */
import { it, expect, vi, describe } from "vitest";
vi.mock("./manhuaViralTemplateStore", () => ({
  listMergedApprovedManhuaViralTemplatesGrouped: vi.fn(),
  resolveViralTemplateForExpand: vi.fn(),
}));
vi.mock("./manhuaNovelAdaptationRun", () => ({ callNovelStage: vi.fn() }));
import { TRPCError } from "@trpc/server";
import {
  NOVEL_STEP_NEED_CREDITS,
  NOVEL_STEP_UNPAID,
  novelChargedLaneCredits,
  novelImitationSkeletonCredits,
  novelLaneCredits,
  novelStepChargeKey,
  novelStepCredits,
  type NovelStepBillingInput,
} from "../../shared/novelStepBilling";
import { assertNovelStepAffordable, replayNovelStepCharge, settleNovelStep, type NovelStepBillingDeps } from "./novelStepBilling";
import { runNovelImitationSkeleton } from "./novelWorkspaceTest";
import { novelImitationSkeletonKey } from "./novelImitationSkeleton";

/** 模拟 deductCreditsAmount：同 chargeKey 只扣一次；余额不足返回 success=false。 */
function ledger(balance: number) {
  const charged = new Map<string, number>();
  const deps: NovelStepBillingDeps = {
    balance: vi.fn(async () => ({ totalAvailable: balance })),
    charge: vi.fn(async (_u: number, amount: number, _a: string, _d?: string, opts?: { chargeKey?: string }) => {
      const key = opts?.chargeKey ?? "";
      if (charged.has(key)) return { success: true, cost: charged.get(key)!, alreadyCharged: true };
      if (balance < amount) return { success: false, cost: 0 };
      balance -= amount;
      charged.set(key, amount);
      return { success: true, cost: amount };
    }),
  };
  return { deps, charged, left: () => balance };
}

describe("预检", () => {
  it("余额不足拒绝，提示所需积分", async () => {
    const { deps } = ledger(4);
    await expect(assertNovelStepAffordable(1, "user", 5, deps)).rejects.toMatchObject({
      code: "PAYMENT_REQUIRED",
      message: NOVEL_STEP_NEED_CREDITS(5),
    });
    await expect(assertNovelStepAffordable(1, "user", 4, deps)).resolves.toBeUndefined();
  });
  it("管理员 / supervisor 不预检", async () => {
    const { deps } = ledger(0);
    await assertNovelStepAffordable(1, "admin", 40, deps);
    await assertNovelStepAffordable(1, "supervisor", 40, deps);
    expect(deps.balance).not.toHaveBeenCalled();
  });
});

describe("结算与重放", () => {
  it("成功扣一次，chargeKey 按 requestId", async () => {
    const { deps, left } = ledger(30);
    const settled = await settleNovelStep(7, "req-1", 10, "小说大纲", deps);
    expect(settled).toEqual({ price: 10, cost: 10, chargeKey: novelStepChargeKey(7, "req-1") });
    expect(left()).toBe(20);
    expect(deps.charge).toHaveBeenCalledTimes(1);
  });
  it("同 requestId 重放 / 重复结算不重复扣", async () => {
    const { deps, left } = ledger(30);
    const settled = await settleNovelStep(7, "req-1", 10, "小说大纲", deps);
    await replayNovelStepCharge(7, settled, "小说大纲", deps);
    await settleNovelStep(7, "req-1", 10, "小说大纲", deps);
    expect(left()).toBe(20);
  });
  it("余额不足（未成功或抛不足）→ PAYMENT_REQUIRED 未交付", async () => {
    const { deps } = ledger(3);
    await expect(settleNovelStep(7, "req-2", 10, "小说正文", deps)).rejects.toMatchObject({ code: "PAYMENT_REQUIRED", message: NOVEL_STEP_UNPAID });
    const throwing: NovelStepBillingDeps = {
      balance: async () => ({ totalAvailable: 0 }),
      charge: async () => {
        throw Object.assign(new Error("积分不足"), { name: "InsufficientCreditsError" });
      },
    };
    await expect(settleNovelStep(7, "req-3", 10, "小说正文", throwing)).rejects.toBeInstanceOf(TRPCError);
  });
  it("价格为 0 不调用扣费；重放无记录不扣", async () => {
    const { deps } = ledger(0);
    expect((await settleNovelStep(7, "req-4", 0, "x", deps)).cost).toBe(0);
    await replayNovelStepCharge(7, undefined, "x", deps);
    expect(deps.charge).not.toHaveBeenCalled();
  });
});

describe("审稿改稿三种模式的价格", () => {
  const base: NovelStepBillingInput = { stage: "revise", modelPreference: "auto", reviewModelPreference: "glm54", rewriteModelPreference: "hydrogen" };
  it("审稿改稿 = 审稿 + 改稿；只审稿 = 审稿；按所选意见改稿 = 改稿", () => {
    expect(novelStepCredits(base)).toBe(15);
    expect(novelStepCredits({ ...base, reviseMode: "review_only" })).toBe(10);
    expect(novelStepCredits({ ...base, reviewOverride: {} as never })).toBe(5);
  });
});

describe("2026-12-20 三档价与降档收费（裁定 4a）", () => {
  const now = Date.parse("2026-12-20T12:00:00+08:00");
  it("所选档价：卓越 100 / 优秀 10 / 完美 5；自动按优秀；旧值迁移后计价", () => {
    expect(novelStepCredits({ stage: "chapter", modelPreference: "opus" }, now)).toBe(100);
    expect(novelStepCredits({ stage: "chapter", modelPreference: "glm54" }, now)).toBe(10);
    expect(novelStepCredits({ stage: "chapter", modelPreference: "hydrogen" }, now)).toBe(5);
    expect(novelStepCredits({ stage: "chapter", modelPreference: "auto" }, now)).toBe(10);
    expect(novelStepCredits({ stage: "chapter" }, now)).toBe(10);
    expect(novelLaneCredits("carbon", now)).toBe(100);
    expect(novelLaneCredits("glm", now)).toBe(10);
    expect(novelLaneCredits("deepseek", now)).toBe(5);
    // 卓越旧特价窗口内的时刻也按 100（特价已过期、条目不再带特价）
    expect(novelLaneCredits("opus", Date.parse("2026-11-20T00:00:00+08:00"))).toBe(100);
    expect(() => novelLaneCredits("kimi", now)).toThrow("未知线路");
  });
  it("按实际成功的线路收：选卓越由 GLM 5.4 成功收 10、由 Hydrogen 成功收 5；选便宜档落到别档不高于所选", () => {
    const opus = { stage: "outline" as const, modelPreference: "opus" as const };
    expect(novelStepCredits(opus, now, { main: "opus" })).toBe(100);
    expect(novelStepCredits(opus, now, { main: "glm54" })).toBe(10);
    expect(novelStepCredits(opus, now, { main: "hydrogen" })).toBe(5);
    expect(novelStepCredits(opus, now, {})).toBe(100);
    expect(novelStepCredits({ stage: "outline", modelPreference: "glm54" }, now, { main: "hydrogen" })).toBe(5);
    expect(novelStepCredits({ stage: "outline", modelPreference: "glm54" }, now, { main: "opus" })).toBe(10);
    expect(novelStepCredits({ stage: "outline", modelPreference: "hydrogen" }, now, { main: "glm54" })).toBe(5);
    expect(novelChargedLaneCredits("opus", "glm54", now)).toBe(10);
    // 仿写正文每集不低于 15：选卓越落 GLM 5.4 → 15
    expect(novelStepCredits({ ...opus, stage: "chapter", imitation: {} }, now, { main: "glm54" })).toBe(15);
    // 审稿改稿两步各按各的实际线路
    const revise: NovelStepBillingInput = { stage: "revise", modelPreference: "opus" };
    expect(novelStepCredits(revise, now)).toBe(200);
    expect(novelStepCredits(revise, now, { review: "glm54", revise: "hydrogen" })).toBe(15);
    expect(novelStepCredits({ ...revise, reviseMode: "review_only" }, now, { review: "hydrogen" })).toBe(5);
    expect(novelStepCredits({ ...revise, reviewOverride: {} as never }, now, { revise: "glm54" })).toBe(10);
  });
});

describe("底稿拆解", () => {
  const baseText = "示例底稿".repeat(40);
  const skeleton = { beats: [{ index: 1, name: "开局", function: "钩子", position: "第1章", roles: ["主角"], summary: "功能" }], properNouns: [] };
  const collect = async () => ({ scored: false, wholeCollected: false, highlightCount: 0 });
  it("预检不足不拆；成功扣一次；同底稿同线路再拆不重复扣", async () => {
    const price = novelImitationSkeletonCredits();
    const poor = ledger(price - 1);
    const resolve = vi.fn(async () => skeleton as never);
    await expect(runNovelImitationSkeleton(7, { requestId: "a", baseText }, { resolve, collect, role: "user", billing: poor.deps })).rejects.toMatchObject({
      code: "PAYMENT_REQUIRED",
    });
    expect(resolve).not.toHaveBeenCalled();
    const rich = ledger(price * 3);
    await runNovelImitationSkeleton(7, { requestId: "a", baseText }, { resolve, collect, role: "user", billing: rich.deps });
    await runNovelImitationSkeleton(7, { requestId: "b", baseText }, { resolve, collect, role: "user", billing: rich.deps });
    expect(rich.left()).toBe(price * 2);
    expect(rich.charged.size).toBe(1);
  });
  it("2026-12-20 换线路前已拆的底稿（旧值 carbon）与新值 opus 同一缓存键 / 扣费键：不重拆、不重扣", async () => {
    expect(novelImitationSkeletonKey(baseText, "opus")).toBe(novelImitationSkeletonKey(baseText, "carbon"));
    expect(novelImitationSkeletonKey(baseText, "glm54")).toBe(novelImitationSkeletonKey(baseText, "glm"));
    expect(novelImitationSkeletonKey(baseText, "hydrogen")).toBe(novelImitationSkeletonKey(baseText, "deepseek"));
    expect(novelImitationSkeletonKey(baseText, "opus")).not.toBe(novelImitationSkeletonKey(baseText, "glm54"));
    const price = novelImitationSkeletonCredits();
    const rich = ledger(price * 3);
    const resolve = vi.fn(async () => skeleton as never);
    await runNovelImitationSkeleton(7, { requestId: "d", baseText, modelPreference: "carbon" as never }, { resolve, collect, role: "user", billing: rich.deps });
    await runNovelImitationSkeleton(7, { requestId: "e", baseText, modelPreference: "opus" }, { resolve, collect, role: "user", billing: rich.deps });
    expect(rich.charged.size).toBe(1);
  });
  it("拆解失败不扣", async () => {
    const { deps } = ledger(1000);
    const resolve = vi.fn(async () => {
      throw new Error("x");
    });
    await expect(runNovelImitationSkeleton(7, { requestId: "c", baseText }, { resolve, collect, billing: deps })).rejects.toBeInstanceOf(TRPCError);
    expect(deps.charge).not.toHaveBeenCalled();
  });
});
