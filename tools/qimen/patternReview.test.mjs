import A from "node:assert/strict";
import { chart, manualChart, ring } from "./chart.mjs";
import { patternReview } from "./patternReview.mjs";
import { patternConditions } from "./patternConditions.mjs";
import { additional } from "./patternBook.mjs";
import { electionEvidence } from "./election.mjs";

const base = "2026-01-01T00:00";
for (const c of [
  chart(base, "zhirun"),
  chart(base, "chaibu"),
  manualChart(base, 3),
])
  A.deepEqual(patternReview(c, 2), []);
A.deepEqual(patternReview(chart(base), 5), []);
const hit = new Set(),
  variants = new Set(),
  refs = new Map(additional),
  press = new Set();
const restraining = {
  甲: "庚",
  乙: "辛",
  丙: "壬",
  丁: "癸",
  戊: "甲",
  己: "乙",
  庚: "丙",
  辛: "丁",
  壬: "戊",
  癸: "己",
};
for (let i = 0; i < 4320; i++) {
  const time = new Date(Date.UTC(2026, 0, 1, 2 * i)).toISOString().slice(0, 16);
  const c = chart(time),
    before = i % 60 === 0 ? electionEvidence(c) : null;
  let seen;
  for (const n of ring) {
    const rows = patternReview(c, n),
      cell = c.cells[n];
    const board = rows.filter(v => v.scope === "全盘");
    if (!seen) seen = board;
    else A.deepEqual(board, seen);
    for (const { name, ref, why, scope } of rows) {
      A.ok(why && refs.has(name) && ref.startsWith(refs.get(name)));
      if (scope === "异文待核") variants.add(name);
      else hit.add(name);
    }
    for (const { name } of patternConditions(c, n))
      if (refs.has(name)) hit.add(name);
    const has = name =>
      rows.some(v => v.name === name && v.scope !== "异文待核");
    A.equal(has("门迫"), cell.pressure);
    A.equal(has("空亡"), cell.void);
    if (cell.door === "杜" && has("门迫")) press.add(n);
    A.ok(!(has("门迫") && has("门制")));
    A.equal(has("五不遇时"), restraining[c.pillars[2][0]] === c.pillars[3][0]);
    A.equal(
      has("伏吟（星伏、门伏、全伏）"),
      c.patterns.some(s => s.includes("伏吟"))
    );
    A.equal(
      has("反吟（星反、门反、全反）"),
      c.patterns.some(s => s.includes("反吟"))
    );
    if (has("三奇得使") || has("玉女守门")) A.equal(c.gate, n);
    if (has("玉女守门")) A.equal(cell.ground[0], "丁");
    if (has("时干入墓")) A.ok(["丙戌", "丁丑"].includes(c.pillars[3]));
    if (has("日格（原记日干）")) A.equal(cell.ground[0], c.pillars[2][0]);
  }
  if (before) A.deepEqual(electionEvidence(c), before);
}
A.deepEqual(press, new Set([2, 8]));
A.deepEqual(
  [...refs.keys()].filter(v => !hit.has(v)),
  ["庚格", "伏干格", "暗干伏吟", "背格（原字）"]
);
A.deepEqual(
  variants,
  new Set(["三奇得使", "玉女守门", "暗干伏吟", "时干入墓"])
);
for (const [time, n, scope, expected] of [
  [base, 2, "本宫", /天寄己、地寄己.*丙加地盘值符/s],
  ["2026-01-01T18:00", 3, "本宫", /合格.*岁格.*日格.*伏干格.*时格/s],
  ["2026-01-01T16:00", 1, "全盘", /天显时格.*全伏吟/s],
  ["2026-01-08T12:00", 2, "异文待核", /丁为地盘寄干/],
  ["2026-01-01T02:00", 8, "异文待核", /值使门在别宫/],
  ["2026-01-07T02:00", 8, "异文待核", /不加墓/],
  ["2026-05-01T20:00", 6, "本宫", /丙戌时.*乾六宫入墓/],
]) {
  const rows = patternReview(chart(time), n);
  A.match(
    rows
      .filter(v => v.scope === scope)
      .map(v => v.name + v.why)
      .join(" "),
    expected
  );
}
console.log(
  "4320 盘 34560 宫，46 项独立对照，四种异文、日格别名、两处杜门迫、择吉隔离通过"
);
