/**
 * 由四柱干支直接建盘（无出生时间）：buildBaziChartFromPillars。
 *
 * 用途：外部命例、用户只记得八字等场景。只有四柱时，原局结构（十神、藏干、纳音、刑冲合害、墓库、禄刃、空亡）
 * 与完整排盘完全一致；与出生时刻相关的字段（时间基准、节气、农历、起运时刻）无法得知，一律以 null 表示，
 * 不填假值。因此结果类型 {@link BaziChartFromPillars} 是 BaziChart 的派生类型（见类型注释中的差异说明）。
 *
 * 大运来源（luck.source）：
 * - given：调用方提供了已知大运表（起运年 + 干支）；
 * - inferred：由四柱反推出唯一的出生日期（结合 birthYear 提示选定 60 年一轮），再用 buildBaziChart 排大运；
 *   出生钟点只知落在时辰窗口内，起运年若随窗口内时刻变化，则该步标记 startYearUncertain；
 * - none：推不出唯一出生日期，steps 为空。
 *
 * 反推约定（与 buildBaziChart 默认一致）：北京时间（UTC+8）钟表时、不用真太阳时、区分早晚子时；
 * 搜索范围默认 1900–2100。
 */
import { BRANCHES, STEMS, STEM_ELEMENT, ganzhiIndex, stemYinYang, type Branch, type Stem } from "./constants";
import { ENGINE_VERSION, buildBaziChart, getYearsContext, type BaziChart, type NamedPillars, type YearContext, type YearQuery } from "./chart";
import { detectExtras, normalizeExtrasOptions, type ExtrasOptions } from "./extras";
import { detectNatalStructure, normalizeStructureOptions, relationOptionsOf, type StructureOptions } from "./pending";
import { makePillarDetail, type Gender, type LuckPillar, type LuckStartOffset } from "./luck";
import {
  PILLAR_LABEL, computeFourPillars, computeTimeBasis, dayGanzhiIndex, fieldsToMs, hourPillarFromDayStem,
  monthPillarFromYearStem, yearGanzhiIndex, type PillarName,
} from "./pillars";
import {
  DEFAULT_YIN_REN_MODE,
  detectLuRen, detectRelations, detectRelationsWithExternal, detectTombs, detectVoid,
  type EarthTombBranch, type PositionedPillar, type RelationSet, type YinRenMode,
} from "./relations";

const NAMES: PillarName[] = ["year", "month", "day", "hour"];

/** 四柱干支文本，如 { year: "甲子", month: "丙寅", day: "戊辰", hour: "庚申" } */
export type FourPillarsText = Record<PillarName, string>;

/** 已知大运表中的一步 */
export interface KnownLuckStep {
  /** 交运所在公历年 */
  startYear: number;
  /** 大运干支 */
  ganzhi: string;
}

export interface BaziPillarsInput {
  pillars: FourPillarsText;
  gender: Gender;
  /** 已知大运表（可选；提供后优先使用，不再反推） */
  luck?: KnownLuckStep[];
  /** 出生公历年提示（用于在 60 年一轮中选定一轮；可为出生公历年或干支年） */
  birthYear?: number;
  /** 反推出生日期的搜索范围（默认 1900–2100） */
  searchRange?: { fromYear: number; toYear: number };
  /** 反推大运时排几步（默认 12） */
  luckSteps?: number;
  yinRenMode?: YinRenMode;
  earthTomb?: EarthTombBranch;
  /** 暗合 / 自合 / 反吟 / 根基 / 透干 的取法（同 BaziInput.extras） */
  extras?: ExtrasOptions;
  /** 应期结构取法（同 BaziInput.structure，1.2.0 起） */
  structure?: StructureOptions;
}

/** 四柱不合法的错误码 */
export type BaziPillarsErrorCode =
  | "gender-invalid"
  | "ganzhi-invalid"
  | "month-stem-mismatch"
  | "hour-stem-mismatch"
  | "luck-invalid";

export class BaziPillarsError extends Error {
  readonly code: BaziPillarsErrorCode;
  readonly pillar: PillarName | "luck" | null;
  constructor(code: BaziPillarsErrorCode, pillar: PillarName | "luck" | null, message: string) {
    super(message);
    this.name = "BaziPillarsError";
    this.code = code;
    this.pillar = pillar;
  }
}

