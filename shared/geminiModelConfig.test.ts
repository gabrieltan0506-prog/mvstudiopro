import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  GEMINI_DEFAULT_MODEL_FALLBACK,
  GEMINI_RETIRED_MODEL_REPLACEMENTS,
  geminiModelForCall,
  isRetiredGeminiModel,
  GEMINI_MODEL_DOMAIN_DEFAULTS,
  GEMINI_MODEL_DOMAIN_ENVS,
  geminiModelDomainDefault,
  isGeminiProTierModel,
  isGemini4Model,
  stripGemini4SamplingParams,
  toGemini4ThinkingLevel,
  resetGeminiModelConfigWarningsForTest,
  resolveGeminiModel,
  type GeminiModelDomain,
} from "./geminiModelConfig";

/** 1110 用户令：Gemini 模型集中解析（全局缺省 + 各领域可选覆盖），调用处不写死。 */
describe("resolveGeminiModel", () => {
  const domains = Object.keys(GEMINI_MODEL_DOMAIN_ENVS) as GeminiModelDomain[];
  let warn: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    resetGeminiModelConfigWarningsForTest();
    warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });
  afterEach(() => { warn.mockRestore(); vi.unstubAllEnvs(); });

  const pinned = new Set(Object.keys(GEMINI_MODEL_DOMAIN_DEFAULTS));
  it("无领域缺省的领域一律 gemini-4-hydrogen（站长 12-17：3.8 Flash 已由 Hydrogen 取代，全部改 Hydrogen）", () => {
    expect(GEMINI_DEFAULT_MODEL_FALLBACK).toBe("gemini-4-hydrogen");
    for (const domain of domains.filter((d) => !pinned.has(d))) expect(resolveGeminiModel(domain, {})).toBe("gemini-4-hydrogen");
    expect(warn).not.toHaveBeenCalled();
  });

  it("1110c 领域缺省：只剩 Carbon / Neon 高档位 / Decision（12-17 起 Flash 类领域缺省已删，回落全局；Pro 级位置改 Neon）", () => {
    expect(GEMINI_MODEL_DOMAIN_DEFAULTS).toEqual({
      // 1111 Carbon 贵档四个领域（只在用户主动选择时调用）
      geminiCarbon: "gemini-4-carbon",
      manhuaDeepReadUpgrade: "gemini-4-carbon",
      musicMvDeepCompose: "gemini-4-carbon",
      novelWriterCarbon: "gemini-4-carbon",
      geminiScript: "gemini-4-neon",
      enterpriseAgent: "gemini-4-neon",
      vertexProText: "gemini-4-neon",
      geminiDecision: "gemini-decision-1",
    });
    for (const domain of Array.from(pinned)) {
      expect(GEMINI_MODEL_DOMAIN_ENVS).toHaveProperty(domain);
      const d = domain as GeminiModelDomain;
      expect(resolveGeminiModel(d, {})).toBe(geminiModelDomainDefault(d));
    }
    expect(geminiModelDomainDefault("audioTwoHop")).toBe("gemini-4-hydrogen");
  });

  it("1111 Carbon 领域：缺省 gemini-4-carbon，改全局缺省不影响；业务领域 env → GEMINI_CARBON_MODEL 依次覆盖", () => {
    const carbonDomains = ["geminiCarbon", "manhuaDeepReadUpgrade", "musicMvDeepCompose", "novelWriterCarbon"] as const;
    for (const d of carbonDomains) {
      expect(resolveGeminiModel(d, {})).toBe("gemini-4-carbon");
      expect(resolveGeminiModel(d, { GEMINI_DEFAULT_MODEL: "gemini-3.9-flash" })).toBe("gemini-4-carbon");
      expect(resolveGeminiModel(d, { GEMINI_CARBON_MODEL: "gemini-4-carbon-0115" })).toBe("gemini-4-carbon-0115");
    }
    expect(resolveGeminiModel("manhuaDeepReadUpgrade", { MANHUA_DEEP_READ_UPGRADE_MODEL: "gemini-4-x", GEMINI_CARBON_MODEL: "gemini-4-y" })).toBe("gemini-4-x");
    expect(resolveGeminiModel("musicMvDeepCompose", { MV_DEEP_COMPOSE_MODEL: "gemini-4-x", GEMINI_CARBON_MODEL: "gemini-4-y" })).toBe("gemini-4-x");
    expect(resolveGeminiModel("novelWriterCarbon", { NOVEL_WRITER_CARBON_MODEL: "gemini-4-x", GEMINI_CARBON_MODEL: "gemini-4-y" })).toBe("gemini-4-x");
    // 反向：Carbon env 不会把 Flash 领域与升级重读换成贵档
    expect(resolveGeminiModel("manhuaDeepRead", { GEMINI_CARBON_MODEL: "gemini-4-carbon" })).toBe("gemini-4-hydrogen");
    expect(resolveGeminiModel("manhuaDeepReadEscalation", { GEMINI_CARBON_MODEL: "gemini-4-carbon" })).toBe("gemini-4-hydrogen");
    expect(warn).not.toHaveBeenCalled();
  });

  it("领域缺省优先于 GEMINI_DEFAULT_MODEL；领域 env 仍可覆盖", () => {
    const env = { GEMINI_DEFAULT_MODEL: "gemini-3.9-flash" };
    expect(resolveGeminiModel("geminiScript", env)).toBe("gemini-4-neon");
    expect(resolveGeminiModel("audioTwoHop", env)).toBe("gemini-3.9-flash");
    expect(resolveGeminiModel("llmProTier", { LLM_GEMINI_PRO_TIER_MODEL: "gemini-3.9-flash" })).toBe("gemini-3.9-flash");
    expect(resolveGeminiModel("llmFlashTier", { LLM_GEMINI_FLASH_TIER_MODEL: "gemini-3.9-flash" })).toBe("gemini-3.9-flash");
    expect(resolveGeminiModel("strategicCoverDirector", { STRATEGIC_COVER_DIRECTOR_GEMINI_MODEL: "gemini-3.9-flash", VERTEX_GEMINI_31_PRO_MODEL: "gemini-3.1-pro-preview" })).toBe("gemini-3.9-flash");
  });

  it("1113 geminiDecision：缺省 gemini-decision-1，全局缺省不影响，GEMINI_DECISION_MODEL 可覆盖", () => {
    expect(resolveGeminiModel("geminiDecision", {})).toBe("gemini-decision-1");
    expect(resolveGeminiModel("geminiDecision", { GEMINI_DEFAULT_MODEL: "gemini-3.9-flash" })).toBe("gemini-decision-1");
    expect(resolveGeminiModel("geminiDecision", { GEMINI_DECISION_MODEL: "gemini-decision-2" })).toBe("gemini-decision-2");
    expect(warn).not.toHaveBeenCalled();
  });

  it("旧 env 兼容", () => {
    expect(resolveGeminiModel("growthCampExtractor", { GROWTH_CAMP_EXTRACTOR_MODEL: "gemini-3.9-flash" })).toBe("gemini-3.9-flash");
    // VERTEX_GEMINI_MODEL 原本两档共用：仍覆盖两档，但新档位 env 更具体、优先
    const vx = { VERTEX_GEMINI_MODEL: "gemini-3.9-flash" };
    expect(resolveGeminiModel("llmProTier", vx)).toBe("gemini-3.9-flash");
    expect(resolveGeminiModel("llmFlashTier", vx)).toBe("gemini-3.9-flash");
    expect(resolveGeminiModel("llmProTier", { ...vx, LLM_GEMINI_PRO_TIER_MODEL: "gemini-4.0-flash" })).toBe("gemini-4.0-flash");
    expect(resolveGeminiModel("strategicCoverDirector", { VERTEX_GEMINI_31_PRO_MODEL: "gemini-3.9-flash", VERTEX_GEMINI_MODEL: "gemini-4.0-flash" })).toBe("gemini-3.9-flash");
    expect(resolveGeminiModel("strategicCoverDirector", vx)).toBe("gemini-3.9-flash");
    // Flash 文案旧链顺序原样
    expect(resolveGeminiModel("flashCopywriting", { VERTEX_GEMINI_COVER_TRANSLATION_MODEL: "gemini-a", GROWTH_CAMP_EXTRACTOR_MODEL: "gemini-b" })).toBe("gemini-b");
    expect(resolveGeminiModel("compositeFlashTranslation", { VERTEX_GEMINI_FLASH_TRANSLATION_MODEL: "gemini-a", GEMINI_35_FLASH_MODEL: "gemini-b" })).toBe("gemini-a");
    expect(resolveGeminiModel("coverTranslation", { VERTEX_GEMINI_COVER_TRANSLATION_MODEL: "gemini-a", GEMINI_35_FLASH_MODEL: "gemini-b" })).toBe("gemini-a");
  });

  it("12-17 站长：Pro 级位置改 Neon（已批准，名称不含 pro 不告警）；env 覆写仍优先，env 写 Pro 级仍告警", () => {
    for (const d of ["geminiScript", "enterpriseAgent", "vertexProText"] as const) {
      expect(resolveGeminiModel(d, {})).toBe("gemini-4-neon");
      expect(resolveGeminiModel(d, { GEMINI_DEFAULT_MODEL: "gemini-3.9-flash" })).toBe("gemini-4-neon");
    }
    expect(warn).not.toHaveBeenCalled();
    expect(resolveGeminiModel("geminiScript", { GEMINI_SCRIPT_MODEL: "gemini-4-hydrogen" })).toBe("gemini-4-hydrogen");
    expect(resolveGeminiModel("geminiScript", { VERTEX_GEMINI_MODEL: "gemini-4-carbon" })).toBe("gemini-4-carbon");
    expect(resolveGeminiModel("enterpriseAgent", { ENTERPRISE_AGENT_GEMINI_MODEL: "gemini-4-hydrogen" })).toBe("gemini-4-hydrogen");
    expect(resolveGeminiModel("vertexProText", { VERTEX_GEMINI_31_PRO_MODEL: "gemini-4-x", VERTEX_GEMINI_MODEL: "gemini-4-y" })).toBe("gemini-4-x");
    expect(resolveGeminiModel("vertexProText", { VERTEX_GEMINI_MODEL: "gemini-4-y" })).toBe("gemini-4-y");
    expect(warn).not.toHaveBeenCalled();
    resolveGeminiModel("geminiScript", { GEMINI_SCRIPT_MODEL: "gemini-3.1-pro-preview" });
    resolveGeminiModel("geminiScript", { GEMINI_SCRIPT_MODEL: "gemini-3.1-pro-preview" });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]![0])).toMatch(/geminiScript.*GEMINI_SCRIPT_MODEL.*批准/);
  });

  it("4 代判定与参数口径：isGemini4Model / MINIMAL→LOW / 去采样参数", () => {
    for (const m of ["gemini-4-hydrogen", "gemini-4-neon", "gemini-4-carbon", "gemini-4-argon", " gemini-4-neon "]) expect(isGemini4Model(m)).toBe(true);
    for (const m of ["gemini-4.0-flash", "gemini-3.8-flash", "gemini-3.1-pro-preview", "gemini-40", "", undefined]) expect(isGemini4Model(m)).toBe(false);
    expect(toGemini4ThinkingLevel("MINIMAL")).toBe("LOW");
    expect(toGemini4ThinkingLevel("minimal")).toBe("LOW");
    expect(toGemini4ThinkingLevel("none")).toBe("LOW");
    expect(toGemini4ThinkingLevel("medium")).toBe("MEDIUM");
    expect(toGemini4ThinkingLevel("HIGH")).toBe("HIGH");
    expect(toGemini4ThinkingLevel("max")).toBe("XHIGH");
    expect(toGemini4ThinkingLevel("xhigh")).toBe("XHIGH");
    expect(toGemini4ThinkingLevel(undefined)).toBeUndefined();
    expect(toGemini4ThinkingLevel("weird")).toBeUndefined();
    const cfg = { temperature: 0.7, topP: 0.95, topK: 40, maxOutputTokens: 8192 };
    expect(stripGemini4SamplingParams("gemini-4-neon", cfg)).toEqual({ maxOutputTokens: 8192 });
    expect(stripGemini4SamplingParams("gemini-3-flash-preview", cfg)).toBe(cfg);
    expect(cfg).toEqual({ temperature: 0.7, topP: 0.95, topK: 40, maxOutputTokens: 8192 });
  });

  it("12-17 站长「把这些旧型号换掉」：五个 Flash 类领域缺省回落全局（Hydrogen），GEMINI_DEFAULT_MODEL 与领域 env 依次覆盖", () => {
    const flashDomains = ["llmFlashTier", "flashCopywriting", "compositeFlashTranslation", "coverTranslation", "growthCampExtractor"] as const;
    for (const d of flashDomains) {
      expect(GEMINI_MODEL_DOMAIN_DEFAULTS).not.toHaveProperty(d);
      expect(geminiModelDomainDefault(d)).toBe("gemini-4-hydrogen");
      expect(resolveGeminiModel(d, {})).toBe("gemini-4-hydrogen");
      expect(resolveGeminiModel(d, { GEMINI_DEFAULT_MODEL: "gemini-3.9-flash" })).toBe("gemini-3.9-flash");
    }
    expect(resolveGeminiModel("llmFlashTier", { LLM_GEMINI_FLASH_TIER_MODEL: "gemini-3.5-flash", GEMINI_DEFAULT_MODEL: "gemini-3.9-flash" })).toBe("gemini-3.5-flash");
    expect(resolveGeminiModel("growthCampExtractor", { GROWTH_CAMP_EXTRACTOR_MODEL: "gemini-3.5-flash", GEMINI_DEFAULT_MODEL: "gemini-3.9-flash" })).toBe("gemini-3.5-flash");
    // 仍在役的旧名 env 明写时尊重 env（不在取代表内）
    expect(resolveGeminiModel("flashCopywriting", { GEMINI_35_FLASH_MODEL: "gemini-3-flash-preview" })).toBe("gemini-3-flash-preview");
    expect(warn).not.toHaveBeenCalled();
  });

  it("12-17 新领域：缺省 Hydrogen；领域 env（含沿用的旧 env 名）按顺序优先于 GEMINI_DEFAULT_MODEL", () => {
    const g = { GEMINI_DEFAULT_MODEL: "gemini-3.9-flash" };
    const cases: Array<[GeminiModelDomain, string[]]> = [
      ["geminiScriptFallback", ["GEMINI_SCRIPT_FALLBACK_MODEL"]],
      ["testLabTranslate", ["VERTEX_TESTLAB_TRANSLATE_MODEL"]],
      ["mascotCare", ["GEMINI_MASCOT_CARE_MODEL", "GEMINI_DASHBOARD_TRAFFIC_MODEL"]],
      ["dashboardTrafficVertex", ["GEMINI_DASHBOARD_VERTEX_TRAFFIC_MODEL", "GEMINI_DASHBOARD_VERTEX_MODEL"]],
      ["dashboardNewsVertex", ["GEMINI_DASHBOARD_VERTEX_NEWS_MODEL", "GEMINI_DASHBOARD_VERTEX_MODEL"]],
      ["dashboardTrafficConsumer", ["GEMINI_DASHBOARD_TRAFFIC_MODEL"]],
      ["dashboardNewsConsumer", ["GEMINI_DASHBOARD_NEWS_MODEL"]],
      ["platformCoverStrategist", ["PLATFORM_COVER_STRATEGIST_MODEL"]],
      ["audioAnalysis", ["GEMINI_AUDIO_MODEL"]],
    ];
    for (const [d, envs] of cases) {
      expect(GEMINI_MODEL_DOMAIN_ENVS[d]).toEqual(envs);
      expect(GEMINI_MODEL_DOMAIN_DEFAULTS).not.toHaveProperty(d);
      expect(resolveGeminiModel(d, {})).toBe("gemini-4-hydrogen");
      expect(resolveGeminiModel(d, g)).toBe("gemini-3.9-flash");
      expect(resolveGeminiModel(d, { ...g, [envs[0]!]: "gemini-4-x" })).toBe("gemini-4-x");
      if (envs[1]) {
        expect(resolveGeminiModel(d, { ...g, [envs[1]]: "gemini-4-y" })).toBe("gemini-4-y");
        expect(resolveGeminiModel(d, { ...g, [envs[0]!]: "gemini-4-x", [envs[1]]: "gemini-4-y" })).toBe("gemini-4-x");
      }
    }
    expect(warn).not.toHaveBeenCalled();
  });

  it("1113 两个旧 Pro 领域：缺省回落全局（不再 3.1 Pro）；platformStage2 / deepResearchAssist 领域已删除", () => {
    for (const d of ["llmProTier", "strategicCoverDirector"] as const) {
      expect(resolveGeminiModel(d, {})).toBe(GEMINI_DEFAULT_MODEL_FALLBACK);
      expect(resolveGeminiModel(d, { GEMINI_DEFAULT_MODEL: "gemini-3.9-flash" })).toBe("gemini-3.9-flash");
    }
    expect(GEMINI_MODEL_DOMAIN_ENVS).not.toHaveProperty("platformStage2");
    expect(GEMINI_MODEL_DOMAIN_ENVS).not.toHaveProperty("deepResearchAssist");
    expect(warn).not.toHaveBeenCalled();
  });

  it("GEMINI_DEFAULT_MODEL 改全局；领域 env 只改该领域；读取时 trim、空白回落", () => {
    const env = { GEMINI_DEFAULT_MODEL: " gemini-3.9-flash ", MONTAGE_GRADE_ADVICE_MODEL: "gemini-4.0-flash", MV_SONG_HEARING_MODEL: "  " };
    expect(resolveGeminiModel("montageGradeAdvice", env)).toBe("gemini-4.0-flash");
    expect(resolveGeminiModel("mvSongHearing", env)).toBe("gemini-3.9-flash");
    expect(resolveGeminiModel("audioTwoHop", env)).toBe("gemini-3.9-flash");
    expect(resolveGeminiModel("manhuaDeepRead", env)).toBe("gemini-3.9-flash");
    expect(resolveGeminiModel("audioTwoHop", { GEMINI_AUDIO_TWO_HOP_MODEL: "gemini-3.9-flash-lite" })).toBe("gemini-3.9-flash-lite");
    expect(resolveGeminiModel("manhuaDeepRead", { MANHUA_DEEP_READ_MODEL: "gemini-3.9-flash" })).toBe("gemini-3.9-flash");
    expect(resolveGeminiModel("audioTwoHop", { GEMINI_DEFAULT_MODEL: "", GEMINI_AUDIO_TWO_HOP_MODEL: "\t" })).toBe("gemini-4-hydrogen");
  });

  it("精读升级模型：自身 env → 精读模型 env → 全局缺省", () => {
    expect(resolveGeminiModel("manhuaDeepReadEscalation", { GEMINI_DEFAULT_MODEL: "gemini-3.9-flash" })).toBe("gemini-3.9-flash");
    expect(resolveGeminiModel("manhuaDeepReadEscalation", { MANHUA_DEEP_READ_MODEL: "gemini-4.0-flash" })).toBe("gemini-4.0-flash");
    expect(resolveGeminiModel("manhuaDeepReadEscalation", { MANHUA_DEEP_READ_MODEL: "gemini-4.0-flash", MANHUA_DEEP_READ_ESCALATION_MODEL: "gemini-4.1-flash" })).toBe("gemini-4.1-flash");
  });

  it("默认读 process.env（改 env 即生效，无需改代码）", () => {
    vi.stubEnv("GEMINI_DEFAULT_MODEL", "");
    vi.stubEnv("MV_SONG_HEARING_MODEL", "");
    expect(resolveGeminiModel("mvSongHearing")).toBe("gemini-4-hydrogen");
    vi.stubEnv("MV_SONG_HEARING_MODEL", "gemini-3.9-flash");
    expect(resolveGeminiModel("mvSongHearing")).toBe("gemini-3.9-flash");
  });

  it("Pro 级（名称含 pro）记一条 console.warn 但不阻断；同一领域同一模型只记一次", () => {
    expect(isGeminiProTierModel("gemini-3.1-pro-preview")).toBe(true);
    expect(isGeminiProTierModel("gemini-3.8-flash")).toBe(false);
    expect(resolveGeminiModel("montageGradeAdvice", { MONTAGE_GRADE_ADVICE_MODEL: "gemini-3.1-pro-preview" })).toBe("gemini-3.1-pro-preview");
    expect(resolveGeminiModel("montageGradeAdvice", { MONTAGE_GRADE_ADVICE_MODEL: "gemini-3.1-pro-preview" })).toBe("gemini-3.1-pro-preview");
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]![0])).toMatch(/Pro 级.*批准/);
    resolveGeminiModel("manhuaDeepRead", { GEMINI_DEFAULT_MODEL: "gemini-3.1-pro-preview" });
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it("已被取代的型号：任何一级解析到 3.8 Flash 都改用 Hydrogen 并告警一次，不把请求送去已被取代的型号", () => {
    expect(GEMINI_RETIRED_MODEL_REPLACEMENTS).toEqual({
      "gemini-3.8-flash": "gemini-4-hydrogen",
      "gemini-2.5-flash": "gemini-4-hydrogen",
      "gemini-1.5-pro": "gemini-4-hydrogen",
      "gemini-3-pro-preview": "gemini-4-hydrogen",
      "gemini-3.1-pro": "gemini-4-hydrogen",
    });
    expect(isRetiredGeminiModel("gemini-3.8-flash")).toBe(true);
    expect(isRetiredGeminiModel("gemini-4-hydrogen")).toBe(false);
    expect(isRetiredGeminiModel(undefined)).toBe(false);
    expect(isRetiredGeminiModel("toString")).toBe(false);
    expect(geminiModelForCall("gemini-3.8-flash")).toBe("gemini-4-hydrogen");
    expect(geminiModelForCall("gemini-4-carbon")).toBe("gemini-4-carbon");
    // Fly 上还留着旧值：领域 env、旧兼容 env、全局 env 三级都会被换掉
    expect(resolveGeminiModel("videoBreakdown", { VIDEO_BREAKDOWN_MODEL: "gemini-3.8-flash" })).toBe("gemini-4-hydrogen");
    expect(resolveGeminiModel("videoBreakdown", { VIDEO_BREAKDOWN_MODEL: "gemini-3.8-flash" })).toBe("gemini-4-hydrogen");
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]![0])).toMatch(/VIDEO_BREAKDOWN_MODEL=gemini-3\.8-flash 已由新型号取代.*gemini-4-hydrogen/);
    expect(resolveGeminiModel("llmProTier", { VERTEX_GEMINI_MODEL: "gemini-3.8-flash" })).toBe("gemini-4-hydrogen");
    expect(resolveGeminiModel("audioTwoHop", { GEMINI_DEFAULT_MODEL: " gemini-3.8-flash " })).toBe("gemini-4-hydrogen");
    // 领域缺省仍优先于全局 env：取代别名不会把固定领域换成 Hydrogen
    expect(resolveGeminiModel("geminiCarbon", { GEMINI_DEFAULT_MODEL: "gemini-3.8-flash" })).toBe("gemini-4-carbon");
    // 被取代值之后的更低一级不再被读取（别名即结果，不回落）
    expect(resolveGeminiModel("mvSongHearing", { MV_SONG_HEARING_MODEL: "gemini-3.8-flash", GEMINI_DEFAULT_MODEL: "gemini-3.9-flash" })).toBe("gemini-4-hydrogen");
  });

  it("12-17 取代表新键：官方已停用 / ID 不存在的旧名改送 Hydrogen（取代先于 Pro 告警）；Pro 级或仍在役的旧名不在表内", () => {
    for (const old of ["gemini-2.5-flash", "gemini-1.5-pro", "gemini-3-pro-preview", "gemini-3.1-pro"]) {
      expect(isRetiredGeminiModel(old)).toBe(true);
      expect(geminiModelForCall(old)).toBe("gemini-4-hydrogen");
      expect(resolveGeminiModel("llmFlashTier", { LLM_GEMINI_FLASH_TIER_MODEL: old })).toBe("gemini-4-hydrogen");
    }
    expect(warn.mock.calls.every((c) => /已由新型号取代/.test(String(c[0])))).toBe(true);
    for (const kept of ["gemini-2.5-pro", "gemini-3.1-pro-preview", "gemini-3-flash-preview", "gemini-3.5-flash"]) {
      expect(isRetiredGeminiModel(kept)).toBe(false);
      expect(geminiModelForCall(kept)).toBe(kept);
    }
    // 3.1 Pro Preview 是模板学习历史身份（MANHUA_NATIVE_DEEP_READ_MODEL），不入取代表；画布文案缺省已改 Neon
    expect(GEMINI_RETIRED_MODEL_REPLACEMENTS).not.toHaveProperty("gemini-3.1-pro-preview");
    expect(resolveGeminiModel("geminiScript", {})).toBe("gemini-4-neon");
  });

  it("非 Gemini / 非法标识不送进 Gemini 端点：告警并回落下一级", () => {
    expect(resolveGeminiModel("manhuaDeepRead", { MANHUA_DEEP_READ_MODEL: "glm-5.3", GEMINI_DEFAULT_MODEL: "gemini-3.9-flash" })).toBe("gemini-3.9-flash");
    expect(resolveGeminiModel("audioTwoHop", { GEMINI_AUDIO_TWO_HOP_MODEL: "gemini-x/../evil" })).toBe("gemini-4-hydrogen");
    expect(warn).toHaveBeenCalledTimes(2);
  });
});
