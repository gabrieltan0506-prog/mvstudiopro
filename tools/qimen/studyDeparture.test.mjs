import A from "node:assert/strict";
import { test } from "node:test";
import { consult } from "./read.mjs";
import { chart } from "./chart.mjs";
import { findPerson } from "./relatives.mjs";
import { studyDeparture, checkStudyDeparture } from "./studyDeparture.mjs";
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
  const question = ask();
  const { c, roles, positions, data } = question;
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
  const separate = check(roles.client);
  A.deepEqual(separate, data.studyDeparture);
  A.throws(
    () =>
      checkStudyDeparture(
        { ...question, data: { ...data, studyDeparture: separate } },
        "2008-05-23"
      ),
    /本次母亲/
  );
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

test("壬日母问儿子直接取乙，远转乾不能借父问换甲取动身月", () => {
  const time = "2025-06-12T09:08";
  const mother = ask(time);
  const father = ask(time, { clientSex: "male" });
  const [son] = mother.positions;
  A.deepEqual([son.stem, son.n, son.dest], ["乙", 8, 6]);
  A.equal(mother.data.studyDeparture.months, undefined);
  A.equal(father.data.studyDeparture.months, undefined);
  const [other] = father.positions;
  A.deepEqual([other.stem, other.n], ["甲", 6]);
  const mixed = studyDeparture(father.c, other, father.roles.client, {
    kinship: "ordinary",
    clientSex: "female",
    present: true,
    target: "son",
    targetPresent: false,
  });
  A.equal(mixed.months, undefined);
  A.throws(
    () =>
      checkStudyDeparture(
        { ...father, data: { ...father.data, studyDeparture: mixed } },
        "2026-04-05"
      ),
    /本次母亲/
  );
});

test("合成动身记录分开核问日、交节日及确切时刻，不补写书中反馈", () => {
  const originalAsk = ask();
  const record = (day, clock, now) =>
    checkStudyDeparture(originalAsk, "2008-" + day, clock, now);
  A.match(record("04-03"), /之外/);
  A.match(record("04-04"), /部分时段.*丙辰/);
  A.match(record("04-04", "17:45"), /部分时段/);
  A.match(record("04-04", "17:45:53"), /之外/);
  A.match(record("04-04", "17:45:54"), /在 2008 年 丙辰月候选内/);
  A.match(record("05-05"), /均在候选内.*丙辰月.*丁巳月.*待核/);
  A.match(record("05-05", "11:03"), /横跨/);
  A.match(record("05-05", "11:03:31"), /丙辰/);
  A.match(record("05-05", "11:03:32"), /丁巳/);
  A.match(record("06-01"), /丁巳/);
  A.match(record("06-05", "15:11"), /部分时段/);
  A.match(record("06-05", "15:11:52"), /丁巳/);
  A.match(record("06-05", "15:11:53"), /之外/);
  const before = originalAsk.data.studyDeparture.months[1].start - 1;
  A.match(record("05-05", "", before), /在 2008 年 丙辰月候选内/);
  A.match(record("05-05", "", before + 1), /横跨/);
  A.throws(() => record("05-05", "11:03:32", before), /尚未到/);
  for (const [day, time] of [
    ["04-31", ""],
    ["04-04", "17:"],
    ["05-05", "24:00"],
    ["04-04", "11:03:60"],
  ])
    A.throws(() => record(day, time), /日期|时间/);
});

test("动身早于提问、只知问时所在日或分钟、问后未落在辰巳需分开", () => {
  const r = ask(original + ":43");
  const at = Date.parse(r.c.time + "+08:00");
  const check = (clock, now) =>
    checkStudyDeparture(r, "2007-07-02", clock, now);
  for (const clock of ["", "09:08"]) {
    A.match(check(clock, at - 1), /早于本次问时.*范围之外/);
    A.match(check(clock, at), /跨过本次问时.*候选之外/);
    A.match(check(clock), /跨过本次问时.*候选之外/);
  }
  A.match(check("09:08:42"), /早于本次问时/);
  A.equal(check("09:08:43"), "所填动身记录在本次候选之外。");
  A.equal(check("09:09"), check("09:08:43"));
});

test("候选裁到原问时，不借用同盘换人或另一秒的动身记录", () => {
  const at = "1970-06-06T10:52:13";
  const r = ask(at);
  const check = (time, input = r) =>
    checkStudyDeparture(input, "1970-06-06", time);
  A.match(check(""), /部分时段/);
  A.match(check("10:52"), /跨过本次问时.*部分时段.*辛巳/);
  A.match(check("10:52:12"), /早于本次问时.*范围之外/);
  A.match(check("10:52:13"), /辛巳/);
  A.match(check("10:52:14"), /之外/);
  for (const wrong of [
    ask(at, { targetPresent: true }),
    ask(at, { target: "daughter" }),
    ask("1970-06-06T10:52:14"),
    ask(at, { present: false, readerSex: "female", clientSex: undefined }),
  ]) {
    A.throws(() => check("", { ...wrong, data: r.data }), /本次母亲/);
    A.throws(() => check("", { ...r, data: wrong.data }), /本次母亲/);
    A.throws(() => check("", { ...r, roles: wrong.roles }), /本次母亲/);
  }
});

test("动身回验不能沿用换法、改面遥测或调换预测师后的旧候选", () => {
  const at = original + ":43";
  const record = r => checkStudyDeparture(r, "2008-05-23");
  A.match(record(ask(at)), /丁巳月候选内/);
  const remote = ask(at, {
    present: false,
    readerSex: "male",
    clientSex: undefined,
  });
  A.equal(remote.roles.reader.pillar, "日干");
  for (const change of [
    r => (r.method = "chaibu"),
    r => (r.method = "zhirun"),
    r => (r.roles.mode = remote.roles.mode),
    r => (r.roles.reader = remote.roles.reader),
    r => (r.roles.reader.n = r.roles.focus.n),
  ]) {
    const r = ask(at);
    change(r);
    A.throws(() => record(r), /本次母亲/);
  }
});

test("回验不接受原地改盘、改人或改写辰巳候选", () => {
  const record = r => checkStudyDeparture(r, "2008-04-01");
  const initial = ask();
  const result = initial.data.studyDeparture;
  A.throws(() => {
    result.months[0].start = 0;
  }, TypeError);
  A.throws(() => result.months.reverse(), TypeError);
  A.throws(() => {
    result.months = [];
  }, TypeError);
  A.match(record(initial), /候选之外/);

  for (const change of [
    r => (r.c.manual = true),
    r => (r.c.ju = 7),
    r => (r.c.cells[6].shiftedOuter = "庚"),
    r => (r.roles.client.stem = "戊"),
    r => (r.roles.focus.label = "女儿"),
    r => (r.roles.focus.n = 7),
    r => (r.positions[0].present = true),
    r => (r.positions[0].dest = 4),
  ]) {
    const r = ask();
    change(r);
    A.throws(() => record(r), /本次母亲|盘面与原问时间不符/);
  }
  const { c, roles, positions } = ask();
  c.ju = 7;
  A.throws(
    () =>
      studyDeparture(c, positions[0], roles.client, {
        kinship: "ordinary",
        clientSex: "female",
        present: true,
        target: "son",
        targetPresent: false,
      }),
    /盘面与原问时间不符/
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
