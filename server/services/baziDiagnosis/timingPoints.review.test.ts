/**
 * 应期点合成：合并前审查找出的问题（已过日期、正反规则拼接与截断、兜底不看年龄、内部代码与括号、sourceIds 跨年、大运层落到日）。
 * 全部用虚构生日 / 虚构四柱，不是真人命例。
 */
import { describe, expect, it } from "vitest";

import { getDaysOfMonth } from "../../../shared/bazi";
import type { BaziTopic } from "../../../shared/baziDiagnosis";
import type { BaziRuleHit, BaziTimingCandidate } from "../../../shared/baziRules/types";
import { filterHitsForAudience, zhEvidenceText } from "./hits";
import { prepareBaziChart } from "./input";
import {
  TIMING_FALLBACK_AGE,
  TIMING_START_YEAR_MIN_DAYS,
  composeTimingPoints,
  emptyTimingDiagnostics,
  fallbackEventForAge,
  composeEventTexts,
  filterLuckEvidence,
  softenDeathZh,
  softenTimingText,
  timingCandidatesFromMatch,
  timingMonthAt,
  type TimingCandidateInput,
  type TimingCandidateYearInput,
} from "./timingPoints";

const NOW = Date.parse("2026-12-03T04:00:00Z");
const prep = (birth: { year: number; month: number; day: number; hour: number; minute: number }, gender: "male" | "female", span: "year3" | "luck10" = "luck10", startYear = 2026) =>
  prepareBaziChart({ requestId: "11111111-2222-4333-8444-555555555555", gender, birth, bornInMainlandChina: true, span, topics: ["wealth"], startYear }, NOW);

/** 虚构女命：癸酉 辛酉 辛亥 己亥；跨度一步大运，含 2026 */
const L = prep({ year: 1993, month: 9, day: 27, hour: 21, minute: 40 }, "female");
/** 同一虚构女命，跨度 2026–2028 */
const L3 = prep({ year: 1993, month: 9, day: 27, hour: 21, minute: 40 }, "female", "year3", 2026);
/** 虚构男命：戊辰 乙卯 丙寅 壬辰；跨度 2027–2029 */
const A = prep({ year: 1988, month: 3, day: 12, hour: 8, minute: 20 }, "male", "year3", 2027);

const NO_GUARANTEE = /一定|必|较|最可能|肯定|注定/;
const ASCII = /[A-Za-z]/;
const iso = (d: { year: number; month: number; day: number }) => `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`;

// ─── 1. 不出已经过去的日期 ───────────────────────────────

