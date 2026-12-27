import A from "node:assert/strict";
import { test } from "node:test";
import { chart } from "./chart.mjs";
import {
  compareElectionGods,
  dayPeriods,
  electionEvidence,
} from "./election.mjs";
import { chosenDirections } from "./electionItems.mjs";

test("普通择吉两种八神同盘复核，天盘与地盘各自见腾蛇、同取异格和已审个案分开", () => {
  for (const [time, topic, n, name, sky, earth] of [
    [
      "2027-01-28T20:55",
      "business",
      7,
      "细定经营方案、安排长期分工",
      ["九地", true, "重诈"],
      ["腾蛇", false, ""],
    ],
    [
      "2027-01-10T08:55",
      "work",
      7,
      "向上级汇报",
      ["腾蛇", false, ""],
      ["九地", true, "重诈"],
    ],
    [
      "2027-02-04T00:55",
      "launch",
      8,
      "开店营业",
      ["九天", true, "三奇之灵（吉道清灵）"],
      ["九地", true, "重诈"],
    ],
    [
      "2026-12-28T12:55",
      "business",
      8,
      "核对投资项目与出资条件",
      ["玄武", true, "青龙回首"],
      ["九地", true, "青龙回首"],
    ],
  ]) {
    const raw = chart(time),
      snapshot = JSON.stringify(raw),
      before = electionEvidence(raw);
    const result = compareElectionGods(time, topic);
    const row = result.find(v => v.name === name && v.n === n);
    A.ok(row, time);
    for (const [layer, expected] of [
      [row.sky, sky],
      [row.earth, earth],
    ]) {
      A.deepEqual(
        [layer.god, layer.pass, layer.pass ? layer.pattern : ""],
        expected
      );
      if (!layer.pass) A.match(layer.reason, /腾蛇/);
    }
    A.deepEqual(electionEvidence(raw), before);
    A.equal(JSON.stringify(raw), snapshot);
    const [h, m] = time.slice(11).split(":").map(Number);
    const period = dayPeriods(time.slice(0, 10), 60 * h + m).next().value;
    const picks = chosenDirections(period, topic);
    A.equal(
      picks.some(item => item.n === n),
      sky[1]
    );
    if (time.startsWith("2026")) {
      A.equal(period.reviewed.length, 1);
      A.equal(picks[0], period.reviewed[0]);
    }
  }
});

test("不提供跨题、布局、手拼和当晚子时对照，禁用日不补选", () => {
  for (const t of ["renovation", "guide", "__proto__", ""])
    A.throws(() => compareElectionGods("2027-01-10T08:55", t));
  A.throws(() => compareElectionGods(chart("2027-01-10T08:55"), "work"));
  A.deepEqual(compareElectionGods("2027-01-10T22:55", "work"), []);
  A.deepEqual(compareElectionGods("2027-01-05T06:55", "work"), []);
});
