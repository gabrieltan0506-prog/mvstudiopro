import { afterEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ calls: [] as Array<{ url: string; body: any }> }));
vi.mock("./vertexMedia.js", () => ({
  baseUrlForVertex: () => "https://aiplatform.test",
  getVertexAuthHeaders: async () => ({ Authorization: "Bearer test-token" }),
  fetchVertexJson: async (url: string, init: { body: string }) => {
    h.calls.push({ url, body: JSON.parse(init.body) });
    return { ok: true, status: 200, json: { candidates: [{ content: { parts: [{ text: "ok" }] } }] } };
  },
}));

import { callGemini3_1_Pro } from "./vertexGemini31ProGlobal";

afterEach(() => { vi.unstubAllEnvs(); h.calls.length = 0; });

describe("vertexGemini31ProGlobal（Vertex 高档文本）", () => {
  it("未指定模型 → 领域 vertexProText 缺省 gemini-4-neon；4 代不送 temperature / topP，思考 HIGH 照送", async () => {
    vi.stubEnv("VERTEX_PROJECT_ID", "test-project");
    vi.stubEnv("VERTEX_GEMINI_31_PRO_MODEL", "");
    vi.stubEnv("VERTEX_GEMINI_MODEL", "");
    await callGemini3_1_Pro("hi", { maxOutputTokens: 2048, temperature: 0.65 });
    expect(h.calls[0]!.url).toContain("/models/gemini-4-neon:generateContent");
    // 4 代思考计入输出上限：调用方给的 2048（首页智能向导）抬到 8192，避免被 HIGH 思考吃光而空回
    expect(h.calls[0]!.body.generationConfig).toEqual({
      maxOutputTokens: 8192,
      thinkingConfig: { includeThoughts: false, thinkingLevel: "HIGH" },
    });
  });

  it("输出上限：4 代不低于 8192、调用方给得更大时照给；旧型号按调用方原值", async () => {
    vi.stubEnv("VERTEX_PROJECT_ID", "test-project");
    vi.stubEnv("VERTEX_GEMINI_31_PRO_MODEL", "");
    vi.stubEnv("VERTEX_GEMINI_MODEL", "");
    await callGemini3_1_Pro("hi", { maxOutputTokens: 32768 });
    expect(h.calls[0]!.body.generationConfig.maxOutputTokens).toBe(32768);
    await callGemini3_1_Pro("hi");
    expect(h.calls[1]!.body.generationConfig.maxOutputTokens).toBe(65536);
    await callGemini3_1_Pro("hi", { modelName: "gemini-3.1-pro-preview", maxOutputTokens: 2048 });
    expect(h.calls[2]!.body.generationConfig.maxOutputTokens).toBe(2048);
  });

  it("env 写旧型号 / 调用方指定旧型号时维持原采样参数", async () => {
    vi.stubEnv("VERTEX_PROJECT_ID", "test-project");
    vi.stubEnv("VERTEX_GEMINI_31_PRO_MODEL", "gemini-3.1-pro-preview");
    await callGemini3_1_Pro("hi");
    expect(h.calls[0]!.url).toContain("/models/gemini-3.1-pro-preview:generateContent");
    expect(h.calls[0]!.body.generationConfig).toMatchObject({ temperature: 0.9, topP: 0.95 });
    await callGemini3_1_Pro("hi", { modelName: "gemini-4-hydrogen", temperature: 0.4 });
    expect(h.calls[1]!.url).toContain("/models/gemini-4-hydrogen:generateContent");
    expect(h.calls[1]!.body.generationConfig.temperature).toBeUndefined();
  });
});
