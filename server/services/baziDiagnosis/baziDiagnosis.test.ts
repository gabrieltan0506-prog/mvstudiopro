import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildBaziChart, getYearsContext } from "../../../shared/bazi";
import type { BaziDiagnosisInput, BaziDiagnosisStreamEvent, BaziReportFrame } from "../../../shared/baziDiagnosis";
import type { BaziMatchResult, BaziRuleHit, BaziRuleTable } from "../../../shared/baziRules/types";
import type { CreativeLlmHop } from "../creativeLlmHops";
import { BAZI_SCHOOL_OPTIONS } from "./constants";
import { filterHitsForAudience, toHitViews } from "./hits";
import { beijingYearAt, resolveSpanYears, toBaziEngineInput } from "./input";
import type { BaziMonthFact } from "./months";
import { buildTopicPayload, hitViewsFor } from "./prompts";
import { loadBaziRuleTable, resetBaziRuleTableCacheForTest, sanitizeBaziRuleTable } from "./ruleTable";
import {
  baziChargeKey,
  baziDiagnosisCapability,
  getBaziDiagnosis,
  quoteBaziDiagnosis,
  resetBaziDiagnosisRuntimeForTest,
  startBaziDiagnosis,
  streamBaziDiagnosis,
  type BaziDiagnosisDeps,
} from "./service";
import { acceptTopicOutput } from "./validate";
import { runWithConcurrency, writeWithFallback } from "./writer";

// ─── 夹具 ─────────────────────────────────────────────

const REQ = "11111111-2222-4333-8444-555555555555";
const baseInput = (over: Partial<BaziDiagnosisInput> = {}): BaziDiagnosisInput => ({
  requestId: REQ,
  gender: "male",
  birth: { year: 1990, month: 5, day: 15, hour: 10, minute: 30 },
  bornInMainlandChina: true,
  span: "year3",
  topics: ["relationship", "wealth"],
  startYear: 2027,
  ...over,
});

const TABLE: BaziRuleTable = { version: "rules-test-7", builtAt: "2026-12-01", rules: [] };
const hit = (over: Partial<BaziRuleHit>): BaziRuleHit => ({
  ruleId: "R1", topic: "relationship", lineage: "main", sensitivity: "none", scope: "annual", year: 2027,
  conclusionZh: "结论", ruleZh: "依据原文", evidenceZh: ["日支逢冲"], ...over,
});
const ADMIN_SECRET = "站长专属化解仪式甲";
const ADMIN_SECRET_OTHER = "站长专属定性乙";
const HITS: BaziRuleHit[] = [
  hit({ ruleId: "REL-1", topic: "relationship", year: 2027, conclusionZh: "感情有波动" }),
  hit({ ruleId: "REL-SOFT", topic: "relationship", year: 2028, sensitivity: "soften", conclusionZh: "感情易生口角" }),
  hit({ ruleId: "REL-ADMIN", topic: "relationship", year: 2028, sensitivity: "adminOnly", conclusionZh: ADMIN_SECRET, ruleZh: ADMIN_SECRET }),
  hit({ ruleId: "WEA-NATAL", topic: "wealth", year: null, scope: "natal", conclusionZh: "财来财去" }),
  hit({ ruleId: "FND-1", topic: "foundation", year: null, scope: "natal", conclusionZh: "身旺" }),
  hit({ ruleId: "OTH-ADMIN", topic: "other", year: null, scope: "natal", sensitivity: "adminOnly", conclusionZh: ADMIN_SECRET_OTHER, ruleZh: ADMIN_SECRET_OTHER }),
];

function monthFacts(year: number): BaziMonthFact[] {
  return Array.from({ length: 12 }, (_, i) => ({ monthIndex: i + 1, ganzhi: ["甲寅", "乙卯", "丙辰", "丁巳", "戊午", "己未", "庚申", "辛酉", "壬戌", "癸亥", "甲子", "乙丑"][i]!, rangeZh: `${i + 2}/5–${i + 3}/5`, relations: { year } }));
}

const HOPS: CreativeLlmHop[] = [
  { modelName: "fake-a", gateway: "auto", label: "A" },
  { modelName: "fake-b", gateway: "auto", label: "B" },
  { modelName: "fake-c", gateway: "auto", label: "C" },
];

