import { describe, expect, it } from "vitest";
import {
  LOW_FAN_DEFAULTS, lowFanConfigSchema, lowFanWindowStart, matchesLowFanKeyword, normalizeLowFanKeyword,
  parseLowFanPublishedAt, selectLowFanHighLike, type LowFanConfig, type LowFanRow,
} from "./lowFanHighLike";

// 上海 2026-12-20 12:00
const NOW = Date.parse("2026-12-20T04:00:00Z");
const row = (id: string, followers: number | undefined, likes: number | undefined, extra: Partial<LowFanRow> = {}): LowFanRow => ({
  id, platform: "douyin", source: "native", title: `作品${id}`, publishedAt: "2026-12-19T10:00:00+08:00", followers, likes, ...extra,
});
const cfg = (over: Partial<LowFanConfig> = {}) => lowFanConfigSchema.parse({ ...LOW_FAN_DEFAULTS, ...over });
const ids = (items: { id: string }[]) => items.map(item => item.id);

describe("selectLowFanHighLike 分档", () => {
  it("严格档门槛：粉丝 < maxFollowers 且点赞 ≥ minLikes；边界值不算", () => {
    const { items, stats } = selectLowFanHighLike([
      row("a", 39_999, 1000), row("b", 40_000, 5000), row("c", 100, 999), row("d", 1, 2000),
    ], cfg({ relaxFollowers: 40_000 }), NOW);
    expect(ids(items)).toEqual(["d", "a"]);
    expect(items.every(item => item.tier === "strict")).toBe(true);
    expect(stats).toMatchObject({ inWindow: 4, withFollowers: 4, missingFollowers: 0, strict: 2, relaxed: 0, filled: 0 });
  });

  it("严格档不足 poolSize 才放宽；放宽档 < max(maxFollowers, relaxFollowers)", () => {
    const rows = [row("s1", 10, 3000), row("r1", 50_000, 9000), row("r2", 59_999, 8000), row("x", 60_000, 99_999)];
    const loose = selectLowFanHighLike(rows, cfg({ poolSize: 3 }), NOW);
    expect(loose.items.map(i => [i.id, i.tier])).toEqual([["s1", "strict"], ["r1", "relaxed"], ["r2", "relaxed"]]);
    const full = selectLowFanHighLike(rows, cfg({ poolSize: 1 }), NOW);
    expect(full.items.map(i => [i.id, i.tier])).toEqual([["s1", "strict"]]);
  });

  it("relaxFollowers 小于 maxFollowers 时按 maxFollowers 处理（不放宽也不收窄）", () => {
    const { items } = selectLowFanHighLike([row("a", 30_000, 2000), row("b", 45_000, 9000)], cfg({ maxFollowers: 40_000, relaxFollowers: 20_000 }), NOW);
    expect(items.map(i => [i.id, i.tier])).toEqual([["a", "strict"]]);
  });

  it("门槛可配置", () => {
    const rows = [row("a", 500, 50), row("b", 5000, 500)];
    expect(ids(selectLowFanHighLike(rows, cfg({ maxFollowers: 1000, relaxFollowers: 1000, minLikes: 10 }), NOW).items)).toEqual(["a"]);
    expect(ids(selectLowFanHighLike(rows, cfg({ maxFollowers: 10_000, minLikes: 100 }), NOW).items)).toEqual(["b"]);
  });

  it("粉丝缺失或非正整数：不进严格/放宽，只计 missingFollowers，不用别的数字估算", () => {
    const rows = [
      row("none", undefined, 90_000), row("zero", 0, 90_000), row("neg", -5, 90_000), row("frac", 10.5, 90_000),
      row("str", "123" as unknown as number, 90_000), row("ok", 10, 1000, { views: 1 } as Partial<LowFanRow>),
    ];
    const { items, stats } = selectLowFanHighLike(rows, cfg(), NOW);
    expect(ids(items)).toEqual(["ok"]);
    expect(stats).toMatchObject({ inWindow: 6, withFollowers: 1, missingFollowers: 5 });
  });

  it("fillMode=none 不足就不足；fillMode=likes 按点赞补满并标 filled（可含粉丝未知或偏高）", () => {
    const rows = [row("s", 10, 1000), row("big", 9_000_000, 80_000), row("unknown", undefined, 70_000), row("nolike", 10, undefined), row("low", 900_000, 5)];
    expect(ids(selectLowFanHighLike(rows, cfg({ poolSize: 3 }), NOW).items)).toEqual(["s"]);
    const filled = selectLowFanHighLike(rows, cfg({ poolSize: 3, fillMode: "likes" }), NOW);
    expect(filled.items.map(i => [i.id, i.tier])).toEqual([["s", "strict"], ["big", "filled"], ["unknown", "filled"]]);
    expect(filled.stats).toMatchObject({ strict: 1, relaxed: 0, filled: 2 });
  });

  it("档内点赞降序，同赞按 id；最多 poolSize 条", () => {
    const rows = ["c", "a", "b"].map(id => row(id, 10, 5000)).concat(row("top", 10, 9000));
    expect(ids(selectLowFanHighLike(rows, cfg({ poolSize: 3 }), NOW).items)).toEqual(["top", "a", "b"]);
  });

  it("同 id 只留一条：优先有粉丝数，其次有封面", () => {
    const rows = [
      row("dup", undefined, 9000, { source: "external" }),
      row("dup", 100, 3000, { source: "native" }),
      row("cov", 100, 2000, { source: "native" }),
      row("cov", 100, 2000, { source: "external", coverUrl: "https://example.invalid/c.jpg" }),
    ];
    const { items, stats } = selectLowFanHighLike(rows, cfg(), NOW);
    expect(items.find(i => i.id === "dup")).toMatchObject({ followers: 100, source: "native" });
    expect(items.find(i => i.id === "cov")?.coverUrl).toBeTruthy();
    expect(stats.inWindow).toBe(2);
  });
});

