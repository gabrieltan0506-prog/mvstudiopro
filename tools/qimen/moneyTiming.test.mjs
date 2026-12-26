import A from "node:assert/strict";
import { chart, manualChart } from "./chart.mjs";
import { consult } from "./read.mjs";
import { timingWindows } from "./timing.mjs";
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
// 值符甲在坤二入墓，不能算成戊或丙入墓，也不改取期的原宫。
A.match(notes, /共用宫见甲入墓，受阻不计助力。仍按原宫查冲填/);
A.doesNotMatch(notes, /8月8|两个月|一定到账|必得|戊入墓|丙入墓/);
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
A.match(moneyTiming(host).analysis[0], /^天盘寄戊与生门/);
A.doesNotMatch(moneyTiming(host).analysis.join(" "), /戊加丙/);
const empty = chart("2027-01-02T16:00");
A.equal(empty.cells[4].void, true);
A.equal(moneyTiming(empty).n, 4);
A.match(moneyTiming(empty).analysis.join(" "), /逢空.*冲实.*不能认定/);

// W21 ¶563 有震三戊击刑的个案比例，不折算成可收金额。
const east = moneyTiming(chart("2027-01-02T22:00"));
A.equal(east.n, 3);
A.match(east.analysis.join(" "), /共用宫见戊击刑，受阻不计助力/);
A.doesNotMatch(east.analysis.join(" "), /一半|50%|保证/);
// 财运四种组合按原宫分开，不从查询方向推导事件先后。
for (const [t, horse, empty] of [
  ["2027-01-01T12:00", false, false],
  ["2027-01-02T16:00", false, true],
  ["2027-01-05T04:00", true, false],
  ["2027-01-17T22:00", true, true],
]) {
  const [point] = consult(t, "money", { present: true }).data.timing;
  const cell = chart(t).cells[point.n];
  A.deepEqual([cell.horse, cell.void], [horse, empty]);
  for (const [unit, suffix] of Object.entries({
    year: "年",
    month: "月",
    day: "日",
    hour: "时",
  }))
    for (const direction of ["future", "past"]) {
      const r = timingWindows(t, point, { unit, direction, count: 2 });
      const notes = r.analysis.join(" ");
      A.equal(notes.includes("马星"), horse);
      A.equal(notes.includes("迟象"), empty);
      A.equal(notes.includes("同时临"), horse && empty);
      const [a, b] = [r.fill[0], r.opposite[0]].sort(
        (x, y) =>
          Date.parse(x.start + "+08:00") - Date.parse(y.start + "+08:00")
      );
      const dates = r.analysis.filter(v => v.startsWith("两组各取最近一段"));
      A.equal(dates.length, 1);
      const [text] = dates;
      A.equal(r.oppositeLabel, empty ? "对宫冲实" : "对宫冲动");
      A.ok(r.analysis[0].includes(r.oppositeLabel));
      A.doesNotMatch(notes, empty ? /对宫冲动/ : /对宫冲实/);
      A.equal(notes.includes("主动冲对方"), empty);
      A.ok(
        text.includes(a.pillar + suffix) &&
          text.indexOf(a.pillar + suffix) < text.indexOf(b.pillar + suffix),
        text
      );
      A.equal(text.includes("当期"), a.current || b.current);
      A.ok(text.includes(empty ? "冲实" : "冲动"));
      A.match(text, /填实的力量较强.*不能据此认定/);
    }
}
// 立春换年。仅一组有值时不补造另一组，不能覆盖末年的区间错误。
function limits(time, direction) {
  const [p] = consult(time, "money", { present: true }).data.timing;
  return timingWindows(time, p, { unit: "year", direction, count: 2 });
}
const first = limits("1901-03-01T04:10", "past");
A.deepEqual([first.fill.length, first.opposite.length], [1, 0]);
A.match(first.warning, /历法边界/);
A.doesNotMatch(first.analysis.join(" "), /各取最近/);
A.throws(() => limits("2099-09-01T02:10", "future"), /完整区间/);
console.log(
  "财运应期通过：王氏回款原盘、异宫地盘戊、寄干、空亡、震三、空马四组合双向四尺度32组、两端历法边界及三法与自选隔离。"
);
