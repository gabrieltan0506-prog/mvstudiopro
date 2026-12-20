import { z } from "zod";

/**
 * 低粉高赞名单的共享契约（前后端共用）。
 * 只读已采集数据，不触发任何外部请求。粉丝数缺失的条目不参与低粉判定，只计数，禁止估算。
 */
export const lowFanPlatformValues = ["douyin", "xiaohongshu", "bilibili", "weixin_channels", "tiktok"] as const;
export const lowFanPlatformSchema = z.enum(lowFanPlatformValues);
export type LowFanPlatform = z.infer<typeof lowFanPlatformSchema>;

export const lowFanConfigSchema = z.object({
  /** 严格档：粉丝数低于此值。 */
  maxFollowers: z.number().int().min(100).max(10_000_000).default(40_000),
  /** 放宽档：严格档不足时放宽到此值；小于 maxFollowers 时按 maxFollowers 处理。 */
  relaxFollowers: z.number().int().min(100).max(10_000_000).default(60_000),
  minLikes: z.number().int().min(0).max(100_000_000).default(1_000),
  /** 滚动时间窗（上海日历日），不写死年份。 */
  windowDays: z.number().int().min(1).max(365).default(30),
  poolSize: z.number().int().min(1).max(200).default(40),
  /** none：不足不补；likes：按点赞补满，补进来的条目标为 filled。 */
  fillMode: z.enum(["none", "likes"]).default("none"),
});
export type LowFanConfig = z.infer<typeof lowFanConfigSchema>;
export const LOW_FAN_DEFAULTS: LowFanConfig = lowFanConfigSchema.parse({});

/**
 * 预设赛道（可多选）：标题或标签命中任一已选赛道的任一关键词即算；与自由关键词同时用时两者都要满足。
 * 每个关键词按 matchesLowFanKeyword 的规则比对（短语内各词都要命中、纯英数词要求词边界）。
 * 含少量英文词，因为目前有粉丝数的外部平台以英文内容为主。
 */
export const LOW_FAN_TRACKS = [
  { id: "health", label: "健康养生", keywords: ["养生", "食疗", "中医", "调理", "体质", "睡眠", "熬夜", "健康", "wellness"] },
  { id: "women", label: "女性健康", keywords: ["痛经", "经期", "月经", "姨妈", "备孕", "更年期", "气血", "period cramps", "pms"] },
  { id: "medical", label: "医学科普", keywords: ["科普", "医生", "医学", "体检", "血压", "血糖", "心血管", "防癌", "doctor"] },
  { id: "food", label: "美食食谱", keywords: ["食谱", "做法", "家常菜", "早餐", "减脂餐", "便当", "一人食", "煲汤", "recipe", "meal prep", "cooking"] },
  { id: "fitness", label: "健身瑜伽", keywords: ["健身", "瑜伽", "拉伸", "减脂", "塑形", "跑步", "体态", "workout", "yoga", "stretch"] },
  { id: "parenting", label: "母婴育儿", keywords: ["育儿", "宝宝", "辅食", "孕期", "带娃", "亲子", "parenting", "toddler"] },
  { id: "relationship", label: "情感关系", keywords: ["情感", "恋爱", "婚姻", "情侣", "分手", "相处", "relationship", "dating"] },
  { id: "growth", label: "心理成长", keywords: ["心理", "情绪", "焦虑", "内耗", "自律", "成长", "mindset", "anxiety"] },
  { id: "career", label: "职场副业", keywords: ["职场", "副业", "面试", "升职", "创业", "搞钱", "career", "side hustle"] },
  { id: "ai", label: "AI工具", keywords: ["ai", "人工智能", "智能体", "提示词", "大模型", "aigc", "数字人"] },
  { id: "beauty", label: "美妆护肤", keywords: ["护肤", "化妆", "美妆", "防晒", "抗老", "skincare", "makeup"] },
  { id: "home", label: "家居生活", keywords: ["收纳", "家居", "装修", "租房", "清洁", "home decor", "organizing"] },
] as const;
export const lowFanTrackIdSchema = z.enum(LOW_FAN_TRACKS.map(track => track.id) as [
  (typeof LOW_FAN_TRACKS)[number]["id"], ...(typeof LOW_FAN_TRACKS)[number]["id"][]]);
