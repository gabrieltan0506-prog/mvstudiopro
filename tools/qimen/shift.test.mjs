import A from "node:assert/strict";
import { chart, ring, relation } from "./chart.mjs";
import { shiftReview } from "./shift.mjs";
import { outerStems } from "../../shared/bazi/yinHidden.ts";

import { buildBaziChart } from "../../shared/bazi/chart.ts";
import { getBirthQimenYears } from "../../shared/bazi/qimenYears.ts";

const yes = { onSite: true, favorable: true };
const check = (time, focus = "hour") =>
  shiftReview(chart(time), { ...yes, focus });
const ding = "2027-01-28T14:00";
const c = chart(ding);
A.throws(() => shiftReview(c, { favorable: true }), /场所/);
A.throws(() => shiftReview(c, { ...yes, onSite: "true" }), /场所/);
A.throws(() => shiftReview(c, { ...yes, focus: "month" }), /用神/);
for (const method of ["chaibu", "zhirun"])
  A.throws(() => shiftReview(chart(ding, method), yes), /阴盘/);
for (const favorable of [false, undefined, 1]) {
  const v = shiftReview(c, { onSite: true, favorable });
  A.match(v.reason, /核实/);
  A.deepEqual(v.trials, []);
  A.equal(v.unmoved, null);
}
for (const [t, why] of [
  ["2026-01-01T00:00", /原局/],
  ["2026-01-01T02:00", /休、生、开/],
  ["2026-01-01T04:00", /腾蛇/],
  ["2026-01-15T12:00", /庚/],
  ["2026-01-02T02:00", /无须/],
]) {
  const r = check(t);
  A.match(r.reason, why);
  A.deepEqual(r.choices, []);
  A.equal(r.unmoved, null);
}
// 仅在七向均未通过时核原位，复原日时、值符、天地寄干及本宫暗干。
const origin = chart("2027-01-14T12:05:19");
const none = shiftReview(origin, yes);
A.equal(none.trials.length, 7);
A.equal(none.choices.length, 0);
A.equal(none.unmoved.delta, 0);
A.deepEqual(none.unmoved.affected, [6, 8]);
A.equal(none.unmoved.chief, origin.chief);
for (const { n, text } of outerStems(origin)) {
  const cell = none.unmoved.cells[n];
  A.equal(cell.from, n);
  A.equal(cell.shiftedOuter, text);
  for (const k of [
    "sky",
    "ground",
    "void",
    "horse",
    "door",
    "star",
    "god",
    "labels",
    "blocks",
  ])
    A.deepEqual(cell[k], none.original.cells[n][k]);
}
// 丁未日丁未时，震三休门丁加戊。只查一宫，不要求土生土等不可能的自生。
const before = JSON.stringify(c);
const one = shiftReview(c, yes);
A.equal(one.unmoved, null);
A.deepEqual(one.original.pillars.slice(2), ["丁未", "丁未"]);
A.deepEqual(one.involved, [3]);
A.deepEqual(one.original.cells[3].harms, ["空亡", "击刑"]);
A.deepEqual(one.original.cells[3].labels, ["空亡", "戊击刑"]);
A.deepEqual(
  one.choices.map(v => v.affected),
  [[6], [7]]
);
A.deepEqual(one.trials.find(v => v.delta === -1).cells[8].labels, [
  "空亡",
  "丁入墓",
]);
A.equal(JSON.stringify(c), before);
A.deepEqual(check(ding, "day").choices, one.choices);
// 戊日丁时因寄干同落震三，不靠比较两个字判断宫数。
const joined = check("2026-02-13T10:00");
A.deepEqual(joined.involved, [3]);
A.deepEqual(joined.original.cells[3].labels, ["门迫", "戊击刑"]);
A.deepEqual(
  joined.choices.map(v => v.affected),
  [[7]]
);
// 十个门方的正例覆盖全部允许方位，保留真实寄干同宫及生门多选。
const accepted = new Set();
for (const [t, door, targets] of [
  [ding, "休", [6, 7]],
  ["2026-02-13T10:00", "开", [7]],
  ["2026-05-01T18:00", "开", [1, 8]],
  ["2026-07-11T16:00", "景", [3]],
  ["2026-08-11T14:00", "景", [4]],
  ["2026-10-02T10:00", "生", [7, 9]],
  ["2026-10-24T00:00", "生", [6, 7]],
]) {
  const v = check(t);
  A.equal(v.involved.length, 1);
  A.equal(v.original.cells[v.n].door, door);
  A.deepEqual(v.choices.map(x => x.hour).sort(), targets);
  for (const x of v.choices) accepted.add(door + x.hour);
}
A.equal(accepted.size, 10);
A.equal(
  shiftReview(chart("2026-08-11T14:00"), { onSite: true }).choices.length,
  0
);
// 双宫事生人而休门到震，仍在表外。
const limited = check("2026-02-09T16:00");
const rejected = limited.trials.find(v => v.delta === 3);
A.ok(
  rejected.clear &&
    rejected.supports &&
    !rejected.repeated &&
    !rejected.inRange &&
    !rejected.pass
);
A.deepEqual(
  limited.choices.map(v => v.hour),
  [7]
);
// 原宫受阻不等于可以转宫，勾选过格局也不能让主干、寄干冲突过关。
for (const [t, focus, why] of [
  ["2026-02-14T10:00", "hour", /己加乙/],
  ["2026-02-09T22:00", "day", /己加乙/],
  ["2026-12-28T20:00", "hour", /己加乙/],
  ["2026-06-08T08:00", "day", /悖格/],
  ["2026-01-20T04:00", "day", /悖格/],
  ["2026-06-29T04:00", "day", /悖格/],
  ["2027-01-05T22:46", "day", /己加乙.*悖格/],
]) {
  const r = check(t, focus);
  A.match(r.reason, why);
  A.equal(r.awaitingReview, false);
  A.deepEqual(r.trials, []);
  A.deepEqual(r.choices, []);
}
// 转后条件另查地盘。原盘在艮八的地盘乙随转到坤二入墓，事生人也不取。
const moved = check("2026-06-07T22:00", "day").trials.find(t => t.day === 7);
A.equal(moved.hour, 2);
A.equal(moved.cells[2].ground, "乙");
A.deepEqual(moved.cells[2].labels, ["乙入墓"]);
A.ok(moved.supports && moved.inRange && !moved.clear && !moved.pass);
const twin = check("2026-07-31T00:00");
A.equal(twin.involved.length, 2);
A.deepEqual(
  twin.choices.map(v => [v.delta, v.day, v.hour]),
  [[-1, 1, 6]]
);
const no = check("2026-01-06T22:00").trials.find(t => t.delta === 3);
A.equal(no.supports, true);
A.deepEqual(no.cells[no.day].harms, ["空亡"]);
A.deepEqual(no.cells[no.hour].labels, []);
A.equal(no.pass, false);
const peer = check("2026-01-04T20:00", "day").trials.find(x => x.delta === -2);
A.equal(relation(peer.day, peer.hour), "比和");
A.ok(peer.clear && !peer.pass && !peer.repeated);
const empty = check("2026-01-03T04:00", "day");
A.equal(empty.trials.length, 7);
A.deepEqual(empty.choices, []);
const doors = "休生伤杜景死惊开",
  stars = "蓬任冲辅英芮柱心";
