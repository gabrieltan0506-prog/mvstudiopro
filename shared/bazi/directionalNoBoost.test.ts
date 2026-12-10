/**
 * 三会、半会不增力（引擎 1.10.1，站长 2026-12-06 取法裁定：三会不增力）。夹具全部为自编四柱（虚构）。
 */
import { describe, expect, it } from "vitest";
import { detectBranchRelations, detectRelationsWithExternal, type PositionedPillar } from "./relations";
import { branchPartyForce } from "./strength";
import { detectFormationsAcrossLayers } from "./timing";
import { chartOf } from "../baziRules/testChart";

const P = (position: string, gz: string): PositionedPillar => ({ position, stem: gz[0] as never, branch: gz[1] as never });
const natal = (...gz: string[]) => ["year", "month", "day", "hour"].map((n, i) => P(n, gz[i]!));

describe("力量：三会到齐不加分", () => {
  it("申酉戌到齐：戌不按会方计入金方（只按土生金进上界，与换成未时一样）", () => {
    const n = natal("甲申", "癸酉", "丙戌", "己卯");
    const f = branchPartyForce(n[1]!, "金", n);
    expect(f.members.filter((m) => m.via === "combine")).toEqual([]);
    expect(f.members.find((m) => m.char === "戌")).toMatchObject({ bound: "hi" });
    expect(f.lo).toBe(51);
    // 日支换成未（土，不成三会）：金方完全一样
    const m = natal("甲申", "癸酉", "丁未", "己卯");
    const g = branchPartyForce(m[1]!, "金", m);
    expect([g.lo, g.hi]).toEqual([f.lo, f.hi]);
  });

  it("关系照列，不标 actsAsElement；三合照标", () => {
    const rs = detectBranchRelations(natal("甲申", "癸酉", "丙戌", "己卯"));
    const hui = rs.filter((r) => r.type === "directionalCombine" || r.type === "halfDirectional");
    expect(hui.some((r) => r.type === "directionalCombine")).toBe(true);
    expect(hui.every((r) => r.actsAsElement === undefined)).toBe(true);
    // 中神子在月支、三字不受冲穿：化（时支不放午，免得午冲子干扰）
    const san = detectBranchRelations(natal("甲申", "丙子", "戊辰", "庚辰")).find((r) => r.type === "tripleCombine")!;
    expect(san.actsAsElement).toBe("水");
  });
});

describe("三会不挡穿：申酉戌到齐，酉戌照原有条件论", () => {
  it("金水旺：酉穿戌（与不成三会的同类盘一致）", () => {
    const withHui = detectBranchRelations(natal("甲申", "癸酉", "丙戌", "壬子")).find((r) => r.type === "harm")!;
    const without = detectBranchRelations(natal("甲寅", "癸酉", "丙戌", "壬子")).find((r) => r.type === "harm")!;
    expect(withHui.members.map((m) => m.char).sort().join("")).toBe(["酉", "戌"].sort().join(""));
    expect(withHui.conditionStatus).toBe("holds");
    expect(withHui.conditionStatus).toBe(without.conditionStatus);
  });
  it("力量比不出来：照旧条件待判，三会不改它", () => {
    const withHui = detectBranchRelations(natal("甲申", "癸酉", "丙戌", "丙午")).find((r) => r.type === "harm")!;
    const without = detectBranchRelations(natal("甲寅", "癸酉", "丙戌", "丙午")).find((r) => r.type === "harm")!;
    expect(withHui.conditionStatus).toBe(without.conditionStatus);
  });
});

describe("三会的第三个字须原局自有", () => {
  it("大运寅 + 流年卯 + 流月辰、原局一字不占：不列三会；原局有辰时照列", () => {
    const n = natal("甲申", "丙午", "庚申", "丙午");
    const ext = [P("luck", "戊寅"), P("annual", "己卯"), P("monthFlow", "庚辰")];
    expect(detectRelationsWithExternal(n, ext).branches.some((r) => r.type === "directionalCombine")).toBe(false);
    const m = natal("甲申", "丙午", "庚辰", "丙午");
    expect(detectRelationsWithExternal(m, ext.slice(0, 2)).branches.some((r) => r.type === "directionalCombine")).toBe(true);
  });

  it("跨层成局：关掉 formationRequireNatal 时三合可由岁运凑齐，三会仍须原局有字", () => {
    const c = chartOf(["甲申", "丙午", "庚申", "丙午"], "male");
    const hui = detectFormationsAcrossLayers(c, [P("luck", "戊寅"), P("annual", "己卯"), P("monthFlow", "庚辰")], { formationRequireNatal: false });
    expect(hui.some((f) => f.type === "directionalCombine")).toBe(false);
    const san = detectFormationsAcrossLayers(chartOf(["甲申", "丙申", "庚申", "丙申"], "male"), [P("luck", "戊寅"), P("annual", "庚午"), P("monthFlow", "甲戌")], { formationRequireNatal: false });
    expect(san.some((f) => f.type === "tripleCombine")).toBe(true);
  });
});
