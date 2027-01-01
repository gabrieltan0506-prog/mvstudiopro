import { describe, it, expect } from "vitest";
import { buildBaziChart, type BaziInput } from "./chart";
import { getSolarTermsOfYear } from "./solarTerms";
import {
  birthYinSeed,
  restoreYinPan,
  questionChart,
  projectYinPeriod,
  yinAt,
} from "./yinBirth";
const chart = (p: Partial<BaziInput> = {}) =>
  buildBaziChart({
    year: 1980,
    month: 12,
    day: 24,
    hour: 23,
    minute: 26,
    gender: "male",
    timezoneOffsetMinutes: 480,
    trueSolarTime: false,
    autoChinaDst: false,
    splitZiHour: true,
    ...p,
  });
describe("道家阴盘 · 四数定局", () => {
  it("W14 例18，八字保留晚子时，生时盘另按子初换日", () => {
    const c = chart(),
      seed = birthYinSeed(c);
    expect(c.pillars.day.ganzhi).toBe("辛未");
    expect(seed.pillars).toEqual(["庚申", "戊子", "壬申", "庚子"]);
    const pan = restoreYinPan(seed, seed.sourcePillars);
    expect([pan.four, pan.sum, pan.dun, pan.ju]).toEqual([
      [9, 11, 19, 1],
      40,
      "阳",
      4,
    ]);
    expect([
      pan.locate("壬"),
      pan.locate("庚"),
      pan.chief,
      pan.cells[pan.chief].star,
      pan.gate,
      pan.cells[pan.gate].door,
    ]).toEqual([3, 1, 6, "柱", 4, "惊"]);
    expect(pan.cells).toEqual(questionChart("1980-12-24T23:26").cells);
    const normal = birthYinSeed(chart({ splitZiHour: false }));
    expect(restoreYinPan(normal, normal.sourcePillars).cells).toEqual(
      pan.cells
    );
  });
  it("提前五分钟只改奇门时辰，子初推进农历日", () => {
    for (const hour of [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22]) {
      const a = birthYinSeed(chart({ hour, minute: 54 })),
        b = birthYinSeed(chart({ hour, minute: 55 })),
        c = birthYinSeed(chart({ hour: hour + 1, minute: 0 }));
      expect(a.pillars[3]).not.toBe(b.pillars[3]);
      expect(b.pillars).toEqual(c.pillars);
      expect(b.lunarDay).toBe(hour === 22 ? 19 : 18);
      expect(restoreYinPan(b, b.sourcePillars).cells).toEqual(
        restoreYinPan(c, c.sourcePillars).cells
      );
    }
  });
  it("冬夏至按同一真实瞬间划界，闰月按月数，整除取九", () => {
    for (const [name, after] of [
      ["夏至", "阴"],
      ["冬至", "阳"],
    ]) {
      const k = getSolarTermsOfYear(2026).find(t => t.name === name)!.utcMs;
      const basis = chart().timeBasis;
      expect(yinAt({ ...basis, utcMs: k - 1 }).dun).not.toBe(after);
      expect(yinAt({ ...basis, utcMs: k }).dun).toBe(after);
    }
    expect(questionChart("2023-03-23T10:30")).toMatchObject({
      four: [4, 2, 2, 6],
      ju: 5,
    });
    expect(questionChart("2002-02-16T08:00").ju).toBe(9);
  });
  it("继承夏令时与真太阳时校正，不重复折算", () => {
    const local = { year: 1991, month: 8, day: 19, hour: 9, minute: 30 };
    const corrected = birthYinSeed(
      chart({ ...local, timezoneOffsetMinutes: undefined, autoChinaDst: true })
    );
    expect(corrected.dst).toBe(true);
    expect(corrected.pillars).toEqual(
      birthYinSeed(chart({ ...local, hour: 8 })).pillars
    );
    const solar = birthYinSeed(
      chart({ hour: 0, minute: 2, trueSolarTime: true, longitude: 87.6 })
    );
    expect(solar.solar).toBe(true);
    expect(solar.lunarDay).toBe(17);
    expect(solar.pillars[2]).toBe("庚午");
  });
  it("W09 2007 年例，次年子入坎，冲离宫。只投影，不重排原盘", () => {
    const pan = questionChart("2007-07-04T14:39");
    const a = projectYinPeriod(pan, "丁亥", "乙"),
      b = projectYinPeriod(pan, "戊子", "巳");
    expect([
      a.self,
      a.yearBranch.n,
      b.self,
      b.yearBranch.n,
      b.yearBranch.opposesSelf,
      b.luck?.n,
    ]).toEqual([9, 6, 9, 1, true, 4]);
    expect(a.luck?.n).toBe(pan.locate("乙"));
    expect(pan.cells).toEqual(questionChart("2007-07-04T13:59").cells);
  });
  it("无效日期、流派标记、跨人干支或伪造换日均拒绝", () => {
    const s = birthYinSeed(chart());
    for (const v of [
      { method: "other" },
      { pillars: [...s.pillars.slice(0, 2), "甲子", "庚子"] },
      { lunarDay: 0 },
      { advanced: true },
      { zi: false },
    ]) {
      expect(() =>
        restoreYinPan({ ...s, ...v } as typeof s, s.sourcePillars)
      ).toThrow();
    }
    expect(() => questionChart("2026-02-29T11:34")).toThrow();
    expect(() => birthYinSeed({ ...chart(), timeBasis: null! })).toThrow();
  });
});

it("王氏第七讲四数按春节换年，四柱按立春，交界两方向分别校验", () => {
  const early = questionChart("2023-01-28T12:00");
  const late = questionChart("2026-02-10T12:00");
  expect([early.pillars[0], early.four[0]]).toEqual(["壬寅", 4]);
  expect([late.pillars[0], late.four[0]]).toEqual(["丙午", 6]);
  expect(questionChart("2006-03-03T18:00")).toMatchObject({
    four: [11, 2, 4, 10],
    sum: 27,
    ju: 9,
  });
});

it("同干不重复计刑墓，同宫不同干分开取，值符甲和乙依第十讲看坤", () => {
  const a = questionChart("2026-02-01T02:00");
  const b = questionChart("2026-02-01T20:00");
  for (const [p, n, g] of [
    [a, 8, "庚"],
    [b, 4, "壬"],
  ] as const) {
    expect(p.marks(n, g)).toContain("击刑");
    expect(p.marks(n, g)).not.toContain("入墓");
  }
  const c = questionChart("2026-02-04T20:00");
  expect(c.marks(2, "甲")).toContain("入墓");
  expect(c.marks(2, "己")).toContain("击刑");
  expect(c.marks(2, "乙")).toContain("入墓");
  expect(c.marks(6, "乙")).not.toContain("入墓");
});
