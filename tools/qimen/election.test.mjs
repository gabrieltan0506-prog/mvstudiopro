import A from "node:assert/strict";
import { chart, branchPalace } from "./chart.mjs";
import { electionCalendar, electionEvidence } from "./election.mjs";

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
  const matches = n => base.cases.filter(v => v.pass && v.n === n);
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
    A.deepEqual(b.exclusions, reasons);
    if (reasons.length) {
      A.deepEqual(p.check, []);
      A.ok(b.cases.every(item => !item.pass));
    }
    A.deepEqual(b.pillars.slice(1), [p.month, row.pillar, p.hour]);
    A.deepEqual(p.room, base.cells[branchPalace(p.hour[1])]);
    A.deepEqual(p.candidates, matches(p.room.n));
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
      if (item.pass) {
        A.equal(target.status, "三门无害");
        A.equal(b.cells[b.day].status, "三门无害");
        A.equal(item.fit, true);
        A.notEqual(target.sky[0], "庚");
      }
    }
    A.equal(b.center, raw.center);
    A.equal(b.cells[2].ground.at(-1), b.center);
    A.equal(Object.keys(b.cells).length, 8);
    for (const r of Object.values(raw.cells)) {
      const cell = b.cells[r.n];
      const { labels, harms, pass } = cell;
      for (const [key, value] of Object.entries(r)) A.equal(cell[key], value);
      A.equal(
        pass,
        "休生开".includes(r.door) && !harms.length && r.god !== "腾蛇"
      );
      A.ok(![...harms, ...labels].some(label => label.includes("腾蛇")));
      A.equal(labels.length, new Set(labels).size);
      A.equal(cell.direction, bearings[r.name]);
      if ("伤杜死惊".includes(r.door)) A.equal(cell.status, "不取");
      else if (r.door === "景") A.equal(cell.status, "中性");
      else if (r.god === "腾蛇") A.equal(cell.status, "腾蛇不取");
      else A.equal(cell.status, harms.length ? "有四害" : "三门无害");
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
A.deepEqual(cycles[0].board.exclusions, ["五不遇时"]);
A.deepEqual(
  periods.flatMap(p => p.check),
  []
);
const checkPeer = board => board.cases.find(v => v.name === peer);
for (const [period, palace, door] of [
  [rows[5].periods.find(p => p.start === "14:55"), 2, "开"],
  [after, 4, "生"],
]) {
  const board = period.board;
  const item = checkPeer(board);
  const target = board.cells[item.n];
  A.deepEqual(board.exclusions, []);
  A.equal(board.cells[board.day].pass, true);
  A.deepEqual([item.n, item.fit, item.pass], [palace, true, false]);
  A.deepEqual(
    [target.door, target.god, target.status, target.harms, target.labels],
    [door, "腾蛇", "腾蛇不取", [], []]
  );
}
// 本人宫临腾蛇也禁用。日、时定位到未受损的主管宫时，原局候选同样排除。
const personal = electionCalendar("2025-07-08T12:00");
const initial = personal.cycles[0].board;
A.deepEqual(initial.exclusions, []);
A.equal(initial.cells[initial.day].status, "腾蛇不取");
A.equal(initial.cells[initial.month].pass, true);
A.deepEqual([checkPeer(initial).fit, checkPeer(initial).pass], [true, false]);
A.deepEqual(personal.rows[0].periods[0].check, []);
const aligned = personal.rows[8];
A.equal(aligned.room.n, initial.month);
A.deepEqual(aligned.candidates, []);
A.deepEqual(
  aligned.periods.find(p => p.room.n === initial.month).candidates,
  []
);

// 只有目标宫天盘第一干为庚才排除该项，地盘、寄干及其他宫位不受牵连。
const lead = electionCalendar("2026-02-11T16:00");
const leadBoard = lead.cycles[0].board;
const leadTarget = leadBoard.cells[leadBoard.month];
A.deepEqual(leadBoard.exclusions, []);
A.deepEqual(
  [leadTarget.sky, leadTarget.ground, leadTarget.pass],
  ["庚", "壬", true]
);
A.equal(leadBoard.cells[leadBoard.day].pass, true);
A.deepEqual(
  [checkPeer(leadBoard).fit, checkPeer(leadBoard).pass],
  [true, false]
);
A.match(checkPeer(leadBoard).reason, /庚/);
A.deepEqual(names(lead.rows[0].periods[0]), []);
const ziDay = lead.rows[8];
A.equal(ziDay.room.n, 1);
A.deepEqual(ziDay.candidates, []);
A.deepEqual(ziDay.periods[0].candidates, []);
for (const [t, sky, ground, self] of [
  ["2026-05-07T06:00", "癸", "庚", "辛丁"],
  ["2026-02-06T20:00", "乙庚", "丙", "辛"],
  ["2026-08-04T18:00", "乙", "丁", "庚"],
]) {
  const board = at(t);
  const target = board.cells[board.month];
  A.deepEqual(
    [target.sky, target.ground, board.cells[board.day].sky],
    [sky, ground, self]
  );
  A.equal(checkPeer(board).pass, true);
}

// 原先的庚加庚虽过门与宫的条件，仍须识别星伏吟。
const repeated = rows[3].periods[1].board;
A.deepEqual(
  [repeated.cells[7].sky, repeated.cells[7].ground, repeated.cells[7].pass],
  ["庚", "庚", true]
);
A.deepEqual(repeated.exclusions, ["星伏吟"]);
A.deepEqual(rows[3].periods[2].board.exclusions, ["星反吟"]);
A.deepEqual(rows[6].periods[7].board.exclusions, ["门伏吟"]);
A.deepEqual(at("2026-01-04T10:00").exclusions, ["门反吟"]);
A.deepEqual(at("2026-11-12T20:00").exclusions, ["星反吟", "五不遇时"]);
A.deepEqual(at("2026-06-13T08:00").exclusions, ["星反吟", "门反吟"]);
A.deepEqual(rows[4].periods[0].check, []);

// 原问局坤二临腾蛇，未、申均不取，但同一局的兑七仍可用于经营。
// 9月29日未时另起局，腾蛇移到无关的震三，主管沟通可入选。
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
const unaffected = autumn.rows[3];
A.deepEqual(
  unaffected.candidates.map(v => [v.topic, v.direction]),
  [["business", "正西"]]
);
A.deepEqual(
  unaffected.periods.find(p => p.start === "16:55").candidates,
  unaffected.candidates
);
A.deepEqual(pair.map(names), [[peer], []]);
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
    ["己丙", "辛", "九天", "芮", "开", false, []],
    ["癸", "己丙", "九地", "柱", "休", false, []],
    ["乙", "戊", "腾蛇", "辅", "死", false, []],
    ["丁", "癸", "玄武", "心", "生", false, []],
    ["戊", "壬", "太阴", "冲", "景", false, []],
    ["壬", "庚", "六合", "任", "杜", false, []],
    ["庚", "丁", "白虎", "蓬", "伤", false, []],
  ]
);
A.equal(pair[1].board.cells[pair[1].board.day].door, "死");

// W24 ¶3565 与 W09 ¶3617 限定开店及经营，不能据此推及签约或回款。
const testCase = (t, topic) => at(t).cases.find(v => v.topic === topic);
A.equal(testCase("2026-02-12T18:00", "launch").pass, true);
A.equal(testCase("2026-12-29T16:00", "launch").pass, false);
A.equal(testCase("2026-12-30T00:00", "launch").pass, false);
A.equal(testCase("2026-01-04T10:00", "business").pass, false);
A.equal(testCase("2026-01-10T02:00", "business").pass, true);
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
    " 段，入选0项，含腾蛇分宫、天盘主干庚、伏反吟、五不遇时、小寒、子初、寄干及分项正反例"
);
