/**
 * 八字诊断输入页的纯函数：日期上限、提示判定、表单 → 契约输入、错误文案与进度。
 * 不引用排盘引擎与规则数据（盘面由服务端返回）。
 */
import {
  BAZI_MONTHLY_CREDITS_PER_MONTH,
  BAZI_SPAN_MONTHS,
  BAZI_TOPICS,
  baziMonthlyAddonCredits,
  baziDiagnosisPrice,
  baziOutlookPlan,
  type BaziMaritalStatus,
  type BaziOutlookSpan,
  type BaziSingleStage,
  type BaziBirthplace,
  type BaziCoverPalette,
  type BaziCoverStyle,
  type BaziDiagnosisInput,
  type BaziSpan,
  type BaziTopic,
} from "@shared/baziDiagnosis";
import { baziCityLabel, findBaziCity, isMainlandBaziCity } from "@shared/baziCities";

export const GUOXUE_MIN_YEAR = 1900;
/** 起算年份最多往后排多少年 */
export const GUOXUE_START_YEAR_AHEAD = 20;
/** 结果轮询间隔（流式不可用时） */
export const GUOXUE_POLL_MS = 3000;

export const GUOXUE_DST_HINT = "该时段中国大陆实行过夏令时，系统会自动换算";
export const GUOXUE_LATE_ZI_HINT = "按晚子时处理，日柱仍算当天";
export const GUOXUE_TRUE_SOLAR_HINT = "填写出生地后按真太阳时排盘，只影响日柱与时柱";
export const GUOXUE_DISCLAIMER = "内容为传统文化参考，不构成医疗、法律、投资建议。";

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** 公历某年某月的天数；年月未选时按 31 天给出上限。 */
export function daysInMonth(year: number | null, month: number | null): number {
  if (!month || month < 1 || month > 12) return 31;
  if (month === 2) return year && isLeapYear(year) ? 29 : year ? 28 : 29;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

/** 年月变化后日超出上限时收到上限。 */
export function clampDay(day: number | null, year: number | null, month: number | null): number | null {
  if (day == null) return null;
  return Math.min(day, daysInMonth(year, month));
}

/** 出生年份可选范围：今年 → 1900（倒序，近年在前）。 */
export function birthYearOptions(currentYear: number): number[] {
  const out: number[] = [];
  for (let y = currentYear; y >= GUOXUE_MIN_YEAR; y--) out.push(y);
  return out;
}

export function startYearBounds(currentYear: number, birthYear: number | null): { min: number; max: number } {
  return { min: Math.max(GUOXUE_MIN_YEAR, birthYear ?? GUOXUE_MIN_YEAR), max: currentYear + GUOXUE_START_YEAR_AHEAD };
}

/** 大陆出生且在 1986–1991 年：显示夏令时自动换算提示。 */
export function needsChinaDstHint(year: number | null, bornInMainlandChina: boolean): boolean {
  return bornInMainlandChina && year != null && year >= 1986 && year <= 1991;
}

/** 23:00–23:59 出生：晚子时提示。 */
export function isLateZiHour(hour: number | null): boolean {
  return hour === 23;
}

/** 世界各地实际使用过的时区偏移（分钟） */
export const GUOXUE_UTC_OFFSETS: readonly number[] = [
  -720, -660, -600, -570, -540, -480, -420, -360, -300, -240, -210, -180, -120, -60, 0, 60, 120, 180, 210, 240, 270, 300, 330, 345, 360, 390,
  420, 480, 525, 540, 570, 600, 630, 660, 720, 765, 780, 840,
];

export function formatUtcOffset(minutes: number): string {
  const sign = minutes < 0 ? "−" : "+";
  const abs = Math.abs(minutes);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return `UTC${sign}${h}${m ? `:${String(m).padStart(2, "0")}` : ""}`;
}

export type GuoxuePlace =
  | { kind: "none" }
  | { kind: "city"; province: string; city: string }
  | { kind: "other"; longitude: string; offsetMinutes: string };

export interface GuoxueFormState {
  gender: "" | "male" | "female";
  year: number | null;
  month: number | null;
  day: number | null;
  hour: number | null;
  minute: number | null;
  place: GuoxuePlace;
  name: string;
  span: BaziSpan;
  topics: BaziTopic[];
  startYear: string;
  /** 加购逐月细断 */
  includeMonthly: boolean;
  /** 封面色调：auto = 自动匹配（缺省），或手选五行 */
  coverPalette: BaziCoverPalette;
  /** 封面画风：缺省水墨写意 */
  coverStyle: BaziCoverStyle;
  includeAdminOnly: boolean;
  /** 婚姻状况（必填，三选一） */
  maritalStatus: "" | BaziMaritalStatus;
  /** 单身时必选：在学 / 已工作 */
  singleStage: "" | BaziSingleStage;
  /** 加购往后大势 */
  includeOutlook: boolean;
  /** 往后大势的长度 */
  outlookSpan: BaziOutlookSpan;
}

export function initialGuoxueForm(currentYear: number): GuoxueFormState {
  return {
    gender: "",
    year: null,
    month: null,
    day: null,
    hour: null,
    minute: null,
    place: { kind: "none" },
    name: "",
    span: "year1",
    topics: [],
    startYear: String(currentYear),
    includeMonthly: false,
    coverPalette: "auto",
    coverStyle: "ink",
    includeAdminOnly: false,
    maritalStatus: "",
    singleStage: "",
    includeOutlook: false,
    outlookSpan: "step1",
  };
}

/** 表单 → 往后大势的计价字段（单身在学自动带一步；勾了才带长度） */
export function guoxueOutlookFields(form: Pick<GuoxueFormState, "maritalStatus" | "singleStage" | "includeOutlook" | "outlookSpan">): {
  maritalStatus?: BaziMaritalStatus;
  singleStage?: BaziSingleStage;
  outlookSpan?: BaziOutlookSpan;
} {
  if (!form.maritalStatus) return {};
  // 单身还没选在学 / 已工作：先不带婚姻字段（报价按未提供算，表单会提示补选）
  if (form.maritalStatus === "single" && !form.singleStage) return {};
  return {
    maritalStatus: form.maritalStatus,
    ...(form.maritalStatus === "single" && form.singleStage ? { singleStage: form.singleStage } : {}),
    ...(form.includeOutlook ? { outlookSpan: form.outlookSpan } : {}),
  };
}

/** 往后大势这一项在表单上的状态：included = 单身在学自动带的长度；span = 实际出的长度；credits = 这一项实际加的积分（契约 baziOutlookPlan） */
export function guoxueOutlookState(form: Pick<GuoxueFormState, "maritalStatus" | "singleStage" | "includeOutlook" | "outlookSpan">) {
  return baziOutlookPlan(guoxueOutlookFields(form));
}

/** 出生地：未填视为大陆出生（不启用真太阳时）；港澳台与其他地区不按大陆处理。 */
export function resolvePlace(place: GuoxuePlace): { birthplace?: BaziBirthplace; bornInMainlandChina: boolean; invalidZh?: string } {
  if (place.kind === "none") return { bornInMainlandChina: true };
  if (place.kind === "city") {
    const city = findBaziCity(place.province, place.city);
    if (!city) return { bornInMainlandChina: true, invalidZh: "请选择出生城市" };
    const birthplace: BaziBirthplace = { label: baziCityLabel(city), longitude: city.longitude };
    if (city.timezoneOffsetMinutes !== undefined) birthplace.timezoneOffsetMinutes = city.timezoneOffsetMinutes;
    return { birthplace, bornInMainlandChina: isMainlandBaziCity(city) };
  }
  const longitude = parseLongitude(place.longitude);
  if (longitude == null) return { bornInMainlandChina: false, invalidZh: "请填写出生地经度（−180 到 180，东经为正）" };
  const offset = place.offsetMinutes.trim() === "" ? NaN : Number(place.offsetMinutes);
  if (!GUOXUE_UTC_OFFSETS.includes(offset)) return { bornInMainlandChina: false, invalidZh: "请选择出生地当时的时区" };
  const east = longitude >= 0;
  const label = `其他地区（${east ? "东" : "西"}经 ${Math.abs(longitude)}°）`;
  return { birthplace: { label, longitude, timezoneOffsetMinutes: offset }, bornInMainlandChina: false };
}

export function parseLongitude(raw: string): number | null {
  const text = raw.trim();
  if (!/^-?\d{1,3}(\.\d{1,4})?$/.test(text)) return null;
  const value = Number(text);
  return Number.isFinite(value) && value >= -180 && value <= 180 ? value : null;
}

export type GuoxueValidation =
  | { ok: true; input: Omit<BaziDiagnosisInput, "requestId"> }
  | { ok: false; problemsZh: string[] };

/**
 * 表单 → 契约输入（不含 requestId）。
 * includeAdminOnly 只在 canIncludeAdminOnly 为 true 时才带上。
 */
export function buildGuoxueInput(
  form: GuoxueFormState,
  opts: { currentYear: number; canIncludeAdminOnly: boolean },
): GuoxueValidation {
  const problems: string[] = [];
  if (!form.gender) problems.push("请选择性别");
  if (form.year == null || form.month == null || form.day == null) problems.push("请选择出生年月日");
  if (form.hour == null || form.minute == null) problems.push("请选择出生时分");
  if (form.year != null && (form.year < GUOXUE_MIN_YEAR || form.year > opts.currentYear)) problems.push("出生年份超出范围");
  if (form.day != null && form.day > daysInMonth(form.year, form.month)) problems.push("出生日期不存在，请重新选择");
  const place = resolvePlace(form.place);
  if (place.invalidZh) problems.push(place.invalidZh);
  const name = form.name.trim();
  if (name.length > 20) problems.push("姓名最多 20 个字");
  if (form.topics.length < 1) problems.push("请至少勾选一项");
  if (!form.maritalStatus) problems.push("请选择婚姻状况");
  else if (form.maritalStatus === "single" && !form.singleStage) problems.push("请选择在学或已工作");
  const bounds = startYearBounds(opts.currentYear, form.year);
  const startYear = /^\d{4}$/.test(form.startYear.trim()) ? Number(form.startYear.trim()) : NaN;
  if (!Number.isInteger(startYear) || startYear < bounds.min || startYear > bounds.max) problems.push(`起算年份请填 ${bounds.min}–${bounds.max}`);
  if (problems.length) return { ok: false, problemsZh: problems };

  const topics = BAZI_TOPICS.filter((t) => form.topics.includes(t));
  const input: Omit<BaziDiagnosisInput, "requestId"> = {
    gender: form.gender as "male" | "female",
    birth: { year: form.year!, month: form.month!, day: form.day!, hour: form.hour!, minute: form.minute! },
    bornInMainlandChina: place.bornInMainlandChina,
    span: form.span,
    topics,
    startYear,
  };
  if (place.birthplace) input.birthplace = place.birthplace;
  if (name) input.name = name;
  if (form.includeMonthly) input.includeMonthly = true;
  // 自动匹配不带字段（与旧请求一致）；手选五行才带上
  if (form.coverPalette && form.coverPalette !== "auto") input.coverPalette = form.coverPalette;
  // 缺省水墨不带字段；手选别的画风才带上
  if (form.coverStyle && form.coverStyle !== "ink") input.coverStyle = form.coverStyle;
  if (opts.canIncludeAdminOnly && form.includeAdminOnly) input.includeAdminOnly = true;
  Object.assign(input, guoxueOutlookFields(form));
  return { ok: true, input };
}

/** 逐月加购价：以服务端报价返回的 monthlyAddonCredits 为准，报价未到时按契约按时段计。 */
export function resolveMonthlyPrice(span: BaziSpan, quoted?: number | null): number {
  return typeof quoted === "number" && Number.isFinite(quoted) ? quoted : baziMonthlyAddonCredits(span);
}

/** 本地计价（勾选为 0 时返回 null）：与服务端扣费同一个契约函数 baziDiagnosisPrice；以服务端报价为准。 */
export function localGuoxueCredits(
  span: BaziSpan,
  topicCount: number,
  includeMonthly = false,
  outlook: { maritalStatus?: BaziMaritalStatus; singleStage?: BaziSingleStage; outlookSpan?: BaziOutlookSpan } = {},
): number | null {
  return topicCount < 1 ? null : baziDiagnosisPrice({ span, topics: new Array(topicCount).fill(0), includeMonthly, ...outlook });
}

/** 逐月加购的一句说明 */
export const GUOXUE_MONTHLY_NOTE_ZH: Record<BaziSpan, string> = {
  year1: "出这一年的 12 个月",
  year3: "出三年共 36 个月",
  luck10: "出十年共 120 个月",
};

/** 「+240 积分（12 个月 × 20）」 */
export function monthlyPriceNoteZh(span: BaziSpan, price: number): string {
  return `+${price} 积分（${BAZI_SPAN_MONTHS[span]} 个月 × ${BAZI_MONTHLY_CREDITS_PER_MONTH}）`;
}

/**
 * 进度百分比：stage 事件带了 done / total 时按它推进；否则按已完成节数。
 */
export function guoxueLiveProgress(stage: { done?: number; total?: number } | undefined, completedSections: number, totalSections: number): number {
  if (stage && typeof stage.done === "number" && typeof stage.total === "number" && stage.total > 0 && stage.done >= 0) {
    return guoxueProgressPercent(stage.done, stage.total);
  }
  return guoxueProgressPercent(completedSections, totalSections);
}

const TECH_LEAK = /gpt|claude|gemini|terra|\bsol\b|nano|banana|veo|omni|openai|google|anthropic|evolink|vertex|\bfly\b|vercel|deepseek|qwen|doubao|kimi|trpc|zod|undefined|null/i;

/** 只放行短的中文业务句；含链接、代码痕迹或供应商字样的一律换成兜底句。 */
export function friendlyGuoxueError(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const trimmed = message.trim();
  if (!trimmed || trimmed.length > 120) return fallback;
  if (!/[一-鿿]/.test(trimmed)) return fallback;
  if (/https?:|gs:\/\/|[{}<>[\]]|\bat\s+\S+\(/.test(trimmed)) return fallback;
  if (TECH_LEAK.test(trimmed)) return fallback;
  return trimmed;
}

/** 积分不足：显示充值入口 */
export function isInsufficientCredits(error: unknown, message: string): boolean {
  const code = (error as { data?: { code?: string } } | null)?.data?.code;
  return code === "PAYMENT_REQUIRED" || /积分不足|余额不足/.test(message);
}

export function readGuoxueJobId(search: string): string | null {
  const id = new URLSearchParams(search.startsWith("?") ? search : `?${search}`).get("job");
  return id && /^[A-Za-z0-9_-]{4,128}$/.test(id) ? id : null;
}

/** 进度：已完成节数 / 总节数（0–100 的整数）。 */
export function guoxueProgressPercent(completed: number, total: number): number {
  if (total <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((completed / total) * 100)));
}

/** 「2026–2028 年」；不连续时逐个列出。 */
export function formatYearsZh(years: number[]): string {
  if (!years.length) return "";
  const sorted = [...years].sort((a, b) => a - b);
  const consecutive = sorted.every((y, i) => i === 0 || y === sorted[i - 1] + 1);
  if (sorted.length === 1) return `${sorted[0]} 年`;
  return consecutive ? `${sorted[0]}–${sorted[sorted.length - 1]} 年` : `${sorted.join("、")} 年`;
}
