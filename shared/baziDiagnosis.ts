/**
 * 「国学传统 · 盲派八字诊断」产品契约（前后端共用）。
 *
 * 只放输入校验、计价与结果形状；排盘在 shared/bazi，规则表形状在 shared/baziRules/types.ts。
 * 规则正文不进前端包：本文件不得引用任何规则数据。
 *
 * 价格为站长 2026-12-03 拍板，不得自行改动：一年 100 / 三年 240 / 一个大运加流年 450；每勾选一项加 10。
 */
import { z } from "zod";

/** 六个勾选项（顺序即界面顺序） */
export const BAZI_TOPICS = ["relationship", "wealth", "career", "health", "elders", "children"] as const;
export type BaziTopic = (typeof BAZI_TOPICS)[number];
/** 报告里分项的先后：子女紧接在感情之后（站长 2026-12-05）。勾选框的顺序仍按 BAZI_TOPICS。 */
export const BAZI_SECTION_ORDER: readonly BaziTopic[] = ["relationship", "children", "wealth", "career", "health", "elders"];
export function orderBaziSectionTopics(topics: readonly BaziTopic[]): BaziTopic[] {
  return [...topics].sort((a, b) => BAZI_SECTION_ORDER.indexOf(a) - BAZI_SECTION_ORDER.indexOf(b));
}
export const BAZI_TOPIC_LABEL_ZH: Record<BaziTopic, string> = {
  relationship: "感情",
  wealth: "财运",
  career: "事业",
  health: "健康",
  elders: "长辈缘分",
  children: "子女学业",
};

/** 三档时段 */
export const BAZI_SPANS = ["year1", "year3", "luck10"] as const;
export type BaziSpan = (typeof BAZI_SPANS)[number];
export const BAZI_SPAN_LABEL_ZH: Record<BaziSpan, string> = {
  year1: "一年",
  year3: "三年",
  luck10: "一个大运加流年",
};
export const BAZI_SPAN_CREDITS: Record<BaziSpan, number> = { year1: 100, year3: 240, luck10: 450 };
export const BAZI_TOPIC_ADDON_CREDITS = 10;

/**
 * 逐月细断是加购项（站长 2026-12-03 拍板）：每个月 20 积分，按时段整段加购——
 * 一年档 12 个月（240）、三年档 36 个月（720）、一个大运档 120 个月（2400）。
 */
export const BAZI_MONTHLY_CREDITS_PER_MONTH = 20;
export const BAZI_SPAN_MONTHS: Record<BaziSpan, number> = { year1: 12, year3: 36, luck10: 120 };
export function baziMonthlyAddonCredits(span: BaziSpan): number {
  if (!(span in BAZI_SPAN_MONTHS)) throw new Error("时段无效，无法计价");
  return BAZI_SPAN_MONTHS[span] * BAZI_MONTHLY_CREDITS_PER_MONTH;
}

/**
 * 计价：时段价 + 每勾选一项 10（+ 逐月加购：每月 20）（+ 往后大势加购：outlookCredits，由 baziOutlookPlan 算出）。至少勾一项。
 * 前台显示与服务端扣费都经 baziDiagnosisPrice 调这里，保证同源。
 */
export function baziDiagnosisCredits(span: BaziSpan, topicCount: number, includeMonthly = false, outlookCredits = 0): number {
  if (!(span in BAZI_SPAN_CREDITS)) throw new Error("时段无效，无法计价");
  if (!Number.isInteger(topicCount) || topicCount < 1 || topicCount > BAZI_TOPICS.length) throw new Error("勾选项数量无效，无法计价");
  if (!Number.isInteger(outlookCredits) || outlookCredits < 0) throw new Error("加购金额无效，无法计价");
  return BAZI_SPAN_CREDITS[span] + topicCount * BAZI_TOPIC_ADDON_CREDITS + (includeMonthly ? baziMonthlyAddonCredits(span) : 0) + outlookCredits;
}

// ───────────── 婚姻状况与「往后大势」加购（站长 2026-12-06） ─────────────

/** 婚姻状况（表单必填，三选一；旧单没有这个字段 = 未提供，按原有两边分写） */
export const BAZI_MARITAL_STATUSES = ["married", "single", "divorced"] as const;
export type BaziMaritalStatus = (typeof BAZI_MARITAL_STATUSES)[number];
export const BAZI_MARITAL_LABEL_ZH: Record<BaziMaritalStatus, string> = { married: "已婚", single: "单身", divorced: "离异" };
/** 单身时必选：在学 / 已工作 */
export const BAZI_SINGLE_STAGES = ["student", "working"] as const;
export type BaziSingleStage = (typeof BAZI_SINGLE_STAGES)[number];
export const BAZI_SINGLE_STAGE_LABEL_ZH: Record<BaziSingleStage, string> = { student: "在学", working: "已工作" };
/** 成文与版式用的婚姻口径：unknown = 旧单未提供 */
export type BaziMaritalView = BaziMaritalStatus | "unknown";
export function baziMaritalOf(input: { maritalStatus?: BaziMaritalStatus | null } | null | undefined): BaziMaritalView {
  const s = input?.maritalStatus;
  return s && (BAZI_MARITAL_STATUSES as readonly string[]).includes(s) ? s : "unknown";
}
/** 单身命主感情一节的四段（固定标题，顺序即版面顺序） */
export const BAZI_SINGLE_GUIDE_TITLES_ZH = ["什么样的人合适", "什么时候有定下来的机会", "要防的几处", "怎么经营"] as const;
/** 单身、离异命主子女一节的小标题 */
export const BAZI_FUTURE_CHILDREN_TITLE_ZH = "将来的孩子";

/**
 * 「往后大势」加购（站长 2026-12-06）：按大运前后五年讲感情、前途、钱、子女的大势，只到大运层级。
 * 长度：五年（当前大运里从现在起当令的那一半）500；每一步大运（十年）900；上限三步。
 * 单身且在学：自动带一步大运、不收费；多选到两步、三步只收超出部分。其余状况不勾不出、勾了按长度收。
 */
