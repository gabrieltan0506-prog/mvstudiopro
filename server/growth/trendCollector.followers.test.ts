import { describe, expect, it } from "vitest";

// trendCollector 体量大，导入成本计入用例预算。
describe("mapDouyinAwemeToTrendItem 作者粉丝数", () => {
  const aweme = (author: Record<string, unknown>) => ({ aweme_id: "100", desc: "作品", create_time: 1766000000, author, statistics: { digg_count: 5 } });
  it("有、没有、为 0、为字符串数字四种情况", async () => {
    const { mapDouyinAwemeToTrendItem } = await import("./trendCollector");
    expect(mapDouyinAwemeToTrendItem(aweme({ nickname: "a", follower_count: 12345 }), "b")?.followers).toBe(12345);
    expect(mapDouyinAwemeToTrendItem(aweme({ nickname: "a" }), "b")?.followers).toBeUndefined();
    expect(mapDouyinAwemeToTrendItem(aweme({ nickname: "a", follower_count: 0 }), "b")?.followers).toBeUndefined();
    expect(mapDouyinAwemeToTrendItem(aweme({ nickname: "a", follower_count: "12345" }), "b")?.followers).toBeUndefined();
    expect(mapDouyinAwemeToTrendItem(aweme({ nickname: "a", follower_count: 1.5 }), "b")?.followers).toBeUndefined();
    expect(mapDouyinAwemeToTrendItem({ ...aweme({}), author: undefined }, "b")?.followers).toBeUndefined();
  }, 60_000);
});
