/**
 * 合婚 · 共用契约（前台、服务端、计算层三方共用）。
 *
 * 两档：
 * - 免费档：只看民间四法（属相、日主、夫妻宫、同旬），纯函数、不调模型、不扣积分；登录后才能用，每人限 BAZI_MATCH_FREE_QUOTA 次（次数记在服务端）。
 * - 深度档：BAZI_MATCH_DEEP_CREDITS 积分。计算层只产出 facts（BaziDeepMatchFacts，全是结构化数据与文字鍵）；
 *   成文（把 facts 写成报告文字）由服务端另做。深度档的说明性文字不在仓库，运行时从私有存储的资料档载入
 *   （BaziMatchRulesData，对象名缺省 BAZI_MATCH_RULES_OBJECT_DEFAULT）；载入不到 → 深度档不可用、不扣费。
 *
 * 盲派口径：不做身强身弱、不取用神喜忌、不做调候。「喜什么」只取自做功（得财得官的工具字、承载、贵点所在五行）。
 * 三会、半会不增力：任何「旺」「成势」判断都不用三会、半会。
 */
import { z } from "zod";
import type { Branch, Element, Stem, TenGod } from "./bazi/constants";
import { baziBirthplaceSchema, type BaziNatalStructure } from "./baziDiagnosis";

// ───────────────────────── 价格与次数 ─────────────────────────

/** 深度档价格（积分）。站长 2026-12-06 定。前台展示与服务端扣费都读这里。 */
export const BAZI_MATCH_DEEP_CREDITS = 2000;
/** 免费档每个用户的总次数（登录后才能用；次数记在服务端） */
export const BAZI_MATCH_FREE_QUOTA = 3;
/** 扣费 action 名与 chargeKey 前缀（服务端用；chargeKey = `${BAZI_MATCH_CHARGE_KEY_PREFIX}/${userId}/${requestId}`） */
export const BAZI_MATCH_CHARGE_ACTION = "baziMatchDeep";
export const BAZI_MATCH_CHARGE_KEY_PREFIX = "baziMatchDeep";
/** 私有资料档在默认桶里的对象名（env BAZI_MATCH_RULES_OBJECT 可覆盖） */
export const BAZI_MATCH_RULES_OBJECT_DEFAULT = "bazi-rules/current/match.json";
/** 婚期同步只看未来多少年 */
export const BAZI_MATCH_TIMING_HORIZON_YEARS = 10;
/** 两边应期相差不超过几年算同步（同年或差一年） */
export const BAZI_MATCH_TIMING_SYNC_GAP_YEARS = 1;
/** 婚期只从这个周岁起取（周岁近似 = 年份 − 出生公历年） */
export const BAZI_MATCH_MARRIAGE_MIN_AGE = 22;
/**
 * 「旺」的门槛（工程常数，待站长确认）：每样五行按它落在哪些地支（本气或藏干）累加地支本位分量
 * （月 50、时 48、年 1、日 1，见 BRANCH_POSITION_WEIGHT）；与最大分量相差不超过 BAZI_MATCH_STRONG_NEAR_GAP 的为候选
 * （月支 50 与时支 48 都进），候选按本气分量排，取前 BAZI_MATCH_STRONG_MAX 种。
 * 不用三会、半会，也不把合化的分量挪动计入。
 */
export const BAZI_MATCH_STRONG_MAX = 2;
export const BAZI_MATCH_STRONG_NEAR_GAP = 2;

// ───────────────────────── 输入 ─────────────────────────

/** 一个人的出生信息（比照八字诊断输入） */
export const baziMatchPersonSchema = z.object({
  gender: z.enum(["male", "female"]),
  /** 公历出生时间（出生地钟表时间） */
  birth: z.object({
    year: z.number().int().min(1900).max(2100),
    month: z.number().int().min(1).max(12),
    day: z.number().int().min(1).max(31),
    hour: z.number().int().min(0).max(23),
    minute: z.number().int().min(0).max(59),
  }),
  /** 出生在中国大陆（默认是）：1986–1991 夏令时自动换算只对大陆出生生效 */
  bornInMainlandChina: z.boolean().default(true),
  /** 出生地（选填）：填了才用真太阳时 */
  birthplace: baziBirthplaceSchema.optional(),
  /** 称呼（选填，报告里用） */
  name: z.string().trim().max(20).optional(),
});
export type BaziMatchPerson = z.infer<typeof baziMatchPersonSchema>;
export type BaziMatchPersonInput = z.input<typeof baziMatchPersonSchema>;

