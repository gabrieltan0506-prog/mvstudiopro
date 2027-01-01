import A from "node:assert/strict";
import { classroomTables, hiddenTables } from "./hiddenTables.mjs";

// W27 第 100–166、1432–1498 段。中格左上是暗干，右下地盘分别为癸、乙。
const tables = hiddenTables();
A.equal(tables.length, 2);
for (const [index, { time, rows, methods }] of tables.entries()) {
  const first = index === 0;
  A.equal(time, first ? "2007-06-13T19:35" : "2007-06-18T19:32");
  A.deepEqual(
    rows.map(r => r.n),
    [4, 9, 2, 3, 5, 7, 8, 1, 6]
  );
  const read = key => rows.map(r => r[key]).join("");
  A.equal(read("ground"), first ? "壬戊庚辛癸丙乙己丁" : "丙辛癸丁乙己庚壬戊");
  A.equal(read("original"), "辛乙己庚壬丁丙戊癸");
  A.equal(read("hour"), read("original"));
  A.equal(read("head"), "壬戊庚辛癸丙乙己丁");
  A.deepEqual(
    methods.map(({ method, c, matches }) => [
      method,
      c.dun + c.ju,
      c.chief,
      c.gate,
      matches,
    ]),
    first
      ? [
          ["yinpan", "阳1", 2, 2, false],
          ["zhirun", "阳9", 4, 4, true],
          ["chaibu", "阳9", 4, 4, true],
        ]
      : [
          ["yinpan", "阳5", 9, 9, false],
          ["zhirun", "阴9", 2, 2, false],
          ["chaibu", "阳6", 1, 1, true],
        ]
  );
}
console.log("W27 两张传统盘九宫原表、时干与旬首异文、三法分源通过");

const classes = classroomTables();
A.equal(classes.length, 2);
for (const [i, { methods, rows }] of classes.entries()) {
  A.deepEqual(
    methods.map(v => v.method),
    ["yinpan", "zhirun", "chaibu"]
  );
  A.deepEqual(
    methods.map(v => v.matches),
    [true, false, false]
  );
  A.deepEqual(
    methods.map(v => v.c.dun + v.c.ju),
    i === 0 ? ["阴6", "阴1", "阴2"] : ["阴5", "阴4", "阴4"]
  );
  A.deepEqual(
    rows.map(v => v.n),
    [4, 9, 2, 3, 5, 7, 8, 1, 6]
  );
  const read = key => rows.map(v => v[key]).join(" ");
  A.equal(
    read("ground"),
    i === 0 ? "庚 丁 壬 辛 己 乙 丙 癸 戊" : "己 癸 辛 庚 戊 丙 丁 壬 乙"
  );
  A.equal(
    read("original"),
    i === 0 ? "癸 戊 丙 丁 壬 庚 己 乙 辛" : "丁 己 乙癸 丙  辛 庚 戊 壬"
  );
  A.equal(
    read("same"),
    i === 0 ? "庚 丁 壬 辛 己 乙 丙 癸 戊" : "丁 己 乙 丙 癸 辛 庚 戊 壬"
  );
  A.equal(rows.filter(v => v.original === v.same).length, i === 0 ? 0 : 7);
}
console.log("W29 原图中壬、W20 与 W29 同例留白及坤外双干，复排另列通过");
