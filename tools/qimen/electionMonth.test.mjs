import { electionPatternIssue } from "./combinations.mjs";
import A from "node:assert/strict";
import { electionDirection } from "./doorDirections.mjs";
import { electionCalendar, electionMonth } from "./election.mjs";

// 与现场原位取用分开，景门即使在东、东南也不进入普通择吉。
for (const door of "休生开景伤杜死惊") {
  const allowed = { 休: [6, 7], 生: [6, 7, 9], 开: [1, 7, 8] }[door] || [];
  for (let n = 1; n <= 9; n++)
    A.equal(electionDirection({ door, n }), allowed.includes(n), door + n);
}
for (const value of [
  undefined,
  null,
  202802,
  "",
  "2028-2",
  "2028-02-01",
  "2028-02 ",
  "2028-00",
  "2028-13",
  "1900-12",
  "2100-01",
])
  A.throws(() => electionMonth(value), /有效月份/);

for (const [month, days] of [
  ["1901-01", 31],
  ["2027-02", 28],
  ["2028-02", 29],
  ["2028-04", 30],
  ["2099-12", 31],
]) {
  const { time, cycles, rows } = electionMonth(month);
  const date = day => month + "-" + String(day).padStart(2, "0");
  A.equal(time, date(1) + "T00:00");
  A.equal(rows.length, days);
  A.deepEqual(
    cycles.map(c => [c.time, c.preview]),
    [1, 10, 19, 28].map(day => [date(day) + "T00:00", day !== 1])
  );
  rows.forEach(({ date: actual, cycle, dayInCycle, periods }, i) => {
    A.equal(actual, date(i + 1));
    A.equal(cycle, Math.floor(i / 9));
    A.equal(dayInCycle, (i % 9) + 1);
    A.equal(periods[0].start, "00:00");
    A.equal(periods.at(-1).endExclusive, "22:55");
    if (dayInCycle === 1) A.deepEqual(periods[0].board, cycles[cycle].board);
  });
  if (month === "2027-02") {
    // 同日西南休门不能用，正西地盘庚不按天盘庚判，乙奇入兑受制。
    const early = rows[2].periods.find(p => p.start === "04:55");
    const west = early.board.cells[7];
    A.deepEqual([west.door, west.sky, west.ground], ["生", "乙", "庚"]);
    const match = early.board.cases.find(x => x.name === "安排下属工作");
    A.deepEqual([match.n, match.pattern, match.pass], [7, "重诈", false]);
    A.match(match.reason, /木入金乡/);
    A.deepEqual(early.check, []);
    // 放开本人宫限制后，仍须剔除旧表中缺正格的两个时段。
    for (const [day, start] of [
      [2, "02:55"],
      [28, "16:55"],
    ]) {
      const slot = rows[day - 1].periods.find(p => p.start === start);
      const peer = slot.board.cases.find(
        v => v.name === "与直属主管或同事沟通"
      );
      A.equal(peer.pass, false);
      A.match(peer.reason, /缺少同宫好格局/);
    }
    // 换月仍按相同组合入选，不能只认样张日期。
    A.deepEqual(
      rows.flatMap(r =>
        r.periods.flatMap(p =>
          p.check
            .filter(i => i.topic === "business")
            .map(i => [r.date, i.pattern])
        )
      ),
      [
        ["2027-02-12", "青龙耀明"],
        ["2027-02-16", "青龙回首"],
      ]
    );
  }
  if (month === "2028-02") {
    // 立春在申时中间，分段换年月柱，日时柱不变。
    const parts = rows[3].periods.filter(p => p.hour === "壬申");
    A.deepEqual(
      parts.map(p => [p.start, p.endExclusive, p.term, ...p.board.pillars]),
      [
        ["14:55", "15:32", "大寒", "丁未", "癸丑", "己未", "壬申"],
        ["15:32", "16:55", "立春", "戊申", "甲寅", "己未", "壬申"],
      ]
    );
  }
}
console.log("自然月择吉通过：平闰月、大小月、日期上下限、九日轮与立春分段");

