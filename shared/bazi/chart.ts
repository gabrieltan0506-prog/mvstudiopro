/**
 * 八字排盘总入口：buildBaziChart(input)。
 */
import { detectFromTomb, type FromTombHit } from "./fromTomb";
import { STEM_ELEMENT, stemYinYang, type Branch, type Element, type Stem, type YinYang } from "./constants";
import { annualPillar, checkLuckOrder, hasFirstLuck, computeLuck, makePillarDetail, monthAsLuckPillar, type Gender, type LuckInfo, type LuckPillar } from "./luck";
import { resolveChinaDst, type ChinaDstPeriod } from "./chinaDst";
import { gregorianToLunar, lunarToGregorian, type LunarDateInfo } from "./lunar";
import {
  PILLAR_LABEL, computeFourPillars, computeTimeBasis, fieldsToMs, type PillarName, type TimeBasis,
} from "./pillars";
import {
  DEFAULT_YIN_REN_MODE,
  detectLuRen, detectRelations, detectRelationsWithExternal, detectTombs, detectVoid,
  type EarthTombBranch, type LuRenHit, type PositionedPillar, type RelationSet, type TombInfo,
  type VoidInfo, type YinRenMode,
} from "./relations";
import type { PillarDetail } from "./types";
import {
  detectExtras, detectExtrasWithExternal, normalizeExtrasOptions,
  type ExtrasOptions, type FuyinFanyin, type HiddenCombine, type Revealed, type SelfCombine, type StemRoots,
} from "./extras";
import {
  detectLayerStructure, detectNatalStructure, normalizeStructureOptions, relationOptionsOf, structureOptionsOf,
  type NormalizedStructureOptions, type PendingRelease, type PendingState, type StructureOptions,
} from "./pending";
import type { TombLayerSnapshot, TombState } from "./tombState";
import type { FillVirtualEvent, VirtualStemInfo } from "./xushi";
import type { ChangshengInfo } from "./changsheng";
import { luckEarlyEntryOf, luckLayersOf, luckPartsOrBoth, luckSegmentInfos, type LuckSegmentInfo, type TimingOptions } from "./timing";
export type { LuckSegmentInfo } from "./timing";

/** 排盘输入 */
export interface BaziInput {
  /** 历法：gregorian（公历，默认）或 lunar（农历；year/month/day 为农历） */
  calendar?: "gregorian" | "lunar";
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  /** 农历闰月（仅 calendar = lunar 时有效） */
  isLeapMonth?: boolean;
  /** 性别（必填，决定大运顺逆） */
  gender: Gender;
  /** 出生地时区偏移（分钟，东八区 = 480）。须包含出生当时的夏令时。默认 480。 */
  timezoneOffsetMinutes?: number;
  /**
   * 自动换算中国大陆 1986–1991 年夏令时（默认 false）。
   * 仅适用于中国大陆出生；港澳台/海外出生地是否启用由调用方决定（不要启用）。
   * 仅在未显式提供 timezoneOffsetMinutes 时生效：按钟表时间判定是否处于夏令时，
   * 是则按 UTC+9 换算出生瞬间，并以北京标准时间（钟表时 − 1 小时）排日柱、时柱。
   */
  autoChinaDst?: boolean;
  /** 出生地经度（东经为正，西经为负）。提供后默认启用真太阳时。 */
  longitude?: number;
  /** 是否使用真太阳时；默认：提供了 longitude 即为 true，否则 false */
  trueSolarTime?: boolean;
  /**
   * 区分早子时和晚子时（默认 true）。
   * - true：23:00–24:00 为晚子时，日柱仍取当日，时干按次日日干起（五鼠遁）；00:00–01:00 为早子时。
   * - false：23:00 即换日，日柱取次日。
   */
  splitZiHour?: boolean;
  /** 大运步数（默认 12 步 = 120 年） */
  luckSteps?: number;
  /** 阴干羊刃取法（默认 backward：乙寅丁巳己巳辛申癸亥，依据主体系；可显式传 forward / none） */
  yinRenMode?: YinRenMode;
  /** 土之墓库（默认 辰，土随水） */
  earthTomb?: EarthTombBranch;
  /**
   * 暗合 / 自合 / 反吟 / 根基 / 透干 的取法（各项默认见 extras.ts：
   * 暗合、自合、根基 默认按主体系资料表；反吟默认天克地冲；透干默认同一干透出）。
   */
  extras?: ExtrasOptions;
  /**
   * 应期所需结构计算的取法（1.2.0 起）：关系口径、墓库状态机、虚实、十二长生、空亡起旬。
   * 各项默认见 pending.ts / tombState.ts / xushi.ts / changsheng.ts；关系口径 1.4.0 起默认 mangpai（主体系）。
   */
  structure?: StructureOptions;
}

