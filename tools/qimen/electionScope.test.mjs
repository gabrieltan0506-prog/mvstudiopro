import { openingCase } from "./electionOpeningCase.mjs";
import A from "node:assert/strict";
import { test } from "node:test";
import { chart } from "./chart.mjs";
import {
  electionCalendar,
  electionMonth,
  electionTopics,
} from "./election.mjs";
import { activities, chosenDirections } from "./electionItems.mjs";
import { electionScroll } from "./electionScroll.mjs";
import { guideTimes } from "./guideTimes.mjs";
import { openingMonth, openingReview } from "./openingReview.mjs";

function choices(row) {
  return row.periods.flatMap(period =>
    Object.keys(electionTopics).flatMap(topic =>
      chosenDirections(period, topic).map(item => [
        period.start,
        item.direction,
        activities(period, item),
      ])
    )
  );
}

// 《帝王之术·凤麟奇门风水学》印本270–273页。只载丁亥时，取该段首分钟复排。
// 同日W24 ¶3456–3457的升迁例为丙戌时，不能借来核这个项目。
test("项目问局的签约、开工期限及资金分批不填入逐时择吉", () => {
  const row = electionMonth("2006-03").rows[16];
  const slot = row.periods.find(p => p.hour === "丁亥");
  const c = chart(row.date + "T" + slot.start);
  A.deepEqual(
    [slot.start, slot.endExclusive, c.pillars.join(" "), c.dun, c.ju],
    ["20:55", "22:55", "丙戌 辛卯 乙巳 丁亥", "阳", 7]
  );
  A.deepEqual(
    [c.chief, c.cells[c.chief].star, c.gate, c.cells[c.gate].door],
    [4, "英", 3, "景"]
  );
  A.deepEqual(
    [c.cells[2].door, c.cells[2].sky, c.cells[2].void],
    ["开", "戊", true]
  );
  A.deepEqual(choices(row), []);
  // 原文4月5日、6月5日是期限。辰月反馈没有签约日时，6月5日也不是该年芒种。
  const april = electionMonth("2006-04"),
    june = electionMonth("2006-06");
  for (const month of [april, june]) {
    const fifth = month.rows[4];
    A.deepEqual(choices(fifth), []);
    A.ok(!guideTimes(month).some(day => day.date === fifth.date));
  }
  // 北京时间清明06:15:35.246、芒种03:37:02.889。四舍五入至秒为06:15:35、03:37:03，
  // 交节后首个完整秒为06:15:36、03:37:03。择吉时段从下一整分钟开始。
  A.equal(april.rows[4].periods.find(p => p.month === "壬辰").start, "06:16");
  A.ok(june.rows[4].periods.every(p => p.month === "癸巳"));
  A.equal(june.rows[5].periods.find(p => p.month === "甲午").start, "03:38");
  A.equal(
    june.rows[5].periods.find(p => p.start === "16:55").board.cells[9].earthGod,
    "腾蛇"
  );
  A.deepEqual(choices(june.rows[5]), []);
  // 同月确有开店、经营时方，不能把签约、开工或收到资金套入这些候选。
  A.equal(
    april.rows[1].periods.find(p => p.start === "06:55").board.hourGod.name,
    "天刑"
  );
  A.deepEqual(choices(april.rows[1]), [
    ["12:55", "正北", "安排下属工作"],
    ["12:55", "正北", "开店营业"],
  ]);
  A.equal(
    april.rows[22].periods.find(p => p.start === "20:55").board.cells[7]
      .earthGod,
    "腾蛇"
  );
  A.deepEqual(choices(april.rows[22]), []);
  A.deepEqual(choices(april.rows[11]), [
    ["12:55", "东北", "核对投资项目与出资条件"],
  ]);
  A.deepEqual(choices(electionMonth("2006-07").rows[10]), [
    ["00:55", "正北", "核对投资项目与出资条件"],
  ]);
  A.deepEqual(choices(electionMonth("2006-08").rows[12]), [
    ["04:55", "正南", "核算经营中的资本与利润"],
  ]);
});

test("已定开业时刻查天气，不成为普通开店或工程奠基候选", () => {
  // W09 ¶5450–5460。《实战技术揭秘》纸413–415补记问时10:26。甲子年命仅供测试。
  const ask = chart("2006-06-20T10:26");
  A.deepEqual(
    [ask.pillars.join(""), ask.dun, ask.ju],
    ["丙戌甲午庚辰辛巳", "阳", 2]
  );
  const plan = openingReview(ask, "甲子", "2006-06-26T11:00");
  A.deepEqual([plan.schedule.day, plan.schedule.hour], ["丙戌", "甲午"]);
  const row = electionCalendar(ask.time, 9).rows[6];
  const slot = row.periods.find(p => p.start === "10:55");
  A.deepEqual(slot.board.exclusions, ["星伏吟", "门伏吟", "天刑"]);
  A.deepEqual(choices(row), []);
  A.deepEqual(openingMonth(ask, "甲子", "2006-06"), []);
  A.ok(!guideTimes(electionMonth("2006-06")).some(d => d.date === row.date));
});

