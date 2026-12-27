import { monthPlatformEvidence } from "../../../../shared/bazi/yinPlatform";
import type { YinPan } from "../../../../shared/bazi/yinPan";
import type { MonthLayer } from "./monthContrast";

// 只把四种审过范围的月度结论带到读本。日格、原始推导和临时复盘记录不参与。
const notes = {
  support: "本月八字與奇門均見崗位支持，先確認誰能調配人手",
  pressure: "本月八字與奇門均見崗位阻力，先確認交接權限和期限",
  singleSupport: "本月奇門單看崗位有助力，先核實誰能協調資源",
  singlePressure: "本月奇門單看崗位有阻力，先核實由誰審批或代辦",
};
export function monthWorkNote(basis: readonly string[]) {
  return Object.values(notes).find(text => basis.includes(text)) ?? "";
}

export function monthWorkEvidence(
  pan: YinPan,
  branch: string,
  layers: readonly MonthLayer[]
) {
  const { direction } = monthPlatformEvidence(pan, branch);
  if (!direction || !layers.length) return "";
  // 只在各段都成立时给整月建议。运年只排除反向，不能替代流月加入合断。
  for (const { luck, annual, monthly } of layers) {
    if (
      (luck.vector.work + annual.vector.work) * direction < 0 ||
      monthly.hits.some(h => h.area === "work" && h.sign * direction < 0)
    )
      return "";
  }
  if (layers.every(l => l.monthly.vector.work === direction))
    return direction > 0 ? notes.support : notes.pressure;
  if (layers.every(l => !l.monthly.vector.work))
    return direction > 0 ? notes.singleSupport : notes.singlePressure;
  return "";
}
