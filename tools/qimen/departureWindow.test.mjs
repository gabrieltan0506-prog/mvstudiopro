import A from "node:assert/strict";
import { electionCalendar, electionMonth } from "./election.mjs";
import { chosenDirections } from "./electionItems.mjs";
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
  ["2075-01-05T13:57", "work", "13:58"],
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
const northwest = (time, pattern) =>
  check(time, "2027-08-20", "work", "西北", "前一日 23:30", pattern);
northwest("2027-08-19T23:29");
northwest("2027-08-19T23:31", /预留/);
northwest("2027-08-20T00:25", /提前/);
northwest();
console.log("逐日出发、预留、已提前到场与跨日及整月隔离均通过");
