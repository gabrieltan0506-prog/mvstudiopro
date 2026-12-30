import { topicReasonDisplay } from "./platformTopicDisplay";
/**
 * Stage2 选题初选（默认 6 条；超出另计费）与图文笔记页结构、评论钩子、去重、权威落句验收。
 */

import { z } from "zod";
import { xhsGrowthEvidenceSchema } from "./xhsContentEvidenceSchema.js";
import type { PlatformSkillLane } from "./platformSkillRouter.js";

/** 计价「含在基础积分内」的条数（勿与全案默认条数混淆） */
export const PLATFORM_TOPIC_SHORTLIST_DEFAULT = 6;
/** 全案主路径默认条数：小红书主 + B站/抖音辅 → 只出题，用户挑完再扩写 */
export const PLATFORM_TOPIC_SHORTLIST_FULLCASE_COUNT = 20;
/** 单次最多可生成（超出计价默认部分按条另计费）；20–30 条是全案常用档 */
export const PLATFORM_TOPIC_SHORTLIST_MAX = 30;
/** @deprecated 使用 DEFAULT；保留别名避免旧引用断裂 */
export const PLATFORM_TOPIC_SHORTLIST_COUNT = PLATFORM_TOPIC_SHORTLIST_DEFAULT;

export const PLATFORM_TOPIC_EXPAND_MIN = 1;
export const PLATFORM_TOPIC_EXPAND_MAX = 20;

/** 初选按爆款概率排序后，前 N 条标为「优先」——用户先看这几条再决定写不写文案 */
export const PLATFORM_TOPIC_TOP_PICK_COUNT = 5;

/** 小红书评论区生活化钩子：≤3 个汉字/字符，禁止整句预约话术 */
export const PLATFORM_COMMENT_HOOK_MAX_CHARS = 3;

export const PLATFORM_COMMENT_HOOK_EXAMPLES = [
  "想要",
  "求带",
  "慢生活",
  "优雅",
  "收藏",
  "清单",
  "同款",
  "求链",
  "学到了",
  "共鸣",
] as const;

export function clampTopicShortlistCount(raw: unknown): number {
  const n = Math.floor(Number(raw));
  if (!Number.isFinite(n)) return PLATFORM_TOPIC_SHORTLIST_DEFAULT;
  return Math.max(1, Math.min(PLATFORM_TOPIC_SHORTLIST_MAX, n));
}

/**
 * 三档自选时的条数：用户 2026-08-06 定「直出 6 到 8 条」，选项只留这两个。
 * 挑得快、跑得也快；要更多条仍可走旧的 count 参数，计价公式同一套。
 */
export const PLATFORM_TOPIC_SHORTLIST_TIER_COUNTS = [6, 8] as const;

/**
 * 各档每条选题的积分。
 *
 * 卓越档定成 2 积分/条是刻意对齐旧价（基础 12 含 6 条 + 超出 2/条 → 20 条正好 40 积分），
 * 改版不让老用户觉得涨价；优秀档砍到一半当入门，顶级档 3 倍——它的输出单价确实是卓越档的 1.8 倍。
 * 三档毛利都在 90% 以上，65% 底线在这里不是约束（账见 canvas persona-polish-unit-economics）。
 */
export const PLATFORM_TOPIC_SHORTLIST_CREDITS_PER_TOPIC = {
  excellent: 1,
  superb: 2,
  top: 3,
} as const;

export function platformTopicShortlistTierCredits(params: {
  tier: keyof typeof PLATFORM_TOPIC_SHORTLIST_CREDITS_PER_TOPIC;
  count: number;
}): { count: number; perTopic: number; total: number } {
  const count = clampTopicShortlistCount(params.count);
  const perTopic = PLATFORM_TOPIC_SHORTLIST_CREDITS_PER_TOPIC[params.tier];
  return { count, perTopic, total: perTopic * count };
}

/**
 * 免费试跑：让没充值的人先尝到味道，但**只生成看得见的那几条**。
 *
 * 用户 2026-08-06 的口径：头 3 次每次给 2 条明文，之后每天 1 次、每次只给 1 条，
 * 其余位置打码。关键在「不生成」——打码的那些如果照跑，免费池就是纯亏；
 * 打码位只是告诉用户还有多少条在后面，付费才真去跑。
 */
