/**
 * 护神受伤。夹具为自编四柱（虚构）：
 * G（男）壬午 庚戌 辛丑 甲午，日主辛：年柱壬午自合（壬合午中丁）；月干庚（金）生年干壬（水），坐戌有根（戌藏辛）。
 *
 * 引擎 1.11.0 起合不论化：贵点组不再取「化出财官」，改取「自合得库」（站长 2026-12-07）——坐下被合住的藏干是财官、
 * 天干是自己这一边的。G 的壬午：壬（伤官）合午中丁（七杀），天干直接得到坐下的官，贵点组照出（五行按字面取火，不论化）。
 * 受伤 / 可能受伤 / 护卫挡住的判法另用手工给定的贵点组验证。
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

describe("合不论化之后的贵点组与护神：改取自合得库", () => {
  it("壬午自合：坐下的丁是官，天干直接得到——贵点组照出，五行按字面（火），不写化", () => {
    expect(nobleCombinesOf(G)).toEqual([{ nobleKind: "官杀", noble: {
      source: "combine", via: "selfCombine", element: "火", positions: ["year"], stems: ["壬", "丁"],
      labelZh: "壬午自合（壬合午，天干直接得到坐下的丁（官））",
    } }]);
    const gs = findNobleGuardians(G);
    expect(gs.map((g) => [g.guardian.position, g.guardian.stem, g.protected.stem, g.rooted])).toEqual([["month", "庚", "壬", true]]);
    expect(guardianHurtsInYear(G, gs, 2026).map((h) => h.severity)).toEqual(["hurt"]);
    expect(JSON.stringify(gs)).not.toMatch(/化[木火土金水]/);
  });
  it("坐下藏的不是财官（印与食伤自合）不给贵点组（待裁定）", () => {
    // 丙戌 对戊日主：丙偏印合戌中辛伤官
    const X = chartOf(["乙巳", "丙戌", "戊午", "壬子"], "male");
    expect(nobleCombinesOf(X)).toEqual([]);
  });

  it("应期：护神受伤照补；原有的点原样不动", () => {
    const m = mergeGuardianPoints({}, { chart: G, years: [2026, 2035], topics: ["wealth", "relationship", "career"] });
    expect(Object.keys(m)).toEqual(["career"]);
    expect(m.career!.map((p) => p.year)).toEqual([2026, 2035]);
    const existing = { id: "tp-wealth-2026-5", topic: "wealth", year: 2026, monthNo: 5, reasonPoints: ["原有原因"], reasonZh: "原有原因。", sourceIds: ["R1"] } as never;
    const merged = mergeGuardianPoints({ wealth: [existing] }, { chart: G, years: [2026], topics: ["wealth"] });
    expect(merged.wealth).toEqual([existing]);
  });

  it("路线图：新生成的结构表不带化出的五行；贵点组（自合得库）照画「护住」，与框架正文一致", () => {
    const r = buildWorkingsRoute({ year: "壬午", month: "庚戌", day: "辛丑", hour: "甲午" }, buildNatalStructure(G), null);
    expect(r.edges.some((e) => e.labelZh.includes("庚护住壬"))).toBe(true);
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