type AnyPayload = Record<string, any>;
/** 按输入生成合格输出（只用输入里给的 id 与事实）。 */
function goodOutput(input: AnyPayload): unknown {
  const task = String(input.task);
  if (task.includes("站长专属附录")) return { notes: input.adminHits.map((h: AnyPayload) => ({ textZh: h.conclusionZh, hitIds: [h.id] })) };
  if (task.includes("开篇")) return { introZh: "开篇总述。", hitIds: input.mustCiteHitIds };
  if (task.includes("多线合看")) return { highlights: [{ labelZh: "最好的一年", titleZh: `${input.spanYears[0]}`, textZh: "说明" }], closingZh: "结语" };
  if (task.includes("报告框架")) {
    const p = input.chart.pillars;
    const row = { nameZh: "旺点", basisZh: `${p[1].ganzhi} 月柱`, textZh: "说明", hitIds: [] };
    return {
      cover: { titleZh: "一树镇双山", subtitleZh: "壬水坐库", taglineZh: "身旺·财库", couplet: { upperZh: "春风吹绿树", lowerZh: "秋月照青山", horizontalZh: "厚积薄发" } },
      palette: { element: "金", accentElement: "水", reasonZh: "金少", hitIds: [] },
      imagery: { leadZh: "引子", cards: [0, 1, 2].map((i) => ({ nameZh: `象${i}`, basisZh: p[i].ganzhi, textZh: "说明", hitIds: [] })), keyLineZh: "总纲" },
      strongPoints: [row], noblePoints: [], workings: { rows: [row], summaryZh: "总结" },
      insideOutside: {
        insideZh: { basisZh: `日柱${input.insideOutside.inside[0].ganzhi}`, textZh: "家里" },
        outsideZh: { basisZh: `年柱${input.insideOutside.outside[0].ganzhi}`, textZh: "家外" },
        flows: [], summaryZh: "总结",
      },
    };
  }
  const natal: string[] = input.natalHits.map((h: AnyPayload) => h.id);
  const any = natal.length + input.luckHits.length + input.yearHits.reduce((n: number, y: AnyPayload) => n + y.hits.length, 0) > 0;
  const has = (y: AnyPayload) => y.hits.length || y.luckHitIds.length || natal.length;
  return {
    verdictZh: any ? "先说结论。" : "此项本时段未见明显信号",
    overviewZh: any ? "总论。" : "此项本时段未见明显信号",
    years: input.yearHits.map((y: AnyPayload) => ({ year: y.year, textZh: has(y) ? "该年说明" : "此项本时段未见明显信号", hitIds: [...natal, ...y.luckHitIds, ...y.hits.map((h: AnyPayload) => h.id)] })),
    yearScores: input.yearHits.map((y: AnyPayload) => (has(y) ? { year: y.year, score: 80, level: "strong", tagZh: "最好" } : { year: y.year, score: 60, level: "steady", tagZh: "平" })),
    months: input.yearHits.filter((y: AnyPayload) => input.monthlyYears.includes(y.year)).flatMap((y: AnyPayload) => Array.from({ length: 12 }, (_, i) => ({ year: y.year, monthIndex: i + 1, level: "steady", textZh: "平稳", hitIds: [], ganzhi: "模型乱写", rangeZh: "1/1–1/2" }))),
    windows: [],
    warnings: input.mustWarnHitIds.length ? [{ areaZh: "感情", periodZh: "2028 年", textZh: "留意", preventionZh: "多沟通", hitIds: input.mustWarnHitIds }] : [],
    ...(input.adminHits ? { adminNotes: input.adminHits.map((h: AnyPayload) => ({ textZh: h.conclusionZh, hitIds: [h.id] })) } : {}),
  };
}

type Captured = { hop: string; instructions: string; input: AnyPayload };
function makeDeps(over: Partial<BaziDiagnosisDeps> & { invokeImpl?: (c: Captured) => string } = {}) {
  const store = new Map<string, Buffer>();
  const calls: Captured[] = [];
  const charge = vi.fn<BaziDiagnosisDeps["charge"]>(async (_u, amount) => ({ success: true, cost: amount }));
  const refund = vi.fn<BaziDiagnosisDeps["refund"]>(async () => ({ refunded: 1 }));
  const coverImage = vi.fn<BaziDiagnosisDeps["coverImage"]>(async () => ({ imageUrl: "https://img.test/cover.png" }));
  const { invokeImpl, ...rest } = over;
  const deps: BaziDiagnosisDeps = {
    createIfAbsent: async (name, buf) => {
      if (store.has(name)) return { created: false };
      store.set(name, buf);
      return { created: true };
    },
    put: async (name, buf) => { store.set(name, buf); },
    read: async (name) => store.get(name) ?? null,
    list: async (prefix) => Array.from(store.keys()).filter((k) => k.startsWith(prefix)),
    ruleTable: async () => ({ table: TABLE, version: TABLE.version, objectName: "bazi-rules/current/rules.json", generation: "g1", loadedAt: 0, dropped: [{ ruleId: "BAD-1", issuesZh: ["谓词未登记"] }] }),
    match: async (_t, _c, _y, topics): Promise<BaziMatchResult> => ({ tableVersion: TABLE.version, hits: HITS.filter((h) => topics.includes(h.topic)), unevaluable: [{ ruleId: "U-1", reasonZh: "判不了" }] }),
    writer: {
      hops: HOPS,
      invoke: async (hop, instructions, input, save) => {
        const c = { hop: hop.modelName, instructions, input: input as AnyPayload };
        calls.push(c);
        await save("request", { instructions, input });
        const text = invokeImpl ? invokeImpl(c) : JSON.stringify(goodOutput(c.input));
        await save("raw", { text });
        return { text, model: hop.modelName };
      },
    },
    months: (_chart, year) => monthFacts(year),
    coverImage,
    balance: async () => ({ totalAvailable: 10_000 }),
    charge,
    refund,
    now: () => Date.parse("2026-12-03T04:00:00Z"),
    log: () => {},
    ...rest,
  };
  return { deps, store, calls, charge, refund, coverImage };
}

