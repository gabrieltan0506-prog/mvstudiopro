import { branchPalace, chart } from "./chart.mjs";
import { tracePalace } from "./relatives.mjs";
import { reviewBoard } from "./reviewBoard.mjs";
import { monthSpanOf } from "../../shared/bazi/timing.ts";
import { lichunOfYear } from "../../shared/bazi/solarTerms.ts";
import { ganzhiFromIndex } from "../../shared/bazi/constants.ts";
import { yearGanzhiIndex } from "../../shared/bazi/pillars.ts";
import { palaceLabels } from "../../shared/bazi/yinMarks.ts";

// W09 ¶4096–4119、4624–4647。同一经营者的两家企业，不能移用到借款机构。
export function companyCase() {
  const board = chart("2007-07-04T14:39");
  const other = chart("2007-07-04T13:59");
  const day = board.locate(board.pillars[2][0]);
  const next = tracePalace(board, board.pillars[2][0]).paths.future[0]?.[0];
  const month = monthSpanOf(2007, 11);
  const year = ganzhiFromIndex(yearGanzhiIndex(2008));
  const opposite = branchPalace(month.branch);
  if (
    [board, other].some(
      c =>
        c.pillars.join("") !== "丁亥丙午己亥辛未" ||
        c.dun !== "阴" ||
        c.ju !== 9 ||
        c.chief !== 6 ||
        c.gate !== 2
    ) ||
    JSON.stringify(board.cells) !== JSON.stringify(other.cells) ||
    day !== 9 ||
    next?.stem !== "戊" ||
    next.n !== 6 ||
    !board.cells[next.n].void ||
    month.branch !== "子" ||
    year.branch !== month.branch ||
    opposite + day !== 10
  )
    throw Error("两处问时的盘面或月年冲宫与原例不符，请核对原书。");
  return {
    board,
    other,
    day,
    next,
    marks: palaceLabels(next.n, board.cells[next.n], board.chief),
    opposite,
    month,
    year: { ...year, start: lichunOfYear(2008), end: lichunOfYear(2009) },
  };
}

const stamp = ms =>
  new Date(ms + 28800000).toISOString().slice(0, -1).replace("T", " ");

export function companyExample() {
  const box = document.createElement("details");
  box.id = "companyCase";
  const line = (tag, text) => {
    const el = document.createElement(tag);
    el.textContent = text;
    box.append(el);
  };
  line("summary", "原书复核 · 海南公司的子月与人员调整的年份");
  box.ontoggle = () => {
    if (!box.open || !box.isConnected || box.childElementCount > 1) return;
    let data;
    try {
      data = companyCase();
    } catch (error) {
      line("p", error.message);
      return;
    }
    const { board, other, day, next, marks, opposite, month, year } = data;
    line(
      "p",
      "同一经营者问北京和海南两家公司的发展。《实战技术揭秘》第 289 页、W09 第 4096 段记 " +
        board.time.slice(11) +
        "，第 4624 段另记 " +
        other.time.slice(11) +
        "。两处同属未时，复排相同。纸本中格留空，复排中格为" +
        board.center +
        "。"
    );
    box.append(
      reviewBoard(
        board,
        board.time.slice(0, 10) +
          " · " +
          board.pillars.join(" ") +
          " · 阴九局复排",
        [
          [day, "北京 · 日己"],
          [next.n, "海南 · 翻戊"],
          [opposite, "子冲原宫"],
        ]
      )
    );
    line(
      "p",
      "经营动向 · 北京看日己的离九宫。海南从离宫地盘戊翻到天盘戊所在的乾六宫。原文并提入墓和空亡，复排乾宫标记为" +
        marks.join("、") +
        "。原文说十二月份，所取的子月在坎一宫，冲日干原宫离九。"
    );
    line(
      "p",
      month.stem +
        month.branch +
        "月 · " +
        month.startJie +
        " " +
        stamp(month.start) +
        " 至" +
        month.endJie +
        " " +
        stamp(month.end) +
        " 前。"
    );
    line(
      "p",
      "人员调整 · 书中说等到次年。第 290 页写 2008 年子冲离，第 291 页谈人事又写流年亥在乾（W09 第 4119 段）。第 4647 段另记子年填坎冲离。两说分列，保留原文差异。"
    );
    line(
      "p",
      "按立春复排，问时为" +
        board.pillars[0] +
        "年，次年为" +
        year.stem +
        year.branch +
        "年 · " +
        stamp(year.start) +
        " 至 " +
        stamp(year.end) +
        " 前。"
    );
    line(
      "small",
      "以上均为北京时间。W09 第 4117、4645 段记同一经营问答，W16、W34 同文。未记子月经营结果或人员调整回访，不据此推断本次经营或款项到账。"
    );
  };
  return box;
}
