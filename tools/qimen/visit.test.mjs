import A from "node:assert/strict";
import { chart } from "./chart.mjs";
import {
  electionCalendar,
  electionEvidence,
  electionMonth,
} from "./election.mjs";

import {
  chosenDirections,
  activities,
  departurePlan,
} from "./electionItems.mjs";
import { electionScroll } from "./electionScroll.mjs";
const name = "预约拜见领导";
const at = time => electionEvidence(chart(time, "yinpan"));
const visit = b => b.cases.find(x => x.name === name);
const report = b => b.cases.find(x => x.name === "向上级汇报");

// 求见直接取休门，汇报另看年干。西南无迫仍不在取用方向内。
const feb = electionMonth("2027-02").rows[2];
const first = feb.periods.find(p => p.start === "18:55");
A.equal(first.endExclusive, "20:55");
const b = first.board;
A.deepEqual(b.pillars, ["丙午", "辛丑", "癸丑", "壬戌"]);
A.deepEqual(
  [b.year, b.day, b.cells[b.year].door, b.cells[b.day].door],
  [2, 7, "休", "生"]
);
A.deepEqual(first.check, []);
A.deepEqual(b.cells[2].harms, ["入墓"]);
A.deepEqual(b.cells[2].labels, ["乙入墓"]);
A.equal(b.cells[2].pressure, false);
A.equal(b.cells[2].pass, false);
A.deepEqual(first.reviewed, []);
const item = visit(b);
A.deepEqual(
  [item.topic, item.n, item.direction, item.pass],
  ["work", 2, "西南", false]
);
A.ok(!Object.hasOwn(item, "interaction"));
A.match(item.source, /W06 ¶58/);
A.equal(b.cells[2].earthGod, "白虎");
A.equal(item.pattern, undefined);
A.equal(report(b).source, "W09 ¶3483");
// 同为坤二休门，地盘九天成格也不能绕过乙入墓。
const tomb = at("2026-01-09T14:55");
A.equal(tomb.cells[2].earthGod, "九天");
A.equal(visit(tomb).pattern, "三奇之灵（吉道清灵）");
A.match(report(tomb).source, /^W09 ¶3483、W22 ¶1120–1121/);
for (const v of [visit(tomb), report(tomb)]) {
  A.ok(v.fit && !v.pass);
  A.match(v.reason, /坤二休门乙入墓/);
}
for (const v of [visit(b), report(b), visit(at("2027-02-03T20:54"))]) {
  A.ok(v.fit && !v.pass);
  A.match(v.reason, /坤二休门地盘临白虎、乙入墓/);
}
// 旧结果误入自动或审定清单也不能生成海报。
for (const key of ["check", "reviewed"]) {
  const stale = { ...first, [key]: [{ ...item, pass: true }] };
  A.deepEqual(chosenDirections(stale, "work"), []);
  A.throws(
    () => electionScroll({ ...feb, periods: [stale] }, stale, stale[key][0]),
    /已入选/
  );
}
A.ok(!visit(at("2027-02-03T20:55")).pass);
const cal = electionCalendar("2027-05-24T08:55", 9);
const slot = cal.rows[0].periods[0];
A.deepEqual(
  slot.board.cases.filter(v => v.fit && v.n === 2).map(v => v.name),
  ["向上级汇报", "安排下属工作", name]
);
A.deepEqual(slot.check, []);
A.ok(!visit(cal.cycles[0].board).pass);
for (const row of cal.rows) {
  A.ok(!row.candidates.some(v => v.n === 2));
  A.ok(row.periods.every(p => !p.candidates.some(v => v.n === 2)));
}