/** 免费档输入 */
export const baziMatchFreeInputSchema = z.object({
  /** 幂等键：同一 requestId 只记一次免费次数 */
  requestId: z.string().uuid(),
  a: baziMatchPersonSchema,
  b: baziMatchPersonSchema,
});
export type BaziMatchFreeInput = z.infer<typeof baziMatchFreeInputSchema>;

/** 双方关系状态 */
export const BAZI_MATCH_RELATIONSHIPS = ["dating", "married"] as const;
export type BaziMatchRelationship = (typeof BAZI_MATCH_RELATIONSHIPS)[number];
export const BAZI_MATCH_RELATIONSHIP_LABEL_ZH: Record<BaziMatchRelationship, string> = { dating: "未婚在谈", married: "已婚" };

/** 深度档输入 */
export const baziMatchDeepInputSchema = z.object({
  /** 幂等键：同一 requestId 只扣一次、只生成一次 */
  requestId: z.string().uuid(),
  a: baziMatchPersonSchema,
  b: baziMatchPersonSchema,
  relationship: z.enum(BAZI_MATCH_RELATIONSHIPS),
  /** 起算公历年；缺省为下单当时的北京年份。应期只看 [startYear, startYear + 9]。 */
  startYear: z.number().int().min(1900).max(2200).optional(),
});
export type BaziMatchDeepInput = z.infer<typeof baziMatchDeepInputSchema>;

// ───────────────────────── 共用小类型 ─────────────────────────

export type BaziMatchSide = "a" | "b";
/** 一张盘四柱的简表（展示用） */
export interface BaziMatchPillarsBrief {
  year: string;
  month: string;
  day: string;
  hour: string;
  dayMaster: Stem;
  gender: "male" | "female";
  name?: string;
}

// ───────────────────────── 免费档：民间四法 ─────────────────────────

export const BAZI_FOLK_METHODS = ["yearBranch", "dayStem", "dayBranch", "sameXun"] as const;
export type BaziFolkMethod = (typeof BAZI_FOLK_METHODS)[number];
export const BAZI_FOLK_METHOD_LABEL_ZH: Record<BaziFolkMethod, string> = {
  yearBranch: "属相",
  dayStem: "日主",
  dayBranch: "夫妻宫",
  sameXun: "同旬",
};
export type BaziFolkVerdict = "合" | "平" | "不和";
export type BaziFolkRelation = "六合" | "六冲" | "六穿" | "五合" | "相冲" | "相生" | "相克" | "比和" | "同支" | "同干" | "同旬" | "不同旬";
/** common = 通行说法明讲的组合；literal = 通行说法未讲、按字面关系补（仅内部标注，前台不显示） */
export type BaziFolkBasis = "common" | "literal";

export interface BaziFolkItem {
  method: BaziFolkMethod;
  labelZh: string;
  verdict: BaziFolkVerdict;
  relation: BaziFolkRelation;
  basis: BaziFolkBasis;
  /** 参与比较的两边字，如 a="子" b="丑"；同旬为日柱，如 "戊寅" */
  aZh: string;
  bZh: string;
  /** 一句白话理由（简体，固定模板生成） */
  reasonZh: string;
}

/** 固定声明键与文字（前台照用；免费档必须带） */
export const BAZI_MATCH_TEXT_ZH = {
  freeDisclaimer: "这一档只看表面，不分析三观、个性和两人的缘分",
  folkAppendixNote: "仅供参考，不计入结论",
  folkAppendixTitle: "民间四法",
  deepUnavailable: "合婚深度分析暂时不可用，请稍后再试，本次不扣积分",
  freeQuotaExhausted: "免费次数已用完",
  loginRequired: "登录后才能使用免费合婚",
} as const;
export type BaziMatchTextKey = keyof typeof BAZI_MATCH_TEXT_ZH;

export interface BaziFreeMatchResult {
  kind: "free";
  charts: Record<BaziMatchSide, BaziMatchPillarsBrief>;
  /** 固定四项、顺序同 BAZI_FOLK_METHODS；不合成总评 */
  items: BaziFolkItem[];
  disclaimerKey: "freeDisclaimer";
  disclaimerZh: string;
}

