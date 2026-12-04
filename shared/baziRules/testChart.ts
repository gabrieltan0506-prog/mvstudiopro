/**
 * 测试夹具：由四柱干支直接构造最小 BaziChart / YearContext / MonthContext（只填谓词会读的字段）。
 * 只供单元测试使用；所有结构字段都由 shared/bazi 的检测函数算出，不手填。
 */
import {
  detectExtras, detectExtrasWithExternal, detectFromTomb, detectLayerStructure, detectLuRen, detectNatalStructure, detectRelations,
  detectRelationsWithExternal, detectTombs, detectVoid, ganzhiIndex, getMonthsContext, makePillarDetail, normalizeExtrasOptions,
  type BaziChart, type Branch, type LuckPillar, type MonthContext, type PositionedPillar, type Stem, type YearContext,
} from "../bazi";

const NAMES = ["year", "month", "day", "hour"] as const;

function idx(gz: string): number {
  const i = ganzhiIndex(gz[0] as Stem, gz[1] as Branch);
  if (i < 0) throw new Error(`干支无效：${gz}`);
  return i;
}

export interface TestChartOptions {
  /** 大运：干支与交运公历年（每步十年；不给交运时刻，按公历年近似） */
  luck?: Array<{ ganzhi: string; startYear: number }>;
  /** 出生公历年（大限要用；缺省无） */
  birthYear?: number;
  /** 阴干羊刃取法（缺省 backward：主体系，将为引擎默认） */
  yinRenMode?: "forward" | "backward" | "none";
}

/** 四柱 → 最小 BaziChart */
export function chartOf(pillars: [string, string, string, string], gender: "male" | "female" = "male", opts: TestChartOptions = {}): BaziChart {
  const dm = pillars[2][0] as Stem;
  const named = {} as BaziChart["pillars"];
  NAMES.forEach((n, i) => {
    named[n] = { name: n, label: n, ...makePillarDetail(idx(pillars[i]), dm, n === "day") };
  });
  const positioned: PositionedPillar[] = NAMES.map((n) => ({ position: n, stem: named[n].stem, branch: named[n].branch }));
  const d = named.day;
  const input = {
    gender, yinRenMode: opts.yinRenMode ?? "backward", earthTomb: "辰" as const, luckSteps: 8, splitZiHour: true, extras: normalizeExtrasOptions(),
    gregorian: opts.birthYear ? { year: opts.birthYear, month: 6, day: 1, hour: 12, minute: 0 } : undefined,
  };
  const dayMaster = { stem: dm, element: d.stemElement, yinYang: d.stemYinYang };
  const steps = (opts.luck ?? []).map((l, i) => ({
    ...makePillarDetail(idx(l.ganzhi), dm), step: i + 1, startLocal: undefined, startYear: l.startYear, endYear: l.startYear + 9,
    startAgeExact: 0, startAgeNominal: 1, relationsWithNatal: detectRelationsWithExternal(positioned, [{ position: "luck", stem: l.ganzhi[0] as Stem, branch: l.ganzhi[1] as Branch }]),
  }));
  const chart = {
    engineVersion: "test",
    input,
    pillarNames: [...NAMES],
    pillars: named,
    dayMaster,
    luck: { steps },
    timeBasis: null,
    natal: {
      relations: detectRelations(positioned),
      tombs: detectTombs(positioned, "辰"),
      luRen: detectLuRen(positioned, input.yinRenMode),
      void: detectVoid(positioned, { day: named.day.index, year: named.year.index }),
      ...detectExtras(positioned, { yinRenMode: input.yinRenMode, earthTomb: "辰" }),
      ...detectNatalStructure({ pillarNames: [...NAMES], pillars: named, dayMaster, input }),
    },
  };
  return chart as unknown as BaziChart;
}

/** 某年的上下文：给定当年大运（可无）与流年干支 */
export function yearOf(chart: BaziChart, year: number, luckGz: string | null, annualGz: string, opts: { transition?: boolean } = {}): YearContext {
  const dm = chart.dayMaster.stem;
  const natal: PositionedPillar[] = NAMES.map((n) => ({ position: n, stem: chart.pillars[n].stem, branch: chart.pillars[n].branch }));
  const luck: LuckPillar | null = luckGz
    ? { ...makePillarDetail(idx(luckGz), dm), step: 1, startLocal: "", startYear: year, endYear: year + 9, startAgeExact: 0, startAgeNominal: 1 }
    : null;
  const annual = { year, ...makePillarDetail(idx(annualGz), dm) };
  const external: PositionedPillar[] = [];
  if (luck) external.push({ position: "luck", stem: luck.stem, branch: luck.branch });
  external.push({ position: "annual", stem: annual.stem, branch: annual.branch });
  const all = [...natal, ...external];
  return {
    year,
    annual,
    luck: opts.transition ? null : luck,
    luckAfterTransition: opts.transition ? luck : null,
    luckParts: null,
    luckSegments: [],
    luckLayers: luck ? [{ position: "luck", stem: luck.stem, branch: luck.branch }] : [],
    beforeFirstLuck: !luck,
    monthAsLuck: null,
    luckEarlyEntry: null,
    relations: detectRelationsWithExternal(natal, external),
    tombs: detectTombs(all, "辰"),
    luRen: detectLuRen(all, chart.input.yinRenMode),
    void: detectVoid(all, { day: chart.pillars.day.index, year: chart.pillars.year.index }),
    ...detectExtrasWithExternal(natal, external, { yinRenMode: chart.input.yinRenMode, earthTomb: "辰" }),
    ...detectLayerStructure(chart, external, external),
    fromTomb: detectFromTomb(natal, external),
  };
}

/** 某干支年的 12 个流月（大运取 chartOf 的 luck 选项，按公历年近似） */
export function monthsOf(chart: BaziChart, year: number): MonthContext[] {
  return getMonthsContext(chart, year);
}
