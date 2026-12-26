import A from "node:assert/strict";
import { consult } from "./read.mjs";
import { manualChart } from "./chart.mjs";
import { loanReview } from "./loanReview.mjs";
import { practiceSources } from "./practiceSources.mjs";
import { generates, controls } from "../../shared/bazi/constants.ts";

const sample = "2005-08-03T15:34";
const ask = (t, options = {}) =>
  consult(t, "money", { moneyMode: "loan", present: true, ...options });
const seen = new Set(),
  voids = new Set();
for (let i = 0; i < 720; i++) {
  const time = new Date(Date.UTC(2020, 0, 1, i * 2)).toISOString().slice(0, 16);
  const r = ask(time),
    { c } = r,
    loan = r.data.loan;
  A.equal(loan.lender, c.chief);
  A.equal(loan.borrower, c.gate);
  A.equal(r.data.timing, undefined);
  A.ok(!practiceSources(r, "money").some(n => n.id === "马2"));
  const a = c.cells[c.chief],
    b = c.cells[c.gate];
  A.equal(a.god, "值符");
  const label =
    a.n === b.n
      ? "符使同宫"
      : a.phase === b.phase
        ? "符使比和"
        : generates(a.phase, b.phase)
          ? "符生使"
          : generates(b.phase, a.phase)
            ? "使生符"
            : controls(a.phase, b.phase)
              ? "符克使"
              : "使克符";
  A.equal(loan.label, label);
  A.equal(loan.dead, a.door === "死");
  A.equal(
    loan.conflict,
    !a.void &&
      !b.void &&
      (label === "使克符" || (label === "符生使" && a.door === "死"))
  );
  A.equal(r.detail.includes("待审定"), loan.conflict);
  A.match(r.detail, /W21、W22 同文.*W27 第九期笔记/);
  A.equal(r.detail.includes("值符临死门"), loan.dead);
  A.equal(r.detail.includes("另看出空"), a.void || b.void);
  if (label === "符使比和") A.match(r.detail, /排除比和/);
  if (label === "符生使") A.match(r.detail, /仍要核对/);

  A.deepEqual(
    loan.vacant,
    [a.void && "值符", b.void && "值使"].filter(Boolean)
  );
  if (a.void || b.void) {
    A.match(r.detail, /落空.*受阻/);
    A.doesNotMatch(r.detail, /顺象/);
    voids.add(loan.vacant.join(""));
  } else {
    seen.add(label);
    A.match(
      r.detail,
      label.startsWith("符使")
        ? /没有给出/
        : ["符生使", "使克符"].includes(label)
          ? /顺象/
          : /受阻/
    );
  }
}
A.equal(seen.size, 6);
A.deepEqual(voids, new Set(["值符", "值使", "值符值使"]));
for (const present of [true, false])
  for (const target of ["self", "father", "daughter", "spouse"]) {
    const r = ask(sample, {
      present,
      target,
      clientSex: "male",
      readerSex: "male",
    });
    A.deepEqual(r.data.loan, ask(sample).data.loan);
    A.equal(r.data.target, target);
  }
for (const method of ["zhirun", "chaibu"])
  A.equal(ask(sample, { method }).data.loan, null);
A.equal(loanReview(manualChart(sample, 1)), null);
A.throws(() => ask(sample, { moneyMode: "other" }));
A.ok(consult(sample, "money", { present: true }).data.timing);
A.equal(
  consult(sample, "goods", { moneyMode: "loan", present: true }).data.loan,
  undefined
);
console.log("720盘、六类宫间关系、三种空亡、面遥与代问、三法与自选隔离通过");
