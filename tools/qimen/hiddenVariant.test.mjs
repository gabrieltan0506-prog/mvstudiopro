import A from "node:assert/strict";
import { hiddenComparisons, findNames, locatePattern } from "./patternView.mjs";
import { chart } from "./chart.mjs";
import { inspectPalace } from "./symbols.mjs";
import { patternReview } from "./patternReview.mjs";
import { outerStems } from "../../shared/bazi/yinHidden.ts";

// W21 ¶1089–1091 与 W09 ¶3052–3070 同一申时。另核 W21 ¶706–708 阴遁。
const a = chart("2006-01-09T15:17");
const b = chart("2006-01-09T16:05");
A.deepEqual(a.pillars, b.pillars);
A.deepEqual(a.cells, b.cells);
for (const [c, n, center, edges, hour, head] of [
  [a, 7, "戊", "癸 辛 丙 乙 壬 丁戊 庚 己", "壬", "丙"],
  [b, 7, "戊", "癸 辛 丙 乙 壬 丁戊 庚 己", "壬", "丙"],
  [chart("2005-12-05T15:25"), 6, "辛", "丙 戊 癸 壬 乙 丁辛 己 庚", "己", "壬"],
]) {
  const before = JSON.stringify(c);
  A.deepEqual([c.chief, c.gate, c.center], [n, n, center]);
  A.ok(!c.patterns.some(x => x.includes("伏吟")));
  const info = inspectPalace(c, n).hidden;
  A.match(
    info,
    new RegExp(
      "常排隐干庚.*时干庚入中.*为" + hour + ".*旬首所遁的癸入中.*为" + head
    )
  );
  const rows = patternReview(c, n).filter(v => v.name === "暗干伏吟");
  A.deepEqual(
    rows.map(v => v.scope),
    ["异文待核"]
  );
  A.equal(
    outerStems(c)
      .map(x => x.text)
      .join(" "),
    edges
  );
  A.equal(JSON.stringify(c), before);
}
console.log("同盘异文与非全伏例通过，原盘和外围隐干不变");

// W21 ¶29–30、1399、1021、735，W27 ¶1040。中五寄坤不等同原宫一致。
const [entry] = findNames("暗干伏吟", "extra");
for (const [time, edges] of [
  ["2005-03-10T12:28", "乙 丁 己 庚 丙 戊辛 癸 壬"],
  ["2006-03-04T09:34", "壬 庚 丁 丙 辛 癸乙 己 戊"],
  [
    "2005-11-18T09:50",
    "戊／丁 庚／乙 丙／壬 丁／辛 己／丙 乙／癸 辛／戊 壬／己",
  ],
  ["2005-12-25T17:15", "乙 丁 己 庚 丙 戊辛 癸 壬"],
  ["2007-06-18T21:17", "己 乙 辛 壬 戊 庚 丙 丁"],
]) {
  const c = chart(time);
  A.deepEqual([c.chief, c.gate], [2, 2]);
  const before = JSON.stringify(c);
  const hit = locatePattern(c, entry);
  A.deepEqual(hit.marks, []);
  A.equal(hit.notes.length, 1);
  A.match(hit.notes[0], /^异文待核 · .*坤二/);
  A.doesNotMatch(inspectPalace(c, 2).hidden, /值使、值符同宫/);
  A.equal(
    outerStems(c)
      .map(x => x.text)
      .join(" "),
    edges
  );
  A.equal(JSON.stringify(c), before);
}
console.log("五盘同见坤二，暗干异文不落宫，外围不变");

// 中宫另注暗干，八宫按坎艮震巽离坤兑乾核对。
for (const [c, expected] of [
  [a, ["庚丙癸戊己丁乙壬辛", "癸己乙辛壬戊庚丙丁"]],
  [chart("2005-12-05T15:25"), ["庚丁乙壬辛丙癸戊己", "癸戊庚丙丁己乙辛壬"]],
  [chart("2026-01-01T16:00"), ["庚丙癸戊己丁乙壬辛"]],
  [chart("2026-01-01T06:00"), []],
  [{ ...a, method: "chaibu" }, []],
  [{ ...a, manual: true }, []],
  [
    { ...a, cells: { ...a.cells, 1: { ...a.cells[1], shiftedOuter: "丁" } } },
    [],
  ],
]) {
  const before = JSON.stringify(c);
  const views = hiddenComparisons(c);
  A.deepEqual(
    views.map(x => x.center + x.outer.map(y => y.stem).join("")),
    expected
  );
  for (const x of views)
    A.deepEqual(
      x.outer.map(y => y.n),
      [1, 8, 3, 4, 9, 2, 7, 6]
    );
  A.equal(JSON.stringify(c), before);
}
console.log("阴阳两遁中宫及外沿、甲时折并、非同宫、自选和试转隔离通过");
