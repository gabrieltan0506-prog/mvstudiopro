import A from "node:assert/strict";
import { test } from "node:test";
import { chart } from "./chart.mjs";
import {
  electionCalendar,
  electionEvidence,
  electionMonth,
  electionTopics,
} from "./election.mjs";
import { activities, chosenDirections } from "./electionItems.mjs";
import { guideTimes } from "./guideTimes.mjs";

test("经营问事有戊与生门同宫，普通择吉仍须排除门伏吟", () => {
  // W09 ¶3617，《实战技术揭秘》第252–253页。只问企业发展，没有指定收款日时。
  const c = chart("2006-01-15T17:49");
  A.deepEqual([c.pillars.join(""), c.dun, c.ju], ["乙酉己丑甲辰癸酉", "阳", 3]);
  const v = electionEvidence(c).cases.find(
    x => x.name === "经营中的资本与利润"
  );
  A.deepEqual([v.n, v.fit, v.pass, v.reason], [8, true, false, "门伏吟"]);
  A.deepEqual(guideTimes(electionCalendar(c.time, 1)), []);
});

// 两书只给问事时刻。以下各日后续时方是按现行规则另排的测试预期，不能写成老师给的吉时。
function later(time, hour, ju) {
  const board = chart(time);
  A.deepEqual([board.pillars[3], board.dun, board.ju], [hour, "阳", ju]);
  A.ok(!electionEvidence(board).cases.some(v => v.pass));
  const after = electionCalendar(time, 1);
  const [row] = after.rows;
  return {
    guide: guideTimes(after)[0]?.times,
    items: row.periods.flatMap(p =>
      Object.keys(electionTopics).flatMap(topic =>
        chosenDirections(p, topic).map(item => [
          p.start,
          topic,
          item.direction,
          activities(p, item),
        ])
      )
    ),
  };
}

test("同日三次问事均剔除当晚地盘临蛇的汇报和经营时段", () => {
  const late = electionEvidence(chart("2007-04-13T20:55"));
  A.equal(late.cells[7].earthGod, "腾蛇");
  A.equal(late.cells[7].pass, false);
  // 《实战技术揭秘》第322页，《实战案例精解》第200、204页。
  for (const [clock, hour, ju] of [
    ["11:56", "丙午", 2],
    ["17:10", "己酉", 5],
    ["19:32", "庚戌", 6],
  ]) {
    A.deepEqual(later("2007-04-13T" + clock, hour, ju), {
      guide: undefined,
      items: [],
    });
  }
});

test("整月保留已过时段，问后不补列。开店与工作同一时方只进指引一次", () => {
  // 《实战案例精解》第220、259页。
  A.deepEqual(later("2007-06-02T11:51", "丙午", 4), {
    guide: ["14:55–16:55"],
    items: [["14:55", "business", "正西", "核算经营中的资本与利润"]],
  });
  A.deepEqual(later("2007-12-23T09:30", "癸巳", 7), {
    guide: ["12:55–14:55"],
    items: [
      ["12:55", "work", "正北", "安排下属工作"],
      ["12:55", "launch", "正北", "开店营业"],
    ],
  });
  const whole = date =>
    guideTimes(electionMonth(date.slice(0, 7))).find(d => d.date === date)
      .times;
  A.deepEqual(whole("2007-06-02"), ["08:55–10:55", "14:55–16:55"]);
  A.deepEqual(
    electionCalendar("2007-12-23T06:55", 1).rows[0].periods[0].board.exclusions,
    ["天刑"]
  );
  A.deepEqual(whole("2007-12-23"), ["12:55–14:55"]);
});
