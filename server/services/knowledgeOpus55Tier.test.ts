/**
 * 图文手册卓越档（站长 2026-12-20）：Opus 5.5 官方 → GLM 5.4 → Vertex Hydrogen。全部用替身，不调用任何真实上游。
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import {
  KNOWLEDGE_CARD_DISTILL_MODEL_OPTIONS,
  KNOWLEDGE_CARD_DISTILL_MODEL_OPUS55,
  KNOWLEDGE_CARD_DISTILL_MODEL_CLAUDE_RETIRED,
  KNOWLEDGE_CARD_DISTILL_MODEL_GLM54,
  knowledgeCardDistillFeeForModel,
  knowledgeCardPageCreditsForModel,
  resolveKnowledgeCardDistillModel,
  preserveStoredKnowledgeCardModel,
  knowledgeCardRecordedModelLabel,
} from "../../shared/knowledgeCardDistillModels";
import { knowledgeCardCreditsForPages } from "../../shared/knowledgeCardPagination";
import { knowledgeTierExecutionFamily, knowledgeNewTierFamily, knowledgeNewTierFamilyFromModel } from "../../shared/knowledgePublicationParallel";
import { knowledgePublicationSchema } from "../../shared/knowledgePublication";
import { KNOWLEDGE_CARD_EXCELLENT_ORDER, knowledgeCardTierOrderForModel, knowledgeCardChainForPrimary, type KnowledgeCardGatewayStep } from "./knowledgeCardGatewayOrder";
import { knowledgeCardRefineChain, invokeDistillLlm } from "./knowledgeCardDistill";
import { __testDeriveGateways } from "./knowledgeCardLevelDerive";
import { invokeKnowledgePublicationRoutes, knowledgePlannedRoutes, assertKnowledgePaidModel, type KnowledgeModelRequest } from "./knowledgePublicationRoutes";
import { ClaudeOpusError } from "./claudeOpusCall";
import { KNOWLEDGE_PUBLICATION_RECEIPT_ROUTES, isKnowledgeAnthropicReturnedModel } from "./knowledgeModelCapabilities";
import { __setKnowledgeOpusHopDepsForTest, callKnowledgeOpusHop, KnowledgeOpusTruncatedError, redactKnowledgeOpusUrls } from "./knowledgeClaudeOpusHop";

afterEach(() => {
  vi.unstubAllEnvs();
  __setKnowledgeOpusHopDepsForTest(null);
});
const label = (s: KnowledgeCardGatewayStep) => `${s.gateway}:${s.tier}`;

describe("卓越档：档位身份与价格", () => {
  it("claude-opus-5-5 解析为卓越档；旧超凡 claude-opus-5 仍迁到标准、历史价 36/29 不变", () => {
    expect(resolveKnowledgeCardDistillModel("claude-opus-5-5")).toBe(KNOWLEDGE_CARD_DISTILL_MODEL_OPUS55);
    expect(resolveKnowledgeCardDistillModel(KNOWLEDGE_CARD_DISTILL_MODEL_CLAUDE_RETIRED)).toBe(KNOWLEDGE_CARD_DISTILL_MODEL_GLM54);
    expect(knowledgeCardPageCreditsForModel(KNOWLEDGE_CARD_DISTILL_MODEL_CLAUDE_RETIRED)).toEqual({ full: 36, discount: 29 });
    expect(preserveStoredKnowledgeCardModel(KNOWLEDGE_CARD_DISTILL_MODEL_OPUS55, KNOWLEDGE_CARD_DISTILL_MODEL_GLM54)).toBe(KNOWLEDGE_CARD_DISTILL_MODEL_OPUS55);
  });
  it("每页 36/29（前 8 页满价）、提炼费 75", () => {
    expect(knowledgeCardPageCreditsForModel(KNOWLEDGE_CARD_DISTILL_MODEL_OPUS55)).toEqual({ full: 36, discount: 29 });
    expect(knowledgeCardCreditsForPages(9, KNOWLEDGE_CARD_DISTILL_MODEL_OPUS55)).toBe(8 * 36 + 29);
    expect(knowledgeCardDistillFeeForModel(KNOWLEDGE_CARD_DISTILL_MODEL_OPUS55)).toBe(75);
    expect(knowledgeCardDistillFeeForModel("glm-5.4")).toBe(50);
    expect(knowledgeCardDistillFeeForModel("gemini-4-hydrogen")).toBe(30);
  });
  it("前台选单第三档「卓越 · Claude Opus 5.5」", () => {
    expect(KNOWLEDGE_CARD_DISTILL_MODEL_OPTIONS.map(o => o.id)).toEqual(["glm-5.4", "gemini-4-hydrogen", "claude-opus-5-5"]);
    expect(KNOWLEDGE_CARD_DISTILL_MODEL_OPTIONS[2]).toMatchObject({ labelZh: "卓越 · Claude Opus 5.5", creditsFull: 36 });
    expect(knowledgeCardRecordedModelLabel("claude-opus-5-5")).toBe("卓越 · Claude Opus 5.5");
  });
  it("档位 → 执行模型序：opus55；旧 claude-opus-5 落标准；稿件 family 校验接受 opus55", () => {
    expect(knowledgeTierExecutionFamily("claude-opus-5-5")).toBe("opus55");
    expect(knowledgeTierExecutionFamily("claude-opus-5")).toBe("glm54");
    expect(knowledgeNewTierFamily("opus55")).toBe("opus55");
    expect(knowledgeNewTierFamilyFromModel("claude-opus-5-5")).toBe("opus55");
    expect(knowledgeNewTierFamilyFromModel("claude-opus-5")).toBeUndefined();
    const parallel = (knowledgePublicationSchema as any).innerType?.().shape?.parallel ?? (knowledgePublicationSchema as any).shape?.parallel;
    expect(parallel.safeParse({ channels: {}, completed: [], family: "opus55" }).success).toBe(true);
    expect(parallel.safeParse({ channels: {}, completed: [], family: "opus5" }).success).toBe(false);
  });
});

describe("卓越档：调用顺序", () => {
  it("统稿 / 派生序：Opus 5.5 官方 → GLM 5.4（EvoLink → OpenRouter）→ Vertex Hydrogen→Neon→Carbon", () => {
    expect(KNOWLEDGE_CARD_EXCELLENT_ORDER.map(label)).toEqual(["anthropic:opus55", "evolink:glm54", "openrouter:glm54", "vertex:hydrogen", "vertex:neon", "vertex:carbon"]);
    expect(knowledgeCardTierOrderForModel("claude-opus-5-5")).toBe(KNOWLEDGE_CARD_EXCELLENT_ORDER);
    expect(knowledgeCardTierOrderForModel("claude-opus-5").map(label)).toEqual(["evolink:glm54", "openrouter:glm54"]);
    expect(knowledgeCardChainForPrimary(KNOWLEDGE_CARD_EXCELLENT_ORDER, "openrouter").map(label).slice(0, 3)).toEqual(["anthropic:opus55", "openrouter:glm54", "evolink:glm54"]);
  });
  it("统稿链按已配置钥匙过滤，Vertex 三跳收成一跳；未配 Anthropic 时直接 GLM 5.4", () => {
    vi.stubEnv("EVOLINK_API_KEY", "e"); vi.stubEnv("OPENROUTER_API_KEY", "o"); vi.stubEnv("VERTEX_PROJECT_ID", "p"); vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    expect(knowledgeCardRefineChain("claude-opus-5-5").map(label)).toEqual(["anthropic:opus55", "evolink:glm54", "openrouter:glm54", "vertex:hydrogen"]);
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    expect(knowledgeCardRefineChain("claude-opus-5-5").map(label)).toEqual(["evolink:glm54", "openrouter:glm54", "vertex:hydrogen"]);
    expect(knowledgeCardRefineChain("claude-opus-5").map(label)).toEqual(["evolink:glm54", "openrouter:glm54"]);
  });
  it("派生精华版：Opus → GLM 5.4 → Hydrogen；优良 / 标准不变", () => {
    vi.stubEnv("EVOLINK_API_KEY", "e"); vi.stubEnv("OPENROUTER_API_KEY", "o"); vi.stubEnv("VERTEX_PROJECT_ID", "p"); vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    expect(__testDeriveGateways("claude-opus-5-5").map(g => `${g.name}:${g.tier}`)).toEqual(["anthropic:opus55", "evolink:glm54", "openrouter:glm54", "vertex:hydrogen"]);
    expect(__testDeriveGateways("claude-opus-5-5", "openrouter").map(g => `${g.name}:${g.tier}`)).toEqual(["anthropic:opus55", "openrouter:glm54", "evolink:glm54", "vertex:hydrogen"]);
    expect(__testDeriveGateways("gemini-4-hydrogen").map(g => `${g.name}:${g.tier}`)).toEqual(["vertex:hydrogen", "evolink:glm54", "openrouter:glm54"]);
    expect(__testDeriveGateways("claude-opus-5").map(g => `${g.name}:${g.tier}`)).toEqual(["evolink:glm54", "openrouter:glm54"]);
  });
  it("审校 / 顾问路由：opus55 → Opus 四个路由位 → GLM 5.4 → Hydrogen；联网检索只走 Vertex Hydrogen", () => {
    const ids = knowledgePlannedRoutes({ executionFamily: "opus55" }).map(r => r.id);
    expect(ids).toEqual([
      "opus55-anthropic", "opus55-anthropic-retry-1", "opus55-anthropic-retry-2", "opus55-anthropic-retry-3",
      "glm54-evolink", "glm54-evolink-retry-1", "glm54-evolink-retry-2", "glm54-evolink-retry-3",
      "glm54-openrouter", "glm54-openrouter-retry-1", "glm54-openrouter-retry-2", "glm54-openrouter-retry-3",
      "hydrogen-vertex",
    ]);
    for (const family of ["opus55", "hydrogen", "glm54"] as const)
      expect(knowledgePlannedRoutes({ executionFamily: family, researchOnly: true }).map(r => r.id)).toEqual(["hydrogen-vertex"]);
    expect(KNOWLEDGE_PUBLICATION_RECEIPT_ROUTES).toContain("opus55-anthropic");
  });
  it("付费白名单：Anthropic 只认 claude-opus-5-5，联网检索不准走 Opus", () => {
    expect(() => assertKnowledgePaidModel("anthropic", "claude-opus-5-5", false)).not.toThrow();
    expect(() => assertKnowledgePaidModel("anthropic", "claude-opus-5-5", true)).toThrow();
    expect(() => assertKnowledgePaidModel("anthropic", "claude-opus-5", false)).toThrow();
    expect(() => assertKnowledgePaidModel("evolink", "claude-opus-5-5", false)).toThrow();
  });
});

/** 路由层替身：Opus 按 claudeOpusCall 的证据次序调用 saveEvidence（request → raw → parsed）。 */
function setup(options: { opus?: "ok" | "http-400" | "http-429" | "max_tokens" | "unknown" | "refusal"; glmFail?: boolean; images?: boolean } = {}) {
  const id = randomUUID(), sourceDigest = "c".repeat(64), storage = new Map<string, any>(), saveOrder: string[] = [];
  const source = { title: "测试", pages: [{ id, headline: "一页", body: "原文内容。", imageUrl: "" }] };
  const request: KnowledgeModelRequest = {
    executionFamily: "opus55",
    systemInstruction: { parts: [{ text: "测试指令" }] },
    contents: [{ role: "user", parts: [{ text: JSON.stringify({ sourceDigest, source }) }, ...(options.images ? [{ fileData: { mimeType: "image/jpeg", fileUri: "gs://bucket/page.jpg" } }] : [])] }],
    generationConfig: { temperature: 0.7, maxOutputTokens: 32768, responseMimeType: "application/json" },
  };
  const answer = { kind: "knowledge_publication_v1", sourceDigest, title: "主题", pages: [{ id, headline: "主题", body: "一句话主题。", imageDescription: "", imageStatus: "absent",
    facts: [{ term: "要点", statement: "一条。" }], cautions: [], reading: { version: 1, subtitle: "", accent: "jade", blocks: [{ type: "prose", title: "小节", note: "", text: "正文。" }] } }] };
  const models: string[] = [];
  const fetch = vi.fn(async (_url: string, init: any) => {
    const body = JSON.parse(init.body); models.push(body.model);
    if (options.glmFail) return new Response(JSON.stringify({ error: { message: "bad request" } }), { status: 400, headers: { "Content-Type": "application/json" } });
    return new Response(JSON.stringify({ model: body.model, choices: [{ finish_reason: "stop", message: { content: JSON.stringify(answer) } }] }), { status: 200, headers: { "Content-Type": "application/json" } });
  });
  const opusRequests: any[] = [];
  const opus = vi.fn(async (req: any) => {
    opusRequests.push(req);
    await req.saveEvidence("request", { model: req.model, messages: req.messages });
    if (options.opus === "unknown") throw new ClaudeOpusError("Claude 请求超时", 0, true);
    if (options.opus === "http-400" || options.opus === "http-429") {
      const status = options.opus === "http-400" ? 400 : 429;
      await req.saveEvidence("raw", { status, text: JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: "x" } }) });
      throw new ClaudeOpusError(`Claude HTTP ${status}`, status, status === 429);
    }
    await req.saveEvidence("raw", { status: 200, text: "event: message_start\ndata: {}\n\n" });
    if (options.opus === "refusal") { await req.saveEvidence("parsed", { stopReason: "refusal" }); throw new ClaudeOpusError("Claude 安全分类器拒答", 200, false); }
    const parsed = { text: JSON.stringify(answer), model: "claude-opus-5-5", stopReason: options.opus === "max_tokens" ? "max_tokens" : "end_turn", usage: { inputTokens: 10, outputTokens: 5 } };
    await req.saveEvidence("parsed", parsed);
    return { ...parsed, gateway: "anthropic" as const, rawText: "event: message_start" };
  });
  const hydrogen = vi.fn(async () => ({ text: JSON.stringify(answer), model: "gemini-4-hydrogen", gateway: "vertex" as const, finishReason: "STOP",
    usage: { inputTokens: 10, outputTokens: 5, thoughtsTokens: 1, cachedTokens: 0 }, searchQueries: [], sources: [], rawText: "{}",
    attempts: [{ model: "gemini-4-hydrogen" as const, ok: true, status: 200 }] }));
  const evidence = { prefix: "opus/0", read: async (k: string) => storage.get(k) ?? null, save: async (k: string, v: unknown) => { saveOrder.push(k); storage.set(k, structuredClone(v)); } };
  const deps = { key: () => "test-key", sign: (uri: string) => `https://signed.invalid/${uri.split("/").pop()}?X-Goog-Signature=secret`, thumbnail: async () => null, sleep: async () => {}, now: () => Date.now(), lateReceiptWaitMs: 0,
    fetch: fetch as any, log: () => {}, hydrogen: hydrogen as any, hydrogenConfigured: () => true, opus: opus as any, opusConfigured: () => true };
  return { request, evidence, deps, storage, fetch, opus, opusRequests, hydrogen, models, saveOrder };
}

