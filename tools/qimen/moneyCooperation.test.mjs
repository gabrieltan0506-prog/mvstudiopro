import A from "node:assert/strict";
import { chart } from "./chart.mjs";
import { consult } from "./read.mjs";
import { timingWindows } from "./timing.mjs";
import { capitalAndSales } from "../../shared/bazi/yinBusiness.ts";

// W09 ¶3782–3809、《移星换斗实战技术揭秘》第 262–263 页。
// 日戊与月甲看合作双方，离宫地盘戊与坤宫天盘戊不是两笔到账记录。
const time = "2006-06-28T11:03";
const c = chart(time);
const day = c.locate(c.pillars[2][0]);
const month = c.locate(c.pillars[1][0]);
A.deepEqual(
  [day, month, c.cells[day].sky, c.cells[month].ground],
  [2, 9, "戊", "戊"]
);
const { capital, sales } = capitalAndSales(c);
A.deepEqual([capital.n, sales.n], [2, 3]);

// 时干恰好也是戊。单品按时干冲坤列出相同两年，不能据此验证合作或收款。
const [product] = consult(time, "goods", { present: true, trade: "single" })
  .data.timing;
A.deepEqual([product.kind, product.n, product.stem], ["goods", 2, "戊"]);
const years = timingWindows(time, product, {
  unit: "year",
  direction: "future",
  count: 2,
});
A.deepEqual(
  years.opposite.map(x => [x.pillar, x.start.slice(0, 4), x.trigger]),
  [
    ["己丑", "2009", "丑临艮八，冲动坤二宫"],
    ["庚寅", "2010", "寅临艮八，冲动坤二宫"],
  ]
);
A.match(years.analysis.join(""), /按时干原宫.*货/);
for (const moneyMode of [
  "business",
  "investment",
  "repayment",
  "loan",
  "transfer",
]) {
  const { data, detail } = consult(time, "money", { present: true, moneyMode });
  A.equal(data.timing, undefined);
  if (moneyMode === "business")
    A.match(detail, /生门落震三宫.*戊落坤二宫.*分宫.*不合推收款日期/);
}
console.log("纸本午时财运分宫，单项产品冲年不代合作或到账。");
