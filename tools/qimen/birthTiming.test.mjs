import A from "node:assert/strict";
import { buildBaziChart } from "../../shared/bazi/chart.ts";
import { getBirthQimenYears } from "../../shared/bazi/qimenYears.ts";
import { monthSpanOf } from "../../shared/bazi/timing.ts";
import { formatLocal } from "../../shared/bazi/solarTerms.ts";
import { birthTiming } from "./birthTiming.mjs";

const flags = new Set();
let seed = 177,
  segments = 0,
  withMonth = 0,
  repeated = 0,
  clipped = 0;
const pick = n =>
  ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 8) % n;
const size = 120;
const counts = { same: [], month: [], work: [] };
for (let i = 0; i < size; i++) {
  const year = 1960 + pick(45);
  const b = buildBaziChart({
    gender: i % 2 ? "female" : "male",
    year,
    month: 1 + pick(12),
    day: 1 + pick(28),
    hour: pick(24),
    minute: pick(60),
    trueSolarTime: false,
    autoChinaDst: false,
    splitZiHour: true,
  });
  const start = year + (i % 4 === 0 ? 0 : 18 + pick(32));
  const query = { fromYear: start, toYear: start + 7 };
  const { pan, years } = getBirthQimenYears(b, query);
  const saved = JSON.stringify(years);
  const matches = { same: new Set(), month: new Set(), work: new Set() };
  for (const y of years)
    for (const s of y.segments) {
      const t = birthTiming(b, y, s, pan);
      segments++;
      flags.add(s.monthAsLuck ? "代运" : s.half);
      if (s.earlyEntry) flags.add("进气");
      const w = t.work;
      flags.add(w.board.state);
      A.equal(w.board.place, pan.cells[pan.locate(pan.pillars[3][0])].name);
      if (w.repeat) repeated++;
      if (w.comparable && w.paired.length && w.board.state === "pressure")
        matches.work.add(y.year);
      if (t.overlap.length) matches.same.add(y.year);
      if (s.monthAsLuck) A.ok(t.luck.every(h => h.position !== "month"));
      for (const h of t.luck) {
        if (s.half === "stem" || s.half === "branch") A.equal(h.kind, s.half);
        A.ok(s.readings.some(r => r.luck?.symbol === h.by));
      }
      for (const h of t.annual)
        A.equal(y.annual[h.kind === "stem" ? 0 : 1], h.by);
      for (const hit of t.overlap) {
        A.equal(hit.annual.key, hit.luck.key);
        A.equal(hit.annual.type, hit.luck.type);
        for (const m of hit.months) {
          A.ok(!s.approximate && !s.monthAsLuck);
          const span = monthSpanOf(y.year, m.no);
          const from = formatLocal(span.start, 480),
            to = formatLocal(span.end, 480);
          A.equal(m.start, from > s.from ? from : s.from);
          A.equal(m.end, to < s.to ? to : s.to);
          A.ok(m.start < m.end);
          if (m.start !== from || m.end !== to) clipped++;
          if (m.work) A.ok(w.paired.some(x => x.key === hit.annual.key));
          matches.month.add(y.year);
          withMonth++;
        }
      }
      if (
        t.overlap.length &&
        t.overlap.some(h => h.months.length) &&
        !flags.has("近似")
      ) {
        const approx = birthTiming(b, y, { ...s, approximate: true }, pan);
        A.ok(approx.overlap.every(h => !h.months.length));
        A.ok(!approx.work.comparable);
        flags.add("近似");
      }
    }
  A.equal(JSON.stringify(years), saved);
  for (const key in counts)
    if (matches[key].size) counts[key].push(matches[key].size);
  if (i === 0)
    for (const method of ["chaibu", "zhirun"]) {
      const other = getBirthQimenYears(b, query, method);
      A.equal(
        birthTiming(b, other.years[0], other.years[0].segments[0], other.pan)
          .work,
        null
      );
    }
}
console.log({ size, segments, flags, withMonth, repeated, clipped });
for (const [key, rows] of Object.entries(counts)) {
  const avg = rows.reduce((n, x) => n + x, 0) / rows.length;
  console.log(key, rows.length, avg);
  A.ok(rows.length);
  A.ok(rows.length / size <= 0.4 || avg <= 3);
}
A.ok(clipped && repeated);
for (const flag of [
  "help",
  "mixed",
  "pressure",
  "shared",
  "silent",
  "代运",
  "进气",
  "近似",
  "stem",
  "branch",
])
  A.ok(flags.has(flag), flag);