export const BAZI_OUTLOOK_SPANS = ["half", "step1", "step2", "step3"] as const;
export type BaziOutlookSpan = (typeof BAZI_OUTLOOK_SPANS)[number];
export const BAZI_OUTLOOK_SPAN_LABEL_ZH: Record<BaziOutlookSpan, string> = {
  half: "五年（半步大运）",
  step1: "一步大运（十年）",
  step2: "两步大运（二十年）",
  step3: "三步大运（三十年）",
};
export const BAZI_OUTLOOK_TITLE_ZH = "往后大势";
/** 五年（半步大运）价 */
export const BAZI_OUTLOOK_HALF_CREDITS = 500;
/** 每一步大运（十年）价 */
export const BAZI_OUTLOOK_STEP_CREDITS = 900;
/** 最多选几步大运 */
export const BAZI_OUTLOOK_MAX_STEPS = 3;
/** 某个长度覆盖几步大运（五年 = 0.5） */
export function baziOutlookSteps(span: BaziOutlookSpan): number {
  if (span === "half") return 0.5;
  const n = Number(span.slice(4));
  if (!Number.isInteger(n) || n < 1 || n > BAZI_OUTLOOK_MAX_STEPS) throw new Error("往后大势长度无效，无法计价");
  return n;
}
/** 某个长度的标价：五年 500；N 步 N × 900 */
export function baziOutlookListCredits(span: BaziOutlookSpan): number {
  return span === "half" ? BAZI_OUTLOOK_HALF_CREDITS : baziOutlookSteps(span) * BAZI_OUTLOOK_STEP_CREDITS;
}
/** 单身且在学：自动带一步大运，不另收费 */
export function baziOutlookIncludedSpan(input: { maritalStatus?: BaziMaritalStatus | null; singleStage?: BaziSingleStage | null }): BaziOutlookSpan | null {
  return input.maritalStatus === "single" && input.singleStage === "student" ? "step1" : null;
}
export type BaziOutlookInput = { maritalStatus?: BaziMaritalStatus | null; singleStage?: BaziSingleStage | null; outlookSpan?: BaziOutlookSpan | null };
/**
 * 往后大势的实际长度与加购金额（唯一算法；前台本地价、报价接口、开单扣费都走这里）：
 * - 未提供婚姻状况（旧单）：不出、不收；
 * - 单身且在学：至少一步大运；选得更长只收超出部分（每多一步 900）；
 * - 其余：不勾不出、不收；勾了按所选长度收。
 */
export function baziOutlookPlan(input: BaziOutlookInput): { span: BaziOutlookSpan | null; credits: number; included: BaziOutlookSpan | null } {
  if (baziMaritalOf(input) === "unknown") return { span: null, credits: 0, included: null };
  const chosen = input.outlookSpan && (BAZI_OUTLOOK_SPANS as readonly string[]).includes(input.outlookSpan) ? input.outlookSpan : null;
  const included = baziOutlookIncludedSpan(input);
  if (included) {
    const span = chosen && baziOutlookSteps(chosen) > baziOutlookSteps(included) ? chosen : included;
    return { span, credits: Math.max(0, baziOutlookListCredits(span) - baziOutlookListCredits(included)), included };
  }
  return chosen ? { span: chosen, credits: baziOutlookListCredits(chosen), included: null } : { span: null, credits: 0, included: null };
}
/** 一单的标价（前台显示价与服务端扣费价同源） */
export function baziDiagnosisPrice(input: { span: BaziSpan; topics: readonly unknown[]; includeMonthly?: boolean | null } & BaziOutlookInput): number {
  return baziDiagnosisCredits(input.span, input.topics.length, input.includeMonthly === true, baziOutlookPlan(input).credits);
}

/**
 * 订制化解析与化解（站长 2026-12-03 拍板）：报告末尾与结果页给出站长的联系方式，不是站内功能、不扣积分。
 * 微信二维码为 null 时只显示邮箱。
 */
export const BAZI_CUSTOM_SERVICE = {
  titleZh: "订制化解析与化解",
  textZh: "想针对自己的情况做更细的解析，或了解化解的办法，可以直接联系：",
  email: "benjamintan0506@163.com",
  /** 站长提供的微信二维码（站内静态资源；PDF 导出时由服务端读文件内嵌） */
  wechatQrUrl: "/guoxue/wechat-qr.png" as string | null,
} as const;

/** 出生地（选填）。填了才用真太阳时；真太阳时只影响日柱与时柱。 */
export const baziBirthplaceSchema = z.object({
  /** 展示名，如「广东 广州」 */
  label: z.string().trim().min(1).max(40),
  /** 经度：东经为正 */
  longitude: z.number().min(-180).max(180),
  /** 非中国大陆出生地才填：出生当时的时区偏移（分钟，已含当地夏令时） */
  timezoneOffsetMinutes: z.number().int().min(-720).max(840).optional(),
});
export type BaziBirthplace = z.infer<typeof baziBirthplaceSchema>;

/** 封面色调：auto = 按承载财官的五行自动取色（缺省）；其余为命主手选的五行。只影响配色与封面象意图，不影响断语与价格。 */
export const BAZI_COVER_PALETTES = ["auto", "木", "火", "土", "金", "水"] as const;
export type BaziCoverPalette = (typeof BAZI_COVER_PALETTES)[number];
export const BAZI_COVER_PALETTE_LABEL_ZH: Record<BaziCoverPalette, string> = { auto: "自动匹配", 木: "木", 火: "火", 土: "土", 金: "金", 水: "水" };

/** 封面画风（选填，缺省 ink）：只影响封面象意图怎么画，不影响断语、配色与价格。figure 画一位风格化的动画人物（不照任何真人）。 */
export const BAZI_COVER_STYLES = ["ink", "photo", "city", "figure"] as const;
export type BaziCoverStyle = (typeof BAZI_COVER_STYLES)[number];
export const BAZI_COVER_STYLE_LABEL_ZH: Record<BaziCoverStyle, string> = { ink: "水墨写意", photo: "山水写实", city: "现代都市", figure: "动画人物" };

