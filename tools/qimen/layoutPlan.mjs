import { wonderControl } from "./combinations.mjs";
import { appendPressure } from "./pressureReview.mjs";
import { manualChart, ring } from "./chart.mjs";
import { layoutOptions, pairedTrials, trialDirection } from "./shift.mjs";
import { compass } from "../../shared/qimenFace.ts";
import { describeLayout } from "./siteLayoutView.mjs";
import { boardGrid } from "./electionView.mjs";

export function plans(start, count, places, withLife = false) {
  if (
    ![1, 12, 36].includes(count) ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(start)
  )
    throw Error("请核对起始时间与范围。");
  if (new Set(places).size < (withLife ? 2 : 1))
    throw Error(withLife ? "请至少选两个可摆放方位。" : "请选择可摆放的方位。");
  const first = Date.parse(start + "Z");
  if (
    !Number.isFinite(first) ||
    new Date(first).toISOString().slice(0, 16) !== start
  )
    throw Error("请核对起始日期。");
  const rows = [];
  for (let i = 0; i < count; i++) {
    const time = new Date(first + i * 7200000).toISOString().slice(0, 16);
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
  $("#pairRun").onclick = () => {
    clear();
    if (!base || root.hidden || $("#shift").hidden || !$("#manual").open)
      return;
    const panel = $("#pairResult");
    try {
      showPairs(panel, base.time, placesChosen());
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
      for (const o of rows) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = [
          o.time.replace("T", " "),
          o.dun + "遁" + o.ju + "局",
          o.delta
            ? (o.delta > 0 ? "顺转" : "逆转") + Math.abs(o.delta) + "宫"
            : "原位",
          o.rest.direction + "休门",
          o.second ? o.second.direction + "生门" : "",
          o.caution ? "通常不取" : "",
        ]
          .filter(Boolean)
          .join(" · ");
        button.onclick = () => {
          view.innerHTML = boardGrid(o.board, o.rest.n, true);
          if (o.second)
            view
              .querySelector('[data-slot="' + o.second.n + '"]')
              .classList.add("site-life");
          const note = document.createElement("p");
          note.textContent = button.textContent + "。" + o.caution;
          const descriptions = [o.rest, o.second].filter(Boolean).map(cell => {
            const p = document.createElement("p");
            p.textContent = describeLayout(cell);
            return p;
          });
          view.prepend(note, ...descriptions);
          const use = document.createElement("button");
          use.type = "button";
          use.textContent = "带入时间与局数，到场复核";
          use.onclick = () => {
            if (view.contains(use)) pick(o.time, o.ju);
          };
          view.append(use);
        };
        list.append(button);
      }
      list.firstElementChild?.click();
    } catch (e) {
      status.textContent = e.message;
    }
  };
  return c => {
    clear();
    base =
      !$("#shift").hidden && c?.method === "yinpan" && c.purpose === "question"
        ? c
        : null;
    root.hidden = !base;
  };
}

