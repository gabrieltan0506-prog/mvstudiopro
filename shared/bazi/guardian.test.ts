/**
 * 护神受伤。夹具为自编四柱（虚构）：
 * G（男）壬午 庚戌 辛丑 甲午，日主辛：年柱壬午自合（壬合午中丁）；月干庚（金）生年干壬（水），坐戌有根（戌藏辛）。
 *
 * 引擎 1.11.0 起：贵点是阴阳失衡的孤字（站长裁定），自合不当贵点——贵点组恒为空，不出护神与应事。
 * 受伤 / 可能受伤 / 护卫挡住的判法仍在（guardianHurtsInYear，旧单读取用），用手工给定的贵点组验证。
 */
import { describe, expect, it } from "vitest";
import { chartOf } from "../baziRules/testChart";
import { findNobleGuardians, guardianHurtsInYear, nobleCombinesOf, type NobleGuardian } from "./guardian";
import { mergeGuardianPoints } from "../../server/services/baziDiagnosis/guardianPoints";
import { buildNatalStructure } from "../../server/services/baziDiagnosis/structure";
import { buildWorkingsRoute } from "../baziWorkingsRoute";

const luck = [{ ganzhi: "辛亥", startYear: 2010 }, { ganzhi: "壬子", startYear: 2020 }, { ganzhi: "癸丑", startYear: 2030 }];
const G = chartOf(["壬午", "庚戌", "辛丑", "甲午"], "male", { birthYear: 2002, luck });

/** 手工给定的一组（只为验证受伤判法；不代表引擎会给出这一组） */
const manual: NobleGuardian = {
  noble: { source: "combine", via: "selfCombine", element: "木", positions: ["year"], stems: ["壬", "丁"], labelZh: "壬午自合（壬合午中丁）" },
  nobleKind: "财",
  protected: { position: "year", stem: "壬" },
  guardian: { position: "month", stem: "庚", element: "金" },
  rooted: true,
  labelZh: "月干庚护住年干壬（源头；壬午自合（壬合午中丁））",
};

describe("贵点不取自合（站长裁定：贵点是阴阳失衡的孤字）", () => {
  it("壬午自合（坐下丁是官）是做功、不当贵点：不给贵点组、护神与受伤年份", () => {
    expect(G.natal.selfCombines.some((s) => s.ganzhi === "壬午")).toBe(true);
    expect(nobleCombinesOf(G)).toEqual([]);
    expect(findNobleGuardians(G)).toEqual([]);
    expect(guardianHurtsInYear(G, findNobleGuardians(G), 2026)).toEqual([]);
  });

  it("应期：不因自合补出护神受伤的点；原有的点原样不动", () => {
    expect(mergeGuardianPoints({}, { chart: G, years: [2026, 2035], topics: ["wealth", "relationship", "career"] })).toEqual({});
    const existing = { id: "tp-wealth-2026-5", topic: "wealth", year: 2026, monthNo: 5, reasonPoints: ["原有原因"], reasonZh: "原有原因。", sourceIds: ["R1"] } as never;
    const merged = mergeGuardianPoints({ wealth: [existing] }, { chart: G, years: [2026], topics: ["wealth"] });
    expect(merged.wealth).toEqual([existing]);
  });

  it("路线图：新单不画「护住」，也不带化出的五行", () => {
    const r = buildWorkingsRoute({ year: "壬午", month: "庚戌", day: "辛丑", hour: "甲午" }, buildNatalStructure(G), null);
    expect(r.edges.some((e) => e.labelZh.includes("护住"))).toBe(false);
    expect(r.edges.some((e) => /化[木火土金水]/.test(e.labelZh))).toBe(false);
  });
});

describe("受伤判法（给定贵点组与护神时）", () => {
  const gs = [manual];

  it("流年天干克护神 = 受伤；合护神 = 可能受伤；原因写清哪个字来、伤了哪个护神", () => {
    const h26 = guardianHurtsInYear(G, gs, 2026).filter((h) => h.layer === "annual");
    expect(h26.map((h) => [h.stem, h.severity])).toEqual([["丙", "hurt"]]);
    expect(h26[0]!.reasonZh).toBe("流年丙午的天干丙克月干庚（护神（源头），坐戌有根），庚护住年干壬（壬午自合（壬合午中丁））——护神（源头）受伤");
    const h35 = guardianHurtsInYear(G, gs, 2035).filter((h) => h.layer === "annual");
    expect(h35.map((h) => [h.stem, h.severity])).toEqual([["乙", "maybe"]]);
    expect(h35[0]!.reasonZh).toContain("护神（源头）可能受伤");
    expect(h35[0]!.reasonZh).not.toContain("合化");
    expect(guardianHurtsInYear(G, gs, 2028).filter((h) => h.layer === "annual")).toEqual([]); // 戊申：土生金，不伤
  });

  it("护卫挡住：源头庚生出来的水（时干癸）透在原局，流年丙克庚降为轻微", () => {
    const G2 = chartOf(["壬午", "庚戌", "辛丑", "癸巳"], "male", { birthYear: 2002, luck });
    const h = guardianHurtsInYear(G2, gs, 2026).find((x) => x.layer === "annual")!;
    expect(h.severity).toBe("mild");
    expect(h.guardZh).toBe("时干癸");
    expect(h.reasonZh).toContain("原局时干癸是庚的护卫，挡住了——伤害轻微");
  });
});
