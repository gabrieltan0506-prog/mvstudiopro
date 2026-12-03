/**
 * buildBaziChartFromPillars 测试。
 * 夹具全部为自编出生时间经 buildBaziChart 排出的四柱（[S] 自行推导），不使用外部命例。
 */
import { describe, expect, it } from "vitest";
import { buildBaziChart, getYearsContext, type BaziInput } from "./chart";
import {
  BaziPillarsError, buildBaziChartFromPillars, findBirthCandidates, getYearsContextFromPillars, validateFourPillars,
  type FourPillarsText,
} from "./fromPillars";
import { getSolarTermsOfYear } from "./solarTerms";

const chartOf = (over: Partial<BaziInput> = {}) =>
  buildBaziChart({ year: 1990, month: 5, day: 15, hour: 10, minute: 30, gender: "male", ...over });
const textOf = (c: ReturnType<typeof buildBaziChart>): FourPillarsText => ({
  year: c.pillars.year.ganzhi, month: c.pillars.month.ganzhi, day: c.pillars.day.ganzhi, hour: c.pillars.hour.ganzhi,
});

const SAMPLES: Partial<BaziInput>[] = [
  {},
  { year: 1975, month: 1, day: 20, hour: 3, minute: 10, gender: "female" },
  { year: 1988, month: 8, day: 8, hour: 16, minute: 45, gender: "male" },
  { year: 2003, month: 11, day: 30, hour: 21, minute: 5, gender: "female" },
  { year: 2016, month: 2, day: 3, hour: 0, minute: 20, gender: "male" },
];

describe("原局与 buildBaziChart 一致", () => {
  it.each(SAMPLES.map((s) => [JSON.stringify(s), s] as const))("%s", (_k, s) => {
    const c = chartOf(s);
    const f = buildBaziChartFromPillars({ pillars: textOf(c), gender: c.input.gender });
    expect(f.source).toBe("pillars");
    expect(f.pillars).toEqual(c.pillars);
    expect(f.pillarNames).toEqual(c.pillarNames);
    expect(f.dayMaster).toEqual(c.dayMaster);
    expect(f.natal).toEqual(c.natal);
    expect(f.luck.direction).toBe(c.luck.direction);
    // 无法得知的字段一律 null，不填假值
    expect(f.timeBasis).toBeNull();
    expect(f.lunarDate).toBeNull();
    expect(f.jie).toBeNull();
    expect(f.dayPillarDate).toBeNull();
    expect(f.input.gregorian).toBeNull();
    expect(f.luck.offset).toBeNull();
    expect(f.luck.targetJie).toBeNull();
    expect(JSON.parse(JSON.stringify(f))).toEqual(f);
  });
});

