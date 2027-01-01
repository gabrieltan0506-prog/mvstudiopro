import { buildBaziChart } from "../../shared/bazi/chart.ts";
import { getBirthQimenYears } from "../../shared/bazi/qimenYears.ts";
import A from "node:assert/strict";
import { chart, branchPalace, manualChart } from "./chart.mjs";
import { electionPatternIssue } from "./combinations.mjs";
import { electionCalendar, electionEvidence } from "./election.mjs";
import {
  chosenDirections,
  activities,
  departurePlan,
} from "./electionItems.mjs";

const at = time => electionEvidence(chart(time));
const time = "2026-12-26T11:30";
const { cycles, rows } = electionCalendar(time, 19);
const periods = rows.slice(0, 11).flatMap(row => row.periods);
const names = p => p.check.map(v => v.name);
const peer = "与直属主管或同事沟通";
// 本次择吉的整局排除规则，单独按日干、时干核对十组五不遇时。
const forbiddenPairs = new Set(
  "甲庚 乙辛 丙壬 丁癸 戊甲 己乙 庚丙 辛丁 壬戊 癸己".split(" ")
);
const seen = new Set();
// 九宫图上南下北，吉方取事项所在宫，不能按屏幕左右或日支代替。
const bearings = {
  巽四: "东南",
  离九: "正南",
  坤二: "西南",
  震三: "正东",
  兑七: "正西",
  艮八: "东北",
  坎一: "正北",
  乾六: "西北",
};

