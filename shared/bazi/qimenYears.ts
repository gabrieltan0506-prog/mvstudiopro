import { getYearsContext, type BaziChart, type YearQuery } from "./chart";
import { luckEarlyEntryOf, type LuckSegmentInfo } from "./timing";
import type { QimenMethod } from "../qimenMethod";
import { birthYinSeed, projectYinPeriod, restoreYinPan } from "./yinBirth";

// 仅在调用方选择生时对照时计算。复用八字的进气、分运和月柱代运，不从年号猜起运。
export function getBirthQimenYears(
  chart: BaziChart,
  query: YearQuery,
  method: QimenMethod = "yinpan"
) {
  const last = chart.luck.steps.at(-1);
  if (!last) throw Error("缺少可用的大运表");
  const seed = birthYinSeed(chart, method);
  const pan = restoreYinPan(seed, seed.sourcePillars);
  // 命书进气延续到实际交运。跨过立春但仍未到交运日时，不退回上步运。
  function forBook(year: number, part: LuckSegmentInfo): LuckSegmentInfo {
    const previous = luckEarlyEntryOf(chart, year - 1);
    if (!previous || part.earlyEntry || (part.luck?.step ?? 0) >= previous.step)
      return part;
    const { step, ganzhi, by, char } = previous;
    const pillar = chart.luck.steps.find(p => p.step === step);
    if (!pillar || pillar.ganzhi !== ganzhi) throw Error("进气与原大运表不符");
    return {
      ...part,
      luck: { step, ganzhi, stem: pillar.stem, branch: pillar.branch },
      monthAsLuck: false,
      earlyEntry: { by, char },
      half: "stem",
    };
  }
  const years = getYearsContext(chart, query).map(y => ({
    year: y.year,
    annual: y.annual.ganzhi,
    segments: y.luckSegments.map(part => {
      const s = forBook(y.year, part);
      const symbols = s.monthAsLuck
        ? Array.from(chart.pillars.month.ganzhi)
        : !s.luck
          ? []
          : s.half === "stem" || s.half === "branch"
            ? [s.luck[s.half]]
            : Array.from(s.luck.ganzhi);
      return {
        ...s,
        readings: (symbols.length ? symbols : [null]).map(active =>
          projectYinPeriod(pan, y.annual.ganzhi, active)
        ),
      };
    }),
  }));
  if (years.some(y => y.year > last.endYear))
    throw Error("流年超出已排大运，请调整起始年");
  return { pan, years };
}