describe("由出生年提示反推大运", () => {
  it.each(SAMPLES.map((s) => [JSON.stringify(s), s] as const))("%s", (_k, s) => {
    const c = chartOf(s);
    const f = buildBaziChartFromPillars({ pillars: textOf(c), gender: c.input.gender, birthYear: c.input.gregorian.year });
    expect(["unique", "selectedByHint"]).toContain(f.birthInference.status);
    expect(f.birthInference.chosen?.date).toEqual({ year: c.input.gregorian.year, month: c.input.gregorian.month, day: c.input.gregorian.day });
    expect(f.ganzhiYear).toBe(c.ganzhiYear);
    expect(f.luck.source).toBe("inferred");
    expect(f.luck.steps.map((x) => x.ganzhi)).toEqual(c.luck.steps.map((x) => x.ganzhi));
    f.luck.steps.forEach((x, i) => {
      const real = c.luck.steps[i];
      if (!x.startYearUncertain) expect(x.startYear).toBe(real.startYear);
      else expect(Math.abs(x.startYear - real.startYear)).toBeLessThanOrEqual(1);
      expect(x.relationsWithNatal).toEqual(real.relationsWithNatal);
      expect(x.startLocal).toBeNull();
    });
    // 出生时刻落在反推的时辰窗口内
    const local = c.timeBasis.clockLocal.text.slice(0, 16);
    expect(local >= f.birthInference.chosen!.earliestLocal && local.slice(0, 15) <= f.birthInference.chosen!.latestLocal.slice(0, 15)).toBe(true);
  });

  it("出生年提示可用干支年（立春前出生）", () => {
    const c = chartOf({ year: 1975, month: 1, day: 20, hour: 3, minute: 10, gender: "female" });
    expect(c.ganzhiYear).toBe(1974);
    const f = buildBaziChartFromPillars({ pillars: textOf(c), gender: "female", birthYear: 1974 });
    expect(f.birthInference.chosen?.date.year).toBe(1975);
  });

  it("搜索范围内唯一时无需提示", () => {
    const c = chartOf();
    const f = buildBaziChartFromPillars({ pillars: textOf(c), gender: "male", searchRange: { fromYear: 1960, toYear: 2010 } });
    expect(f.birthInference.status).toBe("unique");
    expect(f.luck.source).toBe("inferred");
  });

  it("多个候选且无提示：不排大运并标记", () => {
    const c = chartOf();
    const cands = findBirthCandidates(textOf(c));
    expect(cands.map((x) => x.date.year)).toEqual([1930, 1990]);
    const f = buildBaziChartFromPillars({ pillars: textOf(c), gender: "male" });
    expect(f.birthInference.status).toBe("ambiguous");
    expect(f.birthInference.chosen).toBeNull();
    expect(f.luck.source).toBe("none");
    expect(f.luck.steps).toEqual([]);
    expect(f.ganzhiYear).toBeNull();
    const y = getYearsContextFromPillars(f, { fromYear: 2020, toYear: 2021 });
    expect(y.map((x) => x.luck)).toEqual([null, null]);
    expect(y.map((x) => x.beforeFirstLuck)).toEqual([null, null]);
    expect(y[0].annual.ganzhi).toBe("庚子");
  });

  it("提示与年柱不符：notFound", () => {
    const c = chartOf();
    const f = buildBaziChartFromPillars({ pillars: textOf(c), gender: "male", birthYear: 1985 });
    expect(f.birthInference.status).toBe("notFound");
    expect(f.birthInference.noteZh).toContain("与年柱");
    expect(f.luck.source).toBe("none");
  });

  it("四柱合法但该轮没有此日（日柱不落在该月）：notFound", () => {
    // 庚午年辛巳月：1990 轮里日柱 庚辰 只出现在 5/15；换一个该月不出现的日柱 甲子（日干甲 → 巳时 己巳）
    const f = buildBaziChartFromPillars({ pillars: { year: "庚午", month: "辛巳", day: "甲子", hour: "己巳" }, gender: "male", birthYear: 1990 });
    const cands = findBirthCandidates({ year: "庚午", month: "辛巳", day: "甲子", hour: "己巳" });
    if (!cands.some((x) => x.ganzhiYear === 1990)) {
      expect(f.birthInference.status).toBe("notFound");
      expect(f.birthInference.noteZh).toContain("没有日柱");
    } else {
      expect(f.birthInference.chosen?.ganzhiYear).toBe(1990);
    }
  });
});

