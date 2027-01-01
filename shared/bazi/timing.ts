/**
 * 应期时间层（计算层）：大运分运、流年边界、岁运到位、四柱大限、跨时间层成局，以及汇总入口 getTimingContext。
 *
 * 只做确定性计算，不含断语，不调用模型。纯函数：同样输入必得同样输出。
 *
 * 取法依据（负责人确认）：只按主体系讲授的取法，不按书面资料表。
 * - 主体系已讲到并确认的，直接采用，basis 标 "video"；
 * - 主体系未讲到的，按外部公开实现的通行做法做成可切换选项，注释写「待确认」，basis 标 "external"；
 *   默认值取「不下结论 / 最保守」的一档（宁可判不了也不硬判）。
 * - 凡会直接影响「断哪一年 / 哪一月」的选项，结果里都带 basis 字段说明用的是哪一档，便于以后回填。
 *
 * 对盘的读取：只读 pillarNames、pillars、dayMaster、luck.steps（step / startYear / endYear / 干支 /
 * 可选 startLocal、startYearUncertain）、input.yinRenMode、input.earthTomb、input.gregorian（可为 null）、
 * timeBasis（可为 null）、birthInference（四柱盘）。因此由四柱建的盘（fromPillars.ts）也能用；
 * 缺信息时给出明确的「无法判定」（null / status），不填假值。
 */
import {
  BRANCHES, HIDDEN_STEMS, STEMS, STEM_ELEMENT, BRANCH_ELEMENT, hiddenStemRole, tenGod,
  type Branch, type Element, type HiddenStemRole, type Stem, type TenGod,
} from "./constants";
import type { BaziChart, YearQuery } from "./chart";
import type { BaziChartFromPillars } from "./fromPillars";
import { normalizeExtrasOptions, rootOf, type RootMode } from "./extras";
import { MONTH_AS_LUCK_STEP, addMonthsClamped, checkLuckOrder, hasFirstLuck, annualPillar, makePillarDetail } from "./luck";
export { MONTH_AS_LUCK_STEP } from "./luck";
import { MONTH_FLOW_POSITION } from "./months";
import { dayGanzhiIndex, fieldsToMs, monthPillarFromYearStem, yearGanzhiIndex, type PillarName } from "./pillars";
import {
  BRANCH_CLASHES, BRANCH_DIRECTIONAL, BRANCH_SIX_COMBINES, BRANCH_TRIPLE_COMBINES, BRANCH_TRIPLE_PUNISHMENTS,
  DEFAULT_LU_MODE, DEFAULT_YIN_REN_MODE, LU, STEM_CLASHES, STEM_COMBINES, luBranchesOfStem, yangRenOf, type LuMode,
  type PositionedPillar, type YinRenMode,
} from "./relations";
import { formatLocal, getSolarTermsOfYear } from "./solarTerms";
import type { PillarDetail } from "./types";

/** 时间层计算接受的盘：完整排盘或四柱盘 */
export type TimingChart = BaziChart | BaziChartFromPillars;

/** 取法来源：video = 主体系已确认；external = 外部通行做法（待确认） */
export type TimingBasisSource = "video" | "external";

/** 流日在关系 / 到位检测中的位置标签 */
export const DAY_FLOW_POSITION = "dayFlow" as const;

// ---------------- 选项 ----------------

/**
 * 大运分运方式（按主体系取法，负责人确认）：
 * - halves（默认）：一步大运天干管前五年、地支管后五年（以交运时刻起算，交运后 60 个月起为运支）；
 * - whole：一步大运十年干支统看，不按前后五年切分（保留为选项）。
 * 两种方式下结果都给出「按位置的前后半段」（positionalHalf），供规则层自行取用。
 * 统看三条件与「非当令一半提前引动」为外部做法，见 luckWholeViewConditions / luckEarlyTriggers（默认都关）。
 */
export type LuckSplitMode = "halves" | "whole";

/**
 * 禄的取法见 relations.LuMode（1.7.0 起默认 sameElement：同五行两支都算禄，羊刃也在内，火土同宫；站长 2026-12-04 定案）。
 * course（原局无禄才以刃作半禄）与 standard（只取通行表）保留可选。
 */
// LuMode 由 relations 导出（index 经 export * 一并导出）

/**
 * 流年交接点（待确认）：
 * - lichun（默认）：立春精确时刻（与年柱约定一致，外部通行做法）；
 * - dongzhi：冬至精确时刻（干支年 Y 自 Y−1 年冬至起）；
 * - gregorian：公历 1 月 1 日 0 时（出生地钟表时）。
 * 主体系只说「年末已进下一年之气」，未给交接点；各档不一致的时段在结果里以 contested 标出，不硬判。
 * 流月一律以「节」为界（与 months.ts 相同），不受此项影响。
 */
export type YearBoundaryMode = "lichun" | "dongzhi" | "gregorian";

/** 大限年龄段表的一项（虚岁，含两端；toAge 为 null 表示此后一直） */
export interface DaxianSegment {
  pillar: PillarName;
  fromAge: number;
  toAge: number | null;
}

/** 内置大限表名（均待确认） */
export type DaxianTableName = "eighteen" | "fifteen";

/** 全部选项 */
export interface TimingOptions {
  luckSplitMode?: LuckSplitMode;
  /**
   * halves 档下，遇统看三条件（流年干与运干五合、流年支与运支六冲、运干运支同五行）即改为统看（外部做法，主体系没讲）。
   * 默认 false：条件照常列出（wholeView.conditions），但不改变当令。
   */
  luckWholeViewConditions?: boolean;
  /**
   * halves 档下，非当令一半被流年 / 流月同字、禄、原身、冲、合时标记「提前引动」（外部做法，主体系没讲）。
   * 默认 false：earlyTriggers 恒为空。只是标记，开了也不改变当令。
   */
  luckEarlyTriggers?: boolean;
  luMode?: LuMode;
  /**
   * 根的取法（rootOf 的 rootMode）。默认 chart：沿用盘上 input.extras.rootMode（引擎默认根基表，负责人指定保留）。
   * 主体系已讲的分级（墓库藏干为实根、寅申巳亥中气 / 余气为气根）体现在 grade 上。
   */
  rootMode?: RootMode | "chart";
  /** 是否输出半禄（丁见未、癸见丑；待确认）。默认 false（最保守）；输出时一律 grade = soft */
  includeHalfLu?: boolean;
  yearBoundary?: YearBoundaryMode;
  /** 大限表：内置名或自定义表。默认 eighteen；结果同时给出另一内置表的落点以便对照 */
  daxianTable?: DaxianTableName | readonly DaxianSegment[];
  /** 跨层成局是否要求至少一个原局字参与（默认 true） */
  formationRequireNatal?: boolean;
}

/** 选项默认值（凡 external 者均待确认） */
export const DEFAULT_TIMING_OPTIONS: Required<TimingOptions> = {
  luckSplitMode: "halves",
  luckWholeViewConditions: false,
  luckEarlyTriggers: false,
  luMode: DEFAULT_LU_MODE,
  rootMode: "chart",
  includeHalfLu: false,
  yearBoundary: "lichun",
  daxianTable: "eighteen",
  formationRequireNatal: true,
};

/** 规范化选项（缺省项取默认值） */
export function normalizeTimingOptions(o: TimingOptions = {}): Required<TimingOptions> {
  return { ...DEFAULT_TIMING_OPTIONS, ...o };
}

/** 各选项的来源性质（写进结果的 basis，便于回填） */
export const TIMING_OPTION_BASIS: Record<keyof TimingOptions, { source: TimingBasisSource; noteZh: string }> = {
  luckSplitMode: { source: "video", noteZh: "大运分前后五年（按主体系取法，负责人确认）：一步大运天干管前五年、地支管后五年，以交运时刻起算；十年统看保留为选项" },
  luckWholeViewConditions: { source: "external", noteZh: "分运时遇流年干合运干、流年支冲运支、运干支同五行即统看：外部做法，主体系没讲，待确认；默认不用（条件照列）" },
  luckEarlyTriggers: { source: "external", noteZh: "非当令一半遇流年 / 流月同字、禄、原身、冲、合即提前起作用：外部做法，主体系没讲，待确认；默认不标" },
  luMode: { source: "video", noteZh: "禄 = 与该干同五行的地支，羊刃也算在内；火土同宫（戊己按火的地支取，如戊见午、己见巳）；两支都算禄、不分半禄（站长 2026-12-04 定案）。course 档（原局无禄才以刃作半禄）与 standard 档（只取通行表）保留可选" },
  rootMode: { source: "video", noteZh: "根沿用引擎 extras 现有默认根基表（负责人指定保留）；墓库藏干为实根、寅申巳亥中气为气根（记 soft）：主体系已讲" },
  includeHalfLu: { source: "external", noteZh: "半禄（丁未、癸丑）为外部说法，待确认；默认不输出" },
  yearBoundary: { source: "external", noteZh: "立春为界为外部通行做法；主体系只说年末已进下一年之气，交接点待确认" },
  daxianTable: { source: "external", noteZh: "四柱大限年龄段为外部说法，待确认" },
  formationRequireNatal: { source: "external", noteZh: "跨层成局记 formation、不标化：外部通行做法，待确认" },
};

// ---------------- 表 ----------------

/** 半禄（外部说法，待确认）：丁见未、癸见丑。另说 己见未、戊见戌 等不采 */
export const HALF_LU: Readonly<Partial<Record<Stem, Branch>>> = { 丁: "未", 癸: "丑" };

/**
 * 原身：地支本气之天干。辰戌丑未没有天干原身（不得按土映射为戊己）。
 */
export const YUANSHEN: Readonly<Partial<Record<Branch, Stem>>> = {
  寅: "甲", 卯: "乙", 巳: "丙", 午: "丁", 申: "庚", 酉: "辛", 亥: "壬", 子: "癸",
};

/** 四库 */
const STORAGE: readonly Branch[] = ["辰", "戌", "丑", "未"];
/** 四隅神（寅申巳亥）：中气 / 余气为气根（主体系：虚气，可不作根） */
const CORNER: readonly Branch[] = ["寅", "申", "巳", "亥"];

/** 内置大限表（虚岁，均待确认） */
export const DAXIAN_TABLES: Record<DaxianTableName, readonly DaxianSegment[]> = {
  /** 年 1–18、月 18–35、日 35–55、时 55 以后（分界岁两段相接，落在分界岁时归后一段并标 overlap） */
  eighteen: [
    { pillar: "year", fromAge: 1, toAge: 18 },
    { pillar: "month", fromAge: 18, toAge: 35 },
    { pillar: "day", fromAge: 35, toAge: 55 },
    { pillar: "hour", fromAge: 55, toAge: null },
  ],
  /** 年 1–15、月 16–30、日 31–45、时 46 以后 */
  fifteen: [
    { pillar: "year", fromAge: 1, toAge: 15 },
    { pillar: "month", fromAge: 16, toAge: 30 },
    { pillar: "day", fromAge: 31, toAge: 45 },
    { pillar: "hour", fromAge: 46, toAge: null },
  ],
};

// ---------------- 小工具 ----------------

function samePair<T>(a: T, b: T, x: T, y: T): boolean {
  return (a === x && b === y) || (a === y && b === x);
}