export type LowFanTrackId = z.infer<typeof lowFanTrackIdSchema>;

export const lowFanQuerySchema = z.object({
  platform: lowFanPlatformSchema,
  keyword: z.string().trim().max(50).optional(),
  tracks: z.array(lowFanTrackIdSchema).max(LOW_FAN_TRACKS.length).optional(),
  config: lowFanConfigSchema.partial().optional(),
});
export type LowFanQuery = z.infer<typeof lowFanQuerySchema>;

export type LowFanSource = "native" | "external";
export type LowFanRow = {
  id: string;
  platform: LowFanPlatform;
  source: LowFanSource;
  title: string;
  author?: string;
  url?: string;
  coverUrl?: string;
  publishedAt?: string;
  likes?: number;
  followers?: number;
  comments?: number;
  shares?: number;
  favorites?: number;
  /** 命中的已选赛道 id（只在查询选了赛道时有）。 */
  tracks?: LowFanTrackId[];
};
export type LowFanTier = "strict" | "relaxed" | "filled";
export type LowFanItem = LowFanRow & { tier: LowFanTier };
export type LowFanStats = {
  scanned: number;
  inWindow: number;
  /** 通过关键词与赛道筛选的条数（都没选时等于扫描条数）。 */
  keywordMatched: number;
  withFollowers: number;
  missingFollowers: number;
  strict: number;
  relaxed: number;
  filled: number;
};
export type LowFanResult = {
  items: LowFanItem[];
  stats: LowFanStats;
  config: LowFanConfig;
  generatedAt: string;
  /** 扫描因超时或上限提前结束时为 true。 */
  truncated: boolean;
};

/** 字段体检：只回字段路径、出现次数与值类型，不回任何内容。 */
export type LowFanFieldCensus = {
  samples: number;
  paths: Array<{ platform: string; path: string; count: number; types: string[] }>;
};

/* ───────────────────────── 纯函数：时间窗、粉丝判定、关键词、选择器 ───────────────────────── */

const DAY_MS = 86_400_000;
const SHANGHAI_OFFSET_MS = 8 * 3600_000;

/** 上海日历日滚动窗口的起点（含当天，共 windowDays 天）；写法同 recentGuaikeiItems。 */
export function lowFanWindowStart(windowDays: number, now = Date.now()) {
  const today = Math.floor((now + SHANGHAI_OFFSET_MS) / DAY_MS) * DAY_MS - SHANGHAI_OFFSET_MS;
  return today - (Math.max(1, Math.floor(windowDays)) - 1) * DAY_MS;
}

/**
 * 发布时间转毫秒；认不出的返回 NaN（不猜时区）。
 * 接受：10/13 位纪元数字、带时区的 ISO 时间、纯日期（按上海当日 00:00）。不带时区的「日期+时刻」拒绝。
 */
export function parseLowFanPublishedAt(raw: unknown): number {
  if (typeof raw === "number") return Number.isFinite(raw) && raw > 0 ? (raw < 1e12 ? raw * 1000 : raw) : NaN;
  if (typeof raw !== "string") return NaN;
  const text = raw.trim();
  if (/^\d{10}$/.test(text)) return Number(text) * 1000;
  if (/^\d{13}$/.test(text)) return Number(text);
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return Date.parse(`${text}T00:00:00+08:00`);
  if (/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:?\d{2})$/.test(text)) return Date.parse(text);
  return NaN;
}

export function isInLowFanWindow(publishedAt: unknown, windowDays: number, now = Date.now()) {
  const at = parseLowFanPublishedAt(publishedAt);
  return Number.isFinite(at) && at >= lowFanWindowStart(windowDays, now) && at <= now;
}

