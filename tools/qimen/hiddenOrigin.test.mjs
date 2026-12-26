import A from "node:assert/strict";
import { chart, manualChart } from "./chart.mjs";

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
