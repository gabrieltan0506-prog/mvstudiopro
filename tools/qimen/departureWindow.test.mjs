import A from "node:assert/strict";
import { electionCalendar, electionMonth } from "./election.mjs";
import { chosenDirections, departurePlan } from "./electionItems.mjs";
import { electionView } from "./electionView.mjs";
import { guideTimes } from "./guideTimes.mjs";

function check(time, date, topic, direction, arrival, expected) {
  const model = time
    ? electionCalendar(time, 2)
    : electionMonth(date.slice(0, 7));
  const row = model.rows.find(r => r.date === date);
  const p = row.periods.find(
    p =>
      (direction !== "正西" || p.start >= "18:55") &&
      chosenDirections(p, topic).some(i => i.direction === direction)
  );
  const item = chosenDirections(p, topic).find(i => i.direction === direction);
  for (const style of ["landscape", "red", "fan"]) {
    const html = electionView(row, p, item, style, time);
    const detail = html.match(/class="departure">(.+?)<\/div>/s)[1];
    const sheet = html.match(/data-departure="true">(.+?)<\/g>/s)[1];
    A.ok(detail.includes("可直接向" + direction + "出发"));
    for (const value of [detail, sheet]) {
      if (expected) {
        A.ok(!value.includes(arrival), value);
        A.match(value, expected);
        A.ok(value.includes("30 分钟") && value.includes(direction));
      } else A.ok(value.includes(arrival), value);
    }
  }
  A.doesNotMatch(
    JSON.stringify(guideTimes(model)),
    /停留|目的地|方向|正西|转向|提前/
  );
}
// 末分钟仍可直达。到达结束分钟后，旧时段和跨节前段均不再适用。
for (const [time, topic, end] of [
  ["2026-12-28T14:54", "business", "14:55"],
  ["2006-03-06T01:28", "work", "01:29"],
]) {
  const row = electionCalendar(time, 1).rows[0];
  const period = row.periods[0];
  const item = chosenDirections(period, topic)[0];
  A.equal(period.endExclusive, end);
  A.match(electionView(row, period, item, "fan", time), /已提前到/);
  A.throws(
    () => electionView(row, period, item, "fan", row.date + "T" + end),
    /未结束/
  );
}
const west = (clock, pattern) =>
  check(
    clock ? "2027-02-01T" + clock : undefined,
    "2027-02-01",
    "work",
    "正西",
    "18:25",
    pattern
  );
west("18:24");
west("18:25");
west("18:35", /预留/);
west("20:24", /预留/);
west("20:25", /提前/);
west("20:45", /提前/);
west();
// 原西北子时天盘太阴、地盘值符，未成格，另见时神白虎及丁加庚。
const old = electionCalendar("2025-11-07T23:29", 2).rows[1].periods[0];
A.equal(old.start, "00:00");
const westCase = old.board.cases.find(v => v.n === 6 && v.fit);
A.equal(westCase.pattern, undefined);
A.equal(westCase.pass, false);
A.equal(westCase.reason, "白虎、丁加庚，文书阻隔不取");
A.deepEqual(chosenDirections(old, "work"), []);
// 原跨节样例虽成地遁，乙加己不再放行。保留原盘，不能用旧条目出图。
const cut = electionCalendar("2075-01-05T13:57", 1).rows[0].periods[0];
A.equal(cut.endExclusive, "13:58");
A.ok(
  cut.board.cases.some(
    v => v.topic === "work" && v.pattern === "地遁" && /乙加己/.test(v.reason)
  )
);
A.deepEqual(chosenDirections(cut, "work"), []);

// 原东北跨日盘时神、天盘均白虎。单查跨日路程的边界，禁止把该盘贴回海报。
const midnight = electionCalendar("2026-04-12T23:29", 2).rows[1];
const first = midnight.periods[0];
const east = first.board.cases.find(v => v.name === "向上级汇报");
A.equal(first.start, "00:00");
A.match(east.reason, /白虎、艮八开门天盘临白虎/);
A.deepEqual(chosenDirections(first, "work"), []);
A.throws(() => electionView(midnight, first, east, "fan"), /已入选/);
for (const [time, pattern] of [
  [undefined, /前一日 23:30/],
  ["2026-04-12T23:29", /前一日 23:30/],
  ["2026-04-12T23:30", /前一日 23:30/],
  ["2026-04-12T23:31", /预留/],
  ["2026-04-13T00:25", /提前/],
]) {
  const plan = departurePlan(first, east, midnight.date, time);
  A.match(plan.via, pattern);
  A.match(plan.short, pattern);
  A.equal(plan.direction, "东北");
}
console.log("逐日出发、预留、已提前到场与跨日及整月隔离均通过");
