import { earthGodLabel } from "./electionGods.mjs";
import { periodEnd } from "./election.mjs";
import {
  electionPurpose,
  electionNames,
  renovationDay,
  departurePlan,
  verifySelection,
} from "./electionItems.mjs";
import { electionScroll } from "./electionScroll.mjs";
import { faceLines, edgeLabels, horseLabel } from "../../shared/qimenFace.ts";
import { coloredStems, symbolCss } from "../../shared/qimenInk.ts";
const order = [4, 9, 2, 3, 5, 7, 8, 1, 6];
const esc = value =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

// 盘面只接收排盘产生的单字，颜色从固定五行表取。
export function coloredSymbol(name, star = false) {
  return `<span data-symbol="${esc(name)}" style="${symbolCss(name)}">${star ? "天" : ""}${esc(name)}${star ? "" : "门"}</span>`;
}

function slot(row, period) {
  return period.start + "–" + periodEnd(row.date + "T" + period.start);
}

function hourNote(board) {
  const { kind, label } = board.hourGod;
  return label
    ? '<span class="hour-' + kind + '">' + esc(label) + "</span>"
    : "";
}

function godLine(cell) {
  return esc(
    ["天盘" + cell.god, earthGodLabel(cell.earthGod)]
      .filter(Boolean)
      .join(" · ")
  );
}
function patternLabel(cell, item) {
  const { headline, secondary } = electionNames(cell, item);
  return `<span class="elect-pattern">${esc(headline)}${secondary ? " <small>· " + esc(secondary) + "</small>" : ""}</span>`;
}

export function electionSummary(row, period, item) {
  verifySelection(row, period, item);
  const { cells } = period.board;
  const cell = cells[item.n];
  const day = renovationDay(period, item);
  // 主干定读序，寄干在摘要中另列。九宫仍显示原盘。
  const stems = [
    cell.sky[0] + "加" + cell.ground[0],
    cell.sky.length > 1 && "天盘寄" + cell.sky.slice(1),
    cell.ground.length > 1 && "地盘寄" + cell.ground.slice(1),
  ]
    .filter(Boolean)
    .join("，");
  return `<span>${esc(row.date)} · ${esc(row.pillar)}日${esc(period.hour)}时</span>
    <b>${esc(slot(row, period))}　${esc(item.direction)} · ${coloredSymbol(cell.door)}</b>
    <span>${godLine(cell)} · ${coloredSymbol(cell.star, true)} · ${esc(stems).replace(/[甲乙丙丁戊己庚辛壬癸]/g, coloredStems)}</span>
    ${patternLabel(cell, item)}${hourNote(period.board)}
    ${day ? `<span>${esc(day)}</span>` : ""}
    <strong>${esc(electionPurpose(period, item))}</strong>`;
}

// 放大图沿用天盘。图例只读已复核的取用宫和入选格，不按图中的神重判。
function closeupNote(period, item) {
  const cell = period.board.cells[item.n];
  const label = item.direction + " · " + cell.door + "门";
  const byGod = [
    "人遁",
    "真诈",
    "休诈",
    "重诈",
    "三奇之灵（吉道清灵）",
  ].includes(item.pattern);
  const basis = period.reviewed.includes(item)
    ? "逐盘审定"
    : byGod
      ? "天盘" + cell.sky[0] + "、" + cell.door + "门"
      : "";
  return `<div class="elect-legend"><b>${esc(label)}</b>
    <span>图中${godLine(cell)}</span>
    ${patternLabel(cell, item)}
    ${basis ? "<span>" + esc(basis) + "</span>" : ""}
    <small>取用方已核两盘，涉及八神的格局按地盘判断。</small></div>`;
}

// 只显示已选中的一项。同一时段可能有多个不同方位。
export function electionView(row, period, item, style, fromTime) {
  const { board } = period;
  const sheet = electionScroll(row, period, item, style, fromTime);
  const route = departurePlan(period, item, row.date, fromTime);
  const day = renovationDay(period, item);
  const chief = board.cells[board.chief];
  const gate = board.cells[board.gate];
  return `<section class="elec-panel" data-board="period">
    <div class="elec-heading">
      <h3>${esc(row.date)} · ${esc(row.pillar)}日${esc(period.hour)}时</h3>
      <p><b>${esc(slot(row, period))}</b><span>${esc(item.direction)} · ${coloredSymbol(board.cells[item.n].door)}</span>${patternLabel(board.cells[item.n], item)}${day ? `<span>${esc(day)}</span>` : ""}<span>${esc(electionPurpose(period, item))}</span></p>
      <small><span>${esc(board.pillars.join("　"))}</span>${hourNote(board)}<span>取用方${godLine(board.cells[item.n])}</span><span>值符${coloredSymbol(chief.star, true)} · 值使${coloredSymbol(gate.door)}</span></small>
    </div>
    <div class="departure"><b>出发安排</b><p>${esc(route.direct)}</p><p>${esc(route.via)}</p></div>
    <div class="scroll-sheet">${sheet}</div>
    <div class="scroll-actions">
      <button type="button" data-save-scroll>保存高清图</button>
      <button type="button" data-print-scroll>打印或保存 PDF</button>
    </div>
    <small role="status" class="scroll-status"></small>
    <details class="scroll-closeup"><summary>放大查看九宫</summary>
    ${boardGrid(board, item.n)}${closeupNote(period, item)}</details>
  </section>`;
}

export function boardGrid(board, target, shift = false) {
  const cells = order.map(n => {
    if (n === 5)
      return `<div data-slot="5" data-n="5">${coloredStems(board.center)}</div>`;
    const cell = board.cells[n];
    const role = [
      shift && n === board.day ? "本人" : "",
      n === (shift ? board.hour : target) ? (shift ? "事情" : "取用") : "",
    ]
      .filter(Boolean)
      .join("·");
    return `<div data-n="${n}" data-slot="${n}"${n === target ? ' class="is-target"' : ""}>
      ${faceLines(cell, n === board.chief, esc, { marks: shift })}
      ${role ? `<span class="qf-note">${role}</span>` : ""}
    </div>`;
  });
  return `<div class="elec-board" data-face="yinpan">${cells.join("")}${edgeLabels(board)}${horseLabel(Object.values(board.cells))}</div>`;
}
