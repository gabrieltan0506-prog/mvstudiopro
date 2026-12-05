/**
 * 引擎 1.10.0 新定取法（站长 2026-12-05 定案）：隔柱天干相克相冲不论做功（五合照旧）、被抢先的隔柱合在月令时为不稳定的合、
 * 酉戌相见先看水的分量。夹具为自编四柱（虚构，手排位置，只验关系识别）。
 */
import { describe, expect, it } from "vitest";
import type { Branch, Stem } from "./constants";
import {
  STEM_GAP_NOTE, YOU_XU_WATER_THRESHOLD, detectBranchRelations, detectStemRelations, natalWaterForceLo, youXuHarmByWater,
  type PositionedPillar,
} from "./relations";

const P = (position: string, gz: string): PositionedPillar => ({ position, stem: gz[0] as Stem, branch: gz[1] as Branch });
const natal = (...gz: string[]) => ["year", "month", "day", "hour"].map((n, i) => P(n, gz[i]!));
const pos = (r: { members: { position: string }[] }) => r.members.map((m) => m.position).sort().join("+");

describe("隔柱的天干：相克、相冲只论象，五合照旧", () => {
  // 戊戌 丁未 庚戌 甲子：年干戊与时干甲隔两柱相克；月干丁克日干庚相连；日干庚克时干甲相连；年干戊与日干庚无克
  const rs = detectStemRelations(natal("戊戌", "丁未", "庚戌", "甲子"));
  it("相连的相克照常生效", () => {
    const adj = rs.filter((r) => r.type === "stemControl" && r.distance === "adjacent");
    expect(adj.map(pos).sort()).toEqual(["day+hour", "day+month"]);
    expect(adj.every((r) => r.effective === true && r.ineffectiveReason === undefined)).toBe(true);
  });
  it("隔柱的相克、相冲标不生效（stemGap），附说明", () => {
    const gap = rs.filter((r) => r.type !== "stemCombine" && r.distance !== "adjacent");
    expect(gap.length).toBeGreaterThan(0);
    for (const r of gap) {
      expect(r.effective).toBe(false);
      expect(r.ineffectiveReason).toBe("stemGap");
      expect(r.ineffectiveNote).toBe(STEM_GAP_NOTE);
    }
  });
  it("隔一柱的相克也不论做功：甲子 丙寅 戊午 癸亥，年干甲克日干戊", () => {
    const r = detectStemRelations(natal("甲子", "丙寅", "戊午", "癸亥")).find((x) => x.type === "stemControl" && pos(x) === "day+year")!;
    expect([r.distance, r.effective, r.ineffectiveReason]).toEqual(["gap1", false, "stemGap"]);
  });
  it("隔一柱的五合照旧生效：壬申 甲辰 丁亥 戊午，年干壬合日干丁", () => {
    const r = detectStemRelations(natal("壬申", "甲辰", "丁亥", "戊午")).find((x) => x.type === "stemCombine")!;
    expect([r.distance, r.effective, r.ineffectiveReason]).toEqual(["gap1", true, undefined]);
  });
  it("岁运来的天干与原局天干（跨层）不受影响", () => {
    const r = detectStemRelations([...natal("戊戌", "丁未", "庚戌", "甲子"), P("annual", "辛亥")]).find((x) => x.type === "stemControl" && pos(x) === "annual+month")!;
    expect([r.distance, r.effective]).toEqual(["crossLayer", true]);
  });
  it("common 口径不套用", () => {
    const r = detectStemRelations(natal("甲子", "丙寅", "戊午", "癸亥"), { profile: "common" }).find((x) => x.type === "stemControl" && pos(x) === "day+year")!;
    expect([r.effective, r.ineffectiveReason]).toEqual([true, undefined]);
  });
});

