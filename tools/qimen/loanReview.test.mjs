import A from "node:assert/strict";
import { consult } from "./read.mjs";
import { manualChart, ring } from "./chart.mjs";
import { palaceLabels } from "../../shared/bazi/yinMarks.ts";
import { loanReview, loanDirection } from "./loanReview.mjs";
import { practiceSources } from "./practiceSources.mjs";
import {
  generates,
  controls,
  STEM_ELEMENT,
} from "../../shared/bazi/constants.ts";

const sample = "2005-08-03T15:34";
const ask = (t, options = {}) =>
  consult(t, "money", { moneyMode: "loan", present: true, ...options });
const denied = new Set();
let hits = 0,
  dirs = 0;
let suppressed = 0,
  retained = 0;
const seen = new Set(),
  voids = new Set();
for (let i = 0; i < 720; i++) {
  const time = new Date(Date.UTC(2020, 0, 1, i * 2)).toISOString().slice(0, 16);
  const r = ask(time),
    { c } = r,
    loan = r.data.loan;
  A.equal(loan.lender, c.chief);
  A.equal(loan.borrower, c.gate);
  A.equal(r.data.timing, undefined);
  A.ok(!practiceSources(r, "money").some(n => n.id === "马2"));
  const a = c.cells[c.chief],
    b = c.cells[c.gate];
  A.equal(a.god, "值符");
  // W27 ¶1956 用户另取六式核值符宫。实方、个人转参和别宫同式不混入。
  const has = (up, down) => a.sky.includes(up) && a.ground.includes(down);
  A.deepEqual(
    loan.comparison.map(row => !!row.detail),
    [
      has("丙", c.head),
      a.ground.includes("丙"),
      has("丙", "丙"),
      has("丙", "癸"),
      has("癸", "丙"),
      has("庚", "己"),
    ]
  );
  // 常规悖格与股票六式分别核对，取值符原宫的主干及寄干。
  const bei =
    has("丙", c.head) ||
    a.ground.includes("丙") ||
    c.pillars.some(p => has("丙", p[0]));
  A.equal(loan.detail.includes("值符临悖格"), bei, time);
  A.doesNotMatch(loan.detail, /刑格悖格|背格/);
  const label =
    a.n === b.n
      ? "符使同宫"
      : a.phase === b.phase
        ? "符使比和"
        : generates(a.phase, b.phase)
          ? "符生使"
          : generates(b.phase, a.phase)
            ? "使生符"
            : controls(a.phase, b.phase)
              ? "符克使"
              : "使克符";
  A.equal(loan.label, label);
  const expected =
    a.sky[0] === "庚"
      ? c.pillars.flatMap((p, i) =>
          p[0] === a.ground[0] ? ["岁月日时"[i] + "格"] : []
        )
      : [];
  A.deepEqual(loan.geng, expected);
  if (expected.length) hits++;
  A.equal(r.detail.includes("庚格候选"), !!expected.length);
  for (const n of ring) {
    const d = loanDirection(c, n),
      cell = c.cells[n];
    A.equal(
      d.feeds,
      generates(STEM_ELEMENT[cell.ground[0]], STEM_ELEMENT[cell.sky[0]])
    );
    A.deepEqual(d.harms, palaceLabels(n, cell, c.chief));
    A.equal(d.detail.includes("不以吉论"), !!d.harms.length);
    A.equal(
      d.detail.includes("寄干"),
      cell.sky.length + cell.ground.length > 2
    );
    const base = " 蓬芮冲辅禽心柱任英"[n];
    const top = "水土木木土金金土火"["蓬芮冲辅禽心柱任英".indexOf(cell.star)];
    const bottom = cell.phase;
    const expected =
      top === bottom
        ? "比和"
        : generates(bottom, top)
          ? "地生天"
          : generates(top, bottom)
            ? "天生地"
            : controls(top, bottom)
              ? "天克地"
              : "地克天";
    A.equal(d.stars, expected);
    A.ok(d.detail.includes("本位天" + base + bottom));
    A.equal(d.detail.includes("分列待核"), d.stems !== d.stars);
    dirs++;
  }
  A.equal(loan.dead, a.door === "死");
  A.equal(
    loan.conflict,
    !a.void &&
      !b.void &&
      (label === "使克符" ||
        (label === "符生使" && (a.door === "死" || expected.length > 0 || bei)))
  );
  A.equal(r.detail.includes("待审定"), loan.conflict);
  A.match(r.detail, /W21、W22 同文.*W27 第九期笔记/);
  A.equal(r.detail.includes("值符临死门"), loan.dead);
  A.equal(r.detail.includes("另看出空"), a.void || b.void);
  if (label === "符使比和") A.match(r.detail, /排除比和/);
  if (label === "符生使") A.match(r.detail, /仍要核对/);

  A.deepEqual(
    loan.vacant,
    [a.void && "值符", b.void && "值使"].filter(Boolean)
  );
  // 独立按符使原宫查天地主寄和值符甲，同一干不重复，不借别宫。
  const harms = [];
  for (const cell of new Set([a, b])) {
    const labels = [];
    const { n, sky, ground } = cell;
    if (cell.void) labels.push("空亡");
    if (cell.pressure) labels.push("门迫");
    for (const g of new Set(sky + ground + (n === c.chief ? "甲" : ""))) {
      if ({ 戊: 3, 己: 2, 庚: 8, 辛: 9, 壬: 4, 癸: 4 }[g] === n)
        labels.push(g + "击刑");
      if ({ 甲: 2, 乙: 2, 丙: 6, 丁: 8 }[g] === n) labels.push(g + "入墓");
    }
    if (labels.length) harms.push(cell.name + "宫" + labels.join("、"));
  }
  const accepted = ["符生使", "使克符"].includes(label);
  A.equal(r.detail.includes("顺象"), accepted && !harms.length, time);
  A.equal(r.detail.includes("不以吉论"), Boolean(harms.length), time);
  for (const h of harms) A.equal(r.detail.split(h).length, 2, time);
  if (accepted && !harms.length) retained++;
  if (a.void || b.void) {
    A.match(r.detail, /落空.*受阻/);
    A.doesNotMatch(r.detail, /顺象/);
    voids.add(loan.vacant.join(""));
  } else {
    if (harms.length && accepted) {
      suppressed++;
      denied.add(label);
      A.match(r.detail, /W21、W22 同文.*受阻/);
      continue;
    }
    seen.add(label);
    A.match(
      r.detail,
      label.startsWith("符使")
        ? /没有给出/
        : ["符生使", "使克符"].includes(label)
          ? /顺象/
          : /受阻/
    );
  }
}
A.equal(seen.size, 6);
A.deepEqual(denied, new Set(["符生使", "使克符"]));
A.equal(suppressed, 89);
A.equal(retained, 37);
A.deepEqual(voids, new Set(["值符", "值使", "值符值使"]));
for (const present of [true, false])
  for (const target of ["self", "father", "daughter", "spouse"]) {
    const r = ask(sample, {
      present,
      target,
      clientSex: "male",
      readerSex: "male",
    });
    A.deepEqual(r.data.loan, ask(sample).data.loan);
    A.equal(r.data.target, target);
  }