// 含问日计九天，后续每轮首日零点用独立预排，不冒充再次发问。
A.deepEqual(
  cycles.map(({ time, preview, board: b }) => [
    time,
    preview,
    b.ju,
    b.chief,
    b.gate,
  ]),
  [
    [time, false, 7, 9, 4],
    ["2027-01-04T00:00", true, 1, 2, 4],
    ["2027-01-13T00:00", true, 8, 1, 8],
  ]
);
A.equal(rows.length, 19);
A.equal(periods.length, 127);
A.equal(periods[0].start, "11:30");
A.deepEqual(cycles[0].board.pillars, ["丙午", "庚子", "甲戌", "庚午"]);
A.equal(cycles[0].board.day, 9);
A.equal(cycles[0].board.hour, 3);
A.ok(!cycles[0].board.cases.some(x => x.pass));
// 同一宫的己击刑与值符甲入墓须同时保留，不能将己同时标成入墓。
A.deepEqual(cycles[1].board.cells[2].labels, ["己击刑", "甲入墓"]);
A.equal(cycles[1].board.cells[2].pass, false);
for (const cycle of cycles) A.deepEqual(cycle.board, at(cycle.time));
for (const [i, row] of rows.entries()) {
  A.equal(row.cycle, Math.floor(i / 9));
  A.equal(row.dayInCycle, (i % 9) + 1);
  const base = cycles[row.cycle].board;
  const matches = n =>
    row.date === "2027-01-05"
      ? []
      : base.cases.filter(v => v.pass && v.n === n);
  A.deepEqual(row.room, base.cells[branchPalace(row.pillar[1])]);
  A.deepEqual(row.candidates, matches(row.room.n));
  let next = i === 0 ? "11:30" : "00:00";
  for (const p of row.periods) {
    A.equal(p.start, next);
    A.ok(p.endExclusive > p.start);
    next = p.endExclusive;
    const raw = chart(row.date + "T" + p.start);
    const b = p.board;
    A.deepEqual(b.pillars, raw.pillars);
    const stemPair = row.pillar[0] + p.hour[0];
    const reasons = [...raw.patterns];
    if (forbiddenPairs.has(stemPair)) {
      reasons.push("五不遇时");
      seen.add(stemPair);
    }
    const branches = "子丑寅卯辰巳午未申酉戌亥";
    const start = "戌子寅辰午申戌子寅辰午申"[branches.indexOf(row.pillar[1])];
    const offset =
      (branches.indexOf(p.hour[1]) - branches.indexOf(start) + 12) % 12;
    const forbidden = { 0: "天刑", 1: "朱雀", 4: "白虎" }[offset];
    if (forbidden) reasons.push(forbidden);
    if (row.date === "2027-01-05") reasons.push("此日已审定不取");
    A.deepEqual(b.exclusions, reasons);
    if (reasons.length) {
      A.deepEqual(p.check, []);
      A.ok(b.cases.every(item => !item.pass));
    }
    A.deepEqual(b.pillars.slice(1), [p.month, row.pillar, p.hour]);
    A.deepEqual(p.room, base.cells[branchPalace(p.hour[1])]);
    A.deepEqual(p.candidates, forbidden ? [] : matches(p.room.n));
    A.deepEqual(
      p.check,
      b.cases.filter(v => v.pass)
    );
    A.deepEqual(
      b.doors.map(v => v.door),
      ["休", "生", "开"]
    );
    for (const item of b.cases) {
      const target = b.cells[item.n];
      A.equal(item.direction, bearings[target.name]);
      A.ok(!Object.hasOwn(item, "interaction"));
      if (item.pass) {
        A.equal(target.status, "三门无害");
        A.ok(
          { 休: [6, 7], 生: [6, 7, 9], 开: [1, 7, 8] }[target.door].includes(
            item.n
          )
        );
        A.equal(item.fit, true);
        A.ok(item.pattern);
        A.notEqual(target.sky[0], "庚");
      }
    }
    A.equal(b.center, raw.center);
    A.equal(b.cells[2].ground.at(-1), b.center);
    A.equal(Object.keys(b.cells).length, 8);
    for (const r of Object.values(raw.cells)) {
      const cell = b.cells[r.n];
      const { labels, harms, pass } = cell;
      const bad =
        (r.sky.includes("己") && r.ground.includes("乙")) ||
        (r.sky.includes("丙") &&
          [raw.head, ...raw.pillars.map(p => p[0])].some(g =>
            r.ground.includes(g)
          )) ||
        (r.n === raw.chief && r.ground.includes("丙"));
      A.equal(cell.blocks.length > 0, bad);
      A.ok(harms.every(x => !x.includes("悖格") && x !== "己加乙"));
      for (const [key, value] of Object.entries(r)) A.equal(cell[key], value);
      const banned = [r.god, cell.earthGod].find(
        (g, i) => (i === 0 && g === "腾蛇") || g === "白虎"
      );
      A.equal(
        pass,
        "休生开".includes(r.door) &&
          !harms.length &&
          !banned &&
          !!cell.earthGod &&
          !bad
      );
      A.ok(![...harms, ...labels].some(label => label.includes("腾蛇")));
      A.equal(labels.length, new Set(labels).size);
      A.equal(cell.direction, bearings[r.name]);
      if ("伤杜死惊".includes(r.door)) A.equal(cell.status, "不取");
      else if (r.door === "景") A.equal(cell.status, "中性");
      else if (banned) A.equal(cell.status, banned + "不取");
      else
        A.equal(
          cell.status,
          harms.length ? "有四害" : bad ? "格局不取" : "三门无害"
        );
    }
  }
  A.equal(next, "22:55");
}

// 亥末不再追加当晚的子时。问时已入次日时，下一行才是第一天。
const late = electionCalendar("2026-12-26T22:55", 11);
A.deepEqual(late.rows[0].periods, []);
A.deepEqual(late.rows[0].candidates, []);
A.equal(late.rows[0].dayInCycle, 0);
A.equal(late.rows[1].dayInCycle, 1);
A.equal(late.cycles[1].time, "2027-01-05T00:00");
const zi = late.rows[1].periods[0];
A.deepEqual([zi.start, zi.endExclusive, zi.hour], ["00:00", "00:55", "丙子"]);
A.deepEqual(zi.board, late.cycles[0].board);
A.deepEqual(zi.board, at("2026-12-27T00:54"));
A.equal(late.rows[1].periods[1].hour, "丁丑");
A.equal(
  electionCalendar("2026-12-26T22:54", 1).rows[0].periods[0].hour,
  "乙亥"
);

// 小寒交接只换月柱，保留两片相同九宫与不同的工作取用。
const [before, after] = rows[10].periods.slice(-2);
A.deepEqual(
  [before, after].map(p => [p.start, p.endExclusive, p.term, p.month, p.hour]),
  [
    ["20:55", "22:10", "冬至", "庚子", "乙亥"],
    ["22:10", "22:55", "小寒", "辛丑", "乙亥"],
  ]
);
A.deepEqual(before.board.cells, after.board.cells);
A.deepEqual(names(before), []);
A.deepEqual(names(after), []);
A.deepEqual([before.board.month, after.board.month], [9, 4]);

