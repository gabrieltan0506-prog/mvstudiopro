import { describe, it, expect, vi, afterEach } from "vitest";
const gatewayKeys = vi.hoisted(() => ({ openrouter: "test-key", evolink: "" }));
vi.mock("./openrouterGptImage2", () => ({
  getOpenRouterApiKey: () => gatewayKeys.openrouter,
}));
vi.mock("./gpt56CopywritingGateway", () => ({
  getEvolinkApiKey: () => gatewayKeys.evolink,
  getOpenRouterChatHeaders: () => ({}),
  OPENROUTER_CHAT_COMPLETIONS_URL: "https://test.invalid/chat",
  EVOLINK_CHAT_COMPLETIONS_URL: "https://fallback.invalid/chat",
}));
import {
  runManhuaNovelAdaptation,
  callNovelStage,
  createNovelStageCall,
  novelStageHopPlan,
  NOVEL_ALL_ROUTES_FAILED_ZH,
  NOVEL_OPUS_JSON_SUFFIX,
  type NovelRouteEvent,
  type NovelStageDeps,
} from "./manhuaNovelAdaptationRun";
import { ClaudeOpusError } from "./claudeOpusCall";
import { KnowledgeHydrogenError } from "./knowledgeVertexHydrogen";
import { inspectFragmentedDialogue } from "../../shared/manhuaNovelAdaptation";
const source = { label: "神话底本", text: "底本的因果与人物关系。".repeat(20) };
const good = {
  title: "补天人的女儿",
  text:
    "第一章\n" +
    "她把烧红的石头拨到一旁。「你若还要瞒着我，就自己去把那道裂口堵上。」\n母亲没有接碗。「先把门关好。外头的人不能听见。」\n".repeat(
      12
    ),
  adaptationNotes:
    "保留底本核心事件，增加母女之间的选择与代价；沿所选模板安排质问、回避与行动。",
};
const bad = {
  ...good,
  text:
    "第一章\n" + "娘：「那马……」女儿：「娘……」母亲：「走吧。」\n".repeat(30),
};
const input = {
  source,
  topic: "母女视角",
  brief: "偏悬疑",
  template:
    "已核完整模板：人物互相试探，第一次回答避重就轻，行动后才透露代价。",
  episodeCount: 2,
  requestId: "request-test",
  scriptPrompt: (n: any) => `模板=${input.template}\n小说=${n.text}`,
};
const reply = (text: string) => ({ text, model: "z-ai/glm-5.3-flashx" });
describe("底本→小说→模板剧情", () => {
  it("模板从小说阶段进入，下一段读取完整小说，保留原底本指纹", async () => {
    const call = vi
      .fn()
      .mockResolvedValueOnce(reply(JSON.stringify(good)))
      .mockResolvedValueOnce(reply("完整剧本" + good.text));
    const result = await runManhuaNovelAdaptation(input, call);
    expect(call.mock.calls[0][0]).toContain(input.template);
    expect(call.mock.calls[0][0]).toContain(source.text);
    expect(call.mock.calls[0][0]).toContain(input.topic);
    expect(call.mock.calls[1][0]).toContain(good.text);
    expect(call.mock.calls[1][0]).toContain(input.template);
    expect(result.novel.sourceSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(result.novel.text).toBe(good.text.trim());
  });
  it("1113 参考自查：缺省不附结果；开启时并行执行、只附在返回值，失败不影响改编", async () => {
    const call = () => vi.fn()
      .mockResolvedValueOnce(reply(JSON.stringify(good)))
      .mockResolvedValueOnce(reply("完整剧本" + good.text));
    const plain = await runManhuaNovelAdaptation(input, call());
    expect(plain).not.toHaveProperty("adaptationAdvisory");
    const advisory = { kind: "novel_adaptation_decision_check_v1", advisory: true, status: "ok", checkedAt: "t", novelSha256: "x", answers: {} } as const;
    const check = vi.fn(async () => advisory as any);
    const withCheck = await runManhuaNovelAdaptation(input, call(), check);
    expect(check).toHaveBeenCalledTimes(1);
    expect((check.mock.calls[0] as any[])[0].novel.text).toBe(good.text.trim());
    expect(withCheck.adaptationAdvisory).toEqual(advisory);
    expect(withCheck.markdown).toBe(plain.markdown);
    const failing = vi.fn(async () => { throw new Error("down"); });
    const survived = await runManhuaNovelAdaptation(input, call(), failing as any);
    expect(survived.markdown).toBe(plain.markdown);
    expect(survived).not.toHaveProperty("adaptationAdvisory");
  });
  it("没有模板零调用", async () => {
    const call = vi.fn();
    await expect(
      runManhuaNovelAdaptation({ ...input, template: "" }, call)
    ).rejects.toThrow("模板");
    expect(call).not.toHaveBeenCalled();
  });
  it("碎句泛滥只集中修一次再进入剧情；偶尔短句不会失败", async () => {
    const call = vi
      .fn()
      .mockResolvedValueOnce(reply(JSON.stringify(bad)))
      .mockResolvedValueOnce(reply(JSON.stringify(good)))
      .mockResolvedValueOnce(reply("剧情" + good.text));
    await runManhuaNovelAdaptation(input, call);
    expect(call).toHaveBeenCalledTimes(3);
    expect(call.mock.calls[1][0]).toContain("集中修订");
    expect(inspectFragmentedDialogue(good.text + "「走！」").fragmented).toBe(
      false
    );
  });
  it("反复碎句和格式错误不会进入后续生成", async () => {
    const call = vi.fn().mockResolvedValue(reply(JSON.stringify(bad)));
    await expect(runManhuaNovelAdaptation(input, call)).rejects.toThrow(
      "仍未通过"
    );
    expect(call).toHaveBeenCalledTimes(2);
    const malformed = vi.fn().mockResolvedValue(reply("不是小说JSON"));
    await expect(runManhuaNovelAdaptation(input, malformed)).rejects.toThrow(
      "格式"
    );
    expect(malformed).toHaveBeenCalledTimes(1);
  });
});
function stream(text: string, finish = "stop") {
  return new Response(
    `data: ${JSON.stringify({ choices: [{ delta: { content: text }, finish_reason: null }] })}\n\ndata: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: finish }] })}\n\ndata: [DONE]\n\n`,
    { headers: { "content-type": "text/event-stream" } }
  );
}

/** 测试依赖：GLM 两跳走 stub 的全局 fetch；Opus / Hydrogen 用假函数（不连任何真实上游）。 */
function fakeDeps(over: Partial<NovelStageDeps> & {
  opus?: (req: any) => Promise<any>;
  hydrogen?: (req: any, deps: any) => Promise<any>;
  hydrogenFetch?: (url: string, init: any) => Promise<Response>;
} = {}) {
  const saved: Array<[string, unknown]> = [];
  const deps: NovelStageDeps = {
    evolinkKey: () => "test-evolink-key",
    openRouterKey: () => "test-key",
    opusConfigured: () => true,
    hydrogenConfigured: () => true,
    callOpus: over.opus ?? (async () => { throw new Error("不应调用 Opus"); }),
    callHydrogen: over.hydrogen ?? (async () => { throw new Error("不应调用 Hydrogen"); }),
    hydrogenDeps: () => ({
      fetch: (over.hydrogenFetch ?? (async () => { throw new Error("不应调用 Vertex"); })) as any,
      authHeaders: async () => ({ Authorization: "Bearer test" }),
      projectId: () => "test-project",
    }),
    defaultSaver: async () => async (name: string, value: unknown) => { saved.push([name, value]); },
    ...over,
  };
  return { deps, saved };
}
const opusOk = (text: string, stopReason = "end_turn") => async (req: any) => {
  await req.saveEvidence?.("request", { model: "claude-opus-5-5" });
  await req.saveEvidence?.("raw", { status: 200, text: "event: message_stop" });
  await req.saveEvidence?.("parsed", { text });
  return { text, model: "claude-opus-5-5", gateway: "anthropic", stopReason, usage: { inputTokens: 1, outputTokens: 1 }, rawText: "event: message_stop" };
};
const vertexReply = (text: string, finishReason = "STOP") =>
  new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] }, finishReason }], modelVersion: "gemini-4-hydrogen", usageMetadata: {} }), { status: 200 });

