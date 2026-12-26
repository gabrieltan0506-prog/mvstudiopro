import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { buildBaziChart, birthYinSeed } from "../../../shared/bazi";
import { projectYinPeriod, restoreYinPan } from "../../../shared/bazi/yinBirth";
import { qimenMethods, type QimenMethod } from "../../../shared/qimenMethod";
import { checkLibraries } from "./dossier";
import { createFullReport, type Report } from "./report";
import { interactiveView } from "./interactive";

const read = (key: string) =>
  JSON.parse(
    readFileSync(
      new URL("./" + key + "/" + key + ".json", import.meta.url),
      "utf8"
    )
  );
const lib = checkLibraries(read("seasons"), read("prevention"));
const subjectId = "grid-private-owner";
const actor = { role: "user" as const, subjectId };
const issueDay = "2026-12-26";

function example(method: QimenMethod, late = false) {
  const chart = buildBaziChart({
    ...(late
      ? { year: 2021, month: 8, day: 19, hour: 22, minute: 56 }
      : { year: 2023, month: 2, day: 4, hour: 11, minute: 45 }),
    gender: "female",
    timezoneOffsetMinutes: 480,
    trueSolarTime: false,
    autoChinaDst: true,
  });
  const seed = birthYinSeed(chart, method);
  const input = {
    subjectId,
    startMonth: "2026-12",
    birthPan: { subjectId, seed },
    pillars: chart.pillarNames.map(k => chart.pillars[k].ganzhi),
    luck: chart.luck.steps.map(l => ({
      step: l.step,
      start: l.startLocal.slice(0, 10),
      pillar: l.ganzhi,
    })),
  };
  return {
    report: createFullReport(actor, input, lib),
    pan: restoreYinPan(seed, input.pillars),
  };
}

it("三法分别用真实生时起局，跨年不换盘，童限干支均逐字投宫", () => {
  for (const method of qimenMethods) {
    const { report, pan } = example(method);
    const view = interactiveView(report, { issueDay });
    const base = view.years[0].birthReading!.grid!;
    expect(base).toMatchObject({
      method,
      ju: { yinpan: 8, zhirun: 6, chaibu: 2 }[method],
      dun: "阳",
      pillars: ["癸卯", "甲寅", "癸巳", "戊午"],
      chief: pan.chief,
      gate: pan.gate,
      day: pan.locate("癸"),
      hour: pan.locate("戊"),
    });
    expect(base.cells.map(c => c.n)).toEqual([4, 9, 2, 3, 5, 7, 8, 1, 6]);
    expect(base.cells[4]).toMatchObject({
      ground: pan.center,
      sky: "",
      star: "",
      god: "",
      door: "",
    });
    for (const c of base.cells.filter(c => c.n !== 5)) {
      const { phase, ...rest } = pan.cells[c.n];
      expect(c).toEqual(rest);
    }
    expect(base.cells.filter(c => c.void).map(c => c.n)).toEqual([8, 1]);
    expect(base.cells.find(c => c.horse)?.n).toBe(2);
    expect(view.years[0].birthReading!.rows[0].start).toBe(issueDay);
    for (const y of view.years) {
      expect(y.birthReading!.grid).toEqual(base);
      for (const r of y.birthReading!.rows) {
        const points = Array.from(r.active, c =>
          projectYinPeriod(pan, y.pillar, c)
        );
        expect(r.palaces).toEqual({
          luck: points.map(p => p.luck!.n),
          yearStem: points[0].yearStem.n,
          yearBranch: points[0].yearBranch.n,
        });
      }
    }
    expect(view.years[0].birthReading!.rows[0].palaces!.luck).toEqual([
      pan.chief,
      8,
    ]);
    expect(JSON.stringify(view.years)).not.toMatch(
      /grid-private-owner|2023-02-04|11:45|birthPan|sourcePillars|lunarDay|utcMs|longitude/
    );
  }
});

it("阴盘提前交时跨子初，原八字与奇门日时柱分开，交运年仍用出生盘", () => {
  const { report } = example("yinpan", true);
  const view = interactiveView(report, { issueDay });
  expect(view.analysis.cards.map(c => c.pillar)).toEqual([
    "辛丑",
    "丙申",
    "己亥",
    "乙亥",
  ]);
  const birth = view.years.find(y => y.year === 2027)!.birthReading!;
  expect(birth.grid).toMatchObject({
    pillars: ["辛丑", "丙申", "庚子", "丙子"],
    day: 2,
    hour: 8,
    chief: 7,
    gate: 2,
  });
  expect(
    birth.rows.map(r => [r.start, r.active, r.palaces!.luck.length])
  ).toEqual([
    ["2027-02-04", "丙申", 2],
    ["2027-11-24", "丁", 1],
  ]);
});

it("旧档无图保留原文，缺宫混盘或改动落宫拒绝，私库附带值不进入阅读投影", () => {
  const { report } = example("zhirun");
  const saved = () => JSON.parse(JSON.stringify(report));
  const legacy = saved();
  for (const y of legacy.years) {
    delete y.birthReading.grid;
    for (const row of y.birthReading.rows) delete row.palaces;
  }
  const old = interactiveView(legacy, { issueDay }).years[0].birthReading!;
  expect(old.natal).toContain("置闰法");
  expect(old.grid).toBeUndefined();
  expect(old.rows[0].palaces).toBeUndefined();
  const extra = saved();
  const b = extra.years[0].birthReading;
  b.grid.seed = "test-private";
  b.grid.cells[0].location = "test-private";
  b.rows[0].palaces.subjectId = "test-private";
  expect(JSON.stringify(interactiveView(extra, { issueDay }))).not.toContain(
    "test-private"
  );
  for (const alter of [
    (d: Report) => d.years[0].birthReading!.grid.cells.pop(),
    (d: Report) => (d.years[2].birthReading!.grid.method = "chaibu"),
    (d: Report) => (d.years[1].birthReading!.rows[0].palaces.yearStem = 5),
    (d: Report) => d.years[1].birthReading!.rows[0].palaces.luck.pop(),
  ]) {
    const r = saved();
    alter(r);
    expect(() => interactiveView(r, { issueDay })).toThrow(
      "命书内容或阅读范围不完整"
    );
  }
});
