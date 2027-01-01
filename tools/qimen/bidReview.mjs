import { beijingTimeBasis } from "../../shared/bazi/yinBirth.ts";
import { branchMatch } from "../../shared/bazi/yinBusiness.ts";
import { branchPalace, chart } from "./chart.mjs";
import { checkedQuestionChart } from "./election.mjs";
import { reviewBoard } from "./reviewBoard.mjs";
import { yinpanDaySpan } from "./timing.mjs";
import { watchPartialInput } from "./partialInput.mjs";

const labels = ["实际开标", "获知结果"];
const clock = (ms, seconds = false) =>
  new Date(ms + 8 * 3600000).toISOString().slice(11, seconds ? 19 : 16);

// W14 ¶986–988 只记当晚获讯，不能倒填开标时刻。只核原问时干宫，
// 不套用教材的艮宫、远转宫或冲填结论。缺时以北京时间整日与已过时间的交集为限。
export function bidReview(c, records, now = Date.now()) {
  if (c?.purpose !== "question" || c.method !== "yinpan" || c.manual || !c.time)
    throw Error("请使用阴盘问事原盘");
  if (!Array.isArray(records) || records.length !== 2 || !Number.isFinite(now))
    throw Error("请核对竞标记录");
  // 与电话问标一样，核实原盘后只用按问时重排的定位，不能借用布局盘。
  c = checkedQuestionChart(c);
  const ask = beijingTimeBasis(c.time).utcMs;
  const stem = c.pillars[3][0],
    n = c.locate(stem);
  // 记录最细到整秒，区间右端不含。录入当秒也允许已经核实的事件。
  const cutoff = Math.floor(now / 1000) * 1000 + 1000;
  const [opening, notice] = labels.map((label, i) => {
    const { date, time } = records[i] ?? {};
    if (date === "" && time === "") return null;
    if (
      typeof date !== "string" ||
      !/^\d{4}-\d\d-\d\d$/.test(date) ||
      typeof time !== "string" ||
      (time && !/^\d\d:\d\d(:\d\d)?$/.test(time))
    )
      throw Error("请核对" + label + "日期和时间");
    const from = date + "T" + (time || "00:00");
    const start = beijingTimeBasis(from).utcMs;
    if (start > now) throw Error(label + "尚未发生，请只填已核实记录");
    const span = !time ? 86400000 : time.length === 5 ? 60000 : 1000;
    const end = Math.min(start + span, cutoff);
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
            : time.length === 8
              ? "与问时同秒"
              : end - start === 1000
                ? "按记录范围仅余问时这一秒"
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
        let when = time;
        if (time.length === 5 && end - start < 60000) {
          const last = end - 1000;
          when +=
            "（仅核 " +
            clock(start, true) +
            (last > start ? " 至 " + clock(last, true) : "") +
            "）";
        }
        points.push(point(from, when));
      } else {
        const midnight = beijingTimeBasis(from).utcMs;
        const boundary = yinpanDaySpan(midnight).endExclusive;
        const zi = boundary.replace(" ", "T");
        const cut = beijingTimeBasis(zi).utcMs;
        const nextDay = midnight + 86400000;
        // 日界决定日柱，显示范围还须截到实际开标、获讯及录入时刻。
        const segment = (at, left, right, full) => {
          const lo = Math.max(start, left);
          const hi = Math.min(end, right);
          if (lo >= hi) return;
          if (lo === left && hi === right) {
            points.push(point(at, full));
            return;
          }
          const until =
            hi === nextDay
              ? "次日 00:00 前"
              : hi === cutoff
                ? "录入时 " + clock(now, true)
                : clock(hi, hi % 60000 !== 0) + " 前";
          points.push(point(at, clock(lo, lo % 60000 !== 0) + " 起至" + until));
        };
        segment(from, midnight, cut, boundary.slice(11) + " 前");
        segment(zi, cut, nextDay, boundary.slice(11) + " 起");
      }
      return { label, date, order, points };
    });
  return { stem, n, entries };
}

export function bidPanel(c) {
  const panel = document.createElement("details");
  panel.id = "bidReview";
  panel.innerHTML =
    "<summary>当前问事 · 核对开标与获讯</summary><small>只填同一项目已发生的记录，按北京时间，时刻不详可留空。两项可单独核对。秒数不详请留空，按所在分钟核对。改日期或时分会清空该项秒数。只列截至录入时且符合先后的范围，开标可与获讯同秒。换盘即清除，不打印。</small>";
  const fields = labels.map(label => {
    const row = document.createElement("div");
    row.className = "when-pick";
    row.innerHTML =
      "<label>" +
      label +
      '日期<input type="date" min="1901-01-01" max="2099-12-31" autocomplete="off"></label><label>' +
      label +
      '时分（选填）<input type="time" autocomplete="off"></label><label>' +
      label +
      '秒数（选填）<input type="text" size="6" placeholder="00–59" inputmode="numeric" autocomplete="off" disabled></label>';
    panel.append(row);
    return [...row.querySelectorAll("input")];
  });
  const result = document.createElement("div");
  result.setAttribute("aria-live", "polite");
  panel.append(result);
  panel.oninput = () => {
    result.replaceChildren();
    try {
      const records = fields.map(([date, time, second]) => {
        if (!date.validity.valid || !time.validity.valid)
          throw Error("请核对日期和时间");
        if (second.value && (!time.value || !/^[0-5]\d$/.test(second.value)))
          throw Error("请填写两位秒数（00–59），不确定时留空。");
        return {
          date: date.value,
          time: time.value + (second.value ? ":" + second.value : ""),
        };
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
          (records[labels.indexOf(label)].time
            ? ""
            : "时刻不详，以下范围仅供核对。") +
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
  for (const [date, time, second] of fields) {
    const reset = () => {
      second.value = "";
      second.disabled =
        !date.value ||
        !date.validity.valid ||
        !time.value ||
        !time.validity.valid;
    };
    for (const field of [date, time]) {
      field.oninput = reset;
      watchPartialInput(field, () => {
        reset();
        panel.oninput();
      });
    }
  }
  return panel;
}
