/**
 * 一张盘「喜什么」「旺什么」「原局有什么」——纯函数，只读排好的盘。
 *
 * 口径（盲派，不用强弱、不取用神喜忌、不做调候）：
 * - 喜什么 = 做功里用得上的五行，三处取并集：
 *   ① 得财得官的工具字（引擎 gainToolsOf 判为成立的途径里「去做」的那个字；日主本身不算工具；开库取体库所藏的五行）；
 *   ② 承载：日主立得住靠的根与印——地支本气或藏干里与日主同五行（丑不作戊己的根）或生日主的字，家里（日、时支）有就只取家里，家里没有才取外面；
 *   ③ 贵点：原局同柱自合化出财官的那一组（nobleCombinesOf），取被合住的那个藏干的五行。
 * - 原局有 = 天干透出 / 地支本气 / 同柱自合化出 / 只在藏干（标「藏」）；天干五合化出的不算，三会、半会不算。
 * - 旺 = 地支本位分量（月 50、时 48、年 1、日 1）按五行累加（本气、藏干都算这个地支的分量），取最大的一到两种；
 *   门槛见 BAZI_MATCH_STRONG_MAX / BAZI_MATCH_STRONG_NEAR_GAP。不用三会、半会，不把合化的分量挪动计入。
 */
import {
  BRANCH_ELEMENT, ELEMENTS, HIDDEN_STEMS, STEM_ELEMENT, generates,
  type Branch, type Element, type Stem,
} from "../../../shared/bazi/constants";
import { BRANCH_POSITION_WEIGHT, TOMB_MAIN_ELEMENT } from "../../../shared/bazi/strength";
import { natalCombinedElements } from "../../../shared/bazi/combineElements";
import { nobleCombinesOf } from "../../../shared/bazi/guardian";
import { gainToolsOf, type GainTool } from "../../../shared/bazi/gainTools";
import type { BaziChart } from "../../../shared/bazi";
import {
  BAZI_MATCH_STRONG_MAX, BAZI_MATCH_STRONG_NEAR_GAP,
  type BaziMatchElementPresence, type BaziMatchLikeReason, type BaziMatchLikes, type BaziMatchPresenceState, type BaziMatchStrong,
} from "../../../shared/baziMatch";

export type NatalPos = "year" | "month" | "day" | "hour";
export const NATAL_ORDER: readonly NatalPos[] = ["year", "month", "day", "hour"];
export const POS_ZH: Record<NatalPos, string> = { year: "年", month: "月", day: "日", hour: "时" };
const HOME: readonly NatalPos[] = ["day", "hour"];
const OUTSIDE: readonly NatalPos[] = ["year", "month"];

/** 排盘结果里本模块用到的部分（测试可直接给四柱） */
export type MatchChartInput = Pick<BaziChart, "pillars" | "dayMaster" | "natal">;

const stemAt = (c: MatchChartInput, p: NatalPos) => c.pillars[p].stem as Stem;
const branchAt = (c: MatchChartInput, p: NatalPos) => c.pillars[p].branch as Branch;

// ─── 原局有 ─────────────────────────────────────────────

const STATE_RANK: Record<BaziMatchPresenceState, number> = { 透: 4, 本: 3, 化: 2, 藏: 1, 无: 0 };

/** 原局里五行各自「有没有、怎么有」 */
export function elementPresence(chart: MatchChartInput): BaziMatchElementPresence[] {
  const where: Record<Element, string[]> = { 木: [], 火: [], 土: [], 金: [], 水: [] };
  const best: Record<Element, BaziMatchPresenceState> = { 木: "无", 火: "无", 土: "无", 金: "无", 水: "无" };
  const mark = (el: Element, st: BaziMatchPresenceState, zh: string) => {
    if (where[el].indexOf(zh) < 0) where[el].push(zh);
    if (STATE_RANK[st] > STATE_RANK[best[el]]) best[el] = st;
  };
  for (const p of NATAL_ORDER) mark(STEM_ELEMENT[stemAt(chart, p)], "透", `${POS_ZH[p]}干${stemAt(chart, p)}`);
  for (const p of NATAL_ORDER) {
    const b = branchAt(chart, p);
    mark(BRANCH_ELEMENT[b], "本", `${POS_ZH[p]}支${b}`);
    HIDDEN_STEMS[b].forEach((h, i) => {
      if (i === 0) return;
      mark(STEM_ELEMENT[h], "藏", `${POS_ZH[p]}支${b}藏${h}`);
    });
  }
  // 只认同柱自合化出的；天干五合化出的不算原局有
  for (const c of natalCombinedElements(chart.natal, { stemCombines: false })) {
    if (c.via !== "selfCombine") continue;
    mark(c.element, "化", c.labelZh);
  }
  return ELEMENTS.map((el) => ({ element: el, state: best[el], whereZh: where[el] }));
}

/** 原局有这一五行（含藏干与同柱自合化出） */
export function presentIn(presence: readonly BaziMatchElementPresence[], el: Element): boolean {
  return presence.some((p) => p.element === el && p.state !== "无");
}

// ─── 喜什么 ①：得财得官的工具字 ──────────────────────────

const AT_RE = /^([年月日时])([干支])([甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥])/;
const ZH_POS: Record<string, NatalPos> = { 年: "year", 月: "month", 日: "day", 时: "hour" };

