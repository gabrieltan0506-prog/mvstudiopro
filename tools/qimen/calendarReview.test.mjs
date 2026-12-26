import A from "node:assert/strict";
import { chart } from "./chart.mjs";
import { consult, route } from "./read.mjs";
import {
  checkMeetingDay,
  checkStudyTime,
  studyYears,
  contestRoles,
} from "./calendarReview.mjs";
import { manualChart } from "./chart.mjs";
const mother = {
  present: true,
  clientSex: "female",
  targetPresent: false,
  studyMode: "exam",
};
for (const [target, time, stem, n, years] of [
  [
    "son",
    "2007-03-20T16:55",
    "庚",
    3,
    [
      [2003, "癸未", 2],
      [2004, "甲申", 2],
      [2005, "乙酉", 7],
      [2006, "丙戌", 6],
    ],
  ],
  [
    "daughter",
    "2007-04-27T12:55",
    "乙",
    7,
    [
      [2006, "丙戌", 6],
      [2007, "丁亥", 6],
      [2008, "戊子", 1],
    ],
  ],
]) {
  const r = consult(time, "study", { ...mother, target });
  A.deepEqual([r.positions[0].stem, r.positions[0].n], [stem, n]);
  A.deepEqual(
    r.data.studyYears
      .filter(v => years.some(([y]) => y === v.year))
      .map(v => [v.year, v.pillar, v.n]),
    years
  );
  A.equal(r.data.timing, undefined);
  A.equal(
    consult(time, "study", { ...mother, target, method: "chaibu" }).data
      .studyYears,
    undefined
  );
}
for (const [t, y] of [
  ["2027-01-01T00:00", 2026],
  ["2027-02-03T18:55", 2026],
  ["2027-02-05T00:00", 2027],
  ["2099-12-31T23:59", 2099],
]) {
  const rows = studyYears(chart(t));
  A.equal(rows.find(v => !v.offset).year, y);
  for (const v of rows)
    A.equal(chart(v.year + "-06-01T12:00").pillars[0], v.pillar);
}
A.ok(studyYears(chart("1901-01-01T00:00")).every(v => v.year >= 1901));
const date = "2007-04-24T18:55";
const r = consult(date, "space", { present: true, seat: "左前" });
A.equal(r.data.meeting, true);
A.deepEqual([r.c.cells[7].sky, r.c.cells[7].ground], ["丁", "戊"]);
for (const [day, pillar, n] of [
  ["12", "丙午", 9],
  ["15", "己酉", 7],
]) {
  const t = "2007-05-" + day;
  A.deepEqual(checkMeetingDay(r.c, t, n), {
    pillar,
    n,
    target: n,
    match: true,
  });
  A.equal(checkMeetingDay(r.c, t, r.data.seat).match, false);
}
// 2008 立春在北京时间 19:00:26，交时提前五分钟不影响年柱。
const original = JSON.stringify(r.c);
for (const [time, pillar, n] of [
  ["19:00", "丁亥", 6],
  ["19:01", "戊子", 1],
])
  A.deepEqual(checkStudyTime(r.c, "2008-02-04T" + time), { pillar, n });
for (const time of ["2008-02-30T10:00", "2008-02-04", "2100-01-01T01:00"])
  A.throws(() => checkStudyTime(r.c, time));
for (const [clock, pillar, n] of [
  ["22:54", "己酉", 7],
  ["22:55", "庚戌", 6],
  ["23:59", "庚戌", 6],
]) {
  A.deepEqual(checkMeetingDay(r.c, "2007-05-15", 7, clock), {
    pillar,
    n,
    target: 7,
    match: n === 7,
  });
}
for (const clock of ["25:00", "12:60", "5:30", "", null])
  A.throws(() => checkMeetingDay(r.c, "2007-05-15", 7, clock));
A.equal(JSON.stringify(r.c), original);
for (const [t, n] of [
  ["2007-02-29", 7],
  ["2007-05-12", 5],
  ["2007-05-12", null],
  ["2007-05-12T18:00", 9],
])
  A.throws(() => checkMeetingDay(r.c, t, n));
for (const other of [
  manualChart(date, 7),
  chart(date, "chaibu"),
  chart(date, "zhirun"),
]) {
  A.throws(() => checkMeetingDay(other, "2007-05-12", 9));
  A.deepEqual(studyYears(other), []);
  A.throws(() => checkStudyTime(other, "2008-02-04T19:01"));
  A.equal(contestRoles(other, true), undefined);
}
const time = "2005-10-02T19:17";
const sport = consult(time, "sport", { present: true, relation: "solo" });
const { a, b, crowd, interaction } = sport.data.contest;
A.deepEqual(
  [a.n, a.stem, b.n, b.stem, crowd.n, crowd.stem, interaction],
  [3, "己", 2, "乙", 3, "甲", "我克"]
);
A.equal(route(sport.c, b.n, false).dest, 1);
A.equal(route(sport.c, a.n, false).dest, 8);
A.equal(sport.data.timing, undefined);
A.equal(
  consult(time, "sport", { present: true }).data.contest.a.label,
  "来问一方"
);
for (const opts of [{ present: false }, { ...mother, target: "daughter" }])
  A.equal(consult(time, "sport", opts).data.contest, undefined);
console.log(
  "两组母问原盘、立春换年、日期上下限、两个会议日与座位隔离、主客及观众原宫、他法隔离通过"
);
