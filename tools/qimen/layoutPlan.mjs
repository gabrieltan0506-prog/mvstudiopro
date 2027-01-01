import { layoutDeadline } from "./layoutExecution.mjs";
import { printableTurn, turnColumns } from "./turnSheet.mjs";
import { appendLayoutRemedy } from "./layoutRemedyView.mjs";
import {
  checkedQuestionChart,
  layoutEnd,
  layoutWindow,
  layoutTrialWindow,
} from "./election.mjs";
import { printSheets } from "./scrollExport.mjs";
import { mainPair } from "./layoutPairs.mjs";
import {
  auditTrial,
  bridges,
  directReview,
  restAtOrigin,
} from "./layoutAudit.mjs";
import {
  showAudit,
  currentFinanceSector,
  layoutPrintError,
  layoutPrintTitle,
  layoutActionAvailable,
  auditPage,
  printTurns,
  bridgeLine,
} from "./layoutAuditView.mjs";
import { oppositeReview } from "./opposite.mjs";
import { bindLayoutMonth } from "./layoutMonth.mjs";
import {
  layoutHits,
  layoutCatalog,
  favorableNames,
} from "./favorableLayout.mjs";
import { turnComparison } from "./turnComparison.mjs";
import { wonderControl } from "./combinations.mjs";
import { appendPressure } from "./pressureReview.mjs";
import { roleTable } from "./rolePosition.mjs";
import { chart, manualChart, ring } from "./chart.mjs";
import { layoutOptions, pairedTrials, clockwise, turnLabel } from "./shift.mjs";
import { compass } from "../../shared/qimenFace.ts";
import { describeLayout } from "./siteLayoutView.mjs";
import { boardGrid } from "./electionView.mjs";

