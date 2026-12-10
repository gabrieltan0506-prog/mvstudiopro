/**
 * 酉戌金水悬殊分开看靠水还是靠金（站长 2026-12-10 裁定，依主体系口径）：
 * - 靠水（水在月支或时支，或戌旁挨水）：岁运火土年也照旧酉穿戌；
 * - 靠金、原局水不旺：原局的戌旁边天干挨丙丁的，戌克酉；否则原局酉穿戌，火为隐患；岁运火土到（不带湿气）转戌克酉，伤在酉；
 *   水年、壬戌这类湿土年照旧酉穿戌。
 * 夹具为自编四柱（虚构），月干按年干起月（五虎遁）、时干按日干起时（五鼠遁），都可排出（见「夹具可排」）。
 */
import { describe, expect, it } from "vitest";
import { chartOf, yearOf } from "../baziRules/testChart";
import { yearYouXuShiftLines } from "./balance";
import { BRANCHES, STEMS, type Branch, type Stem } from "./constants";
import { YOU_XU_METAL_HIDDEN_FIRE, detectBranchRelations, type PositionedPillar } from "./relations";
import { buildNatalStructure } from "../../server/services/baziDiagnosis/structure";

const P = (position: string, gz: string): PositionedPillar => ({ position, stem: gz[0] as Stem, branch: gz[1] as Branch });
const natal = (...gz: string[]) => ["year", "month", "day", "hour"].map((n, i) => P(n, gz[i]!));
const youXu = (ps: PositionedPillar[], xuPos: string) => detectBranchRelations(ps).find((r) => r.type === "harm"
  && r.members.some((m) => m.char === "酉") && r.members.some((m) => m.char === "戌" && m.position === xuPos))!;

// 靠水：月支酉、日支戌、时支子（水在旺点）
const WATER_GZ = ["庚申", "乙酉", "甲戌", "甲子"];
// 靠金、水不旺：年支申、月支酉、时支申，原局无亥子壬癸，戌旁天干无水无火
const METAL_GZ = ["庚申", "乙酉", "戊戌", "庚申"];
// 靠金、水不旺，日干丙、时干丙：戌旁挨火
const FIRE_GZ = ["庚申", "乙酉", "丙戌", "丙申"];
const WATER = natal(...WATER_GZ);
const METAL = natal(...METAL_GZ);

/** 四柱可排：月干按年干起月（甲己丙寅起），时干按日干起时（甲己甲子起） */
function arrangeable(gz: string[]): boolean {
  const si = (c: string) => (STEMS as readonly string[]).indexOf(c);
  const bi = (c: string) => (BRANCHES as readonly string[]).indexOf(c);
  const [y, m, d, h] = gz as [string, string, string, string];
  const monthStem = ((si(y[0]!) % 5) * 2 + 2 + ((bi(m[1]!) - 2 + 12) % 12)) % 10;
  const hourStem = ((si(d[0]!) % 5) * 2 + bi(h[1]!)) % 10;
  return monthStem === si(m[0]!) && hourStem === si(h[0]!) && si(y[0]!) % 2 === bi(y[1]!) % 2 && si(d[0]!) % 2 === bi(d[1]!) % 2;
}

describe("夹具可排", () => {
  it("年月、日时干支相配", () => {
    for (const gz of [WATER_GZ, METAL_GZ, FIRE_GZ]) expect([gz.join(" "), arrangeable(gz)]).toEqual([gz.join(" "), true]);
    // 反例：甲日申时应为壬申
    expect(arrangeable(["庚申", "乙酉", "甲戌", "甲申"])).toBe(false);
  });
});

