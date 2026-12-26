import { manualChart, ring } from "./chart.mjs";
import { layoutOptions } from "./shift.mjs";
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
    list.replaceChildren();
    view.replaceChildren();
    status.textContent = "";
  }
  root.addEventListener("input", clear);
  $("#planRun").onclick = () => {
    clear();
    if (!base || root.hidden || $("#shift").hidden || !$("#manual").open)
      return;
    try {
      const count = Number($("#planSpan").value);
      const places = Array.from(
        root.querySelectorAll("fieldset input:checked"),
        e => Number(e.value)
      );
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
