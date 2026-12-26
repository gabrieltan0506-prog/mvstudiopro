import A from "node:assert/strict";
import { chart } from "./chart.mjs";
import {
  electionCalendar,
  electionEvidence,
  electionMonth,
} from "./election.mjs";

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
A.deepEqual(first.check, [report(b), visit(b)]);
A.deepEqual(first.reviewed, []);
const item = visit(b);
A.deepEqual(
  [item.topic, item.n, item.direction, item.interaction, item.pass],
  ["work", 2, "西南", "生我", true]
);
A.match(item.source, /W06 ¶58.*W09 ¶3483/);
A.equal(report(b).source, "W09 ¶3483");
A.ok(visit(at("2027-02-03T20:54")).pass);
A.ok(!visit(at("2027-02-03T20:55")).pass);

// 年、时同宫时各自的用途仍可单独查询，同一盘不借用审定名单。
const cal = electionCalendar("2027-05-24T08:55", 1);
const slot = cal.rows[0].periods[0];
A.deepEqual(
  slot.check.map(v => v.name),
  ["向上级汇报", "安排下属工作", name]
);
A.ok(slot.check.every(v => v.n === 2 && v.topic === "work"));
A.ok(visit(cal.cycles[0].board).pass);
A.ok(slot.check.includes(visit(slot.board)));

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
  "预约拜见领导：休门与年干生本人双条件、起止、同宫多事项及五类反例通过"
);
