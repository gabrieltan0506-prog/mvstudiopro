import A from "node:assert/strict";
import { cooperationCase } from "./cooperationCase.mjs";
import { branchPalace, chart, ring } from "./chart.mjs";
import { consult } from "./read.mjs";
import { moneyTiming } from "./moneyTiming.mjs";

const { board, day, hour, fill, opposite, years } = cooperationCase();
A.equal(board.time, "2007-05-16T15:16");
A.deepEqual(board.pillars, ["丁亥", "乙巳", "庚戌", "甲申"]);
A.deepEqual(
  [board.dun, board.ju, day, hour, board.chief, board.center],
  ["阳", 9, 2, 2, 2, "癸"]
);
A.deepEqual(board.patterns, ["星伏吟", "门伏吟"]);
A.equal(board.cells[day].void, true);
A.equal(board.cells[day].sky, "庚癸");
A.deepEqual(
  fill.map(m => branchPalace(m.branch)),
  [2, 2]
);
A.deepEqual(
  opposite.map(m => branchPalace(m.branch)),
  [8, 8]
);
A.deepEqual(
  years.map(y => [y.year, y.stem + y.branch]),
  [
    [2009, "己丑"],
    [2010, "庚寅"],
  ]
);
A.equal(fill[0].end, fill[1].start);
A.equal(opposite[0].end, opposite[1].start);
A.equal(fill[1].end, Date.parse("2007-09-08T08:29:28.484+08:00"));
A.equal(opposite[1].start, Date.parse("2008-02-04T19:00:26.142+08:00"));
// 另从问事排盘核交节前后整分钟，特别是白露当天及次年立春。
const at = ms =>
  chart(new Date(ms + 28800000).toISOString().slice(0, 16)).pillars;
for (const m of [...fill, ...opposite]) {
  const month = m.stem + m.branch;
  A.notEqual(at(m.start)[1], month);
  A.equal(at(m.start + 60000)[1], month);
  A.equal(at(m.end)[1], month);
  A.notEqual(at(m.end + 60000)[1], month);
}
A.deepEqual(at(opposite[1].start).slice(0, 2), ["丁亥", "癸丑"]);
A.deepEqual(at(opposite[1].start + 60000).slice(0, 2), ["戊子", "甲寅"]);
A.deepEqual(
  [board.locate("戊"), ring.find(n => board.cells[n].door === "生")],
  [9, 8]
);
A.equal(moneyTiming(board).eligible, false);
const { data } = consult(board.time, "money", {
  present: true,
  moneyMode: "business",
});
A.equal(data.timing, undefined);
console.log("合作原例四节月、交节前后、两流年及资金应期隔离通过");