export const PLATFORM_TOPIC_SHORTLIST_FIRST_FREE = 3;
export const PLATFORM_TOPIC_SHORTLIST_DAILY_FREE = 1;
export const PLATFORM_TOPIC_SHORTLIST_FIRST_FREE_TOPICS = 2;
export const PLATFORM_TOPIC_SHORTLIST_DAILY_FREE_TOPICS = 1;

export type PlatformTopicShortlistQuota = {
  usedEver: number;
  usedToday: number;
  /** 这一次能不能免费跑 */
  nextFree: boolean;
  /** 头 3 次里还剩几次 */
  firstFreeLeft: number;
  /** 免费这次真正生成几条（其余打码不生成） */
  freeTopics: number;
};

export function resolvePlatformTopicShortlistQuota(params: {
  usedEver: number;
  usedToday: number;
}): PlatformTopicShortlistQuota {
  const usedEver = Math.max(0, Math.floor(Number(params.usedEver) || 0));
  const usedToday = Math.max(0, Math.floor(Number(params.usedToday) || 0));
  const firstFreeLeft = Math.max(0, PLATFORM_TOPIC_SHORTLIST_FIRST_FREE - usedEver);
  const inFirstBatch = firstFreeLeft > 0;
  const nextFree = inFirstBatch || usedToday < PLATFORM_TOPIC_SHORTLIST_DAILY_FREE;
  return {
    usedEver,
    usedToday,
    nextFree,
    firstFreeLeft,
    freeTopics: inFirstBatch
      ? PLATFORM_TOPIC_SHORTLIST_FIRST_FREE_TOPICS
      : PLATFORM_TOPIC_SHORTLIST_DAILY_FREE_TOPICS,
  };
}

/** 基础价含默认 6 条；超出条数 × extraPerTopic */
export function platformTopicShortlistTotalCredits(params: {
  count: number;
  baseCredits: number;
  extraPerTopic: number;
}): { count: number; included: number; extraCount: number; total: number } {
  const count = clampTopicShortlistCount(params.count);
  const included = PLATFORM_TOPIC_SHORTLIST_DEFAULT;
  const extraCount = Math.max(0, count - included);
  const total = params.baseCredits + extraCount * params.extraPerTopic;
  return { count, included, extraCount, total };
}

export const platformGraphicNotePageSchema = z.object({
  pageIndex: z.number().int().min(1).max(16),
  role: z.enum([
    "cover",
    "audience_pain",
    "scene",
    "inventory_index",
    "detail_card",
    "share_tips",
    "evidence",
    "checklist",
    "save_reason",
    "cta",
  ]),
  headline: z.string().min(2).max(48),
  body: z.string().min(4).max(400),
});

export type PlatformGraphicNotePage = z.infer<typeof platformGraphicNotePageSchema>;

export const platformTopicShortlistItemSchema = z.object({
  videoIdeaId: z.number().int().positive().optional(),
  evidenceBindingVersion: z.literal("topic-v1").optional(),
  xhsGrowthEvidence: xhsGrowthEvidenceSchema.optional(),
  douyinGrowthEvidence: xhsGrowthEvidenceSchema.optional(),
  creationPlatforms: z.array(z.enum(["xiaohongshu", "douyin"])).min(1).max(2).optional(),
  targetPlatform: z.enum(["xiaohongshu", "douyin"]).optional(),
  sourceTopicId: z.string().max(64).optional(),
  id: z.string().min(4).max(64),
  title: z.string().min(4).max(120),
  hookSketch: z.string().min(4).max(4000),
  conveyGoal: z.string().min(4).max(4000),
  skillsUsed: z.array(z.string().min(1).max(80)).min(1).max(16),
  primaryLane: z.enum(["fmcg", "forensic", "crossover", "contrast", "virtual", "default"]),
  formatHint: z.enum(["图文", "短视频"]).default("图文"),
  dedupeKey: z.string().min(1).max(80),
  commentHook: z.string().min(1).max(PLATFORM_COMMENT_HOOK_MAX_CHARS).optional(),
  /** 关联的官方活动 / 话题名（如 #城市漫步指南） */
  linkedCampaigns: z.array(z.string().min(1).max(80)).max(4).optional(),
  /** 创意评分 0–100：选题适配的主观比较，用于排序，不是爆款概率 */
  viralScore: z.number().min(0).max(100).optional(),
  /** 完整的选题适配依据，保留原文供用户展开查看。 */
  viralReason: z.string().optional(),
  /** 评论区热度 0–100：这条发出去大家想不想留言（与 viralScore 分开判断） */
  commentHeat: z.number().min(0).max(100).optional(),
  /** 排序后是否进前 {@link PLATFORM_TOPIC_TOP_PICK_COUNT} */
  isTopPick: z.boolean().optional(),
});

