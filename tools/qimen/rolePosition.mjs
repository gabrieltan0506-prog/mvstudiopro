// 用实际天盘的主寄次序核对位置。转后只读转入宫，不复用原盘 locate。
export function rolePositions(board) {
  return [2, 3].map(i => {
    const stem = board.pillars[i][0];
    const n =
      typeof board.locate === "function"
        ? board.locate(stem)
        : i === 2
          ? board.day
          : board.hour;
    const cell = board.cells[n];
    const via =
      stem === "甲"
        ? n === board.chief
          ? "随值符"
          : ""
        : ["主干", "寄干"][cell?.sky.indexOf(stem)];
    if (!cell || !via) throw Error("日时干与盘面不符，请重新试排。");
    return { stem, n, via, position: cell.name + "宫 · " + cell.door + "门" };
  });
}

export function roleTable(original, selected, shifted, turn) {
  const table = document.createElement("table");
  table.className = "role-positions";
  const head = table.createTHead().insertRow();
  const body = table.createTBody();
  function header(row, scope, label) {
    const th = document.createElement("th");
    th.scope = scope;
    th.textContent = label;
    row.append(th);
  }
  header(head, "col", "盘面");
  header(head, "col", "日干" + original.pillars[2][0] + " · 用神");
  header(head, "col", "时干" + original.pillars[3][0] + " · 事情");
  function line(label, board) {
    const row = body.insertRow();
    header(row, "row", label);
    for (const role of rolePositions(board)) {
      const cell = row.insertCell();
      cell.textContent = role.position;
      const via = document.createElement("small");
      via.textContent = role.stem + " · " + role.via;
      cell.append(via);
    }
  }
  line("原局 " + original.ju, original);
  line("自选 " + selected.ju, selected);
  if (turn) line(turn, shifted);
  return table;
}
