/**
 * 测试夹具：由四柱干支直接构造最小 BaziChart / YearContext（只填谓词会读的字段）。
 * 只供单元测试使用；所有结构字段都由 shared/bazi 的检测函数算出，不手填。
 */
import {
  detectExtras, detectExtrasWithExternal, detectLuRen, detectRelations, detectRelationsWithExternal, detectTombs, detectVoid,
  ganzhiIndex, makePillarDetail, normalizeExtrasOptions,
  type BaziChart, type Branch, type LuckPillar, type PositionedPillar, type Stem, type YearContext,
} from "../bazi";

const NAMES = ["year", "month", "day", "hour"] as const;

function idx(gz: string): number {
  const i = ganzhiIndex(gz[0] as Stem, gz[1] as Branch);
  if (i < 0) throw new Error(`干支无效：${gz}`);
  return i;
}

/** 四柱 → 最小 BaziChart */
export function chartOf(pillars: [string, string, string, string], gender: "male" | "female" = "male"): BaziChart {
  const dm = pillars[2][0] as Stem;
  const named = {} as BaziChart["pillars"];
  NAMES.forEach((n, i) => {
    named[n] = { name: n, label: n, ...makePillarDetail(idx(pillars[i]), dm, n === "day") };
  });
  const positioned: PositionedPillar[] = NAMES.map((n) => ({ position: n, stem: named[n].stem, branch: named[n].branch }));
  const d = named.day;
  const chart = {
    engineVersion: "test",
    input: { gender, yinRenMode: "forward", earthTomb: "辰", luckSteps: 8, splitZiHour: true, extras: normalizeExtrasOptions() },
    pillarNames: [...NAMES],
    pillars: named,
    dayMaster: { stem: dm, element: d.stemElement, yinYang: d.stemYinYang },
    luck: { steps: [] },
    natal: {
      relations: detectRelations(positioned),
      tombs: detectTombs(positioned, "辰"),
      luRen: detectLuRen(positioned, "forward"),
      void: detectVoid(positioned, { day: named.day.index, year: named.year.index }),
      ...detectExtras(positioned, { yinRenMode: "forward", earthTomb: "辰" }),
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
    beforeFirstLuck: !luck,
    relations: detectRelationsWithExternal(natal, external),
    tombs: detectTombs(all, "辰"),
    luRen: detectLuRen(all, "forward"),
    void: detectVoid(all, { day: chart.pillars.day.index, year: chart.pillars.year.index }),
    ...detectExtrasWithExternal(natal, external, { yinRenMode: "forward", earthTomb: "辰" }),
  };
}
