/**
 * 酉戌金水悬殊分开看靠水还是靠金（站长 2026-12-10 裁定，依主体系口径）：
 * - 靠水（水在月支或时支，或戌旁挨水）：岁运火土年也照旧酉穿戌；
 * - 靠金、原局水不旺：原局酉穿戌，火为隐患；岁运火土到（不带湿气）转戌克酉，伤在酉；水年、壬戌这类湿土年照旧酉穿戌。
 * 夹具为自编四柱（虚构，手排位置）。
 */
import { describe, expect, it } from "vitest";
import { chartOf, yearOf } from "../baziRules/testChart";
import { yearYouXuShiftLines } from "./balance";
import type { Branch, Stem } from "./constants";
import { YOU_XU_METAL_HIDDEN_FIRE, detectBranchRelations, type PositionedPillar } from "./relations";
import { buildNatalStructure } from "../../server/services/baziDiagnosis/structure";

const P = (position: string, gz: string): PositionedPillar => ({ position, stem: gz[0] as Stem, branch: gz[1] as Branch });
const natal = (...gz: string[]) => ["year", "month", "day", "hour"].map((n, i) => P(n, gz[i]!));
const youXu = (ps: PositionedPillar[], xuPos: string) => detectBranchRelations(ps).find((r) => r.type === "harm"
  && r.members.some((m) => m.char === "酉") && r.members.some((m) => m.char === "戌" && m.position === xuPos))!;

// 靠水：月支酉、日支戌、时支子（水在旺点）
const WATER = natal("甲申", "癸酉", "丙戌", "壬子");
// 靠金、水不旺：年支申、月支酉、时支申，原局无亥子壬癸，戌旁无水
const METAL = natal("庚申", "乙酉", "甲戌", "甲申");

describe("金水悬殊靠水：岁运火土年照旧酉穿戌", () => {
  it("原局与丙戌年：酉穿戌，伤在戌", () => {
    for (const ps of [WATER, [...WATER, P("annual", "丙戌")]]) {
      const r = youXu(ps, "day");
      expect([r.conditionStatus, r.from, r.to]).toEqual(["holds", "month", "day"]);
      expect(r.conditionNote).toContain("水在旺点，酉穿戌");
    }
  });
});

describe("金水悬殊靠金、原局水不旺", () => {
  it("原局：酉穿戌，说明里带火土年的隐患", () => {
    const r = youXu(METAL, "day");
    expect([r.conditionStatus, r.from, r.to]).toEqual(["holds", "month", "day"]);
    expect(r.conditionNote).toContain("金为主、水不旺，酉穿戌");
    expect(r.conditionNote!.endsWith(YOU_XU_METAL_HIDDEN_FIRE)).toBe(true);
  });
  it("丙戌年：转戌克酉，伤在酉（原局的戌与流年来的戌都是）", () => {
    const ps = [...METAL, P("annual", "丙戌")];
    const natalXu = youXu(ps, "day");
    expect([natalXu.conditionStatus, natalXu.from, natalXu.to]).toEqual(["holds", "day", "month"]);
    expect(natalXu.conditionNote).toContain("转戌克酉");
    const annualXu = youXu(ps, "annual");
    expect([annualXu.conditionStatus, annualXu.from, annualXu.to]).toEqual(["holds", "annual", "month"]);
  });
  it("火运大运（丙午）：转戌克酉，伤在酉", () => {
    const r = youXu([...METAL, P("luck", "丙午"), P("annual", "甲寅")], "day");
    expect([r.conditionStatus, r.from, r.to]).toEqual(["holds", "day", "month"]);
    expect(r.conditionNote).toContain("转戌克酉");
  });
  it("壬戌年（湿土、水年）：照判序维持酉穿戌；流年的戌本柱有水，也是酉穿戌", () => {
    const ps = [...METAL, P("annual", "壬戌")];
    const natalXu = youXu(ps, "day");
    expect([natalXu.conditionStatus, natalXu.from, natalXu.to]).toEqual(["holds", "month", "day"]);
    expect(natalXu.conditionNote).toContain("酉穿戌");
    const annualXu = youXu(ps, "annual");
    expect([annualXu.conditionStatus, annualXu.from, annualXu.to]).toEqual(["holds", "month", "annual"]);
    expect(annualXu.conditionNote).toContain("戌旁有水，酉穿戌");
  });
  it("岁运走水（庚子年）：照旧酉穿戌", () => {
    const r = youXu([...METAL, P("annual", "庚子")], "day");
    expect([r.conditionStatus, r.from, r.to]).toEqual(["holds", "month", "day"]);
  });
});

describe("结构表与逐年说法", () => {
  const C = chartOf(["庚申", "乙酉", "甲戌", "甲申"], "male");
  it("结构表写原局酉穿戌与火为隐患", () => {
    const row = buildNatalStructure(C).groups.find((g) => g.key === "harm")!.rows.find((r) => r.membersZh.includes("酉") && r.membersZh.includes("戌"))!;
    expect(row.noteZh).toBe("金为主、水不旺，原局酉穿戌；火为隐患：大运流年火土到之年，戌变燥，转戌克酉（伤在酉）");
  });
  it("丙戌年出一行转戌克酉；壬戌年、庚子年不出", () => {
    expect(yearYouXuShiftLines(C, yearOf(C, 2006, null, "丙戌"))).toEqual(["原局月支酉、日支戌：金为主、水不旺，平时酉穿戌；这一年火土到，戌变燥，转戌克酉，伤在酉，要留意"]);
    expect(yearYouXuShiftLines(C, yearOf(C, 2042, null, "壬戌"))).toEqual([]);
    expect(yearYouXuShiftLines(C, yearOf(C, 2020, null, "庚子"))).toEqual([]);
  });
  it("靠水的盘逐年不出转向的行", () => {
    const W = chartOf(["甲申", "癸酉", "丙戌", "壬子"], "male");
    expect(yearYouXuShiftLines(W, yearOf(W, 2006, null, "丙戌"))).toEqual([]);
  });
});
