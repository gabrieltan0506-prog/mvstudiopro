/**
 * 规则层（引擎 1.8.0，站长 2026-12-04 定案）：运岁之间不互相作用、大运自合不看、暗桃花谓词。夹具全部为自编四柱（虚构）。
 */
import { describe, expect, it } from "vitest";
import { BAZI_PREDICATES } from "./predicates";
import { validateBaziRuleTable } from "./index";
import { chartOf, yearOf } from "./testChart";
import type { BaziFactContext, BaziRule } from "./types";

function run(name: keyof typeof BAZI_PREDICATES, ctx: BaziFactContext, args: unknown) {
  const d = BAZI_PREDICATES[name] as { schema: { parse: (x: unknown) => unknown }; evaluate: (c: BaziFactContext, a: unknown) => { ok: boolean; evidenceZh: string[] } };
  return d.evaluate(ctx, d.schema.parse(args));
}
const ok = (name: keyof typeof BAZI_PREDICATES, ctx: BaziFactContext, args: unknown) => run(name, ctx, args).ok;

describe("relation：运岁之间的关系不认", () => {
  const C = chartOf(["丁卯", "丁卯", "丁卯", "丁卯"], "male", { luck: [{ ganzhi: "甲子", startYear: 2030 }], birthYear: 2000 });
  const y = { chart: C, year: yearOf(C, 2030, "甲子", "庚午") };
  it("大运子与流年午六冲：缺省不认，includeIneffective 也不认", () => {
    expect(ok("relation", y, { types: ["sixClash"], external: "luck" })).toBe(false);
    expect(ok("relation", y, { types: ["sixClash"], external: "luck", includeIneffective: true })).toBe(false);
    expect(ok("relation", y, { types: ["stemClash"] })).toBe(false);
    expect(ok("pillarPair", y, { a: { positions: ["luck"] }, b: { positions: ["annual"] }, stemTypes: ["stemClash"], branchTypes: ["sixClash"] })).toBe(false);
    // 运岁之间的反吟也不认
    expect(ok("relation", y, { types: ["fanyin"], external: "luck" })).toBe(false);
    // 流年午与原局卯：破，照常
    expect(ok("relation", y, { types: ["destruction"], external: "annual" })).toBe(true);
  });
  it("大运申 + 流年辰拱子：照认", () => {
    const y2 = { chart: C, year: yearOf(C, 2030, "庚申", "甲辰") };
    expect(ok("relation", y2, { types: ["archCombine"], external: "luck" })).toBe(true);
  });
});

describe("selfCombine：大运自合不看，流年照看", () => {
  const C = chartOf(["丁卯", "丁卯", "丁卯", "丁卯"], "male", { luck: [{ ganzhi: "壬午", startYear: 2030 }], birthYear: 2000 });
  it("大运壬午自合不认；流年戊子自合认", () => {
    const y = { chart: C, year: yearOf(C, 2030, "壬午", "戊子") };
    expect(ok("selfCombine", y, { positions: ["luck"] })).toBe(false);
    expect(ok("selfCombine", y, { positions: ["annual"] })).toBe(true);
  });
});

describe("hiddenStemCombine（暗桃花）", () => {
  // 日主丙，日支午（禄、夫妻宫，家里）藏丁；月支巳（禄，外面）藏丙
  const C = chartOf(["丁卯", "乙巳", "丙午", "乙未"], "male", { luck: [{ ganzhi: "甲辰", startYear: 2030 }], birthYear: 2000 });
  it("流年壬合日支午藏丁：禄 + 夫妻宫、家里", () => {
    const y = { chart: C, year: yearOf(C, 2032, "甲辰", "壬子") };
    const r = run("hiddenStemCombine", y, {});
    expect(r.ok).toBe(true);
    expect(r.evidenceZh[0]).toContain("暗桃花");
    expect(r.evidenceZh[0]).toContain("日支午本气藏干丁");
    expect(ok("hiddenStemCombine", y, { via: ["spousePalace"], sides: ["inside"] })).toBe(true);
    expect(ok("hiddenStemCombine", y, { sides: ["outside"] })).toBe(false);
  });
  it("流年辛合月支巳藏丙：禄、外面；不是夫妻宫", () => {
    const y = { chart: C, year: yearOf(C, 2031, "甲辰", "辛亥") };
    expect(ok("hiddenStemCombine", y, { via: ["lu"], sides: ["outside"], positions: ["month"] })).toBe(true);
    expect(ok("hiddenStemCombine", y, { via: ["spousePalace"] })).toBe(false);
    expect(ok("hiddenStemCombine", y, { hiddenTenGods: ["比肩"], flowTenGods: ["正财"] })).toBe(true);
  });
  it("流年庚合年支卯藏乙：非禄非夫妻宫，不取", () => {
    expect(ok("hiddenStemCombine", { chart: C, year: yearOf(C, 2030, "甲辰", "庚戌") }, {})).toBe(false);
  });
  it("只供感情类规则：别的主题用了报问题", () => {
    const base = { lineage: "supplementary" as const, sensitivity: "none" as const, scope: "annual" as const, conclusionZh: "示例", ruleZh: "示例", sourceIds: ["s"] };
    const good: BaziRule = { ...base, id: "hs-1", topic: "relationship", when: { pred: "hiddenStemCombine", args: {} } };
    const bad: BaziRule = { ...base, id: "hs-2", topic: "wealth", when: { pred: "hiddenStemCombine", args: {} } };
    const issues = validateBaziRuleTable({ version: "t", builtAt: "2026-12-04", rules: [good, bad] });
    expect(issues.map((i) => i.ruleId)).toEqual(["hs-2"]);
    expect(issues[0].issuesZh.join("|")).toContain("只供感情类规则");
  });
});
