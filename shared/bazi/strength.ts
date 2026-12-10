/**
 * 力量区间与三值比较（1.5.0 起；只实现开库要用的最小部分，完整的旺衰 / 承载另做）。
 *
 * 只做确定性计算，不含断语。不给单一强弱分，只给区间 [lo, hi] 和「判不了」。
 *
 * 取法与来源：
 * - 地支本位权重 月 50、时 48、年 1、日 1；天干本身不计分（video：主体系）。
 * - 库的力量由出自它的字定义（video：主体系）：库与其本五行（水辰、木未、火戌、金丑）的地支结成一党。
 * - 区间法：同党、作用距离内的字进下界；隔两柱的同党字与相邻生它的地支只进上界（被生不能全转）；
 *   岁运字本身不计分（主体系没给岁运字的分值），只按它在原局能带出的字计。
 *   以上做法为外部来源，待确认（external-B）。
 * - 比较倍数 k 默认 1.5（engineering；宁可多判不了）。校准：卯 50 对 酉 48 + 申 1 → 判不了（video：主体系）。
 * - 合化按化出的五行看（1.7.0 起，站长 2026-12-04 定案）：算某五行一方时，与党内字合化为该五行的原局地支
 *   （六合、三合之半合 / 拱，五行取 relations 关系表）一并计入该方；卯戌合卯旺（按木克土论）时卯不计入火方。
 *   十神不改、原字不换，只计力量。见 {@link branchPartyForce} 的 combineTransform。
 * - 三会、半会不增力（1.10.1 起，站长 2026-12-06 取法裁定：三会不增力）：同类的字碰面，原局是什么力量就是什么力量，
 *   三会之两字不按会方五行计入任何一方。
 */
import { BRANCH_ELEMENT, generates, type Branch, type Element } from "./constants";
import {
  BRANCH_SIX_COMBINES, BRANCH_TRIPLE_COMBINES, DEFAULT_ARCH_MODE, isDistanceEffective, isNatalPosition, pillarDistance, siShenWuWeiEffect, tripleTransforms,
  type ArchMode, type Position, type PositionedPillar,
} from "./relations";

/** 力量计算选项 */
export interface PartyForceOptions {
  /**
   * 是否把合化为本方五行的字计入本方（1.7.0 起默认 true，站长 2026-12-04 定案：合化按化出的五行看）。
   * 卯戌合自身作用（relations.maoXuCombineEffect）的比较用 false，保持 1.6.0 的判法。
   */
  combineTransform?: boolean;
  /**
   * 合化计入本方时拱的位置条件（1.8.0 起，与 relations.ArchMode 同义；缺省 anyTwo：三合任意两字即成拱、原局隔两柱也算，
   * 站长 2026-12-04 定案）。adjacentOrWang = 1.7.0 的判法（相邻或都在旺点、亥未见面就拱）。
   */
  archMode?: ArchMode;
}

/** 来源性质：video = 主体系；external-B = 外部来源（待确认）；engineering = 工程常数 */
export type BaziBasisSource = "video" | "external-B" | "engineering";

/** 来源标注（refs：video 写中性代码；external-B 不写来源名） */
export interface BaziBasis {
  source: BaziBasisSource;
  refs: string[];
  pendingVideo: boolean;
  noteZh: string;
}

/** 地支本位权重（video：主体系） */
export const BRANCH_POSITION_WEIGHT: Readonly<Record<"year" | "month" | "day" | "hour", number>> = { year: 1, month: 50, day: 1, hour: 48 };

/** 力量比较倍数缺省值（engineering，待负责人确认） */
export const DEFAULT_FORCE_RATIO = 1.5;

/** 力量区间 */
export interface ForceInterval {
  lo: number;
  hi: number;
  /** 计入下界 / 只计入上界的字（展示用） */
  members: Array<{ position: Position; char: string; weight: number; bound: "lo" | "hi"; via?: "combine" }>;
}

/** 比较结果：A 强、B 强、判不了 */
export type ForceCompare = "A" | "B" | "undetermined";

export const STRENGTH_BASIS: Record<"weights" | "interval" | "ratio", BaziBasis> = {
  weights: { source: "video", refs: ["V01", "V05"], pendingVideo: false, noteZh: "地支本位 月50 时48 年1 日1，天干不计分；库的力量由出自它的字定义" },
  interval: { source: "external-B", refs: [], pendingVideo: true, noteZh: "区间比较、岁运字不计分只记带出的字：外部来源，待确认" },
  ratio: { source: "engineering", refs: [], pendingVideo: false, noteZh: "强方下界须达弱方上界的 k 倍（默认 1.5）；工程常数，待负责人确认" },
};

/** 某位置地支的本位权重；岁运位置为 0（主体系没给岁运字分值） */
export function branchWeight(position: Position): number {
  return isNatalPosition(position) ? BRANCH_POSITION_WEIGHT[position as "year"] ?? 0 : 0;
}

