import A from "node:assert/strict";
import { test } from "node:test";
import { chart, manualChart } from "./chart.mjs";
import {
  openingChoice,
  openingMonth,
  openingReview,
} from "./openingReview.mjs";
import { electionMonth } from "./election.mjs";
import { guideTimes } from "./guideTimes.mjs";
const original = chart("2027-01-01T00:00");
const month = "2027-02";
test("整月复核只取开店时方，年命不改变普通择吉与原盘", () => {
  const snapshot = JSON.stringify(original);
  const model = electionMonth(month);
  const simple = guideTimes(model);
  const a = openingMonth(original, "甲子", month),
    b = openingMonth(original, "戊午", month);
  A.deepEqual(
    a.map(x => [x.time, x.endExclusive, x.direction]),
    [
      ["2027-02-04T00:55", "02:55", "东北"],
      ["2027-02-06T12:55", "14:55", "正北"],
      ["2027-02-24T00:55", "02:55", "正北"],
    ]
  );
  const facts = list => list.map(({ flags, ...row }) => row);
  A.deepEqual(facts(a), facts(b));
  A.deepEqual(a[0].flags, ["拟日对问事日 干冲"]);
  A.deepEqual(b[0].flags, [
    "拟日对问事日 干冲",
    "拟日对年命 干克",
    "拟时对年命 干克",
  ]);
  A.deepEqual(b[2].flags, [
    "拟日对问事日 干冲、支冲",
    "拟日对年命 干克",
    "拟时对年命 干克",
  ]);
  A.equal(JSON.stringify(original), snapshot);
  A.deepEqual(guideTimes(electionMonth(month)), simple);
  A.doesNotMatch(JSON.stringify(simple), /冲克|年命|开门|干克|年支/);
});
test("只列尚未过去的整分钟，亥末、空月、越界与非原盘", () => {
  const run = t => openingMonth(chart("2027-02-24T" + t), "甲子", month);
  A.equal(run("01:07")[0].time, "2027-02-24T01:07");
  A.equal(run("02:53:59")[0].time, "2027-02-24T02:54");
  for (const t of ["02:54:01", "02:55", "22:55"]) A.deepEqual(run(t), []);
  A.deepEqual(openingMonth(original, "乙亥", "2027-06"), []);
  for (const m of ["2026-12", "2027-13", ""])
    A.throws(() => openingMonth(original, "甲子", m));
  for (const year of ["甲", "乙辰", "甲子 ", ""])
    A.throws(() => openingMonth(original, year, month));
  for (const c of [
    manualChart(original.time, 2),
    chart(original.time, "zhirun"),
    chart(original.time, "chaibu"),
    { ...original, purpose: "birth" },
    { ...original, chief: 0 },
    {
      ...original,
      cells: {
        ...original.cells,
        1: { ...original.cells[1], shiftedOuter: "丁" },
      },
    },
  ])
    A.throws(() => openingMonth(c, "戊午", month));
});
test("十二个月逐条对照单次开业核对，时段起止同柱", () => {
  let count = 0;
  for (let i = 1; i <= 12; i++) {
    const m = "2027-" + String(i).padStart(2, "0");
    const calendar = electionMonth(m);
    const rows = openingMonth(original, "丙申", m);
    const windows = calendar.rows.flatMap(d =>
      d.periods
        .filter(p => p.check.some(v => v.topic === "launch"))
        .map(p => p.window)
    );
    A.deepEqual(
      rows.map(r => r.time + "/" + r.endExclusive),
      windows
    );
    for (const row of rows) {
      const v = openingReview(original, "丙申", row.time);
      const end = new Date(
        Date.parse(row.time.slice(0, 11) + row.endExclusive + "Z") - 60000
      )
        .toISOString()
        .slice(0, 16);
      A.deepEqual(chart(end).pillars.slice(2), [
        v.schedule.day,
        v.schedule.hour,
      ]);
      A.equal(v.schedule.five, false);
      for (const p of v.schedule.rows) {
        const flag =
          row.flags.find(f => f.startsWith(p.from + "对" + p.to)) ?? "";
        A.equal(flag.includes("干冲"), p.stemClash);
        A.equal(flag.includes("支冲"), p.branchClash);
        A.equal(flag.includes("干克"), p.controlsTarget);
      }
      count++;
    }
  }
  A.equal(count, 10);
});

