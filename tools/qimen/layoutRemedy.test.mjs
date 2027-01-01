import A from "node:assert/strict";
import test from "node:test";
import { chart, manualChart, ring } from "./chart.mjs";
import { layoutRemedy } from "./layoutRemedy.mjs";
import { pairedTrials, shiftReview } from "./shift.mjs";
import { boardEvidence } from "./election.mjs";
import { oppositeReview } from "./opposite.mjs";

const sample = "2027-01-08T13:55";
const trial = (ju, delta, time = sample) =>
  pairedTrials(manualChart(time, ju)).find(t => t.delta === delta).board;
const detail = (b, n) =>
  layoutRemedy(b, [n])
    .find(row => row.n === n)
    .lines.join("");

test("巽休丁加戊对乾景，只提示未合午，不撤巽宫、不解除限制", () => {
  const b = trial(6, 4, "2027-06-25T16:55");
  const before = JSON.stringify(b);
  A.equal(b.cells[4].sky + b.cells[4].ground, "丁戊");
  const review = oppositeReview(b, [4]);
  A.deepEqual(review.rows[0].required, ["门迫"]);
  A.equal(review.pending, true);
  A.match(review.text, /西北.*先解门迫.*未合午/);
  const rows = layoutRemedy(b, [4]);
  A.deepEqual(
    rows.map(r => r.n),
    [6]
  );
  A.match(rows[0].lines.join(""), /景门取午，用未合午.*保留巽宫丁加戊/);
  A.equal(JSON.stringify(b), before);
});

test("自选原位先列对宫，再列本宫；同一时刻试转后重算，不沿用旧刑墓", () => {
  for (const time of ["2026-12-30T10:55", "2027-01-09T10:55"]) {
    const board = trial(8, 0, time);
    const before = structuredClone(board);
    const rows = layoutRemedy(board);
    A.deepEqual(
      rows.map(x => x.n),
      [4, 6]
    );
    A.match(rows[0].lines[0], /地盘癸击刑.*东南.*茶、饮品/);
    A.match(rows[1].lines[0], /地盘丙入墓.*辰冲戌.*东南.*先不冲墓/);
    A.deepEqual(board, before);
    A.deepEqual(layoutRemedy(trial(8, -1, time)), []);
  }
});

test("对宫空只标，本方单空核同一件物，兼空不套补空，双向取用不重复", () => {
  const west = trial(3, 4);
  const rows = layoutRemedy(west);
  A.deepEqual(
    rows.map(x => x.n),
    [3]
  );
  A.deepEqual(rows[0].lines, [
    "转宫后不拆，原物留在原处。",
    "对宫空亡只标不解，保留候选。",
  ]);
  const dual = layoutRemedy(west, [7, 3, 3]);
  A.equal(dual.length, 1);
  A.equal(dual[0].title, "对宫兼取用方 · 正东　空亡");
  A.match(
    dual[0].lines.join(""),
    /对宫.*只标不解.*本方单空.*太阴、天蓬.*暗干戊/
  );
  A.match(
    detail(trial(1, -3), 8),
    /单空.*九地、天辅、天盘辛、地盘乙、暗干丙.*同一件.*才考虑补/
  );
  A.match(detail(trial(1, 0), 8), /先处理对宫.*仍有限制，先不补物/);
  A.match(detail(trial(3, 0), 3), /本方兼空.*戊击刑.*不按单空补物/);
  A.match(
    layoutRemedy(trial(3, 0), [7])[0].lines.join(""),
    /对宫空亡只标不解.*其余各项仍须先处理/
  );
});

test("日时互为对宫，同一方只列一次，按取用身份另查兼空和单空", () => {
  const time = "2033-04-01T20:17:41";
  for (const turn of [-2, 2]) {
    const b = trial(2, turn, time);
    A.equal(b.day + b.hour, 10);
    const rows = layoutRemedy(b).filter(r => r.n === 8);
    A.equal(rows.length, 1);
    const text = rows[0].lines.join("");
    A.match(text, /对宫.*只标不解.*本方兼空，先处理庚击刑，不按单空补物/);
    A.doesNotMatch(text, /保留候选|才考虑补|本方单空/);
    A.equal((text.match(/转宫后不拆/g) ?? []).length, 1);
    A.doesNotMatch(text, /先核实物件|拿出|羊摆件/);
  }
  const rotated = layoutRemedy(trial(2, -1, time)).find(r => r.n === 3);
  A.match(
    rotated.lines.join(""),
    /本方单空.*先处理对宫门迫.*值符、天心、天盘壬、地盘庚、暗干丙.*同一件/
  );
  const blocked = trial(8, 0, "2028-02-27T10:11:07");
  const note = layoutRemedy(blocked)
    .find(r => r.n === 3)
    .lines.join("");
  A.match(note, /本方单空.*白虎、天柱.*暗干辛丁.*先不补物/);
  A.doesNotMatch(note, /保留候选|才考虑补/);
});

test("双干、寄干、值符甲，及西南东北杜门迫按转后实方取象", () => {
  const repeat = detail(trial(2, -1, "2026-12-26T14:47"), 9);
  A.match(
    repeat,
    /天盘寄干辛、地盘寄干辛击刑.*小首饰、珠串.*转宫后不拆.*逐个核对刑位/
  );
  A.doesNotMatch(repeat, /羊摆件|已拿干净|拆不干净/);
  const double = detail(trial(2, -3, "2026-12-30T10:55"), 4);
  A.match(double, /天盘壬击刑.*饮料取癸.*地盘癸击刑.*逐个核对刑位/);
  A.doesNotMatch(double, /羊摆件|小首饰|珠串/);
  A.match(detail(trial(1, -1), 2), /值符甲入墓.*丑冲未/);
  A.match(detail(trial(1, 2), 8), /杜门迫.*东北.*书刊.*丁入墓.*未冲丑/);
  A.match(detail(trial(1, -2), 2), /杜门迫.*西南.*书刊/);
});

