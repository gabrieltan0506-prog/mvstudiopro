import A from "node:assert/strict";
import { consult } from "./read.mjs";
import { bidShift } from "./bidShift.mjs";
import { chart, manualChart, ring } from "./chart.mjs";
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
const { before: base, after: next, roles, verdict } = bidShift(c);
A.deepEqual(
  roles.map(r => [r.label, r.stem, r.from, r.to]),
  [
    ["我方主事者", "庚", 6, 2],
    ["对手", "丙", 8, 6],
    ["预测师", "丙", 8, 6],
    ["上级", "丙", 8, 6],
    ["标事", "壬", 7, 9],
  ]
);
A.match(verdict, /按代问判断，我方转宫无碍/);
A.deepEqual(next.patterns, ["星伏吟"]);
A.equal(next.pass, undefined);
A.equal(next.cells[2].labels.includes("庚入墓"), false);
for (const other of [
  chart("2006-08-29T11:49"),
  chart(time, "chaibu"),
  chart(time, "zhirun"),
  manualChart(time, c.ju),
  { ...c, purpose: "birth" },
])
  A.throws(() => bidShift(other), /仅核对竞标代问原例/);
A.throws(
  () =>
    bidShift({
      ...c,
      cells: { ...c.cells, 2: { ...c.cells[2], void: false } },
    }),
  /盘面与原问时间不符/
);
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

// 同时另验普通现场与自选布局，代问裁定不替其他入口放宽条件。
for (const focus of ["day", "hour"]) {
  const result = shiftReview(c, { onSite: true, favorable: true, focus });
  A.match(result.reason, /原用神宫未得/);
  A.equal(result.trials.length, 0);
}
A.deepEqual(layoutRemedy(c), []);
A.throws(() => pairedTrials(c), /仅供问事阴盘自选布局复核/);
const selected = manualChart(time, c.ju);
A.equal(selected.dun, c.dun);
A.deepEqual(selected.pillars, c.pillars);
const trials = pairedTrials(selected);
const manualBase = trials.find(t => t.delta === 0).board;
const move = trials.find(t => clockwise(t.delta) === 6);
const manualNext = move.board;
A.deepEqual(
  [manualBase.day, manualBase.hour, manualNext.day, manualNext.hour],
  [6, 7, 2, 9]
);
A.deepEqual(manualNext.cells, next.cells);
A.deepEqual(move.issues, [
  "转后星伏吟",
  "日宫空亡、乙入墓、庚居首、惊门不取",
  "时宫死门不取",
]);
A.equal(auditTrial(selected, move, []), null);
A.match(
  layoutRemedy(manualBase)
    .flatMap(x => x.lines)
    .join(""),
  /癸击刑.*先不冲墓/
);
A.match(
  layoutRemedy(manualNext)
    .flatMap(x => x.lines)
    .join(""),
  /天盘寄干乙入墓.*门迫.*不按单空补物/
);
console.log("竞标代问顺转六宫无碍，寄乙墓未记作日庚墓，普通布局另验。");
