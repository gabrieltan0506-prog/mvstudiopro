import A from "node:assert/strict";
import { chart, manualChart } from "./chart.mjs";
import { moneyTiming } from "./moneyTiming.mjs";

// W21 ¶1591–1597、1645–1654。盘头中五寄坤，原例谈好转时间，没有事后实收凭据。
const time = "2005-08-03T15:34";
const c = chart(time);
A.deepEqual(c.pillars, ["乙酉", "癸未", "己未", "壬申"]);
A.deepEqual([c.dun, c.ju, c.chief, c.gate], ["阴", 9, 2, 1]);
const source = c.cells[2];
A.deepEqual(
  [source.sky, source.ground, source.god, source.door],
  ["戊", "丙壬", "值符", "生"]
);
const before = JSON.stringify(c);
const result = moneyTiming(c);
A.equal(result.eligible, true);
A.equal(result.n, 2);
const notes = result.analysis.join(" ");
A.match(notes, /坤二宫.*远事看流年、节月.*近事看日、时辰.*同文/);
A.match(notes, /承诺付款.*实际到账.*临值符.*戊加丙.*环境.*未记录实际到账日期/);
A.doesNotMatch(notes, /8月8|两个月|一定到账|必得|入墓/);
A.equal(JSON.stringify(c), before);

const skip = { eligible: false, n: null, analysis: [] };
for (const m of ["zhirun", "chaibu"])
  A.deepEqual(moneyTiming(chart(time, m)), skip);
A.deepEqual(moneyTiming(manualChart(time, 9)), skip);

// 生门地盘带戊，天盘戊另在离九，不能把地盘当成天盘。
const split = chart("2027-01-03T10:00");
A.equal(split.locate("戊"), 9);
A.equal(split.cells[2].door, "生");
A(split.cells[2].ground.includes("戊"));
A.deepEqual(moneyTiming(split), skip);

// 现有阴盘取天盘戊含寄干，空亡亦不改用转入宫。
const host = chart("2027-01-05T06:00");
A.equal(host.cells[2].sky, "丁戊");
A.equal(moneyTiming(host).n, 2);
A.doesNotMatch(moneyTiming(host).analysis.join(" "), /戊加丙/);
const empty = chart("2027-01-02T16:00");
A.equal(empty.cells[4].void, true);
A.equal(moneyTiming(empty).n, 4);
A.match(moneyTiming(empty).analysis.join(" "), /逢空.*冲实.*不能认定/);

// W21 ¶563 有震三戊击刑的个案比例，不折算成可收金额。
const east = moneyTiming(chart("2027-01-02T22:00"));
A.equal(east.n, 3);
A.doesNotMatch(east.analysis.join(" "), /一半|50%|保证/);
console.log(
  "财运应期通过：王氏回款原盘、异宫地盘戊、寄干、空亡、震三及三法与自选隔离。"
);
