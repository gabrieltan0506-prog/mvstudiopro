import { PGlite } from "@electric-sql/pglite";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BAZI_MATCH_CHARGE_ACTION, BAZI_MATCH_DEEP_CREDITS, BAZI_MATCH_TEXT_ZH } from "../../../shared/baziMatch";
import type { CreativeLlmHop } from "../creativeLlmHops";
import type { BaziMatchEngine } from "./engine";
import { baziMatchQuotaId, reserveBaziMatchFreeQuota } from "./freeQuota";
import {
  baziMatchChargeKey,
  baziMatchJobPrefix,
  getBaziMatchDeep,
  getBaziMatchFreeQuota,
  recoverInterruptedBaziMatchJobs,
  resetBaziMatchRuntimeForTest,
  runBaziMatchFree,
  startBaziMatchDeep,
  type BaziMatchDeps,
} from "./service";
import { deepInput, FAKE_FREE_RESULT, FAKE_RULES, fakeFacts, freeInput, goodOutput } from "./testFixtures";

const pg = new PGlite();
const db = drizzle(pg);
beforeAll(async () => {
  await db.execute(sql`CREATE TABLE jobs(id varchar(64) PRIMARY KEY, "userId" varchar(64) NOT NULL, type text NOT NULL, provider varchar(64) NOT NULL,
    status text NOT NULL DEFAULT 'queued', input json NOT NULL, output json, error text, attempts integer NOT NULL DEFAULT 0,
    "createdAt" timestamp NOT NULL DEFAULT now(), "updatedAt" timestamp NOT NULL DEFAULT now())`);
}, 30_000);
afterAll(() => pg.close());

const HOPS: CreativeLlmHop[] = [
  { modelName: "fake-a", gateway: "auto", label: "A" },
  { modelName: "fake-b", gateway: "auto", label: "B" },
  { modelName: "fake-c", gateway: "auto", label: "C" },
];
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function makeDeps(over: { invoke?: (input: any, instructions: string) => string; rules?: boolean; computeFree?: BaziMatchEngine["computeFree"] } = {}) {
  const store = new Map<string, Buffer>();
  const charge = vi.fn<BaziMatchDeps["charge"]>(async (_u, amount) => ({ success: true, cost: amount }));
  const refund = vi.fn<BaziMatchDeps["refund"]>(async () => ({ refunded: BAZI_MATCH_DEEP_CREDITS }));
  const invoke = vi.fn(async (hop: CreativeLlmHop, instructions: string, input: any, save: (n: string, v: unknown) => Promise<unknown>) => {
    await save("request", { instructions, input });
    return { text: over.invoke ? over.invoke(input, instructions) : JSON.stringify(goodOutput(input.relationship)), model: hop.modelName };
  });
  const computeFree = vi.fn(over.computeFree ?? (async () => FAKE_FREE_RESULT));
  const computeDeep = vi.fn<BaziMatchEngine["computeDeep"]>(async (input, rules) =>
    rules ? { available: true, facts: fakeFacts(input.relationship) } : { available: false, reason: "rulesMissing", messageKey: "deepUnavailable" });
  const deps: BaziMatchDeps = {
    createIfAbsent: async (name, buf) => {
      if (store.has(name)) return { created: false };
      store.set(name, buf);
      return { created: true };
    },
    put: async (name, buf) => { store.set(name, buf); },
    read: async (name) => store.get(name) ?? null,
    list: async (prefix) => Array.from(store.keys()).filter((k) => k.startsWith(prefix)),
    engine: {
      computeFree,
      computeDeep,
      loadRules: async () => (over.rules === false ? null : { data: FAKE_RULES, version: FAKE_RULES.version, objectName: "test/match.json", generation: "g1" }),
    },
    quotaDb: db,
    writer: { hops: HOPS, invoke },
    balance: async () => ({ totalAvailable: 10_000 }),
    charge,
    refund,
    now: () => Date.now(),
    log: () => {},
  };
  return { deps, store, charge, refund, invoke, computeFree, computeDeep };
}

const user = (id: number, role: string | null = "user") => ({ id, role });
beforeEach(() => resetBaziMatchRuntimeForTest());

