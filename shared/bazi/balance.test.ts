/**
 * 原局不是一成不变的（站长 2026-12-06）：原局两边力量相当的冲、刑、穿写「相当」，逐年看岁运偏向哪一边。
 * 夹具为自编四柱（虚构）。
 */
import { describe, expect, it } from "vitest";
import { chartOf, yearOf } from "../baziRules/testChart";
import { natalBalancedRelations, yearBalanceTilts } from "./balance";
import { buildNatalStructure } from "../../server/services/baziDiagnosis/structure";

// 乙丑 丙戌 戊午 壬子：年支丑（金库）、日支午相穿，两边都只有本位 1，相当
const A = chartOf(["乙丑", "丙戌", "戊午", "壬子"], "male");

describe("原局两边相当的关系", () => {
  it("识别：力量比不出明显强弱的冲刑穿记为相当；库按库的本五行论", () => {
    expect(natalBalancedRelations(A)).toEqual([
      { type: "harm", a: { position: "year", char: "丑", element: "金" }, b: { position: "day", char: "午", element: "火" }, labelZh: "年支丑、日支午相穿" },
    ]);
  });

  it("结构表在这一条的备注里写「两边力量相当」", () => {
    const s = buildNatalStructure(A);
    const row = s.groups.find((g) => g.key === "harm")!.rows.find((r) => r.labelZh === "丑午穿")!;
    expect(row.noteZh).toContain("两边力量相当，原局互相磨");
  });

  it("逐年：只给一边添力的那一年偏向那一边，另一边受伤；两边都添或都不添的照旧相当", () => {
    // 流年丙午：火给午一方添力
    const fire = yearBalanceTilts(A, yearOf(A, 2026, null, "丙午"));
    expect(fire.map((t) => [t.favored.char, t.hurt.char])).toEqual([["午", "丑"]]);
    expect(fire[0]!.lineZh).toBe("原局年支丑、日支午相穿，两边相当；流年干丙、流年支午到，给午一方（火）添力——这一年偏向午，丑一方受伤，要留意");
    // 流年庚申：金给丑一方添力
    expect(yearBalanceTilts(A, yearOf(A, 2040, null, "庚申")).map((t) => t.favored.char)).toEqual(["丑"]);
    // 流年戊午：土不生火也不是金……戊（土）生金帮丑，午（火）帮午——两边都添，照旧相当
    expect(yearBalanceTilts(A, yearOf(A, 2038, null, "戊午"))).toEqual([]);
  });

  it("只看大运（往后大势按大运层讲）：说「这一段」", () => {
    const y = yearOf(A, 2030, "庚辰", "丙午");
    const t = yearBalanceTilts(A, y, undefined, { luckOnly: true });
    expect(t.map((x) => x.favored.char)).toEqual(["丑"]);
    expect(t[0]!.lineZh).toContain("这一段偏向丑");
  });
});
