import { palaceHarms } from "../../../../shared/bazi/yinMarks";
import { tenGod } from "../../../../shared/bazi/constants";
import {
  parseGanzhi,
  validateFourPillars,
} from "../../../../shared/bazi/fromPillars";
import {
  detectStemRelations,
  type PositionedPillar,
} from "../../../../shared/bazi/relations";
import { projectYinPeriod } from "../../../../shared/bazi/yinBirth";
import { validPillar, type YinPan } from "../../../../shared/bazi/yinPan";

// 与 birthTiming.direct 一致，合先于克，冲并见克只取一次。
function restrains(target: PositionedPillar, source: PositionedPillar) {
  const rows = detectStemRelations([target, source]).filter(
    r => r.effective !== false
  );
  return (
    !rows.some(r => r.type === "stemCombine") &&
    rows.some(
      r =>
        r.type === "stemClash" ||
        (r.type === "stemControl" && r.controller === source.position)
    )
  );
}

// 只认岗位压力。调用方须先用 restoreYinPan 核命主，并提供同一运段的当令字。
// 年运各自对同一年月明印，不能互相作用，也不把同字重复算作多条证据。
export function jointWork(
  pillars: readonly string[],
  pan: YinPan,
  year: string,
  luck: string,
  active: string,
  early: boolean
): boolean {
  if (
    !pan ||
    pan.method !== "yinpan" ||
    "manual" in pan ||
    !Array.isArray(pillars) ||
    pillars.length !== 4 ||
    !Array.isArray(pan.pillars) ||
    pan.pillars.length !== 4 ||
    !pillars.every((p, i) => validPillar(p) && p === pan.pillars[i]) ||
    !validPillar(year) ||
    !validPillar(luck) ||
    typeof early !== "boolean" ||
    active !== luck[0]
  )
    return false;
  const [y, month, day, hour] = pillars;
  let natal;
  try {
    natal = validateFourPillars({ year: y, month, day, hour }).pillars;
  } catch {
    return false;
  }
  const annual = { position: "annual", ...parseGanzhi(year) };
  const current = { position: "luck", ...parseGanzhi(luck) };
  const god = (p: PositionedPillar) => tenGod(natal.day.stem, p.stem);
  if (![annual, current].every(p => ["正财", "偏财"].includes(god(p))))
    return false;
  const paired = (["year", "month"] as const).some(position => {
    const target = { position, ...natal[position] };
    return (
      ["正印", "偏印"].includes(god(target)) &&
      restrains(target, annual) &&
      restrains(target, current)
    );
  });
  if (!paired) return false;

  // 与 workTiming.platformReading 同口径，年干支对岗位有压力，
  // 同时见运或年生助岗位则分看，不用本人宫的吉凶替代。
  const p = projectYinPeriod(pan, year, active);
  if (!p.luck || p.self === p.platform) return false;
  const points = [p.yearStem, p.yearBranch];
  return (
    points.some(x => x.toPlatform === "克我" || x.n + p.platform === 10) &&
    ![...points, p.luck].some(
      x =>
        x.toPlatform === "生我" &&
        !palaceHarms(x.n, pan.cells[x.n], pan.chief).length
    )
  );
}
