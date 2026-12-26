import A from "node:assert/strict";
import { consult } from "./read.mjs";
import { timingWindows } from "./timing.mjs";

const time = "2005-08-03T15:34";
const values = [
  ["year", ["乙未", "丙申"], ["己丑", "庚寅"]],
  ["month", ["癸未", "甲申"], ["己丑", "庚寅"]],
  ["day", ["己未", "庚申"], ["乙丑", "丙寅"]],
  ["hour", ["壬申", "癸未"], ["丁丑", "戊寅"]],
];
for (const present of [true, false]) {
  const { data } = consult(time, "money", { present });
  A.equal(data.timing.length, 1);
  const [p] = data.timing;
  A.deepEqual([p.n, p.stem, p.fill, p.opposite], [2, "戊", "未、申", "丑、寅"]);
  for (const [unit, fill, opp] of values) {
    const opts = { unit, direction: "future", count: 2 };
    const r = timingWindows(time, p, opts);
    A.deepEqual(
      r.fill.map(x => x.pillar),
      fill
    );
    A.deepEqual(
      r.opposite.map(x => x.pillar),
      opp
    );
    A.match(r.analysis.join(""), /戊加丙.*未记录实际到账日期/);
    const before = timingWindows(time, p, { ...opts, direction: "past" });
    A.ok(
      [...before.fill, ...before.opposite].every(
        x => x.start.slice(0, 16) <= time
      )
    );
    A.throws(() => timingWindows(time, { ...p }, opts), /重新选择/);
    A.throws(() => timingWindows("2005-08-03T15:35", p, opts), /重新选择/);
  }
}
for (const method of ["zhirun", "chaibu"])
  A.equal(
    consult(time, "money", { present: true, method }).data.timing,
    undefined
  );
const split = consult("2027-01-03T10:00", "money", { present: true });
A.equal(split.data.timing, undefined);
A.match(split.detail, /分宫.*不合推/);
for (const [date, n] of [
  ["2027-01-02T16:00", 4],
  ["2027-01-05T06:00", 2],
]) {
  const [p] = consult(date, "money", { present: true }).data.timing;
  A.equal(p.n, n);
  const r = timingWindows(date, p, {
    unit: "day",
    direction: "future",
    count: 2,
  });
  if (n === 4) A.match(r.analysis.join(""), /逢空/);
  else A.doesNotMatch(r.analysis.join(""), /戊加丙/);
}
console.log(
  "财运问事实盘通过，面遥测双向四尺度、分宫、空亡、寄干、他法隔离和过期拦截"
);
