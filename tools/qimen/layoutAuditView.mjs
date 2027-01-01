import { layoutDeadline } from "./layoutExecution.mjs";
import { checkedQuestionChart, layoutEnd, layoutWindow } from "./election.mjs";
import { printableTurn, turnSheet } from "./turnSheet.mjs";
import { appendLayoutRemedy } from "./layoutRemedyView.mjs";
import { layoutFace } from "./layoutFace.mjs";

import { meanings } from "./layoutMeanings.mjs";
import {
  auditTrial,
  gateMatch,
  singleMatch,
  directReview,
  layoutSource,
  shortMatch,
  baseNames,
  extraNames,
  traditionalUses,
  combinations,
} from "./layoutAudit.mjs";
import { manualChart, chart } from "./chart.mjs";
import { pairedTrials, turnLabel } from "./shift.mjs";
import { oppositeReview } from "./opposite.mjs";
import { boardGrid } from "./electionView.mjs";
import { describeLayout, layoutActionAvailable } from "./siteLayoutView.mjs";
import { printSheets } from "./scrollExport.mjs";

function add(root, tag, text = "") {
  const element = document.createElement(tag);
  element.textContent = text;
  root.append(element);
  return element;
}
export { layoutActionAvailable };

// 打印异常单列，保留筛选统计和原按钮，方便按原选择重试。
export function layoutPrintError(root) {
  const error = add(root, "small");
  error.setAttribute("role", "alert");
  return error;
}
const countLabel = r => "取用" + r.names.length + "格 · 全盘" + r.total + "格";
const stamp = r =>
  (r.endExclusive ? layoutWindow(r.time) : r.time.replace("T", " ")) +
  "　" +
  (r.original === r.ju ? "原局" : "自选") +
  r.dun +
  "遁" +
  r.ju +
  "局　" +
  turnLabel(r.delta);
const eligible = gateMatch;
const legacy = r => ["组合待审", "通关待审", "四害待解"].includes(r.status);
const conditions = {
  天遁: "丙加丁，生门",
  地遁: "乙加己，开门",
  人遁: "丁、休门、太阴",
  风遁: "乙、三吉门之一，落东南",
  云遁: "乙加辛，三吉门之一",
  龙遁: "乙遇三吉门之一，落北或加癸",
  虎遁: "乙加辛遇休或生在东北，或庚开门在西",
  神遁: "丙、生门、九天",
  "鬼遁（原记鬼盾）": "丁、九地、杜门或开门",
};
// 选印和带入现场时按当前行业复排，不能沿用切换前的财星结论。
export function currentFinanceSector() {
  return globalThis.document?.getElementById?.("financeSector")?.value ===
    "performingArts"
    ? "performingArts"
    : "general";
}
function replay(r, places, requireEnd = false) {
  const c = manualChart(r.time, r.ju),
    trials = pairedTrials(c, places),
    t = trials.find(v => v.delta === r.delta);
  const check =
    t &&
    auditTrial(
      c,
      t,
      places,
      chart(r.time).ju,
      r.compareOnly,
      currentFinanceSector()
    );
  if (
    !check ||
    JSON.stringify({ ...check, endExclusive: r.endExclusive }) !==
      JSON.stringify(r)
  )
    throw Error("选盘条件有变，请重新核对。");
  let endExclusive;
  if (requireEnd || r.endExclusive !== undefined) {
    endExclusive = layoutEnd(r.time);
    if (r.endExclusive !== undefined && endExclusive !== r.endExclusive)
      throw Error("时段已变，请重新筛选。");
  }
  const base =
    r.original === r.ju
      ? trials[0]
      : pairedTrials(manualChart(r.time, r.original), places)[0];
  return { c, trials, t, base, endExclusive };
}
// 只列印件上已经标为方位外的取用宫和通关宫，不带现场方位清单、备注或到场时间。
function outsideLabel(row) {
  const outside = [...row.roles, ...(row.middle ?? [])]
    .filter(x => x.outside)
    .map(x => x.n)
    .sort((a, b) => a - b);
  return outside.length ? "-方位外" + outside.join("、") + "宫" : "";
}
export function layoutPrintTitle(name, rows) {
  const labels = rows.map(
    r =>
      r.time.replace("T", "_").replaceAll(":", "") +
      "-" +
      r.dun +
      "遁" +
      r.ju +
      "局" +
      turnLabel(r.delta) +
      outsideLabel(r)
  );
  if (labels.length === 1) return name + "-" + labels[0];
  // 合印可有上千盘。用短校验码区分首末相同而中间换盘的选印，避免文件名过长。
  let code = 0;
  for (const ch of labels.join("|"))
    code = (Math.imul(code, 31) + ch.charCodeAt(0)) >>> 0;
  return [
    name,
    labels.length + "盘",
    "首" + labels[0],
    "末" + labels.at(-1),
    code.toString(36),
  ].join("-");
}