// ───────────────────────── 深度档：facts ─────────────────────────

/** 等级只有两个词：上等婚、需要努力经营（不得出现别的等级词） */
export const BAZI_MATCH_GRADES = ["top", "effort"] as const;
export type BaziMatchGrade = (typeof BAZI_MATCH_GRADES)[number];
export const BAZI_MATCH_GRADE_LABEL_ZH: Record<BaziMatchGrade, string> = { top: "上等婚", effort: "需要努力经营" };

/**
 * 「原局有」的状态：透 = 天干透出；本 = 地支本气；藏 = 只在藏干（中气、余气）；无 = 原局没有。
 * 「化」只为读取旧存档保留，引擎 1.11.0 起不再产生（合不论化：自合、天干五合都不把字面没有的五行算成原局有）；三会、半会不算。
 */
export type BaziMatchPresenceState = "透" | "本" | "藏" | "化" | "无";
export interface BaziMatchElementPresence {
  element: Element;
  state: BaziMatchPresenceState;
  /** 出现的位置，如 ["月干", "日支本气", "时支藏干"] */
  whereZh: string[];
}

/** 「喜什么」的依据鍵 */
export type BaziMatchLikeBasis = "gainTool" | "carrier" | "noble";
export interface BaziMatchLikeReason {
  element: Element;
  basis: BaziMatchLikeBasis;
  /** 依据所在的字与位置，如 "月干 甲"（内部可读；成文时可转述） */
  char: string;
  positionZh: string;
  /** gainTool 时：得的是财还是官 */
  gains?: "wealth" | "officer";
}
export interface BaziMatchLikes {
  elements: Element[];
  reasons: BaziMatchLikeReason[];
}

/** 「旺」：按地支本位分量（BAZI_MATCH_STRONG_* 常数），取分量最大的一到两种五行；不用三会、半会 */
export interface BaziMatchStrong {
  elements: Element[];
  weights: Record<Element, number>;
}

/** 原局结构摘要（重用八字诊断的结构函数） */
export interface BaziMatchStructureBrief {
  /** 原局结构表（与八字诊断同一函数 buildNatalStructure 生成，类别齐全，没有的类别 rows 为空） */
  natal: BaziNatalStructure;
  /** 结构表里实际有的关系，一条一行（「六合：卯戌合（火）｜月支卯 · 日支戌｜…」） */
  relationsZh: string[];
  /** 夫妻宫（日支）及其十神 */
  spousePalace: { branch: Branch; tenGod: TenGod };
  /** 配偶星（男看财、女看官杀）在原局的位置；hidden = 只在藏干 */
  spouseStars: { tenGod: TenGod; positionZh: string; hidden: boolean }[];
}

export interface BaziMatchChartFacts {
  side: BaziMatchSide;
  pillars: BaziMatchPillarsBrief;
  structure: BaziMatchStructureBrief;
  presence: BaziMatchElementPresence[];
  likes: BaziMatchLikes;
  strong: BaziMatchStrong;
  tenGods: BaziMatchTenGodRead;
  /** 硬配：此盘是否带克配偶的结构（无制无化） */
  spouseClash: BaziMatchSpouseClash | null;
}

/** 氣場三條 */
export type BaziMatchAuraRule = "useGod" | "complement" | "hardMatch";
export interface BaziMatchAuraItem {
  rule: BaziMatchAuraRule;
  /** 等级：useGod / complement 恒有；hardMatch 任一方带克配偶结构时为 effort，两边都没有时为 null（不评等级） */
  grade: BaziMatchGrade | null;
  /** 是否成立（useGod/complement：成立 = 上等婚；hardMatch：成立 = 双方都带克配偶结构；只一方带时 holds=false、grade=effort、hintKey=hardMatch.oneSided） */
  holds: boolean;
  /** useGod：两盘喜的交集里、两盘原局都有的五行 */
  sharedElements?: Element[];
  /** useGod 的双向检查：a 喜的五行在 b 盘的地支本位分量、b 喜的在 a 盘的分量（悬殊时成文只写「一方更旺另一方」，不降级） */
  aLikesWeightInB?: Partial<Record<Element, number>>;
  bLikesWeightInA?: Partial<Record<Element, number>>;
  /** complement：a 旺的正是 b 喜的 / b 旺的正是 a 喜的 */
  aStrongFeedsB?: Element[];
  bStrongFeedsA?: Element[];
  /** 私有资料档里提示语的鍵（成文从 rulesData.aura[hintKey] 取） */
  hintKey: BaziMatchAuraHintKey;
}
export type BaziMatchAuraHintKey =
  | "useGod.top"
  | "useGod.effort"
  | "complement.top"
  | "complement.effort"
  | "hardMatch.both"
  | "hardMatch.oneSided"
  | "hardMatch.none";