describe("起算日：应期日期不早于下单当天（北京日期）", () => {
  const nb = timingMonthAt(NOW);

  it("timingMonthAt 带下单当天的北京日期（UTC 晚上已是北京次日）", () => {
    expect(nb.date).toEqual({ year: 2026, month: 12, day: 3 });
    const late = timingMonthAt(Date.parse("2026-12-02T20:00:00Z"));
    expect(late.date).toEqual({ year: 2026, month: 12, day: 3 });
  });

  it("引擎取日：起算月里早于下单日的日子不出；起算月的起止从下单日算", () => {
    // 时干己：亥月里的己日（11/11、11/21、12/1）在 12/3 下单时都已过去
    const c: TimingCandidateInput = { id: "F", topic: "wealth", sensitivity: "none", sourceIds: [], years: null, targets: [{ char: "己", kind: "stem", position: "hour" }], eventPoints: ["进一笔钱"] };
    const out = composeTimingPoints({ chart: L.chart, years: L.spanYears, topics: ["wealth"], candidates: [c], includeAdminOnly: false, maxPerTopic: 99, notBefore: nb });
    const pts = out.wealth!;
    expect(pts.length).toBeGreaterThan(0);
    for (const p of pts) {
      for (const d of p.gregorian!.dates) expect(d >= "2026-12-03").toBe(true);
      if (p.year === nb.year && p.monthNo === nb.monthNo) expect(p.gregorian!.monthStart! >= "2026-12-03").toBe(true);
    }
  });

  it("规则层给的起算月日期：已过的剔掉，留下当天及以后；全过了就只到月、不出日期", () => {
    const days = getDaysOfMonth(L.chart, 2026, 10);
    const label = (md: string) => days.find((d) => d.label === md)!;
    expect(label("11/14").stem).toBe("壬");
    expect(label("12/4").stem).toBe("壬");
    const some: TimingCandidateYearInput = { year: 2026, monthNo: 10, dayWhenZh: "己亥月壬日", datesZh: ["11/14", "11/24", "12/4"], evidenceZh: ["岁运引动"] };
    const allPast: TimingCandidateYearInput = { year: 2026, monthNo: 10, dayWhenZh: "己亥月己日", datesZh: ["11/11", "11/21", "12/1"], evidenceZh: ["岁运引动"] };
    const run = (y: TimingCandidateYearInput) =>
      composeTimingPoints({ chart: L.chart, years: L.spanYears, topics: ["wealth"], candidates: [{ id: "R", topic: "wealth", sensitivity: "none", sourceIds: [], years: [y], targets: [], eventPoints: ["进一笔钱"] }], includeAdminOnly: false, notBefore: nb, fallbackWhenNoCandidates: false }).wealth!;
    const [a] = run(some);
    expect(a!.datesZh).toEqual(["12/4"]);
    expect(a!.whenZh).toBe("丙午年己亥月壬日");
    const [b] = run(allPast);
    expect(b!.datesZh).toEqual([]);
    expect(b!.whenZh).toBe("丙午年己亥月");
    expect(b!.monthRangeZh.startsWith("12/3–")).toBe(true);
  });

  it(`起算年的年级点：剩下不足 ${TIMING_START_YEAR_MIN_DAYS} 天不出；够的话起止写成下单日到立春前`, () => {
    const c: TimingCandidateInput = { id: "Y", topic: "wealth", sensitivity: "none", sourceIds: [], years: [{ year: 2026, evidenceZh: ["流年比劫见财"] }, { year: 2027, evidenceZh: ["流年比劫见财"] }], targets: [], eventPoints: ["钱上有进出"] };
    const d = emptyTimingDiagnostics();
    const late = composeTimingPoints({ chart: L3.chart, years: L3.spanYears, topics: ["wealth"], candidates: [c], includeAdminOnly: false, notBefore: nb, diagnostics: d, fallbackWhenNoCandidates: false }).wealth!;
    expect(late.map((p) => p.year)).toEqual([2027]);
    expect(late[0]!.monthRangeZh).toBe("");
    expect(d.dropped.past).toBe(1);
    const early = timingMonthAt(Date.parse("2026-06-10T04:00:00Z"));
    const mid = composeTimingPoints({ chart: L3.chart, years: L3.spanYears, topics: ["wealth"], candidates: [c], includeAdminOnly: false, notBefore: early, fallbackWhenNoCandidates: false }).wealth!;
    const p26 = mid.find((p) => p.year === 2026)!;
    const chou = getDaysOfMonth(L3.chart, 2026, 12);
    const last = chou[chou.length - 1]!.date;
    expect(p26.monthNo).toBe(0);
    expect(p26.monthRangeZh).toBe(`2026/6/10–${last.year}/${last.month}/${last.day}`);
    expect(p26.reasonPoints.some((r) => r.indexOf("立春") >= 0)).toBe(true);
  });

  it("引擎兜底同样不出已过的日期", () => {
    const topics: BaziTopic[] = ["relationship", "wealth", "career", "health", "elders", "children"];
    const out = composeTimingPoints({ chart: L.chart, years: L.spanYears, topics, candidates: [], includeAdminOnly: false, maxPerTopic: 99, notBefore: nb });
    for (const t of topics) for (const p of out[t] ?? []) for (const d of p.gregorian!.dates) expect(d >= "2026-12-03").toBe(true);
  });
});

// ─── 2. 同一时间点里正反规则的取舍 ─────────────────────────