// 值符甲与寄干分别查。天盘主干无害不能代替全宫核查。
const chief = at("2026-12-26T14:00").cells[2];
const guest = at("2026-12-29T06:00").cells[6];
A.deepEqual(
  [chief.sky, chief.door, chief.labels, chief.pass],
  ["戊", "开", ["甲入墓"], false]
);
A.deepEqual(
  [guest.sky, guest.door, guest.labels, guest.pass],
  ["壬丙", "开", ["丙入墓"], false]
);
A.deepEqual(seen, forbiddenPairs);
// 整局排除与取用宫限制分开核。原有两项均满足事项关系，但目标宫临腾蛇。
A.deepEqual(cycles[0].board.exclusions, ["五不遇时", "天刑"]);
A.deepEqual(
  periods
    .filter(p => p.check.length)
    .map(p => [p.board.pillars[2], p.start, names(p)]),
  [["丙子", "12:55", ["核对投资项目与出资条件"]]]
);
const checkPeer = board => board.cases.find(v => v.name === peer);
for (const [period, palace, door] of [
  [rows[5].periods.find(p => p.start === "14:55"), 2, "开"],
  [after, 4, "生"],
]) {
  const board = period.board;
  const item = checkPeer(board);
  const target = board.cells[item.n];
  A.deepEqual(
    board.exclusions,
    period === after ? ["此日已审定不取"] : ["白虎"]
  );
  A.equal(board.cells[board.day].pass, period !== after);
  if (period !== after) A.equal(board.cells[board.day].earthGod, "腾蛇");
  A.deepEqual([item.n, item.fit, item.pass], [palace, true, false]);
  A.deepEqual(
    [target.door, target.god, target.status, target.harms, target.labels],
    [door, "腾蛇", "腾蛇不取", [], []]
  );
}
// 本人宫临腾蛇不挡其他方。此例主管宫另临地盘腾蛇，日、时回查不入选。
const personal = electionCalendar("2025-07-08T12:00");
const initial = personal.cycles[0].board;
A.deepEqual(initial.exclusions, ["白虎"]);
A.equal(initial.cells[initial.day].status, "腾蛇不取");
A.equal(initial.cells[initial.month].pass, true);
A.deepEqual([checkPeer(initial).fit, checkPeer(initial).pass], [true, false]);
A.match(checkPeer(initial).reason, /缺少同宫好格局/);
A.deepEqual(personal.rows[0].periods[0].check, []);
const aligned = personal.rows[8];
A.equal(aligned.room.n, initial.month);
A.deepEqual(aligned.candidates, []);
A.deepEqual(
  aligned.periods.find(p => p.room.n === initial.month).candidates,
  []
);

// 旧正西休门人遁兼朱雀入狱。另用正西真诈查日宫腾蛇不挡他宫。
A.equal(at("2026-12-20T06:55").cells[7].earthGod, "白虎");
A.ok(!at("2026-12-20T06:55").cases.some(v => v.pass));
const staleWest = at("2025-11-16T04:55").cases.filter(
  x => x.pattern === "人遁" && x.fit
);
A.equal(staleWest.length, 3);
A.ok(staleWest.every(x => !x.pass && x.reason.includes("朱雀入狱")));
const western = electionCalendar("2026-08-12T12:55");
const start = western.rows[0].periods[0],
  westernDay = western.rows[3];
A.equal(start.board.cells[start.board.day].status, "腾蛇不取");
A.deepEqual(names(start), ["向上级汇报", peer]);
A.ok(start.check.every(x => x.n === 7 && x.pattern === "真诈"));
A.deepEqual(westernDay.candidates, start.check);
A.deepEqual(
  westernDay.periods.find(p => p.start === "16:55").candidates,
  start.check
);

