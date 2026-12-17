import { describe, expect, it } from "vitest";
import {
  GEMINI_SCRIPT_DEFAULT_MODEL,
  GEMINI_SCRIPT_FALLBACK_MODEL,
  resolveGeminiScriptFallbackModel,
} from "./geminiScriptFallback";

describe("geminiScriptFallback", () => {
  it("maps 3.1 pro to the fallback model", () => {
    expect(resolveGeminiScriptFallbackModel("gemini-3.1-pro-preview", {})).toBe(
      GEMINI_SCRIPT_FALLBACK_MODEL,
    );
    expect(resolveGeminiScriptFallbackModel("gemini-3.1-pro", {})).toBe(GEMINI_SCRIPT_FALLBACK_MODEL);
  });

  it("2026-12-17：主模型缺省取领域缺省 Neon；Neon 失败同样换备援", () => {
    expect(GEMINI_SCRIPT_DEFAULT_MODEL).toBe("gemini-4-neon");
    expect(resolveGeminiScriptFallbackModel("gemini-4-neon", {})).toBe("gemini-4-hydrogen");
  });

  it("does not fallback flash to itself", () => {
    expect(resolveGeminiScriptFallbackModel("gemini-3-flash-preview", {})).toBeNull();
    expect(resolveGeminiScriptFallbackModel("gemini-4-hydrogen", {})).toBeNull();
  });

  it("2026-12-17：备援不写死，缺省 Hydrogen；GEMINI_SCRIPT_FALLBACK_MODEL 优先于 GEMINI_DEFAULT_MODEL", () => {
    expect(GEMINI_SCRIPT_FALLBACK_MODEL).toBe("gemini-4-hydrogen");
    expect(resolveGeminiScriptFallbackModel("gemini-3.1-pro-preview", { GEMINI_DEFAULT_MODEL: "gemini-3.9-flash" })).toBe("gemini-3.9-flash");
    expect(resolveGeminiScriptFallbackModel("gemini-3.1-pro-preview", {
      GEMINI_DEFAULT_MODEL: "gemini-3.9-flash",
      GEMINI_SCRIPT_FALLBACK_MODEL: "gemini-3-flash-preview",
    })).toBe("gemini-3-flash-preview");
    expect(resolveGeminiScriptFallbackModel("", {})).toBe("gemini-4-hydrogen");
  });
});
