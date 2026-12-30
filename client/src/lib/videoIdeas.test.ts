import { describe, expect, it } from "vitest";
import { ideaCategories, videoIdeas } from "@shared/videoIdeaCatalog";
import {
  appendIdea,
  ideaBrief,
  ideaChannels,
  suggestIdeas,
} from "./videoIdeas";

describe("视频创意选题", () => {
  it("编号连续且每类十条，每条都能生成独立建议", () => {
    expect(videoIdeas.map(i => i.id)).toEqual(
      Array.from({ length: 100 }, (_, i) => i + 1)
    );
    expect(ideaCategories).toHaveLength(10);
    for (const c of ideaCategories)
      expect(suggestIdeas("", "", c)).toHaveLength(10);
    for (const channel of ideaChannels)
      expect(suggestIdeas("", "", "", channel).length).toBeGreaterThan(0);
    for (const key of ["title", "hook", "action", "reason"] as const) {
      const texts = videoIdeas.map(i => i[key].trim());
      expect(new Set(texts).size).toBe(100);
      expect(texts.every(t => t.length >= (key === "title" ? 3 : 10))).toBe(
        true
      );
    }
    for (const item of videoIdeas) {
      expect(new Set(item.channels).size).toBe(2);
      expect(suggestIdeas("", String(item.id)).map(r => r.idea)).toEqual([
        item,
      ]);
      const text = appendIdea("", item, 8000).value;
      for (const k of [item.title, item.hook, item.action, item.reason])
        expect(text).toContain(k);
    }
  });
  it("背景中的两个方向优先，已加的内容不污染下一次选择", () => {
    const prompt = "我为职场新人讲睡眠。";
    const first = suggestIdeas(prompt)[0];
    expect(first.matched).toEqual(expect.arrayContaining(["健康", "职场"]));
    expect(
      suggestIdeas(appendIdea(prompt, videoIdeas[0], 8000).value!)
    ).toEqual(suggestIdeas(prompt));
    expect(suggestIdeas("")[0].matched).toEqual([]);
  });
  it("分类、关键词与账号方向取交集，空结果不擅自推荐", () => {
    expect(
      suggestIdeas("", "咖啡 上床", "可视化科普", "健康").map(r => r.idea.id)
    ).toEqual([83]);
    expect(suggestIdeas("", "083", "家庭记忆")).toEqual([]);
    expect(suggestIdeas("", "ai 便签")[0].idea.id).toBe(90);
    expect(suggestIdeas("", "01")[0].idea.id).toBe(1);
  });
  it.each([6000, 8000])("上限 %i 拦截超长和重复，不改动原稿", limit => {
    const idea = videoIdeas[89];
    const brief = ideaBrief(idea);
    const profile = "  甲\n".padEnd(limit - brief.length - 2, "乙");
    const result = appendIdea(profile, idea, limit).value!;
    expect(result).toBe(profile + "\n\n" + brief);
    expect(appendIdea(result, idea, limit).error).toMatch(/已加入/);
    expect(appendIdea(profile + "字", idea, limit).error).toMatch(/精简 1 个/);
  });
});