function stemsCombine(a: Stem, b: Stem): Element | null {
  for (let i = 0; i < STEM_COMBINES.length; i++) {
    const [x, y, el] = STEM_COMBINES[i];
    if (samePair(a, b, x, y)) return el;
  }
  return null;
}
function stemsClash(a: Stem, b: Stem): boolean {
  return STEM_CLASHES.some(([x, y]) => samePair(a, b, x, y));
}
function branchesClash(a: Branch, b: Branch): boolean {
  return BRANCH_CLASHES.some(([x, y]) => samePair(a, b, x, y));
}
function branchesSixCombine(a: Branch, b: Branch): Element | null {
  for (let i = 0; i < BRANCH_SIX_COMBINES.length; i++) {
    const [x, y, el] = BRANCH_SIX_COMBINES[i];
    if (samePair(a, b, x, y)) return el;
  }
  return null;
}

/**
 * 某干的禄支（不看盘）：sameElement 返回同五行两支；standard 与 course 只返回通行禄。extension 恒为 false。
 * course 下的半禄（原局无禄时以刃作禄）取决于原局四支，只有带盘的 luBranchesInChart 才含。
 */
export function luBranchesOf(stem: Stem, mode: LuMode = "standard"): Array<{ branch: Branch; extension: boolean }> {
  return luBranchesOfStem(stem, mode).map((branch) => ({ branch, extension: false }));
}

/** luBranchesInChart 需要的盘字段（完整排盘、四柱盘、规则层测试盘均满足） */
export interface LuChartLike {
  pillarNames: readonly PillarName[];
  pillars: Partial<Record<PillarName, { branch: Branch }>>;
  input?: { yinRenMode?: YinRenMode } | null;
}

/**
 * 带盘的禄支（供规则层与本文件各处用）：
 * - mode = sameElement（缺省，1.7.0 起）：同五行两支都算禄（extension = false），不看原局；
 * - mode = course：通行禄（extension = false）；原局四支里没有该干的禄支时，
 *   追加其羊刃支（按盘上 input.yinRenMode，缺省 DEFAULT_YIN_REN_MODE）作半禄（extension = true）；
 *   阴干且 yinRenMode = none 时无刃，也就无半禄；
 * - mode = standard：只取通行禄，刃永不算禄。
 * stem 可以是原局天干，也可以是岁运天干（看的都是原局四支有没有它的禄）。
 */
export function luBranchesInChart(
  chart: LuChartLike, stem: Stem, mode: LuMode = DEFAULT_TIMING_OPTIONS.luMode,
): Array<{ branch: Branch; extension: boolean }> {
  if (mode !== "course") return luBranchesOf(stem, mode);
  const lu = LU[stem];
  const out = [{ branch: lu, extension: false }];
  const names = chart.pillarNames;
  for (let i = 0; i < names.length; i++) if (chart.pillars[names[i]]?.branch === lu) return out;
  const ren = yangRenOf(stem, chart.input?.yinRenMode ?? DEFAULT_YIN_REN_MODE);
  if (ren && ren !== lu) out.push({ branch: ren, extension: true });
  return out;
}

/** 时刻标记 */
export interface TimeMark {
  utcMs: number;
  /** UTC ISO（精确到秒） */
  utcIso: string;
  /** 北京时间 YYYY-MM-DD HH:mm:ss */
  beijingTime: string;
}

function mark(utcMs: number): TimeMark {
  return {
    utcMs,
    utcIso: new Date(Math.round(utcMs / 1000) * 1000).toISOString().replace(".000Z", "Z"),
    beijingTime: formatLocal(utcMs, 480),
  };
}

function tzOf(chart: TimingChart): number {
  const tb = chart.timeBasis as { timezoneOffsetMinutes?: number } | null | undefined;
  return tb?.timezoneOffsetMinutes ?? 480;
}

function checkYear(y: number): void {
  if (!Number.isInteger(y) || y < 1900 || y > 2099) throw new Error(`年份无效：${y}（应为 1900–2099 的整数）`);
}
function checkMonthNo(n: number): void {
  if (!Number.isInteger(n) || n < 1 || n > 12) throw new Error(`流月序号无效：${n}（应为 1–12，1 = 寅月）`);
}

// ---------------- 大运步（统一读取） ----------------

interface StepLike {
  step: number;
  stem: Stem;
  branch: Branch;
  ganzhi: string;
  startYear: number;
  endYear: number;
  startLocal?: string | null;
  startYearUncertain?: boolean;
}

/** 大运简要 */
export interface LuckBrief {
  step: number;
  ganzhi: string;
  stem: Stem;
  branch: Branch;
  startYear: number;
  endYear: number;
  /** 交运时刻（出生地钟表时）；四柱盘为 null */
  startLocal: string | null;
  /** 交运时刻（UTC 毫秒）；无交运时刻为 null */
  startUtcMs: number | null;
  /** 四柱盘反推大运时，起运年可能差一年 */
  startYearUncertain: boolean;
}

interface StepInfo extends LuckBrief {
  firstKnown: boolean;
  /** 运支当令的起点（交运后 60 个月）；无交运时刻为 null */
  halfUtcMs: number | null;
  /** 本步结束（下一步交运，或交运后 120 个月）；无交运时刻为 null */
  endUtcMs: number | null;
}

function parseLocalMs(t: string | null | undefined, tz: number): number | null {
  if (typeof t !== "string") return null;
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})/.exec(t);
  if (!m) return null;
  return fieldsToMs(+m[1], +m[2], +m[3], +m[4], +m[5]) - tz * 60_000;
}

function stepInfos(chart: TimingChart): { steps: StepInfo[]; precise: boolean } {
  const raw = ((chart.luck?.steps ?? []) as unknown as StepLike[]);
  checkLuckOrder(chart.luck);
  const tz = tzOf(chart);
  const steps: StepInfo[] = raw.map((s) => {
    const startUtcMs = parseLocalMs(s.startLocal, tz);
    let halfUtcMs: number | null = null;
    let endUtcMs: number | null = null;
    if (startUtcMs !== null) {
      const fields = startUtcMs + tz * 60_000;
      halfUtcMs = addMonthsClamped(fields, 60) - tz * 60_000;
      endUtcMs = addMonthsClamped(fields, 120) - tz * 60_000;
    }
    return {
      firstKnown: s.step === 1 && hasFirstLuck(chart),
      step: s.step, ganzhi: s.ganzhi, stem: s.stem, branch: s.branch, startYear: s.startYear, endYear: s.endYear,
      startLocal: typeof s.startLocal === "string" ? s.startLocal : null,
      startUtcMs, startYearUncertain: s.startYearUncertain === true, halfUtcMs, endUtcMs,
    };
  });
  const precise = steps.length > 0 && steps.every((s) => s.startUtcMs !== null);
  if (precise) {
    for (let i = 0; i + 1 < steps.length; i++) steps[i].endUtcMs = steps[i + 1].startUtcMs;
  }
  return { steps, precise };
}

function brief(s: StepInfo | null): LuckBrief | null {
  if (!s) return null;
  return {
    step: s.step, ganzhi: s.ganzhi, stem: s.stem, branch: s.branch, startYear: s.startYear, endYear: s.endYear,
    startLocal: s.startLocal, startUtcMs: s.startUtcMs, startYearUncertain: s.startYearUncertain,
  };
}

// ---------------- 流年边界 ----------------

/** 干支年 year 的起止时刻（按 yearBoundary；止 = 下一干支年之起，不含） */
export function ganzhiYearSpan(
  year: number,
  opts: { yearBoundary?: YearBoundaryMode; timezoneOffsetMinutes?: number } = {},
): { ganzhiYear: number; boundary: YearBoundaryMode; start: TimeMark; end: TimeMark } {
  checkYear(year);
  const mode = opts.yearBoundary ?? "lichun";
  return { ganzhiYear: year, boundary: mode, start: mark(yearStartMs(year, mode, opts.timezoneOffsetMinutes ?? 480)), end: mark(yearStartMs(year + 1, mode, opts.timezoneOffsetMinutes ?? 480)) };
}

function yearStartMs(year: number, mode: YearBoundaryMode, tz: number): number {
  if (mode === "lichun") return getSolarTermsOfYear(year)[2].utcMs;
  if (mode === "dongzhi") return getSolarTermsOfYear(year - 1)[23].utcMs;
  return fieldsToMs(year, 1, 1) - tz * 60_000;
}

function ganzhiYearAt(utcMs: number, mode: YearBoundaryMode, tz: number): number {
  const y = new Date(utcMs + tz * 60_000).getUTCFullYear();
  for (let c = y + 1; c >= y - 1; c--) if (utcMs >= yearStartMs(c, mode, tz)) return c;
  return y - 2;
}

/** 某时刻的流年 */
export interface AnnualAt {
  ganzhiYear: number;
  stem: Stem;
  branch: Branch;
  ganzhi: string;
  /** 六十甲子序号 */
  index: number;
  boundary: YearBoundaryMode;
  /** 本干支年的起止（按 boundary） */
  start: TimeMark;
  end: TimeMark;
  /** 三种交接点下各属哪一干支年 */
  byBoundary: Record<YearBoundaryMode, number>;
  /** 三种交接点结论不一致（落在 冬至 / 公历元旦 / 立春 之间的时段）：流年归属有争议，不宜硬判 */
  contested: boolean;
  basis: { source: TimingBasisSource; noteZh: string };
}

/**
 * 某时刻（UTC 毫秒）所在的流年（干支年）。默认以立春为界（待确认）。
 * timezoneOffsetMinutes 只用于 gregorian 档（公历元旦按哪个时区算），默认 480。
 */
export function annualPillarAt(
  utcMs: number,
  opts: { yearBoundary?: YearBoundaryMode; timezoneOffsetMinutes?: number } = {},
): AnnualAt {
  if (!Number.isFinite(utcMs)) throw new Error(`时刻无效：${utcMs}`);
  const mode = opts.yearBoundary ?? "lichun";
  const tz = opts.timezoneOffsetMinutes ?? 480;
  const byBoundary = {
    lichun: ganzhiYearAt(utcMs, "lichun", tz),
    dongzhi: ganzhiYearAt(utcMs, "dongzhi", tz),
    gregorian: ganzhiYearAt(utcMs, "gregorian", tz),
  };
  const y = byBoundary[mode];
  const idx = yearGanzhiIndex(y);
  return {
    ganzhiYear: y,
    stem: STEMS[idx % 10],
    branch: BRANCHES[idx % 12],
    ganzhi: STEMS[idx % 10] + BRANCHES[idx % 12],
    index: idx,
    boundary: mode,
    start: mark(yearStartMs(y, mode, tz)),
    end: mark(yearStartMs(y + 1, mode, tz)),
    byBoundary,
    contested: !(byBoundary.lichun === byBoundary.dongzhi && byBoundary.dongzhi === byBoundary.gregorian),
    basis: TIMING_OPTION_BASIS.yearBoundary,
  };
}

// ---------------- 大运分运 ----------------

/** 时间查询：某一时刻 / 出生地钟表时 / 某干支年（可到流月） */
export type TimingPoint =
  | { utcMs: number }
  | { local: { year: number; month: number; day: number; hour?: number; minute?: number } }
  | { ganzhiYear: number; monthNo?: number };