function planTimes(start, count) {
  if (
    ![1, 12, 36].includes(count) ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?$/.test(start)
  )
    throw Error("请核对起始时间与范围。");
  const first = Date.parse(start + "Z");
  if (
    !Number.isFinite(first) ||
    new Date(first).toISOString().slice(0, start.length) !== start
  )
    throw Error("请核对起始日期。");
  return Array.from({ length: count }, (_, i) =>
    new Date(first + i * 7200000).toISOString().slice(0, start.length)
  );
}
export function plans(start, count, places, withLife = false) {
  if (new Set(places).size < (withLife ? 2 : 1))
    throw Error(withLife ? "请至少选两个可摆放方位。" : "请选择可摆放的方位。");
  const rows = [];
  for (const time of planTimes(start, count)) {
    for (let ju = 1; ju <= 9; ju++) {
      const c = manualChart(time, ju);
      const result = layoutOptions(c, { places, withLife });
      for (const o of result?.options ?? [])
        rows.push({ ...o, time, ju, dun: c.dun });
    }
  }
  return rows;
}
function fillDirections(root) {
  root.querySelector(".plan-directions").innerHTML = ring
    .map(
      n => `<label><input type="checkbox" value="${n}">${compass[n]}</label>`
    )
    .join("");
}
export function bindPlan($, pick) {
  const root = $("#layoutPlan"),
    status = root.querySelector("p[role]"),
    list = root.querySelector(".plan-list"),
    view = $("#planBoard");
  fillDirections(root);
  let base;
  function clear() {
    resetMonth();
    $("#pairResult").replaceChildren();
    list.replaceChildren();
    view.replaceChildren();
    status.textContent = "";
  }
  root.addEventListener("input", clear);
  const placesChosen = () =>
    Array.from(root.querySelectorAll("fieldset input:checked"), e =>
      Number(e.value)
    );
  function useLayout({ c, entry, rest }, places) {
    if (!base || $("#shift").hidden || places.join() !== placesChosen().join())
      return;
    const plan = rest
      ? {
          kind: "restNow",
          delta: 0,
          withLife: false,
          label:
            (c.ju === entry.original ? "原局" : "自选") +
            "原位 · " +
            rest.direction +
            "休门",
        }
      : { kind: "now", entry, places };
    pick(c.time, c.ju, plan, base.time);
  }
  function updateNow() {
    const hint = $("#layoutHint"),
      host = $("#layoutNow");
    host.replaceChildren();
    hint.textContent = "";
    hint.hidden = !base;
    if (!base) return;
    const places = placesChosen(),
      { time } = base;
    try {
      const { raw, ready } = currentLayouts(base, places);
      const first = ready[0];
      if (first) {
        const {
          c,
          trial: { board, delta },
          rest,
        } = first;
        const directions = [...new Set([board.day, board.hour])].map(
          n => board.cells[n].direction + board.cells[n].door + "门"
        );
        hint.textContent = [
          c.ju === base.ju ? "原局" : "自选",
          c.dun + "遁" + c.ju + "局",
          turnLabel(delta),
          directions.join("、") + (rest ? "单布" : ""),
          ready.length + " 盘可到场复核",
        ].join(" · ");
      } else hint.textContent = "此时暂无可直接复核的布局，展开查看原局限制";
      if (!$("#manual").open) return;
      const add = (parent, tag, label) => {
        const el = document.createElement(tag);
        el.textContent = label;
        parent.append(el);
        return el;
      };
      add(
        host,
        "h3",
        "此刻布局　·　" + time.replace("T", " ") + "　" + layoutDeadline(time)
      );
      add(
        host,
        "p",
        (places.length ? "按勾选方位" : "未限方位") +
          "，同一时刻锁定" +
          base.dun +
          "遁。先看原局原位，再看顺转和另选局数。"
      );
      const options = add(host, "div", "");
      options.className = "now-options";
      function show(item) {
        const { c, trial, entry, rest, before } = item;
        const { board, delta } = trial;
        const label = c.ju === base.ju ? "原局" : "自选";
        const card = add(options, "article", "");
        add(
          card,
          "strong",
          label + c.dun + "遁" + c.ju + "局 · " + turnLabel(delta)
        );
        const cells = [...new Set([board.day, board.hour])].map(
          n => board.cells[n]
        );
        for (const x of cells) {
          const role =
            cells.length === 1
              ? "日时同宫"
              : x.n === board.day
                ? "日宫"
                : "时宫";
          add(
            card,
            "p",
            [
              role,
              x.direction + x.door + "门",
              x.sky[0] + "加" + x.ground[0],
              mainPair(x) || "未成主格",
              x.labels.join("、"),
            ]
              .filter(Boolean)
              .join(" · ")
          );
        }
        add(card, "p", trial.opposite.text);
        if (before) {
          add(
            card,
            "p",
            "转前原位 · " +
              [...new Set([before.board.day, before.board.hour])]
                .map(n => {
                  const x = before.board.cells[n];
                  return x.direction + x.door + "门" + x.labels.join("、");
                })
                .join("、") +
              "。" +
              before.opposite.rows
                .map(({ opposite }) => {
                  const cell = before.board.cells[opposite];
                  return (
                    "对宫" +
                    cell.direction +
                    (cell.labels.join("、") || "无四害")
                  );
                })
                .join("。") +
              "。只按转后落点复核。"
          );
        }
        const action = (title, fn) => {
          const btn = add(card, "button", title);
          btn.type = "button";
          btn.onclick = () => {
            if (
              !layoutActionAvailable(btn) ||
              !host.contains(btn) ||
              base?.time !== time ||
              $("#shift").hidden ||
              places.join() !== placesChosen().join()
            )
              return;
            fn();
          };
        };
        if (directReview(entry)) {
          card.className = "direct";
          action("主格 · 带入现场复核", () => useLayout(item, places));
        } else if (rest) {
          card.className = "rest";
          add(
            card,
            "p",
            "休门单布另核，不计入主格。到场后重新勾选实际可摆方位。"
          );
          action("休门单布 · 带入现场复核", () => useLayout(item, places));
        } else {
          add(
            card,
            "p",
            ["暂不入选", entry.compareOnly ? "" : entry.status, ...entry.limits]
              .filter(Boolean)
              .join(" · ")
          );
        }
        action("查看九宫对照", () => {
          const panel = $("#pairResult");
          panel.replaceChildren();
          try {
            showPairs(panel, time, places, { useLayout });
            openTrial(panel, c.ju, delta);
          } catch (e) {
            panel.textContent = e.message;
          }
          (panel.querySelector(".pair-tabs") ?? panel).scrollIntoView({
            block: "start",
          });
        });
      }
      show(raw);
      for (const item of ready) if (item !== raw) show(item);
      add(
        host,
        "p",
        ready.length
          ? "入选后须核对现场方位和实物。布完时间可另填，跨遁仍沿用开局盘。"
          : "此时没有可直接复核的布局。可查看九宫对照中的待解项，或另筛时段。"
      );
    } catch (e) {
      hint.textContent = "此刻布局未能复核";
      host.textContent = e.message;
    }
  }
  root.querySelector("fieldset").addEventListener("input", updateNow);
  const resetMonth = bindLayoutMonth(
    $,
    () => !!base && !root.hidden && !$("#shift").hidden && $("#manual").open,
    placesChosen,
    pick
  );
  $("#pairRun").onclick = () => {
    clear();
    if (!base || root.hidden || $("#shift").hidden || !$("#manual").open)
      return;
    const panel = $("#pairResult");
    try {
      const count = Number($("#planSpan").value);
      const places = placesChosen();
      if (count === 1) showPairs(panel, base.time, places, { useLayout });
      else showSpan(panel, base.time, count, places, useLayout);
    } catch (e) {
      panel.textContent = e.message;
    }
  };
  $("#planRun").onclick = () => {
    clear();
    if (!base || root.hidden || $("#shift").hidden || !$("#manual").open)
      return;
    try {
      const count = Number($("#planSpan").value);
      const places = placesChosen();
      const rows = plans(base.time, count, places, $("#planLife").checked);
      status.textContent =
        "已查 " +
        count * 9 +
        " 局。" +
        (rows.length
          ? "有 " + rows.length + " 个方位候选，请逐盘核格局。"
          : "没有合适位置，请改选时间。");
      let active;
      for (const o of rows) {
        const button = document.createElement("button");
        button.type = "button";
        button.setAttribute("aria-pressed", "false");
        const route = [
          o.dun + "遁" + o.ju + "局",
          turnLabel(o.delta),
          o.rest.direction + "休门",
          o.second ? o.second.direction + "生门" : "",
          o.opposite.pending ? "先解对宫" : "",
          o.caution ? "通常不取" : "",
        ]
          .filter(Boolean)
          .join(" · ");
        const details = [
          "试排 " + o.time.replace("T", " "),
          "同段复核 " + layoutTrialWindow(o.time),
          layoutDeadline(o.time),
          route,
        ];
        button.textContent = details.join(" · ");
        button.onclick = () => {
          if (!button.isConnected || !list.contains(button)) return;
          // 复点原候选不能用预选时间覆盖开局时间和交节校验。
          if (active === button) return;
          active?.setAttribute("aria-pressed", "false");
          active = button;
          button.setAttribute("aria-pressed", "true");
          view.innerHTML = boardGrid(o.board, o.rest.n, true);
          if (o.second)
            view
              .querySelector('[data-slot="' + o.second.n + '"]')
              .classList.add("site-life");
          const note = document.createElement("p");
          note.textContent =
            button.textContent + "。" + o.caution + o.opposite.text;
          const descriptions = [o.rest, o.second].filter(Boolean).map(cell => {
            const p = document.createElement("p");
            p.textContent = describeLayout(cell);
            return p;
          });
          view.prepend(note, ...descriptions);
          const label = document.createElement("label");
          label.textContent = "开局北京时间（布完时间另填）";
          const opening = $("#time").cloneNode(false);
          opening.id = "planOpening";
          opening.value = o.time;
          label.append(opening);
          const error = document.createElement("p");
          error.setAttribute("role", "alert");
          opening.oninput = event => {
            event.stopPropagation();
            error.textContent = "";
          };
          const use = document.createElement("button");
          use.type = "button";
          use.textContent = "带入开局时间、局数与预选转向";
          use.onclick = () => {
            if (
              !layoutActionAvailable(use) ||
              !view.contains(use) ||
              !list.contains(button)
            )
              return;
            try {
              if (!opening.value || !opening.validity.valid)
                throw Error("请填完整且有效的开局时间。");
              const current = manualChart(opening.value, o.ju);
              if (
                Math.abs(opening.valueAsNumber - Date.parse(o.time + "Z")) >=
                  7200000 ||
                current.pillars.join("") !== o.board.pillars.join("")
              )
                throw Error("开局时辰或四柱已变，请按新开局时间重新筛选。");
              if (current.term !== chart(o.time).term || current.dun !== o.dun)
                throw Error("开局时间已跨交节或换遁，请按新开局时间重新筛选。");
              const match = layoutOptions(current, {
                places: placesChosen(),
                withLife: $("#planLife").checked,
              })?.options.find(
                v =>
                  v.delta === o.delta &&
                  v.rest.n === o.rest.n &&
                  v.second?.n === o.second?.n
              );
              if (!match) throw Error("可摆方位或用门已变，请重新筛选。");
              pick(opening.value, o.ju, {
                kind: "rest",
                delta: match.delta,
                withLife: !!match.second,
                label: details.join("\n"),
              });
            } catch (e) {
              error.textContent = e.message;
            }
          };
          view.append(label, use, error);
        };
        list.append(button);
      }
      list.firstElementChild?.click();
    } catch (e) {
      status.textContent = e.message;
    }
  };
  return {
    refresh: updateNow,
    reset(c) {
      clear();
      base =
        !$("#shift").hidden &&
        c?.method === "yinpan" &&
        c.purpose === "question"
          ? c
          : null;
      root.hidden = !base;
      updateNow();
      if (base) $("#layoutMonth").value = base.time.slice(0, 7);
    },
  };
}