/** 四柱详情（按柱名索引，不依赖数组顺序；UI 自行决定 年月日时 / 时日月年 排列） */
export type NamedPillars = Record<PillarName, PillarDetail & { name: PillarName; label: string }>;

/** 排盘结果（纯 JSON 数据） */
export interface BaziChart {
  /** 引擎版本 */
  engineVersion: string;
  /** 规范化后的输入 */
  input: Required<Pick<BaziInput, "gender" | "splitZiHour" | "luckSteps" | "yinRenMode" | "earthTomb">> & {
    calendar: "gregorian" | "lunar";
    lunarInput: { year: number; month: number; day: number; isLeapMonth: boolean } | null;
    gregorian: { year: number; month: number; day: number; hour: number; minute: number };
    /** 补充结构取法（规范化后，1.1.0 起） */
    extras: Required<ExtrasOptions>;
    /** 应期结构取法（规范化后，1.2.0 起；更早的盘没有，读取时按默认补齐） */
    structure?: NormalizedStructureOptions;
  };
  /** 采用的排盘约定（供前端展示/审计） */
  conventions: {
    yearBoundary: string;
    monthBoundary: string;
    ziHour: string;
    termComparison: string;
    trueSolarTime: string;
    /** 仅在 autoChinaDst = true 时出现 */
    daylightSaving?: string;
  };
  timeBasis: TimeBasis & {
    /** 仅在 autoChinaDst = true 时出现 */
    chinaDst?: ChinaDstInfo;
  };
  /** 出生日（钟表日期）对应的农历 */
  lunarDate: LunarDateInfo;
  /** 干支年（立春为界） */
  ganzhiYear: number;
  /** 日柱所用公历日期 */
  dayPillarDate: { year: number; month: number; day: number };
  isLateZiHour: boolean;
  /** 显示顺序提示（只是常量，不影响数据） */
  pillarNames: PillarName[];
  pillars: NamedPillars;
  dayMaster: { stem: Stem; element: Element; yinYang: YinYang };
  /** 出生前后的“节” */
  jie: {
    prev: { name: string; utcIso: string; beijingTime: string };
    next: { name: string; utcIso: string; beijingTime: string };
  };
  luck: Omit<LuckInfo, "steps"> & { steps: Array<LuckPillar & { relationsWithNatal: RelationSet }> };
  /** 原局结构 */
  natal: {
    relations: RelationSet;
    tombs: TombInfo[];
    luRen: LuRenHit[];
    void: VoidInfo[];
    /** 暗合（地支藏干相合；默认只列主体系资料四组） */
    hiddenCombines: HiddenCombine[];
    /** 自合（一柱之内天干合本支藏干；默认只认主体系资料九柱） */
    selfCombines: SelfCombine[];
    /** 原局内部伏吟（整柱 / 天干 / 地支） */
    fuyin: FuyinFanyin[];
    /** 原局内部反吟（整柱 / 天干 / 地支） */
    fanyin: FuyinFanyin[];
    /** 每个天干的根落在哪一柱 */
    roots: StemRoots[];
    /** 透干：地支藏干在哪些天干透出 */
    revealed: Revealed[];
    /** 墓库状态（原局一层；1.2.0 起） */
    tombStates: TombState[];
    /** 每个天干的虚实（1.2.0 起） */
    virtualStems: VirtualStemInfo[];
    /** 原局「待」状态：被合、相冲、入墓、空亡、虚透、临绝（1.2.0 起） */
    pending: PendingState[];
    /** 十二长生：星运与自坐（1.2.0 起，取法待确认） */
    changsheng: ChangshengInfo;
  };
}

