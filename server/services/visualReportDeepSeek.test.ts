/**
 * 趋势报表经济档切换（2026-08-18 用户拍板）：报表主力 DeepSeek,兜底 GLM-5.2 三网关(K3 出局)。
 * 验证共用通道 invokeDeepSeekJsonChatRaw 的守门行为——缺钥匙快败、截断必拒、
 * 业务 JSON 非法必拒（不许空壳流下游），合法响应原样返回供遥测复用。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { invokeDeepSeekJsonChatRaw } from "./platformTopicShortlist";
import { runVisualReportDeepSeek, VISUAL_REPORT_MODEL } from "./visualReportDeepSeek";
import { VisualReportAttemptsError } from "./visualReportLlm";

const { upload } = vi.hoisted(() => ({ upload: vi.fn() }));
vi.mock("./gcs", async (original) => ({ ...(await original<Record<string, unknown>>()), uploadBufferToGcs: upload }));

const VALID_CONTENT = JSON.stringify({ reportTitle: "测试报表", insightSummary: [{ role: "判断", title: "t", description: "d" }], trackGrowth: [{ name: "n", growth: "+1%" }] });

function mockFetchOnce(payload: unknown, ok = true, status = 200) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok,
      status,
      text: async () => (typeof payload === "string" ? payload : JSON.stringify(payload)),
    })),
  );
}

describe("invokeDeepSeekJsonChatRaw（报表/扩写共用经济档通道）", () => {
  beforeEach(() => {
    vi.stubEnv("OPENROUTER_API_KEY", "test-key");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("缺 OPENROUTER_API_KEY 立即快败", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "");
    await expect(invokeDeepSeekJsonChatRaw({ system: "s", user: "u" })).rejects.toThrow("经济档通道未配置");
  });

  it("finish_reason=length（预算耗尽截断）必须拒绝", async () => {
    mockFetchOnce({ choices: [{ message: { content: VALID_CONTENT }, finish_reason: "length" }] });
    await expect(invokeDeepSeekJsonChatRaw({ system: "s", user: "u" })).rejects.toThrow("截断");
  });

  it("content 不是合法业务 JSON 必须拒绝（防空壳流下游）", async () => {
    mockFetchOnce({ choices: [{ message: { content: "抱歉，我无法完成这个请求，这不是一个JSON。" }, finish_reason: "stop" }] });
    await expect(invokeDeepSeekJsonChatRaw({ system: "s", user: "u" })).rejects.toThrow("JSON 解析失败");
  });

  it("合法响应原样返回 choices/usage 供报表遥测复用", async () => {
    mockFetchOnce({
      choices: [{ message: { content: VALID_CONTENT }, finish_reason: "stop" }],
      usage: { prompt_tokens: 123, completion_tokens: 456 },
      model: "z-ai/glm-5.3",
    });
    const res = await invokeDeepSeekJsonChatRaw({ system: "s", user: "u" });
    expect(res.usage?.prompt_tokens).toBe(123);
    expect(res.usage?.completion_tokens).toBe(456);
    expect(String(res.choices?.[0]?.message?.content)).toContain("reportTitle");
  });

  it("fetch 契约:maxTokens 进请求体、外部 abort 信号并入 fetch signal(复审建议3)", async () => {
    mockFetchOnce({ choices: [{ message: { content: VALID_CONTENT }, finish_reason: "stop" }] });
    const ac = new AbortController();
    await invokeDeepSeekJsonChatRaw({ system: "s", user: "u", maxTokens: 12_345, abortSignal: ac.signal }).catch(() => null);
    const fetchMock = vi.mocked(fetch as any);
    const [, init] = fetchMock.mock.calls[0];
    expect(JSON.parse(String(init?.body)).max_tokens).toBe(12_345);
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    // 外部信号并入后一起取消
    ac.abort();
    expect((init?.signal as AbortSignal).aborted).toBe(true);
  });

  it("调用前已取消：一次外呼都不发（终审 P2：不虚增次数）", async () => {
    mockFetchOnce({ choices: [{ message: { content: VALID_CONTENT }, finish_reason: "stop" }] });
    const ac = new AbortController();
    ac.abort(new Error("任务已截止"));
    await expect(invokeDeepSeekJsonChatRaw({ system: "s", user: "u", abortSignal: ac.signal })).rejects.toThrow();
    expect(vi.mocked(fetch as any).mock.calls).toHaveLength(0);
  });
});

describe("runVisualReportDeepSeek（同模型最多三次，逐次留证）", () => {
  const groups = (n: number) => Array.from({ length: n }, (_, i) => ({ primary: `主词${i + 1}`, secondary: [`子词${i + 1}`] }));
  const validReport = {
    reportTitle: "周报", insightSummary: [{ role: "判断", title: "t", description: "d" }], trackGrowth: [],
    globalBlueOceanWords: groups(4),
    platformDetails: ["xiaohongshu", "douyin"].map((platform) => ({ platform, hotTopics: ["话题一", "话题二"], blueOceanWords: groups(2) })),
  };
  // 多平台缺抖音详情：确定性修补不得跨平台补齐，合同必拒
  const invalidReport = { ...validReport, platformDetails: [validReport.platformDetails[0]] };
  const contractError = "报表内容不完整:douyin详情或分级关键词缺失";
  const okResponse = (report: unknown) => new Response(JSON.stringify({ model: VISUAL_REPORT_MODEL, choices: [{ finish_reason: "stop", message: { content: JSON.stringify(report) } }] }));
  const base = {
    evidenceIdentity: { userId: 7, requestId: "r" },
    reportContract: { platforms: ["xiaohongshu", "douyin"], allowNoGrowth: true },
    systemPrompt: "s", userPrompt: "u", maxTokens: 8192,
  };
  const sleeps: number[] = [];
  const sleepMs = async (ms: number) => { sleeps.push(ms); };
  const names = () => upload.mock.calls.map((c) => String(c[0].objectName).replace(/^platform-trend-evidence\/7\/[0-9a-f-]{36}\//, ""));

  beforeEach(() => {
    vi.stubEnv("OPENROUTER_API_KEY", "test-key");
    upload.mockReset().mockResolvedValue({ gcsUri: "gs://test/evidence" });
    sleeps.length = 0;
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("首稿不满足合同、次稿合法 → attempt=2，两套证据互不覆盖", async () => {
    const f = vi.fn().mockResolvedValueOnce(okResponse(invalidReport)).mockResolvedValueOnce(okResponse(validReport));
    vi.stubGlobal("fetch", f);
    const r = await runVisualReportDeepSeek({ ...base, sleepMs });
    expect(f).toHaveBeenCalledTimes(2);
    expect(f.mock.calls.map((c) => JSON.parse(c[1].body).model)).toEqual([VISUAL_REPORT_MODEL, VISUAL_REPORT_MODEL]);
    expect(r).toMatchObject({ attempt: 2, gatewayAttemptsPerformed: 2, gatewayTraceSummary: "1:openrouter=failed|2:openrouter=ok" });
    expect(names()).toEqual(["request.json", "response.raw.json", "attempt-2/request.json", "attempt-2/response.raw.json", "attempt-2/response.parsed.json"]);
    const parsedEvidence = JSON.parse(upload.mock.calls[4][0].buffer.toString());
    expect(parsedEvidence.repairs).toEqual([]);
    expect(sleeps).toEqual([400]);
  });

  it("三稿均不满足合同 → VisualReportAttemptsError，三条轨迹，消息为最后一次合同错误", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => okResponse(invalidReport)));
    const e = await runVisualReportDeepSeek({ ...base, sleepMs }).catch((err) => err);
    expect(e).toBeInstanceOf(VisualReportAttemptsError);
    expect(e.message).toBe(contractError);
    expect(e.attempts).toHaveLength(3);
    expect(e.attempts.map((a: any) => [a.attempt, a.gatewayTrace[0].outcome])).toEqual([[1, "failed"], [2, "failed"], [3, "failed"]]);
    expect(e.aborted).toBe(false);
    expect(sleeps).toEqual([400, 800]);
  });

  it("HTTP 400 不重试", async () => {
    const f = vi.fn().mockImplementation(async () => new Response("bad", { status: 400 }));
    vi.stubGlobal("fetch", f);
    const e = await runVisualReportDeepSeek({ ...base, sleepMs }).catch((err) => err);
    expect(e.message).toBe("趋势分析通道 HTTP 400");
    expect(f).toHaveBeenCalledTimes(1);
    expect(e.attempts).toHaveLength(1);
  });

  it("HTTP 503 后合法 → attempt=2", async () => {
    const f = vi.fn().mockResolvedValueOnce(new Response("busy", { status: 503 })).mockResolvedValueOnce(okResponse(validReport));
    vi.stubGlobal("fetch", f);
    const r = await runVisualReportDeepSeek({ ...base, sleepMs });
    expect(r.attempt).toBe(2);
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("任务取消后不再重试", async () => {
    const ac = new AbortController();
    const f = vi.fn().mockImplementation(async () => { ac.abort(); return okResponse(invalidReport); });
    vi.stubGlobal("fetch", f);
    const e = await runVisualReportDeepSeek({ ...base, abortSignal: ac.signal, sleepMs }).catch((err) => err);
    expect(e).toBeInstanceOf(VisualReportAttemptsError);
    expect(e.aborted).toBe(true);
    expect(f).toHaveBeenCalledTimes(1);
    expect(sleeps).toEqual([]);
  });

  it("首次开始后超过8分钟不再发起新尝试", async () => {
    let t = 0;
    const f = vi.fn().mockImplementation(async () => { t += 9 * 60_000; return okResponse(invalidReport); });
    vi.stubGlobal("fetch", f);
    const e = await runVisualReportDeepSeek({ ...base, now: () => t, sleepMs }).catch((err) => err);
    expect(e.message).toBe(contractError);
    expect(f).toHaveBeenCalledTimes(1);
    expect(e.attempts).toHaveLength(1);
  });
});
