import { expect, test } from "vitest";
import { nearDays } from "./nearDays";

const dates = [
  "2027-01-31",
  "2027-02-01",
  "2027-02-02",
  "2027-02-03",
  "2027-02-04",
  "2027-02-05",
  "2027-02-06",
  "2027-02-07",
];
const rows = dates.map((date, i) => ({
  date,
  score: 1 + i / 2,
  signals: [i % 2 ? "沟通" : "核对"],
}));
const months = [{ days: rows.slice(0, 4) }, { days: rows.slice(4) }];
const reminders = (["appointment", "focus", "conditional"] as const).map(
  kind => ({
    kind,
    title: kind,
    detail: "",
    month: "2027-02",
    start: dates[4],
    endExclusive: dates[5],
  })
);
test("跨公历月和交节边界保留原分，预约与文化提醒并存，不把月条件误报为日事件", () => {
  const result = nearDays({ months, reminders }, dates[0]);
  expect(
    result.map(({ date, score, signals }) => ({ date, score, signals }))
  ).toEqual(rows.slice(0, 7));
  expect(result[4].reminders).toEqual(reminders.slice(0, 2));
  expect(result[5].reminders).toEqual([]);
});
test("只显示有权阅读的日期和预约，区间外不伪造今天", () => {
  expect(nearDays({ months, reminders: [] }, dates[4])).toHaveLength(4);
  expect(nearDays({ months, reminders: [] }, dates[4])[0].reminders).toEqual(
    []
  );
  for (const date of ["2027-01-30", "2027-02-08", ""])
    expect(nearDays({ months, reminders }, date)).toEqual([]);
});
