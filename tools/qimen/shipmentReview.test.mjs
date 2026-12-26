import A from "node:assert/strict";
import { consult } from "./read.mjs";
import { shipmentReview } from "./shipmentReview.mjs";
import { chart, branchPalace } from "./chart.mjs";
const get = time =>
  consult(time, "goods", { present: true, trade: "single" }).data.timing[0];
const sample = "2005-11-17T09:51",
  p = get(sample);
const {
  routes: [rows],
} = shipmentReview(sample, p);
A.deepEqual(
  rows.map(r => r.stem + r.n),
  ["辛6", "戊9", "丁8", "丙7"]
);
A.equal(rows[0].months[0].pillar, "丁亥");
A.equal(rows[1].months[0].trigger, "冲动");
A.equal(rows[1].months[0].pillar, "戊子");
A.equal(rows[3].months[0].trigger, "冲实");
A.throws(() => shipmentReview(sample, { ...p }));
A.throws(() => shipmentReview("2005-11-17T09:52", p));
A.throws(() =>
  shipmentReview(
    sample,
    consult(sample, "job", { present: true }).data.timing[0]
  )
);
let fork = 0,
  repeat = 0;
for (let i = 0; i < 360; i++) {
  const t = new Date(Date.UTC(2026, 0, 1, 2 * i)).toISOString().slice(0, 16),
    { c, routes, complete } = shipmentReview(t, get(t));
  A.ok(complete);
  if (routes.length > 1) fork++;
  for (const rows of routes) {
    if (rows.length < 4) repeat++;
    A.equal(new Set(rows.map(r => r.n)).size, rows.length);
    A.equal(rows[0].n, c.locate(c.pillars[3][0]));
    for (const [j, r] of rows.entries()) {
      if (j) {
        A.ok(c.cells[rows[j - 1].n].ground.includes(r.stem));
        A.ok(c.cells[r.n].sky.includes(r.stem));
      }
      A.ok([2, 4].includes(r.months.length));
      for (const m of r.months) {
        const n = branchPalace(m.pillar[1]);
        A.equal(n, m.trigger === "填实" ? r.n : 10 - r.n);
        if (i % 30 === 0) {
          const mid =
            (Date.parse(m.start + "+08:00") +
              Date.parse(m.endExclusive + "+08:00")) /
            2;
          A.equal(
            chart(new Date(mid + 28800000).toISOString().slice(0, 16))
              .pillars[1],
            m.pillar
          );
        }
      }
    }
  }
}
A.ok(fork && repeat);
const t = "2099-12-26T12:00";
A.equal(shipmentReview(t, get(t)).complete, false);
console.log("360盘，寄干分路", fork, "回到已用宫位", repeat);
