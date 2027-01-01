import A from "node:assert/strict";
import { chart, manualChart, branchPalace } from "./chart.mjs";
import { loanReview, loanDirection } from "./loanReview.mjs";
import {
  investmentReview,
  repaymentReview,
  repaymentPillars,
} from "./investmentReview.mjs";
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
// 纸295–298 的“三天后”只限定对方现身协商，末句还款无独立日期。
const collection = chart("2007-06-06T09:10");
const undated = { ...blank, undated: true };
const paid = paymentRecord(
  collection,
  "repayment",
  [blank, blank, undated],
  now
);
A.equal(paid.received, true);
A.deepEqual(paid.entries, [{ label: "实际收回", undated: true, points: [] }]);
A.match(paid.note, /是否全部收回另核/);
for (const [mode, rows] of [
  ["repayment", [undated, blank, blank]],
  ["repayment", [blank, undated, blank]],
  ["repayment", [blank, blank, { ...day, undated: true }]],
  ["repayment", [blank, blank, { ...undated, time: "09:10" }]],
  ["repayment", [blank, blank, { ...blank, undated: "true" }]],
  ["loan", [blank, blank, blank, undated]],
  ["business", [blank, blank, undated]],
  ["investment", [blank, blank, undated]],
])
  A.throws(() => paymentRecord(collection, mode, rows, now), /日期/);
// 新表与原四栏都以实际到账为准。首次递件与确认受理可独立回填。
const filing = (...rows) => paymentRecord(c, "loan", rows, now);
const filed = filing(day, blank, blank, blank, blank, blank);
A.equal(filed.received, false);
A.deepEqual(
  filed.entries.map(r => r.label),
  ["首次递件"]
);
A.match(filed.note, /已登记递件，未填写受理记录/);
A.equal(filed.entries[0].points.length, 2);
const accepted = filing(blank, late, blank, blank, blank, blank);
A.equal(accepted.received, false);
A.match(accepted.note, /已登记受理，批准与到账另核/);
A.equal(accepted.entries[0].label, "确认受理");
A.doesNotMatch(filing(late, late, early, late, blank, blank).note, /记录顺序/);
A.match(filing(late, early, blank, blank, blank, blank).note, /确认受理与先前/);
A.throws(
  () => filing(tomorrow, blank, blank, blank, blank, blank),
  /首次递件尚未/
);
A.throws(() => filing(day, blank, blank, blank, blank), /记录栏位/);
A.deepEqual(
  filing(blank, blank, early, day, late, late),
  loan(early, day, late, late)
);
// 一分钟内也可能先到账再收到通知。缺秒不能当作第零秒。
const exact = second => known(day.date, "22:55:" + second);
A.match(loan(blank, blank, exact("01"), exact("00")).note, /通知晚于到账/);
A.doesNotMatch(loan(blank, blank, exact("01"), late).note, /通知晚于到账/);
A.equal(
  filing(exact("00"), exact("01"), blank, blank, blank, blank).entries[0].order,
  "与问时同秒"
);
A.match(
  filing(exact("01"), exact("00"), blank, blank, blank, blank).note,
  /确认受理与先前/
);
for (const value of ["1", "60", "00.1", "xx"])
  A.throws(() => loan(exact(value)), /时间/);
const rightNow = known("2024-03-01", "12:30:01");
A.throws(() => loan(rightNow), /尚未发生/);
A.ok(
  paymentRecord(c, "repayment", [blank, rightNow, blank], now).entries.length
);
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
// 当天只记日期，实收不能落在尚未到来的子初。约定还款仍可在未来。
const futureAsk = chart("2024-03-01T22:55");
const today = known("2024-03-01");
const zi = Date.parse(futureAsk.time + "+08:00");
for (const mode of ["loan", "repayment", "business", "investment"]) {
  const rows = Array(mode === "loan" ? 4 : 3).fill(today);
  for (const at of [now, zi - 1, zi]) {
    const { entries } = paymentRecord(futureAsk, mode, rows, at);
    for (const { label, points, order, cutoff } of entries) {
      A.equal(
        cutoff,
        label === "约定还款"
          ? undefined
          : at === now
            ? "12:30:00.000"
            : at === zi
              ? "22:55:00.000"
              : "22:54:59.999"
      );
      const both = label === "约定还款" || at === zi;
      const days = points.filter(p => !p.unit || p.unit === "日");
      A.deepEqual(
        days.map(p => p.pillar),
        both ? ["甲子", "乙丑"] : ["甲子"],
        label
      );
      A.equal(order, both ? "与问时同日，先后待核" : "问前", label);
    }
  }
}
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
  "借入六阶段与原四栏、借出提前收回、倒序与缺项隔离、60日120段及20组同宫通过"
);

const trade = (mode, date, time = "", at = now) =>
  paymentRecord(c, mode, [known(date, time), blank, blank], at);
const read = (date, time, at) =>
  trade("business", date, time, at).entries[0].points;
