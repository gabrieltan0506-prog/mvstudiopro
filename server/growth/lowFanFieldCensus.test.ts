import { randomUUID } from "node:crypto";
import { mkdtemp, mkdir, writeFile, rm, readdir, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runLowFanFieldCensus } from "./lowFanFieldCensus";

const roots: string[] = [];
afterEach(async () => { await Promise.all(roots.splice(0).map(r => rm(r, { recursive: true, force: true }))); });

const SECRET_VALUES = ["机密标题甲", "https://example.invalid/cover-1.jpg", "作者乙", "8888", "user-123456"];
async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), "lowfan-census-")); roots.push(root);
  await mkdir(root, { recursive: true });
  const jobs: unknown[] = [];
  const add = async (platform: string, data: unknown, status = "completed", createdAt = "2026-12-19T00:00:00Z") => {
    const id = randomUUID();
    jobs.push({ id, status, createdAt, input: { platform, operation: "search", query: "x", limit: 10 } });
    await writeFile(path.join(root, `${id}.raw.json`), JSON.stringify({ receivedAt: "2026-12-19T00:00:00Z", errcode: 0, data }));
  };
  await add("douyin", [{ aweme_id: "1", desc: SECRET_VALUES[0], author: { nickname: SECRET_VALUES[2], follower_count: 8888 }, video: { cover: { url_list: [SECRET_VALUES[1]] } } }]);
  await add("douyin", [{ aweme_id: "2", desc: "y", author: { follower_count: "1万" } }]);
  await add("xiaohongshu", { note: [{ id: "a", title: "t", cover_url: SECRET_VALUES[1] }], users: { [SECRET_VALUES[4]]: { fans: 3 } } });
  await add("tiktok", [{ id: "x", thumbnail: null }], "failed");
  await writeFile(path.join(root, "index.json"), JSON.stringify({ version: 1, jobs }));
  return root;
}

describe("runLowFanFieldCensus", () => {
  it("只回路径、次数与类型，不含任何值；只读", async () => {
    const root = await fixture();
    const before = (await readdir(root)).sort();
    const mtimes = await Promise.all(before.map(n => stat(path.join(root, n)).then(s => s.mtimeMs)));
    const census = await runLowFanFieldCensus({ root });
    expect(census.samples).toBe(3);
    expect(census.paths).toEqual([
      { platform: "douyin", path: "data[].author.follower_count", count: 2, types: ["number", "string"] },
      { platform: "douyin", path: "data[].video.cover", count: 1, types: ["object"] },
      { platform: "xiaohongshu", path: "data.note[].cover_url", count: 1, types: ["string"] },
      { platform: "xiaohongshu", path: "data.users.{}.fans", count: 1, types: ["number"] },
    ]);
    const text = JSON.stringify(census);
    for (const value of SECRET_VALUES) expect(text).not.toContain(value);
    expect((await readdir(root)).sort()).toEqual(before);
    expect(await Promise.all(before.map(n => stat(path.join(root, n)).then(s => s.mtimeMs)))).toEqual(mtimes);
  });

  it("每平台抽样与总读取量有上限；没有台账时返回空", async () => {
    const root = await fixture();
    expect((await runLowFanFieldCensus({ root, perPlatform: 1 })).samples).toBe(2);
    expect((await runLowFanFieldCensus({ root, maxBytes: 10 })).samples).toBe(0);
    const empty = await mkdtemp(path.join(os.tmpdir(), "lowfan-census-empty-")); roots.push(empty);
    expect(await runLowFanFieldCensus({ root: empty })).toEqual({ samples: 0, paths: [] });
  });
});
