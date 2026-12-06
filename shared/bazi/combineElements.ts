/**
 * 合不论化（1.11.0 起）：自合、天干五合都不产出化神五行。
 *
 * - 相合只当情意（见 combineReading.ts 的「X 合 Y，合则有情」），不化出别的五行；
 * - 字面没有的五行，不因为盘里有自合或天干五合就算「原局有」：不进五行计数、不进力量、不当源头、不当贵点的依据；
 * - 自合只论天干得到、合住坐下的那个字（得财得官的途径见 gainTools.ts，与化无关）。
 *
 * 本文件保留旧接口（natalCombinedElements 等）供调用方平滑过渡：两个开关都为 false，函数恒返回空数组。
 * 关系表里五合的 element 字段（五合的名义五行）仍在，只作内部标注，不下发成文、不进报告。
 */
import { ELEMENTS, STEMS, tenGod, type Element, type Stem, type TenGod } from "./constants";
import { isNatalPosition, type Position, type RelationSet } from "./relations";
import type { SelfCombine } from "./extras";

export interface CombinedElement {
  source: "combine";
  via: "selfCombine" | "stemCombine";
  element: Element;
  /** 参与相合的原局位置（自合为同一柱） */
  positions: Position[];
  /** 相合的两个天干（自合：柱干 + 支中藏干） */
  stems: [Stem, Stem];
  labelZh: string;
}

/** 同柱自合是否算化出原局的五行：不算（1.11.0 起，合不论化）。 */
export const SELF_COMBINE_COUNTS_AS_TRANSFORM = false;

/** 天干五合（非同柱）是否算化出原局的五行：不算。 */
export const STEM_COMBINE_COUNTS_AS_TRANSFORM = false;

/** 某五行对日主的十神（阳干、阴干两种） */
export function tenGodsOfElement(dayMaster: Stem, el: Element): [TenGod, TenGod] {
  const i = ELEMENTS.indexOf(el) * 2;
  return [tenGod(dayMaster, STEMS[i]!), tenGod(dayMaster, STEMS[i + 1]!)];
}

/**
 * 原局由相合「化出」的五行。合不论化：两个开关都为 false，恒返回空数组——
 * 规则谓词、贵点 / 护神、合婚的「原局有」都不再把相合算成另一种五行。
 */
export function natalCombinedElements(natal: { relations?: Pick<RelationSet, "stems">; selfCombines?: readonly SelfCombine[] }): CombinedElement[] {
  const out: CombinedElement[] = [];
  for (const s of SELF_COMBINE_COUNTS_AS_TRANSFORM ? natal.selfCombines ?? [] : []) {
    if (!isNatalPosition(s.position)) continue;
    out.push({ source: "combine", via: "selfCombine", element: s.element, positions: [s.position], stems: [s.stem, s.hiddenStem], labelZh: `${s.ganzhi}自合（${s.stem}合${s.branch}中${s.hiddenStem}）` });
  }
  for (const r of STEM_COMBINE_COUNTS_AS_TRANSFORM ? natal.relations?.stems ?? [] : []) {
    if (r.type !== "stemCombine" || !r.element || r.effective === false) continue;
    if (!r.members.every((m) => isNatalPosition(m.position))) continue;
    const [a, b] = r.members;
    if (!a || !b) continue;
    out.push({ source: "combine", via: "stemCombine", element: r.element, positions: [a.position, b.position], stems: [a.char as Stem, b.char as Stem], labelZh: `${a.char}${b.char}合` });
  }
  return out;
}
