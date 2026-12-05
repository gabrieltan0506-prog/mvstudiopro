import { describe, expect, it } from "vitest";
import type { BaziMatchElementPresence } from "../../../shared/baziMatch";
import type { Element } from "../../../shared/bazi/constants";
import { auraOf, complementAura, hardMatchAura, spouseClashOf, useGodAura, type AuraSide } from "./aura";
import { buildMatchChart } from "./index";
import { FEMALE_A, FEMALE_B, MALE_A, MALE_B } from "./testCharts";

const ALL: Element[] = ["木", "火", "土", "金", "水"];
const side = (likes: Element[], strong: Element[], present: Element[] = ALL, clash = false): AuraSide => ({
  likes: { elements: likes, reasons: [] },
  strong: { elements: strong, weights: { 木: 0, 火: 0, 土: 0, 金: 0, 水: 0 } },
  presence: ALL.map((el): BaziMatchElementPresence => ({ element: el, state: present.indexOf(el) >= 0 ? "本" : "无", whereZh: [] })),
  spouseClash: clash ? { kind: "robClashesWealth", attacker: [], target: [] } : null,
});

describe("用神合婚", () => {
  it("喜的有交集且两盘原局都有 → 上等婚", () => {
    expect(useGodAura(side(["木", "火"], []), side(["火"], []))).toMatchObject({ grade: "top", holds: true, sharedElements: ["火"], hintKey: "useGod.top" });
    const w = side(["火"], []);
    w.strong.weights.火 = 48;
    expect(useGodAura(side(["火"], []), w).aLikesWeightInB).toEqual({ 火: 48 });
  });
  it("喜的相同但有一盘原局没有 → 需要努力经营", () => {
    expect(useGodAura(side(["火"], [], ["木", "火"]), side(["火"], [], ["木"]))).toMatchObject({ grade: "effort", holds: false, sharedElements: [] });
  });
  it("喜的不同 → 需要努力经营", () => {
    expect(useGodAura(side(["水"], []), side(["火"], [])).grade).toBe("effort");
  });
});

describe("互补合婚", () => {
  it("双向成立 → 上等婚", () => {
    expect(complementAura(side(["木"], ["金"]), side(["金"], ["木"]))).toMatchObject({ grade: "top", aStrongFeedsB: ["金"], bStrongFeedsA: ["木"] });
  });
  it("只一方给到 → 需要努力经营", () => {
    expect(complementAura(side(["木"], ["金"]), side(["金"], ["水"]))).toMatchObject({ grade: "effort", holds: false, aStrongFeedsB: ["金"], bStrongFeedsA: [] });
  });
});

describe("硬配", () => {
  it("两盘都带克配偶结构 → 成立，归需要努力经营", () => {
    expect(hardMatchAura(side([], [], ALL, true), side([], [], ALL, true))).toMatchObject({ grade: "effort", holds: true, hintKey: "hardMatch.both" });
  });
  it("只一方带 → 不成立，仍归需要努力经营", () => {
    expect(hardMatchAura(side([], [], ALL, true), side([], []))).toMatchObject({ grade: "effort", holds: false, hintKey: "hardMatch.oneSided" });
  });
  it("两边都没有 → 不评等级", () => {
    expect(hardMatchAura(side([], []), side([], []))).toMatchObject({ grade: null, holds: false, hintKey: "hardMatch.none" });
  });
  it("等级词只有上等婚 / 需要努力经营", () => {
    for (const x of auraOf(side(["木"], ["金"]), side(["金"], ["木"]))) expect([null, "top", "effort"]).toContain(x.grade);
  });
});

describe("克配偶结构", () => {
  it("男命比劫紧贴财、无制无化", () => {
    expect(spouseClashOf(buildMatchChart(MALE_A), "male")).toMatchObject({ kind: "robClashesWealth", target: [{ tenGod: "偏财", positionZh: "时支卯" }] });
    expect(spouseClashOf(buildMatchChart(MALE_B), "male")).toBeNull();
  });
  it("女命伤官紧贴官杀、无制无化", () => {
    expect(spouseClashOf(buildMatchChart(FEMALE_B), "female")).toMatchObject({ kind: "hurtClashesOfficer", attacker: [{ tenGod: "伤官", positionZh: "时支巳" }] });
    expect(spouseClashOf(buildMatchChart(FEMALE_A), "female")).toBeNull();
  });
  it("有官杀紧贴比劫为有制（月柱乙丑：劫财克正财；年干庚七杀制住）", () => {
    const four = (y: string, m: string, d: string, h: string) => ({
      pillars: Object.fromEntries((["year", "month", "day", "hour"] as const).map((p, i) => [p, { stem: [y, m, d, h][i]![0], branch: [y, m, d, h][i]![1] }])),
      dayMaster: { stem: d[0] },
    }) as unknown as Parameters<typeof spouseClashOf>[0];
    expect(spouseClashOf(four("壬子", "乙丑", "甲子", "甲子"), "male")).toMatchObject({ kind: "robClashesWealth" });
    expect(spouseClashOf(four("庚子", "乙丑", "甲子", "甲子"), "male")).toBeNull();
  });
});