export const baziDiagnosisInputObjectSchema = z.object({
  /** 幂等键：同一 requestId 只扣一次、只生成一次 */
  requestId: z.string().uuid(),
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
  birthplace: baziBirthplaceSchema.optional(),
  name: z.string().trim().max(20).optional(),
  span: z.enum(BAZI_SPANS),
  topics: z.array(z.enum(BAZI_TOPICS)).min(1).max(BAZI_TOPICS.length).refine((v) => new Set(v).size === v.length, "勾选项重复"),
  /** 起算公历年；缺省为下单当时的北京年份。luck10 取该年所在的那一步大运。 */
  startYear: z.number().int().min(1900).max(2200).optional(),
  /** 加购逐月细断（每月 20 积分，按时段整段加购）；不加购则报告只以年论，没有逐月色带与逐月表 */
  includeMonthly: z.boolean().optional(),
  /** 封面色调（选填，缺省 auto）：手选五行时报告配色与封面象意图都用它；不加价 */
  coverPalette: z.enum(BAZI_COVER_PALETTES).optional(),
  /** 封面画风（选填，缺省 ink 水墨写意）；不加价 */
  coverStyle: z.enum(BAZI_COVER_STYLES).optional(),
  /** 仅管理员本人有效：输出站长专属内容。普通用户传了也被服务端忽略。 */
  includeAdminOnly: z.boolean().optional(),
  /** 婚姻状况（新表单必填；旧单没有 = 未提供，按原有两边分写） */
  maritalStatus: z.enum(BAZI_MARITAL_STATUSES).optional(),
  /** 单身时必选：在学 / 已工作；其余状况忽略 */
  singleStage: z.enum(BAZI_SINGLE_STAGES).optional(),
  /** 加购「往后大势」的长度（不带 = 不加购）；单身且在学自动带一步大运 */
  outlookSpan: z.enum(BAZI_OUTLOOK_SPANS).optional(),
});
/** 单身必须带在学 / 已工作；其余状况的 singleStage 一律去掉（不参与计价与成文） */
function refineMarital<T extends { maritalStatus?: BaziMaritalStatus; singleStage?: BaziSingleStage }>(v: T, ctx: z.RefinementCtx) {
  if (v.maritalStatus === "single" && !v.singleStage) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["singleStage"], message: "单身请选择在学或已工作" });
}
function normalizeMarital<T extends { maritalStatus?: BaziMaritalStatus; singleStage?: BaziSingleStage }>(v: T): T {
  if (v.maritalStatus === "single" || v.singleStage === undefined) return v;
  const { singleStage: _drop, ...rest } = v;
  return rest as T;
}
export const baziDiagnosisInputSchema = baziDiagnosisInputObjectSchema.superRefine(refineMarital).transform(normalizeMarital);
export type BaziDiagnosisInput = z.infer<typeof baziDiagnosisInputSchema>;
/** 报价输入（与开单同一套婚姻 / 加购字段与校验） */
export const baziQuoteInputSchema = z
  .object({
    span: z.enum(BAZI_SPANS),
    includeMonthly: z.boolean().optional(),
    topics: z.array(z.enum(BAZI_TOPICS)).min(1).max(BAZI_TOPICS.length).refine((v) => new Set(v).size === v.length, "勾选项重复"),
    maritalStatus: z.enum(BAZI_MARITAL_STATUSES).optional(),
    singleStage: z.enum(BAZI_SINGLE_STAGES).optional(),
    outlookSpan: z.enum(BAZI_OUTLOOK_SPANS).optional(),
  })
  .superRefine(refineMarital)
  .transform(normalizeMarital);
export type BaziQuoteInput = z.infer<typeof baziQuoteInputSchema>;

/**
 * 应期点（站长 2026-12-03 拍板）：不把话说死；站长 2026-12-04 定名「可能事件应期」，文案不出现「最可能」「较可能」，用干支说到月、日（如「甲辰月庚日」「乙巳月巳日」），
 * 并列出原因与对应的事。时间点由函数按岁运到位、引动推出，原因与事件由成文环节依据命中结果写。
 */
export interface BaziTimingPoint {
  /** 所在公历年（干支年） */
  year: number;
  /** 干支表述，如「甲辰月庚日」「乙巳月巳日」；只到月时如「甲辰月」 */
  whenZh: string;
  /** 月的公历起止，如「4/5–5/4」 */
  monthRangeZh: string;
  /** 对应的公历日期（月/日），如 ["4/9", "4/19", "4/29"]；只到月时为空 */
  datesZh: string[];
  /** 可能发生什么事 */
  eventZh: string;
  /** 为什么是这个时间点（哪个字到位、冲开或合住了什么） */
  reasonZh: string;
  /** 只用于排序，不转成文案 */
  likelihood: "most" | "possible";
}

/** 警示：必须讲清哪方面、大约哪个时段、怎么防；措辞婉转但不省略、不淡化。 */
export interface BaziWarning {
  topic: BaziTopic;
  /** 哪方面 */
  areaZh: string;
  /** 大约哪个时段，如「2027 年下半年」「2028–2029 年」 */
  periodZh: string;
  /** 提醒正文（婉转） */
  textZh: string;
  /** 怎么防 */
  preventionZh: string;
}

/** 某一勾选项在某一年的看法 */
export interface BaziYearNote {
  year: number;
  /** 流年干支 */
  ganzhi: string;
  textZh: string;
}