/** 一段时间内的大运归属 */
export interface LuckSegment {
  /** 起止；按公历年近似（无交运时刻）时为 null */
  from: TimeMark | null;
  to: TimeMark | null;
  luck: LuckBrief | null;
  /** 按位置的半段：前五年 stem（运干）、后五年 branch（运支）；未起运为 null */
  positionalHalf: "stem" | "branch" | null;
  beforeFirstLuck: boolean;
  /** 进气（1.9.0 起）：交运前一年的流年带来下步运的字，本段按提前进入下步运（前五年，运干当令）处理 */
  earlyEntry?: LuckEarlyEntryBy;
}

/** 进气：流年带来下步运的哪个字（干或支） */
export interface LuckEarlyEntryBy {
  by: "stem" | "branch";
  char: string;
}

/** 统看条件 */
export interface WholeViewCondition {
  key: "annualStemCombinesLuckStem" | "annualBranchClashesLuckBranch" | "luckSameElement";
  hit: boolean;
  detailZh: string;
}

/** 非当令一半被流年（流月）提前引动 */
export interface EarlyTrigger {
  /** 被引动的是运干还是运支 */
  luckPart: "stem" | "branch";
  luckChar: string;
  by: { position: string; char: string };
  kind: "sameChar" | "lu" | "yuanshen" | "stemCombine" | "stemClash" | "sixCombine" | "sixClash";
  /** lu 为半禄：原局无该运干之禄、以刃作禄（luMode = course） */
  luExtension?: boolean;
}

/** 大运分运结果 */
export interface LuckHalfResult {
  status: "ok" | "beforeFirstLuck" | "noLuck";
  /** 查询区间（时刻查询时 from = to） */
  span: { from: TimeMark; to: TimeMark };
  /** 区间内覆盖时间最长的大运（按公历年近似时：交运年取新运，与 getYearsContext 一致） */
  luck: LuckBrief | null;
  positionalHalf: "stem" | "branch" | null;
  /**
   * 当令：stem / branch / whole（统看）；未起运或无大运为 null。
   * 区间跨前后半段切换点时（切换之年）取覆盖时间较长的一半（无交运时刻时取后一半，此时规则层按判不了处理）。
   */
  effective: "stem" | "branch" | "whole" | null;
  /**
   * 区间内本运当令的部分：统看为两半；分运时为本运在区间内覆盖到的半段——切换之年两半各管一段，故两半都列（1.6.0 起）。
   * 「大运对原局字到位 / 引动」只看这里列出的部分。
   */
  activeParts: Array<"stem" | "branch">;
  /** 区间内含本运前后半段的切换点（干转支那一年 / 那一月）（1.6.0 起） */
  halfSwitchInSpan: boolean;
  /** 当令一半的起止（有交运时刻时） / 公历年（近似时） */
  halfRange: { from: TimeMark; to: TimeMark } | { fromYear: number; toYear: number } | null;
  /** conditionsApplied：统看三条件是否生效（luckWholeViewConditions，默认 false 时条件只列出、不改当令） */
  wholeView: { applies: boolean; byMode: boolean; conditionsApplied: boolean; conditions: WholeViewCondition[] };
  /** 非当令一半被流年 / 流月提前引动（只标记，不改变 effective）；effective = whole 或 luckEarlyTriggers 关闭（默认）时为空 */
  earlyTriggers: EarlyTrigger[];
  /** 区间内的分段（交运、前后半段切换处断开） */
  segments: LuckSegment[];
  /** 区间所属干支年的流年 */
  annual: { ganzhiYear: number; ganzhi: string; stem: Stem; branch: Branch };
  basis: {
    /** transitionTime：按交运时刻；gregorianYear：无交运时刻，按公历年近似；none：无大运 */
    time: "transitionTime" | "gregorianYear" | "none";
    split: LuckSplitMode;
    splitSource: TimingBasisSource;
    noteZh: string;
  };
  /** 结果不确定：按公历年近似、或起运年可能差一年 */
  uncertain: boolean;
}

interface ResolvedSpan {
  t0: number;
  t1: number;
  ganzhiYear: number;
  /** 公历年近似用的年份（无交运时刻时） */
  approxYear: number;
  monthFlow: { stem: Stem; branch: Branch } | null;
}

/** 干支年内第 monthNo 个流月的起止（以节为界，同 months.ts）：起止为 UTC 毫秒，含起不含止 */
export function monthSpanOf(ganzhiYear: number, monthNo: number): {
  start: number; end: number; startJie: string; endJie: string; branch: Branch; stem: Stem;
} {
  checkYear(ganzhiYear);
  checkMonthNo(monthNo);
  const jieIdx = [2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22];
  const ty = getSolarTermsOfYear(ganzhiYear);
  const ny = getSolarTermsOfYear(ganzhiYear + 1);
  const terms = jieIdx.map((i) => ty[i]).concat([ny[0], ny[2]]);
  const list = terms.map((t) => t.utcMs);
  const branch = BRANCHES[(monthNo + 1) % 12];
  const yearStem = STEMS[yearGanzhiIndex(ganzhiYear) % 10];
  const raw = monthPillarFromYearStem(yearStem, branch);
  return { start: list[monthNo - 1], end: list[monthNo], startJie: terms[monthNo - 1].name, endJie: terms[monthNo].name, branch, stem: raw.stem };
}

function resolvePoint(chart: TimingChart, q: TimingPoint, mode: YearBoundaryMode): ResolvedSpan {
  const tz = tzOf(chart);
  if ("ganzhiYear" in q) {
    checkYear(q.ganzhiYear);
    if (q.monthNo !== undefined) {
      const m = monthSpanOf(q.ganzhiYear, q.monthNo);
      return {
        t0: m.start, t1: m.end, ganzhiYear: q.ganzhiYear,
        approxYear: new Date(m.start + 480 * 60_000).getUTCFullYear(),
        monthFlow: { stem: m.stem, branch: m.branch },
      };
    }
    return {
      t0: yearStartMs(q.ganzhiYear, mode, tz), t1: yearStartMs(q.ganzhiYear + 1, mode, tz),
      ganzhiYear: q.ganzhiYear, approxYear: q.ganzhiYear, monthFlow: null,
    };
  }
  const t = "utcMs" in q ? q.utcMs : fieldsToMs(q.local.year, q.local.month, q.local.day, q.local.hour ?? 0, q.local.minute ?? 0) - tz * 60_000;
  if (!Number.isFinite(t)) throw new Error("时刻无效");
  const y = ganzhiYearAt(t, mode, tz);
  const approxYear = new Date(t + tz * 60_000).getUTCFullYear();
  // 流月（以节为界）
  const gzMonthYear = ganzhiYearAt(t, "lichun", tz);
  let monthFlow: ResolvedSpan["monthFlow"] = null;
  for (let n = 1; n <= 12; n++) {
    const m = monthSpanOf(gzMonthYear, n);
    if (t >= m.start && t < m.end) monthFlow = { stem: m.stem, branch: m.branch };
  }
  return { t0: t, t1: t, ganzhiYear: y, approxYear, monthFlow };
}

function positionalHalfAt(s: StepInfo, t: number): "stem" | "branch" {
  return s.halfUtcMs !== null && t >= s.halfUtcMs ? "branch" : "stem";
}

function approxHalf(s: StepInfo, year: number): "stem" | "branch" {
  return year - s.startYear < 5 ? "stem" : "branch";
}

/**
 * 进气（1.9.0 起，站长 2026-12-04 定案）：只用在交接前后一年——交运前一年（下一干支年交运）的流年若带来下步运的字
 * （流年干 = 下步运干，或流年支 = 下步运支），这一年就当提前进入下步运（前五年，运干当令）；其余年份维持前后五年。
 * 交运年的判法与 getAnnualSpans 一致：有交运时刻按交运时刻落在哪个干支年，无交运时刻按交运所在公历年；起运年可能差一年的不判。
 */
function earlyEntryStep(
  steps: readonly StepInfo[], precise: boolean, ganzhiYear: number, mode: YearBoundaryMode, tz: number,
): { step: StepInfo; entry: LuckEarlyEntryBy } | null {
  const idx = yearGanzhiIndex(ganzhiYear);
  const st = STEMS[idx % 10];
  const br = BRANCHES[idx % 12];
  for (let i = 0; i < steps.length; i++) {
    const s = steps[i];
    if (s.startYearUncertain || (i === 0 && !s.firstKnown)) continue;
    const next = precise
      ? s.startUtcMs! >= yearStartMs(ganzhiYear + 1, mode, tz) && s.startUtcMs! < yearStartMs(ganzhiYear + 2, mode, tz)
      : s.startYear === ganzhiYear + 1;
    if (!next) continue;
    if (s.stem === st) return { step: s, entry: { by: "stem", char: st } };
    if (s.branch === br) return { step: s, entry: { by: "branch", char: br } };
    return null;
  }
  return null;
}

/** 某干支年是否进气（交运前一年的流年带来下步运的字，按提前进入下步运）；不进气为 null */
export function luckEarlyEntryOf(chart: TimingChart, ganzhiYear: number, options: TimingOptions = {}): (LuckEarlyEntryBy & { step: number; ganzhi: string }) | null {
  const o = normalizeTimingOptions(options);
  const { steps, precise } = stepInfos(chart);
  if (!steps.length) return null;
  const e = earlyEntryStep(steps, precise, ganzhiYear, o.yearBoundary, tzOf(chart));
  return e ? { ...e.entry, step: e.step.step, ganzhi: e.step.ganzhi } : null;
}

function segmentsOf(steps: StepInfo[], precise: boolean, sp: ResolvedSpan, ctx?: { mode: YearBoundaryMode; tz: number }): LuckSegment[] {
  const raw = rawSegmentsOf(steps, precise, sp);
  if (!ctx || !steps.length) return raw;
  // 进气当年按下步运干当令。次年只续用精准立春盘已经进气的相邻非首运，仍保留正式交运切点。
  const e = earlyEntryStep(steps, precise, sp.ganzhiYear, ctx.mode, ctx.tz);
  if (!e && precise && ctx.mode === "lichun") {
    const carry = earlyEntryStep(steps, true, sp.ganzhiYear - 1, ctx.mode, ctx.tz);
    if (carry && carry.step.step > 1) {
      return raw.map((g) => g.luck && !g.luck.startYearUncertain && g.luck.step + 1 === carry.step.step && g.from!.utcMs < carry.step.startUtcMs!
        ? { ...g, luck: brief(carry.step), positionalHalf: "stem", earlyEntry: carry.entry }
        : g);
    }
  }
  if (!e) return raw;
  if (!precise && sp.approxYear > sp.ganzhiYear) return raw; // 近似：年末子丑月已落在交运所在公历年，照原分段
  if (precise && sp.t0 >= e.step.startUtcMs!) return raw;
  return [{ from: raw[0].from, to: raw[raw.length - 1].to, luck: brief(e.step), positionalHalf: "stem", beforeFirstLuck: false, earlyEntry: e.entry }];
}

