import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  chargeManhuaWorld,
  isManhuaWorldChargeEnabled,
  manhuaWorldChargeKey,
  manhuaWorldRefundKey,
  refundManhuaWorld,
  resetManhuaWorldBillingCacheForTests,
  type ManhuaWorldBillingDeps,
} from "./manhuaWorldBilling.js";
import {
  MANHUA_WORLD_DRAFT_CREDITS,
  MANHUA_WORLD_STANDARD_CREDITS,
  manhuaWorldCredits,
} from "../../shared/manhuaWorldAtlasPricing.js";

/** 内存版积分账：同 chargeKey 只扣一次，同 refundKey 只退一次，余额不足抛 INSUFFICIENT_CREDITS。 */
function fakeLedger(balance = 1000, flag: string | undefined = "1") {
  const charges = new Map<string, number>();
  const refunds = new Set<string>();
  const state = { balance, flag };
  const deduct = vi.fn(
    async (_u: number, amount: number, _a: string, _d?: string, opts?: { chargeKey?: string }) => {
      const key = String(opts?.chargeKey);
      if (charges.has(key)) {
        return { success: true, cost: charges.get(key)!, remainingBalance: -1, source: "personal" as const, alreadyCharged: true };
      }
      if (state.balance < amount) {
        throw Object.assign(new Error("Credits 不足"), { code: "INSUFFICIENT_CREDITS" });
      }
      state.balance -= amount;
      charges.set(key, amount);
      return { success: true, cost: amount, remainingBalance: state.balance, source: "personal" as const };
    }
  );
  const refundByKey = vi.fn(async (input: { chargeKey: string; refundKey: string }) => {
    const cost = charges.get(input.chargeKey);
    if (!cost) return { refunded: 0 };
    if (!refunds.has(input.refundKey)) {
      refunds.add(input.refundKey);
      state.balance += cost;
    }
    return { refunded: cost };
  });
  const deps: ManhuaWorldBillingDeps = {
    deduct: deduct as unknown as ManhuaWorldBillingDeps["deduct"],
    refundByKey: refundByKey as unknown as ManhuaWorldBillingDeps["refundByKey"],
    env: () => state.flag,
  };
  return { deps, deduct, refundByKey, state, charges };
}