describe("2026-12-20 三档跳序", () => {
  it("卓越：Opus → GLM 5.4（EvoLink → OpenRouter）→ Hydrogen；优秀 / 自动：GLM 5.4 两路 → Hydrogen；完美：Hydrogen → GLM 5.4 两路；旧值迁移", () => {
    const plan = (p: unknown) => novelStageHopPlan(p).map(h => `${h.tier}@${h.gateway}${h.model ? `:${h.model}` : ""}`);
    expect(plan("opus")).toEqual(["opus@anthropic", "glm54@evolink:glm-5.4", "glm54@openrouter:z-ai/glm-5.4", "hydrogen@vertex"]);
    expect(plan("glm54")).toEqual(["glm54@evolink:glm-5.4", "glm54@openrouter:z-ai/glm-5.4", "hydrogen@vertex"]);
    expect(plan("auto")).toEqual(plan("glm54"));
    expect(plan(undefined)).toEqual(plan("glm54"));
    expect(plan("hydrogen")).toEqual(["hydrogen@vertex", "glm54@evolink:glm-5.4", "glm54@openrouter:z-ai/glm-5.4"]);
    expect(plan("carbon")).toEqual(plan("opus"));
    expect(plan("glm")).toEqual(plan("glm54"));
    expect(plan("deepseek")).toEqual(plan("hydrogen"));
  });
});

