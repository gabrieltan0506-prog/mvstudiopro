import A from "node:assert/strict";
import { pressureNotes } from "./pressureReview.mjs";
import { ring } from "./chart.mjs";
const expected = {
  休: [9],
  生: [1],
  伤: [2, 8],
  杜: [2, 8],
  景: [6, 7],
  死: [1],
  惊: [3, 4],
  开: [3, 4],
};
for (const n of ring)
  for (const [door, locations] of Object.entries(expected)) {
    const c = { n, door, sky: "壬丙", ground: "辛", pressure: true };
    const text = pressureNotes(c).join("");
    A.equal(!!text, locations.includes(n));
    A.equal(text.includes("摘掉"), n === 6 && door === "景");
    A.equal(text.includes("门窗关不严"), !!text && n === 1);
    A.ok(!text.includes("undefined"));
    A.deepEqual(pressureNotes({ ...c, pressure: false }), []);
  }
const c = { n: 1, door: "生", pressure: true, sky: "辛", ground: "壬丙" };
A.equal(pressureNotes(c).length, 1);
A.match(
  pressureNotes({ ...c, sky: "壬丙", ground: "辛" }).join(""),
  /主干壬加辛.*寄干丙加辛/
);
console.log("八门八方、坎宫主寄次序、乾景个案隔离通过");
