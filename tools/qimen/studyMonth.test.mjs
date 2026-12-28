import { studyStages } from "./studyStages.mjs";
import { consult } from "./read.mjs";
import A from "node:assert/strict";
import { chart, branchPalace } from "./chart.mjs";
import { checkStudyMonth, studyRecord } from "./studyYear.mjs";
import { getSolarTermsOfYear } from "../../shared/bazi/solarTerms.ts";
import { palaceLabels } from "../../shared/bazi/yinMarks.ts";

const c = chart("2008-01-12T15:00");
const snapshot = JSON.stringify(c);
let count = 0;
for (const year of [1901, 2000, 2009, 2027, 2099]) {
  const terms = getSolarTermsOfYear(year).filter(t => t.isJie);
  for (let m = 1; m <= 12; m++) {
    const value = year + "-" + String(m).padStart(2, "0");
    const [a, b] = checkStudyMonth(c, value);
    A.equal(a.start, Date.parse(value + "-01T00:00:00+08:00"));
    A.equal(a.end, Math.ceil(terms[m - 1].utcMs / 1000) * 1000);
    A.equal(a.end, b.start);
    A.equal(b.end, Date.UTC(year, m, 1) - 28800000);
    A.equal(a.pillar !== b.pillar, m === 2);
    const stamp = ms => new Date(ms + 28800000).toISOString().slice(0, 19);
    const day = studyRecord(c, stamp(b.start).slice(0, 10));
    A.equal(day.length, 2);
    A.equal(day[0].end, b.start);
    A.equal(day[1].start, b.start);
    for (const [i, ms] of [b.start - 1000, b.start].entries()) {
      const time = stamp(ms);
      A.deepEqual(studyRecord(c, time), [day[i]]);
      A.deepEqual(
        [day[i].pillar, day[i].month.pillar],
        chart(time).pillars.slice(0, 2),
        time
      );
    }
    for (const part of [a, b]) {
      const time = new Date((part.start + part.end) / 2 + 28800000)
        .toISOString()
        .slice(0, 16);
      A.deepEqual(
        [part.pillar, part.month.pillar],
        chart(time).pillars.slice(0, 2),
        time
      );
      A.equal(part.month.n, branchPalace(part.month.pillar[1]));
      A.deepEqual(
        part.month.marks,
        palaceLabels(part.month.n, c.cells[part.month.n], c.chief)
      );
      count++;
    }
  }
}
for (const v of ["1900-12", "2100-01", "2027-13", "2027-00", "2027-2", null])
  A.throws(() => checkStudyMonth(c, v), /公历/);
for (const changes of [
  { method: "chaibu" },
  { manual: true },
  { purpose: "birth" },
])
  A.throws(() => checkStudyMonth({ ...c, ...changes }, "2027-06"), /原盘/);
for (const v of [
  null,
  "2027-02-29",
  "2027-06-01T24:00",
  "2027-06-01T10:60:00",
  "2027-06-01T10:00Z",
])
  A.throws(() => studyRecord(c, v), /日期/);
A.deepEqual(studyRecord(c, "2027-01-01T00:00"), studyRecord(c, "2027-01-01"));
A.throws(() => studyRecord({ ...c, manual: true }, "2007-01-01"), /原盘/);
A.equal(JSON.stringify(c), snapshot);
console.log(count, "段学业查月，立春换年、交节连续、年柱月柱与原盘限制通过");

