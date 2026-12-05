import { describe, expect, it } from "vitest";
import { BAZI_MATCH_TEXT_ZH, baziMatchDeepInputSchema, baziMatchFreeInputSchema } from "../../../shared/baziMatch";
import { SAMPLE_MATCH_RULES } from "./__fixtures__/rulesSample";
import { computeDeepMatchFacts, computeFreeMatch } from "./index";
import { BaziMatchRulesUnavailableError, loadBaziMatchRules, resetBaziMatchRulesCacheForTest, tryLoadBaziMatchRules, validateBaziMatchRulesData } from "./rulesData";
import { FEMALE_A, FEMALE_B, MALE_A, MALE_B } from "./testCharts";

const RID = "00000000-0000-4000-8000-000000000001";

describe("免费档", () => {
  it("四项逐条 + 固定声明，不合成总评", () => {
    const input = baziMatchFreeInputSchema.parse({ requestId: RID, a: MALE_B, b: FEMALE_A });
    const r = computeFreeMatch(input);
    expect(r.items).toHaveLength(4);
    expect(r.disclaimerZh).toBe("这一档只看表面，不分析三观、个性和两人的缘分");
    expect(r.charts.a.day).toBe("辛酉");
    expect(Object.keys(r)).not.toContain("grade");
  });
});

describe("深度档", () => {
  const input = baziMatchDeepInputSchema.parse({ requestId: RID, a: MALE_A, b: FEMALE_B, relationship: "dating", startYear: 2026 });
  it("资料档载入不到 → 不可用（调用方不扣费）", () => {
    expect(computeDeepMatchFacts(input, null)).toEqual({ available: false, reason: "rulesMissing", messageKey: "deepUnavailable" });
    expect(BAZI_MATCH_TEXT_ZH.deepUnavailable).toContain("不扣");
  });
  it("资料档不合格 → 不可用", () => {
    const bad = { ...SAMPLE_MATCH_RULES, contrast: { complement: { 乱写: "x" }, clash: {} } };
    expect(computeDeepMatchFacts(input, bad)).toMatchObject({ available: false, reason: "rulesInvalid" });
  });
  it("两盘并列、气场三条、十神对照、婚期、末尾民间四法", () => {
    const r = computeDeepMatchFacts(input, SAMPLE_MATCH_RULES);
    if (!r.available) throw new Error("应可用");
    const f = r.facts;
    expect(f.rulesVersion).toBe("test-0.0.1");
    expect(f.charts.a.pillars.day).toBe("辛酉");
    expect(f.charts.b.pillars.day).toBe("乙巳");
    expect(f.aura.map((x) => x.rule)).toEqual(["useGod", "complement", "hardMatch"]);
    // 两盘都带克配偶结构 → 硬配成立
    expect(f.aura[2]).toMatchObject({ holds: true, grade: "effort" });
    for (const x of f.aura) expect([null, "top", "effort"]).toContain(x.grade);
    expect(f.timing.mode).toBe("dating");
    expect(f.folk.items).toHaveLength(4);
    expect(f.folk.noteKey).toBe("folkAppendixNote");
    expect(JSON.stringify(f)).not.toMatch(/中等婚|过不长|准备离/);
  });
  it("已婚只出要留心的年份", () => {
    const r = computeDeepMatchFacts({ ...input, relationship: "married" }, SAMPLE_MATCH_RULES);
    if (!r.available) throw new Error("应可用");
    expect(r.facts.timing.mode).toBe("married");
  });
});

describe("私有资料档载入", () => {
  const deps = (buf: Buffer | null, generation = "g1") => ({ fetch: async () => (buf ? { buffer: buf, generation } : null), now: () => 0, log: () => {}, env: {} });
  it("对象不存在 → 抛不可用；tryLoad 回 null", async () => {
    resetBaziMatchRulesCacheForTest();
    await expect(loadBaziMatchRules(deps(null))).rejects.toBeInstanceOf(BaziMatchRulesUnavailableError);
    expect(await tryLoadBaziMatchRules(deps(null))).toEqual({ data: null, reason: "rulesMissing" });
  });
  it("JSON 坏 / 结构不对 → 不可用", async () => {
    resetBaziMatchRulesCacheForTest();
    expect((await tryLoadBaziMatchRules(deps(Buffer.from("{")))).data).toBeNull();
    resetBaziMatchRulesCacheForTest();
    expect(await tryLoadBaziMatchRules(deps(Buffer.from(JSON.stringify({ version: "x" }))))).toEqual({ data: null, reason: "rulesInvalid" });
  });
  it("合格 → 载入并缓存", async () => {
    resetBaziMatchRulesCacheForTest();
    const r = await loadBaziMatchRules(deps(Buffer.from(JSON.stringify(SAMPLE_MATCH_RULES))));
    expect(r.version).toBe("test-0.0.1");
    expect(validateBaziMatchRulesData(SAMPLE_MATCH_RULES).ok).toBe(true);
  });
  it("十神只给部分、某栏留空（如正官、七杀、正印、偏印的花钱方式）→ 仍合格、深度档可用", async () => {
    const partial = {
      ...SAMPLE_MATCH_RULES,
      tenGods: {
        ...SAMPLE_MATCH_RULES.tenGods,
        正官: { personality: "示例性格乙", spending: "" },
        七杀: { spending: "  " },
        正印: { personality: "示例性格丙", spending: "", expression: "" },
        偏印: { spending: "" },
      },
    };
    expect(validateBaziMatchRulesData(partial).ok).toBe(true);
    const input = baziMatchDeepInputSchema.parse({ requestId: RID, a: MALE_A, b: FEMALE_B, relationship: "married", startYear: 2026 });
    expect(computeDeepMatchFacts(input, partial).available).toBe(true);
    resetBaziMatchRulesCacheForTest();
    expect((await loadBaziMatchRules(deps(Buffer.from(JSON.stringify(partial))))).data.tenGods.七杀).toEqual({ spending: "" });
  });
  it("对象名可由环境变量覆盖", async () => {
    resetBaziMatchRulesCacheForTest();
    let asked = "";
    await tryLoadBaziMatchRules({ fetch: async (n: string) => { asked = n; return null; }, now: () => 0, log: () => {}, env: { BAZI_MATCH_RULES_OBJECT: "x/y.json" } });
    expect(asked).toBe("x/y.json");
  });
});