function showPairs(panel, time, places, origin) {
  const rows = Array.from({ length: 9 }, (_, i) => {
    const c = manualChart(time, i + 1);
    if (
      origin &&
      (c.dun !== origin.dun || c.pillars.join("") !== origin.pillars.join(""))
    )
      throw Error("原局与当前时间不符，请重新选时。");
    const trials = pairedTrials(c, places);
    return { c, trials, options: trials.filter(v => !v.issues.length) };
  });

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
      button.onclick = () => {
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
    time.replace("T", " ") +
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
      "仅供原位分看 " +
      rows.filter(r => r.trials[0].originReview).length +
      " 个。原位 " +
      rows.filter(r => !r.trials[0].issues.length).length +
      " 个、转后 " +
      rows.flatMap(r => r.options).filter(v => v.delta).length +
      " 个通过双宫复核。格局与用途另审，景门须结合事项。"
  );
  const describe = v =>
    v.delta === 0
      ? "原位"
      : (v.delta > 0 ? "顺" : "逆") + Math.abs(v.delta) + "宫";
  // 只索引时干宫所在方位。原局和转后禁项仍由双宫复核显示。
  const index = add(overview, "details", "");
  index.className = "hour-index";
  const title = add(index, "summary", "");
  add(
    index,
    "p",
    "只按可摆放方位和休、生、开门限方查盘。保留有四害或整局受限的位置，不作推荐。"
  );
  let trialButtons;
  const juButtons = tabs(
    rows,
    r =>
      r.c.dun +
      "遁" +
      r.c.ju +
      "局" +
      (r.trials[0].originReview ? " · 原位分看" : "") +
      (r.options.length ? " · " + r.options.length + "处" : ""),
    r => {
      while (panel.children.length > 2) panel.lastElementChild.remove();

      function pair(el, board) {
        for (const n of new Set([board.day, board.hour])) {
          const cell = board.cells[n];
          const role =
            board.day === board.hour
              ? "日时同宫"
              : n === board.day
                ? "日干"
                : "时干";
          add(
            el,
            "p",
            role +
              " · " +
              describeLayout(cell) +
              (cell.labels.length ? " · " + cell.labels.join("、") : "")
          );
        }
      }

      const controls = tabs(
        r.trials,
        v => describe(v) + (v.issues.length ? "" : " · 待审"),
        v => {
          panel.querySelector(".pair-detail")?.remove();
          const detail = add(panel, "div", "");
          detail.className = "pair-detail";
          if (!origin) detail.id = "pairDetail";
          const b = v.board;
          add(
            detail,
            "b",
            time.replace("T", " ") +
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
          if (v.westPair) {
            const { open, rest, weak, geng } = v.westPair;
            add(detail, "br", "");
            add(
              detail,
              "strong",
              weak
                ? "开休备选 · 两宫比合，财星均不强，不列求财上选"
                : "开休另核 · 两宫比合"
            );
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
            add(detail, "strong", "日时原宫");
          }
          pair(detail, b);
          const hour = b.cells[b.hour];
          const control = wonderControl(hour);
          const line = add(
            detail,
            "p",
            [
              (b.day === b.hour ? "日时同宫" : "时干宫") + "单看",
              hour.direction + hour.door + "门",
              "暗干" + hour.shiftedOuter,
              places.length && !places.includes(b.hour) ? "不在可摆放方位" : "",
              hour.labels.length ? hour.labels.join("、") : "无四害",
              ...hour.blocks,
              control
                ? "三奇受制 · " +
                  control.name +
                  "（" +
                  control.why.replace(/。$/, "") +
                  "，W22 ¶1155–1156）"
                : "",
              "单宫不代替双宫复核",
            ]
              .filter(Boolean)
              .join(" · ")
          );
          line.dataset.hourReview = String(b.hour);
          add(detail, "p", v.pairText);
          if (v.bridge) {
            const { cell, fits } = v.bridge;
            add(
              detail,
              "p",
              [
                "金克木，通关须金生水、水生木",
                describeLayout(cell),
                cell.sky.includes("丙") && cell.ground.includes("辛")
                  ? "丙辛为奇仪相合中的奇合"
                  : "",
                ...cell.labels,
                ...cell.blocks,
                !fits
                  ? "此方不可用，不作通关"
                  : cell.pressure
                    ? "须先解门迫，再复核"
                    : "通关另审",
                fits ? "" : "正北不在所选方位",
              ]
                .filter(Boolean)
                .join(" · ")
            );
          }
          for (const n of new Set([b.day, b.hour, ...(v.bridge ? [1] : [])]))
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
          add(
            detail,
            "p",
            v.issues.length
              ? (v.originReview
                  ? "原位可分看两宫，未计入双宫通过数 · "
                  : "复核 · ") + v.issues.join("；")
              : "位置与禁项已核，须另审格局。"
          );
        }
      );
      trialButtons = controls;
      controls[0].click();
    }
  );
  let jumpCount = 0;
  rows.forEach(({ c, trials }, j) =>
    trials.forEach((v, k) => {
      const b = v.board,
        x = b.cells[b.hour];
      if (places.length && !places.includes(b.hour)) return;
      if (!["休", "生", "开"].includes(x.door)) return;
      if (!trialDirection(b, b.hour, v.delta)) return;
      const control = wonderControl(x);
      const label = [
        c.ju + "局 " + describe(v),
        x.direction + x.door + "门",
        "天" + x.star,
        x.sky + "加" + x.ground,
        ...v.whole,
        ...v.hourLimits,
        ...(control ? [control.name] : []),
      ].join(" · ");
      const button = add(index, "button", label);
      button.type = "button";
      button.dataset.hourJump = c.ju + "/" + v.delta;
      jumpCount++;
      button.onclick = () => {
        if (!panel.isConnected || !panel.contains(index)) return;
        juButtons[j].click();
        if (k) trialButtons[k].click();
        index.open = false;
        const detail = panel.querySelector(".pair-detail");
        detail.tabIndex = -1;
        detail.focus();
      };
    })
  );
  title.textContent = "时干宫单看 · " + jumpCount + " 处符合门与方位";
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
    '<summary></summary><fieldset><legend>可摆放方位（不选时查全部）</legend><div class="plan-directions"></div></fieldset><button type="button" data-run>试排九局</button><div data-trials></div>';
  root.querySelector("summary").textContent =
    "布局复核 · " + date + " " + period.start + " · " + period.hour + "时";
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
      showPairs(panel, time, places, period.board);
    } catch (e) {
      panel.textContent = e.message;
    }
  };
}
