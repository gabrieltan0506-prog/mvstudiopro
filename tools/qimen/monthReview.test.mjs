import { quarterlyRent } from "./quarterlyRent.mjs";
import A from "node:assert/strict";
import { buildBaziChart } from "../../shared/bazi/chart.ts";
import { getBirthQimenYears } from "../../shared/bazi/qimenYears.ts";
import { monthSpanOf } from "../../shared/bazi/timing.ts";
import { manualChart, branchPalace } from "./chart.mjs";
import { natalOf } from "../../server/services/fullReport/engine/structure.ts";
import { reviewCash } from "./cashReview.mjs";
import {
  reviewMonths,
  constrainedMonth,
  phaseReading,
  monthResult,
  monthComparison,
  monthSummary,
  monthEvidence,
  monthEvidenceGroups,
  monthBases,
  wealthRoutes,
} from "./monthReview.mjs";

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

A.equal([...monthEvidenceGroups(rows).values()].flat().length, 60);
A.equal(
  [...monthEvidenceGroups(reviewMonths(b, pan, years, end - 1)).values()].flat()
    .length,
  59
);
const layer = (label, level) => ({ label, level, hits: [{ sign: level }] });
const check = (a, b, c, extra) =>
  monthEvidence([
    layer("大运", a),
    layer("流年", b),
    { ...layer("流月", c), ...extra },
  ]);
A.deepEqual(check(1, 0, -1), {
  source: "综合方向取自大运",
  state: "月层方向相反",
});
A.equal(check(1, -1, 1).state, "仅月层给出方向");
A.equal(check(0, -1, -1).state, "月层方向一致");
A.equal(check(0, 0, 0).state, "月内只有中性关系");
A.equal(check(0, 0, 0, { hits: [] }).state, "月内无直接财项");
A.equal(check(1, 0, 0, { opposed: true }).state, "月内正负并见");
console.log("六类月层依据、跨段去重与未结束节月隔离通过");

A.deepEqual(wealthRoutes(b), []);
let total = 0;
for (let day = 1; day <= 31; day++) {
  const input = buildBaziChart({
    year: 1980,
    month: 12,
    day,
    hour: 12,
    minute: 0,
    gender: "male",
    trueSolarTime: false,
  });
  const routes = wealthRoutes(input);
  const expected = natalOf(
    input.pillarNames.map(k => input.pillars[k].ganzhi)
  ).tools.filter(t => t.target === "wealth");
  total += expected.length;
  A.equal(routes.length, expected.length);
  for (const t of expected)
    A.ok(
      routes.some(
        r =>
          r.path.startsWith(t.byZh) &&
          r.path.endsWith(t.toZh) &&
          r.holds === t.holds
      )
    );
  A.doesNotMatch(JSON.stringify(routes), /完整得到|收益减半/);
}
A.ok(total > 0);
const bases = monthBases(rows);
A.ok(bases.length >= 5 && bases.length < parts);
for (const row of rows)
  for (const part of row.phases) {
    const [base, ...rest] = bases.filter(
      g => g.from <= part.from && g.to >= part.to
    );
    A.deepEqual(rest, []);
    A.deepEqual([base.luck, base.annual], part.layers.slice(0, 2));
    A.equal(base.level, Math.sign(base.luck.level + base.annual.level));
  }
A.equal(monthBases([{ reason: "未覆盖完整运段" }]).length, 0);
const period = rows.slice(0, 3);
A.equal(monthBases(period).length, 1);
A.equal(monthBases([period[0], period[2]]).length, 2);
const changed = structuredClone(period);
changed[1].phases[0].layers[0].capacity.push("跨段");
A.equal(monthBases(changed).length, 3);
A.equal(JSON.stringify(rows), original);
console.log(
  "原局取财核对，运年依据",
  bases.length,
  "段，分段、缺月及同向异因分离通过"
);

const relations = new Set();
for (const row of rows) {
  const summary = monthComparison(row);
  for (const key of ["capital", "sales"]) {
    A.equal(summary[key], row[key] ?? "非同宫也非对宫");
    relations.add(summary[key]);
  }
  for (const phase of row.phases) {
    const m = phase.layers[2];
    const signs = m.hits.map(h => h.sign);
    if (signs.includes(1) && signs.includes(-1))
      A.ok(summary.monthly.includes("正负并见"));
    else if (!signs.length) A.ok(summary.monthly.includes("无直接财项"));
    else A.ok(summary.monthly.includes(["偏负", "中性", "偏正"][m.level + 1]));
  }
}
A.deepEqual(relations, new Set(["同宫", "对宫", "非同宫也非对宫"]));
const phaseOf = (level, opposed = false) => ({
  layers: [
    layer("大运", 1),
    layer("流年", 0),
    { ...layer("流月", level), opposed },
  ],
});
const mixed = {
  level: 1,
  capital: "对宫",
  sales: "同宫",
  phases: [phaseOf(-1, true)],
};
A.equal(monthComparison(mixed).monthly, "正负并见");
A.equal(monthResult(mixed, "gain"), "方向相合");
mixed.phases.push(phaseOf(-1));
A.equal(monthComparison(mixed).monthly, "正负并见 → 偏负");
A.equal(monthComparison({ reason: "未覆盖完整运段" }), null);
A.equal(JSON.stringify(rows), original);
console.log("逐月月层、宫位、正负并见、跨段与原命书实绩独立通过");