describe("卓越档：审校 / 顾问路由实际调用（替身）", () => {
  it("Opus 成功：只调 Opus；request / raw / parsed 在解析前落档，回执如实记型号，签名不进证据", async () => {
    const f = setup({ opus: "ok", images: true });
    const out = JSON.parse((await invokeKnowledgePublicationRoutes(f.request, f.evidence, f.deps as any)).text);
    expect(out.gateway).toBe("opus55-anthropic");
    expect(out.modelVersion).toBe("claude-opus-5-5");
    expect(f.fetch).not.toHaveBeenCalled();
    expect(f.hydrogen).not.toHaveBeenCalled();
    expect(f.opusRequests[0].model).toBe("claude-opus-5-5");
    expect(f.opusRequests[0].effort).toBe("high");
    expect("temperature" in f.opusRequests[0]).toBe(false);
    const order = f.saveOrder.filter(k => /opus55-anthropic-(anthropic-request|raw-response|parsed|response)\.json$/.test(k)).map(k => k.split("/").pop());
    expect(order).toEqual(["opus55-anthropic-anthropic-request.json", "opus55-anthropic-raw-response.json", "opus55-anthropic-parsed.json", "opus55-anthropic-response.json"]);
    const receipt = f.storage.get("opus/0/route-opus55-anthropic.json");
    expect(receipt.model).toBe("claude-opus-5-5");
    expect(receipt.state).toBe("received");
    const stored = JSON.stringify(Array.from(f.storage.values()));
    expect(stored).not.toContain("X-Goog-Signature=secret");
    // 发给上游的请求仍带即时签名图片。
    expect(JSON.stringify(f.opusRequests[0].messages)).toContain("X-Goog-Signature=secret");
    // 回放：零调用。
    f.opus.mockClear();
    await invokeKnowledgePublicationRoutes(f.request, f.evidence, f.deps as any);
    expect(f.opus).not.toHaveBeenCalled();
  });
  it("拒答（或型号不符，调用层同样抛 200 不可重试）→ 不重试，直接换 GLM 5.4；只认 Opus 5.5 型号", async () => {
    const f = setup({ opus: "refusal" });
    const out = JSON.parse((await invokeKnowledgePublicationRoutes(f.request, f.evidence, f.deps as any)).text);
    expect(f.opus).toHaveBeenCalledTimes(1);
    expect(out.gateway).toBe("glm54-evolink");
    expect(f.storage.get("opus/0/route-opus55-anthropic.json").response.status).toBe(400);
    expect(isKnowledgeAnthropicReturnedModel("claude-opus-5-5")).toBe(true);
    expect(isKnowledgeAnthropicReturnedModel("claude-opus-5-5-20261201")).toBe(true);
    expect(isKnowledgeAnthropicReturnedModel("claude-sonnet-5")).toBe(false);
    expect(isKnowledgeAnthropicReturnedModel("claude-opus-5")).toBe(false);
  });
  it("Opus 明确 4xx → 不在同通道重试，落 GLM 5.4@EvoLink；原始错误回包保留", async () => {
    const f = setup({ opus: "http-400" });
    const out = JSON.parse((await invokeKnowledgePublicationRoutes(f.request, f.evidence, f.deps as any)).text);
    expect(out.gateway).toBe("glm54-evolink");
    expect(f.opus).toHaveBeenCalledTimes(1);
    expect(f.models).toEqual(["glm-5.4"]);
    expect(f.storage.get("opus/0/route-opus55-anthropic.json").response.status).toBe(400);
    expect(f.storage.get("opus/0/opus55-anthropic-raw-response.json").status).toBe(400);
  });
  it("Opus 限流 429：同通道退避重试 3 次后落 GLM 5.4", async () => {
    const f = setup({ opus: "http-429" });
    const out = JSON.parse((await invokeKnowledgePublicationRoutes(f.request, f.evidence, f.deps as any)).text);
    expect(f.opus).toHaveBeenCalledTimes(4);
    expect(out.gateway).toBe("glm54-evolink");
  });
  it("stop_reason=max_tokens 判截断失败（不当成功），直接换模型到 GLM 5.4", async () => {
    const f = setup({ opus: "max_tokens" });
    const out = JSON.parse((await invokeKnowledgePublicationRoutes(f.request, f.evidence, f.deps as any)).text);
    expect(f.opus).toHaveBeenCalledTimes(1);
    expect(out.gateway).toBe("glm54-evolink");
    expect(f.storage.get("opus/0/route-opus55-anthropic.json").state).toBe("failed");
  });
  it("Opus 与 GLM 5.4 都明确失败 → 落 Vertex Hydrogen", async () => {
    const f = setup({ opus: "http-400", glmFail: true });
    const out = JSON.parse((await invokeKnowledgePublicationRoutes(f.request, f.evidence, f.deps as any)).text);
    expect(out.gateway).toBe("hydrogen-vertex");
    expect(out.modelVersion).toBe("gemini-4-hydrogen");
    expect(f.models).toEqual(["glm-5.4", "z-ai/glm-5.4"]);
    expect(f.hydrogen).toHaveBeenCalledTimes(1);
  });
  it("Opus 结果未知（超时）→ 存 unknown、不切模型、不重购", async () => {
    const f = setup({ opus: "unknown" });
    await expect(invokeKnowledgePublicationRoutes(f.request, f.evidence, f.deps as any)).rejects.toThrow(/结果未知/);
    expect(f.fetch).not.toHaveBeenCalled();
    expect(f.storage.get("opus/0/route-opus55-anthropic.json").state).toBe("unknown");
  });
  it("Anthropic 未配置：记 not_configured、未发出，落 GLM 5.4", async () => {
    const f = setup({ opus: "ok" });
    const out = JSON.parse((await invokeKnowledgePublicationRoutes(f.request, f.evidence, { ...f.deps, opusConfigured: () => false } as any)).text);
    expect(f.opus).not.toHaveBeenCalled();
    expect(out.gateway).toBe("glm54-evolink");
    expect(f.storage.get("opus/0/route-opus55-anthropic.json")).toMatchObject({ state: "failed", sent: false });
  });
});

