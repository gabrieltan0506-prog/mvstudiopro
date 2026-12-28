import { mainPair, pairUses } from "./layoutPairs.mjs";
import { names } from "./patternBook.mjs";
import { boardGrid } from "./electionView.mjs";

function line(parent, tag, text, cls) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  el.textContent = text;
  parent.append(el);
  return el;
}
// 只标日时用神宫的主干格名，兼格和寄干不能替代主格。
export function layoutFace(page, board, r) {
  const face = line(page, "div", "", "pair-face");
  face.insertAdjacentHTML("beforeend", boardGrid(board, null, true));
  const text = line(face, "div", "", "pair-explain");
  for (const role of r.roles) {
    const x = board.cells[role.n],
      main = mainPair(x);
    const label =
      board.day === board.hour
        ? "日时同宫"
        : board.day === role.n
          ? "日干"
          : "时干";
    const pair = role.pair;
    const cell = face.querySelector('[data-slot="' + role.n + '"]');
    if (main) {
      cell.classList.add("is-target");
      line(cell, "span", main, "pair-name");
    }
    const area = line(text, "div", "", "pair-role");
    line(
      area,
      "small",
      label +
        "　·　" +
        x.direction +
        "　/　" +
        x.door +
        "门　·　" +
        x.god +
        "　·　天" +
        x.star
    );
    line(
      area,
      "h3",
      pair[0] + "＋" + pair[1] + "　" + (main || names[pair][0][0])
    );
    if (main) {
      const [, meaning, use] = pairUses[pair];
      line(area, "p", meaning + "。格象涉及" + use + "。");
      const more = role.names.filter(n => n !== main);
      if (more.length) line(area, "p", "兼见　" + more.join("、"));
    } else line(area, "p", "此宫未合主干吉格与三吉门，另作对照。");
    const opposite = r.opposite.find(o => o.n === role.n);
    line(
      area,
      "p",
      (role.outside ? "不在可摆放方位　·　" : "") +
        (x.labels.length ? "本宫　" + x.labels.join("、") : "本宫无四害") +
        "　·　" +
        "对宫" +
        opposite.text.split("的对宫")[1],
      "pair-limit"
    );
  }
  if (r.limits.length)
    line(text, "p", "另核　" + r.limits.join("、"), "pair-limit");
  if (r.middle.length) {
    // 选印页没有下方的逐宫明细。每个备选方须能看出本宫和对宫分别卡在哪里。
    const bridge = line(
      text,
      "div",
      "通关　" + r.middle[0].path,
      "pair-bridge"
    );
    for (const m of r.middle) {
      const x = board.cells[m.n];
      const checks = [
        x.direction + x.door + "门（" + m.state + "）",
        ...x.labels,
        ...m.issues,
        "对宫" + m.opposite.text.split("的对宫")[1],
      ];
      line(
        bridge,
        "p",
        checks.join(" · "),
        m.state === "通关待审" ? "" : "pair-limit"
      );
    }
  }
}
