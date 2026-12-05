/**
 * 合婚深度档成文：撰稿指令与输入。
 *
 * 指令里只写结构与规矩；说明性文字（十神性格、气场提示、十神对照、婚期提示）一律来自私有资料档，
 * 随 facts 一起放进输入，不写进仓库。
 * 章节顺序（站长 2026-12-06）：两张盘并列（代码排）→ 气场合不合（用神合婚 / 互补合婚 / 硬配）→ 十神看三观与个性
 * → 婚期是否同步（未婚）/ 要留心的年份（已婚）→ 要磨合的地方与怎么调 → 民间说法一小栏（代码排，仅供参考，不计入结论）。
 */
import {
  BAZI_MATCH_GRADE_LABEL_ZH,
  BAZI_MATCH_RELATIONSHIP_LABEL_ZH,
  type BaziDeepMatchFacts,
  type BaziMatchAuraRule,
  type BaziMatchChartFacts,
  type BaziMatchRulesData,
  type BaziMatchSide,
  type BaziMatchTenGodPairKey,
} from "../../../shared/baziMatch";
import type { TenGod } from "../../../shared/bazi/constants";

export const BAZI_MATCH_AURA_TITLE_ZH: Record<BaziMatchAuraRule, string> = {
  useGod: "用神合婚",
  complement: "互补合婚",
  hardMatch: "硬配",
};
export const BAZI_MATCH_SECTION_TITLE_ZH = {
  charts: "两张盘",
  aura: "气场合不合",
  tenGods: "三观与个性",
  timingDating: "婚期是否同步",
  timingMarried: "要留心的年份",
  adjust: "要磨合的地方与怎么调",
  folk: "民间说法",
} as const;

const SIDE_LABEL: Record<BaziMatchSide, string> = { a: "甲方", b: "乙方" };

export function sideNameZh(facts: BaziDeepMatchFacts, side: BaziMatchSide): string {
  const p = facts.charts[side].pillars;
  return p.name?.trim() || `${SIDE_LABEL[side]}（${p.gender === "male" ? "男" : "女"}）`;
}

const BAZI_MATCH_DIRECTIONAL_LINE_RE = /三会|半会|三會|半會/;

/** 十神四栏：只带有字的栏（资料档留空或缺省的栏不进输入，成文时跳过） */
function tenGodTexts(rules: BaziMatchRulesData, tg: TenGod): Partial<Record<"personality" | "spending" | "expression" | "love", string>> {
  const row = rules.tenGods[tg];
  if (!row) return {};
  return Object.fromEntries(Object.entries(row).filter(([, v]) => typeof v === "string" && v.trim())) as Partial<Record<"personality" | "spending" | "expression" | "love", string>>;
}

function chartPayload(c: BaziMatchChartFacts, rules: BaziMatchRulesData) {
  return {
    pillars: c.pillars,
    // 地支方位合局不进成文输入（报告里一律不写）
    relationsZh: c.structure.relationsZh.filter((line) => !BAZI_MATCH_DIRECTIONAL_LINE_RE.test(line)),
    spousePalace: c.structure.spousePalace,
    spouseStars: c.structure.spouseStars,
    likes: c.likes,
    strong: { elements: c.strong.elements },
    tenGods: {
      dayBranch: c.tenGods.dayBranch,
      revealed: c.tenGods.revealed,
      heaviest: c.tenGods.heaviest,
      // 十神四栏说明（私有资料档）；空栏 = 资料未讲，不写
      texts: c.tenGods.list.map((tg) => ({ tenGod: tg, ...tenGodTexts(rules, tg) })),
    },
    spouseClash: c.spouseClash,
  };
}

function pairTexts(keys: BaziMatchTenGodPairKey[], table: Record<string, string>) {
  return keys.map((key) => ({ key, textZh: table[key] ?? "" })).filter((x) => x.textZh.trim());
}

export type BaziMatchWritePayload = ReturnType<typeof buildBaziMatchPayload>;