export type PlatformTopicShortlistItem = z.infer<typeof platformTopicShortlistItemSchema>;

export const platformTopicShortlistResponseSchema = z.object({
  topics: z.array(platformTopicShortlistItemSchema).min(1).max(PLATFORM_TOPIC_SHORTLIST_MAX),
  diagnostics: z.record(z.string(), z.unknown()).optional(),
});

const KNOWN_FIGURE_PATTERNS: Array<{ key: string; re: RegExp }> = [
  { key: "苏轼", re: /苏轼|苏东坡|东坡/ },
  { key: "苏辙", re: /苏辙|子由/ },
  { key: "苏洵", re: /苏洵|老泉/ },
  { key: "王安石", re: /王安石|荆公/ },
  { key: "白居易", re: /白居易|香山/ },
  { key: "李白", re: /李白|太白/ },
  { key: "杜甫", re: /杜甫|子美/ },
  { key: "韩愈", re: /韩愈/ },
  { key: "柳宗元", re: /柳宗元/ },
  { key: "欧阳修", re: /欧阳修/ },
  { key: "曾巩", re: /曾巩/ },
  { key: "刘禹锡", re: /刘禹锡/ },
  { key: "李清照", re: /李清照/ },
  { key: "庄子", re: /庄子|南华/ },
  { key: "黄帝内经", re: /黄帝内经|内经/ },
];

const MOTIF_PATTERNS: Array<{ key: string; re: RegExp }> = [
  { key: "深夜高压", re: /深夜.?高压|高压.?深夜|凌晨一点|凌晨1点|工作群.*心脏|重金属摇滚/ },
  { key: "越休息越累", re: /越休息越累|休息越累|越躺越累/ },
  { key: "饭局应酬", re: /饭局|应酬|劝酒/ },
  { key: "头等舱时差", re: /头等舱|十二时区|时差|血液.*变粘/ },
  { key: "雪糕配料", re: /雪糕|冰淇淋|配料表|添加糖/ },
];

/** 从标题/钩子提炼去重键：优先人物，其次母题，否则标题归一化前 24 字 */
export function deriveTopicDedupeKey(title: string, extra = ""): string {
  const text = `${title}\n${extra}`;
  for (const p of KNOWN_FIGURE_PATTERNS) {
    if (p.re.test(text)) return `figure:${p.key}`;
  }
  for (const p of MOTIF_PATTERNS) {
    if (p.re.test(text)) return `motif:${p.key}`;
  }
  const norm = title.replace(/\s+/g, "").replace(/[，。！？、：；""''（）()【】\[\]·…]/g, "").slice(0, 24);
  return `title:${norm.toLowerCase() || "empty"}`;
}

export function normalizeCommentHook(raw: unknown): string {
  let s = String(raw ?? "")
    .replace(/[^\u4e00-\u9fffA-Za-z0-9]/g, "")
    .trim();
  if (!s) return "想要";
  // 整句预约话术 → 压成生活词
  if (/预约|诊断通话|私信我|领清单|咨询我|点主页/.test(String(raw ?? ""))) {
    return "想要";
  }
  if (s.length > PLATFORM_COMMENT_HOOK_MAX_CHARS) {
    s = s.slice(0, PLATFORM_COMMENT_HOOK_MAX_CHARS);
  }
  return s || "想要";
}

export function normalizeCommentHooksList(raw: unknown): string[] {
  const arr = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
      ? raw.split(/[,，、/\s]+/)
      : [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const x of arr) {
    const h = normalizeCommentHook(x);
    if (seen.has(h)) continue;
    seen.add(h);
    out.push(h);
    if (out.length >= 4) break;
  }
  if (out.length === 0) out.push("想要");
  return out;
}

