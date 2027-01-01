/**
 * 大运、流年。
 */
import {
  BRANCH_ELEMENT, HIDDEN_STEMS, STEM_ELEMENT, ganzhiFromIndex, hiddenStemRole, nayinOf,
  stemYinYang, tenGod, type Branch, type Stem,
} from "./constants";
import { fieldsToMs, yearGanzhiIndex, type LocalDateTime } from "./pillars";
import { formatLocal, type SolarTermInstant } from "./solarTerms";
import type { PillarDetail } from "./types";

export type Gender = "male" | "female";

/** 起运偏移（由出生至交节的时间按 3 天 = 1 年 折算） */
export interface LuckStartOffset {
  /** 出生到目标“节”的实际时间差（分钟，取整到分） */
  minutesToJie: number;
  years: number;
  months: number;
  days: number;
  hours: number;
  /** 折算后的精确年数（小数） */
  exactYears: number;
}

/** 单步大运 */
export interface LuckPillar extends PillarDetail {
  /** 第几步（1 起） */
  step: number;
  /** 交运时刻（出生地钟表时） */
  startLocal: string;
  /** 交运所在公历年 */
  startYear: number;
  /** 本步大运覆盖的最后一个公历年（startYear + 9） */
  endYear: number;
  /** 交运时周岁（小数，保留 2 位） */
  startAgeExact: number;
  /** 交运年的虚岁 = startYear − 出生公历年 + 1 */
  startAgeNominal: number;
}

/** 大运结果 */
export interface LuckInfo {
  /** forward = 顺排，backward = 逆排 */
  direction: "forward" | "backward";
  /** 顺逆规则说明 */
  directionRule: string;
  /** 起运依据的“节” */
  targetJie: { name: string; utcIso: string; beijingTime: string };
  offset: LuckStartOffset;
  /** 首步大运交运时刻（出生地钟表时） */
  startLocal: string;
  /** 折算规则说明 */
  roundingRule: string;
  steps: LuckPillar[];
}

/**
 * 公历加月（月末截断）：如 1 月 31 日 + 1 月 = 2 月 28/29 日；2 月 29 日 + 12 月 = 次年 2 月 28 日。
 * 输入输出均为“本地字段”毫秒。
 */
export function addMonthsClamped(fieldsMs: number, n: number): number {
  const d = new Date(fieldsMs);
  const total = d.getUTCFullYear() * 12 + d.getUTCMonth() + n;
  const y = Math.floor(total / 12);
  const m = total - y * 12;
  const dim = new Date(fieldsToMs(y, m + 2, 1) - 86_400_000).getUTCDate();
  return fieldsToMs(y, m + 1, Math.min(d.getUTCDate(), dim), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds());
}

/** 由天干地支构造带十神、藏干的柱详情 */
export function makePillarDetail(index: number, dayMaster: Stem, isDay = false): PillarDetail {
  const gz = ganzhiFromIndex(index);
  return {
    stem: gz.stem,
    branch: gz.branch,
    ganzhi: gz.stem + gz.branch,
    index: gz.index,
    nayin: nayinOf(gz.index),
    stemElement: STEM_ELEMENT[gz.stem],
    stemYinYang: stemYinYang(gz.stem),
    branchElement: BRANCH_ELEMENT[gz.branch as Branch],
    stemTenGod: isDay ? "日主" : tenGod(dayMaster, gz.stem),
    hiddenStems: HIDDEN_STEMS[gz.branch].map((s, i) => ({
      stem: s,
      role: hiddenStemRole(i),
      element: STEM_ELEMENT[s],
      tenGod: tenGod(dayMaster, s),
    })),
  };
}

/**
 * 排大运。
 * 顺逆：阳年（年干为阳）男命、阴年女命顺排；阴年男命、阳年女命逆排。
 * 起运：顺排取出生后第一个“节”，逆排取出生前最近一个“节”，
 * 时间差按 3 天 = 1 年、1 天 = 4 个月、1 时辰（2 小时）= 10 天、1 分钟 = 2 小时 折算，
 * 逐级向下取整（不四舍五入），再按公历日历依次加 年、月（月末截断）、日、时 到出生钟表时上得到交运时刻。
 */
