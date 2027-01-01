import { punishmentPractice } from "../../shared/qimenPractice.ts";
import { pressureGuidance } from "../../shared/qimenPressure.ts";
import { ring } from "./chart.mjs";
import {
  oppositeReview,
  hasTurned,
  afterTurn,
  tigerRemedy,
  genOpeningVacancy,
} from "./opposite.mjs";
import { staticObjects } from "./voidPractice.mjs";

// W09 ¶4936–4975。只作现场辨物线索，不据门名推定现场有某件东西。
const doorClues = {
  休: "闲置的衣物、布匹",
  生: "闲置的生活用品",
  伤: "残缺不全的物品",
  杜: "堆积挡路的书刊或衣物",
  景: "闲置的图画、照片",
  死: "闲置的玩具、木偶",
  惊: "发出响声的风铃、钟表",
  开: "闲置的圆形物件",
};

// 取当前试盘的天地干及寄干。天地同字保留两个来源，处置只说一次。
function source(cell, stem) {
  if (stem === "甲") return "值符甲";
  return [
    ["天盘", cell.sky],
    ["地盘", cell.ground],
  ]
    .filter(([, stems]) => stems.includes(stem))
    .map(([name, stems]) => name + (stems[0] === stem ? "" : "寄干") + stem)
    .join("、");
}

// W03 ¶269–275。对宫只记空；取用方单空和兼空分开，不能据一字配物。
function vacancy(cell, other, role) {
  if (role === "对宫") {
    const specific = genOpeningVacancy(cell, other);
    if (specific) return specific;
    return cell.labels.length === 1
      ? "对宫空亡只标不解，保留候选。"
      : "对宫空亡只标不解，所列其余各项仍须先处理。";
  }
  const dual = role === "对宫兼取用方";
  const intro = dual ? "作为对宫，空亡只标不解。兼作取用方时，" : "";
  if (cell.labels.length > 1)
    return (
      intro +
      "本方兼空，先处理" +
      cell.labels.filter(x => x !== "空亡").join("、") +
      "，不按单空补物。"
    );
  const blocked = other.labels.filter(x => x !== "空亡");
  const hidden = cell.shiftedOuter;
  const check =
    intro +
    "本方单空　" +
    (blocked.length
      ? "先处理对宫" + blocked.join("、") + "，再复核。"
      : "先复核对宫。") +
    "核对" +
    cell.god +
    "、天" +
    cell.star +
    "、天盘" +
    cell.sky +
    "、地盘" +
    cell.ground +
    "、暗干" +
    (hidden || "未定") +
    "能否同时对应同一件现有实物的形态和用途。";
  if (dual) return check + "还须合看两宫和整盘限制，未核清先不补物。";
  if (
    blocked.length ||
    !hidden ||
    hidden.includes("／") ||
    cell.blocks.length ||
    cell.god === "腾蛇" ||
    cell.sky.startsWith("庚") ||
    !["休", "生", "开"].includes(cell.door)
  )
    return check + "仍有限制，先不补物。";
  return check + "现场多项线索相符且无其他阻碍，才考虑补。未核齐不放。";
}

