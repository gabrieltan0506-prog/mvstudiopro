import { describe, expect, it } from "vitest";
import { buildBaziChart } from "../../../../shared/bazi";
import { buildCalendar, luckEnd, type LuckStep } from "./calendar";
import { observe, combine } from "./indicators";
import { natalOf } from "./structure";
import { auditEngine, buildEngine, buildReaderEngine } from "./index";

// 合成逆排盘。首运日恰在闰日，20 年后须保留原盘给出的 2 月 29 日。
const chart = buildBaziChart({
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
const pillars = Object.values(chart.pillars).map(p => p.ganzhi);
const steps: LuckStep[] = chart.luck.steps.map(l => ({
  ...(l.step === 1 ? { step: l.step } : {}),
  start: l.startLocal.slice(0, 10),
  pillar: l.ganzhi,
}));
const calendar = (luck: LuckStep[], startMonth = "2019-05") =>
  buildCalendar({ startMonth, pillars, luck }, "basic");

describe("童限证据与运层计分", () => {
  it("月柱代运不能与自身伏吟或靠代运身份补中性证据", () => {
    const n = natalOf(["辛卯", "壬辰", "辛丑", "甲午"]);
    const annual = observe(n, "annual", "壬辰");
    const luck = observe(n, "luck", "壬辰", [annual.external], "壬辰");
    expect(luck.hits).toEqual([]);
    expect(annual.hits.some(h => h.text.includes("與月支伏吟"))).toBe(true);
    const month = observe(n, "monthFlow", "癸卯", [annual.external]);
    const day = observe(n, "daily", "乙丑");
    expect(combine(luck, annual, month, day)).toBeNull();
  });

  it("原局月柱自合不能重复算成运自合，流年、流月、流日不论自合", () => {
    const n = natalOf(["乙未", "戊子", "戊午", "戊午"]);
    const luck = observe(n, "luck", "戊子", [], "戊子");
    expect(luck.hits.some(h => h.text.includes("自合"))).toBe(false);
    expect(luck.hits.some(h => h.text.includes("與日干伏吟"))).toBe(true);
    for (const layer of ["annual", "monthFlow", "daily"] as const) {
      expect(observe(n, layer, "戊子").hits.some(h => h.text.includes("自合"))).toBe(false);
    }
  });

  it("月柱两字各有实际作用，合在一个运层计分，闰日交运只换运层", () => {
    const audit = auditEngine(
      { startMonth: "2019-05", pillars, luck: steps.slice(0, 2) },
      "basic"
    );
    const rows = audit.days.filter(
      d => d.date >= "2020-02-28" && d.date <= "2020-03-01"
    );
    expect(rows.map(d => d.date)).toEqual([
      "2020-02-28",
      "2020-02-29",
      "2020-03-01",
    ]);
    const [before, entry, after] = rows.map(d => d.layers);
    const hits = before.luck.hits.map(h => h.text);
    expect(hits).toContain("運酉半合時巳");
    expect(hits).toContain("日丁克運辛");
    expect(before.luck.balance).toBeCloseTo(2 / 3);
    expect(entry.luck.external).toMatchObject({
      stem: "庚",
      branch: "申",
      only: "stem",
    });
    expect(after.luck.external).toEqual(entry.luck.external);
    expect(entry.annual.external).toMatchObject({ stem: "庚", branch: "子" });
    expect(before.annual.external).toEqual(entry.annual.external);
    for (const { layers, score } of rows) {
      const raw =
        50 +
        17 * layers.luck.balance +
        17 * layers.annual.balance +
        9 * layers.month.balance +
        7 * layers.day.balance;
      expect(score).toBe(Math.round(Number(raw.toFixed(10))));
    }
  });

  it("首步标识不能替代相邻月柱、同方向和连续运表", () => {
    // 月柱辛酉，前后两步内部均相邻，第一组跳过庚申，第二组转向。
    for (const [first, second] of [
      ["己未", "戊午"],
      ["庚申", "辛酉"],
    ]) {
      expect(() =>
        calendar([
          { ...steps[0], pillar: first },
          { ...steps[1], pillar: second },
        ])
      ).toThrow("首運與月柱不符");
    }
    expect(() =>
      calendar([steps[0], { ...steps[1], start: "2030-03-01" }])
    ).toThrow("交運表不連續");
  });

  it("首运后的覆盖缺口不能再用月柱补足", () => {
    expect(() => calendar([steps[0]], "2028-09")).toThrow(
      "大運表未覆蓋全部流月"
    );
  });
});

describe("原盘首步闰日与显式序号", () => {
  it("全表按首运锚定，平年截日不能吞掉二十年后的闰日", () => {
    expect(steps.slice(0, 3).map(s => s.start)).toEqual([
      "2020-02-29",
      "2030-02-28",
      "2040-02-29",
    ]);
    const first = calendar(steps)[0].phases[0];
    expect(first).toMatchObject({ luck: "辛酉", active: "辛酉", early: false });
    const phases = calendar(steps, "2039-12").flatMap(m => m.phases);
    expect(phases.find(p => p.endExclusive === "2040-02-29")?.luck).toBe(
      "己未"
    );
    expect(phases.find(p => p.start === "2040-02-29")?.luck).toBe("戊午");
  });

  it("旧表逐步截到二月二十八日，沿用原表的交运日", () => {
    const legacy = steps.slice(0, 3).map(({ pillar, start }) => ({
      pillar,
      start: start.replace("2040-02-29", "2040-02-28"),
    }));
    const phases = calendar(legacy, "2039-12").flatMap(m => m.phases);
    expect(phases.find(p => p.start === "2040-02-28")?.luck).toBe("戊午");
  });

  it("已有首步标识时，后续显式步号不能重复或跳号", () => {
    for (const step of [1, 3])
      expect(() => calendar([steps[0], { ...steps[1], step }])).toThrow(
        "交運表不連續"
      );
  });
});

describe("末运日期与混合表", () => {
  const legacy = steps.slice(0, 4).map(({ pillar, start }) => ({
    pillar,
    start: start.replace("2040-02-29", "2040-02-28"),
  }));
  it("无下一步时，原表从首运推算，旧表按已记录的截日顺延", () => {
    expect(luckEnd(steps.slice(0, 2), 1)).toBe("2040-02-29");
    expect(luckEnd(steps.slice(0, 4), 3)).toBe("2060-02-29");
    expect(luckEnd(legacy, 3)).toBe("2060-02-28");
  });
  it("拒绝逐步截日后又突然恢复闰日的混合表，以及标为原盘的旧表", () => {
    expect(() => calendar([...legacy, steps[4]], "2039-12")).toThrow(
      "交運表不連續"
    );
    expect(() => calendar([steps[0], ...legacy.slice(1)])).toThrow(
      "交運表不連續"
    );
  });
});

it("童限缺据日保留日期，不用流月流日生成星分和行动，跨年恢复不串日", () => {
  const c = buildBaziChart({
    year: 2011,
    month: 4,
    day: 16,
    hour: 6,
    minute: 45,
    gender: "male",
    trueSolarTime: false,
    timezoneOffsetMinutes: 480,
  });
  const input = {
    pillars: c.pillarNames.map(k => c.pillars[k].ganzhi),
    luck: c.luck.steps.map(s => ({
      step: s.step,
      start: s.startLocal.slice(0, 10),
      pillar: s.ganzhi,
    })),
    startMonth: "2012-03",
  };
  const audit = auditEngine(input, "basic").days;
  expect(audit[0].score).toBeNull();
  expect(audit.some(d => d.score !== null)).toBe(true);
  for (const result of [
    buildEngine(input, "basic"),
    buildReaderEngine(input),
  ]) {
    const days = result.months.flatMap(m => m.days);
    expect(days.map(d => [d.date, d.score])).toEqual(
      audit.map(d => [d.date, d.score])
    );
    const focus = new Set(
      result.months.flatMap(m => m.attention.map(a => a.start))
    );
    for (const d of days) {
      if (d.score === null) {
        expect(d.rating).toBeNull();
        expect(d.plan).toBeNull();
        expect(focus.has(d.date)).toBe(false);
      } else {
        expect(d.rating?.score).toBeGreaterThan(0);
        expect(d.plan?.action).toBeTruthy();
      }
    }
  }
});

it("交运所属流年只决定进气，旧表、首运、正式交运日各自保留", () => {
  const old: LuckStep[] = [
    { step: 1, start: "2013-02-04", pillar: "丙子" },
    { start: "2023-02-04", pillar: "丁丑" },
  ];
  const fresh = old.map((s, i) => ({ ...s, transitionYear: i ? 2022 : 2013 }));
  const at = (steps: LuckStep[], date: string) =>
    calendar(steps, "2021-05")
      .flatMap(m => m.phases)
      .find(p => p.start <= date && date < p.endExclusive);
  expect(at(old, "2021-09-01")).toMatchObject({ active: "子", early: false });
  expect(at(fresh, "2021-09-01")).toMatchObject({ active: "丁", early: true });
  expect(at(fresh, "2023-02-03")).toMatchObject({ active: "丁", early: true });
  expect(at(fresh, "2023-02-04")).toMatchObject({ active: "丁", early: false });
  expect(() => calendar([old[0], fresh[1]], "2021-05")).toThrow(
    "交運流年記錄不全"
  );
  expect(() => calendar([fresh[0], old[1]], "2021-05")).toThrow(
    "交運流年記錄不全"
  );
  for (const y of [2021, 2024, 2022.5])
    expect(() =>
      calendar([fresh[0], { ...fresh[1], transitionYear: y }], "2021-05")
    ).toThrow("交運流年與日期不符");
  const leap = steps.map(s => ({
    ...s,
    transitionYear: Number(s.start.slice(0, 4)),
  }));
  expect(calendar(leap)).toEqual(calendar(steps));
  expect(() =>
    calendar([{ ...leap[0], transitionYear: 2019 }, ...leap.slice(1)])
  ).toThrow("交運流年與日期不符");
});
