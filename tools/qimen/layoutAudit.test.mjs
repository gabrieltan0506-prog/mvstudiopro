import A from "node:assert/strict";
import { monthTrials } from "./layoutMonth.mjs";
import {
  auditTrial,
  baseNames,
  extraNames,
  traditionalUses,
  bridges,
  starReason,
} from "./layoutAudit.mjs";
import { manualChart, chart, ring } from "./chart.mjs";
import { pairedTrials } from "./shift.mjs";
const places = [3, 4, 6, 7],
  all = [];
const basic = [...monthTrials("2027-01", places, x => all.push(x))].flatMap(
  d => d.hits
);
A.equal(basic.length, 12);
A.equal(new Set([...baseNames, ...extraNames]).size, 15);
A.equal(Object.keys(traditionalUses).length, 9);
for (const [name, count] of [
  ["玉女守门", 42],
  ["奇游禄位", 207],
  ["飞鸟跌穴", 32],
])
  A.equal(all.filter(x => x.fits && x.names.includes(name)).length, count);
const ready = all.filter(x =>
  ["组合待审", "通关待审", "四害待解"].includes(x.status)
);
A.equal(ready.length, 33);
A.equal(ready.filter(x => x.status === "组合待审").length, 15);
A.equal(ready.filter(x => !x.names.length).length, 9);
const raw = ready.filter(x => x.original === x.ju && !x.delta);
A.equal(raw.length, 1);
A.equal(raw[0].time, "2027-01-17T04:55");
A.deepEqual(
  raw[0].opposite.flatMap(x => x.required),
  ["戊击刑", "壬击刑"]
);
A.ok(ready.some(x => x.roles.some(y => y.reason && y.door === "景")));
A.ok(ready.some(x => x.roles.some(y => !y.reason && y.names.length >= 4)));
A.equal(starReason({ star: "辅", door: "休" }), "");
A.equal(starReason({ star: "任", door: "生" }), "");
A.ok(starReason({ star: "柱", door: "生" }));
for (const x of ready) {
  const c = chart(x.time),
    m = manualChart(x.time, x.ju);
  A.equal(x.original, c.ju);
  A.equal(m.dun, c.dun);
  A.deepEqual(m.pillars, c.pillars);
  const t = pairedTrials(m, places).find(v => v.delta === x.delta);
  A.deepEqual({ ...auditTrial(m, t, places), endExclusive: x.endExclusive }, x);
  A.ok(
    x.roles.every(r => places.includes(r.n) && (r.reason || r.names.length))
  );
  A.equal(x.status === "四害待解", !t.clear || t.opposite.pending);
}
const b = pairedTrials(manualChart("2027-01-06T18:55", 4))[0].board;
const paths = new Set();
for (const day of ring)
  for (const hour of ring) {
    const rows = bridges({ ...b, day, hour }, []);
    for (const r of rows) {
      paths.add(r.path);
      A.ok(![day, hour].includes(r.n));
      A.equal(r.opposite.rows[0].opposite, 10 - r.n);
    }
  }
A.equal(paths.size, 5);
for (const [date, ju, delta, field] of [
  ["02T00:00", 6, -3, "hurt"],
  ["06T18:55", 4, 3, "conflict"],
]) {
  const hit = all.find(
    x => x.time === "2027-01-" + date && x.ju === ju && x.delta === delta
  );
  A.ok(hit[field]);
  A.equal(hit.middle[0].n, 1);
  A.equal(hit.middle[0].state, "不取");
  A.ok(!ready.includes(hit));
}
console.log("一月原局与自选局分列，33盘，五行通关及受限旁列通过");

A.equal(ready.filter(x => x.names.length === 2).length, 9);
A.equal(ready.filter(x => x.names.length >= 3).length, 6);
A.equal(ready.filter(x => x.total === 2).length, 15);
A.equal(ready.filter(x => x.total >= 3).length, 12);
A.deepEqual(
  extraNames.filter(n => traditionalUses[n]),
  ["天遁", "人遁"]
);
for (const x of all) {
  A.equal(
    x.total,
    new Set([...x.names, ...x.other.flatMap(o => o.names)]).size
  );
  A.ok(x.other.every(o => x.roles.every(v => v.n !== o.n)));
  A.ok(x.names.every(n => !traditionalUses[n] || ["天遁", "人遁"].includes(n)));
}

import { meanings } from "./layoutMeanings.mjs";
A.deepEqual(
  new Set(Object.keys(meanings)),
  new Set([...baseNames, ...extraNames])
);
for (const values of Object.values(meanings)) {
  A.equal(values.length, 5);
  A.ok(values.every(x => x.trim()));
}
