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
