/**
 * 成文输入与出处索引：运岁之间不作用、大运自合、大运不当令的那一半（天干管前五年、地支管后五年）的关系不下发、不当出处；
 * 逐月三栏按本月分运；库引动如实写半合 / 三合；结构表状态不重复「隔两位」；繁体错转字。
 * 夹具全部为自编四柱（虚构）。
 */
import { describe, expect, it } from "vitest";
import {
  detectExtrasWithExternal, detectRelationsWithExternal, getMonthsContext, getYearsContext, type BaziChart, type PositionedPillar,
} from "../../../shared/bazi";
import { chartOf } from "../../../shared/baziRules/testChart";
import { monthFactFromContext, monthRelationsForWriter } from "./months";
import { buildMonthGridYear, monthTriggersOf } from "./monthGrid";
import { monthRelationsOf, addRelationsToIndex, buildNatalStructure, buildRelationIndex, emptyRelationIndex, externalRelationLinesZh } from "./structure";
import { assertCleanText } from "./validate";

const P = (position: string, gz: string): PositionedPillar => ({ position, stem: gz[0] as never, branch: gz[1] as never });
const N4 = (gz: string) => ["year", "month", "day", "hour"].map((p) => P(p, gz));
const hasEntry = (idx: ReturnType<typeof emptyRelationIndex>, family: string, chars: string) =>
  idx.entries.some((e) => e.families.indexOf(family as never) >= 0 && e.chars.slice().sort().join("") === chars.split("").sort().join(""));

// 原局 丙寅 丙午 甲辰 己巳；大运 甲戌 2062 交运（2067 干转支），乙亥 2072
const LUCK = [{ ganzhi: "癸酉", startYear: 2052 }, { ganzhi: "甲戌", startYear: 2062 }, { ganzhi: "乙亥", startYear: 2072 }];
const C = chartOf(["丙寅", "丙午", "甲辰", "己巳"], "male", { luck: LUCK });

describe("运岁之间不作用的关系不进成文输入、不当出处", () => {
  it("大运甲寅 · 流年庚申：甲庚冲、寅申冲不列；没有「隔两位」的错理由", () => {
    const relations = detectRelationsWithExternal(N4("丁卯"), [P("luck", "甲寅"), P("annual", "庚申")]);
    const lines = externalRelationLinesZh({ relations });
    expect(lines.some((l) => l.includes("大运") && l.includes("流年"))).toBe(false);
    expect(lines.some((l) => l.includes("隔两位"))).toBe(false);
    const idx = addRelationsToIndex(emptyRelationIndex(), { relations });
    expect(hasEntry(idx, "冲", "寅申")).toBe(false);
    expect(hasEntry(idx, "冲", "甲庚")).toBe(false);
  });
  it("大运寅 · 流年丑的暗合不列、不进索引；大运自合不进索引，流年自合也不进", () => {
    const ex = detectExtrasWithExternal(N4("丁卯"), [P("luck", "壬午"), P("annual", "癸丑")]);
    const ex2 = detectExtrasWithExternal(N4("丁卯"), [P("luck", "甲寅"), P("annual", "癸丑")]);
    expect(externalRelationLinesZh({ relations: { stems: [], branches: [] }, hiddenCombines: ex2.hiddenCombines }).some((l) => l.includes("暗合"))).toBe(false);
    const idx = addRelationsToIndex(emptyRelationIndex(), { hiddenCombines: ex2.hiddenCombines, selfCombines: ex.selfCombines });
    expect(hasEntry(idx, "暗合", "寅丑")).toBe(false);
    expect(idx.selfCombines).not.toContain("壬午");
    const idx2 = addRelationsToIndex(emptyRelationIndex(), detectExtrasWithExternal(N4("丁卯"), [P("luck", "甲寅"), P("annual", "壬午")]));
    expect(idx2.selfCombines).not.toContain("壬午");
  });
  it("恢复旧单也不引用流年自合和流月暗合、自合", () => {
    const old = detectExtrasWithExternal(N4("辛巳"), [P("annual", "壬午"), P("monthFlow", "戊子")], { luckAnnualInteraction: true });
    expect(old.selfCombines).toHaveLength(2);
    expect(old.hiddenCombines.length).toBeGreaterThan(0);
    expect(addRelationsToIndex(emptyRelationIndex(), { selfCombines: old.selfCombines }).selfCombines).toEqual([]);
    const clean = { selfCombines: [], hiddenCombines: [] };
    expect(monthRelationsForWriter(old)).toMatchObject(clean);
    expect(monthRelationsOf({ relations: old })).toMatchObject(clean);
  });
});

