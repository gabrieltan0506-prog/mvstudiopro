import { observedFields, observedRange } from "./observedTime.mjs";

const instant = t => Date.parse(t + "+08:00");
const label = t => t.replace("T", " ").replace(/\.000$/, "");

// 只核本方向实际发生的事。一天可能跨两个连续的候选节月。
function compare(periods, start, end, clashLabel) {
  let covered = 0;
  const hits = [];
  for (const p of periods) {
    const duration =
      Math.min(end, instant(p.endExclusive)) -
      Math.max(start, instant(p.start));
    if (duration <= 0) continue;
    covered += duration;
    hits.push(p.pillar);
  }
  if (!hits.length) return "未落入所列时段。";
  const match =
    covered < end - start ? "仅部分重合，请核对时刻。" : "落在所列时段。";
  // 回报只有日期或分钟时可能横跨问时、交节，不把局部交集当成确切归属。
  const clash =
    hits.length === 1 && covered === end - start ? clashLabel(hits[0]) : "";
  return (
    hits.map(pillar => pillar + "月").join("或") +
    "，" +
    match +
    (clash ? clash + "。" : "") +
    (hits.length > 1 ? "跨交节，无法确定所属节月。" : "")
  );
}

export function jobReview(
  time,
  point,
  { direction, jobPeriods: periods, oppositeLabel },
  clashLabel
) {
  const past = direction === "past";
  const event = past ? "离职" : "找到合意工作";
  const box = document.createElement("div");
  box.id = "jobReview";
  box.className = "rank-term trade-record";
  box.onchange = e => e.stopPropagation();
  const heading = document.createElement("strong");
  heading.textContent =
    (past ? "离职回查" : "问后求职") +
    " · " +
    point.palace +
    "宫" +
    (past ? "本宫填实" : oppositeLabel);
  box.append(heading);
  const note = document.createElement("small");
  note.textContent =
    (past ? "只看问时以前。" : "从问时起看找工作的机会。") +
    "以下时段含起点、不含终点。原例没有确切离职日或录用回报。";
  box.append(note);
  for (const p of periods) {
    const line = document.createElement("p");
    line.textContent =
      p.pillar + "月 · " + label(p.start) + " 至 " + label(p.endExclusive);
    const clash = clashLabel(p.pillar);
    if (clash) {
      const mark = document.createElement("small");
      mark.dataset.clash = "";
      mark.textContent = clash;
      line.append(" · ", mark);
    }
    box.append(line);
  }
  if (!periods.length) {
    note.textContent += "历法范围内无可核时段。";
    return box;
  }
  const asked = instant(time);
  const entry = observedFields(event, (day, clock, now) => {
    const { start, end } = observedRange(event, day, clock, now);
    if (past && start >= asked) return "离职记录不早于问时，不纳入本次回查。";
    if (!past && end <= asked) return "记录早于问时，不纳入问后求职。";
    return event + "记录 · " + compare(periods, start, end, clashLabel);
  });
  box.append(entry);
  return box;
}