describe("金水悬殊靠水：岁运火土年照旧酉穿戌", () => {
  it("原局与丙戌年：酉穿戌，伤在戌", () => {
    for (const ps of [WATER, [...WATER, P("annual", "丙戌")]]) {
      const r = youXu(ps, "day");
      expect([r.conditionStatus, r.from, r.to]).toEqual(["holds", "month", "day"]);
      expect(r.conditionNote).toContain("水为主（水在旺点），酉穿戌");
      expect(r.conditionNote).not.toMatch(/金 \d|水 \d/);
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
  it("原局的戌旁边天干挨丙丁：戌克酉，伤在酉，不写火为隐患", () => {
    const r = youXu(natal(...FIRE_GZ), "day");
    expect([r.conditionStatus, r.from, r.to]).toEqual(["holds", "day", "month"]);
    expect(r.conditionNote).toContain("戌旁挨火，戌克酉");
    expect(r.conditionNote).not.toContain("火为隐患");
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
    expect(annualXu.conditionNote).toContain("水为主（戌旁有水），酉穿戌");
  });
  it("岁运走水（庚子年）：照旧酉穿戌", () => {
    const r = youXu([...METAL, P("annual", "庚子")], "day");
    expect([r.conditionStatus, r.from, r.to]).toEqual(["holds", "month", "day"]);
  });
});

describe("岁运来的戌与酉配对（站长 2026-12-10 裁定：本柱天干不是壬癸的，靠金盘判戌克酉）", () => {
  const C = chartOf(METAL_GZ as [string, string, string, string], "male");
  it("靠金盘 2030 庚戌年：各年关系里流年的戌克酉，原局的戌这一年也转戌克酉，逐年行写戌克酉", () => {
    const y = yearOf(C, 2030, null, "庚戌");
    // 各年关系只列跨层的一对（原局酉、流年戌）
    const annualXu = y.relations.branches.find((r) => r.type === "harm" && r.members.some((m) => m.char === "酉") && r.members.some((m) => m.position === "annual" && m.char === "戌"))!;
    expect([annualXu.conditionStatus, annualXu.from, annualXu.to]).toEqual(["holds", "annual", "month"]);
    expect(annualXu.conditionNote).toContain("戌克酉");
    const natalXu = youXu([...METAL, P("annual", "庚戌")], "day");
    expect([natalXu.conditionStatus, natalXu.from, natalXu.to]).toEqual(["holds", "day", "month"]);
    expect(yearYouXuShiftLines(C, y)).toEqual(["原局月支酉、日支戌：金为主、水不旺，平时酉穿戌；这一年火土到，戌变燥，转戌克酉，伤在酉，要留意"]);
  });
  it("甲戌、戊戌年同样戌克酉；庚子大运（水运）里的庚戌年不转", () => {
    for (const gz of ["甲戌", "戊戌"]) {
      expect(youXu([...METAL, P("annual", gz)], "annual").from).toBe("annual");
    }
    const r = youXu([...METAL, P("luck", "庚子"), P("annual", "庚戌")], "annual");
    expect([r.conditionStatus, r.from, r.to]).toEqual(["holds", "month", "annual"]);
  });
  it("壬戌年：原局的戌与流年的戌都酉穿戌，逐年不出行", () => {
    const y = yearOf(C, 2042, null, "壬戌");
    const annualXu = y.relations.branches.find((r) => r.type === "harm" && r.members.some((m) => m.char === "酉") && r.members.some((m) => m.position === "annual" && m.char === "戌"))!;
    expect([annualXu.conditionStatus, annualXu.from, annualXu.to]).toEqual(["holds", "month", "annual"]);
    const natalXu = youXu([...METAL, P("annual", "壬戌")], "day");
    expect([natalXu.from, natalXu.to]).toEqual(["month", "day"]);
    expect(yearYouXuShiftLines(C, y)).toEqual([]);
  });
  it("靠水盘庚戌年：维持酉穿戌，逐年不出行", () => {
    const W = chartOf(WATER_GZ as [string, string, string, string], "male");
    const y = yearOf(W, 2030, null, "庚戌");
    const annualXu = y.relations.branches.find((r) => r.type === "harm" && r.members.some((m) => m.char === "酉") && r.members.some((m) => m.position === "annual" && m.char === "戌"))!;
    expect([annualXu.conditionStatus, annualXu.from, annualXu.to]).toEqual(["holds", "month", "annual"]);
    expect(annualXu.conditionNote).toContain("酉穿戌");
    const natalXu = youXu([...natal(...WATER_GZ), P("annual", "庚戌")], "day");
    expect([natalXu.from, natalXu.to]).toEqual(["month", "day"]);
    expect(yearYouXuShiftLines(W, y)).toEqual([]);
  });
});

describe("结构表与逐年说法", () => {
  const C = chartOf(METAL_GZ as [string, string, string, string], "male");
  it("结构表写原局酉穿戌与火为隐患", () => {
    const row = buildNatalStructure(C).groups.find((g) => g.key === "harm")!.rows.find((r) => r.membersZh.includes("酉") && r.membersZh.includes("戌"))!;
    expect(row.noteZh).toBe("金为主、水不旺，原局酉穿戌；火为隐患：大运流年火土到之年，戌变燥，转戌克酉（伤在酉）");
  });
  it("丙戌年出一行转戌克酉；壬戌年、庚子年不出", () => {
    expect(yearYouXuShiftLines(C, yearOf(C, 2006, null, "丙戌"))).toEqual(["原局月支酉、日支戌：金为主、水不旺，平时酉穿戌；这一年火土到，戌变燥，转戌克酉，伤在酉，要留意"]);
    expect(yearYouXuShiftLines(C, yearOf(C, 2042, null, "壬戌"))).toEqual([]);
    expect(yearYouXuShiftLines(C, yearOf(C, 2020, null, "庚子"))).toEqual([]);
  });
  it("大运只有天干那半当令（丙）：不参与地支酉戌判定，不出行；地支那半（午）当令出行", () => {
    const y = yearOf(C, 2034, null, "甲寅");
    expect(yearYouXuShiftLines(C, { ...y, luckLayers: [{ position: "luck", stem: "丙", branch: "午", only: "stem" }] })).toEqual([]);
    expect(yearYouXuShiftLines(C, { ...y, luckLayers: [{ position: "luck", stem: "丙", branch: "午", only: "branch" }] })).toHaveLength(1);
  });
  it("靠水的盘逐年不出转向的行", () => {
    const W = chartOf(WATER_GZ as [string, string, string, string], "male");
    expect(yearYouXuShiftLines(W, yearOf(W, 2006, null, "丙戌"))).toEqual([]);
  });
});