export interface BaziTopicSection {
  topic: BaziTopic;
  /** 总论 */
  overviewZh: string;
  /** 逐年（year1 一条，year3 三条，luck10 十条） */
  years: BaziYearNote[];
  /** 「先说结论」一句（节首加重显示） */
  verdictZh?: string;
  /** 年度强度条（与 years 一一对应） */
  yearScores?: BaziYearScore[];
  /** 逐月（见 baziMonthlyYears：哪几年出逐月） */
  months?: BaziMonthRow[];
  /** 应期点：本节可能事件应期（按时间先后） */
  timingPoints?: BaziTimingPoint[];
  /** 本节的重点窗口卡，如「可收的口」「要守的口」（不用「必」字） */
  windows?: { labelZh: string; whenZh: string; textZh: string }[];
  warnings: BaziWarning[];
  /** 站长专属内容；非管理员的结果里永远没有这个字段 */
  adminOnlyZh?: string[];
  /** 感情一节（单身命主）：四段，标题依次为 BAZI_SINGLE_GUIDE_TITLES_ZH */
  singleGuide?: { titleZh: string; textZh: string }[];
  /** 子女一节（单身、离异命主）：按「将来的孩子」写，只讲底子、不列年份（years、yearScores 为空，没有应期点） */
  futureChildren?: true;
}

// ───────────────────────── 报告版式（2026-12-03 站长给了两份样稿后追加） ─────────────────────────
// 结果不是一段长文，而是一份「命理细断」报告：封面（题名、对联、象意图）→ 先看这个局 → 旺点贵点 →
// 各勾选项（年度强度条、逐月色带与逐月表）→ 多线合看 → 做功、家里家外。配色随命格取。

/** 五行（配色与取象都按它分） */
export type BaziElementZh = "木" | "火" | "土" | "金" | "水";

/**
 * 配色（承载色）：按这张盘靠哪一行承载财官（做功要靠它成事的五行）取色系；盲派不取喜用神。模板在前端 client/src/components/guoxue/report/palettes.ts。
 * 服务端只给五行与模板号，不给色值；模板号缺省由五行决定，同一五行可有多套（如金水→藕粉紫 / 银灰蓝）。
 */
export interface BaziReportPalette {
  /** 主色系所依的五行 */
  element: BaziElementZh;
  /** 辅色所依的五行（可无） */
  accentElement?: BaziElementZh;
  /** 模板号，如 "metal-water-lotus"；前端不认识时退回该五行的缺省模板 */
  templateId: string;
  /** 一句话说明为什么取这个色系（给「承载色」卡片用） */
  reasonZh: string;
  /** 命主在输入页手选了封面色调（缺省为自动按承载财官取色） */
  chosenBy?: "user";
}

/** 封面 */
export interface BaziReportCover {
  /** 眉题，如「命理细断 · 己酉大运」 */
  kickerZh: string;
  /** 封面标题：六到七字的吉祥 slogan，日主＋坐支再接吉祥收尾，如「甲木坐寅禄当家」「丁火坐酉家生财」 */
  titleZh: string;
  /** 副题，如「甲木坐寅」 */
  subtitleZh: string;
  /** 提要：两三个短语，用「·」分隔 */
  taglineZh: string;
  /** 对联 */
  couplet: { upperZh: string; lowerZh: string; horizontalZh: string };
  /** 命造一行、现运一行、范围一行 */
  metaLines: { labelZh: string; textZh: string }[];
  /** 象意图：按这一盘的取象生成的一张竖幅画；生成失败时为空，封面照常出，不因此判失败 */
  imageUrl?: string;
  /** 命主年轻（报告起始年开年时周岁未满 35）：象意图一律画朝阳、晨光、清晨，不画夕阳、落日、黄昏、暮色。代码回填，缺省不限。 */
  dawnOnly?: true;
  /** 封面画风：命主手选时回填；缺省为水墨写意 */
  style?: BaziCoverStyle;
  /** 命主性别：动画人物画风用来定人物；代码回填 */
  figureGender?: "male" | "female";
}

/** 封面象意图只画清晨景的年龄线：报告起始年开年（公历 1 月 1 日）时周岁未满此数（站长 2026-12-04） */
export const BAZI_DAWN_COVER_AGE_LIMIT = 35;

/** 报告起始年公历 1 月 1 日时的周岁（生日在 1 月 1 日的当天算满） */
export function baziAgeAtYearStart(birth: { year: number; month: number; day: number }, year: number): number {
  return year - birth.year - (birth.month === 1 && birth.day === 1 ? 0 : 1);
}

/** 封面象意图是否只画清晨景 */
export function baziDawnOnlyCover(birth: { year: number; month: number; day: number }, startYear: number): boolean {
  return baziAgeAtYearStart(birth, startYear) < BAZI_DAWN_COVER_AGE_LIMIT;
}

/** 取象卡片：「一间库房、一片火、一棵树、一把刀」这类 */
export interface BaziImageryCard {
  /** 象名，如「一棵树」 */
  nameZh: string;
  /** 对应的字与十神，如「月柱甲寅 · 食神」 */
  basisZh: string;
  /** 说明 */
  textZh: string;
}

/** 三列说明表的一行（旺点、贵点、做功各表通用） */
export interface BaziReportTableRow {
  nameZh: string;
  basisZh: string;
  textZh: string;
}

/** 强弱档（年度条、逐月色带共用；颜色由配色模板给） */
export type BaziLevel = "strong" | "steady" | "weak" | "caution";

/** 年度强度条的一年 */
export interface BaziYearScore {
  year: number;
  ganzhi: string;
  /** 0–100 的年度相对值（只在本报告的年份之间比较，不是绝对分） */
  score: number;
  level: BaziLevel;
  /** 条尾的两三个字，如「最好」「主变」 */
  tagZh?: string;
}

/** 逐月的一行 */
export interface BaziMonthRow {
  year: number;
  /** 月建干支，如「甲辰」 */
  ganzhi: string;
  /** 起止（节气交接），如「4/5–5/5」 */
  rangeZh: string;
  level: BaziLevel;
  /** 这一行的提示 */
  textZh: string;
  /** 重点月（表格行加底色） */
  highlight?: boolean;
}

