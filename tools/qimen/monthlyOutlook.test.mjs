import A from "node:assert/strict";
import { buildBaziChart } from "../../shared/bazi/chart.ts";
import { getBirthQimenYears } from "../../shared/bazi/qimenYears.ts";
import { nearTerm, termSpans } from "./cashContext.mjs";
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
    for (const hits of [p.work.monthHits, p.work.backgroundHits])
      A.equal(new Set(hits).size, hits.length);
    A.ok(p.work.backgroundHits.every(h => !h.includes("流月")));
  }
const opposite = rows[25].parts[0].work;
A.equal(opposite.month, -1);
A.equal(opposite.background, 1);
A.ok(opposite.monthHits.some(h => h.includes("流月卯")));
A.ok(opposite.backgroundHits.some(h => h.includes("流年壬")));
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

// 独立按北京公历日逐日核查。交节日两边均可有记录，精确时段不得重复。
let days = 0;
for (const row of rows) {
  const spans = row.parts.flatMap(part => part.terms);
  A.equal(spans[0].name, row.startJie);
  A.equal(spans[0].start, row.start);
  A.equal(spans.at(-1).name, row.endJie);
  A.equal(spans.at(-1).end, row.end);
  A.equal(new Set(spans.map(t => t.name)).size, 3);
  for (const part of row.parts) {
    const start = Date.parse(part.from.slice(0, 10) + "T00:00:00Z");
    for (let ms = start; ; ms += 86400000) {
      const date = new Date(ms).toISOString().slice(0, 10);
      const left = date + " 00:00:00";
      if (left >= part.to) break;
      const right =
        new Date(ms + 86400000).toISOString().slice(0, 10) + " 00:00:00";
      const expected = nearTerm(date);
      const selected = part.terms.filter(t => t.start < right && t.end > left);
      A.equal(selected.length, Number(!!expected));
      if (expected) {
        const [t] = selected;
        A.equal(t.name, expected.name);
        A.equal(t.isJie, expected.isJie);
        A.ok(t.start >= part.from && t.end <= part.to && t.start < t.end);
      }
      days++;
    }
  }
}
const split = "2026-03-20 12:34:56";
const a = termSpans("2026-03-01 00:00:00", split).at(-1);
const z = termSpans(split, "2026-04-01 00:00:00")[0];
A.equal(a.end, split);
A.equal(z.start, split);
A.equal(a.name, "春分");
A.equal(z.isJie, false);
A.equal(a.start, "2026-03-17 00:00:00");
A.equal(z.end, "2026-03-24 00:00:00");
A.deepEqual(termSpans(split, split), []);
console.log(days, "个北京日段核对交节、中气、跨年及换运分段");

// 工作正负相抵与没有方向两种情况，保留原分和奇门独立方向。
for (const [year, day, hour, start, no, direction] of [
  [1975, 16, 8, 2037, 7, -1],
  [1976, 27, 4, 2043, 11, 1],
  [1975, 16, 8, 2036, 9, 0],
]) {
  const chart = buildBaziChart({
    year,
    month: 2,
    day,
    hour,
    minute: 23,
    gender: "female",
    trueSolarTime: false,
    autoChinaDst: false,
    timezoneOffsetMinutes: 480,
  });
  const { pan, years } = getBirthQimenYears(chart, { year: start });
  const row = outlookRows(chart, pan, years[0])[no - 1];
  const { work } = row.parts[0];
  A.equal(work.month, 0);
  A.equal(row.platform.direction, direction);
  A.equal(work.monthOpposed, true);
  A.equal(work.source, direction ? "奇门" : "");
}
