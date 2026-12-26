import { palaceLabels } from "../../shared/bazi/yinMarks.ts";
import { relation } from "./chart.mjs";

// W09 ¶5226–5231、5274，W02 ¶218、278。甲丙是两个取象，天英、马星不借同宫干的刑墓。
// 只比较学生与各学科的原宫，分宫分看，同一宫不叠加。
export function studyPositions(c, subject, student) {
  const groups = new Map();
  function add(n, label, stem) {
    const cell = c.cells[n];
    if (!cell) throw Error("学科所用的星或宫位缺失");
    const group = groups.get(n) ?? {
      n,
      base: cell,
      labels: [],
      marks: [],
      ties: relation(student, n),
    };
    group.labels.push(label);
    for (const mark of c.marks(n, stem)) {
      const note = mark === "击刑" || mark === "入墓" ? stem + mark : mark;
      if (!group.marks.includes(note)) group.marks.push(note);
    }
    groups.set(n, group);
  }
  const cells = Object.values(c.cells);
  if (subject === "政治") {
    add(c.locate("甲"), "甲随值符", "甲");
    add(c.locate("丙"), "丙", "丙");
  } else if (subject === "英语") {
    add(cells.find(x => x.star === "英")?.n, "天英星");
    // 外盘分区见弟子整理 W12 ¶262–263。仅作阴盘学科旁证，不取快慢。
    if (c.method === "yinpan") {
      const outer = c.dun === "阳" ? [9, 2, 7, 6] : [1, 8, 3, 4];
      for (const g of ["庚", "辛"]) {
        const n = c.locate(g);
        if (outer.includes(n)) add(n, "外盘" + g, g);
      }
    }
  } else if (subject === "体育") {
    add(cells.find(x => x.horse)?.n, "马星");
  } else throw Error("请核对学科");
  const description = {
    生我: ["学科宫生学生宫", "可从熟悉的题型切入"],
    我生: ["学生宫生学科宫", "留意投入和耗时"],
    我克: ["学生宫克学科宫", "先找可主动突破的一项"],
    克我: ["学科宫克学生宫", "先找最吃力的环节"],
    比和: ["两宫比和", "先按平常节奏练习"],
    同宫: ["与学生同宫", "另查练习记录"],
  };
  return [...groups.values()].map(g => {
    const name = g.base.name + "宫";
    const text =
      subject +
      "取" +
      g.labels.join("、") +
      "，落" +
      name +
      "。" +
      (g.marks.length ? g.marks.join("、") + "。" : "") +
      (g.labels.length > 1 ? "同宫只作一条线索。" : "");
    // 宫内其他干的刑墓限制整宫取吉，但不计入星或马自身的 marks。
    const limits =
      c.method === "yinpan"
        ? [...new Set([student, g.n])].flatMap(n => {
            const marks = palaceLabels(n, c.cells[n], c.chief);
            return marks.length
              ? [c.cells[n].name + "宫" + marks.join("、")]
              : [];
          })
        : [];
    const [tie, practice] = description[g.ties];
    const image = limits.length
      ? tie + "。" + limits.join("，") + "，请用实际练习核对，不据此判为强项。"
      : tie + "，" + practice + "。";
    return {
      ...g,
      role: subject,
      stem: null,
      dest: g.n,
      cell: g.base,
      text,
      image,
    };
  });
}