/** 由四柱反推出的一个出生日期候选 */
export interface BirthCandidate {
  /** 干支年（立春为界） */
  ganzhiYear: number;
  /** 出生公历日期（北京时间钟表日期） */
  date: { year: number; month: number; day: number };
  /** 与四柱相符的最早、最晚钟表时刻（北京时间，按 5 分钟采样，“YYYY-MM-DD HH:mm”） */
  earliestLocal: string;
  latestLocal: string;
  /** 时辰窗口内有部分时刻不相符（出生日恰逢交节/立春，月柱或年柱随时刻变化） */
  partialWindow: boolean;
}

/** 出生日期反推结果 */
export interface BirthInference {
  /**
   * unique：搜索范围内只有一个候选；selectedByHint：多个候选，由 birthYear 提示选定一轮；
   * ambiguous：多个候选且无提示；notFound：搜索范围（或提示所指那一轮）内无符合的日期。
   */
  status: "unique" | "selectedByHint" | "ambiguous" | "notFound";
  birthYearHint: number | null;
  searchRange: { fromYear: number; toYear: number };
  candidates: BirthCandidate[];
  chosen: BirthCandidate | null;
  /** 选定候选在时辰窗口两端算得的起运偏移（判断起运年是否确定用） */
  luckOffsetRange: { earliest: LuckStartOffset; latest: LuckStartOffset } | null;
  assumptionsZh: string;
  noteZh: string;
}

/** 大运一步（交运时刻、周岁无法确知时为 null） */
export type PillarsLuckPillar = Omit<LuckPillar, "startLocal" | "startAgeExact" | "startAgeNominal"> & {
  /** 交运时刻；四柱建盘一律 null（出生时刻只知时辰窗口） */
  startLocal: string | null;
  startAgeExact: number | null;
  /** 交运年的虚岁；出生公历年未知时为 null */
  startAgeNominal: number | null;
  /** 出生时刻在时辰窗口内变动时，本步起运年会变（inferred 才可能为 true） */
  startYearUncertain: boolean;
};

/**
 * 由四柱建的盘。与 BaziChart 的差异：
 * - source = "pillars"（新增）；birthInference（新增）；isLateZiHour 由时柱干支判定（晚子时为 true）。
 * - input.gregorian、input.lunarInput、timeBasis、lunarDate、jie、dayPillarDate：null（未知）。
 *   input.calendar 为 "pillars"；input.splitZiHour 为 null（四柱已给定，与子时约定无关）。
 * - ganzhiYear：已选定出生年时为干支年，否则 null。
 * - luck：targetJie / offset / startLocal 为 null；新增 source、noteZh；steps 为 PillarsLuckPillar。
 * - pillars、pillarNames、dayMaster、natal、engineVersion、conventions：与 BaziChart 同形同义。
 */
export interface BaziChartFromPillars
  extends Omit<BaziChart, "input" | "timeBasis" | "lunarDate" | "ganzhiYear" | "dayPillarDate" | "isLateZiHour" | "jie" | "luck"> {
  source: "pillars";
  input: Omit<BaziChart["input"], "calendar" | "lunarInput" | "gregorian" | "splitZiHour"> & {
    calendar: "pillars";
    splitZiHour: null;
    lunarInput: null;
    gregorian: null;
    /** 调用方给的四柱原文 */
    pillarsText: FourPillarsText;
    birthYearHint: number | null;
  };
  timeBasis: null;
  lunarDate: null;
  ganzhiYear: number | null;
  dayPillarDate: null;
  isLateZiHour: boolean;
  jie: null;
  luck: {
    source: "given" | "inferred" | "none";
    direction: "forward" | "backward";
    directionRule: string;
    targetJie: null;
    offset: null;
    startLocal: null;
    roundingRule: string;
    steps: Array<PillarsLuckPillar & { relationsWithNatal: RelationSet }>;
    noteZh: string;
  };
  birthInference: BirthInference;
}

/** 流年上下文（四柱盘版本）：大运字段为 PillarsLuckPillar；无从判断是否童限时 beforeFirstLuck 为 null */
export type YearContextFromPillars = Omit<YearContext, "luck" | "luckAfterTransition" | "beforeFirstLuck"> & {
  luck: PillarsLuckPillar | null;
  luckAfterTransition: PillarsLuckPillar | null;
  beforeFirstLuck: boolean | null;
};

// ---------------- 解析与校验 ----------------

