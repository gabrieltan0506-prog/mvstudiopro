import { compareRoles } from "./turnComparison.mjs";
import { rolePositions } from "./rolePosition.mjs";
import A from "node:assert/strict";
import { chart, manualChart, ring, relation } from "./chart.mjs";
import { pairedTrials } from "./shift.mjs";
import { outerStems } from "../../shared/bazi/yinHidden.ts";
import { palaceLabels } from "../../shared/bazi/yinMarks.ts";
import { electionEvidence } from "./election.mjs";
const times = ["2027-01-17T12:55", "2027-01-28T20:55", "2027-02-01T18:55"];
for (const t of times) {
  const source = chart(t);
  const excluded = electionEvidence(source).exclusions;
  for (let j = 1; j <= 9; j++) {
    const c = manualChart(t, j);
    const original = JSON.stringify(c);
    A.deepEqual(c.pillars, source.pillars);
    A.equal(c.dun, "阳");
    const trials = pairedTrials(c);
    A.equal(trials.length, 8);
    A.equal(new Set(trials.map(v => v.board.day)).size, 8);
    const rim = new Map(outerStems(c).map(o => [o.n, o.text]));
    for (const { board: b, delta, clear, supports, issues, whole } of trials) {
      const expected = excluded
        .filter(x => x === "五不遇时")
        .concat(c.patterns)
        .map(x => "原局" + x);
      if (delta) {
        for (const [key, symbols, label] of [
          ["door", "休生伤杜景死惊开", "门"],
          ["star", "蓬任冲辅英芮柱心", "星"],
        ]) {
          for (const [offset, name] of [
            [0, "伏吟"],
            [4, "反吟"],
          ]) {
            if (
              ring.every(
                (n, i) => b.cells[n][key] === symbols[(i + offset) % 8]
              )
            )
              expected.push("转后" + label + name);
          }
        }
      }
      A.deepEqual([...whole].sort(), expected.sort());
      A.ok(whole.every(x => issues.includes(x)));

      const comparisons = compareRoles(trials[0].board, b);
      A.equal(comparisons.length, b.day === b.hour ? 1 : 2);
      for (const [i, row] of comparisons.entries()) {
        const cell = b.cells[i ? b.hour : b.day];
        A.ok(row.symbols.includes("暗干" + rim.get(cell.from)));
        A.ok(
          row.symbols.includes("主格" + cell.sky[0] + "加" + cell.ground[0])
        );
        A.equal(row.symbols.includes("天寄"), cell.sky.length > 1);
        A.equal(row.symbols.includes("地寄"), cell.ground.length > 1);
        A.equal(
          row.symbols.includes("双寄"),
          cell.sky.length * cell.ground.length === 4
        );
        A.ok(row.to.includes(cell.labels.join("、") || "无四害"));
        for (const [summary, view, n] of [
          [row.from, trials[0].board, cell.from],
          [row.to, b, cell.n],
        ]) {
          const opposite = view.cells[10 - n];
          const marks = palaceLabels(10 - n, opposite, view.chief);
          A.ok(
            summary.endsWith(
              "对宫" +
                opposite.direction +
                "（" +
                (marks.join("、") || "无四害") +
                "）"
            )
          );
        }
      }
      const move = n => ring[(ring.indexOf(n) + 8 + delta) % 8];
      for (const [i, x] of rolePositions(b).entries()) {
        const orig = rolePositions(c)[i];
        A.equal(x.n, move(orig.n));
        A.equal(x.via, orig.via);
      }
      A.equal(b.day, move(c.locate(c.pillars[2][0])));
      A.equal(b.hour, move(c.locate(c.pillars[3][0])));
      A.equal(b.chief, move(c.chief));
      A.equal(supports, !["我克", "克我"].includes(relation(b.hour, b.day)));
      A.equal(
        clear,
        [b.day, b.hour].every(n => !palaceLabels(n, b.cells[n], b.chief).length)
      );
      for (const n of ring) {
        const to = b.cells[move(n)];
        for (const k of ["door", "god", "star", "sky", "ground"])
          A.equal(to[k], c.cells[n][k]);
        for (const k of ["horse", "void"]) A.equal(to[k], c.cells[move(n)][k]);
        A.equal(to.shiftedOuter, rim.get(n));
      }
      A.throws(() => electionEvidence(b), /自选局/);
      if (!issues.length) A.ok(clear && supports);
    }
    A.equal(JSON.stringify(c), original);
  }
}
const jan = pairedTrials(manualChart(times[1], 7));
A.deepEqual(jan[0].issues, ["两宫相克，不直接合布"]);
A.equal(jan[0].pairText, "日宫克时宫");
A.equal(jan[0].bridge.cell.sky, "壬丙");
A.equal(jan[0].bridge.cell.ground, "辛");
A.deepEqual(jan[0].bridge.cell.labels, ["门迫"]);
A.equal(
  pairedTrials(manualChart(times[1], 7), [3, 4, 6, 7])[0].bridge.fits,
  false
);
A.equal(jan[0].clear, true);
A.equal(jan[0].originReview, true);
A.ok(jan.slice(1).every(v => !v.originReview));
A.equal(pairedTrials(manualChart(times[1], 7), [6, 7])[0].originReview, false);
A.equal(
  pairedTrials(manualChart(times[1], 7), [3, 4, 6, 7])[0].originReview,
  true
);
A.equal(jan.find(v => v.delta === -3).supports, true);
A.equal(jan.find(v => v.delta === -3).clear, false);
const feb = pairedTrials(manualChart(times[2], 7));
A.deepEqual(feb[1].issues, ["时宫开门方位不合"]);
for (const other of [
  chart(times[0]),
  manualChart(times[0], 2, "chaibu"),
  { ...manualChart(times[0], 3), purpose: "birth" },
])
  A.throws(() => pairedTrials(other), /自选布局/);