export function buildBaziMatchPayload(facts: BaziDeepMatchFacts, rules: BaziMatchRulesData) {
  const timingHints = facts.timing.mode === "dating"
    ? { syncedZh: rules.timing.synced, oneSidedZh: rules.timing.oneSided, ...(rules.timing.noneInHorizon ? { noneInHorizonZh: rules.timing.noneInHorizon } : {}) }
    : { marriedWatchZh: rules.timing.marriedWatch };
  return {
    relationship: facts.relationship,
    relationshipLabelZh: BAZI_MATCH_RELATIONSHIP_LABEL_ZH[facts.relationship],
    startYear: facts.startYear,
    names: { a: sideNameZh(facts, "a"), b: sideNameZh(facts, "b") },
    charts: { a: chartPayload(facts.charts.a, rules), b: chartPayload(facts.charts.b, rules) },
    aura: facts.aura.map((item) => ({
      rule: item.rule,
      titleZh: BAZI_MATCH_AURA_TITLE_ZH[item.rule],
      // null = 不评等级（硬配两边都不带克配偶结构）
      gradeZh: item.grade == null ? null : BAZI_MATCH_GRADE_LABEL_ZH[item.grade],
      holds: item.holds,
      ...(item.sharedElements ? { sharedElements: item.sharedElements } : {}),
      ...(item.aStrongFeedsB ? { aStrongFeedsB: item.aStrongFeedsB } : {}),
      ...(item.bStrongFeedsA ? { bStrongFeedsA: item.bStrongFeedsA } : {}),
      hintZh: rules.aura[item.hintKey] ?? "",
    })),
    contrast: {
      complement: pairTexts(facts.contrast.complementKeys, rules.contrast.complement),
      clash: pairTexts(facts.contrast.clashKeys, rules.contrast.clash),
    },
    timing: { ...facts.timing, hints: timingHints },
  };
}

/** 合婚撰稿指令（只写结构与规矩） */
export function buildBaziMatchInstructions(relationship: BaziDeepMatchFacts["relationship"]): string {
  const married = relationship === "married";
  return `你要把一份合婚分析的结论写成给用户看的报告正文。输入是服务端已经算好的结构化结论（两张盘的要点、气场三条的判定与提示语、十神说明、十神对照、婚期数据）。
【只能依据输入】
A. 只依据输入里的字段和文字成文：不得自行推算命盘，不得新增输入里没有的干支关系（合、冲、穿、刑、害）、年份或断语；输入里的提示语可以改写成口语，但不改原意。
B. 气场三条（aura）各写一段，按输入顺序：每段先照该条的 gradeZh 说结论，再用一两句白话讲清缘由（用 sharedElements / aStrongFeedsB / bStrongFeedsA / hintZh）。gradeZh 是什么就写什么，不得改；gradeZh 为 null 的那一条不评等级，不写任何等级词，只说两人都没有克对方的结构、平常怎么相处。
C. 等级词只有「上等婚」和「需要努力经营」两个，只能按每条的 gradeZh 用；不得出现「中等婚」「过不长」「下等」以及别的等级说法。硬配有等级时归「需要努力经营」，另加一句说明两人怎么相处。
D. 三观与个性（tenGods）：依据两张盘 tenGods.texts 里的说明，以及 contrast.complement（互补的点）、contrast.clash（会起摩擦的点），分别写性格、花钱、表达方式，再写两人互补的地方和容易起摩擦的地方。资料里没讲的栏目就不写，不补编。只写「哪里一致、哪里会起摩擦、怎么相处」，不定等级。
E. ${married
    ? "婚期一节写成「要留心的年份」：只写 timing.watchYears 里的年份，每个年份说清要留心什么、两人怎么调（依据 hints.marriedWatchZh）。只写怎么调、注意哪几年；不得出现「离」字，不写分手、分开、散伙一类的结论。"
    : "婚期一节写「婚期是否同步」：依据 timing.synced（两边同步的年份）、timing.aOnly / timing.bOnly（只有一方到的年份）与 hints 写；只写这些年份，没有就照 hints.noneInHorizonZh 如实说。"}
F. 要磨合的地方与怎么调：写 2 到 6 条，每条一两句，落到日常相处的做法上（怎么说话、怎么管钱、哪几年多体谅），只依据前面几节已经写到的内容。
【用词硬规矩】
G. 不得出现：「较」「必」「一定」「背书」；外遇、第三者、出轨、暧昧、婚外情、外面有人这类字眼；「桃花」两个字不用，${married ? "要说这方面一律写「人缘佳」" : "要说这方面一律写「异性缘好」"}。
H. 地支方位合局一类的说法一律不写；也不得把任何组合写成增力、成势、更旺。
I. 不讲身强身弱、喜神忌神、调候、某某格；「喜」只按输入 likes 的依据说（做事的工具字、承载、贵点）。
J. 全文简体中文，口语、短句、平实，不吓人；不出现任何技术名词、模型名、公司名，不出现课次、老师、课程这类字样；不用感叹号、不用反问开头、不用「首先 / 其次 / 综上所述」这类套话。
K. 称呼两人用 names.a、names.b。
【输出】只输出一个 JSON 对象，不要解释，不要 Markdown：
{
  "aura": [{"rule": "useGod" | "complement" | "hardMatch", "textZh": string}],   // 与输入 aura 一一对应、顺序相同
  "tenGods": {"personalityZh": string, "spendingZh": string, "expressionZh": string, "complementZh": string, "frictionZh": string},
  "timingZh": string,
  "adjust": [string]
}
资料没讲、写不出的 tenGods 栏目给空字符串。`;
}

export { withRepairNote } from "../baziDiagnosis/prompts";