/** 解析一个干支；不合法抛 BaziPillarsError(ganzhi-invalid) */
export function parseGanzhi(text: string, where: PillarName | "luck" = "luck"): { stem: Stem; branch: Branch; index: number } {
  const t = (text ?? "").trim();
  const label = where === "luck" ? "大运" : PILLAR_LABEL[where];
  const chars = Array.from(t);
  if (chars.length !== 2) throw new BaziPillarsError(where === "luck" ? "luck-invalid" : "ganzhi-invalid", where, `${label}“${t}”不是两个字的干支`);
  const [s, b] = chars;
  if (!(STEMS as readonly string[]).includes(s)) throw new BaziPillarsError(where === "luck" ? "luck-invalid" : "ganzhi-invalid", where, `${label}“${t}”的天干“${s}”不是十天干之一`);
  if (!(BRANCHES as readonly string[]).includes(b)) throw new BaziPillarsError(where === "luck" ? "luck-invalid" : "ganzhi-invalid", where, `${label}“${t}”的地支“${b}”不是十二地支之一`);
  const index = ganzhiIndex(s as Stem, b as Branch);
  if (index < 0) throw new BaziPillarsError(where === "luck" ? "luck-invalid" : "ganzhi-invalid", where, `${label}“${t}”阴阳不配（阳干配阳支、阴干配阴支）`);
  return { stem: s as Stem, branch: b as Branch, index };
}

/** 校验后的四柱 */
export interface ValidatedPillars {
  pillars: Record<PillarName, { stem: Stem; branch: Branch; index: number }>;
  /** 时柱按次日日干起（晚子时，区分早晚子时的排法） */
  isLateZiHour: boolean;
}

/**
 * 校验四柱：干支合法；月柱须符合年干起月（五虎遁）；时柱须符合日干起时（五鼠遁）。
 * 例外：子时的时干按次日日干起（晚子时，区分早晚子时的排法）也算合法，并标记 isLateZiHour。
 */
export function validateFourPillars(text: FourPillarsText): ValidatedPillars {
  if (!text || typeof text !== "object") throw new BaziPillarsError("ganzhi-invalid", null, "缺少四柱");
  const p = {} as ValidatedPillars["pillars"];
  for (const n of NAMES) p[n] = parseGanzhi(text[n], n);
  const m = monthPillarFromYearStem(p.year.stem, p.month.branch);
  if (m.stem !== p.month.stem) {
    throw new BaziPillarsError("month-stem-mismatch", "month",
      `月柱“${p.month.stem}${p.month.branch}”与年干“${p.year.stem}”不符：按五虎遁，${p.year.stem}年${p.month.branch}月应为“${m.stem}${m.branch}”`);
  }
  const h = hourPillarFromDayStem(p.day.stem, p.hour.branch);
  let isLateZiHour = false;
  if (h.stem !== p.hour.stem) {
    const nextDayStem = STEMS[(STEMS.indexOf(p.day.stem) + 1) % 10];
    const late = hourPillarFromDayStem(nextDayStem, p.hour.branch);
    if (p.hour.branch === "子" && late.stem === p.hour.stem) {
      isLateZiHour = true;
    } else {
      throw new BaziPillarsError("hour-stem-mismatch", "hour",
        `时柱“${p.hour.stem}${p.hour.branch}”与日干“${p.day.stem}”不符：按五鼠遁，${p.day.stem}日${p.hour.branch}时应为“${h.stem}${h.branch}”` +
        (p.hour.branch === "子" ? `（晚子时按次日日干则为“${late.stem}${late.branch}”）` : ""));
    }
  }
  return { pillars: p, isLateZiHour };
}

// ---------------- 出生日期反推 ----------------

const pad = (n: number) => String(n).padStart(2, "0");
const fmt = (y: number, m: number, d: number, h: number, mi: number) => `${y}-${pad(m)}-${pad(d)} ${pad(h)}:${pad(mi)}`;

/** 时辰窗口（北京时间钟点）：子时分早子（0 点）与晚子（23 点），其余为 2k−1、2k 两个钟点 */
function hourWindow(branch: Branch, late: boolean): number[] {
  const b = BRANCHES.indexOf(branch);
  if (b === 0) return late ? [23] : [0];
  return [2 * b - 1, 2 * b];
}

/**
 * 在搜索范围内找出与四柱完全相符的出生日期（每个干支年至多一个日期）。
 * 判定用 computeFourPillars（与 buildBaziChart 同一套年、月、日、时规则），按 5 分钟采样整个时辰窗口。
 */