describe("上海日历滚动窗", () => {
  it("没有发布时间、无时区时刻、未来时间都排除", () => {
    const rows = [row("none", 10, 5000, { publishedAt: undefined }), row("naive", 10, 5000, { publishedAt: "2026-12-19T10:00:00" }),
      row("future", 10, 5000, { publishedAt: "2026-12-20T13:00:00+08:00" }), row("ok", 10, 5000)];
    expect(ids(selectLowFanHighLike(rows, cfg(), NOW).items)).toEqual(["ok"]);
  });

  it("上海日界：窗起点是上海当日 00:00 往前 windowDays-1 天，跨年也成立", () => {
    // 上海 2027-01-01 00:30
    const now = Date.parse("2026-12-31T16:30:00Z");
    expect(lowFanWindowStart(1, now)).toBe(Date.parse("2026-12-31T16:00:00Z"));
    const rows = [row("before", 10, 5000, { publishedAt: "2026-12-31T15:59:59Z" }), row("after", 10, 5000, { publishedAt: "2026-12-31T16:00:00Z" })];
    expect(ids(selectLowFanHighLike(rows, cfg({ windowDays: 1 }), now).items)).toEqual(["after"]);
    // 窗 3 天：上海 2026-12-30 00:00 起，跨年保留去年最后两天
    const span = [row("d29", 10, 5000, { publishedAt: "2026-12-29T23:59:59+08:00" }), row("d30", 10, 5000, { publishedAt: "2026-12-30" }),
      row("d31", 10, 5000, { publishedAt: String(Math.floor(Date.parse("2026-12-31T12:00:00+08:00") / 1000)) })];
    expect(ids(selectLowFanHighLike(span, cfg({ windowDays: 3 }), now).items).sort()).toEqual(["d30", "d31"]);
  });

  it("发布时间格式：纪元秒/毫秒、带时区 ISO、纯日期按上海", () => {
    expect(parseLowFanPublishedAt("1766000000")).toBe(1766000000_000);
    expect(parseLowFanPublishedAt("1766000000000")).toBe(1766000000_000);
    expect(parseLowFanPublishedAt("2026-12-30")).toBe(Date.parse("2026-12-29T16:00:00Z"));
    expect(parseLowFanPublishedAt("2026-12-30 10:00")).toBeNaN();
  });
});