// 目标宫天盘主干庚与地盘白虎分别核，寄干另查禁格。
const lead = electionCalendar("2026-02-11T16:00");
const leadBoard = lead.cycles[0].board;
const leadTarget = leadBoard.cells[leadBoard.month];
A.deepEqual(leadBoard.exclusions, []);
A.deepEqual(
  [leadTarget.sky, leadTarget.ground, leadTarget.pass],
  ["庚", "壬", false]
);
A.equal(leadBoard.cells[leadBoard.day].pass, true);
A.deepEqual(
  [checkPeer(leadBoard).fit, checkPeer(leadBoard).pass],
  [true, false]
);
A.match(checkPeer(leadBoard).reason, /地盘临白虎/);
A.match(electionPatternIssue(leadTarget, leadBoard.pillars), /主干为庚/);
A.deepEqual(names(lead.rows[0].periods[0]), []);
const ziDay = lead.rows[8];
A.equal(ziDay.room.n, 1);
A.deepEqual(ziDay.candidates, []);
A.deepEqual(ziDay.periods[0].candidates, []);
for (const [t, sky, ground, self, pass] of [
  ["2026-05-07T06:00", "癸", "庚", "辛丁", false],
  ["2026-02-06T20:00", "乙庚", "丙", "辛", false],
  ["2026-08-04T18:00", "乙", "丁", "庚", false],
]) {
  const board = at(t);
  const target = board.cells[board.month];
  A.deepEqual(
    [target.sky, target.ground, board.cells[board.day].sky],
    [sky, ground, self]
  );
  A.equal(checkPeer(board).pass, pass);
  if (!pass)
    A.match(
      checkPeer(board).reason,
      ground === "丙"
        ? /庚加丙，太白入荧不取/
        : ground === "庚"
          ? /缺少同宫好格局/
          : /震三生门地盘临白虎/
    );
}

// 原先的庚加庚虽过门与宫的条件，仍须识别星伏吟。
const repeated = rows[3].periods[1].board;
A.deepEqual(
  [repeated.cells[7].sky, repeated.cells[7].ground, repeated.cells[7].pass],
  ["庚", "庚", true]
);
A.deepEqual(repeated.exclusions, ["星伏吟", "朱雀"]);
A.deepEqual(rows[3].periods[2].board.exclusions, ["星反吟"]);
A.deepEqual(rows[6].periods[7].board.exclusions, ["门伏吟", "朱雀"]);
A.deepEqual(at("2026-01-04T10:00").exclusions, ["门反吟"]);
A.deepEqual(at("2026-11-12T20:00").exclusions, ["星反吟", "五不遇时"]);
A.deepEqual(at("2026-06-13T08:00").exclusions, ["星反吟", "门反吟"]);
A.deepEqual(rows[4].periods[0].check, []);

// 原问局坤二临腾蛇，未、申均不取，兑七另见悖格也不取。
// 9月29日未时另起局，震三腾蛇，离九寄丙临地盘值符，分别核对目标。
const autumn = electionCalendar("2024-09-27T04:00");
const sample = autumn.rows[2];
const pair = sample.periods.filter(p => ["12:55", "14:55"].includes(p.start));
A.equal(sample.pillar, "丙申");
A.equal(sample.room.status, "腾蛇不取");
A.deepEqual(sample.candidates, []);
A.deepEqual(
  pair.map(p => p.candidates),
  [[], []]
);
A.deepEqual(autumn.rows[3].candidates, []);
A.deepEqual(autumn.cycles[0].board.cells[7].blocks, ["悖格（天盘值符加丙）"]);
// 原天盘休诈的两项均临地盘腾蛇，但不再进入日支与时支回查。
const restricted = electionCalendar("2026-07-16T00:00");
A.deepEqual(
  restricted.cycles[0].board.cases
    .filter(x => x.n === 7 && x.fit)
    .map(x => [x.name, x.pattern, x.pass, x.reason]),
  [peer, "预约拜见领导"].map(name => [
    name,
    undefined,
    false,
    "乙加己，日奇入墓不取",
  ])
);
A.deepEqual(restricted.rows[6].candidates, []);
A.deepEqual(
  restricted.rows[6].periods.find(p => p.start === "16:55").candidates,
  []
);
const unaffected = electionCalendar("2024-02-07T20:00").rows[8];
A.deepEqual(
  unaffected.candidates.map(v => [v.topic, v.direction, v.name]),
  [
    ["work", "正西", peer],
    ["work", "正西", "预约拜见领导"],
  ]
);
A.deepEqual(
  unaffected.periods.find(p => p.start === "16:55").candidates,
  unaffected.candidates
);
A.deepEqual(pair.map(names), [[], []]);
A.deepEqual(pair[0].board.cells[9].blocks, ["悖格（丙加地盘值符）"]);
const b = pair[0].board;
A.deepEqual(
  [b.dun, b.ju, b.center, b.chief, b.gate, b.day, b.month],
  ["阴", 3, "丙", 4, 8, 9, 2]
);
A.deepEqual(
  [4, 9, 2, 3, 7, 8, 1, 6].map(n => {
    const v = b.cells[n];
    return [v.sky, v.ground, v.god, v.star, v.door, v.horse, v.labels];
  }),
  [
    ["辛", "乙", "值符", "英", "惊", true, ["空亡", "门迫"]],
    ["己丙", "辛", "九天", "芮", "开", false, ["辛击刑"]],
    ["癸", "己丙", "九地", "柱", "休", false, ["己击刑"]],
    ["乙", "戊", "腾蛇", "辅", "死", false, ["戊击刑"]],
    ["丁", "癸", "玄武", "心", "生", false, []],
    ["戊", "壬", "太阴", "冲", "景", false, []],
    ["壬", "庚", "六合", "任", "杜", false, []],
    ["庚", "丁", "白虎", "蓬", "伤", false, []],
  ]
);
A.equal(pair[1].board.cells[pair[1].board.day].door, "死");