describe("卓越档：统稿 / 派生的 Opus 一跳（替身）", () => {
  it("callKnowledgeOpusHop：证据经 saveEvidence 落档；max_tokens 抛截断；签名查询串去掉", async () => {
    const saved: string[] = [];
    __setKnowledgeOpusHopDepsForTest({
      evidence: () => async (name) => { saved.push(name); },
      call: async (req) => { await req.saveEvidence?.("request", {}); await req.saveEvidence?.("raw", {}); await req.saveEvidence?.("parsed", {});
        return { text: "半截", model: "claude-opus-5-5", gateway: "anthropic", stopReason: "max_tokens", usage: { inputTokens: 1, outputTokens: 1 }, rawText: "" }; },
    });
    await expect(callKnowledgeOpusHop({ area: "t", system: "s", user: "u", maxTokens: 100 })).rejects.toBeInstanceOf(KnowledgeOpusTruncatedError);
    expect(saved).toEqual(["request", "raw", "parsed"]);
    expect(JSON.stringify(redactKnowledgeOpusUrls({ url: "https://storage.googleapis.com/b/o.jpg?X-Goog-Signature=abc" }))).not.toContain("abc");
  });
  it("统稿链首跳 Opus 成功即返回；Opus 失败交给下一跳", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    const calls: any[] = [];
    __setKnowledgeOpusHopDepsForTest({
      evidence: () => async () => undefined,
      call: async (req) => { calls.push(req); return { text: "## 小节\n- 要点一\n- 要点二\n".repeat(3), model: "claude-opus-5-5", gateway: "anthropic", stopReason: "end_turn", usage: { inputTokens: 1, outputTokens: 1 }, rawText: "" }; },
    });
    const out = await invokeDistillLlm({ sourceText: "原文", imageUrls: [], modelName: KNOWLEDGE_CARD_DISTILL_MODEL_OPUS55, minSections: 3, effort: "high",
      chainOverride: [{ gateway: "anthropic", tier: "opus55" }], chainRetry: false });
    expect(out).toContain("## 小节");
    expect(calls[0].model).toBe("claude-opus-5-5");
    expect(calls[0].effort).toBe("high");
    __setKnowledgeOpusHopDepsForTest({ evidence: () => async () => undefined, call: async () => { throw new ClaudeOpusError("Claude HTTP 529", 529, true); } });
    await expect(invokeDistillLlm({ sourceText: "原文", imageUrls: [], modelName: KNOWLEDGE_CARD_DISTILL_MODEL_OPUS55, minSections: 3, effort: "high",
      chainOverride: [{ gateway: "anthropic", tier: "opus55" }], chainRetry: false })).rejects.toThrow("算力紧张");
  });
});
