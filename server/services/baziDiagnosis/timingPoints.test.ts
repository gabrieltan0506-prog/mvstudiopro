import { describe, expect, it } from "vitest";

import { findTriggerDays, getDaysOfMonth } from "../../../shared/bazi";
import type { BaziDiagnosisInput, BaziTopic } from "../../../shared/baziDiagnosis";
import type { BaziRuleHit, BaziTimingCandidate } from "../../../shared/baziRules/types";
import { prepareBaziChart } from "./input";
import { buildTopicInstructions, buildTopicPayload, timingPointBrief } from "./prompts";
import { buildCrossPayload } from "./frame";
import { buildChartSummary } from "./input";
import {
  BAZI_TIMING_POINTS_MAX,
  composeTimingPoints,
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

  it("规则层还没有 timingCandidates：只取 grade = timing 且带触发字的命中；线索与无分级命中不出", () => {
    const hits = [
      hit({ ruleId: "T", year: 2028, triggerChars: ["日支寅"], month: { monthNo: 3, ganzhi: "丙辰", rangeZh: "4/4–5/4" } }),
      hit({ ruleId: "C", year: 2028, grade: "clue", triggerChars: ["日支寅"] }),
      hit({ ruleId: "N", year: 2028, grade: undefined, triggerChars: ["日支寅"] }),
      hit({ ruleId: "X", year: 2028 }),
      hit({ ruleId: "EDU", topic: "education", year: 2028, triggerChars: ["时支辰"] }),
    ];
    const got = timingCandidatesFromMatch(undefined, hits, { topics: ["wealth", "children"], includeAdminOnly: false });
    expect(got.map((c) => [c.id, c.topic])).toEqual([["T", "wealth"], ["EDU", "children"]]);
    expect(got[0]!.years).toEqual([{ year: 2028, likelihood: "possible", monthNo: 3, monthGanzhi: "丙辰", monthRangeZh: "4/4–5/4", evidenceZh: ["财星透出"] }]);
  });
});

describe("composeTimingPoints", () => {
  const W: TimingCandidateInput = { id: "W1", topic: "wealth", sensitivity: "none", sourceIds: ["W1@2027"], years: null, targets: [{ char: "寅", kind: "branch", position: "day" }, { char: "辰", kind: "branch", position: "hour" }], eventPoints: ["进一笔稳定的钱"] };
  const W2: TimingCandidateInput = { id: "W2", topic: "wealth", sensitivity: "soften", sourceIds: ["W2@2028"], years: [{ year: 2028, likelihood: "most" }], targets: [{ char: "丙", kind: "stem", position: "day" }], eventPoints: ["合伙的钱容易起争执"] };

  it("甲盘：每项最多三条、第一名为 most、按时间先后输出、年月日都能由引擎复核", () => {
    const out = compose(A, ["wealth"], [W, W2]);
    const pts = out.wealth!;
    expect(pts.length).toBeGreaterThan(0);
    expect(pts.length).toBeLessThanOrEqual(BAZI_TIMING_POINTS_MAX);
    expect(pts.filter((p) => p.likelihood === "most")).toHaveLength(1);
    const top = pts.slice().sort((a, b) => b.score - a.score)[0]!;
    expect(top.likelihood).toBe("most");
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