/** 克配偶结构的种类 */
export type BaziMatchSpouseClashKind =
  /** 男命：比劫克财（财为妻星） */
  | "robClashesWealth"
  /** 女命：伤官克官（官为夫星） */
  | "hurtClashesOfficer";
export interface BaziMatchSpouseClash {
  kind: BaziMatchSpouseClashKind;
  /** 施克的字与位置、受克的字与位置 */
  attacker: { tenGod: TenGod; positionZh: string }[];
  target: { tenGod: TenGod; positionZh: string }[];
}

/** 十神读取（每张盘三处） */
export type BaziMatchTenGodSource = "dayBranch" | "revealed" | "heaviest";
export interface BaziMatchTenGodEntry {
  tenGod: TenGod;
  source: BaziMatchTenGodSource;
  positionZh: string;
}
export interface BaziMatchTenGodRead {
  /** 日支坐下的十神（本气） */
  dayBranch: BaziMatchTenGodEntry;
  /** 透干的十神，月干、时干在前，年干在后 */
  revealed: BaziMatchTenGodEntry[];
  /** 分量最大的十神（并列时可多个） */
  heaviest: BaziMatchTenGodEntry[];
  /** 去重后的十神清单（顺序：日支、透干、分量） */
  list: TenGod[];
}

/**
 * 两盘十神对照的鍵（文字与「哪些组合算互补 / 会吵」都在私有资料档 rulesData.contrast 里，仓库不写死）：
 * - 通用：两个十神按 BAZI_MATCH_TEN_GODS 顺序排，如 "正财|偏财"（同一十神写 "伤官|伤官"）；
 * - 分男女：女方在前，如 "female:伤官|male:偏印"（两人异性时才产生）；
 * - 特殊：BAZI_MATCH_SAME_HEAVIEST_KEY = 两盘分量最大的十神有相同的。
 * 计算层把两盘十神清单两两配对，生成全部候选鍵，只保留资料档里有的。
 */
export type BaziMatchTenGodPairKey = string;
export const BAZI_MATCH_SAME_HEAVIEST_KEY = "sameHeaviest";
export interface BaziMatchContrast {
  complementKeys: BaziMatchTenGodPairKey[];
  clashKeys: BaziMatchTenGodPairKey[];
}

/** 婚期同步 */
export interface BaziMatchTimingDating {
  mode: "dating";
  /** 各自的婚姻应期年份（只取未来 10 年） */
  aYears: number[];
  bYears: number[];
  /** 同步的年份：两边同年或相差一年；值为两边对上的那一组 [aYear, bYear] */
  synced: { aYear: number; bYear: number }[];
  aOnly: number[];
  bOnly: number[];
}
export interface BaziMatchTimingMarried {
  mode: "married";
  /** 要留心的年份（两边感情类信号到位的年份，合并去重）；成文只写怎么调、注意哪几年 */
  watchYears: { year: number; sides: BaziMatchSide[] }[];
}
export type BaziMatchTiming = BaziMatchTimingDating | BaziMatchTimingMarried;

export interface BaziDeepMatchFacts {
  kind: "deep";
  relationship: BaziMatchRelationship;
  startYear: number;
  /** 计算引擎版本 + 资料档版本 */
  engineVersion: string;
  rulesVersion: string;
  charts: Record<BaziMatchSide, BaziMatchChartFacts>;
  aura: BaziMatchAuraItem[];
  contrast: BaziMatchContrast;
  timing: BaziMatchTiming;
  /** 民间四法（内部保留，付费报告不显示、不进成文输入） */
  folk: { noteKey: "folkAppendixNote"; items: BaziFolkItem[] };
}

/** 深度档计算结果：资料档不可用时 available=false，调用方不得扣费 */
export type BaziDeepMatchOutcome =
  | { available: true; facts: BaziDeepMatchFacts }
  | { available: false; reason: "rulesMissing" | "rulesInvalid"; messageKey: "deepUnavailable" };

