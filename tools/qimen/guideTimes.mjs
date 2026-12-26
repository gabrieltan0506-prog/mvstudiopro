import { chosenDirections, verifyPeriod } from "./electionItems.mjs";
import { electionTopics } from "./election.mjs";

// 交给书页和打印的只有日历日期、钟点。逐段去重，不跨交节合并相邻时段。
export function guideTimes(model) {
  const days = [];
  for (const row of model.rows) {
    const { date, periods } = row;
    const times = new Set();
    for (const period of periods) {
      verifyPeriod(row, period);
      if (
        Object.keys(electionTopics).some(
          topic => chosenDirections(period, topic).length
        )
      )
        times.add(period.start + "–" + period.endExclusive);
    }
    if (times.size) days.push({ date, times: [...times] });
  }
  return days;
}

export function guideTable(days) {
  if (!days.length) return "";
  const rows = days.map(({ date, times }) => {
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !times.length ||
      !times.every(time => /^\d{2}:\d{2}–\d{2}:\d{2}$/.test(time))
    )
      throw Error("请重新查询吉日吉时");
    const [year, month, day] = date.split("-");
    return `<tr><th scope="row">${year} 年 ${+month} 月 ${+day} 日</th><td>${times.map(t => `<span>${t}</span>`).join(" ")}</td></tr>`;
  });
  return `<table class="guide-times"><thead><tr><th scope="col">吉日</th><th scope="col">吉时（北京时间）</th></tr></thead><tbody>${rows.join("")}</tbody></table>`;
}