const ruleCand = (id: string, topic: BaziTopic, event: string, over: Partial<TimingCandidateYearInput> = {}): TimingCandidateInput => ({
  id, topic, sensitivity: "none", sourceIds: [], targets: [], eventPoints: [event],
  years: [{ year: 2028, monthNo: 5, likelihood: "possible", layers: [], evidenceZh: ["岁运引动"], ...over }],
});

describe("同一时间点：限制 / 否定类不被截掉，正反不并列", () => {
  it("财运：「不因此破财」否定了「破财」→ 被否定的不进事件，不出「破财…不因此破财」", () => {
    const cands = [
      ruleCand("W1", "wealth", "同辈争财：破财", { layers: ["stir"] }),
      ruleCand("W2", "wealth", "钱财进出大（进账 / 破财 / 纠纷）"),
      ruleCand("W3", "wealth", "财来：收入涨", { likelihood: "most", layers: ["stir", "tomb"] }),
      ruleCand("W4", "wealth", "正财露头，能拿到钱", { layers: ["stir", "tomb"] }),
      ruleCand("W5", "wealth", "有同辈帮衬：不会因此破财"),
    ];
    const [p, ...rest] = composeTimingPoints({ chart: A.chart, years: A.spanYears, topics: ["wealth"], candidates: cands, includeAdminOnly: false, fallbackWhenNoCandidates: false }).wealth!;
    expect(rest).toEqual([]);
    expect(p!.eventPoints.length).toBeLessThanOrEqual(3);
    expect(p!.eventZh).toMatch(/不至于因此破财/);
    for (const e of p!.eventPoints) if (/破财/.test(e)) expect(e).toMatch(/不至于因此破财/);
    expect(p!.eventZh.replace(/[^破]/g, "").length).toBeLessThanOrEqual(2);
    expect(p!.eventZh).not.toMatch(NO_GUARANTEE);
  });

  it("感情：「卡住、成不了」排在最后、分值最低也保留，且和婚恋正面写在一起；伴侣身体 / 分离归「已有伴侣的」", () => {
    const cands = [
      ruleCand("R1", "relationship", "姻缘到了，有机会成婚", { likelihood: "most", layers: ["stir", "tomb"] }),
      ruleCand("R2", "relationship", "这时候适合办婚事", { layers: ["stir", "tomb"] }),
      ruleCand("R3", "relationship", "感情可能走到一起", { layers: ["stir"] }),
      ruleCand("R4", "relationship", "运势压着姻缘，谈婚事容易卡住（成不了）"),
      ruleCand("R5", "relationship", "另一半身体容易出状况，或两人聚少离多、分离"),
    ];
    const [p] = composeTimingPoints({ chart: A.chart, years: A.spanYears, topics: ["relationship"], candidates: cands, includeAdminOnly: false, fallbackWhenNoCandidates: false }).relationship!;
    expect(p!.eventPoints.length).toBeLessThanOrEqual(3);
    expect(p!.eventPoints.some((e) => e.startsWith("单身的"))).toBe(true);
    expect(p!.eventPoints.some((e) => e.startsWith("已有伴侣的"))).toBe(true);
    expect(p!.eventZh).toMatch(/单身的，[^；]*成婚[^；]*不过[^；]*卡住/);
    expect(p!.eventZh).toMatch(/已有伴侣的，[^；]*身体/);
    expect(p!.eventZh).not.toMatch(NO_GUARANTEE);
  });

  it("感情只有婚恋正面的一条：也按单身 / 已有伴侣分说，不对已婚的人说「婚事定下来」", () => {
    const [p] = composeTimingPoints({ chart: A.chart, years: A.spanYears, topics: ["relationship"], candidates: [ruleCand("R", "relationship", "婚事可能敲定")], includeAdminOnly: false, fallbackWhenNoCandidates: false }).relationship!;
    expect(p!.eventZh).toMatch(/单身的，[^；]*婚事/);
    expect(p!.eventZh).toMatch(/已有伴侣的，/);
    expect(p!.eventZh).not.toMatch(/已有伴侣的，[^；]*婚事/);
  });

  it("截断按确定程度排，不按插入顺序；有限制类时至少留一条", () => {
    const cands = [
      ruleCand("P1", "wealth", "有进账的机会", { likelihood: "most", layers: ["stir", "tomb"] }),
      ruleCand("P2", "wealth", "生意上有起色", { layers: ["stir", "tomb"] }),
      ruleCand("P3", "wealth", "合伙能赚到钱", { layers: ["stir"] }),
      ruleCand("P4", "wealth", "有一笔外快", { layers: ["stir"] }),
      ruleCand("N1", "wealth", "谈好的生意容易卡住、谈不成"),
    ];
    const [p] = composeTimingPoints({ chart: A.chart, years: A.spanYears, topics: ["wealth"], candidates: cands, includeAdminOnly: false, fallbackWhenNoCandidates: false }).wealth!;
    expect(p!.eventPoints.length).toBe(3);
    expect(p!.eventPoints.some((e) => /卡住/.test(e))).toBe(true);
    expect(p!.eventPoints.some((e) => /有进账的机会/.test(e))).toBe(true);
    expect(p!.eventZh).toMatch(/不过/);
  });

  it("大运层的否定句（只出一个阶段点）同样管住同年别的点：不单说「破财」", () => {
    const neg: TimingCandidateInput = { id: "LN", topic: "wealth", sensitivity: "none", sourceIds: [], targets: [], stage: true, eventPoints: ["有同辈帮衬：不会因此破财"], years: [{ year: 2027, evidenceZh: ["岁运引动"] }, { year: 2028, layers: ["stir"], evidenceZh: ["岁运引动"] }] };
    const out = composeTimingPoints({ chart: A.chart, years: A.spanYears, topics: ["wealth"], candidates: [ruleCand("W1", "wealth", "同辈争财：破财", { layers: ["stir", "tomb"] }), neg], includeAdminOnly: false, fallbackWhenNoCandidates: false }).wealth!;
    const m = out.find((p) => p.monthNo === 5)!;
    expect(m.eventZh).toMatch(/虽有破财的苗头，不至于因此破财/);
    expect(m.droppedEventPoints).toEqual(["同辈争财：破财"]);
    expect(out.filter((p) => p.monthNo === 0).length).toBe(1);
  });

  it("财运进出同在：写成有进有出，不把破财与进账用「；」硬并列", () => {
    const cands = [
      ruleCand("G1", "wealth", "有进钱或加薪的机会", { layers: ["stir"] }),
      ruleCand("G2", "wealth", "根基被冲：破财、受困"),
    ];
    const [p] = composeTimingPoints({ chart: A.chart, years: A.spanYears, topics: ["wealth"], candidates: cands, includeAdminOnly: false, fallbackWhenNoCandidates: false }).wealth!;
    expect(p!.eventZh).toMatch(/有进钱或加薪的机会[^。]*也要留意破财/);
    expect(p!.reasonPoints).toContain("根基被冲");
  });
});