const spring = "2024-02-04";
const columns = rows => rows.map(x => x.pillar + x.unit);
// 交节在整秒之间，经营与投资的分段标记要与实际排盘一致，不能把下一柱提前。
for (const [date, minute, cut, name, before, after] of [
  ["2006-07-07", "13:51", "13:51:23.048", "小暑", "甲午", "乙未"],
  [spring, "16:27", "16:27:04.535", "立春", "乙丑", "丙寅"],
]) {
  const at = Date.parse(date + "T" + cut + "+08:00");
  const second = Math.floor(at / 1000) * 1000;
  const pillarAt = ms =>
    chart(new Date(ms + 28800000).toISOString().slice(0, 19)).pillars[1];
  A.equal(pillarAt(second), before);
  A.equal(pillarAt(second + 1000), after);
  for (const mode of ["business", "investment"]) {
    for (const [ms, pillar] of [
      [second, before],
      [second + 1000, after],
    ]) {
      const time = new Date(ms + 28800000).toISOString().slice(11, 19);
      const entry = trade(mode, date, time, ms).entries[0];
      A.deepEqual(
        entry.points.filter(p => p.unit === "月").map(p => p.pillar),
        [pillar]
      );
      A.deepEqual(
        entry.points.map(p => p.pillar),
        chart(date + "T" + time).pillars
      );
    }
  }
  for (const mode of ["business", "investment"]) {
    for (const value of ["", minute]) {
      const months = now =>
        trade(mode, date, value, now)
          .entries[0].points.filter(v => v.unit === "月")
          .map(v => [v.pillar, v.when]);
      A.deepEqual(months(at - 1), [[before, ""]]);
      A.deepEqual(months(at), [
        [before, name + " " + cut + " 前"],
        [after, name + " " + cut + " 起"],
      ]);
      A.deepEqual(months(second + 1000), months(at));
    }
  }
}
A.deepEqual(columns(read(spring, "16:26")), [
  "癸卯年",
  "乙丑月",
  "戊戌日",
  "庚申时",
]);
A.deepEqual(columns(read(spring, "16:27")), [
  "癸卯年",
  "甲辰年",
  "乙丑月",
  "丙寅月",
  "戊戌日",
  "庚申时",
]);
A.deepEqual(columns(read(spring, "16:28")), [
  "甲辰年",
  "丙寅月",
  "戊戌日",
  "庚申时",
]);
A.deepEqual(columns(read(spring)), [
  "癸卯年",
  "甲辰年",
  "乙丑月",
  "丙寅月",
  "戊戌日",
  "己亥日",
]);
A.deepEqual(columns(read(spring, "", Date.parse(spring + "T16:26:00+08:00"))), [
  "癸卯年",
  "乙丑月",
  "戊戌日",
]);
A.equal(read(spring, "22:54")[2].pillar, "戊戌");
A.equal(read(spring, "22:55")[2].pillar, "己亥");
A.equal(read(spring, "22:55")[3].pillar, "甲子");
A.equal(read("2024-02-19").length, 4);
for (const mode of ["business", "investment"]) {
  A.throws(() => trade(mode, tomorrow.date), /尚未/);
  A.throws(() => trade(mode, "2024-02-30"), /日期/);
  A.throws(() => trade(mode, spring, "25:30"), /时间/);
  for (const bad of [
    manualChart(c.time, 1),
    chart(c.time, "chaibu"),
    chart(c.time, "zhirun"),
    { ...c, purpose: "birth" },
  ])
    A.throws(
      () => paymentRecord(bad, mode, [day, blank, blank], now),
      /原问事/
    );
  const notPaid = paymentRecord(c, mode, [early, late, blank], now);
  A.equal(notPaid.received, false);
  A.match(notPaid.note, /没有实收记录/);
  const paid = paymentRecord(c, mode, [day, late, early], now);
  A.ok(paid.received);
  A.match(paid.note, /记录顺序/);
  A.match(paid.note, mode === "business" ? /收入不等于利润/ : /本金与收益另核/);
  A.equal(paid.entries.length, 3);
  for (const r of paid.entries)
    for (const p of r.points) {
      A.equal(p.n, branchPalace(p.pillar[1]));
      A.deepEqual(p.marks, palaceLabels(p.n, c.cells[p.n], c.chief));
    }
}
A.equal(JSON.stringify(c), saved);
console.log(
  "经营与投资的交节分钟、子初、时柱缺省、分阶段实收、未来记录和原盘隔离通过"
);

// W14 ¶596–616 和 W21 ¶909–927 记同一酒店。两个未时都不合阳二局，
// 午时只合局数，时柱、资本和生门位置不合，不能倒推真实问时。
const hotel = time => chart("2005-06-13T" + time);
const layout = p => [
  p.pillars[3],
  p.ju,
  p.locate("戊"),
  Object.values(p.cells).find(x => x.door === "生").n,
];
for (const t of ["13:17", "13:38"])
  A.deepEqual(layout(hotel(t)), ["己未", 3, 9, 4]);
A.deepEqual(layout(hotel("12:00")), ["戊午", 2, 9, 1]);

// 回查的问前问后和原宫都以同一张自然问盘为准，借入款兼查旧四栏。
for (const input of [
  { ...manualChart(c.time, c.ju), manual: false },
  { ...manualChart(c.time, 2), manual: false },
  { ...c, time: "2024-03-01T11:55" },
  { ...c, cells: { ...c.cells, 8: { ...c.cells[8], shiftedOuter: "辛" } } },
]) {
  for (const [mode, size] of [
    ["business", 3],
    ["investment", 3],
    ["loan", 6],
    ["loan", 4],
    ["repayment", 3],
  ]) {
    const records = [
      ...Array(size - 1).fill(blank),
      known("2024-03-01", "10:00"),
    ];
    A.throws(() => paymentRecord(input, mode, records, now), /重新起局/);
  }
  for (const review of [
    investmentReview,
    repaymentReview,
    repaymentPillars,
    loanReview,
    loanDirection,
  ])
    A.throws(() => review(input, 7), /重新起局/);
}
const changedLocator = { ...c, locate: () => A.fail("不能沿用外部定位") };
A.deepEqual(repaymentReview(changedLocator), repaymentReview(c));
A.deepEqual(
  paymentRecord(changedLocator, "business", [day, blank, blank], now),
  paymentRecord(c, "business", [day, blank, blank], now)
);