test("开门入艮墓取原问局，未申分日时，逢支不覆盖冲克", () => {
  const ask = chart("2027-01-01T08:00");
  A.equal(ask.cells[8].door, "开");
  A.notEqual(original.cells[8].door, "开");
  const rows = openingMonth(ask, "戊午", month);
  A.deepEqual(
    rows.map(r => r.genBranches),
    [
      [null, null],
      [null, "未"],
      [null, null],
    ]
  );
  A.equal(rows[1].direction, "正北");
  A.ok(rows[1].flags.includes("拟时对年命 干克"));
  for (const row of rows) {
    const single = openingReview(ask, "戊午", row.time);
    A.deepEqual(single.schedule.genBranches, row.genBranches);
    A.ok(!("pass" in single.schedule));
    A.ok(
      !("genBranches" in openingReview(original, "戊午", row.time).schedule)
    );
  }
  for (const [when, expected] of [
    ["06T12:54", [null, null]],
    ["06T12:55", [null, "未"]],
    ["06T14:55", [null, "申"]],
    ["06T16:55", [null, null]],
    ["09T12:00", ["未", null]],
    ["09T14:55", ["未", "申"]],
    ["10T12:55", ["申", "未"]],
    ["10T14:55", ["申", "申"]],
  ]) {
    const v = openingReview(ask, "甲子", "2027-02-" + when);
    A.deepEqual(v.schedule.genBranches, expected);
    A.deepEqual(
      v.marks.slice(-2).map(([n]) => n === 2),
      expected.map(Boolean)
    );
  }
});

test("本人开业只挑一段，原问时、年命和普通月表不改", () => {
  const c = chart("2026-12-27T12:31:24");
  const snapshot = JSON.stringify(c);
  const before = openingMonth(c, "丙寅", month);
  const { rows, pick } = openingChoice(c, "丙寅", month);
  A.deepEqual(rows, before);
  A.equal(pick.slot, rows[0]);
  A.equal(pick.slot.time, "2027-02-04T00:55");
  A.equal(pick.slot.direction, "东北");
  A.equal(pick.slot.hourLabel, "六吉·明堂");
  A.match(pick.reason, /年命/);
  A.equal(JSON.stringify(c), snapshot);
  A.equal(openingChoice(c, "丙寅", "2027-06").pick, null);
  A.equal(openingChoice(original, "戊午", month).pick, null);
  A.throws(() => openingChoice(manualChart(c.time, 2), "丙寅", month));
  A.throws(() => openingChoice({ ...c, purpose: "birth" }, "丙寅", month));
});

test("年命优先于先后，问时已过的同类日时不能选回", () => {
  const both = openingChoice(chart("2031-05-05T04:01"), "壬戌", "2031-05");
  A.deepEqual(
    both.rows.map(v => v.time),
    ["2031-05-14T00:55", "2031-05-24T00:55"]
  );
  A.ok(both.rows.every(v => !v.flags.length));
  A.equal(both.pick.slot, both.rows[1]);
  A.equal(both.pick.birthCount, 1);
  A.match(both.pick.reason, /坎一宫生年命宫.*艮八宫与日干宫同宫/);
  const future = openingChoice(chart("2034-05-19T18:01"), "丙寅", "2034-05");
  A.equal(future.rows.length, 1);
  A.equal(future.pick.slot.time, "2034-05-20T12:55");
});

test("开门直克不以连生或休门放行，艮墓查未申后仍核冲克", () => {
  const linked = openingChoice(chart("2026-01-03T12:00"), "甲子", month);
  A.ok(linked.rows.some(v => !v.flags.length));
  A.equal(linked.pick, null);
  A.match(linked.reason, /连生.*直克.*休门宫生年命宫/);
  const missing = openingChoice(chart("2026-12-24T16:11"), "甲子", "2027-01");
  A.equal(missing.pick, null);
  A.match(missing.reason, /不逢未、申/);
  const ask = chart("2027-01-01T08:00");
  const clash = openingChoice(ask, "癸酉", month);
  A.ok(clash.rows.some(v => v.genBranches.includes("未")));
  A.equal(clash.pick, null);
  A.match(clash.reason, /冲克/);
  const may = openingChoice(ask, "癸酉", "2027-05");
  A.deepEqual(may.pick.slot.genBranches, [null, "未"]);
  A.equal(may.pick.slot.time, "2027-05-02T12:55");
  A.match(may.pick.reason, /巽四宫生日干宫.*坤二宫生年命宫/);
});

