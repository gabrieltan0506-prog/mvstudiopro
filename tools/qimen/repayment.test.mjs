import A from "node:assert/strict";
import { manualChart } from "./chart.mjs";
import { repaymentReview, repaymentPillars } from "./investmentReview.mjs";
import { practiceSources } from "./practiceSources.mjs";
import { consult } from "./read.mjs";

const ask = (time, options = {}) =>
  consult(time, "money", { present: true, moneyMode: "repayment", ...options });
const patterns = {
  乙辛: "青龙逃走",
  丙庚: "荧入太白",
  庚戊: "天乙伏宫",
  戊庚: "值符飞宫",
  戊辛: "青龙折足",
};
// 每组依次核实债主、欠款人两方原宫。只有各宫主干参与格名判断。
for (const [date, owner, debtor, a, b] of [
  ["02-10T06:17", 6, 8, "乙辛", "辛癸"],
  ["07-05T20:17", 7, 6, "丙庚", "庚辛"],
  ["02-08T22:17", 8, 3, "己乙", "乙辛"],
  ["02-29T20:17", 3, 7, "庚丙", "丙庚"],
  ["01-13T16:17", 9, 7, "癸庚", "庚戊"],
  ["02-26T16:17", 9, 2, "壬戊", "戊庚"],
  ["07-23T04:17", 9, 6, "己戊", "戊辛"],
  ["03-07T22:17", 7, 4, "壬辛", "辛戊"],
  ["02-05T00:17", 4, 6, "庚戊", "戊庚"],
  ["02-28T14:17", 4, 7, "戊辛", "辛丁"],
  ["01-02T02:17", 3, 3, "辛辛", "辛辛"],
  ["03-02T16:17", 2, 7, "壬丁", "丁庚"],
  ["02-26T02:17", 2, 2, "戊戊", "戊戊"],
]) {
  const r = ask("2032-" + date),
    v = r.data.repayment;
  A.deepEqual(
    v.seats,
    [
      ["债主", owner],
      ["欠款人", debtor],
    ],
    date
  );
  A.deepEqual(
    v.rows.map(x => [x.n, x.pair]),
    owner === debtor
      ? [[owner, a]]
      : [
          [owner, a],
          [debtor, b],
        ],
    date
  );
  for (const row of v.rows) {
    A.equal(row.risk, Object.hasOwn(patterns, row.pair), date);
    if (row.risk) A.equal(row.pattern, patterns[row.pair], date);
    if (row.pair === "辛戊") A.equal(row.pattern, "困龙被伤");
    A.ok(row.pattern && row.description.includes(row.pattern), date);
    A.ok(r.detail.includes(row.description), date);
  }
  A.equal(
    v.risk,
    v.rows.some(x => x.risk),
    date
  );
  A.ok(v.title && v.detail && !/undefined|NaN/.test(r.detail));
}
// 只有值使落入对应格局，不可据此把借入的取用套给借出方。
for (const [date, gate, pair] of [
  ["03-02T18:17", 6, "庚戊"],
  ["01-16T10:17", 9, "戊庚"],
  ["01-07T06:17", 1, "戊辛"],
]) {
  const r = ask("2032-" + date),
    g = r.c.cells[r.c.gate];
  A.equal(g.n, gate);
  A.equal(g.sky[0] + g.ground[0], pair);
  A.ok(r.data.repayment.rows.every(x => x.n !== gate && !x.risk));
  A.equal(r.data.repayment.risk, false);
}
// W27 ¶1276 只核天乙宫所临八神。另宫的神、格名中的蛇、反向相生均不代入。
for (const [time, god, link, blocked] of [
  ["2026-10-01T20:23:46", "腾蛇", "天乙生值符", true],
  ["2026-11-03T20:23:46", "玄武", "天乙生值符", true],
  ["2026-10-05T04:23:46", "腾蛇", "值符克天乙", false],
  ["2026-10-07T06:23:46", "玄武", "天乙克值符", false],
  ["2032-01-02T02:17", "值符", "天乙与值符同宫", false],
]) {
  const { c, data, detail } = ask(time);
  A.equal(c.cells[data.repayment.seats[1][1]].god, god);
  A.ok(detail.includes(link), time);
  A.equal(detail.includes("催收可能受阻"), blocked, time);
  if (blocked) {
    A.ok(detail.includes("天乙临" + god));
    A.match(detail, /W27 ¶1276.*天盘干旺衰/);
    A.equal(data.repayment.risk, false);
  }
  A.equal(data.timing, undefined);
}
// 按洛书宫数独立查本位星，含坤二天芮、同宫去重、寄干与空亡原位。
const stars = {
  1: "蓬",
  2: "芮",
  3: "冲",
  4: "辅",
  6: "心",
  7: "柱",
  8: "任",
  9: "英",
};
const seen = new Set();
for (let i = 0; i < 720; ++i) {
  const t = new Date(Date.UTC(2032, 0, 1, i * 2, 17))
    .toISOString()
    .slice(0, 16);
  const r = ask(t),
    v = r.data.repayment,
    cells = Object.values(r.c.cells);
  const owner = cells.find(x => x.god === "值符"),
    debtor = cells.find(x => x.star === stars[owner.n]);
  seen.add(owner.n);
  const [m, d, h] = r.c.pillars.slice(1).map(p => r.c.locate(p[0]));
  const aux = r.data.repaymentPillars;
  A.deepEqual(
    aux.rows,
    [
      ["日干", d],
      ["月干", m],
      ["时干", h],
    ],
    t
  );
  const phase = ["", "水", "土", "木", "木", "", "金", "金", "土", "火"];
  const supports = ["木火", "火土", "土金", "金水", "水木"].includes(
    phase[debtor.n] + phase[owner.n]
  );
  A.equal(v.detail.includes("天乙生值符"), supports, t);
  A.equal(
    v.detail.includes("催收可能受阻"),
    supports && ["玄武", "腾蛇"].includes(debtor.god),
    t
  );
  A.equal(aux.vacant, r.c.cells[m].void, t);
  A.equal(
    aux.resistance,
    r.c.cells[m].god === "白虎" &&
      ["木土", "土水", "水火", "火金", "金木"].includes(phase[m] + phase[d]),
    t
  );
  A.equal(aux.detail.includes("回应是否强硬"), aux.resistance, t);
  A.equal(aux.detail.includes("是否已联系"), aux.vacant, t);
  A.deepEqual(
    v.seats,
    [
      ["债主", owner.n],
      ["欠款人", debtor.n],
    ],
    t
  );
  const rows = [...new Set([owner, debtor])].map(x => [
    x.n,
    x.sky[0] + x.ground[0],
  ]);
  A.deepEqual(
    v.rows.map(x => [x.n, x.pair]),
    rows,
    t
  );
  A.equal(
    v.risk,
    rows.some(([, pair]) => Object.hasOwn(patterns, pair)),
    t
  );
  for (const key of ["loan", "investment", "timing"])
    A.equal(r.data[key], undefined, t);
}
A.equal(seen.size, 8);
const sample = "2032-02-05T00:17";
for (const method of ["zhirun", "chaibu"])
  A.equal(ask(sample, { method }).data.repayment, null);
