import { meanings } from "./layoutMeanings.mjs";
import {
  auditTrial,
  gateMatch,
  baseNames,
  extraNames,
  traditionalUses,
  combinations,
} from "./layoutAudit.mjs";
import { manualChart, chart } from "./chart.mjs";
import { pairedTrials, turnLabel } from "./shift.mjs";
import { oppositeReview } from "./opposite.mjs";
import { boardGrid } from "./electionView.mjs";
import { describeLayout } from "./siteLayoutView.mjs";
import { printSheets } from "./scrollExport.mjs";

function add(root, tag, text = "") {
  const element = document.createElement(tag);
  element.textContent = text;
  root.append(element);
  return element;
}
const countLabel = r => "取用" + r.names.length + "格 · 全盘" + r.total + "格";
const stamp = r =>
  r.time.replace("T", " ") +
  (r.endExclusive ? "–" + r.endExclusive : "") +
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
function indexPages(rows, mode) {
  if (rows.length < 6 && !mode) return [];
  const label =
    mode === "single"
      ? "仅一宫成格"
      : mode === "old"
        ? "旧选对照"
        : rows.every(eligible)
          ? "吉格临休生开"
          : "自选对照";
  const pages = [];
  for (let i = 0; i < rows.length; i += 8) {
    const page = document.createElement("div");
    page.className = "layout-sheet audit-index";
    add(
      page,
      "strong",
      rows[0].time.slice(0, 7) +
        "　原局与自选局　／　" +
        label +
        "　" +
        (pages.length + 1) +
        " · " +
        Math.ceil(rows.length / 8)
    );
    add(
      page,
      "p",
      "北京时间　｜　遁类取天遁、人遁。刑、迫、墓、空保留。兼格按格名去重。受限盘须另核，不以成格推定可用。"
    );
    const table = add(page, "table");
    const header = add(table, "tr");
    for (const title of [
      "日期与时段",
      "原局 → 取局",
      "取用方与星门",
      "同宫格局或入列依据",
      "复核 · 取用 / 全盘",
    ])
      add(header, "th", title);
    for (const r of rows.slice(i, i + 8)) {
      const tr = add(table, "tr");
      const lines = values => {
        const td = add(tr, "td");
        for (const x of values) add(td, "div", x);
      };
      lines([
        r.time.slice(5, 10),
        r.time.slice(11) + (r.endExclusive ? "–" + r.endExclusive : ""),
      ]);
      lines([
        r.dun +
          r.original +
          (r.ju === r.original ? " 原局" : " → " + r.dun + r.ju),
        turnLabel(r.delta),
      ]);
      lines(
        r.roles.map(x => x.direction + x.door + "门 天" + x.star + " " + x.pair)
      );
      lines(r.roles.map(x => x.names.join("、") || "未成格"));
      const alerts = [
        ...new Set([
          ...r.roles.flatMap(x => x.marks),
          ...r.opposite.flatMap(x => [
            ...x.required.map(m => "对宫" + m),
            ...(x.vacant ? ["对宫空亡只标"] : []),
          ]),
        ]),
      ];
      lines([
        r.status + " · " + r.names.length + " / " + r.total + "格",
        ...(alerts.length ? [alerts.join("、")] : []),
      ]);
    }
    pages.push(page);
  }
  if (mode === "old") return pages;
  for (const [i, names] of [
    [0, [...baseNames, "天遁", "人遁"]],
    [1, extraNames.filter(x => !traditionalUses[x])],
  ]) {
    const guide = document.createElement("div");
    guide.className = "layout-sheet audit-index audit-meaning";
    add(
      guide,
      "strong",
      i
        ? "兼格与取象　／　三奇、三诈及值符"
        : "吉格与用途　／　六格、天遁与人遁"
    );
    add(
      guide,
      "p",
      i
        ? "三诈的诈指筹划。三格在原书中共用一组用途，下面按所临八神区分举例。四吉神为太阴、六合、九地、九天。"
        : "本次仅取天遁、人遁。各格均须配休、生、开之一。盘数只统计前表的日时取用宫，含待解，不计附录。未出现的格也列出供查阅。"
    );
    const table = add(guide, "table"),
      header = add(table, "tr");
    for (const h of ["格名与盘数", "同宫条件", "象意", "传统用途", "现代举例"])
      add(header, "th", h);
    for (const name of names) {
      const tr = add(table, "tr"),
        cell = add(tr, "td");
      add(cell, "b", name.replace("（吉道清灵）", ""));
      add(cell, "div", rows.filter(x => x.names.includes(name)).length + " 盘");
      for (const value of meanings[name].slice(0, 4)) add(tr, "td", value);
    }
    if (!i) {
      add(
        guide,
        "p",
        "玉女守门另核庚午、己卯、戊子、丁酉、丙午、乙卯。奇游禄位与贵人升殿要分清，丁到正南是禄位，丁到正西是升殿。"
      );
      add(
        guide,
        "p",
        "例　丙加丁遇生门为天遁。若又临九天，兼三奇之灵。遇刑、迫、墓、空仍须另核，不由格名推定结果。"
      );
      pages.push(guide);
      continue;
    }
    add(
      guide,
      "p",
      "三奇得使取干对与值使同宫，兼凶仍保留。兼格按不同格名计数。其他宫不替代用神，格数不作强弱分。"
    );
    const counts = add(guide, "table");
    for (const [label, get] of [
      ["日时取用", r => r.names.length],
      ["全盘", r => r.total],
    ]) {
      const tr = add(counts, "tr");
      add(tr, "th", label);
      for (const n of [0, 1, 2, 3]) {
        const group = rows.filter(r => Math.min(3, get(r)) === n);
        add(
          tr,
          "td",
          (n === 3 ? "三格及以上" : n + " 格") + "　" + group.length + " 盘"
        );
      }
    }
    add(
      guide,
      "p",
      "三奇之灵又名吉道清灵。三奇是乙、丙、丁。日时同宫只核一处，相克另核通关宫及其对宫。"
    );
    pages.push(guide);
  }
  return pages;
}
export function auditPage(r, places) {
  const c = manualChart(r.time, r.ju),
    trials = pairedTrials(c, places),
    t = trials.find(v => v.delta === r.delta);
  const check = auditTrial(c, t, places, chart(r.time).ju, r.compareOnly);
  if (
    !check ||
    JSON.stringify({ ...check, endExclusive: r.endExclusive }) !==
      JSON.stringify(r)
  )
    throw Error("选盘条件有变，请重新核对。");
  const page = document.createElement("article");
  page.className = "layout-sheet audit-sheet";
  add(page, "strong", stamp(r) + "　·　" + r.status + "　／　" + countLabel(r));
  add(
    page,
    "p",
    c.pillars.join("　") + "　／　" + r.money.text + "　／　仅供复核"
  );
  const grid = add(page, "div");
  grid.className = "layout-compare";
  const base =
    r.original === r.ju
      ? trials[0]
      : pairedTrials(manualChart(r.time, r.original), places)[0];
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
  const notes = add(page, "div");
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
  for (const m of r.middle) {
    const x = t.board.cells[m.n];
    add(
      notes,
      "p",
      m.path +
        "　" +
        describeLayout(x) +
        "　" +
        [
          ...m.patterns,
          ...x.labels,
          ...m.issues,
          m.opposite.text,
          m.state === "不取" ? "受限，人工复核" : m.state,
        ].join(" · ")
    );
  }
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
    "自选局全格对照 · " +
      sorted.filter(eligible).length +
      " 盘吉格临休生开，含待解　／　展开查单宫、伤门、悖格与通关"
  );
  add(
    panel,
    "p",
    "日时分宫须各有吉格临休、生、开，同宫只查一次。刑迫墓空均保留，九星仅供参考。伤门、悖格及其他限制原样保留，通关只核两段相生，不抵消其他限制。每个局数与转向计一盘。"
  );
  add(
    panel,
    "small",
    "遁类只取天遁、人遁。兼格按不同格名列出，受限只作记录，不以数量断吉。"
  );
  const book = add(panel, "details");
  add(book, "summary", "十五格 · 象意与用途");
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
    "W09 第 3446 段、W21 第 504、564–566 段。日时用神临天心与生门所临财星分开核对。"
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
    ["single", "仅一宫吉格临三吉门"],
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
  const marked = new Set(),
    keep = add(nav, "button", "加入选印"),
    chosen = add(nav, "button", "打印自选");
  function refreshPrint() {
    keep.textContent = marked.has(list[index]) ? "移出选印" : "加入选印";
    keep.disabled = !list.length;
    chosen.textContent = "打印自选 · " + marked.size + " 盘";
    chosen.disabled = !marked.size;
  }
  keep.onclick = () => {
    const r = list[index];
    if (!r) return;
    if (marked.has(r)) marked.delete(r);
    else marked.add(r);
    refreshPrint();
  };
  chosen.onclick = () => output([...marked]);
  const view = add(panel, "div");
  let list = [],
    index = 0;
  function display() {
    refreshPrint();
    prev.disabled = index === 0;
    next.disabled = index >= list.length - 1;
    pick.value = String(index);
    print.disabled = !list.length;
    view.replaceChildren();
    if (list.length) {
      const entry = list[index];
      view.append(auditPage(entry, places));
      if (offerSite && eligible(entry))
        offerSite(view, entry, () => panel.open);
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
        case "single":
          return r.fits && r.names.length && !eligible(r);
        case "old":
          return legacy(r) && !eligible(r);
        case "starOnly":
          return !r.names.length;
        case "both":
          return r.fits && r.paired;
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
      if (index > 0) {
        index--;
        pageOptions();
        display();
      }
    };
    next.onclick = () => {
      if (index + 1 < list.length) {
        index++;
        pageOptions();
        display();
      }
    };
    const special = ["single", "old"].includes(scope.value);
    batch.disabled = special ? !list.length : !list.some(eligible);
    batch.textContent = special
      ? (scope.value === "single" ? "打印单宫索引" : "打印旧选对照") +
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
  function output(rows, mode) {
    if (!panel.isConnected || !panel.open || !rows.length) return;
    try {
      const ordered = [...rows].sort((a, b) => a.time.localeCompare(b.time));
      printSheets(
        [
          ...indexPages(ordered, mode),
          ...(mode === "single" ? [] : ordered.map(r => auditPage(r, places))),
        ],
        "自选局-全格复核"
      );
    } catch (e) {
      status.textContent = e.message;
    }
  }
  print.onclick = () => output(list.slice(index, index + 1));
  batch.onclick = () =>
    ["single", "old"].includes(scope.value)
      ? output(list, scope.value)
      : output(list.filter(eligible));
  panel.ontoggle = () => {
    if (panel.open && !view.childElementCount) draw();
  };
}
