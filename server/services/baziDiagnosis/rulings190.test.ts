/**
 * 合成层对引擎 1.9.0 新定取法的承接（站长 2026-12-04 定案）：冲太岁力量小、子巳不相邻暗合待定。夹具为自造盘（虚构）。
 */
import { describe, expect, it } from "vitest";
import { buildBaziChart, detectRelationsWithExternal, type Branch, type PositionedPillar, type Stem } from "../../../shared/bazi";
import { chartOf, yearOf } from "../../../shared/baziRules/testChart";
import { buildMonthGridInstructions, buildMonthGridYear } from "./monthGrid";
import { monthAdverseBacked, monthTendencyOnlyLabels, yearStirOf, type BaziMonthFact } from "./months";
import { buildMonthPayload } from "./prompts";
import { createSignalSet } from "./timingSignalSet";
import { buildNatalStructure, buildRelationIndex, externalRelationLinesZh } from "./structure";
import { relationMentionKnown, relationMentions } from "./validate";

const P = (position: string, gz: string): PositionedPillar => ({ position, stem: gz[0] as Stem, branch: gz[1] as Branch });

describe("冲太岁：流年冲年支力量小，不计分、不计层", () => {
  // 虚构盘：庚午 辛巳 庚辰 辛巳（男）；2044 甲子与年柱庚午天克地冲
  const c = buildBaziChart({ year: 1990, month: 5, day: 15, hour: 10, minute: 30, gender: "male" });
  it("长辈一项：年柱反吟只因宫位（年支不是长辈星）→ minor，权重 0，不进计分层", () => {
    const set = createSignalSet(c);
    const fy = set.forTopic("elders", 2044).filter((s) => s.id === "fanyin");
    expect(fy.length).toBeGreaterThan(0);
    expect(fy[0].minor).toBe(true);
    expect(fy[0].weight).toBe(0);
    expect(fy[0].reasonZh).toContain("冲太岁");
    expect(set.score(fy).score).toBe(0);
    expect(set.score(fy).layers).toEqual([]);
  });
  it("成文输入：冲太岁的关系注明力量小", () => {
    const natal = (["year", "month", "day", "hour"] as const).map((n) => P(n, c.pillars[n].ganzhi));
    const rel = detectRelationsWithExternal(natal, [P("annual", "甲子")]);
    const lines = externalRelationLinesZh({ relations: rel });
    expect(lines.filter((l) => l.indexOf("冲太岁") >= 0)).toHaveLength(1);
    expect(lines.find((l) => l.indexOf("冲太岁") >= 0)).toMatch(/冲/);
  });
});

describe("穿太岁、穿的轻重", () => {
  it("流年穿年支：同冲太岁，标力量小", () => {
    const natal = (["year", "month", "day", "hour"] as const).map((n, i) => P(n, ["甲子", "丙寅", "戊辰", "癸亥"][i]));
    const lines = externalRelationLinesZh({ relations: detectRelationsWithExternal(natal, [P("annual", "乙未")]) });
    expect(lines.some((l) => l.indexOf("子未穿（害）") >= 0 && l.indexOf("穿（害）太岁") >= 0)).toBe(true);
  });
});

describe("子巳不相邻：结构表标待定，不作成文出处", () => {
  it("原局年子、日巳：暗合行标「暗合待定（或论子克巳）」；关系索引不收这条暗合", () => {
    const ch = chartOf(["甲子", "丙寅", "己巳", "丁卯"]);
    const g = buildNatalStructure(ch).groups.find((x) => x.key === "hiddenCombine")!;
    expect(g.rows).toHaveLength(1);
    expect(g.rows[0].statusZh).toContain("暗合待定");
    expect(g.rows[0].noteZh).toContain("子克巳");
    expect(buildRelationIndex(ch, []).entries.some((e) => e.families.indexOf("暗合") >= 0)).toBe(false);
  });
  it("相邻的子巳照常作出处", () => {
    const ch = chartOf(["甲子", "己巳", "丙寅", "丁卯"]);
    expect(buildRelationIndex(ch, []).entries.some((e) => e.families.indexOf("暗合") >= 0)).toBe(true);
  });
});

