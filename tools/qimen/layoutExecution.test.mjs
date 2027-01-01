import A from "node:assert/strict";
import test from "node:test";
import { layoutExecution, layoutDeadline } from "./layoutExecution.mjs";
import { chart } from "./chart.mjs";
import { currentLayouts } from "./layoutPlan.mjs";

test("开局日起九个阴盘日，晚子换日，截止秒不含", () => {
  for (const [start, end] of [
    ["2027-06-19T14:00", "2027-06-27"],
    ["2027-06-19T22:54:59", "2027-06-27"],
    ["2027-06-19T22:55", "2027-06-28"],
    ["2027-12-31T23:59:59", "2028-01-09"],
    ["2028-02-21T07:00", "2028-02-29"],
    ["2099-12-31T22:55", "2100-01-09"],
  ]) {
    const latest = end + "T22:54:59",
      endExclusive = end + "T22:55";
    A.deepEqual(layoutExecution(start), { day: 1, latest, endExclusive });
    A.equal(layoutExecution(start, latest).day, 9);
    A.throws(() => layoutExecution(start, endExclusive), /超出九天/);
    A.ok(layoutDeadline(start).includes(end + " 22:55 前"));
  }
  const t = "2027-06-19T14:00:01";
  A.equal(layoutExecution(t, "2027-06-19T22:55").day, 2);
  A.throws(() => layoutExecution(t, "2027-06-19T14:00"), /早于/);
  for (const v of [
    "",
    "2027-02-29T00:00",
    "2027-06-19T24:00",
    "2027-06-19T14:02:60",
    "2027-06-19T14:02:00.5",
  ])
    A.throws(() => layoutExecution(t, v), /完整/);
});

test("夏至与冬至过后仍用开局时的自选局", () => {
  for (const [t, end, dun, ju, delta] of [
    ["2027-06-18T12:10", "2027-06-26T22:54:59", "阳", 8, -1],
    ["2026-12-20T10:50", "2026-12-28T22:54:59", "阴", 2, 3],
  ]) {
    const original = chart(t);
    const { ready } = currentLayouts(original, []);
    const selected = ready.find(r => r.c.ju === ju && r.trial.delta === delta);
    A.equal(selected.c.dun, dun);
    A.notEqual(chart(end).dun, dun);
    A.equal(layoutExecution(selected.c.time, end).day, 9);
  }
});
