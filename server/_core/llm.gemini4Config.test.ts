import { afterEach, describe, expect, it, vi } from "vitest";
import { buildGeminiGenerationConfig } from "./llm";

afterEach(() => { vi.unstubAllEnvs(); });

/**
 * 2026-12-17：invokeLLM flash 档缺省由 2.5 Flash 改 Hydrogen。官方迁移指南（2026-12-12）：
 * 4 代不送 temperature / topP / topK、不送 thinkingBudget，不收 MINIMAL；思考计入输出上限。
 */
describe("buildGeminiGenerationConfig · Gemini 4 代", () => {
  it("不送采样参数与 thinkingBudget；未给推理档位不送 thinkingConfig", () => {
    const cfg = buildGeminiGenerationConfig("gemini-4-hydrogen", { type: "json_object" }, 8192, 0.2, 0.9);
    expect(cfg).toEqual({ responseMimeType: "application/json", maxOutputTokens: 8192 });
    const bare = buildGeminiGenerationConfig("gemini-4-neon", undefined);
    expect(bare).toEqual({});
    expect(JSON.stringify(bare)).not.toMatch(/thinking|temperature|topP|topK/);
  });

  it("推理档位映射成 thinkingLevel：minimal / none → LOW，max → XHIGH", () => {
    expect(buildGeminiGenerationConfig("gemini-4-hydrogen", undefined, undefined, 0.5, undefined, "minimal").thinkingConfig).toEqual({ thinkingLevel: "LOW" });
    expect(buildGeminiGenerationConfig("gemini-4-hydrogen", undefined, undefined, undefined, undefined, "none").thinkingConfig).toEqual({ thinkingLevel: "LOW" });
    expect(buildGeminiGenerationConfig("gemini-4-neon", undefined, undefined, undefined, undefined, "medium").thinkingConfig).toEqual({ thinkingLevel: "MEDIUM" });
    expect(buildGeminiGenerationConfig("gemini-4-carbon", undefined, undefined, undefined, undefined, "max").thinkingConfig).toEqual({ thinkingLevel: "XHIGH" });
    const cfg = buildGeminiGenerationConfig("gemini-4-hydrogen", undefined, undefined, 0.5, 0.9, "high");
    expect(cfg).toEqual({ thinkingConfig: { thinkingLevel: "HIGH" } });
  });

  it("调用方给的输出上限低于 2048 时提到 4096（防思考吃光空回）；2048 及以上原样", () => {
    expect(buildGeminiGenerationConfig("gemini-4-hydrogen", undefined, 500).maxOutputTokens).toBe(4096);
    expect(buildGeminiGenerationConfig("gemini-4-hydrogen", undefined, 2047).maxOutputTokens).toBe(4096);
    expect(buildGeminiGenerationConfig("gemini-4-hydrogen", undefined, 2048).maxOutputTokens).toBe(2048);
    expect(buildGeminiGenerationConfig("gemini-4-carbon", undefined, 1000).maxOutputTokens).toBe(4096);
  });

  it("旧型号分支不变：2.5 Flash 仍送 thinkingBudget 与 temperature，3.1 Pro 不送 thinking", () => {
    const flash25 = buildGeminiGenerationConfig("gemini-2.5-flash", undefined, 500, 0.3);
    expect(flash25.maxOutputTokens).toBe(500);
    expect(flash25.temperature).toBe(0.3);
    expect(flash25.thinkingConfig).toEqual({ thinkingBudget: 1024 });
    const pro31 = buildGeminiGenerationConfig("gemini-3.1-pro-preview", undefined);
    expect(pro31.maxOutputTokens).toBe(65536);
    expect(pro31.thinkingConfig).toBeUndefined();
  });
});
