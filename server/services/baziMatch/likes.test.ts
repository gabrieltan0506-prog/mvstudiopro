import { describe, expect, it } from "vitest";
import { findNobleGuardians, nobleCombinesOf } from "../../../shared/bazi";
import { buildMatchChart } from "./index";
import { carrierLikes, chartLikes, elementPresence, elementWeights, gainToolLikes, nobleLikes, presentIn, strongElements } from "./likes";
import { FEMALE_A, FEMALE_B, MALE_A, MALE_B, MALE_C } from "./testCharts";

describe("喜什么（取自做功）", () => {
  it("得财工具字 + 承载 + 贵点三处取并集，依据逐条带上", () => {
    const c = buildMatchChart(MALE_A); // 戊辰 壬戌 辛酉 辛卯
    expect(gainToolLikes(c).map((r) => `${r.positionZh}${r.char}${r.element}`)).toEqual(["日支酉金", "时干辛金"]);
    expect(carrierLikes(c).map((r) => `${r.positionZh}${r.char}`)).toEqual(["日支本气酉"]);
    expect(nobleLikes(c)).toEqual([{ element: "火", basis: "noble", char: "戌中丁", positionZh: "月柱自合" }]);
    expect(chartLikes(c).elements).toEqual(["火", "金"]);
  });
  it("日主本身不当工具；家里没有根、印时才取外面的承载", () => {
    const c = buildMatchChart(MALE_B); // 癸酉 戊午 辛酉 壬辰
    expect(gainToolLikes(c).some((r) => r.positionZh === "日干")).toBe(false);
    expect(carrierLikes(c).map((r) => r.positionZh)).toEqual(["日支本气", "时支本气"]);
    expect(chartLikes(c).elements).toEqual(["土", "金"]);
  });
  it("没有合化出财官的自合就没有贵点", () => {
    expect(nobleLikes(buildMatchChart(FEMALE_B))).toEqual([]);
  });
  it("抽出 nobleCombinesOf 后，护神查找照旧以它为贵点组", () => {
    const c = buildMatchChart(MALE_A);
    expect(nobleCombinesOf(c).map((n) => `${n.noble.labelZh}/${n.nobleKind}`)).toEqual(["壬戌自合（壬合戌中丁）化木/财"]);
    for (const g of findNobleGuardians(c)) expect(nobleCombinesOf(c).some((n) => n.noble === g.noble || n.noble.labelZh === g.noble.labelZh)).toBe(true);
  });
});

describe("原局有", () => {
  it("透 > 本 > 化 > 藏；同柱自合化出的算有", () => {
    const p = elementPresence(buildMatchChart(MALE_A));
    const st = Object.fromEntries(p.map((x) => [x.element, x.state]));
    expect(st).toEqual({ 木: "本", 火: "藏", 土: "透", 金: "透", 水: "透" });
    expect(p.find((x) => x.element === "木")!.whereZh).toContain("壬戌自合（壬合戌中丁）化木");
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
