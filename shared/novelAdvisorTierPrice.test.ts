import { describe, it, expect } from "vitest";
import {
  NOVEL_ADVISOR_PROMO_UNTIL,
  NOVEL_ADVISOR_TIER_OPTIONS,
  NOVEL_MODEL_OPTIONS,
  migrateNovelModelPreference,
  novelLaneOfModel,
  novelLaneOfPreference,
  novelModelLabel,
  novelModelSchema,
  resolveNovelAdvisorTierPrice,
} from "./novelWorkspace";

const tier = (value: string) => NOVEL_ADVISOR_TIER_OPTIONS.find(o => o.value === value)!;

describe("创作顾问档位（2026-12-20 换线路：卓越 Opus / 优秀 GLM 5.4 / 完美 Hydrogen）", () => {
  it("档位与价格：卓越 100（12-20 由 40 上调，目标毛利约 70%）/ 优秀 10 / 完美 5；卓越特价已过期，任何时刻都是 100", () => {
    expect(NOVEL_ADVISOR_TIER_OPTIONS.map(o => [o.value, o.label, o.credits])).toEqual([
      ["opus", "卓越", 100],
      ["glm54", "优秀", 10],
      ["hydrogen", "完美", 5],
    ]);
    expect(NOVEL_ADVISOR_PROMO_UNTIL).toBe("2026-12-01T00:00:00+08:00");
    for (const at of [new Date("2026-11-20T00:00:00+08:00"), new Date("2026-12-20T00:00:00+08:00")]) {
      expect(resolveNovelAdvisorTierPrice(tier("opus"), at)).toEqual({ credits: 100, promo: false });
      expect(resolveNovelAdvisorTierPrice(tier("glm54"), at)).toEqual({ credits: 10, promo: false });
      expect(resolveNovelAdvisorTierPrice(tier("hydrogen"), at)).toEqual({ credits: 5, promo: false });
    }
    // 结构保留：带特价字段的档位在截止前仍按特价算（以后再开特价可用）
    expect(resolveNovelAdvisorTierPrice({ credits: 40, promoCredits: 20, promoUntil: "2026-12-01T00:00:00+08:00" }, Date.parse("2026-11-30T00:00:00+08:00"))).toEqual({ credits: 20, originalCredits: 40, promo: true });
  });
  it("旧值迁移：carbon → opus、glm → glm54、deepseek → hydrogen；新值与 auto 原样；schema 收旧值、输出新值，未知值拒收", () => {
    expect(["carbon", "glm", "deepseek", "opus", "glm54", "hydrogen", "auto"].map(v => migrateNovelModelPreference(v))).toEqual([
      "opus", "glm54", "hydrogen", "opus", "glm54", "hydrogen", "auto",
    ]);
    expect(migrateNovelModelPreference(undefined)).toBeUndefined();
    expect(novelModelSchema.parse("carbon")).toBe("opus");
    expect(novelModelSchema.parse("deepseek")).toBe("hydrogen");
    expect(novelModelSchema.parse("auto")).toBe("auto");
    expect(novelModelSchema.safeParse("gemini-4-carbon").success).toBe(false);
    // 「自动」与缺省按优秀档执行
    expect([novelLaneOfPreference("auto"), novelLaneOfPreference(undefined), novelLaneOfPreference("carbon")]).toEqual(["glm54", "glm54", "opus"]);
  });
  it("前台只露线路名：选项与回执显示不含模型 / 供应商名；旧回执的模型标识照读、只换显示", () => {
    expect(NOVEL_MODEL_OPTIONS.map(o => o.value)).toEqual(["auto", "glm54", "hydrogen", "opus"]);
    expect(JSON.stringify(NOVEL_MODEL_OPTIONS.map(o => o.label))).not.toMatch(/claude|opus|gemini|hydrogen|glm|deepseek|carbon|anthropic|vertex|evolink|openrouter/i);
    expect(novelModelLabel("claude-opus-5-5")).toBe("线路三");
    expect(novelModelLabel("z-ai/glm-5.4")).toBe("线路一");
    expect(novelModelLabel("gemini-4-hydrogen")).toBe("线路二");
    // 旧回执：GLM 5.3 / DeepSeek / Carbon
    expect(novelModelLabel("z-ai/glm-5.3-flashx")).toBe("线路一");
    expect(novelModelLabel("deepseek/deepseek-v4.1-flash-1017")).toBe("线路二");
    expect(novelModelLabel("gemini-4-carbon")).toBe("线路三");
    expect(novelModelLabel("something-else")).toBe("创作线路");
    expect(novelLaneOfModel("claude-opus-5-5")).toBe("opus");
  });
});
