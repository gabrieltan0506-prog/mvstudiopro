import A from "node:assert/strict";
import { chart } from "./chart.mjs";
import { voidPlan, independent } from "./voidPractice.mjs";
const c = chart("2007-10-05T12:00");
const plan = voidPlan(c, 3);
A.equal(plan.hidden, "戊");
A.deepEqual(plan.blocks, []);
const clues = plan.features.filter(f => f.practice);
A.deepEqual(
  clues.map(f => f.name),
  ["莲蓬造型", "香菇等菌类"]
);
A.equal(independent(clues), false);
A.equal(
  independent([
    ...clues,
    plan.features.find(f => f.symbol === "丁" && f.name === "灯"),
  ]),
  true
);
A.equal(
  independent([
    { symbol: "丁", name: "灯" },
    { symbol: "丙", name: "灯" },
  ]),
  false
);
A.equal(voidPlan(c, 8), null);
A.equal(voidPlan({ ...c, manual: true }, 3), null);
A.equal(voidPlan({ ...c, purpose: "layout" }, 3), null);
function change(n, patch) {
  return voidPlan(
    { ...c, cells: { ...c.cells, [n]: { ...c.cells[n], ...patch } } },
    3
  );
}
A.match(change(7, { void: true }).opposite, /对宫空亡只标不解/);
A.equal(change(7, { void: true, pressure: true }).features.length, 0);
A.equal(change(3, { sky: "戊" }), null);
A.equal(change(3, { god: "腾蛇" }).features.length, 0);
A.equal(change(3, { sky: "己", ground: "乙" }).features.length, 0);

import { voidExample } from "./voidExample.mjs";
const { second, check, rows } = voidExample(c, 3);
A.deepEqual(
  rows.map(r => r[2]),
  ["西北", "玄武", "天辅", "伤门", "丁", "壬", "辛"]
);
A.equal(second.cells[4].star, "心");
A.match(check.opposite, /东南.*门迫、壬击刑/);
A.equal(check.features.length, 0);
A.equal(voidExample(second, 4), null);
for (const star of ["心", "辅", "蓬"]) {
  const people = change(3, { star }).features.filter(f => f.person);
  A.deepEqual(
    people.map(f => [f.symbol, f.name]),
    star === "蓬" ? [] : [["天" + star, "诸葛亮像"]]
  );
}