const USER = { id: 42, role: "user" };
const ADMIN = { id: 1, role: "admin" };
const SUPERVISOR = { id: 2, role: "supervisor" };

beforeEach(() => {
  resetBaziDiagnosisRuntimeForTest();
  resetBaziRuleTableCacheForTest();
});

// ─── 计价与时段映射 ───────────────────────────────────

describe("计价与时段映射", () => {
  it("报价只来自契约函数；特权标记", () => {
    expect(quoteBaziDiagnosis(USER, { span: "year1", topics: ["relationship", "wealth"] })).toEqual({ credits: 120, privileged: false });
    expect(quoteBaziDiagnosis(USER, { span: "year3", topics: ["health"] })).toEqual({ credits: 250, privileged: false });
    expect(quoteBaziDiagnosis(SUPERVISOR, { span: "luck10", topics: ["relationship", "wealth", "career", "health", "elders", "children"] })).toEqual({ credits: 510, privileged: true });
    expect(baziDiagnosisCapability(ADMIN)).toEqual({ canIncludeAdminOnly: true });
    expect(baziDiagnosisCapability(SUPERVISOR)).toEqual({ canIncludeAdminOnly: false });
  });

  it("输入映射：大陆出生未给时区 → 自动夏令时；出生地才传经度；早晚子时；流派默认", () => {
    const a = toBaziEngineInput(baseInput());
    expect(a).toMatchObject({ calendar: "gregorian", year: 1990, autoChinaDst: true, splitZiHour: true, yinRenMode: BAZI_SCHOOL_OPTIONS.yinRenMode, earthTomb: "辰" });
    expect(a.longitude).toBeUndefined();
    const b = toBaziEngineInput(baseInput({ birthplace: { label: "广东 广州", longitude: 113.26 } }));
    expect(b.longitude).toBe(113.26);
    expect(b.autoChinaDst).toBe(true);
    const c = toBaziEngineInput(baseInput({ bornInMainlandChina: false, birthplace: { label: "香港", longitude: 114.17, timezoneOffsetMinutes: 480 } }));
    expect(c.autoChinaDst).toBeUndefined();
    expect(c.timezoneOffsetMinutes).toBe(480);
  });

  it("北京年份：UTC 12/31 16:00 已是北京次年", () => {
    expect(beijingYearAt(Date.parse("2026-12-31T15:59:00Z"))).toBe(2026);
    expect(beijingYearAt(Date.parse("2026-12-31T16:00:00Z"))).toBe(2027);
  });

  it("时段：year1 一年、year3 三年、luck10 取起算年所在那一步；未起运取第一步", () => {
    const chart = buildBaziChart(toBaziEngineInput(baseInput()));
    expect(resolveSpanYears(chart, "year1", 2027)).toEqual({ fromYear: 2027, toYear: 2027 });
    expect(resolveSpanYears(chart, "year3", 2027)).toEqual({ fromYear: 2027, toYear: 2029 });
    const step = chart.luck.steps.find((s) => s.startYear <= 2027 && 2027 <= s.endYear)!;
    expect(resolveSpanYears(chart, "luck10", 2027)).toEqual({ fromYear: step.startYear, toYear: step.endYear, luckStep: step.step });
    expect(step.endYear - step.startYear).toBe(9);
    const first = chart.luck.steps[0]!;
    expect(resolveSpanYears(chart, "luck10", 1990)).toEqual({ fromYear: first.startYear, toYear: first.endYear, luckStep: 1 });
  });
});

// ─── 规则表 ───────────────────────────────────────────

