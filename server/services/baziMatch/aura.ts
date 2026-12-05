/**
 * 气场三条（纯计算）：用神合婚、互补合婚、硬配。等级只有「上等婚」「需要努力经营」两种（top / effort）。
 *
 * - 用神合婚：两盘「喜什么」的交集里，有两盘原局都有（含藏干、同柱自合化出）的五行 → top；其余一律 effort。
 * - 互补合婚：a 旺的五行里有 b 喜的，且 b 旺的五行里有 a 喜的（双向成立）→ top；其余 effort。
 * - 硬配：两盘都带克配偶的结构且无制无化 → 成立，归 effort（成文附相处方式）；只一方带 → 不成立，也归 effort（成文点出要留意的地方）；
 *   两边都没有 → 不评等级。
 *   克配偶结构只认字面结构（相连才算作用：天干相邻、同柱上下、地支相邻；地支取本气）：
 *   男命：比劫（日主本身除外）克财；有官杀紧贴比劫为有制，有食伤同时紧贴两边为有化。
 *   女命：伤官克官杀；有印紧贴伤官为有制（印自己被紧贴的财克住则不算），有财同时紧贴两边为有化。
 * 「旺」不用三会、半会（见 likes.ts）。
 */
import { HIDDEN_STEMS, tenGod, type Branch, type Element, type Stem, type TenGod } from "../../../shared/bazi/constants";
import type {
  BaziMatchAuraItem, BaziMatchElementPresence, BaziMatchLikes, BaziMatchSpouseClash, BaziMatchStrong,
} from "../../../shared/baziMatch";
import { NATAL_ORDER, POS_ZH, presentIn, type MatchChartInput } from "./likes";

interface Node { index: number; kind: "stem" | "branch"; tenGod: TenGod | "日主"; positionZh: string }

function nodesOf(chart: Pick<MatchChartInput, "pillars" | "dayMaster">): Node[] {
  const dm = chart.dayMaster.stem as Stem;
  const out: Node[] = [];
  NATAL_ORDER.forEach((p, i) => {
    const s = chart.pillars[p].stem as Stem;
    const b = chart.pillars[p].branch as Branch;
    out.push({ index: i, kind: "stem", tenGod: p === "day" ? "日主" : tenGod(dm, s), positionZh: `${POS_ZH[p]}干${s}` });
    out.push({ index: i, kind: "branch", tenGod: tenGod(dm, HIDDEN_STEMS[b][0]!), positionZh: `${POS_ZH[p]}支${b}` });
  });
  return out;
}

function linked(a: Node, b: Node): boolean {
  if (a.kind === b.kind) return Math.abs(a.index - b.index) === 1;
  return a.index === b.index;
}

const is = (n: Node, gods: readonly string[]) => gods.indexOf(n.tenGod) >= 0;
const ROB = ["比肩", "劫财"] as const;
const WEALTH = ["正财", "偏财"] as const;
const OFFICER = ["正官", "七杀"] as const;
const FOOD = ["食神", "伤官"] as const;
const SEAL = ["正印", "偏印"] as const;

/** 这张盘有没有克配偶的结构（无制无化）；没有返回 null */
export function spouseClashOf(chart: Pick<MatchChartInput, "pillars" | "dayMaster">, gender: "male" | "female"): BaziMatchSpouseClash | null {
  const nodes = nodesOf(chart);
  const attackers: Node[] = [];
  const targets: Node[] = [];
  for (const at of nodes) {
    if (gender === "male" ? !is(at, ROB) : at.tenGod !== "伤官") continue;
    for (const to of nodes) {
      if (!(gender === "male" ? is(to, WEALTH) : is(to, OFFICER)) || !linked(at, to)) continue;
      const ctrl = nodes.some((c) => linked(c, at) && (gender === "male"
        ? is(c, OFFICER)
        : is(c, SEAL) && !nodes.some((w) => is(w, WEALTH) && linked(w, c))));
      const bridge = nodes.some((c) => c !== at && c !== to && linked(c, at) && linked(c, to) && is(c, gender === "male" ? FOOD : WEALTH));
      if (ctrl || bridge) continue;
      if (attackers.indexOf(at) < 0) attackers.push(at);
      if (targets.indexOf(to) < 0) targets.push(to);
    }
  }
  if (!attackers.length) return null;
  const strip = (n: Node) => ({ tenGod: n.tenGod as TenGod, positionZh: n.positionZh });
  return { kind: gender === "male" ? "robClashesWealth" : "hurtClashesOfficer", attacker: attackers.map(strip), target: targets.map(strip) };
}

export type AuraSide = { likes: BaziMatchLikes; strong: BaziMatchStrong; presence: readonly BaziMatchElementPresence[]; spouseClash: BaziMatchSpouseClash | null };

export function useGodAura(a: AuraSide, b: AuraSide): BaziMatchAuraItem {
  const shared = a.likes.elements.filter((el) => b.likes.elements.indexOf(el) >= 0 && presentIn(a.presence, el) && presentIn(b.presence, el));
  const top = shared.length > 0;
  const weightIn = (likes: readonly Element[], other: AuraSide) => Object.fromEntries(likes.map((el) => [el, other.strong.weights[el] ?? 0])) as Partial<Record<Element, number>>;
  return {
    rule: "useGod", grade: top ? "top" : "effort", holds: top, sharedElements: shared,
    aLikesWeightInB: weightIn(a.likes.elements, b), bLikesWeightInA: weightIn(b.likes.elements, a),
    hintKey: top ? "useGod.top" : "useGod.effort",
  };
}

export function complementAura(a: AuraSide, b: AuraSide): BaziMatchAuraItem {
  const feeds = (from: AuraSide, to: AuraSide): Element[] => from.strong.elements.filter((el) => to.likes.elements.indexOf(el) >= 0);
  const ab = feeds(a, b);
  const ba = feeds(b, a);
  const top = ab.length > 0 && ba.length > 0;
  return { rule: "complement", grade: top ? "top" : "effort", holds: top, aStrongFeedsB: ab, bStrongFeedsA: ba, hintKey: top ? "complement.top" : "complement.effort" };
}

export function hardMatchAura(a: AuraSide, b: AuraSide): BaziMatchAuraItem {
  const n = (a.spouseClash ? 1 : 0) + (b.spouseClash ? 1 : 0);
  return {
    rule: "hardMatch", grade: n ? "effort" : null, holds: n === 2,
    hintKey: n === 2 ? "hardMatch.both" : n === 1 ? "hardMatch.oneSided" : "hardMatch.none",
  };
}

export function auraOf(a: AuraSide, b: AuraSide): BaziMatchAuraItem[] {
  return [useGodAura(a, b), complementAura(a, b), hardMatchAura(a, b)];
}
