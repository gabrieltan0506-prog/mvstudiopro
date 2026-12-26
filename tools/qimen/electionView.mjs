const order = [4, 9, 2, 3, 5, 7, 8, 1, 6];
const esc = value =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

const activity = item =>
  item.name === "经营中的资本与利润" ? "核算经营中的资本与利润" : item.name;

export function electionSummary(row, period, item) {
  const { cells, day } = period.board;
  const cell = cells[item.n];
  const self = cells[day].name;
  const relation =
    {
      同宫: "与本人同宫",
      比和: `与本人（${self}）比和`,
      生我: `${cell.name}生本人（${self}）`,
      我生: `本人（${self}）生${cell.name}`,
    }[item.interaction] ?? item.interaction;
  return `<span>${esc(row.date)} · ${esc(row.pillar)}日${esc(period.hour)}时</span>
    <b>${esc(period.start)}–${esc(period.endExclusive)}　${esc(item.direction)} · ${esc(cell.door)}门</b>
    <span>${esc(cell.name)} · ${esc(cell.god)} · 天${esc(cell.star)} · ${esc(cell.sky)}加${esc(cell.ground)}</span>
    <span>${esc(relation)}</span>
    <strong>宜${esc(activity(item))}</strong>`;
}

// 只显示已选中的一项。同一时段可能有多个不同方位。
export function electionView(row, period, item) {
  const { board } = period;
  const cells = order.map(n => {
    if (n === 5)
      return `<div data-n="5"><b>中五</b><span>${esc(board.center)}</span><small>寄坤</small></div>`;
    const cell = board.cells[n];
    return `<div data-n="${n}"${n === item.n ? ' class="is-target"' : ""}>
      <b>${esc(cell.name)}·${esc(cell.direction)}</b>
      <span>${esc(cell.god)}·天${esc(cell.star)}</span>
      <span>${esc(cell.door)}门</span>
      <span>${esc(cell.sky)}加${esc(cell.ground)}</span>
    </div>`;
  });
  return `<section class="elec-panel" data-board="period">
    <div class="elec-heading">
      <h3>${esc(row.date)} · ${esc(row.pillar)}日${esc(period.hour)}时</h3>
      <p>${esc(period.start)}–${esc(period.endExclusive)}　${esc(item.direction)} · ${esc(board.cells[item.n].door)}门</p>
      <p>宜${esc(activity(item))}</p>
    </div>
    <div class="elec-board">${cells.join("")}</div>
  </section>`;
}