describe("免费档次数", () => {
  it("第 1–3 次成功、第 4 次返回业务码且不再计算；剩余次数接口同步", async () => {
    const { deps, computeFree } = makeDeps();
    const u = user(101);
    for (let i = 1; i <= 3; i += 1) {
      const r = await runBaziMatchFree(u, freeInput(uuid(i)), deps);
      expect(r.ok).toBe(true);
      expect(r.quota).toEqual({ used: i, remaining: 3 - i, limit: 3, unlimited: false });
      if (r.ok) expect(r.result.items).toHaveLength(4);
    }
    expect(computeFree).toHaveBeenCalledTimes(3);
    const fourth = await runBaziMatchFree(u, freeInput(uuid(4)), deps);
    expect(fourth).toEqual({ ok: false, code: "freeQuotaExhausted", messageZh: BAZI_MATCH_TEXT_ZH.freeQuotaExhausted, quota: { used: 3, remaining: 0, limit: 3, unlimited: false } });
    expect(computeFree).toHaveBeenCalledTimes(3);
    expect(await getBaziMatchFreeQuota(u, deps)).toEqual({ used: 3, remaining: 0, limit: 3, unlimited: false });
  });

  it("同一 requestId 重送不重复计次；用完之后重送已登记的仍能取回结果", async () => {
    const { deps } = makeDeps();
    const u = user(102);
    await runBaziMatchFree(u, freeInput(uuid(1)), deps);
    const again = await runBaziMatchFree(u, freeInput(uuid(1)), deps);
    expect(again.ok).toBe(true);
    expect(again.quota.used).toBe(1);
    await runBaziMatchFree(u, freeInput(uuid(2)), deps);
    await runBaziMatchFree(u, freeInput(uuid(3)), deps);
    const replay = await runBaziMatchFree(u, freeInput(uuid(2)), deps);
    expect(replay.ok).toBe(true);
    expect(replay.quota.used).toBe(3);
    // 同一 requestId 换出生信息不能白用
    await expect(runBaziMatchFree(u, freeInput(uuid(2), { b: { ...freeInput("x").b, birth: { year: 1990, month: 1, day: 1, hour: 0, minute: 0 } } }), deps)).rejects.toThrow("另一组出生信息");
  });

  it("并发 6 个不同 requestId 最多占 3 次（单行原子 UPSERT）", async () => {
    const results = await Promise.all(Array.from({ length: 6 }, (_, i) => reserveBaziMatchFreeQuota(103, uuid(10 + i), "d", db)));
    expect(results.filter((r) => r.reserved)).toHaveLength(3);
    const row = (await db.execute(sql`SELECT output, status, provider FROM jobs WHERE id = ${baziMatchQuotaId(103)}`)).rows[0] as { output: { claims: Record<string, string> }; status: string; provider: string };
    expect(Object.keys(row.output.claims)).toHaveLength(3);
    expect(row.status).toBe("succeeded");
    expect(row.provider).toBe("bazi-match-quota");
  });

  it("管理员 / supervisor 不受次数限制、不记账", async () => {
    const { deps } = makeDeps();
    for (const role of ["admin", "supervisor"]) {
      for (let i = 1; i <= 5; i += 1) {
        const r = await runBaziMatchFree(user(104, role), freeInput(uuid(100 + i)), deps);
        expect(r.ok).toBe(true);
        expect(r.quota.unlimited).toBe(true);
      }
    }
    expect((await db.execute(sql`SELECT count(*)::int AS n FROM jobs WHERE id = ${baziMatchQuotaId(104)}`)).rows[0]).toEqual({ n: 0 });
  });

  it("排盘失败不计次", async () => {
    const { deps } = makeDeps({ computeFree: async () => { throw new Error("bad birth"); } });
    await expect(runBaziMatchFree(user(105), freeInput(uuid(1)), deps)).rejects.toThrow("出生信息无法排盘");
    expect(await getBaziMatchFreeQuota(user(105), deps)).toMatchObject({ used: 0, remaining: 3 });
  });
});

