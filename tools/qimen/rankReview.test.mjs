import A from "node:assert/strict";
import test from "node:test";
import { chart, manualChart, ring, branchPalace } from "./chart.mjs";
import { consult } from "./read.mjs";
import { rankSchedule } from "./timing.mjs";
import { rankPalaces, rankTermCase } from "./rankReview.mjs";
import { palaceLabels } from "../../shared/bazi/yinMarks.ts";

test("W14 小暑在未时中途，按实刻换月，课例只核往年", () => {
  const { earlier, asked, jie } = rankTermCase();
  A.match(jie, /2006-07-07 13:51:/);
  A.equal(earlier.c.time, "2006-07-07T13:51");
  A.equal(asked.c.time, "2006-07-07T14:33");
  A.deepEqual(earlier.c.pillars, ["丙戌", "甲午", "丁酉", "丁未"]);
  A.deepEqual(asked.c.pillars, ["丙戌", "乙未", "丁酉", "丁未"]);
  A.deepEqual(chart("2006-07-07T13:52").pillars, asked.c.pillars);
  for (const n of ring) A.deepEqual(earlier.c.cells[n], asked.c.cells[n]);
  for (const row of [earlier, asked]) {
    A.deepEqual(
      row.periods.map(s => s.pillar),
      ["庚辰", "辛巳"]
    );
    A.equal(row.periods[0].endExclusive, row.periods[1].start);
    for (const slot of row.periods) {
      const groups = rankPalaces(row.c, slot);
      A.deepEqual(
        groups.map(g => g.n),
        row === asked ? [6] : [6, 4]
      );
      A.deepEqual(groups[0].limits, ["门迫"]);
      A.equal(groups[0].action, "冲动");
    }
  }
  A.throws(() => rankPalaces(earlier.c, asked.periods[0]));
  A.throws(() => rankPalaces(manualChart(asked.c.time, 1), asked.periods[0]));
});
test("多角色同段按原宫合注，遥测与代问不多取领导", () => {
  let count = 0,
    shared = 0;
  for (const opts of [
    { present: true },
    { present: false },
    { present: true, clientSex: "male", target: "father" },
    { present: true, clientSex: "female", target: "spouse" },
  ]) {
    for (let i = 0; i < 12; i++) {
      const t = new Date(Date.UTC(2027, 0, 1 + i, i * 2, 17))
        .toISOString()
        .slice(0, 16);
      const { c, data } = consult(t, "rank", opts);
      for (const unit of ["year", "month", "day", "hour"]) {
        const slots = rankSchedule(t, data.timing[0], {
          unit,
          direction: i % 2 ? "past" : "future",
          count: 2,
        });
        for (const slot of slots) {
          const groups = rankPalaces(c, slot);
          A.equal(groups.length, new Set(slot.roles.map(r => r.point.n)).size);
          if (opts.target || !opts.present)
            A.ok(
              slot.roles.every(x => !["boss", "peer"].includes(x.point.kind))
            );
          for (const { n, names, limits, action } of groups) {
            A.deepEqual(limits, palaceLabels(n, c.cells[n], c.chief));
            A.equal(
              action === "填实" ? n : 10 - n,
              branchPalace(slot.pillar[1])
            );
            if (names.length > 1) shared++;
            count++;
          }
        }
      }
    }
  }
  A.ok(shared > 0);
  console.log({ count, shared });
});
