/**
 * 十神读取与两盘对照（纯计算）。
 *
 * 每张盘读三处：日支坐下的十神（本气）、透干的十神（月干、时干在前，年干在后）、分量最大的十神。
 * 读性格分正偏，所以这里一律保留正偏，不合并成类。
 * 分量：每个地支按本位分量（月 50、时 48、年 1、日 1）分给它的藏干，本气为主（一个藏干全给；两个 7:3；三个 6:3:1）；天干不计分量。
 *
 * 对照：两盘十神两两配对，生成候选鍵（见 shared/baziMatch.ts BaziMatchTenGodPairKey），
 * 哪些组合算「互补」「会吵」由私有资料档 rulesData.contrast 决定，仓库不写死。
 */
import { HIDDEN_STEMS, tenGod, type Branch, type Stem, type TenGod } from "../../../shared/bazi/constants";
import { BRANCH_POSITION_WEIGHT } from "../../../shared/bazi/strength";
import {
  BAZI_MATCH_SAME_HEAVIEST_KEY, BAZI_MATCH_TEN_GODS,
  type BaziMatchContrast, type BaziMatchRulesData, type BaziMatchTenGodEntry, type BaziMatchTenGodRead,
} from "../../../shared/baziMatch";
import { NATAL_ORDER, POS_ZH, type MatchChartInput, type NatalPos } from "./likes";

const HIDDEN_SHARE: Record<number, readonly number[]> = { 1: [1], 2: [0.7, 0.3], 3: [0.6, 0.3, 0.1] };

/** 各十神的分量（只算地支藏干；日主不计） */
export function tenGodWeights(chart: Pick<MatchChartInput, "pillars" | "dayMaster">): Partial<Record<TenGod, number>> {
  const dm = chart.dayMaster.stem as Stem;
  const out: Partial<Record<TenGod, number>> = {};
  for (const p of NATAL_ORDER) {
    const b = chart.pillars[p].branch as Branch;
    const hs = HIDDEN_STEMS[b];
    const share = HIDDEN_SHARE[hs.length] ?? HIDDEN_SHARE[3]!;
    hs.forEach((h, i) => {
      const g = tenGod(dm, h);
      out[g] = Math.round(((out[g] ?? 0) + BRANCH_POSITION_WEIGHT[p] * (share[i] ?? 0)) * 10) / 10;
    });
  }
  return out;
}

const REVEAL_ORDER: readonly NatalPos[] = ["month", "hour", "year"];

export function readTenGods(chart: Pick<MatchChartInput, "pillars" | "dayMaster">): BaziMatchTenGodRead {
  const dm = chart.dayMaster.stem as Stem;
  const dayBranch = chart.pillars.day.branch as Branch;
  const sit: BaziMatchTenGodEntry = { tenGod: tenGod(dm, HIDDEN_STEMS[dayBranch][0]!), source: "dayBranch", positionZh: `日支${dayBranch}` };
  const revealed: BaziMatchTenGodEntry[] = REVEAL_ORDER.map((p) => {
    const s = chart.pillars[p].stem as Stem;
    return { tenGod: tenGod(dm, s), source: "revealed" as const, positionZh: `${POS_ZH[p]}干${s}` };
  });
  const w = tenGodWeights(chart);
  const max = Math.max(0, ...Object.values(w).map((v) => v ?? 0));
  const heaviest: BaziMatchTenGodEntry[] = BAZI_MATCH_TEN_GODS
    .filter((g) => max > 0 && (w[g] ?? 0) === max)
    .map((g) => ({ tenGod: g, source: "heaviest" as const, positionZh: `分量约 ${max}` }));
  const list: TenGod[] = [];
  for (const e of [sit, ...revealed, ...heaviest]) if (list.indexOf(e.tenGod) < 0) list.push(e.tenGod);
  return { dayBranch: sit, revealed, heaviest, list };
}

/** 通用鍵：两个十神按 BAZI_MATCH_TEN_GODS 顺序排 */
export function pairKey(a: TenGod, b: TenGod): string {
  return BAZI_MATCH_TEN_GODS.indexOf(a) <= BAZI_MATCH_TEN_GODS.indexOf(b) ? `${a}|${b}` : `${b}|${a}`;
}

/** 分男女的鍵：女方在前 */
export function genderedPairKey(female: TenGod, male: TenGod): string {
  return `female:${female}|male:${male}`;
}

/** 两盘十神的全部候选鍵 */
export function contrastCandidateKeys(
  a: { gender: "male" | "female"; read: BaziMatchTenGodRead },
  b: { gender: "male" | "female"; read: BaziMatchTenGodRead },
): string[] {
  const keys: string[] = [];
  const push = (k: string) => { if (keys.indexOf(k) < 0) keys.push(k); };
  for (const ga of a.read.list) {
    for (const gb of b.read.list) {
      push(pairKey(ga, gb));
      if (a.gender !== b.gender) push(a.gender === "female" ? genderedPairKey(ga, gb) : genderedPairKey(gb, ga));
    }
  }
  if (a.read.heaviest.some((x) => b.read.heaviest.some((y) => y.tenGod === x.tenGod))) push(BAZI_MATCH_SAME_HEAVIEST_KEY);
  return keys;
}

/** 两盘对照：只保留资料档里有文字的鍵 */
export function contrastOf(
  a: { gender: "male" | "female"; read: BaziMatchTenGodRead },
  b: { gender: "male" | "female"; read: BaziMatchTenGodRead },
  data: Pick<BaziMatchRulesData, "contrast">,
): BaziMatchContrast {
  const keys = contrastCandidateKeys(a, b);
  const hasText = (m: Record<string, string>, k: string) => typeof m[k] === "string" && m[k]!.trim().length > 0;
  return {
    complementKeys: keys.filter((k) => hasText(data.contrast.complement, k)),
    clashKeys: keys.filter((k) => hasText(data.contrast.clash, k)),
  };
}
