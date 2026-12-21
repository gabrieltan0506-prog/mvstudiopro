import { describe, expect, it, vi } from "vitest";
import { resolveManhuaWorldProvider, resolveManhuaWorldSubmitModel, resolveManhuaWorldTaskModel } from "./manhuaWorldProvider.js";
import { retryManhuaWorldForUser, submitManhuaWorldForUser, type ManhuaWorldSubmitDeps } from "./manhuaWorldSubmit.js";

describe("manhuaWorldProvider 开关", () => {
  it("显式 marble / atlas 优先；缺省 = 有 Atlas 钥匙才切 atlas", () => {
    expect(resolveManhuaWorldProvider({ MANHUA_WORLD_PROVIDER: "marble" }, true)).toBe("marble");
    expect(resolveManhuaWorldProvider({ MANHUA_WORLD_PROVIDER: "ATLAS" }, false)).toBe("atlas");
    expect(resolveManhuaWorldProvider({}, true)).toBe("marble");
    expect(resolveManhuaWorldProvider({}, false)).toBe("marble");
    expect(resolveManhuaWorldProvider({ MANHUA_WORLD_PROVIDER: "x" }, false)).toBe("marble");
  });
  it("任务层：atlas 时 Marble 档同档改投；marble 时原样", () => {
    expect(resolveManhuaWorldTaskModel("marble-1.1-plus", "atlas")).toBe("atlas-refined");
    expect(resolveManhuaWorldTaskModel("marble-1.0-draft", "atlas")).toBe("atlas-draft");
    expect(resolveManhuaWorldTaskModel("marble-1.1", "marble")).toBe("marble-1.1");
  });
  it("路由层：开关 marble 时只有管理员 / 监管且 Atlas 已配置才能显式用 atlas 档（付费试打）", () => {
    const opts = { provider: "marble" as const, atlasConfigured: true };
    expect(resolveManhuaWorldSubmitModel("atlas-draft", { role: "admin" }, opts)).toBe("atlas-draft");
    expect(resolveManhuaWorldSubmitModel("atlas-refined", { role: "supervisor" }, opts)).toBe("atlas-refined");
    expect(resolveManhuaWorldSubmitModel("atlas-refined", { role: "user" }, opts)).toBe("marble-1.1");
    expect(resolveManhuaWorldSubmitModel("atlas-draft", { role: "admin" }, { provider: "marble", atlasConfigured: false })).toBe("marble-1.0-draft");
    expect(resolveManhuaWorldSubmitModel("marble-1.1", { role: "user" }, { provider: "atlas", atlasConfigured: true })).toBe("atlas-refined");
  });
});

function makeDeps(over: Partial<ManhuaWorldSubmitDeps> = {}) {
  const view = { taskId: "mw_t1", status: "running" } as never;
  const deps = {
    charge: vi.fn(async () => ({ charged: 240 })),
    refund: vi.fn(async () => undefined),
    create: vi.fn(async () => view),
    retry: vi.fn(async () => view),
    plan: vi.fn((input: { model: string }) => ({ taskId: "mw_t1", model: input.model })),
    readExisting: vi.fn(async () => null),
    retryPlan: vi.fn(async () => ({ nextTaskId: "mw_t2", status: "failed", model: "atlas-draft", provider: "atlas" })),
    resolveModel: vi.fn((m: string) => m),
    ...over,
  };
  return deps as unknown as ManhuaWorldSubmitDeps & Record<string, ReturnType<typeof vi.fn>>;
}
const input = {
  sceneRef: "s",
  sourceVersion: "gs://b/s.png",
  sourceImageUrl: "https://signed.invalid/s.png",
  displayName: "场景",
  model: "atlas-refined" as const,
  prompt: { type: "image" as const, isPano: "auto" as const },
};

describe("manhuaWorldSubmit 扣费顺序", () => {
  it("Atlas 档：先扣（按 taskId、档次、身份）再建", async () => {
    const order: string[] = [];
    const deps = makeDeps({
      charge: vi.fn(async () => (order.push("charge"), { charged: 240 })),
      create: vi.fn(async () => (order.push("create"), { taskId: "mw_t1", status: "running" }) as never),
    });
    await submitManhuaWorldForUser({ id: 7, role: "user" }, input, deps);
    expect(order).toEqual(["charge", "create"]);
    expect(deps.charge).toHaveBeenCalledWith({ userId: 7, taskId: "mw_t1", tier: "standard", isAdminOrSupervisor: false });
  });
  it("已有回执：幂等复用，不扣不建；Marble 档不扣", async () => {
    const existing = makeDeps({ readExisting: vi.fn(async () => ({ taskId: "mw_t1", status: "succeeded" }) as never) });
    await submitManhuaWorldForUser({ id: 7 }, input, existing);
    expect(existing.charge).not.toHaveBeenCalled();
    expect(existing.create).not.toHaveBeenCalled();
    const marble = makeDeps();
    await submitManhuaWorldForUser({ id: 7 }, { ...input, model: "marble-1.1" }, marble);
    expect(marble.charge).not.toHaveBeenCalled();
  });
  it("扣费失败（余额不足）不建单；建单前错误退；结果不明不退；当场 failed 退", async () => {
    const poor = makeDeps({ charge: vi.fn(async () => { throw new Error("PAYMENT_REQUIRED"); }) });
    await expect(submitManhuaWorldForUser({ id: 7 }, input, poor)).rejects.toThrow();
    expect(poor.create).not.toHaveBeenCalled();

    const pre = makeDeps({ create: vi.fn(async () => { throw new Error("manhua_world_service_unavailable"); }) });
    await expect(submitManhuaWorldForUser({ id: 7 }, input, pre)).rejects.toThrow();
    expect(pre.refund).toHaveBeenCalledWith(expect.objectContaining({ userId: 7, taskId: "mw_t1" }));

    let calls = 0;
    const unknown = makeDeps({
      create: vi.fn(async () => { throw new Error("boom"); }),
      readExisting: vi.fn(async () => (calls++ === 0 ? null : ({ taskId: "mw_t1", status: "reconcile_manual" }) as never)),
    });
    await expect(submitManhuaWorldForUser({ id: 7 }, input, unknown)).rejects.toThrow();
    expect(unknown.refund).not.toHaveBeenCalled();

    const failed = makeDeps({ create: vi.fn(async () => ({ taskId: "mw_t1", status: "failed", errorZh: "上游拒绝" }) as never) });
    await submitManhuaWorldForUser({ id: 7 }, input, failed);
    expect(failed.refund).toHaveBeenCalledTimes(1);
  });
  it("重试：明确失败才按新 taskId 与原档扣；非失败交任务层抛原错误不扣", async () => {
    const deps = makeDeps();
    await retryManhuaWorldForUser({ id: 7, role: "user" }, "mw_t1", deps);
    expect(deps.charge).toHaveBeenCalledWith({ userId: 7, taskId: "mw_t2", tier: "draft", isAdminOrSupervisor: false });
    const busy = makeDeps({ retryPlan: vi.fn(async () => ({ nextTaskId: "mw_t2", status: "running", model: "atlas-draft", provider: "atlas" }) as never) });
    await retryManhuaWorldForUser({ id: 7 }, "mw_t1", busy);
    expect(busy.charge).not.toHaveBeenCalled();
    expect(busy.retry).toHaveBeenCalled();
  });
});