describe("流年上下文与 getYearsContext 一致", () => {
  it("反推大运时逐年结果相同", () => {
    const c = chartOf({ year: 1988, month: 8, day: 8, hour: 16, minute: 45 });
    const f = buildBaziChartFromPillars({ pillars: textOf(c), gender: "male", birthYear: 1988 });
    expect(f.luck.steps.every((s) => !s.startYearUncertain)).toBe(true);
    const a = getYearsContext(c, { fromYear: 1988, toYear: 2040 });
    const b = getYearsContextFromPillars(f, { fromYear: 1988, toYear: 2040 });
    expect(b.map((x) => [x.year, x.luck?.ganzhi ?? null, x.luckAfterTransition?.ganzhi ?? null, x.beforeFirstLuck]))
      .toEqual(a.map((x) => [x.year, x.luck?.ganzhi ?? null, x.luckAfterTransition?.ganzhi ?? null, x.beforeFirstLuck]));
    // 除大运对象本身（四柱盘交运时刻为 null）外，逐年全部字段相同（含后续新增的结构字段）
    // 1.8.1 起：luckSegments 的起止在四柱盘上按公历年近似（null），另行比较当令的一半
    const strip = (x: object) => ({ ...x, luck: null, luckAfterTransition: null, luckSegments: null });
    for (let i = 0; i < a.length; i++) {
      expect(b[i].luckSegments.map((g) => [g.luck?.ganzhi ?? null, g.half])).toEqual(a[i].luckSegments.map((g) => [g.luck?.ganzhi ?? null, g.half]));
    }
    for (let i = 0; i < a.length; i++) expect(strip(b[i])).toEqual(strip(a[i]));
  });

  it("已知大运表：按表排，交运年与 getYearsContext 规则一致", () => {
    const c = chartOf();
    const given = c.luck.steps.slice(0, 4).map((s) => ({ startYear: s.startYear, ganzhi: s.ganzhi }));
    const f = buildBaziChartFromPillars({ pillars: textOf(c), gender: "male", luck: [...given].reverse() });
    expect(f.luck.source).toBe("given");
    expect(f.luck.steps.map((s) => [s.ganzhi, s.startYear, s.endYear])).toEqual(
      given.map((g, i) => [g.ganzhi, g.startYear, i < 3 ? given[i + 1].startYear - 1 : g.startYear + 9]),
    );
    expect(f.luck.steps.map((s) => s.relationsWithNatal)).toEqual(c.luck.steps.slice(0, 4).map((s) => s.relationsWithNatal));
    // 未给出生年也未能唯一反推：虚岁未知
    expect(f.luck.steps[0].startAgeNominal).toBeNull();
    const t = given[1].startYear;
    const y = getYearsContextFromPillars(f, { fromYear: t - 1, toYear: t });
    expect(y[0].luck?.ganzhi).toBe(given[0].ganzhi);
    expect(y[1].luck?.ganzhi).toBe(given[0].ganzhi);
    expect(y[1].luckAfterTransition?.ganzhi).toBe(given[1].ganzhi);
    const before = getYearsContextFromPillars(f, { year: given[0].startYear - 1 });
    expect(before[0].luck).toBeNull();
    expect(before[0].beforeFirstLuck).toBeNull(); // 表可能不从第一步起，无从判断童限
  });

  it("已知大运表 + 出生年：给虚岁", () => {
    const c = chartOf();
    const f = buildBaziChartFromPillars({ pillars: textOf(c), gender: "male", birthYear: 1990, luck: [{ startYear: c.luck.steps[0].startYear, ganzhi: c.luck.steps[0].ganzhi }] });
    expect(f.luck.steps[0].startAgeNominal).toBe(c.luck.steps[0].startAgeNominal);
  });

  it("大运表不合法时报错", () => {
    const c = chartOf();
    expect(() => buildBaziChartFromPillars({ pillars: textOf(c), gender: "male", luck: [{ startYear: 2000, ganzhi: "甲丑" }] }))
      .toThrow(BaziPillarsError);
    expect(() => buildBaziChartFromPillars({ pillars: textOf(c), gender: "male", luck: [{ startYear: 2000, ganzhi: "甲子" }, { startYear: 2000, ganzhi: "乙丑" }] }))
      .toThrow(/重复/);
  });
});

