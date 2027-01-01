import A from "node:assert/strict";
import { chart, manualChart } from "./chart.mjs";
import { hiddenFlight } from "./hiddenFlight.mjs";

import { findNames, locatePattern } from "./patternView.mjs";
import { inspectPalace } from "./symbols.mjs";
const [entry] = findNames("暗干伏吟", "extra");
// W21 ¶29、1399、1021、735，W27 ¶1040。二二不添寄宫提示。
for (const [time, origin] of [
  ["2005-03-10T12:28", ""],
  ["2006-03-04T09:34", "寄坤前值符在中五，值使在坤二"],
  ["2005-11-18T09:50", "寄坤前值符在坤二，值使在中五"],
  ["2005-12-25T17:15", "寄坤前值符在中五，值使在中五"],
  ["2007-06-18T21:17", ""],
]) {
  const c = chart(time);
  const expected = origin
    ? origin + (time.startsWith("2005-12") ? "，原本同宫。" : "，寄后才同宫。")
    : "原位均在坤二。";
  A.ok(locatePattern(c, entry).notes[0].includes(expected));
  for (const n of [2, 7]) A.ok(inspectPalace(c, n).hidden.includes(expected));
  A.match(
    locatePattern({ ...c, flags: undefined }, entry).notes[0],
    /寄前原宫待核/
  );
  for (const pan of [c, manualChart(time, c.ju)]) {
    A.deepEqual([pan.chief, pan.gate], [2, 2]);
    A.deepEqual(pan.flags, origin ? ["中五按寄坤处理", origin] : []);
  }
}
console.log("符使寄坤前原宫五例和同局复盘通过");

// W27 数飞核算的预期干序，按一至九宫排列。与上述原图核位分开。
for (const [time, gate, before, after] of [
  ["2005-03-10T12:28", 2, "乙戊己庚辛壬癸丁丙", "癸丁丙乙戊己庚辛壬"],
  ["2006-03-04T09:34", 2, "丙乙戊己庚辛壬癸丁", null],
  ["2005-11-18T09:50", 5, "戊乙丙丁癸壬辛庚己", null],
  ["2005-12-25T17:15", 5, "乙戊己庚辛壬癸丁丙", "乙戊己庚辛壬癸丁丙"],
  ["2007-06-18T21:17", 2, "壬癸丁丙乙戊己庚辛", "己庚辛壬癸丁丙乙戊"],
  ["2005-12-05T15:25", 6, "丙丁癸壬辛庚己戊乙", "丁癸壬辛庚己戊乙丙"],
]) {
  const c = chart(time),
    saved = JSON.stringify(c);
  const v = hiddenFlight(c);
  A.equal(v.gate, gate);
  A.equal(v.rows.map(r => r.before).join(""), before);
  A.equal(v.after?.join("") ?? null, after);
  for (const r of v.rows)
    A.ok(
      inspectPalace(c, r.n).hidden.includes(
        "此宫地盘" +
          r.ground +
          "，初飞" +
          r.before +
          (after ? "，入中后" + after[r.n - 1] : "") +
          "。"
      )
    );
  if (c.gate === 2)
    for (const flags of [undefined, ["中五按寄坤处理"], ["寄坤前缺原宫"]])
      A.equal(hiddenFlight({ ...c, flags }), null);
  for (const pan of [
    manualChart(time, c.ju),
    { ...c, purpose: "birth" },
    { ...c, method: "other" },
    { ...c, cells: { ...c.cells, 1: { ...c.cells[1], shiftedOuter: "己" } } },
  ])
    A.equal(hiddenFlight(pan), null);
  A.equal(JSON.stringify(c), saved);
}

// 从局数独立推回寄前落点，逐时检查两遁、甲时、原位与入中序列。
const seq = "戊己庚辛壬癸丁丙乙";
let hits = 0,
  hosted = 0,
  baseOnly = 0;
for (let i = 0; i < 365 * 12; i++) {
  const time = new Date(Date.UTC(2026, 0, 1, 2 * i)).toISOString().slice(0, 16);
  const c = chart(time),
    v = hiddenFlight(c);
  const hour = c.pillars[3][0],
    first = hour === "甲" ? c.head : hour;
  const pos = (start, delta) =>
    ((start - 1 + (c.dun === "阳" ? 1 : -1) * delta + 18) % 9) + 1;
  const chief = pos(c.ju, seq.indexOf(first));
  const base = pos(c.ju, seq.indexOf(c.head));
  const gate = pos(base, "甲乙丙丁戊己庚辛壬癸".indexOf(hour));
  if (chief !== gate && !([2, 5].includes(chief) && [2, 5].includes(gate))) {
    A.equal(v, null, time);
    continue;
  }
  if (chief === 2 && gate === 2 && base === 5) {
    A.ok(c.flags.includes("寄坤前值符在坤二，值使在坤二"));
    A.equal(hiddenFlight({ ...c, flags: ["中五按寄坤处理"] }), null);
    A.deepEqual(manualChart(time, c.ju).flags, c.flags);
    baseOnly++;
  }
  A.equal(v.gate, gate, time);
  A.equal(v.matched, chief === gate, time);
  if (v.matched) hits++;
  else {
    hosted++;
    A.equal(v.after, null);
  }
  for (let j = 0; j < 9; j++) {
    const stem = seq[(seq.indexOf(first) + j) % 9];
    A.equal(v.rows[pos(gate, j) - 1].before, stem, time);
    if (v.matched) A.equal(v.after[pos(5, j) - 1], stem, time);
  }
}
A.deepEqual([hits, hosted, baseOnly], [1022, 87, 5]);
console.log("4380盘", { hits, hosted, baseOnly });