// W24 ¶3565 与 W09 ¶3617 限定开店及经营，不能据此推及签约或回款。
const testCase = (t, topic) => at(t).cases.find(v => v.topic === topic);
// 时干临开门不能覆盖己加乙，原局候选和逐时正例均须过滤。
const shop = testCase("2026-02-12T18:00", "launch");
A.equal(shop.fit, true);
A.equal(shop.pass, false);
A.match(shop.reason, /己加乙/);
const shopDays = electionCalendar("2026-02-12T18:00");
A.ok(
  shopDays.rows.every(
    r =>
      !r.candidates.some(x => x.topic === "launch") &&
      r.periods.every(p => !p.candidates.some(x => x.topic === "launch"))
  )
);
A.deepEqual(shopDays.rows[0].periods[0].check, []);
for (const time of [
  "2027-01-05T20:55",
  "2027-01-05T22:09",
  "2027-01-05T22:10",
  "2027-01-05T22:46",
]) {
  const b = at(time),
    east = b.cells[3];
  A.deepEqual(
    [b.day, east.sky, east.ground, east.door, east.harms, east.pass],
    [3, "丙己", "乙", "休", [], false]
  );
  A.deepEqual(east.blocks, ["己加乙", "悖格（丙加时干乙）"]);
  A.ok(b.cases.every(x => !x.pass));
}
const dec = at("2026-12-28T12:55");
A.deepEqual(dec.cells[3].blocks, ["悖格（丙加月干庚）"]);
A.equal(dec.cells[8].pass, true);
const automatic = dec.cases.find(
  x => x.pattern === "青龙回首" && x.topic === "business"
);
A.ok(automatic?.pass);
A.equal(automatic.n, 8);
// 审定结果与王氏原局、逐时自动命中分开。截去已经过去的分钟，不跨时复用。
const accepted = periods.filter(p => p.reviewed.length);
A.deepEqual(
  accepted.map(p => [
    p.start,
    p.endExclusive,
    p.hour,
    p.reviewed[0].direction,
    p.reviewed[0].pattern,
  ]),
  [["12:55", "14:55", "乙未", "东北", "青龙回首"]]
);
A.equal(accepted[0].reviewed.length, 1);
A.ok(accepted[0].check.some(x => x.name === automatic.name));
A.ok(!Object.hasOwn(accepted[0].reviewed[0], "interaction"));
A.deepEqual(chosenDirections(accepted[0], "business"), accepted[0].reviewed);
A.equal(
  activities(accepted[0], accepted[0].reviewed[0]),
  "洽谈投资项目、核对出资条件"
);
A.deepEqual(accepted[0].board, dec);
A.ok(rows[10].periods.every(p => !p.reviewed.length && !p.check.length));
const cut = electionCalendar("2026-12-28T14:54", 1).rows[0].periods;
A.equal(cut[0].start, "14:54");
A.equal(cut[0].reviewed.length, 1);
A.ok(cut.slice(1).every(p => !p.reviewed.length));
A.ok(
  electionCalendar("2026-12-28T14:55", 1).rows[0].periods.every(
    p => !p.reviewed.length
  )
);
for (const [t, n, block] of [
  ["2027-07-02T00:00", 7, "己加乙"],
  ["2027-09-25T00:00", 7, "己加乙"],
  ["2026-01-02T22:00", 7, "悖格（丙加月干戊）"],
  ["2026-06-28T08:00", 6, "悖格（天盘值符加丙）"],
  ["2026-11-27T04:00", 3, "悖格（丙加时干戊）"],
  ["2027-01-30T04:00", 1, "悖格（丙加日干己）"],
  ["2027-08-15T16:00", 2, "悖格（丙加年干丁）"],
  ["2028-11-27T14:00", 9, "悖格（丙加地盘值符）"],
]) {
  const b = at(t);
  A.ok(b.cells[n].blocks.includes(block), t);
  A.equal(b.cells[n].pass, false, t);
  A.ok(!b.cases.some(x => x.n === n && x.pass), t);
}
const reverse = at("2026-07-16T00:00");
A.ok(
  reverse.cells[7].sky.includes("乙") && reverse.cells[7].ground.includes("己")
);
A.equal(reverse.cells[7].blocks.length, 0);
A.equal(reverse.cells[7].earthGod, "腾蛇");
A.ok(reverse.cells[7].pass);
A.ok(!reverse.cases.some(x => x.n === 7 && x.pass));
// 乙加己即使成地遁也不取。
const clear = at("2027-05-02T12:55");
A.deepEqual([clear.cells[1].sky, clear.cells[1].ground], ["乙", "己"]);
A.ok(
  clear.cases.some(
    x =>
      x.n === 1 &&
      x.pattern === "地遁" &&
      !x.pass &&
      x.reason.includes("日奇入墓")
  )
);
A.equal(testCase("2026-12-29T16:00", "launch").pass, false);
A.equal(testCase("2026-12-30T00:00", "launch").pass, false);
A.equal(testCase("2026-01-04T10:00", "business").pass, false);
A.match(testCase("2026-01-10T02:00", "business").reason, /东南木克生门土/);
A.match(testCase("2026-01-17T00:00", "business").reason, /乾六生门地盘临白虎/);
const funds = testCase("2027-03-29T00:00", "business");
A.deepEqual([funds.n, funds.pattern, funds.pass], [9, undefined, false]);
A.match(funds.reason, /辛击刑/);
const fundsBoard = at("2027-03-29T00:00");
A.match(
  electionPatternIssue(fundsBoard.cells[9], fundsBoard.pillars),
  /青龙折足/
);
const supported = testCase("2027-06-29T04:55", "business");
A.deepEqual(
  [supported.n, supported.pattern, supported.pass],
  [9, "青龙耀明", true]
);
// 寄戊也可与生门同宫，地盘玄武不沿用天盘重诈。
const guestFunds = testCase("2027-05-01T06:55", "business");
A.deepEqual(
  [guestFunds.n, guestFunds.pattern, guestFunds.pass],
  [9, undefined, false]
);
A.ok(guestFunds.fit);
A.match(guestFunds.reason, /火入水乡/);
// 原晨例子时为天刑，旧东北子时已撤，仅核路程换日计算。
const excludedMidnight = electionCalendar("2027-08-20T00:00", 1).rows[0]
  .periods[0];
