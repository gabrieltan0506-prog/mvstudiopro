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
      if (!layer.pass)
        A.match(
          layer.reason,
          layer === row.sky ? /腾蛇/ : /未同时见开门、天辅、九地及丁奇/
        );
    }
    A.deepEqual(electionEvidence(raw), before);
    A.equal(JSON.stringify(raw), snapshot);
    const [h, m] = time.slice(11).split(":").map(Number);
    const period = dayPeriods(time.slice(0, 10), 60 * h + m).next().value;
    const picks = chosenDirections(period, topic);
    A.equal(
      picks.some(item => item.n === n),
      earth[1] && sky[0] !== "腾蛇"
    );
    const cell = before.cells[n];
    A.equal(cell.god, sky[0]);
    A.equal(cell.earthGod, earth[0]);
    const actual = before.cases.find(v => v.name === name && v.n === n);
    if (sky[0] === "腾蛇") {
      A.equal(cell.pass, false);
      A.match(actual.reason, /天盘临腾蛇/);
      A.ok(!picks.some(item => item.n === n));
    } else if (earth[0] === "腾蛇") {
      A.equal(cell.pass, true);
      A.match(actual.reason, /未同时见开门、天辅、九地及丁奇/);
      A.ok(!picks.some(item => item.n === n));
    } else {
      A.equal(actual.pattern, earth[2]);
      A.equal(picks.find(item => item.n === n).pattern, earth[2]);
    }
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

test("取格逐项核地盘，原盘不换神。旧表改格、漏地盘或改写腾蛇不能选印", async () => {
  const { electionCalendar, boardEvidence } = await import("./election.mjs");
  const { electionSummary, electionView } = await import("./electionView.mjs");
  const { guideTimes, guideTable } = await import("./guideTimes.mjs");
  for (const [time, n, sky, earth, pattern] of [
    ["2027-02-01T18:55", 7, "九地", "六合", "休诈"],
    ["2027-02-04T00:55", 8, "九天", "九地", "重诈"],
    ["2027-02-14T14:55", 7, "六合", "太阴", "真诈"],
    ["2026-02-23T04:55", 7, "太阴", "九天", "三奇之灵（吉道清灵）"],
  ]) {
    const [row] = electionCalendar(time, 1).rows;
    const p = row.periods[0],
      cell = p.board.cells[n],
      item = chosenDirections(p, "work").find(x => x.n === n);
    A.deepEqual([cell.god, cell.earthGod, item.pattern], [sky, earth, pattern]);
    A.equal(
      Object.hasOwn(boardEvidence(chart(time)).cells[n], "earthGod"),
      false
    );
    A.ok(electionSummary(row, p, item).includes("天盘" + sky));
    for (const style of ["landscape", "red", "fan"]) {
      const html = electionView(row, p, item, style);
      A.ok(html.includes(pattern));
      A.ok(!html.includes("地盘" + earth));
    }
    const changed = structuredClone(row);
    delete changed.periods[0].board.cells[n].earthGod;
    A.deepEqual(chosenDirections(changed.periods[0], "work"), []);
    item.pattern = "伪造旧格";
    A.throws(() => electionView(row, p, item, "fan"), /重新选择/);
    A.deepEqual(chosenDirections(p, "work"), []);
  }
  for (const [time, n, topic] of [
    ["2027-01-28T20:55", 7, "business"],
    ["2027-01-10T08:55", 7, "work"],
    ["2027-04-04T10:55", 7, "work"],
  ]) {
    const [row] = electionCalendar(time, 1).rows,
      p = row.periods[0];
    const cell = p.board.cells[n];
    A.ok([cell.god, cell.earthGod].includes("腾蛇"));
    if (time === "2027-04-04T10:55") {
      A.equal(chosenDirections(p, topic)[0].pattern, "星随月转");
      A.match(guideTable(guideTimes({ rows: [row] })), /10:55–12:55.*修造慎用/);
    } else {
      A.ok(
        !guideTimes({ rows: [row] }).some(day =>
          day.times.some(t => t.startsWith(p.start))
        )
      );
      A.throws(
        () =>
          guideTable([
            { date: row.date, times: [p.start + "–" + p.endExclusive] },
          ]),
        /重新查询/
      );
    }
    const fake = p.board.cases.find(v => v.n === n && v.topic === topic);
    Object.assign(fake, { pass: true, pattern: "重诈" });
    Object.assign(cell, {
      pass: true,
      status: "三门无害",
      earthGod: "九地",
      god: "九地",
    });
    p.check.push(fake);
    A.deepEqual(chosenDirections(p, topic), []);
    A.throws(() => electionView(row, p, fake, "red"), /重新选择/);
  }
});

test("经营规划的两种地盘九地盘式仍须经过天盘查蛇和伏反吟检查", () => {
  // 取自然问时，先按遁、局、时柱去重，再检查开门、天辅、丁奇和地盘九地。
  const seen = new Set(),
    matches = [];
  for (let day = 1; day <= 9000 && seen.size < 1080; day++) {
    for (let h = 0; h < 24; h += 2) {
      const time = new Date(Date.UTC(2026, 0, day, h, 30))
        .toISOString()
        .slice(0, 16);
      const c = chart(time);
      const key = c.dun + c.ju + c.pillars[3];
      if (seen.has(key)) continue;
      seen.add(key);
      const open = Object.values(c.cells).find(v => v.door === "开");
      if (open.star !== "辅" || open.sky[0] !== "丁") continue;
      const board = electionEvidence(c);
      if (board.cells[open.n].earthGod !== "九地") continue;
      const plan = board.cases.find(
        v => v.name === "细定经营方案、安排长期分工"
      );
      A.equal(plan.n, open.n);
      A.equal(plan.pass, false);
      matches.push([key, plan.reason]);
    }
  }
  A.equal(seen.size, 2 * 9 * 60);
  A.deepEqual(matches, [
    ["阳7乙卯", "坎一开门天盘临腾蛇、空亡"],
    ["阴1庚寅", "星伏吟、门反吟"],
  ]);
});

test("仅地盘见蛇可取青龙回首，卡片、三版卷轴和吉时表只标修造慎用", async () => {
  const { electionCalendar } = await import("./election.mjs");
  const { electionSummary, electionView } = await import("./electionView.mjs");
  const { electionScroll } = await import("./electionScroll.mjs");
  const { guideTable, guideTimes } = await import("./guideTimes.mjs");
  const model = electionCalendar("2027-10-14T16:55", 1),
    row = model.rows[0],
    p = row.periods[0],
    cell = p.board.cells[8],
    item = chosenDirections(p, "business").find(x => x.n === 8);
  A.deepEqual(
    [cell.god, cell.earthGod, item.pattern, item.pass],
    ["六合", "腾蛇", "青龙回首", true]
  );
  for (const out of [
    electionSummary(row, p, item),
    guideTable(guideTimes(model)),
    ...["landscape", "red", "fan"].flatMap(style => [
      electionView(row, p, item, style),
      electionScroll(row, p, item, style),
    ]),
  ]) {
    A.match(out, /修造慎用/);
    A.doesNotMatch(out, /地盘(?:临)?腾蛇/);
  }
  cell.earthGod = "九地";
  A.deepEqual(chosenDirections(p, "business"), []);
  A.throws(() => electionView(row, p, item, "fan"), /重新选择/);
});
