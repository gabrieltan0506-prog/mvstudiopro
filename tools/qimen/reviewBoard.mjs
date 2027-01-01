import {
  compass,
  faceLines,
  edgeLabels,
  horseLabel,
} from "../../shared/qimenFace.ts";
import { coloredStems } from "../../shared/qimenInk.ts";

export function caseBoard(c, text, role) {
  const cells = [4, 9, 2, 3, 5, 7, 8, 1, 6].map(n => {
    if (n === 5) {
      // 仅教材原图明确留空的中格免着色，复排盘缺字仍须报错。
      if (c.originalBlankCenter === true && c.center === "" && !c.method)
        return '<div data-n="5" data-slot="5" aria-label="原图中格留白"></div>';
      return (
        '<div data-n="5" data-slot="5">' + coloredStems(c.center) + "</div>"
      );
    }
    return (
      '<div data-n="' +
      n +
      '" data-slot="' +
      n +
      '">' +
      faceLines(c.cells[n], n === c.chief, text) +
      '<span class="qf-note">' +
      role(n) +
      "</span></div>"
    );
  });
  return (
    '<div class="elec-board" data-face="yinpan">' +
    cells.join("") +
    edgeLabels(c) +
    horseLabel(Object.values(c.cells)) +
    "</div>"
  );
}

// 同宫合并标记，整盘只用原局。日期只改变标记，不重排星门和暗干。
export function reviewBoard(
  c,
  title,
  marks,
  { focus, directions = compass } = {}
) {
  const figure = document.createElement("figure");
  figure.className = "review-board";
  const escape = s =>
    s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const caption = document.createElement("figcaption");
  caption.textContent = title;
  figure.append(caption);
  figure.insertAdjacentHTML(
    "beforeend",
    caseBoard(c, escape, () => "")
  );
  const key = document.createElement("div");
  key.className = "review-key";
  const byPalace = new Map();
  for (const [n, label, tone] of marks) {
    if (!byPalace.has(n))
      byPalace.set(n, { labels: [], tone: tone ?? byPalace.size + 1 });
    byPalace.get(n).labels.push(label);
  }
  for (const [n, { labels, tone }] of byPalace) {
    const item = document.createElement(focus ? "button" : "span");
    const cell = figure.querySelector('[data-slot="' + n + '"]');
    const index = String(tone);
    item.dataset.tone = cell.dataset.tone = index;
    item.textContent = labels.join("、") + " · " + directions[n];
    // 只由当前问事盘显式接入。教材、印件及生时图例保持静态。
    if (focus) {
      item.type = "button";
      item.dataset.reviewPalace = String(n);
      item.setAttribute("aria-controls", "palaceInfo");
      item.setAttribute(
        "aria-label",
        item.textContent + "，回看" + c.cells[n].name + "宫"
      );
      item.onclick = () => {
        if (item.isConnected && !item.closest("details:not([open])")) focus(n);
      };
    }
    cell.querySelector(".qf-note").textContent = item.textContent;
    key.append(item);
  }
  figure.append(key);
  return figure;
}
