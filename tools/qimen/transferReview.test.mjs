import A from "node:assert/strict";
import { consult } from "./read.mjs";
import { chart, manualChart, relation } from "./chart.mjs";
import { transferReview } from "./transferReview.mjs";
const at = "2031-05-03T14:00";
const ask = (opts = {}) =>
  consult(at, "money", { present: true, moneyMode: "transfer", ...opts });
const r = ask();
A.deepEqual(r.data.transfer.seats, [
  ["本人癸", 9],
  ["正财丙", 1],
]);
A.deepEqual(
  r.data.transfer.paths[0].steps.map(s => [s.stem, s.n]),
  [
    ["庚", 8],
    ["戊", 3],
  ]
);
A.match(r.data.transfer.paths[0].result, /第2步.*四害.*不以吉论/);
A.ok(!r.data.timing);
A.deepEqual(
  ask({ relation: "solo", present: false }).data.transfer,
  r.data.transfer
);
for (const opts of [
  { present: false },
  { target: "spouse" },
  { method: "zhirun" },
  { method: "chaibu" },
])
  A.equal(ask(opts).data.transfer, null);
A.equal(transferReview(manualChart(at, 3)), null);
A.equal(transferReview({ ...r.c, purpose: "birth" }), null);
A.equal(ask({ moneyMode: "business" }).data.transfer, undefined);
const seen = new Set(),
  found = new Set();
let split = 0;
for (let i = 0; i < 360; i++) {
  const time = new Date(Date.UTC(2031, 4, 1, i * 2)).toISOString().slice(0, 16);
  const c = chart(time),
    v = transferReview(c),
    day = c.pillars[2][0];
  const cash = "己戊辛庚癸壬乙甲丁丙"["甲乙丙丁戊己庚辛壬癸".indexOf(day)];
  seen.add(day);
  A.deepEqual(v.seats, [
    ["本人" + day, c.locate(day)],
    ["正财" + cash, c.locate(cash)],
  ]);
  A.equal(
    v.paths.length > 0,
    relation(c.locate(day), c.locate(cash)) === "克我"
  );
  if (v.paths.length > 1) split++;
  for (const { steps, result } of v.paths) {
    A.ok(steps.length > 0 && steps.length <= 3);
    let n = c.locate(cash);
    for (const step of steps) {
      A.equal(step.from, n);
      A.ok(c.cells[n].ground.includes(step.stem));
      A.ok(c.cells[step.n].sky.includes(step.stem));
      n = step.n;
      if (step.link === "生我") {
        A.equal(step, steps.at(-1));
        found.add(steps.length);
      }
    }
    A.doesNotMatch(result, /月|日|到账|一定/);
  }
}
A.equal(seen.size, 10);
A.ok(split);
A.deepEqual(found, new Set([1, 2, 3]));
console.log("酒店转让360盘，十干、前三步及双路", split);
