import { describe, expect, it } from "vitest";
import { findNobleGuardians, nobleCombinesOf } from "../../../shared/bazi";
import { buildMatchChart } from "./index";
import { carrierLikes, chartLikes, elementPresence, elementWeights, gainToolLikes, nobleLikes, presentIn, strongElements } from "./likes";
import { FEMALE_A, FEMALE_B, MALE_A, MALE_B, MALE_C } from "./testCharts";

describe("喜什么（取自做功）", () => {
  it("得财工具字 + 承载 + 贵点组（自合得库）取并集，依据逐条带上；五行按字面，不论化", () => {
    const c = buildMatchChart(MALE_A); // 戊辰 壬戌 辛酉 辛卯
    // 月干壬（伤官）自合得库：合住坐下戌，戌中丁（七杀）直接拿到——壬是得官的工具字
    expect(gainToolLikes(c).map((r) => `${r.positionZh}${r.char}${r.element}`)).toEqual(["月干壬水", "日支酉金", "时干辛金"]);
    expect(carrierLikes(c).map((r) => `${r.positionZh}${r.char}`)).toEqual(["日支本气酉"]);
    // 壬戌自合：壬（伤官）合戌中丁（七杀），天干直接得到坐下的官——取被合住的丁（火）
    expect(nobleLikes(c)).toEqual([{ element: "火", basis: "noble", char: "戌中丁", positionZh: "月柱自合" }]);
    expect(chartLikes(c).elements).toEqual(chartLikes(c).elements.slice().sort((a, b) => "木火土金水".indexOf(a) - "木火土金水".indexOf(b)));
    expect(new Set(chartLikes(c).elements)).toEqual(new Set(["水", "火", "金"]));
  });
  it("日主本身不当工具；家里没有根、印时才取外面的承载", () => {
    const c = buildMatchChart(MALE_B); // 癸酉 戊午 辛酉 壬辰
    expect(gainToolLikes(c).some((r) => r.positionZh === "日干")).toBe(false);
    expect(carrierLikes(c).map((r) => r.positionZh)).toEqual(["日支本气", "时支本气"]);
    expect(chartLikes(c).elements).toEqual(["土", "金"]);
  });
  it("没有贵点组就没有贵点依据", () => {
    expect(nobleLikes(buildMatchChart(FEMALE_B))).toEqual([]);
  });
  it("合不论化：贵点组取自合得库，不再据化出的五行", () => {
    const c = buildMatchChart(MALE_A);
    expect(c.natal.selfCombines.some((s) => s.ganzhi === "壬戌")).toBe(true);
    expect(nobleCombinesOf(c).map((n) => [n.nobleKind, n.noble.element])).toEqual([["官杀", "火"]]);
    expect(JSON.stringify(findNobleGuardians(c))).not.toMatch(/化[木火土金水]/);
  });
});

describe("原局有", () => {
  it("透 > 本 > 藏；只按字面的字，自合不另记（合不论化）", () => {
    const p = elementPresence(buildMatchChart(MALE_A));
    const st = Object.fromEntries(p.map((x) => [x.element, x.state]));
    expect(st).toEqual({ 木: "本", 火: "藏", 土: "透", 金: "透", 水: "透" });
    expect(p.some((x) => x.state === "化")).toBe(false);
    expect(p.flatMap((x) => x.whereZh).some((w) => w.includes("自合") || w.includes("化"))).toBe(false);
  });
  it("只在藏干的标「藏」，仍算有", () => {
    const p = elementPresence(buildMatchChart(MALE_B));
    expect(p.find((x) => x.element === "木")).toMatchObject({ state: "藏", whereZh: ["时支辰藏乙"] });
    expect(presentIn(p, "木")).toBe(true);
  });
});

describe("旺（地支本位分量）", () => {
  it("月支、时支本气为旺；只在藏干的不压过本气", () => {
    const c = buildMatchChart(MALE_C); // 庚午 己卯 己卯 己巳
    expect(elementWeights(c).total).toEqual({ 木: 51, 火: 49, 土: 49, 金: 48, 水: 0 });
    expect(strongElements(c).elements).toEqual(["木", "火"]);
  });
  it("分量拉开时只取一种", () => {
    expect(strongElements(buildMatchChart(MALE_B)).elements).toEqual(["土"]);
  });
  it("最多两种", () => {
    for (const p of [MALE_A, MALE_B, FEMALE_A, FEMALE_B, MALE_C]) expect(strongElements(buildMatchChart(p)).elements.length).toBeLessThanOrEqual(2);
  });
});
