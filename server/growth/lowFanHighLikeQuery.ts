/**
 * 低粉高赞名单的只读查询：扫原生采集库（platform-current）与已存的外部采集作品，
 * 不写 Growth 目录、不改台账、不发起任何外部请求。内存只留有界候选。
 */
import fs from "node:fs/promises";
import path from "node:path";
import type { GuaikeiJob } from "@shared/guaikei";
import {
  compareLowFanRows, compileLowFanKeyword, compileLowFanTracks, hasLowFanFollowers, prepareLowFanText, isInLowFanWindow, lowFanConfigSchema, lowFanEligibleTier,
  preferLowFanRow, selectLowFanHighLike,
  type LowFanConfig, type LowFanPlatform, type LowFanQuery, type LowFanResult, type LowFanRow,
} from "@shared/lowFanHighLike";
import { streamTrendCollection } from "./trendCollectionStream";
import { extractProviderItemExtras, type ProviderItemExtras } from "./guaikei/provider";
import type { TrendItem } from "./trendCollector";

/** 有原生采集库的平台；TikTok 只有外部采集。 */
const NATIVE_PLATFORMS: ReadonlySet<LowFanPlatform> = new Set<LowFanPlatform>(["douyin", "xiaohongshu", "bilibili", "weixin_channels"]);
/** 外部采集平台名 → 名单平台名；快手不在名单平台内。 */
const EXTERNAL_PLATFORM: Record<string, LowFanPlatform | undefined> = {
  douyin: "douyin", xiaohongshu: "xiaohongshu", tiktok: "tiktok", wechat: "weixin_channels",
};
export const LOW_FAN_QUERY_DEADLINE_MS = 60_000;
/*
 * 原生库不设条数上限，只靠 60 秒截止：platform-current 由 trendStore 的 sortItems 按热度（hotValue/点赞/播放）降序写盘，
 * 保留 365 天，不按时间排；若按条数截断，排在后面的近期低热度作品永远扫不到。逐条流式解析、候选有界，内存不随库变大。
 */
/** 外部作品读入上限（公共作品池只看 16 天内的自动轮次，正常远低于此）。 */
export const LOW_FAN_MAX_EXTERNAL = 20_000;
/** 外部原始回执补粉丝数/封面：单次查询最多新读的文件数与字节数；读过的按任务缓存，下次不再读。 */
export const LOW_FAN_RAW_MAX_FILES = 300;
export const LOW_FAN_RAW_MAX_BYTES = 64 * 1024 * 1024;
const LOW_FAN_RAW_FILE_MAX_BYTES = 4 * 1024 * 1024;
const LOW_FAN_RAW_CACHE_MAX = 5_000;
/** 原始回执里有粉丝/封面字段的外部平台（依字段体检）。 */
const RAW_EXTRAS_PLATFORMS: ReadonlySet<string> = new Set(["tiktok", "douyin"]);

export class LowFanQueryError extends Error {
  constructor(readonly kind: "BUSY" | "SOURCE", message: string) { super(message); }
}

export type LowFanQueryDeps = {
  root?: string;
  now?: number;
  deadlineMs?: number;
  /** 测试用：原生条数上限；缺省不设，只靠截止时间。 */
  maxScanned?: number;
  /** 外部采集目录（原始回执所在）；缺省为 <root>/paid-research/guaikei。 */
  guaikeiRoot?: string;
  /** 读已存外部采集作品；默认走公共作品池（只读台账与原始回执）。 */
  loadExternalJobs?: () => Promise<GuaikeiJob[]>;
};

async function defaultExternalJobs(): Promise<GuaikeiJob[]> {
  const { guaikeiAutomation } = await import("./guaikei/automation");
  return guaikeiAutomation.publicJobs();
}

// 最多两路读盘；排队有上限，排不上直接告知繁忙，不无限堆积。
let activeReaders = 0;
const waiting: Array<() => void> = [];
async function acquireReader(signal: AbortSignal) {
  signal.throwIfAborted();
  if (activeReaders < 2) { activeReaders++; return; }
  if (waiting.length >= 4) throw new LowFanQueryError("BUSY", "名单查询繁忙，请稍后再试");
  await new Promise<void>((resolve, reject) => {
    const abort = () => { const index = waiting.indexOf(start); if (index >= 0) waiting.splice(index, 1); reject(signal.reason); };
    const start = () => { signal.removeEventListener("abort", abort); activeReaders++; resolve(); };
    waiting.push(start); signal.addEventListener("abort", abort, { once: true });
  });
}
function releaseReader() { activeReaders--; waiting.shift()?.(); }

