import A from "node:assert/strict";
import {
  doorHiddenComparison,
  hiddenComparisons,
  hiddenEditions,
  findNames,
  locatePattern,
} from "./patternView.mjs";
import { chart, ring } from "./chart.mjs";
import { inspectPalace } from "./symbols.mjs";
import { patternReview } from "./patternReview.mjs";
import { normalHidden, outerStems } from "../../shared/bazi/yinHidden.ts";

// W21 ¶1089–1091 与 W09 ¶3052–3070 同一申时。另核 W21 ¶706–708 阴遁。
const a = chart("2006-01-09T15:17");
const b = chart("2006-01-09T16:05");
A.deepEqual(a.pillars, b.pillars);
A.deepEqual(a.cells, b.cells);
for (const [c, n, center, edges, hour, head, selected] of [
  [
    a,
    7,
    "戊",
    "癸 辛 丙 乙 壬 丁戊 庚 己",
    "壬",
    "丙",
    "己 乙 辛 壬 戊 庚 丙 丁",
  ],
  [
    b,
    7,
    "戊",
    "癸 辛 丙 乙 壬 丁戊 庚 己",
    "壬",
    "丙",
    "己 乙 辛 壬 戊 庚 丙 丁",
  ],
  [
    chart("2005-12-05T15:25"),
    6,
    "辛",
    "丙 戊 癸 壬 乙 丁辛 己 庚",
    "己",
    "壬",
    "戊 庚 丙 丁 己 乙 辛 壬",
  ],
]) {
  const before = JSON.stringify(c);
  A.deepEqual([c.chief, c.gate, c.center], [n, n, center]);
  A.ok(!c.patterns.some(x => x.includes("伏吟")));
  const info = inspectPalace(c, n).hidden;
  A.match(info, new RegExp("暗干伏吟.*主判隐干" + head + ".*W26.*旬首入中"));
  A.match(info, /常排隐干庚/);
  A.match(info, new RegExp("时干庚入中.*为" + hour));
  const rows = patternReview(c, n).filter(v => v.name === "暗干伏吟");
  A.deepEqual(
    rows.map(v => v.scope),
    ["全盘"]
  );
  A.equal(ring.map(i => normalHidden(c, i, true)).join(" "), edges);
  A.equal(
    outerStems(c)
      .map(x => x.text)
      .join(" "),
    selected
  );
  A.equal(JSON.stringify(c), before);
}
console.log("同宫非全伏，旬首入中主判，保留时干入中与常排");

// W21 ¶29–30、1399、1021、735，W27 ¶1040。中五寄坤不等同原宫一致。
const [entry] = findNames("暗干伏吟", "extra");
for (const [time, edges, selected] of [
  ["2005-03-10T12:28", "乙 丁 己 庚 丙 戊辛 癸 壬", "己 乙 辛 壬 戊 庚 丙 丁"],
  ["2006-03-04T09:34", "壬 庚 丁 丙 辛 癸乙 己 戊", "戊 丙 庚 辛 乙 己 丁 癸"],
  ["2005-11-18T09:50", "丁 乙 壬 辛 丙 癸庚 戊 己", "丁 乙 壬 辛 丙 癸 戊 己"],
  ["2005-12-25T17:15", "乙 丁 己 庚 丙 戊辛 癸 壬", "己 乙 辛 壬 戊 庚 丙 丁"],
  ["2007-06-18T21:17", "壬 庚 丁 丙 辛 癸乙 己 戊", "己 乙 辛 壬 戊 庚 丙 丁"],
]) {
  const c = chart(time);
  A.deepEqual([c.chief, c.gate], [2, 2]);
  const before = JSON.stringify(c);
  const hit = locatePattern(c, entry);
  A.deepEqual(hit.marks, []);
  A.equal(hit.notes.length, 1);
  A.match(hit.notes[0], /^全盘 · .*坤二.*W26/);
  A.match(inspectPalace(c, 2).hidden, /暗干伏吟.*主判隐干/);
  A.equal(ring.map(i => normalHidden(c, i, true)).join(" "), edges);
  A.equal(
    outerStems(c)
      .map(x => x.text)
      .join(" "),
    selected
  );
  const views = hiddenComparisons(c);
  A.equal(views[0].outer.map(x => x.stem).join(" "), selected);
  A.equal(
    views
      .at(-1)
      .outer.map(x => x.stem)
      .join(" "),
    edges
  );
  A.equal(JSON.stringify(c), before);
}
console.log("五盘同见坤二，寄前分宫与原本同宫均标暗干伏吟");

