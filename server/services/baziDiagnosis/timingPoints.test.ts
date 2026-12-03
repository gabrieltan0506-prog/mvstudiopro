import { describe, expect, it } from "vitest";

import { findTriggerDays, getDaysOfMonth } from "../../../shared/bazi";
import type { BaziDiagnosisInput, BaziTopic } from "../../../shared/baziDiagnosis";
import type { BaziRuleHit, BaziTimingCandidate } from "../../../shared/baziRules/types";
import { prepareBaziChart } from "./input";
import { buildTopicInstructions, buildTopicPayload, timingPointBrief } from "./prompts";
import { buildCrossPayload } from "./frame";
import { buildChartSummary } from "./input";
import { BAZI_TIMING_DISALLOWED_RE, BAZI_TIMING_POINTS_TITLE_ZH } from "./constants";
import {
  BAZI_TIMING_POINTS_MAX,
  composeTimingPoints,
  emptyTimingDiagnostics,
  inferEventTopic,
  isBeforeTimingMonth,
  softenTimingText,
  timingMonthAt,
  parseTriggerChar,
  timingCandidatesFromMatch,
  toBaziTimingPoint,
  type TimingCandidateInput,
  type TimingPointDraft,
} from "./timingPoints";
import { acceptTimingPointTexts, acceptTopicOutput, assertCleanText } from "./validate";

// 虚构八字（测试用，非真人命例）
const NOW = Date.parse("2026-12-03T04:00:00Z");
const prep = (birth: BaziDiagnosisInput["birth"], gender: "male" | "female", span: BaziDiagnosisInput["span"] = "year3") =>
  prepareBaziChart({ requestId: "11111111-2222-4333-8444-555555555555", gender, birth, bornInMainlandChina: true, span, topics: ["wealth"], startYear: 2027 }, NOW);
/** 甲盘：戊辰 乙卯 丙寅 壬辰（男） */
const A = prep({ year: 1988, month: 3, day: 12, hour: 8, minute: 20 }, "male");
/** 乙盘：癸酉 辛酉 辛亥 己亥（女） */
const B = prep({ year: 1993, month: 9, day: 27, hour: 21, minute: 40 }, "female");

const hit = (over: Partial<BaziRuleHit>): BaziRuleHit => ({
  ruleId: "R", topic: "wealth", lineage: "main", sensitivity: "none", scope: "annual", year: 2027,
  conclusionZh: "进一笔钱", ruleZh: "（规则原文不进时间点）", evidenceZh: ["财星透出"], grade: "timing", ...over,
});
const cand = (over: Partial<BaziTimingCandidate>): BaziTimingCandidate => ({
  ruleId: "R", topic: "wealth", year: 2027, yearGanzhi: "丁未", likelihood: "possible", layers: ["stir"], evidenceZh: ["岁运引动"], sensitivity: "none", ...over,
});

function compose(p: typeof A, topics: BaziTopic[], candidates: TimingCandidateInput[], includeAdminOnly = false) {
  return composeTimingPoints({ chart: p.chart, years: p.spanYears, topics, candidates, includeAdminOnly });
}

/** 每个点都必须能由引擎复核：年在跨度内、月日来自 findTriggerDays、起止来自 getDaysOfMonth */
function assertEngineConsistent(p: typeof A, d: TimingPointDraft) {
  expect(p.spanYears).toContain(d.year);
  const yearGz = p.years.find((y) => y.year === d.year)!.annual.ganzhi;
  expect(d.whenZh.startsWith(`${yearGz}年`)).toBe(true);
  const days = getDaysOfMonth(p.chart, d.year, d.monthNo);
  expect(d.monthRangeZh).toBe(`${days[0]!.label}–${days[days.length - 1]!.label}`);
  const labels = days.map((x) => x.label);
  for (const ds of d.datesZh) expect(labels).toContain(ds);
  if (d.datesZh.length) {
    const dayChar = d.whenZh.slice(-2, -1);
    for (const ds of d.datesZh) {
      const day = days.find((x) => x.label === ds)!;
      expect([day.stem, day.branch]).toContain(dayChar);
    }
  } else {
    expect(d.whenZh.endsWith("月")).toBe(true);
  }
}