/** 中国大陆夏令时换算记录 */
export interface ChinaDstInfo {
  /** 是否实际换算了夏令时（offset 540） */
  applied: boolean;
  /** 调用方显式提供了 timezoneOffsetMinutes，因而未自动判定 */
  skippedExplicitOffset: boolean;
  inDst: boolean;
  offsetMinutes: number;
  ambiguous: boolean;
  nonexistent: boolean;
  period: ChinaDstPeriod | null;
  /** 夏令时修正（分钟），applied 时为 −60，否则 0 */
  correctionMinutes: number;
  note: string;
}

export const ENGINE_VERSION = "bazi-engine/1.12.0";

const NAMES: PillarName[] = ["year", "month", "day", "hour"];

function checkInt(name: string, v: number, lo: number, hi: number): void {
  if (!Number.isInteger(v) || v < lo || v > hi) throw new Error(`${name}无效：${v}（应为 ${lo}–${hi} 的整数）`);
}

/**
 * 排八字：输入公历（或农历）出生时间与性别，输出四柱、十神、藏干、纳音、大运、原局关系等。
 * 纯函数：同样输入必得同样输出；无网络、无随机、不读系统时区。
 */
export function buildBaziChart(input: BaziInput): BaziChart {
  if (input.gender !== "male" && input.gender !== "female") throw new Error("性别必填：male 或 female");
  checkInt("小时", input.hour, 0, 23);
  checkInt("分钟", input.minute, 0, 59);
  const calendar = input.calendar ?? "gregorian";
  let g: { year: number; month: number; day: number };
  if (calendar === "lunar") {
    checkInt("农历年份", input.year, 1900, 2100);
    g = lunarToGregorian(input.year, input.month, input.day, input.isLeapMonth ?? false);
  } else {
    checkInt("年份", input.year, 1900, 2100);
    checkInt("月份", input.month, 1, 12);
    checkInt("日期", input.day, 1, 31);
    const dim = new Date(Date.UTC(input.year, input.month, 0)).getUTCDate();
    if (input.day > dim) throw new Error(`${input.year}年${input.month}月没有${input.day}日`);
    g = { year: input.year, month: input.month, day: input.day };
  }
  if (input.longitude !== undefined && (!Number.isFinite(input.longitude) || Math.abs(input.longitude) > 180)) {
    throw new Error(`经度无效：${input.longitude}`);
  }
  if (input.timezoneOffsetMinutes !== undefined && (!Number.isFinite(input.timezoneOffsetMinutes) || Math.abs(input.timezoneOffsetMinutes) > 14 * 60)) {
    throw new Error(`时区偏移无效：${input.timezoneOffsetMinutes}`);
  }
  const splitZiHour = input.splitZiHour ?? true;
  const luckSteps = input.luckSteps ?? 12;
  checkInt("大运步数", luckSteps, 1, 20);
  const yinRenMode = input.yinRenMode ?? DEFAULT_YIN_REN_MODE;
  const earthTomb = input.earthTomb ?? "辰";
  const extrasOptions = normalizeExtrasOptions(input.extras);
  const structure = normalizeStructureOptions(input.structure, { earthTomb, yinRenMode, rootMode: extrasOptions.rootMode });
  const relOpts = relationOptionsOf(structure);
  const trueSolar = input.trueSolarTime ?? input.longitude !== undefined;
  if (trueSolar && input.longitude === undefined) throw new Error("启用真太阳时需要提供出生地经度");

  let tzOffset = input.timezoneOffsetMinutes;
  let chinaDst: ChinaDstInfo | undefined;
  if (input.autoChinaDst) {
    if (input.timezoneOffsetMinutes !== undefined) {
      chinaDst = {
        applied: false, skippedExplicitOffset: true, inDst: false, offsetMinutes: input.timezoneOffsetMinutes,
        ambiguous: false, nonexistent: false, period: null, correctionMinutes: 0,
        note: "调用方已显式提供时区偏移，未自动换算夏令时",
      };
    } else {
      const r = resolveChinaDst({ ...g, hour: input.hour, minute: input.minute });
      tzOffset = r.offsetMinutes;
      chinaDst = {
        applied: r.inDst, skippedExplicitOffset: false, inDst: r.inDst, offsetMinutes: r.offsetMinutes,
        ambiguous: r.ambiguous ?? false, nonexistent: r.nonexistent ?? false, period: r.period,
        correctionMinutes: r.inDst ? -60 : 0, note: r.note,
      };
    }
  }

  let basis: BaziChart["timeBasis"] = computeTimeBasis({
    ...g, hour: input.hour, minute: input.minute,
    timezoneOffsetMinutes: tzOffset, longitude: input.longitude, trueSolar,
  });
  if (chinaDst) {
    basis = { ...basis, timezoneDefaulted: input.timezoneOffsetMinutes === undefined, chinaDst };
    if (chinaDst.applied) {
      // 夏令时钟表时 − 60 分钟 = 北京标准时间；日柱/时柱按标准时（或其真太阳时）排。
      const std = new Date(fieldsToMs(g.year, g.month, g.day, input.hour, input.minute) - 60 * 60_000);
      const stdBasis = computeTimeBasis({
        year: std.getUTCFullYear(), month: std.getUTCMonth() + 1, day: std.getUTCDate(),
        hour: std.getUTCHours(), minute: std.getUTCMinutes(),
        timezoneOffsetMinutes: 480, longitude: input.longitude, trueSolar,
      });
      basis = {
        ...basis,
        effectiveLocal: stdBasis.effectiveLocal,
        totalCorrectionMinutes: basis.mode === "clock" ? -60 : basis.totalCorrectionMinutes,
      };
    }
  }
  const fp = computeFourPillars(basis, splitZiHour);
  const dm = fp.pillars.day.stem;

  const pillars = {} as NamedPillars;
  for (const n of NAMES) {
    pillars[n] = { name: n, label: PILLAR_LABEL[n], ...makePillarDetail(fp.pillars[n].index, dm, n === "day") };
  }

  const natalPositioned: PositionedPillar[] = NAMES.map((n) => ({ position: n, stem: pillars[n].stem, branch: pillars[n].branch }));

  const luck = computeLuck({
    gender: input.gender,
    yearStem: fp.pillars.year.stem,
    monthIndex: fp.pillars.month.index,
    dayMaster: dm,
    birthUtcMs: basis.utcMs,
    clockLocal: basis.clockLocal,
    prevJie: fp.prevJie,
    nextJie: fp.nextJie,
    steps: luckSteps,
  });

  const jieBrief = (t: { name: string; utcIso: string; beijingTime: string }) => ({ name: t.name, utcIso: t.utcIso, beijingTime: t.beijingTime });

  return {
    engineVersion: ENGINE_VERSION,
    input: {
      gender: input.gender, splitZiHour, luckSteps, yinRenMode, earthTomb, calendar,
      lunarInput: calendar === "lunar" ? { year: input.year, month: input.month, day: input.day, isLeapMonth: input.isLeapMonth ?? false } : null,
      gregorian: { ...g, hour: input.hour, minute: input.minute },
      extras: extrasOptions,
      structure,
    },
    conventions: {
      yearBoundary: "年柱以立春精确时刻为界",
      monthBoundary: "月柱以十二节（立春、惊蛰、清明、立夏、芒种、小暑、立秋、白露、寒露、立冬、大雪、小寒）精确时刻为界；恰在交节时刻算新月",
      ziHour: splitZiHour
        ? "区分早晚子时：23:00–24:00 晚子时，日柱仍为当日，时干按次日日干起；00:00–01:00 早子时"
        : "不分早晚子时：23:00 起即换日，日柱与时干均按次日",
      termComparison: "出生时刻换算为 UTC 后与节气 UTC 时刻比较（真太阳时只影响日柱、时柱）",
      trueSolarTime: basis.mode === "trueSolar"
        ? "已按出生地经度与均时差换算真太阳时，日柱/时柱按真太阳时排"
        : "未使用真太阳时，按输入钟表时间排日柱/时柱",
      ...(chinaDst ? { daylightSaving: chinaDstConvention(chinaDst) } : {}),
    },
    timeBasis: basis,
    lunarDate: gregorianToLunar(basis.clockLocal.year, basis.clockLocal.month, basis.clockLocal.day),
    ganzhiYear: fp.ganzhiYear,
    dayPillarDate: fp.dayPillarDate,
    isLateZiHour: fp.isLateZiHour,
    pillarNames: [...NAMES],
    pillars,
    dayMaster: { stem: dm, element: STEM_ELEMENT[dm], yinYang: stemYinYang(dm) },
    jie: { prev: jieBrief(fp.prevJie), next: jieBrief(fp.nextJie) },
    luck: {
      ...luck,
      steps: luck.steps.map((s) => ({
        ...s,
        relationsWithNatal: detectRelationsWithExternal(natalPositioned, [{ position: "luck", stem: s.stem, branch: s.branch }], relOpts),
      })),
    },
    natal: {
      relations: detectRelations(natalPositioned, relOpts),
      tombs: detectTombs(natalPositioned, earthTomb),
      luRen: detectLuRen(natalPositioned, yinRenMode),
      void: detectVoid(natalPositioned, { day: pillars.day.index, year: pillars.year.index }),
      ...detectExtras(natalPositioned, { ...extrasOptions, yinRenMode, earthTomb }),
      ...detectNatalStructure({ pillarNames: NAMES, pillars, dayMaster: { stem: dm, element: STEM_ELEMENT[dm], yinYang: stemYinYang(dm) }, input: { earthTomb, yinRenMode, extras: extrasOptions, structure } }),
    },
  };
}