// ─── 3. 引擎兜底按年龄把关 ───────────────────────────────

describe("引擎兜底的应期点看年龄", () => {
  const topics: BaziTopic[] = ["relationship", "career", "elders", "children", "health"];
  const all = (birthYear: number, p: ReturnType<typeof prep>) => {
    const out = composeTimingPoints({ chart: p.chart, years: p.spanYears, topics, candidates: [], includeAdminOnly: false, maxPerTopic: 99 });
    return topics.flatMap((t) => (out[t] ?? []).map((x) => ({ t, age: x.year - birthYear, x })));
  };
  /** 虚构少年盘（跨度约 6–15 岁）与虚构老年盘（约 70–79 岁）、老年女命（子女项约 71–80 岁） */
  const young = all(2014, prep({ year: 2014, month: 6, day: 18, hour: 9, minute: 0 }, "male"));
  const old = all(1950, prep({ year: 1950, month: 10, day: 11, hour: 9, minute: 0 }, "male"));
  const oldF = all(1947, prep({ year: 1947, month: 4, day: 2, hour: 9, minute: 0 }, "female"));
  const pts = young.concat(old, oldF);

  it("阈值集中成常量", () => {
    expect(TIMING_FALLBACK_AGE.relationship).toEqual({ min: 18, marriageMin: 20, max: 70 });
    expect(TIMING_FALLBACK_AGE.career).toEqual({ min: 18, max: 65 });
    expect(TIMING_FALLBACK_AGE.children).toEqual({ birthMin: 20, birthMax: 50 });
    expect(TIMING_FALLBACK_AGE.elders).toEqual({ selfMax: 74 });
  });

  it("感情：18 岁前不出；婚姻类 20 岁前不出；70 岁以后只说伴侣身体与相处", () => {
    for (const { t, age, x } of pts) {
      if (t !== "relationship") continue;
      expect(age).toBeGreaterThanOrEqual(18);
      if (age < 20) expect(x.eventZh).not.toMatch(/婚/);
      if (age > 70) expect(x.eventZh).toMatch(/伴侣/);
      if (age > 70) expect(x.eventZh).not.toMatch(/新的|转折|婚姻/);
    }
    expect(young.filter((p) => p.t === "relationship")).toEqual([]);
  });

  it("事业：只在 18–65 岁出", () => {
    for (const { t, age } of pts) {
      if (t !== "career") continue;
      expect(age).toBeGreaterThanOrEqual(18);
      expect(age).toBeLessThanOrEqual(65);
    }
    expect(old.some((p) => p.t === "career")).toBe(false);
  });

  it("子女：只在 20–50 岁出；长辈：命主 75 岁起不出；健康不限年龄", () => {
    for (const { t, age } of pts) {
      if (t === "children") { expect(age).toBeGreaterThanOrEqual(20); expect(age).toBeLessThanOrEqual(50); }
      if (t === "elders") expect(age).toBeLessThan(75);
    }
    expect(oldF.some((p) => p.t === "children")).toBe(false);
    expect(old.some((p) => p.t === "health" && p.age > 75)).toBe(true);
  });

  it("年龄边界逐个核对（年龄 = 干支年 − 出生公历年）", () => {
    const at = (t: BaziTopic, age: number) => fallbackEventForAge(t, "palace", "原文案", age);
    expect(at("relationship", 17)).toBeNull();
    expect(at("relationship", 18)).not.toMatch(/婚/);
    expect(at("relationship", 19)).not.toMatch(/婚/);
    expect(at("relationship", 20)).toMatch(/婚/);
    expect(at("relationship", 71)).toMatch(/^已有伴侣的，留意伴侣的身体/);
    expect(at("career", 17)).toBeNull();
    expect(at("career", 18)).toBe("原文案");
    expect(at("career", 65)).toBe("原文案");
    expect(at("career", 66)).toBeNull();
    expect(at("children", 19)).toBeNull();
    expect(at("children", 20)).toBe("原文案");
    expect(at("children", 50)).toBe("原文案");
    expect(at("children", 51)).toBeNull();
    expect(at("elders", 74)).toBe("原文案");
    expect(at("elders", 75)).toBeNull();
    expect(at("health", 90)).toBe("原文案");
  });

  it("感情兜底分「单身的…；已有伴侣的…」两句（70 岁前）", () => {
    for (const k of ["palace", "star", "stemCombine", "stemClash", "tombGain", "tombLoss", "shift"] as const) {
      for (const age of [18, 35, null]) expect(fallbackEventForAge("relationship", k, "原文案", age)).toMatch(/^单身的，[^；]+；已有伴侣的，[^；]+$/);
    }
    const p = prep({ year: 1990, month: 5, day: 15, hour: 10, minute: 30 }, "male", "luck10", 2027);
    const out = composeTimingPoints({ chart: p.chart, years: p.spanYears, topics: ["relationship"], candidates: [], includeAdminOnly: false, maxPerTopic: 99 });
    expect(out.relationship!.length).toBeGreaterThan(0);
    for (const x of out.relationship!) expect(x.eventZh).toMatch(/单身的，.+；已有伴侣的，/);
  });
});