/** 粉丝数只认真实的正整数；0、负数、小数、字符串一律视为未知，禁止用其他数字估算。 */
export function hasLowFanFollowers(row: Pick<LowFanRow, "followers">): row is LowFanRow & { followers: number } {
  return typeof row.followers === "number" && Number.isSafeInteger(row.followers) && row.followers > 0;
}
const hasLikes = (row: LowFanRow): row is LowFanRow & { likes: number } =>
  typeof row.likes === "number" && Number.isFinite(row.likes) && row.likes >= 0;

/** 放宽档的实际粉丝上限：relaxFollowers 小于 maxFollowers 时按 maxFollowers。 */
export function lowFanRelaxLimit(config: Pick<LowFanConfig, "maxFollowers" | "relaxFollowers">) {
  return Math.max(config.maxFollowers, config.relaxFollowers);
}

/** 单条可进的最高档：strict / relaxed / null（只能被补满或不入选）。 */
export function lowFanEligibleTier(row: LowFanRow, config: LowFanConfig): "strict" | "relaxed" | null {
  if (!hasLowFanFollowers(row) || !hasLikes(row) || row.likes < config.minLikes) return null;
  if (row.followers < config.maxFollowers) return "strict";
  if (row.followers < lowFanRelaxLimit(config)) return "relaxed";
  return null;
}

/** 同一 id 的两份记录取哪份：先看有无粉丝数，再看有无封面，再看点赞多少，最后保留先到的。 */
export function preferLowFanRow(current: LowFanRow, incoming: LowFanRow): LowFanRow {
  const score = (row: LowFanRow) => (hasLowFanFollowers(row) ? 2 : 0) + (row.coverUrl ? 1 : 0);
  const a = score(current), b = score(incoming);
  if (a !== b) return b > a ? incoming : current;
  const likesA = hasLikes(current) ? current.likes : -1, likesB = hasLikes(incoming) ? incoming.likes : -1;
  return likesB > likesA ? incoming : current;
}

