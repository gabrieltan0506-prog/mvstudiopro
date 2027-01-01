import A from "node:assert/strict";
import test from "node:test";
import { chart, manualChart, ring, branchPalace } from "./chart.mjs";
import { consult, read } from "./read.mjs";
import { rankSchedule } from "./timing.mjs";
import {
  rankOpportunity,
  rankMoveNote,
  rankPalaces,
  rankTermCase,
} from "./rankReview.mjs";
import { palaceLabels } from "../../shared/bazi/yinMarks.ts";

test("W09 岗位的马星、地盘癸和隐壬分层。原问时只在四段节月核书例", () => {
  const t = "2006-03-17T20:45";
  function rows(r, unit = "month", direction = "future") {
    return rankSchedule(r.c.time, r.data.timing[0], {
      unit,
      direction,
      count: 2,
    });
  }
  const r = read(t, "rank");
  A.deepEqual(r.data.postMovement, ["马星", "癸"]);
  const slots = rows(r).filter(s => rankMoveNote(r.c, s));
  A.deepEqual(
    slots.map(s => s.pillar),
    ["壬辰", "癸巳", "乙未", "丙申"]
  );
  A.deepEqual(
    slots.map(s => s.start.slice(0, 16)),
    [
      "2006-04-05T06:15",
      "2006-05-05T23:30",
      "2006-07-07T13:51",
      "2006-08-07T23:40",
    ]
  );
  for (const s of slots) {
    const note = rankMoveNote(r.c, s);
    A.match(note, /原文没有后续任命记录/);
    if (s.roles.length === 1) A.match(note, /乾宫隐干见丁.*巽冲乾.*辰、巳/);
    else A.match(note, /坤空近转巽.*未明说.*地盘是癸乙.*隐干是壬.*未、申/);
  }
  // 五稿两种记时，只对照同一问。亥时的项目案不能借用。
  for (const clock of ["19:46", "19:46:00"]) {
    const other = read("2006-03-17T" + clock, "rank");
    const matches = rows(other).filter(s => rankMoveNote(other.c, s));
    A.deepEqual(
      matches.map(s => s.start),
      slots.map(s => s.start)
    );
    for (const s of matches)
      A.match(rankMoveNote(other.c, s), /W09.*20:45.*W24.*19:46.*同一问/);
    A.equal(rankMoveNote(other.c, slots[2]), "");
  }
  const job = slots[2];
  const again = read(t, "rank");
  for (const s of [
    { ...job, roles: job.roles.slice(0, 1) },
    { ...job, roles: [job.roles[0], rows(again)[3].roles[1]] },
    { ...job, endExclusive: job.endExclusive.slice(0, 16) },
    ...rows(r, "month", "past"),
    ...rows(r, "day"),
    ...rows(r, "hour"),
    ...rows(r, "year"),
  ])
    A.equal(rankMoveNote(r.c, s), "");
  const cells = { ...r.c.cells, 2: { ...r.c.cells[2], horse: false } };
  A.match(rankMoveNote({ ...r.c, cells }, job), /不符，暂不对照/);
  for (const c of [manualChart(t, 6), chart(t, "chaibu"), chart(t, "zhirun")])
    A.equal(rankMoveNote(c, job), "");
  const same = read(t + ":00", "rank");
  A.match(rankMoveNote(same.c, rows(same)[3]), /隐干是壬/);
});

test("同一时刻的自占、辈分面问、上门主事人、遥测及代问同干都不沿用面问书例", () => {
  const t = "2006-03-17T20:45";
  const mother = consult(t, "rank", {
    present: true,
    target: "mother",
    clientSex: "male",
  });
  // 当事人与时干同干，岗位不再单列。
  A.equal(mother.roles.focus.stem, mother.c.pillars[3][0]);
  A.deepEqual(
    mother.data.timing.map(p => p.stem),
    ["丙"]
  );
  const remote = read(t, "rank", true);
  A.equal(remote.positions[1].dest, 1);
  for (const { c, data } of [
    mother,
    remote,
    read(t + ":01", "rank"),
    read("2006-03-17T19:46", "rank", true),
    read("2006-03-17T19:46:01", "rank"),
    read("2006-03-17T19:47", "rank"),
    read("2006-03-17T20:46", "rank"),
    consult(t, "rank", { present: true, householder: "wife" }),
    ...["solo", "junior", "senior", "peer"].map(relation =>
      consult(t, "rank", { present: true, relation })
    ),
  ]) {
    const slots = rankSchedule(c.time, data.timing[0], {
      unit: "month",
      direction: "future",
      count: 2,
    });
    A(slots.some(s => s.pillar === "乙未"));
    A(slots.every(s => !rankMoveNote(c, s)));
  }
});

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

test("W09 乾空近参艮，另翻坎看子年。合表戊子仍只填月干原宫", () => {
  const t = "2007-04-15T15:41";
  const { c, data } = read(t, "rank");
  const [self, post] = data.timing;
  const query = { unit: "year", direction: "future", count: 2 };
  const slots = () => rankSchedule(t, self, query);
  const before = slots();
  for (const unit of ["month", "year"]) {
    A.deepEqual(rankOpportunity(c, self, { ...query, unit }), {
      original: 6,
      near: 8,
      next: 1,
    });
  }
  A.deepEqual(slots(), before);
  A.deepEqual(
    before
      .find(s => s.pillar === "戊子")
      .roles.map(r => [r.point.kind, r.action]),
    [["peer", "填实"]]
  );
  A.deepEqual(
    before.filter(s => s.roles.some(r => r.point === self)).map(s => s.pillar),
    ["丁亥", "壬辰", "癸巳", "戊戌"]
  );
  for (const point of [post, { ...self }, ...data.timing.slice(2)])
    A.equal(rankOpportunity(c, point, query), null);
  for (const opts of [{ direction: "past" }, { unit: "day" }, { unit: "hour" }])
    A.equal(rankOpportunity(c, self, { ...query, ...opts }), null);
  for (const ask of [
    read(t + ":01", "rank"),
    read("2007-04-15T15:42", "rank"),
    consult(t, "rank", { present: false }),
    consult(t, "rank", { present: true, householder: "wife" }),
    consult(t, "rank", { present: true, clientSex: "male", target: "father" }),
  ])
    A.equal(rankOpportunity(ask.c, ask.data.timing[0], query), null);
  for (const change of [
    { chief: 4 },
    { manual: true },
    { method: "chaibu" },
    { purpose: "birth" },
    { cells: { ...c.cells, 6: { ...c.cells[6], void: false } } },
    { cells: { ...c.cells, 1: { ...c.cells[1], sky: "乙" } } },
  ])
    A.equal(rankOpportunity({ ...c, ...change }, self, query), null);
});
