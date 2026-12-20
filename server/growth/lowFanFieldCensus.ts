/**
 * 外部采集原始回执的字段体检（只读）：统计各平台原始回执里「粉丝 / 封面」类字段的路径、出现次数与值类型。
 * 只回路径、次数、类型，绝不回传任何值、标题、链接或作者名；不写盘、不改台账、不发外部请求。
 */
import fs from "node:fs/promises";
import path from "node:path";
import type { LowFanFieldCensus } from "@shared/lowFanHighLike";

export const LOW_FAN_CENSUS_PER_PLATFORM = 30;
export const LOW_FAN_CENSUS_MAX_BYTES = 48 * 1024 * 1024;
export const LOW_FAN_CENSUS_DEADLINE_MS = 30_000;
const MAX_FILE_BYTES = 4 * 1024 * 1024;
const MAX_DEPTH = 16;
const MAX_PATHS = 500;
const FIELD_PATTERN = /(follow|fans|cover|thumb)/i;
/** 外部平台名 → 名单平台名（与名单查询一致；快手原样保留）。 */
const PLATFORM_LABEL: Record<string, string> = { douyin: "douyin", xiaohongshu: "xiaohongshu", tiktok: "tiktok", wechat: "weixin_channels", kuaishou: "kuaishou" };

type LedgerJob = { id?: unknown; status?: unknown; createdAt?: unknown; input?: { platform?: unknown; operation?: unknown } };

/** 路径段只保留像字段名的键；像 id 或内容的键一律写成 {}，避免借路径泄露数据。 */
const segment = (key: string) => /^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(key) ? key : "{}";
const typeOf = (value: unknown) => value === null ? "null" : Array.isArray(value) ? "array" : typeof value;

export function censusFields(value: unknown, record: (path: string, type: string) => void) {
  const walk = (node: unknown, prefix: string, depth: number) => {
    if (depth > MAX_DEPTH || !node || typeof node !== "object") return;
    if (Array.isArray(node)) { for (const child of node) walk(child, `${prefix}[]`, depth + 1); return; }
    for (const [key, child] of Object.entries(node as Record<string, unknown>)) {
      const next = prefix ? `${prefix}.${segment(key)}` : segment(key);
      if (FIELD_PATTERN.test(key)) record(next, typeOf(child));
      walk(child, next, depth + 1);
    }
  };
  walk(value, "", 0);
}

export async function runLowFanFieldCensus(deps: { root?: string; perPlatform?: number; maxBytes?: number; deadlineMs?: number } = {}): Promise<LowFanFieldCensus> {
  const root = deps.root || path.join(process.env.GROWTH_STORE_DIR || path.join(process.cwd(), ".cache/growth"), "paid-research/guaikei");
  const perPlatform = deps.perPlatform ?? LOW_FAN_CENSUS_PER_PLATFORM;
  const maxBytes = deps.maxBytes ?? LOW_FAN_CENSUS_MAX_BYTES;
  const deadline = Date.now() + (deps.deadlineMs ?? LOW_FAN_CENSUS_DEADLINE_MS);
  let jobs: LedgerJob[] = [];
  try {
    const index = JSON.parse(await fs.readFile(path.join(root, "index.json"), "utf8"));
    if (Array.isArray(index?.jobs)) jobs = index.jobs;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw new Error("外部采集台账无法读取");
  }
  // 每个平台取最近的已完成搜索任务。
  const byPlatform = new Map<string, string[]>();
  const recent = jobs
    .filter(job => typeof job?.id === "string" && /^[a-f0-9-]{36}$/i.test(job.id) && job.status === "completed"
      && typeof job.input?.platform === "string" && PLATFORM_LABEL[job.input.platform])
    .sort((a, b) => Date.parse(String(b.createdAt)) - Date.parse(String(a.createdAt)));
  for (const job of recent) {
    const label = PLATFORM_LABEL[job.input!.platform as string];
    const list = byPlatform.get(label) ?? [];
    if (list.length < perPlatform) { list.push(job.id as string); byPlatform.set(label, list); }
  }
  const stats = new Map<string, { platform: string; path: string; count: number; types: Set<string> }>();
  let samples = 0, bytes = 0;
  outer: for (const [platform, ids] of Array.from(byPlatform)) {
    for (const id of ids) {
      if (Date.now() > deadline) break outer;
      const file = path.join(root, `${id}.raw.json`);
      const stat = await fs.stat(file).catch(() => null);
      if (!stat?.isFile() || stat.size > MAX_FILE_BYTES) continue;
      if (bytes + stat.size > maxBytes) break outer;
      let parsed: unknown;
      try { parsed = JSON.parse(await fs.readFile(file, "utf8")); } catch { continue; }
      bytes += stat.size; samples++;
      // 只看供应商数据部分，外层回执字段（接收时间等）不计。
      censusFields((parsed as { data?: unknown })?.data, (fieldPath, type) => {
        const key = `${platform}\u0000${fieldPath}`;
        let entry = stats.get(key);
        if (!entry) {
          if (stats.size >= MAX_PATHS) return;
          entry = { platform, path: `data${fieldPath.startsWith("[") ? "" : "."}${fieldPath}`, count: 0, types: new Set() };
          stats.set(key, entry);
        }
        entry.count++; entry.types.add(type);
      });
    }
  }
  return {
    samples,
    paths: Array.from(stats.values())
      .map(entry => ({ platform: entry.platform, path: entry.path, count: entry.count, types: Array.from(entry.types).sort() }))
      .sort((a, b) => a.platform.localeCompare(b.platform) || b.count - a.count || a.path.localeCompare(b.path)),
  };
}