// ─── 顺带：内部代码、括号、sourceIds、大运层落日 ─────────────

const hit = (over: Partial<BaziRuleHit>): BaziRuleHit => ({
  ruleId: "R", topic: "wealth", lineage: "main", sensitivity: "none", scope: "annual", year: 2027,
  conclusionZh: "进一笔钱", ruleZh: "（不进时间点）", evidenceZh: ["财星透出"], grade: "timing", ...over,
});
const tc = (over: Partial<BaziTimingCandidate>): BaziTimingCandidate => ({
  ruleId: "R", topic: "wealth", year: 2027, yearGanzhi: "丁未", likelihood: "possible", layers: ["stir"], evidenceZh: ["岁运引动"], sensitivity: "none", ...over,
});

describe("依据文字与存档", () => {
  it("zhEvidenceText：层名、关系、墓库状态、反证 JSON 换成中文，排序记账整条去掉", () => {
    const cases = [
      "月支戌（库）（natal层）：开，由日午emerged；藏戊（偏财）辛（正官）丁（伤官）",
      "时支未（库）（annual层）：开，由年甲emerged、流年丑sixClash；藏己（正印）",
      "流年支戌库：idle → opened",
      "流年己亥解除月支申（combined → sixClash）",
      "流月戊午对年支午（正财）到位（sameChar）",
      "大运柱丁卯 与 月柱壬戌：天干stemCombine、地支sixCombine",
      "不存在：tenGodActs({\"from\":[\"财\"],\"to\":[\"官杀\"],\"act\":\"生\"})",
    ];
    for (const c of cases) {
      const z = zhEvidenceText(c);
      expect(z).not.toMatch(ASCII);
      expect(z.length).toBeGreaterThan(3);
    }
    expect(zhEvidenceText("流年支戌库：idle → opened")).toBe("流年支戌库：由无事变为开");
    expect(zhEvidenceText("流年己亥解除月支申（combined → sixClash）")).toBe("流年己亥解除月支申（原先被合住，遇六冲解开）");
    expect(zhEvidenceText("月支戌（库）（natal层）：开，由日午emerged")).toBe("月支戌（库）（原局）：开，由日午从库中出");
    expect(zhEvidenceText("超出每主题「最可能」年份上限（3），降为 possible")).toBe("");
    const f = filterHitsForAudience([hit({ evidenceZh: ["流年支戌库：idle → opened", "财星透出"] })], false);
    expect(f.hits[0]!.evidenceZh).toEqual(["流年支戌库：由无事变为开", "财星透出"]);
  });

  it("应期点的原因：没有英文代码，括号不套括号", () => {
    const c: TimingCandidateInput = {
      id: "E", topic: "wealth", sensitivity: "none", sourceIds: [], targets: [], eventPoints: ["进一笔钱"],
      years: [{ year: 2028, monthNo: 5, evidenceZh: ["这一年在交运前后（交运前一年，下一步运将到（2030 年交入戊子运））", "流年支戌库：idle → opened"] }],
    };
    const [p] = composeTimingPoints({ chart: A.chart, years: A.spanYears, topics: ["wealth"], candidates: [c], includeAdminOnly: false, fallbackWhenNoCandidates: false }).wealth!;
    for (const r of [p!.reasonZh, ...p!.reasonPoints]) {
      expect(r).not.toMatch(ASCII);
      expect(r).not.toMatch(/（[^）]*（/);
    }
    expect(p!.reasonZh).toMatch(/2030 年交入戊子运/);
  });

  it("候选的依据进合成前就换成中文", () => {
    const out = timingCandidatesFromMatch([tc({ evidenceZh: ["流年支戌库：idle → opened"] })], [hit({})], { topics: ["wealth"], includeAdminOnly: false });
    expect(out[0]!.years![0]!.evidenceZh).toEqual(["流年支戌库：由无事变为开"]);
  });

  it("sourceIds 只放本年的命中", () => {
    const hits = [hit({ year: 2027 }), hit({ year: 2028 })];
    const cands = timingCandidatesFromMatch([tc({ year: 2027, monthNo: 4 }), tc({ year: 2028, monthNo: 4 })], hits, { topics: ["wealth"], includeAdminOnly: false });
    expect(cands[0]!.sourceIds).toEqual(["R@2027", "R@2028"]);
    const out = composeTimingPoints({ chart: A.chart, years: A.spanYears, topics: ["wealth"], candidates: cands, includeAdminOnly: false, fallbackWhenNoCandidates: false }).wealth!;
    expect(out.length).toBe(2);
    for (const p of out) expect(p.sourceIds).toEqual([`R@${p.year}`]);
  });

  it("大运层规则：只出年级（阶段）点，不落到某月某日；同一条规则只出一个点", () => {
    const hits = [hit({ ruleId: "LK", scope: "luck", year: 2027, topic: "relationship" }), hit({ ruleId: "LK", scope: "luck", year: 2028, topic: "relationship" })];
    const cands = timingCandidatesFromMatch(
      [tc({ ruleId: "LK", topic: "relationship", year: 2027, monthNo: 4, dayWhenZh: "甲辰月庚日" }), tc({ ruleId: "LK", topic: "relationship", year: 2028, monthNo: 6, layers: ["stir", "tomb"] })],
      hits, { topics: ["relationship"], includeAdminOnly: false },
    );
    expect(cands[0]!.stage).toBe(true);
    cands[0]!.eventPoints = ["这几年人缘旺，适合谈婚事"];
    const out = composeTimingPoints({ chart: A.chart, years: A.spanYears, topics: ["relationship"], candidates: cands, includeAdminOnly: false, fallbackWhenNoCandidates: false }).relationship!;
    expect(out.length).toBe(1);
    expect(out[0]!.monthNo).toBe(0);
    expect(out[0]!.datesZh).toEqual([]);
    expect(out[0]!.whenZh).toMatch(/^..年$/);
  });
});

