import A from "node:assert/strict";
import { test } from "node:test";
import { buildBaziChart } from "../../shared/bazi/chart.ts";
import { getBirthQimenYears } from "../../shared/bazi/qimenYears.ts";
import { reviewCash, canReview } from "./cashReview.mjs";
import { reviewMonths } from "./monthReview.mjs";
import { outlookRows } from "./monthlyOutlook.mjs";
import { birthTiming } from "./birthTiming.mjs";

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