/**
 * 三值比较：A.lo ≥ k·B.hi（且 A.lo > 0）→ A；B.lo ≥ k·A.hi（且 B.lo > 0）→ B；其余判不了。
 */
export function compareForce(a: Pick<ForceInterval, "lo" | "hi">, b: Pick<ForceInterval, "lo" | "hi">, k: number = DEFAULT_FORCE_RATIO): ForceCompare {
  if (a.lo > 0 && a.lo >= k * b.hi) return "A";
  if (b.lo > 0 && b.lo >= k * a.hi) return "B";
  return "undetermined";
}

/** 库的本五行（出处五行，主体系） */
export const TOMB_MAIN_ELEMENT: Readonly<Partial<Record<Branch, Element>>> = { 辰: "水", 未: "木", 戌: "火", 丑: "金" };

/**
 * 一个库的力量区间：库本身（原局按本位权重，岁运为 0）+ 原局里其本五行的地支（作用距离内进下界，隔两柱只进上界）
 * + 与党内原局字相邻、生其本五行的原局地支（只进上界；不含 exclude 指定的位置，如对方之库）。
 */
export function tombPartyForce(
  tomb: PositionedPillar, pillars: readonly PositionedPillar[], exclude: readonly Position[] = [], opts: PartyForceOptions = {},
): ForceInterval {
  return branchPartyForce(tomb, TOMB_MAIN_ELEMENT[tomb.branch] ?? null, pillars, exclude, opts);
}

/** 合类关系的两字（由 relations 关系表展开；按需构建，避免与 relations 的循环引用在模块初始化时取值） */
type CombinePair = readonly [Branch, Branch, Element, "sixCombine" | "halfCombine" | "archCombine"];
let COMBINE_PAIRS: CombinePair[] | null = null;

/**
 * 地支合化的两字（站长 2026-12-04 定案：合化按化出的五行看）：六合、三合之半合（生旺 / 旺墓）与拱（生墓），
 * 均取 relations 关系表里的合化五行（element）。三合全局由其中两两成对覆盖。
 * 三会、半会不在此列（1.10.1 起，站长 2026-12-06 取法裁定：三会不增力）。
 */
export function combinePairs(): readonly CombinePair[] {
  if (COMBINE_PAIRS) return COMBINE_PAIRS;
  const out: CombinePair[] = [];
  for (const [a, b, el] of BRANCH_SIX_COMBINES) out.push([a, b, el, "sixCombine"]);
  for (const [s, w, m, el] of BRANCH_TRIPLE_COMBINES) {
    out.push([s, w, el, "halfCombine"], [w, m, el, "halfCombine"], [s, m, el, "archCombine"]);
  }
  COMBINE_PAIRS = out;
  return out;
}

/** 旺点（月支、时支），与 relations 的拱位置条件一致 */
const WANG: readonly Position[] = ["month", "hour"];

/**
 * 原局两支 p、q 是否合化为 element 且起作用（只看原局）：作用距离内（隔两柱不作用）；拱按 archMode——
 * anyTwo（缺省，1.8.0 起）任意两字即成拱、隔两柱也算；adjacentOrWang 须相邻或都在旺点、亥未见面就拱
 * （与 relations 的 archMode 一致）；卯戌合卯旺（按木克土论）不算化火。
 */
