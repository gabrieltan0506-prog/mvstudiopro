import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, mkdir, writeFile, rm, readdir, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GuaikeiJob } from "@shared/guaikei";
import { queryLowFanHighLike, resetLowFanQueryCacheForTests, LowFanQueryError } from "./lowFanHighLikeQuery";

vi.setConfig({ testTimeout: 60_000 });
// 上海 2026-12-20 12:00
const NOW = Date.parse("2026-12-20T04:00:00Z");
const roots: string[] = [];
beforeEach(() => resetLowFanQueryCacheForTests());
afterEach(async () => { vi.unstubAllEnvs(); vi.resetModules(); await Promise.all(roots.splice(0).map(r => rm(r, { recursive: true, force: true }))); });

async function nativeFixture(platform: string, items: unknown[], source = "live") {
  const root = await mkdtemp(path.join(os.tmpdir(), "lowfan-query-"));
  roots.push(root);
  await mkdir(path.join(root, "platform-current"));
  await writeFile(path.join(root, "platform-current", `${platform}.current.json.gz`),
    gzipSync(JSON.stringify({ updatedAt: new Date(NOW).toISOString(), collection: { platform, source, items } })));
  return root;
}
/** 目录下所有文件的名称、大小、修改时间，用来证明查询没有写盘。 */
async function snapshot(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true, recursive: true })) {
    const full = path.join(entry.parentPath ?? (entry as unknown as { path: string }).path, entry.name);
    const s = await stat(full);
    out.push(`${path.relative(dir, full)}:${s.size}:${s.mtimeMs}`);
  }
  return out.sort();
}
const job = (platform: GuaikeiJob["input"]["platform"], items: Partial<GuaikeiJob["items"][number]>[]): GuaikeiJob => ({
  id: randomUUID(), owner: 1, requestId: "r", fingerprint: "f", input: { platform, operation: "search", query: "x", limit: 20 },
  status: "completed", createdAt: "2026-12-19T00:00:00Z", updatedAt: "2026-12-19T00:00:00Z", message: "", reservedCents: 10,
  estimatedCents: 10, actualCents: 10, items: items.map((item, i) => ({ id: `e${i}`, platform, title: "外部作品", description: "", author: "",
    authorId: "", url: null, publishedAt: "2026-12-19T02:00:00Z", likes: null, comments: null, shares: null, views: null, ...item })),
  rawCount: items.length, duplicateCount: 0, rejectedCount: 0,
});
const noExternal = async () => [] as GuaikeiJob[];

