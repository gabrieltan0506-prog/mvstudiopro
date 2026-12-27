import { beijingTimeBasis } from "../../shared/bazi/yinBirth.ts";
import { branchMatch } from "../../shared/bazi/yinBusiness.ts";
import { branchPalace, chart } from "./chart.mjs";
import { reviewBoard } from "./reviewBoard.mjs";
import { yinpanDaySpan } from "./timing.mjs";
import { watchPartialInput } from "./partialInput.mjs";

const labels = ["实际开标", "获知结果"];

// W14 ¶986–988 只记当晚获讯，不能倒填开标时刻。只核原问时干宫，
// 不套用教材的艮宫、远转宫或冲填结论。缺时以北京时间整日与已过时间的交集为限。
export function bidReview(c, records, now = Date.now()) {
  if (c?.purpose !== "question" || c.method !== "yinpan" || c.manual || !c.time)
    throw Error("请使用阴盘问事原盘");
  if (!Array.isArray(records) || records.length !== 2 || !Number.isFinite(now))
    throw Error("请核对竞标记录");
  const ask = beijingTimeBasis(c.time).utcMs;
  const stem = c.pillars[3][0],
    n = c.locate(stem);
  const [opening, notice] = labels.map((label, i) => {
    const { date, time } = records[i] ?? {};
    if (date === "" && time === "") return null;
    if (
      typeof date !== "string" ||
      !/^\d{4}-\d\d-\d\d$/.test(date) ||
      typeof time !== "string" ||
      (time && !/^\d\d:\d\d$/.test(time))
    )
      throw Error("请核对" + label + "日期和时间");
    const from = date + "T" + (time || "00:00");
    const start = beijingTimeBasis(from).utcMs;
    if (start > now) throw Error(label + "尚未发生，请只填已核实记录");
    const end = Math.min(start + (time ? 60000 : 86400000), now + 1);
    return { label, date, time, from, start, end };
  });

  // 两个记录都存在时，仅保留开标不晚于获讯的交集。仍不把一项的时刻填给另一项。
  if (opening && notice) {
    if (notice.end <= opening.start)
      throw Error("获讯早于开标，请核对两项记录");
    opening.end = Math.min(opening.end, notice.end);
    notice.start = Math.max(notice.start, opening.start);
  }
  const entries = [opening, notice]
    .filter(Boolean)
    .map(({ label, date, time, from, start, end }) => {
      const order =
        end <= ask
          ? "问前"
          : start > ask
            ? "问后"
            : time
              ? "与问时同分钟"
              : "与问时同日，先后待核";
      const point = (at, when) => {
        const pillar = chart(at).pillars[2];
        const day = branchPalace(pillar[1]);
        return {
          when,
          pillar,
          day,
          match: branchMatch(day, n) ?? "不同宫且不相对",
        };
      };
      const points = [];
      if (time) {
        points.push(point(from, time));
      } else {
        const boundary = yinpanDaySpan(
          beijingTimeBasis(from).utcMs
        ).endExclusive;
        const zi = boundary.replace(" ", "T");
        const cut = beijingTimeBasis(zi).utcMs;
        if (start < cut) points.push(point(from, boundary.slice(11) + " 前"));
        if (cut < end) points.push(point(zi, boundary.slice(11) + " 起"));
      }
      return { label, date, order, points };
    });
  return { stem, n, entries };
}

export function bidPanel(c) {
  const panel = document.createElement("details");
  panel.id = "bidReview";
  panel.innerHTML =
    "<summary>当前问事 · 核对开标与获讯</summary><small>只填同一项目已发生的记录，按北京时间，时刻不详可留空。两项可单独核对。缺时只列截至现在、符合开标和获讯先后的日界范围。换盘即清除，不打印。</small>";
  const fields = labels.map(label => {
    const row = document.createElement("div");
    row.className = "when-pick";
    row.innerHTML =
      "<label>" +
      label +
      '日期<input type="date" min="1901-01-01" max="2099-12-31" autocomplete="off"></label><label>' +
      label +
      '时间（选填）<input type="time" autocomplete="off"></label>';
    panel.append(row);
    return [...row.querySelectorAll("input")];
  });
  const result = document.createElement("div");
  result.setAttribute("aria-live", "polite");
  panel.append(result);
  panel.oninput = () => {
    result.replaceChildren();
    try {
      const records = fields.map(([date, time]) => {
        if (!date.validity.valid || !time.validity.valid)
          throw Error("请核对日期和时间");
        return { date: date.value, time: time.value };
      });
      const { stem, n, entries } = bidReview(c, records);
      if (!entries.length) return;
      const marks = [[n, "标事"]];
      for (const { label, date, order, points } of entries) {
        const line = document.createElement("p");
        const details = points.map(({ when, pillar, day, match }) => {
          marks.push([day, label + pillar[1]]);
          return (
            when +
            " · " +
            pillar +
            "日，" +
            c.cells[day].name +
            "宫，与标事" +
            match
          );
        });
        line.textContent =
          label +
          " · " +
          date +
          " · " +
          order +
          "。" +
          (points.length > 1 ? "时刻不详，两段仅供核对。" : "") +
          details.join("。") +
          "。";
        result.append(line);
      }
      result.append(
        reviewBoard(
          c,
          "原问时干" +
            stem +
            "在" +
            c.cells[n].name +
            "宫，日支只核位置，不推断中标或揭晓日期。",
          marks
        )
      );
    } catch (error) {
      result.textContent = error.message;
    }
  };
  for (const field of fields.flat()) watchPartialInput(field, panel.oninput);
  return panel;
}
