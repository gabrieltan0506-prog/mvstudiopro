import A from "node:assert/strict";
import { chart } from "./chart.mjs";
import {
  electionCalendar,
  electionEvidence,
  electionMonth,
} from "./election.mjs";

import { chosenDirections } from "./electionItems.mjs";
import { electionScroll } from "./electionScroll.mjs";
const name = "预约拜见领导";
const at = time => electionEvidence(chart(time, "yinpan"));
const visit = b => b.cases.find(x => x.name === name);
const report = b => b.cases.find(x => x.name === "向上级汇报");

// 休门本身与上级支持各有出处，须在年干原宫同时满足。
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
A.deepEqual(b.cells[2].harms, []);
A.equal(b.cells[2].pressure, false);
A.equal(b.cells[2].pass, true);
A.deepEqual(first.reviewed, []);
const item = visit(b);
A.deepEqual(
  [item.topic, item.n, item.direction, item.interaction, item.pass],
  ["work", 2, "西南", "生我", false]
);
A.match(item.source, /W06 ¶58.*W09 ¶3483/);
A.equal(report(b).source, "W09 ¶3483");
for (const v of [visit(b), report(b), visit(at("2027-02-03T20:54"))]) {
  A.ok(v.fit && !v.pass);
  A.match(v.reason, /西南土克休门水，宫克门不取/);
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

const open = at("2026-01-17T19:00");
A.ok(report(open).pass);
A.ok(!visit(open).pass && !visit(open).fit);
A.match(visit(open).reason, /未临休门/);
const together = at("2026-01-11T19:00");
A.equal(together.year, together.day);
A.equal(together.cells[together.year].door, "休");
A.ok(!visit(together).pass && !visit(together).fit);
for (const [t, reason] of [
  ["2026-01-07T07:00", /本人宫乾六惊门/],
  ["2026-01-08T15:00", /五不遇时/],
  ["2026-01-17T23:00", /空亡/],
]) {
  const v = visit(at(t));
  A.ok(v.fit && !v.pass);
  A.match(v.reason, reason);
}
console.log(
  "预约拜见领导：休门与年干生本人仍须限方，西南无迫不取、九日回查与旧单张保护通过"
);
