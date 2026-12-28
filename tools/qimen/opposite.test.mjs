import A from "node:assert/strict";
import { chart, manualChart } from "./chart.mjs";
import { outerStems } from "../../shared/bazi/yinHidden.ts";
import { oppositeReview } from "./opposite.mjs";
import { pairedTrials, siteLayouts } from "./shift.mjs";

// W04 505 段附图只有时柱。用午时中点核盘，非断定起问分钟。
const old = chart("2007-10-05T12:00");
A.equal(old.pillars.join(""), "丁亥己酉壬申丙午");
A.equal(old.dun + old.ju, "阴7");
const x = old.cells[3];
A.deepEqual(
  [
    x.god,
    x.star,
    x.door,
    x.sky,
    x.ground,
    x.void,
    outerStems(old).find(r => r.n === 3).text,
  ],
  ["太阴", "蓬", "景", "丁", "壬", true, "戊"]
);
for (const time of ["2026-12-30T10:55", "2027-01-09T10:55"]) {
  const trials = pairedTrials(manualChart(time, 8));
  A.deepEqual(trials[0].opposite.rows[0].required, ["癸击刑"]);
  const west = trials.find(t => t.delta === -1);
  A.equal(west.opposite.pending, false);
  A.equal(west.opposite.rows.length, 1);
  A.equal(west.opposite.rows[0].opposite, 3);
}
const seen = new Set();
for (let ju = 1; ju <= 9; ju++) {
  for (const t of pairedTrials(manualChart("2032-01-01T16:17", ju))) {
    const b = t.board;
    for (const n of [1, 2, 3, 4, 6, 7, 8, 9]) {
      const r = oppositeReview(b, [n, n]);
      const cell = b.cells[10 - n];
      A.equal(r.rows.length, 1);
      A.equal(r.rows[0].vacant, cell.void);
      A.deepEqual(
        r.rows[0].required,
        cell.labels.filter(v => v !== "空亡")
      );
      A.equal(
        r.pending,
        cell.harms.some(v => v !== "空亡")
      );
      if (r.pending) A.match(r.text, /先解.+，再复核/);
      A.doesNotMatch(r.text, /再布局/);
      if (r.pending && cell.void) seen.add("混合");
      for (const h of cell.harms) seen.add(h);
    }
  }
}
A.equal(seen.size, 5);
const opt = siteLayouts(manualChart("2032-01-01T16:17", 7), {
  onSite: true,
  places: [6, 7],
}).options[0];
A.match(opt.opposite.text, /正东.*先解戊击刑/);

// 同一宫只作对宫、又作取用方时，刑迫墓和空亡标记不变，核物提示随取用身份变化。
for (const [delta, n, expected] of [
  [-2, 8, /先解庚击刑.*兼作取用方.*不按单空补物/],
  [-1, 3, /兼作取用方.*单空须核同一件实物/],
]) {
  const trial = pairedTrials(manualChart("2033-04-01T20:17:41", 2)).find(
    t => t.delta === delta
  );
  const b = trial.board;
  const single = oppositeReview(b, [10 - n]).rows[0];
  const dual = oppositeReview(b, [10 - n, n, n]);
  A.equal(dual.rows.length, 2);
  A.equal(dual.rows[0].vacant, true);
  A.equal(single.vacant, true);
  A.deepEqual(single.required, dual.rows[0].required);
  A.match(dual.rows[0].text, expected);
  A.doesNotMatch(single.text, /兼作取用方|补物|同一件/);
  A.equal(dual.pending, trial.opposite.pending);
}
