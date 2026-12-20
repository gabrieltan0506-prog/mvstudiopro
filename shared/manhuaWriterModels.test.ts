import { expect, it } from "vitest";
import { MANHUA_WRITER_MODELS, manhuaWriterExpansionQuote } from "./manhuaWriterModels";
it("两模型名称不含版本，三集均报价18，局部扩写只收实际改写集", () => {
  // 线路一 / 二 / 三名称不含版本
  expect(MANHUA_WRITER_MODELS.map(x => x.label).slice(0, 2)).toEqual(["线路一", "线路二"]);
  expect(manhuaWriterExpansionQuote(3)).toEqual({ episodes: 3, credits: 18 });
  expect(manhuaWriterExpansionQuote(3, 2)).toEqual({ episodes: 2, credits: 12 });
  expect(manhuaWriterExpansionQuote(6, 6)).toEqual({ episodes: 1, credits: 6 });
  expect(manhuaWriterExpansionQuote(3, 12)).toEqual({ episodes: 1, credits: 6 });
});
it("新扩写报价至少三集且可增加；旧两集稿不修改", () => {
  expect(manhuaWriterExpansionQuote(2)).toEqual({episodes:3,credits:18});
  expect(manhuaWriterExpansionQuote(4)).toEqual({episodes:4,credits:24});
  expect(manhuaWriterExpansionQuote(6)).toEqual({episodes:6,credits:36});
});

it("2026-12-20 换线路：线路一 GLM 5.4 / 线路二 Hydrogen 每集 6，线路三 Opus 每集 80（12-20 由 25 上调）；旧值迁移；中性叫法", async () => {
  const m = await import("./manhuaWriterModels");
  expect(MANHUA_WRITER_MODELS.map(x => [x.id, x.label])).toEqual([["glm54", "线路一"], ["hydrogen", "线路二"], ["opus", "线路三"]]);
  expect(m.manhuaWriterModelLabel("opus")).toBe("线路三");
  expect(m.manhuaWriterModelLabel("carbon")).toBe("线路三");
  expect(m.manhuaWriterModelLabel("deepseek")).toBe("线路二");
  expect(m.MANHUA_WRITER_OPUS_EPISODE_CREDITS).toBe(80);
  expect(m.MANHUA_WRITER_CARBON_EPISODE_CREDITS).toBe(80);
  expect([m.manhuaWriterEpisodeCredits("opus"), m.manhuaWriterEpisodeCredits("glm54"), m.manhuaWriterEpisodeCredits("hydrogen")]).toEqual([80, 6, 6]);
  expect(m.manhuaWriterEpisodeCredits("carbon")).toBe(80);
  expect(manhuaWriterExpansionQuote(3, 0, "opus")).toEqual({ episodes: 3, credits: 240 });
  expect(manhuaWriterExpansionQuote(6, 5, "opus")).toEqual({ episodes: 2, credits: 160 });
  expect(manhuaWriterExpansionQuote(3, 0, "hydrogen")).toEqual({ episodes: 3, credits: 18 });
  expect(m.manhuaWriterModelSchema.parse("carbon")).toBe("opus");
  expect(m.manhuaWriterModelSchema.parse("glm")).toBe("glm54");
  expect(m.manhuaWriterModelSchema.parse("deepseek")).toBe("hydrogen");
  expect(m.manhuaWriterAuxModelSchema.parse("deepseek")).toBe("hydrogen");
  expect(m.manhuaWriterAuxModelSchema.safeParse("opus").success).toBe(false);
  expect(m.manhuaWriterAuxModelSchema.safeParse("carbon").success).toBe(false);
  // 其他文字步骤只走线路一 / 二
  expect(m.manhuaWriterAuxModel("opus")).toBe("glm54");
  expect(m.manhuaWriterAuxModel("carbon")).toBe("glm54");
  expect(m.manhuaWriterAuxModel("deepseek")).toBe("hydrogen");
  expect(Object.values(m.MANHUA_WRITER_MODEL_HINTS).join("")).not.toMatch(/gemini|carbon|glm|deepseek|evolink|vertex|claude|opus|hydrogen|anthropic/i);
});

it("降档按实际成功的线路收（裁定 4a）：选线路三（80）由 GLM 5.4 / Hydrogen 成功每集 6；选便宜档落到线路三也不多收", async () => {
  const m = await import("./manhuaWriterModels");
  expect(m.manhuaWriterChargedEpisodeCredits("opus", "opus")).toBe(80);
  expect(m.manhuaWriterChargedEpisodeCredits("opus", "glm54")).toBe(6);
  expect(m.manhuaWriterChargedEpisodeCredits("opus", "hydrogen")).toBe(6);
  expect(m.manhuaWriterChargedEpisodeCredits("glm54", "hydrogen")).toBe(6);
  expect(m.manhuaWriterChargedEpisodeCredits("hydrogen", "opus")).toBe(6);
  expect(m.manhuaWriterChargedEpisodeCredits("opus")).toBe(80);
  expect(manhuaWriterExpansionQuote(3, 0, "opus", "glm54")).toEqual({ episodes: 3, credits: 18 });
  expect(manhuaWriterExpansionQuote(3, 0, "opus", "hydrogen")).toEqual({ episodes: 3, credits: 18 });
  // 多次调用：取已用到的最高档
  expect(m.manhuaWriterSettledModel(["glm54", "opus"])).toBe("opus");
  expect(m.manhuaWriterSettledModel(["hydrogen", "glm54"])).toBe("hydrogen");
  expect(m.manhuaWriterSettledModel([])).toBeUndefined();
});
