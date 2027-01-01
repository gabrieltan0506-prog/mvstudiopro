import { earthGodLabel } from "./electionGods.mjs";
import { chosenDirections, verifyPeriod } from "./electionItems.mjs";
import { dayPeriods, electionTopics, periodEnd } from "./election.mjs";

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
        times.add(period.start + "–" + periodEnd(date + "T" + period.start));
    }
    if (times.size) days.push({ date, times: [...times] });
  }
  return days;
}

// 从日期与时段重排打印注记，拒绝旧表中的禁用时神、跨节拼段和无入选用途的时段。
function timeCell(date, time) {
  const [from, end] = time.split("–");
  const [h, m] = from.split(":").map(Number);
  const p = dayPeriods(date, h * 60 + m).next().value;
  if (!p || p.start !== from || periodEnd(date + "T" + from) !== end)
    throw Error("请重新查询吉日吉时");
  const picks = Object.keys(electionTopics).flatMap(topic =>
    chosenDirections(p, topic)
  );
  if (!picks.length) throw Error("请重新查询吉日吉时");
  const caution = picks.some(
    item => earthGodLabel(p.board.cells[item.n].earthGod) === "修造慎用"
  );
  const { kind, label } = p.board.hourGod;
  return `<span>${time}${label ? ` <small class="hour-${kind}">${label}</small>` : ""}${caution ? " <small>修造慎用</small>" : ""}</span>`;
}

export function guideTable(days) {
  if (!days.length) return "";
  const rows = days.map(({ date, times }) => {
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !times.length ||
      !times.every(time => /^\d{2}:\d{2}–\d{2}:\d{2}(?::\d{2})?$/.test(time))
    )
      throw Error("请重新查询吉日吉时");
    const [year, month, day] = date.split("-");
    return `<tr><th scope="row">${year} 年 ${+month} 月 ${+day} 日</th><td>${times.map(t => timeCell(date, t)).join(" ")}</td></tr>`;
  });
  return `<table class="guide-times"><thead><tr><th scope="col">吉日</th><th scope="col">吉时（北京时间，不含结束时刻）</th></tr></thead><tbody>${rows.join("")}</tbody></table>`;
}