// W03 ¶250、271–276，W05 ¶325–328。原位独立击刑才核拆补，转后保留原物，门迫取合。
// W27 ¶2146–2148 为聊天异文，不据此替其他刑位指定合物。
function checkPalace(cell, other, role) {
  const lines = [];
  const { labels, direction, n } = cell;
  const punished = labels.filter(x => x.endsWith("击刑"));
  const buried = labels.filter(x => x.endsWith("入墓"));
  for (const [stem] of punished) {
    const clues =
      stem === "辛" ? "小首饰、珠串" : staticObjects(stem).join("、");
    lines.push(
      source(cell, stem) +
        "击刑　核对" +
        direction +
        "现有的" +
        clues +
        "。" +
        (stem === "壬" ? "饮料取癸，不取壬。不因制冷搬动家电。" : "")
    );
  }
  if (labels.includes("门迫")) {
    lines.push(
      cell.door +
        "门迫　查看" +
        direction +
        "有无" +
        doorClues[cell.door] +
        "。"
    );
    const guidance = pressureGuidance(n, cell.door, other);
    if (guidance) lines.push(guidance);
  }
  if (cell.god === "白虎" && labels.includes("门迫")) lines.push(tigerRemedy);
  if (hasTurned(cell)) {
    lines.push(afterTurn);
    if (punished.length) lines.push("逐个核对刑位，击刑仍待处理。");
  } else if (punished.length && !labels.includes("门迫")) {
    lines.push(
      "拆　先核实物件与所问的事是否相关。确实碍事才将一件可移动的物品拿出" +
        direction +
        "收好，不必丢弃。找不到就不动，不拆固定设施。"
    );
    const practice = punishmentPractice(n, punished[0][0]);
    lines.push(
      practice.clear +
        (punished.length === 1
          ? practice.add
          : "补　拆过仍未净才逐个核对刑位，合支和对应物未核实就先不放。")
    );
  }
  const preserve =
    n === 8 &&
    cell.door === "开" &&
    ["戊", "乙"].includes(cell.sky[0]) &&
    cell.ground[0] === "丁" &&
    other.door === "杜" &&
    other.labels.includes("门迫");
  if (preserve && buried.length === 1 && buried[0] === "丁入墓") {
    lines.push("地盘丁入墓　保留东北开门原格，西南杜门迫另核，先不冲墓。");
  } else if (buried.length) {
    const blocked = other.labels.filter(x => x !== "空亡");
    lines.push(
      buried.map(([stem]) => source(cell, stem) + "入墓").join("、") +
        "　按" +
        { 2: "丑冲未", 6: "辰冲戌", 8: "未冲丑" }[n] +
        "核对" +
        other.direction +
        (blocked.length
          ? "，该方另有" + blocked.join("、") + "，两方须一并复核，先不冲墓。"
          : "，相冲的符号须避开门迫、击刑。未核实前不添物，原盘仍标墓。")
    );
  }
  if (labels.includes("空亡")) lines.push(vacancy(cell, other, role));
  return lines;
}

// 只接收自选布局盘和现场试转盘，普通择吉、原始问事盘及生时盘不出操作提示。
export function layoutRemedy(board, positions = [board?.day, board?.hour]) {
  if (
    board?.method !== "yinpan" ||
    (board.purpose && board.purpose !== "question") ||
    !(
      board.manual === true ||
      (Number.isInteger(board.delta) && board.opposite)
    ) ||
    !Array.isArray(positions) ||
    !positions.length ||
    positions.some(
      n =>
        !ring.includes(n) ||
        !board.cells?.[n]?.labels ||
        !board.cells?.[10 - n]?.labels
    )
  )
    return [];
  const { rows } = oppositeReview(board, positions);
  const order = new Set([
    ...rows.filter(r => r.required.length).map(r => r.opposite),
    ...rows.map(r => r.opposite),
    ...positions,
  ]);
  const result = [];
  for (const n of order) {
    const cell = board.cells[n];
    if (!cell.labels.length) continue;
    const opposite = positions.includes(10 - n);
    const role = opposite
      ? positions.includes(n)
        ? "对宫兼取用方"
        : "对宫"
      : "取用方";
    const title = role + " · " + cell.direction + "　" + cell.labels.join("、");
    result.push({
      n,
      opposite,
      title,
      lines: checkPalace(cell, board.cells[10 - n], role),
    });
  }
  const first = result.find(row =>
    board.cells[row.n].labels.some(x => x !== "空亡")
  );
  if (first && !hasTurned(board.cells[first.n]))
    first.lines.push(
      "移　另选现场转宫时，原物不动。日时同宫只核一处，异宫同向等步转。暗干随转，空亡与马星不动。转后重查取用方及对宫的四害。"
    );
  return result;
}