describe("规则表载入", () => {
  const rule = (id: string, over: Record<string, unknown> = {}) => ({ id, topic: "wealth", lineage: "main", sensitivity: "none", scope: "natal", when: { pred: "x" }, conclusionZh: "c", ruleZh: "r", sourceIds: [], ...over });
  const FULL = { version: "rules-test-7", builtAt: "x", rules: [rule("A"), rule("B")] } as unknown as BaziRuleTable;
  const good = Buffer.from(JSON.stringify(FULL));
  /** 假校验：id 以 BAD 开头的规则有问题；overrides 指向不存在的规则也有问题 */
  const fakeValidate = (t: BaziRuleTable) => {
    const ids = new Set(t.rules.map((r) => r.id));
    return t.rules.flatMap((r) => {
      const issues = [...(r.id.startsWith("BAD") ? ["谓词未登记"] : []), ...(r.overrides ?? []).filter((o) => !ids.has(o)).map((o) => `overrides 指向不存在的规则 ${o}`)];
      return issues.length ? [{ ruleId: r.id, issuesZh: issues }] : [];
    });
  };
  const ok = (raw: unknown) => sanitizeBaziRuleTable(fakeValidate, raw);

  it("清洗：剔除问题规则（含连带失效的 overrides）、其余照用；表级问题 / 有效规则为 0 才不可用", () => {
    const raw = { version: "v", builtAt: "x", rules: [rule("A"), rule("BAD-1"), rule("C", { overrides: ["BAD-1"] }), rule("D")] };
    const r = sanitizeBaziRuleTable(fakeValidate, raw);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.table.rules.map((x) => x.id)).toEqual(["A", "D"]);
      expect(r.dropped.map((d) => d.ruleId)).toEqual(["BAD-1", "C"]);
    }
    expect(sanitizeBaziRuleTable(fakeValidate, { version: "v", rules: [rule("BAD-1")] })).toEqual({ ok: false, issues: ["有效规则数为 0"] });
    expect(sanitizeBaziRuleTable(fakeValidate, { version: "v", rules: "x" }).ok).toBe(false);
    expect(sanitizeBaziRuleTable(() => [{ ruleId: "(table)", issuesZh: ["version 缺失"] }], { version: "v", rules: [rule("A")] })).toEqual({ ok: false, issues: ["version 缺失"] });
    expect(sanitizeBaziRuleTable(() => { throw new Error("坏"); }, FULL).ok).toBe(false);
  });

  it("读不到 / 全表不可用 → 抛不可用；同 generation 走缓存；回源失败沿用缓存；剔除记录随表返回", async () => {
    await expect(loadBaziRuleTable({ fetch: async () => null, validate: ok, now: () => 0, log: () => {} })).rejects.toThrow(/missing/);
    await expect(loadBaziRuleTable({ fetch: async () => ({ buffer: Buffer.from(JSON.stringify({ version: "v", rules: [rule("BAD-2")] })), generation: "1" }), validate: ok, now: () => 0, log: () => {} })).rejects.toThrow(/invalid/);
    resetBaziRuleTableCacheForTest();
    let t = 0;
    const fetch = vi.fn(async () => ({ buffer: good, generation: "1" }));
    const validate = vi.fn(ok);
    const env = { BAZI_RULE_TABLE_OBJECT: "x/rules.json" };
    const r1 = await loadBaziRuleTable({ fetch, validate, now: () => t, log: () => {}, env });
    expect(r1).toMatchObject({ version: "rules-test-7", objectName: "x/rules.json", generation: "1", dropped: [] });
    t = 60_000;
    await loadBaziRuleTable({ fetch, validate, now: () => t, log: () => {}, env });
    expect(fetch).toHaveBeenCalledTimes(1);
    t = 10 * 60_000;
    await loadBaziRuleTable({ fetch, validate, now: () => t, log: () => {}, env });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(validate).toHaveBeenCalledTimes(1); // generation 未变不重新校验
    t = 20 * 60_000;
    const r3 = await loadBaziRuleTable({ fetch: async () => { throw new Error("net"); }, validate, now: () => t, log: () => {}, env });
    expect(r3.version).toBe("rules-test-7");
  });

  it("规则表不可用 → 开单以业务句失败、不扣费、不占号", async () => {
    const { deps, charge, store, calls } = makeDeps({ ruleTable: async () => { throw new Error("bazi_rule_table_missing"); } });
    await expect(startBaziDiagnosis(USER, baseInput(), deps)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE", message: "诊断服务暂时不可用，本次未扣积分，请稍后再试" });
    expect(charge).not.toHaveBeenCalled();
    expect(calls).toHaveLength(0);
    expect(Array.from(store.keys())).toEqual([]);
  });

  it("逐月事实取不到 → 同样不扣费", async () => {
    const { deps, charge } = makeDeps({ months: () => { throw new Error("no months"); } });
    await expect(startBaziDiagnosis(USER, baseInput(), deps)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(charge).not.toHaveBeenCalled();
  });
});

// ─── 全链路 ───────────────────────────────────────────