/** 权威一句：科普/fmcg 正文验收 */
const AUTHORITY_CITE_RE =
  /按[《「]?[^》」\n]{2,40}[》」]?|中国居民膳食指南|健康中国|世卫组织|WHO|GB\s?\d+|营养学会|身体活动指南|睡眠健康|默沙东|MSD\s*Manual|MedlinePlus|Cleveland Clinic|克利夫兰|CardioSmart|Radiopaedia|Innerbody|Zygote Body|msdmanuals\.cn|medlineplus\.gov|clevelandclinic\.org|cardiosmart\.org|radiopaedia\.org|innerbody\.com|zygotebody\.com/i;

export function textHasAuthorityCite(text: string): boolean {
  return AUTHORITY_CITE_RE.test(String(text || ""));
}

export function ensureAuthorityCiteInCopy(params: {
  copywriting: string;
  lane: PlatformSkillLane | string;
  force?: boolean;
}): { copywriting: string; patched: boolean } {
  const need =
    params.force === true ||
    params.lane === "fmcg" ||
    /科普|配料|膳食|标签|畅销/.test(params.copywriting);
  if (!need) return { copywriting: params.copywriting, patched: false };
  if (textHasAuthorityCite(params.copywriting)) {
    return { copywriting: params.copywriting, patched: false };
  }
  const cite =
    "按《中国居民膳食指南（2022）》建议：成人添加糖最好控制在每天 25 克以内——先把这一条当成生活账本，而不是恐吓。";
  const base = String(params.copywriting || "").trim();
  const merged = base ? `${base}\n\n${cite}` : cite;
  return { copywriting: merged, patched: true };
}

/** 排序权重：爆款概率为主，评论区热度为辅 */
export const PLATFORM_TOPIC_COMMENT_HEAT_WEIGHT = 0.3;

/**
 * 按主观创意分与讨论潜力排序，优先项不超过三分之一或五条；缺分、低分、边界同分与残缺草稿不强推。
 * 没给分的按 50 处理，保持原有相对顺序（稳定排序）。
 */
export function rankTopicShortlistByViralScore<
  T extends { viralScore?: number; commentHeat?: number; isTopPick?: boolean; viralReason?: string; conveyGoal?: string; hookSketch?: string },
>(items: T[], topCount = PLATFORM_TOPIC_TOP_PICK_COUNT): Array<T & { isTopPick: boolean }> {
  const scored = items.map((item, index) => {
    const viral = Number.isFinite(Number(item.viralScore)) ? Number(item.viralScore) : 50;
    const heat = Number.isFinite(Number(item.commentHeat)) ? Number(item.commentHeat) : 50;
    return {
      item,
      index,
      score: viral * (1 - PLATFORM_TOPIC_COMMENT_HEAT_WEIGHT) + heat * PLATFORM_TOPIC_COMMENT_HEAT_WEIGHT,
    };
  });
  scored.sort((a, b) => (b.score - a.score) || (a.index - b.index));
  // 小批次最多推荐三分之一；缺分或低分不能因排在前面就成为推荐。
  const limit = Math.min(topCount, Math.max(1, Math.ceil(items.length / 3)));
  return scored.map(({ item, score }, i) => ({ ...item,
    isTopPick: i < limit && typeof item.viralScore === "number" && score >= 65 &&
      (scored[limit] == null || score > scored[limit].score) &&
      ![item.viralReason, item.conveyGoal, item.hookSketch].some(value => value != null && topicReasonDisplay(value).incomplete),
  }));
}

/**
 * 同批初选硬去重：同一 dedupeKey 只留第一条；可选排除已展示标题。
 */
