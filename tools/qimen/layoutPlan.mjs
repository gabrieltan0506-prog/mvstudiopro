import { manualChart, ring } from "./chart.mjs";
import { layoutOptions, pairedTrials } from "./shift.mjs";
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
export function bindPlan($, pick) {
  const root = $("#layoutPlan"),
    status = root.querySelector("p[role]"),
    list = root.querySelector(".plan-list"),
    view = $("#planBoard");
  root.querySelector(".plan-directions").innerHTML = ring
    .map(
      n => `<label><input type="checkbox" value="${n}">${compass[n]}</label>`
    )
    .join("");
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

function showPairs(panel, time, places) {
  const rows = Array.from({ length: 9 }, (_, i) => {
    const c = manualChart(time, i + 1);
    const trials = pairedTrials(c, places);
    return { c, trials, options: trials.filter(v => !v.issues.length) };
  });
  const count = rows.reduce((sum, r) => sum + r.options.length, 0);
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
  add(
    panel,
    "p",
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
      count +
      " 个通过位置及禁项复核。格局与用途另审，景门须结合事项。"
  );
  const describe = v =>
    v.delta === 0
      ? "原位"
      : (v.delta > 0 ? "顺" : "逆") + Math.abs(v.delta) + "宫";
  const juButtons = tabs(
    rows,
    r =>
      r.c.dun +
      "遁" +
      r.c.ju +
      "局" +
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
          panel.querySelector("#pairDetail")?.remove();
          const detail = add(panel, "div", "");
          detail.id = "pairDetail";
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
          pair(detail, b);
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
              ? "复核 · " + v.issues.join("；")
              : "位置与禁项已核，须另审格局。"
          );
        }
      );
      controls[0].click();
    }
  );
  juButtons[
    Math.max(
      0,
      rows.findIndex(r => r.options.length)
    )
  ].click();
}
