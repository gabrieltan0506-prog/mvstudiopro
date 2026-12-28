import A from "node:assert/strict";
import test from "node:test";
import { consult } from "./read.mjs";
import { rankObservation, rankSourceNote } from "./rankReview.mjs";
import { rankSchedule } from "./timing.mjs";

const now = Date.parse("2010-01-01T12:00:00+08:00");
function sample(time, unit = "month", options = {}, direction = "future") {
  const { c, data } = consult(time, "rank", { present: true, ...options });
  const query = { anchor: data.timing[0], unit, direction, count: 2 };
  const slots = rankSchedule(time, query.anchor, query);
  const byKind = kind => data.timing.find(p => p.kind === kind);
  const check = (slot, kind, day, clock = "") =>
    rankObservation(c, slot, query, byKind(kind), day, clock, now);
  return { c, slots, query, byKind, check };
}

// 日期按原盘交节边界构造，均为测试输入，不是原书回访。
test("坤宫岗位和上级同段，只核本人选择的事项，节月交界不舍去秒位", () => {
  const time = "2006-03-17T20:45";
  const { slots, check, c, query, byKind } = sample(time);
  const wei = slots.find(v => v.pillar === "乙未");
  A.deepEqual(
    wei.roles.map(({ point: p }) => [p.kind, p.n]),
    [
      ["post", 2],
      ["boss", 2],
    ]
  );
  A.equal(wei.start, "2006-07-07T13:51:23.048");
  A.equal(wei.endExclusive, "2006-08-07T23:40:42.073");
  A.match(check(wei, "post", "2006-07-07"), /岗位调整记录仅部分时段/);
  A.match(check(wei, "boss", "2006-07-07", "13:51"), /上级提名记录仅部分时段/);
  A.match(check(wei, "boss", "2006-07-07", "13:51:23"), /与本段不重合/);
  A.match(
    check(wei, "boss", "2006-07-07", "13:51:24"),
    /落在本段.*不代表已获任命/
  );
  A.match(check(wei, "post", "2006-08-07", "23:40:42"), /落在本段/);
  A.match(check(wei, "post", "2006-08-07", "23:40:43"), /与本段不重合/);
  A.throws(() => check(wei, "self", "2006-07-08"), /对应的角色/);
  A.throws(() => check(wei, "post", "2010-01-01", "12:00:01"), /尚未到/);
  for (const invalid of [
    { ...wei, roles: wei.roles.slice(1) },
    { ...wei, current: true },
    { ...wei, endExclusive: wei.endExclusive.slice(0, 16) },
  ])
    A.throws(() => check(invalid, "boss", "2006-07-09"), /对应的角色/);
  const foreign = sample(time);
  for (const bad of [
    foreign.query,
    { ...query, unit: "day" },
    { ...query, direction: "past" },
  ])
    A.throws(
      () => rankObservation(c, wei, bad, byKind("post"), "2006-07-08", "", now),
      /对应的角色/
    );
});

test("接替人按原宫对读，职级当期整段分清问前、同刻、问后及未知先后", () => {
  const { slots, check } = sample("2007-05-14T09:36:30");
  const peer = slots.find(v => v.pillar === "己酉");
  A.match(
    check(peer, "peer", "2007-09-08", "08:29:29"),
    /接替人动向记录落在本段/
  );
  A.throws(() => check(peer, "boss", "2007-09-09"), /对应的角色/);
  A.ok(slots[0].current);
  for (const [clock, expected] of [
    ["09:36:29", /仅作回看/],
    ["09:36:30", /同刻/],
    ["09:36:31", /问时之后/],
    ["09:36", /无法确定先后/],
    ["", /无法确定先后/],
  ])
    A.match(check(slots[0], "self", "2007-05-14", clock), expected);
  const back = sample("2007-05-14T09:36:30", "month", {}, "past");
  A.match(
    back.check(back.slots[0], "self", "2007-05-13"),
    /正式职级变动记录落在本段。早于问时/
  );
});