export function dedupeTopicShortlist<T extends { title: string; dedupeKey?: string; hookSketch?: string }>(
  items: T[],
  opts?: { existingTitles?: string[]; max?: number },
): T[] {
  const max = opts?.max ?? PLATFORM_TOPIC_SHORTLIST_DEFAULT;
  const existing = new Set(
    (opts?.existingTitles || []).map((t) =>
      t.replace(/\s+/g, "").trim().toLowerCase().slice(0, 40),
    ),
  );
  const usedKeys = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    if (out.length >= max) break;
    const titleNorm = String(item.title || "")
      .replace(/\s+/g, "")
      .trim()
      .toLowerCase()
      .slice(0, 40);
    if (titleNorm && existing.has(titleNorm)) continue;
    const key =
      String(item.dedupeKey || "").trim() ||
      deriveTopicDedupeKey(item.title, item.hookSketch || "");
    if (usedKeys.has(key)) continue;
    usedKeys.add(key);
    if (titleNorm) existing.add(titleNorm);
    out.push({ ...item, dedupeKey: key } as T);
  }
  return out;
}

/** Skill Master 只读说明（UI 展示，不可改算法） */
export const PLATFORM_SKILL_MASTER_READONLY = {
  title: "Skill 自动路由总管（只读）",
  summary:
    "勾选 = 允许池，不是全灌。生成时默认 auto：先挂核心 Skill，再按选题互斥分配 specialty 赛道（virtual / fmcg / forensic / crossover / contrast）；同批 specialty 不重复。视频向另挂 director-craft + JSON 导演中台（Seedance/漫剧/反推仅 /canvas）。",
  coreIds: [
    "hook-solution-cta",
    "review-safe-voice",
    "vivid-anti-boring",
    "cover-stop-scroll",
    "platform-native",
    "cultural-diversity",
    "lifestyle-diversity",
  ],
  lanes: [
    {
      id: "virtual",
      label: "小红书虚拟资料店",
      skills: "xhs-virtual-goods · xhs-collectible-note · cover-stop-scroll · json-director-middleware",
    },
    { id: "fmcg", label: "畅销品痛点科普", skills: "4season-fmcg-popsci · label-debunk · authority · monetize" },
    { id: "forensic", label: "法医视角·还怎么活", skills: "forensic-life-lens · authority · medical-resource-library" },
    {
      id: "crossover",
      label: "跨界机制拟人/医学资源",
      skills: "crossover-popsci · medical-resource-library · authority",
    },
    { id: "contrast", label: "身份反差高潮", skills: "contrast-reversal-climax" },
    { id: "default", label: "默认生活向", skills: "batch-arc-engagement + 核心" },
  ],
  shortlistHint:
    "选题生成默认 6 条（每条标明 skillsUsed 与 conveyGoal）；超出 6 条按条另计费。勾选后扩写正式文案+可发图文页，避免开盲盒。",
} as const;

/** 标题像合集/清单/N场 → 走 m1 式总览墙+细卡 */
export function prefersInventoryGraphicNote(title: string, hook?: string): boolean {
  const t = `${title} ${hook || ""}`;
  return /合集|清单|不可错过|N场|\d+\s*场|免费|看展|市集|周末去哪|好去处/.test(t);
}

