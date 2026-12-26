import A from "node:assert/strict";
import { chart, ring, manualChart } from "./chart.mjs";
import { findNames, palacePairs } from "./patternView.mjs";
import { patternConditions } from "./patternConditions.mjs";
import { additional, names } from "./patternBook.mjs";
import { electionEvidence } from "./election.mjs";

A.equal(findNames("").length, 131);
A.equal(findNames("", "extra").length, 50);
A.equal(findNames("", "pairs").length, 81);
A.equal(findNames("青龍回首")[0].pair, "戊丙");
A.equal(findNames("辛＋戊")[0].items[0][0], "困龙被伤");
A.equal(findNames("戊加辛")[0].items[0][0], "青龙折足");
A.deepEqual(
  findNames("庚丁")[0].items.map(v => v[0]),
  ["亭亭之格", "破格"]
);
A.equal(findNames("人遁", "extra").length, 1);
A.ok(findNames("刑格", "pairs").length > 1);
A.equal(findNames("虚构格名").length, 0);
const stems = "乙丙丁戊己庚辛壬癸";
for (const sky of stems)
  for (const ground of stems) {
    const pair = sky + ground;
    A.ok(names[pair].every(([name, ref]) => name && ref));
    A.ok(findNames(sky + " 加 " + ground).some(v => v.pair === pair));
  }
const real = chart("2026-01-01T00:00");
A.deepEqual(
  palacePairs(real, 2).map(v => [v.pair, v.label]),
  [
    ["丙丙", "天盘 · 地盘"],
    ["丙己", "天盘 · 地寄"],
    ["己丙", "天寄 · 地盘"],
    ["己己", "天寄 · 地寄"],
  ]
);
A.deepEqual(palacePairs(real, 5), []);
for (const m of ["chaibu", "zhirun"]) {
  const c = chart(real.time, m);
  A.deepEqual(palacePairs(c, 2), []);
  A.deepEqual(patternConditions(c, 2), []);
}
A.deepEqual(patternConditions(manualChart(real.time, 3), 2), []);
const pairs = new Set(),
  hits = new Set();
for (let i = 0; i < 360; i++) {
  const c = chart(
    new Date(Date.UTC(2026, 0, 1, 2 * i)).toISOString().slice(0, 16)
  );
  for (const n of ring) {
    for (const v of palacePairs(c, n)) {
      A.ok(v.items.length);
      pairs.add(v.pair);
    }
    for (const { name, ref } of patternConditions(c, n)) {
      A.ok(ref && name);
      if (additional.some(v => v[0] === name)) hits.add(name);
    }
  }
}
A.equal(pairs.size, 81);
A.equal(hits.size, 25);
for (const [t, n, expected] of [
  ["2026-01-01T18:00", 1, /天遁/],
  ["2026-01-02T14:00", 1, /墓迫/],
  ["2026-01-02T22:00", 1, /云遁.*青龙逃走/],
  ["2026-01-04T12:00", 7, /虎遁/],
  ["2026-01-05T08:00", 9, /人遁/],
  ["2026-01-14T06:00", 3, /地遁/],
]) {
  const c = chart(t),
    before = electionEvidence(c);
  A.match(
    patternConditions(c, n)
      .map(v => v.name)
      .join(" "),
    expected
  );
  A.deepEqual(electionEvidence(c), before);
  A.equal(
    before.cases.some(v => v.pass && v.n === n),
    false
  );
}
console.log(
  "360 盘 2880 宫查齐 81 干对，50 项附格及状态可查，25 项同宫条件，异名、墓迫和择吉隔离通过"
);
