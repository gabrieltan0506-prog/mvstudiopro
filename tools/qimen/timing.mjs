import { ganzhiFromIndex, ganzhiIndex } from "../../shared/bazi/constants.ts";
import {
  findSurroundingJie,
  lichunOfYear,
} from "../../shared/bazi/solarTerms.ts";
import { branchPalace, chart } from "./chart.mjs";
import { isTimingPoint } from "./read.mjs";

const zone = 8 * 3600000;
const day = 86400000;
const first = Date.UTC(1901, 0, 1) - zone;
const limit = Date.UTC(2100, 0, 1) - zone;
const beijing = ms => new Date(ms + zone).toISOString().slice(0, -1);

// W09 ¶730、733–738、761。沿用阴盘四柱的时间界线，
// 不按定局的春节切年，不按中气切月，不把交节瞬间提前五分钟。
function bounds(at, unit) {
  if (unit === "year") {
    const y = new Date(at).getUTCFullYear();
    const year = at < lichunOfYear(y) ? y - 1 : y;
    return [lichunOfYear(year), lichunOfYear(year + 1)];
  }
  if (unit === "month") {
    const { prev, next } = findSurroundingJie(at);
    return [prev.utcMs, next.utcMs];
  }
  // W09 ¶723、761。阴盘子初 22:55，每两小时换时辰，固定北京时。
  const zi = (22 * 60 + 55) * 60000 - zone;
  const span = unit === "hour" ? day / 12 : day;
  const start = Math.floor((at - zi) / span) * span + zi;
  return [start, start + span];
}

// W02 ¶42、149，W03 ¶19–21。问事对象由调用者明确选择。
// 两个方向都包含查询当期，同宫填和对宫冲分别取最近的 count 段。
export function timingWindows(time, point, options) {
  if (typeof time !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(time))
    throw Error("请提供精确到分钟的北京时间");
  const { unit, direction, count } = options ?? {};
  const index = ["year", "month", "day", "hour"].indexOf(unit);
  if (
    index < 0 ||
    !["future", "past"].includes(direction) ||
    !Number.isInteger(count) ||
    count < 1 ||
    count > 6
  )
    throw Error("请选择年、节月、日或时辰，过去或将来，每项查看一至六段");
  if (!isTimingPoint(time, point)) throw Error("请重新选择本次阴盘的应期对象");

  const pillar = chart(time, "yinpan").pillars[index];
  const origin = ganzhiIndex(pillar[0], pillar[1]);
  const step = direction === "future" ? 1 : -1;
  const fill = [],
    opposite = [];
  let current,
    warning = "";
  let at = Date.parse(time + ":00+08:00");
  for (let i = 0; fill.length < count || opposite.length < count; i++) {
    const [start, end] = bounds(at, unit);
    if (start < first || end > limit) {
      if (!current)
        throw Error("查询当期跨出 1901 至 2099 年，无法给出完整区间");
      warning = "已到历法边界，仅列出 1901 至 2099 年内的完整区间。";
      break;
    }
    const { stem, branch } = ganzhiFromIndex(origin + step * i);
    const row = {
      pillar: stem + branch,
      branch,
      start: beijing(start),
      endExclusive: beijing(end),
      current: i === 0,
    };
    if (row.current) current = row;
    const n = branchPalace(branch);
    if (n === point.n && fill.length < count) fill.push(row);
    if (n === 10 - point.n && opposite.length < count) opposite.push(row);
    at = step === 1 ? end : start - 1;
  }
  return { unit, direction, current, fill, opposite, warning };
}