describe("开单 → 成文 → 存档 → 查询", () => {
  it("成功：按契约扣费、chargeKey、版本存档、月建用引擎值回填、证据永久存", async () => {
    const { deps, store, charge, calls } = makeDeps();
    const { jobId, promise } = await startBaziDiagnosis(USER, baseInput(), deps);
    await promise;
    expect(charge).toHaveBeenCalledTimes(1);
    expect(charge.mock.calls[0]!.slice(0, 3)).toEqual([42, 260, "baziDiagnosis"]);
    expect(charge.mock.calls[0]![4]).toEqual({ chargeKey: `baziDiagnosis/42/${REQ}` });
    expect(baziChargeKey(42, REQ)).toBe(`baziDiagnosis/42/${REQ}`);
    // intro + frame + 2 项 + cross = 5 次调用
    expect(calls.map((c) => String(c.input.task).slice(0, 6))).toHaveLength(5);

    const view = await getBaziDiagnosis(USER, { jobId }, deps);
    expect(view.status).toBe("done");
    expect(view.chargedCredits).toBe(260);
    expect(view.chart?.years).toEqual([2027, 2028, 2029]);
    expect(view.introZh).toBe("开篇总述。");
    expect(view.sections!.map((s) => s.topic)).toEqual(["relationship", "wealth"]);
    const rel = view.sections![0]!;
    expect(rel.years.map((y) => y.year)).toEqual([2027, 2028, 2029]);
    expect(rel.yearScores!.map((y) => [y.year, y.level, y.score])).toEqual([[2027, "strong", 80], [2028, "strong", 80], [2029, "steady", 60]]);
    // year3 → 三年都出逐月，每年 12 个月；干支与起止来自引擎事实，不采信模型写的
    expect(rel.months).toHaveLength(36);
    expect(rel.months![0]).toMatchObject({ year: 2027, ganzhi: "甲寅", rangeZh: "2/5–3/5", level: "steady" });
    expect(rel.months!.some((m) => m.ganzhi === "模型乱写")).toBe(false);
    expect(rel.warnings).toEqual([{ topic: "relationship", areaZh: "感情", periodZh: "2028 年", textZh: "留意", preventionZh: "多沟通" }]);
    expect("adminOnlyZh" in rel).toBe(false);
    // 报告框架：代码回填眉题 / 三行 / 模板号；多线合看格子取各节档位
    expect(view.frame!.palette).toEqual({ element: "金", accentElement: "水", templateId: "metal-default", reasonZh: "金少" });
    expect(view.frame!.cover.metaLines.map((m) => m.labelZh)).toEqual(["命造", "现运", "范围"]);
    expect(view.frame!.cover.imageUrl).toBe("https://img.test/cover.png");
    expect(view.frame!.cross!.rows.map((r) => r.cells.map((c) => c.level))).toEqual([["strong", "strong", "steady"], ["strong", "strong", "strong"]]);

    const prefix = `bazi-diagnosis/42/${jobId}`;
    const result = JSON.parse(store.get(`${prefix}/result.json`)!.toString());
    expect(result.ruleTable).toEqual({ version: "rules-test-7", objectName: "bazi-rules/current/rules.json", generation: "g1", droppedRuleCount: 1 });
    expect(result.engineVersion).toMatch(/^bazi-engine\//);
    const keys = Array.from(store.keys()).filter((k) => k.startsWith(`${prefix}/evidence/relationship/`));
    expect(keys.some((k) => k.endsWith("-request.json"))).toBe(true);
    expect(keys.some((k) => k.endsWith("-raw.json"))).toBe(true);
    expect(keys.some((k) => k.endsWith("-parsed.json"))).toBe(true);
    expect(store.has(`${prefix}/evidence/frame/compose-hop-used.json`)).toBe(true);
    const match = JSON.parse(store.get(`${prefix}/match.json`)!.toString());
    expect(match).toMatchObject({ unevaluableCount: 1, unevaluableIds: ["U-1"], droppedRuleCount: 1 });
    expect(match.droppedRules[0].ruleId).toBe("BAD-1");
    expect("adminOnlyOtherZh" in view).toBe(false);
  });

  it("幂等：同 requestId 再开返回同一 jobId，不重复扣、不重复调模型", async () => {
    const { deps, charge, calls } = makeDeps();
    const a = await startBaziDiagnosis(USER, baseInput(), deps);
    await a.promise;
    const n = calls.length;
    const b = await startBaziDiagnosis(USER, baseInput(), deps);
    expect(b.jobId).toBe(a.jobId);
    expect(b.promise).toBeUndefined();
    expect(charge).toHaveBeenCalledTimes(1);
    expect(calls.length).toBe(n);
    // 别人查不到
    await expect(getBaziDiagnosis({ id: 43, role: "user" }, { jobId: a.jobId }, deps)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("管理员 / supervisor 0 扣", async () => {
    for (const u of [ADMIN, SUPERVISOR]) {
      resetBaziDiagnosisRuntimeForTest();
      const { deps, charge } = makeDeps();
      const { jobId, promise } = await startBaziDiagnosis(u, baseInput(), deps);
      await promise;
      expect(charge).not.toHaveBeenCalled();
      expect((await getBaziDiagnosis(u, { jobId }, deps)).chargedCredits).toBe(0);
    }
  });

  it("积分不足：不开跑、不调模型、不退款", async () => {
    const { deps, calls, refund } = makeDeps({ balance: async () => ({ totalAvailable: 10 }) });
    await expect(startBaziDiagnosis(USER, baseInput(), deps)).rejects.toMatchObject({ code: "PAYMENT_REQUIRED", message: "积分不足：本次需要 260 积分，请充值后再试" });
    expect(calls).toHaveLength(0);
    expect(refund).not.toHaveBeenCalled();
  });

  it("三跳全败 → 失败、全额退一次（再查不重复退）、前台只给业务句", async () => {
    const { deps, refund } = makeDeps({ invokeImpl: () => { throw new Error("upstream 503 deepseek boom"); } });
    const { jobId, promise } = await startBaziDiagnosis(USER, baseInput(), deps);
    await promise;
    const v1 = await getBaziDiagnosis(USER, { jobId }, deps);
    expect(v1).toMatchObject({ status: "failed", refunded: true, chargedCredits: 260 });
    expect(v1.errorZh).toBe("报告生成暂不可用，请稍后重新发起（积分已全额退回）");
    expect(v1.errorZh).not.toMatch(/deepseek|503|glm/i);
    expect(refund).toHaveBeenCalledTimes(1);
    expect(refund.mock.calls[0]![0]).toMatchObject({ userId: 42, chargeKey: `baziDiagnosis/42/${REQ}`, refundKey: `baziDiagnosis-refund/42/${REQ}` });
    await getBaziDiagnosis(USER, { jobId }, deps);
    expect(refund).toHaveBeenCalledTimes(1);
  });

  it("中断单（心跳超时、不在本机）→ 查询时结单并退款", async () => {
    const { deps, store, refund } = makeDeps();
    const jobId = "bz_" + "a".repeat(32);
    const prefix = `bazi-diagnosis/42/${jobId}`;
    store.set(`${prefix}/state.json`, Buffer.from(JSON.stringify({
      jobId, userId: 42, requestId: REQ, status: "running", stage: "writing", span: "year1", topics: ["health"], createdAt: "", updatedAt: "",
      heartbeatAt: "2026-12-03T03:00:00Z", instanceId: "x", listPrice: 110, charged: 110, privileged: false, includeAdminOnly: false, refund: "none", written: [],
      ruleTable: { version: "v", objectName: "o", generation: "g" }, engineVersion: "e",
    })));
    const v = await getBaziDiagnosis(USER, { jobId }, deps);
    expect(v).toMatchObject({ status: "failed", refunded: true, errorZh: "任务因服务重启中断，请重新发起（积分已全额退回）" });
    expect(refund).toHaveBeenCalledTimes(1);
  });

  it("象意图失败或返回 null 不算任务失败", async () => {
    for (const impl of [async () => null, async () => { throw new Error("img"); }]) {
      resetBaziDiagnosisRuntimeForTest();
      const { deps } = makeDeps({ coverImage: impl });
      const { jobId, promise } = await startBaziDiagnosis(USER, baseInput(), deps);
      await promise;
      const v = await getBaziDiagnosis(USER, { jobId }, deps);
      expect(v.status).toBe("done");
      expect(v.frame!.cover.imageUrl).toBeUndefined();
    }
  });
});

// ─── 站长专属 ─────────────────────────────────────────

describe("站长专属（adminOnly）隔离", () => {
  const allText = (calls: Captured[]) => calls.map((c) => c.instructions + JSON.stringify(c.input)).join("\n");

  it.each([
    ["普通用户勾了也无效", USER, true],
    ["supervisor 勾了也无效", SUPERVISOR, true],
    ["管理员本人未勾", ADMIN, false],
  ])("%s：命中在进提示词之前剔除，结果无字段、无隐藏提示", async (_n, user, include) => {
    const { deps, calls, store } = makeDeps();
    const { jobId, promise } = await startBaziDiagnosis(user, baseInput({ includeAdminOnly: include }), deps);
    await promise;
    const text = allText(calls);
    expect(text).not.toContain(ADMIN_SECRET);
    expect(text).not.toContain(ADMIN_SECRET_OTHER);
    expect(text).not.toContain("REL-ADMIN");
    expect(text).not.toContain("adminNotes");
    expect(text).not.toContain("站长专属");
    const v = await getBaziDiagnosis(user, { jobId }, deps);
    for (const s of v.sections!) expect("adminOnlyZh" in s).toBe(false);
    expect("adminOnlyOtherZh" in v).toBe(false);
    expect(calls.some((c) => String(c.input.task).includes("站长专属附录"))).toBe(false);
    const dump = JSON.stringify(v);
    expect(dump).not.toContain(ADMIN_SECRET);
    expect(dump).not.toMatch(/隐藏|仅站长|站长专属/);
    // 存档里也没有原文
    for (const [k, b] of Array.from(store)) if (k.includes(jobId)) { expect(b.toString()).not.toContain(ADMIN_SECRET); expect(b.toString()).not.toContain(ADMIN_SECRET_OTHER); }
  });

  it("管理员本人 + includeAdminOnly：进提示词、结果有 adminOnlyZh；开篇与框架仍不含", async () => {
    const { deps, calls } = makeDeps();
    const { jobId, promise } = await startBaziDiagnosis(ADMIN, baseInput({ includeAdminOnly: true }), deps);
    await promise;
    const relCall = calls.find((c) => c.input.topic === "relationship")!;
    expect(relCall.instructions).toContain("adminNotes");
    expect(JSON.stringify(relCall.input.adminHits)).toContain(ADMIN_SECRET);
    for (const c of calls.filter((x) => x.input.topic !== "relationship")) expect(JSON.stringify(c.input)).not.toContain(ADMIN_SECRET);
    // 不属于勾选项的站长专属：合看之后单独一次调用，只进 adminOnlyOtherZh
    const otherCalls = calls.filter((c) => String(c.input.task).includes("站长专属附录"));
    expect(otherCalls).toHaveLength(1);
    expect(calls.indexOf(otherCalls[0]!)).toBe(calls.length - 1);
    for (const c of calls.filter((x) => x !== otherCalls[0])) expect(JSON.stringify(c.input)).not.toContain(ADMIN_SECRET_OTHER);
    const v = await getBaziDiagnosis(ADMIN, { jobId }, deps);
    expect(v.adminOnlyOtherZh).toEqual([ADMIN_SECRET_OTHER]);
    expect("adminOnlyOtherZh" in (await getBaziDiagnosis({ id: 1, role: "supervisor" }, { jobId }, deps))).toBe(false);
    expect(v.sections![0]!.adminOnlyZh).toEqual([ADMIN_SECRET]);
    expect("adminOnlyZh" in v.sections![1]!).toBe(false);
    // 管理员身份变更后查询，字段同样不出现
    expect("adminOnlyZh" in (await getBaziDiagnosis({ id: 1, role: "supervisor" }, { jobId }, deps)).sections![0]!).toBe(false);
  });

  it("filterHitsForAudience：非站长剔除并计数", () => {
    expect(filterHitsForAudience(HITS, false)).toMatchObject({ removedAdminOnly: 2 });
    expect(filterHitsForAudience(HITS, false).hits.some((h) => h.sensitivity === "adminOnly")).toBe(false);
    expect(filterHitsForAudience(HITS, true).hits).toHaveLength(6);
  });
});

// ─── 校验：soften 兜底、年份、档位、逐月、无依据如实写 ──────────

describe("成文校验", () => {
  const chart = buildBaziChart(toBaziEngineInput(baseInput()));
  const years = getYearsContext(chart, { fromYear: 2027, toYear: 2029 });
  const facts = new Map([2027, 2028, 2029].map((y) => [y, monthFacts(y)]));
  const payload = buildTopicPayload({
    topic: "relationship", gender: "male", span: "year3",
    summary: { pillars: { year: "", month: "", day: "", hour: "" }, dayMaster: "", conventionsZh: [], years: [2027, 2028, 2029], luckGanzhi: [] },
    years, hits: filterHitsForAudience(HITS.filter((h) => h.topic === "relationship"), false).hits, includeAdminOnly: false,
    monthlyYears: [2027, 2028, 2029], monthFacts: facts,
  });
  const ctx = { span: "year3" as const, monthFacts: facts };
  const good = () => goodOutput(payload as AnyPayload) as AnyPayload;

  it("合格输出通过", () => {
    expect(payload.mustWarnHitIds).toEqual(["REL-SOFT@2028"]);
    expect(acceptTopicOutput(good(), payload, "relationship", ctx).warnings).toHaveLength(1);
  });
  it("soften 命中没进 warnings → 判写坏", () => {
    const o = good(); o.warnings = [];
    expect(() => acceptTopicOutput(o, payload, "relationship", ctx)).toThrow(/REL-SOFT@2028/);
  });
  it("年份集合不一致 → 判写坏", () => {
    const o = good(); o.years = o.years.slice(0, 2);
    expect(() => acceptTopicOutput(o, payload, "relationship", ctx)).toThrow(/缺 2029/);
    const o2 = good(); o2.yearScores = [...o2.yearScores, { year: 2030, score: 60, level: "steady" }];
    expect(() => acceptTopicOutput(o2, payload, "relationship", ctx)).toThrow(/yearScores 年份/);
  });
  it("score 与 level 档位不一致 → 判写坏", () => {
    const o = good(); o.yearScores[0] = { year: 2027, score: 30, level: "strong" };
    expect(() => acceptTopicOutput(o, payload, "relationship", ctx)).toThrow(/不一致/);
  });
  it("无依据之年：不写「未见明显信号」或给非 steady 档 → 判写坏", () => {
    const o = good(); o.years[2].textZh = "这一年桃花大旺";
    expect(() => acceptTopicOutput(o, payload, "relationship", ctx)).toThrow(/2029 年没有任何依据/);
    const o2 = good(); o2.yearScores[2] = { year: 2029, score: 90, level: "strong" };
    expect(() => acceptTopicOutput(o2, payload, "relationship", ctx)).toThrow(/只能是 steady/);
  });
  it("逐月缺月 / 重复 / 多年 → 判写坏", () => {
    const o = good(); o.months = o.months.slice(1);
    expect(() => acceptTopicOutput(o, payload, "relationship", ctx)).toThrow(/2027 年必须恰好 12 条/);
    const o2 = good(); o2.months[1].monthIndex = 1;
    expect(() => acceptTopicOutput(o2, payload, "relationship", ctx)).toThrow(/12 条/);
    const luckCtx = { span: "luck10" as const, monthFacts: facts };
    expect(() => acceptTopicOutput(good(), payload, "relationship", luckCtx)).toThrow(/只能写 2027、2028 年/);
  });
  it("引用了别的年份的依据 id、或出现技术名词 → 判写坏", () => {
    const o = good(); o.years[0].hitIds = ["REL-SOFT@2028"];
    expect(() => acceptTopicOutput(o, payload, "relationship", ctx)).toThrow(/不属于该年/);
    const o2 = good(); o2.overviewZh = "据 GLM 分析";
    expect(() => acceptTopicOutput(o2, payload, "relationship", ctx)).toThrow(/技术名词/);
  });
});

// ─── 回退链 ───────────────────────────────────────────

describe("三跳回退链", () => {
  const accept = (raw: unknown) => {
    if ((raw as { ok?: boolean }).ok !== true) throw new Error("缺 ok");
    return "好";
  };
  it("写坏先带原因重写，同跳重写成功", async () => {
    const seen: string[] = [];
    let n = 0;
    const r = await writeWithFallback({ hops: HOPS, invoke: async (hop, ins) => { seen.push(ins); n += 1; return { text: n === 1 ? "{}" : '{"ok":true}', model: hop.modelName }; } }, async () => {}, "指令", {}, accept);
    expect(r.used).toMatchObject({ hop: 1, rewritten: true });
    expect(seen[1]).toContain("上一版未通过服务端校验");
    expect(seen[1]).toContain("缺 ok");
  });
  it("通道失败直接切下一跳；写坏两次切下一跳；三跳全败抛错", async () => {
    const order: string[] = [];
    const r = await writeWithFallback({
      hops: HOPS,
      invoke: async (hop) => {
        order.push(hop.modelName);
        if (hop.modelName === "fake-a") throw new Error("timeout");
        if (hop.modelName === "fake-b") return { text: "not json", model: hop.modelName };
        return { text: '{"ok":true}', model: hop.modelName };
      },
    }, async () => {}, "指令", {}, accept);
    expect(order).toEqual(["fake-a", "fake-b", "fake-b", "fake-c"]);
    expect(r.used.hop).toBe(3);
    expect(r.used.failuresZh).toHaveLength(3);
    await expect(writeWithFallback({ hops: HOPS, invoke: async () => { throw new Error("x"); } }, async () => {}, "指令", {}, accept)).rejects.toThrow();
  });
  it("并发上限 3", async () => {
    let active = 0; let peak = 0;
    await runWithConcurrency(3, Array.from({ length: 7 }, () => async () => { active += 1; peak = Math.max(peak, active); await new Promise((r) => setTimeout(r, 5)); active -= 1; }));
    expect(peak).toBe(3);
  });
});

// ─── 流式 ─────────────────────────────────────────────

describe("流式", () => {
  it("断线重连同一 jobId：从存档补发 chart / frame / cover_image / intro / section，再推 done", async () => {
    const { deps } = makeDeps();
    const { jobId, promise } = await startBaziDiagnosis(USER, baseInput(), deps);
    await promise;
    const events: BaziDiagnosisStreamEvent[] = [];
    await streamBaziDiagnosis(USER, jobId, (e) => events.push(e), { signal: new AbortController().signal, coverWaitMs: 50 }, deps);
    expect(events.map((e) => e.event)).toEqual(["chart", "frame", "cover_image", "delta", "section", "section", "done"]);
    expect((events[1]!.data as BaziReportFrame).cover.titleZh).toBe("一树镇双山");
    expect(events[3]!.data).toEqual({ topic: "intro", text: "开篇总述。" });
  });
  it("失败单推 error（业务句 + 已退回）", async () => {
    const { deps } = makeDeps({ invokeImpl: () => "garbage" });
    const { jobId, promise } = await startBaziDiagnosis(USER, baseInput({ topics: ["health"] }), deps);
    await promise;
    const events: BaziDiagnosisStreamEvent[] = [];
    await streamBaziDiagnosis(USER, jobId, (e) => events.push(e), { signal: new AbortController().signal }, deps);
    expect(events.at(-1)).toEqual({ event: "error", data: { messageZh: "报告生成暂不可用，请稍后重新发起（积分已全额退回）", refunded: true } });
  });
});

describe("大运层命中合并", () => {
  it("同一步大运逐年命中按（ruleId + 大运干支）合并成一条，注明年份区间；跨步分开", () => {
    const luck = (y: number) => (y <= 2028 ? "己酉" : "庚戌");
    const hs = [2026, 2027, 2028, 2029].map((y) => hit({ ruleId: "LK-1", scope: "luck", year: y, sensitivity: "soften", evidenceZh: [`${y}`] }));
    const v = toHitViews(hs, luck);
    expect(v.map((x) => [x.id, x.years])).toEqual([["LK-1@luck:己酉", [2026, 2027, 2028]], ["LK-1@luck:庚戌", [2029]]]);
    expect(v[0]!.evidenceZh).toEqual(["2026", "2027", "2028"]);
  });
  it("勾选项输入：合并条进 luckHits，覆盖的年份在 luckHitIds 里引用；soften 合并条须进 warnings", () => {
    const chart = buildBaziChart(toBaziEngineInput(baseInput()));
    const years = getYearsContext(chart, { fromYear: 2027, toYear: 2029 });
    const hs = years.map((y) => hit({ ruleId: "LK-2", topic: "wealth", scope: "luck", year: y.year, sensitivity: "soften" }));
    const views = hitViewsFor(hs, years);
    const facts = new Map([2027, 2028, 2029].map((y) => [y, monthFacts(y)]));
    const payload = buildTopicPayload({
      topic: "wealth", gender: "male", span: "year3",
      summary: { pillars: { year: "", month: "", day: "", hour: "" }, dayMaster: "", conventionsZh: [], years: [2027, 2028, 2029], luckGanzhi: [] },
      years, hits: hs, includeAdminOnly: false, monthlyYears: [2027, 2028, 2029], monthFacts: facts,
    });
    expect(payload.luckHits.length).toBe(views.length);
    expect(payload.luckHits.length).toBeLessThan(3);
    expect(payload.luckHits[0]!.periodZh).toMatch(/年$/);
    expect(payload.yearHits.every((y) => y.hits.length === 0 && y.luckHitIds.length === 1)).toBe(true);
    expect(payload.mustWarnHitIds).toEqual(payload.luckHits.map((h) => h.id));
    const out = goodOutput(payload as AnyPayload) as AnyPayload;
    expect(acceptTopicOutput(out, payload, "wealth", { span: "year3", monthFacts: facts }).warnings).toHaveLength(1);
    out.warnings = [];
    expect(() => acceptTopicOutput(out, payload, "wealth", { span: "year3", monthFacts: facts })).toThrow(/LK-2@luck/);
  });
});