export function printTurns(rows, places) {
  const pages = rows.map(r => {
    const { base, trials, t, endExclusive } = replay(r, places, true);
    return turnSheet(
      { ...r, endExclusive },
      base.board,
      trials[0].board,
      t.board
    );
  });
  printSheets(pages, layoutPrintTitle("自选布局-转宫对照", rows));
}
// 单盘和整月都按实际方位列出不取的原因。口授实例的补充说明另列。
export function bridgeLine(board, m) {
  const x = board.cells[m.n];
  return [
    m.path,
    describeLayout(x),
    ...m.patterns,
    ...x.labels,
    ...m.issues,
    m.opposite.text,
    m.state,
  ].join(" · ");
}

// 本次开局按原秒复核。现场记录和显示的九宫共用同一次复排。
export function currentAudit(c, { entry, places }) {
  if (
    c?.method !== "yinpan" ||
    c.purpose !== "question" ||
    c.time !== entry.time ||
    c.dun !== entry.dun ||
    c.ju !== entry.ju ||
    !!c.manual !== (entry.ju !== entry.original) ||
    entry.endExclusive !== undefined ||
    !directReview(entry)
  )
    throw Error("当前时间或用盘已变，请重新核对布局。");
  checkedQuestionChart(c);
  const result = replay(entry, places);
  return { board: result.t.board, page: renderAudit(entry, result, false) };
}
export function auditPage(r, places, printOnly = false) {
  return renderAudit(r, replay(r, places), printOnly);
}
function renderAudit(r, { c, trials, t, base }, printOnly) {
  const page = document.createElement("article");
  page.className = "layout-sheet audit-sheet";
  add(
    page,
    "strong",
    "开局 " +
      stamp(r) +
      "　·　" +
      (eligible(r)
        ? r.status + "　／　" + countLabel(r)
        : r.compareOnly
          ? "单盘对照"
          : singleMatch(r)
            ? "单宫对照"
            : "仅作对照")
  );
  const meta = add(
    page,
    "p",
    c.pillars.join("　") + "　／　" + r.money.text + "　／　仅供复核　／　"
  );
  add(meta, "span", layoutDeadline(r.time)).className = "layout-deadline";
  layoutFace(page, t.board, r);
  if (printOnly) return page;
  appendLayoutRemedy(page, t.board);
  for (const m of r.middle)
    if (m.state !== "不取")
      appendLayoutRemedy(
        page,
        t.board,
        [m.n],
        "通关备选 · " + t.board.cells[m.n].direction
      );
  const more = add(page, "details");
  add(more, "summary", "展开原局、顺转与对宫明细");
  const grid = add(more, "div");
  grid.className = "layout-compare";
  const columns = new Set([base, trials[0], t]);
  grid.dataset.count = String(columns.size);
  for (const v of columns) {
    const b = v.board,
      col = add(grid, "div");
    add(
      col,
      "b",
      (v === base
        ? "原局" + r.dun + r.original + "局"
        : v === trials[0]
          ? "自选" + r.dun + r.ju + "局"
          : turnLabel(v.delta)) +
        " · " +
        v.pairText
    );
    col.insertAdjacentHTML("beforeend", boardGrid(b, b.day, true));
    col
      .querySelector('[data-slot="' + b.hour + '"]')
      .classList.add("is-target");
    for (const n of new Set([b.day, b.hour])) {
      const x = b.cells[n];
      add(
        col,
        "p",
        (b.day === b.hour ? "日时" : b.day === n ? "日" : "时") +
          " · " +
          (v === t
            ? describeLayout(x)
            : x.direction +
              x.door +
              "门 " +
              x.god +
              "天" +
              x.star +
              " " +
              x.sky +
              "加" +
              x.ground) +
          " · " +
          (x.labels.join("、") || "无四害")
      );
    }
    const patterns = [
      ...new Set([b.day, b.hour].flatMap(n => combinations(b, n))),
    ];
    if (v !== t && patterns.length) add(col, "p", patterns.join("、"));
    add(col, "p", oppositeReview(b).text);
  }
  if (r.middle.length || r.roles.length > 1) page.classList.add("audit-dense");
  const notes = add(more, "div");
  notes.className = "audit-notes";
  for (const role of r.roles) {
    const x = t.board.cells[role.n];
    add(
      notes,
      "p",
      x.direction +
        x.door +
        "门　" +
        ([role.reason, ...role.names].filter(Boolean).join("、") || "星格另核")
    );
  }
  if (r.other.length)
    add(
      notes,
      "p",
      "别宫另见　" +
        r.other
          .map(
            o =>
              o.direction +
              o.door +
              "门 " +
              o.names.join("、") +
              (o.limits.length ? "（" + o.limits.join("、") + "）" : "")
          )
          .join("。")
    );
  if (r.names.length && !r.middle.length) {
    add(
      notes,
      "p",
      "用途举例　" +
        r.names
          .map(n => n.replace("（吉道清灵）", "") + " · " + meanings[n][3])
          .join("。")
    );
  }
  if (r.limits.length) add(notes, "p", "限制　" + r.limits.join("。"));
  for (const m of r.middle) add(notes, "p", bridgeLine(t.board, m));
  return page;
}
export function showAudit(root, all, places, offerSite) {
  root.replaceChildren();
  if (!all.length) return;
  const sorted = [...all].sort(
    (a, b) =>
      Number(eligible(b)) - Number(eligible(a)) ||
      Number(a.status === "四害待解") - Number(b.status === "四害待解") ||
      Number(b.fits) - Number(a.fits) ||
      a.time.localeCompare(b.time)
  );
  const panel = add(root, "details");
  panel.className = "layout-audit";
  add(
    panel,
    "summary",
    "原局与自选局全格对照 · " +
      sorted.filter(eligible).length +
      " 盘吉格临休生开，含待解　／　展开查单宫、伤门、悖格与通关"
  );
  add(
    panel,
    "p",
    "天盘主干加地盘主干须成吉格，且临休、生、开。日时分宫各查，同宫只查一次。刑迫墓空均保留，九星仅供参考。伤门、悖格及其他限制原样保留，通关第三宫另核两段相生、门受制、格局、四害、对宫及可摆位置，不套奇门催运纳吉八门方。第三宫待审不代表日时两宫可布。每个局数与转向计一盘。"
  );
  add(
    panel,
    "small",
    "遁类只取天遁、人遁。兼格按不同格名列出，受限只作记录，不以数量断吉。"
  );
  const counts = new Map();
  for (const r of sorted.filter(directReview)) {
    const key = layoutSource(r);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  add(
    panel,
    "p",
    "主格可到场复核　" +
      ["原局原位", "原局顺转", "自选原位", "自选顺转"]
        .map(k => k + " " + (counts.get(k) ?? 0) + " 盘")
        .join(" · ")
  );
  const book = add(panel, "details");
  add(book, "summary", "主干吉格与兼格 · 象意与用途");
  for (const name of [...baseNames, ...extraNames]) {
    const [rule, meaning, use, example, ref] = meanings[name];
    const card = add(book, "details");
    add(card, "summary", name + " · " + rule);
    add(card, "p", meaning + "。传统用途为" + use + "。");
    add(card, "p", "现代举例　" + example + "。");
    add(card, "small", ref);
  }
  const guide = add(panel, "details");
  add(guide, "summary", "九遁用途对照 · 只取天遁和人遁");
  add(
    guide,
    "p",
    "王氏 W22 第 1080–1090 段列成格条件。以下用途另据《神奇之门》第 711–719 段。人遁按丁、休门、太阴核对，《开悟之门》第 576 段另见丁加乙。"
  );
  for (const [name, use] of Object.entries(traditionalUses))
    add(guide, "p", name + "　" + conditions[name] + "　／　" + use);
  add(
    guide,
    "small",
    "W09 第 3446 段、W21 第 504、564–566 段。日时用神临天心与生门临星分开核对。"
  );
  const controls = add(panel, "div");
  controls.className = "audit-filters";
  function filter(title, items) {
    const sel = add(add(controls, "label", title), "select");
    for (const [value, label] of items) sel.add(new Option(label, value));
    sel.oninput = e => e.stopPropagation();
    sel.onchange = () => {
      index = 0;
      draw();
    };
    return sel;
  }
  const select = filter("格局", [
    ["", "全部格局"],
    ...[...baseNames, ...extraNames].map(name => [
      name,
      name + " · " + sorted.filter(r => r.names.includes(name)).length,
    ]),
  ]);
  const byStar = filter("日时临星", [
    ["", "不限九星"],
    ...Array.from("心蓬任冲辅英芮柱", x => [x, "天" + x]),
  ]);
  const byDay = filter("日期", [
    ["", "全部日期"],
    ...[...new Set(sorted.map(r => r.time.slice(0, 10)))]
      .sort()
      .map(d => [d, d]),
  ]);
  const scope = filter("范围", [
    ["", "全部命中"],
    ["ready", "吉格临休生开 · 含四害"],
    ["direct", "可到场复核 · 原局与自选局"],
    ["short", "双吉门精简 · 日宫成格且门向合，无另限"],
    ["single", "双吉门 · 仅一宫成格，排除壬加丙、丙加壬"],
    ["old", "旧选未入主表"],
    ["starOnly", "仅凭九星入列"],
    ["both", "方位内日时齐备"],
    ["fits", "所选方位内"],
    ["out", "方位外"],
    ["one", "仅一宫命中"],
    ["bridge", "相克查通关"],
    ["hurt", "伤门"],
    ["conflict", "悖格"],
    ["heart", "生门天心在日时宫"],
    ["heartAll", "生门天心全盘"],
  ]);
  scope.value = "ready";
  const source = filter("起局", [
    ["", "原局与自选局"],
    ["raw", "原局原位"],
    ["turn", "原局顺转"],
    ["manual", "另选局数"],
  ]);
  const overlap = filter("兼格", [
    ["", "不限格数"],
    ["two", "日时共两格"],
    ["many", "日时三格以上"],
    ["same", "同宫至少两格"],
    ["allTwo", "全盘两格"],
    ["allMany", "全盘三格以上"],
  ]);
  const status = add(panel, "p");
  status.setAttribute("role", "status");
  const nav = add(panel, "div");
  nav.className = "audit-filters";
  const prev = add(nav, "button", "上一盘"),
    pick = add(nav, "select"),
    next = add(nav, "button", "下一盘");
  pick.setAttribute("aria-label", "查看自选局");
  const print = add(nav, "button", "打印本盘"),
    batch = add(nav, "button", "打印全部待核与待解");
  const turns = add(nav, "button", "打印转宫对照");
  turns.type = "button";
  turns.className = "print-turns";
  const printError = layoutPrintError(panel);
  const marked = new Set(),
    keep = add(nav, "button", "加入选印"),
    chosen = add(nav, "button", "打印自选");
  function refreshPrint() {
    printError.textContent = "";
    keep.textContent = marked.has(list[index]) ? "移出选印" : "加入选印";
    keep.disabled = !list.length;
    chosen.textContent = "打印自选 · " + marked.size + " 盘";
    chosen.disabled = !marked.size;
  }
  keep.onclick = () => {
    if (!layoutActionAvailable(keep)) return;
    const r = list[index];
    if (!r) return;
    if (marked.has(r)) marked.delete(r);
    else marked.add(r);
    refreshPrint();
  };
  chosen.onclick = () => output([...marked]);
  const view = add(panel, "div");
  let list = [],
    index = 0,
    displayed;
  function display() {
    refreshPrint();
    prev.disabled = index === 0;
    next.disabled = index >= list.length - 1;
    pick.value = String(index);
    print.disabled = !list.length;
    const entry = list[index];
    // 同一轮筛选仍显示同一盘时保留开局时刻和警示。同一时段的其他局或转向须重新核对。
    if (entry === displayed) return;
    displayed = undefined;
    view.replaceChildren();
    if (entry) {
      view.append(auditPage(entry, places));
      if (offerSite && eligible(entry))
        offerSite(view, entry, () => panel.open);
      displayed = entry;
    }
  }
  function draw() {
    const rows = sorted.filter(
      r =>
        (!overlap.value ||
          {
            two: r.names.length === 2,
            many: r.names.length >= 3,
            same: r.roles.some(x => x.names.length >= 2),
            allTwo: r.total === 2,
            allMany: r.total >= 3,
          }[overlap.value]) &&
        (!source.value ||
          (source.value === "manual"
            ? r.original !== r.ju
            : r.original === r.ju &&
              (source.value === "raw" ? !r.delta : !!r.delta))) &&
        (!select.value || r.names.includes(select.value)) &&
        (!byDay.value || r.time.startsWith(byDay.value)) &&
        (!byStar.value || r.roles.some(x => x.star === byStar.value))
    );
    list = rows.filter(r => {
      switch (scope.value) {
        case "short":
          return shortMatch(r);
        case "single":
          return singleMatch(r);
        case "old":
          return legacy(r) && !eligible(r);
        case "starOnly":
          return !r.names.length;
        case "both":
          return r.fits && r.paired;
        case "direct":
          return directReview(r);
        case "ready":
          return eligible(r);
        case "fits":
          return r.fits;
        case "out":
          return !r.fits;
        case "one":
          return r.fits && !r.paired;
        case "bridge":
          return !!r.middle.length;
        case "hurt":
          return r.hurt;
        case "conflict":
          return r.conflict;
        case "heart":
          return r.money.used && r.money.star === "心";
        case "heartAll":
          return r.money.star === "心";
        default:
          return true;
      }
    });
    status.textContent =
      "共 " +
      rows.length +
      " 盘，所选方位内 " +
      rows.filter(r => r.fits).length +
      " 盘，其中星格齐备 " +
      rows.filter(r => r.fits && r.paired).length +
      " 盘。当前显示 " +
      list.length +
      " 盘。";
    pick.replaceChildren();
    pick.disabled = !list.length;
    function pageOptions() {
      const start = Math.floor(index / 50) * 50;
      pick.replaceChildren();
      list.slice(start, start + 50).forEach((r, i) =>
        pick.add(
          new Option(
            start +
              i +
              1 +
              " / " +
              list.length +
              "　" +
              "开局 " +
              stamp(r) +
              " · " +
              r.status +
              " · " +
              (r.names.join("、") ||
                r.roles
                  .map(x => x.reason)
                  .filter(Boolean)
                  .join("、")),
            String(start + i)
          )
        )
      );
    }
    pageOptions();
    prev.onclick = () => {
      if (!layoutActionAvailable(prev)) return;
      if (index > 0) {
        index--;
        pageOptions();
        display();
      }
    };
    next.onclick = () => {
      if (!layoutActionAvailable(next)) return;
      if (index + 1 < list.length) {
        index++;
        pageOptions();
        display();
      }
    };
    const clean = list.filter(printableTurn);
    turns.hidden = !clean.length;
    turns.textContent = "打印转宫对照 · " + clean.length + " 盘";
    turns.onclick = () => {
      if (!layoutActionAvailable(turns) || !clean.length) return;
      printError.textContent = "";
      try {
        printTurns(clean, places);
      } catch (e) {
        printError.textContent = e.message;
      }
    };
    const special = ["short", "single", "old"].includes(scope.value);
    batch.disabled = special ? !list.length : !list.some(eligible);
    batch.textContent = special
      ? (scope.value === "old" ? "打印旧选对照" : "打印单宫九宫盘") +
        " · " +
        list.length +
        " 盘"
      : "选印吉格与三吉门 · " + list.filter(eligible).length + " 盘";
    display();
  }
  for (const btn of [prev, next, print, batch, keep, chosen])
    btn.type = "button";
  pick.oninput = e => e.stopPropagation();
  pick.onchange = () => {
    index = Number(pick.value);
    display();
  };
  function output(rows) {
    if (!layoutActionAvailable(panel) || !rows.length) return;
    printError.textContent = "";
    try {
      const ordered = [...rows].sort((a, b) => a.time.localeCompare(b.time));
      printSheets(
        ordered.map(r => auditPage(r, places, true)),
        layoutPrintTitle("自选局-全格复核", ordered)
      );
    } catch (e) {
      printError.textContent = e.message;
    }
  }
  print.onclick = () => output(list.slice(index, index + 1));
  batch.onclick = () =>
    ["short", "single", "old"].includes(scope.value)
      ? output(list)
      : output(list.filter(eligible));
  panel.ontoggle = () => {
    if (panel.open && !view.childElementCount) draw();
  };
}