A.deepEqual(excludedMidnight.board.exclusions, ["天刑"]);
A.deepEqual(excludedMidnight.check, []);
const midnight = electionCalendar("2027-01-03T00:00", 1).rows[0].periods[0];
A.deepEqual(midnight.check, []);
const prep = departurePlan(
  midnight,
  midnight.board.cases.find(i => i.n === 8)
);
A.deepEqual(
  [prep.ready, prep.opposite, prep.direction],
  ["前一日 23:30", "西南", "东北"]
);
const launch = testCase("2027-01-13T10:55", "launch");
A.deepEqual([launch.n, launch.pattern, launch.pass], [1, undefined, false]);
A.ok(launch.fit);
A.match(launch.reason, /地盘临白虎/);
const shopClear = testCase("2027-01-25T00:55", "launch");
A.deepEqual(
  [shopClear.n, shopClear.pattern, shopClear.pass],
  [1, "重诈", false]
);
A.match(shopClear.reason, /太白入荧/);
A.equal(testCase("2026-05-09T14:00", "launch").pass, false);
A.deepEqual(at("2026-05-09T14:00").exclusions, ["五不遇时"]);
A.equal(testCase("2025-02-20T12:55", "business").pass, false);
for (const bad of [
  null,
  42,
  "2026-02-29T12:00",
  "2026-01-01T24:00",
  time + "Z",
  "1900-12-31T23:59",
])
  A.throws(() => electionCalendar(bad));
