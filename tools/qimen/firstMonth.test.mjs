import A from "node:assert/strict";
import { buildBaziChart } from "../../shared/bazi/chart.ts";
import { getBirthQimenYears } from "../../shared/bazi/qimenYears.ts";
import {
  reviewMonths,
  monthSummary,
  monthResult,
  monthBases,
  monthEvidenceGroups,
} from "./monthReview.mjs";
import { reviewCash } from "./cashReview.mjs";
import { quarterlyRent } from "./quarterlyRent.mjs";
const b = buildBaziChart({
  year: 2002,
  month: 1,
  day: 11,
  hour: 10,
  minute: 17,
  gender: "female",
  trueSolarTime: false,
});
const { pan, years } = getBirthQimenYears(b, { fromYear: 2009, toYear: 2009 });
const rows = reviewMonths(b, pan, years),
  r = rows[10];
A.throws(() => reviewCash(b, pan, years, "2010-01-01", "00:16:59"), /尚未交运/);
const day = reviewCash(b, pan, years, "2010-01-01", "00:17:00");
A.equal(r.phases?.length, 1);
A.equal(r.phases[0].from, "2010-01-01 00:17:00");
A.equal(r.phases[0].to, r.end);
A.deepEqual(r.phases[0].layers, day.layers.slice(0, 3));
A.ok(r.reason.includes("交运后"));
A.ok(rows.slice(0, 10).every(v => !v.phases));
A.equal(monthResult(r, "gain"), "");
A.equal(monthSummary(rows, new Map([[r.id, "gain"]])).known, 0);
A.equal(monthSummary(rows, new Map()).available, 1);
A.equal(monthBases(rows)[0].from, rows[11].start);
A.deepEqual([...monthEvidenceGroups(rows).values()].flat(), [rows[11].pillar]);
for (const date of ["2009-12-31", "2010-01-01", "2010-01"])
  A.deepEqual(quarterlyRent(rows, date)[0].parts, []);
for (const date of ["2010-01-02", "2010-01-05"])
  A.equal(
    quarterlyRent(rows, date)[0].parts[0].phases[0].from,
    r.phases[0].from
  );
for (const change of [
  (a, b) => (a.approximate = true),
  (a, b) => (b.approximate = true),
  (a, b) => (b.luck.step = 2),
  (a, b) => (a.to = "2010-01-01 00:16:59"),
  (a, b) => (b.earlyEntry = true),
  (a, b) => (a.monthAsLuck = false),
]) {
  const y = structuredClone(years);
  change(...y[0].segments);
  A.ok(!reviewMonths(b, pan, y)[10]?.phases);
}
console.log("首运精确分界、整月不计、缴租日覆盖及六项退回验证通过");

// 立春落在 19:00:26.142。运段以秒四舍五入，节月末取首个新秒。
const lastBirth = buildBaziChart({
  year: 2002,
  month: 1,
  day: 17,
  hour: 10,
  minute: 17,
  gender: "female",
  trueSolarTime: false,
});
const last = getBirthQimenYears(lastBirth, { fromYear: 2007, toYear: 2007 });
const lastRow = reviewMonths(lastBirth, last.pan, last.years)[11];
A.equal(last.years[0].segments.at(-1).to, "2008-02-04 19:00:26");
A.equal(lastRow.end, "2008-02-04 19:00:27");
A.equal(lastRow.phases?.[0].from, "2008-01-07 00:17:00");
A.equal(lastRow.phases[0].to, lastRow.end);
A.deepEqual(
  lastRow.phases[0].layers,
  reviewCash(
    lastBirth,
    last.pan,
    last.years,
    "2008-02-04",
    "19:00:26"
  ).layers.slice(0, 3)
);
A.equal(monthSummary([lastRow], new Map()).available, 0);
// 合成首运恰在立夏后首个整秒。交节实际在 16:50:59.476，仍有不足一秒童限。
const same = structuredClone(b);
Object.assign(same.luck.steps[0], {
  startLocal: "2009-05-05 16:51",
  startYear: 2009,
});
const xy = getBirthQimenYears(same, { fromYear: 2009, toYear: 2009 });
const sr = reviewMonths(same, xy.pan, xy.years)[3];
A.equal(sr.start, "2009-05-05 16:51:00");
A.equal(sr.phases?.[0].from, sr.start);
A.ok(sr.reason.includes("交运后"));
A.equal(monthResult(sr, "gain"), "");
for (const [chart, set, index] of [
  [b, { pan, years }, 10],
  [lastBirth, last, 11],
  [same, xy, 3],
]) {
  for (const mode of ["missing", "cut", "late", "absent"]) {
    const y = structuredClone(set.years),
      arr = y[0].segments;
    if (mode === "missing") arr.shift();
    if (mode === "cut") arr.at(-1).to = arr[0].to;
    if (mode === "late") arr[0].from = arr[0].to;
    if (mode === "absent") arr.splice(0);
    A.ok(!reviewMonths(chart, set.pan, y)[index]?.phases, mode + index);
  }
}
console.log("第12节月立春半秒、首运同秒与缺段退回通过");

