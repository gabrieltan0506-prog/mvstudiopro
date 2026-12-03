import { describe, expect, it } from "vitest";

import { getDaysOfMonth, getTimingContext } from "../../../shared/bazi";
import type { BaziDiagnosisInput, BaziTopic } from "../../../shared/baziDiagnosis";
import { BAZI_TIMING_DISALLOWED_RE } from "./constants";
import { prepareBaziChart } from "./input";
import {
  composeTimingPoints,
  emptyTimingDiagnostics,
  gregorianDatesZh,
  timingCluesFromHits,
  toBaziTimingPoint,
  type TimingCandidateInput,
} from "./timingPoints";
import {
  TIMING_FALLBACK_RULES,
  TIMING_SIGNAL_EVENT_ZH,
  TIMING_SIGNAL_WEIGHTS,
  createSignalSet,
  signalEventZh,
  type TopicSignal,
} from "./timingSignalSet";

// 虚构八字（测试用，非真人命例）
const NOW = Date.parse("2026-12-03T04:00:00Z");
const prep = (birth: BaziDiagnosisInput["birth"], gender: "male" | "female", span: BaziDiagnosisInput["span"] = "luck10") =>
  prepareBaziChart({ requestId: "11111111-2222-4333-8444-555555555555", gender, birth, bornInMainlandChina: true, span, topics: ["wealth"], startYear: 2027 }, NOW);
/** 甲盘：戊辰 乙卯 丙寅 壬辰（男） */
const A = prep({ year: 1988, month: 3, day: 12, hour: 8, minute: 20 }, "male");
/** 乙盘：癸酉 辛酉 辛亥 己亥（女） */
const B = prep({ year: 1993, month: 9, day: 27, hour: 21, minute: 40 }, "female");
/** 丙盘：乙丑 壬午 丙午 癸巳（女；日支、月支午，逢子月冲） */
const C = prep({ year: 1985, month: 7, day: 6, hour: 10, minute: 0 }, "female");
const SIX: BaziTopic[] = ["relationship", "wealth", "career", "health", "elders", "children"];
const LONG = Array.from({ length: 60 }, (_, i) => 2000 + i);

describe("信号归栏", () => {
  it("甲盘戊申年（申冲日支寅）：落到感情（夫妻宫）、健康（家里）与事业（寅为偏印，星动），不落到财", () => {
    const set = createSignalSet(A.chart);
    const of = (t: BaziTopic) => set.forTopic(t, 2028).filter((s) => s.id === "clashDay");
    expect(of("relationship").map((s) => s.layer)).toEqual(["palace"]);
    expect(of("health").map((s) => s.layer)).toEqual(["palace"]);
    expect(of("career").map((s) => s.layer)).toEqual(["star"]);
    expect(of("wealth")).toEqual([]);
    expect(of("relationship")[0]!.reasonZh).toBe("流年的「申」冲日支「寅」（夫妻宫）");
  });

  it("交运信号不指向具体字：各项都计这一层，但标 global（不能单独成点）", () => {
    const set = createSignalSet(A.chart);
    const year = LONG.find((y) => set.forTopic("career", y).some((s) => s.id === "luckTransition"));
    expect(year).toBeDefined();
    for (const t of SIX) {
      const lt = set.forTopic(t, year!).filter((s) => s.id === "luckTransition");
      expect(lt).toHaveLength(1);
      expect(lt[0]!.global).toBe(true);
      expect(lt[0]!.layer).toBe("luckShift");
    }
  });

  it("同一结构层只取最高的一个信号，各层相加", () => {
    const set = createSignalSet(A.chart);
    const mk = (id: TopicSignal["id"], layer: TopicSignal["layer"], weight: number): TopicSignal => ({ id, layer, weight, flow: "annual", target: null, key: id, reasonZh: "", evidenceZh: "" });
    const s = set.score([mk("clashDay", "palace", 2), mk("pairPunish", "palace", 2), mk("fanyin", "palace", 1), mk("tombOpen", "tomb", 3)]);
    expect(s.score).toBe(5);
    expect(s.layers.slice().sort()).toEqual(["palace", "tomb"]);
  });
});