test("子初换日，时辰和遥测只核对应角色，已填记录不得跨段套用", () => {
  const t = "2007-04-15T15:41";
  const { slots, check } = sample(t, "day");
  const [day] = slots;
  A.match(check(day, "self", "2007-04-15"), /部分时段/);
  A.match(check(day, "self", "2007-04-15", "22:54:59"), /不重合/);
  A.match(check(day, "self", "2007-04-15", "22:55:00"), /落在本段/);
  A.match(check(day, "self", "2007-04-16", "22:55:00"), /不重合/);
  const away = sample(t, "hour", { present: false });
  A.match(away.check(away.slots[0], "post", "2007-04-15", "16:54"), /落在本段/);
  A.match(away.check(away.slots[0], "post", "2007-04-15", "16:55"), /不重合/);
  A.throws(() => away.check(away.slots[0], "boss", "2007-04-15"), /对应的角色/);
});

test("任命和履职只按本段岗位分核，禁止同宫上级代填或新增事项", () => {
  const { c, slots, query, byKind } = sample("2006-03-17T20:45");
  const slot = slots.find(s => s.pillar === "乙未");
  const review = (kind, event, clock) =>
    rankObservation(
      c,
      slot,
      query,
      byKind(kind),
      "2006-08-07",
      clock,
      now,
      event
    );
  A.match(
    review("post", "岗位任命", "23:40:42"),
    /岗位任命记录落在本段.*实际履职另核/
  );
  A.match(
    review("post", "实际履职", "23:40:43"),
    /实际履职记录与本段不重合.*不据此推定职级变动/
  );
  for (const [kind, event] of [
    ["boss", "岗位任命"],
    ["boss", "实际履职"],
    ["post", "上级提名"],
    ["post", "确定升迁"],
  ])
    A.throws(() => review(kind, event, ""), /角色与回访事项/);
});

test("日月同壬，直属主管和当事人分核，不能串用回访或改取兑宫", () => {
  const t = "2007-02-27T09:34";
  const { c, slots, query, byKind } = sample(t);
  const slot = slots.find(s => s.pillar === "壬子");
  A.deepEqual(
    slot.roles.map(({ point: p }) => [p.kind, p.n]),
    [
      ["self", 1],
      ["peer", 1],
    ]
  );
  const hit = (kind, event) =>
    rankObservation(c, slot, query, byKind(kind), "2007-12-20", "", now, event);
  A.match(hit("self", "当事人工作变动"), /落在本段.*不代表正式职级改变/);
  A.match(hit("peer", "直属主管变动"), /落在本段.*不推定有人接替/);
  A.match(hit("peer", "同级人员变动"), /落在本段.*不推定此人参与竞争/);
  A.throws(() => hit("peer", "当事人工作变动"), /角色与回访事项/);
  A.throws(() => hit("self", "直属主管变动"), /角色与回访事项/);
  for (const { point } of slot.roles)
    A.match(rankSourceNote(c, point), /兑宫地盘为癸.*天盘癸在乾宫.*子年填坎/);
  A.equal(rankSourceNote({ ...c, manual: true }, query.anchor), "");
  A.equal(rankSourceNote({ ...c, method: "chaibu" }, query.anchor), "");
  A.equal(rankSourceNote({ ...c, purpose: "birth" }, query.anchor), "");
});

test("原问说明只随本人面问，沟通期限与回访不变成任命日期", () => {
  for (const time of ["2007-02-27T09:34", "2007-05-14T09:36"]) {
    const source = (t, options) => {
      const { c, data } = consult(t, "rank", { present: true, ...options });
      return rankSourceNote(c, data.timing[0]);
    };
    A.match(source(time + ":00"), /书例对照/);
    A.equal(source(time + ":01"), "");
    for (const options of [
      { present: false },
      { relation: "solo" },
      { householder: "wife" },
      { target: "father", clientSex: "male" },
    ])
      A.equal(source(time, options), "");
  }
  const { c, byKind } = sample("2007-05-14T09:36");
  A.match(
    rankSourceNote(c, byKind("peer")),
    /离岗.*接替人动向.*沟通期限.*八月回访.*未说明任命/
  );
});