// 辛加戊的同事沟通仍待核，不能因取消本人宫限制而直接采用。
// 所选版式与人工审定是两件事，不能据此增加自动命中或逐盘审定。
const january = electionMonth("2027-01");
const periods = january.rows.flatMap(r => r.periods);
A.equal(periods.length, 374);
const dawn = january.rows[16].periods.find(p => p.start === "04:55");
const peer = dawn.board.cases.find(c => c.name === "与直属主管或同事沟通");
A.ok(!Object.hasOwn(peer, "interaction"));
A.equal(peer.fit, true);
A.equal(peer.pass, false);
A.match(peer.reason, /辛加戊.+待核/);
A.equal(dawn.board.cells[peer.n].pass, true);
A.ok(!dawn.check.includes(peer));
A.ok(periods.every(p => !p.reviewed.length));
// 一月十三日午后，离九生门天盘真诈不沿用，地盘辛击刑仍须剔除。
const removed = january.rows[12].periods.find(p => p.start === "12:55");
const former = removed.board.cases.find(v => v.name === "安排下属工作");
A.deepEqual([former.n, former.pattern, former.pass], [9, undefined, false]);
A.match(former.reason, /辛击刑/);
A.ok(!removed.check.includes(former));
const hits = periods.flatMap(p => p.check);
A.deepEqual(
  ["work", "launch", "business"].map(
    topic => hits.filter(v => v.topic === topic).length
  ),
  [1, 1, 2]
);
for (const [day, start, end, n, sky, ground, star, god, pattern, name, ref] of [
  [
    17,
    "12:55",
    "14:55",
    8,
    "戊",
    "丙",
    "蓬",
    "玄武",
    "青龙回首",
    "核对投资项目与出资条件",
    /1077/,
  ],
]) {
  const date = "2027-01-" + day;
  const p = january.rows[day - 1].periods.find(p => p.start === start);
  A.equal(p.endExclusive, end);
  const selected = p.check.filter(v => v.name === name);
  A.equal(selected.length, 1);
  const [item] = selected;
  A.deepEqual(
    [item.n, item.topic, item.pattern, item.name],
    [n, "business", pattern, name]
  );
  A.match(item.source, ref);
  const cell = p.board.cells[n];
  A.deepEqual(
    [cell.door, cell.sky, cell.ground, cell.star, cell.god, cell.harms],
    ["开", sky, ground, star, god, []]
  );

  const clipped = electionCalendar(date + "T" + start.slice(0, 3) + "59", 1)
    .rows[0].periods[0];
  A.deepEqual(clipped.check, p.check);
  A.equal(clipped.endExclusive, end);
  A.deepEqual(
    electionCalendar(date + "T" + end, 1)
      .rows[0].periods.flatMap(x => x.check)
      .filter(v => v.name === name && v.n === n),
    []
  );
}
A.ok(periods.every(p => p.board.cases.every(c => !c.pattern || c.fit)));
A.deepEqual(january.rows[4].candidates, []);
A.ok(
  january.rows[4].periods.every(
    p =>
      p.board.exclusions.includes("此日已审定不取") &&
      !p.check.length &&
      !p.candidates.length &&
      !p.reviewed.length
  )
);
// 正西未成地盘重诈。二月可凭青龙转光汇报，不可转成经营规划。
for (const date of ["2027-01-28", "2027-02-27"]) {
  for (const from of ["20:55", "20:59"]) {
    const p = electionCalendar(date + "T" + from, 1).rows[0].periods[0];
    const west = p.board.cells[7];
    A.deepEqual(
      [
        west.door,
        west.sky,
        west.ground,
        west.star,
        west.god,
        west.earthGod,
        west.pass,
      ],
      ["开", "丁", "戊", "辅", "九地", "腾蛇", true]
    );
    A.deepEqual(
      p.check.filter(v => v.n === 7).map(v => [v.name, v.pattern]),
      date === "2027-02-27" ? [["向上级汇报", "青龙转光"]] : []
    );
    A.match(
      p.board.cases.find(v => v.name.startsWith("细定经营")).reason,
      /未同时见开门、天辅、九地及丁奇/
    );
  }
}
// 前轮有可用开门，跨入禁日也不能借原问局恢复时段。
const across = electionCalendar("2026-12-28T12:55", 9).rows;
A.ok(across[0].periods[0].check.length);
A.ok(across[8].periods.some(p => p.room.n === 8));
A.ok(across[8].periods.every(p => !p.candidates.length));
console.log(
  "八门九位、1月374段天盘查蛇、二月重排、起止、争议组合及样张不作开业依据通过"
);

// 同一宫的三奇受制独立于八神，遇蛇时仍能按原干支核到受制。
for (const [time, n, snake, issue] of [
  ["2026-12-30T10:55", 6, true, "木入金乡"],
  ["2027-01-03T02:55", 7, true, "火入水乡"],
  ["2027-01-06T02:55", 1, true, "火入水乡"],
  ["2028-01-02T02:00", 6, false, "木入金乡"],
  ["2028-01-02T06:00", 7, true, "火入水乡"],
  ["2026-12-24T10:55", 1, false, "火入水乡"],
]) {
  const period = electionCalendar(time, 1).rows[0].periods[0];
  const target = period.board.cases.find(x => x.n === n && x.fit);
  const cell = period.board.cells[n];
  A.equal(target.pass, false);
  A.equal(cell.earthGod === "腾蛇", snake);
  A.ok(electionPatternIssue(cell, period.board.pillars).includes(issue));
  A.ok(target.reason.includes(cell.earthGod === "白虎" ? "地盘临白虎" : issue));
  A.ok(!period.check.some(x => x.n === n));
}
