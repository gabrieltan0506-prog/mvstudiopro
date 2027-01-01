import A from "node:assert/strict";
import { test } from "node:test";
import { buildBaziChart } from "../../shared/bazi/chart.ts";
import { getBirthQimenYears } from "../../shared/bazi/qimenYears.ts";
import { reviewCash, canReview } from "./cashReview.mjs";
import { quarterlyRent } from "./quarterlyRent.mjs";
import { reviewMonths } from "./monthReview.mjs";
import { outlookRows } from "./monthlyOutlook.mjs";
import { periodHeading, birthTiming } from "./birthTiming.mjs";

const sample = (gender = "male", minute = 26) => {
  const b = buildBaziChart({
    year: 1980,
    month: 12,
    day: 24,
    hour: 20,
    minute,
    gender,
    trueSolarTime: false,
  });
  return { b, ...getBirthQimenYears(b, { year: 2019 }) };
};

test("同盘换性别或出生分钟也须复核原运表，年、月、收支三处都不能拼用", () => {
  const {
    b,
    pan,
    years: [y],
  } = sample();
  A.equal(y.segments[1].from, "2019-12-13 16:26:00");
  const read = year => reviewCash(b, pan, [year], "2019-12-13", "15:00");
  A.match(read(y).layers[0].value, /看壬/);
  const opposite = sample("female"),
    earlier = sample("male", 27);
  A.equal(opposite.years[0].segments[0].luck.ganzhi, "甲申");
  A.equal(earlier.years[0].segments[1].from, "2019-12-13 14:27:00");
  for (const {
    pan: other,
    years: [wrong],
  } of [opposite, earlier]) {
    A.deepEqual(other.cells, pan.cells);
    A.equal(canReview(pan, [wrong], b), false);
    A.throws(() => read(wrong), /生时盘/);
    A.deepEqual(reviewMonths(b, pan, [wrong]), []);
    A.deepEqual(outlookRows(b, pan, wrong), []);
    A.throws(() => birthTiming(b, wrong, wrong.segments[0], pan), /运段/);
    A.throws(() => birthTiming(b, y, wrong.segments[0], pan), /运段/);
  }
  A.equal(outlookRows(b, pan, y).length, 12);
  A.match(read(structuredClone(y)).layers[0].value, /看壬/);
});
test("截取原运段仍可回查，不补缺段，不接收重叠段或已被改写的投宫", () => {
  const {
    b,
    pan,
    years: [y],
  } = sample();
  const check = segments => canReview(pan, [{ ...y, segments }], b);
  const [a, z] = y.segments;
  A.equal(check([a]), true);
  A.equal(check([z]), true);
  for (const parts of [
    [z, a],
    [a, a],
    [{ ...a, to: z.to }],
    [{ ...a, readings: z.readings }],
    [{ ...a, monthNos: [] }],
  ]) {
    A.equal(check(parts), false);
  }
  A.equal(check([a, z]), true);
});

test("近似或缺时只允许同一原段降精度，不能借用其他人或改换出生盘", () => {
  const {
    b,
    pan,
    years: [y],
  } = sample();
  const wrong = sample("female").years[0].segments[0];
  for (const mask of [
    { approximate: true },
    { from: null },
    { to: null },
    { monthNos: [] },
  ]) {
    A.throws(() => birthTiming(b, y, { ...wrong, ...mask }, pan), /运段/);
    A.doesNotThrow(() => birthTiming(b, y, { ...y.segments[0], ...mask }, pan));
  }
  A.throws(
    () => birthTiming(b, y, y.segments[0], { ...pan, manual: true }),
    /运段/
  );
  A.throws(
    () => birthTiming(b, y, y.segments[0], { ...pan, chief: 99 }),
    /运段/
  );
  A.throws(() => birthTiming(b, y, null, pan), /运段/);
});

test("逐笔与整月共用的年表不能重复、倒序或有空行，保留明确的年度子集", () => {
  const {
    b,
    pan,
    years: [year],
  } = sample();
  const {
    years: [next],
  } = getBirthQimenYears(b, { year: 2021 });
  const first = { ...year, segments: year.segments.slice(0, 1) };
  const missing = [first, year];
  delete missing[0];
  const gap = structuredClone(year);
  delete gap.segments[1];
  const read = list => reviewCash(b, pan, list, "2019-12-17", "15:00");
  for (const list of [
    [year, structuredClone(year)],
    [first, year],
    [year, first],
    [next, year],
    missing,
    [gap],
    [year, null],
    null,
  ]) {
    A.equal(canReview(pan, list, b), false);
    A.deepEqual(reviewMonths(b, pan, list), []);
    A.throws(() => read(list), /生时盘/);
  }
  A.ok(canReview(pan, [first], b));
  A.throws(() => read([first]), /本段尚未交运/);
  const rows = reviewMonths(b, pan, [year, next]);
  A.equal(rows.length, 24);
  A.equal(new Set(rows.map(r => r.id)).size, 24);
  A.deepEqual([...new Set(rows.map(r => r.year))], [2019, 2021]);
  A.match(read([year, next]).layers[0].value, /看辰/);
});