// 合成盘，丁日制庚财，运庚同时合原局乙印。前后半运交界均在节月中途。
const sample = buildBaziChart({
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
const cycle = getBirthQimenYears(sample, { fromYear: 2050, toYear: 2055 });
const months = reviewMonths(
  sample,
  cycle.pan,
  cycle.years,
  monthSpanOf(2055, 12).end
);
const saved = structuredClone(months);
const at = id => months.find(r => r.id === id);
const before = at("2050-03"),
  enter = at("2050-04"),
  positive = at("2050-05"),
  negative = at("2054-02"),
  leave = at("2055-04"),
  after = at("2055-05");
for (const [row, boundary, flags] of [
  [enter, "2050-05-15 12:00:00", [false, true]],
  [leave, "2055-05-15 12:00:00", [true, false]],
]) {
  A.equal(row.phases[0].to, boundary);
  A.equal(row.phases[1].from, boundary);
  A.deepEqual(
    row.phases.map(p => !!p.layers[0].constraint),
    flags
  );
  A.deepEqual(
    row.phases.map(p => p.level),
    [1, 1]
  );
  A.equal(row.split, false);
  A.deepEqual(
    row.phases.map(p => phaseReading(p)),
    flags.map(flag => (flag ? "财路受牵制，结余未定" : "偏正"))
  );
}
A.equal(phaseReading(negative.phases[0], "本段综合"), "本段综合偏负");
for (const row of [enter, positive, leave]) {
  A.equal(row.level, 1);
  A.equal(constrainedMonth(row), true);
  for (const outcome of ["gain", "loss", "even"])
    A.equal(monthResult(row, outcome), "无明确方向");
  A.equal(monthResult(row, "unknown"), "");
}
A.deepEqual(
  positive.phases[0].layers.map(l => l.level),
  [1, 1, 0]
);
A.match(negative.phases[0].layers[0].constraint, /庚.*乙印/);
A.deepEqual(
  negative.phases[0].layers.map(l => l.level),
  [1, -1, -1]
);
A.equal(negative.level, -1);
A.equal(monthResult(negative, "loss"), "方向相合");
A.equal(monthResult(negative, "gain"), "方向不符");
for (const row of [before, after])
  A.equal(row.phases[0].layers[0].constraint, undefined);
A.equal(before.level, 1);
A.equal(monthResult(before, "gain"), "方向相合");
A.equal(monthResult(before, "loss"), "方向不符");
const chosen = [before, enter, positive, negative, leave];
A.deepEqual(
  monthSummary(
    chosen,
    new Map(chosen.map(r => [r.id, r === negative ? "loss" : "gain"]))
  ),
  {
    available: 5,
    known: 5,
    match: 2,
    miss: 0,
    neutral: 3,
    split: 0,
  }
);
A.deepEqual(months, saved);
console.log(
  "财印牵制跨入、跨出和整月正项均不计方向相合，负项与未受制原值保留，五个节月实绩合计2相合3中性"
);

// 仅核固定缴租日所在的当令段。换段当天未填时分，保留两个结果。
for (const [yr, flags] of [
  [2050, [false, true]],
  [2055, [true, false]],
]) {
  for (const [day, expected] of [
    ["14", flags.slice(0, 1)],
    ["15", flags],
    ["16", flags.slice(1)],
  ]) {
    const start = yr + "-05-" + day;
    const [period] = quarterlyRent(months, start);
    A.equal(period.parts.length, 1);
    A.deepEqual(
      period.parts[0].phases.map(p => phaseReading(p)),
      expected.map(flag => (flag ? "财路受牵制，结余未定" : "偏正"))
    );
    A.deepEqual(
      period.parts[0].phases.map(p => !!p.layers[0].constraint),
      expected,
      start
    );
  }
}
A.deepEqual(months, saved);
console.log("缴租日期与当令段交集、同日保留两段及原实绩隔离通过");
