import A from "node:assert/strict";
import { consult, topics } from "./read.mjs";
import { manualChart } from "./chart.mjs";
import { questionOutlook, wholePattern } from "./wholePattern.mjs";

for (const [time, label] of [
  ["2037-02-15T04:09", "伏吟"],
  ["2037-06-30T16:09", "反吟"],
  ["2037-03-03T00:09", "伏吟"],
]) {
  for (const key of Object.keys(topics)) {
    for (const present of [true, false]) {
      const r = consult(time, key, {
        present,
        readerSex: "male",
        clientSex: "male",
      });
      A.equal(wholePattern(r.c), label);
      A.equal(r.detail.includes("白忙一场"), key !== "health");
      if (key !== "health") A.ok(r.detail.startsWith("星门全" + label));
      A.doesNotMatch(
        r.title + r.detail,
        /岗位有助力|上级有支持之象|对方支持当事人/
      );
    }
  }
}
const special = "2026-01-01T16:00";
const ask = (t, options = {}) =>
  consult(t, "job", { present: true, ...options });
A.match(ask(special).detail, /白忙一场.*天显时.*另有吉论/);
for (const t of ["2027-04-01T01:31", "2037-07-30T02:09", "2032-06-29T08:17"]) {
  const r = ask(t);
  A.equal(wholePattern(r.c), undefined);
  A.doesNotMatch(r.detail, /白忙一场/);
}
for (const method of ["zhirun", "chaibu"])
  A.doesNotMatch(ask(special, { method }).detail, /白忙一场/);
A.equal(questionOutlook({ ...ask(special).c, time: undefined }, "job"), "");
A.equal(questionOutlook(manualChart(special, 1), "job"), "");
