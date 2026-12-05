/**
 * 民间四法（免费档）：属相、日主、夫妻宫、同旬。纯函数，只用通行的干支常识，不调模型。
 *
 * 每一法输出「合 / 平 / 不和」与一句白话理由；四法分开列，不合成总评。
 * basis：common = 通行说法明讲的组合；literal = 通行说法未讲、按字面关系补（注释里逐项标「按字面关系补」）。
 */
import {
  BRANCHES, BRANCH_ELEMENT, STEMS, STEM_ELEMENT, generates,
  type Branch, type Element, type Stem,
} from "../../../shared/bazi/constants";
import type { BaziFolkBasis, BaziFolkItem, BaziFolkMethod, BaziFolkRelation, BaziFolkVerdict } from "../../../shared/baziMatch";
import { BAZI_FOLK_METHOD_LABEL_ZH } from "../../../shared/baziMatch";

type Pair = readonly [string, string];
const has = (pairs: readonly Pair[], a: string, b: string) => pairs.some(([x, y]) => (x === a && y === b) || (x === b && y === a));

/** 地支六合 */
const LIUHE: readonly Pair[] = [["子", "丑"], ["寅", "亥"], ["卯", "戌"], ["辰", "酉"], ["巳", "申"], ["午", "未"]];
/** 属相六合里通行说法明讲的四组；辰酉、巳申按字面关系补 */
const LIUHE_COMMON: readonly Pair[] = [["子", "丑"], ["午", "未"], ["寅", "亥"], ["卯", "戌"]];
/** 地支六冲 */
const CHONG: readonly Pair[] = [["子", "午"], ["丑", "未"], ["寅", "申"], ["卯", "酉"], ["辰", "戌"], ["巳", "亥"]];
/** 地支六穿（害），口诀列全六组 */
const CHUAN: readonly Pair[] = [["子", "未"], ["丑", "午"], ["寅", "巳"], ["卯", "辰"], ["申", "亥"], ["酉", "戌"]];
/** 天干五合 */
const STEM_HE: readonly Pair[] = [["甲", "己"], ["乙", "庚"], ["丙", "辛"], ["丁", "壬"], ["戊", "癸"]];
/** 天干相冲 */
const STEM_CHONG: readonly Pair[] = [["甲", "庚"], ["乙", "辛"], ["丙", "壬"], ["丁", "癸"]];

type ElRel = "比和" | "相生" | "相克";
function elRel(a: Element, b: Element): ElRel {
  if (a === b) return "比和";
  if (generates(a, b) || generates(b, a)) return "相生";
  return "相克";
}

type Verdict = { verdict: BaziFolkVerdict; relation: BaziFolkRelation; basis: BaziFolkBasis };

/** 第一法 · 属相（年支） */
export function judgeYearBranch(y1: Branch, y2: Branch): Verdict {
  // 六合优先（含本气相克的子丑、卯戌、巳申：合优先于克，巳申按字面关系补）
  if (has(LIUHE, y1, y2)) return { verdict: "合", relation: "六合", basis: has(LIUHE_COMMON, y1, y2) ? "common" : "literal" };
  // 六冲的具体组合：按字面关系补
  if (has(CHONG, y1, y2)) return { verdict: "不和", relation: "六冲", basis: "literal" };
  // 六穿优先于本气相生（丑午、寅巳、申亥、酉戌按字面关系补此优先次序）
  if (has(CHUAN, y1, y2)) return { verdict: "不和", relation: "六穿", basis: "common" };
  // 按本气五行论生克：按字面关系补
  const r = elRel(BRANCH_ELEMENT[y1], BRANCH_ELEMENT[y2]);
  if (r === "相生") return { verdict: "合", relation: "相生", basis: "common" };
  // 属相本气相克而非冲穿、比和、同属相：按字面关系补，判「平」
  if (y1 === y2) return { verdict: "平", relation: "同支", basis: "literal" };
  return { verdict: "平", relation: r, basis: "literal" };
}

/** 第二法 · 日主（日干） */
export function judgeDayStem(d1: Stem, d2: Stem): Verdict {
  // 五合优先于克；除戊癸外四组按字面关系补
  if (has(STEM_HE, d1, d2)) return { verdict: "合", relation: "五合", basis: d1 + d2 === "戊癸" || d1 + d2 === "癸戊" ? "common" : "literal" };
  // 甲庚通行；乙辛、丙壬、丁癸按字面关系补
  if (has(STEM_CHONG, d1, d2)) return { verdict: "不和", relation: "相冲", basis: d1 + d2 === "甲庚" || d1 + d2 === "庚甲" ? "common" : "literal" };
  const r = elRel(STEM_ELEMENT[d1], STEM_ELEMENT[d2]);
  if (r === "相生") return { verdict: "合", relation: "相生", basis: "common" };
  if (r === "相克") return { verdict: "不和", relation: "相克", basis: "common" };
  // 比和、同干：按字面关系补，判「平」
  return { verdict: "平", relation: d1 === d2 ? "同干" : "比和", basis: "literal" };
}

