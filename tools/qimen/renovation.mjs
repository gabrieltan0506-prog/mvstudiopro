import { chart, branchPalace, ring } from "./chart.mjs";
import {
  electionCalendar,
  goodPattern,
  originalElectionChart,
} from "./election.mjs";
import { eligibleTarget, sameRecord } from "./electionTarget.mjs";

// W03 ¶128、W05 ¶225–234（马老师，限装修开工）。日干受害才查其余三纲。
// 四纲都受害才看纲外；其后无合适日期或时方，不倒过来放宽取宫。
function sourceRooms(board) {
  const stems = [
    [board.day, "日干"],
    [board.year, "年干"],
    [board.month, "月干"],
    [board.hour, "时干"],
  ];
  const safe = n => !board.cells[n].harms.length;
  const primary = safe(board.day)
    ? [board.day]
    : [...new Set(stems.map(([n]) => n).filter(safe))];
  const fromPillars = primary.length > 0;
  const originRooms = (fromPillars ? primary : ring.filter(safe)).map(n => ({
    n,
    direction: board.cells[n].direction,
    labels: board.cells[n].labels,
    roles: stems.filter(([at]) => at === n).map(([, name]) => name),
  }));
  return { originRooms, fromPillars };
}

// 用户口授取同宫的日支和时支，不取对冲。实际时段同方再过普通择吉，
// 不借原问局的好格、逐盘特例或开店、工作、经营的用途。
function candidate(p, n, askedAt) {
  if (branchPalace(p.hour[1]) !== n) return [];
  const cell = p.board.cells[n];
  const pattern = goodPattern(chart(p.window.slice(0, 16)), cell);
  if (!pattern) return [];
  const item = {
    topic: "renovation",
    name: "装修开工",
    askedAt,
    n,
    direction: cell.direction,
    pattern: pattern.name,
    pass: true,
    source: "W05 ¶225–234、用户口授、" + pattern.ref,
  };
  return eligibleTarget(p.board, item) ? [item] : [];
}

export function renovationCalendar(c) {
  const { time } = originalElectionChart(c);
  // 含问日，22:55 后按次日为第一日。当晚不另列子时，不把次轮零点当新问局。
  const daysLeft =
    (Date.UTC(2100, 0, 1) - Date.parse(time.slice(0, 10) + "T00:00Z")) /
    86400000;
  const model = electionCalendar(
    time,
    Math.min(daysLeft, time.slice(11) >= "22:55" ? 10 : 9)
  );
  const source = sourceRooms(model.cycles[0].board);
  const rows = model.rows.filter(r => r.dayInCycle > 0);
  for (const row of rows) {
    const n = branchPalace(row.pillar[1]);
    const selected = source.originRooms.some(room => room.n === n);
    for (const period of row.periods) {
      period.askedAt = time;
      period.dayInCycle = row.dayInCycle;
      period.renovation = selected ? candidate(period, n, time) : [];
    }
  }
  return { ...model, ...source, rows };
}

// 单张和批量都从原问时重排，校验问宫、轮内日序、交节边界与实际时盘。
export function renovationDirections(period) {
  const { askedAt, renovation } = period;
  if (
    !Array.isArray(renovation) ||
    renovation.length !== 1 ||
    !askedAt ||
    renovation[0]?.askedAt !== askedAt
  )
    return [];
  let fresh;
  try {
    const model = renovationCalendar(chart(askedAt));
    const row = model.rows[period.dayInCycle - 1];
    fresh = row?.periods.find(p => p.window === period.window);
  } catch {
    return [];
  }
  return fresh && sameRecord(fresh, period) ? renovation : [];
}

export function renovationScope({ time, originRooms, rows, fromPillars }) {
  const end = rows.at(-1)?.date;
  if (!end) return "问时已过支持范围内的最后时段，请核对日期。";
  const rooms = originRooms
    .map(
      r =>
        r.direction + (r.roles.length ? "（" + r.roles.join("、") + "）" : "")
    )
    .join("、");
  const source = !rooms
    ? "原问局没有无四害的宫位。"
    : (fromPillars ? "问局取" : "四纲均受害，另取") + rooms + "。";
  return (
    "仅查本处装修开工。问时 " +
    time.replace("T", " ") +
    "，查至 " +
    end +
    "。" +
    source +
    "按马老师第26集及实务取舍，日支、时支同落所选宫，再按奇门催运纳吉复核。以七天内为先，超过九天须重新起问，不推其他项目。"
  );
}