describe("流年 relationsZh 与出处索引按分运", () => {
  it("前五年不列运支关系，后五年不列运干关系；干转支之年都列", () => {
    const [early, sw, late] = [2063, 2067, 2069].map((y) => externalRelationLinesZh(getYearsContext(C, { year: y })[0]));
    expect(early.some((l) => l.includes("大运支"))).toBe(false);
    expect(early.some((l) => l.includes("大运干甲"))).toBe(true);
    expect(late.some((l) => l.includes("大运干"))).toBe(false);
    expect(late.some((l) => l.startsWith("寅午戌三合"))).toBe(true);
    expect(sw.some((l) => l.includes("大运支戌")) && sw.some((l) => l.includes("大运干甲"))).toBe(true);
  });
  it("出处索引：前五年没有辰戌冲，后五年才有；不再收整步大运对原局的关系", () => {
    expect(hasEntry(buildRelationIndex(C, getYearsContext(C, { year: 2063 })), "冲", "辰戌")).toBe(false);
    expect(hasEntry(buildRelationIndex(C, getYearsContext(C, { year: 2069 })), "冲", "辰戌")).toBe(true);
  });
});

describe("逐月三栏按本月分运", () => {
  const D = chartOf(["丙寅", "丙午", "甲辰", "己巳"], "male", { luck: LUCK }) as BaziChart;
  (D.luck.steps as unknown as Array<{ startYear: number; startLocal?: string }>).forEach((s) => { s.startLocal = `${s.startYear}-06-10 08:00`; });
  const facts = getMonthsContext(D, 2067).map(monthFactFromContext);
  it("交运后前五年的月份（寅月）格里没有大运支；运支上的库不动", () => {
    const t = monthTriggersOf(facts[0]!).map((x) => x.labelZh);
    expect(t.some((l) => l.includes("大运支"))).toBe(false);
    expect(t.some((l) => /拱大运支戌库/.test(l))).toBe(false);
  });
  it("整年：运干当令的月份不用运支，运支当令的月份不用运干", () => {
    const ms = getMonthsContext(D, 2067);
    for (let i = 0; i < 12; i++) {
      const parts = ms[i]!.luckParts;
      if (!parts) continue;
      for (const t of monthTriggersOf(facts[i]!)) {
        for (const m of t.members) if (m.position === "luck") expect(parts).toContain(m.kind);
      }
    }
  });
  it("事实里不带运岁之间、不当令一半的关系（不下发给模型）", () => {
    for (const f of facts) {
      const r = (f.relations as { relations: { stems: Array<{ ineffectiveReason?: string }>; branches: Array<{ ineffectiveReason?: string }> } }).relations;
      for (const x of [...r.stems, ...r.branches]) expect(["luckAnnual", "luckHalf", "luckSelfCombine"]).not.toContain(x.ineffectiveReason);
    }
  });
  it("库的引动如实写「半合」，不写成「合」", () => {
    const zi = facts.find((f) => f.ganzhi === "壬子")!;
    const t = monthTriggersOf(zi).map((x) => x.labelZh);
    expect(t).toContain("流月支子半合日支辰库→动（库藏戊乙癸）");
    const y = getYearsContext(D, { year: 2067 })[0]!;
    const g = buildMonthGridYear({ chart: D, year: y, facts, columns: ["wealth", "relationship", "career"] });
    for (const r of g.rows) for (const c of Object.values(r.cells)) for (const l of c!.triggersZh) expect(l).not.toMatch(/(?<![六三半])合[^（·]*库→/);
  });
});

describe("原局结构表与繁体", () => {
  it("隔两位、原局不起作用的关系不进原局结构表", () => {
    const s = buildNatalStructure(chartOf(["甲子", "丁卯", "丙辰", "甲午"]));
    const clash = s.groups.find((g) => g.key === "clash")!.rows.map((r) => r.labelZh);
    expect(clash.some((l) => l.startsWith("子午冲"))).toBe(false);
    for (const g of s.groups) for (const r of g.rows) expect(r.statusZh).not.toContain("原局不作用");
  });
  it("「醜」「幹」出现一个就拦，其余繁体字两个才拦", () => {
    expect(() => assertCleanText("x", "今年醜月要留意")).toThrow(/繁体/);
    expect(() => assertCleanText("x", "天幹透出")).toThrow(/繁体/);
    expect(() => assertCleanText("x", "这个月留意開销")).not.toThrow();
  });
});
