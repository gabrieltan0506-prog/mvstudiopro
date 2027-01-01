import { appendLayoutRemedy } from "./layoutRemedyView.mjs";
import { afterOpposite, oppositeReview } from "./opposite.mjs";
import { transferSchedule, transferRefs } from "./periodEnvironment.mjs";
import { turnComparison } from "./turnComparison.mjs";
import { clockwise, noSiteChoice, turnLabel as steps } from "./shift.mjs";
import { manualChart } from "./chart.mjs";
import { layoutWindow } from "./election.mjs";
import { replayBoard } from "./manualView.mjs";
import { objectName } from "./voidPractice.mjs";
import { siteNotes } from "./siteNotes.mjs";
import { stemPairs } from "./combinations.mjs";
import { boardGrid } from "./electionView.mjs";
import { currentAudit } from "./layoutAuditView.mjs";
import { sitePlanView } from "./layoutMonth.mjs";
import {
  showSiteLayout,
  watchLayoutPanel,
  noteFor,
  layoutActionAvailable,
} from "./siteLayoutView.mjs";
import { layoutExecution, layoutDeadline } from "./layoutExecution.mjs";
import { shiftReview } from "./shift.mjs";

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
  const sourceCells = [...new Set([original.day, original.hour])].map(
    n => original.cells[n]
  );
  const xin = sourceCells
    .filter(c => (c.sky + c.ground).includes("辛"))
    .map(c => c.direction);
  const symbols = sourceCells.map(c => c.sky + c.ground).join("");
  for (const note of siteNotes(symbols)) {
    const prompt = document.createElement("p");
    prompt.dataset.source = note.id;
    prompt.textContent =
      (note.id === "马4" ? "原宫见辛的方位为" + xin.join("、") + "。" : "") +
      note.text;
    const cite = document.createElement("small");
    cite.textContent = "马氏　" + note.reference;
    prompt.append(document.createElement("br"), cite);
    node.append(prompt);
  }
  const schedule = document.createElement("p");
  schedule.className = "transfer-schedule";
  schedule.textContent = transferSchedule + " " + transferRefs;
  node.append(schedule);
  const objects = [];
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
    objects.push({ input, result, from, to });
    label.append(input);
    node.append(label, result);
  }
  // W03 第 280–283 段。两宫联动，未核齐实物不单列一处摆放动作。
  const label = document.createElement("label");
  const verified = document.createElement("input");
  verified.type = "checkbox";
  verified.autocomplete = "off";
  label.append(
    verified,
    same ? "已在原方核实这件物品" : "已在两个原方分别核实对应物品"
  );
  node.append(label);
  function render() {
    const filled = objects.every(o => objectName(o.input.value));
    verified.disabled = !filled;
    const ready = filled && verified.checked;
    for (const { input, result, from, to } of objects) {
      const item = objectName(input.value);
      result.textContent = ready
        ? `${from.direction}的「${item}」留在原处。若现场复核通过，另取同类的「${item}」放在${to.direction}。`
        : filled
          ? "请先确认已在现场核实，未确认前不摆放。"
          : item
            ? "另一宫的对应物尚未核实，两宫先不摆放。"
            : "对应物未核实，先不摆放。";
    }
  }
  node.oninput = event => {
    if (event.target !== verified) verified.checked = false;
    render();
  };
  render();
  return node;
}

// 主格和休门单布共用原预选时段，实际开局时刻以复排盘为准。
function openingText(time, entry) {
  const selected = time.replace("T", " ");
  return entry
    ? "整月预选 · " + layoutWindow(entry.time) + "　选定开局 " + selected
    : selected;
}

// 仅解释已经排除的转向。对宫待核不能充当转向被排除的原因。
function showUnmoved(root, { unmoved, trials, focus }) {
  appendLayoutRemedy(root, unmoved, unmoved.affected, "原位复核");
  const details = document.createElement("details");
  details.className = "shift-rejected";
  const title = document.createElement("summary");
  title.textContent = "七个转向分别为何未通过";
  const list = document.createElement("ul");
  for (const b of [...trials].sort(
    (a, b) => clockwise(a.delta) - clockwise(b.delta)
  )) {
    const target = b.cells[b[focus]];
    const reasons = [];
    if (!b.inRange) reasons.push("超出用门限方");
    for (const n of b.affected) {
      const x = b.cells[n];
      const limits = [...x.labels, ...x.blocks];
      if (limits.length) reasons.push(x.direction + limits.join("、"));
    }
    if (!b.supports) reasons.push("时宫未生本人宫");
    reasons.push(...b.patterns);
    const line = document.createElement("li");
    line.textContent =
      steps(b.delta) +
      " · " +
      target.direction +
      target.door +
      "门　" +
      reasons.join("，") +
      "。";
    list.append(line);
  }
  details.append(title, list);
  root.append(details);
}

