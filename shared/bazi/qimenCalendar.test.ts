import { expect, it } from "vitest";
import { questionChart, birthYinSeed, restoreYinPan } from "./yinBirth";
import { termRule } from "./qimenCalendar";
import { dayGanzhiIndex } from "./pillars";
import { getSolarTermsOfYear, SOLAR_TERMS } from "./solarTerms";
import { buildBaziChart } from "./chart";
import { qimenMethods } from "../qimenMethod";

it("三种方法用同一个时刻，各自定局，出生盘和问事盘数字一致", () => {
  const input = buildBaziChart({
    year: 2023,
    month: 2,
    day: 4,
    hour: 11,
    minute: 45,
    gender: "female",
    timezoneOffsetMinutes: 480,
    trueSolarTime: false,
  });
  const values = qimenMethods.map(method => {
    const seed = birthYinSeed(input, method);
    const p = restoreYinPan(
        JSON.parse(JSON.stringify(seed)),
        seed.sourcePillars
      ),
      q = questionChart("2023-02-04T11:45", method);
    expect(p.method).toBe(method);
    expect(p.cells).toEqual(q.cells);
    expect(q.term).toBe("立春");
    if (method !== "yinpan") expect(p.four).toEqual([]);
    return [p.ju, p.timing?.chosen, p.timing?.yuan];
  });
  expect(values).toEqual([
    [8, undefined, undefined],
    [6, "大寒", "下元"],
    [2, "立春", "下元"],
  ]);
  expect(() => questionChart("2023-02-04T11:45", "bad" as never)).toThrow();
});
it("置闰在大雪重复三元，冬至后仍用闰大雪，拆补在冬至立即换局", () => {
  for (const [date, ju, repeated] of [
    ["11", 4, true],
    ["16", 7, true],
    ["21", 1, true],
    ["25", 1, true],
    ["26", 1, false],
  ] as const) {
    const a = questionChart("2024-12-" + date + "T18:00", "zhirun");
    expect([a.ju, a.timing?.repeat, a.dun]).toEqual([
      ju,
      repeated,
      repeated ? "阴" : "阳",
    ]);
  }
  const date = getSolarTermsOfYear(2024)[23];
  const local = (t: number) =>
    new Date(t + 28800000).toISOString().slice(0, 19);
  expect(questionChart(local(date.utcMs - 1000), "chaibu").dun).toBe("阴");
  expect(questionChart(local(date.utcMs + 1000), "chaibu").dun).toBe("阳");
  expect(questionChart(local(date.utcMs + 1000), "zhirun").dun).toBe("阴");
  expect(questionChart("2023-02-04T10:55", "chaibu").pillars[3][1]).toBe("巳");
  expect(questionChart("2023-02-04T10:55", "yinpan").pillars[3][1]).toBe("午");
});
it("1901至2099逐日检查，节序无断点，整十五日以甲己上元换局，闰局只在芒种或大雪", () => {
  let prev: ReturnType<typeof termRule> | undefined;
  const terms = SOLAR_TERMS.map(t => t.name);
  const repeats = new Set<string>();
  for (let t = Date.UTC(1901, 0, 1); t < Date.UTC(2100, 0, 1); t += 86400000) {
    const d = new Date(t),
      y = d.getUTCFullYear(),
      m = d.getUTCMonth() + 1,
      k = d.getUTCDate();
    const cur = termRule("zhirun", t, { year: y, month: m, day: k });
    if (prev) {
      const change = prev.chosen !== cur.chosen || prev.repeat !== cur.repeat;
      if (change !== (dayGanzhiIndex(y, m, k) % 15 === 0))
        throw Error(d.toISOString());
      if (change) {
        if (cur.repeat) {
          if (cur.chosen !== prev.chosen || prev.repeat)
            throw Error(d.toISOString());
          repeats.add(cur.chosen);
        } else if (terms[(terms.indexOf(prev.chosen) + 1) % 24] !== cur.chosen)
          throw Error(d.toISOString());
      }
    }
    prev = cur;
  }
  expect(Array.from(repeats).sort()).toEqual(["大雪", "芒种"].sort());
});

import { getBirthQimenYears } from "./qimenYears";
it("未起运以月柱两字对照，提前进气取新运，年支不改生时盘", () => {
  const c = buildBaziChart({
    year: 2024,
    month: 8,
    day: 19,
    hour: 10,
    minute: 0,
    gender: "female",
    timezoneOffsetMinutes: 480,
    trueSolarTime: false,
  });
  for (const m of qimenMethods) {
    const { pan, years } = getBirthQimenYears(
      c,
      { fromYear: 2026, toYear: 2028 },
      m
    );
    expect(years[0].segments[0].readings.map(v => v.luck?.symbol)).toEqual([
      "壬",
      "申",
    ]);
    expect(years[1].segments[0].earlyEntry).toBeTruthy();
    expect(years[1].segments[0].readings[0].luck?.symbol).toBe("辛");
    expect(pan.cells).toEqual(questionChart("2024-08-19T10:00", m).cells);
  }
});

it("交运前一年地支引动进气，次年立春不跳回旧运", () => {
  const c = buildBaziChart({
    year: 1983,
    month: 11,
    day: 19,
    hour: 10,
    minute: 0,
    gender: "male",
    timezoneOffsetMinutes: 480,
  });
  for (const method of qimenMethods) {
    const [year] = getBirthQimenYears(c, { year: 2027 }, method).years;
    expect(
      year.segments.map(s => [
        s.luck?.ganzhi,
        s.readings[0].luck?.symbol,
        !!s.earlyEntry,
      ])
    ).toEqual([
      ["戊午", "戊", true],
      ["戊午", "戊", false],
    ]);
  }
});
it("自动校正时拒绝夏令时跳时或重复时刻，超出运表时不重复末运", () => {
  for (const [month, day, hour] of [
    [4, 14, 2],
    [9, 15, 1],
  ]) {
    const c = buildBaziChart({
      year: 1991,
      month,
      day,
      hour,
      minute: 30,
      gender: "female",
      autoChinaDst: true,
    });
    expect(() => birthYinSeed(c)).toThrow("夏令时");
  }
  const c = buildBaziChart({
    year: 1901,
    month: 8,
    day: 19,
    hour: 10,
    minute: 0,
    gender: "female",
  });
  expect(() => getBirthQimenYears(c, { year: 2093 })).toThrow("超出已排大运");
  const seed = birthYinSeed(c, "chaibu");
  expect(() =>
    restoreYinPan(
      { ...seed, rule: { current: "大雪", chosen: "大雪", repeat: false } },
      seed.sourcePillars
    )
  ).toThrow("月柱");
});
