/**
 * 十二长生（1.2.0 起）。
 *
 * 只给事实（某干在某支处于哪一阶段），不带吉凶，不调用模型。
 * 取法来源：课程视频第 1–3 课未给十二长生取法（第 1 课只把「帝旺」当比喻用，第 2 课未讲）；
 * 此处按外部通行的十二长生表实现，分歧处做成选项，全部「待视频确认」。
 */
import { BRANCHES, STEM_ELEMENT, stemYinYang, type Branch, type Element, type Stem } from "./constants";
import type { Position, PositionedPillar } from "./relations";

/** 十二长生阶段（按顺序） */
export const CHANGSHENG_STAGES = [
  "长生", "沐浴", "冠带", "临官", "帝旺", "衰", "病", "死", "墓", "绝", "胎", "养",
] as const;
export type ChangshengStage = (typeof CHANGSHENG_STAGES)[number];

/**
 * 阴干取法（待视频确认）：
 * - separate（默认，通行）：阳干顺行、阴干逆行，阴干长生在 午（乙）、酉（丁己）、子（辛）、卯（癸）；
 * - same：阴阳同生同死，阴干与同五行阳干同表。
 */
export type ChangshengYinMode = "separate" | "same";

/**
 * 土的长生（待视频确认）：
 * - fire（默认，通行「火土同宫」）：戊同丙长生在寅，己同丁长生在酉；
 * - water（「水土同宫」）：戊同壬长生在申，己同癸长生在卯。
 */
export type ChangshengEarthMode = "fire" | "water";

export interface ChangshengOptions {
  yinMode?: ChangshengYinMode;
  earthMode?: ChangshengEarthMode;
}

export const DEFAULT_CHANGSHENG_OPTIONS: Required<ChangshengOptions> = { yinMode: "separate", earthMode: "fire" };

export function normalizeChangshengOptions(o: ChangshengOptions = {}): Required<ChangshengOptions> {
  return { ...DEFAULT_CHANGSHENG_OPTIONS, ...o };
}

/** 阳干长生之支（按五行） */
const YANG_BIRTH: Record<Element, Branch> = { 木: "亥", 火: "寅", 土: "寅", 金: "巳", 水: "申" };
/** 阴干长生之支（按五行，逆行） */
const YIN_BIRTH: Record<Element, Branch> = { 木: "午", 火: "酉", 土: "酉", 金: "子", 水: "卯" };

function birthOf(stem: Stem, o: Required<ChangshengOptions>): { birth: Branch; forward: boolean } {
  let el = STEM_ELEMENT[stem];
  if (el === "土") el = o.earthMode === "water" ? "水" : "火";
  const yang = stemYinYang(stem) === "阳" || o.yinMode === "same";
  return yang ? { birth: YANG_BIRTH[el], forward: true } : { birth: YIN_BIRTH[el], forward: false };
}

/** 某天干在某地支的十二长生阶段 */
export function changshengStage(stem: Stem, branch: Branch, opts: ChangshengOptions = {}): ChangshengStage {
  const { birth, forward } = birthOf(stem, normalizeChangshengOptions(opts));
  const b0 = BRANCHES.indexOf(birth);
  const b = BRANCHES.indexOf(branch);
  const k = forward ? (b - b0 + 12) % 12 : (b0 - b + 12) % 12;
  return CHANGSHENG_STAGES[k];
}

/** 某天干处于某阶段的地支 */
export function changshengBranchOf(stem: Stem, stage: ChangshengStage, opts: ChangshengOptions = {}): Branch {
  const { birth, forward } = birthOf(stem, normalizeChangshengOptions(opts));
  const k = CHANGSHENG_STAGES.indexOf(stage);
  const b0 = BRANCHES.indexOf(birth);
  return BRANCHES[forward ? (b0 + k) % 12 : (b0 - k + 12) % 12];
}

/** 十二长生汇总 */
export interface ChangshengInfo {
  options: Required<ChangshengOptions>;
  /** 课程视频未给取法，恒为 true（待视频确认） */
  disputed: true;
  dayMaster: Stem;
  /** 星运：日主在各柱地支的阶段 */
  starLuck: Array<{ position: Position; branch: Branch; stage: ChangshengStage }>;
  /** 自坐：各柱天干在本柱地支的阶段 */
  selfSeat: Array<{ position: Position; stem: Stem; branch: Branch; stage: ChangshengStage }>;
}

/** 对一组柱给出星运与自坐 */
export function detectChangsheng(pillars: readonly PositionedPillar[], dayMaster: Stem, opts: ChangshengOptions = {}): ChangshengInfo {
  const o = normalizeChangshengOptions(opts);
  return {
    options: o,
    disputed: true,
    dayMaster,
    starLuck: pillars.map((p) => ({ position: p.position, branch: p.branch, stage: changshengStage(dayMaster, p.branch, o) })),
    selfSeat: pillars.map((p) => ({ position: p.position, stem: p.stem, branch: p.branch, stage: changshengStage(p.stem, p.branch, o) })),
  };
}
