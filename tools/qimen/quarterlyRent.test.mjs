import assert from "node:assert/strict";
import { quarterlyRent } from "./quarterlyRent.mjs";

const now = Date.parse("2020-12-31T16:00:00Z");
const sample = [
  {
    start: "2020-12-07 01:00:00",
    end: "2021-01-05 03:10:20",
    phases: [{ level: 0 }],
  },
  {
    start: "2021-01-05 03:10:20",
    end: "2021-02-03 22:50:00",
    phases: [{ level: 1 }],
  },
];
const snapshot = structuredClone(sample);
const periods = quarterlyRent(sample, "2020-01", "2021-06-30", now);
assert.deepEqual(
  periods.map(r => r.ym),
  ["2020-01", "2020-04", "2020-07", "2020-10", "2021-01", "2021-04", "2021-07"]
);
assert.deepEqual(
  periods.map(r => r.state),
  ["回看", "回看", "回看", "回看", "本月核对", "租期内待缴", "续租才缴"]
);
assert.equal(periods.filter(r => r.conditional).length, 1);
assert.deepEqual(periods[4].parts, sample);
assert.deepEqual(sample, snapshot);
assert.equal(
  quarterlyRent([], "2020-01", "2020-04-15", now)[1].state,
  "到期当月，核对缴租日"
);
assert.equal(quarterlyRent([], "2020-01", "2020-02-29", now).length, 2);
assert.equal(quarterlyRent([], "2020-01", "2030-01-01", now).length, 20);
assert.equal(quarterlyRent([], "2021-01", "", now - 1)[0].state, "按周期推列");
assert.equal(quarterlyRent([], "2021-01", "", now).length, 4);
for (const bad of ["2021-02-29", "2021-06-31", "2021-08", "2020-12-31"])
  assert.throws(() => quarterlyRent([], "2021-01", bad, now), /到期日/);
assert.throws(() => quarterlyRent([], "2021-13"), /首个缴租月/);
for (const missing of [
  sample.slice(1),
  sample.slice(0, 1),
  [sample[0], { ...sample[1], start: "2021-01-05 03:10:21" }],
  [sample[0], { ...sample[1], phases: [] }],
]) {
  assert.deepEqual(quarterlyRent(missing, "2021-01", "", now)[0].parts, []);
}
console.log("季租年度与跨年、到期、闰日、交节缺段、北京时间月界通过");
const fixed = (start, end = "") => quarterlyRent(sample, start, end, now);
assert.deepEqual(fixed("2021-01-01")[0].parts, sample.slice(0, 1));
assert.equal(fixed("2021-01-01")[0].state, "今日核对");
assert.deepEqual(fixed("2021-01-05")[0].parts, sample);
assert.deepEqual(fixed("2021-01-06")[0].parts, sample.slice(1));
assert.throws(() => fixed("2021-02-29"), /首月/);
assert.throws(() => fixed("2021-01-05", "2021-01-04"), /早于/);
assert.equal(fixed("2021-01-01", "2021-04-01")[1].conditional, false);
assert.equal(fixed("2021-01-02", "2021-04-01")[1].conditional, true);
assert.equal(fixed("2021-01-31")[1].invalid, true);
assert.deepEqual(fixed("2021-01-31")[1].parts, []);
assert.equal(fixed("2021-01-31")[2].date, "2021-07-31");
assert.deepEqual(
  fixed("2020-03-01", "2021-05-31").map(p => p.date),
  [
    "2020-03-01",
    "2020-06-01",
    "2020-09-01",
    "2020-12-01",
    "2021-03-01",
    "2021-06-01",
  ]
);
console.log("固定日期、交节前后、同日双段、到期当日、短月不滚动通过");

for (const changed of [
  { partial: true },
  { phases: [{ from: sample[0].start }] },
  { phases: [{ to: sample[0].end }] },
  {
    phases: [
      { from: sample[0].start, to: "2021-01-01 10:00:00" },
      { from: "2021-01-01 10:00:01", to: sample[0].end },
    ],
  },
]) {
  const row = { ...sample[0], ...changed };
  assert.deepEqual(quarterlyRent([row], "2021-01-01", "", now)[0].parts, []);
}

// 续租期遇短月，保留两项提醒，不把不存在的缴租日列入当前租期。
for (const [start, end, ym] of [
  ["2022-11-29", "2023-01-31", "2023-02"],
  ["2022-10-31", "2023-03-31", "2023-04"],
]) {
  const last = fixed(start, end).at(-1);
  assert.equal(last.ym, ym);
  assert.equal(last.conditional, true);
  assert.equal(last.invalid, true);
  assert.match(last.state, /续租才缴.*本月没有/);
  assert.deepEqual(last.parts, []);
}
assert.equal(fixed("2022-11-29", "2023-02-28")[1].conditional, false);
assert.equal(fixed("2022-11-29")[1].conditional, false);