const cache = new Map<string, { at: number; value: LowFanResult }>();
const pending = new Map<string, Promise<LowFanResult>>();
const CACHE_TTL_MS = 60_000;

const num = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? value : undefined;
const str = (value: unknown, max = 2000) => typeof value === "string" && value.trim() ? value.slice(0, max) : undefined;

/** 原生条目 → 名单行；粉丝数原样带过（是否可信由选择器判定），不从播放量等推算。 */
function nativeRow(platform: LowFanPlatform, row: TrendItem): LowFanRow | null {
  if (row?.id === undefined || row?.id === null || !row.title) return null;
  // 创作者指数的达人画像等「话题」条目不是作品，不进名单。
  if (row.contentType === "topic") return null;
  return {
    id: String(row.id).slice(0, 200), platform, source: "native", title: String(row.title).slice(0, 2000),
    author: str(row.author, 200), url: str(row.url, 3000), coverUrl: str(row.coverUrl, 3000),
    publishedAt: typeof row.publishedAt === "string" ? row.publishedAt : undefined,
    likes: num(row.likes), followers: num(row.followers), comments: num(row.comments),
    shares: num(row.shares), favorites: num(row.favorites),
  };
}

/*
 * 外部原始回执 → 每条作品的粉丝数/封面。<任务id>.raw.json 是首份成功回执的硬链接，写入后不再改，
 * 所以按任务缓存（读不到、过大、读坏也缓存为空，不反复读）。只读，不写盘。
 */
const rawExtrasCache = new Map<string, Map<string, ProviderItemExtras>>();
async function loadRawExtras(guaikeiRoot: string, jobs: GuaikeiJob[], signal: AbortSignal) {
  const byJob = new Map<string, Map<string, ProviderItemExtras>>();
  let files = 0, bytes = 0, incomplete = false;
  for (const job of jobs) {
    if (!/^[a-f0-9-]{36}$/i.test(job.id)) continue;
    const key = `${guaikeiRoot}|${job.id}`;
    const cached = rawExtrasCache.get(key);
    if (cached) { byJob.set(job.id, cached); continue; }
    if (signal.aborted || files >= LOW_FAN_RAW_MAX_FILES || bytes >= LOW_FAN_RAW_MAX_BYTES) { incomplete = true; continue; }
    const file = path.join(guaikeiRoot, `${job.id}.raw.json`);
    let extras = new Map<string, ProviderItemExtras>();
    const stat = await fs.stat(file).catch(() => null);
    if (stat?.isFile() && stat.size <= LOW_FAN_RAW_FILE_MAX_BYTES) {
      if (bytes + stat.size > LOW_FAN_RAW_MAX_BYTES) { incomplete = true; continue; }
      files++; bytes += stat.size;
      try { extras = extractProviderItemExtras(job.input.platform, JSON.parse(await fs.readFile(file, "utf8"))?.data); }
      catch { /* 读坏：按无附加字段处理 */ }
    }
    if (rawExtrasCache.size >= LOW_FAN_RAW_CACHE_MAX) rawExtrasCache.delete(rawExtrasCache.keys().next().value!);
    rawExtrasCache.set(key, extras);
    byJob.set(job.id, extras);
  }
  return { byJob, incomplete };
}