// 首步进气有两种取法。即使整月层分数存在，也不作为可核实绩；缴租取当天实际覆盖段。
{
  const chart = buildBaziChart({
    year: 1970,
    month: 9,
    day: 19,
    hour: 13,
    minute: 50,
    gender: "male",
    timezoneOffsetMinutes: 480,
    trueSolarTime: false,
    splitZiHour: true,
  });
  const { pan, years } = getBirthQimenYears(chart, {
    fromYear: 1976,
    toYear: 1977,
  });
  const rows = reviewMonths(chart, pan, years);
  const trial = rows.slice(0, 14);
  A.ok(
    trial.every(
      r =>
        r.firstTrial &&
        r.reason.includes("首运前进气试算") &&
        Number.isFinite(r.level)
    )
  );
  A.ok(rows.slice(14).every(r => !r.firstTrial && !r.reason));
  const actual = new Map(rows.map(r => [r.id, "gain"]));
  A.equal(monthResult(trial[0], "gain"), "");
  A.equal(monthSummary(rows, actual).available, 10);
  A.equal(monthSummary(rows, actual).known, 10);
  A.equal(monthBases(rows)[0].from, rows[14].start);
  A.equal(monthEvidenceGroups(trial).size, 0);
  const cut = "1977-03-17";
  const day = t => reviewCash(chart, pan, years, cut, t);
  const before = day("11:49:59"),
    after = day("11:50:00");
  A.match(day("").changes.join("。"), /11:50:00 起换运段.*试算/);
  A.ok(before.layers[0].firstTrial);
  A.match(before.layers[0].label, /首运前进气试算/);
  A.ok(!after.layers[0].firstTrial);
  A.equal(after.layers[0].label, "大运");
  A.deepEqual(before.layers.at(-1), after.layers.at(-1));
  const rent = date =>
    quarterlyRent(rows, date)[0].parts.flatMap(r =>
      r.phases.map(p => !!p.layers[0].firstTrial)
    );
  A.deepEqual(rent("1977-03-16"), [true]);
  A.deepEqual(rent(cut), [true, false]);
  A.deepEqual(rent("1977-03-18"), [false]);
  A.deepEqual(rent("1977-03"), [true, true, false]);
  A.equal(rows[13].phases.length, 2);
  A.ok(!reviewMonths(chart, pan, years, 0).some(r => !r.reason));
}
{
  const chart = buildBaziChart({
    year: 1986,
    month: 6,
    day: 21,
    hour: 22,
    minute: 54,
    gender: "female",
    timezoneOffsetMinutes: 480,
    trueSolarTime: false,
    splitZiHour: true,
  });
  const { pan, years } = getBirthQimenYears(chart, { year: 2021 });
  const rows = reviewMonths(chart, pan, years);
  A.ok(years[0].segments[0].earlyEntry && years[0].segments[0].luck.step > 1);
  A.ok(rows.every(r => !r.firstTrial && !r.reason));
  A.equal(rows[0].phases[0].layers[0].label, "提前进气");
}
console.log("首步进气、正式交运、月日实绩、季租三日和后步进气通过");
