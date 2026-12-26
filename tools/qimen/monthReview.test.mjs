import A from "node:assert/strict";
import { buildBaziChart } from "../../shared/bazi/chart.ts";
import { getBirthQimenYears } from "../../shared/bazi/qimenYears.ts";
import { monthSpanOf } from "../../shared/bazi/timing.ts";
import { manualChart, branchPalace } from "./chart.mjs";
import { reviewCash } from "./cashReview.mjs";
import { reviewMonths, monthResult, monthSummary } from "./monthReview.mjs";

const b = buildBaziChart({
  year: 1980,
  month: 12,
  day: 24,
  hour: 23,
  minute: 26,
  gender: "male",
  trueSolarTime: false,
});
const query = { fromYear: 2018, toYear: 2022 };
const { pan, years } = getBirthQimenYears(b, query);
const end = monthSpanOf(2022, 12).end;
const rows = reviewMonths(b, pan, years, end);
A.equal(rows.length, 60);
A.equal(new Set(rows.map(r => r.id)).size, 60);
A.equal(reviewMonths(b, pan, years, end - 1).at(-1).reason, "节月尚未结束");
A.equal(rows.at(-1).reason, "");
let parts = 0;
for (const [i, r] of rows.entries()) {
  if (i) A.equal(rows[i - 1].end, r.start);
  A.equal(r.n, branchPalace(r.pillar[1]));
  A.equal(r.phases[0].from, r.start);
  A.equal(r.phases.at(-1).to, r.end);
  for (const [j, p] of r.phases.entries()) {
    parts++;
    if (j) A.equal(r.phases[j - 1].to, p.from);
    const [d, t] = p.from.split(" ");
    const daily = reviewCash(b, pan, years, d, t);
    A.deepEqual(p.layers, daily.layers.slice(0, 3));
    A.deepEqual(
      p.trace,
      daily.trace.filter(v => v.layer !== "流日")
    );
    A.equal(p.layers[2].value, r.pillar);
  }
}
A.ok(parts > 60);
const original = JSON.stringify(rows);
const results = new Map(rows.map(r => [r.id, "gain"]));
const t = monthSummary(rows, results);
A.equal(t.available, 60);
A.equal(t.known, 60);
A.equal(t.match + t.miss + t.split + t.neutral, t.known);
results.set(rows[0].id, "loss");
A.equal(monthSummary(rows, results).known, 60);
results.delete(rows[1].id);
A.equal(monthSummary(rows, results).known, 59);
A.equal(JSON.stringify(rows), original);
A.equal(monthResult({ level: 0 }, "even"), "无明确方向");
A.equal(monthResult({ level: 1, split: true }, "gain"), "分段不同");
A.equal(monthResult({ level: 1 }, "even"), "方向不符");
A.equal(monthResult({ level: -1 }, "loss"), "方向相合");
A.equal(monthResult({ level: 1 }, "gain"), "方向相合");
A.throws(() => monthResult(rows[0], "liquidation"));
for (const method of ["zhirun", "chaibu"]) {
  const other = getBirthQimenYears(b, query, method);
  A.deepEqual(reviewMonths(b, other.pan, other.years), []);
}
A.deepEqual(reviewMonths(b, manualChart("2019-08-02T12:00", 5), years), []);
const young = getBirthQimenYears(b, { fromYear: 1981, toYear: 1981 });
A.deepEqual(reviewMonths(b, young.pan, young.years), []);
console.log(
  "60节月",
  parts,
  "个运段与原逐笔入口各层一致，结束瞬间、清除、无方向和分法隔离通过",
  t
);
