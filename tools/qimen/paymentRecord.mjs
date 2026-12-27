import { branchPalace, chart } from "./chart.mjs";
import { reviewBoard } from "./reviewBoard.mjs";
import { palaceLabels } from "../../shared/bazi/yinMarks.ts";

// 只有约定还款日可以在未来。各栏独立，缺少书面审批记录不推断为拒绝。
const stages = {
  loan: ["口头承诺", "书面批准", "放款通知", "实际到账"],
  repayment: ["对方回复", "约定还款", "实际收回"],
};
const zone = 8 * 3600000;
const day = 86400000;
export function paymentRecord(c, mode, records, now = Date.now()) {
  if (
    c?.purpose !== "question" ||
    c.method !== "yinpan" ||
    c.manual ||
    !c.time ||
    !Object.hasOwn(stages, mode)
  )
    throw Error("请核对原问事阴盘与款项");
  if (
    !Array.isArray(records) ||
    records.length !== stages[mode].length ||
    !Number.isFinite(now)
  )
    throw Error("请核对记录栏位");
  const ask = Date.parse(c.time + "+08:00");
  const entries = [];
  let earliest = -Infinity,
    notice = -Infinity;
  const warnings = [];
  for (const [i, label] of stages[mode].entries()) {
    const date = records[i]?.date,
      time = records[i]?.time;
    if (date === "" && time === "") continue;
    if (
      typeof date !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      typeof time !== "string" ||
      !/^([01]\d|2[0-3]):[0-5]\d$|^$/.test(time)
    )
      throw Error("请核对" + label + "日期和时间");
    const start = Date.parse(date + "T" + (time || "00:00") + ":00+08:00");
    if (
      !Number.isFinite(start) ||
      new Date(start + zone).toISOString().slice(0, 10) !== date ||
      date < "1901-01-01" ||
      date > "2099-12-31"
    )
      throw Error("请核对" + label + "日期");
    const end = start + (time ? 60000 : day);
    if (label !== "约定还款") {
      if (start > now) throw Error(label + "尚未发生，请只填已核实记录");
      if (end <= earliest)
        warnings.push(
          "请核对" + label + "与先前各栏的记录顺序，保留原填时间。"
        );
      if (label === "放款通知") notice = start;
      else earliest = Math.max(earliest, start);
      if (label === "实际到账" && end <= notice)
        warnings.push("放款通知晚于到账，按实收时间核对。");
    }
    // W09 ¶723、761。只知日期则保留子初两侧，不默认记录发生在中午。
    const at = clock => {
      const pillar = chart(date + "T" + clock).pillars[2],
        n = branchPalace(pillar[1]);
      return { pillar, n, marks: palaceLabels(n, c.cells[n], c.chief) };
    };
    const points = time ? [at(time)] : [at("00:00"), at("22:55")];
    const order =
      end <= ask
        ? "问前"
        : start > ask
          ? "问后"
          : time
            ? "与问时同分钟"
            : "与问时同日，先后待核";
    entries.push({ label, date, time, order, points });
  }
  const received = entries.some(v => v.label === stages[mode].at(-1));
  const note = received
    ? mode === "loan"
      ? "已登记借入款到账，不计经营收入。"
      : "已登记收回款项，是否全部收回另核。"
    : "没有实收记录，不能据此认定已到账或未到账。";
  return { entries, received, note: note + warnings.join("") };
}
export function paymentPanel(c, mode, seats) {
  const panel = document.createElement("details");
  panel.id = "paymentRecord";
  const add = (parent, tag, text) => {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    parent.append(el);
    return el;
  };
  add(
    panel,
    "summary",
    mode === "loan" ? "借入款 · 分阶段核对" : "借出款 · 约定与实收核对"
  );
  add(
    panel,
    "small",
    "只填已知记录，北京时间，时刻可留空。按原问事盘看日支位置，不据此定到账日。换盘或刷新后清除，不随页面打印。"
  );
  const fields = stages[mode].map(label => {
    const row = add(panel, "div");
    row.className = "when-pick";
    const date = add(add(row, "label", label + "日期"), "input");
    date.type = "date";
    date.min = "1901-01-01";
    date.max = "2099-12-31";
    const time = add(add(row, "label", label + "时间"), "input");
    time.type = "time";
    time.autocomplete = date.autocomplete = "off";
    return { date, time };
  });
  const reset = add(panel, "button", "清除记录");
  reset.type = "button";
  const result = add(panel, "div");
  result.setAttribute("aria-live", "polite");
  function render() {
    result.replaceChildren();
    try {
      const { entries, note } = paymentRecord(
        c,
        mode,
        fields.map(({ date, time }) => ({ date: date.value, time: time.value }))
      );
      if (!entries.length) return;
      add(result, "p", note);
      for (const record of entries) {
        const { label, date, time, order, points } = record;
        const title =
          label + " · " + date + (time ? " " + time : "") + " · " + order;
        const item = add(result, "section");
        add(item, "b", title);
        const marks = [...seats];
        const seen = new Set();
        for (const [i, { pillar, n, marks: limits }] of points.entries()) {
          const when = time ? "日支" : i ? "22:55 起" : "22:55 前";
          marks.push([n, when + " " + pillar]);
          const roles = seats
            .filter(s => s[0] === n || s[0] + n === 10)
            .map(([v, name]) => name + (v === n ? "同宫" : "对宫"));
          add(
            item,
            "small",
            when +
              " " +
              pillar +
              "日 · " +
              c.cells[n].name +
              "宫" +
              (roles.length ? "，" + roles.join("、") : "") +
              (seen.has(n)
                ? "，同宫只核一次"
                : limits.length
                  ? "，" + limits.join("、") + "，不以吉论"
                  : "") +
              "。"
          );
          seen.add(n);
        }
        item.append(reviewBoard(c, "问事原盘 · " + label, marks));
      }
    } catch (e) {
      result.textContent = e.message;
    }
  }
  for (const { date, time } of fields) date.oninput = time.oninput = render;
  reset.onclick = () => {
    for (const { date, time } of fields) date.value = time.value = "";
    render();
  };
  return panel;
}
