import A from "node:assert/strict";
import { test } from "node:test";
import { chart, manualChart } from "./chart.mjs";
import { openingMonth, openingReview } from "./openingReview.mjs";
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