/** 多线合看：行 = 勾选项，列 = 年份 */
export interface BaziCrossMatrix {
  years: number[];
  rows: { topic: BaziTopic; cells: { year: number; level: BaziLevel; tagZh: string }[] }[];
  /** 三张重点卡，如「最好的财年」「最动的一年」「真正的起点」 */
  highlights: { labelZh: string; titleZh: string; textZh: string }[];
  /** 结语 */
  closingZh: string;
}

/** 一张带标题的小卡（承载 / 旺点 / 贵点三卡、做功四段）：keyZh 是正文里要加底色标注的那一句（须是 textZh 的一段） */
export interface BaziKeyCard {
  titleZh: string;
  textZh: string;
  keyZh?: string;
}

/** 承载 · 旺点 · 贵点 三卡 */
export interface BaziPointCards {
  /** 承载：你的本钱 */
  carrier: BaziKeyCard;
  /** 旺点：力气最大的位置 */
  strong: BaziKeyCard;
  /** 贵点：决定能走多高 */
  noble: BaziKeyCard;
}

/** 家里 · 家外（做功路径） */
export interface BaziInsideOutside {
  /** 页首一句引子（新版才有） */
  leadZh?: string;
  leadKeyZh?: string;
  insideZh: { basisZh: string; textZh: string };
  outsideZh: { basisZh: string; textZh: string };
  /** 两边之间的往来，如「家里取家里 · 壬戌自合」 */
  flows: BaziReportTableRow[];
  summaryZh: string;
}

/** 做功动作一览的一行：合 / 化 / 生 / 坐 / 冲 … → 我做什么 → 得什么 */
export interface BaziWorkingAction {
  /** 动作，如「合」「化」「生」「坐」 */
  actionZh: string;
  /** 组合，如「丁壬合」「日坐酉财」（须落在原局结构表里的关系或字上） */
  comboZh: string;
  /** 我做什么 */
  doZh: string;
  /** 得什么 */
  gainZh: string;
  /** 毛病在哪（新版才有） */
  flawZh?: string;
}

/** 做功逐条细看：组合、得失、病处 */
export interface BaziWorkingDetail {
  nameZh: string;
  comboZh: string;
  /** 得失 */
  gainLossZh: string;
  /** 病处（没有就写「无明显病处」） */
  flawZh: string;
}

/** 做功 · 得财官的方式 */
export interface BaziWorkings {
  /** 旧版三列表（项目 / 组合 / 说明）；新版以 actions + details 为主，可为空数组 */
  rows: BaziReportTableRow[];
  /** 动作一览 */
  actions?: BaziWorkingAction[];
  /** 逐条细看 */
  details?: BaziWorkingDetail[];
  /** 做功四段：一般人看不出来的四件事（新版才有） */
  insights?: BaziKeyCard[];
  summaryZh: string;
}

// ───────────── 原局结构（函数生成，不经模型；2026-12-05 站长指出报告漏列自合、暗合、刑冲后追加） ─────────────

/** 原局结构表的一行：一条关系 */
export interface BaziStructureRow {
  /** 关系，如「巳酉半合（金）」「子巳暗合（癸戊）」「丁见巳 · 羊刃」 */
  labelZh: string;
  /** 哪几柱哪几字，如「月支巳 · 日支酉」 */
  membersZh: string;
  /** 家里 / 家外 / 家外—家里 */
  sideZh: string;
  /** 同柱 / 相邻 / 隔一位 / 隔两位 */
  distanceZh: string;
  /** 生效 / 原局不作用（待岁运引动） / 条件待判 / 条件不成立 / —（不适用） */
  statusZh: string;
  /** 补充说明（库中所藏、开闭缘由、条件说明等） */
  noteZh?: string;
}

/** 原局结构的一类（没有的类别 rows 为空，前端与 PDF 写「无」，不省略类别） */
export interface BaziStructureGroup {
  key: string;
  /** 大类，如「天干」「地支合」「刑冲穿破」 */
  familyZh: string;
  /** 小类，如「天干五合」「三合 / 半合」 */
  titleZh: string;
  rows: BaziStructureRow[];
  /** rows 为空时的补充（如空亡：「日空辰巳，原局不见」）；缺省只写「无」 */
  emptyNoteZh?: string;
}

/** 原局结构表 */
export interface BaziNatalStructure {
  groups: BaziStructureGroup[];
}

// ───────────── 逐月三栏「财 / 情 / 事业」（加购逐月才有） ─────────────

export const BAZI_GRID_COLUMNS = ["wealth", "relationship", "career"] as const;
export type BaziGridColumn = (typeof BAZI_GRID_COLUMNS)[number];
export const BAZI_GRID_COLUMN_LABEL_ZH: Record<BaziGridColumn, string> = { wealth: "财", relationship: "情", career: "事业" };
/** 一格没有任何引动时的写法 */
export const BAZI_GRID_FLAT_ZH = "平";

/** 一格：先列函数算出的引动关系，再一句意思 */
export interface BaziMonthGridCell {
  /** 引动关系（函数生成，如「卯酉冲（流月卯—日支酉）· 夫妻宫」）；空 = 平 */
  triggersZh: string[];
  /** 一句意思；没有引动时为「平」；成文失败时为空串（只显示引动关系） */
  textZh: string;
}

export interface BaziMonthGridRow {
  year: number;
  /** 1 = 寅月 … 12 = 丑月 */
  monthIndex: number;
  /** 月建干支（引擎值） */
  ganzhi: string;
  /** 起止（引擎值） */
  rangeZh: string;
  cells: Partial<Record<BaziGridColumn, BaziMonthGridCell>>;
  /** 暗合提示：原局暗合 / 合被本月冲、穿、刑动（函数生成） */
  hiddenNotesZh?: string[];
}

export interface BaziMonthGridYear {
  year: number;
  /** 流年干支 */
  ganzhi: string;
  /** 年总纲一句（成文失败时为空串） */
  headlineZh: string;
  rows: BaziMonthGridRow[];
}

