import A from "node:assert/strict";
import { buildBaziChart } from "../../shared/bazi/chart.ts";
import { getBirthQimenYears } from "../../shared/bazi/qimenYears.ts";
import { birthTiming, birthTimingView } from "./birthTiming.mjs";
import { outlookRows } from "./monthlyOutlook.mjs";
import { cashMonthPosition } from "./cashTiming.mjs";
import { capitalAndSales } from "../../shared/bazi/yinBusiness.ts";
import { branchPalace } from "./chart.mjs";
import { palaceLabels } from "../../shared/bazi/yinMarks.ts";

function sample(day, year, hour = 12, minute = 0) {
  const b = buildBaziChart({
    year: 1975,
    month: 2,
    day,
    hour,
    minute,
    gender: "male",
    trueSolarTime: false,
    autoChinaDst: false,
    timezoneOffsetMinutes: 480,
  });
  const {
    years: [y],
    pan,
  } = getBirthQimenYears(b, { year });
  const saved = JSON.stringify([y, pan]);
  const rows = outlookRows(b, pan, y);
  const list = y.segments.map(s => {
    const t = birthTiming(b, y, s, pan);
    const h = birthTimingView(b, y, s, pan, x => x, t);
    const points = t.overlap.flatMap(r => r.months.filter(m => m.cash));
    for (const m of points) {
      const parts = rows[m.no - 1].parts.filter(
        p => p.from === m.start && p.to === m.end
      );
      A.equal(parts.length, 1);
      A.equal(t.cash.constraint, !!parts[0].layers[0].constraint);
      A.equal(m.pillar, rows[m.no - 1].pillar);
      A.ok(h.includes(m.cash));
    }
    return { h, t, points };
  });
  A.equal(JSON.stringify([y, pan]), saved);
  return { list, pan };
}
const seal = sample(9, 2050).list[0];
A.ok(seal.t.cash.constraint && !seal.t.cash.joint);
A.match(seal.points[0].cash, /乙印再逢合.*与资金宫对宫.*空亡.*生门宫见庚击刑/);
const [old, next] = sample(25, 2041).list;
A.equal(old.points.length, 0);
A.equal(next.points[0].start, "2042-01-19 12:00:00");
A.match(next.points[0].cash, /与生门宫对宫/);
A.match(
  sample(3, 2040).list.at(-1).points[0].cash,
  /与生门宫同宫.*生门宫见空亡/
);
for (const { h } of [...sample(25, 2050).list, ...sample(9, 2050, 23, 26).list])
  A.doesNotMatch(h, /data-cash-month|收支复核 ·/);

let same = 0,
  split = 0,
  limited = 0;
for (let day = 1; day <= 28; day++) {
  const { pan } = sample(day, 2050);
  const { capital, sales } = capitalAndSales(pan);
  for (const branch of "子丑寅卯辰巳午未申酉戌亥") {
    const n = branchPalace(branch);
    const line = cashMonthPosition(pan, "甲" + branch);
    for (const i of new Set([n, capital.n, sales.n])) {
      for (const mark of palaceLabels(i, pan.cells[i], pan.chief)) {
        A.ok(line.includes(mark));
        limited++;
      }
    }
    const link = i => (i === n ? "同宫" : i + n === 10 ? "对宫" : "");
    if (capital.n === sales.n) {
      if (link(capital.n)) {
        A.ok(line.includes("与资金、生门共用宫" + link(capital.n)));
        same++;
      }
    } else {
      for (const [tag, i] of [
        ["资金", capital.n],
        ["生门", sales.n],
      ])
        if (link(i)) {
          A.ok(line.includes("与" + tag + "宫" + link(i)));
          split++;
        }
    }
  }
}
A.ok(same && split && limited);
console.log("财星应期与逐月时段、财印受制、异柱隔离、同宫分宫和四害", {
  same,
  split,
  limited,
});
