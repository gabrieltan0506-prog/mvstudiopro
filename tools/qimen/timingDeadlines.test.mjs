import A from "node:assert/strict";
import { test } from "node:test";
import { chart } from "./chart.mjs";
import { consult } from "./read.mjs";
import { rankSchedule, timingWindows } from "./timing.mjs";

const future = { unit: "month", direction: "future", count: 2 };
const ms = t => Date.parse(t + "+08:00");
const has = (row, t) => ms(row.start) <= ms(t) && ms(t) < ms(row.endExclusive);

test("W09 ¶3985–4035 沟通期限、回访与接替者分开。前后两次辰月不可互换", () => {
  // 《移星换斗实战技术揭秘》纸页 280–284。原书只说八月回访时事已成。
  const t = "2007-05-14T09:36";
  const { timing } = consult(t, "rank", { present: true }).data;
  const self = timing.find(p => p.kind === "self");
  const peer = timing.find(p => p.kind === "peer");
  const [current, next] = timingWindows(t, self, future).opposite;
  const [same, last] = timingWindows(t, self, {
    ...future,
    direction: "past",
  }).opposite;
  A.deepEqual(same, current);
  A.deepEqual(
    [last.pillar, current.pillar, next.pillar],
    ["甲辰", "乙巳", "丙辰"]
  );
  A.equal(last.endExclusive, current.start);
  A.ok(has(current, t));
  A.match(next.start, /^2008-04-/);
  // 书中“6 月 6 日前”指沟通。芒种在 6 日早晨，不能把节月切在零点。
  A.ok(has(current, "2007-06-06T00:00"));
  A.equal(current.endExclusive, "2007-06-06T09:27:07.037");
  const table = rankSchedule(t, peer, future);
  const at = instant => table.find(s => has(s, instant));
  A.deepEqual(at(t).roles, [{ point: self, action: "冲动" }]);
  A.deepEqual(
    at(current.endExclusive).roles.map(v => v.point.kind),
    ["post", "boss"]
  );
  const [successor] = timingWindows(t, peer, future).fill;
  A.equal(successor.pillar, "己酉");
  A.match(successor.start, /^2007-09-08T/);
  A.deepEqual(at(successor.start).roles, [{ point: peer, action: "填实" }]);
  A.ok(
    table.every(
      row =>
        row.endExclusive <= "2007-08-01T00:00:00.000" ||
        row.start >= "2007-09-01T00:00:00.000"
    )
  );
});

test("W09 ¶4264 求职的公历期限与交节时刻分列，¶4266 年支异文不代入", () => {
  const t = "2007-01-08T11:52";
  const [p] = consult(t, "job", { present: true }).data.timing;
  const [first, second] = timingWindows(t, p, future).opposite;
  A.equal(first.endExclusive, second.start);
  A.ok(has(second, "2007-03-06T00:00"));
  A.ok(!has(second, "2007-03-06T08:00"));
  A.throws(() => timingWindows(t, p, { ...future, unit: "year" }), /只按节月/);
  A.deepEqual(
    [2008, 2009, 2010].map(y => chart(y + "-05-01T12:00").pillars[0]),
    ["戊子", "己丑", "庚寅"]
  );
});

test("W09 ¶3517–3518 调岗的未申月不按整个公历七、八月，也不归本人职级", () => {
  const t = "2006-03-17T20:45";
  const { timing } = consult(t, "rank", { present: true }).data;
  const [wei, shen] = timingWindows(
    t,
    timing.find(p => p.kind === "post"),
    future
  ).fill;
  A.ok(!has(wei, "2006-07-01T12:00"));
  A.ok(has(wei, "2006-08-01T12:00"));
  A.ok(has(shen, "2006-09-01T12:00"));
  for (const row of [wei, shen]) {
    const slot = rankSchedule(t, timing[0], future).find(
      s => s.start === row.start
    );
    A.deepEqual(
      slot.roles.map(v => v.point.kind),
      ["post", "boss"]
    );
  }
});