/** 逐月三栏表：栏目取本单勾选的 财运 / 感情 / 事业（至少一项才有） */
export interface BaziMonthGrid {
  columns: BaziGridColumn[];
  years: BaziMonthGridYear[];
}

/** 报告的结构化正文（非勾选项部分） */
export interface BaziReportFrame {
  cover: BaziReportCover;
  palette: BaziReportPalette;
  /** 先看这个局 */
  imagery: { leadZh: string; cards: BaziImageryCard[]; keyLineZh: string };
  /** 旺点 */
  strongPoints: BaziReportTableRow[];
  /** 贵点 */
  noblePoints: BaziReportTableRow[];
  /** 承载 · 旺点 · 贵点 三卡（新版才有） */
  pointCards?: BaziPointCards;
  /** 五行各落在哪：每个五行在这盘上做什么（新版才有） */
  elementNotes?: Array<{ element: BaziElementZh; textZh: string }>;
  /** 旺点贵点之后一句：层次由何而定 */
  pointsSummaryZh?: string;
  /** 做功 · 得财官的方式 */
  workings?: BaziWorkings;
  insideOutside?: BaziInsideOutside;
  /** 多线合看：勾选两项以上才有 */
  cross?: BaziCrossMatrix;
  /** 逐月三栏「财 / 情 / 事业」：加购逐月且勾了其中至少一项才有 */
  monthGrid?: BaziMonthGrid;
  /** 源头 · 护卫：自身、财、官、印各自有没有生它的（源头）、替它挡的（护卫）；新版才有，缺省不出这一节 */
  sourceGuard?: BaziSourceGuardBlock;
  /** 各节末尾的「下一页」预告：键为节的 key（见 BAZI_NEXT_HINT_KEYS 的说明），没有对应键就不出 */
  nextHints?: Record<string, { titleZh: string; textZh: string }>;
  /** 往后大势（加购，或单身在学自动带）：按大运前后五年分段讲感情、前途、钱、子女；没有就不出这一页 */
  outlook?: BaziOutlookBlock;
}

/** 往后大势的一段（一步大运的前五年或后五年） */
export interface BaziOutlookHalf {
  /** 段键，如「丁酉-stem」 */
  key: string;
  luckGanzhi: string;
  /** stem = 前五年（看天干）；branch = 后五年（看地支） */
  half: "stem" | "branch";
  /** 如「前五年 · 看「丁」」 */
  labelZh: string;
  /** 如「2026–2030 年 · 约 20 到 24 岁」 */
  yearsZh: string;
  relationshipZh: string;
  careerZh: string;
  wealthZh: string;
  childrenZh: string;
}
export interface BaziOutlookBlock {
  span: BaziOutlookSpan;
  /** 页首一句（代码生成） */
  leadZh: string;
  halves: BaziOutlookHalf[];
  /** 页尾固定说明：只到大运层级，服务期外的逐年逐月续期后详析 */
  noteZh: string;
}

/** 源头四档（站长 2026-12-05）：有＝相连天干或同柱地支本气；弱＝隔柱，有源头，力量弱；藏＝同柱藏干；缺＝都没有。护卫一侧不出「弱」。 */
export type BaziSourceGuardState = "有" | "弱" | "藏" | "缺";
export interface BaziSourceGuardSide { state: BaziSourceGuardState; charZh: string; whereZh: string; noteZh: string }
/** 出处：这个字由哪个地支所出（有 = 有出处；虚 = 虚透）；side = 从家里（日时）还是外面（年月）出来 */
export interface BaziSourceGuardOrigin {
  state: "有" | "虚";
  whereZh: string;
  side: "家里" | "外面" | "两边" | "";
  noteZh: string;
  /** 出处所在的地支与地支本位权重（月 50、时 48、年 1、日 1）；较早的报告没有这个字段 */
  branches?: Array<{ position: "year" | "month" | "day" | "hour"; branch: string; weight: number }>;
}
export interface BaziSourceGuardRow { key: "self" | "wealth" | "officer" | "seal"; labelZh: string; char: string; positionZh: string; tenGodZh: string; /** 旧报告没有这个字段，没有就不显示出处 */ origin?: BaziSourceGuardOrigin; source: BaziSourceGuardSide; guard: BaziSourceGuardSide; effective: "都有效" | "有源头" | "源头弱" | "有护卫" | "都缺" | "藏而不显"; meaningZh?: string; yearsZh?: string }
export interface BaziSourceGuardBlock {
  leadZh: string;
  rows: BaziSourceGuardRow[];
  closingZh?: string;
  /** 「出处怎么用：三件事」三张卡（代码按引擎数据生成，不调模型）；旧报告没有就不出 */
  originUse?: BaziOriginUseCard[];
}

/** 这一节的节标题（站长 2026-12-05：出处是特色，三样并列；护卫也叫庇佑） */
export const BAZI_SOURCE_GUARD_TITLE_ZH = "出处 · 源头 · 护卫（庇佑）";
export const BAZI_SOURCE_GUARD_TITLE_EN = "ORIGIN / SOURCE / GUARD";

/** 「出处怎么用」的一张卡：是谁的 / 有多大 / 是真是虚 */
export interface BaziOriginUseCard {
  key: "owner" | "size" | "real";
  /** 卡片小字，如「第 一 件」 */
  kZh: string;
  titleZh: string;
  /** 通则一句 */
  leadZh: string;
  /** 本盘逐字的结果，一行一条 */
  linesZh: string[];
  /** 末尾补一句（可无） */
  tailZh?: string;
}

/** 范围内某一年的流年冲、穿到了某一行出处所在的地支 */
export interface BaziOriginMove {
  year: number;
  /** 流年干支 */
  ganzhiZh: string;
  relationZh: "冲" | "穿";
  /** 被动到的出处地支所在位置 */
  position: "year" | "month" | "day" | "hour";
  branch: string;
}

