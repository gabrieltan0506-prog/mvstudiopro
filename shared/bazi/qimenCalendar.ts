import { ganzhiFromIndex } from "./constants";
import { dayGanzhiIndex } from "./pillars";
import {
  getSolarTermsOfYear,
  SOLAR_TERMS,
  type SolarTermName,
} from "./solarTerms";
import type { QimenMethod } from "../qimenMethod";

export type RotatingMethod = Exclude<QimenMethod, "yinpan">;
// 每行同一节气上、中、下三元。按小寒至冬至排列。
const table = [
  "285",
  "396",
  "852",
  "963",
  "174",
  "396",
  "417",
  "528",
  "417",
  "528",
  "639",
  "936",
  "825",
  "714",
  "258",
  "147",
  "936",
  "714",
  "693",
  "582",
  "693",
  "582",
  "471",
  "174",
];
const dayMs = 86400000;
type Day = { year: number; month: number; day: number };
const ordinal = (d: Day) => Date.UTC(d.year, d.month - 1, d.day) / dayMs;
export function atTerm(t: number) {
  const y = new Date(t).getUTCFullYear();
  return [...getSolarTermsOfYear(y - 1), ...getSolarTermsOfYear(y)]
    .filter(v => v.utcMs <= t)
    .at(-1)!.name;
}
export interface TermRule {
  current: SolarTermName;
  chosen: SolarTermName;
  repeat: boolean;
}
const anchors = new Map<string, number>();
// 芒种和大雪本节超九日则再用一轮三元。取最后一轮上元，距交节日为 -9 至 +5 天。
// 相邻两个锚点必相距 12 或 13 个整局，多出的第 13 局只能重复末节。北京定气日定锚。
function lastUpper(year: number, index: 10 | 22) {
  const key = year + "-" + index;
  const hit = anchors.get(key);
  if (hit !== undefined) return hit;
  const t = getSolarTermsOfYear(year)[index];
  const d = new Date(t.utcMs + 8 * 3600000);
  const value = Math.floor(d.getTime() / dayMs);
  const lead =
    dayGanzhiIndex(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()) %
    15;
  const upper = value - lead + (lead > 9 ? 15 : 0);
  anchors.set(key, upper);
  return upper;
}
export function termRule(
  method: RotatingMethod,
  t: number,
  date: Day
): TermRule {
  const current = atTerm(t);
  if (method === "chaibu") return { current, chosen: current, repeat: false };
  if (method !== "zhirun") throw Error("请选择排法");
  const x = ordinal(date),
    y = date.year;
  const sequence = [y - 1, y, y + 1].flatMap(year =>
    ([10, 22] as const).map(idx => ({ idx, start: lastUpper(year, idx) }))
  );
  // 锚点当日按上一段的末节判断是否第二轮，跨阳历年也不重置三元。
  for (let i = 1; i < sequence.length; i++) {
    const a = sequence[i - 1],
      b = sequence[i];
    if (x < a.start + 15 || x >= b.start + 15) continue;
    const count = (b.start - a.start) / 15;
    if (count !== 12 && count !== 13) throw Error("置闰节序不连续");
    const step = Math.floor((x - a.start) / 15);
    return {
      current,
      chosen: SOLAR_TERMS[(a.idx + Math.min(step, 12)) % 24].name,
      repeat: step === 13,
    };
  }
  throw Error("置闰日期超界");
}

export function termNumbers(
  method: RotatingMethod,
  rule: TermRule,
  day: string
) {
  const idx = SOLAR_TERMS.findIndex(t => t.name === rule?.chosen);
  if (
    idx < 0 ||
    !SOLAR_TERMS.some(t => t.name === rule.current) ||
    typeof rule.repeat !== "boolean" ||
    (method === "chaibu" && (rule.current !== rule.chosen || rule.repeat)) ||
    (method === "zhirun" && rule.repeat && idx !== 10 && idx !== 22)
  )
    throw Error("排法与用局节气不符");
  const i = Array.from({ length: 60 }, (_, i) => i).find(i => {
    const g = ganzhiFromIndex(i);
    return day === g.stem + g.branch;
  });
  if (i === undefined) throw Error("缺少符头对应日柱");
  const top = ganzhiFromIndex(i - (i % 5));
  const yuan = Math.floor((i % 15) / 5);
  const dun: "阳" | "阴" = idx === 23 || idx < 11 ? "阳" : "阴";
  return {
    dun,
    ju: Number(table[idx][yuan]),
    fuTou: top.stem + top.branch,
    yuan: "上中下"[yuan] + "元",
  };
}