function rawSegmentsOf(steps: StepInfo[], precise: boolean, sp: ResolvedSpan): LuckSegment[] {
  if (!steps.length) return [{ from: mark(sp.t0), to: mark(sp.t1), luck: null, positionalHalf: null, beforeFirstLuck: false }];
  if (precise) {
    const cuts: number[] = [];
    for (let i = 0; i < steps.length; i++) {
      const a = steps[i].startUtcMs!;
      const b = steps[i].halfUtcMs!;
      if (a > sp.t0 && a < sp.t1) cuts.push(a);
      if (b > sp.t0 && b < sp.t1) cuts.push(b);
    }
    cuts.sort((x, y) => x - y);
    const edges = [sp.t0].concat(cuts, [sp.t1]);
    const out: LuckSegment[] = [];
    const n = sp.t0 === sp.t1 ? 1 : edges.length - 1;
    for (let i = 0; i < n; i++) {
      const a = edges[i];
      const b = sp.t0 === sp.t1 ? a : edges[i + 1];
      let idx = -1;
      for (let k = 0; k < steps.length; k++) if (steps[k].startUtcMs! <= a) idx = k;
      const s = idx >= 0 ? steps[idx] : null;
      out.push({ from: mark(a), to: mark(b), luck: brief(s), positionalHalf: s ? positionalHalfAt(s, a) : null, beforeFirstLuck: !s && steps[0].firstKnown });
    }
    return out;
  }
  // 按公历年近似：交运年先旧运后新运；交运后第 5 年（前后半段切换年）先运干后运支；具体时刻都未知
  const g = sp.approxYear;
  const transition = steps.find((s) => s.startYear === g) ?? null;
  let active: StepInfo | null = null;
  for (let k = 0; k < steps.length; k++) if (steps[k].startYear < g) active = steps[k];
  const prev = transition ? (steps.find((s) => s.step === transition.step - 1) ?? null) : active;
  const out: LuckSegment[] = [];
  if (transition) {
    if (prev) out.push({ from: null, to: null, luck: brief(prev), positionalHalf: approxHalf(prev, g), beforeFirstLuck: false });
    else out.push({ from: null, to: null, luck: null, positionalHalf: null, beforeFirstLuck: steps[0].firstKnown });
    out.push({ from: null, to: null, luck: brief(transition), positionalHalf: "stem", beforeFirstLuck: false });
  } else if (prev && g === prev.startYear + 5 && g <= prev.endYear) {
    out.push({ from: null, to: null, luck: brief(prev), positionalHalf: "stem", beforeFirstLuck: false });
    out.push({ from: null, to: null, luck: brief(prev), positionalHalf: "branch", beforeFirstLuck: false });
  } else {
    out.push({ from: null, to: null, luck: brief(prev), positionalHalf: prev ? approxHalf(prev, g) : null, beforeFirstLuck: !prev && steps[0].firstKnown });
  }
  return out;
}

/** 某步大运在区间各分段里覆盖到的半段（按 stem、branch 顺序；该运不在区间内为空） */
function halvesOfStep(segs: readonly LuckSegment[], step: number): Array<"stem" | "branch"> {
  const has = (h: "stem" | "branch") => segs.some((x) => x.luck?.step === step && x.positionalHalf === h);
  const out: Array<"stem" | "branch"> = [];
  if (has("stem")) out.push("stem");
  if (has("branch")) out.push("branch");
  return out;
}

/** 统看三条件（外部做法；是否生效看 luckWholeViewConditions） */
function wholeViewConditionsOf(annual: { stem: Stem; branch: Branch }, luck: { stem: Stem; branch: Branch }): WholeViewCondition[] {
  return [
    {
      key: "annualStemCombinesLuckStem", hit: !!stemsCombine(annual.stem, luck.stem),
      detailZh: `流年干${annual.stem}与运干${luck.stem}${stemsCombine(annual.stem, luck.stem) ? "五合" : "不合"}`,
    },
    {
      key: "annualBranchClashesLuckBranch", hit: branchesClash(annual.branch, luck.branch),
      detailZh: `流年支${annual.branch}与运支${luck.branch}${branchesClash(annual.branch, luck.branch) ? "六冲" : "不冲"}`,
    },
    {
      key: "luckSameElement", hit: STEM_ELEMENT[luck.stem] === BRANCH_ELEMENT[luck.branch],
      detailZh: `运干${luck.stem}（${STEM_ELEMENT[luck.stem]}）与运支${luck.branch}（本气${BRANCH_ELEMENT[luck.branch]}）${STEM_ELEMENT[luck.stem] === BRANCH_ELEMENT[luck.branch] ? "同五行" : "不同五行"}`,
    },
  ];
}

function primarySegment(segs: LuckSegment[], precise: boolean): LuckSegment {
  if (!precise) return segs[segs.length - 1]; // 近似：交运年取新运
  let best = segs[0];
  let bestLen = -1;
  for (let i = 0; i < segs.length; i++) {
    const len = (segs[i].to?.utcMs ?? 0) - (segs[i].from?.utcMs ?? 0);
    if (len >= bestLen) { best = segs[i]; bestLen = len; } // 并列取后者
  }
  return best;
}

function earlyTriggersOf(
  chart: LuChartLike, luck: LuckBrief, inactive: "stem" | "branch",
  layers: Array<{ position: string; stem: Stem; branch: Branch }>, luMode: LuMode,
): EarlyTrigger[] {
  const out: EarlyTrigger[] = [];
  for (let i = 0; i < layers.length; i++) {
    const L = layers[i];
    if (inactive === "stem") {
      const c = luck.stem;
      const base = { luckPart: "stem" as const, luckChar: c };
      if (L.stem === c) out.push({ ...base, by: { position: L.position, char: L.stem }, kind: "sameChar" });
      if (stemsCombine(L.stem, c)) out.push({ ...base, by: { position: L.position, char: L.stem }, kind: "stemCombine" });
      if (stemsClash(L.stem, c)) out.push({ ...base, by: { position: L.position, char: L.stem }, kind: "stemClash" });
      const lu = luBranchesInChart(chart, c, luMode).find((x) => x.branch === L.branch);
      if (lu) out.push({ ...base, by: { position: L.position, char: L.branch }, kind: "lu", ...(lu.extension ? { luExtension: true } : {}) });
    } else {
      const c = luck.branch;
      const base = { luckPart: "branch" as const, luckChar: c };
      if (L.branch === c) out.push({ ...base, by: { position: L.position, char: L.branch }, kind: "sameChar" });
      if (branchesSixCombine(L.branch, c)) out.push({ ...base, by: { position: L.position, char: L.branch }, kind: "sixCombine" });
      if (branchesClash(L.branch, c)) out.push({ ...base, by: { position: L.position, char: L.branch }, kind: "sixClash" });
      if (YUANSHEN[c] && YUANSHEN[c] === L.stem) out.push({ ...base, by: { position: L.position, char: L.stem }, kind: "yuanshen" });
    }
  }
  return out;
}

/**
 * 大运分运：某时刻 / 某干支年 / 某流月当令的是运干还是运支、是否统看、非当令一半是否被提前引动。
 *
 * - 前后半段以交运时刻起算（交运后 60 个月起为运支，第 5 年与第 6 年之交同理按精确时刻）；无交运时刻（四柱盘）按公历年近似：
 *   交运年起 5 个公历年为运干，其后为运支；交运后第 5 年（切换之年）两半各管一段、切换点不定（basis.time = gregorianYear，uncertain = true）。
 * - luckSplitMode 默认 halves（主体系，负责人确认）；whole 时 effective 恒为 whole，但 positionalHalf 与统看条件照常给出。
 * - 统看三条件（外部做法，待确认）：流年干与运干五合；流年支与运支六冲；运干与运支同五行。默认只列出，不改当令（luckWholeViewConditions）。
 * - 非当令一半提前引动（外部做法，待确认）：默认不标（luckEarlyTriggers）。
 */
export function luckHalfOf(chart: TimingChart, at: TimingPoint, options: TimingOptions = {}): LuckHalfResult {
  const o = normalizeTimingOptions(options);
  const sp = resolvePoint(chart, at, o.yearBoundary);
  const { steps, precise } = stepInfos(chart);
  const segments = segmentsOf(steps, precise, sp, { mode: o.yearBoundary, tz: tzOf(chart) });
  const prim = primarySegment(segments, precise);
  const idx = yearGanzhiIndex(sp.ganzhiYear);
  const annual = { ganzhiYear: sp.ganzhiYear, stem: STEMS[idx % 10], branch: BRANCHES[idx % 12], ganzhi: STEMS[idx % 10] + BRANCHES[idx % 12] };
  const timeBasis: LuckHalfResult["basis"]["time"] = !steps.length ? "none" : precise ? "transitionTime" : "gregorianYear";
  const basis = {
    time: timeBasis, split: o.luckSplitMode, splitSource: TIMING_OPTION_BASIS.luckSplitMode.source,
    noteZh: TIMING_OPTION_BASIS.luckSplitMode.noteZh,
  };
  const luck = prim.luck;
  const empty = { applies: false, byMode: o.luckSplitMode === "whole", conditionsApplied: o.luckWholeViewConditions, conditions: [] as WholeViewCondition[] };
  if (!luck) {
    return {
      status: prim.beforeFirstLuck ? "beforeFirstLuck" : "noLuck", span: { from: mark(sp.t0), to: mark(sp.t1) },
      luck: null, positionalHalf: null, effective: null, halfRange: null, activeParts: [], halfSwitchInSpan: false, wholeView: empty, earlyTriggers: [],
      segments, annual, basis, uncertain: timeBasis !== "transitionTime",
    };
  }
  const conditions = wholeViewConditionsOf(annual, luck);
  const byCond = o.luckWholeViewConditions && conditions.some((c) => c.hit);
  const byMode = o.luckSplitMode === "whole";
  const half = prim.positionalHalf!;
  const effective = byMode || byCond ? "whole" : half;
  const s = steps.find((x) => x.step === luck.step)!;
  let halfRange: LuckHalfResult["halfRange"];
  if (precise) {
    halfRange = half === "stem" ? { from: mark(s.startUtcMs!), to: mark(s.halfUtcMs!) } : { from: mark(s.halfUtcMs!), to: mark(s.endUtcMs!) };
  } else {
    halfRange = half === "stem" ? { fromYear: s.startYear, toYear: Math.min(s.startYear + 4, s.endYear) } : { fromYear: s.startYear + 5, toYear: s.endYear };
  }
  const layers: Array<{ position: string; stem: Stem; branch: Branch }> = [{ position: "annual", stem: annual.stem, branch: annual.branch }];
  if (sp.monthFlow) layers.push({ position: MONTH_FLOW_POSITION, ...sp.monthFlow });
  const halves = halvesOfStep(segments, luck.step);
  return {
    status: "ok", span: { from: mark(sp.t0), to: mark(sp.t1) }, luck, positionalHalf: half, effective, halfRange,
    activeParts: effective === "whole" ? ["stem", "branch"] : halves,
    halfSwitchInSpan: halves.length === 2,
    wholeView: { applies: effective === "whole", byMode, conditionsApplied: o.luckWholeViewConditions, conditions },
    earlyTriggers: effective === "whole" || !o.luckEarlyTriggers ? [] : earlyTriggersOf(chart, luck, half === "stem" ? "branch" : "stem", layers, o.luMode),
    segments, annual, basis, uncertain: !precise || luck.startYearUncertain,
  };
}

/** 指定（或主）大运在某时段当令的部分 */
export interface LuckPartsInEffect {
  status: "ok" | "beforeFirstLuck" | "noLuck";
  luck: LuckBrief | null;
  /** 当令的部分（stem = 运干、branch = 运支）；未起运 / 无大运为空 */
  parts: Array<"stem" | "branch">;
  /**
   * halves：分运，parts 为本运在区间内覆盖到的半段（切换之年两半各管一段）；
   * whole：十年统看；wholeView：分运但统看条件成立（luckWholeViewConditions 开启时）。
   */
  mode: "halves" | "whole" | "wholeView";
  /** 区间内含本运干转支的切换点 */
  halfSwitchInSpan: boolean;
  /** 无交运时刻按公历年近似、或起运年可能差一年；切换之年的切换点此时不定 */
  uncertain: boolean;
  basis: { source: TimingBasisSource; noteZh: string };
}