describe("queryLowFanHighLike", () => {
  it("扫原生 gz 库：按关键词与时间窗选出低粉高赞，计数完整，不写盘", async () => {
    const root = await nativeFixture("douyin", [
      { id: "1", title: "AI漫剧教程", publishedAt: "2026-12-19T10:00:00+08:00", likes: 5000, followers: 3000, coverUrl: "https://example.invalid/1.jpg" },
      { id: "2", title: "AI漫剧 大号", publishedAt: "2026-12-19T10:00:00+08:00", likes: 90000, followers: 2_000_000 },
      { id: "3", title: "AI漫剧 无粉丝数", publishedAt: "2026-12-19T10:00:00+08:00", likes: 70000 },
      { id: "4", title: "旧作 AI漫剧", publishedAt: "2025-01-01T10:00:00+08:00", likes: 9000, followers: 10 },
      { id: "5", title: "无关内容", publishedAt: "2026-12-19T10:00:00+08:00", likes: 9000, followers: 10 },
      { id: "6", title: "达人画像 AI漫剧", contentType: "topic", likes: 1e9, publishedAt: "2026-12-19T10:00:00+08:00" },
    ]);
    const before = await snapshot(root);
    const result = await queryLowFanHighLike({ platform: "douyin", keyword: "漫剧" }, { root, now: NOW, loadExternalJobs: noExternal });
    expect(result.items.map(i => [i.id, i.tier, i.source])).toEqual([["1", "strict", "native"]]);
    expect(result.stats).toEqual({ scanned: 6, keywordMatched: 4, inWindow: 3, withFollowers: 2, missingFollowers: 1, strict: 1, relaxed: 0, filled: 0 });
    expect(result.truncated).toBe(false);
    expect(await snapshot(root)).toEqual(before);
  });

  it("外部采集并入同平台并跨来源去重（保留有粉丝数的一份）；TikTok 只有外部来源", async () => {
    const root = await nativeFixture("douyin", [
      { id: "same", title: "同一作品", publishedAt: "2026-12-19T10:00:00+08:00", likes: 4000, followers: 800 },
    ]);
    const external = async () => [
      job("douyin", [{ id: "same", likes: 9999 }, { id: "ext", likes: 7000 }]),
      job("tiktok", [{ id: "tt", likes: 8000 }]),
      job("kuaishou", [{ id: "ks", likes: 8000 }]),
    ];
    const douyin = await queryLowFanHighLike({ platform: "douyin", config: { fillMode: "likes" } }, { root, now: NOW, loadExternalJobs: external });
    expect(douyin.items.map(i => [i.id, i.tier, i.source])).toEqual([["same", "strict", "native"], ["ext", "filled", "external"]]);
    expect(douyin.stats).toMatchObject({ inWindow: 2, withFollowers: 1, missingFollowers: 1 });
    const tiktok = await queryLowFanHighLike({ platform: "tiktok", config: { fillMode: "likes" } }, { root, now: NOW, loadExternalJobs: external });
    expect(tiktok.items.map(i => [i.id, i.source])).toEqual([["tt", "external"]]);
    expect(tiktok.stats).toMatchObject({ missingFollowers: 1, strict: 0 });
  });

  it("来源不是实时采集库时拒绝", async () => {
    const root = await nativeFixture("xiaohongshu", [{ id: "1", title: "x", publishedAt: "2026-12-19" }], "recovered-archive");
    await expect(queryLowFanHighLike({ platform: "xiaohongshu" }, { root, now: NOW, loadExternalJobs: noExternal }))
      .rejects.toBeInstanceOf(LowFanQueryError);
    const mismatched = await nativeFixture("douyin", []);
    await writeFile(path.join(mismatched, "platform-current", "bilibili.current.json.gz"),
      gzipSync(JSON.stringify({ updatedAt: "now", collection: { platform: "douyin", source: "live", items: [] } })));
    await expect(queryLowFanHighLike({ platform: "bilibili" }, { root: mismatched, now: NOW, loadExternalJobs: noExternal }))
      .rejects.toThrow("名单来源不是实时采集库");
  });

  it("超时或达扫描上限：返回已扫到的结果并标 truncated，截断结果不缓存", async () => {
    const rows = Array.from({ length: 200_000 }, (_, i) => ({ id: `n${i}`, title: `作品${i} 标题填充内容`, publishedAt: "2026-12-19T10:00:00+08:00", likes: 2000 + (i % 50), followers: 100 }));
    const root = await nativeFixture("douyin", rows);
    const slow = await queryLowFanHighLike({ platform: "douyin" }, { root, now: NOW, deadlineMs: 5, loadExternalJobs: noExternal });
    expect(slow.truncated).toBe(true);
    expect(slow.stats.scanned).toBeLessThan(200_000);
    const capped = await queryLowFanHighLike({ platform: "douyin" }, { root, now: NOW, maxScanned: 1000, loadExternalJobs: noExternal });
    expect(capped).toMatchObject({ truncated: true, stats: { scanned: 1000, strict: 40 } });
    expect(capped.items).toHaveLength(40);
    expect(capped.items.every((item, i, all) => i === 0 || (all[i - 1].likes ?? 0) >= (item.likes ?? 0))).toBe(true);
  });

  it("原生库不存在时只用外部来源，不报错", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "lowfan-empty-")); roots.push(root);
    const result = await queryLowFanHighLike({ platform: "xiaohongshu" }, { root, now: NOW, loadExternalJobs: async () => [job("xiaohongshu", [{ id: "x", likes: 5 }])] });
    expect(result.items).toEqual([]);
    expect(result.stats).toMatchObject({ scanned: 1, inWindow: 1, missingFollowers: 1 });
    expect(await readdir(root)).toEqual([]);
  });

  it("默认外部读取走已存台账（公共作品池），只读、不发请求", async () => {
    const root = await nativeFixture("douyin", []);
    const guaikei = path.join(root, "paid-research/guaikei");
    await mkdir(guaikei, { recursive: true });
    const now = Date.now();
    const runId = "run-1";
    const saved = job("douyin", [{ id: "pool", likes: 4321, publishedAt: new Date(now - 3600_000).toISOString() }]);
    saved.requestId = createHash("sha256").update(`${runId}:0`).digest("hex");
    saved.createdAt = new Date(now - 7200_000).toISOString();
    await writeFile(path.join(guaikei, "index.json"), JSON.stringify({ version: 1, jobs: [saved] }));
    await writeFile(path.join(guaikei, "automation.json"), JSON.stringify({ version: 1, owner: 1, settings: (await import("@shared/guaikei")).defaultGuaikeiSettings(),
      slots: {}, cursors: {}, lastAt: {}, native: {}, migrations: ["windows-4x-20261201"],
      runs: [{ id: runId, owner: 1, platform: "douyin", reason: "测试", at: new Date(now - 7200_000).toISOString(), requests: [saved.input], jobIds: [saved.id], status: "submitted" }] }));
    vi.stubEnv("GROWTH_STORE_DIR", root);
    vi.stubEnv("FLY_APP_NAME", "");
    const fetchSpy = vi.fn(); vi.stubGlobal("fetch", fetchSpy);
    vi.resetModules();
    const fresh = await import("./lowFanHighLikeQuery");
    const before = await snapshot(root);
    const result = await fresh.queryLowFanHighLike({ platform: "douyin", config: { fillMode: "likes" } }, { now });
    expect(result.items.map(i => [i.id, i.source, i.tier])).toEqual([["pool", "external", "filled"]]);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(await snapshot(root)).toEqual(before);
    vi.unstubAllGlobals();
  });

  it("TikTok/抖音外部作品从已存原始回执唯读补粉丝数与封面，按任务缓存，不写盘", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "lowfan-raw-")); roots.push(root);
    const guaikei = path.join(root, "paid-research/guaikei");
    await mkdir(guaikei, { recursive: true });
    const tk = job("tiktok", [{ id: "t1", likes: 5000 }, { id: "t2", likes: 4000 }, { id: "t3", likes: 3000 }]);
    const dy = job("douyin", [{ id: "d1", likes: 5000 }]);
    await writeFile(path.join(guaikei, `${tk.id}.raw.json`), JSON.stringify({ receivedAt: "2026-12-19T00:00:00Z", errcode: 0, data: [
      { id: "t1", desc: "假", author_follower_count: 1200, dynamic_cover: "https://img.example.test/t1.webp" },
      { id: "t2", desc: "假", author_follower_count: 50_000 },
      { id: "t3", desc: "假" },
    ] }));
    await writeFile(path.join(guaikei, `${dy.id}.raw.json`), JSON.stringify({ errcode: 0, data: [{ aweme_id: "d1", desc: "假", dynamic_cover: [{ url_list: ["https://img.example.test/d1.jpg"] }] }] }));
    const before = await snapshot(root);
    const result = await queryLowFanHighLike({ platform: "tiktok" }, { root, now: NOW, loadExternalJobs: async () => [tk, dy] });
    expect(result.items.map(i => [i.id, i.tier, i.followers, i.coverUrl])).toEqual([
      ["t1", "strict", 1200, "https://img.example.test/t1.webp"], ["t2", "relaxed", 50_000, undefined]]);
    expect(result.stats).toMatchObject({ inWindow: 3, withFollowers: 2, missingFollowers: 1 });
    expect(result.truncated).toBe(false);
    const douyin = await queryLowFanHighLike({ platform: "douyin", config: { fillMode: "likes" } }, { root, now: NOW, loadExternalJobs: async () => [tk, dy] });
    expect(douyin.items.map(i => [i.id, i.followers, i.coverUrl])).toEqual([["d1", undefined, "https://img.example.test/d1.jpg"]]);
    expect(await snapshot(root)).toEqual(before);
    // 原始回执读过即缓存：删掉文件后换个关键词再查，结果不变。
    await rm(path.join(guaikei, `${tk.id}.raw.json`));
    const again = await queryLowFanHighLike({ platform: "tiktok", keyword: "外部" }, { root, now: NOW, loadExternalJobs: async () => [tk, dy] });
    expect(again.items.map(i => i.followers)).toEqual([1200, 50_000]);
  });

  it("原生库按热度排序、近期低热度作品排在 40 万条之后也扫得到（缺省只靠截止时间）", async () => {
    const old = Array.from({ length: 450_000 }, (_, i) => ({ id: `o${i}`, title: "旧作品", publishedAt: "2026-01-01T10:00:00+08:00", likes: 900_000 - i }));
    const fresh = { id: "fresh", title: "近期作品", publishedAt: "2026-12-19T10:00:00+08:00", likes: 1500, followers: 300 };
    const root = await nativeFixture("douyin", [...old, fresh]);
    const result = await queryLowFanHighLike({ platform: "douyin" }, { root, now: NOW, loadExternalJobs: noExternal });
    expect(result.truncated).toBe(false);
    expect(result.stats.scanned).toBe(450_001);
    expect(result.items.map(i => [i.id, i.tier])).toEqual([["fresh", "strict"]]);
  });

  it("赛道筛选：任一赛道命中即入选并带赛道 id；与关键词为「且」；快取键含排序后的赛道", async () => {
    const at = "2026-12-19T10:00:00+08:00";
    const root = await nativeFixture("douyin", [
      { id: "n1", title: "AI 早餐食谱", publishedAt: at, likes: 5000, followers: 100 },
      { id: "n2", title: "痛经怎么办", tags: ["经期"], publishedAt: at, likes: 4000, followers: 100 },
      { id: "n3", title: "I got paid", publishedAt: at, likes: 3000, followers: 100 },
      { id: "n4", title: "旅行日记", publishedAt: at, likes: 2000, followers: 100 },
    ]);
    const external = async () => [job("douyin", [{ id: "e9", title: "外部作品", description: "睡眠不好怎么调理", likes: 1500 }])];
    const both = await queryLowFanHighLike({ platform: "douyin", tracks: ["women", "ai", "health"] }, { root, now: NOW, loadExternalJobs: external });
    expect(both.items.map(i => [i.id, i.tracks])).toEqual([["n1", ["ai"]], ["n2", ["women"]]]);
    expect(both.stats).toMatchObject({ scanned: 5, keywordMatched: 3 });
    // 外部作品的描述命中健康养生（无粉丝数，补满时可见）。
    const filled = await queryLowFanHighLike({ platform: "douyin", tracks: ["health"], config: { fillMode: "likes" } }, { root, now: NOW, loadExternalJobs: external });
    expect(filled.items.map(i => [i.id, i.tracks, i.tier])).toEqual([["e9", ["health"], "filled"]]);
    const anded = await queryLowFanHighLike({ platform: "douyin", keyword: "早餐", tracks: ["ai", "women"] }, { root, now: NOW, loadExternalJobs: external });
    expect(anded.items.map(i => i.id)).toEqual(["n1"]);
    const none = await queryLowFanHighLike({ platform: "douyin" }, { root, now: NOW, loadExternalJobs: external });
    expect(none.items.map(i => i.id)).toEqual(["n1", "n2", "n3", "n4"]);
    expect(none.items.every(i => i.tracks === undefined)).toBe(true);
    // 同一组赛道换顺序命中快取（换一个外部来源也不重读）；换赛道则重新算。
    const loader = vi.fn(external);
    const a = await queryLowFanHighLike({ platform: "douyin", tracks: ["women"] }, { root, now: NOW, loadExternalJobs: loader });
    const b = await queryLowFanHighLike({ platform: "douyin", tracks: ["women"] }, { root, now: NOW, loadExternalJobs: loader });
    expect(b).toBe(a);
    const c = await queryLowFanHighLike({ platform: "douyin", tracks: ["ai", "women"] }, { root, now: NOW, loadExternalJobs: loader });
    const d = await queryLowFanHighLike({ platform: "douyin", tracks: ["women", "ai"] }, { root, now: NOW, loadExternalJobs: loader });
    expect(d).toBe(c);
    expect(loader).toHaveBeenCalledTimes(2);
  });
});

