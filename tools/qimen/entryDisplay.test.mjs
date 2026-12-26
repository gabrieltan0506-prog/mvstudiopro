import A from "node:assert/strict";
import { buildBaziChart } from "../../shared/bazi/chart.ts";
import { getBirthQimenYears } from "../../shared/bazi/qimenYears.ts";
import { birthTimingView, periodHeading } from "./birthTiming.mjs";
const escape = x => x;
for (const method of ["yinpan", "zhirun", "chaibu"]) {
  for (const minute of [11, 12]) {
    const chart = buildBaziChart({
      year: 2004,
      month: 11,
      day: 12,
      hour: 10,
      minute,
      gender: "male",
      trueSolarTime: false,
      autoChinaDst: true,
      splitZiHour: true,
    });
    const { pan, years } = getBirthQimenYears(
      chart,
      { fromYear: 2021, toYear: 2023 },
      method
    );
    const saved = JSON.stringify(years);
    const y = years[minute === 12 ? 1 : 2];
    const [a, b] = y.segments;
    const first = periodHeading(y, a, escape),
      last = periodHeading(y, b, escape);
    A.equal(y.segments.length, 2);
    A.equal(a.to, b.from);
    A.match(minute === 12 ? last : first, /2023-02-04 10:42:33/);
    A.equal(minute === 12 ? b.to : a.from, "2023-02-04 10:42:32");
    A.equal(
      a.to,
      minute === 12 ? "2023-02-04 10:12:00" : "2023-02-04 12:11:00"
    );
    A.ok(first.includes(a.to) && last.includes(a.to));
    if (minute === 12) {
      A.match(first, /丁丑大运 · 提前进气/);
      A.match(last, /丁丑大运 · 正式交运/);
      const view = birthTimingView(chart, y, a, pan, escape);
      A.match(view, /提前进气/);
      A.doesNotMatch(view, /正式行运|当令大运/);
      A.doesNotMatch(birthTimingView(chart, y, b, pan, escape), /提前进气/);
    } else {
      A.match(first, /丙子大运/);
      A.doesNotMatch(first + last, /提前进气/);
    }
    const unknown = { ...a, approximate: true };
    A.doesNotMatch(
      periodHeading({ ...y, segments: [unknown, b] }, b, escape),
      /正式交运/
    );
    const clone = { ...a, approximate: true };
    A.ok(
      periodHeading({ ...y, segments: [clone] }, clone, escape).includes(a.from)
    );
    A.equal(JSON.stringify(years), saved);
  }
}
console.log("三法同日交运前后、原始切点与近似段通过");
