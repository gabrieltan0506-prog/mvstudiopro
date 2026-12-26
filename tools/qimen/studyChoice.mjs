import { chart } from "./chart.mjs";
import { findPerson, tracePalace } from "./relatives.mjs";
import { reviewBoard } from "./reviewBoard.mjs";
import { palaceLabels } from "../../shared/bazi/yinMarks.ts";

// W14 ¶163–190。只取第一步，地盘双干各留一路，不把后续路径重复计入。
export function studyStep(c, child) {
  if (
    c?.method !== "yinpan" ||
    c.manual ||
    c.purpose !== "question" ||
    !c.time ||
    !child?.stem ||
    child.n !== c.locate(child.stem)
  )
    return null;
  const moves = new Map();
  for (const [move] of tracePalace(c, child.stem).paths.future)
    moves.set(move.stem, move.n);
  const marks = [[child.n, "考生" + child.stem]],
    lines = [];
  for (const [stem, n] of moves) {
    marks.push([n, "天盘" + stem]);
    lines.push(
      c.cells[child.n].name +
        "宫地盘" +
        stem +
        " → 天盘" +
        stem +
        (n === child.n ? "仍在原宫" : "到" + c.cells[n].name + "宫") +
        "。"
    );
  }
  for (const n of new Set(marks.map(([n]) => n))) {
    const cell = c.cells[n],
      limits = palaceLabels(n, cell, c.chief);
    if (limits.length)
      lines.push(cell.name + "宫见" + limits.join("、") + "，不以吉论。");
  }
  return { marks, lines };
}

export function schoolExample() {
  const c = chart("2006-06-09T18:20");
  const son = findPerson(c, {
    target: "son",
    clientSex: "female",
    present: true,
    relation: "ordinary",
  });
  const step = studyStep(c, son);
  if (
    c.pillars.join("") !== "丙戌甲午己巳癸酉" ||
    c.ju !== 4 ||
    c.dun !== "阳" ||
    son.base !== "癸" ||
    son.stem !== "壬" ||
    son.n !== 3 ||
    c.cells[3].ground !== "乙" ||
    step?.marks[1]?.[0] !== 4 ||
    c.cells[3].god !== "九地" ||
    c.cells[4].god !== "九天"
  )
    return null;
  return { c, step };
}

export function schoolReview(c, child) {
  const section = document.createElement("details");
  section.id = "studyChoice";
  function add(tag, text) {
    const el = document.createElement(tag);
    el.textContent = text;
    section.append(el);
  }
  add("summary", "填报志愿 · 从孩子原宫看下一步");
  const current = studyStep(c, child);
  if (current) {
    section.append(
      reviewBoard(c, "本次问事 · 考生原宫与第一步", current.marks)
    );
    add("p", current.lines.join(""));
    add(
      "small",
      "只核对同干在两盘的位置。翻宫步数不代表年数，不用落宫推算录取日期或择校方位。"
    );
  }
  const example = schoolExample();
  if (!example) {
    add("p", "原例盘面待复核。");
    return section;
  }
  section.append(
    reviewBoard(
      example.c,
      "教材原例 · 2006 年 6 月 9 日 18:20",
      example.step.marks
    )
  );
  add(
    "p",
    "母亲面问儿子，时干癸换壬，考生在正东，临九地。" +
      example.step.lines.join("") +
      "东南临九天。原例据此讨论东南沿海的学校，未记最终录取结果。"
  );
  add(
    "small",
    "W14 第 163–190 段。原图正东地盘为乙，宫外为丙，正文写壬加丙。此处按图中地盘乙翻宫。外圈暗干按本引擎重排，与原图有差异。"
  );
  return section;
}