function nine(time, places, origin) {
  return Array.from({ length: 9 }, (_, i) => {
    const c = manualChart(time, i + 1);
    if (
      origin &&
      (c.dun !== origin.dun || c.pillars.join("") !== origin.pillars.join(""))
    )
      throw Error("原局与当前时间不符，请重新选时。");
    const trials = pairedTrials(c, places);
    return {
      c,
      trials,
      options: trials.filter(v => !v.issues.length && !v.opposite.pending),
    };
  });
}
// 九局中与按时起局同数的那一局只计一次。保留原局原位的未入选原因。
export function currentLayouts(base, places) {
  if (base?.method !== "yinpan" || base.purpose !== "question" || base.manual)
    throw Error("请用按时起出的问事阴盘核对布局。");
  base = checkedQuestionChart(base);
  return rankedLayouts(base, places, nine(base.time, places, base));
}
// 逐时对照和此刻候选用同一批实盘、同一套到场条件。位置通过本身不足以带入。
function rankedLayouts(base, places, rows) {
  const sector = currentFinanceSector();
  const ready = [];
  let raw;
  for (const { c, trials } of rows) {
    for (const trial of trials) {
      const original = c.ju === base.ju && !trial.delta;
      if (!original && (trial.issues.length || trial.opposite.pending))
        continue;
      // 未命中星格的盘也要审冲克，不能因主表没有这一行就跳过限制。
      const entry =
        auditTrial(c, trial, places, base.ju, false, sector) ??
        auditTrial(c, trial, places, base.ju, true, sector);
      const rest = restAtOrigin(c, trial, places, entry);
      const item = {
        c,
        trial,
        entry,
        rest,
        before: trial.delta && c.ju !== base.ju ? trials[0] : null,
      };
      if (original) raw = item;
      if (directReview(entry) || rest) ready.push(item);
    }
  }
  ready.sort(
    (a, b) =>
      Number(a.c.ju !== base.ju) - Number(b.c.ju !== base.ju) ||
      Number(!!a.trial.delta) - Number(!!b.trial.delta) ||
      a.c.ju - b.c.ju ||
      clockwise(a.trial.delta) - clockwise(b.trial.delta)
  );
  return { raw, ready };
}
// 同一盘可能有多项限制。只归到首个未过条件，详情保留所有原因。
const steps = [
  ["可摆放方位", v => v.fits],
  ["日时宫无四害", v => v.clear],
  ["同宫、相生或比合", v => v.supports],
  ["无伏反吟及五不遇时", v => !v.whole.length],
  ["门向与其他禁项", v => !v.issues.length && !v.opposite.pending],
];
function breakdown(rows) {
  const buckets = steps.map(() => []);
  let left = 0;
  for (const { c, trials } of rows)
    for (const v of trials) {
      left++;
      const stop = steps.findIndex(([, pass]) => !pass(v));
      if (stop >= 0) buckets[stop].push({ ju: c.ju, v });
    }
  return buckets.map((removed, i) => {
    left -= removed.length;
    return { label: steps[i][0], removed, left };
  });
}
function addBreakdown(parent, rows, panel, add) {
  const box = add(parent, "details", "");
  box.className = "trial-breakdown";
  const groups = breakdown(rows);
  add(box, "summary", "逐项复核 · " + groups.map(x => x.left).join(" → "));
  add(
    box,
    "small",
    "按首次未过的条件分组。点开局数可核对全部原因。余下位置仍须审格局。"
  );
  for (const { label, left, removed } of groups) {
    const caption = label + " · 余 " + left + " · 排除 " + removed.length;
    if (!removed.length) {
      add(box, "p", caption);
      continue;
    }
    const group = add(box, "details", "");
    add(group, "summary", caption);
    const list = add(group, "div", "");
    for (const { ju, v } of removed) {
      const { day, hour, cells } = v.board;
      const place =
        day === hour
          ? "日时同在" + cells[day].direction
          : "日" + cells[day].direction + "、时" + cells[hour].direction;
      const btn = add(list, "button", ju + "局 " + describe(v) + " · " + place);
      btn.type = "button";
      btn.dataset.excluded = ju + "/" + v.delta;
      btn.onclick = () => {
        if (!layoutActionAvailable(btn) || !panel.contains(btn)) return;
        openTrial(panel, ju, v.delta);
        box.open = false;
        const detail = panel.querySelector(".pair-detail");
        detail.tabIndex = -1;
        detail.focus();
      };
    }
  }
}
function openTrial(panel, ju, delta) {
  panel.querySelector('[data-ju="' + ju + '"]').click();
  panel.querySelector('[data-delta="' + delta + '"]').click();
}
// 多时仅保存索引。点选后仍用该时刻原四柱、原遁重排，不回写问时。
export function pairSpan(start, count, places) {
  return planTimes(start, count).map(time => {
    const rows = nine(time, places);
    const { ready } = rankedLayouts(chart(time), places, rows);
    const matches = rows.flatMap(({ c, options }) =>
      options.map(trial => {
        const { delta, board } = trial;
        const choice = ready.find(item => item.trial === trial);
        const cells = [...new Set([board.day, board.hour])].map(
          n => board.cells[n]
        );
        return {
          ju: c.ju,
          delta,
          site: choice && (choice.rest ? "休门单布" : "主格"),
          positions: cells.map(x => x.direction + x.door + "门"),
          controls: cells
            .map(wonderControl)
            .filter(Boolean)
            .map(x => x.name),
        };
      })
    );
    const { dun, pillars } = rows[0].c;
    return {
      time,
      dun,
      pillars,
      matches,
      favorable: layoutHits(rows),
      remaining: breakdown(rows).map(x => x.left),
    };
  });
}
function addHits(parent, hits, choose) {
  const box = document.createElement("details");
  box.className = "layout-hits";
  const append = (tag, text) => {
    const el = document.createElement(tag);
    el.textContent = text;
    box.append(el);
    return el;
  };
  const states = ["无四害待审", "四害待解", "另有限制", "仅一宫命中"];
  const groups = states.map(state => hits.filter(h => h.state === state));
  append(
    "summary",
    "休生开 · 六格复核　" +
      states.map((s, i) => s + " " + groups[i].length).join(" · ")
  );
  append(
    "p",
    "按天、地盘主干查同宫吉门。日时同宫只查一次，分宫须两边都合。四害待解不计为可直接布置。"
  );
  append(
    "p",
    layoutCatalog.map(([name, rule]) => name + "（" + rule + "）").join("、")
  );
  for (const group of groups)
    for (const h of group.sort(
      (a, b) =>
        Number(b.roles.some(r => r.patterns.includes("青龙转光"))) -
        Number(a.roles.some(r => r.patterns.includes("青龙转光")))
    )) {
      const btn = append(
        "button",
        [
          h.state,
          h.ju + "局",
          describe(h),
          ...h.roles.map(r =>
            [
              r.role + "宫" + r.direction + r.door + "门",
              r.patterns.join("、") || "未中六格",
              ...r.harms,
              r.control,
            ]
              .filter(Boolean)
              .join(" ")
          ),
          h.opposite.text,
          ...h.limits,
        ].join(" · ")
      );
      btn.type = "button";
      btn.dataset.layoutHit = h.ju + "/" + h.delta;
      btn.onclick = () => {
        if (!layoutActionAvailable(btn) || !parent.contains(btn)) return;
        choose(h);
        parent.parentElement
          ?.querySelector(".pair-detail")
          ?.scrollIntoView({ block: "start" });
      };
    }
  parent.append(box);
}
function showSpan(panel, start, count, places, useLayout) {
  const span = pairSpan(start, count, places);
  const info = document.createElement("p"),
    list = document.createElement("div"),
    view = document.createElement("div");
  list.className = "span-times";
  const found = span.filter(x => x.matches.length);
  const firstReady = found.find(e => e.matches.some(m => m.site));
  info.textContent =
    "每隔两小时取一个时点，共 " +
    count +
    " 个时点、" +
    count * 72 +
    " 个位置。" +
    found.length +
    " 个时点有日时位置待审。仅标有“可到场复核”的方案能直接带入，仍须核实现场及用途。";
  const totals = steps.map((_, i) =>
    span.reduce((sum, entry) => sum + entry.remaining[i], 0)
  );
  const summary = document.createElement("details");
  summary.className = "span-summary";
  const heading = document.createElement("summary");
  heading.textContent = "全部时点 · 逐项余数";
  summary.append(heading);
  for (const [i, [label]] of steps.entries()) {
    const line = document.createElement("p");
    line.textContent = label + " · " + totals[i];
    summary.append(line);
  }
  const totalsByTime = span.flatMap(e =>
    e.favorable.filter(h => ["无四害待审", "四害待解"].includes(h.state))
  );
  info.textContent +=
    " 六格配吉门另查 " +
    totalsByTime.length +
    " 处，其中四害待解 " +
    totalsByTime.filter(h => h.state === "四害待解").length +
    " 处。";
  panel.append(info, summary, list, view);
  for (const entry of span) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.trialTime = entry.time;
    const countReady = entry.matches.filter(m => m.site).length;
    btn.textContent =
      (countReady ? countReady + " 盘可到场复核 · " : "") +
      "开局 " +
      layoutWindow(entry.time) +
      " · " +
      layoutDeadline(entry.time) +
      " · " +
      entry.pillars[3] +
      "时 · " +
      entry.dun +
      "遁 · " +
      (entry.matches.length
        ? entry.matches.length + " 处待审"
        : "无原筛选结果") +
      " · 六格无害 " +
      entry.favorable.filter(h => h.state === "无四害待审").length +
      " · 四害待解 " +
      entry.favorable.filter(h => h.state === "四害待解").length;
    btn.onclick = () => {
      if (!panel.contains(list) || !panel.isConnected) return;
      if (btn.getAttribute("aria-pressed") === "true") return;
      for (const el of list.children)
        el.setAttribute("aria-pressed", String(el === btn));
      view.replaceChildren();
      const links = document.createElement("div"),
        board = document.createElement("div");
      view.append(links, board);
      showPairs(board, entry.time, places, { useLayout, start });
      for (const match of entry.matches) {
        const link = document.createElement("button");
        link.type = "button";
        link.dataset.trialChoice = match.ju + "/" + match.delta;
        link.textContent = [
          match.ju + "局",
          describe(match),
          ...match.positions,
          ...match.controls,
          ...(match.site ? [match.site + "可到场复核"] : []),
        ].join(" · ");
        link.onclick = () => {
          if (!panel.contains(link)) return;
          openTrial(board, match.ju, match.delta);
        };
        links.append(link);
      }
      const first = entry.matches.findIndex(m => m.site);
      links.children[Math.max(0, first)]?.click();
    };
    list.append(btn);
  }
  list.children[span.indexOf(firstReady ?? found[0] ?? span[0])].click();
}
function describe(v) {
  return turnLabel(v.delta);
}
function showPairs(panel, time, places, { origin, useLayout, start = time }) {
  const rows = nine(time, places, origin);
  const automatic = chart(time);
  if (origin && origin.ju !== automatic.ju)
    throw Error("原局局数不符，请重新选时。");
  const ready = useLayout ? rankedLayouts(automatic, places, rows).ready : [];
  // 预览、选印和单盘对照保留同一分段键。显示用交节首个不可用秒。
  const endExclusive = layoutEnd(time);
  const stamp = "开局 " + layoutWindow(time) + " · " + layoutDeadline(time);
  function timedTrial(c, trial, compareOnly = false) {
    const entry = auditTrial(
      c,
      trial,
      places,
      automatic.ju,
      compareOnly,
      currentFinanceSector()
    );
    if (entry && endExclusive) entry.endExclusive = endExclusive;
    return entry;
  }
  function add(parent, tag, content) {
    const el = document.createElement(tag);
    el.textContent = content;
    parent.append(el);
    return el;
  }
  function tabs(items, title, change) {
    const bar = add(panel, "div", "");
    bar.className = "pair-tabs";
    return items.map(item => {
      const button = add(bar, "button", title(item));
      button.type = "button";
      if (item.c) button.dataset.ju = item.c.ju;
      else button.dataset.delta = item.delta;
      button.onclick = () => {
        if (!layoutActionAvailable(button) || !panel.contains(button)) return;
        if (button.getAttribute("aria-pressed") === "true") return;
        for (const other of bar.children)
          other.setAttribute("aria-pressed", String(other === button));
        change(item);
      };
      return button;
    });
  }
  const overview = add(
    panel,
    "div",
    stamp +
      " · " +
      rows[0].c.pillars.join(" ") +
      "。九局共 72 个位置，" +
      (places.length
        ? "两宫均可摆放 " +
          rows.flatMap(r => r.trials).filter(v => v.fits).length +
          " 个，其中无四害 " +
          rows.flatMap(r => r.trials).filter(v => v.fits && v.clear).length +
          " 个。"
        : "") +
      "原位相克待核 " +
      rows.filter(r => r.trials[0].originReview).length +
      " 个。原位 " +
      rows.filter(
        r => !r.trials[0].issues.length && !r.trials[0].opposite.pending
      ).length +
      " 个、转后 " +
      rows.flatMap(r => r.options).filter(v => v.delta).length +
      " 个通过双宫复核。格局与用途另审，景门须结合事项。"
  );
  addHits(overview, layoutHits(rows), h => openTrial(panel, h.ju, h.delta));
  const audit = add(overview, "div", "");
  showAudit(
    audit,
    rows.flatMap(({ c, trials }) =>
      trials.map(t => timedTrial(c, t)).filter(Boolean)
    ),
    places
  );
  addBreakdown(overview, rows, panel, add);
  const juButtons = tabs(
    rows,
    r =>
      r.c.dun +
      "遁" +
      r.c.ju +
      "局" +
      (r.trials[0].originReview ? " · 原位相克" : "") +
      (r.options.length ? " · " + r.options.length + "处" : ""),
    r => {
      while (panel.children.length > 2) panel.lastElementChild.remove();

      function pair(el, board) {
        for (const n of new Set([board.day, board.hour])) {
          const cell = board.cells[n];
          const role =
            board.day === board.hour
              ? "日时同宫 · 日干为用神"
              : n === board.day
                ? "日干 · 用神"
                : "时干 · 事情";
          const control = wonderControl(cell);
          const line = add(
            el,
            "p",
            [
              role,
              describeLayout(cell),
              "暗干" + cell.shiftedOuter,
              places.length && !places.includes(n) ? "不在可摆放方位" : "",
              ...favorableNames(board, n).map(name => "六格复核 · " + name),
              cell.labels.length ? cell.labels.join("、") : "无四害",
              ...cell.blocks,
              control
                ? "三奇受制 · " +
                  control.name +
                  "（" +
                  control.why.replace(/。$/, "") +
                  "，W22 ¶1155–1156）"
                : "",
            ]
              .filter(Boolean)
              .join(" · ")
          );
          line.dataset.rolePalace = String(n);
        }
      }

      const controls = tabs(
        [...r.trials].sort((a, b) => clockwise(a.delta) - clockwise(b.delta)),
        v =>
          describe(v) +
          (v.issues.length
            ? ""
            : v.opposite.pending
              ? " · 先解对宫"
              : " · 待审"),
        v => {
          panel.querySelector(".pair-detail")?.remove();
          const detail = add(panel, "div", "");
          detail.className = "pair-detail";
          if (!origin) detail.id = "pairDetail";
          const b = v.board;
          add(
            detail,
            "b",
            stamp +
              "　" +
              r.c.pillars[2] +
              "日 " +
              r.c.pillars[3] +
              "时 · " +
              r.c.dun +
              "遁" +
              r.c.ju +
              "局 · " +
              describe(v)
          );
          detail.append(
            roleTable(automatic, r.c, b, v.delta ? describe(v) : "")
          );
          if (v.delta) detail.append(turnComparison(r.trials[0].board, b));
          if (v.westPair) {
            const { open, rest, weak, geng } = v.westPair;
            add(detail, "br", "");
            add(
              detail,
              "strong",
              weak
                ? "开休备选 · 两宫比合，天英仅限演艺行业取财，不列求财上选"
                : "开休另核 · 两宫比合"
            );
            add(detail, "p", oppositeReview(b, [open.n, rest.n]).text);
            for (const cell of [open, rest])
              add(detail, "p", describeLayout(cell));
            add(
              detail,
              "p",
              (geng.length ? geng.join("、") + "，保留限制。" : "") +
                "另核开休，不计入日时双宫通过数。"
            );
            // 现场口授只限这组主干、星门，不作普通择吉依据。
            if (
              open.star === "辅" &&
              rest.star === "英" &&
              open.sky[0] + open.ground[0] === "丁戊" &&
              rest.sky[0] + rest.ground[0] === "庚乙"
            ) {
              add(
                detail,
                "p",
                "求学看开门天辅，以表演谋生看休门天英。两项都可考虑，但过程较曲折。"
              );
            }
            appendLayoutRemedy(detail, b, [open.n, rest.n], "开休备选");
            add(detail, "strong", "日时原宫");
          }
          pair(detail, b);
          add(detail, "p", v.pairText);
          add(detail, "p", v.opposite.text);
          appendLayoutRemedy(detail, b);
          const middle = v.supports ? [] : bridges(b, places);
          for (const m of middle) {
            const cell = b.cells[m.n];
            const example = v.bridge?.cell.n === m.n;
            const line = add(
              detail,
              "p",
              [
                example && m.n === 2 ? "火克金，另核西南坤土通关" : "通关对照",
                bridgeLine(b, m),
                example && cell.sky.includes("丙") && cell.ground.includes("辛")
                  ? "丙辛为奇仪相合中的奇合"
                  : "",
                example && m.n === 2 && cell.sky[0] + cell.ground[0] === "戊壬"
                  ? "主格戊加壬，王氏讲义另记花费较大（W22 ¶474、W15 ¶1316 同文）。寄干不替代主格"
                  : "",
                places.length && !places.includes(m.n)
                  ? "此方不可用，不作通关 · " + cell.direction + "不在所选方位"
                  : "",
              ]
                .filter(Boolean)
                .join(" · ")
            );
            line.dataset.bridge = String(m.n);
            if (m.state !== "不取")
              appendLayoutRemedy(
                detail,
                b,
                [m.n],
                "通关备选 · " + cell.direction
              );
          }
          for (const n of new Set([b.day, b.hour, ...middle.map(m => m.n)]))
            appendPressure(
              detail,
              b.cells[n],
              !places.length || places.includes(n)
            );
          const picture = add(detail, "div", "");
          picture.innerHTML = boardGrid(b, b.day, true);
          if (b.day !== b.hour)
            picture
              .querySelector('[data-slot="' + b.hour + '"]')
              .classList.add("site-life");
          if (v.delta || automatic.ju !== r.c.ju) {
            const toggle = document.createElement("button");
            toggle.type = "button";
            toggle.className = "compare-pair";
            toggle.setAttribute("aria-expanded", "false");
            const label = v.delta
              ? automatic.ju === r.c.ju
                ? "并看原局与顺转盘"
                : "并看原局、自选与顺转盘"
              : "并看原局与自选盘";
            toggle.textContent = label;
            picture.before(toggle);
            let grid;
            toggle.onclick = () => {
              if (!layoutActionAvailable(toggle) || !panel.contains(toggle))
                return;
              const open = toggle.getAttribute("aria-expanded") !== "true";
              if (open) {
                grid = document.createElement("div");
                grid.className = "layout-compare pair-compare";
                turnColumns(
                  grid,
                  {
                    original: automatic.ju,
                    ju: r.c.ju,
                    dun: r.c.dun,
                    delta: v.delta,
                  },
                  rows[automatic.ju - 1].trials[0].board,
                  r.trials[0].board,
                  b
                );
                picture.after(grid);
              } else grid.remove();
              picture.hidden = open;
              toggle.setAttribute("aria-expanded", String(open));
              toggle.textContent = open ? "只看当前盘" : label;
            };
          }
          add(
            detail,
            "p",
            v.issues.length
              ? (v.originReview
                  ? "原位两宫相克，未计入双宫通过数 · "
                  : "复核 · ") + v.issues.join("；")
              : v.opposite.pending
                ? "对宫尚待处理，先不布局。"
                : "位置与禁项已核，须另审格局。"
          );
          const selected = ready.find(item => item.trial === v);
          if (selected) {
            const use = add(
              detail,
              "button",
              (selected.rest ? "休门单布" : "主格") +
                (time === start
                  ? ""
                  : " · 更新问时为 " + time.replace("T", " ")) +
                " · 带入现场复核"
            );
            use.type = "button";
            use.className = "trial-site";
            use.onclick = () => {
              if (layoutActionAvailable(use) && panel.contains(use))
                useLayout(selected, places);
            };
          }
          const printError = layoutPrintError(detail);
          const entry = v.delta && timedTrial(r.c, v);
          if (entry && printableTurn(entry)) {
            const btn = add(detail, "button", "打印转宫对照");
            btn.type = "button";
            btn.className = "print-turn";
            btn.onclick = () => {
              if (!layoutActionAvailable(btn) || !panel.contains(btn)) return;
              printError.textContent = "";
              try {
                printTurns([entry], places);
              } catch (e) {
                printError.textContent = e.message;
              }
            };
          }
          const print = add(detail, "button", "打印此盘作对照");
          print.type = "button";
          print.className = "print-trial";
          print.onclick = () => {
            if (!layoutActionAvailable(print) || !panel.contains(print)) return;
            printError.textContent = "";
            try {
              const entry = timedTrial(r.c, v, true);
              printSheets(
                [auditPage(entry, places, true)],
                layoutPrintTitle("自选局-单盘对照", [entry])
              );
            } catch (e) {
              printError.textContent = e.message;
            }
          };
        }
      );
      controls[0].click();
    }
  );
  juButtons[
    origin
      ? origin.ju - 1
      : Math.max(
          0,
          rows.findIndex(r => r.options.length)
        )
  ].click();
}

// 仅借用已选时段的起点，独立试排；不写回择吉表、问事盘或导出用的条目。
export function bindElectedPlan(root, date, period, current) {
  const time = date + "T" + period.start;
  root.hidden = false;
  root.open = false;
  root.innerHTML =
    '<summary></summary><fieldset><legend>可摆放方位（不选时查全部）</legend><div class="plan-directions"></div></fieldset><button type="button" data-run>查看布局</button><div data-trials></div>';
  root.querySelector("summary").textContent =
    "布局试排 · " + date + " " + period.start + " · " + period.hour + "时";
  fillDirections(root);
  const panel = root.querySelector("[data-trials]");
  root.oninput = () => panel.replaceChildren();
  root.querySelector("[data-run]").onclick = () => {
    if (!current() || root.hidden || !root.open || !root.contains(panel))
      return;
    panel.replaceChildren();
    try {
      const places = Array.from(
        root.querySelectorAll("fieldset input:checked"),
        el => Number(el.value)
      );
      showPairs(panel, time, places, { origin: period.board });
    } catch (e) {
      panel.textContent = e.message;
    }
  };
}
