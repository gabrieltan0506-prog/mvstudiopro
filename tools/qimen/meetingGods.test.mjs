import A from "node:assert/strict";
import { test } from "node:test";
import { chart, manualChart } from "./chart.mjs";
import { meetingGods } from "./meetingGods.mjs";

test("会议原图与第五期择吉图分核，离兑两宫可换目的，不替换原盘", () => {
  const c = chart("2007-04-24T19:10"),
    original = JSON.stringify(c);
  const { meeting, fifth } = meetingGods(c);
  for (const [reading, head, sky, earth, printed, ground] of [
    [
      meeting,
      "癸",
      2,
      3,
      "地天符玄蛇白六阴",
      "腾蛇 太阴 六合 值符 白虎 九天 九地 玄武",
    ],
    [
      fifth,
      "壬",
      2,
      9,
      "太阴腾蛇值符六合九天白虎玄武九地",
      "腾蛇 值符 九天 太阴 九地 六合 白虎 玄武",
    ],
  ]) {
    A.deepEqual(
      [reading.head, reading.skyStart, reading.earthStart],
      [head, sky, earth]
    );
    A.deepEqual(
      reading.rows.map(r => r.n),
      [4, 9, 2, 3, 7, 8, 1, 6]
    );
    A.equal(reading.rows.map(r => r.printed).join(""), printed);
    A.equal(reading.rows.map(r => r.earth).join(" "), ground);
    A.ok(reading.rows.every(r => r.sky !== r.earth));
  }
  A.deepEqual(meeting.rows[1], {
    n: 9,
    printed: "天",
    sky: "九天",
    earth: "太阴",
  });
  A.deepEqual(meeting.rows[4], {
    n: 7,
    printed: "蛇",
    sky: "腾蛇",
    earth: "白虎",
  });
  A.equal(JSON.stringify(c), original);
});

test("同日另一问、自选局、生时与其他排法不可当邢总原问", () => {
  const t = "2007-04-24T19:10";
  for (const other of [
    chart("2007-04-24T19:04"),
    manualChart(t, 7),
    { ...chart(t), purpose: "birth" },
    chart(t, "chaibu"),
    chart(t, "zhirun"),
  ])
    A.equal(meetingGods(other), null);
});
