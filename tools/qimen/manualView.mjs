import { hiddenRepeatNote } from "./patternReview.mjs";
import { rolePositions } from "./rolePosition.mjs";
import { watchLayoutPanel } from "./siteLayoutView.mjs";
import { bindPlan } from "./layoutPlan.mjs";
import { chart, manualChart, qimenLabels } from "./chart.mjs";
import { faceLines, edgeLabels, horseLabel } from "../../shared/qimenFace.ts";
import { coloredStems } from "../../shared/qimenInk.ts";
import { coloredSymbol } from "./electionView.mjs";

// 复盘只显示该时刻的盘。问事人物、应期和择吉仍读取原盘。
export function replayBoard(c, label, text) {
  const yin = c.method === "yinpan";
  const repeat = hiddenRepeatNote(c);
  const squares = [4, 9, 2, 3, 5, 7, 8, 1, 6].map(n => {
    const content =
      n === 5
        ? coloredStems(c.center)
        : faceLines(c.cells[n], yin && n === c.chief, text, {
            yin,
          });
    return `<div data-slot="${n}">${content}</div>`;
  });
  const roles = yin
    ? rolePositions(c)
        .map((r, i) =>
          text(
            (i ? "时干" : "日干") + r.stem + "（" + r.via + "）" + r.position
          )
        )
        .join("<br>")
    : "";
  return `<div class="replay-sheet">
    <h3>${label}　${c.dun}遁${c.ju}局</h3>
    <div class="replay-grid" data-face="${yin ? "yinpan" : "plain"}">${squares.join("")}${yin ? edgeLabels(c) : ""}${horseLabel(Object.values(c.cells))}</div>
    ${roles ? `<p class="replay-roles">${roles}</p>` : ""}
    <p>值符${coloredSymbol(c.cells[c.chief].star, true)}　值使${coloredSymbol(c.cells[c.gate].door)}${c.patterns.length ? "　" + text(c.patterns.join("、")) : ""}</p>
    ${repeat ? `<p data-hidden-repeat><strong>暗干伏吟。</strong>${text(repeat)}</p>` : ""}
  </div>`;
}

export function bindManual($, text, reviewPlan) {
  const root = $("#manual"),
    ju = $("#manualJu"),
    use = $("#useManual"),
    status = $("#manualBasis"),
    out = $("#manualResult");
  let original;
  // details 的 toggle 事件晚于 open 状态变化。切换入口后不能再接受上一栏的点击。
  const canEnter = () =>
    root.open &&
    original?.method === "yinpan" &&
    !$("#election").open &&
    !$("#shift").open &&
    !$("#shift").hidden;
  const { reset: resetPlan, refresh } = bindPlan(
    $,
    (time, n, plan, sourceTime) => {
      if (!canEnter()) return;
      if (
        sourceTime &&
        (original.time !== sourceTime || $("#time").value !== sourceTime)
      )
        return;
      if (sourceTime === time) {
        // 同局数仍是按时原局，保留问时及秒数，不走整月改时流程。
        enterSite(n === original.ju ? "" : String(n));
        reviewPlan(plan);
        return;
      }
      // 时间框用方向键回到整分会保留 :00，问时框会自动省去零秒。
      const target = time.replace(/(T\d{2}:\d{2}):00$/, "$1");
      $("#time").value = target;
      $("#time").dispatchEvent(new Event("input", { bubbles: true }));
      if (original?.time !== target || original.method !== "yinpan") return;
      if ($("#shift").hidden) return;
      enterSite(n === original.ju ? "" : String(n));
      if (plan) reviewPlan(plan);
    }
  );
  for (let n = 1; n <= 9; n++) ju.add(new Option(n + " 局", String(n)));
  function clear() {
    resetPlan(null);
    ju.value = "";
    use.hidden = true;
    out.replaceChildren();
  }
  function render() {
    use.hidden = true;
    out.replaceChildren();
    if (!original || !root.open || !ju.value) return;
    try {
      const c = manualChart(original.time, Number(ju.value), original.method);
      if (
        c.dun !== original.dun ||
        c.pillars.join("") !== original.pillars.join("")
      )
        throw Error("时间或排法已变，请重新选局。");
      out.innerHTML =
        replayBoard(original, "原局", text) + replayBoard(c, "自选局", text);
      use.hidden = original.method !== "yinpan" || $("#shift").hidden;
    } catch (e) {
      out.textContent = e.message;
    }
  }
  use.onclick = () => {
    if (use.hidden || !ju.value || !canEnter()) return;
    enterSite(ju.value);
  };
  function enterSite(n) {
    root.open = false;
    $("#shift").open = true;
    const picker = $("#shiftJu");
    picker.value = n;
    picker.dispatchEvent(new Event("input", { bubbles: true }));
    picker.focus();
    $("#shift").scrollIntoView({ block: "start" });
  }
  ju.addEventListener("change", render);
  $("#manualReset").onclick = () => {
    clear();
    resetPlan(original);
    ju.focus();
  };
  // 单纯展开只补画此刻候选，保留刚选的月份和已经启动的筛选。
  watchLayoutPanel(
    root,
    () => {
      clear();
      resetPlan(original);
    },
    refresh
  );
  root.ontoggle = () => {
    if (root.open) {
      $("#shift").open = false;
      $("#election").open = false;
    }
  };
  return (time, method) => {
    clear();
    original = null;
    status.textContent = "";
    ju.disabled = true;
    if (!time) return;
    try {
      original = chart(time, method);
      status.textContent = [
        time.replace("T", " "),
        qimenLabels[method],
        original.dun + "遁" + original.ju + "局",
        original.pillars.join(" "),
      ].join("　");
      ju.disabled = false;
      resetPlan(original);
    } catch (e) {
      status.textContent = e.message;
    }
  };
}