// 中宫另注暗干，八宫按坎艮震巽离坤兑乾核对。
for (const [c, expected] of [
  [a, ["癸己乙辛壬戊庚丙丁", "庚丙癸戊己丁乙壬辛", "癸辛丙乙壬丁戊庚己"]],
  [
    chart("2005-12-05T15:25"),
    ["癸戊庚丙丁己乙辛壬", "庚丁乙壬辛丙癸戊己", "丙戊癸壬乙丁辛己庚"],
  ],
  [chart("2026-01-01T16:00"), ["庚丙癸戊己丁乙壬辛", "丙癸戊己丁乙庚壬辛"]],
  [chart("2026-01-01T06:00"), []],
  [{ ...a, method: "chaibu" }, []],
  [{ ...a, method: "zhirun" }, []],
  [{ ...a, manual: true }, []],
  [
    { ...a, cells: { ...a.cells, 1: { ...a.cells[1], shiftedOuter: "丁" } } },
    [],
  ],
]) {
  const before = JSON.stringify(c);
  const views = hiddenComparisons(c);
  if (!expected.length) A.deepEqual(locatePattern(c, entry)?.notes ?? [], []);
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

// W14 ¶165、674、701 与 W18 ¶919、1346、1545、1668、2335，按原图坎艮震巽离坤兑乾。
for (const [time, source, expected] of [
  ["2006-06-09T18:20", "W14", "癸 辛 丙 乙 壬 丁 庚 己"],
  ["2006-06-29T18:46", "W14", "壬 丁 庚 己 癸 辛 丙 乙"],
  ["2006-06-05T14:33", "W14", "丁 壬 乙 戊 癸 丙 辛 庚"],
  ["2009-04-07T19:05", "W18", "己壬 丁 癸 戊 丙 庚 辛 乙"],
  ["2011-04-13T09:46", "W18", "癸乙 己 戊 壬 庚 丁 丙 辛"],
  ["2009-04-01T10:13", "W18", "癸 己 辛丁 乙 丙 庚 戊 壬"],
  ["2011-01-30T13:50", "W18", "辛 丙 乙 壬 丁戊 庚 己 癸"],
  ["2009-04-08T10:30", "W18", "癸乙 己 戊 壬 庚 丁 丙 辛"],
]) {
  const c = chart(time),
    before = JSON.stringify(c);
  A.deepEqual(c.patterns, ["门伏吟"]);
  A.notEqual(c.chief, c.gate);
  const alt = doorHiddenComparison(c);
  A.equal(alt.center, c.head);
  const normal = outerStems(c)
    .map(x => x.text)
    .join(" ");
  const other = alt.outer.map(x => x.stem).join(" ");
  A.notEqual(normal, other);
  A.equal(source === "W14" ? other : normal, expected);
  A.deepEqual(hiddenComparisons(c), []);
  A.deepEqual(locatePattern(c, entry).notes, []);
  A.equal(JSON.stringify(c), before);
  for (const bad of [
    { purpose: "birth" },
    { manual: true },
    { method: "chaibu" },
    { method: "zhirun" },
    { cells: { ...c.cells, 1: { ...c.cells[1], shiftedOuter: "壬" } } },
  ])
    A.equal(doorHiddenComparison({ ...c, ...bad }), null);
}
for (const t of [
  "2005-11-27T16:42",
  "2006-07-28T21:41",
  "2006-01-09T15:17",
  "2009-04-17T11:29",
])
  A.equal(doorHiddenComparison(chart(t)), null);
console.log("门伏吟八例两种原图暗干，独立于同宫异文和星门全伏。");

// 两份纸本的中格和坤宫外圈一并对照，不能只按八个主干归入某说。
const [technical, imperial] = hiddenEditions();
for (const [source, center, outer] of [
  [technical, "癸", "戊 庚 丙 丁 己 乙 辛 壬"],
  [imperial, "", "丁 乙 壬 辛 丙 癸庚 戊 己"],
]) {
  A.equal(source.center, center);
  A.equal(source.time, undefined);
  A.equal(source.method, undefined);
  A.equal(
    outerStems(source)
      .map(x => x.text)
      .join(" "),
    outer
  );
  A.deepEqual(hiddenComparisons(source), []);
}
for (const clock of ["09:10", "09:45", "09:50", "10:54"]) {
  const c = chart("2005-11-18T" + clock);
  const [head, hour] = hiddenComparisons(c);
  A.deepEqual([c.center, hour.center, head.center], ["庚", "癸", "庚"]);
  A.equal(hour.outer.map(x => x.stem).join(""), "戊庚丙丁己乙辛壬");
  A.equal(head.outer.map(x => x.stem).join(""), "丁乙壬辛丙癸戊己");
  A.deepEqual([c.cells[2].sky, c.cells[2].ground], ["癸庚", "癸庚"]);
}
for (const clock of ["10:55", "10:56"]) {
  const c = chart("2005-11-18T" + clock);
  A.deepEqual([c.pillars[3], c.dun, c.ju], ["甲午", "阴", 8]);
  A.equal(hiddenComparisons(c).length, 2);
  A.match(hiddenComparisons(c)[0].title, /主判.*W26.*W21.*甲时取旬首/);
}
console.log("两版纸图分列，交时前后不混盘");
