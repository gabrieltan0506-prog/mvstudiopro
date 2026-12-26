import A from "node:assert/strict";
import { chart, manualChart, ring } from "./chart.mjs";
import { openingReview } from "./openingReview.mjs";

const time = "2026-01-02T20:00",
  c = chart(time);
const check = year => openingReview(c, year);
const linked = check("戊午");
A.deepEqual(linked.links, {
  openBirth: "我克",
  openLife: "我生",
  lifeBirth: "我生",
  restBirth: "我克",
});
A.equal(linked.chain, true);
A.deepEqual(
  linked.marks.map(([n]) => n),
  [7, 3, 7, 1, 6]
);
A.match(linked.notes.join(""), /两条并存/);
A.match(linked.notes.join(""), /戊击刑/);
A.equal(check("戊子").birth, linked.birth);
A.equal(check("戊子").year, "戊子");
A.equal(check("乙亥").links.openBirth, "我生");
A.equal(check("乙亥").links.lifeBirth, "同宫");
const reverse = check("庚辰");
A.equal(reverse.links.openBirth, "克我");
A.match(reverse.detail, /年命宫克开门宫/);
A.doesNotMatch(reverse.notes.join(""), /开门宫克年命宫/);
const rest = openingReview(chart("2026-01-03T12:00"), "甲子");
A.deepEqual([rest.day, rest.open, rest.birth, rest.rest], [7, 2, 1, 7]);
A.equal(rest.links.restBirth, "我生");
A.match(rest.detail, /甲随值符/);
const stopped = openingReview(chart("2026-01-07T14:00"), "甲子");
A.deepEqual(
  [stopped.day, stopped.open, stopped.birth, stopped.rest],
  [7, 9, 7, 2]
);
A.match(stopped.notes.join(""), /坤二宫.*己击刑/);
const restrictions = new Set(),
  links = new Set();
for (let i = 0; i < 96; i++) {
  const t = new Date(Date.UTC(2026, 0, 1, i * 2, 55))
    .toISOString()
    .slice(0, 16);
  const b = chart(t),
    row = openingReview(b, "甲子");
  A.equal(row.birth, b.chief);
  A.equal(row.day, b.locate(b.pillars[2][0]));
  A.equal(
    [row.rest, row.life, row.open].map(n => b.cells[n].door).join(""),
    "休生开"
  );
  A.ok(!("pass" in row) && !("candidates" in row));
  const notes = row.notes.join("");
  A.equal(notes.includes("另论开门入墓"), row.open === 8);
  for (const [n] of row.marks) {
    const p = b.cells[n];
    if (p.god === "腾蛇")
      A.ok(
        row.notes.some(x => x.startsWith(p.name + "宫") && x.includes("临腾蛇"))
      );
    for (const g of p.sky + (n === b.chief ? "甲" : ""))
      for (const mark of b.marks(n, g)) {
        restrictions.add(mark);
        const name = ["击刑", "入墓"].includes(mark) ? g + mark : mark;
        A.ok(
          row.notes.some(x => x.startsWith(p.name + "宫") && x.includes(name)),
          t + name
        );
      }
  }
  for (const e of row.exclusions) A.ok(notes.includes(e));
  links.add(row.links.openBirth);
}
A.deepEqual(restrictions, new Set(["空亡", "击刑", "门迫", "入墓"]));
A.equal(links.size, 6);
for (const bad of [
  null,
  undefined,
  false,
  "",
  1,
  "甲",
  "午",
  "甲丑",
  " 戊",
  "丁未 ",
  "1993",
  "甲甲",
  ["甲", "午"],
])
  A.throws(() => check(bad));
for (const bad of [
  null,
  {},
  chart(time, "zhirun"),
  chart(time, "chaibu"),
  manualChart(time, c.ju),
  { ...manualChart(time, 1), manual: false },
  { ...c, time: undefined },
  { ...c, time: "2026-01-02T22:55" },
  {
    ...c,
    cells: { ...c.cells, [ring[0]]: { ...c.cells[ring[0]], sky: "甲" } },
  },
])
  A.throws(() => openingReview(bad, "甲子"));
console.log(
  "开业年命原问局 96 盘，六类关系、四害、连生兼克、休门反例及非法输入通过"
);