describe("开库力量：分位置（站长 2026-12-04 定案）", () => {
  it("家里的库不看力量、不降权；外面的库力量不够不出信号，比不出来按 tombOpenDowngraded 计分；占优的按 tombOpen", () => {
    const seen = { any: false, inside: false };
    for (const p of [A, B]) {
      const set = createSignalSet(p.chart);
      for (const y of Array.from({ length: 120 }, (_, i) => 1960 + i)) {
        for (const t of SIX) {
          for (const s of set.forTopic(t, y)) {
            if (s.id !== "tombOpen") continue;
            seen.any = true;
            const inside = s.tomb!.position === "day" || s.tomb!.position === "hour";
            if (s.tomb!.force !== null && inside) seen.inside = true;
            if (s.downgraded) {
              expect(inside).toBe(false);
              expect(s.weight).toBe(TIMING_SIGNAL_WEIGHTS.tombOpenDowngraded);
              expect(s.tomb!.force).toBe("undetermined");
            } else {
              expect(s.weight).toBe(TIMING_SIGNAL_WEIGHTS.tombOpen);
              if (!inside && s.tomb!.force !== null) expect(s.tomb!.force).toBe("pass");
            }
            // 外面的库力量不够的（fail）不出信号
            if (!inside) expect(s.tomb!.force).not.toBe("fail");
          }
        }
      }
    }
    expect(seen.any).toBe(true);
  });
});

describe("引擎兜底", () => {
  const run = (p: typeof A, topics: BaziTopic[], extra: Partial<Parameters<typeof composeTimingPoints>[0]> = {}) => {
    const diagnostics = emptyTimingDiagnostics();
    const out = composeTimingPoints({ chart: p.chart, years: LONG, topics, candidates: [], includeAdminOnly: false, maxPerTopic: 60, diagnostics, ...extra });
    return { out, diagnostics };
  };

  it("规则层无候选：只有一层信号的年份不出点；两层互证的年份出点，source = signal", () => {
    const { out, diagnostics } = run(A, SIX);
    let admitted = 0;
    let blocked = 0;
    for (const t of SIX) {
      const sd = diagnostics.sections[t]!;
      expect(sd.ruleCandidates).toBe(0);
      // 原局无此题（如甲盘无财星、财不设宫位）不扫
      if (!sd.fallback.triggered) {
        expect(sd.fallback.reasonZh).toMatch(/原局无此题/);
        expect(out[t]).toEqual([]);
        continue;
      }
      for (const row of sd.fallback.years) {
        if (row.layers.length < TIMING_FALLBACK_RULES.minLayers && !row.clue) {
          expect(row.admitted).toBe(false);
          expect(row.blockedZh).toMatch(/只有一层信号/);
          blocked += 1;
        }
        if (row.admitted) {
          admitted += 1;
          // 岁运互动单独一层不算：至少还有一个落到本项的具体信号
          expect(row.signals.some((s) => s.id !== "luckTransition")).toBe(true);
          expect(row.layers.length).toBeGreaterThanOrEqual(2);
        }
      }
      const years = (out[t] ?? []).map((p) => p.year);
      for (const p of out[t] ?? []) {
        expect(p.source).toBe("signal");
        expect(p.signals!.length).toBeGreaterThan(0);
        const row = sd.fallback.years.find((r) => r.year === p.year)!;
        expect(row.admitted).toBe(true);
      }
      expect(years.length).toBe(sd.fallback.admitted);
    }
    expect(admitted).toBeGreaterThan(0);
    expect(blocked).toBeGreaterThan(0);
  });

  it("一层信号 + 规则层线索级命中 → 出点（线索的命中 id 进 sourceIds）", () => {
    const first = run(A, ["relationship"]);
    const row = first.diagnostics.sections.relationship!.fallback.years.find((r) => !r.admitted && r.layers.length === 1 && r.signals.some((s) => s.id !== "luckTransition"));
    expect(row).toBeDefined();
    const clues = timingCluesFromHits(
      [{ ruleId: "C1", topic: "relationship", lineage: "main", sensitivity: "none", scope: "annual", year: row!.year, conclusionZh: "", ruleZh: "", evidenceZh: [], grade: "clue" }],
      { topics: ["relationship"], includeAdminOnly: false },
    );
    expect(clues).toEqual([{ topic: "relationship", year: row!.year, ruleId: "C1", hitId: `C1@${row!.year}` }]);
    const second = run(A, ["relationship"], { clues });
    const r2 = second.diagnostics.sections.relationship!.fallback.years.find((r) => r.year === row!.year)!;
    expect(r2.admitted).toBe(true);
    const pt = second.out.relationship!.find((p) => p.year === row!.year)!;
    expect(pt.source).toBe("signal");
    expect(pt.sourceIds).toEqual([`C1@${row!.year}`]);
  });

  it("规则层已出点的项不兜底；兜底可关", () => {
    const W: TimingCandidateInput = { id: "W1", topic: "wealth", sensitivity: "none", sourceIds: ["W1@2028"], years: [{ year: 2028, likelihood: "possible", layers: ["star"], evidenceZh: ["财星透出"] }], targets: [], eventPoints: ["进一笔钱"] };
    const { out, diagnostics } = run(A, ["wealth"], { candidates: [W] });
    expect(diagnostics.sections.wealth!.fallback.triggered).toBe(false);
    expect(out.wealth!.every((p) => p.source === "rule")).toBe(true);
    const off = run(A, ["relationship"], { fallbackWhenNoCandidates: false });
    expect(off.out.relationship).toEqual([]);
    expect(off.diagnostics.sections.relationship!.fallback.reasonZh).toBe("兜底已关闭");
  });

  it("兜底点的事件 / 原因不含禁词；前台字段不带 source 等内部字段", () => {
    for (const p of [A, B]) {
      const { out } = run(p, SIX);
      for (const t of SIX) {
        for (const d of out[t] ?? []) {
          expect(d.eventZh).not.toMatch(BAZI_TIMING_DISALLOWED_RE);
          expect(d.reasonZh).not.toMatch(BAZI_TIMING_DISALLOWED_RE);
          expect(d.eventZh).not.toMatch(/保证|必|一定/);
          const front = toBaziTimingPoint(d) as unknown as Record<string, unknown>;
          expect("source" in front).toBe(false);
          expect("signals" in front).toBe(false);
        }
      }
    }
  });
});

