/**
 * 流月：getMonthsContext(chart, year)。
 *
 * 一个干支年的 12 个月：寅月（立春起）到次年丑月（小寒起、至次年立春止），以「节」的精确时刻交接。
 * 只做确定性计算与结构识别，不含断语。
 *
 * 只读取盘的 pillarNames、pillars、dayMaster、luck.steps（step / startYear / 干支等）、
 * input.yinRenMode、input.earthTomb、input.extras，以及可选的 luck.steps[].startLocal 与
 * timeBasis.timezoneOffsetMinutes；因此由四柱建的盘（fromPillars.ts，无 input.extras、无时间基准）也能用。
 */
import { detectFromTomb, type FromTombHit } from "./fromTomb";
import { BRANCHES, STEMS, type Stem } from "./constants";
import type { BaziChart } from "./chart";
import { detectExtrasWithExternal, normalizeExtrasOptions, type FuyinFanyin, type HiddenCombine, type Revealed, type SelfCombine, type StemRoots } from "./extras";
import { annualPillar, checkLuckOrder, hasFirstLuck, makePillarDetail, monthAsLuckPillar, type LuckPillar } from "./luck";
import { fieldsToMs, monthPillarFromYearStem, yearGanzhiIndex } from "./pillars";
import {
  DEFAULT_YIN_REN_MODE,
  detectLuRen, detectRelationsWithExternal, detectTombs, detectVoid,
  type LuRenHit, type PositionedPillar, type RelationSet, type TombInfo, type VoidInfo,
} from "./relations";
import { getSolarTermsOfYear, type SolarTermInstant } from "./solarTerms";
import type { PillarDetail } from "./types";
import { detectPendingRelease, relationOptionsOf, structureOptionsOf, type PendingRelease } from "./pending";
import { detectTombStates, type TombLayerSnapshot } from "./tombState";
import { luckEarlyEntryOf, luckLayersOf, luckPartsOrBoth, luckSegmentInfos, type LuckSegmentInfo, type TimingOptions } from "./timing";
import { detectFillVirtual, type FillVirtualEvent } from "./xushi";

/** 流月在关系检测中的位置标签 */
export const MONTH_FLOW_POSITION = "monthFlow" as const;

/** 月界（某一「节」的时刻） */
export interface MonthBoundary {
  /** 节名，如 立春 */
  name: string;
  /** UTC ISO（精确到秒） */
  utcIso: string;
  /** 北京时间 YYYY-MM-DD HH:mm:ss */
  beijingTime: string;
  /** 北京时间的公历年、月、日（供界面显示 “4/5”） */
  beijingYear: number;
  beijingMonth: number;
  beijingDay: number;
}

