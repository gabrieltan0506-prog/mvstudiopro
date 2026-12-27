import A from "node:assert/strict";
import { electionCalendar } from "./election.mjs";
import { guideTimes } from "./guideTimes.mjs";
import { electionScroll } from "./electionScroll.mjs";
import { electionSummary } from "./electionView.mjs";
for (const time of [
  "2026-12-28T12:55",
  "2026-12-28T14:54",
  "2075-01-05T13:57",
  "2075-01-05T13:58",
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

// 同日、同方、都过门方初筛，06:55 休门的事项不能沿用到 08:55 生门。
const row = electionCalendar("2026-12-20T06:55", 1).rows[0];
const [rest, profit] = row.periods;
A.equal(rest.board.cells[7].door, "休");
A.equal(profit.board.cells[7].door, "生");
A.equal(profit.board.cells[7].pass, true);
A.equal(rest.check[0].pattern, "真诈");
A.deepEqual(profit.check, []);
function reject(p, item) {
  const r = { ...row, periods: [p] };
  A.deepEqual(guideTimes({ rows: [r] }), []);
  A.throws(() => electionSummary(r, p, item), /已入选/);
  for (const style of ["landscape", "fan", "red"])
    A.throws(() => electionScroll(r, p, item, style), /已入选/);
}
for (const key of ["check", "reviewed"]) {
  const item = rest.check[0];
  reject({ ...profit, [key]: [item] }, item);
}
for (const change of [
  { name: "开店营业" },
  { pattern: "青龙回首" },
  { topic: "business" },
]) {
  const p = structuredClone(rest);
  p.check.length = 1;
  // 自动条目和原盘 cases 共用引用，不能拿被一起改写的对象当复核依据。
  Object.assign(p.check[0], change);
  reject(p, p.check[0]);
}
const bad = { ...rest, check: [], reviewed: [rest.check[0]] };
reject(bad, bad.reviewed[0]);
const mixed = {
  ...rest,
  check: [...rest.check, { ...rest.check[0], name: "开店营业" }],
};
const current = { ...row, periods: [mixed] };
A.doesNotMatch(electionSummary(current, mixed, mixed.check[0]), /开店营业/);
A.throws(() => electionSummary(current, mixed, mixed.check.at(-1)), /已入选/);
A.deepEqual(guideTimes({ rows: [current] }), [
  { date: row.date, times: ["06:55–08:55"] },
]);

const swapped = structuredClone(rest);
swapped.board = Object.fromEntries(Object.entries(swapped.board).reverse());
A.deepEqual(
  guideTimes({ rows: [{ ...row, periods: [swapped] }] }),
  guideTimes({ rows: [current] })
);
swapped.board.cells[7].star = "心";
reject(swapped, swapped.check[0]);
const extended = {
  ...rest,
  window: row.date + "T06:55/10:55",
  endExclusive: "10:55",
};
reject(extended, extended.check[0]);
