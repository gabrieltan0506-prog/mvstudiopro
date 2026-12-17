import { describe, expect, it } from "vitest";
import {
  ADMIN_RESEARCH_ID_PATTERN,
  ADMIN_RESEARCH_MAX_IN_FLIGHT,
  ADMIN_RESEARCH_STALE_MS,
  ADMIN_RESEARCH_SYSTEM,
  AdminResearchError,
  adminResearchObjectName,
  buildAdminResearchRequest,
  createAdminResearchService,
  newAdminResearchId,
  type AdminResearchDeps,
} from "./adminResearchSearch";
import { buildKnowledgeHydrogenBody, KnowledgeHydrogenError, KNOWLEDGE_HYDROGEN_VERTEX_MODEL, type KnowledgeHydrogenResult } from "./knowledgeVertexHydrogen";

const RAW = JSON.stringify({ candidates: [{ content: { parts: [{ text: "结论" }] } }] });
const RESULT: KnowledgeHydrogenResult = {
  text: "结论：某工具月费 99 元（官网定价页，2026-12）。",
  model: "gemini-4-hydrogen",
  gateway: "vertex",
  finishReason: "STOP",
  usage: { inputTokens: 120, outputTokens: 480, thoughtsTokens: 900, cachedTokens: 0 },
  searchQueries: ["某工具 定价 2026", "某工具 月费"],
  sources: [{ url: "https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc", title: "example.com" }],
  rawText: RAW,
};

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>(res => { resolve = res; });
  return { promise, resolve };
}

function harness(overrides: Partial<AdminResearchDeps> = {}) {
  const store = new Map<string, unknown>();
  const writes: string[] = [];
  let clock = Date.parse("2026-12-17T02:00:00.000Z");
  let seq = 0;
  const deps: AdminResearchDeps = {
    configured: () => true,
    save: async (name, value) => { writes.push(name); store.set(name, JSON.parse(JSON.stringify(value))); },
    read: async name => (store.has(name) ? store.get(name) : null),
    call: async (_request, onRaw) => { await onRaw({ status: 200, text: RAW }); return RESULT; },
    now: () => new Date(clock),
    newId: () => `ars_20261217_${String(++seq).padStart(12, "0")}`,
    log: () => {},
    ...overrides,
  };
  return { service: createAdminResearchService(deps), store, writes, advance: (ms: number) => { clock += ms; } };
}

describe("站长调研检索：请求形状", () => {
  it("只打 Hydrogen、带搜索接地，系统指令在前、补充要求在后", () => {
    const request = buildAdminResearchRequest({ question: "AI 漫剧 2026 市场规模", systemHint: "只看中国大陆", thinkingLevel: "HIGH" });
    expect(request.model).toBe(KNOWLEDGE_HYDROGEN_VERTEX_MODEL);
    expect(request.grounded).toBe(true);
    expect(request.systemInstruction).toBe(`${ADMIN_RESEARCH_SYSTEM}\n\n只看中国大陆`);
    expect(request.contents).toEqual([{ role: "user", parts: [{ text: "AI 漫剧 2026 市场规模" }] }]);
    // 接地请求不带强制 JSON，工具为 googleSearch。
    const body = buildKnowledgeHydrogenBody(request);
    expect(body.tools).toEqual([{ googleSearch: {} }]);
    expect(body.generationConfig).not.toHaveProperty("responseMimeType");
  });

  it("编号可读、对象名四类分开，格式不对的编号拒绝", () => {
    const id = newAdminResearchId(new Date("2026-12-17T02:00:00Z"), "0A1b2C3d-4e5f-6789-abcd-ef0123456789");
    expect(id).toBe("ars_20261217_0a1b2c3d4e5f");
    expect(id).toMatch(ADMIN_RESEARCH_ID_PATTERN);
    expect(["request", "raw", "parsed", "error"].map(kind => adminResearchObjectName(id, kind as "raw"))).toEqual([
      `admin-research/${id}/request.json`, `admin-research/${id}/raw.json`, `admin-research/${id}/parsed.json`, `admin-research/${id}/error.json`,
    ]);
    expect(() => adminResearchObjectName("../x", "raw")).toThrow(AdminResearchError);
  });
});