/** 流月上下文 */
export interface MonthContext {
  /** 所属干支年（立春为界）；丑月虽已到次年公历 1 月，仍属此年 */
  ganzhiYear: number;
  /** 干支年内序号：1 = 寅月 … 12 = 丑月 */
  monthNo: number;
  /** 月建（流月）干支详情：十神相对日主 */
  monthFlow: PillarDetail;
  /** 起：本月之节（含此刻） */
  start: MonthBoundary;
  /** 止：下月之节（不含此刻） */
  end: MonthBoundary;
  /** 界面显示用：起止北京日期，如 “2/4–3/5” */
  rangeLabel: string;
  /** 本月起始时刻（北京时间）所在的公历年 */
  gregorianYear: number;
  /** 流年（= 干支年的年柱；丑月仍为本干支年） */
  annual: PillarDetail & { year: number };
  /** 本月起始时所行大运；尚未起运为 null */
  luck: LuckPillar | null;
  /** 本月内交运时：交运后的新大运；否则 null（luckBasis = gregorianYear 时见该字段说明） */
  luckAfterTransition: LuckPillar | null;
  /**
   * 是否交运月：
   * - luckBasis = transitionTime：交运时刻落在本月 [start, end) 内为 true；
   * - luckBasis = gregorianYear：只知交运在本月所属公历年，无法定到月，交运年各月为 null、其余为 false。
   */
  isTransitionMonth: boolean | null;
  /**
   * 大运归属口径：
   * - transitionTime：盘上有交运时刻（luck.steps[].startLocal），按时刻定到月；
   * - gregorianYear：无交运时刻（如四柱盘），与 getYearsContext 相同，按本月所属公历年（gregorianYear）归属。
   */
  luckBasis: "transitionTime" | "gregorianYear";
  /** 能否确认尚未起运（童限）。缺首步时不据此推定已交运 */
  beforeFirstLuck: boolean;
  /** 起运之前以月柱当大运（1.9.0 起，同 YearContext.monthAsLuck） */
  monthAsLuck: LuckPillar | null;
  /** 进气（1.9.0 起，同 YearContext.luckEarlyEntry）：本干支年引动下步运，或跨立春延用至实际交运前 */
  luckEarlyEntry: LuckPillar | null;
  /**
   * 原局 + 大运 + 流年 + 流月 中涉及流月的关系。1.8.1 起按本月分运：只用当令那一半的大运柱（见 luckLayers），
   * 不当令那一半参与的关系、凑成的局、所在库的开闭都不出现。流月与大运之间的两两关系照列但不生效（luckAnnual）。
   */
  relations: RelationSet;
  /** 本月关系检测所用大运当令的部分（1.8.1 起，按交运时刻分前后；null = 两半都看） */
  luckParts: Array<"stem" | "branch"> | null;
  /** 本月内的大运分段（交运、干转支处断开；1.8.1 起） */
  luckSegments: LuckSegmentInfo[];
  /** 实际参与检测的大运柱（带 only = 当令的一半；1.8.1 起）。流月与大运之间不作用（取法总则第 12 条），这些柱只作墓库分层与成局之用 */
  luckLayers: PositionedPillar[];
  /** 原局 + 大运 + 流年 + 流月 的墓库、禄刃、空亡（含外来柱，与 YearContext 同口径） */
  tombs: TombInfo[];
  luRen: LuRenHit[];
  void: VoidInfo[];
  /** 保留字段，默认不取流月暗合 */
  hiddenCombines: HiddenCombine[];
  /** 保留字段，默认不取流月自合 */
  selfCombines: SelfCombine[];
  /** 流月对 原局 / 大运 / 流年 的伏吟 */
  fuyin: FuyinFanyin[];
  /** 流月对 原局 / 大运 / 流年 的反吟 */
  fanyin: FuyinFanyin[];
  /** 原局 + 大运 + 流年 + 流月 每个天干的根 */
  roots: StemRoots[];
  /** 原局 + 大运 + 流年 + 流月 的透干 */
  revealed: Revealed[];
  /** 分层墓库快照：原局 → 加大运（有大运时）→ 加流年 → 加流月（1.2.0 起；1.8.1 起大运层按本月分运，见 luckParts） */
  tombStates: TombLayerSnapshot[];
  /** 流月之支对原局虚实的作用（只列流月本身引起的；大运、流年引起的见 YearContext，1.2.0 起） */
  fillVirtual: FillVirtualEvent[];
  /** 流月之字对原局「待」状态的解除（只列流月本身引起的，1.2.0 起） */
  pendingRelease: PendingRelease[];
  /** 流月之字对原局各库的「从库中出」判定（只列流月本身；大运、流年见 YearContext；1.7.0 起） */
  fromTomb: FromTombHit[];
}

/**
 * 惰性字段：第一次读取时才计算并就地换成普通值（可枚举、可写）。结构识别字段（关系、墓库、暗合、待 / 解除等）较重，
 * 应期下钻只需流月干支与少数字段，按需计算可省下大半时间；读取结果与立即计算完全相同（纯函数）。
 */
function defineLazy<T extends object>(obj: T, key: string, compute: () => unknown): void {
  const settle = (v: unknown) => Object.defineProperty(obj, key, { value: v, enumerable: true, writable: true, configurable: true });
  Object.defineProperty(obj, key, {
    enumerable: true, configurable: true,
    get() { const v = compute(); settle(v); return v; },
    set(v: unknown) { settle(v); },
  });
}

function memo<T>(f: () => T): () => T {
  let done = false;
  let v: T;
  return () => {
    if (!done) { v = f(); done = true; }
    return v;
  };
}

/** 节在 getSolarTermsOfYear 结果中的下标：寅月立春(2) … 子月大雪(22)；丑月为次年小寒(0) */
const JIE_INDEX = [2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22] as const;

function boundary(t: SolarTermInstant): MonthBoundary {
  const [y, m, d] = t.beijingTime.slice(0, 10).split("-").map(Number);
  return { name: t.name, utcIso: t.utcIso, beijingTime: t.beijingTime, beijingYear: y, beijingMonth: m, beijingDay: d };
}