describe("规则层 → 适配类型", () => {
  it("parseTriggerChar：带柱位 / 日主 / 只给字 / 无效", () => {
    expect(parseTriggerChar("日干丙")).toEqual({ char: "丙", kind: "stem", position: "day" });
    expect(parseTriggerChar("月支卯")).toEqual({ char: "卯", kind: "branch", position: "month" });
    expect(parseTriggerChar("日主丙")).toEqual({ char: "丙", kind: "stem", position: "day" });
    expect(parseTriggerChar("酉")).toEqual({ char: "酉", kind: "branch" });
    expect(parseTriggerChar("财星")).toBeNull();
  });

  it("timingCandidates：按规则合并跨年、触发字取同年命中、主题归到勾选项、站长专属按受众过滤", () => {
    const hits = [
      hit({ ruleId: "W1", year: 2027, triggerChars: ["日支寅"] }),
      hit({ ruleId: "W1", year: 2028, triggerChars: ["时支辰"] }),
      hit({ ruleId: "ADM", year: 2028, sensitivity: "adminOnly", triggerChars: ["日干丙"] }),
    ];
    const tcs = [
      cand({ ruleId: "W1", year: 2027, likelihood: "most", eventZh: "进一笔稳定的钱" }),
      cand({ ruleId: "W1", year: 2028 }),
      cand({ ruleId: "BG", topic: "foundation", year: 2027 }),
      cand({ ruleId: "ADM", year: 2028, sensitivity: "adminOnly" }),
    ];
    const user = timingCandidatesFromMatch(tcs, hits.filter((h) => h.sensitivity !== "adminOnly"), { topics: ["wealth"], includeAdminOnly: false });
    expect(user.map((c) => c.id)).toEqual(["W1"]);
    expect(user[0]!.years!.map((y) => [y.year, y.likelihood])).toEqual([[2027, "most"], [2028, "possible"]]);
    expect(user[0]!.targets).toEqual([{ char: "寅", kind: "branch", position: "day" }, { char: "辰", kind: "branch", position: "hour" }]);
    expect(user[0]!.eventPoints).toEqual(["进一笔稳定的钱"]);
    expect(user[0]!.sourceIds).toEqual(["W1@2027", "W1@2028"]);
    const admin = timingCandidatesFromMatch(tcs, hits, { topics: ["wealth"], includeAdminOnly: true });
    expect(admin.map((c) => c.id)).toEqual(["W1", "ADM"]);
  });

  it("规则层还没有 timingCandidates：只取 grade = timing 的命中（无触发字的也留，合成时只到年）；线索与无分级命中不出", () => {
    const hits = [
      hit({ ruleId: "T", year: 2028, triggerChars: ["日支寅"], month: { monthNo: 3, ganzhi: "丙辰", rangeZh: "4/4–5/4" } }),
      hit({ ruleId: "C", year: 2028, grade: "clue", triggerChars: ["日支寅"] }),
      hit({ ruleId: "N", year: 2028, grade: undefined, triggerChars: ["日支寅"] }),
      hit({ ruleId: "X", year: 2028 }),
      hit({ ruleId: "EDU", topic: "education", year: 2028, triggerChars: ["时支辰"] }),
    ];
    const got = timingCandidatesFromMatch(undefined, hits, { topics: ["wealth", "children"], includeAdminOnly: false });
    expect(got.map((c) => [c.id, c.topic])).toEqual([["T", "wealth"], ["X", "wealth"], ["EDU", "children"]]);
    expect(got[1]!.targets).toEqual([]);
    expect(got[0]!.years).toEqual([{ year: 2028, likelihood: "possible", sourceIds: ["T@2028"], monthNo: 3, monthGanzhi: "丙辰", monthRangeZh: "4/4–5/4", evidenceZh: ["财星透出"] }]);
  });
});

