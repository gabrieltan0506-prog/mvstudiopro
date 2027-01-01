import A from "node:assert/strict";
import { buildBaziChart } from "../../shared/bazi/chart.ts";
import { getBirthQimenYears } from "../../shared/bazi/qimenYears.ts";
import {
  getSolarTermsOfYear,
  formatLocal,
} from "../../shared/bazi/solarTerms.ts";
import { nearTerm } from "./cashContext.mjs";
import { manualChart } from "./chart.mjs";
import { canReview, reviewCash, compareOutcome } from "./cashReview.mjs";
import { observe } from "../../server/services/fullReport/engine/indicators.ts";
import { natalOf } from "../../server/services/fullReport/engine/structure.ts";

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
const read = (date, t) => reviewCash(b, pan, years, date, t);
const before = JSON.stringify({ pan, years });
A.equal(canReview(pan, years), true);
for (const method of ["zhirun", "chaibu"]) {
  const r = getBirthQimenYears(b, query, method);
  A.equal(canReview(r.pan, r.years), false);
  A.throws(() => reviewCash(b, r.pan, r.years, "2018-05-01"));
}
A.equal(canReview(manualChart("2018-08-23T12:00", 6), years), false);
const young = getBirthQimenYears(b, { fromYear: 1981, toYear: 1981 });
A.throws(() => reviewCash(b, young.pan, young.years, "1981-08-23"));
for (const [date, time] of [
  ["2018-01-01"],
  ["2023-02-08"],
  ["2019-02-29"],
  ["2020-02-29", "25:00"],
  ["2020-02-29", "12:60"],
  ["2020-02-29", null],
])
  A.throws(() => read(date, time));
const at = ms => {
  const [d, t] = formatLocal(ms, 480).split(" ");
  return read(d, t);
};
for (const term of getSolarTermsOfYear(2020).filter(t => t.isJie)) {
  const after = Math.ceil(term.utcMs / 1000) * 1000;
  const l = at(after - 1000),
    r = at(after);
  A.notEqual(l.layers[2].value, r.layers[2].value);
  A.equal(l.layers[1].value !== r.layers[1].value, term.name === "立春");
  A.ok(r.changes.some(s => s.startsWith(term.name)));
}
A.match(read("2019-11-28", "19:25:59").layers[0].value, /看壬/);
A.match(read("2019-11-28", "19:26").layers[0].value, /看辰/);
// 残缺年份不可把剩余首尾段扩展到整年。交运那秒只归新段。
const splitYear = years.find(y => y.year === 2019);
for (const [i, wrong, valid, stem] of [
  [0, "19:26:00", "19:25:59", "壬"],
  [1, "19:25:59", "19:26:00", "辰"],
]) {
  const truncated = [{ ...splitYear, segments: [splitYear.segments[i]] }];
  const review = t => reviewCash(b, pan, truncated, "2019-11-28", t);
  A.throws(() => review(wrong), /19:26:00 起换运段.*本段尚未交运/);
  A.deepEqual(review(valid).changes, ["19:26:00 起换运段"]);
  A.ok(review(valid).layers[0].value.endsWith(stem));
}
for (const t of getSolarTermsOfYear(2020)) {
  const after = Math.ceil(t.utcMs / 1000) * 1000;
  const left = at(after - 1000),
    right = at(after);
  A.equal(left.layers[2].value !== right.layers[2].value, t.isJie);
  A.equal(
    right.changes.some(v => v.startsWith(t.name)),
    t.isJie
  );
  for (let delta = -4; delta <= 4; delta++) {
    const date = formatLocal(t.utcMs + delta * 86400000, 480).slice(0, 10);
    const expected =
      Math.abs(delta) > 3
        ? null
        : {
            date: t.beijingTime.slice(0, 10),
            name: t.name,
            isJie: t.isJie,
            delta,
          };
    A.deepEqual(nearTerm(date), expected);
  }
}
const last = read("2020-02-29", "22:54:59"),
  next = read("2020-02-29", "22:55");
A.deepEqual(last.layers, next.layers);
A.deepEqual(last.groups, next.groups);
A.deepEqual(next.groups, read("2020-03-01").groups);
A.notEqual(next.layers[3].value, read("2020-03-01").layers[3].value);
const natal = natalOf(b.pillarNames.map(k => b.pillars[k].ganzhi));
const flags = new Set();
for (let i = 0; i < 366; i++) {
  const date = new Date(Date.UTC(2020, 0, 1 + i)).toISOString().slice(0, 10);
  const r = read(date),
    day = r.layers[3];
  const expected = observe(natal, "daily", day.value);
  A.deepEqual(
    day.hits,
    expected.hits.filter(h => h.area === "money")
  );
  A.equal(day.level, expected.vector.money);
  A.equal(new Set(r.groups.map(g => g.n)).size, r.groups.length);
  A.ok(!Object.hasOwn(r, "qDay"));
  A.deepEqual(
    r.groups.flatMap(g => g.labels),
    ["年" + r.layers[1].value[1], "月" + r.layers[2].value[1]]
  );
  A.ok(r.groups.every(g => g.tombNotes.every(note => !note.startsWith("日"))));
  A.equal(
    r.repeatedBranch,
    r.layers[2].value[1] === day.value[1] ? day.value[1] : null
  );
  for (const line of r.trace) {
    if (line.kind === "root") A.ok(natal.details.roots.includes(line.root));
    if (line.kind === "harm") A.equal(Boolean(line.target), line.holds);
  }
  const raw = JSON.stringify(r);
  for (const actual of ["gain", "loss", "liquidation", "even", "unknown"]) {
    const text = compareOutcome(day, actual);
    if (actual === "unknown") A.equal(text, "");
    if (actual === "liquidation") A.match(text, /不判断爆仓/);
  }
  A.equal(JSON.stringify(r), raw);
  flags.add(day.level);
  if (day.opposed) flags.add("both");
  if (r.groups.length < 2) flags.add("repeat");
}
A.equal(JSON.stringify({ pan, years }), before);
// 原例全年未出现单独负项，用另盘同时覆盖负项与正负抵消。
const second = buildBaziChart({
  year: 1981,
  month: 12,
  day: 24,
  hour: 23,
  minute: 26,
  gender: "male",
  trueSolarTime: false,
});
const other = getBirthQimenYears(second, query);
for (const [date, key] of [
  ["2020-07-01", -1],
  ["2020-08-09", "both"],
]) {
  const day = reviewCash(second, other.pan, other.years, date).layers.at(-1);
  const k = day.opposed ? "both" : day.level;
  A.equal(k, key);
  flags.add(k);
}
for (const level of [-1, 0, 1, "repeat", "both"])
  A.ok(flags.has(level), String(level));
