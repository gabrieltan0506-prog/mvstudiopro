/**
 * 终审 P2 回归（0911 第二轮）：派生链各跳的**请求参数契约**按 (gateway, tier) 定。
 * 走真实 deriveChat/chatOnce（只 stub fetch），不替换内部 chat——防止只在包装层修对、真实适配层照旧发错参数。
 * Qwen 跳已彻底拿掉（12-09），本文件不再有 EvoLink-Qwen 契约用例。
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { deriveKnowledgeCardCompact } from "./knowledgeCardLevelDerive";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const stubKeys = () => {
  vi.stubEnv("EVOLINK_API_KEY", "e-key");
  vi.stubEnv("OPENROUTER_API_KEY", "o-key");
};

const section = (n: number) =>
  `## 第${n}节\n图：示意 ${n}\n- 要点 ${n}\n\n| A | B |\n| - | - |\n| ${n} | ${n} |\n\n`;
const FULL = `前言\n\n${[1, 2, 3, 4, 5].map(section).join("")}`;
const PICKED = [1, 2, 3].map(section).join("");

const ok = (content: string) =>
  new Response(JSON.stringify({ choices: [{ message: { content }, finish_reason: "stop" }] }), { status: 200 });

type Recorded = { url: string; body: Record<string, unknown> };

function recordFetch(responses: Array<() => Response>) {
  const calls: Recorded[] = [];
  const spy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), body: JSON.parse(String(init?.body)) });
    const next = responses[calls.length - 1];
    if (!next) throw new Error(`多余的第 ${calls.length} 次请求`);
    return next();
  });
  vi.stubGlobal("fetch", spy);
  return { calls, spy };
}

/** 造一条与上游同形的 SSE 流：逐 token 发 delta，末帧带 finish_reason 与 usage */
const sse = (content: string) => {
  const frames = [...content.match(/[\s\S]{1,40}/g) || []].map((piece) =>
    `data: ${JSON.stringify({ model: "m", choices: [{ delta: { content: piece } }] })}\n\n`,
  );
  frames.push(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "stop" }], usage: { completion_tokens: 9 } })}\n\n`);
  frames.push("data: [DONE]\n\n");
  return new Response(frames.join(""), {
    status: 200,
    headers: { "content-type": "text/event-stream; charset=utf-8" },
  });
};

describe("派生链流式输出（0911 用户令：全链改流式）", () => {
  it("发 stream:true + stream_options，SSE 分帧正文被还原成整份稿子", async () => {
    stubKeys();
    const { calls } = recordFetch([() => sse(PICKED)]);
    const r = await deriveKnowledgeCardCompact({ fullMarkdown: FULL, targetSections: 3 });
    expect(r.sections).toBe(3);
    expect(r.markdown).toContain("## 第1节");
    expect(r.markdown).toContain("## 第3节");
    expect(calls[0]!.body.stream).toBe(true);
    expect(calls[0]!.body.stream_options).toEqual({ include_usage: true });
  });

  it("上游忽略 stream 直接回 JSON 时照常解析，不交白卷", async () => {
    stubKeys();
    const { calls } = recordFetch([() => ok(PICKED)]);
    const r = await deriveKnowledgeCardCompact({ fullMarkdown: FULL, targetSections: 3 });
    expect(r.sections).toBe(3);
    expect(calls[0]!.body.stream).toBe(true);
  });
});

describe("派生链真实适配层参数契约（12-09 新链）", () => {
  // 派生按批分流：第 0 批走 EvoLink 工位（knowledgeCardLevelDerive.ts i%2===0 → evolink 首发，GLM 一律 EvoLink 优先），本文件只有 1 批。
  it("标准档 GLM 5.4：第 0 批 EvoLink 工位 503 → 同模型 OpenRouter 成功；各跳参数契约正确（思考显式 high、不关思考）", async () => {
    stubKeys();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { calls } = recordFetch([
      () => new Response("upstream busy", { status: 503 }),
      () => ok(PICKED),
    ]);
    const r = await deriveKnowledgeCardCompact({ fullMarkdown: FULL, targetSections: 3, model: "glm-5.4" });
    expect(r.sections).toBe(3);
    // 纯文字 EvoLink 走 direct.evolink.ai
    expect(calls.map((c) => new URL(c.url).hostname)).toEqual(["direct.evolink.ai", "openrouter.ai"]);
    // EvoLink GLM 5.4：恒开思考，必须显式 reasoning_effort（不传按 max 计费），不发 thinking 开关
    const evo = calls[0]!.body;
    expect(evo.model).toBe("glm-5.4");
    expect(evo.reasoning_effort).toBe("high");
    expect(evo.max_tokens).toBe(64_000);
    expect("thinking" in evo).toBe(false);
    expect("enable_thinking" in evo).toBe(false);
    expect("provider" in evo).toBe(false);
    // OpenRouter GLM 5.4：锁 Z.AI 自营
    const or = calls[1]!.body;
    expect(or.model).toBe("z-ai/glm-5.4");
    expect(or.provider).toEqual({ order: ["Z.AI"], allow_fallbacks: false, require_parameters: true });
    expect(or.reasoning).toEqual({ effort: "high" });
  });

  it("标准档只有 GLM 5.4 两跳：两跳都失败即报错，不落 DeepSeek / FlashX", async () => {
    stubKeys();
    vi.stubEnv("KNOWLEDGE_CARD_CHAIN_RETRY_DELAY_MS", "0");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { calls } = recordFetch(Array.from({ length: 40 }, () => () => new Response("down", { status: 503 })));
    await expect(deriveKnowledgeCardCompact({ fullMarkdown: FULL, targetSections: 3, model: "glm-5.4" })).rejects.toThrow();
    expect(calls.length).toBeGreaterThan(0);
    expect(new Set(calls.map((c) => c.body.model))).toEqual(new Set(["glm-5.4", "z-ai/glm-5.4"]));
  });

  it("优良档未配置 Vertex 时 Gemini 跳被滤掉，直接走 GLM 5.4", async () => {
    stubKeys();
    const { calls } = recordFetch([() => ok(PICKED)]);
    const r = await deriveKnowledgeCardCompact({ fullMarkdown: FULL, targetSections: 3, model: "gemini-4-hydrogen" });
    expect(r.sections).toBe(3);
    expect(calls).toHaveLength(1);
    expect(new URL(calls[0]!.url).hostname).toBe("direct.evolink.ai");
    expect(calls[0]!.body.model).toBe("glm-5.4");
  });

  it("旧 receipt 档位迁档：deepseek → 标准链、glm-5.3-flash → 优良链（均落 GLM 5.4，不打旧模型）", async () => {
    stubKeys();
    for (const legacy of ["deepseek-v4.1-flash", "glm-5.3-flash"]) {
      const { calls } = recordFetch([() => ok(PICKED)]);
      const r = await deriveKnowledgeCardCompact({ fullMarkdown: FULL, targetSections: 3, model: legacy });
      expect(r.sections).toBe(3);
      expect(calls[0]!.body.model).toBe("glm-5.4");
      vi.unstubAllGlobals();
    }
  });
});

describe("挑页与经济档也走流式（0911 用户令）", () => {
  it("挑页：SSE 还原出合法 JSON 页表，请求带 stream:true", async () => {
    stubKeys();
    const { invokePageTriageJson } = await import("./knowledgeCardPageTriage");
    const { calls } = recordFetch([() => sse('{"pages":[{"page":5,"reason":"图解"}]}')]);
    const out = await invokePageTriageJson({ system: "s", userText: "u", imageUrls: ["https://x/1.jpg"] });
    expect(out).toContain('"page":5');
    expect(calls[0]!.body.stream).toBe(true);
    expect(calls[0]!.body.stream_options).toEqual({ include_usage: true });
  });

  it("经济档 JSON 通道：SSE 还原出业务 JSON，请求带 stream:true", async () => {
    stubKeys();
    const { invokeDeepSeekJsonChatRaw } = await import("./platformTopicShortlist");
    const payload = JSON.stringify({ items: [{ title: "一个够长的业务标题", reason: "够长的理由文本" }] });
    const { calls } = recordFetch([() => sse(payload)]);
    const json = await invokeDeepSeekJsonChatRaw({ system: "s", user: "u" });
    expect(String(json.choices?.[0]?.message?.content)).toContain("业务标题");
    expect(calls[0]!.body.stream).toBe(true);
    expect(new URL(calls[0]!.url).hostname).toBe("openrouter.ai");
  });

  it("经济档：OpenRouter 挂了落 EvoLink 同款 glm-5.3（0911 用户令：OpenRouter 优先）", async () => {
    stubKeys();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const payload = JSON.stringify({ items: [{ title: "一个够长的业务标题", reason: "够长的理由文本" }] });
    const { calls } = recordFetch([
      () => new Response("or down", { status: 503 }),
      () => sse(payload),
    ]);
    await invokeEconomy();
    expect(calls.map((c) => new URL(c.url).hostname)).toEqual(["openrouter.ai", "direct.evolink.ai"]);
    expect(calls[1]!.body.model).toBe("glm-5.3");
    expect(calls[1]!.body.stream).toBe(true);
  });
});

async function invokeEconomy() {
  const { invokeDeepSeekJsonChatRaw } = await import("./platformTopicShortlist");
  return invokeDeepSeekJsonChatRaw({ system: "s", user: "u" });
}