describe("站长调研检索：执行与落档", () => {
  it("发起即返回；原始回包先于解析结果落档；完成后读到结论、检索词与来源", async () => {
    const gate = deferred();
    const { service, store, writes } = harness({
      call: async (_request, onRaw) => { await gate.promise; await onRaw({ status: 200, text: RAW }); return RESULT; },
    });
    const { id } = await service.start({ id: 1 }, { question: "某工具现在多少钱？" });
    expect(writes).toEqual([`admin-research/${id}/request.json`]);
    expect(store.get(`admin-research/${id}/request.json`)).toMatchObject({ id, userId: 1, question: "某工具现在多少钱？", thinkingLevel: "HIGH", model: KNOWLEDGE_HYDROGEN_VERTEX_MODEL });
    expect(await service.get(id)).toMatchObject({ status: "running", id });
    expect(service.inFlight()).toBe(1);

    gate.resolve();
    await service.settled(id);
    expect(writes).toEqual([`admin-research/${id}/request.json`, `admin-research/${id}/raw.json`, `admin-research/${id}/parsed.json`]);
    expect(store.get(`admin-research/${id}/raw.json`)).toMatchObject({ id, httpStatus: 200, text: RAW });
    expect(service.inFlight()).toBe(0);
    expect(await service.get(id)).toMatchObject({
      status: "done", id, text: RESULT.text, model: "gemini-4-hydrogen",
      searchQueries: RESULT.searchQueries, sources: RESULT.sources, usage: RESULT.usage,
    });
  });

  it("上游报错：原文照样落档，另记失败原因；不写解析结果，也不重试", async () => {
    let calls = 0;
    const { service, store, writes } = harness({
      call: async (_request, onRaw) => {
        calls += 1;
        await onRaw({ status: 429, text: '{"error":{"message":"quota"}}' });
        throw new KnowledgeHydrogenError("Vertex HTTP 429：quota", 429, true);
      },
    });
    const { id } = await service.start({ id: 1 }, { question: "某工具现在多少钱？" });
    await service.settled(id);
    expect(calls).toBe(1);
    expect(writes).toEqual([`admin-research/${id}/request.json`, `admin-research/${id}/raw.json`, `admin-research/${id}/error.json`]);
    expect(store.get(`admin-research/${id}/raw.json`)).toMatchObject({ httpStatus: 429 });
    expect(await service.get(id)).toEqual({ status: "failed", id, reason: "Vertex HTTP 429：quota", httpStatus: 429, retryable: true, startedAt: "2026-12-17T02:00:00.000Z", failedAt: "2026-12-17T02:00:00.000Z" });
    expect(service.inFlight()).toBe(0);
  });

  it("原始回包落档失败即判本次失败：不在没有原文存档的情况下采用结果", async () => {
    const store = new Map<string, unknown>();
    const { service } = harness({
      save: async (name, value) => { if (name.endsWith("/raw.json")) throw new Error("gcs down"); store.set(name, value); },
      read: async name => (store.has(name) ? store.get(name) : null),
    });
    const { id } = await service.start({ id: 1 }, { question: "某工具现在多少钱？" });
    await service.settled(id);
    expect(store.has(`admin-research/${id}/parsed.json`)).toBe(false);
    expect(await service.get(id)).toMatchObject({ status: "failed", reason: "gcs down" });
  });

  it("请求记录写不进：不占并发位，错误原样抛给发起方", async () => {
    const { service } = harness({ save: async () => { throw new Error("gcs down"); } });
    await expect(service.start({ id: 1 }, { question: "某工具现在多少钱？" })).rejects.toThrow("gcs down");
    expect(service.inFlight()).toBe(0);
  });
});

describe("站长调研检索：闸门与轮询", () => {
  it("同时在途到上限即拒绝；有任务结束后可再发", async () => {
    const gates: ReturnType<typeof deferred>[] = [];
    const { service } = harness({
      call: async (_request, onRaw) => { const gate = deferred(); gates.push(gate); await gate.promise; await onRaw({ status: 200, text: RAW }); return RESULT; },
    });
    const started = await Promise.all(Array.from({ length: ADMIN_RESEARCH_MAX_IN_FLIGHT }, (_, i) => service.start({ id: 1 }, { question: `第 ${i} 个问题` })));
    expect(service.inFlight()).toBe(ADMIN_RESEARCH_MAX_IN_FLIGHT);
    await expect(service.start({ id: 1 }, { question: "超出的问题" })).rejects.toMatchObject({ code: "BUSY" });
    await Promise.resolve(); // 让各任务走到各自的闸门
    gates[0]!.resolve();
    await service.settled(started[0]!.id);
    await expect(service.start({ id: 1 }, { question: "空出位后再发" })).resolves.toMatchObject({ id: expect.stringMatching(ADMIN_RESEARCH_ID_PATTERN) });
    gates.forEach(gate => gate.resolve());
  });

  it("并发发起不会越过上限（占位先于落档）", async () => {
    const { service } = harness({ call: () => new Promise(() => {}) });
    const outcomes = await Promise.allSettled(Array.from({ length: ADMIN_RESEARCH_MAX_IN_FLIGHT + 3 }, (_, i) => service.start({ id: 1 }, { question: `并发问题 ${i}` })));
    expect(outcomes.filter(o => o.status === "fulfilled")).toHaveLength(ADMIN_RESEARCH_MAX_IN_FLIGHT);
    expect(outcomes.filter(o => o.status === "rejected")).toHaveLength(3);
  });

  it("入参与配置检查在占位之前：过短、过长、通道未配置", async () => {
    const { service } = harness();
    await expect(service.start({ id: 1 }, { question: " 短 " })).rejects.toMatchObject({ code: "BAD_INPUT" });
    await expect(service.start({ id: 1 }, { question: "问".repeat(12_001) })).rejects.toMatchObject({ code: "BAD_INPUT" });
    await expect(service.start({ id: 1 }, { question: "正常问题", systemHint: "补".repeat(4_001) })).rejects.toMatchObject({ code: "BAD_INPUT" });
    const off = harness({ configured: () => false });
    await expect(off.service.start({ id: 1 }, { question: "正常问题" })).rejects.toMatchObject({ code: "NOT_CONFIGURED" });
    expect(off.writes).toEqual([]);
  });

  it("没有这次调研返回 null；进程重启丢失的任务，时限内仍报 running，过时限报 lost", async () => {
    const first = harness();
    expect(await first.service.get("ars_20261217_ffffffffffff")).toBeNull();
    // 另一个进程（部署前的旧机器）留下的请求记录：本进程没有这个在途任务。
    const id = "ars_20261217_000000000abc";
    first.store.set(`admin-research/${id}/request.json`, { id, startedAt: "2026-12-17T02:00:00.000Z" });
    expect(await first.service.get(id)).toEqual({ status: "running", id, startedAt: "2026-12-17T02:00:00.000Z" });
    first.advance(ADMIN_RESEARCH_STALE_MS + 1);
    expect(await first.service.get(id)).toEqual({ status: "lost", id, startedAt: "2026-12-17T02:00:00.000Z" });
  });
});
