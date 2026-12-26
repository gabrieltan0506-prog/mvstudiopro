import A from "node:assert/strict";
import { schoolExample, studyStep } from "./studyChoice.mjs";
import { manualChart } from "./chart.mjs";
import { consult } from "./read.mjs";
const { c, step } = schoolExample();
A.deepEqual(step.marks, [
  [3, "考生壬"],
  [4, "天盘乙"],
]);
A.deepEqual([c.chief, c.gate], [9, 4]);
A.deepEqual(
  [4, 9, 2, 3, 7, 8, 1, 6].map(n => {
    const x = c.cells[n];
    return x.sky + x.ground + x.god + x.star + x.door;
  }),
  [
    "乙戊九天冲杜",
    "戊癸值符辅景",
    "癸丙己腾蛇英死",
    "壬乙九地任伤",
    "丙己辛太阴芮惊",
    "丁壬玄武蓬生",
    "庚丁白虎心休",
    "辛庚六合柱开",
  ]
);
const student = { stem: "壬", n: 3 };
for (const bad of [
  manualChart(c.time, 4),
  { ...c, purpose: "birth" },
  { ...c, method: "chaibu" },
  { ...c, method: "zhirun" },
])
  A.equal(studyStep(bad, student), null);
A.equal(studyStep(c, { ...student, n: 7 }), null);
let double = 0,
  same = 0;
for (let i = 0; i < 120; i++) {
  const t = new Date(Date.UTC(2032, 0, 1, 2 * i, 17))
    .toISOString()
    .slice(0, 16);
  for (const target of ["son", "daughter"]) {
    const r = consult(t, "study", {
      target,
      clientSex: "female",
      present: true,
      targetPresent: false,
      studyMode: "exam",
    });
    const child = r.positions[0],
      cell = r.c.cells[child.n];
    const { marks } = studyStep(r.c, child);
    A.deepEqual(
      marks.slice(1),
      [...cell.ground].map(g => [
        Object.values(r.c.cells).find(x => x.sky.includes(g)).n,
        "天盘" + g,
      ])
    );
    if (marks.length === 3) double++;
    if (marks[1][0] === child.n) same++;
  }
}
A.ok(double && same);
console.log({ double, same });
