/**
 * 低粉高赞卡片（/platform 管理员区）的纯逻辑：表单草稿、查询闸门、格式化、复制文本组装。
 * 只读已采集数据，不触发外部请求、不扣费。组件只负责渲染，逻辑都放这里便于单测（vitest 环境为 node）。
 */
import {
  LOW_FAN_DEFAULTS,
  lowFanPlatformValues,
  lowFanQuerySchema,
  type LowFanConfig,
  type LowFanItem,
  type LowFanPlatform,
  type LowFanQuery,
  type LowFanSource,
  type LowFanStats,
  type LowFanTier,
} from "@shared/lowFanHighLike";

export const LOW_FAN_PLATFORM_LABELS: Record<LowFanPlatform, string> = {
  douyin: "抖音",
  xiaohongshu: "小红书",
  bilibili: "B站",
  weixin_channels: "视频号",
  tiktok: "TikTok",
};

export const LOW_FAN_PLATFORM_OPTIONS = lowFanPlatformValues.map((value) => ({
  value,
  label: LOW_FAN_PLATFORM_LABELS[value],
}));

export const LOW_FAN_TIER_LABELS: Record<LowFanTier, string> = {
  strict: "严格",
  relaxed: "放宽",
  filled: "补满",
};

export const LOW_FAN_SOURCE_LABELS: Record<LowFanSource, string> = {
  native: "原生采集",
  external: "外部采集",
};

/** 缺粉丝数占比达到此值时提示「名单可能很短」。 */
export const LOW_FAN_MISSING_FOLLOWERS_WARN_RATIO = 0.5;

export type LowFanDraft = {
  platform: LowFanPlatform;
  keyword: string;
  config: LowFanConfig;
};

export function createLowFanDraft(): LowFanDraft {
  return { platform: lowFanPlatformValues[0], keyword: "", config: { ...LOW_FAN_DEFAULTS } };
}

export type LowFanBuildResult = { ok: true; input: LowFanQuery } | { ok: false; message: string };

const CONFIG_FIELD_LABELS: Record<string, string> = {
  maxFollowers: "粉丝上限",
  relaxFollowers: "放宽上限",
  minLikes: "最低点赞",
  windowDays: "时间窗天数",
  poolSize: "名单条数",
  fillMode: "不足时补满",
  keyword: "关键词",
  platform: "平台",
};

/**
 * 按「查询」时才调用：把草稿转成请求参数并按共享契约校验。
 * 关键词空白时不传；数值不合法时返回中文说明，不发请求。
 */
export function buildLowFanQueryInput(draft: LowFanDraft): LowFanBuildResult {
  const keyword = draft.keyword.trim();
  const candidate = {
    platform: draft.platform,
    ...(keyword ? { keyword } : {}),
    config: { ...draft.config },
  };
  const parsed = lowFanQuerySchema.safeParse(candidate);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const field = String(issue?.path[issue.path.length - 1] ?? "");
    const label = CONFIG_FIELD_LABELS[field] || "查询条件";
    return { ok: false, message: `${label}填写不正确，请检查后再查询` };
  }
  return { ok: true, input: parsed.data };
}

/** 查询闸门：只有点过「查询」（submitted 非空）才允许发请求。 */
export function lowFanQueryEnabled(submitted: LowFanQuery | null): boolean {
  return submitted !== null;
}

/** 数字输入框转整数；空或非数字时保留原值，避免输入过程中被清零。 */
export function parseLowFanIntInput(raw: string, previous: number): number {
  const trimmed = raw.trim();
  if (!trimmed) return previous;
  const value = Number(trimmed);
  return Number.isFinite(value) ? Math.trunc(value) : previous;
}

/** 粉丝、点赞展示：缺失为「-」，万以上用「万」，亿以上用「亿」。 */
export function formatLowFanCount(value?: number | null): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "-";
  const abs = Math.abs(value);
  const trim = (n: number) => n.toFixed(1).replace(/\.0$/, "");
  if (abs >= 100_000_000) return `${trim(value / 100_000_000)}亿`;
  if (abs >= 10_000) return `${trim(value / 10_000)}万`;
  return String(Math.trunc(value));
}

