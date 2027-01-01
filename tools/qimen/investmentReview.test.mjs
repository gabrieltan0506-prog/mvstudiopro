import A from "node:assert/strict";
import { consult } from "./read.mjs";
import { manualChart } from "./chart.mjs";
import { practiceSources } from "./practiceSources.mjs";
import { investmentReview } from "./investmentReview.mjs";

const ask = (t, options = {}) =>
  consult(t, "money", { moneyMode: "investment", present: true, ...options });
const sample = "2032-06-29T08:17";
for (const [date, pair, risk, match] of [
  ["01-01T00:17", "戊辛", true, /青龙折足.*资金接续/],
  ["06-29T08:17", "丙庚", true, /荧入太白/],
  ["02-06T10:17", "乙辛", true, /青龙逃走.*兼见云遁/],
  ["03-01T22:17", "乙辛", true, /兼见云遁.*生门宫见门迫/],
  ["07-01T08:17", "戊庚", true, /资金、生门在乾六宫.*值符飞宫/],
  ["02-24T02:17", "庚戊", true, /天乙伏宫/],
  ["01-04T18:17", "庚丙", false, /太白入荧/],
  ["01-05T10:17", "辛乙", false, /白虎猖狂/],
  ["03-09T22:17", "癸辛", false, /癸加辛/],
  ["09-25T02:17", "辛乙", false, /天盘戊为寄干.*共用宫见空亡/],
]) {
  const r = ask("2032-" + date);
  const v = r.data.investment;
  A.equal(v.rows.at(-1).pair, pair);
  A.equal(v.risk, risk);
  A.match(r.detail, match);
  A.equal(r.detail.includes("破财风险偏高"), risk);
  A.equal(r.detail.includes("不能据此推定盈利"), !risk);
  if (pair !== "乙辛") A.doesNotMatch(r.detail, /兼见云遁/);
}
// 逐局由天盘戊和生门重新取位置，旁宫和寄干不参与主干组合。
const seen = new Set();
for (let i = 0; i < 720; i++) {
  const time = new Date(Date.UTC(2032, 0, 1, i * 2)).toISOString().slice(0, 16);
  const r = ask(time),
    v = r.data.investment;
  const cells = Object.values(r.c.cells).filter(c => c?.door);
  const fund = cells.find(c => c.sky.includes("戊")),
    sales = cells.find(c => c.door === "生");
  A.deepEqual(v.seats, [
    ["资金", fund.n],
    ["生门", sales.n],
  ]);
  A.deepEqual(
    v.rows.map(row => row.n),
    [...new Set([fund.n, sales.n])]
  );
  const hits = [fund, sales]
    .map(cell => cell.sky[0] + cell.ground[0])
    .filter(pair => ["乙辛", "丙庚", "戊辛", "戊庚", "庚戊"].includes(pair));
  A.equal(v.risk, hits.length > 0);
  for (const hit of hits) seen.add(hit);
  A.equal(r.data.timing, undefined);
  A.equal(r.data.loan, undefined);
  A.ok(!practiceSources(r, "money").some(n => n.id === "马2"));
}
A.deepEqual(seen, new Set(["乙辛", "丙庚", "戊辛", "戊庚", "庚戊"]));
for (const method of ["zhirun", "chaibu"]) {
  const r = ask(sample, { method });
  A.equal(r.data.investment, null);
  A.doesNotMatch(r.ref + r.detail, /天盘戊|乙辛|丙庚|破财/);
}
for (const moneyMode of ["loan", "business"]) {
  const r = ask(sample, { moneyMode });
  A.equal(r.data.investment, undefined);
  A.doesNotMatch(r.detail, /破财风险偏高/);
}
A.equal(investmentReview(manualChart(sample, 1)), null);
A.equal(investmentReview({ ...ask(sample).c, time: undefined }), null);