export function bindShift($, escape) {
  const root = $("#shift"),
    ju = $("#shiftJu"),
    preview = $("#shiftBoard"),
    focus = $("#shiftFocus"),
    site = $("#shiftSite"),
    execution = $("#layoutExecution"),
    finish = $("#layoutFinish"),
    finishError = $("#layoutFinishError"),
    finishDay = $("#layoutFinishDay"),
    layout = $("#siteLayout"),
    good = $("#shiftGood"),
    run = $("#shiftRun"),
    out = $("#shiftResult"),
    note = $("#shiftNote");
  let current, originalTimeBoard, plan;
  // 现场只审核完成期限。不得用完成时刻替换开局时间再排盘。
  function executionReady() {
    finishDay.textContent = finishError.textContent = "";
    if (execution.hidden) return true;
    try {
      const { day } = layoutExecution(current.time, finish.value);
      finishDay.textContent =
        "第 " +
        day +
        " 天 · 沿用开局时的" +
        current.dun +
        "遁" +
        current.ju +
        "局，仍须核对现场。";
      return true;
    } catch (e) {
      finishError.textContent = e.message;
      return false;
    }
  }
  function resetExecution() {
    const enabled = current && (current.manual || plan);
    execution.hidden = !enabled;
    $("#shiftSiteLabel").textContent = enabled
      ? "已核对布完时间及实际使用场所"
      : "已按实际使用场所的现场时间起局";
    $("#layoutLimit").textContent = enabled ? layoutDeadline(current.time) : "";
    finish.min = finish.value = enabled ? current.time : "";
    finish.max = enabled ? layoutExecution(current.time).latest : "";
  }
  function reviewPlan(selection) {
    if (!current || root.hidden || !root.open) return;
    plan = selection;
    resetExecution();
    site.checked = false;
    refresh();
  }
  function planned() {
    focus.parentNode.hidden = true;
    good.parentNode.hidden = true;
    run.hidden = true;
    const cancel = document.createElement("button");
    cancel.type = "button";
    const source =
      plan.kind === "now"
        ? current.manual
          ? "自选局布局"
          : "按时原局布局"
        : "整月预选";
    cancel.textContent = "退出" + source + "，恢复原用神复核";
    cancel.onclick = () => {
      if (layout.contains(cancel)) switchBoard();
    };
    layout.hidden = false;
    layout.append(cancel);
    try {
      const { board, page, bridge, hold } =
        plan.kind === "now"
          ? currentAudit(current, plan)
          : sitePlanView(current, plan);
      note.textContent =
        (plan.kind === "now"
          ? source + " · " + openingText(current.time)
          : openingText(current.time, plan.entry)) +
        "　" +
        steps(plan.entry.delta) +
        "。请核对布完时间和可摆放位置。";
      layout.append(page);
      if (hold) {
        const warning = document.createElement("p");
        warning.className = "bridge-hold";
        warning.textContent = hold;
        layout.append(warning);
        return;
      }
      if (!site.checked) return;
      const positions = [...new Set([board.day, board.hour])];
      const review = oppositeReview(
        board,
        bridge ? [...positions, bridge] : positions
      );
      // 对宫复核只开放现场记录，不解除原局、转后和取用方本身的限制。
      const limits = [
        ...(plan.entry.limits ?? []),
        ...positions.flatMap(n => {
          const cell = board.cells[n];
          return cell.labels.map(label => cell.direction + label);
        }),
      ];
      afterOpposite(layout, review, () => {
        const notes = document.createElement("div");
        notes.className = "shift-place";
        if (limits.length) {
          const warning = document.createElement("p");
          warning.className = "warn";
          warning.textContent =
            "本盘仍有" + limits.join("、") + "。仅作现场记录，暂不摆放。";
          notes.append(warning);
        }
        for (const n of positions) notes.append(noteFor(board.cells[n]));
        if (bridge) {
          const title = document.createElement("strong");
          title.textContent = "通关宫 · 另核现场位置及对宫";
          notes.append(title, noteFor(board.cells[bridge]));
        }
        return notes;
      });
    } catch (e) {
      note.textContent = e.message;
      site.checked = false;
    }
  }
  function refresh() {
    site.disabled = !executionReady();
    if (site.disabled) site.checked = false;
    out.replaceChildren();
    good.checked = false;
    good.disabled = true;
    run.disabled = true;
    note.textContent = "";
    const restPlan =
      plan?.kind === "rest" || plan?.kind === "restNow" ? plan : null;
    const showLayout = showSiteLayout(
      layout,
      site.checked && (!plan || restPlan)
        ? restPlan && !current.manual
          ? manualChart(current.time, current.ju)
          : current
        : null,
      steps,
      restPlan
    );
    good.parentNode.hidden = showLayout;
    run.hidden = showLayout;
    if (!current) return;
    if (plan && !restPlan) return planned();
    const c = current;
    const day = c.locate(c.pillars[2][0]),
      hour = c.locate(c.pillars[3][0]);
    const single = day === hour;
    focus.parentNode.hidden = single;
    if (single) focus.value = "hour";
    const cell = c.cells[focus.value === "day" ? day : hour];
    const hourly = restPlan?.kind === "rest" && !restPlan.entry;
    const selected = openingText(c.time, restPlan?.entry);
    const text =
      (hourly ? "选定开局 " + selected + "\n" : "") +
      (c.manual ? "自选局　" : "按时原局　") +
      c.dun +
      "遁" +
      c.ju +
      "局　" +
      (hourly ? "" : selected + "　") +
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
    if (!site.checked || showLayout) {
      note.textContent = restPlan
        ? text +
          (restPlan.kind === "restNow"
            ? "此刻布局 · "
            : restPlan.entry
              ? ""
              : "\n逐时预选\n") +
          restPlan.label +
          "。现场请重新勾选可摆方位。"
        : text;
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
  function switchBoard() {
    // 新盘本身会撤掉旧确认，之前的收起动作不能再清除刚带入的方案。
    panelChanges.takeRecords();
    plan = null;
    const original = originalTimeBoard;
    current = null;
    preview.replaceChildren();
    site.checked = false;
    focus.value = "hour";
    try {
      if (original) {
        current = ju.value
          ? manualChart(original.time, Number(ju.value), original.method)
          : original;
        if (current.manual)
          preview.innerHTML = replayBoard(current, "布局用盘", escape);
      }
    } catch (e) {
      current = null;
      resetExecution();
      refresh();
      note.textContent = e.message;
      return;
    }
    resetExecution();
    refresh();
  }
  function reset(c) {
    originalTimeBoard = c;
    ju.replaceChildren();
    if (c) {
      ju.add(new Option("按时原局 · " + c.dun + "遁" + c.ju + "局", ""));
      for (let i = 1; i <= 9; i++)
        ju.add(new Option("自选 · " + c.dun + "遁" + i + "局", String(i)));
    }
    root.hidden = !c;
    switchBoard();
  }
  root.addEventListener("input", e => {
    if (out.contains(e.target) || layout.contains(e.target)) return;
    if (e.target === ju) return switchBoard();
    if (e.target === finish) site.checked = false;
    if (e.target === good) {
      out.replaceChildren();
      run.disabled = !(good.checked && site.checked && !good.disabled);
    } else refresh();
  });
  const panelChanges = watchLayoutPanel(root, () => reset(originalTimeBoard));
  run.onclick = () => {
    if (
      !current ||
      root.hidden ||
      !root.open ||
      !site.checked ||
      !executionReady() ||
      !good.checked ||
      good.disabled
    ) {
      out.replaceChildren();
      return;
    }
    // 换盘、换用神或撤回确认时已清空。重复查看不要重置所选方位和实物。
    if (out.querySelector(".shift-list, .shift-rejected")) return;
    out.replaceChildren();
    const review = shiftReview(current, {
      onSite: site.checked,
      favorable: good.checked,
      focus: focus.value,
    });
    const { original, choices, reason } = review;
    if (reason || !choices.length) {
      out.textContent =
        reason ||
        "各个方向复核后，没有可取的转法。保留原盘，不另作布置。" + noSiteChoice;
      if (review.unmoved) showUnmoved(out, review);
      return;
    }
    const list = document.createElement("div"),
      detail = document.createElement("div");
    list.className = "shift-list";
    const show = (board, i) => {
      if (list.children[i].getAttribute("aria-pressed") === "true") return;
      const el = original.cells[original[review.focus]];
      const dest = board.cells[board[review.focus]];
      for (const [j, b] of [...list.children].entries())
        b.setAttribute("aria-pressed", String(i === j));
      detail.innerHTML = `<h3>${steps(board.delta)}　·　${el.name}至${dest.name}</h3>
        <p>${heading(board)}。${board.day === board.hour ? "日、时两干随同一宫转动。" : "转后事情宫生本人宫。"}</p>
        <p>原物留在原处。从常用空间中心量方位，按原宫符号核对实物。下面只做试转，切换方案会清空物件。</p>
        <details class="before"><summary>对照${current.manual ? "自选局" : "原盘"}　·　${heading(original)}</summary>${boardGrid(original, review.n, true)}</details>
        <h4>试转盘　·　${dest.direction}${dest.door}门　<small>暗干随转，空亡与马星留在原方</small></h4>
        ${boardGrid(board, board[review.focus], true)}`;
      detail.append(turnComparison(original, board));
      appendLayoutRemedy(detail, board);
      afterOpposite(detail, board.opposite, () => placement(original, board));
    };
    choices.forEach((b, i) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent =
        steps(b.delta) +
        " · " +
        place(b, b[review.focus]) +
        (b.opposite.pending ? " · 先解对宫" : "");
      button.onclick = () => {
        if (layoutActionAvailable(button) && out.contains(button)) show(b, i);
      };
      list.append(button);
    });
    out.append(list, detail);
    show(choices[0], 0);
  };
  return { reset, reviewPlan };
}