/**
 * 某时段内某步大运（luckStep；缺省取覆盖最长的主运）当令的部分。规则层阶段门、合成层阶段门用它决定「大运对原局字到位 / 引动」
 * 只看运干还是运支：
 * - 分运（默认）：前五年只看运干，后五年只看运支；区间跨切换点（切换之年）两半各管一段，两半都看，并标 halfSwitchInSpan；
 *   无交运时刻时切换之年同样两半都看，另标 uncertain（只知同年、不知先后）；
 * - 统看（whole 档，或 luckWholeViewConditions 开启且条件成立）：两半都看；
 * - 指定的运不在区间内时按该运在区间起点的位置半段取（uncertain）。
 */
export function luckPartsInEffect(chart: TimingChart, at: TimingPoint, luckStep?: number | null, options: TimingOptions = {}): LuckPartsInEffect {
  const o = normalizeTimingOptions(options);
  const sp = resolvePoint(chart, at, o.yearBoundary);
  const { steps, precise } = stepInfos(chart);
  const segments = segmentsOf(steps, precise, sp, { mode: o.yearBoundary, tz: tzOf(chart) });
  const basis = TIMING_OPTION_BASIS.luckSplitMode;
  let s: StepInfo | null = null;
  if (luckStep === undefined || luckStep === null) {
    const prim = primarySegment(segments, precise);
    s = prim.luck ? steps.find((x) => x.step === prim.luck!.step) ?? null : null;
  } else {
    s = steps.find((x) => x.step === luckStep) ?? null;
  }
  if (!s) {
    return { status: primarySegment(segments, precise).beforeFirstLuck ? "beforeFirstLuck" : "noLuck", luck: null, parts: [], mode: o.luckSplitMode, halfSwitchInSpan: false, uncertain: !precise, basis };
  }
  const luck = brief(s)!;
  let halves = halvesOfStep(segments, s.step);
  let outside = false;
  if (!halves.length) {
    outside = true;
    halves = [precise ? positionalHalfAt(s, sp.t0) : sp.approxYear < s.startYear ? "stem" : approxHalf(s, sp.approxYear)];
  }
  const uncertain = !precise || s.startYearUncertain || outside;
  if (o.luckSplitMode === "whole") {
    return { status: "ok", luck, parts: ["stem", "branch"], mode: "whole", halfSwitchInSpan: halves.length === 2, uncertain, basis };
  }
  if (o.luckWholeViewConditions) {
    const idx = yearGanzhiIndex(sp.ganzhiYear);
    const conds = wholeViewConditionsOf({ stem: STEMS[idx % 10], branch: BRANCHES[idx % 12] }, s);
    if (conds.some((c) => c.hit)) {
      return { status: "ok", luck, parts: ["stem", "branch"], mode: "wholeView", halfSwitchInSpan: halves.length === 2, uncertain, basis: TIMING_OPTION_BASIS.luckWholeViewConditions };
    }
  }
  return { status: "ok", luck, parts: halves, mode: "halves", halfSwitchInSpan: halves.length === 2, uncertain, basis };
}

/**
 * 关系检测用的大运当令部分（1.8.1 起）：同 luckPartsInEffect(...).parts；两半都看、未起运或判不了（如超出历表）时为 null（= 不分运过滤）。
 * getYearsContext、getMonthsContext、timingSignalsOf 用它把不当令那一半的关系、成局、开闭库标成不生效。
 */
export function luckPartsOrBoth(chart: TimingChart, at: TimingPoint, luckStep: number, options: TimingOptions = {}): Array<"stem" | "branch"> | null {
  try {
    const r = luckPartsInEffect(chart, at, luckStep, options);
    return r.status === "ok" && r.parts.length === 1 ? r.parts.slice() : null;
  } catch {
    return null;
  }
}

/** 区间内一段大运归属及其当令部分（1.8.1 起，关系检测用） */
export interface LuckSpanSegment {
  luck: LuckBrief | null;
  /** 当令的部分：分运为前五年 [stem] 或后五年 [branch]；统看为两半；未起运为空 */
  parts: Array<"stem" | "branch">;
  /** 起止；无交运时刻按公历年近似时为 null */
  from: TimeMark | null;
  to: TimeMark | null;
  /** 按公历年近似（切换点不定） */
  approximate: boolean;
  /** 起运之前（1.9.0 起，站长 2026-12-04 定案）：以原局月柱当大运，本段的大运层取月柱（干支两半都看） */
  monthAsLuck?: boolean;
  /** 进气（1.9.0 起）：交运前一年的流年带来下步运的字，按提前进入下步运（前五年）处理 */
  earlyEntry?: LuckEarlyEntryBy;
}

/**
 * 某时段（干支年或流月）内实际起作用的大运柱（1.8.1 起；取法总则第 11 条：天干管前五年、地支管后五年）。
 * 时段内每一段（交运、干转支处断开）各给一根大运柱，只带当令那一半（PositionedPillar.only）；
 * 交运之年 = 旧运后五年的运支 + 新运前五年的运干，干转支之年 = 运干 + 运支，各自只在自己那一段当令。
 * 两根柱一干一支，彼此不成任何关系；与原局 / 流年 / 流月的关系照常检测，等于「两段各看各的、合并列出」。
 * 统看（luckSplitMode = whole，或统看条件开启且成立）时给整柱。
 */
export function luckLayersOf(chart: TimingChart, at: TimingPoint, options: TimingOptions = {}): { segments: LuckSpanSegment[]; layers: PositionedPillar[] } {
  const o = normalizeTimingOptions(options);
  const sp = resolvePoint(chart, at, o.yearBoundary);
  const { steps, precise } = stepInfos(chart);
  const segs = segmentsOf(steps, precise, sp, { mode: o.yearBoundary, tz: tzOf(chart) });
  const segments: LuckSpanSegment[] = [];
  const layers: PositionedPillar[] = [];
  const seen: string[] = [];
  for (let i = 0; i < segs.length; i++) {
    const g = segs[i];
    let parts: Array<"stem" | "branch"> = [];
    if (g.luck) {
      let whole = o.luckSplitMode === "whole";
      if (!whole && o.luckWholeViewConditions) {
        const idx = yearGanzhiIndex(sp.ganzhiYear);
        whole = wholeViewConditionsOf({ stem: STEMS[idx % 10], branch: BRANCHES[idx % 12] }, g.luck).some((c) => c.hit);
      }
      parts = whole || !g.positionalHalf ? ["stem", "branch"] : [g.positionalHalf];
    }
    const monthAsLuck = !g.luck && g.beforeFirstLuck;
    if (monthAsLuck) parts = ["stem", "branch"];
    segments.push({
      luck: g.luck, parts, from: g.from, to: g.to, approximate: !precise || (g.luck?.startYearUncertain ?? false),
      ...(monthAsLuck ? { monthAsLuck: true } : {}), ...(g.earlyEntry ? { earlyEntry: g.earlyEntry } : {}),
    });
    if (monthAsLuck) {
      // 起运之前：以月柱当大运（流年照常）
      if (seen.indexOf("month") < 0) {
        seen.push("month");
        const m = chart.pillars.month;
        layers.push({ position: "luck", stem: m.stem, branch: m.branch });
      }
      continue;
    }
    if (!g.luck) continue;
    const only = parts.length === 1 ? parts[0] : undefined;
    const key = `${g.luck.step}|${only ?? "whole"}`;
    if (seen.indexOf(key) >= 0) continue;
    seen.push(key);
    layers.push(only ? { position: "luck", stem: g.luck.stem, branch: g.luck.branch, only } : { position: "luck", stem: g.luck.stem, branch: g.luck.branch });
  }
  return { segments, layers };
}

/** 流年 / 流月里一段大运归属（1.8.1 起）：哪步运、哪一半当令、起止、覆盖哪几个流月 */
export interface LuckSegmentInfo {
  /** 大运干支与步数；未起运为 null */
  luck: { step: number; ganzhi: string; stem: Stem; branch: Branch } | null;
  /** 当令的一半：stem = 前五年（运干）、branch = 后五年（运支）；统看为 whole；未起运为 null */
  half: "stem" | "branch" | "whole" | null;
  /** 起止（北京时间）；无交运时刻按公历年近似时为 null */
  from: string | null;
  to: string | null;
  /** 本段覆盖的流月序号（1 = 寅月 … 12 = 丑月；跨切换点的那个月两段都列）；近似时为全部 12 个月 */
  monthNos: number[];
  approximate: boolean;
  /** 起运之前，以月柱当大运（1.9.0 起） */
  monthAsLuck?: boolean;
  /** 进气：交运前一年按提前进入下步运（1.9.0 起） */
  earlyEntry?: LuckEarlyEntryBy;
}

/** 由 timing 的分段生成对外的分段信息；ganzhiYear 给出时按流月标覆盖月份 */
export function luckSegmentInfos(segments: readonly LuckSpanSegment[], ganzhiYear: number | null): LuckSegmentInfo[] {
  const spans: Array<{ n: number; start: number; end: number }> = [];
  if (ganzhiYear !== null) {
    for (let n = 1; n <= 12; n++) {
      try {
        const m = monthSpanOf(ganzhiYear, n);
        spans.push({ n, start: m.start, end: m.end });
      } catch {
        // 超出历表范围：不标月份
      }
    }
  }
  return segments.map((g) => {
    const half = !g.luck ? null : g.parts.length === 1 ? g.parts[0] : "whole";
    let monthNos: number[] = [];
    if (g.from && g.to && g.from.utcMs !== g.to.utcMs) {
      for (let i = 0; i < spans.length; i++) if (spans[i].start < g.to.utcMs && spans[i].end > g.from.utcMs) monthNos.push(spans[i].n);
    } else if (ganzhiYear !== null) monthNos = spans.map((x) => x.n);
    return {
      luck: g.luck ? { step: g.luck.step, ganzhi: g.luck.ganzhi, stem: g.luck.stem, branch: g.luck.branch } : null,
      half, from: g.from ? g.from.beijingTime : null, to: g.to ? g.to.beijingTime : null, monthNos, approximate: g.approximate,
      ...(g.monthAsLuck ? { monthAsLuck: true } : {}), ...(g.earlyEntry ? { earlyEntry: g.earlyEntry } : {}),
    };
  });
}

// ---------------- 流年起止与交运 ----------------

/** 一个干支年的起止与大运归属 */
export interface AnnualSpan {
  ganzhiYear: number;
  annual: PillarDetail & { year: number };
  boundary: YearBoundaryMode;
  boundarySource: TimingBasisSource;
  start: TimeMark;
  end: TimeMark;
  luckBasis: "transitionTime" | "gregorianYear" | "none";
  /**
   * 本干支年内是否交运：有交运时刻时为 true/false；按公历年近似时，交运公历年 = 本年则为 null（只知同年，无法定到立春前后），否则 false。
   */
  hasTransition: boolean | null;
  /** 交运信息（本年交运时） */
  transition: { at: TimeMark | null; atLocal: string | null; from: LuckBrief | null; to: LuckBrief } | null;
  /** 分段：交运与前后半段切换处断开；每段所属大运与半段 */
  segments: LuckSegment[];
  uncertain: boolean;
}

