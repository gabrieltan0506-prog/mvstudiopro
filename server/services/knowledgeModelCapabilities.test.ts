import { describe, expect, it } from "vitest";
import {
  knowledgeModelCapabilities,
  knowledgeOutputBudget,
  knowledgePublicationRoutesForChannel,
  KNOWLEDGE_PUBLICATION_ROUTE_ORDER,
  KNOWLEDGE_PUBLICATION_ALL_ROUTES,
  KNOWLEDGE_PUBLICATION_RECEIPT_ROUTES,
} from "./knowledgeModelCapabilities";
import { isGlm53Model, isGlmAlwaysThinkingModel, GLM_54_EVOLINK_MODEL, GLM_54_OPENROUTER_MODEL } from "./glmModels";

describe("12-09 能力表与路由", () => {
  it("GLM 5.4：1M 上下文、输出 131072、吃图、OpenRouter 锁 Z.AI", () => {
    expect(knowledgeModelCapabilities("glm-5.4", "evolink")).toMatchObject({ model: "glm-5.4", contextTokens: 1_000_000, outputTokens: 131_072, vision: true });
    expect(knowledgeModelCapabilities("glm-5.4", "openrouter")).toMatchObject({ model: "z-ai/glm-5.4", provider: { order: ["Z.AI"] } });
  });
  it("Hydrogen / Neon / Carbon 只走 Vertex：1M、65536、吃图", () => {
    for (const m of ["gemini-4-hydrogen", "gemini-4-neon", "gemini-4-carbon"]) {
      expect(knowledgeModelCapabilities(m, "vertex")).toMatchObject({ model: m, contextTokens: 1_048_576, outputTokens: 65_536, vision: true });
      expect(() => knowledgeModelCapabilities(m, "evolink")).toThrow("Vertex");
    }
    expect(() => knowledgeModelCapabilities("glm-5.4", "vertex")).toThrow("Vertex");
    expect(knowledgeOutputBudget("gemini-4-neon", "vertex", Number.MAX_SAFE_INTEGER, 10)).toBe(65_536);
  });
  it("旧模型仍可查容量（旧回执回放）", () => {
    expect(knowledgeModelCapabilities("deepseek-v4.1-flash-1017", "evolink").outputTokens).toBe(384_000);
    expect(knowledgeModelCapabilities("glm-5.3-flashx", "openrouter").model).toBe("z-ai/glm-5.3-flashx");
  });
  it("新路由只有 GLM 5.4，默认 EvoLink 先；指定通道时该通道先", () => {
    expect(KNOWLEDGE_PUBLICATION_ROUTE_ORDER.every(r => r.model === "glm-5.4" || r.model === "z-ai/glm-5.4")).toBe(true);
    expect(KNOWLEDGE_PUBLICATION_ROUTE_ORDER[0]).toMatchObject({ id: "glm54-evolink", channel: "evolink", model: "glm-5.4" });
    expect(KNOWLEDGE_PUBLICATION_ROUTE_ORDER).toHaveLength(8);
    expect(knowledgePublicationRoutesForChannel("openrouter")[0]).toMatchObject({ id: "glm54-openrouter", model: "z-ai/glm-5.4" });
  });
  it("旧路由 ID 全保留供回放；Vertex 三型号各有回执 ID", () => {
    const ids = KNOWLEDGE_PUBLICATION_ALL_ROUTES.map(r => r.id);
    for (const id of ["openrouter", "evolink-retry-3", "glm-openrouter", "glm-evolink-retry-3"]) expect(ids).toContain(id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ["hydrogen-vertex", "neon-vertex", "carbon-vertex", "vertex"]) expect(KNOWLEDGE_PUBLICATION_RECEIPT_ROUTES).toContain(id);
  });
  it("GLM 恒开思考判定：5.3 系 + 5.4；isGlm53Model 原义不变", () => {
    expect(isGlmAlwaysThinkingModel(GLM_54_EVOLINK_MODEL)).toBe(true);
    expect(isGlmAlwaysThinkingModel(GLM_54_OPENROUTER_MODEL)).toBe(true);
    expect(isGlmAlwaysThinkingModel("glm-5.3-flashx")).toBe(true);
    expect(isGlm53Model("glm-5.4")).toBe(false);
    expect(isGlmAlwaysThinkingModel("deepseek-v4.1-flash-1017")).toBe(false);
  });
});
