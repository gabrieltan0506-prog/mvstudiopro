/**
 * 从库中出（1.7.0，站长 2026-12-04 定案）。夹具全部为自编四柱（虚构）。
 */
import { describe, expect, it } from "vitest";
import { buildBaziChart, getYearsContext } from "./chart";
import { detectFromTomb, TOMB_ORIGIN_STEM } from "./fromTomb";
import { getMonthsContext } from "./months";
import type { PositionedPillar } from "./relations";

const P = (position: string, gz: string): PositionedPillar => ({ position, stem: gz[0] as never, branch: gz[1] as never });
const natal = (...gz: string[]) => ["year", "month", "day", "hour"].map((n, i) => P(n, gz[i]));
const show = (hs: ReturnType<typeof detectFromTomb>) => hs.map((h) => `${h.tomb.branch}<${h.by.position}${h.by.char}:${h.level}`);

describe("从库中出 [站长 2026-12-04 定案]", () => {
  // 原局无木字：日支未为木库（藏乙）
  const N = natal("庚子", "戊子", "己未", "壬申");

  it("四库所藏出处之干：辰癸、未乙、戌丁、丑辛", () => {
    expect(TOMB_ORIGIN_STEM).toEqual({ 辰: "癸", 未: "乙", 戌: "丁", 丑: "辛" });
  });

  it("未藏乙：来乙、卯为必出（certain）；来甲、寅为有关系（related）", () => {
    expect(show(detectFromTomb(N, [P("annual", "乙卯")]))).toEqual(["未<annual乙:certain", "未<annual卯:certain"]);
    expect(show(detectFromTomb(N, [P("annual", "甲寅")]))).toEqual(["未<annual甲:related", "未<annual寅:related"]);
  });

  it("原局本身已有与来字同五行同阴阳的字（来甲而原局有甲或寅）时按必出", () => {
    const withJia = natal("甲子", "戊子", "己未", "壬申");
    const h = detectFromTomb(withJia, [P("luck", "甲寅")]);
    expect(show(h)).toEqual(["未<luck甲:certain", "未<luck寅:certain"]);
    expect(h[0].natalSame).toEqual([{ position: "year", kind: "stem", char: "甲" }]);
    const withYin = natal("庚寅", "戊子", "己未", "壬申");
    expect(show(detectFromTomb(withYin, [P("annual", "甲午")]))).toEqual(["未<annual甲:certain"]);
    // 原局有乙（阴木）不能让来甲（阳木）升档
    const withYi = natal("乙酉", "戊子", "己未", "壬申");
    expect(show(detectFromTomb(withYi, [P("annual", "甲午")]))).toEqual(["未<annual甲:related"]);
  });

  it("地支阴阳按本气：辰藏癸 —— 来子（癸）必出、来亥（壬）有关系；戌藏丁 —— 来午必出、来巳有关系", () => {
    const n = natal("庚辰", "戊寅", "庚戌", "戊寅"); // 无水字、无火字
    expect(show(detectFromTomb(n, [P("annual", "庚子")]))).toEqual(["辰<annual子:certain"]);
    expect(show(detectFromTomb(n, [P("annual", "辛亥")]))).toEqual(["辰<annual亥:related"]);
    expect(show(detectFromTomb(n, [P("annual", "甲午")]))).toEqual(["戌<annual午:certain"]);
    expect(show(detectFromTomb(n, [P("annual", "辛巳")]))).toEqual(["戌<annual巳:related"]);
  });

  it("只判岁运来字对原局库：土字不判；原局位置、岁运之库不当作库", () => {
    expect(detectFromTomb(N, [P("annual", "戊辰")])).toEqual([]);
    expect(detectFromTomb(N, [P("year", "乙卯")])).toEqual([]);
    expect(detectFromTomb(natal("庚子", "戊子", "庚子", "壬午"), [P("annual", "乙未"), P("luck", "甲寅")])).toEqual([]);
  });

  it("接入：流年上下文 fromTomb = 大运 + 流年之字；流月上下文只列流月之字", () => {
    const c = buildBaziChart({ year: 1990, month: 5, day: 15, hour: 10, minute: 30, gender: "male" });
    const n = c.pillarNames.map((k) => ({ position: k, stem: c.pillars[k].stem, branch: c.pillars[k].branch }));
    for (const y of getYearsContext(c, { fromYear: 2020, toYear: 2031 })) {
      const cur = y.luckAfterTransition ?? y.luck;
      const ext: PositionedPillar[] = [];
      if (cur) ext.push({ position: "luck", stem: cur.stem, branch: cur.branch });
      ext.push({ position: "annual", stem: y.annual.stem, branch: y.annual.branch });
      expect(y.fromTomb).toEqual(detectFromTomb(n, ext));
      expect(y.fromTomb.every((h) => h.by.position === "luck" || h.by.position === "annual")).toBe(true);
    }
    for (const m of getMonthsContext(c, 2024)) {
      expect(m.fromTomb).toEqual(detectFromTomb(n, [{ position: "monthFlow", stem: m.monthFlow.stem, branch: m.monthFlow.branch }]));
    }
  });
});