function externalRows(platform: LowFanPlatform, jobs: GuaikeiJob[], extrasByJob: Map<string, Map<string, ProviderItemExtras>> = new Map()) {
  const rows: Array<{ row: LowFanRow; extra: string }> = [];
  let truncated = false;
  for (const job of jobs) {
    if (EXTERNAL_PLATFORM[job.input?.platform] !== platform) continue;
    const extras = extrasByJob.get(job.id);
    for (const item of job.items || []) {
      if (!item?.id || !item.title) continue;
      if (rows.length >= LOW_FAN_MAX_EXTERNAL) { truncated = true; break; }
      const extra = extras?.get(String(item.id));
      rows.push({
        extra: item.description || "",
        row: {
          id: String(item.id).slice(0, 200), platform, source: "external", title: String(item.title).slice(0, 2000),
          author: str(item.author, 200), url: item.url ?? undefined, coverUrl: extra?.coverUrl, publishedAt: item.publishedAt ?? undefined,
          likes: item.likes ?? undefined, followers: extra?.followers, comments: item.comments ?? undefined, shares: item.shares ?? undefined,
        },
      });
    }
  }
  return { rows, truncated };
}

/**
 * 有界候选：严格档、放宽档各留前 poolSize；补满候选留前 2×poolSize（已入选的最多占 poolSize）。
 * 与选择器同序，所以在候选上再跑一次选择器，结果与全量选择一致。
 */
class BoundedCandidates {
  private strict: LowFanRow[] = []; private relaxed: LowFanRow[] = []; private any: LowFanRow[] = [];
  constructor(private config: LowFanConfig) {}
  private push(list: LowFanRow[], row: LowFanRow, cap: number) {
    if (list.length >= cap && compareLowFanRows(row, list[list.length - 1]) >= 0) return;
    let i = list.length;
    while (i > 0 && compareLowFanRows(row, list[i - 1]) < 0) i--;
    list.splice(i, 0, row);
    if (list.length > cap) list.pop();
  }
  add(row: LowFanRow) {
    const tier = lowFanEligibleTier(row, this.config);
    if (tier === "strict") this.push(this.strict, row, this.config.poolSize);
    else if (tier === "relaxed") this.push(this.relaxed, row, this.config.poolSize);
    if (this.config.fillMode === "likes" && typeof row.likes === "number") this.push(this.any, row, this.config.poolSize * 2);
  }
  rows() { return [...this.strict, ...this.relaxed, ...this.any]; }
}

async function resolveNativeFile(root: string, platform: LowFanPlatform) {
  const base = path.join(root, "platform-current", `${platform}.current.json`);
  for (const file of [`${base}.gz`, base]) {
    const stat = await fs.stat(file).catch(() => null);
    if (stat?.isFile()) return { file, stat };
  }
  return null;
}

