/**
 * 合婚深度档成文：撰稿指令与输入。
 *
 * 指令里只写结构与规矩；说明性文字（十神性格、气场提示、十神对照、婚期提示）一律来自私有资料档，
 * 随 facts 一起放进输入，不写进仓库。
 * 版式（站长 2026-12-10）：全篇只出一个结论；结论 → 合适的点 → 互补的点 → 要注意的（每条附怎么做）→ 什么时候定下来。
 * 正文不得出现方法名称（BAZI_MATCH_METHOD_NAMES），也不逐条评等级；等级词只在结论里出现一次，照 overallGradeZh 写。
 * 引擎判定不变：气场三条各自的等级照旧算，总等级由 baziMatchOverallGrade 从三条里取（任一条不到上等 → 需要努力经营）。
 */
import {
  BAZI_MATCH_GRADE_LABEL_ZH,
  BAZI_MATCH_RELATIONSHIP_LABEL_ZH,
  BAZI_MATCH_SHARED_EFFORT_ZH,
  baziMatchOverallGrade,
  type BaziDeepMatchFacts,
  type BaziMatchAuraItem,
  type BaziMatchAuraRule,
  type BaziMatchChartFacts,
  type BaziMatchRulesData,
  type BaziMatchSide,
  type BaziMatchTenGodPairKey,
} from "../../../shared/baziMatch";
import type { TenGod } from "../../../shared/bazi/constants";

/**
 * 方法名称：用户看得到的文字（正文、章节标题、图表标签、成文输出）一律不出现。
 * 内部字段名（useGod / complement / hardMatch）可保留。
 */
export const BAZI_MATCH_METHOD_NAMES = ["用神合婚", "互补合婚", "用神", "三观", "硬配", "婚期同步", "婚期是否同步", "民间四法", "民间说法", "民间"] as const;
/** 原「硬配」一路的说法，用户看得到的文字里不出现 */
export const BAZI_MATCH_HARSH_PHRASES = ["克配偶", "克对方", "克夫", "克妻", "压住另一半", "压住对方"] as const;

/** 气场三条在成文输入里的白话说明（替代方法名称；只给撰稿看，告诉它这一条写进哪一节） */
export const BAZI_MATCH_AURA_ASPECT_ZH: Record<BaziMatchAuraRule, string> = {
  useGod: "两人需要的是不是同一样东西（写进「合适的点」）",
  complement: "一方身上旺的，是不是正好是另一方需要的（写进「互补的点」）",
  hardMatch: `${BAZI_MATCH_SHARED_EFFORT_ZH}（写进「要注意的」）`,
};

