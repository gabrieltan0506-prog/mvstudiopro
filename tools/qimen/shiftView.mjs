import { stemPairs } from "./combinations.mjs";
import { boardGrid } from "./electionView.mjs";
import { shiftReview } from "./shift.mjs";

const steps = delta =>
  delta === 4
    ? "对转四步"
    : (delta > 0 ? "顺转" : "逆转") + "〇一二三"[Math.abs(delta)] + "步";
const place = (board, n) =>
  board.cells[n].name + "（" + board.cells[n].direction + "）";
const heading = b =>
  b.day === b.hour
    ? "本人、事情同在" + place(b, b.day) + "，只看一宫"
    : "本人在" + place(b, b.day) + "，事情在" + place(b, b.hour);

// 仅记录本次现场核对的物件，不从出生盘猜物，也不写入存储。
function placement(original, board) {
  const node = document.createElement("div");
  node.className = "shift-place";
  const same = board.day === board.hour;
  for (const role of same ? ["day"] : ["day", "hour"]) {
    const from = original.cells[original[role]];
    const to = board.cells[board[role]];
    const label = document.createElement("label");
    const input = document.createElement("textarea");
    const result = document.createElement("p");
    label.textContent =
      (same ? "本人和事情" : role === "day" ? "本人" : "事情") +
      "　" +
      from.direction +
      " → " +
      to.direction +
      "　" +
      from.door +
      "门 · " +
      from.star +
      " · " +
      from.god +
      " · " +
      stemPairs(from).join("、");
    input.placeholder = "现场核实的物件";
    input.rows = 2;
    input.maxLength = 36;
    input.autocomplete = "off";
    result.setAttribute("aria-live", "polite");
    const render = () => {
      const item = input.value.trim();
      result.textContent = item
        ? `${from.direction}的「${item}」留在原处。若现场复核通过，另取同类的「${item}」放在${to.direction}。`
        : "对应物未核实，先不摆放。";
    };
    input.oninput = render;
    render();
    label.append(input);
    node.append(label, result);
  }
  return node;
}

export function bindShift($) {
  const root = $("#shift"),
    focus = $("#shiftFocus"),
    site = $("#shiftSite"),
    good = $("#shiftGood"),
    run = $("#shiftRun"),
    out = $("#shiftResult"),
    note = $("#shiftNote");
  let current;
  function refresh() {
    out.replaceChildren();
    good.checked = false;
    good.disabled = true;
    run.disabled = true;
    note.textContent = "";
    if (!current) return;
    const c = current;
    const day = c.locate(c.pillars[2][0]),
      hour = c.locate(c.pillars[3][0]);
    const single = day === hour;
    focus.parentNode.hidden = single;
    if (single) focus.value = "hour";
    const cell = c.cells[focus.value === "day" ? day : hour];
    const text =
      c.time.replace("T", " ") +
      "　" +
      c.pillars[2] +
      "日　" +
      c.pillars[3] +
      "时　" +
      (single
        ? "本人和事情同在" + cell.name + "，只看一宫。"
        : "本人在" +
          c.cells[day].name +
          "，事情在" +
          c.cells[hour].name +
          "。") +
      "用神取" +
      cell.name +
      cell.door +
      "门，" +
      stemPairs(cell)
        .map(pair => pair[0] + "加" + pair[1])
        .join("、") +
      "。";
    if (!site.checked) {
      note.textContent = text;
      return;
    }
    const check = shiftReview(c, {
      onSite: true,
      focus: focus.value,
    });
    note.textContent =
      text +
      (check.awaitingReview
        ? cell.door === "景"
          ? "景门中性，须另核所办事项。"
          : ""
        : check.reason);
    good.disabled = !check.awaitingReview;
  }
  function reset(c) {
    current = c;
    root.hidden = !c;
    site.checked = false;
    focus.value = "hour";
    refresh();
  }
  root.addEventListener("input", e => {
    if (out.contains(e.target)) return;
    if (e.target === good) {
      out.replaceChildren();
      run.disabled = !(good.checked && site.checked && !good.disabled);
    } else refresh();
  });
  root.ontoggle = () => {
    if (!root.open) reset(current);
  };
  run.onclick = () => {
    out.replaceChildren();
    if (
      !current ||
      root.hidden ||
      !root.open ||
      !site.checked ||
      !good.checked ||
      good.disabled
    )
      return;
    const review = shiftReview(current, {
      onSite: site.checked,
      favorable: good.checked,
      focus: focus.value,
    });
    const { original, choices, reason } = review;
    if (reason || !choices.length) {
      out.textContent =
        reason || "各个方向复核后，没有可取的转法。保留原盘，不另作布置。";
      return;
    }
    const list = document.createElement("div"),
      detail = document.createElement("div");
    list.className = "shift-list";
    const show = (board, i) => {
      const el = original.cells[original[review.focus]];
      const dest = board.cells[board[review.focus]];
      for (const [j, b] of [...list.children].entries())
        b.setAttribute("aria-pressed", String(i === j));
      detail.innerHTML = `<h3>${steps(board.delta)}　·　${el.name}至${dest.name}</h3>
        <p>${heading(board)}。${board.day === board.hour ? "日、时两干随同一宫转动。" : "转后事情宫生本人宫。"}</p>
        <p>原物留在原处。从常用空间中心量方位，按原宫符号核对实物。下面只做试转，切换方案会清空物件。</p>
        <details class="before"><summary>对照原盘　·　${heading(original)}</summary>${boardGrid(original, review.n, true)}</details>
        <h4>试转盘　·　${dest.direction}${dest.door}门　<small>外沿为原盘暗干</small></h4>
        ${boardGrid(board, board[review.focus], true, original)}`;
      detail.append(placement(original, board));
    };
    choices.forEach((b, i) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = steps(b.delta) + " · " + place(b, b[review.focus]);
      button.onclick = () => show(b, i);
      list.append(button);
    });
    out.append(list, detail);
    show(choices[0], 0);
  };
  return reset;
}
