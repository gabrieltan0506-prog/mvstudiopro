import A from "node:assert/strict";
import { test } from "node:test";
import { chart } from "./chart.mjs";
import { consult, read } from "./read.mjs";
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

test("W09 ¶4240–4266 只对照面问原例，离职、找工作、录用结果及年支异文分列", () => {
  const t = "2007-01-08T11:52";
  function check(r, direction = "future") {
    return timingWindows(r.c.time, r.data.timing[0], { ...future, direction });
  }
  const job = read(t, "job");
  const upcoming = check(job);
  const past = check(job, "past");
  A.match(upcoming.variant, /值符甲入墓.*寄干己击刑.*不归日干壬/);
  A.match(upcoming.variant, /往后看.*2007 年未、申月.*去年离职/);
  A.match(past.variant, /2006 年未、申月填坤.*没有确切离职日/);
  A.deepEqual(
    past.fill.map(x => x.pillar),
    ["丙申", "乙未"]
  );
  A.deepEqual(
    upcoming.fill.map(x => x.pillar),
    ["丁未", "戊申"]
  );
  for (const { variant, analysis } of [past, upcoming]) {
    A.match(variant, /3月6日之前.*惊蛰.*未记实际录用结果/);
    A(variant.includes(upcoming.opposite[1].endExclusive.replace("T", " ")));
    A.match(variant, /2008、2009.*丑、寅年.*立春后分别为子、丑.*保留异文/);
    A.doesNotMatch(analysis.join(" "), /录用年份|3月6日之前|坤宫入墓/);
  }
  A.equal(check(read(t + ":00", "job")).variant, upcoming.variant);
  for (const r of [
    read(t, "job", true),
    read(t + ":01", "job"),
    read("2007-01-08T11:53", "job"),
    consult(t, "job", { present: true, target: "mother", clientSex: "female" }),
    consult(t, "job", { present: true, householder: "husband" }),
    ...["junior", "senior", "peer", "solo"].map(relation =>
      consult(t, "job", { present: true, relation })
    ),
  ])
    A.equal(check(r).variant, undefined);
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

test("W09 只剪开本方向的求职和离职段，完整冲填与当事人原宫均不变", () => {
  const t = "2007-01-08T11:52:37";
  for (const options of [
    { present: true },
    { present: false },
    { present: true, householder: "wife" },
    ...["solo", "junior", "senior", "peer"].map(relation => ({
      present: true,
      relation,
    })),
    ...[true, false].map(targetPresent => ({
      present: true,
      target: "son",
      clientSex: "female",
      targetPresent,
      industry: "finance",
    })),
  ]) {
    const { data, positions } = consult(t, "job", options);
    const [p] = data.timing;
    A.equal(data.timing.length, 1);
    A.equal(p.n, positions[0].n);
    for (const direction of ["future", "past"]) {
      const r = timingWindows(t, p, { ...future, direction });
      A.equal(
        r.analysis.some(line => line.includes("合用人物定位")),
        !options.present ||
          Boolean(options.relation || options.householder || options.target)
      );
      const source = direction === "past" ? r.fill : r.opposite;
      A.deepEqual(
        r.jobPeriods.map(m => m.pillar),
        source.map(m => m.pillar)
      );
      for (const [index, m] of r.jobPeriods.entries()) {
        const full = source[index];
        A.equal(
          ms(m.start),
          direction === "past"
            ? ms(full.start)
            : Math.max(ms(t), ms(full.start))
        );
        A.equal(
          ms(m.endExclusive),
          direction === "past"
            ? Math.min(ms(t), ms(full.endExclusive))
            : ms(full.endExclusive)
        );
        A.ok(ms(m.start) < ms(m.endExclusive));
      }
    }
  }
  const first = timingWindows(t, read(t, "job").data.timing[0], future);
  A.equal(first.opposite[0].start, "2007-01-06T01:40:14.362");
  A.equal(first.jobPeriods[0].start, t + ".000");
  const edge = "2099-12-01T08:30";
  const last = timingWindows(edge, read(edge, "job").data.timing[0], future);
  A.match(last.warning, /历法边界/);
  A.deepEqual(last.jobPeriods, []);
  A.equal(
    timingWindows(t, read(t, "rank").data.timing[0], future).jobPeriods,
    undefined
  );
});
