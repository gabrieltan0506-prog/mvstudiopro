/**
 * 输入 → 排盘入参、时段 → 年份、盘面 → 摘要。纯函数，不碰存储与模型。
 */
import { gainToolLinesZh, gainToolsFactsOf } from "./workingChecks";
import { chartWithLuckReserve, coversLuckThrough } from "../../../shared/bazi/luckCoverage";
import { buildBaziChart, getYearsContext, luckPartsInEffect, type BaziChart, type BaziInput, type TimingOptions, type YearContext } from "../../../shared/bazi";
import { outlookRanges } from "./outlookRanges";
import { baziOutlookPlan, baziOutlookSteps } from "../../../shared/baziDiagnosis";
import type { BaziChartSummary, BaziDiagnosisInput, BaziSpan } from "../../../shared/baziDiagnosis";
import { BAZI_SCHOOL_OPTIONS } from "./constants";
import { buildNatalStructure } from "./structure";

/**
 * 契约输入 → 引擎 BaziInput：
 * - 公历；
 * - 中国大陆出生且未给时区偏移 → autoChinaDst=true（1986–1991 夏令时自动换算）；
 * - 填了出生地才传经度（引擎据此启用真太阳时）；出生地带时区偏移时原样传；
 * - splitZiHour=true（区分早晚子时）；
 * - 流派选项取 BAZI_SCHOOL_OPTIONS。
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
  const startYear = input.startYear ?? beijingYearAt(nowMs);
  const engineInput = toBaziEngineInput(input);
  let chart = chartWithLuckReserve(engineInput, (base) => resolveSpanYears(base, input.span, startYear).toYear);
  if (!chart) throw new BaziSpanError("起算年份超出可推算范围");
  // 仅新单预检实际加购或在学附送的段数。旧表的范围函数仍可截短，不以短表接新单。
  const { span } = baziOutlookPlan(input);
  if (span) {
    const count = baziOutlookSteps(span);
    const complete = (candidate: BaziChart) => {
      const ranges = outlookRanges(candidate, startYear, span);
      return ranges.length === count * 2 && coversLuckThrough(candidate, ranges[ranges.length - 1]!.toYear);
    };
    if (!complete(chart)) {
      // 起算年所在步已由主时段覆盖。半步可能跨到下步，末年还要查后运进气。
      const luckSteps = Math.min(20, chart.luck.steps.length + Math.ceil(count) + 1);
      chart = buildBaziChart({ ...engineInput, luckSteps });
      if (!complete(chart)) throw new BaziSpanError("往后大势超出可推算范围");
    }
  }
  const range = resolveSpanYears(chart, input.span, startYear);
  const years = getYearsContext(chart, { fromYear: range.fromYear, toYear: range.toYear });
  return { chart, years, spanYears: years.map((y) => y.year), startYear, ...(range.luckStep ? { luckStep: range.luckStep } : {}) };
}

/** 某年实际所行大运（交运年取新运；进气之年取下步运，引擎 1.9.0 起）。起运之前以月柱当大运的不在此列（beforeFirstLuck 另给）。 */
export function activeLuckOf(y: YearContext) {
  return y.luckAfterTransition ?? y.luckEarlyEntry ?? y.luck;
}

/** 某年这步运当令的一半：stem = 前五年、branch = 后五年、switch = 干转支之年（两半各管一段）、whole = 十年统看 */
export type LuckHalfKind = "stem" | "branch" | "switch" | "whole";

/** 某年所行大运及其当令一半（给成文：说清是这步运的前五年还是后五年） */
export type LuckPeriodBrief = {
  luckGanzhi: string;
  half: LuckHalfKind;
  /** 口语说法，如「这步运的前五年（主要看天干癸）」 */
  halfZh: string;
  /** 无交运时刻按公历年近似（切换之年只知同年、不知先后） */
  uncertain: boolean;
};

/** 当令一半的口语说法（不带保证性措辞） */
export function luckHalfZh(half: LuckHalfKind, luck: { stem: string; branch: string }): string {
  if (half === "stem") return `这步运的前五年（主要看天干${luck.stem}）`;
  if (half === "branch") return `这步运的后五年（主要看地支${luck.branch}）`;
  if (half === "switch") return `这步运由前五年转入后五年的一年（天干${luck.stem}转到地支${luck.branch}）`;
  return "这步运（十年合看）";
}

/**
 * 各年所行大运（交运年取新运）及其当令一半（引擎 luckPartsInEffect；分运按主体系：天干管前五年、地支管后五年）。
 * 未起运的年不列。timing 须与匹配器、合成层同一份（BAZI_TIMING_OPTIONS）。
 */
export function luckPeriodsOf(chart: BaziChart, years: readonly YearContext[], timing: TimingOptions): Map<number, LuckPeriodBrief> {
  const out = new Map<number, LuckPeriodBrief>();
  for (let i = 0; i < years.length; i++) {
    const y = years[i];
    const l = activeLuckOf(y);
    if (!l) continue;
    try {
      const r = luckPartsInEffect(chart, { ganzhiYear: y.year }, l.step, timing);
      if (!r.parts.length) continue;
      const half: LuckHalfKind = r.mode !== "halves" ? "whole" : r.parts.length === 2 ? "switch" : r.parts[0];
      out.set(y.year, { luckGanzhi: l.ganzhi, half, halfZh: luckHalfZh(half, l), uncertain: r.uncertain });
    } catch {
      // 年份超出历表等：不给分运信息
    }
  }
  return out;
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
  const gainLines = gainToolLinesZh(gainToolsFactsOf(chart));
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
    natalStructure: buildNatalStructure(chart),
    ...(gainLines.length ? { gainToolsZh: gainLines } : {}),
  };
}
