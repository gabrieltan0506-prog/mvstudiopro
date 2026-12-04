/**
 * 合化出的五行（站长 2026-12-04 裁定）：自合、天干五合化出的五行要算进原局。
 *
 * 例：丙戌自合＝丙合戌中辛，化水——字面没有壬癸也不算缺水，水是合化出来的。
 * 只收引擎判为生效的原局自合（主体系九柱）；天干五合按开关 STEM_COMBINE_COUNTS_AS_TRANSFORM（站长裁定为不收）；
 * 计数时与字面的字分开标记（source = "combine"），十神按化出的五行对日主取（阴阳两种都列，供「有财 / 有妻星」这类按组判断用）。
 * 不改原字、不改原字的十神；只补「这一行五行原局有」这一层。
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
  /** 「丙戌自合（丙合戌中辛）化水」「丁壬合化木」 */
  labelZh: string;
}

/**
 * 天干五合（非同柱自合）是否也算合化出原局的五行。站长 2026-12-04 裁定：不算（false）——只认同柱自合算原局；
 * 天干五合化出的五行报告里可以提，但要标「（会受大运流年影响）」，不能写成原局有。
 * 引擎计数（谓词）、报告图表、路线图的合化字样都跟着这一个开关。
 */
export const STEM_COMBINE_COUNTS_AS_TRANSFORM = false;

/** 某五行对日主的十神（阳干、阴干两种） */
export function tenGodsOfElement(dayMaster: Stem, el: Element): [TenGod, TenGod] {
  const i = ELEMENTS.indexOf(el) * 2;
  return [tenGod(dayMaster, STEMS[i]!), tenGod(dayMaster, STEMS[i + 1]!)];
}

/** 原局合化出的五行：生效的自合 + 生效的天干五合 */
export function natalCombinedElements(natal: { relations?: Pick<RelationSet, "stems">; selfCombines?: readonly SelfCombine[] }, opts: { stemCombines?: boolean } = {}): CombinedElement[] {
  const withStem = opts.stemCombines ?? STEM_COMBINE_COUNTS_AS_TRANSFORM;
  const out: CombinedElement[] = [];
  for (const s of natal.selfCombines ?? []) {
    if (!isNatalPosition(s.position)) continue;
    out.push({ source: "combine", via: "selfCombine", element: s.element, positions: [s.position], stems: [s.stem, s.hiddenStem], labelZh: `${s.ganzhi}自合（${s.stem}合${s.branch}中${s.hiddenStem}）化${s.element}` });
  }
  for (const r of withStem ? natal.relations?.stems ?? [] : []) {
    if (r.type !== "stemCombine" || !r.element || r.effective === false) continue;
    if (!r.members.every((m) => isNatalPosition(m.position))) continue;
    const [a, b] = r.members;
    if (!a || !b) continue;
    out.push({ source: "combine", via: "stemCombine", element: r.element, positions: [a.position, b.position], stems: [a.char as Stem, b.char as Stem], labelZh: `${a.char}${b.char}合化${r.element}` });
  }
  return out;
}
