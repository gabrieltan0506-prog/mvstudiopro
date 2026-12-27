import { branchPalace, chart, palace, ring } from "./chart.mjs";
import { doorPressure } from "../../shared/bazi/yinMarks.ts";
import { route } from "./read.mjs";
import { reviewBoard } from "./reviewBoard.mjs";

// W14 ¶967–985 与《帝王之术》纸页 278 同案。外八宫相同，中格、外圈分别照录。
// 仅供教材对读，不提供问事时间、起局方法或自选局入口。
function sourceBoard(printed = false) {
  const cells = {};
  for (const [n, sky, ground, star, door, god, rim, paperRim] of [
    [4, "己", "丁", "任", "惊", "白虎", "戊", "辛"],
    [9, "癸", "庚", "冲", "开", "玄武", "癸", "己"],
    [2, "丁", "壬丙", "辅", "休", "九地", "丙", "癸"],
    [3, "辛", "癸", "蓬", "死", "六合", "乙", "乙"],
    [7, "庚", "戊", "英", "生", "九天", "辛", "丁"],
    [8, "乙", "己", "心", "景", "太阴", "壬", "戊"],
    [1, "戊", "辛", "柱", "杜", "腾蛇", "丁", "壬丙"],
    [6, "壬丙", "乙", "芮", "伤", "值符", "庚", "庚"],
  ]) {
    cells[n] = {
      n,
      sky,
      ground,
      star,
      door,
      god,
      shiftedOuter: printed ? paperRim : rim,
      void: n === 8 || n === 3,
      horse: n === 6,
      pressure: doorPressure(n, door),
    };
  }
  return {
    chief: 6,
    center: printed ? "" : "己",
    originalBlankCenter: printed,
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
  if (!self || !other || !board.cells[matter]?.void) return;
  const dest = route(board, matter, false).dest;
  const day = branchPalace(board.pillars[2][1]);
  const marks = [
    [self, "我方", 1],
    [other, "对手", 2],
    [matter, "标事", 3],
    [dest, "远转", 4],
    [day, "申日", 5],
  ];
  // W14 ¶986–987 来电仍按日干为己。W06 ¶409、414 的企业电话取法另列，
  // 只对照同一盘的取用，不更改原例标记、时干转宫或日支冲填。
  const dayRole = board.pillars[2][0] + "在" + palace(self) + "宫";
  const monthRole = board.pillars[1][0] + "在" + palace(other) + "宫";
  const roles = "W14 原例 · 我方" + dayRole + "，对手" + monthRole + "。";
  const phone =
    "W06 电话取法 · 我方" +
    monthRole +
    "，对手" +
    dayRole +
    "。标事远转后" +
    (dest === self
      ? "与对手同宫"
      : dest === other
        ? "与我方同宫"
        : "与双方分宫") +
    "。";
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
  return { board, marks, line, contact, roles, phone };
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
      b =>
        b.pillars.join("") !== source.pillars.join("") ||
        b.dun !== "阳" ||
        !b.cells?.[3]?.sky?.includes("乙") ||
        !b.cells[3].void
    ) ||
    auto.ju !== 6 ||
    split.ju !== 5 ||
    intercalated.ju !== 5
  )
    return;
  const rows = [compare(source), compare(auto), compare(sourceBoard(true))];
  return rows.every(Boolean) ? rows : undefined;
}

export function bidDayBoards([original, auto, paper]) {
  const box = document.createElement("div");
  box.className = "bid-day";
  for (const [item, title] of [
    [original, "W14 原图 · 阳七局"],
    [paper, "《帝王之术》纸页 278 · 阳七局"],
    [auto, "阴盘复排 · 阳六局"],
  ]) {
    const panel = document.createElement("div");
    const line = document.createElement("p");
    line.textContent =
      item.roles + item.line + "申日" + item.contact + "标事原宫。";
    const phone = document.createElement("p");
    phone.textContent =
      item === paper
        ? "纸本中格留白，W14 写己。外圈仅震、乾两宫相同。两图为同一例，电话取法见 W14 图下对照。"
        : item.phone;
    panel.append(reviewBoard(item.board, title, item.marks), line, phone);
    box.append(panel);
  }
  return box;
}