// W09 ¶5273、5282 只给了月日和回访月，以下年份为历法边界测试，不回填原案。
for (const target of ["self", "son", "daughter"])
  for (const present of [true, false]) {
    const r = consult("2006-06-09T18:20", "study", {
      target,
      clientSex: "female",
      readerSex: "male",
      present,
      targetPresent: false,
      studyMode: "exam",
    });
    const student = r.positions[0],
      before = JSON.stringify(r.c);
    const check = records => studyStages(r.c, student, records);
    const partial = check({ exam: "2027-06-08", feedback: "2027-08" });
    A.deepEqual(
      partial.map(e => [e.key, e.parts.map(x => x.month.pillar[1])]),
      [
        ["exam", ["午"]],
        ["feedback", ["未", "申"]],
      ]
    );
    const full = check({
      feedback: "2027-08",
      exam: "2027-02-04",
      scores: "2027-06",
      notice: "2027-06-02",
    });
    A.equal(full.length, 4);
    A.deepEqual(
      full[0].parts.map(p => p.pillar),
      ["丙午", "丁未"]
    );
    const split = full[0].parts[1].start;
    const stamp = ms => new Date(ms + 28800000).toISOString().slice(0, 19);
    const exact = check({ exam: stamp(split - 1000), scores: stamp(split) });
    A.deepEqual(
      exact.map(e => [e.start, e.parts[0].pillar]),
      [
        [split - 1000, "丙午"],
        [split, "丁未"],
      ]
    );
    A.throws(
      () => check({ exam: stamp(split), notice: stamp(split - 1000) }),
      /早于考试/
    );
    A.throws(
      () => check({ exam: "2027-06", scores: "2027-05-31" }),
      /早于考试/
    );
    const after = check({
      scores: "2027-02",
      exam: stamp(split),
      feedback: "2027-01",
    });
    A.equal(after[1].parts.length, 1);
    A.equal(after[1].parts[0].pillar, "丁未");
    A.equal(after[1].start, split);
    A.equal(after[2].parts.length, 2);
    const prior = check({
      exam: "2027-02",
      notice: stamp(split - 1000),
      scores: "2027-03",
    });
    A.equal(prior[0].parts.length, 1);
    A.equal(prior[0].parts[0].pillar, "丙午");
    A.equal(prior[0].end, split);
    A.equal(prior.find(e => e.key === "scores").parts.length, 2);
    A.equal(
      check({ exam: "2027-06", notice: "2027-06", scores: "2027-06" }).every(
        e => e.parts.length === 2
      ),
      true
    );
    A.throws(
      () => check({ exam: "2027-06-08T09:00:01", scores: "2027-06-08T09:00" }),
      /早于考试/
    );
    for (const invalid of [
      { exam: "" },
      { notice: "2027-02-29" },
      { bad: "2027-01" },
      { exam: "2027" },
    ])
      A.throws(() => check(invalid));
    for (const pan of [
      { ...r.c, purpose: "birth" },
      { ...r.c, method: "chaibu" },
      { ...r.c, manual: true },
    ]) {
      A.throws(
        () => studyStages(pan, student, { exam: "2027-08" }),
        /问事原盘/
      );
    }
    A.equal(JSON.stringify(r.c), before);
  }
console.log("考试各阶段、回访不补收件、交节两侧、本人及子女面遥测六组通过");