export function findBirthCandidates(text: FourPillarsText, range: { fromYear: number; toYear: number } = { fromYear: 1900, toYear: 2100 }): BirthCandidate[] {
  const v = validateFourPillars(text);
  const P = v.pillars;
  const out: BirthCandidate[] = [];
  const hours = hourWindow(P.hour.branch, v.isLateZiHour);
  // 第一个与年柱相符的干支年
  let first = range.fromYear;
  while (yearGanzhiIndex(first) !== P.year.index) first++;
  for (let gy = first; gy <= range.toYear; gy += 60) {
    let found: BirthCandidate | null = null;
    // 干支年 gy 覆盖 gy 年立春至 gy+1 年立春，取 gy-01-25 至 (gy+1)-02-25 足以包住
    const startMs = fieldsToMs(gy, 1, 25);
    const endMs = fieldsToMs(gy + 1, 2, 25);
    for (let ms = startMs; ms <= endMs; ms += 86_400_000) {
      const d = new Date(ms);
      const y = d.getUTCFullYear();
      const mo = d.getUTCMonth() + 1;
      const da = d.getUTCDate();
      if (dayGanzhiIndex(y, mo, da) !== P.day.index) continue;
      const matched: string[] = [];
      let total = 0;
      for (const h of hours) {
        for (let mi = 0; mi < 60; mi += 5) {
          total++;
          const basis = computeTimeBasis({ year: y, month: mo, day: da, hour: h, minute: mi, trueSolar: false });
          const fp = computeFourPillars(basis, true);
          if (
            fp.ganzhiYear === gy &&
            NAMES.every((n) => fp.pillars[n].index === P[n].index)
          ) matched.push(fmt(y, mo, da, h, mi));
        }
      }
      if (matched.length) {
        found = {
          ganzhiYear: gy,
          date: { year: y, month: mo, day: da },
          earliestLocal: matched[0],
          latestLocal: matched[matched.length - 1],
          partialWindow: matched.length < total,
        };
        break;
      }
    }
    if (found) out.push(found);
  }
  return out;
}

function parseLocal(s: string): { year: number; month: number; day: number; hour: number; minute: number } {
  const [d, t] = s.split(" ");
  const [year, month, day] = d.split("-").map(Number);
  const [hour, minute] = t.split(":").map(Number);
  return { year, month, day, hour, minute };
}

// ---------------- 主入口 ----------------

/**
 * 由四柱（+ 性别，可选已知大运表 / 出生年提示）建盘。
 * 四柱不合法时抛 {@link BaziPillarsError}（code 说明原因）。纯函数。
 */
