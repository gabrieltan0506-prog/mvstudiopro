import A from "node:assert/strict";
import { bidCase } from "./bidCases.mjs";
import { ring } from "./chart.mjs";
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
console.log("竞标三盘及另案正文共32宫，两个差异不计应期");