const ORIGIN_POS_ZH: Record<"year" | "month" | "day" | "hour", string> = { year: "年支", month: "月支", day: "日支", hour: "时支" };

/** 出处的分量分三档（按出处所在地支的本位权重相加）：≥48 大；3–47 中；≤2 轻 */
export function baziOriginSizeTier(total: number): "大" | "中" | "轻" {
  return total >= 48 ? "大" : total <= 2 ? "轻" : "中";
}
const ORIGIN_TIER_ZH: Record<"大" | "中" | "轻", string> = { 大: "盘子大，分量重", 中: "盘子不小，分量中等", 轻: "贵而不重，分量轻" };

/**
 * 「出处怎么用：三件事」三张卡（纯函数，网页与 PDF 共用同一份结果）。
 * 只用引擎给的出处事实（origin.branches 及其地支本位权重）与范围内流年对出处地支的冲、穿；不含断语、不调模型。
 * 行里没有 origin.branches（较早的报告）时返回空数组，这一小节就不出。
 */
export function buildBaziOriginUseCards(rows: readonly BaziSourceGuardRow[], moves: readonly BaziOriginMove[] = []): BaziOriginUseCard[] {
  const live = rows.filter((r) => r && String(r.char || "").trim() && r.origin && Array.isArray(r.origin.branches));
  if (!live.length) return [];
  const name = (r: BaziSourceGuardRow) => `${r.labelZh}（${r.char}）`;
  const real = live.filter((r) => r.origin!.state === "有" && r.origin!.branches!.length > 0);
  const empty = live.filter((r) => !(r.origin!.state === "有" && r.origin!.branches!.length > 0));
  const where = (r: BaziSourceGuardRow) => r.origin!.branches!.map((b) => `${ORIGIN_POS_ZH[b.position]}${b.branch}`).join("、");

  const ownerZh = (side: BaziSourceGuardOrigin["side"]) =>
    side === "家里" ? "从家里出来，算自己的" : side === "外面" ? "从外面出来，有别人的份" : side === "两边" ? "两边都有，一半在外面、一半在自己手上" : "归属说不上";
  const owner: BaziOriginUseCard = {
    key: "owner", kZh: "第 一 件", titleZh: "是谁的",
    leadZh: "家里（日支、时支）出来的算自己的；外面（年支、月支）出来的有别人的份；两边都有是一半一半。",
    linesZh: [
      ...real.map((r) => `${name(r)}：出自${where(r)}——${ownerZh(r.origin!.side)}。`),
      ...empty.map((r) => `${name(r)}：虚透，没有出处，谈不上归谁。`),
    ],
  };

  const size: BaziOriginUseCard = {
    key: "size", kZh: "第 二 件", titleZh: "有多大",
    leadZh: "字的分量受出处的分量所限：只算地支本位（月支 50、时支 48、年支 1、日支 1），多处相加。",
    linesZh: [
      ...real.map((r) => {
        const bs = r.origin!.branches!;
        const total = bs.reduce((n, b) => n + (Number(b.weight) || 0), 0);
        const detail = bs.map((b) => `${ORIGIN_POS_ZH[b.position]}${b.branch} ${b.weight}`).join(" + ");
        return `${name(r)}：${detail}${bs.length > 1 ? ` ＝ ${total}` : ""}——${ORIGIN_TIER_ZH[baziOriginSizeTier(total)]}。`;
      }),
      ...empty.map((r) => `${name(r)}：没有出处，分量算不出，只当一股虚气。`),
    ],
    tailZh: "在外面的出处再大，也是别人的平台；在家里的出处哪怕不大，也是自己拿得稳的。",
  };

  const hit = (r: BaziSourceGuardRow) => moves.filter((mv) => r.origin!.branches!.some((b) => b.position === mv.position && b.branch === mv.branch));
  const moveLines = real.flatMap((r) =>
    hit(r).map((mv) => `${mv.year} 年（${mv.ganzhiZh}）${mv.relationZh}${ORIGIN_POS_ZH[mv.position]}${mv.branch}：动了${name(r)}的出处。`),
  );
  const realCard: BaziOriginUseCard = {
    key: "real", kZh: "第 三 件", titleZh: "是真是虚",
    leadZh: "有出处是真的，立得住；没有出处是虚透，等运岁来填实。看一个字稳不稳，先看它的出处那个地支有没有被冲、被穿。",
    linesZh: [
      ...(real.length ? [`有出处、是真的：${real.map(name).join("、")}。`] : []),
      ...(empty.length ? [`虚透、要等运岁来填实：${empty.map(name).join("、")}。`] : []),
      ...moveLines,
    ],
    ...(moveLines.length ? {} : real.length ? { tailZh: "这份报告的年份范围里，没有流年去冲、穿这几个出处。" } : {}),
  };
  return [owner, size, realCard];
}

/**
 * 本报告特有的章节 / 组 / 小节 / 取法（站长 2026-12-05）：渲染时查这张表，show 为 true 的加一个「特有」小标签，show 为 false 的只登记、不显示。
 * 键的写法：节的 kind（source-guard、points、inside-outside、workings）；原局结构的组写 structure:<组 key>；
 * 图写 figure:<名>；各勾选项里的「可能事件应期」小节写 timing。逐月页、十神解释、联系卡不标。
 */
