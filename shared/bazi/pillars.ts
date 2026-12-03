/**
 * 时间基准（钟表时 / 真太阳时）与四柱排盘。
 */
import {
  BRANCHES, STEMS, ganzhiFromIndex, type Branch, type Stem,
} from "./constants";
import { equationOfTimeMinutes } from "./astro";
import { findSurroundingJie, lichunOfYear, formatLocal, type SolarTermInstant } from "./solarTerms";

/** 本地日期时间（字段形式，不含时区） */
export interface LocalDateTime {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  /** “YYYY-MM-DD HH:mm:ss” */
  text: string;
}

/** 时间基准说明 */
export interface TimeBasis {
  /** clock = 直接使用输入钟表时间；trueSolar = 已换算为出生地真太阳时 */
  mode: "clock" | "trueSolar";
  /** 输入时区偏移（分钟，东八区 = 480），须已含当时夏令时 */
  timezoneOffsetMinutes: number;
  /** 是否使用了默认时区（未提供 timezoneOffsetMinutes 时默认 UTC+8） */
  timezoneDefaulted: boolean;
  /** 出生地经度（东经为正），未提供为 null */
  longitude: number | null;
  /** 输入的钟表时间 */
  clockLocal: LocalDateTime;
  /** 出生瞬间（UTC），ISO 字符串 */
  utcIso: string;
  /** 出生瞬间 Unix 毫秒（UTC） */
  utcMs: number;
  /** 经度修正（分钟）= 经度×4 − 时区偏移；clock 模式为 0 */
  longitudeCorrectionMinutes: number;
  /** 均时差（分钟）；clock 模式为 0 */
  equationOfTimeMinutes: number;
  /** 总修正（分钟） */
  totalCorrectionMinutes: number;
  /** 排日柱、时柱实际使用的本地时间 */
  effectiveLocal: LocalDateTime;
}

/** 柱名 */
export type PillarName = "year" | "month" | "day" | "hour";
export const PILLAR_LABEL: Record<PillarName, string> = { year: "年柱", month: "月柱", day: "日柱", hour: "时柱" };

/** 原始四柱（仅干支） */
export interface RawPillar {
  stem: Stem;
  branch: Branch;
  /** 六十甲子序号（0 = 甲子） */
  index: number;
}

function toLocal(msAsFields: number): LocalDateTime {
  const d = new Date(Math.round(msAsFields / 1000) * 1000);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
    second: d.getUTCSeconds(),
    text: formatLocal(msAsFields, 0),
  };
}

/** 构造本地字段对应的“伪 UTC”毫秒（仅用于字段运算） */
export function fieldsToMs(y: number, m: number, d: number, h = 0, mi = 0, s = 0): number {
  const dt = new Date(Date.UTC(2000, 0, 1, h, mi, s));
  dt.setUTCFullYear(y, m - 1, d); // 避免 0–99 年被映射为 19xx
  return dt.getTime();
}

/**
 * 计算时间基准。
 * @param trueSolar 是否换算真太阳时（需 longitude）
 */
export function computeTimeBasis(args: {
  year: number; month: number; day: number; hour: number; minute: number; second?: number;
  timezoneOffsetMinutes?: number; longitude?: number | null; trueSolar: boolean;
}): TimeBasis {
  const tzDefaulted = args.timezoneOffsetMinutes === undefined;
  const tz = args.timezoneOffsetMinutes ?? 480;
  const clockMs = fieldsToMs(args.year, args.month, args.day, args.hour, args.minute, args.second ?? 0);
  const utcMs = clockMs - tz * 60_000;
  const lon = args.longitude ?? null;
  let lonCorr = 0;
  let eot = 0;
  if (args.trueSolar && lon !== null) {
    lonCorr = lon * 4 - tz;
    eot = equationOfTimeMinutes(utcMs);
  }
  const total = lonCorr + eot;
  const mode = args.trueSolar && lon !== null ? "trueSolar" : "clock";
  return {
    mode,
    timezoneOffsetMinutes: tz,
    timezoneDefaulted: tzDefaulted,
    longitude: lon,
    clockLocal: toLocal(clockMs),
    utcIso: new Date(utcMs).toISOString(),
    utcMs,
    longitudeCorrectionMinutes: round3(lonCorr),
    equationOfTimeMinutes: round3(eot),
    totalCorrectionMinutes: round3(total),
    effectiveLocal: toLocal(clockMs + total * 60_000),
  };
}

function round3(x: number): number {
  return Math.round(x * 1000) / 1000;
}

/** 公历日期的儒略日数（整数，正午为界） */
export function julianDayNumber(y: number, m: number, d: number): number {
  return Math.floor(fieldsToMs(y, m, d) / 86_400_000) + 2440588;
}

/** 公历日期的日柱序号（0 = 甲子）。基准：2000-01-01 为 戊午日（序号 54）。 */
export function dayGanzhiIndex(y: number, m: number, d: number): number {
  return (((julianDayNumber(y, m, d) + 49) % 60) + 60) % 60;
}

/** 年柱序号：以立春为界的“干支年” */
export function yearGanzhiIndex(ganzhiYear: number): number {
  return (((ganzhiYear - 4) % 60) + 60) % 60;
}