export function computeLuck(args: {
  gender: Gender;
  yearStem: Stem;
  monthIndex: number;
  dayMaster: Stem;
  birthUtcMs: number;
  clockLocal: LocalDateTime;
  prevJie: SolarTermInstant;
  nextJie: SolarTermInstant;
  steps: number;
}): LuckInfo {
  const yang = stemYinYang(args.yearStem) === "阳";
  const forward = (yang && args.gender === "male") || (!yang && args.gender === "female");
  const jie = forward ? args.nextJie : args.prevJie;
  const minutes = Math.floor(Math.abs(jie.utcMs - args.birthUtcMs) / 60_000);
  let rem = minutes;
  const years = Math.floor(rem / 4320);
  rem -= years * 4320;
  const months = Math.floor(rem / 360);
  rem -= months * 360;
  const days = Math.floor(rem / 12);
  rem -= days * 12;
  const hours = rem * 2;
  const offset: LuckStartOffset = {
    minutesToJie: minutes,
    years, months, days, hours,
    exactYears: Math.round((minutes / 4320) * 10000) / 10000,
  };

  const c = args.clockLocal;
  const birthFieldsMs = fieldsToMs(c.year, c.month, c.day, c.hour, c.minute, c.second);
  let startMs = addMonthsClamped(birthFieldsMs, years * 12);
  startMs = addMonthsClamped(startMs, months);
  startMs += days * 86_400_000 + hours * 3_600_000;
  const start = new Date(startMs);

  const steps: LuckPillar[] = [];
  for (let i = 1; i <= args.steps; i++) {
    const idx = args.monthIndex + (forward ? i : -i);
    const s = new Date(addMonthsClamped(start.getTime(), 120 * (i - 1)));
    const startYear = s.getUTCFullYear();
    const ageExact = (s.getTime() - birthFieldsMs) / (365.2425 * 86_400_000);
    steps.push({
      ...makePillarDetail(idx, args.dayMaster),
      step: i,
      startLocal: formatLocal(s.getTime(), 0, false),
      startYear,
      endYear: startYear + 9,
      startAgeExact: Math.round(ageExact * 100) / 100,
      startAgeNominal: startYear - c.year + 1,
    });
  }
  return {
    direction: forward ? "forward" : "backward",
    directionRule: "阳年男、阴年女顺排；阴年男、阳年女逆排（年干阴阳以立春为界）",
    targetJie: { name: jie.name, utcIso: jie.utcIso, beijingTime: jie.beijingTime },
    offset,
    startLocal: formatLocal(start.getTime(), 0, false),
    roundingRule:
      "3天=1年、1天=4月、2小时=10天、1分钟=2小时，逐级向下取整（按分钟计，不四舍五入）；交运时刻 = 出生钟表时依次加 年、月（月末截断）、日、时",
    steps,
  };
}

/** 某公历年的流年干支（流年以立春交接，此处按公历年整体标注） */
export function annualPillar(year: number, dayMaster: Stem): PillarDetail & { year: number } {
  return { year, ...makePillarDetail(yearGanzhiIndex(year), dayMaster) };
}

/** 起运之前以月柱当大运时所用的步数（1.9.0 起，站长 2026-12-04 定案） */
export const MONTH_AS_LUCK_STEP = 0;

type LuckTable = {
  source?: string;
  direction?: LuckInfo["direction"];
  steps: ReadonlyArray<{ step?: number; startYear: number; index?: number; ganzhi?: string }>;
};

function adjacentStep(index: number, next: LuckTable["steps"][number], direction: LuckTable["direction"]) {
  const expected = ganzhiFromIndex(index + (direction === "forward" ? 1 : -1));
  return next.index === expected.index && next.ganzhi === expected.stem + expected.branch;
}

// 四柱给表从一重新编号，首行未必是实际第一步。原表还须按顺逆核对月柱。
export function hasFirstLuck(chart: { luck?: LuckTable | null; pillars: { month: { index: number } } }) {
  const luck = chart.luck;
  if (luck?.steps[0]?.step !== 1 || luck.source === "given" || luck.source === "none") return false;
  return !!luck.direction && adjacentStep(chart.pillars.month.index, luck.steps[0], luck.direction);
}

// 在年、月的历表容错之前检查。手填表只核原序号，排出的运表还要核相邻干支。
export function checkLuckOrder(luck?: LuckTable | null) {
  if (!luck) return;
  for (let i = 1; i < luck.steps.length; i++) {
    const prev = luck.steps[i - 1], next = luck.steps[i];
    const skipped = prev.step !== undefined && next.step !== undefined && next.step !== prev.step + 1;
    if (skipped || (luck.source !== "given" && luck.direction && prev.index !== undefined &&
      !adjacentStep(prev.index, next, luck.direction)))
      throw Error("大运表不连续，请核对缺失的运段");
  }
}

/**
 * 起运之前当大运用的月柱（1.9.0 起，取法：起运之前以月柱当大运看，流年照常）。step = 0；起止年为近似（止于首步交运前一年）。
 * 首步无据时为 null。
 */
export function monthAsLuckPillar(chart: {
  pillars: { month: { index: number } };
  dayMaster: { stem: Stem };
  luck?: LuckTable | null;
}): LuckPillar | null {
  const first = chart.luck?.steps?.[0];
  if (!first || !hasFirstLuck(chart)) return null;
  return {
    ...makePillarDetail(chart.pillars.month.index, chart.dayMaster.stem), step: MONTH_AS_LUCK_STEP, startLocal: "",
    startYear: first.startYear - 10, endYear: first.startYear - 1, startAgeExact: 0, startAgeNominal: 1,
  };
}
