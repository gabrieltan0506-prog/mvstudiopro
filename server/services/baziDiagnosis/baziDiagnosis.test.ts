import { beforeEach, describe, expect, it, vi } from "vitest";

import { buildBaziChart, getYearsContext } from "../../../shared/bazi";
import type { BaziDiagnosisInput, BaziDiagnosisStreamEvent, BaziReportFrame } from "../../../shared/baziDiagnosis";
import type { BaziMatchResult, BaziRuleHit, BaziRuleTable } from "../../../shared/baziRules/types";
import type { CreativeLlmHop } from "../creativeLlmHops";
import { BAZI_SCHOOL_OPTIONS } from "./constants";
import { filterHitsForAudience, toHitViews } from "./hits";
import { beijingYearAt, buildChartSummary, luckHalfZh, luckPeriodsOf, resolveSpanYears, toBaziEngineInput } from "./input";
import { buildRelationIndex } from "./structure";
import type { BaziMonthFact } from "./months";
import { buildTopicPayload, hitViewsFor } from "./prompts";
import { loadBaziRuleTable, resetBaziRuleTableCacheForTest, sanitizeBaziRuleTable } from "./ruleTable";
import {
  baziChargeKey,
  baziDiagnosisCapability,
  getBaziDiagnosis,
  quoteBaziDiagnosis,
  recoverInterruptedBaziDiagnosisJobs,
  resetBaziDiagnosisRuntimeForTest,
  startBaziDiagnosis,
  streamBaziDiagnosis,
  type BaziDiagnosisDeps,
} from "./service";
import { acceptMonthOutput, acceptTopicOutput, assertCleanText, pickWindowsFromMonths, styleViolations, traditionalChars } from "./validate";
import { buildIntroInstructions, buildMonthInstructions, buildMonthPayload, buildTopicInstructions } from "./prompts";
import { acceptFrameOutput, withoutElementalControl, applyCoverPaletteChoice, BAZI_USER_PALETTE_REASON_ZH, buildCrossInstructions, buildFrameInstructions, buildFramePayload } from "./frame";
import { baziAgeAtYearStart, baziDawnOnlyCover, baziDiagnosisInputSchema } from "../../../shared/baziDiagnosis";
import { BAZI_STYLE_BANNED } from "./constants";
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
  hit({ ruleId: "FND-1", topic: "foundation", year: null, scope: "natal", conclusionZh: "家里有印有比，承载得住" }),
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
  if (task.includes("逐月提示")) {
    const any = (input.hits as AnyPayload[]).length > 0;
    return { months: Array.from({ length: 12 }, (_, i) => ({
      monthIndex: i + 1, ganzhi: "模型乱写", rangeZh: "1/1–1/2",
      level: any && i === 2 ? "caution" : any && i === 4 ? "strong" : "steady",
      textZh: any && i === 2 ? "这个月少出门远行。" : any && i === 4 ? "这个月可以谈合作。" : "平稳，未见明显信号。",
      ...(any && (i === 2 || i === 4) ? { highlight: true } : {}), hitIds: [],
    })) };
  }
  if (task.includes("逐月三栏")) {
    return { headlineZh: "这一年钱和感情都有动静。", months: (input.months as AnyPayload[]).map((m) => ({
      monthIndex: m.monthIndex,
      cells: Object.fromEntries(Object.entries(m.cells as Record<string, string[]>).filter(([, t]) => t.length).map(([k]) => [k, "这个月有动静，留意一下。"])),
    })) };
  }
  if (task.includes("往后大势")) {
    return { halves: (input.halves as AnyPayload[]).map((h) => ({ key: h.key, relationshipZh: "这一段感情平稳，照平常过就好。", careerZh: "这一段前途稳步往前走。", wealthZh: "这一段钱上守成为主。", childrenZh: "这一段孩子方面平稳。", hitIds: [] })) };
  }
  if (task.includes("站长专属附录")) return { notes: input.adminHits.map((h: AnyPayload) => ({ textZh: h.conclusionZh, hitIds: [h.id] })) };
  if (task.includes("开篇")) return { introZh: "开篇总述。", hitIds: input.mustCiteHitIds };
  if (task.includes("多线合看")) return { highlights: [{ labelZh: "最好的一年", titleZh: `${input.spanYears[0]}`, textZh: "说明" }], closingZh: "结语" };
  if (task.includes("报告框架")) {
    const p = input.chart.pillars;
    const row = { nameZh: "旺点", basisZh: `${p[1].ganzhi} 月柱`, textZh: "说明", hitIds: [] };
    return {
      cover: { titleZh: "甲木坐寅禄当家", subtitleZh: "库中藏水 · 待冲而开", taglineZh: "财在家里·库待冲开", couplet: { upperZh: "坐下逢寅，禄在家中根自稳", lowerZh: "时头透丙，火通门外路方开", horizontalZh: "厚积薄发" } },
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
    windows: [],
    warnings: input.mustWarnHitIds.length ? [{ areaZh: "感情", periodZh: "2028 年", textZh: "留意", preventionZh: "多沟通", hitIds: input.mustWarnHitIds }] : [],
    ...(String(input.maritalZh || "").startsWith("单身") && input.topic === "relationship"
      ? { singleGuide: ["甲", "乙", "丙", "丁"].map((x) => ({ titleZh: x, textZh: `这一段说清楚${x}。`, hitIds: [] })) }
      : {}),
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
    expect(quoteBaziDiagnosis(USER, { span: "year1", topics: ["relationship", "wealth"] })).toEqual({ credits: 120, privileged: false, monthlyAddonCredits: 240, outlookCredits: 0, outlookSpan: null });
    expect(quoteBaziDiagnosis(USER, { span: "year3", topics: ["health"] })).toEqual({ credits: 250, privileged: false, monthlyAddonCredits: 720, outlookCredits: 0, outlookSpan: null });
    expect(quoteBaziDiagnosis(SUPERVISOR, { span: "luck10", topics: ["relationship", "wealth", "career", "health", "elders", "children"] })).toEqual({ credits: 510, privileged: true, monthlyAddonCredits: 2400, outlookCredits: 0, outlookSpan: null });
    // 逐月加购：每月 20，三档 12 / 36 / 120 个月 → 240 / 720 / 2400
    expect(quoteBaziDiagnosis(USER, { span: "year1", topics: ["health"], includeMonthly: true })).toEqual({ credits: 110 + 240, privileged: false, monthlyAddonCredits: 240, outlookCredits: 0, outlookSpan: null });
    expect(quoteBaziDiagnosis(USER, { span: "year3", topics: ["health"], includeMonthly: true })).toEqual({ credits: 250 + 720, privileged: false, monthlyAddonCredits: 720, outlookCredits: 0, outlookSpan: null });
    expect(quoteBaziDiagnosis(USER, { span: "luck10", topics: ["health"], includeMonthly: true })).toEqual({ credits: 460 + 2400, privileged: false, monthlyAddonCredits: 2400, outlookCredits: 0, outlookSpan: null });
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

  it("逐月事实取不到（已加购）→ 同样不扣费", async () => {
    const { deps, charge } = makeDeps({ months: () => { throw new Error("no months"); } });
    await expect(startBaziDiagnosis(USER, baseInput({ includeMonthly: true }), deps)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(charge).not.toHaveBeenCalled();
  });
});

// ─── 全链路 ───────────────────────────────────────────

describe("开单 → 成文 → 存档 → 查询", () => {
  it("应期点：规则层候选 → 服务端合成年月日 → 进成文输入 → 结果带 timingPoints（模型没写则用草稿）；存档 timing.json", async () => {
    const chart = buildBaziChart(toBaziEngineInput(baseInput()));
    const dayBranch = chart.pillars.day.branch;
    const timingHits: BaziRuleHit[] = [2027, 2028, 2029].map((year) => hit({ ruleId: "WT", topic: "wealth", year, grade: "timing", triggerChars: [`日支${dayBranch}`], conclusionZh: "进一笔钱" }));
    const matchOpts: unknown[] = [];
    const { deps, store, calls } = makeDeps({
      match: async (_t, _c, _y, topics, opts): Promise<BaziMatchResult> => (matchOpts.push(opts), {
        tableVersion: TABLE.version, hits: [...HITS.filter((h) => topics.includes(h.topic)), ...timingHits], unevaluable: [],
        timingCandidates: [2027, 2028, 2029].map((year) => ({ ruleId: "WT", topic: "wealth", year, yearGanzhi: "", likelihood: year === 2028 ? "most" : "possible", layers: ["stir"], evidenceZh: [], eventZh: "进一笔钱", sensitivity: "none" })),
      }),
    });
    const { jobId, promise } = await startBaziDiagnosis(USER, baseInput(), deps);
    await promise;
    const view = await getBaziDiagnosis(USER, { jobId }, deps);
    const wealth = view.sections!.find((s) => s.topic === "wealth")!;
    const rel = view.sections!.find((s) => s.topic === "relationship")!;
    expect(wealth.timingPoints!.length).toBeGreaterThan(0);
    expect(wealth.timingPoints!.length).toBeLessThanOrEqual(3);
    expect(wealth.timingPoints!.filter((p) => p.likelihood === "most").length).toBeLessThanOrEqual(1);
    // 感情项规则层无候选 → 引擎兜底；出了点就一律标 source = signal（存档），前台不带该字段
    for (const p of rel.timingPoints ?? []) expect("source" in p).toBe(false);
    const main = calls.find((c) => c.input.topic === "wealth")!;
    expect(main.instructions).toMatch(/timingPoints/);
    expect(main.input.timingPoints.map((p: AnyPayload) => p.whenZh)).toEqual(wealth.timingPoints!.map((p) => p.whenZh));
    const saved = JSON.parse(store.get(`bazi-diagnosis/42/${jobId}/timing.json`)!.toString());
    expect(saved.candidates[0].id).toBe("WT");
    // 匹配器第 5 个参数：跨度内逐月判流月规则；开库力量只降权
    expect(matchOpts).toEqual([{ monthYears: [2027, 2028, 2029], timing: { luckSplitMode: "halves", luckWholeViewConditions: false, luckEarlyTriggers: false }, candidates: {} }]);
    // 成文输入：各年带「这步运的前五年 / 后五年」的说法（分运）
    expect(main.input.yearHits.every((y: AnyPayload) => y.luckGanzhi === null || /^这步运/.test(y.luckHalfZh))).toBe(true);
    expect(main.input.chart.years.every((y: AnyPayload) => y.luckGanzhi === null || typeof y.luckHalfZh === "string")).toBe(true);
    // 存档：每项的信号诊断（兜底是否触发、各年信号与得分、被挡原因）与点的来源
    expect(saved.diagnostics.sections.wealth.fallback.triggered).toBe(false);
    expect(saved.diagnostics.sections.wealth.rulePoints).toBeGreaterThan(0);
    expect(typeof saved.diagnostics.sections.relationship.fallback.triggered).toBe("boolean");
    for (const p of saved.byTopic.wealth) {
      expect(p.source).toBe("rule");
      expect(Array.isArray(p.signals)).toBe(true);
      expect(typeof p.scoreParts.signal).toBe("number");
    }
    for (const p of saved.byTopic.relationship ?? []) expect(p.source).toBe("signal");
    expect(calls.find((c) => c.input.topic === "relationship")!.instructions.includes("timingPoints")).toBe((saved.byTopic.relationship ?? []).length > 0);
  });

  it("封面色调手选：配色与封面象意图用手选五行，辅色同色去掉；价格不变；自动时不变", async () => {
    const { deps, charge, coverImage } = makeDeps();
    const { jobId, promise } = await startBaziDiagnosis(USER, baseInput({ coverPalette: "水" }), deps);
    await promise;
    expect(charge.mock.calls[0]!.slice(0, 3)).toEqual([42, 260, "baziDiagnosis"]);
    const view = await getBaziDiagnosis(USER, { jobId }, deps);
    expect(view.frame!.palette).toEqual({ element: "水", templateId: "water-default", reasonZh: BAZI_USER_PALETTE_REASON_ZH, chosenBy: "user" });
    expect(coverImage.mock.calls[0]![0].frame.palette.element).toBe("水");

    const auto = makeDeps();
    const r2 = await startBaziDiagnosis(USER, baseInput({ requestId: "22222222-2222-4222-8222-222222222222", coverPalette: "auto" }), auto.deps);
    await r2.promise;
    const v2 = await getBaziDiagnosis(USER, { jobId: r2.jobId }, auto.deps);
    expect(v2.frame!.palette).toEqual({ element: "金", accentElement: "水", templateId: "metal-default", reasonZh: "金少" });
    expect(auto.charge.mock.calls[0]!.slice(0, 3)).toEqual([42, 260, "baziDiagnosis"]);
  });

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
    // 未加购逐月：不取逐月事实、提示词与输入里没有逐月、结果没有 months
    expect(rel.months).toBeUndefined();
    expect(calls.every((c) => !c.instructions.includes("逐月") && !("monthlyYears" in c.input))).toBe(true);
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

  it("逐月加购（三年档）：按契约加价；按（项 × 年）各一次逐月调用；引擎值回填干支起止；窗口卡由代码从月份里挑；存档记 includeMonthly", async () => {
    const monthsCalls: number[] = [];
    const { deps, store, charge, calls } = makeDeps({ months: (_c, y) => { monthsCalls.push(y); return monthFacts(y); } });
    const { jobId, promise } = await startBaziDiagnosis(USER, baseInput({ includeMonthly: true }), deps);
    await promise;
    expect(charge.mock.calls[0]![1]).toBe(260 + 720);
    expect(monthsCalls).toEqual([2027, 2028, 2029]);
    const monthCalls = calls.filter((c) => String(c.input.task).includes("逐月提示"));
    expect(monthCalls.map((c) => `${c.input.topic}-${c.input.year}`).sort()).toEqual(["relationship-2027", "relationship-2028", "relationship-2029", "wealth-2027", "wealth-2028", "wealth-2029"]);
    // 主调用不再要求逐月与窗口卡；逐月调用拿到该项已写好的当年结论
    const relMain = calls.find((c) => c.input.topic === "relationship" && !String(c.input.task).includes("逐月"))!;
    expect(relMain.instructions).not.toMatch(/"months"|"windows"/);
    expect(monthCalls.find((c) => c.input.topic === "relationship" && c.input.year === 2027)!.input.yearNote).toBe("该年说明");
    const rel = (await getBaziDiagnosis(USER, { jobId }, deps)).sections![0]!;
    expect(rel.months).toHaveLength(36);
    expect(rel.months![0]).toMatchObject({ year: 2027, ganzhi: "甲寅", rangeZh: "2/5–3/5", level: "steady" });
    expect(rel.months!.some((m) => m.ganzhi === "模型乱写" || m.rangeZh === "1/1–1/2")).toBe(false);
    expect(rel.windows).toEqual([
      { labelZh: "要守的口", whenZh: "2027 年 4/5–5/5", textZh: "这个月少出门远行。" },
      { labelZh: "可收的口", whenZh: "2027 年 6/5–7/5", textZh: "这个月可以谈合作。" },
      { labelZh: "要守的口", whenZh: "2028 年 4/5–5/5", textZh: "这个月少出门远行。" },
    ]);
    const req = JSON.parse(store.get(`bazi-diagnosis/42/${jobId}/request.json`)!.toString());
    expect(req).toMatchObject({ includeMonthly: true, monthlyYears: [2027, 2028, 2029], listPrice: 980 });
    const st = JSON.parse(store.get(`bazi-diagnosis/42/${jobId}/state.json`)!.toString());
    // 逐月三栏：勾了感情、财运 → 两栏，每年一次成文
    expect(st.calls).toEqual({ done: 2 + 2 * 4 + 3 + 1, total: 2 + 2 * 4 + 3 + 1 });
    const v = await getBaziDiagnosis(USER, { jobId }, deps);
    expect(v.frame!.monthGrid!.columns).toEqual(["wealth", "relationship"]);
    expect(v.frame!.monthGrid!.years.map((y) => y.year)).toEqual([2027, 2028, 2029]);
    expect(v.frame!.monthGrid!.years[0]!.headlineZh).toBe("这一年钱和感情都有动静。");
    // 夹具的逐月事实没有关系 → 每格都是「平」；干支起止用引擎值
    expect(v.frame!.monthGrid!.years[0]!.rows[0]).toMatchObject({ ganzhi: "甲寅", rangeZh: "2/5–3/5", cells: { wealth: { triggersZh: [], textZh: "平" } } });
    expect(v.chart!.natalStructure!.groups.length).toBeGreaterThan(10);
    expect(store.has(`bazi-diagnosis/42/${jobId}/evidence/relationship/months-2028/compose-hop-used.json`)).toBe(true);
  });

  it("逐月加购（大运档）：十年都出、每项 120 行；调用数 = 2 + 项数 ×（1 + 10）+ 合看；全单并发不超过 3", async () => {
    let active = 0;
    let peak = 0;
    const { deps, calls, charge } = makeDeps();
    const inner = deps.writer.invoke;
    deps.writer = { ...deps.writer, invoke: async (...a) => { active += 1; peak = Math.max(peak, active); await new Promise((r) => setTimeout(r, 2)); try { return await inner(...a); } finally { active -= 1; } } };
    const { jobId, promise } = await startBaziDiagnosis(USER, baseInput({ span: "luck10", includeMonthly: true }), deps);
    await promise;
    const v = await getBaziDiagnosis(USER, { jobId }, deps);
    expect(v.status).toBe("done");
    expect(charge.mock.calls[0]![1]).toBe(450 + 20 + 2400);
    expect(v.chart!.years).toHaveLength(10);
    for (const s of v.sections!) {
      expect(s.months).toHaveLength(120);
      expect(Array.from(new Set(s.months!.map((m) => m.year)))).toEqual(v.chart!.years);
    }
    expect(calls).toHaveLength(2 + 2 * 11 + 10 + 1);
    expect(calls.filter((c) => String(c.input.task).includes("逐月提示"))).toHaveLength(20);
    expect(peak).toBe(3);
  });

  it("逐月三栏成文三跳全败 → 不拖垮整单，只留函数算出的引动", async () => {
    const { deps, refund } = makeDeps({ invokeImpl: (c) => (String(c.input.task).includes("逐月三栏") ? "坏" : JSON.stringify(goodOutput(c.input))) });
    const { jobId, promise } = await startBaziDiagnosis(USER, baseInput({ includeMonthly: true }), deps);
    await promise;
    const v = await getBaziDiagnosis(USER, { jobId }, deps);
    expect(v.status).toBe("done");
    expect(refund).not.toHaveBeenCalled();
    expect(v.frame!.monthGrid!.years).toHaveLength(3);
    expect(v.frame!.monthGrid!.years[0]!.headlineZh).toBe("");
  });

  it("任一逐月调用三跳全败 → 整单失败、全额退一次", async () => {
    const { deps, refund } = makeDeps({ invokeImpl: (c) => (String(c.input.task).includes("逐月提示") && c.input.year === 2028 ? "坏" : JSON.stringify(goodOutput(c.input))) });
    const { jobId, promise } = await startBaziDiagnosis(USER, baseInput({ includeMonthly: true }), deps);
    await promise;
    const v = await getBaziDiagnosis(USER, { jobId }, deps);
    expect(v).toMatchObject({ status: "failed", refunded: true, chargedCredits: 980 });
    expect(refund).toHaveBeenCalledTimes(1);
  });

  it("流式 stage 事件带进度数字（已完成 / 总调用数）", async () => {
    const { deps } = makeDeps();
    const inner = deps.writer.invoke;
    deps.writer = { ...deps.writer, invoke: async (...a) => { await new Promise((r) => setTimeout(r, 5)); return inner(...a); } };
    const { jobId, promise } = await startBaziDiagnosis(USER, baseInput({ includeMonthly: true }), deps);
    const events: BaziDiagnosisStreamEvent[] = [];
    await streamBaziDiagnosis(USER, jobId, (e) => events.push(e), { signal: new AbortController().signal, pollMs: 20, coverWaitMs: 10 }, deps);
    await promise;
    const progress = events.filter((e) => e.event === "stage" && typeof (e.data as { total?: number }).total === "number").map((e) => e.data as { done: number; total: number });
    expect(progress.length).toBeGreaterThan(1);
    expect(progress.every((p) => p.total === 14 && p.done <= p.total)).toBe(true);
    expect(events.at(-1)!.event).toBe("done");
  });

  it("未加购不取逐月事实", async () => {
    const months = vi.fn(monthFacts);
    const { deps } = makeDeps({ months: (_c, y) => months(y) });
    const { promise } = await startBaziDiagnosis(USER, baseInput(), deps);
    await promise;
    expect(months).not.toHaveBeenCalled();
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

  it("成文不得出现通行（子平）一路的说法；盲派自己的说法照常通过", () => {
    expect(styleViolations("这个命身弱，取印为用神").length).toBeGreaterThan(0);
    expect(styleViolations("格局是伤官格，五行缺水").length).toBeGreaterThan(0);
    expect(styleViolations("财在家里，官在家外，库要等戌年冲开")).toEqual([]);
  });

  it("扣费落账后进程中断（状态没来得及更新）→ 清扫结单时照样原路退", async () => {
    let clock = Date.parse("2026-12-03T04:00:00Z");
    const ledger: string[] = [];
    const { deps, refund } = makeDeps({
      now: () => clock,
      // 扣费已落账，但请求永不返回：模拟落账后进程死掉
      charge: (async (_u: number, _a: number, _act: string, _d: string, o: { chargeKey: string }) => { ledger.push(o.chargeKey); return new Promise(() => {}); }) as unknown as BaziDiagnosisDeps["charge"],
    });
    void startBaziDiagnosis(USER, baseInput(), deps).catch(() => {});
    await vi.waitFor(() => expect(ledger).toHaveLength(1));
    resetBaziDiagnosisRuntimeForTest(); // 进程重启
    clock += 10 * 60_000;
    await recoverInterruptedBaziDiagnosisJobs(deps);
    expect(refund).toHaveBeenCalledTimes(1);
    expect(refund.mock.calls[0]![0]).toMatchObject({ chargeKey: ledger[0] });
  });

  it("待扣状态写不进：不扣费、不退款，业务句写明未扣", async () => {
    let puts = 0;
    const { deps, charge, refund } = makeDeps();
    const origPut = deps.put;
    deps.put = async (name, buf, type) => {
      if (name.endsWith("/state.json") && ++puts === 2) throw new Error("gcs write failed");
      return origPut(name, buf, type);
    };
    await expect(startBaziDiagnosis(USER, baseInput(), deps)).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR", message: "诊断暂不可用，本次未扣积分，请稍后重新发起" });
    expect(charge).not.toHaveBeenCalled();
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
  });
  const ctx = { span: "year3" as const, includeMonthly: false };
  const good = () => goodOutput(payload as AnyPayload) as AnyPayload;

  it("合格输出通过", () => {
    expect(payload.mustWarnHitIds).toEqual(["REL-SOFT@2028"]);
    expect(acceptTopicOutput(good(), payload, "relationship", ctx).warnings).toHaveLength(1);
  });
  it("干支关系须有出处：盘面没有的关系那一句剔除，剔空判写坏（子卯只论破不论刑）", () => {
    const relationIndex = buildRelationIndex(chart, years);
    const o = good(); o.overviewZh = "总论。子卯刑，家里不安。"; o.years[0].textZh = "该年说明。子卯相刑。";
    const v = acceptTopicOutput(o, payload, "relationship", { ...ctx, relationIndex });
    expect(v.overviewZh).toBe("总论。");
    expect(v.years[0]!.textZh).toBe("该年说明。");
    const bad = good(); bad.overviewZh = "子卯刑。";
    expect(() => acceptTopicOutput(bad, payload, "relationship", { ...ctx, relationIndex })).toThrow(/盘面上没有的干支关系/);
    // 不给索引（旧调用方）不受影响
    expect(acceptTopicOutput(bad, payload, "relationship", ctx).overviewZh).toBe("子卯刑。");
  });
  it("报告框架：依据栏写了盘面没有的关系 → 判写坏；结构表进 payload", () => {
    const summary = buildChartSummary(chart, years);
    const fp = buildFramePayload({ gender: "male", span: "year3", topics: ["relationship"], chart, summary, years, background: [], byTopic: new Map() });
    expect(fp.chart.natalStructure.some((l) => l.startsWith("自合："))).toBe(true);
    const fctx = { chart, years, summary, span: "year3" as const, topics: ["relationship" as const] };
    const ok = goodOutput(fp as AnyPayload) as AnyPayload;
    expect(acceptFrameOutput(ok, fp, fctx).cover.titleZh).toBe("甲木坐寅禄当家");
    const bad = goodOutput(fp as AnyPayload) as AnyPayload;
    bad.noblePoints = [{ nameZh: "贵点", basisZh: `${chart.pillars.day.ganzhi} 子卯刑`, textZh: "说明", hitIds: [] }];
    expect(() => acceptFrameOutput(bad, fp, fctx)).toThrow(/noblePoints\[0\]\.basisZh 写了盘面上没有的干支关系/);
    const act = goodOutput(fp as AnyPayload) as AnyPayload;
    act.workings = { actions: [{ actionZh: "坐", comboZh: `日坐${chart.pillars.day.branch}`, doZh: "守住", gainZh: "得财" }], details: [], summaryZh: "总结" };
    expect(acceptFrameOutput(act, fp, fctx).workings!.actions).toHaveLength(1);
  });
  it("报告框架：新版三页的选填字段（三卡、五行、做功四段、毛病、引子）；写坏的只丢那一项，不判整单失败", () => {
    const summary = buildChartSummary(chart, years);
    const fp = buildFramePayload({ gender: "male", span: "year3", topics: ["relationship"], chart, summary, years, background: [], byTopic: new Map() });
    expect(fp.chart.elementPlacements).toHaveLength(5);
    expect(fp.chart.branchForce).toHaveLength(4);
    // 合不论化（1.11.0 起）：成文输入里不再有相合化出的五行；五行落点只有字面的字
    expect("combinedElements" in fp.chart).toBe(false);
    expect("stemCombineElements" in fp.chart).toBe(false);
    expect(fp.chart.elementPlacements.every((x) => !("combinedZh" in x))).toBe(true);
    expect(buildFrameInstructions()).toContain("好坏都写");
    expect(buildFrameInstructions()).toContain("此路不得");
    expect(buildFrameInstructions()).toContain("合不论化");
    expect(buildFrameInstructions()).not.toContain("合化出的五行算原局有");
    expect(buildFrameInstructions()).toContain("chart.guardians");
    expect(buildFrameInstructions()).toContain("伤官配印");
    expect(buildFrameInstructions()).toContain("枭神夺食");
    expect(Array.isArray(fp.chart.yinFood)).toBe(true);
    expect(buildFrameInstructions()).toContain("化解法另详析");
    expect(buildFrameInstructions()).toContain("护卫");
    expect(buildFrameInstructions()).not.toContain("会受大运流年影响");
    const fctx = { chart, years, summary, span: "year3" as const, topics: ["relationship" as const] };
    const o = goodOutput(fp as AnyPayload) as AnyPayload;
    const card = (t: string) => ({ titleZh: t, textZh: `${t}的说明。关键在这里。`, keyZh: "关键在这里" });
    o.pointCards = { carrier: card("承载"), strong: card("旺点"), noble: card("贵点") };
    o.elementNotes = [{ element: "木", textZh: "木的说明" }, { element: "木", textZh: "重复的丢掉" }];
    o.workings = { insights: [card("一"), { titleZh: "二", textZh: "说明", keyZh: "原文里没有这句" }], actions: [{ actionZh: "坐", comboZh: `日坐${chart.pillars.day.branch}`, doZh: "守住", gainZh: "得财", flawZh: "被冲就动" }], details: [], summaryZh: "总结" };
    o.insideOutside.leadZh = "家里是自己的。一句话：钱在家里。";
    o.insideOutside.leadKeyZh = "钱在家里";
    const f = acceptFrameOutput(o, fp, fctx);
    expect(f.pointCards!.noble).toEqual({ titleZh: "贵点", textZh: "贵点的说明。关键在这里。", keyZh: "关键在这里" });
    expect(f.elementNotes).toEqual([{ element: "木", textZh: "木的说明" }]);
    expect(f.workings!.insights![1]).toEqual({ titleZh: "二", textZh: "说明" });
    expect(f.workings!.actions![0]!.flawZh).toBe("被冲就动");
    expect(f.insideOutside!.leadKeyZh).toBe("钱在家里");
    // 三卡缺一张：整组不要（页面退回旧表），整单照常
    const half = goodOutput(fp as AnyPayload) as AnyPayload;
    half.pointCards = { carrier: card("承载"), strong: card("旺点") };
    expect(acceptFrameOutput(half, fp, fctx).pointCards).toBeUndefined();
    // 提到盘面没有的关系的选填段落：整段剔空就丢这一项，不判写坏
    const rel = goodOutput(fp as AnyPayload) as AnyPayload;
    rel.workings = { insights: [{ titleZh: "一", textZh: "子卯刑。" }], actions: [], details: [], summaryZh: "总结" };
    expect(acceptFrameOutput(rel, fp, fctx).workings!.insights).toBeUndefined();
  });
  it("做功组合写「X克Y」：五行确实相克的不当无出处的关系判坏", () => {
    expect(withoutElementalControl("子克巳")).toBe("子、巳");
    expect(withoutElementalControl("巳克子")).toBe("巳克子");
  });
  it("报告框架：封面色调 auto / 缺省不改模型给的配色；手选覆盖主色五行与模板号，辅色不同则保留", () => {
    const summary = buildChartSummary(chart, years);
    const fp = buildFramePayload({ gender: "male", span: "year3", topics: ["relationship"], chart, summary, years, background: [], byTopic: new Map() });
    const fctx = { chart, years, summary, span: "year3" as const, topics: ["relationship" as const] };
    const base = acceptFrameOutput(goodOutput(fp as AnyPayload) as AnyPayload, fp, fctx).palette;
    expect(base).toEqual({ element: "金", accentElement: "水", templateId: "metal-default", reasonZh: "金少" });
    expect(acceptFrameOutput(goodOutput(fp as AnyPayload) as AnyPayload, fp, { ...fctx, coverPalette: "auto" }).palette).toEqual(base);
    expect(acceptFrameOutput(goodOutput(fp as AnyPayload) as AnyPayload, fp, { ...fctx, coverPalette: "火" }).palette)
      .toEqual({ element: "火", accentElement: "水", templateId: "fire-default", reasonZh: BAZI_USER_PALETTE_REASON_ZH, chosenBy: "user" });
    expect(applyCoverPaletteChoice(base, "水")).toEqual({ element: "水", templateId: "water-default", reasonZh: BAZI_USER_PALETTE_REASON_ZH, chosenBy: "user" });
    expect(applyCoverPaletteChoice(base, undefined)).toBe(base);
  });
  it("封面象意图：起始年开年周岁未满 35 → 提示词要清晨景、框架带 dawnOnly；35 岁以上不限", () => {
    expect(baziAgeAtYearStart({ year: 1992, month: 6, day: 1 }, 2027)).toBe(34);
    expect(baziAgeAtYearStart({ year: 1992, month: 1, day: 1 }, 2027)).toBe(35);
    expect(baziDawnOnlyCover({ year: 1992, month: 6, day: 1 }, 2027)).toBe(true);
    expect(baziDawnOnlyCover({ year: 1992, month: 1, day: 1 }, 2027)).toBe(false);
    expect(buildFrameInstructions()).toMatch(/coverLightZh[\s\S]*朝阳、晨光、清晨[\s\S]*不写夕阳、落日、黄昏、暮色/);
    // 老：1990 年生、2027 起算 → 36 岁
    const summary = buildChartSummary(chart, years);
    const old = buildFramePayload({ gender: "male", span: "year3", topics: ["relationship"], chart, summary, years, background: [], byTopic: new Map() });
    expect("coverLightZh" in old).toBe(false);
    expect("dawnOnly" in acceptFrameOutput(goodOutput(old as AnyPayload) as AnyPayload, old, { chart, years, summary, span: "year3", topics: ["relationship"] }).cover).toBe(false);
    // 少：2000 年生、2027 起算 → 26 岁
    const yChart = buildBaziChart(toBaziEngineInput(baseInput({ birth: { year: 2000, month: 8, day: 8, hour: 9, minute: 0 } })));
    const yYears = getYearsContext(yChart, { fromYear: 2027, toYear: 2029 });
    const ySummary = buildChartSummary(yChart, yYears);
    const young = buildFramePayload({ gender: "male", span: "year3", topics: ["relationship"], chart: yChart, summary: ySummary, years: yYears, background: [], byTopic: new Map() });
    expect(young.coverLightZh).toMatch(/朝阳/);
    const yFrame = acceptFrameOutput(goodOutput(young as AnyPayload) as AnyPayload, young, { chart: yChart, years: yYears, summary: ySummary, span: "year3", topics: ["relationship"] });
    expect(yFrame.cover.dawnOnly).toBe(true);
  });
  it("输入解析：封面色调选填，旧请求无此字段照常通过；只认 auto 与五行", () => {
    const { requestId: _r, ...rest } = baseInput();
    const ok = baziDiagnosisInputSchema.parse({ ...rest, requestId: REQ });
    expect(ok.coverPalette).toBeUndefined();
    expect(baziDiagnosisInputSchema.parse({ ...rest, requestId: REQ, coverPalette: "土" }).coverPalette).toBe("土");
    expect(baziDiagnosisInputSchema.parse({ ...rest, requestId: REQ, coverPalette: "auto" }).coverPalette).toBe("auto");
    expect(baziDiagnosisInputSchema.safeParse({ ...rest, requestId: REQ, coverPalette: "紫" }).success).toBe(false);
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
  it("主调用写了 months → 判写坏；加购时主调用写的 windows 丢弃", () => {
    const o = good(); o.months = [{ year: 2027, monthIndex: 1 }];
    expect(() => acceptTopicOutput(o, payload, "relationship", ctx)).toThrow(/months/);
    const o2 = good(); o2.windows = [{ labelZh: "可收的口", whenZh: "2027 年", textZh: "可以谈合作。", hitIds: ["REL-1@2027"] }];
    expect(acceptTopicOutput(o2, payload, "relationship", ctx).windows).toHaveLength(1);
    expect(acceptTopicOutput(o2, payload, "relationship", { span: "year3", includeMonthly: true }).windows).toBeUndefined();
  });
  it("逐月：12 个月不缺不重、依据只取当年、引擎值回填、文风兜底", () => {
    const mp = buildMonthPayload({ topic: "relationship", gender: "male", year: years[0]!, years, hits: HITS.filter((h) => h.topic === "relationship" && h.sensitivity !== "adminOnly"), facts: facts.get(2027)!, section: { years: [{ year: 2027, textZh: "说明" }] } });
    expect(mp.allowedHitIds).toEqual(["REL-1@2027"]);
    const ok = goodOutput(mp as AnyPayload) as AnyPayload;
    const rows = acceptMonthOutput(ok, mp, facts.get(2027)!);
    expect(rows).toHaveLength(12);
    expect(rows[11]).toMatchObject({ year: 2027, ganzhi: "乙丑", rangeZh: "13/5–14/5" });
    const miss = goodOutput(mp as AnyPayload) as AnyPayload; miss.months = miss.months.slice(1);
    expect(() => acceptMonthOutput(miss, mp, facts.get(2027)!)).toThrow();
    const dup = goodOutput(mp as AnyPayload) as AnyPayload; dup.months[1].monthIndex = 1;
    expect(() => acceptMonthOutput(dup, mp, facts.get(2027)!)).toThrow(/缺 2/);
    const other = goodOutput(mp as AnyPayload) as AnyPayload; other.months[0].hitIds = ["REL-SOFT@2028"];
    expect(() => acceptMonthOutput(other, mp, facts.get(2027)!)).toThrow(/不属于该年/);
    const style = goodOutput(mp as AnyPayload) as AnyPayload; style.months[0].textZh = "综上所述，这个月平稳。";
    expect(() => acceptMonthOutput(style, mp, facts.get(2027)!)).toThrow(/文风/);
    const lv = goodOutput(mp as AnyPayload) as AnyPayload; lv.months[0].level = "great";
    expect(() => acceptMonthOutput(lv, mp, facts.get(2027)!)).toThrow(/结构/);
  });
  it("窗口卡：最需防与最强交替、重点月优先、最多 3 张；全平稳不出", () => {
    const row = (year: number, i: number, level: string, highlight = false) => ({ year, ganzhi: "甲寅", rangeZh: `${i}/1–${i + 1}/1`, level, textZh: `${year}-${i}`, ...(highlight ? { highlight } : {}) }) as never;
    const w = pickWindowsFromMonths([row(2027, 1, "caution"), row(2027, 2, "strong"), row(2027, 3, "caution", true), row(2028, 4, "strong", true), row(2028, 5, "caution")]);
    expect(w.map((x) => [x.labelZh, x.textZh])).toEqual([["要守的口", "2027-3"], ["可收的口", "2028-4"], ["要守的口", "2027-1"]]);
    expect(pickWindowsFromMonths([row(2027, 1, "steady")])).toEqual([]);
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
    expect((events[1]!.data as BaziReportFrame).cover.titleZh).toBe("甲木坐寅禄当家");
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
  it("分运（1.6.0）：合并条按各年 luckHalf 注明是这步运的前五年 / 后五年；跨两半写「这步运」；缺字段不注", () => {
    const luck = () => "己酉";
    const mk = (y: number, half?: "stem" | "branch" | "switch" | "whole") => hit({ ruleId: "LK-2", scope: "luck", year: y, ...(half ? { luckHalf: half } : {}) });
    const early = toHitViews([mk(2026, "stem"), mk(2027, "stem")], luck)[0]!;
    expect([early.luckHalf, early.luckHalfZh]).toEqual(["stem", "这步运的前五年"]);
    const late = toHitViews([mk(2032, "branch")], luck)[0]!;
    expect([late.luckHalf, late.luckHalfZh]).toEqual(["branch", "这步运的后五年"]);
    const both = toHitViews([mk(2030, "stem"), mk(2031, "switch"), mk(2032, "branch")], luck)[0]!;
    expect([both.luckHalf, both.luckHalfZh]).toEqual(["both", "这步运"]);
    expect(toHitViews([mk(2026)], luck)[0]!.luckHalfZh).toBeUndefined();
  });
  it("各年这步运的前五年 / 后五年（按精确交运时刻）：先前五年、干转支之年、再后五年，文案口语、无保证性措辞", () => {
    const chart = buildBaziChart(toBaziEngineInput(baseInput()));
    const step = chart.luck.steps[2]!;
    const years = getYearsContext(chart, { fromYear: step.startYear + 1, toYear: step.startYear + 9 });
    const m = luckPeriodsOf(chart, years, {});
    const halves = years.map((y) => m.get(y.year)!.half);
    expect(halves.slice(0, 4)).toEqual(["stem", "stem", "stem", "stem"]);
    expect(halves[4]).toBe("switch"); // 交运后第 5 年：干转支
    expect(halves.slice(5)).toEqual(["branch", "branch", "branch", "branch"]);
    expect(m.get(step.startYear + 1)!.halfZh).toBe(`这步运的前五年（主要看天干${step.stem}）`);
    expect(m.get(step.startYear + 7)!.halfZh).toBe(`这步运的后五年（主要看地支${step.branch}）`);
    expect(luckPeriodsOf(chart, years, { luckSplitMode: "whole" }).get(step.startYear + 1)!.halfZh).toBe("这步运（十年合看）");
    for (const h of ["stem", "branch", "switch", "whole"] as const) expect(luckHalfZh(h, step)).not.toMatch(/一定|必然|肯定|注定|精确|准确/);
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
      years, hits: hs, includeAdminOnly: false,
    });
    expect(payload.luckHits.length).toBe(views.length);
    expect(payload.luckHits.length).toBeLessThan(3);
    expect(payload.luckHits[0]!.periodZh).toMatch(/年$/);
    expect(payload.yearHits.every((y) => y.hits.length === 0 && y.luckHitIds.length === 1)).toBe(true);
    expect(payload.mustWarnHitIds).toEqual(payload.luckHits.map((h) => h.id));
    const out = goodOutput(payload as AnyPayload) as AnyPayload;
    expect(acceptTopicOutput(out, payload, "wealth", { span: "year3", includeMonthly: false }).warnings).toHaveLength(1);
    out.warnings = [];
    expect(() => acceptTopicOutput(out, payload, "wealth", { span: "year3", includeMonthly: false })).toThrow(/LK-2@luck/);
  });
});

describe("文风与简体兜底", () => {
  it("禁用表逐条命中即判写坏", () => {
    const samples: Record<string, string> = {
      "首先": "首先，这一年钱进得慢。", "其次": "其次要看位子。", "最后": "钱进得慢。最后，位子会动。",
      "综上所述": "综上所述，今年以守为主。", "总的来说": "总的来说还算顺。", "值得注意的是": "值得注意的是下半年。",
      "不仅而且更": "不仅钱进得多，而且位子稳，更有贵人帮。", "不是而是连用": "不是钱少，而是花得多；不是没机会，而是没抓住。",
      "让我们": "让我们一起看看。", "希望这份报告": "希望这份报告对你有用。", "请记住": "请记住，合同多看一遍。",
      "套词": "这一年在事业层面有变化。", "路径": "做功的路径很清楚。", "破折号": "钱——进得慢——花得快。",
      "形容词堆叠": "这一年充满机遇与挑战。", "感叹号": "这一年很顺！", "反问开头": "今年能发财吗？要看下半年。", "表情": "今年顺 😊",
    };
    for (const [name, text] of Object.entries(samples)) expect(styleViolations(text), name).not.toEqual([]);
    expect(BAZI_STYLE_BANNED.length).toBeGreaterThanOrEqual(12);
  });
  it("正常口语文本通过；单个「最后」「不是……而是」不误伤", () => {
    const ok = [
      "这两年钱进得慢，位子倒是要动一动。秋天以后再谈搬家，合同多看一遍再签。",
      "最后一个月别借钱给人。",
      "这事不是坏事，而是换个地方出力。",
      "此项本时段未见明显信号，照平常过就好。",
    ];
    for (const t of ok) expect(() => assertCleanText("t", t)).not.toThrow();
  });
  it("繁体字达到阈值判写坏；一个字不误伤；干支十神同形字不算", () => {
    expect(() => assertCleanText("t", "這一年財運不錯")).toThrow(/繁体字（這、財、運、錯）/);
    expect(traditionalChars("甲子乙丑丙寅 食神 比肩 正官 偏印").count).toBe(0);
    expect(() => assertCleanText("t", "这一年財来得慢")).not.toThrow();
  });
  it("成文里出现套话 → 带原因同跳重写", async () => {
    let n = 0;
    const seen: string[] = [];
    const r = await writeWithFallback({
      hops: HOPS,
      invoke: async (hop, ins) => { seen.push(ins); n += 1; return { text: JSON.stringify({ introZh: n === 1 ? "综上所述，这几年以守为主。" : "这几年以守为主，钱慢慢来。", hitIds: [] }), model: hop.modelName }; },
    }, async () => {}, "指令", {}, (raw) => { const t = (raw as { introZh: string }).introZh; assertCleanText("introZh", t); return t; });
    expect(r.used).toMatchObject({ hop: 1, rewritten: true });
    expect(seen[1]).toContain("文风不合要求");
  });
  it("全部提示词写明简体中文与文风；不含站长示意原句；未加购不出现逐月", () => {
    const all = [
      buildTopicInstructions({ includeAdminOnly: false, includeMonthly: false }),
      buildTopicInstructions({ includeAdminOnly: true, includeMonthly: true }),
      buildIntroInstructions(), buildFrameInstructions(), buildCrossInstructions(),
    ];
    for (const p of all) {
      expect(p).toContain("全文使用简体中文");
      expect(p).toContain("【文风】");
      expect(p).not.toMatch(/不主进财|一分不押/);
      expect(traditionalChars(p).count).toBe(0);
    }
    expect(all[0]).not.toMatch(/逐月|"months"/);
    expect(all[1]).not.toMatch(/"months"|"windows"/);
    expect(buildMonthInstructions()).toContain("全文使用简体中文");
  });
  it("代码拼的固定文案（封面眉题、三行、阶段与失败文案）都是简体", async () => {
    const { deps } = makeDeps();
    const { jobId, promise } = await startBaziDiagnosis(USER, baseInput(), deps);
    await promise;
    const v = await getBaziDiagnosis(USER, { jobId }, deps);
    const fixed = [v.frame!.cover.kickerZh, ...v.frame!.cover.metaLines.flatMap((m) => [m.labelZh, m.textZh])].join("");
    expect(traditionalChars(fixed).count).toBe(0);
    const events: BaziDiagnosisStreamEvent[] = [];
    const failed = makeDeps({ invokeImpl: () => "x" });
    const f = await startBaziDiagnosis(USER, baseInput({ requestId: "21111111-2222-4333-8444-555555555555" }), failed.deps);
    await f.promise;
    await streamBaziDiagnosis(USER, f.jobId, (e) => events.push(e), { signal: new AbortController().signal }, failed.deps);
    expect(traditionalChars(JSON.stringify(events)).count).toBe(0);
  });
});

import { softenRelationshipPrivacy } from "./timingPoints";
describe("感情隐私用词", () => {
  it("暗桃花分两边说：单身异性缘好、已有伴侣人缘佳", () => {
    expect(softenRelationshipPrivacy("暗桃花：暗地里的情缘、异性缘")).toBe("暗桃花：单身的，异性缘好；已有伴侣的，人缘佳");
    expect(softenRelationshipPrivacy("已有伴侣的：外面的诱惑多")).toBe("已有伴侣的，人缘佳，往来的朋友多");
    expect(softenRelationshipPrivacy("伴侣之间易有第三者")).toBe("已有伴侣的，人缘佳，往来的朋友多");
  });
  it("普通桃花与无关句子不改", () => {
    expect(softenRelationshipPrivacy("单身的，桃花来得快，有人主动靠近")).toBe("单身的，桃花来得快，有人主动靠近");
    expect(softenRelationshipPrivacy("另一半身体上要多照应")).toBe("另一半身体上要多照应");
  });
});

// ─── 婚姻状况与往后大势（站长 2026-12-06） ───────────────────

describe("婚姻状况：开单、计价与成文", () => {
  const REQ2 = "33333333-3333-4333-8333-333333333333";
  const outlookCalls = (calls: Captured[]) => calls.filter((c) => String(c.input.task).includes("往后大势"));

  it("未提供婚姻状况的旧请求：价格、调用数、写法都不变（没有往后大势、感情仍两边分写）", async () => {
    const { deps, charge, calls } = makeDeps();
    const { jobId, promise } = await startBaziDiagnosis(USER, baseInput({ outlookSpan: "step2" } as Partial<BaziDiagnosisInput>), deps);
    await promise;
    expect(charge.mock.calls[0]!.slice(0, 3)).toEqual([42, 260, "baziDiagnosis"]);
    expect(calls).toHaveLength(5);
    expect(outlookCalls(calls)).toHaveLength(0);
    const rel = calls.find((c) => c.input.topic === "relationship")!;
    expect("maritalZh" in rel.input).toBe(false);
    expect(rel.instructions).not.toContain("maritalZh");
    expect(rel.instructions).toBe(buildTopicInstructions({ includeAdminOnly: false, includeMonthly: false, timingPoints: false }));
    const view = await getBaziDiagnosis(USER, { jobId }, deps);
    expect(view.frame!.outlook).toBeUndefined();
    expect("marital" in view).toBe(false);
  });

  it("单身在学：自动带一步大运的往后大势、不加价；感情只按单身写并带四段", async () => {
    const { deps, charge, calls } = makeDeps();
    const { jobId, promise } = await startBaziDiagnosis(USER, baseInput({ maritalStatus: "single", singleStage: "student" }), deps);
    await promise;
    expect(charge.mock.calls[0]!.slice(0, 3)).toEqual([42, 260, "baziDiagnosis"]);
    expect(outlookCalls(calls)).toHaveLength(1);
    const rel = calls.find((c) => c.input.topic === "relationship")!;
    expect(rel.input.maritalZh).toBe("单身（在学）");
    expect(rel.instructions).toContain("singleGuide");
    const view = await getBaziDiagnosis(USER, { jobId }, deps);
    expect(view.status).toBe("done");
    expect(view.marital).toEqual({ status: "single", singleStage: "student" });
    expect(view.frame!.outlook!.span).toBe("step1");
    expect(view.frame!.outlook!.halves.map((h) => h.half)).toEqual(["stem", "branch"]);
    expect(view.sections!.find((s) => s.topic === "relationship")!.singleGuide!.map((g) => g.titleZh)).toEqual(["什么样的人合适", "什么时候有定下来的机会", "要防的几处", "怎么经营"]);
  });

  it("单身在学多选到两步：只收超出的一步 900", async () => {
    const { deps, charge } = makeDeps();
    const { jobId, promise } = await startBaziDiagnosis(USER, baseInput({ requestId: REQ2, maritalStatus: "single", singleStage: "student", outlookSpan: "step2" }), deps);
    await promise;
    expect(charge.mock.calls[0]!.slice(0, 3)).toEqual([42, 260 + 900, "baziDiagnosis"]);
    const view = await getBaziDiagnosis(USER, { jobId }, deps);
    expect(view.frame!.outlook!.halves).toHaveLength(4);
  });

  it("已婚：勾了一步大运加 900 并出这一页；不勾不加价、不出这一页；感情只写已婚一边", async () => {
    const on = makeDeps();
    const r1 = await startBaziDiagnosis(USER, baseInput({ maritalStatus: "married", outlookSpan: "step1" }), on.deps);
    await r1.promise;
    expect(on.charge.mock.calls[0]!.slice(0, 3)).toEqual([42, 260 + 900, "baziDiagnosis"]);
    expect((await getBaziDiagnosis(USER, { jobId: r1.jobId }, on.deps)).frame!.outlook!.halves).toHaveLength(2);
    const rel = on.calls.find((c) => c.input.topic === "relationship")!;
    expect(rel.input.maritalZh).toBe("已婚");
    expect(rel.instructions).toContain("人缘佳");
    expect(rel.instructions).not.toContain("singleGuide");

    const off = makeDeps();
    const r2 = await startBaziDiagnosis(USER, baseInput({ requestId: REQ2, maritalStatus: "married" }), off.deps);
    await r2.promise;
    expect(off.charge.mock.calls[0]!.slice(0, 3)).toEqual([42, 260, "baziDiagnosis"]);
    expect(outlookCalls(off.calls)).toHaveLength(0);
    expect((await getBaziDiagnosis(USER, { jobId: r2.jobId }, off.deps)).frame!.outlook).toBeUndefined();
  });

  it("离异勾五年 500；管理员 / supervisor 照扣 0", async () => {
    const a = makeDeps();
    await (await startBaziDiagnosis(USER, baseInput({ maritalStatus: "divorced", outlookSpan: "half" }), a.deps)).promise;
    expect(a.charge.mock.calls[0]!.slice(0, 3)).toEqual([42, 260 + 500, "baziDiagnosis"]);
    const b = makeDeps();
    const r = await startBaziDiagnosis(SUPERVISOR, baseInput({ maritalStatus: "married", outlookSpan: "step3" }), b.deps);
    await r.promise;
    expect(b.charge).not.toHaveBeenCalled();
    const view = await getBaziDiagnosis(SUPERVISOR, { jobId: r.jobId }, b.deps);
    expect(view.chargedCredits).toBe(0);
    expect(view.frame!.outlook!.halves).toHaveLength(6);
    expect(quoteBaziDiagnosis(SUPERVISOR, { span: "year3", topics: ["relationship", "wealth"], maritalStatus: "married", outlookSpan: "step3" })).toMatchObject({ credits: 260 + 2700, privileged: true, outlookCredits: 2700, outlookSpan: "step3" });
  });

  it("报价与开单同一个函数：五年 500、一步 900、两步 1800、三步 2700", () => {
    const q = (outlookSpan: "half" | "step1" | "step2" | "step3") => quoteBaziDiagnosis(USER, { span: "year1", topics: ["health"], maritalStatus: "married", outlookSpan });
    expect([q("half"), q("step1"), q("step2"), q("step3")].map((x) => x.outlookCredits)).toEqual([500, 900, 1800, 2700]);
    expect(q("step2").credits).toBe(110 + 1800);
    expect(quoteBaziDiagnosis(USER, { span: "year1", topics: ["health"], maritalStatus: "single", singleStage: "student" })).toMatchObject({ credits: 110, outlookCredits: 0, outlookSpan: "step1" });
    expect(quoteBaziDiagnosis(USER, { span: "year1", topics: ["health"], maritalStatus: "single", singleStage: "working" })).toMatchObject({ credits: 110, outlookCredits: 0, outlookSpan: null });
  });

  it("单身、离异的子女按「将来的孩子」写：只给原局依据、没有逐年与应期，不进多线合看", async () => {
    const { deps, calls } = makeDeps();
    const { jobId, promise } = await startBaziDiagnosis(USER, baseInput({ maritalStatus: "divorced", topics: ["relationship", "children", "wealth"] }), deps);
    await promise;
    const ch = calls.find((c) => c.input.topic === "children")!;
    expect(ch.instructions).toContain("将来的孩子");
    expect(ch.input.timingPoints).toBeUndefined();
    expect(ch.input.yearHits.every((y: AnyPayload) => y.hits.length === 0 && y.luckHitIds.length === 0)).toBe(true);
    const view = await getBaziDiagnosis(USER, { jobId }, deps);
    const children = view.sections!.find((s) => s.topic === "children")!;
    expect(children.futureChildren).toBe(true);
    expect(children.years).toEqual([]);
    expect(children.yearScores).toBeUndefined();
    expect(view.frame!.cross!.rows.map((r) => r.topic)).not.toContain("children");
  });

  it("输入校验：单身必须带在学 / 已工作；其余状况去掉在学字段；旧请求照常通过", () => {
    const { requestId: _r, ...rest } = baseInput();
    expect(baziDiagnosisInputSchema.safeParse({ ...rest, requestId: REQ, maritalStatus: "single" }).success).toBe(false);
    expect(baziDiagnosisInputSchema.parse({ ...rest, requestId: REQ, maritalStatus: "single", singleStage: "working" }).singleStage).toBe("working");
    expect("singleStage" in baziDiagnosisInputSchema.parse({ ...rest, requestId: REQ, maritalStatus: "married", singleStage: "student" })).toBe(false);
    const old = baziDiagnosisInputSchema.parse({ ...rest, requestId: REQ });
    expect(old.maritalStatus).toBeUndefined();
    expect(baziDiagnosisInputSchema.safeParse({ ...rest, requestId: REQ, maritalStatus: "widowed" }).success).toBe(false);
  });
});