// ─── 对照取法总则：「到了就应」不写、死亡类只写到身体安全 ─────────

describe("措辞：星到 / 财到不等于应事；死亡类只写到「身体或安全上要格外留意」", () => {
  it("兜底文案：库开、天干合到不说「有一笔钱进来」「有成果」「有喜事」「有新的进展」", () => {
    for (const t of ["relationship", "wealth", "career", "children"] as const) {
      for (const k of ["tombGain", "stemCombine"] as const) {
        const z = fallbackEventForAge(t, k, "原文案", 35)!;
        expect(z).not.toMatch(/一笔钱进来|有成果|喜事|新的进展/);
      }
    }
    expect(fallbackEventForAge("wealth", "tombGain", "可能有一笔钱进来", 35)).toMatch(/动静/);
    expect(fallbackEventForAge("children", "stemCombine", "子女方面可能有喜事", 30)).toBe("子女方面的事可能有动静");
  });

  it("规则事件里的死亡类说法改成「身体或安全上要格外留意」；「死账」这类不动", () => {
    expect(softenDeathZh("家中长辈病重、去世")).toBe("家中长辈病重，身体或安全上要格外留意");
    expect(softenDeathZh("钱借出去成了死账")).toBe("钱借出去成了死账");
    const [p] = composeTimingPoints({ chart: A.chart, years: A.spanYears, topics: ["elders"], candidates: [ruleCand("D1", "elders", "长辈病重或过世")], includeAdminOnly: false, fallbackWhenNoCandidates: false }).elders!;
    expect(p!.eventZh).toMatch(/身体或安全上要格外留意/);
    expect(p!.eventZh).not.toMatch(/过世|去世/);
  });
});

