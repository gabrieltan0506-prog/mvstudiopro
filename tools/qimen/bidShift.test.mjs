import A from "node:assert/strict";
import { consult } from "./read.mjs";
import { manualChart, ring } from "./chart.mjs";
import { clockwise, pairedTrials, shiftReview } from "./shift.mjs";
import { layoutRemedy } from "./layoutRemedy.mjs";
import { auditTrial } from "./layoutAudit.mjs";

// 《道家奇门风水·移星换斗法风水调理》第 7–9 页例二，闰七月初六。
// 戌亥日时是办理时机，书中没有开标或获知结果的时刻。
const time = "2006-08-29T11:48";
const { c, data } = consult(time, "sport", { present: true });
A.deepEqual(c.pillars, ["丙戌", "丙申", "庚寅", "壬午"]);
A.deepEqual([c.dun, c.ju, c.chief, c.gate], ["阴", 4, 9, 4]);
const { a, b, crowd } = data.contest;
A.deepEqual(
  [a, b, crowd].map(x => [x.stem, x.n]),
  [
    ["庚", 6],
    ["丙", 8],
    ["壬", 7],
  ]
);
A.equal(data.timing, undefined);
A.equal(c.locate(c.pillars[0][0]), b.n);
for (const focus of ["day", "hour"]) {
  const result = shiftReview(c, { onSite: true, favorable: true, focus });
  A.match(result.reason, /原用神宫未得/);
  A.equal(result.trials.length, 0);
}
A.deepEqual(layoutRemedy(c), []);
A.throws(() => pairedTrials(c), /仅供问事阴盘自选布局复核/);

// 锁定原遁、同局，仅在自选复核中看全盘等步移动。
const selected = manualChart(time, c.ju);
A.equal(selected.dun, c.dun);
A.deepEqual(selected.pillars, c.pillars);
const trials = pairedTrials(selected);
const base = trials.find(t => t.delta === 0).board;
const move = trials.find(t => clockwise(t.delta) === 6);
const next = move.board;
A.deepEqual([base.day, base.hour, next.day, next.hour], [6, 7, 2, 9]);
A.deepEqual([base.cells[6].ground, base.cells[6].labels], ["丙", ["丙入墓"]]);
A.deepEqual(base.cells[7].labels, ["空亡"]);
A.deepEqual(
  [next.cells[6].from, next.cells[6].sky, next.cells[6].labels],
  [8, "丙", ["丙入墓"]]
);
A.deepEqual(
  [next.cells[2].from, next.cells[2].sky, next.cells[2].labels],
  [6, "庚乙", ["空亡", "乙入墓"]]
);
A.deepEqual([next.cells[9].from, next.cells[9].sky], [7, "壬"]);
for (const [i, n] of ring.entries()) {
  const from = base.cells[n],
    to = next.cells[ring[(i + 6) % 8]];
  A.equal(to.from, n);
  for (const key of ["door", "star", "god", "sky", "ground", "shiftedOuter"])
    A.equal(to[key], from[key]);
  for (const key of ["void", "horse"]) A.equal(next.cells[n][key], from[key]);
}

// 原文称移坤后无碍。现行实务仍核空亡、寄干墓与星伏吟，不据原案放行。
A.deepEqual(move.issues, [
  "转后星伏吟",
  "日宫空亡、乙入墓、庚居首、惊门不取",
  "时宫死门不取",
]);
A.equal(auditTrial(selected, move, []), null);
A.match(
  layoutRemedy(base)
    .flatMap(x => x.lines)
    .join(""),
  /癸击刑.*先不冲墓/
);
A.match(
  layoutRemedy(next)
    .flatMap(x => x.lines)
    .join(""),
  /天盘寄干乙入墓.*门迫.*不按单空补物/
);
console.log("竞标原盘日月与现场日时分开，顺转六宫对照不放行。");
