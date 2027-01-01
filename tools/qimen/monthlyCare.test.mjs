import A from "node:assert/strict";
import { buildBaziChart } from "../../shared/bazi/chart.ts";
import { getBirthQimenYears } from "../../shared/bazi/qimenYears.ts";
import { fundingSources } from "../../shared/bazi/yinBusiness.ts";
import { palaceLabels } from "../../shared/bazi/yinMarks.ts";
import { outlookRows } from "./monthlyOutlook.mjs";
import { monthlyCare } from "./monthResponse.mjs";
let count = 0,
  sources = 0,
  sites = 0,
  empty = 0;
const directions = new Set();
function sample(year, day, hour, y) {
  const b = buildBaziChart({
    year,
    month: 2,
    day,
    hour,
    minute: 0,
    gender: "male",
    trueSolarTime: false,
    autoChinaDst: false,
    timezoneOffsetMinutes: 480,
  });
  const {
    pan,
    years: [yr],
  } = getBirthQimenYears(b, { year: y });
  const original = JSON.stringify([b, pan, yr]);
  const rows = outlookRows(b, pan, yr);
  const result = rows.map(row =>
    row.parts.map(part => {
      count++;
      const v = monthlyCare(b, pan, row, part);
      if (y === year + 18) {
        A.equal(part.adult, false);
        A.equal(v, null);
        A.equal(part.funding, "");
        return null;
      }
      A.equal(part.adult, true);
      A.equal(monthlyCare(b, pan, row, { ...part }), null);
      for (const patch of [
        { purpose: "question" },
        { method: "chaibu" },
        { pillars: [] },
        { manual: true },
      ])
        A.equal(monthlyCare(b, { ...pan, ...patch }, row, part), null);
      if (part.funding) {
        sources++;
        A.ok(row.capital);
        A.equal(pan.locate("戊"), pan.locate(pan.pillars[3][0]));
        const s = yr.segments.find(
          s => s.from <= part.from && s.to > part.from
        );
        A.deepEqual(part.support, fundingSources(pan, s.readings));
        A.ok(part.support.length);
        A.ok(v.topics.some(t => t.action.includes("承诺金额不计入实收")));
      }
      if (!v) {
        empty++;
        return null;
      }
      directions.add(part.work.source);
      const { topics, sites: places } = v;
      if (part.work.source === "分歧") {
        A.ok(
          topics.some(
            x => x.topic === "work" && x.action.includes("不据此调整方位")
          )
        );
        A.ok(places.every(x => !x.title.includes("岗位")));
      }
      A.equal(new Set(places.map(v => v.n)).size, places.length);
      for (const p of places) {
        sites++;
        A.ok([row.n, 10 - row.n].includes(p.n));
        A.ok(palaceLabels(p.n, pan.cells[p.n], pan.chief).length);
      }
      A.doesNotMatch(JSON.stringify(v), /undefined|NaN|必定|命中/);
      return { funding: part.funding, topics, places };
    })
  );
  A.equal(JSON.stringify([b, pan, yr]), original);
  return result;
}
sample(1975, 20, 12, 1993);
const two = sample(1975, 7, 12, 2027)[2][0];
A.deepEqual(
  two.places.map(p => p.n),
  [4, 6]
);
const one = sample(1976, 21, 12, 2027)[2][0];
A.equal(one.places.length, 1);
A.match(one.places[0].title, /岗位、资金戊、生门/);
const funded = sample(1975, 10, 16, 2032);
A.match(funded[0][0].funding, /年干壬.*天辅.*腾蛇.*天英/);
A.equal(funded[0][0].places.length, 0);
A.ok(!funded[1][0]?.funding);
const split = sample(1980, 4, 16, 2039)[8];
A.equal(split.length, 2);
A.ok(split[0].funding);
const phases = sample(1975, 20, 12, 2050)[3];
A.doesNotMatch(JSON.stringify(phases[0]), /当令庚合乙印/);
A.match(JSON.stringify(phases[1]), /当令庚合乙印/);
A.deepEqual(directions, new Set(["同向", "分歧", "奇门", "八字", ""]));
A.ok(empty && sources && sites);
console.log("逐月核对、分歧隔离、交运段、受限方和支援", {
  count,
  sources,
  sites,
  empty,
});
