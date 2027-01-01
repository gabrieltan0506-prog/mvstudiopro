/**
 * 八字排盘引擎（计算层）。
 *
 * 只做确定性的天文/历法计算与结构识别，不含任何断语、解释或 LLM 调用。
 * 主入口：{@link buildBaziChart}；流年查询：{@link getYearsContext}。
 */
export * from "./constants";
export * from "./types";
export {
  apparentSolarLongitude, deltaTSeconds, equationOfTimeMinutes, solveSolarLongitude,
} from "./astro";
export {
  SOLAR_TERMS, findSurroundingJie, getSolarTermsOfYear, lichunOfYear,
  type SolarTermInstant, type SolarTermName,
} from "./solarTerms";
export {
  PILLAR_LABEL, computeFourPillars, computeTimeBasis, dayGanzhiIndex, hourBranchOf,
  hourPillarFromDayStem, monthPillarFromYearStem, yearGanzhiIndex,
  type FourPillarsResult, type LocalDateTime, type PillarName, type RawPillar, type TimeBasis,
} from "./pillars";
export * from "./relations";
export {
  annualPillar, computeLuck, makePillarDetail, monthAsLuckPillar,
  type Gender, type LuckInfo, type LuckPillar, type LuckStartOffset,
} from "./luck";
export * from "./chinaDst";
export * from "./extras";
export { MONTH_FLOW_POSITION, getMonthsContext, type MonthBoundary, type MonthContext } from "./months";
export { gregorianToLunar, lunarToGregorian, type LunarDateInfo } from "./lunar";
export {
  ENGINE_VERSION, buildBaziChart, getYearsContext,
  type BaziChart, type BaziInput, type ChinaDstInfo, type NamedPillars, type YearContext, type YearQuery,
} from "./chart";
export * from "./timing";
export * from "./changsheng";
export * from "./xushi";
export * from "./tombState";
export * from "./pending";
export * from "./strength";
export * from "./timingSignals";
export * from "./combineElements";
export * from "./combineReading";
export * from "./foodWealth";
export * from "./balance";
export * from "./guardian";
export * from "./yinFood";
export * from "./fromTomb";
export * from "./sourceGuard";
export * from "./gainTools";
export { birthYinSeed, restoreYinPan, projectYinPeriod, YIN_METHOD, type BirthSeed } from "./yinBirth";
export { getBirthQimenYears } from "./qimenYears";
