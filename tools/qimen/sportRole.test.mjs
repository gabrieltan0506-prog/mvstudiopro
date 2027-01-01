import A from "node:assert/strict";
import { consult } from "./read.mjs";

// W21 ¶1239–1243 记录的19:17晚于全场战报，保留原盘。
const time = "2005-10-02T19:17";
const ask = (options = {}, key = "sport") =>
  consult(time, key, { present: true, ...options });
const original = ask();
A.deepEqual(
  ask({ sportRole: "participant" }).data.contest,
  original.data.contest
);
A.equal(original.data.contest.a.label, "来问一方");
A.ok(original.positions.some(x => x.role.includes("对手")));
const observer = ask({ sportRole: "spectator" });
A.equal(observer.data.spectator, true);
A.match(observer.action, /提问时间不能当作开赛时间/);
A.doesNotMatch(observer.action, /恢复时间/);
A.equal(observer.data.contest, undefined);
A.equal(observer.data.timing, undefined);
A.equal(observer.roles.mode, "面测");
A.equal(observer.positions.length, 1);
A.equal(observer.positions[0].stem, "己");
A.match(observer.detail, /不把旁观者当作主队.*时干甲看赛场与观众/);
A.match(observer.ref, /W21 ¶1239/);
A.doesNotMatch(observer.detail, /震三宫木克坤二宫土|较近|转折分钟/);
A.equal(ask({ relation: "solo" }).data.contest.solo, true);
for (const options of [
  { relation: "solo" },
  { relation: "junior" },
  { present: false },
  { target: "spouse" },
  { method: "chaibu" },
  { method: "zhirun" },
]) {
  A.throws(() => ask({ ...options, sportRole: "spectator" }), /竞赛来问身份/);
}
for (const value of ["", "unknown", "constructor", null, 1])
  A.throws(() => ask({ sportRole: value }), /竞赛来问身份/);
A.throws(() => ask({ sportRole: "spectator" }, "money"), /竞赛来问身份/);

import { contestStage } from "./calendarReview.mjs";
import { chart, manualChart } from "./chart.mjs";
const clock = chart("2027-01-01T00:00:01");
const start = "2026-12-31T23:00";
A.match(contestStage(clock, start, clock.time), /赛后/);
A.match(contestStage(clock, start, "2027-01-01T00:01"), /赛中/);
A.match(contestStage(clock, clock.time), /终场未核实/);
A.match(contestStage(clock, "2027-01-01T00:00:02"), /赛前提问/);
// 跨年按北京时间。实际赛程只能核到录入时刻，原问时仍可早于开赛。
const now = Date.parse(clock.time + "+08:00");
const earlier = chart("2026-12-31T22:59");
A.match(contestStage(earlier, start, "", now), /赛前提问/);
A.match(contestStage(clock, start, clock.time, now), /赛后/);
A.match(contestStage(clock, start, "", now), /终场未核实/);
A.throws(() => contestStage(clock, start, clock.time, now - 1), /终场尚未/);
A.throws(() => contestStage(earlier, clock.time, "", now - 1), /开赛尚未/);
A.throws(() => contestStage(clock, start, "", NaN), /录入时间/);
A.throws(() => contestStage(clock, start, start));
A.throws(() => contestStage(clock, "2027-02-29T18:00"));
A.throws(() => contestStage(clock, ""));
A.throws(() => contestStage(manualChart(time, 1), start));
A.throws(() => contestStage({ ...clock, purpose: "birth" }, start));

// 开赛、终场可各自只知时分。保留全部可能的整秒，先按录入上界和严格先后收窄。
{
  const minute = "2025-10-16T10:00";
  const q = chart(minute + ":30");
  const at = s => Date.parse(minute + ":" + s + "+08:00");
  const both = { startMinute: true, endMinute: true };
  const phase = (start, end, precision, now = at("59")) =>
    contestStage(q, start, end, now, precision);
  A.match(phase(minute, minute, both), /赛前、赛中、赛后/);
  A.match(phase(minute, minute, both, at("30")), /^终场或赛后/);
  A.match(phase(minute, minute, both, at("31")), /赛中、赛后/);
  A.throws(() => phase(minute, minute, both, at("00")), /终场必须晚于/);
  A.match(phase(minute, minute + ":31", { startMinute: true }), /^赛中/);
  A.match(phase(minute, minute + ":32", { startMinute: true }), /赛前、赛中/);
  A.match(phase(minute + ":30", minute, { endMinute: true }), /^赛中/);
  A.match(phase(minute + ":29", minute, { endMinute: true }), /赛中、赛后/);
  A.throws(
    () => phase(minute + ":59", minute, { endMinute: true }),
    /终场必须晚于/
  );
  A.match(phase(minute, "", { startMinute: true }), /无法确认是否为赛前/);
  A.match(phase(minute, "", { startMinute: true }, at("30")), /不能计作赛前/);
  A.throws(() => phase(minute, "", { startMinute: "false" }), /精度/);
  A.throws(() => phase(minute + ":10", "", { startMinute: true }), /时分/);
  A.match(
    contestStage(clock, "2026-12-31T23:59", "2027-01-01T00:00", now, both),
    /^终场或赛后/
  );
}
