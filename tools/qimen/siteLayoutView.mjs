import { appendLayoutRemedy } from "./layoutRemedyView.mjs";
import { afterOpposite } from "./opposite.mjs";
import { siteLayouts, noSiteChoice } from "./shift.mjs";
import { boardGrid } from "./electionView.mjs";
import { compass } from "../../shared/qimenFace.ts";
import { stemPairs } from "./combinations.mjs";

import { names } from "./patternBook.mjs";

// toggle 可能把连续收展合成一次，且晚于首次布局。只观察当前栏的 open 变化。
export function watchLayoutPanel(root, onClose, onOpen) {
  const observer = new MutationObserver(changes => {
    // 再次从无 open 属性变成展开，说明其间收起过。重写同一个属性不算。
    const reopened = changes.slice(1).some(change => change.oldValue === null);
    if (!root.open || reopened) onClose();
    else if (changes[0].oldValue === null) onOpen?.();
  });
  observer.observe(root, {
    attributeFilter: ["open"],
    attributeOldValue: true,
  });
  return observer;
}

// 收起外层择吉或试排栏时，内层详情仍然保持展开。保留选印内容，拒绝迟到的操作。
export function layoutActionAvailable(control) {
  return (
    control.isConnected &&
    !control.closest("[hidden],details:not([open])") &&
    control.ownerDocument.querySelectorAll(
      "#manual[open],#shift[open],#election[open]"
    ).length === 1
  );
}

// 格名只供核对。寄干配对不代替主格，也不据名称判断可取。
export function describeLayout(cell) {
  return (
    cell.direction +
    cell.door +
    "门　" +
    cell.god +
    " · 天" +
    cell.star +
    " · " +
    stemPairs(cell)
      .map(
        (pair, i) =>
          (i ? "寄干" : "主格") +
          pair[0] +
          "加" +
          pair[1] +
          "（" +
          names[pair][0][0] +
          "）"
      )
      .join("、")
  );
}

// 用户口授的现场举例。原盘符号不变，例子不自动填入本次记录。
export function noteFor(cell) {
  const examples = [];
  if (["腾蛇", "螣蛇", "騰蛇"].includes(cell.god))
    examples.push("有用玉如意取象化腾蛇的做法。");
  if ((cell.sky + cell.ground).includes("庚"))
    examples.push("另有借《金刚经》取象化庚的做法。");
  const label = document.createElement("label");
  label.textContent = cell.direction + cell.door + "门 · 现场用物与取用理由";
  if (examples.length) {
    const small = document.createElement("small");
    small.textContent = "现场个案　" + examples.join("");
    label.append(small);
  }
  const box = document.createElement("textarea");
  box.rows = 2;
  box.maxLength = 160;
  box.autocomplete = "off";
  box.placeholder = "仅记本次。切换方案或关页即清空。";
  label.append(box);
  return label;
}

// 只在手选局的现场对照中显示，换盘后释放本次选项。
export function showSiteLayout(root, c, steps, reference = null) {
  root.oninput = null;
  root.replaceChildren();
  root.hidden = true;
  if (!c) return false;
  const initial = siteLayouts(c, { onSite: true });
  if (!initial) return false;
  root.hidden = false;
  root.innerHTML = `<h3>按现场位置布局</h3>
    <p>休门在${initial.home.direction}，生门在${initial.life.direction}。可只看休门，也可兼看生门。两个门按同一方向、相同步数转动。</p>
    <label><input type="checkbox" class="with-life">兼看生门</label>
    <fieldset><legend>勾选有橱柜等可摆放位置的方位</legend>
    <div class="site-directions">${[1, 8, 3, 4, 9, 2, 7, 6].map(n => `<label><input type="checkbox" value="${n}">${compass[n]}</label>`).join("")}</div></fieldset>
    <div role="status"></div><div class="site-options"></div>`;
  const status = root.querySelector('[role="status"]'),
    out = root.querySelector(".site-options");
  // 只沿用预选的用门，现场有哪些位置仍须重新勾选。
  root.querySelector(".with-life").checked = reference?.withLife ?? false;
  function render() {
    out.replaceChildren();
    const places = Array.from(
      root.querySelectorAll("fieldset input:checked"),
      el => Number(el.value)
    );
    const withLife = root.querySelector(".with-life").checked;
    if (places.length < (withLife ? 2 : 1)) {
      status.textContent = withLife
        ? "兼看生门须有两个可摆放的位置。"
        : "请选择现场可摆放的方位。";
      return;
    }
    const { options } = siteLayouts(c, { onSite: true, places, withLife });
    if (!options.length) {
      status.textContent = "所选位置没有符合条件的排法。" + noSiteChoice;
      return;
    }
    status.textContent = "以下只对照位置，格局与物件须现场核实。";
    const list = document.createElement("div"),
      detail = document.createElement("div");
    list.className = "shift-list";
    const view = i => {
      const { board, rest, second, caution } = options[i];
      if (list.children[i].getAttribute("aria-pressed") === "true") return;
      if (reference)
        status.textContent =
          reference.delta === options[i].delta &&
          reference.withLife === withLife
            ? "转向、用门均与预选一致，仍须核实格局、对宫和物件。"
            : "本次转向或用门与预选不同，请按当前方案重新核实。";
      Array.from(list.children).forEach((b, j) =>
        b.setAttribute("aria-pressed", String(i === j))
      );
      detail.innerHTML = `<p>${describeLayout(rest)}</p>${second ? `<p>${describeLayout(second)}</p>` : ""}
        ${caution ? `<strong>${caution}</strong>` : ""}
        ${boardGrid(board, rest.n, true)}`;
      if (second)
        detail
          .querySelector(`[data-slot="${second.n}"]`)
          .classList.add("site-life");
      appendLayoutRemedy(
        detail,
        board,
        second ? [rest.n, second.n] : [rest.n],
        second ? "休生两门" : "休门"
      );
      afterOpposite(detail, options[i].opposite, () => {
        const notes = document.createElement("div");
        notes.className = "shift-place";
        notes.append(noteFor(rest));
        if (second) notes.append(noteFor(second));
        return notes;
      });
    };
    options.forEach(({ delta, rest, second }, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent =
        (delta ? steps(delta) : "原位") +
        " · " +
        rest.direction +
        "休门" +
        (second ? " · " + second.direction + "生门" : "");
      b.onclick = () => {
        if (layoutActionAvailable(b) && out.contains(b)) view(i);
      };
      list.append(b);
    });
    out.append(list, detail);
    const preferred = reference
      ? options.findIndex(
          o => o.delta === reference.delta && withLife === reference.withLife
        )
      : 0;
    if (preferred >= 0) view(preferred);
    else
      status.textContent =
        "当前条件与预选不同。请复核方位和用门，或另选下方方案。";
  }
  root.oninput = e => {
    if (e.target.matches("input[type=checkbox]")) render();
  };
  render();
  return true;
}
