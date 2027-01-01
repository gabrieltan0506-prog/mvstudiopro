import A from "node:assert/strict";
import { buildBaziChart } from "../../shared/bazi/chart.ts";
import { getBirthQimenYears } from "../../shared/bazi/qimenYears.ts";
import { reviewCash } from "./cashReview.mjs";
import {
  reviewMonths,
  monthSummary,
  monthResult,
  monthBases,
} from "./monthReview.mjs";
import { quarterlyRent } from "./quarterlyRent.mjs";
for (const [
  gender,
  year,
  month,
  day,
  hour,
  minute,
  y,
  no,
  at,
  level,
  split,
] of [
  ["male", 1983, 10, 25, 18, 51, 2009, 4, "2009-05-05 16:51:00", 0, false],
  ["male", 1980, 7, 4, 6, 42, 2011, 6, "2011-07-07 18:42:00", -1, true],
  ["female", 1967, 9, 12, 20, 42, 2011, 6, "2011-07-07 18:42:00", 1, true],
]) {
  const b = buildBaziChart({
    gender,
    year,
    month,
    day,
    hour,
    minute,
    trueSolarTime: false,
    autoChinaDst: true,
    splitZiHour: true,
  });
  const { pan, years } = getBirthQimenYears(b, { fromYear: y, toYear: y });
  const rows = reviewMonths(b, pan, years);
  const m = rows[no - 1];
  A.equal(m.start, at);
  A.equal(m.level, level);
  A.equal(m.split, split);
  A.equal(m.phases.length, 1);
  A.equal(m.phases[0].from, m.start);
  A.equal(m.phases[0].to, m.end);
  A.deepEqual(
    m.phases[0].layers,
    reviewCash(b, pan, years, ...at.split(" ")).layers.slice(0, 3)
  );
  A.ok(monthBases(rows).every(p => p.from < p.to));
  A.equal(monthResult(m, "loss"), split ? "分段不同" : "无明确方向");
  A.deepEqual(monthSummary(rows, new Map([[m.id, "loss"]])), {
    available: 12,
    known: 1,
    match: 0,
    miss: 0,
    neutral: split ? 0 : 1,
    split: split ? 1 : 0,
  });
  const date = at.slice(0, 10);
  A.equal(quarterlyRent(rows, date)[0].parts.length, 2);
  A.equal(quarterlyRent(rows, date.slice(0, 7))[0].parts.length, 2);
}
console.log("首整秒交运保留原分与分母，缴租日及缴租月可查");
// 兼容校验，短暂旧段的财印限制不能随隐藏明细而解除。
A.equal(
  monthResult(
    {
      level: 1,
      subsecond: { constraint: "财印受制" },
      phases: [{ layers: [{}] }],
    },
    "gain"
  ),
  "无明确方向"
);