test("九局各八种位置逐宫反查，六仪、四墓和八门不漏，暗干不判刑墓", () => {
  const seen = new Set();
  for (let ju = 1; ju <= 9; ju++) {
    for (const { board, delta } of pairedTrials(manualChart(sample, ju))) {
      for (const n of ring) {
        const rows = layoutRemedy(board, [n, n]);
        const active = [10 - n, n].filter(p => board.cells[p].labels.length);
        A.deepEqual(
          rows.map(r => r.n),
          active
        );
        for (const row of rows) {
          const cell = board.cells[row.n];
          const text = row.lines.join("");
          A.equal(row.opposite, row.n !== n);
          A.doesNotMatch(text, /undefined|逆转|暗干.击刑|暗干.入墓/);
          const keep = delta !== 0 || cell.labels.includes("门迫");
          A.equal(
            text.includes("羊摆件"),
            !keep && cell.labels.includes("辛击刑")
          );
          if (keep)
            A.doesNotMatch(
              text,
              /拿出|已拿干净|拆不干净|拆　|不与移星换斗并用/
            );
          if (delta) A.match(text, /转宫后不拆/);
          A.equal(text.includes("地支六合"), cell.labels.includes("门迫"));
          A.equal(
            text.includes("保留巽宫丁加戊"),
            row.n === 6 &&
              cell.door === "景" &&
              board.cells[4].sky[0] === "丁" &&
              board.cells[4].ground[0] === "戊"
          );
          for (const mark of cell.labels) {
            seen.add(mark === "门迫" ? cell.door + mark : mark);
            A.ok(
              mark === "空亡"
                ? /对宫空亡|本方兼空|本方单空/.test(text)
                : text.includes(mark === "门迫" ? cell.door + mark : mark),
              text
            );
          }
        }
      }
    }
  }
  A.deepEqual(
    seen,
    new Set([
      "空亡",
      ...Array.from("戊己庚辛壬癸", g => g + "击刑"),
      ...Array.from("甲乙丙丁", g => g + "入墓"),
      ...Array.from("休生伤杜景死惊开", g => g + "门迫"),
    ])
  );
});

test("只接受现场试转和自选布局盘，拒绝生时与普通择吉", () => {
  const c = chart("2027-01-28T14:00");
  const b = shiftReview(c, { onSite: true, favorable: true }).trials[0];
  A.ok(layoutRemedy(b).length);
  A.deepEqual(layoutRemedy(boardEvidence(c)), []);
  A.deepEqual(layoutRemedy({ ...b, purpose: "birth" }), []);
  A.deepEqual(layoutRemedy({ ...b, method: "chaibu" }), []);
  A.deepEqual(layoutRemedy(b, [5]), []);
});

test("两宫合看优先处理对宫非空项，单独核通关宫不带入原日时", () => {
  const b = trial(1, 0);
  const rows = layoutRemedy(b, [2, 7]);
  A.deepEqual(
    rows.map(r => r.n),
    [3, 8, 2]
  );
  A.match(rows[0].lines.join(""), /惊门迫.*风铃、钟表.*对宫空亡只标不解/);
  A.match(rows[2].lines.join(""), /地盘己击刑.*线团.*天盘乙入墓/);
  const single = layoutRemedy(b, [1]);
  A.deepEqual(
    single.map(r => r.n),
    [9]
  );
  A.match(
    single[0].lines.join(""),
    /天盘辛击刑.*休门迫.*小首饰|天盘辛击刑.*小首饰.*休门迫/
  );
});

test("甲日顺转值符入艮，乙日原位入艮，坤宫杜迫合解不改盘", () => {
  for (const [month, date] of [
    [1, 5],
    [2, 4],
  ]) {
    for (const offset of [0, 10, 20]) {
      for (const moved of [true, false]) {
        const day = String(date + offset + (moved ? 0 : 1)).padStart(2, "0");
        const time =
          "2027-0" + month + "-" + day + (moved ? "T04:55" : "T06:55");
        const b = trial(moved ? 3 : 2, moved ? -3 : 0, time);
        const before = structuredClone(b);
        A.equal(b.day, 8);
        A.equal(b.cells[8].door, "开");
        const review = oppositeReview(b, [8]);
        A.equal(review.pending, true);
        A.deepEqual(review.rows[0].required, ["门迫"]);
        const rows = layoutRemedy(b);
        const text = rows.find(r => r.n === 2).lines.join("");
        for (const output of [text, review.text]) {
          A.match(output, /杜门取巳，用申合巳/);
          A.doesNotMatch(
            output,
            /不与移星换斗并用|不宜拆时|拿出|已拆|空亡只标不解/
          );
          if (moved) {
            A.equal(b.chief, 8);
            A.match(output, /白虎.*葫芦.*乙奇符/);
            A.match(output, /转宫后不拆/);
          } else {
            A.match(output, /真空.*填实/);
            A.doesNotMatch(output, /白虎|转宫后不拆/);
          }
        }
        A.match(rows.find(r => r.n === 8).lines.join(""), /丁入墓.*先不冲墓/);
        A.doesNotMatch(rows.find(r => r.n === 8).lines.join(""), /未冲丑/);
        A.deepEqual(b, before);
      }
    }
  }
});