/**
 * 按流年交接点（默认立春，待确认）列出每个干支年的起止、年内是否交运及交运时刻、交运前后各属哪步大运与哪一半。
 * 不改变 getYearsContext 的行为（后者仍按公历年整体标注）。
 */
export function getAnnualSpans(chart: TimingChart, query: YearQuery, options: TimingOptions = {}): AnnualSpan[] {
  const o = normalizeTimingOptions(options);
  const { steps, precise } = stepInfos(chart);
  let from: number;
  let to: number;
  if ("year" in query) from = to = query.year;
  else if ("luckStep" in query) {
    const s = steps.find((x) => x.step === query.luckStep);
    if (!s) throw new Error(`没有第 ${query.luckStep} 步大运`);
    from = s.startYear;
    to = s.endYear;
  } else {
    from = query.fromYear;
    to = query.toYear;
  }
  if (!Number.isInteger(from) || !Number.isInteger(to) || to < from) throw new Error(`年份范围无效：${from}–${to}`);
  if (to - from > 200) throw new Error("年份范围过大（最多 200 年）");
  const tz = tzOf(chart);
  const out: AnnualSpan[] = [];
  for (let y = from; y <= to; y++) {
    checkYear(y);
    const sp: ResolvedSpan = { t0: yearStartMs(y, o.yearBoundary, tz), t1: yearStartMs(y + 1, o.yearBoundary, tz), ganzhiYear: y, approxYear: y, monthFlow: null };
    const segments = segmentsOf(steps, precise, sp, { mode: o.yearBoundary, tz: tzOf(chart) });
    let hasTransition: boolean | null = false;
    let transition: AnnualSpan["transition"] = null;
    if (precise) {
      const t = steps.find((s) => s.startUtcMs! >= sp.t0 && s.startUtcMs! < sp.t1);
      if (t) {
        hasTransition = true;
        transition = { at: mark(t.startUtcMs!), atLocal: t.startLocal, from: brief(steps.find((s) => s.step === t.step - 1) ?? null), to: brief(t)! };
      }
    } else {
      const t = steps.find((s) => s.startYear === y);
      if (t) {
        hasTransition = null;
        transition = { at: null, atLocal: null, from: brief(steps.find((s) => s.step === t.step - 1) ?? null), to: brief(t)! };
      }
    }
    out.push({
      ganzhiYear: y,
      annual: annualPillar(y, chart.dayMaster.stem),
      boundary: o.yearBoundary,
      boundarySource: TIMING_OPTION_BASIS.yearBoundary.source,
      start: mark(sp.t0),
      end: mark(sp.t1),
      luckBasis: !steps.length ? "none" : precise ? "transitionTime" : "gregorianYear",
      hasTransition,
      transition,
      segments,
      uncertain: !precise || segments.some((s) => s.luck?.startYearUncertain === true),
    });
  }
  return out;
}

// ---------------- 岁运到位 ----------------

/** 到位类型 */
export type ArrivalKind = "sameChar" | "lu" | "yuanshen" | "halfLu" | "hiddenReveal" | "rootLand";

/** 一条到位记录 */
export interface Arrival {
  target: { position: PillarName; kind: "stem" | "branch"; char: string; tenGod: TenGod | "日主" };
  by: { position: string; kind: "stem" | "branch"; char: string };
  kind: ArrivalKind;
  grade: "hard" | "soft";
  /** hiddenReveal / rootLand：所涉藏干及其角色 */
  hidden?: { stem: Stem; role: HiddenStemRole };
  /** lu 为半禄：原局无该干之禄、以刃作禄（luMode = course） */
  luExtension?: boolean;
  basis: { source: TimingBasisSource; noteZh: string };
}

const ARRIVAL_BASIS: Record<ArrivalKind, { source: TimingBasisSource; noteZh: string }> = {
  sameChar: { source: "video", noteZh: "同字出现即到位（主体系有此用法）" },
  lu: { source: "video", noteZh: "岁运地支见原局天干之禄（主体系有此用法）；禄 = 同五行地支（羊刃在内、火土同宫，站长 2026-12-04 定案）；course 档原局无禄时以刃作半禄（记 soft）" },
  yuanshen: { source: "external", noteZh: "原身（地支本气之干）到位：外部通行做法，待确认；辰戌丑未无原身" },
  halfLu: { source: "external", noteZh: "半禄：外部说法，待确认；一律 soft" },
  hiddenReveal: { source: "external", noteZh: "岁运天干为原局地支藏干（透出）：外部通行做法，待确认；寅申巳亥中余气为气、记 soft（主体系）" },
  rootLand: { source: "video", noteZh: "岁运地支为原局天干之根（落地）（主体系有此用法）；气根记 soft" },
};

function natalTargets(chart: TimingChart): Arrival["target"][] {
  const dm = chart.dayMaster.stem;
  const out: Arrival["target"][] = [];
  const names = chart.pillarNames;
  for (let i = 0; i < names.length; i++) {
    const n = names[i];
    const p = chart.pillars[n];
    out.push({ position: n, kind: "stem", char: p.stem, tenGod: n === "day" ? "日主" : tenGod(dm, p.stem) });
  }
  for (let i = 0; i < names.length; i++) {
    const n = names[i];
    const p = chart.pillars[n];
    out.push({ position: n, kind: "branch", char: p.branch, tenGod: tenGod(dm, HIDDEN_STEMS[p.branch][0]) });
  }
  return out;
}

/** 藏干的虚实分级：本气、墓库藏干为 hard；寅申巳亥中气 / 余气为气（soft） */
function hiddenGrade(branch: Branch, role: HiddenStemRole): "hard" | "soft" {
  if (role === "本气") return "hard";
  if (STORAGE.includes(branch)) return "hard";
  return CORNER.includes(branch) ? "soft" : "hard";
}

/**
 * 岁运到位：外来柱（大运 / 流年 / 流月 / 流日，position 由调用方给，如 luck / annual / monthFlow / dayFlow）
 * 对原局每个天干、地支逐一判 sameChar / lu / yuanshen / halfLu / hiddenReveal / rootLand。
 *
 * - 一个岁运字不因五行相同而代表所有同五行的字：同字须同一字，原身须为该支本气之干；
 * - 辰戌丑未没有原身；其本气戊己出现算 hiddenReveal（透出），不算原身；
 * - 禄：luMode = sameElement（默认，1.7.0 起）同五行两支都算禄；course 通行禄 + 原局无禄时以刃作半禄（soft、luExtension）；standard 只取通行表；
 * - hiddenReveal 只取「岁运天干 = 原局地支藏干」方向；「岁运地支 = 原局天干之禄 / 根」方向分别记为 lu / rootLand
 *   （已记 lu 的同一对不再记 rootLand）；
 * - 根按 rootOf（rootMode 默认沿用盘上 extras 的根基表）；寅申巳亥中气 / 余气之根为气根，grade = soft。
 */
export function detectArrivals(
  chart: TimingChart,
  layer: PositionedPillar | readonly PositionedPillar[],
  options: TimingOptions = {},
): Arrival[] {
  const o = normalizeTimingOptions(options);
  const layers: readonly PositionedPillar[] = Array.isArray(layer) ? (layer as readonly PositionedPillar[]) : [layer as PositionedPillar];
  const targets = natalTargets(chart);
  const yinRenMode = chart.input?.yinRenMode ?? DEFAULT_YIN_REN_MODE;
  const rootMode: RootMode = o.rootMode === "chart" ? normalizeExtrasOptions(chart.input?.extras).rootMode : o.rootMode;
  const earthTomb = chart.input?.earthTomb ?? "辰";
  const out: Arrival[] = [];
  const push = (a: Omit<Arrival, "basis">) => out.push({ ...a, basis: ARRIVAL_BASIS[a.kind] });
  for (let li = 0; li < layers.length; li++) {
    const L = layers[li];
    const byStem = { position: L.position, kind: "stem" as const, char: L.stem };
    const byBranch = { position: L.position, kind: "branch" as const, char: L.branch };
    for (let ti = 0; ti < targets.length; ti++) {
      const t = targets[ti];
      if (t.kind === "stem") {
        const s = t.char as Stem;
        if (L.stem === s) push({ target: t, by: byStem, kind: "sameChar", grade: "hard" });
        const lus = luBranchesInChart(chart, s, o.luMode).filter((x) => x.branch === L.branch);
        for (let k = 0; k < lus.length; k++) {
          push({ target: t, by: byBranch, kind: "lu", grade: lus[k].extension ? "soft" : "hard", ...(lus[k].extension ? { luExtension: true } : {}) });
        }
        if (o.includeHalfLu && HALF_LU[s] === L.branch) push({ target: t, by: byBranch, kind: "halfLu", grade: "soft" });
        if (!lus.length) {
          const r = rootOf(s, L.branch, { rootMode, yinRenMode, earthTomb });
          if (r) push({ target: t, by: byBranch, kind: "rootLand", grade: hiddenGrade(L.branch, r.role), hidden: { stem: r.hiddenStem, role: r.role } });
        }
      } else {
        const b = t.char as Branch;
        if (L.branch === b) push({ target: t, by: byBranch, kind: "sameChar", grade: "hard" });
        const ys = YUANSHEN[b];
        if (ys && L.stem === ys) push({ target: t, by: byStem, kind: "yuanshen", grade: "hard" });
        else {
          const hs = HIDDEN_STEMS[b];
          for (let k = 0; k < hs.length; k++) {
            if (hs[k] !== L.stem) continue;
            const role = hiddenStemRole(k);
            push({ target: t, by: byStem, kind: "hiddenReveal", grade: hiddenGrade(b, role), hidden: { stem: hs[k], role } });
          }
        }
      }
    }
  }
  return out;
}

// ---------------- 四柱大限 ----------------

/** 大限结果 */
export interface DaxianResult {
  /** 虚岁（= 公历年 − 出生公历年 + 1，与 startAgeNominal 同口径） */
  ageNominal: number;
  year: number | null;
  pillar: PillarName;
  segment: DaxianSegment;
  /** 落在两段相接的分界岁（如 18）：另一段 */
  overlapWith: PillarName | null;
  table: DaxianTableName | "custom";
  /** 另一内置表的落点（对照用；自定义表时给两张内置表） */
  alternatives: Array<{ table: DaxianTableName; pillar: PillarName | null }>;
  /** 各表落点一致 */
  tablesAgree: boolean;
  basis: { source: TimingBasisSource; noteZh: string };
}

function birthYearOf(chart: TimingChart): number | null {
  const g = (chart.input as { gregorian?: { year: number } | null }).gregorian;
  if (g && Number.isInteger(g.year)) return g.year;
  const bi = (chart as { birthInference?: { chosen: { date: { year: number } } | null } }).birthInference;
  return bi?.chosen?.date.year ?? null;
}

function lookupDaxian(table: readonly DaxianSegment[], age: number): { seg: DaxianSegment; overlap: PillarName | null } | null {
  const hits = table.filter((s) => age >= s.fromAge && (s.toAge === null || age <= s.toAge));
  if (!hits.length) return null;
  // 分界岁两段相接时归后一段（起于此岁者）
  const seg = hits.find((s) => s.fromAge === age) ?? hits[hits.length - 1];
  const other = hits.find((s) => s !== seg) ?? null;
  return { seg, overlap: other ? other.pillar : null };
}

