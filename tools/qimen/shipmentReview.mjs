import { shipmentMonths, yinpanDaySpan } from "./timing.mjs";
import { chart } from "./chart.mjs";
import { tracePalace } from "./relatives.mjs";
import { reviewBoard } from "./reviewBoard.mjs";
import { palaceLabels } from "../../shared/bazi/yinMarks.ts";

// 批号由问者先定。寄干分路，走回已经用过的宫位停止，不猜下一批。
export function shipmentReview(time, point) {
  const { c, cycles } = shipmentMonths(time, point);
  const first = { stem: c.pillars[3][0], n: point.n };
  const { paths } = tracePalace(c, first.stem);
  const routes = [];
  for (const path of paths.future) {
    const rows = [];
    for (const { stem, n } of [first, ...path]) {
      if (rows.some(v => v.n === n)) break;
      const cell = c.cells[n];
      const months = cycles
        .filter(p => p.n === n || p.n === 10 - n)
        .map(p => ({
          ...p,
          trigger: p.n === n ? "填实" : cell.void ? "冲实" : "冲动",
        }));
      rows.push({ stem, n, months, limits: palaceLabels(n, cell, c.chief) });
    }
    if (!routes.some(r => JSON.stringify(r) === JSON.stringify(rows)))
      routes.push(rows);
  }
  const result = { c, routes, complete: cycles.length === 12 };
  if (
    (time === "2005-11-17T09:51" || time === "2005-11-17T09:51:00") &&
    routes.length === 1 &&
    routes[0].map(r => r.n).join("") === "6987"
  ) {
    // 原书只给来电日和“昨天”，公历 12 月 5 日含两个阴盘日柱。
    const midnight = "2005-12-05T00:00";
    const { endExclusive } = yinpanDaySpan(Date.parse(midnight + "+08:00"));
    const label = t => {
      const [, month, day] = chart(t).pillars;
      return month + "月" + day + "日";
    };
    result.receipt = {
      boundary: endExclusive.slice(11),
      before: label(midnight),
      after: label(endExclusive.replace(" ", "T")),
    };
  }
  return result;
}

export function bindShipment(root, point, time, focus) {
  const panel = document.createElement("details");
  panel.id = "shipment";
  const add = (el, tag, text) => {
    const node = document.createElement(tag);
    node.textContent = text;
    el.append(node);
    return node;
  };
  add(panel, "summary", "多批货物 · 从问时起向后查节月");
  root.after(panel);
  panel.ontoggle = () => {
    if (!panel.open || panel.children.length > 1 || !panel.isConnected) return;
    try {
      const { c, routes, complete, receipt } = shipmentReview(time, point);
      add(
        panel,
        "p",
        "仅供同一问事中事先排好批号的货物比对，最多四批。第一批取时干，随后从地盘干找同干的天盘落宫。节月从问时所在月起列十二个月，含当月已过部分。冲填只看动静，不断成败或实际启运日。"
      );
      if (!complete) add(panel, "p", "历法边界内不足十二个完整节月。");
      if (routes.length > 1)
        add(panel, "p", "地盘有寄干，各条路径分开复核，不自动选定。");
      const options = add(panel, "div", "");
      options.className = "when-pick";
      const detail = add(panel, "div", "");
      detail.setAttribute("aria-live", "polite");
      const buttons = [];
      for (const rows of routes) {
        const line = rows
          .map(r => (routes.length > 1 ? r.stem : "") + c.cells[r.n].name)
          .join(" → ");
        const btn = add(options, "button", line);
        btn.type = "button";
        buttons.push(btn);
        btn.onclick = () => {
          for (const b of buttons)
            b.setAttribute("aria-pressed", String(btn === b));
          detail.replaceChildren(
            reviewBoard(
              c,
              "批次 · 问事原盘",
              rows.map((r, i) => [r.n, "第" + (i + 1) + "批"])
            )
          );
          for (const [i, row] of rows.entries()) {
            const cell = c.cells[row.n];
            const from = i
              ? c.cells[rows[i - 1].n].name +
                "地盘" +
                row.stem +
                " → 天盘" +
                row.stem
              : "时干" + row.stem;
            const back = add(
              detail,
              "button",
              "第" + (i + 1) + "批 · " + from + " · " + cell.name + "宫"
            );
            back.type = "button";
            back.dataset.batch = String(i + 1);
            back.onclick = () => {
              if (back.isConnected) focus(row.n);
            };
            if (row.limits.length)
              add(detail, "p", row.limits.join("、") + "，不以吉论。");
            for (const m of row.months)
              add(
                detail,
                "p",
                m.pillar +
                  "月" +
                  (m.current ? "（当月）" : "") +
                  " · " +
                  m.trigger +
                  "　" +
                  m.start.replace("T", " ") +
                  " 至 " +
                  m.endExclusive.replace("T", " ") +
                  " 前"
              );
            if (!row.months.length)
              add(detail, "p", "范围内没有完整的对应节月。");
          }
          if (rows.length < 4)
            add(detail, "p", "此路回到已用宫位，后续批次不再推排。");
        };
      }
      if (routes.length === 1) buttons[0].click();
      if (receipt) {
        const original = add(panel, "details", "");
        add(original, "summary", "原案 · 当时的判断与事后回报");
        add(
          original,
          "p",
          "第一批看乾，原断 12 月 8 日前。12 月 6 日来电称前一天已启运，原书按亥月亥日记。"
        );
        add(
          original,
          "p",
          `按本项目阴盘，12 月 5 日 ${receipt.boundary} 前为${receipt.before}，${receipt.boundary} 起为${receipt.after}。原书未记启运时刻，不能确认实际落在哪一段。`
        );
        add(
          original,
          "p",
          "第二批看离，子月冲动，原断 2006 年 1 月 6 日前。第三批看艮，原断 3 月 8 日前。第四批看兑，原断 4 月。后三批未见回报。"
        );
        add(
          original,
          "p",
          "以上为原案所记的公历期限，不等同于交节时刻，不能照搬到其他批次。"
        );
      }
      add(
        panel,
        "small",
        "W09 ¶3661–3669、W21 ¶1184–1195 与《移星换斗实战技术揭秘》第 255–257 页同例。原案依次看乾、离、艮、兑，只有第一批有启运回报。原例未说明寄干取舍。"
      );
    } catch (e) {
      add(panel, "p", e.message);
    }
  };
}
