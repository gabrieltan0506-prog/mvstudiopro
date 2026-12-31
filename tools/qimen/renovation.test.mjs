import A from "node:assert/strict";
import test from "node:test";
import { branchPalace, chart, manualChart } from "./chart.mjs";
import { electionCalendar, goodPattern } from "./election.mjs";
import { renovationCalendar, renovationDirections } from "./renovation.mjs";

const calendar = time => renovationCalendar(chart(time));
const matches = model =>
  model.rows.flatMap(r => r.periods.filter(p => p.renovation.length));
const rooms = model => model.originRooms.map(r => r.n);

test("四纲都有四害才取纲外，讲义午日超期不可回填", () => {
  // W05 第26集题后嵌图8有四柱，¶232只记午日午时，公历分钟仅供复排。
  const m = calendar("2007-12-04T13:00");
  const b = m.cycles[0].board;
  A.deepEqual([b.pillars.join(""), b.dun, b.ju], ["丁亥辛亥壬申丁未", "阴", 1]);
  A.deepEqual([b.year, b.month, b.day, b.hour], [6, 3, 4, 6]);
  A.deepEqual(b.cells[4].labels, ["壬击刑"]);
  A.equal(m.fromPillars, false);
  A.deepEqual(rooms(m), [9, 7]);
  A.equal(m.rows.at(-1).date, "2007-12-12");
  A.equal(
    chart("2007-12-14T10:55")
      .pillars.slice(2)
      .map(v => v[1])
      .join(""),
    "午午"
  );
  A.deepEqual(matches(m), []);
  const outside = calendar("2025-07-03T00:00");
  A.equal(outside.fromPillars, false);
  A.deepEqual(rooms(outside), [1, 7]);
  A.deepEqual(
    matches(outside).map(p => p.window),
    ["2025-07-03T16:55/18:55"]
  );
  A.deepEqual(rooms(calendar("2025-07-03T16:00")), []);
});

test("日干受害才查其余三纲，不能为凑出吉时改取次选", () => {
  const m = calendar("2025-06-29T09:00");
  A.deepEqual(m.cycles[0].board.cells[8].labels, ["门迫", "丁入墓"]);
  A.deepEqual(
    m.originRooms.map(r => [r.n, r.roles]),
    [[7, ["月干"]]]
  );
  const [p] = matches(m);
  A.deepEqual(
    [p.window, p.dayInCycle, p.board.hourGod.name, p.check],
    ["2025-07-03T16:55/18:55", 5, "玉堂", []]
  );
  const [item] = renovationDirections(p);
  A.deepEqual(
    [item.name, item.direction, item.pattern],
    ["装修开工", "正西", "休诈"]
  );
  const primary = calendar("2025-07-01T14:30"),
    b = primary.cycles[0].board;
  A.deepEqual([b.day, b.month, b.cells[7].harms], [1, 7, []]);
  A.deepEqual(rooms(primary), [1]);
  A.deepEqual(matches(primary), []);
});

test("同宫不必同支，22:55换日，第九日可用，第十日须重问", () => {
  const late = calendar("2025-11-15T22:55");
  A.equal(late.rows.length, 9);
  A.equal(late.rows[0].periods[0].window, "2025-11-16T00:00/00:55");
  A.deepEqual(matches(late), []);
  A.equal(
    late.rows[0].periods.find(p => p.start === "02:55").board.cells[8].god,
    "白虎"
  );
  const day9 = calendar("2027-01-26T22:55");
  A.deepEqual(
    day9.originRooms.map(r => r.roles),
    [["日干", "年干"]]
  );
  const [last] = matches(day9);
  A.deepEqual(
    [last.dayInCycle, last.window, last.board.pillars.slice(2)],
    [9, "2027-02-04T00:55/02:55", ["甲寅", "乙丑"]]
  );
  A.deepEqual(
    last.board.pillars.slice(2).map(v => branchPalace(v[1])),
    [8, 8]
  );
  const prior = calendar("2027-01-26T11:03");
  A.deepEqual(rooms(prior), [8]);
  A.equal(prior.rows.at(-1).date, "2027-02-03");
  A.deepEqual(matches(prior), []);
  A.deepEqual(calendar("2099-12-31T22:55").rows, []);
});

test("问宫和日时皆合仍须再核实际时段的门向、整局、吉格及天刑", () => {
  for (const [t, w, n, pattern, exclusions] of [
    ["2025-01-01T00:00", "2025-01-01T10:55", 9, "地遁", []],
    [
      "2025-01-04T14:30",
      "2025-01-05T18:55",
      6,
      "重诈",
      ["星伏吟", "门伏吟", "白虎"],
    ],
    ["2025-01-18T09:00", "2025-01-18T20:55", 6, undefined, []],
    ["2025-02-12T00:00", "2025-02-14T02:55", 8, undefined, ["天刑"]],
  ]) {
    const m = calendar(t);
    A.ok(rooms(m).includes(n));
    const p = m.rows.flatMap(r => r.periods).find(p => p.window.startsWith(w));
    A.deepEqual(
      p.board.pillars.slice(2).map(v => branchPalace(v[1])),
      [n, n]
    );
    A.equal(goodPattern(chart(w), p.board.cells[n])?.name, pattern);
    A.deepEqual(p.board.exclusions, exclusions);
    A.deepEqual(p.renovation, []);
  }
});

test("原问时与逐时结果双向复核，不接受改题、旧盘、自选、转宫或生时", () => {
  const t = "2025-06-29T09:00",
    c = chart(t);
  for (const bad of [
    chart(t, "chaibu"),
    chart(t, "zhirun"),
    manualChart(t, c.ju),
    { ...c, purpose: "birth" },
    { ...c, cells: { ...c.cells, 7: { ...c.cells[7], shiftedOuter: "甲" } } },
  ])
    A.throws(() => renovationCalendar(bad));
  const [p] = matches(renovationCalendar(c));
  A.deepEqual(
    renovationDirections(JSON.parse(JSON.stringify(p))),
    p.renovation
  );
  const ordinary = electionCalendar(t).rows[4].periods.find(
    v => v.window === p.window
  );
  A.deepEqual(renovationDirections(ordinary), []);
  for (const mutate of [
    x => (x.askedAt = "2025-06-29T11:03"),
    x => (x.renovation[0].askedAt = "2025-06-29T11:03"),
    x => (x.askedAt = x.renovation[0].askedAt = "2025-06-29T11:03"),
    x => (x.renovation[0].name = "项目启动"),
    x => (x.renovation[0].n = 8),
    x => (x.board.hourGod.name = "青龙"),
    x => (x.endExclusive = "20:55"),
    x => (x.dayInCycle = 10),
    x => x.room.labels.push("入墓"),
  ]) {
    const copy = structuredClone(p);
    mutate(copy);
    A.deepEqual(renovationDirections(copy), []);
  }
  A.equal(renovationDirections(p)[0], p.renovation[0]);
});
