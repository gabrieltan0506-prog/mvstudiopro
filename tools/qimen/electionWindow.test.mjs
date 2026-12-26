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
