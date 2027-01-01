import { birthYinSeed, restoreYinPan } from "../../shared/bazi/yinBirth.ts";
import { validPillar } from "../../shared/bazi/yinPan.ts";

// 阴盘交时和子初换日会使两组四柱不同。保留各盘原判，只在四柱逐项一致时合参。
export function sameBirthPillars(chart, pan) {
  return (
    Array.isArray(pan.pillars) &&
    pan.pillars.length === 4 &&
    ["year", "month", "day", "hour"].every(
      (k, i) =>
        validPillar(pan.pillars[i]) &&
        chart.pillars[k]?.ganzhi === pan.pillars[i]
    )
  );
}

// 首步进气与交运前按月柱代运尚有两种取法。试算不参与专题合判和整月统计，保留运段和原分。
export const firstEntryTrial = s => !!s.earlyEntry && s.luck?.step === 1;
export function separateBirthReason(chart, pan, segment) {
  if (!sameBirthPillars(chart, pan)) return "四柱有别，本段只分看";
  return firstEntryTrial(segment)
    ? "首运未交，进气与代运取法未定，本段只分看"
    : "";
}

// 用同一出生资料按阴盘日界复算，不能直接要求八字日柱与阴盘日柱相同。
export function matchesCashBirth(b, pan) {
  if (
    pan?.purpose !== "birth" ||
    pan.method !== "yinpan" ||
    pan.manual ||
    !b?.timeBasis
  )
    return false;
  const seed = birthYinSeed(b);
  const expected = restoreYinPan(seed, seed.sourcePillars);
  return (
    ["dun", "ju", "center", "chief", "gate", "head"].every(
      k => pan[k] === expected[k]
    ) &&
    expected.pillars.every((v, i) => v === pan.pillars?.[i]) &&
    expected.four.every((v, i) => v === pan.four?.[i]) &&
    Object.entries(expected.cells).every(([n, cell]) =>
      Object.entries(cell).every(([k, v]) => pan.cells?.[n]?.[k] === v)
    )
  );
}

export function adultSegment(chart, segment) {
  // 与读本按起日核周岁一致。逐段看北京时间起日，月日取原公历生日。
  const { year: born, month, day } = chart.input.gregorian;
  const adultFrom = [
    born + 18,
    String(month).padStart(2, "0"),
    String(day).padStart(2, "0"),
  ].join("-");
  return !!segment.from && segment.from.slice(0, 10) >= adultFrom;
}
