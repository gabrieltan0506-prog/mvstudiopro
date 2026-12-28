// 现场实务，仅用于布局。读取原位或试转后的实际对宫，不改变本宫、旬空和择吉。
export function oppositeReview(board, positions = [board.day, board.hour]) {
  const rows = [...new Set(positions)].map(n => {
    const cell = board.cells[10 - n];
    const required = cell.labels.filter(label => label !== "空亡");
    const vacant = cell.labels.includes("空亡");
    const text =
      board.cells[n].direction +
      "的对宫" +
      cell.direction +
      "：" +
      [
        required.length ? "先解" + required.join("、") + "，再复核" : "",
        vacant ? "空亡只标不解" : "",
        !cell.labels.length ? "无四害" : "",
      ]
        .filter(Boolean)
        .join("；");
    return { n, opposite: cell.n, required, vacant, text };
  });
  return {
    rows,
    pending: rows.some(r => r.required.length),
    text: rows.map(r => r.text).join("。"),
  };
}

// 先处理对宫，再开放现场记录。撤回后丢弃已输入物件，不改盘面。
export function afterOpposite(parent, review, create) {
  const message = document.createElement("p");
  message.className = "opposite-check";
  message.textContent = review.text + "。";
  parent.append(message);
  if (!review.pending) {
    parent.append(create());
    return;
  }
  const label = document.createElement("label"),
    check = document.createElement("input"),
    body = document.createElement("div");
  check.type = "checkbox";
  check.autocomplete = "off";
  label.append(check, "已在现场处理上述对宫的刑、迫或墓并复核");
  check.oninput = e => {
    e.stopPropagation();
    if (!check.isConnected || !parent.contains(check)) return;
    body.replaceChildren();
    if (check.checked) body.append(create());
  };
  parent.append(label, body);
}