// ─── 二审补漏 ────────────────────────────────────────────

describe("二审：否定条件、禁词、死亡类、英文代码、分运", () => {
  it("否定说法不被换反：「不一定」「未必」不变成「不可能」「未容易」；单独的「必」也不出", () => {
    expect(softenTimingText("不一定能成")).toBe("不见得能成");
    expect(softenTimingText("未必有财")).toBe("不见得有财");
    expect(softenTimingText("不必担心")).toBe("不用担心");
    expect(softenTimingText("必离")).toBe("容易离");
    for (const t of ["不一定能成", "未必有财", "必离", "必须小心", "一定结婚"]) expect(softenTimingText(t)).not.toMatch(NO_GUARANTEE);
  });

  it("死亡类：丧偶、死亡之忧也只写到身体安全", () => {
    expect(softenDeathZh("丧偶")).toBe("身体或安全上要格外留意");
    expect(softenDeathZh("有死亡之忧")).toBe("身体或安全上要格外留意");
    expect(softenDeathZh("父亲身故")).toBe("父亲，身体或安全上要格外留意");
  });

  it("截断只剩一条时，限制类不被「要留意」挤掉", () => {
    const mk = (text: string, cls: "limit" | "caution" | "positive", r: number) => ({ text, cause: "", cls, rank: [r], order: r });
    const r = composeEventTexts("wealth", [mk("进财", "positive", 9), mk("破财", "caution", 8), mk("谈不成", "limit", 1)], 1);
    expect(r.eventPoints).toEqual(["谈不成"]);
  });

  it("规则事件文字里的英文代码换掉", () => {
    const c: TimingCandidateInput = { id: "E", topic: "wealth", sensitivity: "none", sourceIds: [], targets: [], eventPoints: ["tombOpen 之后进账"], years: [{ year: 2028, likelihood: "possible", evidenceZh: ["流年财星透出"] }] };
    const [p] = composeTimingPoints({ chart: A.chart, years: A.spanYears, topics: ["wealth"], candidates: [c], includeAdminOnly: false, fallbackWhenNoCandidates: false }).wealth!;
    for (const t of [p!.eventZh, p!.reasonZh, ...p!.eventPoints, ...p!.reasonPoints]) expect(t).not.toMatch(ASCII);
  });

  it("理由不引不当令那一半的运字，也不引运岁之间的关系", () => {
    const lines = ["大运庚戌：前五年运干当令", "运支戌冲月支辰", "大运戌与流年辰相冲", "大运庚合流年乙", "大运庚生日干壬", "流年财星透出"];
    expect(filterLuckEvidence(lines, "庚戌", "stem")).toEqual(["大运庚戌：前五年运干当令", "大运庚生日干壬", "流年财星透出"]);
    expect(filterLuckEvidence(lines, "庚戌", "branch")).toEqual(["大运庚戌：前五年运干当令", "运支戌冲月支辰", "流年财星透出"]);
    const y: TimingCandidateYearInput = { year: 2028, likelihood: "possible", evidenceZh: ["运支戌冲月支辰", "大运戌与流年辰相冲"], luckGanzhi: "庚戌", luckHalf: "stem" };
    const c: TimingCandidateInput = { id: "LH", topic: "wealth", sensitivity: "none", sourceIds: [], targets: [], eventPoints: ["进一笔钱"], years: [y] };
    const out = composeTimingPoints({ chart: A.chart, years: A.spanYears, topics: ["wealth"], candidates: [c], includeAdminOnly: false, fallbackWhenNoCandidates: false });
    for (const p of out.wealth ?? []) expect(p.reasonZh).not.toMatch(/戌冲月支|大运戌与流年/);
    const viaMatch = timingCandidatesFromMatch([tc({ year: 2028, luckGanzhi: "庚戌", luckHalf: "stem" })], [hit({ year: 2028 })], { topics: ["wealth"], includeAdminOnly: false });
    expect(viaMatch[0]!.years![0]).toMatchObject({ luckGanzhi: "庚戌", luckHalf: "stem" });
  });
});
