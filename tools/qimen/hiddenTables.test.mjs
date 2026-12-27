import A from "node:assert/strict";
import { hiddenTables } from "./hiddenTables.mjs";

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