/** 流年上下文中的一年 */
export interface YearContext {
  year: number;
  annual: PillarDetail & { year: number };
  /** 该年起始时（1 月 1 日）所行大运；尚未起运为 null */
  luck: LuckPillar | null;
  /** 若该年为交运年：交运后的新大运（luck 为交运前的大运或 null） */
  luckAfterTransition: LuckPillar | null;
  /** 能否确认尚未起运（童限）。缺首步时不据此推定已交运 */
  beforeFirstLuck: boolean;
  /**
   * 起运之前以月柱当大运（1.9.0 起，站长 2026-12-04 定案）：未起运且有大运表的年份为原局月柱（step = 0），否则 null。
   * 关系、墓库、成局等的大运层即取此柱（干支两半都看）；流年照常。规则层「所行大运」取 luckAfterTransition ?? luckEarlyEntry ?? luck ?? monthAsLuck。
   */
  monthAsLuck: LuckPillar | null;
  /**
   * 进气（1.9.0 起，站长 2026-12-04 定案）：交运前一年的流年带来下步运的字（干或支）时为下步运，这一年按提前进入下步运
   * （前五年，运干当令）处理。精确非首运可延用至实际交运，未进气为 null。交运前后（交运前一年）的应期信号照旧只算一次。
   */
  luckEarlyEntry: LuckPillar | null;
  /**
   * 原局 + 大运 + 流年 中，涉及大运或流年的关系。
   * 1.8.1 起按分运（取法总则第 11 条）：只用当令那一半的大运柱检测（见 luckLayers）——前五年不看运支、后五年不看运干，
   * 不当令那一半参与的关系、凑成的局、所在库的开闭都不出现；交运之年 / 干转支之年两段的大运柱都参与，
   * 各自只在自己那一段当令，具体月份见 luckSegments。本字段及下列各字段同此口径。
   */
  relations: RelationSet;
  /** 关系检测所用（当年 1 月 1 日起所行 / 交运后）大运当令的部分（1.8.1 起）：null = 两半都看（干转支之年、统看、未起运） */
  luckParts: Array<"stem" | "branch"> | null;
  /** 本干支年（立春起）内的大运分段：交运、干转支处断开，每段哪一半当令、覆盖哪几个流月（1.8.1 起） */
  luckSegments: LuckSegmentInfo[];
  /** 实际参与检测的大运柱（带 only = 当令的一半；1.8.1 起） */
  luckLayers: PositionedPillar[];
  /** 原局 + 大运 + 流年 的墓库、禄刃、空亡（含外来柱） */
  tombs: TombInfo[];
  luRen: LuRenHit[];
  void: VoidInfo[];
  /** 运、年各自与原局暗合，运年之间的记录无效 */
  hiddenCombines: HiddenCombine[];
  /** 仅兼容旧数据与大运无效审计项，自合只取原局 */
  selfCombines: SelfCombine[];
  /** 大运 / 流年 与原局（及大运与流年之间）的伏吟 */
  fuyin: FuyinFanyin[];
  /** 大运 / 流年 与原局（及大运与流年之间）的反吟 */
  fanyin: FuyinFanyin[];
  /** 原局 + 大运 + 流年 每个天干的根（含外来柱） */
  roots: StemRoots[];
  /** 原局 + 大运 + 流年 的透干（含外来柱） */
  revealed: Revealed[];
  /** 分层墓库快照：原局 → 加大运（有大运时）→ 加流年（1.2.0 起） */
  tombStates: TombLayerSnapshot[];
  /** 大运、流年之支对原局虚实的作用：填实 / 唯一实根被冲（1.2.0 起） */
  fillVirtual: FillVirtualEvent[];
  /** 大运、流年之字对原局「待」状态的解除（1.2.0 起） */
  pendingRelease: PendingRelease[];
  /** 大运、流年之字对原局各库的「从库中出」判定（1.7.0 起，必出 / 有关系；站长 2026-12-04 定案） */
  fromTomb: FromTombHit[];
}

