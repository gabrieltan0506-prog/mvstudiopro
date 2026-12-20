/**
 * 低粉高赞卡片的纯逻辑单测。vitest 环境为 node（无 jsdom），组件渲染不在此测，
 * 可测逻辑（默认值、查询闸门、空状态、缺粉丝提示、复制文本）都抽在 lowFanHighLikePanel.ts。
 * 测试数据全部为虚构。
 */
import { describe, expect, it } from "vitest";
import { LOW_FAN_DEFAULTS, type LowFanItem, type LowFanStats } from "@shared/lowFanHighLike";
import {
  LOW_FAN_PLATFORM_OPTIONS,
  buildLowFanCopyText,
  buildLowFanQueryInput,
  createLowFanDraft,
  describeLowFanError,
  formatLowFanCount,
  formatLowFanPublishedAt,
  lowFanCensusRows,
  lowFanEmptyNotice,
  lowFanMissingFollowersNotice,
  lowFanQueryEnabled,
  lowFanTruncatedNotice,
  parseLowFanIntInput,
  safeLowFanHref,
} from "./lowFanHighLikePanel";

const baseStats: LowFanStats = {
  scanned: 100,
  inWindow: 60,
  keywordMatched: 60,
  withFollowers: 40,
  missingFollowers: 20,
  strict: 5,
  relaxed: 2,
  filled: 0,
};

const fakeItems: LowFanItem[] = [
  { id: "a1", platform: "douyin", source: "native", title: "示例标题一", author: "示例账号甲", url: "https://example.com/v/a1", likes: 5200, followers: 12000, tier: "strict" },
  { id: "b2", platform: "douyin", source: "external", title: "示例标题二", author: "示例账号乙", likes: 3100, followers: 52000, tier: "relaxed" },
  { id: "c3", platform: "douyin", source: "native", title: "  ", url: "https://example.com/v/c3", likes: 9000, tier: "filled" },
];

describe("默认值", () => {
  it("草稿默认取共享契约的 LOW_FAN_DEFAULTS，关键词为空，平台为第一个", () => {
    const draft = createLowFanDraft();
    expect(draft.config).toEqual(LOW_FAN_DEFAULTS);
    expect(draft.keyword).toBe("");
    expect(draft.platform).toBe("douyin");
  });

  it("每次新建草稿都是新对象，修改不会污染默认值", () => {
    const draft = createLowFanDraft();
    draft.config.maxFollowers = 999;
    expect(LOW_FAN_DEFAULTS.maxFollowers).not.toBe(999);
    expect(createLowFanDraft().config.maxFollowers).toBe(LOW_FAN_DEFAULTS.maxFollowers);
  });

  it("平台选项为五个，中文标签齐全", () => {
    expect(LOW_FAN_PLATFORM_OPTIONS.map((o) => o.label)).toEqual(["抖音", "小红书", "B站", "视频号", "TikTok"]);
  });
});

describe("按查询才请求", () => {
  it("未点查询（submitted 为 null）时不发请求", () => {
    expect(lowFanQueryEnabled(null)).toBe(false);
  });

  it("点查询后生成请求参数并放行；空白关键词不传", () => {
    const draft = { ...createLowFanDraft(), keyword: "   " };
    const built = buildLowFanQueryInput(draft);
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.input).not.toHaveProperty("keyword");
    expect(built.input.config).toEqual(LOW_FAN_DEFAULTS);
    expect(lowFanQueryEnabled(built.input)).toBe(true);
  });

  it("关键词会去首尾空白", () => {
    const built = buildLowFanQueryInput({ ...createLowFanDraft(), platform: "xiaohongshu", keyword: " 痛经 " });
    expect(built.ok && built.input.keyword).toBe("痛经");
    expect(built.ok && built.input.platform).toBe("xiaohongshu");
  });

  it("条件不合法时不生成请求，给出中文说明", () => {
    const draft = createLowFanDraft();
    draft.config.windowDays = 0;
    const built = buildLowFanQueryInput(draft);
    expect(built.ok).toBe(false);
    if (built.ok) return;
    expect(built.message).toContain("时间窗天数");
  });

  it("数字输入：空或非数字保留原值，小数取整", () => {
    expect(parseLowFanIntInput("", 40000)).toBe(40000);
    expect(parseLowFanIntInput("abc", 40000)).toBe(40000);
    expect(parseLowFanIntInput("1234.8", 40000)).toBe(1234);
  });
});