for (const method of ["zhirun", "chaibu"])
  A.equal(ask(sample, { method }).data.loan, null);
A.equal(loanReview(manualChart(sample, 1)), null);
A.throws(() => ask(sample, { moneyMode: "other" }));
A.ok(consult(sample, "money", { present: true }).data.timing);
A.equal(
  consult(sample, "goods", { moneyMode: "loan", present: true }).data.loan,
  undefined
);
console.log(
  "720盘、非空刑墓迫拦截89盘、原文顺象保留37盘、六类宫间关系、三种空亡、面遥与代问、三法与自选隔离通过"
);

A.equal(hits, 112);
A.equal(dirs, 5760);
const c = ask(sample).c;
for (const alt of [
  manualChart(sample, 2),
  { ...c, purpose: "birth" },
  { ...c, method: "zhirun" },
  { ...c, method: "chaibu" },
]) {
  A.equal(loanDirection(alt, 1), null);
  A.equal(loanReview(alt), null);
}
for (const n of [5, 0, undefined, "4", 10]) A.equal(loanDirection(c, n), null);
console.log(hits, "盘值符庚格候选，核对方位", dirs);

const compare = time => ask(time).data.loan.comparison;
A.deepEqual(
  compare("2027-01-08T08:00").map(v => v.name),
  ["丙加符", "符加丙", "丙加丙", "丙加癸", "癸加丙", "庚加己"]
);
A.match(compare("2027-01-08T08:00")[0].detail, /坤二宫.*天寄.*地盘旬首壬/);
A.match(compare("2027-01-08T08:00")[2].detail, /天寄.*地寄/);
A.match(compare("2027-01-06T20:00")[5].detail, /天盘.*地寄/);
A.equal(compare("2030-01-01T16:00")[3].detail, null);