/** 发布时间按上海时区显示为 YYYY-MM-DD HH:mm；缺失或无法解析时显示「-」或原文。 */
export function formatLowFanPublishedAt(value?: string | null): string {
  if (!value) return "-";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return String(value);
  const parts = new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const map = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${map.year}-${map.month}-${map.day} ${map.hour}:${map.minute}`;
}

/** 缺粉丝数比例高时的说明；比例不高或无数据时返回 null。 */
export function lowFanMissingFollowersNotice(stats: LowFanStats): string | null {
  const base = stats.withFollowers + stats.missingFollowers;
  if (base <= 0 || stats.missingFollowers <= 0) return null;
  if (stats.missingFollowers / base < LOW_FAN_MISSING_FOLLOWERS_WARN_RATIO) return null;
  return "该平台目前多数内容没有粉丝数，名单可能很短";
}

export function lowFanTruncatedNotice(truncated: boolean): string | null {
  return truncated ? "本次扫描提前结束，结果不完整，可缩小时间窗或稍后再查" : null;
}

/** 空名单时的说明，按统计给出最可能的原因。 */
export function lowFanEmptyNotice(stats: LowFanStats): string {
  if (stats.scanned === 0) return "该平台暂无已采集内容";
  if (stats.inWindow === 0) return "时间窗内没有内容，可放大时间窗天数";
  if (stats.withFollowers === 0) return "时间窗内的内容都没有粉丝数，暂时无法做低粉判定";
  return "没有符合条件的内容，可提高粉丝上限、降低最低点赞或开启按点赞补满";
}

/** 查询失败文案：只给业务说明，不透传原始错误。 */
export function describeLowFanError(error: unknown): string {
  const code = (error as { data?: { code?: string } } | null | undefined)?.data?.code;
  if (code === "FORBIDDEN" || code === "UNAUTHORIZED") return "仅管理员可查看低粉高赞名单";
  if (code === "BAD_REQUEST") return "查询条件不正确，请检查后再查询";
  if (code === "TIMEOUT") return "查询超时，请缩小时间窗或稍后重试";
  if (code === "TOO_MANY_REQUESTS") return "名单查询繁忙，请稍后再试";
  if (code === "PRECONDITION_FAILED") return "采集库暂不可读，请稍后再试";
  return "查询没成功，请稍后重试";
}

/**
 * 勾选条目的纯文本：按名单显示顺序（编号）输出，不按勾选先后。
 * 每条：编号. 标题 / 账号、粉丝、点赞 / 链接。数字给精确值，缺失写「未知」。
 */
export function buildLowFanCopyText(items: LowFanItem[], selectedIds: ReadonlySet<string>): string {
  const exact = (value?: number) => (typeof value === "number" && Number.isFinite(value) ? String(value) : "未知");
  const blocks: string[] = [];
  items.forEach((item, index) => {
    if (!selectedIds.has(item.id)) return;
    blocks.push(
      [
        `${index + 1}. ${item.title.trim() || "（无标题）"}`,
        `账号：${item.author?.trim() || "未知"}｜粉丝：${exact(item.followers)}｜点赞：${exact(item.likes)}`,
        `链接：${item.url?.trim() || "无"}`,
      ].join("\n"),
    );
  });
  return blocks.join("\n\n");
}

/** 链接只放行 http(s)，其他协议一律不渲染为可点链接。 */
export function safeLowFanHref(url?: string): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export type LowFanCensusRow = { platform: string; path: string; count: number; types: string };

/** 字段体检表：按次数降序，同次数按平台、路径排序。 */
export function lowFanCensusRows(
  paths: Array<{ platform: string; path: string; count: number; types: string[] }>,
): LowFanCensusRow[] {
  return [...paths]
    .sort((a, b) => b.count - a.count || a.platform.localeCompare(b.platform) || a.path.localeCompare(b.path))
    .map((row) => ({
      platform: LOW_FAN_PLATFORM_LABELS[row.platform as LowFanPlatform] || row.platform,
      path: row.path,
      count: row.count,
      types: row.types.join(" / ") || "-",
    }));
}
