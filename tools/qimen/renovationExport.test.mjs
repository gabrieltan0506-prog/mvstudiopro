import A from "node:assert/strict";
import test from "node:test";
import { chart } from "./chart.mjs";
import { renovationCalendar } from "./renovation.mjs";
import { electionCalendar } from "./election.mjs";
import { chosenDirections } from "./electionItems.mjs";
import { electionScroll } from "./electionScroll.mjs";
import { printScrollBook } from "./scrollExport.mjs";
import { guideTimes } from "./guideTimes.mjs";

const time = "2025-06-29T09:00";
function find(model, topic) {
  for (const row of model.rows)
    for (const period of row.periods)
      for (const item of chosenDirections(period, topic))
        return { row, period, item };
  A.fail("样本应有真实入选项");
}
test("装修开工只合印同一问局，不混入投资核对、另一问局或指引表", () => {
  const m = renovationCalendar(chart(time));
  const a = find(m, "renovation"),
    b = find(electionCalendar(time, 9), "business");
  A.deepEqual(guideTimes(m), []);
  const c = find(renovationCalendar(chart("2027-01-27T11:03")), "renovation");
  for (const batch of [[a, b], [b, a], [a, c], [c]]) {
    A.throws(
      () => printScrollBook(batch, "装修开工", "red", time),
      /只能合印同一问局/
    );
  }
  for (const style of ["landscape", "fan", "red"]) {
    const { row, period, item } = a;
    A.match(electionScroll(row, period, item, style, time), /宜装修开工/);
    for (const wrong of [undefined, "2025-06-29T09:01"])
      A.throws(
        () => electionScroll(row, period, item, style, wrong),
        /本次问时/
      );
  }
});

test("同一装修时方按本次问局标日序，七日优先与八九日分开，不印问时", () => {
  for (const [time, day] of [
    ["2027-01-30T00:00", 6],
    ["2027-12-14T09:00", 7],
    ["2027-01-28T04:55", 8],
    ["2027-01-26T22:55", 9],
  ]) {
    const { row, period, item } = find(
      renovationCalendar(chart(time)),
      "renovation"
    );
    A.equal(
      period.window,
      day === 7 ? "2027-12-20T16:55/18:55" : "2027-02-04T00:55/02:55"
    );
    for (const style of ["landscape", "fan", "red"]) {
      const svg = electionScroll(row, period, item, style, time);
      const note =
        "问局第 " +
        day +
        " 天 · " +
        (day <= 7 ? "七天内优先，限九天" : "九天内");
      for (const text of [
        svg.match(/aria-label="([^"]+)"/)[1],
        svg.replace(/<[^>]+>/g, ""),
      ]) {
        A.ok(text.includes(note));
        A.ok(text.includes("北京时间"));
        A.ok(text.includes("仅限本处，超期重问"));
        A.ok(!text.includes(time.slice(0, 10)));
      }
    }
  }
});
