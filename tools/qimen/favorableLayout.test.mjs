import A from "node:assert/strict";
import { pairSpan } from "./layoutPlan.mjs";
import { favorableNames, layoutHits } from "./favorableLayout.mjs";
import { manualChart } from "./chart.mjs";
import { turnLabel, pairedTrials } from "./shift.mjs";
const examples = pairSpan("2026-12-28T12:55", 36, [3, 4, 6, 7]);
const get = time =>
  examples
    .find(e => e.time === time)
    .favorable.filter(h => ["无四害待审", "四害待解"].includes(h.state));
A.deepEqual(get("2026-12-28T12:55"), []);
A.deepEqual(
  get("2026-12-29T12:55").map(h => [
    h.ju,
    h.delta,
    h.roles.length,
    h.roles[0].patterns,
  ]),
  [
    [3, -3, 1, ["青龙转光"]],
    [3, 4, 1, ["青龙转光"]],
  ]
);
A.deepEqual(
  get("2026-12-30T10:55").map(h => [h.ju, h.delta, h.state, h.roles[0].harms]),
  [
    [8, 0, "四害待解", ["丙入墓"]],
    [8, -1, "无四害待审", []],
  ]
);
const observed = new Set();
for (let i = 0; i < 60; i++) {
  const time = new Date(Date.UTC(2026, 11, 28, 12 + 2 * i, 55))
    .toISOString()
    .slice(0, 16);
  for (let ju = 1; ju <= 9; ju++)
    for (const { board: b } of pairedTrials(manualChart(time, ju))) {
      for (const cell of Object.values(b.cells)) {
        const n = cell.n,
          top = cell.sky[0],
          bottom = cell.ground[0];
        const expected = [];
        if (["休", "生", "开"].includes(cell.door)) {
          const name = {
            戊丙: "青龙回首",
            丙戊: "飞鸟跌穴",
            戊丁: "青龙耀明",
            丁戊: "青龙转光",
          }[top + bottom];
          if (name) expected.push(name);
          if (["乙3", "丙4", "丁9"].includes(top + n))
            expected.push("奇游禄位");
          if (
            b.gate === n &&
            bottom === "丁" &&
            ["庚午", "己卯", "戊子", "丁酉", "丙午", "乙卯"].includes(
              b.pillars[3]
            )
          )
            expected.push("玉女守门");
        }
        const actual = favorableNames(b, n);
        A.deepEqual(actual, expected);
        actual.forEach(x => observed.add(x));
      }
    }
}
A.equal(observed.size, 6);
console.log("60时辰、九局八向、34560宫六格与吉门逐宫核对通过");

for (const v of pairedTrials(manualChart("2026-12-30T10:55", 8))) {
  if (v.delta !== 0) continue;
  const x = v.board.cells[v.board.day];
  x.sky = "癸";
  x.ground = "丁";
  v.board.gate = x.n;
  v.board.pillars = [...v.board.pillars.slice(0, 3), "庚午"];
  const [hit] = layoutHits([{ c: { ju: 8 }, trials: [v] }]);
  A.deepEqual(hit.roles[0].patterns, ["玉女守门"]);
  A.equal(hit.state, "另有限制");
  A.equal(hit.roles[0].control, "螣蛇夭矫");
}

for (let i = 1; i <= 7; i++) A.equal(turnLabel(i - 8), turnLabel(i));
A.equal(turnLabel(-1), "顺转7宫");
