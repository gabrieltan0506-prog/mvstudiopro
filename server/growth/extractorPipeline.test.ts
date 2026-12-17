import { afterEach, describe, expect, it, vi } from "vitest";
import {
  GROWTH_CAMP_PHASE2_MAX_TOKENS,
  GROWTH_CAMP_PHASE2_MODEL,
  GROWTH_CAMP_PHASE2_REASONING_EFFORT,
  growthCampPhase2InvokeOpts,
  resolveGrowthCampExtractScanEngine,
  resolveGrowthCampPhase2Engine,
  resolveGrowthCampPipelineMode,
  resolveGrowthCampStrategistEngine,
} from "./extractorPipeline.js";

describe("growth camp extractor pipeline engines", () => {
  afterEach(() => { vi.unstubAllEnvs(); });

  it("Phase 1 voice scan stays on Gemini (Vertex); default follows global default (2026-12-17: Hydrogen, was 3.5 Flash)", () => {
    vi.stubEnv("GROWTH_CAMP_EXTRACTOR_MODEL", "");
    vi.stubEnv("GEMINI_DEFAULT_MODEL", "");
    const scan = resolveGrowthCampExtractScanEngine();
    expect(scan.provider).toBe("vertex");
    expect(scan.modelName).toBe("gemini-4-hydrogen");
  });

  it("Phase 1 voice scan honours GROWTH_CAMP_EXTRACTOR_MODEL over GEMINI_DEFAULT_MODEL", () => {
    vi.stubEnv("GROWTH_CAMP_EXTRACTOR_MODEL", "gemini-3.5-flash");
    vi.stubEnv("GEMINI_DEFAULT_MODEL", "gemini-3.9-flash");
    expect(resolveGrowthCampExtractScanEngine().modelName).toBe("gemini-3.5-flash");
  });

  it("resolves Phase 2 to GPT-5.6 Sol with high / 128k", () => {
    const engine = resolveGrowthCampPhase2Engine();
    expect(engine).toEqual({
      modelName: GROWTH_CAMP_PHASE2_MODEL,
      provider: "openai",
      label: "GPT-5.6 Sol",
    });
    const opts = growthCampPhase2InvokeOpts(engine);
    expect(opts.modelName).toBe("gpt-5.6-sol");
    expect(opts.reasoningEffort).toBe(GROWTH_CAMP_PHASE2_REASONING_EFFORT);
    expect(opts.max_tokens).toBe(GROWTH_CAMP_PHASE2_MAX_TOKENS);
    expect(GROWTH_CAMP_PHASE2_REASONING_EFFORT).toBe("high");
    expect(GROWTH_CAMP_PHASE2_MAX_TOKENS).toBe(128_000);
  });

  it("maps legacy gpt-5.5 / gemini aliases to Phase 2 Sol", () => {
    expect(resolveGrowthCampStrategistEngine("gpt-5.5").modelName).toBe("gpt-5.6-sol");
    expect(resolveGrowthCampStrategistEngine("gemini-3.5-flash").modelName).toBe("gpt-5.6-sol");
    expect(resolveGrowthCampStrategistEngine("gemini-4-hydrogen").modelName).toBe("gpt-5.6-sol");
    expect(resolveGrowthCampPipelineMode()).toBe("extractor_plus_gpt56_sol_strategist");
  });
});
