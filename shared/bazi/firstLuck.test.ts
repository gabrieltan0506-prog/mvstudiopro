import { describe, expect, it } from "vitest";
import { buildBaziChart, getYearsContext } from "./chart";
import {
  buildBaziChartFromPillars,
  getYearsContextFromPillars,
} from "./fromPillars";
import { getMonthsContext } from "./months";
import { getBirthQimenYears } from "./qimenYears";
import {
  getTimingContext,
  luckHalfOf,
  luckLayersOf,
  luckPartsInEffect,
  monthAsLuckBrief,
} from "./timing";
import { monthAsLuckPillar } from "./luck";

const make = () =>
  buildBaziChart({
    year: 2018,
    month: 9,
    day: 12,
    hour: 10,
    minute: 0,
    gender: "female",
    timezoneOffsetMinutes: 480,
    trueSolarTime: false,
    autoChinaDst: true,
  });
const point = { ganzhiYear: 2019 };

describe("月柱代运必须能核实首步", () => {
  it("原运表闰日22时分界，交运前一秒仍为月柱", () => {
    const b = make();
    const cut = Date.parse("2020-02-29T22:00:00+08:00");
    const before = luckLayersOf(b, { utcMs: cut - 1000 });
    expect(before.segments[0].monthAsLuck).toBe(true);
    expect(before.layers).toEqual([
      { position: "luck", stem: "辛", branch: "酉" },
    ]);
    expect(luckLayersOf(b, { utcMs: cut }).layers).toEqual([
      { position: "luck", stem: "庚", branch: "申", only: "stem" },
    ]);
    expect(
      getBirthQimenYears(b, { year: 2020 }).years[0].segments.map(s => [
        s.monthAsLuck,
        s.luck?.step,
        s.readings.map(r => r.luck?.symbol),
      ])
    ).toEqual([
      [true, undefined, ["辛", "酉"]],
      [undefined, 1, ["庚"]],
    ]);
  });
  it.each(["精确", "仅知年份"])(
    "截去首步，%s表不补童限，表内已知年仍可核对",
    mode => {
      const b = make();
      b.luck.steps.shift();
      if (mode === "仅知年份") for (const s of b.luck.steps) s.startLocal = "";
      expect(luckHalfOf(b, point).status).toBe("noLuck");
      expect(luckPartsInEffect(b, point).status).toBe("noLuck");
      expect(monthAsLuckBrief(b)).toBeNull();
      expect(monthAsLuckPillar(b)).toBeNull();
      expect(getTimingContext(b, { year: 2019 }).lucks).toEqual([]);
      for (const v of [
        ...getYearsContext(b, { year: 2019 }),
        ...getMonthsContext(b, 2019),
      ]) {
        expect(v.beforeFirstLuck).toBe(false);
        expect(v.monthAsLuck).toBeNull();
        expect(v.luckLayers).toEqual([]);
        expect(v.luckSegments.some(s => s.monthAsLuck)).toBe(false);
      }
      expect(() => getBirthQimenYears(b, { year: 2019 })).toThrow(/首步|缺段/);
      expect(
        getBirthQimenYears(b, { year: 2032 }).years[0].segments[0].luck?.step
      ).toBe(2);
    }
  );
  it("截表重新编号，首行仍须符合月柱顺逆", () => {
    const b = make();
    b.luck.steps.shift();
    b.luck.steps.forEach((s, i) => (s.step = i + 1));
    expect(monthAsLuckPillar(b)).toBeNull();
    expect(getTimingContext(b, { year: 2029 }).lucks).toEqual([]);
    expect(() => getBirthQimenYears(b, { year: 2019 })).toThrow(/首步/);
    const forward = make();
    forward.luck.direction = "forward";
    expect(() => luckHalfOf(forward, point)).toThrow(/不连续/);
    forward.luck.steps.length = 1;
    expect(luckHalfOf(forward, point).status).toBe("noLuck");
  });
  it("旧表未写首步编号，不补首运前，已有日期仍按原运表", () => {
    const b = make();
    Reflect.deleteProperty(b.luck.steps[0], "step");
    expect(getYearsContext(b, { year: 2019 })[0].monthAsLuck).toBeNull();
    expect(
      getMonthsContext(b, 2019).every(m => m.luckLayers.length === 0)
    ).toBe(true);
    expect(() => getBirthQimenYears(b, { year: 2019 })).toThrow(/首步/);
    expect(getYearsContext(b, { year: 2032 })[0].luck?.step).toBe(2);
  });
  it("缺中间一步，不把上一运延长到二十年", () => {
    const b = make();
    const [missing] = b.luck.steps.splice(1, 1);
    for (const fn of [
      () => getBirthQimenYears(b, { year: 2032 }),
      () => getYearsContext(b, { year: 2032 }),
      () => getMonthsContext(b, 2032),
      () => luckLayersOf(b, { ganzhiYear: 2032 }),
    ])
      expect(fn).toThrow(/不连续/);
    const renumbered = structuredClone(b);
    renumbered.luck.steps.forEach((s, i) => (s.step = i + 1));
    expect(() => getBirthQimenYears(renumbered, { year: 2032 })).toThrow(
      /不连续/
    );
    b.luck.steps.splice(1, 0, missing);
    expect(
      getBirthQimenYears(b, { year: 2032 }).years[0].segments[0].luck?.step
    ).toBe(2);
  });
  it("四柱给表的序号一不代表首运，表前一年即使同干也不推定进气", () => {
    const b = make();
    const c = buildBaziChartFromPillars({
      pillars: {
        year: "戊戌",
        month: "辛酉",
        day: b.pillars.day.ganzhi,
        hour: b.pillars.hour.ganzhi,
      },
      gender: "female",
      luck: [{ startYear: 2030, ganzhi: "己未" }],
    });
    expect(c.luck.steps[0].step).toBe(1);
    for (const year of [2019, 2029]) {
      const [y] = getYearsContextFromPillars(c, { year });
      expect(y.beforeFirstLuck).toBeNull();
      expect(y.monthAsLuck).toBeNull();
      expect(y.luckEarlyEntry).toBeNull();
      expect(y.luckLayers).toEqual([]);
      expect(getTimingContext(c, { year }).lucks).toEqual([]);
    }
    expect(getYearsContextFromPillars(c, { year: 2032 })[0].luck?.ganzhi).toBe(
      "己未"
    );
  });
});