const independent = report(at("2026-01-17T19:00"));
A.deepEqual([independent.pass, independent.pattern], [false, "奇仪顺遂"]);
A.match(independent.reason, /太白入荧/);
const open = at("2026-01-17T12:55");
A.equal(report(open).pattern, "地遁");
A.ok(!report(open).pass);
A.match(report(open).reason, /乙加己/);
A.ok(!visit(open).pass && visit(open).fit);
A.match(visit(open).reason, /东北土克休门水/);
const toReport = at("2027-02-27T20:55");
A.ok(report(toReport).pass && !visit(toReport).pass);
A.equal(toReport.cells[report(toReport).n].door, "开");
A.match(visit(at("2026-01-11T19:00")).reason, /天盘临白虎/);
const together = at("2025-01-22T18:55");
A.equal(together.year, together.day);
A.equal(together.cells[together.year].door, "休");
A.ok(!visit(together).pass && visit(together).fit);
A.match(visit(together).reason, /缺少同宫好格局/);
// 日干落坎伤门，不挡正西休门。天盘九地、地盘六合，取休诈。
const west = electionCalendar("2027-02-01T19:00", 1).rows[0].periods[0];
const v = visit(west.board);
A.deepEqual(
  [west.start, west.endExclusive, west.board.day, west.board.cells[1].door],
  ["19:00", "20:55", 1, "伤"]
);
A.deepEqual(
  [west.board.cells[7].god, west.board.cells[7].earthGod],
  ["九地", "六合"]
);
A.deepEqual([v.n, v.direction, v.pattern, v.pass], [7, "正西", "休诈", true]);
A.deepEqual(
  west.check.map(x => x.name),
  ["向上级汇报", name]
);
A.equal(chosenDirections(west, "work").length, 1);
const whole = electionMonth("2027-02").rows[0].periods.find(
  p => p.start === "18:55"
);
A.deepEqual(whole.check, west.check);
A.equal(
  activities(west, v),
  "向上级汇报、预约拜见领导、休闲、求贵人缘、求姻缘"
);
const route = departurePlan(west, v);
A.deepEqual(
  [route.ready, route.opposite, route.direction],
  ["18:30", "正东", "正西"]
);
A.match(route.via, /东侧.*30 分钟.*正西.*路程/);
A.equal(departurePlan(whole, visit(whole.board)).ready, "18:25");
const conflict = at("2027-01-12T20:55");
A.deepEqual(
  [
    conflict.year,
    conflict.cells[conflict.day].pressure,
    visit(conflict).n,
    visit(conflict).pattern,
    visit(conflict).pass,
  ],
  [9, true, 6, "奇仪相佐", false]
);
A.match(visit(conflict).reason, /木入金乡/);
const validPattern = visit(at("2026-05-13T14:55"));
A.equal(validPattern.pattern, "真诈");
A.ok(!validPattern.pass);
A.match(validPattern.reason, /木入金乡/);
// 原为天盘九天，地盘白虎不能借原格。另核年干在离，单取兑七休门。
const previous = visit(at("2026-09-08T16:55"));
A.ok(!previous.pass);
A.match(previous.reason, /地盘临白虎/);
const prior = visit(at("2026-05-09T10:55"));
A.equal(prior.pattern, "休诈");
A.ok(!prior.pass);
A.match(prior.reason, /乾六休门天盘临白虎/);
const other = at("2003-02-17T18:55");
A.deepEqual([other.year, visit(other).n, visit(other).pass], [9, 7, true]);
A.ok(!report(other).pass);
// 日宫受迫不直接否决另一方，仍须核取用宫的白虎。
const pressure = at("2027-08-16T20:55");
A.ok(pressure.cells[pressure.day].pressure && !report(pressure).pass);
A.ok(!visit(pressure).pass && visit(pressure).n === 7);
A.match(visit(pressure).reason, /兑七休门天盘临白虎/);
const outside = at("2026-09-06T16:55");
A.ok(outside.cells[outside.day].pressure);
A.ok(report(outside).pass && report(outside).n === 7);
for (const [t, reason] of [
  ["2026-01-07T07:00", /东北土克休门水/],
  ["2026-01-08T15:00", /五不遇时/],
  ["2026-01-17T23:00", /空亡/],
]) {
  const v = visit(at(t));
  A.ok(v.fit && !v.pass);
  A.match(v.reason, reason);
}
console.log(
  "预约拜见领导：直接取休门，原局与逐时限方，西南无迫不取、九日回查与旧单张保护通过"
);
