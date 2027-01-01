import A from "node:assert/strict";
import { test } from "node:test";
import { chart } from "./chart.mjs";
import { electionCalendar } from "./election.mjs";
import { chosenDirections } from "./electionItems.mjs";
import { electionSummary, electionView } from "./electionView.mjs";
import { guideTable, guideTimes } from "./guideTimes.mjs";
import { openingReview } from "./openingReview.mjs";

test("旧指引表复核天刑及被拼接的时段，手填开业时间仍可核盘", () => {
  const ask = chart("2006-01-12T11:00");
  for (const stamp of [
    "2025-01-30T14:55",
    "2006-03-29T14:55",
    "2027-08-20T00:00",
    "2027-01-13T10:55",
  ]) {
    const row = electionCalendar(stamp, 1).rows[0],
      p = row.periods[0];
    A.equal(openingReview(ask, "甲子", stamp).schedule.hourLabel, "天刑剔除");
    A.throws(
      () =>
        guideTable([
          { date: row.date, times: [p.start + "–" + p.endExclusive] },
        ]),
      /重新查询/
    );
  }
  A.throws(
    () => guideTable([{ date: "2027-01-17", times: ["04:55–14:55"] }]),
    /重新查询/
  );
});
test("列表、三版原盘与日期表同注时神，复用旧盘或改注均不得出图", () => {
  for (const [stamp, topic, label] of [
    ["2027-02-01T18:55", "work", "六吉·金匮"],
    ["2027-03-26T00:55", "launch", "玄武慎用"],
    ["2027-01-17T12:55", "business", "六吉·玉堂"],
    ["2026-02-23T04:55", "work", ""],
  ]) {
    const row = electionCalendar(stamp, 1).rows[0],
      p = row.periods[0],
      item = chosenDirections(p, topic)[0];
    A.ok(item);
    const days = guideTimes({ rows: [row] });
    A.deepEqual(Object.keys(days[0]), ["date", "times"]);
    const values = [
      guideTable(days),
      electionSummary(row, p, item),
      ...["landscape", "red", "fan"].map(style =>
        electionView(row, p, item, style)
      ),
    ];
    for (const text of values)
      if (label) A.ok(text.includes(label));
      else A.doesNotMatch(text, /六吉·|慎用/);
    const god = p.board.hourGod;
    for (const old of [undefined, { ...god, label: "更改" }]) {
      p.board.hourGod = old;
      A.throws(() => guideTimes({ rows: [row] }), /重新选择/);
      A.throws(() => electionSummary(row, p, item), /重新选择/);
      A.throws(() => electionView(row, p, item, "red"), /重新选择/);
    }
  }
});
