/**
 * 婚期同步（纯计算，重用八字诊断应期的信号集 createSignalSet 的「感情」一项）。
 *
 * 一张盘某年算婚姻应期：该年落到感情项（夫妻星或夫妻宫）的岁运信号，至少有 TIMING_FALLBACK_RULES.minLayers 类不同结构层互证
 * （与八字诊断的引擎兜底同一门槛），且命主当年周岁不小于 BAZI_MATCH_MARRIAGE_MIN_AGE。只看起算年起的 10 年。
 * 两边同年或相差一年 → 同步；其余为各自单独到位的年份。
 * 已婚：不出婚期，改出「要留心的年份」（任一方到位的年份，标是哪一边；两边同年的排在前面由成文决定）。
 */
import type { BaziChart, TimingOptions } from "../../../shared/bazi";
import {
  BAZI_MATCH_MARRIAGE_MIN_AGE, BAZI_MATCH_TIMING_HORIZON_YEARS, BAZI_MATCH_TIMING_SYNC_GAP_YEARS,
  type BaziMatchRelationship, type BaziMatchSide, type BaziMatchTiming,
} from "../../../shared/baziMatch";
import { TIMING_FALLBACK_RULES, createSignalSet } from "../baziDiagnosis/timingSignalSet";

/** 与八字诊断合成层同值（server/services/baziDiagnosis/service.ts BAZI_TIMING_OPTIONS；测试里对过） */
export const BAZI_MATCH_TIMING_OPTIONS: TimingOptions = { luckSplitMode: "halves", luckWholeViewConditions: false, luckEarlyTriggers: false };

export function horizonYears(startYear: number): number[] {
  return Array.from({ length: BAZI_MATCH_TIMING_HORIZON_YEARS }, (_, i) => startYear + i);
}

/** 一张盘在给定年份里的婚姻类应期年份 */
export function relationshipYears(chart: BaziChart, years: readonly number[], opts: { minAge?: number; timing?: TimingOptions } = {}): number[] {
  const set = createSignalSet(chart, { timing: opts.timing ?? BAZI_MATCH_TIMING_OPTIONS });
  if (!set.hasTopic("relationship")) return [];
  const birthYear = chart.input?.gregorian?.year;
  const minAge = opts.minAge ?? BAZI_MATCH_MARRIAGE_MIN_AGE;
  const out: number[] = [];
  for (const year of years) {
    if (typeof birthYear === "number" && year - birthYear < minAge) continue;
    let sigs;
    try {
      sigs = set.forTopic("relationship", year);
    } catch {
      continue;
    }
    if (!sigs.some((s) => !s.global && !s.minor)) continue;
    const sc = set.score(sigs);
    const distinct = TIMING_FALLBACK_RULES.distinctBy === "signal" ? new Set(sigs.filter((s) => !s.minor).map((s) => s.id)).size : sc.layers.length;
    if (distinct >= TIMING_FALLBACK_RULES.minLayers) out.push(year);
  }
  return out;
}

/** 两边年份对上（同年或差一年）。每个年份只配一次，优先同年，其次相差一年里较早的那组。 */
export function syncYears(aYears: readonly number[], bYears: readonly number[], gap = BAZI_MATCH_TIMING_SYNC_GAP_YEARS): { synced: { aYear: number; bYear: number }[]; aOnly: number[]; bOnly: number[] } {
  const usedA = new Set<number>();
  const usedB = new Set<number>();
  const synced: { aYear: number; bYear: number }[] = [];
  for (let d = 0; d <= gap; d++) {
    for (const ay of aYears) {
      if (usedA.has(ay)) continue;
      const cands = d === 0 ? [ay] : [ay - d, ay + d];
      const by = cands.find((y) => bYears.indexOf(y) >= 0 && !usedB.has(y));
      if (by === undefined) continue;
      usedA.add(ay);
      usedB.add(by);
      synced.push({ aYear: ay, bYear: by });
    }
  }
  synced.sort((x, y) => Math.min(x.aYear, x.bYear) - Math.min(y.aYear, y.bYear));
  return { synced, aOnly: aYears.filter((y) => !usedA.has(y)), bOnly: bYears.filter((y) => !usedB.has(y)) };
}

export function timingOf(relationship: BaziMatchRelationship, aYears: readonly number[], bYears: readonly number[]): BaziMatchTiming {
  if (relationship === "married") {
    const all = Array.from(new Set([...aYears, ...bYears])).sort((x, y) => x - y);
    return {
      mode: "married",
      watchYears: all.map((year) => ({ year, sides: (["a", "b"] as BaziMatchSide[]).filter((s) => (s === "a" ? aYears : bYears).indexOf(year) >= 0) })),
    };
  }
  return { mode: "dating", aYears: aYears.slice(), bYears: bYears.slice(), ...syncYears(aYears, bYears) };
}