// ───────────────────────── 私有资料档（match.json）结构 ─────────────────────────

const text = z.string().trim().max(400);
/** 十神四栏：空字符串或缺省 = 资料未讲，成文时不写这一栏 */
export const baziMatchTenGodTextSchema = z.object({
  personality: text.optional(),
  spending: text.optional(),
  expression: text.optional(),
  love: text.optional(),
});
export const BAZI_MATCH_TEN_GODS: readonly TenGod[] = ["比肩", "劫财", "食神", "伤官", "偏财", "正财", "七杀", "正官", "偏印", "正印"];
export const baziMatchRulesDataSchema = z.object({
  version: z.string().trim().min(1).max(40),
  updatedAt: z.string().trim().max(40).optional(),
  /** 十神四栏；可只给部分十神（没给的十神成文时不写） */
  tenGods: z.partialRecord(z.enum(BAZI_MATCH_TEN_GODS as [TenGod, ...TenGod[]]), baziMatchTenGodTextSchema),
  aura: z.object({
    "useGod.top": text,
    "useGod.effort": text,
    "complement.top": text,
    "complement.effort": text,
    "hardMatch.both": text,
    "hardMatch.oneSided": text.optional(),
    "hardMatch.none": text.optional(),
  }),
  /** 十神对照：鍵为 BaziMatchTenGodPairKey（两个十神按 BAZI_MATCH_TEN_GODS 顺序排） */
  contrast: z.object({
    complement: z.record(z.string(), text),
    clash: z.record(z.string(), text),
  }),
  /** 婚期相关提示语 */
  timing: z.object({
    synced: text,
    oneSided: text,
    noneInHorizon: text.optional(),
    marriedWatch: text,
  }),
});
export type BaziMatchRulesData = z.infer<typeof baziMatchRulesDataSchema>;

// ───────────────────────── 接口出入参（路由 baziMatch.* 与流式 /api/bazi-match/stream；前台、服务端共用） ─────────────────────────

/** baziMatch.freeQuota：免费次数。unlimited=true 为管理员 / supervisor（不计次，used/remaining 仅作展示） */
export interface BaziMatchFreeQuotaView {
  used: number;
  remaining: number;
  limit: number;
  unlimited: boolean;
}

/** baziMatch.free：成功带结果与本次之后的次数；用完返回业务码（不抛错、不计算） */
export type BaziMatchFreeResponse =
  | { ok: true; result: BaziFreeMatchResult; quota: BaziMatchFreeQuotaView }
  | { ok: false; code: "freeQuotaExhausted"; messageZh: string; quota: BaziMatchFreeQuotaView };

/** baziMatch.deepQuote：标价；privileged=true（管理员 / supervisor）本次不扣积分 */
export interface BaziMatchDeepQuote {
  credits: number;
  privileged: boolean;
}

/**
 * baziMatch.deepStart：成功只回 jobId（同 requestId 幂等）。
 * 资料档不可用：抛 TRPCError（code SERVICE_UNAVAILABLE，message = BAZI_MATCH_TEXT_ZH.deepUnavailable），在扣费之前，不扣积分。
 * 积分不足：PAYMENT_REQUIRED；排盘失败：BAD_REQUEST。
 */
export interface BaziMatchDeepStartResponse {
  jobId: string;
}

export type BaziMatchJobStatus = "queued" | "running" | "done" | "failed";
export type BaziMatchJobStage = "queued" | "writing" | "assembling" | "done" | "failed";

/** 两张盘（facts 算好即有）与报告里的称呼 */
export interface BaziMatchDeepCharts {
  a: BaziMatchPillarsBrief;
  b: BaziMatchPillarsBrief;
  namesZh: Record<BaziMatchSide, string>;
}

// ───────────────────────── 深度档报告（给用户看的成品） ─────────────────────────

/**
 * 深度档报告的章节（站长 2026-12-10 定）：全篇只出一个结论，章节顺序固定
 * 结论 → 合适的点 → 互补的点 → 要注意的（每条附怎么做）→ 什么时候定下来。
 * 正文、章节标题、图表标签都不出现方法名称；等级词全篇只在结论里出现一次。
 * 两张盘（charts）是附带的盘面，不算章节，放在结论之后展示。
 */
