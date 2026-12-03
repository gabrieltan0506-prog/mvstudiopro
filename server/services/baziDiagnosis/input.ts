/**
 * 输入 → 排盘入参、时段 → 年份、盘面 → 摘要。纯函数，不碰存储与模型。
 */
import { buildBaziChart, getYearsContext, type BaziChart, type BaziInput, type YearContext } from "../../../shared/bazi";
import type { BaziChartSummary, BaziDiagnosisInput, BaziSpan } from "../../../shared/baziDiagnosis";
import { BAZI_SCHOOL_OPTIONS } from "./constants";

/**
 * 契约输入 → 引擎 BaziInput：
 * - 公历；
 * - 中国大陆出生且未给时区偏移 → autoChinaDst=true（1986–1991 夏令时自动换算）；
 * - 填了出生地才传经度（引擎据此启用真太阳时）；出生地带时区偏移时原样传；
 * - splitZiHour=true（区分早晚子时）；
 * - 流派选项取 BAZI_SCHOOL_OPTIONS（待 44 课定）。
 */
export function toBaziEngineInput(input: Pick<BaziDiagnosisInput, "gender" | "birth" | "bornInMainlandChina" | "birthplace">): BaziInput {
  const tz = input.birthplace?.timezoneOffsetMinutes;
  const bornInMainland = input.bornInMainlandChina !== false;
  return {
    calendar: "gregorian",
    year: input.birth.year,
    month: input.birth.month,
    day: input.birth.day,
    hour: input.birth.hour,
    minute: input.birth.minute,
    gender: input.gender,
    ...(tz !== undefined ? { timezoneOffsetMinutes: tz } : {}),
    ...(bornInMainland && tz === undefined ? { autoChinaDst: true } : {}),
    ...(input.birthplace ? { longitude: input.birthplace.longitude } : {}),
    splitZiHour: true,
    yinRenMode: BAZI_SCHOOL_OPTIONS.yinRenMode,
    earthTomb: BAZI_SCHOOL_OPTIONS.earthTomb,
  };
}

/** 下单时刻的北京年份（UTC+8，不读服务器时区）。 */
export function beijingYearAt(nowMs: number): number {
  return new Date(nowMs + 8 * 3600_000).getUTCFullYear();
}

export class BaziSpanError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BaziSpanError";
  }
}

/**
 * 时段 → 年份区间：
 * - year1：startYear 一年；
 * - year3：startYear 起三年；
 * - luck10：startYear 所在那一步大运的十年（startYear ∈ [步.startYear, 步.endYear]）；尚未起运时取第一步大运。
 */
export function resolveSpanYears(chart: BaziChart, span: BaziSpan, startYear: number): { fromYear: number; toYear: number; luckStep?: number } {
  if (span === "year1") return { fromYear: startYear, toYear: startYear };
  if (span === "year3") return { fromYear: startYear, toYear: startYear + 2 };
  const steps = chart.luck.steps;
  if (!steps.length) throw new BaziSpanError("大运推算不可用");
  const first = steps[0]!;
  const step = startYear < first.startYear ? first : steps.find((s) => s.startYear <= startYear && startYear <= s.endYear);
  if (!step) throw new BaziSpanError("起算年份超出可推算范围");
  return { fromYear: step.startYear, toYear: step.endYear, luckStep: step.step };
}

export type BaziPrepared = {
  chart: BaziChart;
  years: YearContext[];
  spanYears: number[];
  startYear: number;
  luckStep?: number;
};

/** 排盘 + 取时段流年上下文（引擎报错原样抛出，由调用方映射为业务句）。 */
export function prepareBaziChart(input: BaziDiagnosisInput, nowMs: number): BaziPrepared {
  const chart = buildBaziChart(toBaziEngineInput(input));
  const startYear = input.startYear ?? beijingYearAt(nowMs);
  const range = resolveSpanYears(chart, input.span, startYear);
  const years = getYearsContext(chart, { fromYear: range.fromYear, toYear: range.toYear });
  return { chart, years, spanYears: years.map((y) => y.year), startYear, ...(range.luckStep ? { luckStep: range.luckStep } : {}) };
}

/** 某年实际所行大运（交运年取新运）。 */
export function activeLuckOf(y: YearContext) {
  return y.luckAfterTransition ?? y.luck;
}

/** 盘面摘要（结果页顶部；不含规则正文）。 */
export function buildChartSummary(chart: BaziChart, years: YearContext[]): BaziChartSummary {
  const conventionsZh = [chart.conventions.ziHour, chart.conventions.trueSolarTime];
  if (chart.conventions.daylightSaving) conventionsZh.push(chart.conventions.daylightSaving);
  const luckGanzhi: string[] = [];
  // 交运年按新运计（与引擎关系检测口径一致）
  for (const y of years) {
    const l = activeLuckOf(y);
    if (l && !luckGanzhi.includes(l.ganzhi)) luckGanzhi.push(l.ganzhi);
  }
  return {
    pillars: {
      year: chart.pillars.year.ganzhi,
      month: chart.pillars.month.ganzhi,
      day: chart.pillars.day.ganzhi,
      hour: chart.pillars.hour.ganzhi,
    },
    dayMaster: chart.dayMaster.stem,
    conventionsZh,
    years: years.map((y) => y.year),
    luckGanzhi,
  };
}
