import { layoutRemedy } from "./layoutRemedy.mjs";

// 只在布局交互页提供复核，选印盘、普通择吉和命盘都不写入现场处理建议。
export function appendLayoutRemedy(root, board, positions, label = "日时") {
  const rows = layoutRemedy(board, positions);
  if (!rows.length) return;
  const targets = positions ?? [board.day, board.hour];
  const panel = document.createElement("details");
  panel.className = "layout-remedy";
  const title = document.createElement("summary");
  title.textContent = label + " · 四害逐宫复核（" + rows.length + "宫）";
  panel.append(title);
  for (const row of rows) {
    // 日时互为对宫时也要核本方。仅作对宫的空亡仍只标记。
    const cell = board.cells[row.n];
    if (targets.includes(row.n) && cell.labels.includes("空亡")) {
      const marks = cell.labels.filter(x => x.endsWith("击刑"));
      if (marks.length) {
        const warning = document.createElement("strong");
        warning.textContent =
          cell.direction +
          (row.opposite ? "兼作取用方，" : "") +
          "若要冲空亡，先化解" +
          marks.join("、") +
          "，再复核本方和对宫。核清前不摆放。";
        title.append(document.createElement("br"), warning);
      }
    }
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
