import { describe, expect, it } from "vitest";
import { BAZI_TIMING_OPTIONS } from "../baziDiagnosis/service";
import { buildMatchChart } from "./index";
import { BAZI_MATCH_TIMING_OPTIONS, horizonYears, relationshipYears, syncYears, timingOf } from "./timingSync";
import { FEMALE_A, FEMALE_B, MALE_B } from "./testCharts";

describe("婚期同步", () => {
  it("同年或相差一年算同步，每个年份只配一次，同年优先", () => {
    expect(syncYears([2027, 2030], [2027, 2031, 2034])).toEqual({ synced: [{ aYear: 2027, bYear: 2027 }, { aYear: 2030, bYear: 2031 }], aOnly: [], bOnly: [2034] });
    expect(syncYears([2028], [2027, 2028])).toEqual({ synced: [{ aYear: 2028, bYear: 2028 }], aOnly: [], bOnly: [2027] });
  });
  it("相差两年不算同步", () => {
    expect(syncYears([2028], [2030])).toEqual({ synced: [], aOnly: [2028], bOnly: [2030] });
  });
  it("已婚不出婚期，只出要留心的年份", () => {
    const t = timingOf("married", [2028, 2030], [2030]);
    expect(t).toEqual({ mode: "married", watchYears: [{ year: 2028, sides: ["a"] }, { year: 2030, sides: ["a", "b"] }] });
    expect(t).not.toHaveProperty("synced");
  });
  it("未婚在谈：带各自年份与同步年份", () => {
    expect(timingOf("dating", [2033], [2034])).toMatchObject({ mode: "dating", synced: [{ aYear: 2033, bYear: 2034 }], aOnly: [], bOnly: [] });
  });
  it("只取起算年起 10 年", () => {
    expect(horizonYears(2026)).toEqual([2026, 2027, 2028, 2029, 2030, 2031, 2032, 2033, 2034, 2035]);
  });
  it("应期年份取自八字诊断的感情信号，且不早于婚龄", () => {
    const years = horizonYears(2026);
    const young = relationshipYears(buildMatchChart(FEMALE_B), years); // 2008 年生
    expect(young.every((y) => y - 2008 >= 22)).toBe(true);
    for (const p of [MALE_B, FEMALE_A]) {
      const ys = relationshipYears(buildMatchChart(p), years);
      expect(ys.every((y) => years.indexOf(y) >= 0)).toBe(true);
    }
    // 门槛放到 0 岁时，年轻盘的年份只会多不会少
    expect(relationshipYears(buildMatchChart(FEMALE_B), years, { minAge: 0 }).length).toBeGreaterThanOrEqual(young.length);
  });
  it("应期选项与八字诊断合成层同值", () => {
    expect(BAZI_MATCH_TIMING_OPTIONS).toEqual(BAZI_TIMING_OPTIONS);
  });
});
