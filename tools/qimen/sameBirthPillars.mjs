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