describe("深度档扣费与退款", () => {
  it("资料档不可用：扣费之前拦下，不扣、不开单、不调模型", async () => {
    const { deps, charge, invoke, store } = makeDeps({ rules: false });
    await expect(startBaziMatchDeep(user(201), deepInput(uuid(1)), deps)).rejects.toThrow(BAZI_MATCH_TEXT_ZH.deepUnavailable);
    expect(charge).not.toHaveBeenCalled();
    expect(invoke).not.toHaveBeenCalled();
    expect(Array.from(store.keys())).toEqual([]);
  });

  it("成文成功：按契约 action 与 chargeKey 扣 2000，结果落盘且章节齐全", async () => {
    const { deps, charge, refund } = makeDeps();
    const u = user(202);
    const { jobId, promise } = await startBaziMatchDeep(u, deepInput(uuid(1)), deps);
    await promise;
    expect(charge).toHaveBeenCalledTimes(1);
    expect(charge.mock.calls[0]![1]).toBe(2000);
    expect(charge.mock.calls[0]![2]).toBe(BAZI_MATCH_CHARGE_ACTION);
    expect(charge.mock.calls[0]![4]).toEqual({ chargeKey: `baziMatchDeep/202/${uuid(1)}` });
    expect(refund).not.toHaveBeenCalled();
    const view = await getBaziMatchDeep(u, { jobId }, deps);
    expect(view.status).toBe("done");
    expect(view.chargedCredits).toBe(2000);
    const r = view.report!;
    expect(r).toMatchObject({ layout: "single", grade: "effort", gradeZh: "需要努力经营" });
    expect([r.conclusion, r.fits, r.complements, r.cautions, r.timing].map((x) => x.titleZh)).toEqual(["结论", "合适的点", "互补的点", "要注意的", "什么时候定下来"]);
    expect(r.timing).toMatchObject({ years: [2028, 2029, 2031] });
    expect(r).not.toHaveProperty("folk");
    expect(r).not.toHaveProperty("aura");
  });

  it("成文全部备援失败：按 chargeKey 原路全额退，refundKey 防重复", async () => {
    const { deps, charge, refund, invoke } = makeDeps({ invoke: () => "不是 JSON" });
    const u = user(203);
    const { jobId, promise } = await startBaziMatchDeep(u, deepInput(uuid(1)), deps);
    await promise;
    expect(charge).toHaveBeenCalledTimes(1);
    expect(invoke.mock.calls.length).toBeGreaterThanOrEqual(3);
    expect(refund).toHaveBeenCalledTimes(1);
    expect(refund.mock.calls[0]![0]).toMatchObject({ userId: 203, chargeKey: baziMatchChargeKey(203, uuid(1)), refundKey: `baziMatchDeep-refund/203/${uuid(1)}`, actionForLog: BAZI_MATCH_CHARGE_ACTION });
    const view = await getBaziMatchDeep(u, { jobId }, deps);
    expect(view).toMatchObject({ status: "failed", refunded: true });
    expect(view.errorZh).toContain("积分已全额退回");
    // 再查询、清扫都不重复退
    await getBaziMatchDeep(u, { jobId }, deps);
    await recoverInterruptedBaziMatchJobs(deps);
    expect(refund).toHaveBeenCalledTimes(1);
  });

  it("校验判写坏（禁用词）也走备援，全败退款", async () => {
    const bad = goodOutput();
    bad.cautions[0]!.doZh = "这两年一定要多忍让。";
    const { deps, refund } = makeDeps({ invoke: () => JSON.stringify(bad) });
    const { promise } = await startBaziMatchDeep(user(204), deepInput(uuid(1)), deps);
    await promise;
    expect(refund).toHaveBeenCalledTimes(1);
  });

  it("同一 requestId 只扣一次、只生成一次，已有结果直接回已存结果", async () => {
    const { deps, charge, invoke, computeDeep } = makeDeps();
    const u = user(205);
    const first = await startBaziMatchDeep(u, deepInput(uuid(1)), deps);
    await first.promise;
    const calls = invoke.mock.calls.length;
    const second = await startBaziMatchDeep(u, deepInput(uuid(1)), deps);
    expect(second.jobId).toBe(first.jobId);
    expect(second.promise).toBeUndefined();
    expect(charge).toHaveBeenCalledTimes(1);
    expect(invoke.mock.calls.length).toBe(calls);
    expect(computeDeep).toHaveBeenCalledTimes(1);
    expect((await getBaziMatchDeep(u, { jobId: second.jobId }, deps)).status).toBe("done");
  });

  it("管理员 / supervisor 扣 0（不调扣费），照常出结果", async () => {
    for (const role of ["admin", "supervisor"]) {
      const { deps, charge } = makeDeps();
      const u = user(206, role);
      const { jobId, promise } = await startBaziMatchDeep(u, deepInput(uuid(role === "admin" ? 1 : 2)), deps);
      await promise;
      expect(charge).not.toHaveBeenCalled();
      const view = await getBaziMatchDeep(u, { jobId }, deps);
      expect(view).toMatchObject({ status: "done", chargedCredits: 0 });
    }
  });

  it("余额不足在占号之前拦下，不扣不开单", async () => {
    const { deps, charge, store } = makeDeps();
    deps.balance = async () => ({ totalAvailable: 1999 });
    await expect(startBaziMatchDeep(user(207), deepInput(uuid(1)), deps)).rejects.toThrow("积分不足");
    expect(charge).not.toHaveBeenCalled();
    expect(Array.from(store.keys())).toEqual([]);
  });

  it("进程中断（心跳超时、不在本机）：查询时结单并全额退", async () => {
    const { deps, refund, store } = makeDeps();
    const u = user(208);
    const { jobId, promise } = await startBaziMatchDeep(u, deepInput(uuid(1)), deps);
    await promise;
    // 造一个中断单：把状态改回进行中、心跳拉到很久以前
    const prefix = baziMatchJobPrefix(208, jobId);
    const state = JSON.parse(store.get(`${prefix}/state.json`)!.toString());
    store.delete(`${prefix}/result.json`);
    store.set(`${prefix}/state.json`, Buffer.from(JSON.stringify({ ...state, status: "running", stage: "writing", heartbeatAt: "2020-01-01T00:00:00.000Z" })));
    const view = await getBaziMatchDeep(u, { jobId }, deps);
    expect(view).toMatchObject({ status: "failed", refunded: true });
    expect(refund).toHaveBeenCalledTimes(1);
  });

  it("别人的 jobId 查不到", async () => {
    const { deps } = makeDeps();
    const { jobId, promise } = await startBaziMatchDeep(user(209), deepInput(uuid(1)), deps);
    await promise;
    await expect(getBaziMatchDeep(user(210), { jobId }, deps)).rejects.toThrow("找不到");
  });
});
