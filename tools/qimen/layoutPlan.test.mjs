import A from "node:assert/strict";
import { plans, pairSpan } from "./layoutPlan.mjs";
import { manualChart, chart, qimenMethods } from "./chart.mjs";
import { electionCalendar, electionEvidence, layoutEnd } from "./election.mjs";
import { siteLayouts } from "./shift.mjs";
import { getSolarTermsOfYear } from "../../shared/bazi/solarTerms.ts";
{
  const before = "2026-02-04T04:02:01",
    after = "2026-02-04T04:02:02";
  A.equal(layoutEnd(before), "04:02:02");
  A.equal(layoutEnd(after), "04:55");
  const span = pairSpan(before, 12, [7, 6]);
  A.equal(span[0].time, before);
  A.equal(span[1].time, "2026-02-04T06:02:01");
  for (const time of [before, after]) {
    const result = electionCalendar(time, 1);
    A.deepEqual(result.pillars, chart(time).pillars);
    A.equal(result.rows[0].periods[0].start, "04:03");
  }
  for (const [at, first] of [
    ["22:54:59", 1],
    ["22:55:00", 0],
  ]) {
    const { rows } = electionCalendar("2026-12-31T" + at, 2);
    A.equal(rows[0].dayInCycle, first);
    A.equal(rows[0].periods.length, 0);
    A.equal(rows[1].dayInCycle, first + 1);
  }
}
for (const time of ["2026-12-26T14:47", "2026-10-01T09:48"])
  for (const method of qimenMethods)
    for (let j = 1; j <= 9; j++) {
      const c = manualChart(time, j, method);
      A.equal(c.dun, chart(time, method).dun);
      A.throws(() => electionEvidence(c), /择吉不能使用自选局/);
    }
for (const term of getSolarTermsOfYear(2026).filter(t =>
  ["冬至", "夏至"].includes(t.name)
)) {
  const after = term.name === "冬至" ? "阳" : "阴";
  for (const delta of [-1000, 1000])
    for (let j = 1; j <= 9; j++) {
      const time = new Date(term.utcMs + delta + 28800000)
        .toISOString()
        .slice(0, 19);
      A.equal(manualChart(time, j).dun === after, delta > 0);
    }
}
const t = "2026-10-01T09:48";
A.ok(plans(t, 1, [4]).some(o => o.ju === 2 && o.delta === 0 && !o.second));
const results = plans("2026-10-01T07:48", 12, [7, 6], true);
const x = results.find(o => o.time === t && o.ju === 2);
A.deepEqual([x.dun, x.delta, x.rest.n, x.second.n], ["阴", 3, 7, 6]);
A.match(x.caution, /腾蛇/);
A.deepEqual(
  x.board,
  siteLayouts(manualChart(t, 2), {
    onSite: true,
    places: [7, 6],
    withLife: true,
  }).options[0].board
);
A.throws(() => plans(t, 1, [7], true), /两个/);
A.throws(() => plans("2026-02-30T09:48", 1, [7]), /日期/);
console.log("三法54盘锁遁拒绝择吉，二至36盘，预选与到场同盘通过");

for (const start of ["2026-12-21T10:55", "2026-12-31T22:55"]) {
  const span = pairSpan(start, 36, [3, 4, 6, 7]);
  A.equal(span.length, 36);
  for (const [i, v] of span.entries()) {
    const time = new Date(Date.parse(start + "Z") + 7200000 * i)
      .toISOString()
      .slice(0, 16);
    const c = chart(time);
    A.equal(v.time, time);
    A.equal(v.remaining.at(-1), v.matches.length);
    A.ok(v.remaining.every((n, j, a) => n >= 0 && n <= (j ? a[j - 1] : 72)));
    A.equal(v.dun, c.dun);
    A.deepEqual(v.pillars, c.pillars);
  }
  if (start.startsWith("2026-12-21"))
    A.deepEqual([...new Set(span.map(x => x.dun))], ["阴", "阳"]);
  else A.ok(span.at(-1).time.startsWith("2027-01"));
}
A.throws(() => pairSpan("2026-12-28T12:55", 48, []), /范围/);
A.throws(() => pairSpan("2099-12-31T20:55", 12, []));

A.deepEqual(
  pairSpan("2026-12-28T12:55", 1, [3, 4, 6, 7])[0].remaining,
  [16, 3, 1, 0, 0]
);
