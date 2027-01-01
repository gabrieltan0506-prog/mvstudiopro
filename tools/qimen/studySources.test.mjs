import A from "node:assert/strict";
import { consult } from "./read.mjs";
import { studyStages } from "./studyStages.mjs";

// W18 ¶697–719、730–745。儿子取丙，2010 年元月由母亲报出。
// W20 ¶476–505、W28 ¶705–727 同盘另属东方循道课堂。
// 第二例只按问题中的次年六月校历，不移用其他课堂的判断。
for (const [time, target, exam, pillars, ju, who, months, jie] of [
  [
    "2009-04-18T10:01",
    "son",
    "2010-01",
    "己丑戊辰癸巳丁巳",
    7,
    ["丙", 7, "壬丙"],
    ["丙子", "丁丑"],
    "小寒",
  ],
  [
    "2008-01-12T15:00",
    "daughter",
    "2009-06",
    "丁亥癸丑辛亥丙申",
    2,
    ["丁", 1, "丁"],
    ["己巳", "庚午"],
    "芒种",
  ],
]) {
  const { c, data, positions } = consult(time, "study", {
    present: true,
    clientSex: "female",
    target,
    targetPresent: false,
    studyMode: "exam",
  });
  const student = positions[0];
  A.deepEqual([c.pillars.join(""), c.dun, c.ju], [pillars, "阳", ju]);
  A.deepEqual([student.stem, student.n, c.cells[student.n].sky], who);
  A.equal(data.timing, undefined);
  const rows = studyStages(c, student, { exam });
  A.deepEqual(
    rows.map(r => r.key),
    ["exam"]
  );
  const [a, b] = rows[0].parts;
  A.deepEqual([a.pillar, b.pillar], ["己丑", "己丑"]);
  A.deepEqual([a.month.pillar, b.month.pillar], months);
  A.equal(a.end, b.start);
  A.equal(b.month.jie, jie);
  A.equal(a.start, Date.parse(exam + "-01T00:00:00+08:00"));
}
