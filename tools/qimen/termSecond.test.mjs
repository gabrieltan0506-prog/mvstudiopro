import A from "node:assert/strict";
import { buildBaziChart } from "../../shared/bazi/chart.ts";
import { getBirthQimenYears } from "../../shared/bazi/qimenYears.ts";
import { birthTiming, birthTimingView } from "./birthTiming.mjs";
// 合成运表，2009立夏为16:50:59.476，交运与新月首整秒重合。
const c = buildBaziChart({
  year: 1974,
  month: 8,
  day: 24,
  hour: 7,
  minute: 7,
  gender: "female",
  trueSolarTime: false,
});
for (const [i, s] of c.luck.steps.entries()) {
  s.startYear = 1979 + i * 10;
  s.startLocal = s.startYear + "-05-05 16:51";
}
const {
  pan,
  years: [year],
} = getBirthQimenYears(c, { fromYear: 2009, toYear: 2009 });
const [a, b] = year.segments;
const months = s => birthTiming(c, year, s, pan).overlap.flatMap(r => r.months);
A.ok(a.monthNos.includes(4) && b.monthNos.includes(4));
A.ok(!months(a).some(m => m.no === 4));
A.equal(months(a).find(m => m.no === 3).end, "2009-05-05 16:51:00");
A.equal(months(b).find(m => m.no === 4).start, a.to);
A.doesNotMatch(
  birthTimingView(c, year, a, pan, x => x),
  /16:50:59/
);
for (const missing of [
  { approximate: true },
  { from: null },
  { to: null },
  { monthNos: [] },
])
  A.deepEqual(months({ ...a, ...missing }), []);
console.log("立夏首秒交运，旧段不补伪一秒，缺时和空月不列");