for (const moneyMode of ["business", "loan", "investment"])
  A.equal(ask(sample, { moneyMode }).data.repayment, undefined);

for (const [time, expected] of [
  ["2032-01-13T16:17", /兑七宫.*门迫.*不以吉论/],
  ["2032-02-26T02:17", /债主、欠款人.*甲入墓.*不以吉论/],
  ["2032-01-02T02:17", /不能据此认定本金能收回/],
  ["2032-02-05T00:17", /本金.*难以收回.*周转.*受阻/],
]) {
  const baseline = ask(time);
  A.match(baseline.detail, expected);
  A.equal(repaymentReview(manualChart(time, 1)), null);
  A.equal(repaymentReview({ ...baseline.c, time: undefined }), null);
  for (const variant of [
    { present: false },
    { target: "spouse", targetPresent: true },
    { target: "spouse", targetPresent: false },
  ]) {
    const r = ask(time, variant);
    A.deepEqual(r.data.repayment, baseline.data.repayment);
    A.equal(r.data.repaymentPillars, undefined);
    A.ok(!practiceSources(r, "money").some(x => x.id === "马2"));
  }
}

for (const opts of [
  { method: "chaibu" },
  { method: "zhirun" },
  { relation: "solo" },
  { moneyMode: "investment" },
  { moneyMode: "loan" },
])
  A.equal(ask(sample, opts).data.repaymentPillars, undefined);
A.equal(repaymentPillars(manualChart(sample, 1)), null);
A.equal(repaymentPillars({ ...ask(sample).c, purpose: "birth" }), null);
