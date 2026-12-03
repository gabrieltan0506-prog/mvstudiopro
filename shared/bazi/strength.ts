/**
 * 力量区间与三值比较（1.5.0 起；只实现开库要用的最小部分，完整的旺衰 / 承载另做）。
 *
 * 只做确定性计算，不含断语。不给单一强弱分，只给区间 [lo, hi] 和「判不了」。
 *
 * 取法与来源：
 * - 地支本位权重 月 50、时 48、年 1、日 1；天干本身不计分（video：第 1 课）。
 * - 库的力量由出自它的字定义（video：第 5 课）：库与其本五行（水辰、木未、火戌、金丑）的地支结成一党。
 * - 区间法：同党、作用距离内的字进下界；隔两柱的同党字与相邻生它的地支只进上界（被生不能全转）；
 *   岁运字本身不计分（视频没给岁运字的分值），只按它在原局能带出的字计。
 *   以上做法为外部来源，待视频确认（external-B）。
 * - 比较倍数 k 默认 1.5（engineering；宁可多判不了）。校准：卯 50 对 酉 48 + 申 1 → 判不了（video：第 3 课）。
 */
import { BRANCH_ELEMENT, generates, type Branch, type Element } from "./constants";
import { isDistanceEffective, isNatalPosition, pillarDistance, type Position, type PositionedPillar } from "./relations";

/** 来源性质：video = 课程视频；external-B = 外部来源（待视频确认）；engineering = 工程常数 */
export type BaziBasisSource = "video" | "external-B" | "engineering";

/** 来源标注（refs：video 写课号；external-B 不写来源名） */
export interface BaziBasis {
  source: BaziBasisSource;
  refs: string[];
  pendingVideo: boolean;
  noteZh: string;
}

/** 地支本位权重（video：第 1 课） */
export const BRANCH_POSITION_WEIGHT: Readonly<Record<"year" | "month" | "day" | "hour", number>> = { year: 1, month: 50, day: 1, hour: 48 };

/** 力量比较倍数缺省值（engineering，待站长拍板） */
export const DEFAULT_FORCE_RATIO = 1.5;

/** 力量区间 */
export interface ForceInterval {
  lo: number;
  hi: number;
  /** 计入下界 / 只计入上界的字（展示用） */
  members: Array<{ position: Position; char: string; weight: number; bound: "lo" | "hi" }>;
}

/** 比较结果：A 强、B 强、判不了 */
export type ForceCompare = "A" | "B" | "undetermined";

export const STRENGTH_BASIS: Record<"weights" | "interval" | "ratio", BaziBasis> = {
  weights: { source: "video", refs: ["L01", "v44-L01-r017", "L05"], pendingVideo: false, noteZh: "地支本位 月50 时48 年1 日1，天干不计分；库的力量由出自它的字定义" },
  interval: { source: "external-B", refs: [], pendingVideo: true, noteZh: "区间比较、岁运字不计分只记带出的字：外部来源，待视频确认" },
  ratio: { source: "engineering", refs: [], pendingVideo: false, noteZh: "强方下界须达弱方上界的 k 倍（默认 1.5）；工程常数，待站长拍板" },
};

/** 某位置地支的本位权重；岁运位置为 0（视频没给岁运字分值） */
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

/** 库的本五行（出处五行，第 5 课） */
export const TOMB_MAIN_ELEMENT: Readonly<Partial<Record<Branch, Element>>> = { 辰: "水", 未: "木", 戌: "火", 丑: "金" };

/**
 * 一个库的力量区间：库本身（原局按本位权重，岁运为 0）+ 原局里其本五行的地支（作用距离内进下界，隔两柱只进上界）
 * + 与党内原局字相邻、生其本五行的原局地支（只进上界；不含 exclude 指定的位置，如对方之库）。
 */
export function tombPartyForce(tomb: PositionedPillar, pillars: readonly PositionedPillar[], exclude: readonly Position[] = []): ForceInterval {
  const el = TOMB_MAIN_ELEMENT[tomb.branch];
  const members: ForceInterval["members"] = [];
  const self = branchWeight(tomb.position);
  members.push({ position: tomb.position, char: tomb.branch, weight: self, bound: "lo" });
  let lo = self;
  let hi = self;
  if (!el) return { lo, hi, members };
  const natal = pillars.filter((p) => isNatalPosition(p.position) && p.position !== tomb.position && exclude.indexOf(p.position) < 0);
  const party: Position[] = [tomb.position];
  for (const p of natal) {
    if (BRANCH_ELEMENT[p.branch] !== el) continue;
    const w = branchWeight(p.position);
    const near = !isNatalPosition(tomb.position) || isDistanceEffective(pillarDistance(tomb.position, p.position));
    members.push({ position: p.position, char: p.branch, weight: w, bound: near ? "lo" : "hi" });
    if (near) lo += w;
    hi += w;
    party.push(p.position);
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