/**
 * 四柱大限：某虚岁（或某公历年）落在哪一柱的年龄段。年龄段表可配置（待确认）。
 * 以 { year } 查询而出生年未知（四柱盘未选定出生年）时返回 null。
 */
export function daxianOf(chart: TimingChart, q: { age: number } | { year: number }, options: TimingOptions = {}): DaxianResult | null {
  const o = normalizeTimingOptions(options);
  let age: number;
  let year: number | null = null;
  if ("age" in q) {
    age = q.age;
  } else {
    const by = birthYearOf(chart);
    if (by === null) return null;
    year = q.year;
    age = q.year - by + 1;
  }
  if (!Number.isInteger(age) || age < 1) throw new Error(`虚岁无效：${age}（应为 ≥ 1 的整数；年份早于出生年？）`);
  const table = typeof o.daxianTable === "string" ? DAXIAN_TABLES[o.daxianTable] : o.daxianTable;
  const name: DaxianTableName | "custom" = typeof o.daxianTable === "string" ? o.daxianTable : "custom";
  const hit = lookupDaxian(table, age);
  if (!hit) throw new Error(`虚岁 ${age} 不在大限表内`);
  const alternatives = (["eighteen", "fifteen"] as DaxianTableName[])
    .filter((n) => n !== name)
    .map((n) => ({ table: n, pillar: lookupDaxian(DAXIAN_TABLES[n], age)?.seg.pillar ?? null }));
  return {
    ageNominal: age, year, pillar: hit.seg.pillar, segment: hit.seg, overlapWith: hit.overlap, table: name,
    alternatives, tablesAgree: alternatives.every((a) => a.pillar === hit.seg.pillar),
    basis: TIMING_OPTION_BASIS.daxianTable,
  };
}

// ---------------- 跨时间层成局 ----------------

/** 跨时间层成局（三合 / 三会 / 三刑由岁运补齐） */
export interface LayerFormation {
  type: "tripleCombine" | "directionalCombine" | "triplePunishment";
  name: "三合" | "三会" | "三刑";
  /** 局中三字 */
  chars: [Branch, Branch, Branch];
  element?: Element;
  subtype?: string;
  /** 每个字由哪些位置提供（原局位置在前） */
  members: Array<{ char: Branch; positions: string[] }>;
  /** 原局已有的字 */
  natalChars: Branch[];
  /** 原局缺、由外来层补上的字及补上它的层 */
  supplied: Array<{ char: Branch; by: string[] }>;
  /** 按 layers 的先后（如 大运 → 流年 → 流月），到哪一层才凑齐 */
  completedAt: string;
  /** 只记成局，不判化 */
  kind: "formation";
  basis: { source: TimingBasisSource; noteZh: string };
}

/**
 * 跨时间层成局：原局 + 外来层（按传入顺序视为由粗到细，如 [大运, 流年, 流月, 流日]）中，
 * 三合、三会、三刑三字齐全且至少一字须由外来层补上的，列出由哪几柱凑成、缺的字由哪一层补上、到哪一层凑齐。
 * 原局本身已齐的不列（见 natal.relations）；formationRequireNatal（默认 true）时至少一字来自原局；三会一律须至少一字来自原局（1.10.1 起）。
 * 只记 formation，不标化。三会不增力，上层不据以计分、出应期或断语，也不写进任何报告文字（1.10.2 起口径调整：只供引擎内部防误判）。
 */
export function detectFormationsAcrossLayers(
  chart: TimingChart,
  layers: readonly PositionedPillar[],
  options: TimingOptions = {},
): LayerFormation[] {
  const o = normalizeTimingOptions(options);
  const natal = chart.pillarNames.map((n) => ({ position: n as string, branch: chart.pillars[n].branch }));
  const ext = layers.map((p) => ({ position: p.position as string, branch: p.branch }));
  const groups: Array<{ type: LayerFormation["type"]; name: LayerFormation["name"]; chars: [Branch, Branch, Branch]; element?: Element; subtype?: string }> = [];
  for (let i = 0; i < BRANCH_TRIPLE_COMBINES.length; i++) {
    const [a, b, c, el] = BRANCH_TRIPLE_COMBINES[i];
    groups.push({ type: "tripleCombine", name: "三合", chars: [a, b, c], element: el });
  }
  for (let i = 0; i < BRANCH_DIRECTIONAL.length; i++) {
    const [a, b, c, el] = BRANCH_DIRECTIONAL[i];
    groups.push({ type: "directionalCombine", name: "三会", chars: [a, b, c], element: el });
  }
  for (let i = 0; i < BRANCH_TRIPLE_PUNISHMENTS.length; i++) {
    const [a, b, c, sub] = BRANCH_TRIPLE_PUNISHMENTS[i];
    groups.push({ type: "triplePunishment", name: "三刑", chars: [a, b, c], subtype: sub });
  }
  const out: LayerFormation[] = [];
  for (let gi = 0; gi < groups.length; gi++) {
    const g = groups[gi];
    const members = g.chars.map((ch) => ({
      char: ch,
      positions: natal.filter((p) => p.branch === ch).map((p) => p.position).concat(ext.filter((p) => p.branch === ch).map((p) => p.position)),
    }));
    if (members.some((m) => !m.positions.length)) continue;
    const natalChars = g.chars.filter((ch) => natal.some((p) => p.branch === ch));
    if (natalChars.length === 3) continue;
    if (o.formationRequireNatal && natalChars.length === 0) continue;
    // 三会须至少一字是原局的，不受 formationRequireNatal 影响（1.10.1 起；三会只列示、不增力）
    if (g.type === "directionalCombine" && natalChars.length === 0) continue;
    const supplied = g.chars
      .filter((ch) => natalChars.indexOf(ch) < 0)
      .map((ch) => ({ char: ch, by: ext.filter((p) => p.branch === ch).map((p) => p.position) }));
    // 到哪一层凑齐：每个缺字取最早提供它的层，取其中最晚者
    let level = 0;
    for (let k = 0; k < supplied.length; k++) {
      let first = Infinity;
      for (let li = 0; li < ext.length; li++) if (ext[li].branch === supplied[k].char) { first = li; break; }
      level = Math.max(level, first);
    }
    out.push({
      type: g.type, name: g.name, chars: g.chars, ...(g.element ? { element: g.element } : {}), ...(g.subtype ? { subtype: g.subtype } : {}),
      members, natalChars, supplied, completedAt: ext[level].position, kind: "formation",
      basis: TIMING_OPTION_BASIS.formationRequireNatal,
    });
  }
  return out;
}

// ---------------- 汇总 ----------------

/** getTimingContext 的查询 */
export interface TimingQuery {
  /** 干支年（按 yearBoundary，默认立春为界） */
  year: number;
  /** 干支年内流月序号：1 = 寅月 … 12 = 丑月（同 getMonthsContext.monthNo） */
  month?: number;
}

/** 某步大运在本时段的到位与成局 */
export interface TimingLuckLayer {
  luck: LuckBrief;
  /** 是否为本时段的主运（覆盖最长；近似时交运年取新运） */
  isPrimary: boolean;
  /** 本运在本时段当令的部分（见 luckPartsInEffect；1.6.0 起） */
  activeParts: Array<"stem" | "branch">;
  /** 本运对原局的到位：只含当令部分（by.kind 在 activeParts 内）所致的（1.6.0 起） */
  arrivals: Arrival[];
  /** 非当令部分所致的到位：只列出供审计，不算到位（1.6.0 起） */
  inactiveArrivals: Arrival[];
  /** 原局 + 本运 + 流年（+ 流月）的跨层成局；运支不当令时本运不参与（1.6.0 起） */
  formations: LayerFormation[];
  /**
   * 起运之前以月柱当大运（1.9.0 起，站长 2026-12-04 定案）：luck 为原局月柱（step = 0），干支两半都看；
   * 到位不含对原局月柱自身的（月柱不对自己到位）。
   */
  monthAsLuck?: boolean;
  /** 进气（1.9.0 起）：交运前一年的流年带来下步运的字，本运按提前进入（前五年）处理 */
  earlyEntry?: LuckEarlyEntryBy;
}

/** 起运之前以月柱当大运的简表（1.9.0 起）；首步无据时为 null */
export function monthAsLuckBrief(chart: TimingChart): LuckBrief | null {
  const { steps } = stepInfos(chart);
  if (!steps[0]?.firstKnown) return null;
  const m = chart.pillars.month;
  const endYear = steps[0].startYear - 1;
  return {
    step: MONTH_AS_LUCK_STEP, ganzhi: m.stem + m.branch, stem: m.stem, branch: m.branch,
    startYear: Math.min(endYear, steps[0].startYear - 10), endYear, startLocal: null, startUtcMs: null, startYearUncertain: steps[0].startYearUncertain,
  };
}

/** 汇总结果 */
export interface TimingContext {
  ganzhiYear: number;
  monthNo: number | null;
  options: Required<TimingOptions>;
  optionBasis: typeof TIMING_OPTION_BASIS;
  annualSpan: AnnualSpan;
  /** 年级分运 */
  luckHalf: LuckHalfResult;
  /** 月级分运（有 month 时） */
  luckHalfOfMonth: LuckHalfResult | null;
  month: {
    monthNo: number;
    monthFlow: PillarDetail;
    start: TimeMark;
    end: TimeMark;
    /** 流日概要（只列日期与日柱，不展开关系；按需用 getDaysOfMonth / findTriggerDays） */
    days: Array<{ label: string; ganzhi: string; boundaryDay: boolean }>;
  } | null;
  /** 本时段涉及的各步大运（交运时段为两步） */
  lucks: TimingLuckLayer[];
  arrivals: { annual: Arrival[]; monthFlow: Arrival[] | null };
  /** 无大运（或未起运）时：原局 + 流年（+ 流月）的跨层成局（起运之前另在 lucks 里以月柱当大运，见 TimingLuckLayer.monthAsLuck） */
  formationsWithoutLuck: LayerFormation[] | null;
  /** 出生年未知时为 null */
  daxian: DaxianResult | null;
}

/**
 * 汇总入口：某干支年（及流月）的分运、流年起止与交运、岁运到位、跨层成局、四柱大限。纯函数。
 * 流日只给概要（日期与日柱），不默认展开每天的关系。
 */