/** 查询范围：单年、年份区间、或某一步大运（10 年） */
export type YearQuery =
  | { year: number }
  | { fromYear: number; toYear: number }
  | { luckStep: number };

/**
 * 流年辅助：给定目标年（或 3 年区间、或某步大运），返回每年的流年干支、所行大运与关系。
 * 大运归属：以交运所在公历年为界；交运当年 luck 为旧运（或 null），luckAfterTransition 为新运。
 * 流年干支按公历年整体标注（严格说流年在立春交接）。
 */
export function getYearsContext(chart: BaziChart, query: YearQuery, timingOptions: TimingOptions = {}): YearContext[] {
  let from: number;
  let to: number;
  if ("year" in query) {
    from = to = query.year;
  } else if ("luckStep" in query) {
    const s = chart.luck.steps.find((x) => x.step === query.luckStep);
    if (!s) throw new Error(`没有第 ${query.luckStep} 步大运`);
    from = s.startYear;
    to = s.endYear;
  } else {
    from = query.fromYear;
    to = query.toYear;
  }
  if (!Number.isInteger(from) || !Number.isInteger(to) || to < from) throw new Error(`年份范围无效：${from}–${to}`);
  checkLuckOrder(chart.luck);
  if (to - from > 200) throw new Error("年份范围过大（最多 200 年）");

  const dm = chart.dayMaster.stem;
  // 1.0.0 生成的盘没有 input.extras，按默认取法补齐
  const extrasOpts = {
    ...normalizeExtrasOptions(chart.input.extras),
    yinRenMode: chart.input.yinRenMode, earthTomb: chart.input.earthTomb,
    luckAnnualInteraction: structureOptionsOf(chart).luckAnnualInteraction,
  };
  const natal: PositionedPillar[] = chart.pillarNames.map((n) => ({ position: n, stem: chart.pillars[n].stem, branch: chart.pillars[n].branch }));
  const relOpts = relationOptionsOf(structureOptionsOf(chart));
  const out: YearContext[] = [];
  for (let y = from; y <= to; y++) {
    const steps = chart.luck.steps;
    const transition = steps.find((s) => s.startYear === y) ?? null;
    const active = [...steps].reverse().find((s) => s.startYear < y) ?? null;
    const luck = transition ? (steps.find((s) => s.step === transition.step - 1) ?? null) : active;
    const strip = (s: (LuckPillar & { relationsWithNatal?: RelationSet }) | null): LuckPillar | null => {
      if (!s) return null;
      const { relationsWithNatal: _r, ...rest } = s;
      return rest;
    };
    const annual = annualPillar(y, dm);
    let early: (LuckPillar & { relationsWithNatal?: RelationSet }) | null = null;
    if (!transition) {
      try {
        const e = luckEarlyEntryOf(chart, y, timingOptions);
        early = e ? steps.find((s) => s.step === e.step) ?? null : null;
      } catch {
        early = null;
      }
    }
    // 分运（天干管前五年、地支管后五年，取法总则第 11 条）：本干支年内每段只放当令那一半的大运柱（luckLayersOf）
    let lk: ReturnType<typeof luckLayersOf> | null = null;
    try {
      lk = luckLayersOf(chart, { ganzhiYear: y }, timingOptions);
    } catch {
      lk = null; // 超出历表范围：退回整柱
    }
    // 次年立春前交运时，公历年表没有当年交运记录。有效运取首段的延续进气，不改实际运表。
    const head = lk?.segments[0];
    if (!transition && !early && head?.earlyEntry && !head.approximate && head.luck && head.luck.step > 1)
      early = steps.find((s) => s.step === head.luck!.step) ?? null;
    const monthAsLuck = !luck && !transition && !early && steps.length ? monthAsLuckPillar(chart) : null;
    const current = transition ?? early ?? luck;
    const luckLayers: PositionedPillar[] = lk ? lk.layers : current ? [{ position: "luck", stem: current.stem, branch: current.branch }] : [];
    const external: PositionedPillar[] = luckLayers.slice();
    external.push({ position: "annual", stem: annual.stem, branch: annual.branch });
    const all = [...natal, ...external];
    const luckParts = current ? luckPartsOrBoth(chart, { ganzhiYear: y }, current.step, timingOptions) : null;
    out.push({
      year: y,
      annual,
      luck: strip(luck),
      luckAfterTransition: strip(transition),
      beforeFirstLuck: !luck && !transition && hasFirstLuck(chart),
      monthAsLuck,
      luckEarlyEntry: strip(early),
      relations: detectRelationsWithExternal(natal, external, relOpts),
      luckParts,
      luckSegments: lk ? luckSegmentInfos(lk.segments, y) : [],
      luckLayers,
      tombs: detectTombs(all, chart.input.earthTomb),
      luRen: detectLuRen(all, chart.input.yinRenMode),
      void: detectVoid(all, { day: chart.pillars.day.index, year: chart.pillars.year.index }),
      ...withoutMonthSelfEcho(detectExtrasWithExternal(natal, external, extrasOpts), !!monthAsLuck),
      ...detectLayerStructure(chart, external, external),
      fromTomb: detectFromTomb(natal, external),
    });
  }
  return out;
}


/** 月柱当大运时，大运层与原局月柱是同一柱：去掉二者之间的伏吟（月柱不与自己作用） */
export function withoutMonthSelfEcho<T extends { fuyin: FuyinFanyin[] }>(ex: T, monthAsLuck: boolean): T {
  if (!monthAsLuck) return ex;
  const self = (f: FuyinFanyin) => f.members.some((m) => m.position === "luck") && f.members.some((m) => m.position === "month");
  return { ...ex, fuyin: ex.fuyin.filter((f) => !self(f)) };
}

function chinaDstConvention(d: ChinaDstInfo): string {
  if (d.skippedExplicitOffset) return "已启用中国大陆夏令时自动换算，但调用方显式提供了时区偏移，按所给偏移排盘，未自动换算";
  if (!d.applied) {
    return d.nonexistent
      ? `已启用中国大陆夏令时自动换算：${d.note}`
      : "已启用中国大陆夏令时自动换算：出生时间不在夏令时内，按北京时间（UTC+8）排盘";
  }
  const base = "已按中国大陆夏令时换算：钟表时间按 UTC+9 计，日柱/时柱按北京标准时间（钟表时 − 1 小时）排";
  return d.ambiguous ? `${base}；注意：${d.note}` : base;
}
