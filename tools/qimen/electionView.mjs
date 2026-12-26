import { symbolInk } from "../../shared/qimenInk.ts";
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
  return `<span data-symbol="${esc(name)}" style="color:${symbolInk(name)};font-weight:650">${star ? "天" : ""}${esc(name)}${star ? "" : "门"}</span>`;
}

const activity = item =>
  item.name === "经营中的资本与利润" ? "核算经营中的资本与利润" : item.name;

export function electionSummary(row, period, item) {
  const { cells, day } = period.board;
  const cell = cells[item.n];
  const self = cells[day].name;
  // 主干定读序，寄干在摘要中另列。九宫仍显示原盘。
  const stems = [
    cell.sky[0] + "加" + cell.ground[0],
    cell.sky.length > 1 && "天盘寄" + cell.sky.slice(1),
    cell.ground.length > 1 && "地盘寄" + cell.ground.slice(1),
  ]
    .filter(Boolean)
    .join("，");
  const relation =
    {
      同宫: "与本人同宫",
      比和: `与本人（${self}）比和`,
      生我: `${cell.name}生本人（${self}）`,
      我生: `本人（${self}）生${cell.name}`,
    }[item.interaction] ?? item.interaction;
  return `<span>${esc(row.date)} · ${esc(row.pillar)}日${esc(period.hour)}时</span>
    <b>${esc(period.start)}–${esc(period.endExclusive)}　${esc(item.direction)} · ${coloredSymbol(cell.door)}</b>
    <span>${esc(cell.name)} · ${esc(cell.god)} · ${coloredSymbol(cell.star, true)} · ${esc(stems)}</span>
    <span>${esc(relation)}</span>
    <strong>宜${esc(activity(item))}</strong>`;
}

// 只显示已选中的一项。同一时段可能有多个不同方位。
export function electionView(row, period, item) {
  const { board } = period;
  const chief = board.cells[board.chief];
  const gate = board.cells[board.gate];
  return `<section class="elec-panel" data-board="period">
    <div class="elec-heading">
      <h3>${esc(row.date)} · ${esc(row.pillar)}日${esc(period.hour)}时</h3>
      <p><b>${esc(period.start)}–${esc(period.endExclusive)}</b><span>${esc(item.direction)} · ${coloredSymbol(board.cells[item.n].door)}</span><span>宜${esc(activity(item))}</span></p>
      <small><span>${esc(board.pillars.join("　"))}</span><span>值符${coloredSymbol(chief.star, true)}在${esc(chief.name)} · 值使${coloredSymbol(gate.door)}在${esc(gate.name)}</span></small>
    </div>
    ${boardGrid(board, item.n)}
  </section>`;
}

export function boardGrid(board, target, shift = false) {
  const cells = order.map(n => {
    if (n === 5)
      return `<div data-n="5"><b>中五</b><span>${esc(board.center)}寄${esc(board.host ? board.cells[board.host].name[0] : "坤")}</span><small>上南　下北</small></div>`;
    const cell = board.cells[n];
    const role = [
      n === board.day ? "本人" : "",
      n === (shift ? board.hour : target) ? (shift ? "事情" : "取用") : "",
    ]
      .filter(Boolean)
      .join("·");
    return `<div data-n="${n}"${n === target ? ' class="is-target"' : ""}>
      <header><span>${esc(cell.name)} ${esc(cell.direction)}</span><span>${esc(cell.god)}${n === board.chief ? " · " + coloredSymbol("禽", true) : ""}</span></header>
      <p><b>${coloredSymbol(cell.door)}</b><span>${coloredSymbol(cell.star, true)}</span></p>
      <footer><span>${esc(cell.sky)} · ${esc(cell.ground)}</span><span>${role}</span></footer>
    </div>`;
  });
  return `<div class="elec-board">${cells.join("")}</div>`;
}