describe("manhuaWorldBilling", () => {
  beforeEach(() => resetManhuaWorldBillingCacheForTests());

  it("prices: standard 240 / draft 75", () => {
    expect(MANHUA_WORLD_STANDARD_CREDITS).toBe(240);
    expect(MANHUA_WORLD_DRAFT_CREDITS).toBe(75);
    expect(manhuaWorldCredits("standard")).toBe(240);
    expect(manhuaWorldCredits("draft")).toBe(75);
  });

  it("switch parsing: default off", () => {
    expect(isManhuaWorldChargeEnabled(undefined)).toBe(false);
    expect(isManhuaWorldChargeEnabled("")).toBe(false);
    expect(isManhuaWorldChargeEnabled("0")).toBe(false);
    expect(isManhuaWorldChargeEnabled("false")).toBe(false);
    expect(isManhuaWorldChargeEnabled("1")).toBe(true);
    expect(isManhuaWorldChargeEnabled("TRUE")).toBe(true);
    expect(isManhuaWorldChargeEnabled(" on ")).toBe(true);
  });

  it("switch off: charge is a no-op; refund of a never-charged task is a 0 refund (balance unchanged)", async () => {
    const l = fakeLedger(1000, "");
    await expect(
      chargeManhuaWorld({ userId: 7, taskId: "t1", tier: "standard", isAdminOrSupervisor: false }, l.deps)
    ).resolves.toEqual({ charged: 0 });
    await refundManhuaWorld({ userId: 7, taskId: "t1", reason: "x" }, l.deps);
    expect(l.deduct).not.toHaveBeenCalled();
    expect(l.state.balance).toBe(1000);
  });

  it("refund ignores the switch: charged while on, switched off later, failure still refunds once", async () => {
    const l = fakeLedger(1000, "1");
    await chargeManhuaWorld({ userId: 7, taskId: "late", tier: "draft", isAdminOrSupervisor: false }, l.deps);
    expect(l.state.balance).toBe(925);
    l.state.flag = "";
    await refundManhuaWorld({ userId: 7, taskId: "late", reason: "上游拒收" }, l.deps);
    resetManhuaWorldBillingCacheForTests();
    await refundManhuaWorld({ userId: 7, taskId: "late", reason: "上游拒收" }, l.deps);
    expect(l.state.balance).toBe(1000);
    expect(l.refundByKey.mock.calls[0][0]).toMatchObject({
      chargeKey: manhuaWorldChargeKey("late"),
      refundKey: manhuaWorldRefundKey("late"),
    });
  });

  it("charges by tier with chargeKey manhuaWorld:<taskId>", async () => {
    const l = fakeLedger();
    expect(
      await chargeManhuaWorld({ userId: 7, taskId: "t1", tier: "standard", isAdminOrSupervisor: false }, l.deps)
    ).toEqual({ charged: 240 });
    expect(
      await chargeManhuaWorld({ userId: 7, taskId: "t2", tier: "draft", isAdminOrSupervisor: false }, l.deps)
    ).toEqual({ charged: 75 });
    expect(l.deduct.mock.calls[0][4]).toEqual({ chargeKey: "manhuaWorld:t1" });
    expect(l.deduct.mock.calls[0][2]).toBe("manhuaWorldBuild");
    expect(l.state.balance).toBe(1000 - 240 - 75);
  });

  it("idempotent: same taskId charged once even with concurrent double-submit", async () => {
    const l = fakeLedger();
    const input = { userId: 7, taskId: "dup", tier: "standard" as const, isAdminOrSupervisor: false };
    const [a, b] = await Promise.all([chargeManhuaWorld(input, l.deps), chargeManhuaWorld(input, l.deps)]);
    const c = await chargeManhuaWorld(input, l.deps);
    expect([a.charged, b.charged, c.charged]).toEqual([240, 240, 240]);
    expect(l.state.balance).toBe(760);
  });

  it("admin / supervisor exempt: charged 0, ledger untouched", async () => {
    const l = fakeLedger();
    expect(
      await chargeManhuaWorld({ userId: 1, taskId: "a", tier: "standard", isAdminOrSupervisor: true }, l.deps)
    ).toEqual({ charged: 0 });
    expect(l.deduct).not.toHaveBeenCalled();
  });

  it("insufficient balance -> PAYMENT_REQUIRED, nothing deducted", async () => {
    const l = fakeLedger(100);
    await expect(
      chargeManhuaWorld({ userId: 7, taskId: "p", tier: "standard", isAdminOrSupervisor: false }, l.deps)
    ).rejects.toMatchObject({ code: "PAYMENT_REQUIRED" });
    expect(l.state.balance).toBe(100);
  });

  it("other deduct error -> SERVICE_UNAVAILABLE", async () => {
    const l = fakeLedger();
    l.deduct.mockRejectedValueOnce(new Error("计费幂等索引未就绪"));
    await expect(
      chargeManhuaWorld({ userId: 7, taskId: "s", tier: "draft", isAdminOrSupervisor: false }, l.deps)
    ).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  it("rejects empty taskId before touching ledger", async () => {
    const l = fakeLedger();
    await expect(
      chargeManhuaWorld({ userId: 7, taskId: "  ", tier: "draft", isAdminOrSupervisor: false }, l.deps)
    ).rejects.toThrow("invalid_manhua_world_task_id");
    expect(l.deduct).not.toHaveBeenCalled();
  });

  it("refund returns the charge once; repeated refunds do not double-credit", async () => {
    const l = fakeLedger();
    await chargeManhuaWorld({ userId: 7, taskId: "f", tier: "standard", isAdminOrSupervisor: false }, l.deps);
    await refundManhuaWorld({ userId: 7, taskId: "f", reason: "上游拒收" }, l.deps);
    await refundManhuaWorld({ userId: 7, taskId: "f", reason: "上游拒收" }, l.deps);
    resetManhuaWorldBillingCacheForTests(); // 模拟重启后再退：DB 退款键兜底
    await refundManhuaWorld({ userId: 7, taskId: "f", reason: "上游拒收" }, l.deps);
    expect(l.state.balance).toBe(1000);
    expect(l.refundByKey).toHaveBeenCalledTimes(2);
    expect(l.refundByKey.mock.calls[0][0]).toMatchObject({
      chargeKey: manhuaWorldChargeKey("f"),
      refundKey: manhuaWorldRefundKey("f"),
      actionForLog: "manhuaWorldBuildRefund",
    });
  });

  it("refund with no charge (admin / legacy) is a 0 refund and settles", async () => {
    const l = fakeLedger();
    await refundManhuaWorld({ userId: 1, taskId: "none", reason: "x" }, l.deps);
    expect(l.state.balance).toBe(1000);
  });

  it("refund error propagates and is retried next call (not cached as settled)", async () => {
    const l = fakeLedger();
    await chargeManhuaWorld({ userId: 7, taskId: "r", tier: "draft", isAdminOrSupervisor: false }, l.deps);
    l.refundByKey.mockRejectedValueOnce(new Error("db down"));
    await expect(refundManhuaWorld({ userId: 7, taskId: "r", reason: "x" }, l.deps)).rejects.toThrow("db down");
    await refundManhuaWorld({ userId: 7, taskId: "r", reason: "x" }, l.deps);
    expect(l.state.balance).toBe(1000);
  });
});