for (const [month, date, from, to, holds] of [
  [1, "2020-01-09", "申", "亥", true],
  [9, "2020-01-09", "申", "亥", false],
  [11, "2020-01-06", "申", "亥", false],
  [2, "2020-01-02", "卯", "辰", true],
  [4, "2020-01-01", "卯", "辰", false],
]) {
  const seed = buildBaziChart({
    year: 1980,
    month,
    day: 24,
    hour: 15,
    minute: 26,
    gender: "male",
    trueSolarTime: false,
  });
  const study = getBirthQimenYears(seed, query);
  const r = reviewCash(seed, study.pan, study.years, date);
  const row = r.trace.find(
    v => v.layer === "流日" && v.kind === "harm" && v.from === from
  );
  A.ok(row?.note);
  A.equal(row.to, to);
  A.equal(row.holds, holds);
  if (holds) A.equal(row.target.stem, to === "亥" ? "壬" : "戊");
  else A.equal(row.target, null);
}
A.match(compareOutcome({ level: 0, opposed: true }, "loss"), /正负并见/);
A.match(compareOutcome({ level: -1 }, "gain"), /方向不符/);
A.match(compareOutcome({ level: 0 }, "gain"), /没有明确方向/);
A.match(compareOutcome({ level: 1 }, "gain"), /方向相合/);
A.throws(() => compareOutcome({ level: 0 }, "bad"));
console.log(
  "逐日财项366天、24节气前后216日次、申亥卯辰方向及条件、换运换日、实绩分离、童限与他法隔离通过",
  flags
);

// 同一天先换运后立春。只展示新流年也须提示当天较早的切点，不开放表外记录。
{
  const chart = buildBaziChart({
    year: 2004,
    month: 11,
    day: 12,
    hour: 10,
    minute: 17,
    gender: "male",
    timezoneOffsetMinutes: 480,
    trueSolarTime: false,
  });
  const d = "2023-02-04";
  for (const fromYear of [2022, 2023]) {
    const { pan, years } = getBirthQimenYears(chart, {
      fromYear,
      toYear: 2023,
    });
    const probe = t => reviewCash(chart, pan, years, d, t);
    const transitions = ["00:17:00 起换运段", "立春 10:42:33 起按新月柱"];
    A.deepEqual(probe("10:42:33").changes, transitions);
    A.deepEqual(probe("").changes, transitions);
    if (fromYear === 2022) {
      A.deepEqual(probe("10:42:32").changes, transitions);
      A.notEqual(
        probe("10:42:32").layers[1].value,
        probe("10:42:33").layers[1].value
      );
    } else {
      A.throws(
        () => probe("10:42:32"),
        /00:17:00 起换运段。立春 10:42:33 起按新月柱.*调整起始年/
      );
      A.throws(
        () => reviewCash(chart, pan, years, d, "", "09:00:00"),
        /09:00:00 参照.*立春 10:42:33.*补填/
      );
      A.throws(() => reviewCash(chart, pan, years, "2022-02-04"), {
        message: "记录不在所列流年内，请调整起始年",
      });
    }
  }
}

import { chart as askChart } from "./chart.mjs";
import { reviewMonths } from "./monthReview.mjs";
import { moneyTiming } from "./moneyTiming.mjs";
import { investmentReview, repaymentReview } from "./investmentReview.mjs";
{
  const caseStamp = "2005-08-03T15:34";
  const question = askChart(caseStamp);
  const other = buildBaziChart({
    year: 2005,
    month: 8,
    day: 3,
    hour: 15,
    minute: 34,
    gender: "male",
    trueSolarTime: false,
  });
  const born = getBirthQimenYears(other, query).pan;
  A.deepEqual(born.pillars, question.pillars);
  A.equal(moneyTiming(question).eligible, true);
  A.equal(canReview(question, years), false);
  A.equal(canReview(pan, years, b), true);
  for (const wrong of [question, born, { ...pan, cells: question.cells }]) {
    A.throws(() => reviewCash(b, wrong, years, "2018-08-23"), /生时盘/);
    A.deepEqual(reviewMonths(b, wrong, years), []);
  }
  for (const wrong of [
    born,
    { ...born, time: caseStamp },
    { ...question, purpose: undefined },
  ]) {
    A.equal(moneyTiming(wrong).eligible, false);
    A.equal(investmentReview(wrong), null);
    A.equal(repaymentReview(wrong), null);
  }
}

import { outcomeDirection } from "./cashReview.mjs";
for (const event of [
  "family",
  "loan",
  "promise",
  "rent",
  "principal",
  "receipt",
]) {
  for (const level of [-1, 0, 1]) {
    A.equal(outcomeDirection({ level }, event), "");
    A.doesNotMatch(
      compareOutcome({ level }, event),
      /方向相合|方向不符|正负并见|流日财项/
    );
  }
}