function combinePairActs(
  p: PositionedPillar, q: PositionedPillar, element: Element, pillars: readonly PositionedPillar[], k: number, archMode: ArchMode = DEFAULT_ARCH_MODE,
): boolean {
  // 巳申：申金悬殊旺时巳随金走（依主体系口径，只此一种六合论化，按金算）
  if (element === "金" && ((p.branch === "巳" && q.branch === "申") || (p.branch === "申" && q.branch === "巳")) && isDistanceEffective(pillarDistance(p.position, q.position))) {
    return siShenWuWeiEffect(p, q, pillars).effect === "siBecomesMetal";
  }
  const pairs = combinePairs().filter(([x, y, el]) => el === element && ((p.branch === x && q.branch === y) || (p.branch === y && q.branch === x)));
  if (!pairs.length) return false;
  const d = pillarDistance(p.position, q.position);
  const anyTwo = archMode !== "adjacentOrWang";
  for (let i = 0; i < pairs.length; i++) {
    const kind = pairs[i][3];
    if (kind === "archCombine") {
      const haiWei = (p.branch === "亥" || q.branch === "亥") && (p.branch === "未" || q.branch === "未");
      if (!anyTwo && !isDistanceEffective(d)) continue;
      if (!anyTwo && !haiWei && d !== "adjacent" && !(WANG.indexOf(p.position) >= 0 && WANG.indexOf(q.position) >= 0)) continue;
    } else if (!isDistanceEffective(d)) continue;
    if (kind === "sixCombine") {
      // 六合一般合而不化（1.11.0 起按主体系取法）：只有卯戌合卯弱论化火
      if (!((p.branch === "卯" || q.branch === "卯") && (p.branch === "戌" || q.branch === "戌"))) continue;
      const mao = p.branch === "卯" ? p : q;
      const xu = p.branch === "卯" ? q : p;
      const fm = branchPartyForce(mao, "木", pillars, [xu.position], { combineTransform: false });
      const fx = branchPartyForce(xu, "火", pillars, [mao.position], { combineTransform: false });
      if (compareForce(fm, fx, k) !== "B") continue; // 卯旺按木克土论；强弱比不出来不论化
    }
    if (kind === "halfCombine") {
      // 半合不论化；三合全且化成（中神在月支、或在时支且月令旺相，三字不受冲穿干扰）才化（1.11.0 起按主体系取法）
      const tri = BRANCH_TRIPLE_COMBINES.find(([s, w, m]) => [s, w, m].indexOf(p.branch) >= 0 && [s, w, m].indexOf(q.branch) >= 0);
      if (!tri) continue;
      const third = tri.slice(0, 3).find((b) => b !== p.branch && b !== q.branch) as Branch;
      const r3 = pillars.find((x) => isNatalPosition(x.position) && x.branch === third && x.position !== p.position && x.position !== q.position);
      if (!r3) continue;
      const members = [p, q, r3].map((x) => ({ position: x.position, char: x.branch }));
      if (!tripleTransforms(members, pillars)) continue;
    }
    // 拱不论化（1.11.0 起按主体系取法）：拱两字不计入中神五行一方
    if (kind === "archCombine") continue;
    return true;
  }
  return false;
}

/**
 * 一个地支的力量区间（与 tombPartyForce 同一算法，1.6.0 起抽出）：该支本身（原局按本位权重，岁运为 0）
 * + 原局里五行为 element 的地支（作用距离内进下界，隔两柱只进上界）+ 与党内原局字相邻、生 element 的原局地支（只进上界）。
 * element 为 null 时只计本身。不含 exclude 指定的位置。
 */
export function branchPartyForce(
  anchor: PositionedPillar, element: Element | null, pillars: readonly PositionedPillar[], exclude: readonly Position[] = [],
  opts: PartyForceOptions = {},
): ForceInterval {
  const el = element;
  const members: ForceInterval["members"] = [];
  const self = branchWeight(anchor.position);
  members.push({ position: anchor.position, char: anchor.branch, weight: self, bound: "lo" });
  let lo = self;
  let hi = self;
  if (!el) return { lo, hi, members };
  const natal = pillars.filter((p) => isNatalPosition(p.position) && p.position !== anchor.position && exclude.indexOf(p.position) < 0);
  const party: Position[] = [anchor.position];
  for (const p of natal) {
    if (BRANCH_ELEMENT[p.branch] !== el) continue;
    const w = branchWeight(p.position);
    const near = !isNatalPosition(anchor.position) || isDistanceEffective(pillarDistance(anchor.position, p.position));
    members.push({ position: p.position, char: p.branch, weight: w, bound: near ? "lo" : "hi" });
    if (near) lo += w;
    hi += w;
    party.push(p.position);
  }
  // 合化按化出的五行看（站长 2026-12-04 定案）：与党内字（含 anchor）合化为本方五行的原局他五行地支计入本方
  if (opts.combineTransform !== false) {
    const partyPillars = pillars.filter((q) => party.indexOf(q.position) >= 0 && isNatalPosition(q.position));
    const added: Position[] = [];
    for (const p of natal) {
      if (party.indexOf(p.position) >= 0 || BRANCH_ELEMENT[p.branch] === el) continue;
      if (!partyPillars.some((q) => combinePairActs(p, q, el, pillars, DEFAULT_FORCE_RATIO, opts.archMode))) continue;
      const w = branchWeight(p.position);
      const near = !isNatalPosition(anchor.position) || isDistanceEffective(pillarDistance(anchor.position, p.position));
      members.push({ position: p.position, char: p.branch, weight: w, bound: near ? "lo" : "hi", via: "combine" });
      if (near) lo += w;
      hi += w;
      added.push(p.position);
    }
    for (let i = 0; i < added.length; i++) party.push(added[i]);
  }
  for (const p of natal) {
    if (party.indexOf(p.position) >= 0) continue;
    if (!generates(BRANCH_ELEMENT[p.branch], el)) continue;
    const adjacent = party.some((q) => isNatalPosition(q) && pillarDistance(q, p.position) === "adjacent");
    if (!adjacent) continue;
    const w = branchWeight(p.position);
    members.push({ position: p.position, char: p.branch, weight: w, bound: "hi" });
    hi += w;
  }
  return { lo, hi, members };
}