test("换运在立春前 460 毫秒，末秒归新运，缺新段不能延长旧运", () => {
  const b = buildBaziChart({
    year: 2000,
    month: 6,
    day: 7,
    hour: 16,
    minute: 33,
    gender: "female",
    trueSolarTime: false,
  });
  const {
    pan,
    years: [y],
  } = getBirthQimenYears(b, { year: 2010 });
  const [old, next] = y.segments;
  const heading = s => periodHeading({ ...y, segments: [s] }, s, x => x, b);
  A.match(heading(old), /至 2011-02-04 12:33:00<\/small>/);
  A.match(heading(next), /12:33:00.000 至 2011-02-04 12:33:00.460（不足一秒/);
  const last = segments => reviewMonths(b, pan, [{ ...y, segments }])[11];
  const read = (segments, clock) =>
    reviewCash(b, pan, [{ ...y, segments }], "2011-02-04", clock);
  const row = last([old, next]);
  const twoYears = getBirthQimenYears(b, { fromYear: 2010, toYear: 2011 });
  const months = reviewMonths(b, pan, twoYears.years);
  const due = quarterlyRent(months, "2011-02-04")[0];
  A.deepEqual(
    due.parts.map(m => m.phases.map(p => p.active)),
    [["巳", "庚"], ["庚"]]
  );
  A.deepEqual(
    quarterlyRent(months, "2011-02-03")[0].parts[0].phases.map(p => p.active),
    ["巳"]
  );
  A.deepEqual(
    quarterlyRent(months, "2011-02-05")[0].parts[0].phases.map(p => p.active),
    ["庚"]
  );
  A.equal(row.reason, "");
  A.deepEqual(
    row.phases.map(p => [p.active, p.to]),
    [
      ["巳", "2011-02-04 12:33:00"],
      ["庚", "2011-02-04 12:33:01"],
    ]
  );
  for (const [i, t] of ["12:32:59", "12:33:00"].entries())
    A.deepEqual(row.phases[i].layers, read(y.segments, t).layers.slice(0, 3));
  A.throws(() => read([old], "12:33:00"), /尚未交运/);
  A.throws(() => read([next], "12:33:01"), /流年内/);
  A.equal(read([next], "12:33:00").layers[0].value, "庚辰 · 看庚");
  for (const s of [old, next]) A.equal(last([s]).phases, undefined);
});

test("立春后 31 毫秒换令，综合保留两段，整秒明细不沿用前段", () => {
  const b = buildBaziChart({
    year: 1974,
    month: 8,
    day: 2,
    hour: 8,
    minute: 43,
    gender: "female",
    trueSolarTime: false,
  });
  const {
    pan,
    years: [y],
  } = getBirthQimenYears(b, { year: 1988 });
  A.match(
    periodHeading(y, y.segments[0], x => x, b),
    /22:42:59.969 至 1988-02-04 22:43:00.000（不足一秒/
  );
  const first = segments => reviewMonths(b, pan, [{ ...y, segments }])[0];
  const row = first(y.segments);
  A.equal(row.reason, "");
  A.ok(row.subsecond);
  A.deepEqual(
    row.phases.map(p => [p.active, p.from]),
    [["午", "1988-02-04 22:43:00"]]
  );
  for (const s of y.segments) A.equal(first([s]).phases, undefined);
  A.deepEqual(
    row.phases[0].layers,
    reviewCash(b, pan, [y], "1988-02-04", "22:43:00").layers.slice(0, 3)
  );
});

test("交运跨北京时间午夜时，三法都对照原运表日期，不把前段或换令当成交运", () => {
  const b = buildBaziChart({
    year: 1987,
    month: 8,
    day: 9,
    hour: 22,
    minute: 43,
    gender: "male",
    autoChinaDst: true,
  });
  A.equal(b.luck.startLocal, "1988-02-11 00:43");
  for (const method of ["yinpan", "zhirun", "chaibu"]) {
    const { years } = getBirthQimenYears(
      b,
      { fromYear: 1988, toYear: 1993 },
      method
    );
    const labels = years.flatMap(y =>
      y.segments.map(s => periodHeading(y, s, x => x, b))
    );
    A.equal(labels.filter(v => v.includes("原运表")).length, 1);
    const changes = labels.filter(v => v.includes("换令（"));
    A.equal(changes.length, 1);
    A.match(
      changes[0],
      /1993-02-10 23:43:00 至 .*北京时间.*1993-02-11 00:43 换令/
    );
    A.doesNotMatch(changes[0], /交运/);
    A.match(
      labels[1],
      /1988-02-10 23:43:00 至 .*北京时间.*原运表.*1988-02-11 00:43/
    );
    const y = years[0];
    A.doesNotMatch(
      periodHeading(y, { ...y.segments[1], approximate: true }, x => x, b),
      /原运表/
    );
  }
});
