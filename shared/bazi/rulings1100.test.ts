/**
 * 引擎 1.10.0 新定取法（站长 2026-12-05 定案）：隔柱天干相克相冲不论做功（五合照旧）、被抢先的隔柱合在月令时为不稳定的合、
 * 酉戌相见（1.11.0 起改按三种情况判，见下）。夹具为自编四柱（虚构，手排位置，只验关系识别）。
 */
import { describe, expect, it } from "vitest";
import type { Branch, Stem } from "./constants";
import {
  STEM_GAP_NOTE, YOU_XU_HIDDEN_FIRE_NOTE, detectBranchRelations, detectStemRelations, natalWaterForceLo,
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

describe("酉戌相见：按三种情况判（1.11.0 起，「水有分量照穿」作废）", () => {
  const youXu = (ps: PositionedPillar[]) => detectBranchRelations(ps).filter((r) => r.type === "harm" && r.members.some((m) => m.char === "酉") && r.members.some((m) => m.char === "戌"));
  it("金水旺、酉强戌弱：酉穿戌，灭戌中之火（伤在戌）", () => {
    const [r] = youXu(natal("甲申", "癸酉", "丙戌", "壬子"));
    expect([r!.conditionStatus, r!.from, r!.to]).toEqual(["holds", "month", "day"]);
    expect(r!.conditionNote).toContain("酉穿戌");
    expect(r!.name).toBe("相穿");
    expect(r!.aliases).not.toContain("相害");
  });
  it("火土燥、戌力大：戌克酉，按穿论，伤在酉", () => {
    const [r] = youXu([...natal("丙午", "甲午", "戊戌", "丁巳"), P("annual", "己酉")]);
    expect([r!.conditionStatus, r!.from, r!.to]).toEqual(["holds", "day", "annual"]);
    expect(r!.conditionNote).toContain("戌克酉");
    expect(r!.name).toBe("相穿");
  });
  it("戌旁有水、不燥：戌生酉，相生不论穿", () => {
    const rs = youXu([...natal("戊戌", "丁未", "庚戌", "甲子"), P("annual", "己酉")]);
    const day = rs.find((r) => r.members.some((m) => m.position === "day"))!;
    expect([day.conditionStatus, day.effective]).toEqual(["notMet", false]);
    expect(day.conditionNote).toContain("戌生酉");
    expect(day.name).toBe("相生");
    expect(day.aliases).toContain("戌土生酉金");
    const common = detectBranchRelations(natal("甲申", "癸酉", "丙戌", "壬子"), { profile: "common" });
    expect(common.find(r => r.type === "harm" && r.members.some(m => m.char === "酉"))?.name).toBe("六害");
  });
  it("戌旁挨火（相邻柱午）：戌克酉，伤在酉；力量相当、旁边无水也无火：论相生，不穿", () => {
    const [r] = youXu(natal("甲寅", "乙酉", "丙戌", "丙午"));
    expect([r!.conditionStatus, r!.from, r!.to]).toEqual(["holds", "day", "month"]);
    // 戌旁既有水（月干癸）又挨火（时支午）：以水为先，原局戌生酉，火为隐患
    const [w] = youXu(natal("甲寅", "癸酉", "丙戌", "丙午"));
    expect([w!.conditionStatus, w!.conditionNote]).toEqual(["notMet", YOU_XU_HIDDEN_FIRE_NOTE]);
    const [q] = youXu(natal("甲寅", "癸酉", "甲戌", "甲寅"));
    expect([q!.conditionStatus, q!.effective]).toEqual(["notMet", false]);
  });

  it("岁运来的戌：不把戌自己算火土；金水悬殊时酉穿戌，原局水只是有而不悬殊时论相生", () => {
    // 原局水旺（子在月、时）：流年庚戌、壬戌——金水悬殊，酉穿戌（不因戌自己是燥土而判戌克酉）
    for (const gz of ["庚戌", "壬戌"]) {
      const [r] = youXu([...natal("丙午", "壬子", "乙酉", "丙子"), P("annual", gz)]);
      expect([r!.conditionStatus, r!.to]).toEqual(["holds", "annual"]);
      expect(r!.conditionNote).toContain("酉穿戌");
    }
    // 原局水不旺：流年庚戌，旁边无水无火，论相生
    const [n] = youXu([...natal("甲寅", "丙寅", "乙酉", "甲寅"), P("annual", "庚戌")]);
    expect(n!.conditionStatus).toBe("notMet");
    // 流年丙戌：本柱天干丙，戌挨火，戌克酉
    const [d] = youXu([...natal("甲寅", "丙寅", "乙酉", "甲寅"), P("annual", "丙戌")]);
    // 湿土辰不算戌一方的燥：时支辰、盘里无火，流年庚戌——论相生，不穿；壬戌本柱有水——戌生酉（不套原局「以水为先」那句）
    const [e] = youXu([...natal("甲寅", "丙寅", "乙酉", "甲辰"), P("annual", "庚戌")]);
    expect([e!.conditionStatus, e!.effective]).toEqual(["notMet", false]);
    const [e2] = youXu([...natal("甲寅", "丙寅", "乙酉", "甲辰"), P("annual", "壬戌")]);
    expect([e2!.conditionStatus, e2!.conditionNote]).toEqual(["notMet", "戌本柱有水，戌生酉，相生不论穿"]);
    // 审查列的回归盘：结果不变
    const reg = (gz: string[], a: string) => youXu([...natal(...gz), P("annual", a)])[0]!;
    expect(reg(["癸丑", "甲子", "乙酉", "丙子"], "庚戌").conditionNote).toContain("酉穿戌");
    expect(reg(["丙午", "壬子", "乙酉", "丙子"], "庚戌").conditionNote).toContain("酉穿戌");
    // 月支丑（湿土）不再算戌一方：酉一方（时支子）49 对来的戌 0，金水悬殊，酉穿戌
    expect(reg(["甲寅", "乙丑", "辛酉", "戊子"], "甲戌").conditionNote).toContain("酉穿戌");
    // 原局戌旁有水的两张盘：戌生酉，不论穿
    for (const gz of [["甲子", "壬戌", "辛酉", "戊子"], ["甲辰", "壬戌", "辛酉", "戊子"]]) {
      const r = youXu(natal(...gz))[0]!;
      expect([r.conditionStatus, r.conditionNote]).toEqual(["notMet", "戌旁有水，戌生酉，相生不论穿"]);
    }
    expect([d!.conditionStatus, d!.to]).toEqual(["holds", "day"]);
  });
  it("原局既燥、戌旁又有水：以水为先，原局戌生酉，火为隐患；岁运火土到转戌克酉；大运不当令的一半、水年不算", () => {
    const P2 = (position: string, gz: string, only?: "stem" | "branch"): PositionedPillar => ({ ...P(position, gz), ...(only ? { only } : {}) });
    const base = natal("壬子", "庚戌", "丙午", "甲午"); // 戌在月支、力大（燥），戌旁年支子（有水）
    const [plain] = youXu([...base, P("annual", "己酉")]);
    expect([plain!.conditionStatus, plain!.effective]).toEqual(["notMet", false]);
    expect(plain!.conditionNote).toContain("以水为先");
    expect(plain!.conditionNote).toContain("火为隐患");
    const [fire] = youXu([...base, P2("luck", "丙午", "branch"), P("annual", "己酉")]);
    expect([fire!.conditionStatus, fire!.from, fire!.to]).toEqual(["holds", "month", "annual"]);
    expect(fire!.conditionNote).toContain("转戌克酉");
    // 大运前五年只看运干（壬）：运支午不算火到
    const [stemOnly] = youXu([...base, P2("luck", "壬午", "stem"), P("annual", "己酉")]);
    expect(stemOnly!.conditionStatus).toBe("notMet");
  });
  it("原局没有水、也没有合化为水的字：水方 0", () => {
    expect(natalWaterForceLo(natal("丙午", "甲午", "戊戌", "丁巳"))).toBe(0);
  });
  it("其他几组穿的判法不变：子未见面就穿", () => {
    const r = detectBranchRelations(natal("戊戌", "丁未", "庚戌", "甲子")).find((x) => x.type === "harm" && x.members.some((m) => m.char === "子"))!;
    expect(r.conditionStatus).toBe("holds");
    expect(r.conditionNote).toBe("见面就穿");
  });
});