test("开业先按原问时支筛拟日，再比年命，单星单门与同向双项只核一次", () => {
  for (const [time, year, targetMonth, expected, target] of [
    ["2027-01-05T08:12:38", "丙寅", month, "2027-02-24T00:55", "戌"],
    ["2027-01-08T10:12:38", "乙丑", "2027-03", "2027-03-06T00:55", "申"],
    ["2027-01-03T22:12:38", "癸酉", month, "2027-02-04T00:55", "寅"],
    ["2027-06-25T07:16:47", "甲子", "2028-04", "2028-04-19T00:55", "戌"],
    ["2027-03-28T17:16:47", "癸酉", "2028-04", "2028-04-01T12:55", "辰"],
    ["2027-01-03T08:12:38", "丁卯", month, "2027-02-24T00:55", "戌"],
  ]) {
    const c = chart(time);
    const { rows, pick } = openingChoice(c, year, targetMonth);
    A.equal(pick?.slot.time, expected, time);
    A.deepEqual(openingReview(c, year).dayRule.days, [target]);
    for (const row of rows) {
      const single = openingReview(c, year, row.time).schedule;
      A.deepEqual(row.dayFit, single.dayFit);
      A.equal(row.dayFit.matches, single.day[1] === target);
    }
  }
});

test("时支冲合不准用拟时顶替，不能抵销问日或年命受冲", () => {
  const miss = openingChoice(chart("2026-12-27T14:12:38"), "壬申", month);
  A.equal(miss.pick, null);
  A.match(miss.reason, /丑日/);
  A.equal(miss.rows.at(-1).dayFit.matches, false);
  for (const [time, year, when, target] of [
    ["2027-01-05T07:16:47", "丙辰", "2027-02-24T00:55", "年命"],
    ["2027-01-13T07:16:47", "丙寅", "2027-02-24T00:55", "问事日"],
    ["2027-01-08T09:16:47", "丙寅", "2027-03-06T00:55", "年命"],
    ["2027-02-14T13:16:47", "壬申", "2027-03-16T00:55", "问事日"],
  ]) {
    const run = openingChoice(chart(time), year, when.slice(0, 7));
    const row = run.rows.find(r => r.time === when);
    A.equal(row.dayFit.matches, true);
    A.deepEqual(row.flags, ["拟日对" + target + " 支冲"]);
    A.notEqual(run.pick?.slot.time, when);
  }
});

test("星伏门反和星反门伏都先冲，合日不递补", () => {
  const first = chart("2027-10-21T00:12:38");
  const picked = openingChoice(first, "甲戌", "2028-01");
  A.deepEqual(first.patterns, ["星伏吟", "门反吟"]);
  A.equal(picked.pick.slot.time, "2028-01-22T12:55");
  A.equal(picked.pick.slot.dayFit.matches, true);
  const other = chart("2027-08-23T05:16:47");
  A.deepEqual(other.patterns, ["星反吟", "门伏吟"]);
  const run = openingChoice(other, "癸酉", "2028-04");
  A.equal(run.pick, null);
  const row = run.rows.find(r => r.time === "2028-04-19T00:55");
  A.deepEqual(row.flags, []);
  A.match(row.dayFit.text, /仅合原问时支，未冲开伏吟/);
  A.deepEqual(
    openingReview(other, "癸酉", row.time).schedule.dayFit,
    row.dayFit
  );
});

