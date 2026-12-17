import { afterEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ calls: [] as Array<{ model: string; config: Record<string, unknown> }> }));
vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    models = {
      generateContent: async (req: { model: string; config: Record<string, unknown> }) => {
        h.calls.push({ model: req.model, config: req.config });
        return { text: "{\"prompt\":\"ok\"}" };
      },
    };
  },
}));

import { callGemini35FlashCopywriting, callGemini35FlashImageTranslation } from "./gemini35FlashRuntime";

afterEach(() => { vi.unstubAllEnvs(); h.calls.length = 0; });

describe("Flash 文案 / 生图英文化：4 代不送采样参数", () => {
  it("缺省（Hydrogen）：不送 temperature / topP，思考档位与输出上限照送", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    for (const name of ["GEMINI_35_FLASH_MODEL", "GROWTH_CAMP_EXTRACTOR_MODEL", "GEMINI_FLASH_TRANSLATION_MODEL", "VERTEX_GEMINI_FLASH_TRANSLATION_MODEL", "VERTEX_GEMINI_COVER_TRANSLATION_MODEL", "GEMINI_DEFAULT_MODEL"]) vi.stubEnv(name, "");
    await callGemini35FlashCopywriting({ taskSystemInstruction: "写一句话", userText: "你好", temperature: 0.8, topP: 0.9 });
    await callGemini35FlashImageTranslation({ systemInstruction: "译成英文", userText: "你好" });
    expect(h.calls.map(call => call.model)).toEqual(["gemini-4-hydrogen", "gemini-4-hydrogen"]);
    for (const call of h.calls) {
      expect(call.config.temperature).toBeUndefined();
      expect(call.config.topP).toBeUndefined();
      expect(call.config.thinkingConfig).toEqual({ thinkingLevel: "HIGH", includeThoughts: false });
      expect(call.config.maxOutputTokens).toBeGreaterThanOrEqual(4096);
    }
    expect(h.calls[0]!.config.tools).toEqual([{ googleSearch: {} }]);
  });

  it("env 明写旧型号时维持原采样参数", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    vi.stubEnv("GEMINI_35_FLASH_MODEL", "gemini-3.5-flash");
    await callGemini35FlashCopywriting({ taskSystemInstruction: "写一句话", userText: "你好" });
    expect(h.calls[0]!.model).toBe("gemini-3.5-flash");
    expect(typeof h.calls[0]!.config.temperature).toBe("number");
    expect(typeof h.calls[0]!.config.topP).toBe("number");
  });
});