describe("兜底事件文案", () => {
  it("文案表全部不含禁词与保证性说法", () => {
    for (const t of Object.keys(TIMING_SIGNAL_EVENT_ZH) as BaziTopic[]) {
      for (const v of Object.values(TIMING_SIGNAL_EVENT_ZH[t])) {
        expect(v).not.toMatch(BAZI_TIMING_DISALLOWED_RE);
        expect(v).not.toMatch(/必|保证|绝对|一定/);
      }
    }
  });

  it("按信号类型选文案：夫妻宫被冲 / 财库开（做功 / 破 / 劫财在家外）/ 交运年加官星被引动", () => {
    const sig = (over: Partial<TopicSignal>): TopicSignal => ({ id: "clashDay", layer: "palace", weight: 2, flow: "annual", target: null, key: "k", reasonZh: "", evidenceZh: "", ...over });
    expect(signalEventZh("relationship", [sig({})])!.textZh).toBe("感情或婚姻上可能有变动");
    const tomb = (polarity: "做功" | "破" | null, robWealthOutside: boolean | null) =>
      sig({ id: "tombOpen", layer: "tomb", weight: 3, tomb: { position: "year", branch: "辰", holds: ["癸正官"], force: "pass", polarity, robWealthOutside, via: "clash" } });
    expect(signalEventZh("wealth", [tomb("做功", false)])!.textZh).toBe("可能有一笔钱进来");
    expect(signalEventZh("wealth", [tomb("破", false)])!.textZh).toBe("留意破财");
    expect(signalEventZh("wealth", [tomb(null, true)])!.textZh).toBe("留意破财");
    const shift = sig({ id: "luckTransition", layer: "luckShift", global: true });
    expect(signalEventZh("career", [shift, sig({ id: "stemTopic", layer: "star", stemRelation: "combine" })])!.textZh).toBe("工作上可能有调动");
    expect(signalEventZh("career", [shift])).toBeNull();
  });
});

