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
