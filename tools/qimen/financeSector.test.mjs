import A from "node:assert/strict";
import { capitalAndSales } from "../../shared/bazi/yinBusiness.ts";
import { consult } from "./read.mjs";
import { chart, manualChart } from "./chart.mjs";
import { pairedTrials } from "./shift.mjs";
import { starReason, wealth, auditTrial } from "./layoutAudit.mjs";

const time = "2028-02-01T00:00";
const pan = chart(time);
const arts = "performingArts";
for (const sector of [
  undefined,
  "general",
  "construction",
  "education",
  "arts",
  null,
  true,
]) {
  const c = capitalAndSales(pan, sector);
  A.equal(c.sales.star, "英");
  A.doesNotMatch(c.financeStar, /本盘取天英为财星|星生生门/);
  A.match(c.financeStar, /表演、唱歌等演艺行业/);
  A.equal(starReason(c.sales, sector), "");
}
const allowed = capitalAndSales(pan, arts);
A.match(allowed.financeStar, /本盘取天英为财星/);
A.equal(starReason(allowed.sales, arts), "天英生助生门");
for (const present of [true, false]) {
  const ask = financeSector =>
    consult(time, "money", { present, financeSector });
  A.match(ask(arts).detail, /本盘取天英为财星/);
  A.doesNotMatch(ask("general").detail, /本盘取天英为财星/);
  A.throws(() => ask("unknown"), /选项/);
}
const c = manualChart("2027-01-05T04:55", 3);
const trial = pairedTrials(c).find(
  t => t.board.cells[8].door === "开" && t.board.cells[4].star === "英"
);
A.ok(trial);
A.doesNotMatch(wealth(trial.board).text, /生门财星/);
A.match(wealth(trial.board, arts).text, /生门财星.*天英/);
const audit = sector => auditTrial(c, trial, [], undefined, true, sector);
A.equal(audit().roles.find(x => x.star === "英").reason, "");
A.equal(audit(arts).roles.find(x => x.star === "英").reason, "天英生助生门");
A.deepEqual(audit().limits, audit(arts).limits);
console.log("天英财星行业限制，问事与布局实盘通过");
