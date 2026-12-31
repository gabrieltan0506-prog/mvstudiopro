import A from "node:assert/strict";
import { electionCalendar } from "./election.mjs";
import { guideTimes } from "./guideTimes.mjs";
import { electionScroll } from "./electionScroll.mjs";
import { electionSummary } from "./electionView.mjs";
for (const time of [
  "2026-12-28T12:55",
  "2026-12-28T14:54",
  "2006-03-06T01:28",
  "2006-03-06T01:29",
]) {
  const row = JSON.parse(JSON.stringify(electionCalendar(time, 1).rows[0]));
  const p = row.periods[0],
    item = p.reviewed[0] ?? p.check[0];
  const outputs = (r, s) => [
    () => guideTimes({ rows: [r] }),
    () => electionSummary(r, s, item),
    ...["landscape", "red", "fan"].map(
      style => () => electionScroll(r, s, item, style)
    ),
  ];
  for (const fn of outputs(row, p)) A.ok(fn());
  for (const change of [
    { start: "00:00" },
    { endExclusive: "22:55" },
    { hour: "" },
    { month: "" },
    { window: undefined },
  ]) {
    const stale = { ...p, ...change };
    for (const fn of outputs({ ...row, periods: [stale] }, stale))
      A.throws(fn, /时段与原盘不符/);
  }
  for (const change of [{ date: "2027-01-05" }, { pillar: "" }])
    for (const fn of outputs({ ...row, ...change }, p))
      A.throws(fn, /时段与原盘不符/);
}

// 旧盘正西休门只有天盘太阴，地盘白虎不成真诈。后段生门也不能继承旧条目。
const oldRow = electionCalendar("2026-12-20T06:55", 1).rows[0];
const [rest, profit] = oldRow.periods;
A.equal(rest.board.cells[7].door, "休");
A.equal(rest.board.cells[7].earthGod, "白虎");
A.equal(profit.board.cells[7].door, "生");
A.equal(profit.board.cells[7].god, "白虎");
A.equal(profit.board.cells[7].pass, false);
A.deepEqual(rest.check, []);
A.deepEqual(profit.check, []);
const obsolete = {
  ...rest.board.cases.find(v => v.name === "向上级汇报"),
  pattern: "真诈",
  pass: true,
};
for (const p of [rest, profit])
  for (const key of ["check", "reviewed"])
    reject({ ...p, [key]: [obsolete] }, obsolete, oldRow);

// 同日、同方、都过门方初筛，04:55 开门的事项不能沿用到 06:55 休门。
const row = electionCalendar("2026-02-23T04:55", 1).rows[0];
const [open, later] = row.periods;
A.equal(open.board.cells[7].door, "开");
A.equal(later.board.cells[7].door, "休");
A.equal(later.board.cells[7].pass, true);
A.equal(open.check[0].pattern, "三奇之灵（吉道清灵）");
A.deepEqual(later.check, []);
function reject(p, item, dateRow = row) {
  const r = { ...dateRow, periods: [p] };
  A.deepEqual(guideTimes({ rows: [r] }), []);
  A.throws(() => electionSummary(r, p, item), /已入选/);
  for (const style of ["landscape", "fan", "red"])
    A.throws(() => electionScroll(r, p, item, style), /已入选/);
}
for (const key of ["check", "reviewed"]) {
  const item = open.check[0];
  reject({ ...later, [key]: [item] }, item);
}
for (const change of [
  { name: "开店营业" },
  { pattern: "青龙回首" },
  { topic: "business" },
]) {
  const p = structuredClone(open);
  p.check.length = 1;
  // 自动条目和原盘 cases 共用引用，不能拿被一起改写的对象当复核依据。
  Object.assign(p.check[0], change);
  reject(p, p.check[0]);
}
const bad = { ...open, check: [], reviewed: [open.check[0]] };
reject(bad, bad.reviewed[0]);
const mixed = {
  ...open,
  check: [...open.check, { ...open.check[0], name: "开店营业" }],
};
const current = { ...row, periods: [mixed] };
A.doesNotMatch(electionSummary(current, mixed, mixed.check[0]), /开店营业/);
A.throws(() => electionSummary(current, mixed, mixed.check.at(-1)), /已入选/);
A.deepEqual(guideTimes({ rows: [current] }), [
  { date: row.date, times: ["04:55–06:55"] },
]);

const swapped = structuredClone(open);
swapped.board = Object.fromEntries(Object.entries(swapped.board).reverse());
A.deepEqual(
  guideTimes({ rows: [{ ...row, periods: [swapped] }] }),
  guideTimes({ rows: [current] })
);
swapped.board.cells[7].star = "心";
reject(swapped, swapped.check[0]);
const extended = {
  ...open,
  window: row.date + "T04:55/08:55",
  endExclusive: "08:55",
};
reject(extended, extended.check[0]);
