import A from "node:assert/strict";
import { consult } from "./read.mjs";
import { shipmentMonths } from "./timing.mjs";
import { shipmentReview } from "./shipmentReview.mjs";
import { chart, branchPalace } from "./chart.mjs";
const get = time =>
  consult(time, "goods", { present: true, trade: "single" }).data.timing[0];
const sample = "2005-11-17T09:51",
  p = get(sample);
const {
  routes: [rows],
  receipt,
} = shipmentReview(sample, p);
A.deepEqual(
  rows.map(r => r.stem + r.n),
  ["辛6", "戊9", "丁8", "丙7"]
);
// 只知 12 月 6 日来电称前一天启运。不能把公历整天都归到癸亥。
A.deepEqual(receipt, {
  boundary: "22:55",
  before: "丁亥月癸亥日",
  after: "丁亥月甲子日",
});
for (const hm of ["00:00", "22:54:59", "22:55:00", "23:59:59"]) {
  const [, month, day] = chart("2005-12-05T" + hm).pillars;
  A.equal(
    month + "月" + day + "日",
    hm < receipt.boundary ? receipt.before : receipt.after
  );
}
// 同案三种记时，不能延伸到整个辛巳时或把不同稿本算成多次反馈。
for (const clock of ["09:17", "09:51", "10:14"]) {
  const base = "2005-11-17T" + clock;
  for (const suffix of ["", ":00", ":01", ":59"]) {
    const time = base + suffix;
    const review = shipmentReview(time, get(time));
    A.equal(review.c.time, time);
    A.deepEqual(review.routes, [rows]);
    A.deepEqual(
      review.receipt,
      !suffix || suffix === ":00" ? receipt : undefined
    );
  }
}
for (const clock of ["09:16", "09:18", "09:50", "09:52", "10:13", "10:15"]) {
  const time = "2005-11-17T" + clock;
  A.equal(shipmentReview(time, get(time)).receipt, undefined);
}
// consult 原盘支持秒值。保留精度，不能把有秒的时刻误报成历法不足。
const exact = sample + ":00";
A.deepEqual(shipmentReview(exact, get(exact)).receipt, receipt);
A.deepEqual(
  shipmentMonths(exact, get(exact)).cycles,
  shipmentMonths(sample, p).cycles
);
A.throws(() => shipmentMonths(exact, p), /本次阴盘/);
for (const [stamp, pillar] of [
  [sample + ":01", "丁亥"],
  ["2020-03-05T10:56:53", "戊寅"],
  ["2020-03-05T10:56:54", "己卯"],
]) {
  const owner = get(stamp);
  const { cycles } = shipmentMonths(stamp, owner);
  A.equal(cycles.length, 12);
  A.equal(cycles[0].pillar, pillar);
  A.equal(shipmentReview(stamp, owner).complete, true);
  A.equal(shipmentReview(stamp, owner).receipt, undefined);
}
const lastSecond = "2099-12-31T23:59:59";
A.equal(shipmentReview(lastSecond, get(lastSecond)).complete, false);
const later = "2005-11-17T09:52";
A.equal(shipmentReview(later, get(later)).receipt, undefined);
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
