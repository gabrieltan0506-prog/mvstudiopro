import A from "node:assert/strict";
import { consult, studySubjects } from "./read.mjs";
import { relation } from "./chart.mjs";
// W09 ¶5273–5282 只给午时，《实战技术揭秘》纸389补11:14，另核午时两端。
for (const t of ["10:55", "11:14", "12:54"]) {
  const read = subject =>
    consult("2007-02-08T" + t, "study", { subject, present: true });
  const en = read("英语");
  A.equal(en.positions[0].n, 6);
  A.equal(en.data.studyTracks.length, 1);
  const [r] = en.data.studyTracks;
  A.deepEqual([r.n, r.labels, r.marks], [7, ["天英星", "外盘辛"], ["门迫"]]);
  A.match(r.text, /同宫只作一条/);
  A.equal(read("数学").positions[1].n, 3);
  A.equal(read("语文").positions[1].n, 9);
  A.equal(read("体育").positions[1].n, 2);
  A.deepEqual(
    read("政治").data.studyTracks.map(p => p.n),
    [6, 2]
  );
  A.equal(read("经济").positions[1].n, read("地理").positions[1].n);
  A.notEqual(read("经济").action, read("地理").action);
}
const lesson = (time, subject = "数学", studyMode = "subject") =>
  consult(time, "study", { present: true, subject, studyMode });
const math = lesson("2024-05-03T12:55");
A.deepEqual(math.positions[1].marks, []);
A.doesNotMatch(math.title, /有基础/);
A.match(math.detail, /任务同干.*坤二宫甲入墓.*不据生克判为强项/);
A.doesNotMatch(math.detail, /壬入墓/);
// 全伏吟仅参看宫空，不算学生或学科的原宫空。两种原宫真空仍各自保留。
const reference = lesson("2024-05-01T14:55");
const [student, course] = reference.positions;
A.deepEqual([student.n, student.dest, course.n, course.dest], [3, 9, 8, 3]);
A.equal(student.method, "伏吟近转");
A.ok(!student.base.void && !course.base.void && student.cell.void);
A.doesNotMatch(reference.detail, /学科对照见.*空亡/);
A.match(lesson("2024-05-01T04:55").detail, /学科对照见兑七宫空亡/);
A.match(lesson("2024-05-01T20:55").detail, /学科对照见离九宫空亡/);
A.match(lesson("2024-05-02T04:55").detail, /学科对照见.*门迫/);
const exam = lesson("2024-05-01T00:55", "数学", "exam");
A.match(
  exam.detail,
  /艮八宫庚击刑，离九宫辛击刑.*不据生克判为强项.*考试对照见.*空亡、门迫/
);
A.doesNotMatch(exam.detail, /有基础|壬击刑/);
const horse = lesson("2024-05-07T04:55", "体育").data.studyTracks[0];
A.deepEqual(horse.marks, []);
A.match(horse.image, /巽四宫癸击刑/);
A.doesNotMatch(horse.image, /马星击刑|熟悉的题型/);
const politics = lesson("2024-05-05T02:55", "政治").data.studyTracks[0];
A.deepEqual(politics.marks, []);
A.match(politics.image, /离九宫辛击刑/);
const states = new Set();
let count = 0;
for (const method of ["yinpan", "zhirun", "chaibu"])
  for (const month of ["02", "08"])
    for (let day = 1; day <= 24; day++)
      for (const subject of ["英语", "政治", "体育", "经济"]) {
        const time =
          "2024-" + month + "-" + String(day).padStart(2, "0") + "T13:25";
        const r = consult(time, "study", {
          subject,
          method,
          studyMode: "exam",
          present: day % 2 === 0,
          target: day % 3 ? "self" : "daughter",
          clientSex: "female",
          readerSex: "male",
        });
        const { c, positions } = r;
        count++;
        A.match(r.detail, /不能由此换算分数/);
        A.equal(r.data.timing, undefined);
        if (day % 3 === 0)
          A.equal(
            positions.filter(p => p.role === "学习环境（日干）").length,
            1
          );
        if (subject === "经济") {
          A.equal(positions[1].stem, "戊");
          continue;
        }
        const tracks = r.data.studyTracks;
        A.equal(new Set(tracks.map(x => x.n)).size, tracks.length);
        for (const t of tracks) A.equal(t.ties, relation(positions[0].n, t.n));
        const find = label => tracks.find(x => x.labels.includes(label));
        if (subject === "政治") {
          A.equal(find("甲随值符").n, c.chief);
          A.equal(find("丙").n, c.locate("丙"));
          states.add("政治" + tracks.length);
        } else if (subject === "体育") {
          A.equal(tracks.length, 1);
          const horse = find("马星");
          A.equal(horse.base.horse, true);
          A.deepEqual(horse.marks, c.marks(horse.n));
        } else {
          A.equal(find("天英星").base.star, "英");
          for (const g of ["庚", "辛"]) {
            const n = c.locate(g);
            const outside =
              method === "yinpan" &&
              (c.dun === "阴") === [1, 8, 3, 4].includes(n);
            A.equal(find("外盘" + g)?.n, outside ? n : undefined);
          }
          if (method === "yinpan") states.add(c.dun + tracks.length);
        }
      }
for (const state of ["政治1", "政治2", "阴1", "阳1", "阴2", "阳2"])
  A.ok(states.has(state), state);
console.log(count, "组学科、面遥测、代问、三法、同宫及分宫通过", states);

// 原宫不同，空亡转后同看。更换孩子在场条件后仍保留两处原宫。
for (const targetPresent of [false, true]) {
  const r = consult("2027-02-05T17:33", "study", {
    present: true,
    target: "son",
    clientSex: "female",
    targetPresent,
    subject: "数学",
    studyMode: "exam",
  });
  const [child, course] = r.positions;
  A.deepEqual([child.n, course.n], [3, 9]);
  A.match(r.detail, /数学取壬，原在离九宫/);
  A.equal(r.detail.includes("转宫后两者同参震三宫"), !targetPresent);
  A.match(r.ref, /^W09 ¶5218.*W18.*W24/);
  A.doesNotMatch(r.detail, /有基础|与学生同落/);
}

// W18 ¶719、958。按日干看学习环境。原宫相同，不靠两条转宫路径推算考试表现。
for (const [time, target, student, day, n, near, far] of [
  ["2031-01-01T12:00", "daughter", "甲", "辛", 2, 4, 1],
  ["2031-01-03T00:00", "son", "癸", "癸", 3, 9, 8],
]) {
  for (const targetPresent of [true, false]) {
    const get = studyMode =>
      consult(time, "study", {
        present: true,
        clientSex: "male",
        target,
        targetPresent,
        studyMode,
      });
    const r = get("exam");
    const [a, , b] = r.positions;
    A.deepEqual(
      [a.stem, b.stem, a.n, b.n, a.dest, b.dest],
      [student, day, n, n, targetPresent ? near : far, near]
    );
    A.match(r.detail, /考试方面，学生与学习环境原宫相同.*实际作答时间/);
    A.doesNotMatch(r.detail, /准备耗时较多|可利用现有条件|有基础/);
    A.doesNotMatch(get("subject").detail, /考试方面/);
    A.equal(r.data.timing, undefined);
  }
}
