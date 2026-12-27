import A from "node:assert/strict";
import { test } from "node:test";
import { consult } from "./read.mjs";
import { chart } from "./chart.mjs";
import { findPerson } from "./relatives.mjs";
import { studyDeparture } from "./studyDeparture.mjs";
import { findSurroundingJie } from "../../shared/bazi/solarTerms.ts";

const original = "2007-07-02T09:08";
const ask = (at = original, extra = {}) =>
  consult(at, "study", {
    studyMode: "abroad",
    target: "son",
    clientSex: "female",
    present: true,
    targetPresent: false,
    ...extra,
  });

test("母问子留学，动身看乾宫，不能把时乙的兑宫当成学生原宫", () => {
  const { c, data, positions } = ask();
  A.deepEqual(c.pillars, ["丁亥", "丙午", "丁酉", "乙巳"]);
  A.deepEqual(
    [c.dun, c.ju, c.chief, c.gate, c.locate("乙")],
    ["阴", 5, 6, 9, 7]
  );
  A.deepEqual(
    [4, 9, 2, 3, 7, 8, 1, 6].map(n => {
      const x = c.cells[n];
      return x.sky + x.ground + x.star + x.door;
    }),
    "癸己英开 辛戊癸芮休 丙辛戊柱生 己庚辅惊 乙丙心伤 庚丁冲死 丁壬任景 壬乙蓬杜".split(
      " "
    )
  );
  A.deepEqual(
    positions.map(x => [x.stem, x.n, x.dest, x.base.horse]),
    [
      ["甲", 6, 6, true],
      ["丁", 1, 1, false],
    ]
  );
  A.equal(data.studyYears, undefined);
  A.equal(data.timing, undefined);
  const { months, origin } = data.studyDeparture;
  A.deepEqual([months[0].year, origin], [2008, 6]);
  A.deepEqual(
    months.map(m => [m.pillar, m.n, m.startJie, m.endJie]),
    [
      ["丙辰", 4, "清明", "立夏"],
      ["丁巳", 4, "立夏", "芒种"],
    ]
  );
  A.deepEqual(
    [months[0].start, months[0].endExclusive, months[1].endExclusive],
    [
      Date.parse("2008-04-04T17:45:53.802+08:00"),
      Date.parse("2008-05-05T11:03:31.106+08:00"),
      Date.parse("2008-06-05T15:11:52.942+08:00"),
    ]
  );
  A.equal(months[0].endExclusive, months[1].start);
  for (const m of months) {
    A.equal(findSurroundingJie(m.start - 1).next.utcMs, m.start);
    A.equal(findSurroundingJie(m.start).prev.utcMs, m.start);
    A.equal(findSurroundingJie(m.endExclusive - 1).next.utcMs, m.endExclusive);
    A.equal(findSurroundingJie(m.endExclusive).prev.utcMs, m.endExclusive);
  }
  // 巳月范围不裁到六月初，亦不把整段冒充书载的实际动身日期。
  A.ok(months[1].endExclusive > Date.parse("2008-06-01T00:00:00+08:00"));
  A.equal(chart("2008-06-01T00:00").pillars[1], "丁巳");
});

test("出发、考期、问者、排法分开，另一版本问时不补写回报", () => {
  for (const options of [
    { clientSex: "male" },
    { target: "daughter" },
    { target: "self" },
    { targetPresent: true },
    { present: false, readerSex: "female", clientSex: undefined },
    { method: "chaibu" },
    { method: "zhirun" },
  ]) {
    const { data } = ask(original, options);
    A.equal(data.studyDeparture.months, undefined);
    A.ok(data.studyDeparture.reason);
  }
  for (const at of ["2026-02-08T05:08", "2026-11-01T01:08"])
    A.equal(ask(at).data.studyDeparture.months, undefined);
  for (const studyMode of ["subject", "exam"])
    A.equal(ask(original, { studyMode }).data.studyDeparture, undefined);
});

test("留学动身核本盘母亲的日干原宫与儿子的在场情况", () => {
  const { c, roles, positions, data } = ask();
  const options = {
    kinship: "ordinary",
    clientSex: "female",
    present: true,
    target: "son",
    targetPresent: false,
  };
  const check = (client, child = positions[0]) =>
    studyDeparture(c, child, client, options);
  const mother = pan => findPerson(pan, { ...options, target: "self" });
  A.deepEqual(check(mother(c)), data.studyDeparture);
  A.deepEqual(check(roles.client), data.studyDeparture);
  const next = ask(original + ":01");
  for (const other of [
    mother(ask("2026-05-13T09:08").c), // 同为丁，原宫不同。
    mother(ask("2026-04-11T17:08").c), // 日时同乙，仅该盘可用。
    findPerson(c, { present: false, target: "reader" }),
    next.roles.client,
  ])
    A.match(check(other).reason, /母亲.*原宫/);
  A.equal(check(roles.client, next.positions[0]).months, undefined);
  A.equal(
    check(roles.client, { ...positions[0], present: true }).months,
    undefined
  );
});

test("同类新盘从问时起取辰巳，当前月只列余段，不一律取次年", () => {
  A.deepEqual(
    ask("2007-07-02T09:19").data.studyDeparture,
    ask().data.studyDeparture
  );
  for (const [at, years, branches, current] of [
    ["2026-09-30T09:08", [2027, 2027], "辰巳", false],
    ["2028-01-13T09:08", [2028, 2028], "辰巳", false],
    ["2026-04-11T17:08", [2026, 2026], "辰巳", true],
    ["2026-05-13T09:08", [2026, 2027], "巳辰", true],
  ]) {
    const { months } = ask(at).data.studyDeparture;
    A.deepEqual(
      months.map(m => m.year),
      years
    );
    A.equal(months.map(m => m.pillar[1]).join(""), branches);
    A.equal(months[0].current, current);
    A.equal(months[1].current, false);
    A.ok(months[0].endExclusive <= months[1].start);
    const start = Date.parse(at + "+08:00");
    A.equal(months[0].start === start, current);
    for (const m of months)
      A.ok(m.n === 4 && start <= m.start && m.start < m.endExclusive);
  }
});