describe("子时与交节", () => {
  it("晚子时（23 点，时干按次日日干）合法且能反推", () => {
    const c = chartOf({ year: 1996, month: 7, day: 9, hour: 23, minute: 30 });
    expect(c.isLateZiHour).toBe(true);
    const v = validateFourPillars(textOf(c));
    expect(v.isLateZiHour).toBe(true);
    const f = buildBaziChartFromPillars({ pillars: textOf(c), gender: "male", birthYear: 1996 });
    expect(f.isLateZiHour).toBe(true);
    expect(f.birthInference.chosen?.earliestLocal).toBe("1996-07-09 23:00");
    expect(f.luck.steps.map((s) => s.ganzhi)).toEqual(c.luck.steps.map((s) => s.ganzhi));
  });

  it("早子时（0 点）", () => {
    const c = chartOf({ year: 1996, month: 7, day: 10, hour: 0, minute: 30 });
    const f = buildBaziChartFromPillars({ pillars: textOf(c), gender: "female", birthYear: 1996 });
    expect(f.isLateZiHour).toBe(false);
    expect(f.birthInference.chosen?.earliestLocal).toBe("1996-07-10 00:00");
    expect(f.birthInference.chosen?.latestLocal).toBe("1996-07-10 00:55");
  });

  it("出生日恰逢交节：时辰窗口只有部分时刻相符", () => {
    const lixia = getSolarTermsOfYear(2001).find((t) => t.name === "立夏")!;
    const [d, tm] = lixia.beijingTime.split(" ");
    const [y, m, day] = d.split("-").map(Number);
    const [h, mi] = tm.split(":").map(Number);
    // 交节后 1 分钟出生（若跨到下一钟点则仍在同一天，足以构成交节日）
    const birth = mi === 59 ? { hour: (h + 1) % 24, minute: 0 } : { hour: h, minute: mi + 1 };
    const c = chartOf({ year: y, month: m, day, ...birth });
    const f = buildBaziChartFromPillars({ pillars: textOf(c), gender: "male", birthYear: y });
    expect(f.birthInference.chosen?.partialWindow).toBe(true);
    expect(f.luck.steps.map((s) => s.ganzhi)).toEqual(c.luck.steps.map((s) => s.ganzhi));
  });
});

describe("四柱校验", () => {
  const ok: FourPillarsText = { year: "庚午", month: "辛巳", day: "庚辰", hour: "辛巳" };
  const err = (p: Partial<FourPillarsText>) => {
    try {
      buildBaziChartFromPillars({ pillars: { ...ok, ...p }, gender: "male" });
    } catch (e) {
      return e as BaziPillarsError;
    }
    throw new Error("应当报错");
  };
  it("合法", () => expect(() => validateFourPillars(ok)).not.toThrow());
  it("非干支字", () => {
    const e = err({ day: "已亥" });
    expect(e).toBeInstanceOf(BaziPillarsError);
    expect(e.code).toBe("ganzhi-invalid");
    expect(e.pillar).toBe("day");
    expect(e.message).toContain("已");
  });
  it("长度不对", () => expect(err({ hour: "辛" }).code).toBe("ganzhi-invalid"));
  it("阴阳不配", () => expect(err({ year: "庚丑" }).message).toContain("阴阳不配"));
  it("月柱不符五虎遁", () => {
    const e = err({ month: "癸巳" });
    expect(e.code).toBe("month-stem-mismatch");
    expect(e.message).toContain("辛巳");
  });
  it("时柱不符五鼠遁", () => {
    const e = err({ hour: "癸巳" });
    expect(e.code).toBe("hour-stem-mismatch");
    expect(e.message).toContain("辛巳");
  });
  it("子时：既不符本日也不符次日日干", () => {
    // 庚日：子时本日为 丙子，次日（辛）为 戊子；甲子 二者皆非
    const e = err({ hour: "甲子" });
    expect(e.code).toBe("hour-stem-mismatch");
    expect(e.message).toContain("戊子");
  });
  it("性别必填", () => {
    expect(() => buildBaziChartFromPillars({ pillars: ok, gender: "x" as never })).toThrow(/性别/);
  });
});