export const BAZI_MATCH_REPORT_SECTIONS = ["conclusion", "fits", "complements", "cautions", "timing"] as const;
export type BaziMatchReportSection = (typeof BAZI_MATCH_REPORT_SECTIONS)[number];
export const BAZI_MATCH_REPORT_SECTION_TITLE_ZH: Record<BaziMatchReportSection, string> = {
  conclusion: "结论",
  fits: "合适的点",
  complements: "互补的点",
  cautions: "要注意的",
  timing: "什么时候定下来",
};
/** 已婚时最后一节的标题（已婚不谈定不定下来，只写哪几年要多留心；站长 2026-12-10 定） */
export const BAZI_MATCH_TIMING_MARRIED_TITLE_ZH = "哪几年要多留心";
/** 两张盘的标题（附带盘面，不算章节） */
export const BAZI_MATCH_CHARTS_TITLE_ZH = "两张盘";
/** 原本「硬配」那一条在报告里的白话叫法 */
export const BAZI_MATCH_SHARED_EFFORT_ZH = "需要两人一起经营的地方";

/**
 * 全篇唯一的总等级：气场三条里任一条有等级且不是上等婚 → 需要努力经营；都是上等婚（不评等级的那条不计）→ 上等婚。
 * 只读引擎已判好的每条等级，不改引擎判定。
 */
export function baziMatchOverallGrade(aura: readonly Pick<BaziMatchAuraItem, "grade">[]): BaziMatchGrade {
  return aura.some((a) => a.grade != null && a.grade !== "top") ? "effort" : "top";
}

/** 一个要点：短标题 + 一两句白话 */
export interface BaziMatchReportPoint {
  headZh: string;
  textZh: string;
}
/** 要注意的一条：短标题 + 为什么 + 怎么做 */
export interface BaziMatchReportCaution extends BaziMatchReportPoint {
  doZh: string;
}

/**
 * 深度档成文报告（服务端组装：两张盘、总等级、年份由代码排；文字取自校验过的成文）。
 * layout = "single"：单一结论版式。旧版存档读出时由服务端转成这个结构，前台只需认这一种。
 * 空数组 / 空字符串 = 写不出，前台不显示该块。
 */
export interface BaziMatchReport {
  layout: "single";
  relationship: BaziMatchRelationship;
  startYear: number;
  /** 全篇唯一的等级（「上等婚」或「需要努力经营」） */
  grade: BaziMatchGrade;
  gradeZh: string;
  conclusion: { titleZh: string; textZh: string };
  /** 附带盘面：放在结论之后 */
  charts: BaziMatchDeepCharts & { titleZh: string };
  fits: { titleZh: string; points: BaziMatchReportPoint[] };
  complements: { titleZh: string; points: BaziMatchReportPoint[] };
  cautions: { titleZh: string; points: BaziMatchReportCaution[] };
  timing: {
    titleZh: string;
    mode: BaziMatchRelationship;
    /** 涉及的年份（升序去重） */
    years: number[];
    /** 结构化的年份数据（未婚：各自应期与同步组；已婚：要留心的年份） */
    detail: BaziMatchTiming;
    textZh: string;
  };
}

/** baziMatch.deepGet 视图（只能查本人的） */
export interface BaziMatchDeepView {
  jobId: string;
  status: BaziMatchJobStatus;
  stage: BaziMatchJobStage;
  stageLabelZh: string;
  relationship: BaziMatchRelationship;
  relationshipLabelZh: string;
  /** 实际扣费（特权账号 0） */
  chargedCredits: number;
  /** facts 算好后即有 */
  charts?: BaziMatchDeepCharts;
  /** status=done 时有 */
  report?: BaziMatchReport;
  /** status=failed 时有（业务句，已含是否退回积分） */
  errorZh?: string;
  /** 失败且积分已全额退回 */
  refunded?: boolean;
}

/** 流式事件（POST /api/bazi-match/stream，body { jobId }）：charts → stage* → done | error */
export type BaziMatchStreamEvent =
  | { event: "charts"; data: BaziMatchDeepCharts }
  | { event: "stage"; data: { stage: BaziMatchJobStage; labelZh: string } }
  | { event: "done"; data: BaziMatchDeepView }
  | { event: "error"; data: { messageZh: string; refunded: boolean } };
export const BAZI_MATCH_STREAM_EVENTS = ["charts", "stage", "done", "error"] as const;
