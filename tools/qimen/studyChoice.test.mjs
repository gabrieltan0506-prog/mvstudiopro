import A from "node:assert/strict";
import { normalHidden, outerStems } from "../../shared/bazi/yinHidden.ts";
import {
  daughterExample,
  schoolExample,
  schoolPhoneExample,
  studyStep,
} from "./studyChoice.mjs";
import { manualChart } from "./chart.mjs";
import { consult } from "./read.mjs";
const { c, step, edges } = schoolExample();
A.deepEqual([c.center, c.head, c.pillars[3]], ["己", "戊", "癸酉"]);
A.deepEqual(
  edges.map(({ n, text }) => [n, text]),
  [
    [1, "癸"],
    [8, "辛"],
    [3, "丙"],
    [4, "乙"],
    [9, "壬"],
    [2, "丁"],
    [7, "庚"],
    [6, "己"],
  ]
);
A.equal(outerStems(c).find(x => x.n === 3).text, "戊");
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

// W18 ¶1267–1285、1315–1318。主盘按时盘原图八宫逐项核对，原图外圈不回写常排。
const ex = daughterExample();
A.deepEqual(ex.step.marks, [
  [3, "考生戊"],
  [7, "天盘癸"],
  [3, "来问者戊"],
]);
A.deepEqual(
  [4, 9, 2, 3, 7, 8, 1, 6].map(n => {
    const x = ex.c.cells[n];
    return (
      x.sky +
      x.ground +
      x.god +
      x.star +
      x.door +
      (x.void ? "空" : "") +
      (x.horse ? "马" : "") +
      ex.edges.find(e => e.n === n).text
    );
  }),
  [
    "乙丁玄武心开乙",
    "辛庚九地蓬休壬",
    "己壬丙九天任生马丁戊",
    "戊癸白虎柱惊丙",
    "癸戊值符冲伤庚",
    "壬丙己六合芮死空辛",
    "庚辛太阴英景空癸",
    "丁乙腾蛇辅杜己",
  ]
);
A.equal(normalHidden(ex.c, 3, true), "癸");
A.equal(outerStems(ex.c).find(r => r.n === 3).text, "辛");
A.match(ex.step.lines.join(""), /同宫.*地盘癸.*天盘癸到兑七宫.*门迫、戊击刑/);
for (const [present, n, stem] of [
  [true, 3, "戊"],
  [false, 8, "壬"],
]) {
  const r = consult(ex.c.time, "study", {
    target: "daughter",
    clientSex: "female",
    readerSex: "female",
    present,
    studyMode: "exam",
  });
  const result = studyStep(r.c, r.positions[0], r.roles.client);
  A.deepEqual(result.marks, [
    [3, "考生戊"],
    [7, "天盘癸"],
    [n, "来问者" + stem],
  ]);
  A.equal(result.lines.join("").includes("两个身份"), present);
  A.equal(studyStep(r.c, r.positions[0], { ...r.roles.client, n: 6 }), null);
}
console.log("W18 母女同宫、面遥、翻宫、八宫与原图外圈通过");

// 原书335–337，电话问考的同一时刻不能用问事时间代填考期。
const phoneExample = schoolPhoneExample();
A.deepEqual(phoneExample.marks, [
  [7, "考生庚"],
  [1, "日干戊"],
]);
A.equal(phoneExample.paper.time, undefined);
A.equal(phoneExample.paper.center, "");
A.equal(phoneExample.c.center, "丙");
A.equal(
  outerStems(phoneExample.paper)
    .map(v => v.text)
    .join(" "),
  "辛 己 癸 丁 庚 丙壬 戊 乙"
);
A.equal(
  outerStems(phoneExample.c)
    .map(v => v.text)
    .join(" "),
  "己 乙 辛 壬 戊 庚 丙 丁"
);
A.equal(
  [1, 8, 3, 4, 9, 2, 7, 6]
    .map(n => normalHidden(phoneExample.c, n, true))
    .join(" "),
  "辛 己 癸 丁 庚 壬丙 戊 乙"
);
for (const method of ["yinpan", "chaibu", "zhirun"]) {
  for (const [readerSex, stem, n] of [
    ["male", "庚", 7],
    ["female", "辛", 3],
  ]) {
    const r = consult(phoneExample.c.time, "study", {
      method,
      target: "son",
      clientSex: "female",
      readerSex,
      present: false,
      targetPresent: false,
      studyMode: "exam",
    });
    A.equal(r.c.method, method);
    A.deepEqual([r.positions[0].stem, r.positions[0].n], [stem, n]);
    A.equal(r.data.timing, undefined);
    A.deepEqual(
      [4, 9, 2, 3, 7, 8, 1, 6].map(n => {
        const c = r.c.cells[n];
        return c.sky + c.ground + c.star + c.door;
      }),
      [
        "己丁任生",
        "癸庚冲伤",
        "丁壬丙辅杜",
        "辛癸蓬休",
        "庚戊英景",
        "乙己心开",
        "戊辛柱惊",
        "壬丙乙芮死",
      ]
    );
  }
}