export function buildBaziChartFromPillars(input: BaziPillarsInput): BaziChartFromPillars {
  if (input.gender !== "male" && input.gender !== "female") throw new BaziPillarsError("gender-invalid", null, "性别必填：male 或 female");
  if (input.birthYear !== undefined && !Number.isInteger(input.birthYear)) throw new BaziPillarsError("luck-invalid", null, `出生年提示无效：${input.birthYear}`);
  const v = validateFourPillars(input.pillars);
  const yinRenMode = input.yinRenMode ?? DEFAULT_YIN_REN_MODE;
  const earthTomb = input.earthTomb ?? "辰";
  const extrasOptions = normalizeExtrasOptions(input.extras);
  const structure = normalizeStructureOptions(input.structure, { earthTomb, yinRenMode, rootMode: extrasOptions.rootMode });
  const relOpts = relationOptionsOf(structure);
  const luckStepsN = input.luckSteps ?? 12;
  const range = input.searchRange ?? { fromYear: 1900, toYear: 2100 };
  const dm = v.pillars.day.stem;

  const pillars = {} as NamedPillars;
  for (const n of NAMES) {
    pillars[n] = { name: n, label: PILLAR_LABEL[n], ...makePillarDetail(v.pillars[n].index, dm, n === "day") };
  }
  const natalPositioned: PositionedPillar[] = NAMES.map((n) => ({ position: n, stem: pillars[n].stem, branch: pillars[n].branch }));
  const withNatal = <T extends { stem: Stem; branch: Branch }>(s: T) => ({
    ...s,
    relationsWithNatal: detectRelationsWithExternal(natalPositioned, [{ position: "luck", stem: s.stem, branch: s.branch }], relOpts),
  });

  const yang = stemYinYang(v.pillars.year.stem) === "阳";
  const forward = (yang && input.gender === "male") || (!yang && input.gender === "female");

  // 出生日期反推
  const hint = input.birthYear ?? null;
  const candidates = findBirthCandidates(input.pillars, range);
  let status: BirthInference["status"];
  let chosen: BirthCandidate | null = null;
  if (hint !== null) {
    // 提示所指的一轮：候选的公历年等于提示，或干支年与提示相差不超过 1（年初立春前出生、虚岁换算差一年）
    chosen = candidates.find((c) => c.date.year === hint) ?? candidates.find((c) => Math.abs(c.ganzhiYear - hint) <= 1) ?? null;
    status = chosen ? (candidates.length === 1 ? "unique" : "selectedByHint") : "notFound";
  } else if (candidates.length === 1) {
    chosen = candidates[0];
    status = "unique";
  } else {
    status = candidates.length ? "ambiguous" : "notFound";
  }

  let luckOffsetRange: BirthInference["luckOffsetRange"] = null;
  let inferredSteps: Array<PillarsLuckPillar & { relationsWithNatal: RelationSet }> = [];
  if (chosen) {
    const build = (local: string) => {
      const t = parseLocal(local);
      const c = buildBaziChart({ ...t, gender: input.gender, luckSteps: luckStepsN, yinRenMode, earthTomb, extras: extrasOptions, structure: input.structure });
      for (const n of NAMES) {
        if (c.pillars[n].index !== v.pillars[n].index) throw new Error(`内部错误：反推时刻 ${local} 复排得 ${c.pillars[n].ganzhi}，与输入不符`);
      }
      return c;
    };
    const a = build(chosen.earliestLocal);
    const b = build(chosen.latestLocal);
    luckOffsetRange = { earliest: a.luck.offset, latest: b.luck.offset };
    inferredSteps = a.luck.steps.map((s, i) => {
      const { relationsWithNatal, startLocal: _l, startAgeExact: _e, ...rest } = s;
      return {
        ...rest,
        startLocal: null,
        startAgeExact: null,
        startYearUncertain: b.luck.steps[i].startYear !== s.startYear,
        relationsWithNatal,
      };
    });
  }

  const birthInference: BirthInference = {
    status,
    birthYearHint: hint,
    searchRange: range,
    candidates,
    chosen,
    luckOffsetRange,
    assumptionsZh: "按北京时间（UTC+8）钟表时、不用真太阳时、区分早晚子时反推；时辰内按 5 分钟采样",
    noteZh:
      status === "unique" ? "搜索范围内只有一个出生日期与四柱相符"
      : status === "selectedByHint" ? `共 ${candidates.length} 个候选，按出生年提示 ${hint} 选定`
      : status === "ambiguous" ? `共 ${candidates.length} 个候选（${candidates.map((c) => c.date.year).join("、")}），无出生年提示，无法确定`
      : hint !== null
        ? (![0, 1, 59].includes((((yearGanzhiIndex(hint) - v.pillars.year.index) % 60) + 60) % 60)
          ? `出生年提示 ${hint} 的干支年（${makePillarDetail(yearGanzhiIndex(hint), dm).ganzhi}）与年柱“${pillars.year.ganzhi}”不符`
          : `出生年提示 ${hint} 那一轮里，${pillars.year.ganzhi}年没有日柱为“${pillars.day.ganzhi}”的${pillars.month.branch}月日期`)
        : "搜索范围内没有与四柱相符的日期",
  };

  // 大运
  let luck: BaziChartFromPillars["luck"];
  const base = {
    direction: forward ? ("forward" as const) : ("backward" as const),
    directionRule: "阳年男、阴年女顺排；阴年男、阳年女逆排（年干阴阳以立春为界）",
    targetJie: null,
    offset: null,
    startLocal: null,
  };
  const birthCalendarYear = chosen ? chosen.date.year : null;
  if (input.luck && input.luck.length) {
    const parsed = input.luck.map((s) => {
      if (!Number.isInteger(s.startYear)) throw new BaziPillarsError("luck-invalid", "luck", `大运起运年无效：${s.startYear}`);
      return { startYear: s.startYear, ...parseGanzhi(s.ganzhi, "luck") };
    }).sort((x, y) => x.startYear - y.startYear);
    for (let i = 1; i < parsed.length; i++) {
      if (parsed[i].startYear === parsed[i - 1].startYear) throw new BaziPillarsError("luck-invalid", "luck", `大运表中 ${parsed[i].startYear} 年重复`);
    }
    luck = {
      ...base,
      source: "given",
      roundingRule: "大运表由调用方提供（起运年、干支），本函数不推算",
      steps: parsed.map((s, i) => withNatal({
        ...makePillarDetail(s.index, dm),
        step: i + 1,
        startLocal: null,
        startYear: s.startYear,
        endYear: i + 1 < parsed.length ? parsed[i + 1].startYear - 1 : s.startYear + 9,
        startAgeExact: null,
        startAgeNominal: birthCalendarYear !== null ? s.startYear - birthCalendarYear + 1 : null,
        startYearUncertain: false,
      })),
      noteZh: "大运来自已知大运表；step 为表内序号（若表不从第一步起，与真实步数不同）",
    };
  } else if (chosen) {
    luck = {
      ...base,
      source: "inferred",
      roundingRule: "由反推的出生日期按 buildBaziChart 规则排大运；出生钟点只知时辰窗口，起运年可能差一年（见 startYearUncertain）",
      steps: inferredSteps,
      noteZh: `大运由反推出生日期 ${chosen.date.year}-${pad(chosen.date.month)}-${pad(chosen.date.day)}（${chosen.earliestLocal.slice(11)}–${chosen.latestLocal.slice(11)}）推算`,
    };
  } else {
    luck = {
      ...base,
      source: "none",
      roundingRule: "无大运表且无法确定出生日期，未排大运",
      steps: [],
      noteZh: `未排大运：${birthInference.noteZh}`,
    };
  }

  return {
    source: "pillars",
    engineVersion: ENGINE_VERSION,
    input: {
      gender: input.gender, splitZiHour: null, luckSteps: luck.steps.length || luckStepsN, yinRenMode, earthTomb,
      calendar: "pillars", lunarInput: null, gregorian: null, extras: extrasOptions, structure,
      pillarsText: { ...input.pillars }, birthYearHint: hint,
    },
    conventions: {
      yearBoundary: "四柱由调用方给定，未知出生时刻（年柱立春为界的约定不适用）",
      monthBoundary: "四柱由调用方给定；已校验月柱符合年干起月（五虎遁）",
      ziHour: v.isLateZiHour ? "时干按次日日干起（晚子时，区分早晚子时）" : "四柱由调用方给定；已校验时柱符合日干起时（五鼠遁）",
      termComparison: "未知（无出生时刻）",
      trueSolarTime: "未知（无出生时刻与出生地）",
    },
    timeBasis: null,
    lunarDate: null,
    ganzhiYear: chosen ? chosen.ganzhiYear : null,
    dayPillarDate: null,
    isLateZiHour: v.isLateZiHour,
    pillarNames: [...NAMES],
    pillars,
    dayMaster: { stem: dm, element: STEM_ELEMENT[dm], yinYang: stemYinYang(dm) },
    jie: null,
    luck,
    natal: {
      relations: detectRelations(natalPositioned, relOpts),
      tombs: detectTombs(natalPositioned, earthTomb),
      luRen: detectLuRen(natalPositioned, yinRenMode),
      void: detectVoid(natalPositioned, { day: pillars.day.index, year: pillars.year.index }),
      ...detectExtras(natalPositioned, { ...extrasOptions, yinRenMode, earthTomb }),
      ...detectNatalStructure({ pillarNames: NAMES, pillars, dayMaster: { stem: dm, element: STEM_ELEMENT[dm], yinYang: stemYinYang(dm) }, input: { earthTomb, yinRenMode, extras: extrasOptions, structure } }),
    },
    birthInference,
  };
}

/**
 * 四柱盘的流年上下文。直接复用 getYearsContext：它只读 pillarNames、pillars、dayMaster、luck.steps、
 * input.earthTomb、input.yinRenMode、input.extras，这些字段四柱盘与 BaziChart 同形（由测试守护）。
 * 差异：没有大运（source = none）时，或年份早于已知大运表第一步时，无从判断是否童限，beforeFirstLuck 为 null。
 */
export function getYearsContextFromPillars(chart: BaziChartFromPillars, query: YearQuery): YearContextFromPillars[] {
  const ctx = getYearsContext(chart as unknown as BaziChart, query) as unknown as YearContextFromPillars[];
  return ctx.map((y) => (chart.luck.source !== "inferred" && !y.luck && !y.luckAfterTransition ? { ...y, beforeFirstLuck: null } : y));
}