describe("composeTimingPoints", () => {
  const W: TimingCandidateInput = { id: "W1", topic: "wealth", sensitivity: "none", sourceIds: ["W1@2027"], years: null, targets: [{ char: "寅", kind: "branch", position: "day" }, { char: "辰", kind: "branch", position: "hour" }], eventPoints: ["进一笔稳定的钱"] };
  const W2: TimingCandidateInput = { id: "W2", topic: "wealth", sensitivity: "soften", sourceIds: ["W2@2028"], years: [{ year: 2028, likelihood: "most" }], targets: [{ char: "丙", kind: "stem", position: "day" }], eventPoints: ["合伙的钱容易起争执"] };

  it("甲盘：每项最多三条、most 至多一个且只给排第一的点、按时间先后输出、年月日都能由引擎复核", () => {
    const out = compose(A, ["wealth"], [W, W2]);
    const pts = out.wealth!;
    expect(pts.length).toBeGreaterThan(0);
    expect(pts.length).toBeLessThanOrEqual(BAZI_TIMING_POINTS_MAX);
    const mosts = pts.filter((p) => p.likelihood === "most");
    expect(mosts.length).toBeLessThanOrEqual(1);
    const top = pts.slice().sort((a, b) => Number(b.monthNo > 0) - Number(a.monthNo > 0) || b.score - a.score)[0]!;
    if (mosts.length) expect(mosts[0]).toBe(top);
    // W2 是规则层认定 most 的候选：排第一时一定标 most
    if (top.sourceIds.indexOf("W2@2028") >= 0) expect(top.likelihood).toBe("most");
    for (const p of pts) expect(p.source).toBe("rule");
    const order = pts.map((p) => p.year * 100 + p.monthNo);
    expect(order).toEqual(order.slice().sort((a, b) => a - b));
    for (const p of pts) {
      assertEngineConsistent(A, p);
      expect(p.reasonPoints.length).toBeGreaterThan(0);
      expect(p.eventZh).not.toBe("");
      expect(p.reasonZh).not.toMatch(/规则原文/);
      expect(() => assertCleanText("草稿", p.reasonZh)).not.toThrow();
    }
    // 不把所有月份都列上：同年同月只一个点；同一候选同一年只出一个点
    expect(compose(A, ["wealth"], [W]).wealth!.map((p) => p.year)).toEqual(Array.from(new Set(compose(A, ["wealth"], [W]).wealth!.map((p) => p.year))));
    const keys = pts.map((p) => `${p.year}-${p.monthNo}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("乙盘：两个主题各自成点；跨度外的年份、无事件的候选不出", () => {
    const c1: TimingCandidateInput = { id: "C1", topic: "career", sensitivity: "none", sourceIds: [], years: null, targets: [{ char: "辛", kind: "stem", position: "day" }, { char: "酉", kind: "branch", position: "year" }], eventPoints: ["位子有调动"] };
    const h1: TimingCandidateInput = { id: "H1", topic: "health", sensitivity: "soften", sourceIds: [], years: null, targets: [{ char: "亥", kind: "branch", position: "hour" }], eventPoints: ["肠胃要留神"] };
    const out1: TimingCandidateInput = { ...c1, id: "OUT", years: [{ year: 2035, likelihood: "most" }] };
    const empty: TimingCandidateInput = { ...c1, id: "EMPTY", eventPoints: [] };
    const out = compose(B, ["career", "health"], [c1, h1, out1, empty]);
    for (const t of ["career", "health"] as const) {
      expect(out[t]!.length).toBeLessThanOrEqual(3);
      for (const p of out[t]!) assertEngineConsistent(B, p);
    }
    expect(out.career!.every((p) => p.eventPoints.indexOf("位子有调动") >= 0)).toBe(true);
    expect(out.health!.every((p) => p.sensitivity === "soften")).toBe(true);
  });

  it("没有候选 / 触发字在跨度内毫无引动 → 不出点，不硬凑", () => {
    expect(compose(A, ["wealth"], [])).toEqual({ wealth: [] });
    // 原局没有、流年流月也冲合不到的字：给一个不在跨度年份里出现的认定年 → 不出
    const none: TimingCandidateInput = { id: "Z", topic: "wealth", sensitivity: "none", sourceIds: [], years: [{ year: 2030 }], targets: [{ char: "寅", kind: "branch" }], eventPoints: ["事"] };
    expect(compose(A, ["wealth"], [none]).wealth).toEqual([]);
    // 无触发字、规则层也没给月 → 不出
    const noTarget: TimingCandidateInput = { ...none, id: "NT", years: [{ year: 2027, likelihood: "most" }], targets: [] };
    expect(compose(A, ["wealth"], [noTarget]).wealth).toEqual([]);
  });

  it("无触发字但规则层已下钻到月日：沿用规则层的月日", () => {
    const sp = getDaysOfMonth(A.chart, 2027, 3);
    const g = findTriggerDays(A.chart, 2027, 3, { position: "day", kind: "branch" })[0]!;
    const rc: TimingCandidateInput = { id: "RM", topic: "wealth", sensitivity: "none", sourceIds: [], years: [{ year: 2027, likelihood: "most", monthNo: 3, dayWhenZh: g.whenZh, datesZh: g.datesZh, evidenceZh: ["财库被冲开"] }], targets: [], eventPoints: ["收回旧账"] };
    const [p] = compose(A, ["wealth"], [rc]).wealth!;
    expect(p!.whenZh).toBe(`丁未年${g.whenZh}`);
    expect(p!.datesZh).toEqual(g.datesZh);
    expect(p!.monthRangeZh).toBe(`${sp[0]!.label}–${sp[sp.length - 1]!.label}`);
    expect(p!.reasonPoints).toEqual(["财库被冲开"]);
  });

  it("站长专属候选：非管理员不参与合成；管理员本人才有", () => {
    const adm: TimingCandidateInput = { id: "ADM", topic: "wealth", sensitivity: "adminOnly", sourceIds: [], years: null, targets: [{ char: "寅", kind: "branch", position: "day" }], eventPoints: ["站长专属定性甲"] };
    expect(JSON.stringify(compose(A, ["wealth"], [adm], false))).not.toContain("站长专属定性甲");
    expect(JSON.stringify(compose(A, ["wealth"], [adm], true))).toContain("站长专属定性甲");
  });

  it("确定性：同样输入同样输出；luck10 跨度也最多三条", () => {
    const L = prep({ year: 1988, month: 3, day: 12, hour: 8, minute: 20 }, "male", "luck10");
    const W: TimingCandidateInput = { id: "W", topic: "wealth", sensitivity: "none", sourceIds: [], years: null, targets: [{ char: "寅", kind: "branch", position: "day" }], eventPoints: ["进钱"] };
    const a = compose(L, ["wealth"], [W]);
    expect(compose(L, ["wealth"], [W])).toEqual(a);
    expect(a.wealth!.length).toBeLessThanOrEqual(3);
    for (const p of a.wealth!) assertEngineConsistent(L, p);
  });
});

describe("成文接线与校验", () => {
  const W: TimingCandidateInput = { id: "W", topic: "wealth", sensitivity: "soften", sourceIds: [], years: null, targets: [{ char: "寅", kind: "branch", position: "day" }, { char: "辰", kind: "branch", position: "hour" }], eventPoints: ["合伙的钱容易起争执"] };
  const drafts = compose(A, ["wealth"], [W]).wealth!;
  const briefs = drafts.map(timingPointBrief);

  it("前提：甲盘财项有时间点", () => {
    expect(drafts.length).toBeGreaterThan(0);
  });

  it("提示词：有时间点才要求 timingPoints；不含模型、供应商名", () => {
    const on = buildTopicInstructions({ includeAdminOnly: false, includeMonthly: false, timingPoints: true });
    const off = buildTopicInstructions({ includeAdminOnly: false, includeMonthly: false });
    expect(on).toMatch(/timingPoints/);
    expect(off).not.toMatch(/timingPoints/);
    expect(on).not.toMatch(/adminOnly 的条目/);
    expect(buildTopicInstructions({ includeAdminOnly: true, includeMonthly: true, timingPoints: true })).toMatch(/adminOnly 的条目/);
    expect(on).not.toMatch(/gemini|glm|deepseek|openrouter|evolink|openai|anthropic|claude|gpt/i);
  });

  it("输入：时间点带要点与草稿，非管理员时站长专属点再兜一道剔除", () => {
    const summary = buildChartSummary(A.chart, A.years);
    const adminDraft: TimingPointDraft = { ...drafts[0]!, id: "tp-adm", sensitivity: "adminOnly", eventPoints: ["站长专属定性甲"] };
    const p = buildTopicPayload({ topic: "wealth", gender: "male", span: "year3", summary, years: A.years, hits: [], includeAdminOnly: false, timingPoints: [...drafts, adminDraft] });
    expect(p.timingPoints!.map((x) => x.id)).toEqual(drafts.map((d) => d.id));
    expect(JSON.stringify(p)).not.toContain("站长专属定性甲");
    const none = buildTopicPayload({ topic: "wealth", gender: "male", span: "year3", summary, years: A.years, hits: [], includeAdminOnly: false });
    expect("timingPoints" in none).toBe(false);
  });

  it("模型改写合格 → 采用；改年 / 改月日 / 文字里新增日期 / 新增条目 / 文风不过 → 丢弃改写、回退草稿", () => {
    const d = briefs[0]!;
    const good = { id: d.id, year: d.year, whenZh: d.whenZh, eventZh: "这段时间合伙的钱容易起争执，账目当面对清。", reasonZh: "流年流月一起碰到日支，钱的事被翻出来。" };
    expect(acceptTimingPointTexts(briefs, [good]).points[0]).toMatchObject({ eventZh: good.eventZh, reasonZh: good.reasonZh, whenZh: d.whenZh, datesZh: d.datesZh, likelihood: d.likelihood });
    const bad = [
      { ...good, year: d.year + 1 },
      { ...good, whenZh: "甲子年甲子月甲日" },
      { ...good, datesZh: ["1/1"] },
      { ...good, eventZh: "12月31日前后最要紧。" },
      { ...good, reasonZh: `${d.year + 2} 年也要留神。` },
      { ...good, reasonZh: "壬子月也可能。" },
      { ...good, eventZh: "综上所述，要小心！" },
      { ...good, eventZh: "大模型认为要小心。" },
    ];
    for (const b of bad) {
      const r = acceptTimingPointTexts(briefs, [b]);
      expect(r.points[0]).toEqual(toBaziTimingPoint(drafts[0]!));
      expect(r.rejected).toHaveLength(1);
    }
    const extra = acceptTimingPointTexts(briefs, [{ ...good, id: "tp-new" }]);
    expect(extra.points).toHaveLength(briefs.length);
    expect(extra.rejected[0]!.reasonZh).toMatch(/新增/);
    // 没写 timingPoints → 全用草稿
    expect(acceptTimingPointTexts(briefs, undefined).points).toEqual(drafts.map(toBaziTimingPoint));
  });

  it("acceptTopicOutput：结果带 timingPoints（时间字段照服务端），无时间点的项没有该字段", () => {
    const summary = buildChartSummary(A.chart, A.years);
    const payload = buildTopicPayload({ topic: "wealth", gender: "male", span: "year3", summary, years: A.years, hits: [], includeAdminOnly: false, timingPoints: drafts });
    const base = {
      verdictZh: "此项本时段未见明显信号", overviewZh: "此项本时段未见明显信号",
      years: A.spanYears.map((year) => ({ year, textZh: "此项本时段未见明显信号", hitIds: [] })),
      yearScores: A.spanYears.map((year) => ({ year, score: 60, level: "steady" })),
      warnings: [],
    };
    const s = acceptTopicOutput({ ...base, timingPoints: [{ id: drafts[0]!.id, year: 1999, whenZh: "x", eventZh: "e", reasonZh: "r" }] }, payload, "wealth", { span: "year3", includeMonthly: false });
    expect(s.timingPoints).toEqual(drafts.map(toBaziTimingPoint));
    const p0 = buildTopicPayload({ topic: "wealth", gender: "male", span: "year3", summary, years: A.years, hits: [], includeAdminOnly: false });
    const s0 = acceptTopicOutput({ ...base, timingPoints: [{ id: "x", year: 2027, whenZh: "x", eventZh: "e", reasonZh: "r" }] }, p0, "wealth", { span: "year3", includeMonthly: false });
    expect("timingPoints" in s0).toBe(false);
  });

  it("多线合看输入带各项时间点（重点卡提月日只能照抄）", () => {
    const cp = buildCrossPayload(A.spanYears, [{ topic: "wealth", overviewZh: "", years: [], warnings: [], timingPoints: drafts.map(toBaziTimingPoint) }]);
    expect(cp.topics[0]!.timingPoints!.map((t) => t.whenZh)).toEqual(drafts.map((d) => d.whenZh));
  });
});

// ─── 归栏（timing 主题按 eventTopic / 结构互证）、漏斗、口径 ─────────────
// 全部为虚构八字（甲盘、乙盘）与虚构规则 id（TM*、FX*）。

describe("归栏：规则主题为 timing 的应期命中", () => {
  it("规则层候选 topic 仍是 timing 时，按规则 eventTopic 归到勾选项；该项没勾则不出", () => {
    const hits = [hit({ ruleId: "TM1", topic: "timing", year: 2027, triggerChars: ["日支寅"] })];
    const tcs = [cand({ ruleId: "TM1", topic: "timing", year: 2027, eventZh: "合伙的钱起争执" })];
    const evOf = (id: string) => (id === "TM1" ? ("wealth" as const) : undefined);
    const d = emptyTimingDiagnostics();
    const got = timingCandidatesFromMatch(tcs, hits, { topics: ["wealth"], includeAdminOnly: false, eventTopicOf: evOf, diagnostics: d });
    expect(got.map((c) => [c.id, c.topic])).toEqual([["TM1", "wealth"]]);
    expect(d.routing).toMatchObject({ byEventTopic: 1, unroutable: 0 });
    const d2 = emptyTimingDiagnostics();
    expect(timingCandidatesFromMatch(tcs, hits, { topics: ["career"], includeAdminOnly: false, eventTopicOf: evOf, diagnostics: d2 })).toEqual([]);
    expect(d2.routing.notSelected).toBe(1);
    // 合成后真的落在财运栏
    const pts = compose(A, ["wealth"], got).wealth!;
    expect(pts.length).toBeGreaterThan(0);
    expect(pts.every((p) => p.topic === "wealth")).toBe(true);
  });

  it("旧路径（无 timingCandidates）：timing 主题的逐年应期命中同样按 eventTopic 归栏", () => {
    const hits = [hit({ ruleId: "TM2", topic: "timing", year: 2028, triggerChars: ["日支寅"] })];
    const got = timingCandidatesFromMatch(undefined, hits, { topics: ["health"], includeAdminOnly: false, eventTopicOf: () => "health" });
    expect(got.map((c) => [c.id, c.topic])).toEqual([["TM2", "health"]]);
  });

  it("eventTopic 缺失：按星动 / 宫动推出唯一事项才归栏，推不出就不出点并记进诊断", () => {
    // 在甲盘跨度外找一个推得出唯一的年、一个推不出的年（结果由引擎确定，测试只核对接线一致）
    const years = Array.from({ length: 30 }, (_, i) => 2027 + i);
    const inferred = years.map((y) => ({ y, r: inferEventTopic(A.chart, y, undefined) }));
    const uniq = inferred.find((x) => x.r.topic !== null)!;
    const amb = inferred.find((x) => x.r.topic === null)!;
    expect(uniq).toBeDefined();
    expect(amb).toBeDefined();
    // 推不出唯一时，星动 / 宫动要么没指到，要么指到不止一项
    const pointed = Array.from(new Set(amb.r.starTopics.concat(amb.r.palaceTopics)));
    expect(pointed.length === 0 || pointed.length > 1).toBe(true);

    const all: BaziTopic[] = ["relationship", "wealth", "career", "health", "elders", "children"];
    const hits = [hit({ ruleId: "FX1", topic: "timing", year: uniq.y, triggerChars: ["日支寅"] }), hit({ ruleId: "FX2", topic: "timing", year: amb.y, triggerChars: ["日支寅"] })];
    const tcs = [cand({ ruleId: "FX1", topic: "timing", year: uniq.y }), cand({ ruleId: "FX2", topic: "timing", year: amb.y })];
    const d = emptyTimingDiagnostics();
    const got = timingCandidatesFromMatch(tcs, hits, { topics: all, includeAdminOnly: false, chart: A.chart, diagnostics: d });
    expect(got.map((c) => [c.id, c.topic])).toEqual([["FX1", uniq.r.topic]]);
    expect(d.routing).toMatchObject({ byInference: 1, unroutable: 1 });
    expect(d.unroutableSamples).toEqual([{ ruleId: "FX2", ruleTopic: "timing", year: amb.y, starTopics: amb.r.starTopics, palaceTopics: amb.r.palaceTopics }]);
    // 没给排盘（无从互证）一律归不了，不硬凑
    const d2 = emptyTimingDiagnostics();
    expect(timingCandidatesFromMatch(tcs, hits, { topics: all, includeAdminOnly: false, diagnostics: d2 })).toEqual([]);
    expect(d2.routing.unroutable).toBe(2);
  });
});

describe("漏斗计数", () => {
  it("候选总数 → 归栏后 → 过滤后 → 合并后 → 输出，各步丢失与条数对得上", () => {
    const years = A.spanYears;
    const hits = [
      ...years.map((y) => hit({ ruleId: "W1", year: y, triggerChars: ["日支寅", "财星"] })),
      ...years.map((y) => hit({ ruleId: "W2", year: y, triggerChars: ["时支辰"] })),
      hit({ ruleId: "ADM", year: years[0]!, sensitivity: "adminOnly", triggerChars: ["日干丙"] }),
    ];
    const tcs = [
      ...years.map((y) => cand({ ruleId: "W1", year: y, eventZh: "进一笔钱" })),
      cand({ ruleId: "W1", year: years[0]!, monthNo: 5, eventZh: "进一笔钱" }), // 同候选同年另一月
      ...years.map((y) => cand({ ruleId: "W2", year: y, eventZh: "合伙的钱起争执" })),
      cand({ ruleId: "ADM", year: years[0]!, sensitivity: "adminOnly" }),
      cand({ ruleId: "CAR", topic: "career", year: years[0]! }), // 本单没勾
      cand({ ruleId: "TMX", topic: "timing", year: years[0]! }), // 无 eventTopic、无排盘 → 归不了
      cand({ ruleId: "W1", year: 2099, eventZh: "进一笔钱" }), // 跨度外
    ];
    const d = emptyTimingDiagnostics();
    const cs = timingCandidatesFromMatch(tcs, hits, { topics: ["wealth"], includeAdminOnly: false, diagnostics: d });
    const out = composeTimingPoints({ chart: A.chart, years: A.spanYears, topics: ["wealth"], candidates: cs, includeAdminOnly: false, maxPerTopic: 1, diagnostics: d });
    const f = d.funnel;
    expect(f.candidates).toBe(tcs.length);
    expect(f.routed).toBe(f.candidates - d.routing.notSelected - d.routing.unroutable);
    expect(d.routing).toMatchObject({ notSelected: 1, unroutable: 1 });
    expect(f.filtered).toBe(f.routed - d.dropped.adminOnly);
    expect(d.dropped.adminOnly).toBe(1);
    expect(d.dropped.outOfSpan).toBe(1);
    expect(d.dropped.triggerUnparsed).toBeGreaterThan(0); // 「财星」不是干支字
    expect(f.merged).toBe(f.yearPoints - d.dropped.mergedAway);
    expect(f.output).toBe(out.wealth!.length);
    expect(f.output).toBe(1);
    expect(d.dropped.truncated).toBe(f.merged - f.output);
  });
});

describe("措辞：可能事件应期，不出保证性 / 分级说法", () => {
  const guarantee = /一定|必然|必定|注定|肯定|精确|准确|绝对|较|最可能|比较/;

  it("softenTimingText：规则原文里的保证性 / 分级词换掉", () => {
    for (const t of ["必有破财", "一定进钱", "必然出事，较大", "最可能在此时应", "精确到日", "比较容易起争执", "注定有变动"]) {
      const s = softenTimingText(t);
      expect(s).not.toMatch(guarantee);
      expect(s).not.toBe("");
    }
  });

  it("函数原文：事件草稿用保守口径，事件 / 原因 / 要点都不含保证性或分级词", () => {
    const W: TimingCandidateInput = { id: "WG", topic: "wealth", sensitivity: "none", sourceIds: [], years: null, targets: [{ char: "寅", kind: "branch", position: "day" }, { char: "辰", kind: "branch", position: "hour" }], eventPoints: ["必有一笔进账，一定较大"] };
    const pts = compose(A, ["wealth"], [W]).wealth!;
    expect(pts.length).toBeGreaterThan(0);
    for (const p of pts) {
      expect(p.eventZh.startsWith("留意这段时间，可能")).toBe(true);
      for (const t of [p.eventZh, p.reasonZh, ...p.eventPoints, ...p.reasonPoints]) {
        expect(t).not.toMatch(guarantee);
        expect(t).not.toMatch(BAZI_TIMING_DISALLOWED_RE);
      }
      expect(() => assertCleanText("草稿", p.eventZh)).not.toThrow();
    }
  });

  it("无触发字、规则层只认定到年：只出年级点（不编月日），排在到月的点之后", () => {
    const yl: TimingCandidateInput = { id: "YL", topic: "wealth", sensitivity: "none", sourceIds: [], years: [{ year: 2028, likelihood: "possible", evidenceZh: ["流年比劫见财"] }], targets: [], eventPoints: ["破财"] };
    const [p] = compose(A, ["wealth"], [yl]).wealth!;
    expect(p!.monthNo).toBe(0);
    expect(p!.whenZh).toBe(`${A.years.find((y) => y.year === 2028)!.annual.ganzhi}年`);
    expect(p!.datesZh).toEqual([]);
    expect(p!.monthRangeZh).toBe("");
  });

  it("提示词：标题为「可能事件应期」，要求「可能在…前后 / 留意这段时间」口径，不让分级", () => {
    const on = buildTopicInstructions({ includeAdminOnly: false, includeMonthly: false, timingPoints: true });
    expect(BAZI_TIMING_POINTS_TITLE_ZH).toBe("可能事件应期");
    expect(on).toContain("可能事件应期");
    expect(on).toMatch(/可能在这段时间前后/);
    expect(on).toMatch(/留意这段时间/);
    expect(on).not.toMatch(/最可能应事|最可能碰到/);
  });

  it("校验：模型改写里出现「一定 / 必然 / 精确 / 较 / 最可能」→ 丢弃改写，回退函数原文", () => {
    const W: TimingCandidateInput = { id: "WV", topic: "wealth", sensitivity: "none", sourceIds: [], years: null, targets: [{ char: "寅", kind: "branch", position: "day" }], eventPoints: ["进一笔钱"] };
    const drafts = compose(A, ["wealth"], [W]).wealth!;
    const briefs = drafts.map(timingPointBrief);
    const d = briefs[0]!;
    const good = { id: d.id, year: d.year, whenZh: d.whenZh, eventZh: "可能在这段时间前后进一笔钱，记得留着。", reasonZh: "流月碰到日支，钱的事容易冒出来。" };
    expect(acceptTimingPointTexts(briefs, [good]).points[0]!.eventZh).toBe(good.eventZh);
    for (const w of ["一定", "必然", "精确", "较", "最可能", "肯定", "注定", "比较"]) {
      const r = acceptTimingPointTexts(briefs, [{ ...good, eventZh: `这段时间${w}会进钱。` }]);
      expect(r.points[0]).toEqual(toBaziTimingPoint(drafts[0]!));
      expect(r.rejected[0]!.reasonZh).toMatch(/不该有的说法/);
    }
    const r2 = acceptTimingPointTexts(briefs, [{ ...good, reasonZh: "这个月精确应事。" }]);
    expect(r2.points[0]).toEqual(toBaziTimingPoint(drafts[0]!));
  });
});

describe("起算月 notBefore：只出下单所在流月及之后的点", () => {
  it("timingMonthAt 以节为界：立冬后大雪前属亥月；立春前属上一干支年丑月", () => {
    expect(timingMonthAt(Date.parse("2026-12-03T04:00:00Z"))).toEqual({ year: 2026, monthNo: 10, date: { year: 2026, month: 12, day: 3 }, atMs: Date.parse("2026-12-03T04:00:00Z") });
    expect(timingMonthAt(Date.parse("2026-12-20T04:00:00Z"))).toEqual({ year: 2026, monthNo: 11, date: { year: 2026, month: 12, day: 20 }, atMs: Date.parse("2026-12-20T04:00:00Z") });
    expect(timingMonthAt(Date.parse("2027-01-10T04:00:00Z"))).toEqual({ year: 2026, monthNo: 12, date: { year: 2027, month: 1, day: 10 }, atMs: Date.parse("2027-01-10T04:00:00Z") });
    expect(timingMonthAt(Date.parse("2027-02-10T04:00:00Z"))).toEqual({ year: 2027, monthNo: 1, date: { year: 2027, month: 2, day: 10 }, atMs: Date.parse("2027-02-10T04:00:00Z") });
  });

  it("isBeforeTimingMonth：本月与起算年的年级点不算过去", () => {
    const nb = { year: 2026, monthNo: 7 };
    expect(isBeforeTimingMonth(nb, 2025, 12)).toBe(true);
    expect(isBeforeTimingMonth(nb, 2025, 0)).toBe(true);
    expect(isBeforeTimingMonth(nb, 2026, 6)).toBe(true);
    expect(isBeforeTimingMonth(nb, 2026, 7)).toBe(false);
    expect(isBeforeTimingMonth(nb, 2026, 0)).toBe(false);
    expect(isBeforeTimingMonth(nb, 2027, 1)).toBe(false);
    expect(isBeforeTimingMonth(undefined, 1900, 1)).toBe(false);
  });

  const L = prepareBaziChart({ requestId: "11111111-2222-4333-8444-555555555555", gender: "female", birth: { year: 1993, month: 9, day: 27, hour: 21, minute: 40 }, bornInMainlandChina: true, span: "luck10", topics: ["wealth"], startYear: 2026 }, NOW);
  const free: TimingCandidateInput = { id: "F", topic: "wealth", sensitivity: "none", sourceIds: [], years: null, targets: [{ char: "亥", kind: "branch", position: "day" }, { char: "辛", kind: "stem", position: "day" }], eventPoints: ["进一笔钱"] };

  it("缺省不传 notBefore 行为不变；传了则整步大运里早于起算月的点全不出", () => {
    expect(L.spanYears[0]!).toBeLessThan(2026);
    const base = composeTimingPoints({ chart: L.chart, years: L.spanYears, topics: ["wealth"], candidates: [free], includeAdminOnly: false, maxPerTopic: 99 });
    const ancient = composeTimingPoints({ chart: L.chart, years: L.spanYears, topics: ["wealth"], candidates: [free], includeAdminOnly: false, maxPerTopic: 99, notBefore: { year: 1900, monthNo: 1 } });
    expect(ancient).toEqual(base);
    expect(base.wealth!.some((p) => p.year < 2026 || (p.year === 2026 && p.monthNo > 0 && p.monthNo < 10))).toBe(true);
    const nb = timingMonthAt(NOW);
    const d = emptyTimingDiagnostics();
    const out = composeTimingPoints({ chart: L.chart, years: L.spanYears, topics: ["wealth"], candidates: [free], includeAdminOnly: false, maxPerTopic: 99, notBefore: nb, diagnostics: d });
    expect(out.wealth!.length).toBeGreaterThan(0);
    for (const p of out.wealth!) expect(isBeforeTimingMonth(nb, p.year, p.monthNo)).toBe(false);
  });

  it("规则层认定的过去年、起算年里已过的规则月都丢掉并计入 dropped.past", () => {
    const c: TimingCandidateInput = {
      id: "R", topic: "wealth", sensitivity: "none", sourceIds: [], targets: [], eventPoints: ["进一笔钱"],
      years: [
        { year: 2024, monthNo: 6, evidenceZh: ["岁运引动"] },
        { year: 2026, monthNo: 6, evidenceZh: ["岁运引动"] },
        { year: 2026, monthNo: 11, evidenceZh: ["岁运引动"] },
      ],
    };
    const d = emptyTimingDiagnostics();
    const out = composeTimingPoints({ chart: L.chart, years: L.spanYears, topics: ["wealth"], candidates: [c], includeAdminOnly: false, notBefore: { year: 2026, monthNo: 10 }, diagnostics: d, fallbackWhenNoCandidates: false });
    expect(out.wealth!.map((p) => [p.year, p.monthNo])).toEqual([[2026, 11]]);
    expect(d.dropped.past).toBe(2);
    expect(d.dropped.noEvidence).toBe(0);
  });

  it("引擎兜底同样受 notBefore 约束", () => {
    const topics = ["health", "children"] as const;
    const base = composeTimingPoints({ chart: L.chart, years: L.spanYears, topics, candidates: [], includeAdminOnly: false, maxPerTopic: 99 });
    const before = topics.flatMap((t) => base[t] ?? []);
    expect(before.some((p) => p.year < 2020)).toBe(true);
    const nb = { year: 2020, monthNo: 1 };
    const out = composeTimingPoints({ chart: L.chart, years: L.spanYears, topics, candidates: [], includeAdminOnly: false, maxPerTopic: 99, notBefore: nb });
    const all = topics.flatMap((t) => out[t] ?? []);
    expect(all.length).toBeGreaterThan(0);
    expect(all.length).toBeLessThan(before.length);
    for (const p of all) expect(isBeforeTimingMonth(nb, p.year, p.monthNo)).toBe(false);
  });
});