/** 第三法 · 夫妻宫（日支） */
export function judgeDayBranch(z1: Branch, z2: Branch): Verdict {
  // 六合、六冲、六穿的具体组合借属相一法所列：按字面关系补
  if (has(LIUHE, z1, z2)) return { verdict: "合", relation: "六合", basis: "literal" };
  if (has(CHONG, z1, z2)) return { verdict: "不和", relation: "六冲", basis: "literal" };
  if (has(CHUAN, z1, z2)) return { verdict: "不和", relation: "六穿", basis: "literal" };
  // 本气生克（按本气论属按字面关系补；暗合、半合、刑不单列，落到生克）
  const r = elRel(BRANCH_ELEMENT[z1], BRANCH_ELEMENT[z2]);
  if (r === "相生") return { verdict: "合", relation: "相生", basis: "common" };
  if (r === "相克") return { verdict: "不和", relation: "相克", basis: "common" };
  // 比和、同支：按字面关系补，判「平」
  return { verdict: "平", relation: z1 === z2 ? "同支" : "比和", basis: "literal" };
}

/** 旬序：(支序 − 干序) mod 12；0 = 甲子旬，10 = 甲戌旬，8 = 甲申旬，6 = 甲午旬，4 = 甲辰旬，2 = 甲寅旬 */
export function xunOf(stem: Stem, branch: Branch): number {
  return (((BRANCHES.indexOf(branch) - STEMS.indexOf(stem)) % 12) + 12) % 12;
}

const XUN_NAME: Record<number, string> = { 0: "甲子", 10: "甲戌", 8: "甲申", 6: "甲午", 4: "甲辰", 2: "甲寅" };

/** 第四法 · 同旬（只看日柱） */
export function judgeSameXun(p1: { stem: Stem; branch: Branch }, p2: { stem: Stem; branch: Branch }): Verdict {
  if (xunOf(p1.stem, p1.branch) === xunOf(p2.stem, p2.branch)) return { verdict: "合", relation: "同旬", basis: "common" };
  // 不同旬：按字面关系补，判「平」
  return { verdict: "平", relation: "不同旬", basis: "literal" };
}

const REL_PLAIN_ZH: Record<BaziFolkRelation, string> = {
  六合: "相合", 五合: "相合", 相生: "五行相生", 六冲: "相冲", 相冲: "相冲", 六穿: "相穿", 相克: "五行相克",
  比和: "五行相同", 同支: "相同", 同干: "相同", 同旬: "在同一旬里", 不同旬: "不在同一旬",
};
const VERDICT_TAIL_ZH: Record<BaziFolkVerdict, string> = { 合: "按民间说法算合", 平: "按民间说法没有明显生克", 不和: "按民间说法算不和" };

function reasonZh(method: BaziFolkMethod, a: string, b: string, v: Verdict): string {
  const what = { yearBranch: "属相", dayStem: "日主", dayBranch: "夫妻宫", sameXun: "日柱" }[method];
  if (method === "sameXun") {
    const xa = XUN_NAME[xunOf(a[0] as Stem, a[1] as Branch)];
    const xb = XUN_NAME[xunOf(b[0] as Stem, b[1] as Branch)];
    return v.relation === "同旬"
      ? `两人日柱${a}、${b}同在${xa}旬，${VERDICT_TAIL_ZH[v.verdict]}`
      : `两人日柱${a}在${xa}旬、${b}在${xb}旬，不在同一旬，${VERDICT_TAIL_ZH[v.verdict]}`;
  }
  const show = method === "yearBranch" ? `${a}${ZODIAC_ZH[a as Branch]}、${b}${ZODIAC_ZH[b as Branch]}` : `${a}、${b}`;
  // 属相本气相克而判「平」的：不说相克，只说不冲不穿
  const rel = v.verdict === "平" && v.relation === "相克" ? "不冲不穿" : REL_PLAIN_ZH[v.relation];
  return `两人${what}${show}${rel}，${VERDICT_TAIL_ZH[v.verdict]}`;
}

const ZODIAC_ZH: Record<Branch, string> = {
  子: "（鼠）", 丑: "（牛）", 寅: "（虎）", 卯: "（兔）", 辰: "（龙）", 巳: "（蛇）", 午: "（马）", 未: "（羊）", 申: "（猴）", 酉: "（鸡）", 戌: "（狗）", 亥: "（猪）",
};

export type FolkPillars = { year: { stem: Stem; branch: Branch }; day: { stem: Stem; branch: Branch } };

/** 四法逐项结果（顺序同 BAZI_FOLK_METHODS） */
export function folkMatch(a: FolkPillars, b: FolkPillars): BaziFolkItem[] {
  const item = (method: BaziFolkMethod, aZh: string, bZh: string, v: Verdict): BaziFolkItem => ({
    method, labelZh: BAZI_FOLK_METHOD_LABEL_ZH[method], ...v, aZh, bZh, reasonZh: reasonZh(method, aZh, bZh, v),
  });
  return [
    item("yearBranch", a.year.branch, b.year.branch, judgeYearBranch(a.year.branch, b.year.branch)),
    item("dayStem", a.day.stem, b.day.stem, judgeDayStem(a.day.stem, b.day.stem)),
    item("dayBranch", a.day.branch, b.day.branch, judgeDayBranch(a.day.branch, b.day.branch)),
    item("sameXun", a.day.stem + a.day.branch, b.day.stem + b.day.branch, judgeSameXun(a.day, b.day)),
  ];
}