type StepLike = LuckPillar & { relationsWithNatal?: RelationSet };

function strip(s: StepLike | null | undefined): LuckPillar | null {
  if (!s) return null;
  const { relationsWithNatal: _r, ...rest } = s;
  return rest;
}

/** 交运时刻（UTC 毫秒）；盘上没有 startLocal 时为 null。startLocal 为出生地钟表时，按出生时区偏移换算（无则按 UTC+8） */
function stepStartUtcMs(chart: BaziChart, s: StepLike): number | null {
  const t = (s as { startLocal?: string | null }).startLocal;
  if (typeof t !== "string") return null;
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})/.exec(t);
  if (!m) return null;
  const tz = (chart.timeBasis as { timezoneOffsetMinutes?: number } | null | undefined)?.timezoneOffsetMinutes ?? 480;
  return fieldsToMs(+m[1], +m[2], +m[3], +m[4], +m[5]) - tz * 60_000;
}

/**
 * 流月：返回干支年 year 的 12 个月（寅月起，至次年丑月止）。
 * year 为干支年（= 立春所在公历年），范围 1900–2099。
 * 纯函数：同样输入必得同样输出。
 */
export function getMonthsContext(chart: BaziChart, year: number, timingOptions: TimingOptions = {}): MonthContext[] {
  if (!Number.isInteger(year) || year < 1900 || year > 2099) throw new Error(`年份无效：${year}（应为 1900–2099 的整数）`);
  const dm: Stem = chart.dayMaster.stem;
  // 1.0.0 盘与四柱盘可能没有 input.extras，按默认取法补齐
  const extrasOpts = {
    ...normalizeExtrasOptions(chart.input?.extras),
    yinRenMode: chart.input?.yinRenMode ?? DEFAULT_YIN_REN_MODE,
    earthTomb: chart.input?.earthTomb ?? "辰",
    luckAnnualInteraction: structureOptionsOf(chart).luckAnnualInteraction,
  };
  const natal: PositionedPillar[] = chart.pillarNames.map((n) => ({ position: n, stem: chart.pillars[n].stem, branch: chart.pillars[n].branch }));
  const relOpts = relationOptionsOf(structureOptionsOf(chart));
  const steps = (chart.luck?.steps ?? []) as StepLike[];
  checkLuckOrder(chart.luck);
  const starts = steps.map((s) => stepStartUtcMs(chart, s));
  const precise = steps.length > 0 && starts.every((x) => x !== null);

  const thisYear = getSolarTermsOfYear(year);
  const nextYear = getSolarTermsOfYear(year + 1);
  const jie: SolarTermInstant[] = [...JIE_INDEX.map((i) => thisYear[i]), nextYear[0], nextYear[2]];

  // 进气：交运前一年的流年带来下步运的字，全年按提前进入下步运（同 getYearsContext）
  let early: StepLike | null = null;
  try {
    const e = luckEarlyEntryOf(chart, year, timingOptions);
    early = e ? steps.find((s) => s.step === e.step) ?? null : null;
  } catch {
    early = null;
  }
  const yearStem = STEMS[yearGanzhiIndex(year) % 10];
  const annual = annualPillar(year, dm);
  const out: MonthContext[] = [];
  for (let k = 0; k < 12; k++) {
    const branch = BRANCHES[(k + 2) % 12];
    const raw = monthPillarFromYearStem(yearStem, branch);
    const monthFlow = makePillarDetail(raw.index, dm);
    const start = boundary(jie[k]);
    const end = boundary(jie[k + 1]);
    const gregorianYear = start.beijingYear;

    let luck: StepLike | null = null;
    let after: StepLike | null = null;
    let isTransitionMonth: boolean | null;
    if (precise) {
      const t0 = jie[k].utcMs;
      const t1 = jie[k + 1].utcMs;
      const idx = starts.reduce<number>((acc, s, i) => (s! <= t0 ? i : acc), -1);
      luck = idx >= 0 ? steps[idx] : null;
      const ti = starts.findIndex((s) => s! > t0 && s! < t1);
      after = ti >= 0 ? steps[ti] : null;
      isTransitionMonth = ti >= 0;
    } else {
      // 与 getYearsContext 相同：以交运所在公历年为界
      const transition = steps.find((s) => s.startYear === gregorianYear) ?? null;
      const active = [...steps].reverse().find((s) => s.startYear < gregorianYear) ?? null;
      luck = transition ? (steps.find((s) => s.step === transition.step - 1) ?? null) : active;
      after = transition;
      isTransitionMonth = transition ? null : false;
    }
    // 分运（天干管前五年、地支管后五年，取法总则第 11 条）：本月内每段只放当令那一半的大运柱；
    // 交运月 / 干转支之月两段的大运柱都参与（各管一段，见 luckSegments）
    let lk: ReturnType<typeof luckLayersOf> | null = null;
    try {
      lk = luckLayersOf(chart, { ganzhiYear: year, monthNo: k + 1 }, timingOptions);
    } catch {
      lk = null;
    }
    // 实际交运月仍以交运后为准。前几月若承接上年进气，规则层也要与当令字同步。
    const head = lk?.segments[0];
    const effective = early ?? (head?.earlyEntry && !head.approximate && head.luck && head.luck.step > 1
      ? steps.find((s) => s.step === head.luck!.step) ?? null : null);
    const earlyHere = !after && effective && effective !== luck ? effective : null;
    const monthAsLuck = !luck && !after && !earlyHere && steps.length ? monthAsLuckPillar(chart) : null;
    const current = after ?? earlyHere ?? luck;
    const luckLayers: PositionedPillar[] = lk ? lk.layers : current ? [{ position: "luck", stem: current.stem, branch: current.branch }] : [];
    const context: PositionedPillar[] = natal.concat(luckLayers);
    context.push({ position: "annual", stem: annual.stem, branch: annual.branch });
    const flow: PositionedPillar = { position: MONTH_FLOW_POSITION, stem: monthFlow.stem, branch: monthFlow.branch };
    const all = [...context, flow];
    // 分运（天干管前五年、地支管后五年）：按本月与 getTimingContext / 匹配器同一口径（luckPartsInEffect）
    const parts = memo(() => (current ? luckPartsOrBoth(chart, { ganzhiYear: year, monthNo: k + 1 }, current.step, timingOptions) : null));
    const ex = memo(() => detectExtrasWithExternal(context, [flow], extrasOpts));
    const structure = memo(() => structureOptionsOf(chart));

    const ctx = {
      ganzhiYear: year,
      monthNo: k + 1,
      monthFlow,
      start,
      end,
      rangeLabel: `${start.beijingMonth}/${start.beijingDay}–${end.beijingMonth}/${end.beijingDay}`,
      gregorianYear,
      annual,
      luck: strip(luck),
      luckAfterTransition: strip(after),
      isTransitionMonth,
      luckBasis: precise ? "transitionTime" : "gregorianYear",
      beforeFirstLuck: !luck && !after && hasFirstLuck(chart),
      monthAsLuck,
      luckEarlyEntry: strip(earlyHere),
      luckSegments: lk ? luckSegmentInfos(lk.segments, null).map((x) => ({ ...x, monthNos: [k + 1] })) : [],
      luckLayers,
    } as MonthContext;
    defineLazy(ctx, "luckParts", () => parts());
    defineLazy(ctx, "relations", () => detectRelationsWithExternal(context, [flow], relOpts));
    defineLazy(ctx, "tombs", () => detectTombs(all, extrasOpts.earthTomb));
    defineLazy(ctx, "luRen", () => detectLuRen(all, extrasOpts.yinRenMode));
    defineLazy(ctx, "void", () => detectVoid(all, { day: chart.pillars.day.index, year: chart.pillars.year.index }));
    for (const k of ["hiddenCombines", "selfCombines", "fuyin", "fanyin", "roots", "revealed"] as const) defineLazy(ctx, k, () => ex()[k]);
    // 与 detectLayerStructure(chart, [大运, 流年, 流月], [流月]) 同口径，三项分开按需算
    defineLazy(ctx, "tombStates", () => detectTombStates(all, { ...structure().tomb, dayMaster: chart.dayMaster.stem }));
    defineLazy(ctx, "fillVirtual", () => detectFillVirtual(natal, [flow], structure().xushi));
    defineLazy(ctx, "pendingRelease", () => detectPendingRelease(chart, [flow]));
    defineLazy(ctx, "fromTomb", () => detectFromTomb(natal, [flow]));
    out.push(ctx);
  }
  return out;
}
