import A from "node:assert/strict";
import { bidCase } from "./bidCases.mjs";
import { caseBoard } from "./reviewBoard.mjs";
import { bidDay } from "./bidDay.mjs";
import { outerStems } from "../../shared/bazi/yinHidden.ts";
import { chart, ring } from "./chart.mjs";
import { normalHidden } from "../../shared/bazi/yinHidden.ts";

// W14 原图按坎艮震巽离坤兑乾核对，主寄干不拆散。第三张右侧双干按原图横读。
for (const [i, pan, outer] of [
  [
    0,
    "壬丙柱伤值符 辛癸心杜腾蛇空 丙戊蓬景太阴空 癸己任死六合 戊丁冲惊白虎 己乙庚辅开玄武马 丁壬英休九地 乙庚辛芮生九天",
    "丁 乙庚 壬 辛 丙 癸 戊 己",
  ],
  [
    1,
    "癸庚辅死腾蛇 己戊英惊太阴空 辛丁壬芮开六合空 乙癸柱休白虎 丙己心生玄武 庚辛丁蓬伤九地马 戊乙任杜九天 壬丙冲景值符",
    "壬 癸 己 辛丁 乙 丙 庚 戊",
  ],
  [
    2,
    "辛丙心惊值符 丙癸蓬开腾蛇马 癸戊任休太阴 戊己冲生六合空 己丁辅伤白虎 丁乙庚英杜玄武 乙庚壬芮景九地 壬辛柱死九天",
    "辛 丙 癸 戊 己 丁 庚乙 壬",
  ],
  [
    4,
    "庚丙心生白虎 丙戊蓬伤六合空 戊癸任杜太阴空 癸壬冲景腾蛇 壬乙辅死值符 乙丁辛英惊九天 丁辛己芮开九地 己庚柱休玄武马",
    "癸 壬 乙 丁辛 己 庚 丙 戊",
  ],
]) {
  const { c, same } = bidCase(i);
  A.equal(same, true);
  A.equal(
    ring
      .map(n => {
        const x = c.cells[n];
        return (
          x.sky +
          x.ground +
          x.star +
          x.door +
          x.god +
          (x.void ? "空" : "") +
          (x.horse ? "马" : "")
        );
      })
      .join(" "),
    pan
  );
  A.equal(ring.map(n => normalHidden(c, n)).join(" "), outer);
}
A.deepEqual(
  bidCase(0).marks.map(v => v[0]),
  [7, 2, 3, 9, 8]
);
A.deepEqual(
  bidCase(1).marks.map(v => v[0]),
  [6, 8, 9, 6]
);
A.deepEqual(
  bidCase(2).marks.map(v => v[0]),
  [8, 7, 8]
);
A.equal(bidCase(2).c.cells[7].pressure, true);
for (const i of [3, 5]) {
  const { c, marks, same } = bidCase(i);
  A.equal(same, false);
  A.equal(c.ju, i === 3 ? 6 : 9);
  A.ok(!c.manual);
  A.deepEqual(marks, []);
}
A.equal(bidCase(5).c.pillars[3], "丙午");
for (const i of [-1, 6, null, "0", 0.2]) A.throws(() => bidCase(i));
const fourth = bidCase(3);
const [original, auto, paper] = fourth.comparison;
A.equal(paper.board.center, "");
A.equal(paper.board.time, undefined);
A.equal(paper.board.method, undefined);
A.equal(paper.board.manual, undefined);
A.deepEqual(paper.marks, original.marks);
A.equal(paper.contact, "冲实");
A.equal(paper.line, original.line);
A.equal(paper.phone, original.phone);
A.equal(
  outerStems(paper.board)
    .map(x => x.text)
    .join(" "),
  "壬丙 戊 乙 辛 己 癸 丁 庚"
);
for (const n of ring)
  A.deepEqual(paper.board.cells[n], {
    ...original.board.cells[n],
    shiftedOuter: paper.board.cells[n].shiftedOuter,
  });
const render = b => caseBoard(b, String, () => "");
A.match(render(paper.board), /data-slot="5"[^>]*><\/div>/);
for (const b of [original.board, fourth.c])
  A.throws(() => render({ ...b, center: "" }), /天地盘天干不明/);
A.throws(() => render({ ...paper.board, center: "?" }), /天地盘天干不明/);
A.equal(auto.board, fourth.c);
A.equal(original.board.time, undefined);
A.equal(original.board.method, undefined);
A.equal(original.board.center, "己");
A.equal(original.board.chief, 6);
A.equal(
  ring
    .map(n => {
      const x = original.board.cells[n];
      return (
        x.sky +
        x.ground +
        x.star +
        x.door +
        x.god +
        (x.void ? "空" : "") +
        (x.horse ? "马" : "") +
        (x.pressure ? "迫" : "")
      );
    })
    .join(" "),
  "戊辛柱杜腾蛇 乙己心景太阴空 辛癸蓬死六合空 己丁任惊白虎迫 癸庚冲开玄武 丁壬丙辅休九地 庚戊英生九天 壬丙乙芮伤值符马"
);
A.equal(
  outerStems(original.board)
    .map(x => x.text)
    .join(""),
  "丁壬乙戊癸丙辛庚"
);
A.deepEqual(
  original.marks.map(v => v[0]),
  [6, 7, 8, 6, 2]
);
A.deepEqual(
  auto.marks.map(v => v[0]),
  [2, 7, 3, 8, 2]
);
A.equal(original.contact, "冲实");
A.equal(auto.contact, "未直接冲填");
A.match(original.line, /远转乾六宫，与我方同宫/);
A.match(auto.line, /远转艮八宫，与我方分宫/);
for (const i of [0, 1, 2, 4, 5]) A.equal(bidCase(i).comparison, undefined);
for (const c of [
  undefined,
  original.board,
  paper.board,
  bidCase(2).c,
  { ...fourth.c, manual: true },
  { ...fourth.c, purpose: "birth" },
  chart(fourth.c.time, "zhirun"),
  chart(fourth.c.time, "chaibu"),
  { ...fourth.c, ju: 7 },
])
  A.equal(bidDay(c), undefined);
const copy = JSON.parse(JSON.stringify(fourth.c));
A.equal(bidDay(copy)[1].contact, "未直接冲填");
copy.cells[3].sky = "辛";
A.equal(bidDay(copy), undefined);
const changed = chart(fourth.c.time);
changed.cells[3].void = false;
A.equal(bidDay(changed), undefined);

// 竞标电话来问，原例与课堂的日月取用相反。远转宫与申日冲填仍据时干原宫。
A.match(original.roles, /W14.*我方壬在乾六宫.*对手庚在兑七宫/);
A.match(original.phone, /W06.*我方庚在兑七宫.*对手壬在乾六宫.*与对手同宫/);
A.match(auto.roles, /W14.*我方壬在坤二宫.*对手庚在兑七宫/);
A.match(auto.phone, /W06.*我方庚在兑七宫.*对手壬在坤二宫.*与双方分宫/);
for (const k of [2, 7]) {
  const missing = chart(fourth.c.time);
  missing.cells[k].sky = "";
  A.equal(bidDay(missing), undefined);
}
console.log(
  "竞标三盘及另案正文共32宫，第四例纸本文稿两图8宫、中格留白、外圈、日月两说、申日冲填、三法隔离与角色缺失拒绝通过"
);
