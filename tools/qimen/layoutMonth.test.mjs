import A from "node:assert/strict";
import { monthTrials, verifyOpeningTime } from "./layoutMonth.mjs";
import { chart } from "./chart.mjs";
import { clockwise } from "./shift.mjs";

const places = [3, 4, 6, 7];
const jan = [...monthTrials("2027-01", places)];
A.equal(jan.length, 31);
A.equal(
  jan.reduce((sum, d) => sum + d.count, 0),
  374
);
const rest = jan.flatMap(d => d.rest);
A.deepEqual(
  rest.map(e => [e.time, e.original === e.ju, e.n, e.ju]),
  [
    ["2027-01-03T02:55", false, 6, 1],
    ["2027-01-13T02:55", true, 6, 1],
    ["2027-01-23T02:55", false, 6, 1],
  ]
);
for (const e of rest) {
  A.equal(verifyOpeningTime(e, [6], "04:54:59").day, 6);
  A.throws(() => verifyOpeningTime(e, [7], "03:00"), /重新筛选/);
  A.throws(() => verifyOpeningTime(e, [], "04:55"), /不含结束/);
  for (const changed of [
    { delta: 1 },
    { n: 7 },
    { original: 0 },
    { endExclusive: "06:55" },
    { ju: 9 },
  ]) {
    A.throws(
      () => verifyOpeningTime({ ...e, ...changed }, [], "03:12:34"),
      /重新筛选/
    );
  }
}
const all = jan.flatMap(d => d.hits);
A.deepEqual(
  all.map(h => [
    h.time,
    h.endExclusive,
    h.ju,
    clockwise(h.delta),
    h.state,
    h.roles[0].patterns.join(),
  ]),
  ["0", "1", "2"].flatMap(i => [
    ...[4, 5].map(delta => [
      "2027-01-" + i + "8T12:55",
      "14:55",
      3,
      delta,
      delta === 4 ? "无四害待审" : "四害待解",
      "青龙转光",
    ]),
    ...[0, 7].map(delta => [
      "2027-01-" + i + "9T10:55",
      "12:55",
      8,
      delta,
      delta ? "无四害待审" : "四害待解",
      "青龙回首",
    ]),
  ])
);
A.ok(all.every(h => h.dun === "阳" && h.roles.length === 1));
for (const month of ["2028-02", "2027-06", "2026-12"]) {
  const days = [...monthTrials(month, [])];
  if (month === "2028-02") A.equal(days.length, 29);
  for (const { date, hits } of days)
    for (const h of hits) {
      const end = new Date(
        Date.parse(date + "T" + h.endExclusive + "Z") - 60000
      )
        .toISOString()
        .slice(0, 16);
      for (const t of [h.time, end]) {
        const c = chart(t);
        A.equal(c.dun, h.dun);
        A.deepEqual(c.pillars, h.pillars);
      }
      A.equal(
        h.roles.some(r => r.harms.length) || h.opposite.pending,
        h.state === "四害待解"
      );
    }
}
A.throws(() => monthTrials("2027-13", places).next(), /有效月份/);
A.throws(() => monthTrials("2027-01", [5]).next(), /方位/);

A.match(all[0].opposite.text, /正东.*空亡只标不解/);
A.match(all[1].opposite.text, /东南.*壬击刑/);
A.match(all[2].opposite.text, /东南.*癸击刑/);
A.match(all[3].opposite.text, /正东.*无四害/);
A.equal(verifyOpeningTime(all[0], places, "13:08").day, 7);
A.equal(verifyOpeningTime(all[3], places, "12:54").hour, 7);
for (const t of ["10:54", "12:55", "", "13:22"])
  A.throws(() => verifyOpeningTime(all[3], places, t));
A.throws(() => verifyOpeningTime(all[1], places, "13:00"));
A.throws(() => verifyOpeningTime(all[3], [6], "12:00"));