describe("卓越（Opus 5.5）", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("Opus 成功：只调 Opus，回执线路 anthropic、tier=opus；json 阶段提示词要求只回 JSON；证据按跳目录落档", async () => {
    const opus = vi.fn(opusOk('{"title":"t"}'));
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    const { deps, saved } = fakeDeps({ opus });
    const events: NovelRouteEvent[] = [];
    const result = await createNovelStageCall(deps)("提示词", true, "req-opus", { modelPreference: "opus", onRouteEvent: async e => { events.push(e); } });
    expect(result).toMatchObject({ text: '{"title":"t"}', model: "claude-opus-5-5", tier: "opus", route: { attempt: 1, gateway: "anthropic", tier: "opus" } });
    expect(opus.mock.calls[0][0].messages[0].content).toBe("提示词" + NOVEL_OPUS_JSON_SUFFIX);
    expect(opus.mock.calls[0][0]).not.toHaveProperty("temperature");
    expect(fetch).not.toHaveBeenCalled();
    expect(saved.map(([n]) => n.split("/").at(-1))).toEqual(["request", "raw", "parsed"]);
    expect(new Set(saved.map(([n]) => n.split("/").slice(0, -1).join("/"))).size).toBe(1);
    expect(saved[0][0]).toMatch(/^[a-f0-9]{12}\/1-opus-[a-f0-9]{8}\/request$/);
    expect(events.map(e => e.phase)).toEqual(["input", "response", "selected"]);
  });
  it("旧值 carbon 走卓越线路", async () => {
    const opus = vi.fn(opusOk("正文"));
    const { deps } = fakeDeps({ opus });
    expect((await createNovelStageCall(deps)("x", false, "r", { modelPreference: "carbon" })).tier).toBe("opus");
  });
  it.each([
    ["HTTP 529 过载", new ClaudeOpusError("Claude HTTP 529", 529, true)],
    ["HTTP 400", new ClaudeOpusError("Claude HTTP 400", 400, false)],
    ["拒答", new ClaudeOpusError("Claude 安全分类器拒答", 200, false)],
  ])("Opus %s → 换 GLM 5.4（EvoLink 先）", async (_name, error) => {
    const fetch = vi.fn().mockResolvedValueOnce(stream("GLM 完整结果")); vi.stubGlobal("fetch", fetch);
    const { deps } = fakeDeps({ opus: async () => { throw error; } });
    const events: NovelRouteEvent[] = [];
    const result = await createNovelStageCall(deps)("x", false, "r", { modelPreference: "opus", onRouteEvent: async e => { events.push(e); } });
    expect(result).toMatchObject({ text: "GLM 完整结果", tier: "glm54", route: { attempt: 2, gateway: "evolink", model: "glm-5.4" } });
    expect(fetch.mock.calls[0][0]).toBe("https://fallback.invalid/chat");
    const body = JSON.parse(fetch.mock.calls[0][1].body);
    expect(body).toMatchObject({ model: "glm-5.4", reasoning_effort: "high", stream: true });
    expect(body).not.toHaveProperty("thinking");
    expect(events.find(e => e.phase === "failure")).toMatchObject({ willFallback: true, route: { tier: "opus" } });
  });
  it("Opus 写坏（max_tokens 截断 / 空回 / 校验不过）→ 换下一跳", async () => {
    for (const [opus, validate] of [
      [opusOk("半截", "max_tokens"), undefined],
      [opusOk("   "), undefined],
      [opusOk("不合格"), (t: string) => { if (t === "不合格") throw new Error("结构不符"); }],
    ] as const) {
      const fetch = vi.fn().mockResolvedValueOnce(stream("GLM 合格结果")); vi.stubGlobal("fetch", fetch);
      const { deps } = fakeDeps({ opus });
      const result = await createNovelStageCall(deps)("x", false, "r", { modelPreference: "opus", validate: validate as any });
      expect(result.tier).toBe("glm54");
      expect(fetch).toHaveBeenCalledTimes(1);
    }
  });
  it("Opus 未决（超时 / 断流 / 已有正文后的流内错误）不重投，提示不含模型名", async () => {
    for (const error of [
      new ClaudeOpusError("Claude 请求超时", 0, true),
      new ClaudeOpusError("Claude 流未正常结束", 200, true),
    ]) {
      const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
      const { deps } = fakeDeps({ opus: async () => { throw error; } });
      const failure = await createNovelStageCall(deps)("x", false, "r", { modelPreference: "opus" }).catch(e => e);
      expect(failure.message).toContain("旧稿保留");
      expect(failure.message).not.toMatch(/claude|opus|anthropic/i);
      expect(fetch).not.toHaveBeenCalled();
    }
    // 流内错误：此前已有正文 → 未决不换跳；此前无正文 → 确定未成，换跳
    const midStream = async (req: any) => {
      await req.saveEvidence("raw", { status: 200, text: 'data: {"type":"content_block_delta"}\n\ndata: {"type":"error"}' });
      throw new ClaudeOpusError("Claude 流内错误：overloaded_error", 529, true);
    };
    const fetch = vi.fn().mockImplementation(async () => stream("GLM")); vi.stubGlobal("fetch", fetch);
    await expect(createNovelStageCall(fakeDeps({ opus: midStream }).deps)("x", false, "r", { modelPreference: "opus" })).rejects.toThrow("旧稿保留");
    expect(fetch).not.toHaveBeenCalled();
    const early = async (req: any) => {
      await req.saveEvidence("raw", { status: 200, text: 'data: {"type":"error"}' });
      throw new ClaudeOpusError("Claude 流内错误：overloaded_error", 529, true);
    };
    expect((await createNovelStageCall(fakeDeps({ opus: early }).deps)("x", false, "r", { modelPreference: "opus" })).tier).toBe("glm54");
  });
  it("证据写入失败：停手，不换跳（避免重复付费）", async () => {
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    const { deps } = fakeDeps({ opus: opusOk("正文") });
    const failure = await createNovelStageCall(deps)("x", false, "r", { modelPreference: "opus", saveEvidence: async () => { throw new Error("gcs down"); } }).catch(e => e);
    expect(failure.code).toBe("NOVEL_EVIDENCE_WRITE_FAILED");
    expect(fetch).not.toHaveBeenCalled();
  });
  it("Opus → GLM 两路都拒 → Hydrogen（Vertex）成功：原始回包先落档再解析，tier=hydrogen", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(new Response("busy", { status: 503 })).mockResolvedValueOnce(new Response("busy", { status: 429 }));
    vi.stubGlobal("fetch", fetch);
    const order: string[] = [];
    const hydrogenFetch = vi.fn(async () => { order.push("fetch"); return vertexReply('{"ok":1}'); });
    const { deps, saved } = fakeDeps({
      opus: async () => { throw new ClaudeOpusError("Claude HTTP 503", 503, true); },
      callHydrogen: async (req, d) => {
        const { callKnowledgeVertexHydrogen } = await import("./knowledgeVertexHydrogen");
        const result = await callKnowledgeVertexHydrogen(req, d);
        order.push("parsed-by-callee");
        return result;
      },
      hydrogenFetch,
      defaultSaver: async () => async (name: string, value: unknown) => { order.push(`save:${name.split("/").at(-1)}`); saved.push([name, value]); },
    });
    const result = await createNovelStageCall(deps)("x", true, "r", { modelPreference: "opus" });
    expect(result).toMatchObject({ text: '{"ok":1}', tier: "hydrogen", model: "gemini-4-hydrogen", route: { attempt: 4, gateway: "vertex" } });
    expect(fetch.mock.calls.map(c => JSON.parse(c[1].body).model)).toEqual(["glm-5.4", "z-ai/glm-5.4"]);
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toMatchObject({ provider: { order: ["Z.AI"] }, reasoning: { effort: "high" } });
    expect(order).toEqual(["save:request", "fetch", "save:raw", "parsed-by-callee", "save:parsed"]);
    const vertexBody = saved.find(([n]) => n.endsWith("/request"))![1] as any;
    expect(vertexBody.generationConfig).toMatchObject({ responseMimeType: "application/json", thinkingConfig: { thinkingLevel: "HIGH" } });
    expect(vertexBody.generationConfig).not.toHaveProperty("temperature");
  });
  it("全部跳都确定失败：抛中性可重试提示（不含模型 / 通道名、写明未扣点）", async () => {
    const fetch = vi.fn().mockImplementation(async () => stream("", "length")); vi.stubGlobal("fetch", fetch);
    const { deps } = fakeDeps({
      opus: async () => { throw new ClaudeOpusError("Claude HTTP 500", 500, true); },
      callHydrogen: async () => { throw new KnowledgeHydrogenError("Vertex 输出触及上限被截断", 200, false); },
    });
    const failure = await createNovelStageCall(deps)("x", false, "r", { modelPreference: "opus" }).catch(e => e);
    expect(failure.code).toBe("NOVEL_ALL_ROUTES_FAILED");
    expect(failure.message).toBe(NOVEL_ALL_ROUTES_FAILED_ZH);
    expect(failure.message).toContain("未扣点");
    expect(failure.message).not.toMatch(/claude|opus|gemini|hydrogen|glm|deepseek|carbon|evolink|vertex|openrouter|anthropic/i);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});