/** 成立的得财得官途径里「去做」的字及其五行（日主本身不算工具） */
export function gainToolLikes(chart: MatchChartInput, tools: readonly GainTool[] = gainToolsOf(chart)): BaziMatchLikeReason[] {
  const out: BaziMatchLikeReason[] = [];
  for (const t of tools) {
    if (!t.holds) continue;
    const m = AT_RE.exec(t.byZh);
    if (!m) continue;
    const pos = ZH_POS[m[1]!]!;
    const kind = m[2] === "干" ? "stem" : "branch";
    if (kind === "stem" && pos === "day") continue;
    const ch = m[3]!;
    const el: Element | undefined = kind === "stem"
      ? STEM_ELEMENT[ch as Stem]
      : t.way === "开库" ? TOMB_MAIN_ELEMENT[ch as Branch] : BRANCH_ELEMENT[ch as Branch];
    if (!el) continue;
    const positionZh = `${POS_ZH[pos]}${kind === "stem" ? "干" : "支"}`;
    if (out.some((r) => r.element === el && r.positionZh === positionZh && r.gains === t.target)) continue;
    out.push({ element: el, basis: "gainTool", char: ch, positionZh, gains: t.target });
  }
  return out;
}

// ─── 喜什么 ②：承载 ─────────────────────────────────────

/** 地支里能给日主作根或作印的字（本气、藏干都算；丑不作戊己的根） */
export function carrierLikes(chart: MatchChartInput): BaziMatchLikeReason[] {
  const dm = chart.dayMaster.stem as Stem;
  const me = STEM_ELEMENT[dm];
  const scan = (ps: readonly NatalPos[]) => {
    const out: BaziMatchLikeReason[] = [];
    for (const p of ps) {
      const b = branchAt(chart, p);
      HIDDEN_STEMS[b].forEach((h, i) => {
        const el = STEM_ELEMENT[h];
        const root = el === me && !(b === "丑" && (dm === "戊" || dm === "己"));
        const seal = generates(el, me);
        if (!root && !seal) return;
        const positionZh = `${POS_ZH[p]}支${i === 0 ? "本气" : "藏干"}`;
        if (out.some((r) => r.element === el && r.char === b)) return;
        out.push({ element: el, basis: "carrier", char: i === 0 ? b : `${b}中${h}`, positionZh });
      });
    }
    return out;
  };
  const home = scan(HOME);
  return home.length ? home : scan(OUTSIDE);
}

// ─── 喜什么 ③：贵点 ─────────────────────────────────────

/** 同柱自合化出财官的贵点组：取被合住的那个藏干的五行 */
export function nobleLikes(chart: MatchChartInput): BaziMatchLikeReason[] {
  const out: BaziMatchLikeReason[] = [];
  for (const { noble } of nobleCombinesOf(chart)) {
    if (noble.via !== "selfCombine") continue;
    const hidden = noble.stems[1];
    if (!hidden) continue;
    const pos = noble.positions[0] as NatalPos;
    const el = STEM_ELEMENT[hidden];
    out.push({ element: el, basis: "noble", char: `${branchAt(chart, pos)}中${hidden}`, positionZh: `${POS_ZH[pos]}柱自合` });
  }
  return out;
}

/** 「这张盘喜什么」：三处并集，依据逐条带上 */
export function chartLikes(chart: MatchChartInput, tools?: readonly GainTool[]): BaziMatchLikes {
  const reasons = [...gainToolLikes(chart, tools), ...carrierLikes(chart), ...nobleLikes(chart)];
  const elements = ELEMENTS.filter((el) => reasons.some((r) => r.element === el));
  return { elements, reasons };
}

// ─── 旺 ─────────────────────────────────────────────────

/** 五行分量：每个地支按本位分量计给它本气与藏干的五行（同一地支里同五行只计一次） */
export function elementWeights(chart: Pick<MatchChartInput, "pillars">): { total: Record<Element, number>; main: Record<Element, number> } {
  const total: Record<Element, number> = { 木: 0, 火: 0, 土: 0, 金: 0, 水: 0 };
  const main: Record<Element, number> = { 木: 0, 火: 0, 土: 0, 金: 0, 水: 0 };
  for (const p of NATAL_ORDER) {
    const b = chart.pillars[p].branch as Branch;
    const w = BRANCH_POSITION_WEIGHT[p];
    const els = Array.from(new Set(HIDDEN_STEMS[b].map((h) => STEM_ELEMENT[h])));
    for (const el of els) total[el] += w;
    main[BRANCH_ELEMENT[b]] += w;
  }
  return { total, main };
}

/** 旺的五行：与最大分量相差不超过 BAZI_MATCH_STRONG_NEAR_GAP 的为候选（月支 50 与时支 48 都进），候选按本气分量排，最多 BAZI_MATCH_STRONG_MAX 种 */
export function strongElements(chart: Pick<MatchChartInput, "pillars">): BaziMatchStrong {
  const { total, main } = elementWeights(chart);
  const top = Math.max(...ELEMENTS.map((el) => total[el]));
  // 先按总分量取进门槛的候选，再按本气分量排（月支、时支本气优先于只在藏干里的），取前几种
  const elements = ELEMENTS.filter((el) => top > 0 && top - total[el] <= BAZI_MATCH_STRONG_NEAR_GAP)
    .sort((a, b) => main[b] - main[a] || total[b] - total[a] || ELEMENTS.indexOf(a) - ELEMENTS.indexOf(b))
    .slice(0, BAZI_MATCH_STRONG_MAX);
  return { elements, weights: total };
}
