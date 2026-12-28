import { layoutDeadline } from "./layoutExecution.mjs";
import { layoutWindow } from "./election.mjs";
import { boardGrid } from "./electionView.mjs";
import { mainPair } from "./layoutPairs.mjs";
import { gateMatch } from "./layoutAudit.mjs";
import { compareRoles } from "./turnComparison.mjs";
import { turnLabel } from "./shift.mjs";

export const printableTurn = r =>
  Boolean(
    r.delta &&
      gateMatch(r) &&
      r.status === "组合待审" &&
      !r.roles.some(x => x.marks.length) &&
      !r.opposite.some(o => o.required.length)
  );

function put(root, tag, text = "") {
  const el = document.createElement(tag);
  el.textContent = text;
  root.append(el);
  return el;
}
function column(root, title, b) {
  const col = put(root, "div");
  put(col, "b", title);
  col.insertAdjacentHTML("beforeend", boardGrid(b, b.day, true));
  col.querySelector('[data-slot="' + b.hour + '"]').classList.add("is-target");
  for (const n of new Set([b.day, b.hour])) {
    const x = b.cells[n],
      opp = b.cells[10 - n];
    const label = b.day === b.hour ? "日时" : b.day === n ? "日干" : "时干";
    put(
      col,
      "strong",
      label +
        " · " +
        x.direction +
        x.door +
        "门　" +
        x.sky[0] +
        "＋" +
        x.ground[0] +
        (mainPair(x) ? "　" + mainPair(x) : "")
    );
    put(
      col,
      "p",
      [x.god, "天" + x.star, "暗干" + x.shiftedOuter].join(" · ") +
        "　" +
        (x.labels.join("、") || "无四害")
    );
    put(
      col,
      "p",
      "对宫" + opp.direction + " · " + (opp.labels.join("、") || "无四害")
    );
  }
}
// 屏幕可并看待解盘。这里只画宫位，不授予选印或现场布局资格。
export function turnColumns(grid, r, base, before, after) {
  const same = r.original === r.ju;
  const nums = "〇一二三四五六七八九";
  const ju = i => r.dun + "遁" + nums[i] + "局";
  if (!same) column(grid, "01　原局　" + ju(r.original), base);
  column(grid, (same ? "01　原局" : "02　自选") + "　" + ju(r.ju), before);
  if (r.delta)
    column(
      grid,
      (same ? "02" : "03") + "　" + turnLabel(r.delta) + "　" + ju(r.ju),
      after
    );
}
// 改局数与顺转分成两步。只在同一局数内校验符号随转，转后重验各方。
export function turnSheet(r, base, before, after) {
  if (!printableTurn(r)) throw Error("此盘仍有待核条件，请查看单盘明细。");
  compareRoles(before, after);
  const page = document.createElement("article");
  page.className = "layout-sheet turn-sheet";
  const head = put(page, "div");
  const time = r.endExclusive ? layoutWindow(r.time) : r.time.replace("T", " ");
  put(head, "b", "自选布局　·　转宫对照");
  put(
    head,
    "span",
    "开局 " + time + "　北京时间　｜　" + after.pillars.join("　")
  );
  turnColumns(put(page, "div"), r, base, before, after);
  const steps = put(page, "div");
  const origins = [...new Set([before.day, before.hour])];
  const routes = origins.map(n => {
    const x = before.cells[n],
      y = after.cells[after[before.day === n ? "day" : "hour"]];
    return x.direction + x.door + "门 → " + y.direction;
  });
  const empty = r.opposite
    .filter(o => o.vacant)
    .map(o => after.cells[o.opposite].direction);
  if (origins.length === 1) {
    const from = before.cells[10 - before.day],
      to = after.cells[10 - after.day];
    const required = from.labels.filter(x => x !== "空亡");
    if (required.length) {
      put(steps, "b", "核");
      put(
        steps,
        "p",
        "若留在" +
          before.cells[before.day].direction +
          "，须先处理对宫" +
          from.direction +
          "的" +
          required.join("、") +
          "。顺转后改查" +
          to.direction +
          "。"
      );
    }
  }
  put(steps, "b", "移");
  put(
    steps,
    "p",
    routes.join("　／　") +
      "。门、星、神与天地盘干、暗干同转，空亡和马星留在原方。"
  );
  put(steps, "b", "拆");
  put(
    steps,
    "p",
    "转后取用方" +
      (empty.length
        ? "无四害。对宫" + empty.join("、") + "空亡只标不解"
        : "与对宫均无四害") +
      "。原物留在原处，无须按转前的标记拆物。"
  );
  put(steps, "b", "补");
  put(
    steps,
    "p",
    "本次试转无需补物。" +
      layoutDeadline(r.time) +
      "，跨遁沿用开局盘。到场核实方位与对应物。"
  );
  return page;
}