export async function queryLowFanHighLike(raw: LowFanQuery, deps: LowFanQueryDeps = {}): Promise<LowFanResult> {
  const config = lowFanConfigSchema.parse({ ...(raw.config ?? {}) });
  const platform = raw.platform;
  const keyword = raw.keyword?.trim() || "";
  const tracks = Array.from(new Set(raw.tracks ?? [])).sort();
  const now = deps.now ?? Date.now();
  const root = path.resolve(deps.root || process.env.GROWTH_STORE_DIR || path.join(process.cwd(), ".cache/growth"));
  const native = NATIVE_PLATFORMS.has(platform) ? await resolveNativeFile(root, platform) : null;
  const key = JSON.stringify([root, platform, keyword, tracks, config, native?.file ?? null, native?.stat.mtimeMs ?? 0, native?.stat.size ?? 0, Math.floor(now / CACHE_TTL_MS)]);
  const hit = cache.get(key);
  if (hit && now - hit.at < CACHE_TTL_MS) return hit.value;
  const running = pending.get(key);
  if (running) return running;
  const work = (async (): Promise<LowFanResult> => {
    const signal = AbortSignal.timeout(deps.deadlineMs ?? LOW_FAN_QUERY_DEADLINE_MS);
    const maxScanned = deps.maxScanned ?? Number.POSITIVE_INFINITY;
    let truncated = false, scanned = 0, keywordMatched = 0, inWindow = 0, withFollowers = 0;
    const candidates = new BoundedCandidates(config);
    // 关键词与赛道：两者都选时要同时满足；赛道命中任一即算，并把命中的赛道 id 带到行上。
    const keywordMatcher = compileLowFanKeyword(keyword);
    const trackMatcher = compileLowFanTracks(tracks);
    const filter = (row: LowFanRow, extra: readonly string[]): LowFanRow | null => {
      if (!keywordMatcher && !trackMatcher) return row;
      const text = prepareLowFanText(row.title, extra);
      if (keywordMatcher && !keywordMatcher(text)) return null;
      if (!trackMatcher) return row;
      const hit = trackMatcher(text);
      return hit.length ? { ...row, tracks: hit } : null;
    };

    // 外部作品先读进来（量小），按 id 建表；原生扫到同 id 时就地合并，保证跨来源只算一条。
    const loaded = await (deps.loadExternalJobs ?? defaultExternalJobs)();
    const rawJobs = loaded.filter(job => EXTERNAL_PLATFORM[job.input?.platform] === platform && RAW_EXTRAS_PLATFORMS.has(job.input.platform)
      && (job.items || []).some(item => isInLowFanWindow(item?.publishedAt, config.windowDays, now)));
    const raw = rawJobs.length
      ? await loadRawExtras(path.resolve(deps.guaikeiRoot || path.join(root, "paid-research/guaikei")), rawJobs, signal)
      : { byJob: new Map<string, Map<string, ProviderItemExtras>>(), incomplete: false };
    // 本次读取额度用完：部分外部作品暂缺粉丝数，标 truncated（不缓存），下次接着读。
    if (raw.incomplete) truncated = true;
    const external = externalRows(platform, loaded, raw.byJob);
    if (external.truncated) truncated = true;
    const externalById = new Map<string, LowFanRow>();
    for (const { row: base, extra } of external.rows) {
      scanned++;
      const row = filter(base, extra ? [extra] : []);
      if (!row) continue;
      keywordMatched++;
      if (!isInLowFanWindow(row.publishedAt, config.windowDays, now)) continue;
      const prior = externalById.get(row.id);
      externalById.set(row.id, prior ? preferLowFanRow(prior, row) : row);
    }
    const accept = (row: LowFanRow) => {
      inWindow++;
      if (hasLowFanFollowers(row)) withFollowers++;
      candidates.add(row);
    };

    if (native) {
      const STOP = new Error("low_fan_scan_limit");
      try {
        await acquireReader(signal);
        try {
          await streamTrendCollection(native.file, header => {
            if (header.collection.platform !== platform || /recovered|archive|csv/i.test(header.collection.source)) {
              throw new LowFanQueryError("SOURCE", "名单来源不是实时采集库");
            }
          }, item => {
            if (scanned - external.rows.length >= maxScanned) throw STOP;
            scanned++;
            const base = nativeRow(platform, item);
            if (!base) return;
            const tags = keywordMatcher || trackMatcher
              ? Array.isArray(item.tags) ? item.tags.slice(0, 100).map(tag => String(tag).slice(0, 200)) : [] : [];
            const row = filter(base, tags);
            if (!row) return;
            keywordMatched++;
            if (!isInLowFanWindow(row.publishedAt, config.windowDays, now)) return;
            const twin = externalById.get(row.id);
            if (twin) externalById.delete(row.id);
            accept(twin ? preferLowFanRow(row, twin) : row);
          }, signal);
        } finally { releaseReader(); }
      } catch (error) {
        if (error instanceof LowFanQueryError) throw error;
        // 超时或达上限：按已扫到的返回，明确标记。
        if (error === STOP || signal.aborted) truncated = true;
        else throw error;
      }
    }
    for (const row of Array.from(externalById.values())) accept(row);

    const selection = selectLowFanHighLike(candidates.rows(), config, now);
    return {
      items: selection.items,
      stats: { scanned, keywordMatched, inWindow, withFollowers, missingFollowers: inWindow - withFollowers,
        strict: selection.stats.strict, relaxed: selection.stats.relaxed, filled: selection.stats.filled },
      config, generatedAt: new Date(now).toISOString(), truncated,
    };
  })();
  pending.set(key, work);
  try {
    const value = await work;
    // 被截断的结果不缓存，下次重新扫。
    if (!value.truncated) {
      if (cache.size >= 8) cache.delete(cache.keys().next().value!);
      cache.set(key, { at: now, value });
    }
    return value;
  } finally { pending.delete(key); }
}

/** 测试用：清空短缓存。 */
export function resetLowFanQueryCacheForTests() { cache.clear(); pending.clear(); rawExtrasCache.clear(); }