test("同为无冲克时，逐段可追到原问拟日拟时的生扶取舍，手填不授首选", () => {
  const c = chart("2026-12-27T12:31:24");
  const { rows, pick, comparisons } = openingChoice(c, "丙寅", month);
  A.ok(rows.every(v => v.flags.length === 0));
  A.deepEqual(
    comparisons.map(v => v.slot),
    rows
  );
  A.deepEqual(
    comparisons.map(v => v.birthCount),
    [2, 1, 1]
  );
  A.deepEqual(
    comparisons.map(v => v.missing),
    [[], [], ["拟日"]]
  );
  A.match(
    comparisons[2].reason,
    /拟日甲戌落乾六宫.*未能生扶或比和.*拟时乙丑落艮八宫与年命宫比和/
  );
  A.equal(pick.slot, comparisons[0].slot);
  for (const { slot, reason } of comparisons) {
    const single = openingReview(c, "丙寅", slot.time);
    A.equal(single.support.reason, reason);
    A.ok(!("pick" in single));
  }
  const blocked = openingChoice(chart("2026-01-03T12:00"), "甲子", month);
  A.deepEqual(blocked.comparisons, []);
  const mixed = openingChoice(chart("2027-01-05T08:12:38"), "丙寅", month);
  A.ok(
    mixed.comparisons.length &&
      mixed.comparisons.every(
        v => v.slot.dayFit.matches && !v.slot.flags.length
      )
  );
});

test("拟办开门按当秒分列天地盘，只有普通开店入选才带格名", () => {
  const c = chart("1939-12-01T12:10");
  const lookup = time => openingReview(c, "甲戌", time).schedule.launch;
  for (const [time, direction, skyGod, earthGod, pattern] of [
    ["1939-12-23T02:05:50", "正东", "腾蛇", "值符", null],
    ["1939-12-23T02:05:51", "正北", "六合", "九地", "重诈"],
    ["2026-01-03T16:15", "正西", "腾蛇", "太阴", null],
    ["2027-01-01T02:15", "西南", "值符", "腾蛇", null],
    ["2027-01-05T06:55:31", "正北", "腾蛇", "腾蛇", null],
    ["2027-02-04T22:55", "正北", "六合", "六合", null],
    ["2025-01-04T06:15", "东北", "六合", "九地", null],
    ["2027-02-04T00:55", "东北", "九天", "九地", "重诈"],
  ])
    A.deepEqual(lookup(time), { direction, skyGod, earthGod, pattern }, time);
  const rows = openingMonth(c, "甲戌", month);
  A.equal(rows.length, 3);
  for (const { time, direction, skyGod, earthGod, pattern } of rows)
    A.deepEqual({ direction, skyGod, earthGod, pattern }, lookup(time));
  const clipped = openingMonth(chart("2027-02-04T01:02:13"), "丁卯", month)[0];
  A.equal(clipped.time, "2027-02-04T01:03");
  A.deepEqual(
    [clipped.skyGod, clipped.earthGod, clipped.pattern],
    ["九天", "九地", "重诈"]
  );
});

test("开业整月候选在交节秒截止，保留普通开店整分钟分段键", () => {
  for (const [
    ask,
    year,
    date,
    begin,
    last,
    until,
    key,
    direction,
    continues,
  ] of [
    [
      "02",
      "乙丑",
      "1974-06-22",
      "00:55",
      "02:37:42",
      "02:37:43",
      "02:38",
      "东北",
      false,
    ],
    [
      "01",
      "丁卯",
      "1984-06-21",
      "12:55",
      "13:02:19",
      "13:02:20",
      "13:03",
      "正北",
      false,
    ],
    [
      "04",
      "丁卯",
      "2006-03-06",
      "00:55",
      "01:28:38",
      "01:28:39",
      "01:29",
      "东北",
      true,
    ],
  ]) {
    const m = date.slice(0, 7),
      at = t => date + "T" + t,
      c = chart(m + "-" + ask + "T00:00");
    const period = electionMonth(m)
      .rows.find(r => r.date === date)
      .periods.find(p => p.start === begin);
    A.equal(period.window, at(begin) + "/" + key);
    const { rows, pick } = openingChoice(c, year, m);
    const row = rows.find(r => r.time === at(begin));
    A.equal(pick.slot, row);
    A.equal(row.endExclusive, until, date);
    A.equal(row.direction, direction);
    const eligible = t => {
      const v = openingReview(c, year, at(t)).schedule.launch;
      return v.direction === direction && v.pattern === row.pattern;
    };
    A.equal(eligible(last), true);
    A.notEqual(chart(at(last)).term, chart(at(until)).term);
    A.equal(eligible(until), continues);
  }
});
