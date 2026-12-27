import A from "node:assert/strict";
import { buildBaziChart } from "../../shared/bazi/chart.ts";
import { getBirthQimenYears } from "../../shared/bazi/qimenYears.ts";
import { birthTiming } from "./birthTiming.mjs";
import { outlookRows } from "./monthlyOutlook.mjs";
import { monthResponse, monthSignals } from "./monthResponse.mjs";
import { capitalAndSales } from "../../shared/bazi/yinBusiness.ts";
import { palaceLabels } from "../../shared/bazi/yinMarks.ts";

const cases = new Set();
let matched = 0,
  sites = 0;
function sample(year, day, y, no) {
  const b = buildBaziChart({
    year,
    month: 2,
    day,
    hour: 12,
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
  const saved = JSON.stringify([pan, yr]);
  const hits = yr.segments.flatMap(s => {
    const timing = birthTiming(b, yr, s, pan);
    for (const patch of [
      { method: "zhirun" },
      { purpose: "question" },
      { manual: true },
      { pillars: [] },
    ])
      A.deepEqual(monthSignals(b, { ...pan, ...patch }, s, timing), []);
    for (const patch of [
      { approximate: true },
      { monthAsLuck: true },
      { from: "1977-01-01" },
      { earlyEntry: true, luck: { step: 1 } },
    ])
      A.deepEqual(monthSignals(b, pan, { ...s, ...patch }, timing), []);
    return monthSignals(b, pan, s, timing);
  });
  const row = outlookRows(b, pan, yr)[no - 1];
  A.equal(row.no, no);
  const list = row.parts.map(part => {
    const result = monthResponse(b, pan, row, part, hits);
    A.equal(monthResponse(b, pan, row, { ...part, to: "" }, hits), null);
    A.equal(monthResponse(b, pan, { ...row, no: 0 }, part, hits), null);
    if (!result) return null;
    matched++;
    const roles = new Set();
    for (const x of result.topics) {
      cases.add(x.topic);
      A.match(x.basis, /运.、年.、月.均.原局/);
      if (x.topic === "cash") {
        const { capital, sales } = capitalAndSales(pan);
        roles.add(capital.n);
        roles.add(sales.n);
      } else if (!x.action.includes("暂不合断"))
        roles.add(pan.locate(pan.pillars[3][0]));
    }
    A.deepEqual(
      result.sites.map(v => v.n),
      [...roles].filter(
        n =>
          [n, 10 - n].includes(row.n) &&
          palaceLabels(n, pan.cells[n], pan.chief).length
      )
    );
    for (const p of result.sites) {
      sites++;
      for (const mark of palaceLabels(p.n, pan.cells[p.n], pan.chief)) {
        A.ok(p.review.includes(mark));
        cases.add(mark.slice(-2));
      }
      if (pan.cells[p.n].pressure) A.match(p.review, /环境取象/);
    }
    return result;
  });
  A.equal(JSON.stringify([pan, yr]), saved);
  return list;
}
const [before, after] = sample(1975, 25, 2041, 12);
A.equal(before, null);
A.ok(after.topics.some(x => x.topic === "cash"));
A.match(sample(1975, 9, 2050, 3)[0].topics[0].action, /合同、验收凭据/);
const [conflict] = sample(1975, 19, 2041, 12);
A.match(conflict.topics[0].action, /暂不合断/);
A.equal(conflict.sites.length, 0);
const [job] = sample(1975, 20, 2041, 12);
A.match(job.sites[0].title, /岗位.*东北.*同宫/);
A.match(job.sites[0].review, /门迫.*环境取象.*书面授权/);
const [pair] = sample(1975, 23, 2029, 8);
A.deepEqual(
  pair.sites.map(x => x.n),
  [3, 7]
);
A.match(pair.sites[0].review, /戊击刑.*不必丢弃/);
A.match(pair.sites[1].review, /空亡.*验收回执/);
A.doesNotMatch(pair.sites[1].review, /戊击刑/);
const [tomb] = sample(1977, 23, 2040, 7);
A.equal(tomb.sites.length, 2);
for (const p of tomb.sites) A.match(p.review, /出墓复核.*原盘仍标墓/);
A.deepEqual(cases, new Set(["work", "cash", "击刑", "门迫", "入墓", "空亡"]));
console.log("岗位、收支合参应期与化解", { matched, sites });