describe("优秀（GLM 5.4）与自动", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("EvoLink 首路成功不重发；参数固定 reasoning_effort=high、65536、流式", async () => {
    const fetch = vi.fn().mockImplementation(async () => stream('{"首路":"完整结果"}')); vi.stubGlobal("fetch", fetch);
    const { deps } = fakeDeps();
    const result = await createNovelStageCall(deps)("正文", true, "first", { modelPreference: "glm54" });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ tier: "glm54", route: { gateway: "evolink" }, settings: { reasoning: "high", maxTokens: 65536 } });
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toMatchObject({ model: "glm-5.4", max_tokens: 65536, response_format: { type: "json_object" } });
  });
  it("EvoLink 503 → OpenRouter 同模型；逐路证据保留、不泄露密钥", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(new Response("busy", { status: 503 })).mockResolvedValueOnce(stream("备用完整结果"));
    vi.stubGlobal("fetch", fetch);
    const events: NovelRouteEvent[] = [];
    const result = await createNovelStageCall(fakeDeps().deps)("正文", false, "same-request", { modelPreference: "glm54", onRouteEvent: async e => { events.push(e); } });
    expect(fetch.mock.calls.map(([url]) => url)).toEqual(["https://fallback.invalid/chat", "https://test.invalid/chat"]);
    expect(events.map(e => e.phase)).toEqual(["input", "response", "failure", "input", "response", "selected"]);
    expect(events[1]).toMatchObject({ status: 503, raw: "busy", route: { attempt: 1, gateway: "evolink", model: "glm-5.4" } });
    expect(result.route).toEqual({ attempt: 2, requestId: "same-request:1", model: "z-ai/glm-5.4", gateway: "openrouter", tier: "glm54" });
    expect(JSON.stringify(events)).not.toContain("test-key");
    expect(JSON.stringify(events)).not.toContain("test-evolink-key");
  });
  it("自动 / 旧值 glm 按优秀档：GLM 两路写坏（截断、空回、非 JSON）→ Hydrogen", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(stream("", "length"))
      .mockResolvedValueOnce(stream("不是JSON"));
    vi.stubGlobal("fetch", fetch);
    const onRaw = vi.fn(async (_raw: string) => {});
    const { deps } = fakeDeps({ callHydrogen: async () => ({ text: '{"a":1}', model: "gemini-4-hydrogen", gateway: "vertex", usage: {} as any, searchQueries: [], sources: [], rawText: "{}" }) });
    const result = await createNovelStageCall(deps)("x", true, "r", { modelPreference: "glm", onRaw });
    expect(result.tier).toBe("hydrogen");
    expect(onRaw).toHaveBeenCalledTimes(3); // 两份写坏的原始回包也保留
    expect(onRaw.mock.calls[0][0]).toContain('"finish_reason":"length"');
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => stream("", "length")));
    const auto = await createNovelStageCall(fakeDeps({ callHydrogen: deps.callHydrogen }).deps)("x", false, "r2", {});
    expect(auto.tier).toBe("hydrogen");
  });
  it.each([401, 403, 400])("HTTP %s 明确拒绝（未执行）→ 换下一跳", async status => {
    const fetch = vi.fn().mockResolvedValueOnce(new Response("refused", { status })).mockResolvedValueOnce(stream("OK"));
    vi.stubGlobal("fetch", fetch);
    expect((await createNovelStageCall(fakeDeps().deps)("x", false, "r", { modelPreference: "glm54" })).route?.gateway).toBe("openrouter");
  });
  it.each([408, 504])("HTTP %s 无未执行证明，不换跳", async status => {
    const fetch = vi.fn().mockResolvedValueOnce(new Response("refused", { status })).mockResolvedValueOnce(stream("不得调用"));
    vi.stubGlobal("fetch", fetch);
    await expect(createNovelStageCall(fakeDeps().deps)("x", false, "r", { modelPreference: "glm54" })).rejects.toThrow(String(status));
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("流内错误帧：此前没有输出 → 换跳；已有输出 → 未决不重发", async () => {
    const empty = `data: ${JSON.stringify({ error: { code: 429 } })}\n\n`;
    let fetch = vi.fn().mockResolvedValueOnce(new Response(empty, { headers: { "content-type": "text/event-stream" } })).mockResolvedValueOnce(stream("完整结果"));
    vi.stubGlobal("fetch", fetch);
    expect((await createNovelStageCall(fakeDeps().deps)("x", false, "r", { modelPreference: "glm54" })).text).toBe("完整结果");
    for (const delta of [{ content: "半截正文" }, { reasoning_content: "已经开始推理" }]) {
      const raw = `data: ${JSON.stringify({ choices: [{ delta }] })}\n\ndata: ${JSON.stringify({ error: { code: 503 } })}\n\n`;
      fetch = vi.fn().mockResolvedValueOnce(new Response(raw, { headers: { "content-type": "text/event-stream" } })).mockResolvedValueOnce(stream("不得调用"));
      vi.stubGlobal("fetch", fetch);
      const events: NovelRouteEvent[] = [];
      await expect(createNovelStageCall(fakeDeps().deps)("x", false, "r", { modelPreference: "glm54", onRouteEvent: async e => { events.push(e); } })).rejects.toThrow("流返回错误");
      expect(fetch).toHaveBeenCalledTimes(1);
      expect(events.find(e => e.phase === "response")).toMatchObject({ raw });
      expect(events.at(-1)).toMatchObject({ phase: "failure", willFallback: false });
    }
  });
  it("已收字节后断流 / 缺结束帧 / 连接超时：未决，不重发", async () => {
    const raw = 'data: {"choices":[{"delta":{"content":"半截正文"}}]}\n\n';
    let fetch = vi.fn().mockResolvedValueOnce(new Response(raw, { headers: { "content-type": "text/event-stream" } })).mockResolvedValueOnce(stream("不得调用"));
    vi.stubGlobal("fetch", fetch);
    await expect(createNovelStageCall(fakeDeps().deps)("x", false, "r", { modelPreference: "glm54" })).rejects.toThrow("结束帧");
    expect(fetch).toHaveBeenCalledTimes(1);
    fetch = vi.fn().mockRejectedValue(new Error("模型连接超时")); vi.stubGlobal("fetch", fetch);
    await expect(createNovelStageCall(fakeDeps().deps)("x", false, "r", { modelPreference: "glm54" })).rejects.toThrow("超时");
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("回执保存失败 / 心跳写入失败：停手不换跳", async () => {
    let fetch = vi.fn().mockResolvedValueOnce(new Response("busy", { status: 503 })).mockResolvedValueOnce(stream("不得调用"));
    vi.stubGlobal("fetch", fetch);
    await expect(createNovelStageCall(fakeDeps().deps)("x", false, "r", { modelPreference: "glm54", onRouteEvent: async e => { if (e.phase === "response") throw new Error("storage timeout"); } })).rejects.toThrow("记录保存失败");
    expect(fetch).toHaveBeenCalledTimes(1);
    fetch = vi.fn().mockImplementation(async () => stream("完整结果")); vi.stubGlobal("fetch", fetch);
    await expect(createNovelStageCall(fakeDeps().deps)("x", true, "r", { onBytes: async () => { throw new Error("database timeout"); } })).rejects.toThrow("记录保存失败");
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("跳过缺失配置的跳；全部未配置在请求前拒绝", async () => {
    const fetch = vi.fn().mockImplementation(async () => stream("唯一通道结果")); vi.stubGlobal("fetch", fetch);
    await createNovelStageCall(fakeDeps({ evolinkKey: () => "" }).deps)("x", false, "one-key", { modelPreference: "glm54" });
    expect(fetch.mock.calls[0][0]).toBe("https://test.invalid/chat");
    fetch.mockClear();
    const none = fakeDeps({ evolinkKey: () => "", openRouterKey: () => "", opusConfigured: () => false, hydrogenConfigured: () => false }).deps;
    await expect(createNovelStageCall(none)("x", false, "no-key", { modelPreference: "opus" })).rejects.toThrow("尚未连接");
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("完美（Hydrogen）", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("Vertex 成功：不碰 GLM / OpenRouter；旧值 deepseek 同走此线路", async () => {
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    const hydrogen = vi.fn(async () => ({ text: "正文", model: "gemini-4-hydrogen", gateway: "vertex", usage: {} as any, searchQueries: [], sources: [], rawText: "{}" }));
    for (const modelPreference of ["hydrogen", "deepseek"] as const) {
      const result = await createNovelStageCall(fakeDeps({ callHydrogen: hydrogen as any }).deps)("x", false, "r", { modelPreference });
      expect(result).toMatchObject({ tier: "hydrogen", route: { attempt: 1, gateway: "vertex" } });
    }
    expect(fetch).not.toHaveBeenCalled();
    expect((hydrogen.mock.calls[0] as any[])[0]).toMatchObject({ model: "gemini-4-hydrogen", thinkingLevel: "HIGH", maxOutputTokens: 65536 });
  });
  it("Vertex 明确拒绝 / 写坏 → GLM 5.4；Vertex 超时（未决）不换跳", async () => {
    const fetch = vi.fn().mockImplementation(async () => stream("GLM 结果")); vi.stubGlobal("fetch", fetch);
    for (const error of [new KnowledgeHydrogenError("Vertex HTTP 429：busy", 429, true), new KnowledgeHydrogenError("Vertex 空回（STOP）", 200, true)]) {
      const result = await createNovelStageCall(fakeDeps({ callHydrogen: async () => { throw error; } }).deps)("x", false, "r", { modelPreference: "hydrogen" });
      expect(result).toMatchObject({ tier: "glm54", route: { gateway: "evolink" } });
    }
    fetch.mockClear();
    const pending = await createNovelStageCall(fakeDeps({ callHydrogen: async () => { throw new KnowledgeHydrogenError("Vertex 请求失败：timeout", 0, true); } }).deps)("x", false, "r", { modelPreference: "hydrogen" }).catch(e => e);
    expect(pending.message).toContain("旧稿保留");
    expect(pending.message).not.toMatch(/vertex|gemini|hydrogen/i);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("小说改编写坏换跳", () => {
  it("小说阶段带结构校验、剧本阶段带调用方校验（交调用层判写坏）", async () => {
    const call = vi.fn()
      .mockResolvedValueOnce(reply(JSON.stringify(good)))
      .mockResolvedValueOnce(reply("完整剧本" + good.text));
    const validateScript = vi.fn();
    await runManhuaNovelAdaptation({ ...input, validateScript }, call);
    const novelValidate = call.mock.calls[0][3].validate;
    expect(() => novelValidate("不是JSON")).toThrow();
    expect(() => novelValidate(JSON.stringify({ title: "缺正文" }))).toThrow();
    expect(() => novelValidate(JSON.stringify(good))).not.toThrow();
    expect(call.mock.calls[1][3]).toEqual({ validate: validateScript });
  });
});

it("生产入口 callNovelStage 迁移旧值并走 GLM 5.4（不再有 GLM 5.3 / DeepSeek）", async () => {
  gatewayKeys.evolink = "test-evolink-key";
  const fetch = vi.fn().mockResolvedValue(stream("完整结果")); vi.stubGlobal("fetch", fetch);
  try {
    const result = await callNovelStage("x", false, "prod", { modelPreference: "glm" });
    expect(result.tier).toBe("glm54");
    expect(JSON.parse(fetch.mock.calls[0][1].body).model).toBe("glm-5.4");
  } finally { gatewayKeys.evolink = ""; vi.unstubAllGlobals(); }
});