test("争单、投标及催收课例不借用其他事项时方", () => {
  // W14 ¶327、345–357是争单问时。W21 ¶1591、1645–1653只谈8月8日后好转。
  A.deepEqual(choices(electionCalendar("2006-10-25T18:49", 1).rows[0]), []);
  A.deepEqual(choices(electionCalendar("2005-08-03T15:34", 9).rows[5]), []);
  // W18 ¶587、620、624的17至19时另有所指，不能当签单时间。
  const row = electionMonth("2009-04").rows[15];
  A.deepEqual(choices(row), [
    ["18:55", "正西", "预约拜见领导、休闲、求贵人缘、求姻缘"],
  ]);
  const period = row.periods.find(p => p.start === "18:55");
  const [item] = chosenDirections(period, "work");
  item.name = "签约";
  for (const style of ["landscape", "red", "fan"])
    A.throws(() => electionScroll(row, period, item, style), /重新选择/);
});

test("同日交节前电话催债与交节后本人开业分案，原书五个寅日不覆盖普通开店", () => {
  // 《实战案例精解》纸295–298，三天后对方出现并协商，不载到款时刻。
  const debt = chart("2007-06-06T09:10");
  A.deepEqual(
    [debt.pillars.join(""), debt.dun, debt.ju],
    ["丁亥乙巳辛未癸巳", "阳", 7]
  );
  const [day] = electionCalendar(debt.time, 1).rows;
  A.equal(day.periods.find(p => p.month === "丙午").start, "09:28");
  A.deepEqual(choices(day), [
    ["12:55", "正北", "安排下属工作"],
    ["12:55", "正北", "开店营业"],
  ]);
  const { board, exclusions, days } = openingCase();
  A.equal(board.time, "2007-06-06T11:26");
  A.deepEqual(exclusions, ["星伏吟", "门伏吟"]);
  A.deepEqual(
    days.map(d => [d.date, d.pillar, d.note, d.count]),
    [
      ["2007-06-25", "庚寅", "次选", 0],
      ["2007-07-19", "甲寅", "首选", 0],
      ["2007-08-24", "庚寅", "因读音搁置", 0],
      ["2007-09-05", "壬寅", "备选", 0],
      ["2007-09-17", "甲寅", "备选", 0],
    ]
  );
  A.deepEqual(
    days.flatMap(d => d.periods),
    [
      { start: "09:00", end: "10:55", hour: "辛巳", exclusions: ["星反吟"] },
      { start: "10:55", end: "11:00", hour: "壬午", exclusions: [] },
    ]
  );
});

test("签约、项目启动只在本人显式选题时按普通通则取备选", () => {
  const cases = [
    ["signing", "签约"],
    ["projectStart", "项目启动"],
  ];
  const results = [];
  for (const [topic, title] of cases) {
    const picked = [];
    const month = electionMonth("2027-01", topic);
    for (const row of month.rows)
      for (const period of row.periods) {
        A.equal(period.reviewed.length, 0);
        const board = period.board;
        const items = chosenDirections(period, topic);
        A.deepEqual(
          chosenDirections(
            period,
            topic === "signing" ? "projectStart" : "signing"
          ),
          []
        );
        A.deepEqual(chosenDirections(period, "funds"), []);
        for (const item of items) {
          const cell = board.cells[item.n];
          A.equal(item.name, title);
          A.match(item.source, /用户实务/);
          A.ok(item.pass && item.pattern && cell.pass);
          A.ok(
            { 休: [7, 6], 生: [9, 7, 6], 开: [1, 7, 8] }[cell.door].includes(
              item.n
            )
          );
          A.ok(![cell.god, cell.earthGod].includes("腾蛇"));
          A.equal(board.exclusions.length, 0);
          A.notEqual(row.date, "2027-01-05");
          picked.push([row.date, period.start, item.n, item.pattern]);
          if (picked.length === 1) {
            for (const style of ["landscape", "red", "fan"]) {
              const svg = electionScroll(row, period, item, style);
              A.ok(svg.includes(title + "备选（普通通则）"));
              A.doesNotMatch(svg, /实际到账|开店营业|高俊波/);
            }
            const original = item.name;
            item.name = "实际到账";
            A.throws(() => electionScroll(row, period, item), /重新选择/);
            item.name = original;
          }
        }
      }
    A.ok(picked.length > 0, title + "有独立备选");
    results.push(picked);
  }
  A.deepEqual(...results);
  A.throws(() => electionMonth("2027-01", "funds"), /事项/);
  const [date, start] = results[0][0];
  const [row] = electionCalendar(date + "T" + start, 1).rows;
  A.deepEqual(chosenDirections(row.periods[0], "signing"), []);
});