/** 档内排序：点赞降序，同赞按 id。 */
export function compareLowFanRows(a: LowFanRow, b: LowFanRow) {
  const likesA = hasLikes(a) ? a.likes : -1, likesB = hasLikes(b) ? b.likes : -1;
  return likesB - likesA || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

export type LowFanSelection = {
  items: LowFanItem[];
  stats: Omit<LowFanStats, "scanned" | "keywordMatched">;
};

/**
 * 低粉高赞选择器（纯函数）。
 * - 只看上海日历滚动窗内、有发布时间的条目；同 id 只留一条（优先有粉丝数、有封面）。
 * - strict：粉丝为正整数且 < maxFollowers，点赞 ≥ minLikes；不足 poolSize 时放宽到 < max(maxFollowers, relaxFollowers)。
 * - 粉丝数未知的条目不进 strict/relaxed，只计入 missingFollowers。
 * - fillMode=likes 时按点赞补满，补进来的标 filled（可能粉丝未知或偏高）；none 时不足就不足。
 */
export function selectLowFanHighLike(rows: LowFanRow[], config: LowFanConfig, now = Date.now()): LowFanSelection {
  const unique = new Map<string, LowFanRow>();
  for (const row of rows) {
    if (!row || typeof row.id !== "string" || !row.id) continue;
    if (!isInLowFanWindow(row.publishedAt, config.windowDays, now)) continue;
    const prior = unique.get(row.id);
    unique.set(row.id, prior ? preferLowFanRow(prior, row) : row);
  }
  const all = Array.from(unique.values());
  let withFollowers = 0;
  const strict: LowFanRow[] = [], relaxed: LowFanRow[] = [];
  for (const row of all) {
    if (hasLowFanFollowers(row)) withFollowers++;
    const tier = lowFanEligibleTier(row, config);
    if (tier === "strict") strict.push(row);
    else if (tier === "relaxed") relaxed.push(row);
  }
  strict.sort(compareLowFanRows); relaxed.sort(compareLowFanRows);
  const items: LowFanItem[] = strict.slice(0, config.poolSize).map(row => ({ ...row, tier: "strict" as const }));
  if (items.length < config.poolSize) {
    for (const row of relaxed.slice(0, config.poolSize - items.length)) items.push({ ...row, tier: "relaxed" });
  }
  if (config.fillMode === "likes" && items.length < config.poolSize) {
    const chosen = new Set(items.map(item => item.id));
    const rest = all.filter(row => !chosen.has(row.id) && hasLikes(row)).sort(compareLowFanRows);
    for (const row of rest.slice(0, config.poolSize - items.length)) items.push({ ...row, tier: "filled" });
  }
  const count = (tier: LowFanTier) => items.filter(item => item.tier === tier).length;
  return {
    items,
    stats: { inWindow: all.length, withFollowers, missingFollowers: all.length - withFollowers,
      strict: count("strict"), relaxed: count("relaxed"), filled: count("filled") },
  };
}

// 用构造函数写 Unicode 属性类，避开编译目标对正则 u 旗标的限制。
const LOW_FAN_PUNCTUATION = new RegExp("[^\\p{L}\\p{N}\\p{M}\\s+#]", "gu");

/** 关键词正规化：NFKC、小写、标点换成空格（保留 + 与 #），合并空白。 */
export function normalizeLowFanKeyword(value: string) {
  return String(value ?? "").normalize("NFKC").toLowerCase()
    .replace(LOW_FAN_PUNCTUATION, " ")
    .replace(/\s+/g, " ").trim();
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * 标题/标签是否命中关键词。关键词按空白拆词，所有词都要命中（可分别落在标题或不同标签）。
 * 纯英数词（可含 + #）要求词边界，避免 ai 命中 paid；含中文等其他文字的词做子字串比对（忽略空白与标点）。
 * 关键词正规化后为空时视为不过滤。
 */
export function matchesLowFanKeyword(title: string, tags: readonly string[] | undefined, keyword: string | undefined) {
  const matcher = compileLowFanKeyword(keyword);
  return !matcher || matcher(prepareLowFanText(title, tags));
}

/** 标题与标签正规化一次，供多个关键词重复比对。 */
export type LowFanPreparedText = { segments: string[]; compact: string[] };
export function prepareLowFanText(title: string, tags: readonly string[] | undefined): LowFanPreparedText {
  const segments = [title, ...(tags ?? [])].map(text => normalizeLowFanKeyword(String(text ?? ""))).filter(Boolean);
  return { segments, compact: segments.map(text => text.replace(/\s+/g, "")) };
}

/** 关键词预编译成比对函数；正规化后为空返回 null（不过滤）。规则同 matchesLowFanKeyword。 */
export function compileLowFanKeyword(keyword: string | undefined): ((text: LowFanPreparedText) => boolean) | null {
  const tokens = normalizeLowFanKeyword(keyword ?? "").split(" ").filter(Boolean);
  if (!tokens.length) return null;
  const tests = tokens.map(token => {
    if (/^[a-z0-9+#]+$/.test(token)) {
      const pattern = new RegExp(`(?<![a-z0-9])${escapeRegExp(token)}(?![a-z0-9])`);
      return (text: LowFanPreparedText) => text.segments.some(segment => pattern.test(segment));
    }
    return (text: LowFanPreparedText) => text.compact.some(segment => segment.includes(token));
  });
  return text => tests.every(test => test(text));
}

/**
 * 赛道比对器：返回命中的已选赛道 id（按 LOW_FAN_TRACKS 顺序）；没选赛道返回 null（不过滤）。
 * 赛道之间、同一赛道的关键词之间都是「或」。
 */
export function compileLowFanTracks(trackIds: readonly string[] | undefined): ((text: LowFanPreparedText) => LowFanTrackId[]) | null {
  const wanted = new Set(trackIds ?? []);
  const tracks = LOW_FAN_TRACKS.filter(track => wanted.has(track.id)).map(track => ({
    id: track.id as LowFanTrackId,
    matchers: track.keywords.map(word => compileLowFanKeyword(word)).filter((m): m is NonNullable<typeof m> => m !== null),
  }));
  if (!tracks.length) return null;
  return text => tracks.filter(track => track.matchers.some(match => match(text))).map(track => track.id);
}