export function buildGraphicNotePagesFromBlueprint(bp: {
  title?: string;
  hook?: string;
  copywriting?: string;
  commentHook?: string;
}): PlatformGraphicNotePage[] {
  const title = String(bp.title || "今日笔记").slice(0, 40);
  const hook = String(bp.hook || title).slice(0, 48);
  const body = String(bp.copywriting || "").trim();
  const chunks = body
    ? body
        .split(/\n+/)
        .map((s) => s.trim())
        .filter((s) => s.length > 8)
        .slice(0, 8)
    : [];
  const tip1 = chunks[0] || "在这里我先分享一些可立刻用的对照动作，不求一次讲完。";
  const tip2 = chunks[1] || "把场景钉死：什么人、什么时刻、差在哪一口体感。";
  const tip3 = chunks[2] || "收束前给一句可追溯依据，再落到本周能做的小动作。";
  const hookWord = normalizeCommentHook(bp.commentHook || "想要");

  if (prefersInventoryGraphicNote(title, hook)) {
    return [
      {
        pageIndex: 1,
        role: "cover",
        headline: hook.slice(0, 28),
        body: `${title}｜大数字场次或结果钉 + 价值钉（免费/低成本/可对照）`.slice(0, 220),
      },
      {
        pageIndex: 2,
        role: "audience_pain",
        headline: "为什么现在值得存",
        body: tip1.slice(0, 220),
      },
      {
        pageIndex: 3,
        role: "inventory_index",
        headline: "编号总览墙",
        body: (chunks[1] || "① 名称 📍地点 📅窗口 ② … ③ …（可截图）").slice(0, 220),
      },
      {
        pageIndex: 4,
        role: "detail_card",
        headline: "细卡① 看点钉子",
        body: (chunks[2] || "档期｜门槛（免费免约/票价）｜一句量感或稀缺钉子").slice(0, 220),
      },
      {
        pageIndex: 5,
        role: "detail_card",
        headline: "细卡② 看点钉子",
        body: (chunks[3] || "同馆可打包双展/三连展；每卡只钉一个结果").slice(0, 220),
      },
      {
        pageIndex: 6,
        role: "detail_card",
        headline: "细卡③ 看点钉子",
        body: (chunks[4] || "件数/国宝/沉浸空间——数字可截").slice(0, 220),
      },
      {
        pageIndex: 7,
        role: "share_tips",
        headline: "在这里我先分享一些",
        body: tip3.slice(0, 220),
      },
      {
        pageIndex: 8,
        role: "checklist",
        headline: "本周可执行清单",
        body: (chunks[5] || "① 锁定一场/一个动作 ② 记下窗口 ③ 周末对照打卡").slice(0, 220),
      },
      {
        pageIndex: 9,
        role: "save_reason",
        headline: "为什么值得收藏",
        body: "下周还能照着约；收藏>点赞才是工具帖。页数够、栏位齐才有存档价值。",
      },
      {
        pageIndex: 10,
        role: "cta",
        headline: `评论区扣「${hookWord}」`,
        body: `评论「${hookWord}」领取更细对照；主页可约深度交流（不问病史、不做诊疗承诺）。`,
      },
    ];
  }

  return [
    { pageIndex: 1, role: "cover", headline: hook.slice(0, 28), body: `适合谁 + 解决什么：${title}` },
    {
      pageIndex: 2,
      role: "audience_pain",
      headline: "先对上号的痛点",
      body: tip1.slice(0, 220),
    },
    {
      pageIndex: 3,
      role: "scene",
      headline: "真实场景对照",
      body: tip2.slice(0, 220),
    },
    {
      pageIndex: 4,
      role: "share_tips",
      headline: "在这里我先分享一些",
      body: tip3.slice(0, 220),
    },
    {
      pageIndex: 5,
      role: "evidence",
      headline: "依据与算账",
      body: (chunks[3] || "用公开指南的一句原则对照你的日常账本，不搞论文墙。").slice(0, 220),
    },
    {
      pageIndex: 6,
      role: "checklist",
      headline: "本周可执行清单",
      body: (chunks[4] || "① 固定一个对照动作 ② 记一次体感 ③ 下周只改一件事。").slice(0, 220),
    },
    {
      pageIndex: 7,
      role: "save_reason",
      headline: "为什么值得收藏",
      body: "页数够用才能当周对照；太短一眼看完就没存档价值。建议截图留作本周自评。",
    },
    {
      pageIndex: 8,
      role: "cta",
      headline: `评论区扣「${hookWord}」`,
      body: `想继续聊专属节律，评论「${hookWord}」；主页可约深度交流（不问病史、不做诊疗承诺）。`,
    },
  ];
}

/** 扩写引擎单一真源（2026-08-15 审查返工：前端/路由/worker 各自 fallback 到 kimi 导致经济档不可达） */
export const PLATFORM_TOPIC_EXPAND_ENGINES = ["glm-5.3-flashx", "qwen3.8-max", "deepseek-v4"] as const;
export type PlatformTopicExpandEngineId = (typeof PLATFORM_TOPIC_EXPAND_ENGINES)[number];

/** 任意输入归一化为合法引擎 id；未知值回落稳定档。前端 select/路由入参/worker 三处必须共用本函数。 */
export function normalizePlatformTopicExpandEngine(raw: unknown): PlatformTopicExpandEngineId {
  const t = String(raw || "").trim();
  return (PLATFORM_TOPIC_EXPAND_ENGINES as readonly string[]).includes(t)
    ? (t as PlatformTopicExpandEngineId)
    : "glm-5.3-flashx";
}