let count = 0;
const seen = new Set();
for (const [t, focus] of [
  [ding],
  ["2026-02-13T10:00"],
  ["2026-07-31T00:00"],
  ["2026-01-04T20:00", "day"],
  ["2026-02-09T16:00"],
  ["2026-01-06T22:00"],
  ["2026-05-01T18:00"],
  ["2026-01-03T04:00", "day"],
]) {
  const r = check(t, focus),
    o = r.original;
  A.equal(r.trials.length, 7);
  A.equal(new Set(r.trials.map(v => v.hour)).size, 7);
  for (const v of r.trials) {
    let repeated = false;
    for (const [i, n] of ring.entries()) {
      const d = ring[(i + v.delta + 8) % 8],
        x = v.cells[d],
        u = o.cells[n];
      for (const k of ["sky", "ground", "star", "door", "god"])
        A.equal(x[k], u[k]);
      for (const k of ["name", "phase", "direction", "void", "horse"])
        A.equal(x[k], o.cells[d][k]);
      A.deepEqual(x.blocks, u.blocks);
      A.equal(x.pressure, relation(ring[doors.indexOf(u.door)], d) === "我克");
      if (n === o.chief) A.equal(v.chief, d);
      if (n === o.gate) A.equal(v.gate, d);
      if (n === 2) A.equal(v.host, d);
      if (n === o.day) A.equal(v.day, d);
      if (n === o.hour) A.equal(v.hour, d);
      if (
        [d, 10 - d].includes(ring[doors.indexOf(x.door)]) ||
        [d, 10 - d].includes(ring[stars.indexOf(x.star)])
      )
        repeated = true;
      for (const m of x.harms) seen.add(m);
      count++;
    }
    A.equal(v.repeated, repeated);
    const good = v.day === v.hour || relation(v.hour, v.day) === "我生";
    A.equal(v.supports, good);
    const target = v[r.focus];
    const allowed = [
      "休7",
      "休6",
      "生9",
      "生7",
      "生6",
      "开1",
      "开7",
      "开8",
      "景3",
      "景4",
    ].includes(v.cells[target].door + target);
    A.equal(v.inRange, allowed);
    A.equal(
      v.pass,
      allowed &&
        !repeated &&
        good &&
        [v.day, v.hour].every(n => !v.cells[n].harms.length)
    );
  }
}
A.deepEqual(seen, new Set(["击刑", "入墓", "空亡", "门迫"]));
console.log(
  "现场试转通过，8 盘 56 次 " +
    count +
    " 宫。丁日丁时、寄干同宫、事生人、联转、空缺与隔离均核对。"
);

// 同一时刻，生时盘不能代替问事盘。即使两项现场确认都勾选也不得放行。
{
  const b = buildBaziChart({
    year: 1966,
    month: 10,
    day: 18,
    hour: 22,
    minute: 55,
    gender: "female",
    trueSolarTime: false,
    timezoneOffsetMinutes: 480,
    splitZiHour: true,
    autoChinaDst: false,
  });
  const { pan } = getBirthQimenYears(b, { year: 2026 });
  const current = chart("1966-10-18T22:55");
  A.deepEqual(current.pillars, pan.pillars);
  A.ok(shiftReview(current, yes).choices.length);
  A.throws(() => shiftReview(pan, yes), /不能直接用生时盘/);
}
