/**
 * 护神受伤。夹具为自编四柱（虚构）：
 * G（男）壬午 庚戌 辛丑 甲午，日主辛：年柱壬午自合（壬合午中丁）化木 → 财，是贵点组；
 *   月干庚（金）生年干壬（水），庚是护神，坐戌有根（戌藏辛）。
 *   2026 丙午、2027 丁未：流年天干克庚 → 受伤；2035 乙卯：乙合庚 → 可能受伤。
 */
import { describe, expect, it } from "vitest";
import { chartOf } from "../baziRules/testChart";
import { findNobleGuardians, guardianHurtsInYear } from "./guardian";
import { mergeGuardianPoints } from "../../server/services/baziDiagnosis/guardianPoints";
import { buildNatalStructure } from "../../server/services/baziDiagnosis/structure";
import { buildWorkingsRoute } from "../baziWorkingsRoute";

const luck = [{ ganzhi: "辛亥", startYear: 2010 }, { ganzhi: "壬子", startYear: 2020 }, { ganzhi: "癸丑", startYear: 2030 }];
const G = chartOf(["壬午", "庚戌", "辛丑", "甲午"], "male", { birthYear: 2002, luck });

describe("护神受伤", () => {
  const gs = findNobleGuardians(G);

  it("找出贵点组与护神：月干庚护住年干壬（壬午自合化木 = 财），庚坐戌有根", () => {
    expect(gs).toHaveLength(1);
    expect(gs[0]!.nobleKind).toBe("财");
    expect(gs[0]!.guardian).toEqual({ position: "month", stem: "庚", element: "金" });
    expect(gs[0]!.protected).toEqual({ position: "year", stem: "壬" });
    expect(gs[0]!.rooted).toBe(true);
    expect(gs[0]!.labelZh).toBe("月干庚护住年干壬（源头；壬午自合（壬合午中丁）化木）");
  });

  it("流年天干克护神 = 受伤；合护神 = 可能受伤；原因写清哪个字来、伤了哪个护神、护的是哪个贵点", () => {
    const h26 = guardianHurtsInYear(G, gs, 2026).filter((h) => h.layer === "annual");
    expect(h26.map((h) => [h.stem, h.severity])).toEqual([["丙", "hurt"]]);
    expect(h26[0]!.reasonZh).toBe("流年丙午的天干丙克月干庚（护神（源头），坐戌有根），庚护住年干壬（壬午自合（壬合午中丁）化木）——护神（源头）受伤");
    const h35 = guardianHurtsInYear(G, gs, 2035).filter((h) => h.layer === "annual");
    expect(h35.map((h) => [h.stem, h.severity])).toEqual([["乙", "maybe"]]);
    expect(h35[0]!.reasonZh).toContain("护神（源头）可能受伤");
    expect(guardianHurtsInYear(G, gs, 2028).filter((h) => h.layer === "annual")).toEqual([]); // 戊申：土生金，不伤
  });

  it("合成：财运、感情（男命财为妻）各出一条可能事件应期；来合的标「可能」", () => {
    const byTopic = mergeGuardianPoints({}, { chart: G, years: [2026, 2035], topics: ["wealth", "relationship", "career"] });
    expect(byTopic.career).toBeUndefined();
    for (const t of ["wealth", "relationship"] as const) {
      const pts = byTopic[t]!;
      expect(pts.map((p) => [p.year, p.whenZh, p.source])).toEqual([[2026, "丙午年", "guardian"], [2035, "乙卯年", "guardian"]]);
      expect(pts[0]!.reasonZh).toContain("护神（源头）受伤");
      expect(pts[1]!.reasonZh).toContain("可能受伤");
      expect(pts[1]!.eventZh).toContain("可能");
    }
    expect(byTopic.wealth![0]!.eventZh).toContain("破财");
    expect(byTopic.relationship![0]!.eventZh).toContain("感情");
  });

  it("护卫挡住：源头庚生出来的水（时干癸）透在原局，流年丙克庚降为轻微", () => {
    const G2 = chartOf(["壬午", "庚戌", "辛丑", "癸巳"], "male", { birthYear: 2002, luck });
    const gs2 = findNobleGuardians(G2);
    const h = guardianHurtsInYear(G2, gs2, 2026).find((x) => x.layer === "annual")!;
    expect(h.severity).toBe("mild");
    expect(h.guardZh).toBe("时干癸");
    expect(h.reasonZh).toContain("原局时干癸是庚的护卫，挡住了——伤害轻微");
    const pts = mergeGuardianPoints({}, { chart: G2, years: [2026], topics: ["wealth"] }).wealth!;
    expect(pts[0]!.eventZh).toContain("轻微");
  });

  it("同一项同一年已有应期点：原因并进去，不另出", () => {
    const base = mergeGuardianPoints({}, { chart: G, years: [2026], topics: ["wealth"] });
    const existing = { ...base.wealth![0]!, id: "tp-wealth-2026-5", monthNo: 5, source: "rule" as const, reasonPoints: ["原有原因"], reasonZh: "原有原因。", sourceIds: ["R1"] };
    const merged = mergeGuardianPoints({ wealth: [existing] }, { chart: G, years: [2026], topics: ["wealth"] });
    expect(merged.wealth).toHaveLength(1);
    expect(merged.wealth![0]!.reasonPoints[0]).toBe("原有原因");
    expect(merged.wealth![0]!.reasonZh).toContain("护神（源头）受伤");
  });

  it("路线图：护神 → 贵点那条生标「庚护住壬」", () => {
    const r = buildWorkingsRoute({ year: "壬午", month: "庚戌", day: "辛丑", hour: "甲午" }, buildNatalStructure(G), null);
    const e = r.edges.find((x) => x.nodes[0] === "month-stem" && x.nodes[1] === "year-stem")!;
    expect(e.kind).toBe("sheng");
    expect(e.labelZh).toContain("庚护住壬（源头）");
  });
});
