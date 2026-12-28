import { shipmentMonths, yinpanDaySpan } from "./timing.mjs";
import { observedFields, observedRange } from "./observedTime.mjs";
import { chart } from "./chart.mjs";
import { tracePalace } from "./relatives.mjs";
import { reviewBoard } from "./reviewBoard.mjs";
import { palaceLabels } from "../../shared/bazi/yinMarks.ts";

// 同一压港案各稿的起盘时间。W12 ¶762–764 只记上午，不据此放宽到整个巳时。
const caseTimes = {
  "09:17": "W21、W23 ¶1161，W30、W31、W37、W38 ¶1875",
  "09:51": "W09 ¶3634，W16 ¶3631，W34 ¶3790",
  "10:14": "W24 ¶3655，W32 ¶3551",
};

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
  const result = { c, routes, cycles, complete: cycles.length === 12 };
  if (
    /^2005-11-17T\d\d:\d\d(?::00)?$/.test(time) &&
    Object.hasOwn(caseTimes, time.slice(11, 16)) &&
    c.dun === "阴" &&
    c.ju === 6 &&
    c.pillars.join("") === "乙酉丁亥乙巳辛巳" &&
    c.chief === 3 &&
    c.gate === 7 &&
    routes.length === 1 &&
    routes[0].map(r => r.stem + r.n).join("") === "辛6戊9丁8丙7"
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

// W09 ¶3668 只回报第一批。以所选路径本批的冲填段核实况，不代填其他批次。
function dispatchRecord(time, cycles, row, batch) {
  const label = "第" + batch + "批启运";
  const instant = t => Date.parse(t + "+08:00");
  const box = observedFields(label, (day, clock, now) => {
    const { start, end } = observedRange(label, day, clock, now);
    const periods = cycles.filter(
      m => instant(m.start) < end && instant(m.endExclusive) > start
    );
    const asked = instant(time);
    const order =
      end <= asked
        ? "早于问时，仅作回看"
        : start > asked
          ? "在问时之后"
          : clock.length === 8
            ? "与问时同刻"
            : "包含问时，无法确定先后";
    const notes = periods.map(m => {
      const hit = row.months.find(candidate => candidate.start === m.start);
      return m.pillar + "月" + (hit?.trigger ?? "未落入本批冲填段");
    });
    if (
      !periods.length ||
      instant(periods[0].start) > start ||
      instant(periods.at(-1).endExclusive) < end
    )
      notes.push("超出所列完整节月范围，无法核对");
    if (notes.length > 1) notes.push("跨交节，需核对具体时刻");
    return label + "记录 · " + notes.join("，") + "。" + order + "。";
  });
  box.dataset.dispatch = String(batch);
  box.className = "trade-record";
  return box;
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
      const { c, routes, cycles, complete, receipt } = shipmentReview(
        time,
        point
      );
      add(
        panel,
        "p",
        "仅供同一问事中事先排好批号的货物比对，最多四批。第一批取时干，随后从地盘干找同干的天盘落宫。节月从问时所在月起列十二个月，含当月已过部分。冲填只看动静，不断成败或实际启运日。"
      );
      if (!complete) add(panel, "p", "历法边界内不足十二个完整节月。");
      if (routes.length > 1)
        add(
          panel,
          "p",
          "地盘有寄干，各条路径分开复核，不自动选定。切换路径将清除各批录入。"
        );
      add(
        panel,
        "p",
        "只填本批实际启运时间。送达、盈利和收款另计。原案回报不会自动填入。"
      );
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
          if (btn.getAttribute("aria-pressed") === "true") return;
          for (const b of buttons)
            b.setAttribute("aria-pressed", String(btn === b));
          detail.replaceChildren(
            reviewBoard(
              c,
              "批次 · 问事原盘",
              rows.map((r, i) => [r.n, "第" + (i + 1) + "批"]),
              { focus }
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
              if (back.isConnected && panel.open) focus(row.n);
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
            detail.append(dispatchRecord(time, cycles, row, i + 1));
          }
          if (rows.length < 4)
            add(detail, "p", "此路回到已用宫位，后续批次不再推排。");
        };
      }
      if (routes.length === 1) buttons[0].click();
      if (receipt) {
        const original = add(panel, "details", "");
        add(original, "summary", "原案 · 当时的判断与事后回报");
        const clock = time.slice(11, 16);
        add(
          original,
          "p",
          "本次对照 " + clock + "（" + caseTimes[clock] + "）。"
        );
        add(
          original,
          "p",
          "2005 年 11 月 17 日各稿问时有别。" +
            Object.entries(caseTimes)
              .map(([at, source]) => at + " 见 " + source)
              .join("。") +
            "。W12 ¶762–764 只记上午。三种问时复排均为阴六局、辛巳时，四批依次看乾、离、艮、兑。同一案只计一次首批回报。"
        );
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
        "W09 ¶3661–3669、W21 ¶1184–1195、W24 ¶3680–3690 与《移星换斗实战技术揭秘》第 255–257 页同例。原案依次看乾、离、艮、兑，只有第一批有启运回报。原例未说明寄干取舍。"
      );
    } catch (e) {
      add(panel, "p", e.message);
    }
  };
}