describe("空状态与提示", () => {
  it("无采集、无时间窗内容、全缺粉丝、无命中四种空状态文案不同", () => {
    expect(lowFanEmptyNotice({ ...baseStats, scanned: 0, inWindow: 0 })).toContain("暂无已采集内容");
    expect(lowFanEmptyNotice({ ...baseStats, inWindow: 0 })).toContain("时间窗");
    expect(lowFanEmptyNotice({ ...baseStats, withFollowers: 0 })).toContain("没有粉丝数");
    expect(lowFanEmptyNotice(baseStats)).toContain("没有符合条件");
  });

  it("缺粉丝数占比达一半才提示名单可能很短", () => {
    expect(lowFanMissingFollowersNotice(baseStats)).toBeNull();
    expect(lowFanMissingFollowersNotice({ ...baseStats, withFollowers: 10, missingFollowers: 30 })).toBe(
      "该平台目前多数内容没有粉丝数，名单可能很短",
    );
    expect(lowFanMissingFollowersNotice({ ...baseStats, withFollowers: 0, missingFollowers: 0 })).toBeNull();
  });

  it("视频号无粉丝数时说明仅博主本人可见，不当成故障", () => {
    const weixin = { ...baseStats, withFollowers: 0, missingFollowers: baseStats.inWindow };
    expect(lowFanEmptyNotice(weixin, "weixin_channels")).toBe("视频号粉丝数仅博主本人可见，无法按粉丝数筛选");
    expect(lowFanMissingFollowersNotice(weixin, "weixin_channels")).toBe("视频号粉丝数仅博主本人可见，无法按粉丝数筛选");
    expect(lowFanEmptyNotice({ ...baseStats, scanned: 0, inWindow: 0 }, "weixin_channels")).toContain("暂无已采集内容");
    expect(lowFanEmptyNotice(weixin, "douyin")).toContain("没有粉丝数");
  });

  it("truncated 为 true 时提示结果不完整", () => {
    expect(lowFanTruncatedNotice(false)).toBeNull();
    expect(lowFanTruncatedNotice(true)).toContain("不完整");
  });

  it("错误文案：非管理员被拒有专门说明，其他错误不透传原文", () => {
    expect(describeLowFanError({ data: { code: "FORBIDDEN" }, message: "x" })).toBe("仅管理员可查看低粉高赞名单");
    expect(describeLowFanError({ data: { code: "UNAUTHORIZED" } })).toBe("仅管理员可查看低粉高赞名单");
    expect(describeLowFanError(new Error("internal detail"))).not.toContain("internal");
    expect(describeLowFanError({ data: { code: "TOO_MANY_REQUESTS" } })).toContain("繁忙");
    expect(describeLowFanError({ data: { code: "PRECONDITION_FAILED" } })).toContain("采集库");
  });
});

describe("格式化", () => {
  it("数量：缺失为 -，万、亿换算", () => {
    expect(formatLowFanCount(undefined)).toBe("-");
    expect(formatLowFanCount(9876)).toBe("9876");
    expect(formatLowFanCount(12000)).toBe("1.2万");
    expect(formatLowFanCount(40000)).toBe("4万");
    expect(formatLowFanCount(250_000_000)).toBe("2.5亿");
  });

  it("发布时间按上海时区显示", () => {
    expect(formatLowFanPublishedAt("2026-01-31T16:30:00Z")).toBe("2026-02-01 00:30");
    expect(formatLowFanPublishedAt(undefined)).toBe("-");
  });

  it("链接只放行 http(s)", () => {
    expect(safeLowFanHref("https://example.com/v/1")).toBe("https://example.com/v/1");
    expect(safeLowFanHref("javascript:alert(1)")).toBeNull();
    expect(safeLowFanHref("not a url")).toBeNull();
  });

  it("字段体检按次数降序并换成中文平台名", () => {
    const rows = lowFanCensusRows([
      { platform: "douyin", path: "author.nickname", count: 3, types: ["string"] },
      { platform: "xiaohongshu", path: "user.fans", count: 8, types: ["number", "string"] },
    ]);
    expect(rows[0]).toEqual({ platform: "小红书", path: "user.fans", count: 8, types: "number / string" });
    expect(rows[1].platform).toBe("抖音");
  });
});

describe("勾选后复制的文字", () => {
  it("按名单编号顺序输出所选条目，缺失项写未知或无", () => {
    const text = buildLowFanCopyText(fakeItems, new Set(["c3", "a1"]));
    expect(text).toBe(
      [
        "1. 示例标题一",
        "账号：示例账号甲｜粉丝：12000｜点赞：5200",
        "链接：https://example.com/v/a1",
        "",
        "3. （无标题）",
        "账号：未知｜粉丝：未知｜点赞：9000",
        "链接：https://example.com/v/c3",
      ].join("\n"),
    );
  });

  it("未勾选时为空字符串", () => {
    expect(buildLowFanCopyText(fakeItems, new Set())).toBe("");
  });
});

describe("赛道", () => {
  it("草稿默认不选赛道；勾选按预设顺序；查询参数带上 tracks，不选则不带", async () => {
    const { LOW_FAN_TRACK_OPTIONS, toggleLowFanTrack, lowFanTrackLabels } = await import("./lowFanHighLikePanel");
    expect(createLowFanDraft().tracks).toEqual([]);
    expect(LOW_FAN_TRACK_OPTIONS).toHaveLength(12);
    let tracks = toggleLowFanTrack([], "ai");
    tracks = toggleLowFanTrack(tracks, "health");
    expect(tracks).toEqual(["health", "ai"]);
    expect(toggleLowFanTrack(tracks, "ai")).toEqual(["health"]);
    const withTracks = buildLowFanQueryInput({ ...createLowFanDraft(), platform: "tiktok", tracks });
    expect(withTracks.ok && withTracks.input.tracks).toEqual(["health", "ai"]);
    const none = buildLowFanQueryInput(createLowFanDraft());
    expect(none.ok && "tracks" in none.input).toBe(false);
    expect(lowFanTrackLabels(["ai", "health", "nope"])).toEqual(["健康养生", "AI工具"]);
  });

  it("复制文字带上命中的赛道标签", () => {
    const item: LowFanItem = { id: "t1", platform: "tiktok", source: "external", title: "假作品", author: "假账号", followers: 100, likes: 2000, tier: "strict", tracks: ["women", "health"] };
    expect(buildLowFanCopyText([item], new Set(["t1"]))).toContain("赛道：健康养生、女性健康");
    expect(buildLowFanCopyText([{ ...item, tracks: undefined }], new Set(["t1"]))).not.toContain("赛道");
  });
});

