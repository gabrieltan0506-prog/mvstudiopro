import { branchPalace, chart } from "./chart.mjs";
import { reviewBoard } from "./reviewBoard.mjs";
import { monthSpanOf } from "../../shared/bazi/timing.ts";
import { yearGanzhiIndex } from "../../shared/bazi/pillars.ts";
import { ganzhiFromIndex } from "../../shared/bazi/constants.ts";
import { palaceLabels } from "../../shared/bazi/yinMarks.ts";

// 《阴盘遁甲移星换斗实战案例精解》纸209–214页。只核原例日时共用宫。
// 课文指明未申与丑寅，按原问年顺查，丑月与接下来的寅月跨立春。
export function cooperationCase() {
  const board = chart("2007-05-16T15:16");
  const day = board.locate(board.pillars[2][0]);
  const hour = board.locate(board.pillars[3][0]);
  const cell = board.cells[day];
  const marks = palaceLabels(day, cell, board.chief);
  if (
    board.pillars.join("") !== "丁亥乙巳庚戌甲申" ||
    board.dun !== "阳" ||
    board.ju !== 9 ||
    board.center !== "癸" ||
    day !== 2 ||
    hour !== day ||
    board.chief !== hour ||
    !board.patterns.includes("星伏吟") ||
    !board.patterns.includes("门伏吟") ||
    !cell.void ||
    !marks.includes("甲入墓")
  )
    throw Error("复排与已核日时宫位不符，暂停此例。");

  const year = Number(board.time.slice(0, 4));
  const fill = [],
    opposite = [];
  for (let i = 1; i <= 13; i++) {
    const m = i <= 12 ? monthSpanOf(year, i) : monthSpanOf(year + 1, 1);
    if (m.start < Date.parse(board.time + "+08:00")) continue;
    const n = branchPalace(m.branch);
    if (n === day) fill.push(m);
    if (n + day === 10) opposite.push(m);
  }
  const years = [year + 2, year + 3].map(y => {
    const { stem, branch } = ganzhiFromIndex(yearGanzhiIndex(y));
    return { year: y, stem, branch };
  });
  if (
    [...fill, ...opposite].map(m => m.branch).join("") !== "未申丑寅" ||
    years.some(y => branchPalace(y.branch) + day !== 10)
  )
    throw Error("干支冲填与原例不符，请核对历法。");
  return { board, day, hour, fill, opposite, years };
}

const stamp = ms =>
  new Date(ms + 28800000).toISOString().slice(0, -1).replace("T", " ");
export function cooperationExample() {
  const box = document.createElement("details");
  box.id = "cooperationCase";
  const line = (tag, text) => {
    const el = document.createElement(tag);
    el.textContent = text;
    box.append(el);
  };
  line("summary", "原书复核 · 合作筹资与财运的不同月份");
  box.ontoggle = () => {
    if (!box.open || box.childElementCount > 1) return;
    let data;
    try {
      data = cooperationCase();
    } catch (error) {
      line("p", error.message);
      return;
    }
    const { board, day, hour, fill, opposite, years } = data;
    line(
      "p",
      "《阴盘遁甲移星换斗实战案例精解》第 209–214 页。本人问财运，日庚与时甲同在坤二，临空亡，星门伏吟。按原宫核对合作与财运。"
    );
    box.append(
      reviewBoard(
        board,
        board.time.replace("T", " ") +
          " · " +
          board.pillars.join(" ") +
          " · " +
          board.dun +
          board.ju +
          "局复排",
        [
          [day, "本人庚"],
          [hour, "时甲随值符"],
          [10 - day, "对宫"],
        ]
      )
    );
    line(
      "small",
      "纸本中格写庚，正文说癸入墓。复排中格为癸，按王氏第十讲标值符甲入墓。以下节月按北京时间，含起点，不含终点。"
    );
    const months = rows => {
      for (const m of rows)
        line(
          "p",
          m.stem +
            m.branch +
            "月 · " +
            m.startJie +
            " " +
            stamp(m.start) +
            " 至 " +
            m.endJie +
            " " +
            stamp(m.end)
        );
    };
    line("h4", "合作筹资 · 未申月填实坤宫");
    line(
      "p",
      "原答在 9 月 8 日前有合作进财的机会，另问筹资时说七、八月可谈。原答的日期与白露交节时刻分开核对。"
    );
    months(fill);
    line("h4", "财运转强 · 丑寅月从艮宫冲坤宫");
    line(
      "p",
      "原答称“今年年底”。所举丑月、寅月在次年公历一月至三月，跨过立春。"
    );
    months(opposite);
    line(
      "p",
      "另论流年，原答称“后年”，又列丑、寅两年。按立春换年，分别对应 " +
        years.map(y => y.year + " " + y.stem + y.branch + "年").join("、") +
        "。"
    );
    line(
      "small",
      "书中未记实际到账日期。本例不作回款应期，不写入当前问事、实收记录或择吉。"
    );
  };
  return box;
}