export function getTimingContext(chart: TimingChart, query: TimingQuery, options: TimingOptions = {}): TimingContext {
  const o = normalizeTimingOptions(options);
  checkYear(query.year);
  if (query.month !== undefined) checkMonthNo(query.month);
  const dm = chart.dayMaster.stem;
  const annualSpan = getAnnualSpans(chart, { year: query.year }, o)[0];
  const luckHalf = luckHalfOf(chart, { ganzhiYear: query.year }, o);
  const luckHalfOfMonth = query.month !== undefined ? luckHalfOf(chart, { ganzhiYear: query.year, monthNo: query.month }, o) : null;
  const annualLayer: PositionedPillar = { position: "annual", stem: annualSpan.annual.stem, branch: annualSpan.annual.branch };

  let month: TimingContext["month"] = null;
  let monthLayer: PositionedPillar | null = null;
  if (query.month !== undefined) {
    const m = monthSpanOf(query.year, query.month);
    const raw = monthPillarFromYearStem(STEMS[yearGanzhiIndex(query.year) % 10], m.branch);
    month = {
      monthNo: query.month, monthFlow: makePillarDetail(raw.index, dm), start: mark(m.start), end: mark(m.end),
      days: getDaysOfMonth(chart, query.year, query.month).map((d) => ({ label: d.label, ganzhi: d.ganzhi, boundaryDay: d.boundaryDay })),
    };
    monthLayer = { position: MONTH_FLOW_POSITION, stem: m.stem, branch: m.branch };
  }

  const ref = luckHalfOfMonth ?? luckHalf;
  const refAt: TimingPoint = query.month !== undefined ? { ganzhiYear: query.year, monthNo: query.month } : { ganzhiYear: query.year };
  const seen: number[] = [];
  const lucks: TimingLuckLayer[] = [];
  const outer = ref.segments;
  for (let i = 0; i < outer.length; i++) {
    const l = outer[i].luck;
    if (!l || seen.indexOf(l.step) >= 0) continue;
    seen.push(l.step);
    const luckLayer: PositionedPillar = { position: "luck", stem: l.stem, branch: l.branch };
    const activeParts = luckPartsInEffect(chart, refAt, l.step, o).parts;
    const fl: PositionedPillar[] = activeParts.indexOf("branch") >= 0 ? [luckLayer, annualLayer] : [annualLayer];
    if (monthLayer) fl.push(monthLayer);
    const all = detectArrivals(chart, luckLayer, o);
    const early = outer[i].earlyEntry;
    lucks.push({
      luck: l, isPrimary: ref.luck?.step === l.step, activeParts,
      arrivals: all.filter((a) => activeParts.indexOf(a.by.kind) >= 0),
      inactiveArrivals: all.filter((a) => activeParts.indexOf(a.by.kind) < 0),
      formations: detectFormationsAcrossLayers(chart, fl, o),
      ...(early ? { earlyEntry: early } : {}),
    });
  }
  const realLucks = lucks.length;
  // 起运之前（站长 2026-12-04 定案）：以月柱当大运，干支两半都看；流年照常
  const preStart = outer.some((g) => !g.luck && g.beforeFirstLuck) ? monthAsLuckBrief(chart) : null;
  if (preStart) {
    const luckLayer: PositionedPillar = { position: "luck", stem: preStart.stem, branch: preStart.branch };
    const fl: PositionedPillar[] = [luckLayer, annualLayer];
    if (monthLayer) fl.push(monthLayer);
    lucks.push({
      luck: preStart, isPrimary: !ref.luck, activeParts: ["stem", "branch"],
      arrivals: detectArrivals(chart, luckLayer, o).filter((a) => a.target.position !== "month"),
      inactiveArrivals: [],
      formations: detectFormationsAcrossLayers(chart, fl, o),
      monthAsLuck: true,
    });
  }
  const noLuckLayers: PositionedPillar[] = [annualLayer];
  if (monthLayer) noLuckLayers.push(monthLayer);
  return {
    ganzhiYear: query.year,
    monthNo: query.month ?? null,
    options: o,
    optionBasis: TIMING_OPTION_BASIS,
    annualSpan,
    luckHalf,
    luckHalfOfMonth,
    month,
    lucks,
    arrivals: { annual: detectArrivals(chart, annualLayer, o), monthFlow: monthLayer ? detectArrivals(chart, monthLayer, o) : null },
    formationsWithoutLuck: realLucks ? null : detectFormationsAcrossLayers(chart, noLuckLayers, o),
    daxian: daxianOf(chart, { year: query.year }, o),
  };
}

// ---------------- 流日 ----------------

/** 流月中的一天 */
export interface DayFlow {
  /** 北京时间公历日期 */
  date: { year: number; month: number; day: number };
  /** 显示用 “4/9” */
  label: string;
  stem: Stem;
  branch: Branch;
  ganzhi: string;
  /** 六十甲子序号 */
  index: number;
  /** 日干相对日主的十神 */
  stemTenGod: TenGod;
  /** 交节当天：该日按交节时刻所在日归入后一个月（本月首日），此处标记 */
  boundaryDay: boolean;
  /** boundaryDay 时：所交之节与时刻（北京时间） */
  boundaryJie: { name: string; beijingTime: string } | null;
}

function beijingDate(utcMs: number): { year: number; month: number; day: number } {
  const d = new Date(utcMs + 480 * 60_000);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

/**
 * 某流月（干支年 ganzhiYear 的第 monthNo 月，1 = 寅月，以「节」为界，同 months.ts）内每一天的日柱。
 * - 日期按北京时间公历日；日柱用引擎的 dayGanzhiIndex（按公历日，不考虑 23 点子时换日）；
 * - 月界当天（交节时刻所在的北京日期）归入后一个月：即本月首日为交本月之节的那一天（boundaryDay = true），
 *   交下月之节的那一天不在本月内。月界日内交节之前的时辰严格说仍属上月（外部通行做法，待确认）。
 */
export function getDaysOfMonth(chart: TimingChart, ganzhiYear: number, monthNo: number): DayFlow[] {
  const m = monthSpanOf(ganzhiYear, monthNo);
  const dm = chart.dayMaster.stem;
  const first = beijingDate(m.start);
  const last = beijingDate(m.end);
  const lastMs = fieldsToMs(last.year, last.month, last.day);
  const out: DayFlow[] = [];
  for (let t = fieldsToMs(first.year, first.month, first.day); t < lastMs; t += 86_400_000) {
    const d = new Date(t);
    const date = { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
    const idx = dayGanzhiIndex(date.year, date.month, date.day);
    const stem = STEMS[idx % 10];
    const branch = BRANCHES[idx % 12];
    const isFirst = out.length === 0;
    out.push({
      date, label: `${date.month}/${date.day}`, stem, branch, ganzhi: stem + branch, index: idx,
      stemTenGod: tenGod(dm, stem), boundaryDay: isFirst,
      boundaryJie: isFirst ? { name: m.startJie, beijingTime: formatLocal(m.start, 480) } : null,
    });
  }
  return out;
}

/** 触发日的触发类型 */
export type TriggerDayKind = "sameChar" | "lu" | "yuanshen" | "clash" | "combine";

/** 触发目标：原局某柱的干或支，或一组触发字（天干或地支） */
export type TriggerTarget = { position: PillarName; kind: "stem" | "branch" } | { chars: readonly string[] };

/** 一组触发日 */
export interface TriggerDayGroup {
  target: { char: string; kind: "stem" | "branch"; position: PillarName | null };
  kind: TriggerDayKind;
  /** 触发的是日干还是日支 */
  by: { kind: "stem" | "branch"; char: string };
  /** 干支表述：月柱干支 + 月 + 日干或日支 + 日，如 “甲辰月庚日” */
  whenZh: string;
  /** 公历日期（北京时间），如 ["4/9","4/19","4/29"] */
  datesZh: string[];
  dates: Array<{ year: number; month: number; day: number }>;
  /** 其中的月界日（交节当天，交节前的时辰严格说属上月） */
  boundaryDatesZh: string[];
  /** lu 为半禄：原局无该干之禄、以刃作禄（luMode = course） */
  luExtension?: boolean;
  basis: { source: TimingBasisSource; noteZh: string };
}

const TRIGGER_KIND_ORDER: TriggerDayKind[] = ["sameChar", "lu", "yuanshen", "clash", "combine"];

function isStemChar(c: string): c is Stem {
  return (STEMS as readonly string[]).indexOf(c) >= 0;
}
function isBranchChar(c: string): c is Branch {
  return (BRANCHES as readonly string[]).indexOf(c) >= 0;
}

/**
 * 某流月内，日干或日支与目标字构成 同字 / 禄 / 原身 / 冲 / 合 的日子，按（目标字、触发类型、触发字）分组。
 * - 目标为天干：日干同字、日支为其禄（luMode）、日干与之相冲（天干四冲）、日干与之五合；
 * - 目标为地支：日支同字、日干为其原身（辰戌丑未无原身）、日支与之六冲、日支与之六合；
 * - 表述只取日干或日支之一（由触发的是干还是支决定）：“{月柱干支}月{字}日”。
 * 日界、月界取法同 getDaysOfMonth。
 */
export function findTriggerDays(
  chart: TimingChart,
  ganzhiYear: number,
  monthNo: number,
  target: TriggerTarget,
  options: TimingOptions = {},
): TriggerDayGroup[] {
  const o = normalizeTimingOptions(options);
  const targets: TriggerDayGroup["target"][] = [];
  if ("chars" in target) {
    for (let i = 0; i < target.chars.length; i++) {
      const c = target.chars[i];
      if (isStemChar(c)) targets.push({ char: c, kind: "stem", position: null });
      else if (isBranchChar(c)) targets.push({ char: c, kind: "branch", position: null });
      else throw new Error(`触发字无效：${c}（应为天干或地支）`);
    }
  } else {
    const p = chart.pillars[target.position];
    if (!p) throw new Error(`柱名无效：${target.position}`);
    targets.push({ char: target.kind === "stem" ? p.stem : p.branch, kind: target.kind, position: target.position });
  }
  const m = monthSpanOf(ganzhiYear, monthNo);
  const monthGz = m.stem + m.branch;
  const days = getDaysOfMonth(chart, ganzhiYear, monthNo);
  const out: TriggerDayGroup[] = [];
  const basis = { source: "external" as TimingBasisSource, noteZh: "流日触发（同字 / 禄 / 原身 / 冲 / 合）为外部通行做法，待确认；月界日归后月" };
  for (let ti = 0; ti < targets.length; ti++) {
    const t = targets[ti];
    const groups: TriggerDayGroup[] = [];
    const add = (kind: TriggerDayKind, byKind: "stem" | "branch", d: DayFlow, luExtension = false) => {
      const ch = byKind === "stem" ? d.stem : d.branch;
      let g = groups.find((x) => x.kind === kind && x.by.char === ch);
      if (!g) {
        g = { target: t, kind, by: { kind: byKind, char: ch }, whenZh: `${monthGz}月${ch}日`, datesZh: [], dates: [], boundaryDatesZh: [], ...(luExtension ? { luExtension: true } : {}), basis };
        groups.push(g);
      }
      g.datesZh.push(d.label);
      g.dates.push(d.date);
      if (d.boundaryDay) g.boundaryDatesZh.push(d.label);
    };
    for (let di = 0; di < days.length; di++) {
      const d = days[di];
      if (t.kind === "stem") {
        const c = t.char as Stem;
        if (d.stem === c) add("sameChar", "stem", d);
        const lu = luBranchesInChart(chart, c, o.luMode).find((x) => x.branch === d.branch);
        if (lu) add("lu", "branch", d, lu.extension);
        if (stemsClash(d.stem, c)) add("clash", "stem", d);
        if (stemsCombine(d.stem, c)) add("combine", "stem", d);
      } else {
        const c = t.char as Branch;
        if (d.branch === c) add("sameChar", "branch", d);
        if (YUANSHEN[c] && YUANSHEN[c] === d.stem) add("yuanshen", "stem", d);
        if (branchesClash(d.branch, c)) add("clash", "branch", d);
        if (branchesSixCombine(d.branch, c)) add("combine", "branch", d);
      }
    }
    groups.sort((a, b) => TRIGGER_KIND_ORDER.indexOf(a.kind) - TRIGGER_KIND_ORDER.indexOf(b.kind));
    for (let i = 0; i < groups.length; i++) out.push(groups[i]);
  }
  return out;
}