describe("年末子月、丑月：公历日期带对年份", () => {
  it("gregorianDatesZh：跨入下一公历年的月整条带年份，否则不带", () => {
    const g = gregorianDatesZh(2027, { year: 2027, month: 12, day: 7 }, { year: 2028, month: 1, day: 5 }, [{ year: 2028, month: 1, day: 2 }]);
    expect(g.monthRangeZh).toBe("2027/12/7–2028/1/5");
    expect(g.datesZh).toEqual(["2028/1/2"]);
    expect(g.gregorian).toEqual({ monthStart: "2027-12-07", monthEnd: "2028-01-05", dates: ["2028-01-02"] });
    const n = gregorianDatesZh(2027, { year: 2027, month: 4, day: 5 }, { year: 2027, month: 5, day: 5 }, [{ year: 2027, month: 4, day: 9 }]);
    expect(n.monthRangeZh).toBe("4/5–5/5");
    expect(n.datesZh).toEqual(["4/9"]);
  });

  it("合成出的子月、丑月点：公历年取引擎 getDaysOfMonth 的真实日期（月末落在干支年的下一年）", () => {
    let checked = 0;
    for (const p of [A, B, C]) {
      const diagnostics = emptyTimingDiagnostics();
      const years = Array.from({ length: 90 }, (_, i) => 1995 + i);
      const out = composeTimingPoints({ chart: p.chart, years, topics: SIX, candidates: [], includeAdminOnly: false, maxPerTopic: 200, diagnostics });
      for (const t of SIX) {
        for (const d of out[t] ?? []) {
          if (d.monthNo < 11) continue;
          const days = getDaysOfMonth(p.chart, d.year, d.monthNo);
          const first = days[0]!.date;
          const last = days[days.length - 1]!.date;
          expect(last.year).toBe(d.year + 1);
          expect(d.monthRangeZh).toBe(`${first.year}/${first.month}/${first.day}–${last.year}/${last.month}/${last.day}`);
          for (let k = 0; k < d.datesZh.length; k++) {
            const iso = d.gregorian!.dates[k]!;
            const [yy, mm, dd] = iso.split("-").map(Number);
            expect(d.datesZh[k]).toBe(`${yy}/${mm}/${dd}`);
            expect(days.some((x) => x.date.year === yy && x.date.month === mm && x.date.day === dd)).toBe(true);
          }
          if (d.monthNo === 12) expect(d.gregorian!.monthStart!.startsWith(String(d.year + 1))).toBe(true);
          checked += 1;
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});

describe("阶段门只看当令的那一半（1.6.0，分运）", () => {
  it("前五年不认运支的冲合、后五年不认运干的冲合与到位；证据注明这步运的前五年 / 后五年", () => {
    for (const P of [A, B, C]) {
      const set = createSignalSet(P.chart);
      for (let i = 0; i < LONG.length; i++) {
        const y = LONG[i];
        const ctx = getTimingContext(P.chart, { year: y });
        const prim = ctx.lucks.find((l) => l.isPrimary);
        if (!prim) continue;
        for (let t = 0; t < SIX.length; t++) {
          const g = set.gateOf(SIX[t], y);
          const ev = g.evidenceZh.join("|");
          if (prim.activeParts.length === 1 && prim.activeParts[0] === "stem") {
            expect(ev).not.toContain(`的「${prim.luck.branch}」`);
            if (g.state === true) expect(ev).toContain("这步运的前五年");
          }
          if (prim.activeParts.length === 1 && prim.activeParts[0] === "branch") {
            expect(ev).not.toContain(`的「${prim.luck.stem}」`);
            if (g.state === true) expect(ev).toContain("这步运的后五年");
          }
        }
      }
    }
  });
});
