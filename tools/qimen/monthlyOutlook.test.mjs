import A from "node:assert/strict";
import { buildBaziChart } from "../../shared/bazi/chart.ts";
import { getBirthQimenYears } from "../../shared/bazi/qimenYears.ts";
import { outlookRows } from "./monthlyOutlook.mjs";
const b = buildBaziChart({
  year: 1975,
  month: 2,
  day: 20,
  hour: 12,
  minute: 0,
  gender: "male",
  trueSolarTime: false,
  autoChinaDst: false,
  timezoneOffsetMinutes: 480,
});
const { pan, years } = getBirthQimenYears(b, { fromYear: 2050, toYear: 2055 });
const initial = JSON.stringify(pan);
const rows = years.flatMap(y => outlookRows(b, pan, y));
A.equal(rows.length, 72);
for (const r of rows)
  for (const p of r.parts) {
    A.ok([-1, 0, 1].includes(p.work.level));
    A.ok(p.active);
    A.equal(new Set(p.work.hits).size, p.work.hits.length);
  }
A.equal(rows[3].parts[1].from, "2050-05-15 12:00:00");
for (const change of [
  { method: "chaibu" },
  { manual: true },
  { purpose: "question" },
  { pillars: ["甲子", "甲子", "甲子", "甲子"] },
])
  A.deepEqual(outlookRows(b, { ...pan, ...change }, years[0]), []);
A.equal(JSON.stringify(pan), initial);
console.log("72节月、换运分段、原盘隔离通过");
const sources = new Set();
for (const row of rows) {
  for (const { work } of row.parts) {
    const a = work.month,
      b = row.platform.direction;
    sources.add(work.source);
    A.equal(work.source === "分歧", a * b < 0);
    A.equal(work.source === "同向", a * b > 0);
    A.equal(work.source === "八字", !!a && !b);
    A.equal(work.source === "奇门", !a && !!b);
    if (
      row.platform.shared ||
      /岗位宫受限|不作助力|与岗位宫相对/.test(row.platform.text)
    )
      A.notEqual(b, 1);
  }
}
A.deepEqual(sources, new Set(["", "同向", "分歧", "八字", "奇门"]));
A.equal(rows[14].parts[0].work.source, "分歧");
