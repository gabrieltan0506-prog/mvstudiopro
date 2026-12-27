import { layoutRemedy } from "./layoutRemedy.mjs";

// 只在布局交互页提供复核，选印盘、普通择吉和命盘都不写入现场处理建议。
export function appendLayoutRemedy(root, board, positions, label = "日时") {
  const rows = layoutRemedy(board, positions);
  if (!rows.length) return;
  const panel = document.createElement("details");
  panel.className = "layout-remedy";
  const title = document.createElement("summary");
  title.textContent = label + " · 四害逐宫复核（" + rows.length + "宫）";
  panel.append(title);
  for (const row of rows) {
    const group = document.createElement("section");
    group.dataset.position = String(row.n);
    const heading = document.createElement("b");
    heading.textContent = row.title;
    group.append(heading);
    for (const line of row.lines) {
      const p = document.createElement("p");
      p.textContent = line;
      group.append(p);
    }
    panel.append(group);
  }
  root.append(panel);
}
