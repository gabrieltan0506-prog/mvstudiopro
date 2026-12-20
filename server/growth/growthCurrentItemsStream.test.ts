import { describe, expect, it } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { countGrowthCurrentItemsStream } from "./growthJsonStreamLedger.mjs";
import { writeGrowthGzipJson } from "./growthJsonStream";

// 1219：冷备快照对 platform-current 的 schema 校验改为流式计数（整份解压超过 V8 字符串上限会报 Invalid string length）。
// 判定语义必须与旧写法 `value?.collection?.items ?? value?.items` 为数组完全一致。
const legacy = (value: any) => {
  const items = value?.collection?.items ?? value?.items;
  return { platform: value?.platform, itemCount: Array.isArray(items) ? items.length : null };
};

describe("countGrowthCurrentItemsStream", () => {
  const cases: Array<[string, unknown]> = [
    ["collection.items 数组", { updatedAt: "x", platform: "douyin", collection: { source: "live", items: [{ id: 1, t: "中文🌧️,]}" }, { id: 2 }] }, history: { items: { a: 1 } } }],
    ["顶层 items 数组", { platform: "bilibili", items: [1, [2, 3], { x: "}" }] }],
    ["collection.items 为空数组", { collection: { items: [] }, items: [1, 2] }],
    ["collection.items 为 null 时退回顶层", { collection: { items: null }, items: [1] }],
    ["collection 为数组时退回顶层", { collection: [{ items: [9] }], items: [1, 2, 3] }],
    ["collection.items 不是数组", { collection: { items: { a: 1 } }, items: [1] }],
    ["缺少条目容器", { platform: "douyin", collection: { source: "x" } }],
    ["顶层 items 是对象", { items: { a: 1 } }],
    ["空对象", {}],
  ];
  it.each(cases)("%s：与整份 JSON.parse 判定一致（紧凑/缩进/gzip/明文）", async (_name, value) => {
    const dir = await mkdtemp(path.join(tmpdir(), "growth-current-count-"));
    try {
      for (const [file, raw, gzip] of [
        ["a.json.gz", gzipSync(JSON.stringify(value)), true],
        ["b.json.gz", gzipSync(JSON.stringify(value, null, 2)), true],
        ["c.json", Buffer.from(JSON.stringify(value, null, 1)), false],
      ] as const) {
        await writeFile(path.join(dir, file), raw);
        expect(await countGrowthCurrentItemsStream(path.join(dir, file), { gzip })).toEqual(legacy(value));
      }
    } finally { await rm(dir, { recursive: true, force: true }); }
  });

  it("读线上写入器产出的分块文件，条目数正确", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "growth-current-count-"));
    try {
      const value = { platform: "xiaohongshu", collection: { items: Array.from({ length: 20000 }, (_, i) => ({ id: i, title: "标题".repeat(20) })) } };
      await writeGrowthGzipJson(path.join(dir, "x.current.json"), value);
      expect(await countGrowthCurrentItemsStream(path.join(dir, "x.current.json.gz"), { gzip: true })).toEqual({ platform: "xiaohongshu", itemCount: 20000 });
    } finally { await rm(dir, { recursive: true, force: true }); }
  });

  it("截断、尾随垃圾、坏条目与缺文件都抛错，不当成合格", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "growth-current-count-"));
    try {
      const bad = [
        '{"collection":{"items":[1,2',
        '{"items":[1]} x',
        '{"items":[1,{bad}]}',
        '{"items":[1 2]}',
      ];
      for (let index = 0; index < bad.length; index++) {
        const raw = bad[index];
        const file = path.join(dir, `${index}.json.gz`);
        await writeFile(file, gzipSync(raw));
        await expect(countGrowthCurrentItemsStream(file, { gzip: true })).rejects.toThrow();
      }
      await writeFile(path.join(dir, "not-gzip.json.gz"), "plain");
      await expect(countGrowthCurrentItemsStream(path.join(dir, "not-gzip.json.gz"), { gzip: true })).rejects.toThrow();
      await expect(countGrowthCurrentItemsStream(path.join(dir, "missing.json.gz"), { gzip: true })).rejects.toMatchObject({ code: "ENOENT" });
    } finally { await rm(dir, { recursive: true, force: true }); }
  });
});