const good = pairedTrials(manualChart("2026-10-01T09:48", 2));
A.deepEqual(good[0].issues, []);
A.deepEqual(good.find(t => t.delta === 3).issues, []);
console.log(
  "三时九局八方共216盘，1728宫主寄暗干、马空固定、星门神同步和转后四害核对通过"
);
for (const [i, t] of times.entries()) {
  const rows = Array.from({ length: 9 }, (_, j) =>
    pairedTrials(manualChart(t, j + 1), [3, 4, 6, 7])
  ).flat();
  const placed = rows.filter(v => v.fits);
  A.equal(placed.length, [16, 20, 20][i]);
  A.equal(placed.filter(v => v.clear).length, [3, 6, 2][i]);
  A.ok(
    placed.every(
      v =>
        (v.board.cells[v.board.day].phase ===
          v.board.cells[v.board.hour].phase) ===
        v.supports
    )
  );
}
A.throws(() => pairedTrials(manualChart(times[1], 7), [5]), /方位/);

const west = pairedTrials(manualChart(times[1], 7), [6, 7]);
A.ok(west[0].westPair.weak);
A.deepEqual(west[0].westPair.geng, ["休门庚居首"]);
A.ok(west[0].issues.includes("超出可摆放方位"));
A.ok(west.slice(1).every(v => !v.westPair));
for (const places of [[6], [7], [3, 4]])
  A.equal(pairedTrials(manualChart(times[1], 7), places)[0].westPair, null);

const fire = pairedTrials(manualChart("2026-12-28T12:55", 7), [3, 4, 6, 7])[0];
A.deepEqual(
  [fire.board.day, fire.board.hour, fire.supports, fire.bridge.fits],
  [9, 7, false, false]
);
const sw = fire.bridge.cell;
A.deepEqual(
  [sw.n, sw.god, sw.star, sw.door, sw.sky, sw.ground],
  [2, "九地", "柱", "休", "戊", "壬丙"]
);
const full = pairedTrials(manualChart("2026-12-28T12:55", 7), [2, 7, 9])[0];
A.ok(full.bridge.fits && full.issues.includes("两宫相克，不直接合布"));

A.equal(sw.pressure, false);
A.deepEqual(sw.harms, []);

const jia = manualChart("2005-10-02T19:17", 4);
for (const t of pairedTrials(jia)) {
  const h = rolePositions(t.board)[1];
  A.deepEqual([h.stem, h.n, h.via], ["甲", t.board.chief, "随值符"]);
}