describe("相邻优先的补充：被抢先的隔柱合有字在月令，是不稳定的合", () => {
  const six = (ps: PositionedPillar[], a: string, b: string) => detectBranchRelations(ps).find((r) => r.type === "sixCombine" && r.members.some((m) => m.char === a) && r.members.some((m) => m.char === b))!;
  it("甲寅 己巳 癸酉 庚申：巳申合隔一柱，巳与相邻的酉半合优先；巳在月令 → 不稳定", () => {
    const r = six(natal("甲寅", "己巳", "癸酉", "庚申"), "巳", "申");
    expect([r.distance, r.weak, r.unstable, r.effective]).toEqual(["gap1", true, true, true]);
    expect(r.weakNote).toContain("隔一柱，不稳定的合：时合时散；相邻的那一合才稳");
  });
  it("两字都不在月令：照旧只标力弱", () => {
    // 庚午 戊寅 甲戌 甲子：年支午与日支戌隔一柱半合，午与相邻月支寅另有半合 → 力弱；午、戌都不在月令
    const r = detectBranchRelations(natal("庚午", "戊寅", "甲戌", "甲子")).find((x) => x.type === "halfCombine" && x.members.some((m) => m.char === "午") && x.members.some((m) => m.char === "戌"))!;
    expect([r.weak, r.unstable]).toEqual([true, undefined]);
    expect(r.weakNote).toContain("隔一柱，力弱");
  });
  it("稳的那一合不标", () => {
    const r = detectBranchRelations(natal("甲寅", "己巳", "癸酉", "庚申")).find((x) => x.type === "halfCombine" && x.members.some((m) => m.char === "巳") && x.members.some((m) => m.char === "酉"))!;
    expect([r.weak, r.unstable]).toEqual([undefined, undefined]);
  });
});

describe("酉戌相见：先看水的分量", () => {
  const youXu = (ps: PositionedPillar[]) => detectBranchRelations(ps).filter((r) => r.type === "harm" && r.members.some((m) => m.char === "酉") && r.members.some((m) => m.char === "戌"));
  it("时支子（48）：水有分量，流年酉来照穿原局两个戌，轻重不降级", () => {
    const base = natal("戊戌", "丁未", "庚戌", "甲子");
    expect(natalWaterForceLo(base)).toBeGreaterThanOrEqual(YOU_XU_WATER_THRESHOLD);
    const rs = youXu([...base, P("annual", "己酉")]);
    expect(rs.length).toBe(2);
    for (const r of rs) {
      expect([r.conditionStatus, r.effective, r.harmWeight]).toEqual(["holds", true, "normal"]);
      expect(r.conditionNote).toContain("盘里水有分量");
      expect(r.conditionNote).toContain("酉戌照穿论");
    }
  });
  it("水只在年支（1）：不到门槛，照旧条件待判", () => {
    const base = natal("壬子", "丙午", "戊戌", "丁巳");
    expect(youXuHarmByWater(base)).toBeNull();
    const rs = youXu([...base, P("annual", "己酉")]);
    expect(rs.length).toBe(1);
    expect(rs[0]!.conditionStatus).toBe("pending");
  });
  it("没有水支、靠相合化水：合化为水的字计入水方", () => {
    // 甲辰 壬申 戊戌 丙辰：申辰拱水，月支申为锚，合化计入
    const base = natal("甲辰", "壬申", "戊戌", "丙辰");
    expect(natalWaterForceLo(base)).toBeGreaterThanOrEqual(YOU_XU_WATER_THRESHOLD);
  });
  it("原局没有水、也没有合化为水的字：0", () => {
    expect(natalWaterForceLo(natal("丙午", "甲午", "戊戌", "丁巳"))).toBe(0);
  });
  it("原局酉戌两字（相邻）同理", () => {
    const rs = youXu(natal("甲子", "癸酉", "戊戌", "壬子"));
    expect(rs.length).toBe(1);
    expect(rs[0]!.conditionStatus).toBe("holds");
  });
  it("其他几组穿的判法不变：子未见面就穿", () => {
    const r = detectBranchRelations(natal("戊戌", "丁未", "庚戌", "甲子")).find((x) => x.type === "harm" && x.members.some((m) => m.char === "子"))!;
    expect(r.conditionStatus).toBe("holds");
    expect(r.conditionNote).toBe("见面就穿");
  });
});
