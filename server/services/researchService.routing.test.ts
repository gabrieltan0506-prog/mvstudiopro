import { afterEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ callGemini3_1_Pro: vi.fn(async () => "vertex-text") }));
vi.mock("./vertexGemini31ProGlobal.js", () => ({
  callGemini3_1_Pro: h.callGemini3_1_Pro,
  describeVertexGemini31ProRouting: () => "test · global",
}));

import { generateResearchTextForTest } from "./researchService";

afterEach(() => { vi.unstubAllGlobals(); h.callGemini3_1_Pro.mockClear(); });

/** 2026-12-17：竞品调研 env 逃生门里 4 代型号与 3.1 Pro Preview 同走 Vertex，按所填型号送出，不走 Gemini key 路、不抛错。 */
describe("researchService 路由", () => {
  it.each(["gemini-4-neon", "gemini-4-hydrogen", "gemini-3.1-pro-preview"])("%s → Vertex（callGemini3_1_Pro，modelName 透传）", async (model) => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(generateResearchTextForTest(model, "p", 0)).resolves.toBe("vertex-text");
    expect(h.callGemini3_1_Pro).toHaveBeenCalledTimes(1);
    expect(h.callGemini3_1_Pro).toHaveBeenCalledWith("p", expect.objectContaining({ modelName: model, maxOutputTokens: 8192 }));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("gemini-3.1-pro（无 -preview）仍显式拒绝", async () => {
    await expect(generateResearchTextForTest("gemini-3.1-pro", "p", 0)).rejects.toThrow(/gemini-3\.1-pro 不支持/);
    expect(h.callGemini3_1_Pro).not.toHaveBeenCalled();
  });
});
