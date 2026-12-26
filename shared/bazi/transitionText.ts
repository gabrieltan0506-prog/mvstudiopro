import type { TimingChart, TimingOptions } from "./timing";
import type { LuckTransitionCheck, LuckTransitionWhich } from "./timingSignals";

// 立春流年可能延至下一公历年。只用原表已有的当地公历日，不从流年号反推。
export function crossYearTransitionZh(
  chart: TimingChart,
  c: LuckTransitionCheck & { which: LuckTransitionWhich },
  timing?: TimingOptions
) {
  if (
    (timing?.yearBoundary ?? "lichun") !== "lichun" ||
    c.basis !== "precise" ||
    !c.ganzhi
  )
    return null;
  const step = chart.luck?.steps?.find(
    s => s.step === c.step && s.ganzhi === c.ganzhi
  );
  const local = step?.startLocal;
  const offset = chart.timeBasis?.timezoneOffsetMinutes;
  if (
    !local ||
    !/^\d{4}-\d{2}-\d{2} /.test(local) ||
    Number(local.slice(0, 4)) !== c.year + 1 ||
    offset == null ||
    !Number.isInteger(offset)
  )
    return null;
  const stage =
    c.which === "prev"
      ? "交运前一年，下一步运将到"
      : c.which === "current"
        ? "交运当年"
        : "交运次年";
  return (
    stage +
    `（按立春属 ${c.year} 流年，当地公历 ${local.slice(0, 10)} 交入${c.ganzhi}运）`
  );
}