/**
 * 五虎遁：由年干与月支求月柱序号。
 * 甲己之年丙作首（寅月 = 丙寅），乙庚之岁戊为头……
 */
export function monthPillarFromYearStem(yearStem: Stem, monthBranch: Branch): RawPillar {
  const ys = STEMS.indexOf(yearStem);
  const fromYin = (BRANCHES.indexOf(monthBranch) - 2 + 12) % 12; // 寅 = 0
  const s = ((ys % 5) * 2 + 2 + fromYin) % 10;
  return pillarOf(STEMS[s], monthBranch);
}

/**
 * 五鼠遁：由日干与时支求时柱。
 * 甲己还加甲（子时 = 甲子），乙庚丙作初……
 */
export function hourPillarFromDayStem(dayStem: Stem, hourBranch: Branch): RawPillar {
  const ds = STEMS.indexOf(dayStem);
  const b = BRANCHES.indexOf(hourBranch);
  return pillarOf(STEMS[((ds % 5) * 2 + b) % 10], hourBranch);
}

/** 小时（0–23）→ 时支：23–1 子，1–3 丑 …… */
export function hourBranchOf(hour: number): Branch {
  return BRANCHES[Math.floor((hour + 1) / 2) % 12];
}

function pillarOf(stem: Stem, branch: Branch): RawPillar {
  const s = STEMS.indexOf(stem);
  const b = BRANCHES.indexOf(branch);
  for (let i = 0; i < 60; i++) if (i % 10 === s && i % 12 === b) return { stem, branch, index: i };
  throw new Error(`干支不配：${stem}${branch}`);
}

/** 四柱计算结果 */
export interface FourPillarsResult {
  pillars: Record<PillarName, RawPillar>;
  /** 干支年（立春为界），如 2024-02-04 16:00 北京时间 → 2023 */
  ganzhiYear: number;
  /** 出生瞬间之前最近的“节”（月令起点） */
  prevJie: SolarTermInstant;
  /** 出生瞬间之后最近的“节” */
  nextJie: SolarTermInstant;
  /** 日柱实际所用的公历日期（23 点换日时为次日） */
  dayPillarDate: { year: number; month: number; day: number };
  /** 是否为 23:00–24:00 的子时（晚子时 / 夜子时） */
  isLateZiHour: boolean;
}

/**
 * 排四柱。
 * - 年柱：以立春精确时刻为界（按出生绝对时刻 UTC 比较）。
 * - 月柱：以十二“节”精确时刻为界，月干按五虎遁。
 * - 日柱：按 effectiveLocal 的公历日期，六十甲子循环。
 * - 时柱：按 effectiveLocal 的钟点定时支，五鼠遁定时干。
 * - 子时：splitZiHour=true（默认）时 23:00–24:00 为晚子时，日柱仍为当日，
 *   时干按“次日”日干起（五鼠遁）；00:00–01:00 为早子时，按当日。
 *   splitZiHour=false 时 23:00 即换日，日柱取次日，时干亦按次日日干起。
 *   两种设置下 23 点的时柱相同，差别只在日柱。
 */
export function computeFourPillars(basis: TimeBasis, splitZiHour: boolean): FourPillarsResult {
  const t = basis.utcMs;
  const utcYear = new Date(t).getUTCFullYear();
  // 干支年：先找 utcYear 的立春；UTC 年与本地年在年初最多差一天，立春在 2 月，安全
  const ganzhiYear = t >= lichunOfYear(utcYear) ? utcYear : utcYear - 1;
  const yIdx = yearGanzhiIndex(ganzhiYear);
  const yearP = ganzhiFromIndex(yIdx);
  const { prev, next } = findSurroundingJie(t);
  const monthP = monthPillarFromYearStem(yearP.stem, prev.monthBranch as Branch);

  const L = basis.effectiveLocal;
  const isLate = L.hour === 23;
  const dayDate = isLate && !splitZiHour ? addDays(L.year, L.month, L.day, 1) : { year: L.year, month: L.month, day: L.day };
  const dayP = ganzhiFromIndex(dayGanzhiIndex(dayDate.year, dayDate.month, dayDate.day));
  // 时干所依的日干：23 点一律按次日日干（两种设置均如此）
  const stemDate = isLate ? addDays(L.year, L.month, L.day, 1) : { year: L.year, month: L.month, day: L.day };
  const stemDay = ganzhiFromIndex(dayGanzhiIndex(stemDate.year, stemDate.month, stemDate.day));
  const hourP = hourPillarFromDayStem(stemDay.stem, hourBranchOf(L.hour));

  return {
    pillars: {
      year: { stem: yearP.stem, branch: yearP.branch, index: yearP.index },
      month: monthP,
      day: { stem: dayP.stem, branch: dayP.branch, index: dayP.index },
      hour: hourP,
    },
    ganzhiYear,
    prevJie: prev,
    nextJie: next,
    dayPillarDate: dayDate,
    isLateZiHour: isLate,
  };
}

/** 公历日期加减天数 */
export function addDays(y: number, m: number, d: number, n: number): { year: number; month: number; day: number } {
  const dt = new Date(fieldsToMs(y, m, d) + n * 86_400_000);
  return { year: dt.getUTCFullYear(), month: dt.getUTCMonth() + 1, day: dt.getUTCDate() };
}
