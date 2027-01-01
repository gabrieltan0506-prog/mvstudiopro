import {
  checkExamStudent,
  checkStudyMonth,
  studyRecord,
  studyYearContext,
} from "./studyYear.mjs";
import { reviewBoard } from "./reviewBoard.mjs";

// W09 ¶5273、5282：考生自报考期，八月来电时已经收到通知。回访不代填收件。
// 分栏用于复核同一次考试的已知记录，原例未按宫位反推录取日期。
const stages = {
  exam: "考试",
  scores: "公布成绩",
  notice: "收到录取通知",
  feedback: "回访",
};
export function studyStages(c, student, records) {
  checkExamStudent(c, student);
  const entries = [];
  for (const key of Object.keys(records))
    if (!Object.hasOwn(stages, key)) throw Error("请核对考试环节");
  for (const [key, label] of Object.entries(stages)) {
    const record = records[key];
    if (record === undefined) continue;
    const minuteOnly =
      record !== null &&
      typeof record === "object" &&
      !Array.isArray(record) &&
      Object.keys(record).length === 1 &&
      Object.hasOwn(record, "minute");
    const value = minuteOnly ? record.minute : record;
    if (typeof value !== "string" || !value)
      throw Error("请先填写公历月份、日期或时间");
    const parts =
      !minuteOnly && value.length === 7
        ? checkStudyMonth(c, value)
        : studyRecord(c, value, minuteOnly);
    for (const part of parts) studyYearContext(c, student, part);
    // 具体时刻不能用整天的首尾替代，同月只知月份也不能强定先后。
    const exact = !minuteOnly && value.includes("T");
    const start = exact ? Date.parse(value + "+08:00") : parts[0].start;
    const end = exact ? start + 1000 : parts.at(-1).end;
    if (
      ["scores", "notice"].includes(key) &&
      entries[0]?.key === "exam" &&
      end <= entries[0].start
    )
      throw Error(label + "早于考试，请核对是否为同一次考试");
    // 通用查日保留交节所在段，分栏回查只保留输入的这一秒。
    const entry = {
      key,
      label,
      value,
      start,
      end,
      parts: exact ? [{ ...parts[0], start, end }] : parts,
    };
    if (minuteOnly) entry.minuteOnly = true;
    entries.push(entry);
  }
  // 同一次考试不能晚于其成绩或通知。只排除不可能的区间，
  // 不设成绩与收件的先后，不用回访时间约束任何一项。
  const exam = entries.find(e => e.key === "exam");
  if (exam) {
    const later = entries.filter(e => e.key === "scores" || e.key === "notice");
    const narrow = (event, start, end) => {
      if (start === event.start && end === event.end) return;
      event.start = start;
      event.end = end;
      event.limited = true;
      event.parts = event.parts
        .map(p => ({
          ...p,
          start: Math.max(p.start, start),
          end: Math.min(p.end, end),
        }))
        .filter(p => p.start < p.end);
    };
    narrow(exam, exam.start, Math.min(exam.end, ...later.map(e => e.end)));
    for (const e of later) narrow(e, Math.max(e.start, exam.start), e.end);
  }
  return entries;
}

export function examComparison(c, student, learner, read, restore, refresh) {
  const root = document.createElement("details");
  root.id = "examComparison";
  root.innerHTML =
    '<summary>同一次考试 · 分阶段对照</summary><small>在上方填写公历月份、日期或北京时间，再选择对应环节。成绩和收件不能早于考试，回访独立核对。可只记一项，重记同一项会替换旧值。仅在本次问盘中保留。</small><div class="when-pick"><label>将上方时间记为<select aria-label="考试环节"></select></label><button type="button" data-record>记入对照</button><button type="button" data-clear>清空对照</button></div><small role="alert"></small><div data-records aria-live="polite"></div><small>《实战技术揭秘》第389–391页记问时为 2007 年 2 月 8 日 11:14。考生自报 6 月 8 日考试，8 月回访时已收到通知。收件日不详，不能拿问时或回访月代替。W09 ¶5273、5282。</small>';
  const choice = root.querySelector("select"),
    msg = root.querySelector("[role=alert]"),
    out = root.querySelector("[data-records]");
  for (const [key, label] of Object.entries(stages))
    choice.add(new Option(label, key));
  let records = {};
  let savedEntries = [];
  choice.onchange = () => {
    if (!root.isConnected) return;
    msg.textContent = "";
    // 切换环节只复核同值的已存记录，不替换正在填写的时间。
    refresh(savedEntries, choice.value);
  };
  function update(next, saved) {
    if (!root.isConnected) return;
    msg.textContent = "";
    try {
      const entries = studyStages(c, student, next);
      const view = document.createDocumentFragment();
      const marks = [[student.n, learner]];
      for (const entry of entries) {
        const { key, label, value, parts, limited } = entry;
        const line = document.createElement("div");
        line.className = "when-pick";
        const btn = document.createElement("button");
        btn.type = "button";
        btn.textContent =
          label +
          " · " +
          value.replace("T", " ") +
          (!entry.minuteOnly && value.length === 16 ? ":00" : "") +
          (entry.minuteOnly ? "（只知时分）" : "");
        btn.onclick = () => {
          if (!btn.isConnected) return;
          choice.value = key;
          msg.textContent = "";
          restore(entry);
        };
        const del = document.createElement("button");
        del.type = "button";
        del.textContent = "移除";
        del.setAttribute("aria-label", "移除" + label);
        del.onclick = () => {
          if (!del.isConnected) return;
          const copy = { ...records };
          delete copy[key];
          update(copy);
        };
        const note = document.createElement("small");
        note.textContent =
          parts.map(p => p.pillar + "年" + p.month.pillar + "月").join(" 或 ") +
          (parts.length > 1 ? "（交" + parts[1].month.jie + "前后待核）" : "") +
          (limited ? "（已按同次考试先后缩小范围）" : "");
        line.append(btn, del);
        view.append(line, note);
        for (const p of parts)
          marks.push([
            p.month.n,
            label +
              "·" +
              p.month.pillar[1] +
              "月" +
              (parts.length > 1 ? "？" : ""),
          ]);
      }
      if (entries.length) {
        const hint = document.createElement("small");
        hint.textContent =
          "点各项日期回看年、月原盘。问号代表交节前后两种可能。同宫只标一处，不推分数和录取。";
        view.append(reviewBoard(c, "考生原宫与各阶段月支", marks), hint);
      }
      records = next;
      savedEntries = entries;
      out.replaceChildren(view);
      refresh(entries, saved);
    } catch (e) {
      msg.textContent = e.message + "。本次未记入。";
    }
  }
  root.querySelector("[data-record]").onclick = () =>
    update({ ...records, [choice.value]: read() }, choice.value);
  root.querySelector("[data-clear]").onclick = () => update({});
  return root;
}
