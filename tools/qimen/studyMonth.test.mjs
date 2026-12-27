import A from "node:assert/strict";
import { chart, branchPalace } from "./chart.mjs";
import { checkStudyMonth, studyRecord } from "./studyYear.mjs";
import { getSolarTermsOfYear } from "../../shared/bazi/solarTerms.ts";
import { palaceLabels } from "../../shared/bazi/yinMarks.ts";

const c = chart("2008-01-12T15:00");
const snapshot = JSON.stringify(c);
let count = 0;
for (const year of [1901, 2000, 2009, 2027, 2099]) {
  const terms = getSolarTermsOfYear(year).filter(t => t.isJie);
  for (let m = 1; m <= 12; m++) {
    const value = year + "-" + String(m).padStart(2, "0");
    const [a, b] = checkStudyMonth(c, value);
    A.equal(a.start, Date.parse(value + "-01T00:00:00+08:00"));
    A.equal(a.end, Math.ceil(terms[m - 1].utcMs / 1000) * 1000);
    A.equal(a.end, b.start);
    A.equal(b.end, Date.UTC(year, m, 1) - 28800000);
    A.equal(a.pillar !== b.pillar, m === 2);
    const stamp = ms => new Date(ms + 28800000).toISOString().slice(0, 19);
    const day = studyRecord(c, stamp(b.start).slice(0, 10));
    A.equal(day.length, 2);
    A.equal(day[0].end, b.start);
    A.equal(day[1].start, b.start);
    for (const [i, ms] of [b.start - 1000, b.start].entries()) {
      const time = stamp(ms);
      A.deepEqual(studyRecord(c, time), [day[i]]);
      A.deepEqual(
        [day[i].pillar, day[i].month.pillar],
        chart(time).pillars.slice(0, 2),
        time
      );
    }
    for (const part of [a, b]) {
      const time = new Date((part.start + part.end) / 2 + 28800000)
        .toISOString()
        .slice(0, 16);
      A.deepEqual(
        [part.pillar, part.month.pillar],
        chart(time).pillars.slice(0, 2),
        time
      );
      A.equal(part.month.n, branchPalace(part.month.pillar[1]));
      A.deepEqual(
        part.month.marks,
        palaceLabels(part.month.n, c.cells[part.month.n], c.chief)
      );
      count++;
    }
  }
}
for (const v of ["1900-12", "2100-01", "2027-13", "2027-00", "2027-2", null])
  A.throws(() => checkStudyMonth(c, v), /公历/);
for (const changes of [
  { method: "chaibu" },
  { manual: true },
  { purpose: "birth" },
])
  A.throws(() => checkStudyMonth({ ...c, ...changes }, "2027-06"), /原盘/);
for (const v of [
  null,
  "2027-02-29",
  "2027-06-01T24:00",
  "2027-06-01T10:60:00",
  "2027-06-01T10:00Z",
])
  A.throws(() => studyRecord(c, v), /日期/);
A.deepEqual(studyRecord(c, "2027-01-01T00:00"), studyRecord(c, "2027-01-01"));
A.throws(() => studyRecord({ ...c, manual: true }, "2007-01-01"), /原盘/);
A.equal(JSON.stringify(c), snapshot);
console.log(count, "段学业查月，立春换年、交节连续、年柱月柱与原盘限制通过");