// 同一段北京时间可以是确知零秒，也可以只知道分钟。交节必须按两者分别核对。
{
  const r = consult("2007-02-08T11:14", "study", {
    studyMode: "exam",
    target: "self",
    present: true,
    clientSex: "female",
  });
  const check = records => studyStages(r.c, r.positions[0], records);
  const split = checkStudyMonth(r.c, "2027-02")[1].start;
  const stamp = t => new Date(t + 28800000).toISOString().slice(0, 19);
  const minute = stamp(split).slice(0, 16);
  const from = Date.parse(minute + "+08:00"),
    to = from + 60000;
  A.ok(from < split && split < to);
  const ranges = e => e.parts.map(p => [p.pillar, p.start, p.end]);
  const both = [
    ["丙午", from, split],
    ["丁未", split, to],
  ];
  const [exam, scores, notice, feedback] = check({
    exam: { minute },
    scores: { minute },
    notice: stamp(split - 1000),
    feedback: { minute },
  });
  A.deepEqual(ranges(exam), both.slice(0, 1));
  A.equal(exam.limited, true);
  A.deepEqual(ranges(scores), both);
  A.deepEqual(ranges(feedback), both);
  A.equal(notice.minuteOnly, undefined);
  A.deepEqual(ranges(notice), [["丙午", split - 1000, split]]);
  for (const e of [exam, scores, feedback]) {
    A.equal(e.minuteOnly, true);
    A.equal(e.value, minute);
  }
  const later = check({
    exam: stamp(split),
    scores: { minute },
    notice: { minute },
    feedback: minute,
  });
  for (const e of later.slice(1, 3)) {
    A.deepEqual(ranges(e), both.slice(1));
    A.equal(e.limited, true);
  }
  A.equal(later[3].start, from);
  A.equal(later[3].end, from + 1000);
  A.equal(later[3].minuteOnly, undefined);
  A.deepEqual(ranges(later[0]), [["丁未", split, split + 1000]]);
  A.deepEqual(ranges(later[3]), [["丙午", from, from + 1000]]);
  A.deepEqual(ranges(check({ exam: { minute } })[0]), both);
  A.throws(() => check({ exam: stamp(to), scores: { minute } }), /早于考试/);
  A.throws(
    () => check({ exam: { minute }, notice: stamp(from - 1000) }),
    /早于考试/
  );
  A.equal(
    check({ exam: stamp(to - 1000), notice: { minute } })[1].start,
    to - 1000
  );
  for (const value of [
    "2027-02",
    "2027-02-04",
    stamp(split),
    "2027-02-29T09:00",
    "2027-02-04T24:00",
  ]) {
    A.throws(() => studyRecord(r.c, value, true), /日期/);
    A.throws(() => check({ exam: { minute: value } }), /日期/);
  }
  A.throws(() => check({ exam: { minute, value: minute } }));
  // 立冬按整秒恰好在分钟起点，不把前一分钟的末端算进下一节月。
  for (const [value, branch] of [
    ["1904-11-08T04:04", "戌"],
    ["1904-11-08T04:05", "亥"],
  ]) {
    const parts = studyRecord(r.c, value, true);
    A.deepEqual(
      parts.map(p => p.month.pillar[1]),
      [branch]
    );
    A.equal(parts[0].end - parts[0].start, 60000);
  }
}

// 母女同取乙，原在兑七。只认本次问盘的考生，不凭干和宫相同借用旧问。
{
  const ask = time =>
    consult(time, "study", {
      studyMode: "exam",
      target: "daughter",
      clientSex: "female",
      present: true,
      targetPresent: false,
    });
  const { c, positions, roles } = ask("2007-01-01T16:00");
  const next = ask("2007-01-01T16:00:01");
  const student = positions[0];
  const records = { exam: "2007-06-08" };
  A.deepEqual([student.stem, student.n, student.dest], ["乙", 7, 4]);
  A.equal(student.base, roles.client.base);
  A.equal(studyStages(c, student, records)[0].value, records.exam);
  A.equal(studyStages(next.c, next.positions[0], records).length, 1);
  A.throws(() => studyStages(next.c, student, records), /考生与本次问事原盘/);
}

// 母、女和学习环境可以同干同宫。四栏只接受本次考试的考生位置。
{
  const ask = (studyMode = "exam") =>
    consult("2007-01-01T16:00", "study", {
      studyMode,
      target: "daughter",
      clientSex: "female",
      present: true,
      targetPresent: false,
    });
  const r = ask();
  const records = {
    exam: "2026-04-05T02:39:55",
    scores: { minute: "2026-04-05T02:39" },
    notice: "2026-04",
    feedback: "2026-04-05",
  };
  const check = (q, student = q.positions[0]) =>
    studyStages(q.c, student, records);
  const [child, subject, platform, parent] = r.positions;
  A.equal(child.base, parent.base);
  A.equal(child.stem, parent.stem);
  A.notEqual(child.dest, parent.dest);
  for (const wrong of [
    parent,
    platform,
    subject,
    r.roles.reader,
    ask().positions[0],
  ])
    A.throws(() => check(r, wrong), /原盘/);
  A.throws(() => check(ask("subject")), /原盘/);
  for (const change of [
    q => (q.c.time += ":01"),
    q => (q.roles.focus.present = true),
    q => (q.data.target = "son"),
    q => (q.c.cells[7].shiftedOuter = "庚"),
  ]) {
    const q = ask();
    change(q);
    A.throws(() => check(q), /原盘|原问|重新起局/);
  }
  A.deepEqual(
    check(r).map(e => e.parts.map(p => p.month.pillar[1])),
    [["辰"], ["辰"], ["辰"], ["卯", "辰"]]
  );
}