describe("穿（害）：只用于子未、申亥；读文字时这两组穿、害、穿（害）都认", () => {
  const ch = chartOf(["甲子", "丁未", "丙寅", "丁酉"]);
  const ch2 = chartOf(["甲子", "辛丑", "丙午", "丁酉"]);
  it("标签：子未写「穿（害）」，丑午只写「穿」", () => {
    expect(buildNatalStructure(ch).groups.find((x) => x.key === "harm")!.rows.map((r) => r.labelZh)).toEqual(["子未穿（害）"]);
    expect(buildNatalStructure(ch2).groups.find((x) => x.key === "harm")!.rows.map((r) => r.labelZh)).toEqual(["丑午穿"]);
  });
  it("校验：子未写「穿」「害」「相害」「穿（害）」都认作同一条穿，且能在关系索引里找到", () => {
    const index = buildRelationIndex(ch, []);
    for (const t of ["子未穿", "子未害", "子未相害", "子未穿（害）", "子穿未", "子害未"]) {
      const ms = relationMentions(t);
      expect(ms.length).toBeGreaterThan(0);
      expect(ms.every((m) => m.family === "穿")).toBe(true);
      expect(ms.every((m) => relationMentionKnown(m, index))).toBe(true);
    }
  });
  it("校验：丑午只认「穿」，写成「丑午害」不当作穿（查不到出处）", () => {
    const index = buildRelationIndex(ch2, []);
    expect(relationMentions("丑午穿").every((m) => m.family === "穿" && relationMentionKnown(m, index))).toBe(true);
    const hai = relationMentions("丑午害");
    expect(hai[0]!.family).toBe("害");
    expect(relationMentionKnown(hai[0]!, index)).toBe(false);
  });
});

describe("流月不单断：大运流年没有同向引动时，流月的冲穿刑破只记倾向", () => {
  // 虚构盘：甲子 丙寅 戊辰 癸亥（男）；某年大运甲戌、流年壬午：流年午冲年支子（财），大运戌冲日支辰（比劫），流年壬冲月干丙（印）
  const ch = chartOf(["甲子", "丙寅", "戊辰", "癸亥"]);
  const y = yearOf(ch, 2037, "甲戌", "壬午");
  const stir = yearStirOf(ch, y);
  const fact = (members: Array<{ position: string; char: string }>, type = "sixClash"): BaziMonthFact => ({
    monthIndex: 7, ganzhi: "壬申", rangeZh: "8/7–9/7", relations: { relations: { stems: [], branches: [{ type, members }] } },
  });
  it("同一原局字：流月再冲年支子 → 有大运流年同向引动", () => {
    expect(monthAdverseBacked(ch, stir, { type: "sixClash", members: [{ position: "monthFlow", char: "午", kind: "branch" }, { position: "year", char: "子", kind: "branch" }] })).toBe(true);
  });
  it("同一十神方向：流月冲到另一个财星字也算同向", () => {
    expect(monthAdverseBacked(ch, stir, { type: "sixClash", members: [{ position: "monthFlow", char: "巳", kind: "branch" }, { position: "hour", char: "亥", kind: "branch" }] })).toBe(true);
  });
  it("不同字、不同方向：流月申冲月支寅（官杀）→ 只记倾向，逐月输入里列出", () => {
    const f = fact([{ position: "monthFlow", char: "申" }, { position: "month", char: "寅" }]);
    expect(monthTendencyOnlyLabels(ch, stir, f)).toEqual(["申寅冲：流月支申—月支寅"]);
    expect(monthTendencyOnlyLabels(ch, stir, fact([{ position: "monthFlow", char: "午" }, { position: "year", char: "子" }]))).toEqual([]);
    const mp = buildMonthPayload({ topic: "career", gender: "male", year: y, years: [y], hits: [], facts: [f], section: { years: [] }, chart: ch });
    expect(mp.months[0]).toMatchObject({ tendencyOnlyZh: ["申寅冲：流月支申—月支寅"] });
    expect(buildMonthPayload({ topic: "career", gender: "male", year: y, years: [y], hits: [], facts: [f], section: { years: [] } }).months[0]).not.toHaveProperty("tendencyOnlyZh");
  });
  it("逐月三栏：只记倾向的引动标注，提示词写明流月不单断", () => {
    const g = buildMonthGridYear({ chart: ch, year: y, facts: [fact([{ position: "monthFlow", char: "申" }, { position: "month", char: "寅" }])], columns: ["career"] });
    expect(g.rows[0]!.cells.career!.triggersZh.join("")).toContain("只看倾向");
    expect(buildMonthGridInstructions()).toContain("流月不单断");
  });
});
