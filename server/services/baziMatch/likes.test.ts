import { describe, expect, it } from "vitest";
import { findNobleGuardians, nobleCombinesOf } from "../../../shared/bazi";
import { buildMatchChart } from "./index";
import { carrierLikes, chartLikes, elementPresence, elementWeights, gainToolLikes, nobleLikes, presentIn, strongElements } from "./likes";
import { FEMALE_A, FEMALE_B, MALE_A, MALE_B, MALE_C } from "./testCharts";
import { chartOf } from "../../../shared/baziRules/testChart";

describe("喜什么（取自做功）", () => {
  it("得财工具字 + 承载 + 贵点（孤字）取并集，依据逐条带上；自合得库算做功（工具字），不当贵点", () => {
    const c = buildMatchChart(MALE_A); // 戊辰 壬戌 辛酉 辛卯
    // 月干壬（伤官）自合得库：合住坐下戌，戌中丁（七杀）直接拿到——壬是得官的工具字（做功）
    expect(gainToolLikes(c).map((r) => `${r.positionZh}${r.char}${r.element}`)).toEqual(["月干壬水", "日支酉金", "时干辛金"]);
    expect(carrierLikes(c).map((r) => `${r.positionZh}${r.char}`)).toEqual(["日支本气酉"]);
    // 不是独阴独阳：没有孤字贵点；自合不当贵点
    expect(nobleLikes(c)).toEqual([]);
    expect(chartLikes(c).elements).toEqual(["金", "水"]);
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
  it("自合不当贵点：引擎不给贵点组与护神", () => {
    const c = buildMatchChart(MALE_A);
    expect(c.natal.selfCombines.some((s) => s.ganzhi === "壬戌")).toBe(true);
    expect(nobleCombinesOf(c)).toEqual([]);
    expect(findNobleGuardians(c)).toEqual([]);
  });
  it("贵点＝独阴独阳的孤字：取孤字的五行", () => {
    // 甲寅 丙寅 甲午 丙子：不计日主，阳六字，阴只有时支子——孤字子（水）
    expect(nobleLikes(chartOf(["甲寅", "丙寅", "甲午", "丙子"], "male"))).toEqual([{ element: "水", basis: "noble", char: "子", positionZh: "时支（决定能走多高的那个关键：不计日主，只有子一个水，其余六字都是木、火）" }]);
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
