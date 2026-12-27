import { branchPalace, chart, palace, ring } from "./chart.mjs";
import { doorPressure } from "../../shared/bazi/yinMarks.ts";
import { route } from "./read.mjs";
import { reviewBoard } from "./reviewBoard.mjs";

// W14 ¶967–985 的原图逐格转录。中格与坤宫寄干不同，外圈也保留原字。
// 仅供教材对读，不提供问事时间、起局方法或自选局入口。
function sourceBoard() {
  const cells = {};
  for (const [n, sky, ground, star, door, god, rim] of [
    [4, "己", "丁", "任", "惊", "白虎", "戊"],
    [9, "癸", "庚", "冲", "开", "玄武", "癸"],
    [2, "丁", "壬丙", "辅", "休", "九地", "丙"],
    [3, "辛", "癸", "蓬", "死", "六合", "乙"],
    [7, "庚", "戊", "英", "生", "九天", "辛"],
    [8, "乙", "己", "心", "景", "太阴", "壬"],
    [1, "戊", "辛", "柱", "杜", "腾蛇", "丁"],
    [6, "壬丙", "乙", "芮", "伤", "值符", "庚"],
  ]) {
    cells[n] = {
      n,
      sky,
      ground,
      star,
      door,
      god,
      shiftedOuter: rim,
      void: n === 8 || n === 3,
      horse: n === 6,
      pressure: doorPressure(n, door),
    };
  }
  return {
    chief: 6,
    center: "己",
    cells,
    patterns: [],
    pillars: ["丙戌", "庚寅", "壬申", "乙巳"],
  };
}

// 远空转看与日支冲填各核一次。申日属于问时日柱，原案没有收到消息的准确时分。
function compare(board) {
  const place = i =>
    ring.find(n => board.cells[n].sky.includes(board.pillars[i][0]));
  const self = place(2),
    other = place(1),
    matter = place(3);
  if (!board.cells[matter]?.void) return;
  const dest = route(board, matter, false).dest;
  const day = branchPalace(board.pillars[2][1]);
  const marks = [
    [self, "我方", 1],
    [other, "对手", 2],
    [matter, "标事", 3],
    [dest, "远转", 4],
    [day, "申日", 5],
  ];
  const line =
    "乙在" +
    palace(matter) +
    "宫落空，远转" +
    palace(dest) +
    "宫，" +
    (dest === self ? "与我方同宫" : "与我方分宫") +
    "。";
  const contact =
    day === matter ? "填实" : day + matter === 10 ? "冲实" : "未直接冲填";
  return { board, marks, line, contact };
}

export function bidDay(auto) {
  const source = sourceBoard();
  if (
    auto?.method !== "yinpan" ||
    auto.manual ||
    auto.time !== "2006-02-12T10:00" ||
    auto.purpose !== "question"
  )
    return;
  const [split, intercalated] = ["chaibu", "zhirun"].map(method =>
    chart(auto.time, method)
  );
  if (
    [auto, split, intercalated].some(
      b => b.pillars.join("") !== source.pillars.join("") || b.dun !== "阳"
    ) ||
    auto.ju !== 6 ||
    split.ju !== 5 ||
    intercalated.ju !== 5
  )
    return;
  const rows = [compare(source), compare(auto)];
  return rows.every(Boolean) ? rows : undefined;
}

export function bidDayBoards([original, auto]) {
  const box = document.createElement("div");
  box.className = "bid-day";
  for (const item of [original, auto]) {
    const source = item === original;
    const panel = document.createElement("div");
    const line = document.createElement("p");
    line.textContent = item.line + "申日" + item.contact + "标事原宫。";
    panel.append(
      reviewBoard(
        item.board,
        source ? "原图 · 阳七局" : "阴盘复排 · 阳六局",
        item.marks
      ),
      line
    );
    box.append(panel);
  }
  return box;
}