/** 某一条在输入里的状态：fits = 对得上；needsWork = 对不上、要用心；none = 这一条两人都没有要留心的 */
export type BaziMatchAuraStatus = "fits" | "needsWork" | "none";
export function baziMatchAuraStatus(item: Pick<BaziMatchAuraItem, "grade">): BaziMatchAuraStatus {
  if (item.grade == null) return "none";
  return item.grade === "top" ? "fits" : "needsWork";
}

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
    // 全篇唯一的等级：只在结论里写一次
    overallGradeZh: BAZI_MATCH_GRADE_LABEL_ZH[baziMatchOverallGrade(facts.aura)],
    aura: facts.aura.map((item) => ({
      rule: item.rule,
      aspectZh: BAZI_MATCH_AURA_ASPECT_ZH[item.rule],
      // 不给逐条等级，只给对不对得上
      status: baziMatchAuraStatus(item),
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
  const methodNames = [...BAZI_MATCH_METHOD_NAMES, ...BAZI_MATCH_HARSH_PHRASES].map((w) => `「${w}」`).join("");
  return `你要把一份两个人合不合的分析写成给用户看的报告正文。输入是服务端已经算好的结构化结论（两张盘的要点、三个方面对不对得上与提示语、十神说明、十神对照、${married ? "要留心的年份" : "两边适合定下来的年份"}）。
【全篇只有一个结论】
A. 全篇只出一个结论，就是输入的 overallGradeZh。结论（conclusionZh）开头一两句先说两人合不合得来、底子怎样，再点出要两人一起用心的地方集中在哪，然后用「所以这一段的结论是……」这样一句把 overallGradeZh 原样写进去（全文只写这一次），最后一句说${married ? "哪几年要多留心" : "适合定下来的年份，以及之前几年怎么看待"}。整段四到七句。
B. 等级词只有「上等婚」和「需要努力经营」两个，全文只在 conclusionZh 里照 overallGradeZh 写一次；其他各节一个等级词都不写，也不要给某一条、某一方面单独评高低、打分。不得出现「中等婚」「过不长」「下等」以及别的等级说法。
C. 输入 aura 是三个方面（aspectZh 说明它讲什么、写进哪一节）：status=fits 表示对得上，status=needsWork 表示对不上、要用心，status=none 表示这一方面两人都没有要留心的。用 sharedElements / aStrongFeedsB / bStrongFeedsA / hintZh 讲清缘由。
【章节与写法】
D. 合适的点（fits）：一到四条。写两人为什么在一起舒服、哪里是同一路人；依据 aura 里 useGod 那一条与两张盘 tenGods.texts 里两人一致的地方。那一条 status=needsWork 时不硬凑，只写真有的相同处。
E. 互补的点（complements）：零到四条。写「你身上旺的正是我需要的」、性子上谁补谁；依据 aura 里 complement 那一条与 contrast.complement。没有就给空数组。
F. 要注意的（cautions）：一到六条。每条 headZh 是一个短标题（如「钱：一个谨慎，一个大方」），textZh 讲为什么，doZh 写「怎么做」，落到日常做法（怎么说话、怎么管钱、哪几年多体谅）。依据 contrast.clash、两张盘 tenGods.texts 里不一样的地方、status=needsWork 的方面；aura 里 hardMatch 那一条 status=needsWork 时，写成「${BAZI_MATCH_SHARED_EFFORT_ZH}」，只讲两人怎么一起经营，不说谁克谁、谁压谁。
G. ${married
    ? "最后一节写「哪几年要多留心」（timingZh）：只写 timing.watchYears 里的年份，每个年份说清要留心什么、两人怎么调（依据 hints.marriedWatchZh）。只写怎么调、注意哪几年；不得出现「离」字，不写分手、分开、散伙一类的结论。"
    : "最后一节写「什么时候定下来」（timingZh）：依据 timing.synced（两边都到位的年份）、timing.aOnly / timing.bOnly（只有一方到的年份）与 hints 写；先说最适合定下来的年份，再说只有一方到的年份怎么看，之前几年当磨合期；只写这些年份，没有就照 hints.noneInHorizonZh 如实说。"}
H. 各节的意思不要来回重复；同一件事放在最合适的一节说一次。
【不得出现的字眼】
I. 不得出现这些名称或说法：${methodNames}。不要用分析方法的名字做标题或开头，直接说两人的事。
J. 不得出现：「较」「必」「一定」「背书」「不算」；外遇、第三者、出轨、暧昧、婚外情、外面有人这类字眼；「桃花」两个字不用，${married ? "要说这方面一律写「人缘佳」" : "要说这方面一律写「异性缘好」"}。
K. 地支方位合局一类的说法一律不写；也不得把任何组合写成增力、成势、更旺。不讲身强身弱、喜神忌神、调候、某某格；「需要什么」只按输入 likes 的依据说（做事的工具字、承载、贵点），说成「来了会好的」「两人都需要的」这类白话。贵点照 likes 里的说明写成「决定能走多高的那个关键」并按五行说（如「只有申一个金」），不写「孤字」，不写独阴、独阳、孤阴、孤阳、全阴、全阳、纯阴、纯阳、「唯一的阴 / 阳」。
L. 全文简体中文，像当面讲给两个人听：口语、短句、平实、通顺，不吓人，不照搬输入的格式和字段顺序；专门的命理字眼能不用就不用，要用时顺手解释一句。不出现任何技术名词、模型名、公司名，不出现课次、老师、课程这类字样；不用感叹号、不用反问开头、不用「首先 / 其次 / 综上所述」这类套话。
M. 称呼两人用 names.a、names.b。
【只能依据输入】
N. 只依据输入里的字段和文字成文：不得自行推算命盘，不得新增输入里没有的干支关系（合、冲、穿、刑、害）、年份或断语；输入里的提示语可以改写成口语，但不改原意。
【输出】只输出一个 JSON 对象，不要解释，不要 Markdown：
{
  "conclusionZh": string,
  "fits": [{"headZh": string, "textZh": string}],
  "complements": [{"headZh": string, "textZh": string}],
  "cautions": [{"headZh": string, "textZh": string, "doZh": string}],
  "timingZh": string
}
headZh 每条十五个字以内。`;
}

export { withRepairNote } from "../baziDiagnosis/prompts";