describe("关键词比对", () => {
  it("纯英数词要求词边界", () => {
    expect(matchesLowFanKeyword("this is paid content", [], "AI")).toBe(false);
    expect(matchesLowFanKeyword("AI tools 2026", [], "ai")).toBe(true);
    expect(matchesLowFanKeyword("聊聊AI漫剧", [], "ai")).toBe(true);
    expect(matchesLowFanKeyword("学 C++ 入门", [], "c++")).toBe(true);
    expect(matchesLowFanKeyword("学 C 入门", [], "c++")).toBe(false);
  });
  it("中文做子字串，忽略标点与空白；标签也算", () => {
    expect(matchesLowFanKeyword("今天的AI漫剧教程", [], "漫剧")).toBe(true);
    expect(matchesLowFanKeyword("漫剧·教程合集", [], "漫剧教程")).toBe(true);
    expect(matchesLowFanKeyword("日常", ["#健身打卡"], "健身")).toBe(true);
    expect(matchesLowFanKeyword("日常", ["穿搭"], "健身")).toBe(false);
  });
  it("全形与大小写经 NFKC 统一；保留 + 与 #；多词都要命中", () => {
    expect(normalizeLowFanKeyword("ＡＩ，漫剧！#Tag+1")).toBe("ai 漫剧 #tag+1");
    expect(matchesLowFanKeyword("ＡＩ漫剧", [], "ai")).toBe(true);
    expect(matchesLowFanKeyword("AI 漫剧", ["#新手"], "AI 新手")).toBe(true);
    expect(matchesLowFanKeyword("AI 漫剧", [], "AI 新手")).toBe(false);
    expect(matchesLowFanKeyword("任意", [], "  ，。 ")).toBe(true);
  });
});

describe("预设赛道", () => {
  it("十二个赛道 id 唯一，查询参数只收预设 id 且不超过赛道数", async () => {
    const { LOW_FAN_TRACKS, lowFanQuerySchema } = await import("./lowFanHighLike");
    expect(LOW_FAN_TRACKS).toHaveLength(12);
    expect(new Set(LOW_FAN_TRACKS.map(t => t.id)).size).toBe(12);
    expect(lowFanQuerySchema.safeParse({ platform: "tiktok", tracks: ["health", "ai"] }).success).toBe(true);
    expect(lowFanQuerySchema.safeParse({ platform: "tiktok", tracks: ["unknown"] }).success).toBe(false);
    expect(lowFanQuerySchema.safeParse({ platform: "tiktok", tracks: Array(13).fill("ai") }).success).toBe(false);
  });

  it("赛道之间与关键词之间为「或」，短语内为「且」，英数词要求词边界", async () => {
    const { compileLowFanTracks, prepareLowFanText } = await import("./lowFanHighLike");
    expect(compileLowFanTracks([])).toBeNull();
    expect(compileLowFanTracks(undefined)).toBeNull();
    const match = compileLowFanTracks(["ai", "women", "food"])!;
    const hit = (title: string, tags: string[] = []) => match(prepareLowFanText(title, tags));
    expect(hit("我的 AI 工作流")).toEqual(["ai"]);
    expect(hit("I got paid today")).toEqual([]);
    expect(hit("痛经喝什么", ["早餐"])).toEqual(["women", "food"]);
    expect(hit("Period cramps relief")).toEqual(["women"]);
    expect(hit("my period is late")).toEqual([]);
    expect(hit("Easy meal-prep ideas")).toEqual(["food"]);
    expect(hit("假的标题", ["#aigc"])).toEqual(["ai"]);
  });

  it("预编译比对与 matchesLowFanKeyword 结果一致", async () => {
    const { compileLowFanKeyword, prepareLowFanText } = await import("./lowFanHighLike");
    for (const [title, tags, keyword] of [["AI 漫剧", [], "ai 漫剧"], ["paid", [], "ai"], ["中医调理", ["睡眠"], "调理 睡眠"]] as const) {
      const compiled = compileLowFanKeyword(keyword)!;
      expect(compiled(prepareLowFanText(title, [...tags]))).toBe(matchesLowFanKeyword(title, [...tags], keyword));
    }
  });
});