for (const days of [0, -1, 32, 1.5, "9", NaN])
  A.throws(() => electionCalendar(time, days));
A.throws(() => electionCalendar("2099-12-31T12:00", 2), /范围/);
for (const method of ["chaibu", "zhirun"])
  A.throws(() => electionEvidence(chart(time, method)), /道家阴盘/);
console.log(
  "择吉九宫通过：3 轮 19 日，前 11 天 " +
    periods.length +
    " 段，自动1项，单独审定1项，含腾蛇分宫、天盘主干庚、伏反吟、五不遇时、小寒、子初、寄干及分项正反例"
);

// 以同一时刻作对照。四柱相同也不能把生时盘当成择吉依据。
{
  // 地盘寄乙入墓与天盘己击刑分别保留。上下同辛只标一次。
  const host = at("2032-01-01T16:29").cells[2];
  A.deepEqual(
    [host.sky, host.ground, host.labels],
    ["己", "癸乙", ["己击刑", "乙入墓"]]
  );
  // 旧正例地盘辛在离九受刑，不再入选。
  const old = at("1999-03-28T12:34");
  A.deepEqual(old.cells[9].labels, ["辛击刑"]);
  A.ok(!old.cases.some(v => v.pass));
  const same = at("2032-03-12T02:29").cells[9];
  A.deepEqual([same.sky, same.ground, same.labels], ["辛", "辛", ["辛击刑"]]);
  const b = buildBaziChart({
    year: 2026,
    month: 12,
    day: 28,
    hour: 13,
    minute: 34,
    gender: "male",
    trueSolarTime: false,
    timezoneOffsetMinutes: 480,
    splitZiHour: true,
    autoChinaDst: false,
  });
  const { pan } = getBirthQimenYears(b, { year: 2026 });
  const asked = chart("2026-12-28T13:34");
  A.deepEqual(asked.pillars, pan.pillars);
  A.ok(electionEvidence(asked).cases.some(v => v.pass));
  A.throws(() => electionEvidence(pan), /不能直接用生时盘/);
  A.throws(
    () => electionEvidence({ ...pan, time: asked.time }),
    /不能直接用生时盘/
  );
  A.throws(() => electionEvidence({ ...asked, time: " " }), /起问或复核时刻/);
}

// 开店原局与经营方案只按原用途选。复盘去标记、改宫或借用别的时段均不得放行。
{
  const asked = chart("2027-01-25T00:55");
  const replay = { ...manualChart(asked.time, asked.ju) };
  delete replay.manual;
  A.deepEqual(replay.cells, asked.cells);
  for (const stale of [
    replay,
    { ...asked, time: "2027-01-25T02:55" },
    { ...asked, patterns: ["门反吟"] },
    { ...asked, four: [] },
    {
      ...asked,
      cells: { ...asked.cells, 1: { ...asked.cells[1], void: true } },
    },
    {
      ...asked,
      cells: { ...asked.cells, 7: { ...asked.cells[7], shiftedOuter: "甲" } },
    },
  ])
    A.throws(() => electionEvidence(stale), /原问时间不符/);
  for (const [time, topic, name] of [
    [asked.time, "launch", null],
    ["2027-02-04T00:55", "launch", "开店营业"],
    ["2027-01-17T12:55", "business", "核对投资项目与出资条件"],
    ["2027-01-28T20:55", "business", null],
  ]) {
    const { cycles, rows } = electionCalendar(time, 1);
    const board = at(time);
    A.deepEqual(cycles[0].board, board);
    A.deepEqual(rows[0].periods[0].board, board);
    A.deepEqual(
      rows[0].periods[0].check
        .filter(item => item.topic !== "work")
        .map(item => [item.topic, item.name]),
      name ? [[topic, name]] : []
    );
  }
}