export const BAZI_DISTINCTIVE = [
  { key: "source-guard", nameZh: "出处 · 源头 · 护卫（庇佑）", show: true },
  { key: "points", nameZh: "承载 · 旺点 · 贵点", show: true },
  { key: "inside-outside", nameZh: "家里 · 家外", show: true },
  { key: "workings", nameZh: "做功与路线图", show: true },
  { key: "structure:hiddenCombine", nameZh: "暗合", show: true },
  { key: "structure:selfCombine", nameZh: "自合", show: true },
  { key: "structure:tomb", nameZh: "墓库及开闭（体库 · 用库）", show: true },
  { key: "figure:branch-force", nameZh: "地支本位的力量", show: true },
  { key: "timing", nameZh: "可能事件应期", show: true },
  // 以下两项只登记、不在报告里出标签（站长 2026-12-05）
  { key: "rule:unstable-combine", nameZh: "不稳定的合 / 相邻优先", show: false },
  { key: "rule:palette-cover", nameZh: "按承载与贵点取色、封面取象配对联", show: false },
] as const;
export type BaziDistinctiveKey = (typeof BAZI_DISTINCTIVE)[number]["key"];
/** 全部登记的 key（含不显示标签的） */
export const BAZI_DISTINCTIVE_KEYS: readonly BaziDistinctiveKey[] = BAZI_DISTINCTIVE.map((d) => d.key);
/** 这个 key 要不要在报告里出「特有」标签：登记了且 show 为 true 才出 */
export function isBaziDistinctive(key: string): boolean {
  return BAZI_DISTINCTIVE.some((d) => d.key === key && d.show);
}
export const BAZI_DISTINCTIVE_LABEL_ZH = "特有";
/** 报告开头的一句固定说明 */
export const BAZI_DISTINCTIVE_NOTE_ZH =
  "标有「特有」的，是这份报告独有的看法：出处、源头、护卫、暗合、自合、家里家外、体库用库、做功路线、承载与贵点、地支本位的力量、应期。";

/**
 * 正文里的亮点 / 警告记号：成文时用这两对记号把关键句包住，版式层渲染成「亮点橙色、警告红色，粗体加底线」。
 * 记号只出现在正文句子里；标题、对联、封面、表头等不加。版式层对不成对、嵌套的记号都会吞掉，不会原样露出。
 */
/** 化解指引（站长 2026-12-05）：某一节正文里有警告记号时，节末出这一行；解法不进报告，联系方式见文末「订制化解析与化解」卡。站长本人的视图不出。 */
export const BAZI_REMEDY_HINT_ZH = "这一节提到的风险有化解的办法，化解法另详析：联系方式见文末（微信）。";
/** 文末联系卡的锚点 id（化解指引链接到这里） */
export const BAZI_CONTACT_ANCHOR_ID = "bz-contact";

export const BAZI_MARK = { goodOpen: "〔亮〕", goodClose: "〔/亮〕", warnOpen: "〔警〕", warnClose: "〔/警〕" } as const;

/**
 * nextHints 的键（与导出 PDF 的节 kind 一致）：imagery 先看这个局、structure 原局结构、points 承载旺点贵点、source-guard 源头护卫、
 * inside-outside 家里家外、workings 做功、topic-<勾选项> 各勾选项主页（如 topic-wealth）、cross 多线合看。
 */
export const BAZI_NEXT_HINT_KEYS = ["imagery", "structure", "points", "source-guard", "inside-outside", "workings", "cross"] as const;

/** 盘面摘要（给结果页顶部展示；不含规则正文） */
export interface BaziChartSummary {
  /** 年月日时 四柱干支 */
  pillars: { year: string; month: string; day: string; hour: string };
  dayMaster: string;
  /** 采用的排盘约定说明（早晚子时、真太阳时、夏令时） */
  conventionsZh: string[];
  /** 本次时段覆盖的年份 */
  years: number[];
  /** 时段内所行大运干支 */
  luckGanzhi: string[];
  /** 原局结构表（函数生成；旧单没有这个字段） */
  natalStructure?: BaziNatalStructure;
  /** 得财得官的途径（引擎逐条判好的说法，一条一行；新版才有）：成文照此写，不得自编 */
  gainToolsZh?: string[];
}

export type BaziDiagnosisStatus = "queued" | "running" | "done" | "failed";

export interface BaziDiagnosisView {
  jobId: string;
  status: BaziDiagnosisStatus;
  span: BaziSpan;
  topics: BaziTopic[];
  /** 实际扣的积分（管理员 / supervisor 为 0） */
  chargedCredits: number;
  chart?: BaziChartSummary;
  /** 开篇总述 */
  introZh?: string;
  /** 报告框架：封面、配色、取象、旺点贵点、做功、合看 */
  frame?: BaziReportFrame;
  sections?: BaziTopicSection[];
  /** 站长专属 · 不属于任何勾选项的内容；非管理员本人的结果里永远没有这个字段 */
  adminOnlyOtherZh?: string[];
  /** 婚姻状况（版式按它取舍感情、子女的写法；旧单没有 = 未提供） */
  marital?: { status: BaziMaritalStatus; singleStage?: BaziSingleStage };
  /** 失败时给用户的业务句（不含模型名与供应商名） */
  errorZh?: string;
  /** 失败是否已全额退回 */
  refunded?: boolean;
}

/** 流式事件（SSE event 名 → data 形状） */
export type BaziDiagnosisStreamEvent =
  | { event: "chart"; data: BaziChartSummary }
  | { event: "stage"; data: { labelZh: string; /** 已完成 / 总共的成文调用数，用于进度条 */ done?: number; total?: number } }
  | { event: "frame"; data: BaziReportFrame }
  | { event: "cover_image"; data: { imageUrl: string } }
  | { event: "delta"; data: { topic: BaziTopic | "intro"; text: string } }
  | { event: "section"; data: BaziTopicSection }
  | { event: "done"; data: BaziDiagnosisView }
  | { event: "error"; data: { messageZh: string; refunded: boolean } };

/**
 * 哪几年出逐月（站长 2026-12-03 拍板）：没有加购逐月 → 不出；加购后时段内每一年都出（一年 12、三年 36、一个大运 120 个月）。
 */
export function baziMonthlyYears(_span: BaziSpan, years: readonly number[], includeMonthly = false): number[] {
  return includeMonthly ? [...years] : [];
}

/** 首页导航与页面路由 */
export const GUOXUE_ROUTE = "/guoxue";
export const GUOXUE_TAB_LABEL_ZH = "国学传统";
