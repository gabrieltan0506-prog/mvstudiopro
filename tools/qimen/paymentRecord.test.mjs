import A from "node:assert/strict";
import { chart, manualChart, branchPalace } from "./chart.mjs";
import { paymentRecord } from "./paymentRecord.mjs";
import { palaceLabels } from "../../shared/bazi/yinMarks.ts";
const c = chart("2024-02-29T22:55"),
  saved = JSON.stringify(c);
const known = (date = "", time = "") => ({ date, time });
const blank = known();
const now = Date.parse("2024-03-01T12:30:00+08:00");
const loan = (a = blank, b = blank, d = blank, e = blank) =>
  paymentRecord(c, "loan", [a, b, d, e], now);
const day = known("2024-02-29"),
  early = known(day.date, "22:54"),
  late = known(day.date, "22:55"),
  tomorrow = known("2024-03-02");
const notification = loan(early, day, late);
A.equal(notification.received, false);
A.deepEqual(
  notification.entries.map(r => r.order),
  ["问前", "与问时同日，先后待核", "与问时同分钟"]
);
const [a, b, d] = notification.entries.map(r => r.points);
A.deepEqual(b, [a[0], d[0]]);
A.notEqual(a[0].pillar, d[0].pillar);
const receipt = loan(blank, day, late, known("2024-03-01", "12:30"));
A.ok(receipt.received);
A.match(receipt.note, /不计经营收入/);
A.equal(receipt.entries.at(-1).order, "问后");
A.match(loan(late, day, early).note, /记录顺序/);
const delayed = loan(blank, blank, late, early);
A.ok(delayed.received);
A.match(delayed.note, /通知晚于到账/);
A.doesNotMatch(loan(blank, blank, late, day).note, /通知晚于到账/);
A.throws(() => loan(blank, blank, blank, tomorrow), /尚未/);
A.throws(() => loan(known("", "10:00")), /核对/);
A.throws(() => loan(known("2023-02-29")), /日期/);
A.throws(() => loan(known("2024-02-29", "24:10")), /时间/);
A.throws(() => loan(known("2024-03-01", "12:31")), /尚未/);
A.ok(paymentRecord(c, "repayment", [early, tomorrow, late], now).received);
for (const wrong of [
  manualChart(c.time, 2),
  chart(c.time, "chaibu"),
  chart(c.time, "zhirun"),
  { ...c, purpose: "birth" },
])
  A.throws(
    () => paymentRecord(wrong, "loan", [blank, blank, blank, blank], now),
    /原问事/
  );
let same = 0;
for (let i = 0; i < 60; i++) {
  const date = new Date(Date.UTC(2020, 0, i + 1)).toISOString().slice(0, 10);
  const [first, last] = loan(known(date)).entries[0].points;
  if (first.n === last.n) same++;
  for (const p of [first, last]) {
    A.equal(p.n, branchPalace(p.pillar[1]));
    A.deepEqual(p.marks, palaceLabels(p.n, c.cells[p.n], c.chief));
  }
}
A.equal(same, 20);
A.equal(JSON.stringify(c), saved);
console.log(
  "借入四阶段、借出提前收回、倒序与缺项隔离、60日120段及20组同宫通过"
);
