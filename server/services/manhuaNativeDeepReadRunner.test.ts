import { type PreparedMediaCacheDeps } from "./manhuaNativePreparedMediaCache";
/**
 * 原生精读执行器（0826 Gemini 换代）：开关、format 挑选、请求契约、双密度门禁、
 * Vertex 同通道重试纪律、历史路由缓存兼容与 GLM 整集结构化接线。
 * 网络与文件系统部分不在此测（真实 GCS/Vertex 已由实弹探针验证），此处锁路由与契约。
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { nativeDeepReadSegmentSchema } from "../../shared/manhuaNativeDeepRead.js";
import {
  NATIVE_DEEP_READ_SHOT_SANITY_FLOOR_INTERVAL_SEC,
  NATIVE_DEEP_READ_PROHIBITION_BLOCK,
  NATIVE_DEEP_READ_DENSITY_GUIDE_BLOCK,
  NATIVE_DEEP_READ_SANITY_FLOOR_MIN_SEGMENT_SEC,
  NATIVE_DEEP_READ_SHOT_FLOOR_INTERVAL_SEC,
  NATIVE_DEEP_READ_SHOT_AVG_MAX_SEC,
  NATIVE_DEEP_READ_AUDIO_TRACK_FLOOR_INTERVAL_SEC,
  NATIVE_DEEP_READ_AUDIO_CUE_FLOOR_INTERVAL_SEC,
  NATIVE_DEEP_READ_AUDIO_TRACK_FLOOR_MIN,
  NATIVE_DEEP_READ_SHOT_LONG_TAKE_HARD_MAX_SEC,
  NATIVE_DEEP_READ_LONG_TAKE_EVIDENCE_SPLIT_MIN_SEC,
  NATIVE_DEEP_READ_GENERATION_CONFIG,
  NATIVE_DEEP_READ_HTTP_BODY_TIMEOUT_MS,
  NATIVE_DEEP_READ_HTTP_HEADERS_TIMEOUT_MS,
  NATIVE_DEEP_READ_LONG_TAKE_EVIDENCE_SPLIT_MARKER_ZH,
  NATIVE_DEEP_READ_GLM_STRUCTURING_ROUTE,
  NATIVE_DEEP_READ_RESPONSE_SCHEMA,
  buildNativeDeepReadResponseSchema,
  resolveNativeDeepReadDensityContract,
  NATIVE_DEEP_READ_FINAL_RETRY_GENERATION_CONFIG,
  NATIVE_DEEP_READ_RETRY_GENERATION_CONFIG,
  NATIVE_DEEP_READ_RESOURCE_RETRY_INTERVAL_MS,
  NATIVE_DEEP_READ_ESCALATION_TEMPERATURES,
  NATIVE_DEEP_READ_RETRY_INTERVAL_MS_BEFORE_0920,
  nativeDeepReadFrozenContractSha256,
  NATIVE_DEEP_READ_FROZEN_CONTRACT_SHA256,
  NATIVE_DEEP_READ_RETIRED_MODEL_ERROR_NAME,
  NATIVE_DEEP_READ_RETIRED_MODEL_ZH,
  NATIVE_DEEP_READ_RESOURCE_RETRY_MAX,
  NATIVE_DEEP_READ_STRUCTURING_DISPATCH_RETRY_INTERVAL_MS,
  NATIVE_DEEP_READ_STRUCTURING_DISPATCH_RETRY_MAX,
  NATIVE_DEEP_READ_RETRY_INTERVAL_MS,
  NATIVE_DEEP_READ_SEGMENT_MODEL_MAX_CONCURRENCY,
  NATIVE_DEEP_READ_GATE_DEVIATION_RETRY_RATIO,
  NATIVE_DEEP_READ_GATE_DEVIATION_RETRY_CODES,
  NATIVE_DEEP_READ_RETRY_TEMPERATURES,
  NATIVE_DEEP_READ_TEMPERATURE_MIN,
  NATIVE_DEEP_READ_MIN_TMP_FREE_BYTES,
  NATIVE_DEEP_READ_MODEL,
  NATIVE_DEEP_READ_MAX_FPS,
  NATIVE_DEEP_READ_ROUTE_EVOLINK,
  NATIVE_DEEP_READ_ROUTE_VERTEX,
  NATIVE_DEEP_READ_VISUAL_PLAN_VERSION,
  assertNativeDeepReadEpisodeEvidence,
  assertNativeDeepReadShotObservations,
  assertNativeDeepReadShotDetailLevels,
  buildNativeDeepReadPrimaryRepairFeedback,
  assertNativeDeepReadShotObservationsPreserved,
  assertNativeDeepReadPreparedMedia,
  assertNativeDeepReadSegmentDensity,
  evaluateNativeDeepReadSegmentAcceptance,
  buildGeminiNativeDeepReadSegmentPrompt,
  buildGeminiNativeDeepReadSegmentRequest,
  buildNativeDeepReadVideoSegmentArgs,
  buildNativeDeepReadGlmSegmentRepairPrompt,
  buildNativeDeepReadGlmStructuringPrompt,
  deterministicallyMergeNativeDeepReadRawSegments,
  isManhuaNativeDeepReadEnabled,
  invokeNativeDeepReadGlmStructuring,
  pickSmallestVideoFormat,
  postNativeDeepReadGenerateContent,
  prepareEpisodeVideos,
  nativeDeepReadSegmentCacheFingerprint,
  nativeDeepReadSegmentMeetsThreeItemLine,
  resolveNativeDeepReadRequestFps,
  resolveNativeDeepReadInputFps,
  resolveNativeDeepReadSegmentFloors,
  runManhuaNativeDeepReadBatch,
  isNativeDeepReadKeyShot,
  nativeDeepReadKeyMomentSecs,
  repairNativeDeepReadStructuredKeyMoments,
  repairNativeDeepReadStructuredAudioSummaries,
  runManhuaNativeDeepRead,
  runManhuaNativeDeepReadSelectedSegments,
  createNativeDeepReadRunnerDeps,
  attachAudioChunkSpans,
  stripNonStoryAdShotsForEpisodeCard,
  unwrapNativeDeepReadStructuredAnswerEnvelope,
  validateNativeDeepReadSegments,
  type NativeDeepReadBatchRunnerDeps,
  type NativeDeepReadMediaPreparationDeps,
  type NativeDeepReadSelectedSegmentsParams,
} from "./manhuaNativeDeepReadRunner";
import {
  MANHUA_NATIVE_DEEP_READ_MODEL,
  MANHUA_NATIVE_DEEP_READ_MODEL_LABEL,
  NATIVE_DEEP_READ_DEFAULT_VIDEO_FPS,
  parseNativeDeepReadVideoFps,
} from "../../shared/manhuaNativeDeepReadJob";
import {
  NATIVE_DEEP_READ_SEGMENT_CACHE_SCHEMA_VERSION,
  type NativeDeepReadSegmentCacheEntry,
  type NativeDeepReadParsedAttemptEvidenceInput,
} from "./manhuaNativeDeepReadSegmentCache";
import { GlmGatewayError, type GlmParams } from "./bailianChat";

describe("整集GLM消费前永久取证", () => {
  function fixture(failFile?: string, invalidJson = false) {
    const order: string[] = [];
    const saved: Array<Record<string, any>> = [];
    const savedBuffers: Array<{ objectName: string; buffer: Buffer }> = [];
    const upload = vi.fn(async (input: { objectName: string; buffer: Buffer }) => {
      const file = input.objectName.split("/").at(-1)!;
      order.push(file);
      if (file === failFile) throw new Error("虚构存储错误");
      saved.push(JSON.parse(input.buffer.toString("utf8")));
      savedBuffers.push({ objectName: input.objectName, buffer: input.buffer });
      return { created: true, generation: String(saved.length) };
    });
    const invoke = vi.fn(async (params: GlmParams) => {
      order.push("invoke");
      await params.onRawResponse!({ gateway: "evolink_glm", model: "glm-5.3", httpStatus: 502,
        contentType: "application/json", bodyText: "{bad upstream", bodyComplete: true, receivedBytes: 13 });
      const content = invalidJson ? "{bad json" : '{"shots":[{"startSec":0,"endSec":12}],"sentinel":"完整原稿"}';
      await params.onRawResponse!({ gateway: "openrouter", model: "z-ai/glm-5.3", httpStatus: 200,
        contentType: "application/json", bodyText: JSON.stringify({ content }), bodyComplete: true,
        receivedBytes: Buffer.byteLength(JSON.stringify({ content })) });
      order.push("validate");
      params.validateContent!(content);
      return { gateway: "openrouter", model: "z-ai/glm-5.3", gatewayTrace: [],
        usage: { prompt_tokens: 100, completion_tokens: 50, cost: 0.01 },
        choices: [{ finish_reason: "stop" }], requestId: "test-request" } as never;
    });
    return { order, saved, savedBuffers, upload, invoke, deps: { invoke, evidence: { upload: upload as never,
      getBucket: () => "mv-studio-pro-vertex-video-temp" } } };
  }

  it("请求先存、两档原文各自先存、解析整集在返回前独立保存", async () => {
    const f = fixture();
    const result = await invokeNativeDeepReadGlmStructuring({ system: "系统", user: "全部分片" }, undefined,
      { seriesKey: "测试", sourceDigest: "a".repeat(64), episodeIndex: 2, batchRequestId: "batch-test", callId: "call-test" }, f.deps);
    expect(f.order).toEqual(["request.json", "invoke", "raw-1.json", "raw-2.json", "validate", "parsed.json"]);
    expect(result.evidence?.raw).toHaveLength(2);
    expect(result.evidence?.selectedRawObjectName).toContain("raw-2.json");
    expect(f.saved[3]).toMatchObject({ episodeIndex: 2, batchRequestId: "batch-test", parsed: result.raw });
    expect(f.saved[0].request).toMatchObject({ system: "系统", user: "全部分片", maxTokens: 131072, gatewayPolicy: "structuring_chain", temperature: 0.7 });
    expect(f.invoke.mock.calls[0]![0].temperature).toBe(0.7);
    expect(f.saved[0].request).not.toHaveProperty("abortSignal");
  });

  it.each([0.7, 0.65, 0.6])("重试温度 %s 同时传入供应商与永久请求证据", async (temperature) => {
    const f = fixture();
    await invokeNativeDeepReadGlmStructuring({ system: "系统", user: "全部分片" }, undefined,
      { callId: "test-temperature", temperature }, f.deps);
    expect(f.invoke.mock.calls[0]![0].temperature).toBe(temperature);
    expect(f.saved[0].request.temperature).toBe(temperature);
  });

  it("0906 拆冻结：旧证据身份不一致 → 不硬停，改为新发整形；同编号已被旧 request 占用 → 顺延 -v2 另起证据链", async () => {
    const saved: Array<{ objectName: string; body: Record<string, unknown> }> = [];
    const upload = vi.fn(async (input: { objectName: string; buffer: Buffer }) => {
      // 基础编号下的 request.json 已存在（旧的、内容不同）→ if-absent 返回未创建
      if (input.objectName.endsWith("/request.json") && !/-v2\//.test(input.objectName)) return { created: false, generation: "old" };
      saved.push({ objectName: input.objectName, body: JSON.parse(input.buffer.toString("utf8")) });
      return { created: true, generation: String(saved.length) };
    });
    const download = vi.fn(async ({ gcsUri }: { gcsUri: string }) => {
      if (gcsUri.endsWith("/request.json") && !/-v2\//.test(gcsUri)) {
        // 旧证据：同 callId、同身份，但请求正文不同（当年的链策略/提示词）
        const body = { schemaVersion: 1, callId: "native-structuring-" + "f".repeat(64), seriesKey: "s", sourceDigest: "a".repeat(64), episodeIndex: 7,
          batchRequestId: "old-batch", preferredGlmGateway: "plan_sg_qwen", request: { system: "旧", user: "旧", gatewayPolicy: "structuring_chain" } };
        return { buffer: Buffer.from(JSON.stringify(body)), bucket: "mv-studio-pro-vertex-video-temp", objectName: "x", generation: "old" };
      }
      throw new Error("gcs_stat_failed:404:not found");
    });
    const invoke = vi.fn(async (p: GlmParams) => {
      const content = '{"shots":[{"startSec":0,"endSec":12}]}';
      await p.onRawResponse!({ gateway: "plan_bj_qwen", model: "qwen3.8-max", httpStatus: 200, contentType: "application/json",
        bodyText: JSON.stringify({ content }), bodyComplete: true, receivedBytes: 10 });
      p.validateContent!(content);
      return { gateway: "plan_bj_qwen", model: "qwen3.8-max", gatewayTrace: [], usage: { prompt_tokens: 1, completion_tokens: 1 },
        choices: [{ finish_reason: "stop" }], requestId: "r" } as never;
    });
    const result = await invokeNativeDeepReadGlmStructuring({ system: "新", user: "新" }, undefined,
      { seriesKey: "s", sourceDigest: "a".repeat(64), episodeIndex: 7, batchRequestId: "new-batch",
        callId: "native-structuring-" + "f".repeat(64), recoverExisting: true, gatewayPolicy: "structuring_chain_qwen_first" },
      { invoke, evidence: { upload: upload as never, getBucket: () => "mv-studio-pro-vertex-video-temp", download: download as never } });
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(result.recoveredPaidEvidence).toBeFalsy();
    expect(result.evidence?.callId).toBe("native-structuring-" + "f".repeat(64) + "-v2");
    expect(saved.some((row) => /-v2\/request\.json$/.test(row.objectName))).toBe(true);
  });

  it("请求证据失败时零模型调用", async () => {
    const f = fixture("request.json");
    await expect(invokeNativeDeepReadGlmStructuring({ system: "系统", user: "输入" }, undefined, undefined, f.deps)).rejects.toThrow("保存失败");
    expect(f.invoke).not.toHaveBeenCalled();
  });

  it("坏JSON至少留下原文，不保存虚假的解析对象", async () => {
    const f = fixture(undefined, true);
    await expect(invokeNativeDeepReadGlmStructuring({ system: "系统", user: "输入" }, undefined, undefined, f.deps)).rejects.toThrow();
    expect(f.saved).toHaveLength(3);
    expect(f.order).not.toContain("parsed.json");
  });

  it("解析证据失败不重发且带出已发生费用", async () => {
    const f = fixture("parsed.json");
    const error = await invokeNativeDeepReadGlmStructuring({ system: "系统", user: "输入" }, undefined, undefined, f.deps).catch((error) => error);
    expect(error).toBeInstanceOf(GlmGatewayError);
    expect(error.usage).toMatchObject({ inputTokens: 100, outputTokens: 50, costUsd: 0.01 });
    expect(f.invoke).toHaveBeenCalledTimes(1);
    expect(f.saved).toHaveLength(3);
  });

  it.each([0.7, 0.8, 0.75])("结构缓存缺失但永久GLM证据完整时零外呼恢复，历史温度 %s 不重买", async (historicalTemperature) => {
    const f = fixture();
    const prompt = { system: "系统", user: "全部分片" };
    const context = {
      seriesKey: "recover_glm",
      sourceDigest: "a".repeat(64),
      episodeIndex: 2,
      batchRequestId: "historical-batch",
      callId: `native-structuring-${"b".repeat(64)}`,
      preferredGlmGateway: "openrouter" as const,
    };
    const first = await invokeNativeDeepReadGlmStructuring(prompt, undefined, { ...context, temperature: historicalTemperature }, f.deps);
    expect(first.inputTokens).toBe(100);
    f.invoke.mockClear();
    f.upload.mockClear();
    const onBeforePaidCall = vi.fn(async () => undefined);
    const download = vi.fn(async ({ gcsUri }: { gcsUri: string }) => {
      const objectName = gcsUri.replace("gs://mv-studio-pro-vertex-video-temp/", "");
      const hit = f.savedBuffers.find((row) => row.objectName === objectName);
      if (!hit) throw new Error("gcs_stat_failed:404:not found");
      return { buffer: hit.buffer, bucket: "mv-studio-pro-vertex-video-temp", objectName, generation: "1" };
    });
    const recovered = await invokeNativeDeepReadGlmStructuring(
      prompt,
      undefined,
      { ...context, batchRequestId: "current-batch", recoverExisting: true, onBeforePaidCall },
      { invoke: f.invoke, evidence: {
        upload: f.upload as never,
        getBucket: () => "mv-studio-pro-vertex-video-temp",
        download: download as never,
      } },
    );
    expect(recovered).toMatchObject({
      raw: first.raw,
      recoveredPaidEvidence: true,
      inputTokens: 100,
      outputTokens: 50,
      evidence: { callId: context.callId },
    });
    expect(f.invoke).not.toHaveBeenCalled();
    expect(f.upload).not.toHaveBeenCalled();
    expect(onBeforePaidCall).not.toHaveBeenCalled();
  });
});

afterEach(() => vi.unstubAllEnvs());

describe("生产开关", () => {
  it("默认关闭 —— 未验稳前学习链路必须原样走抽帧", () => {
    vi.stubEnv("MANHUA_NATIVE_DEEP_READ", "");
    expect(isManhuaNativeDeepReadEnabled()).toBe(false);
  });
  it("只有显式 =1 才开", () => {
    vi.stubEnv("MANHUA_NATIVE_DEEP_READ", "true");
    expect(isManhuaNativeDeepReadEnabled()).toBe(false);
    vi.stubEnv("MANHUA_NATIVE_DEEP_READ", "1");
    expect(isManhuaNativeDeepReadEnabled()).toBe(true);
  });
});

describe("pickSmallestVideoFormat：按体积挑，不按分辨率", () => {
  it("同为 540p 时选体积最小的那个", () => {
    const hit = pickSmallestVideoFormat([
      { format_id: "bytevc1_540p_a", url: "https://a", filesize: 120 * 1048576 },
      { format_id: "bytevc1_540p_b", url: "https://b", filesize: 37 * 1048576 },
    ]);
    expect(hit?.url).toBe("https://b");
    expect(Math.round(hit?.sizeMB ?? 0)).toBe(37);
  });

  it("不选 download_addr —— 它分辨率最低(405p)但体积是 540p 的 3~4 倍", () => {
    const hit = pickSmallestVideoFormat([
      { format_id: "download_addr", url: "https://raw", filesize: 497 * 1048576 },
      { format_id: "bytevc1_540p_x", url: "https://ok", filesize: 121 * 1048576 },
    ]);
    expect(hit?.url).toBe("https://ok");
  });

  it("没有 540p 档时返回 null，让调用方明确失败而不是乱挑", () => {
    expect(
      pickSmallestVideoFormat([{ format_id: "h264_720p", url: "https://x", filesize: 1 }]),
    ).toBeNull();
  });
});

describe("模型与通道收口", () => {
  it("常量与请求体同源 —— provenance 记的必须是真跑的那个模型", () => {
    const src = readFileSync(
      new URL("./manhuaNativeDeepReadRunner.ts", import.meta.url),
      "utf8",
    );
    expect(src).not.toMatch(/model: "qwen[^"]*"/);
    expect(NATIVE_DEEP_READ_MODEL).toBe("gemini-3.1-pro-preview");
    expect(NATIVE_DEEP_READ_MODEL).toBe(MANHUA_NATIVE_DEEP_READ_MODEL);
    expect(MANHUA_NATIVE_DEEP_READ_MODEL_LABEL).toBe("Gemini 3.1 Pro");
    expect(NATIVE_DEEP_READ_ROUTE_VERTEX).toBe("vertex_gcs_video");
    expect(NATIVE_DEEP_READ_ROUTE_EVOLINK).toBe("evolink_gemini_video");
    expect(NATIVE_DEEP_READ_GLM_STRUCTURING_ROUTE).toBe("openrouter_glm_structuring");
    // 换代必须让旧确认码全废
    expect(NATIVE_DEEP_READ_VISUAL_PLAN_VERSION).toBe("time-custom-20260905-key-shot-tiers-v3");
  });

  it("长视频请求显式使用 30 分钟 HTTP 响应头与响应体时限，不落回 Undici 默认 300 秒", async () => {
    expect(NATIVE_DEEP_READ_HTTP_HEADERS_TIMEOUT_MS).toBe(30 * 60_000);
    expect(NATIVE_DEEP_READ_HTTP_BODY_TIMEOUT_MS).toBe(30 * 60_000);
    const dispatcher = { marker: "native-long-request" };
    const calls: Array<{ url: unknown; init: Record<string, unknown> }> = [];
    const fetchImpl = vi.fn(async (url: unknown, init: unknown) => {
      calls.push({ url, init: init as Record<string, unknown> });
      return new Response("{}", {
        status: 200,
        headers: { "x-goog-request-id": "req-long-1" },
      });
    });
    await expect(postNativeDeepReadGenerateContent({
      url: "https://example.invalid/generateContent",
      headers: { Authorization: "Bearer test-only" },
      body: { contents: [] },
    }, {
      fetch: fetchImpl as never,
      dispatcher: dispatcher as never,
    })).resolves.toMatchObject({ status: 200, requestId: "req-long-1" });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.init.dispatcher).toBe(dispatcher);
    expect(calls[0]!.init.signal).toBeInstanceOf(AbortSignal);
  });

  it("参数基准锁：首发0.7、65536、单候选、基础Schema目录、thinkingLevel MEDIUM 且无 thinkingBudget", () => {
    expect(NATIVE_DEEP_READ_GENERATION_CONFIG).toMatchObject({
      temperature: 0.7,
      maxOutputTokens: 65_536,
      candidateCount: 1,
      audioTimestamp: true,
      responseMimeType: "application/json",
      responseSchema: NATIVE_DEEP_READ_RESPONSE_SCHEMA,
    });
    // 按用户最新指令保留首发MEDIUM基准，对比prompt/schema，不以旧样本推断思考档位因果。
    expect(NATIVE_DEEP_READ_GENERATION_CONFIG.thinkingConfig).toEqual({ thinkingLevel: "MEDIUM", includeThoughts: false });
    expect(NATIVE_DEEP_READ_GENERATION_CONFIG.thinkingConfig).not.toHaveProperty("thinkingBudget");
  });

  it("503 退避与并发上限（1015 用户令）：18 秒 × 4 次、并发 4，且都不进契约哈希", () => {
    expect(NATIVE_DEEP_READ_RESOURCE_RETRY_INTERVAL_MS).toBe(18_000);
    expect(NATIVE_DEEP_READ_RESOURCE_RETRY_MAX).toBe(4);
    // 0920 用户令「把四片並發改成五片」
    expect(NATIVE_DEEP_READ_SEGMENT_MODEL_MAX_CONCURRENCY).toBe(5);
    // 两条线仍是两个独立常量（0920 用户令把门禁降温线也调到 30 秒，数值上恰好相同）：
    // 资源退避线**不进**契约哈希，门禁降温线**进**契约 SHA 与段缓存指纹——
    // 判据不看两个数是否相等，看契约哈希会不会因为它们变化。
    expect(NATIVE_DEEP_READ_RETRY_INTERVAL_MS).toBe(18_000);
    expect(nativeDeepReadFrozenContractSha256()).toBe(NATIVE_DEEP_READ_FROZEN_CONTRACT_SHA256);
  });

  it("同一 Vertex 分片候选五档：0.70→0.65→0.65→0.60→0.60，间隔18秒（1015 用户令）", () => {
    // 0920 用户令：「降檔重試 0.7--0.65x2--0.6x2，等於0.65與0.6各重試兩次」＝共 5 发。
    // 0920 用户令：「重試改成間隔三十秒，不要六十秒了」；历史已付费分片靠 legacyBefore0920 复原旧 60 秒身份。
    expect(NATIVE_DEEP_READ_RETRY_TEMPERATURES).toEqual([0.7, 0.65, 0.65, 0.6, 0.6]);
    expect(NATIVE_DEEP_READ_RETRY_INTERVAL_MS).toBe(18_000);
    expect(NATIVE_DEEP_READ_RETRY_INTERVAL_MS_BEFORE_0920).toBe(60_000);
    expect(NATIVE_DEEP_READ_TEMPERATURE_MIN).toBe(0.6);
    expect(NATIVE_DEEP_READ_RETRY_GENERATION_CONFIG).toEqual({
      ...NATIVE_DEEP_READ_GENERATION_CONFIG,
      temperature: 0.65,
    });
    expect(NATIVE_DEEP_READ_FINAL_RETRY_GENERATION_CONFIG).toEqual({
      ...NATIVE_DEEP_READ_GENERATION_CONFIG,
      temperature: 0.6,
    });
  });

  it("后两次复用历史温度与下限，thinkingLevel MEDIUM，且绝不恢复 thinkingBudget", () => {
    // 降档温度值本身不变（0.65 / 0.6），0920 只改**次数**（各重试两次）。
    // 段缓存指纹只取 [1] 与 [last] 两个值，所以改次数不动已付费分片身份。
    const historicalRetryTemperatures = [0.65, 0.6];
    expect(NATIVE_DEEP_READ_RETRY_TEMPERATURES.slice(1)).toEqual([0.65, 0.65, 0.6, 0.6]);
    expect(NATIVE_DEEP_READ_RETRY_TEMPERATURES[1]).toBe(historicalRetryTemperatures[0]);
    expect(NATIVE_DEEP_READ_RETRY_TEMPERATURES.at(-1)).toBe(historicalRetryTemperatures[1]);
    expect(NATIVE_DEEP_READ_TEMPERATURE_MIN).toBe(0.6);
    [NATIVE_DEEP_READ_RETRY_GENERATION_CONFIG, NATIVE_DEEP_READ_FINAL_RETRY_GENERATION_CONFIG]
      .forEach((config, index) => {
        expect(config.temperature).toBe(historicalRetryTemperatures[index]);
        expect(config.thinkingConfig).toEqual({ thinkingLevel: "MEDIUM", includeThoughts: false });
        expect(config.thinkingConfig).not.toHaveProperty("thinkingBudget");
        const request = buildGeminiNativeDeepReadSegmentRequest({
          segmentContext: { startSec: 0, endSec: 319, segmentIndex: 0, hasAudio: true },
          fileUri: "gs://test-bucket/seg-0.mp4", fps: 12, prompt: "虚构离线请求", attemptIndex: (index === 0 ? 1 : 4) as 1 | 4,
        });
        expect(request.generationConfig).toEqual({ ...config, responseSchema: buildNativeDeepReadResponseSchema({ startSec: 0, endSec: 319, segmentIndex: 0, hasAudio: true }) });
      });
  });

  /**
   * 🔒 当前请求基准锁（0831 重构后重新标定）。
   *
   * 为什么不再还原到 v24：此前两条测试证明的是「当前请求相对 v24 只差可逐项
   * 列举的几项」，靠在测试里剥掉新增段落来还原。0831 提示词做了**结构重构**
   * （正面区只讲该做什么、「不得出现」独立成区、删掉自相矛盾的免责句），
   * 差异不再是「多了几段」而是「改写了句式」——继续硬凑还原链，就会变成
   * 一个永远会过的空壳，那正是溯源断言最该避免的失效方式。
   *
   * 改为锁定**当前**请求的字节数与 SHA：任何未经审视的漂移照样会红，
   * 抓漂移的能力不减；同时保留 v24 SHA 作为历史锚点写在下方，
   * 需要与历史对照时按 git 记录逐项复原，不在测试里假装还能一键还原。
   *
   * 历史锚点（勿删）：
   *   v24 实际 request-1  54931eb5111cf3fa30d5c29296580681b390654e8811fcffbe806efe8abcdc04
   *   删时间桥后基线      ba1ec0187e20c468bde3c2f81f4c9d2bcbbb822686c1d5b93e7cbcc347b2298d / 14531 字节
   */
  it("当前请求使用唯一正负分区正文，基础字段目录符合当前观察说明", () => {
    const candidate = buildGeminiNativeDeepReadSegmentRequest({
          segmentContext: { startSec: 0, endSec: 319, segmentIndex: 0, hasAudio: true },
      fileUri: "gs://mv-studio-pro-vertex-video-temp/manhua-template-learn/tmp/native-deep-read/71ba09b6-7244-4b5a-a3af-ad6f0b90bc25.mp4",
      fps: 12,
      prompt: buildGeminiNativeDeepReadSegmentPrompt({
        episodeDurationSec: 1594, startSec: 0, endSec: 319, segmentIndex: 0,
        segmentCount: 5, hasAudio: true, videoFps: 12,
        hintZh: "抖音漫剧完整视听证据探针；按真实镜头、表演、光影、声音和叙事变化记录",
      }),
    });
    expect(candidate.generationConfig).toMatchObject({ temperature: 0.7 });
    const json = JSON.stringify(candidate);
    // 正面区与禁止区必须各自成段且只出现一次——结构分离是本次重构的要点。
    expect(json.split(JSON.stringify(NATIVE_DEEP_READ_PROHIBITION_BLOCK).slice(1, -1))).toHaveLength(2);
    expect(json.split(JSON.stringify(NATIVE_DEEP_READ_DENSITY_GUIDE_BLOCK).slice(1, -1))).toHaveLength(2);
    // 正面区不得再出现禁令措辞（0831 用户点破：正面区混禁止项、禁止项夹要求）
    const positive = json.slice(0, json.indexOf(JSON.stringify(NATIVE_DEEP_READ_PROHIBITION_BLOCK).slice(1, -1)));
    expect(positive).not.toContain("禁止");
    expect(positive).not.toContain("不作为拒收依据");
    // 只更新证据段及环境/道具/动作说明，其他字段结构保持。
    expect(createHash("sha256").update(JSON.stringify(NATIVE_DEEP_READ_RESPONSE_SCHEMA)).digest("hex"))
      .toBe("188453ff58a8cd15464da434a0664f15bde6e57602ca9f4cd9d05b65e1b0be75");
  });

  it("请求组装层拒绝非法尝试序号绕过冻结梯度", () => {
    expect(() => buildGeminiNativeDeepReadSegmentRequest({
          segmentContext: { startSec: 0, endSec: 319, segmentIndex: 0, hasAudio: true },
      fileUri: "gs://bucket/segment.mp4",
      fps: 5,
      prompt: "test",
      attemptIndex: 5 as never,
    })).toThrow("只允许冻结");
  });

  it("responseSchema 覆盖独立的站位与表演证据，并用 enum 锁住单元类型", () => {
    // 0830 用户拍板：keyMoments 进 required，逼模型在输出预算紧张时也必须吐。
    expect(NATIVE_DEEP_READ_RESPONSE_SCHEMA.required).toEqual([
      "shots", "keyMoments", "subtitles", "audioResolution", "beatStructureZh", "classification",
    ]);
    // v12：keyMoments 刻意排在 shots 之后、其余字段之前——responseSchema 越靠后
    // 越先被 MAX_TOKENS 截断（classification 排末位就是因此长期被截）。
    // 它是抽帧链的唯一输入，不能被截掉。不进 required：旧卡没有，下游一律兜底。
    expect(Object.keys(NATIVE_DEEP_READ_RESPONSE_SCHEMA.properties)).toEqual([
      "shots", "keyMoments", "subtitles", "audioResolution", "beatStructureZh",
      "moodArcZh", "reusableZh", "genPromptHintZh", "classification",
    ]);
    const keyMoments = (NATIVE_DEEP_READ_RESPONSE_SCHEMA.properties as Record<string, any>).keyMoments;
    expect(keyMoments.items.required).toEqual(["atSec", "kindZh", "noteZh"]);
    expect(keyMoments.items.properties.kindZh.enum)
      .toEqual(["切镜", "情绪", "灯光", "剧情", "音轨"]);
    const audioAnalysis = NATIVE_DEEP_READ_RESPONSE_SCHEMA.properties.audioResolution
      .items.properties.analysis;
    expect(audioAnalysis.required).toEqual([
      "audioTrack",
      "audioBeatStructureZh",
      "mixNotesZh",
      "reusableAudioZh",
      "genAudioHintZh",
    ]);
    expect(audioAnalysis.properties.audioTrack.items.required).toEqual([
      "fromSec",
      "toSec",
      "emotionArcZh",
      "toneZh",
      "sfxZh",
      "bgmZh",
      "atmosphereZh",
      "silenceZh",
      "cues",
    ]);
    expect(NATIVE_DEEP_READ_RESPONSE_SCHEMA.properties.classification.required).toEqual([
      "emotionTagsZh",
      "narrativeFeatureTagsZh",
      "performanceTagsZh",
      "audiovisualTagsZh",
      "audienceExperienceTagsZh",
    ]);
    // Schema 分支：只列两类共有的三项；story 的 17 字段由 assertRawShotFieldPresence 强制
    expect(NATIVE_DEEP_READ_RESPONSE_SCHEMA.properties.shots.items.required).toEqual([
      "startSec", "endSec", "evidenceRole", "hintZh",
    ]);
    expect(NATIVE_DEEP_READ_RESPONSE_SCHEMA.properties.shots.items.properties.unitTypeZh.enum)
      .toEqual(["剪辑镜头", "拆分镜证据段"]);
    expect(NATIVE_DEEP_READ_RESPONSE_SCHEMA.properties.shots.items.properties.evidenceRole.enum)
      .toEqual(["story", "non_story_ad"]);
    expect(audioAnalysis.properties.audioTrack.items.properties.cues.items.properties.kind.enum)
      .toEqual([
        "source_change",
        "voice_change",
        "sfx",
        "bgm_in",
        "bgm_change",
        "bgm_out",
        "atmosphere_change",
        "dynamics_change",
        "mix_change",
        "silence_in",
        "silence_out",
      ]);
  });
});

describe("自定义分片时长和 fps 独立，不按时长降采样", () => {
  it.each([0.01, 90, 180, 299.99, 300, 300.01, 360, 1080, 7200])("%s 秒始终为缺省 12fps（不按时长降采样）", (duration) => {
    expect(resolveNativeDeepReadRequestFps(duration)).toBe(12);
  });
  it.each([0, -1, NaN, Infinity])("拒绝非法时长 %s", (duration) => {
    expect(() => resolveNativeDeepReadRequestFps(duration)).toThrow("有限正数");
  });
  it.each([1, 319, 638, 7200])("%s 秒遵守用户指定 12fps，包括尾片", (duration) => {
    expect(resolveNativeDeepReadRequestFps(duration, 12)).toBe(12);
  });
  it.each([0, -1, NaN, Infinity, 24.01])("拒绝非法 fps %s", (fps) => {
    expect(() => resolveNativeDeepReadRequestFps(319, fps)).toThrow();
  });
  it("官方上限24不改变旧探针自适应算法的兼容上限10", () => {
    expect(NATIVE_DEEP_READ_MAX_FPS).toBe(24);
    expect(resolveNativeDeepReadRequestFps(319, 24)).toBe(24);
    expect(resolveNativeDeepReadInputFps(1)).toBe(10);
    expect(resolveNativeDeepReadInputFps(360)).toBe(5);
  });
  it("提示词使用本次实际12fps/约0.0833秒，而不是硬写10fps", () => {
    const prompt = buildGeminiNativeDeepReadSegmentPrompt({
      episodeDurationSec: 400, startSec: 0, endSec: 319, segmentIndex: 0,
      segmentCount: 2, hasAudio: true, videoFps: 12,
    });
    expect(prompt).toContain("输入按 12fps 抽帧，采样间隔约 0.0833 秒");
    expect(prompt).not.toContain("10fps");
    expect(prompt).not.toContain("0.1 秒对应一帧");
  });
});

describe("双密度地板线（0826 双密度教训）", () => {
  it("360s 段：镜头 ≥60（时长制 len/6）、音轨段 ≥2（固定地板）、声音事件 ≥15", () => {
    expect(resolveNativeDeepReadSegmentFloors(360)).toEqual({
      minShots: 60,
      minAudioTracks: 2,
      minAudioCues: 15,
    });
  });
  it("音轨地板固定 2 段（0830 晚用户拍板：不再按 ceil(段长/60) 放大）", () => {
    expect(resolveNativeDeepReadSegmentFloors(60)).toEqual({
      minShots: 10,
      minAudioTracks: 2,
      minAudioCues: 3,
    });
  });

  it("29s 微尾段：时长制下 5 镜起、2 段音轨（固定地板）、2 事件", () => {
    expect(resolveNativeDeepReadSegmentFloors(29)).toEqual({
      minShots: 5,
      minAudioTracks: 2,
      minAudioCues: 2,
    });
  });

  it("360s 大段音轨地板同为 2 段（0830 晚起不随段长放大）", () => {
    expect(resolveNativeDeepReadSegmentFloors(360)).toEqual({
      minShots: 60,
      minAudioTracks: 2,
      minAudioCues: 15,
    });
  });

  it("音轨仍无凑数目标，镜数按现行门禁明确前置", () => {
    const prompt = buildGeminiNativeDeepReadSegmentPrompt({
      episodeDurationSec: 389,
      startSec: 360,
      endSec: 389,
      segmentIndex: 1,
      segmentCount: 2,
      hasAudio: true,
    });
    expect(prompt).not.toMatch(/至少 \d+ 段/);
    expect(prompt).not.toMatch(/(?:cue|声音事件|音轨)[^\n]*至少 \d+ 条/);
    expect(prompt).not.toMatch(/本段至少 \d+ 镜/);
    /**
     * 0831 用户令删除全部免责条款：这些句子是模型偷懒时可引用的依据。
     * 「安静段落只有 1 段是正常的」「有几段写几段」「听见几次记几次」——
     * 每一句都在告诉模型「少写是被允许的」，实测首发 100% 躺平。
     * 禁止编造由禁止区统一管；正向区只讲该写什么，不给退路。
     */
    expect(prompt).not.toContain("安静段落只有 1 段是正常的");
    expect(prompt).not.toContain("有几段写几段");
    expect(prompt).not.toContain("听见几次记几次");
    expect(prompt).not.toContain("没听见就不记");
  });
});

describe("段规格前置校验（任何网络动作之前）", () => {
  it("空数组拒绝", () => {
    expect(() => validateNativeDeepReadSegments([])).toThrow("没有可执行片段");
  });
  it("秒位反了拒绝", () => {
    expect(() =>
      validateNativeDeepReadSegments([{ startSec: 30, endSec: 10 }]),
    ).toThrow("秒位无效");
  });
  it("重复片段拒绝 —— 同段跑两遍，钱花两次、卡里镜头还重复", () => {
    expect(() =>
      validateNativeDeepReadSegments([
        { startSec: 0, endSec: 10 },
        { startSec: 0, endSec: 10 },
      ]),
    ).toThrow("重复片段");
  });
  it("合法段原样返回并把秒位归一成数字", () => {
    expect(
      validateNativeDeepReadSegments([{ startSec: "3" as never, endSec: "9" as never }]),
    ).toEqual([{ startSec: 3, endSec: 9 }]);
  });
});

describe("每段提示词硬约束", () => {
  const prompt = buildGeminiNativeDeepReadSegmentPrompt({
    episodeDurationSec: 720,
    startSec: 360,
    endSec: 720,
    segmentIndex: 1,
    segmentCount: 2,
    hasAudio: true,
    hintZh: "身份揭穿的对白博弈",
  });

  it("告知全片位置并要求绝对秒位", () => {
    expect(prompt).toContain("全片时长：720 秒");
    // 0831 用户裁决：shots/keyMoments 可保留一位小数（实测 77 镜里 75 镜带小数），
    // subtitles 仍用整数秒。
    expect(prompt).toContain("使用全片绝对秒，可保留一位小数");
    expect(prompt).toContain("subtitles.atSec 使用全片绝对整数秒");
    expect(prompt).toContain("shots.startSec/endSec、keyMoments.atSec 使用全片绝对秒，可保留一位小数");
    expect(prompt).toContain("keyMoments.atSec 使用全片绝对秒，可保留一位小数");
    expect(prompt).not.toContain("shots.startSec/endSec、keyMoments.atSec、subtitles.atSec 一律使用全片绝对整数秒");
    expect(prompt).toContain("本段范围为 360 至 720 秒");
  });

  it("音轨硬红线（亲耳所听/局部秒例外）与软边界建议齐全（0826 二次拍板）", () => {
    expect(prompt).toContain(`"chunkIndex":1`);
    expect(prompt).toContain("亲耳所听");
    // 0831：禁令搬到【禁止事项】区，正面区只留格式规定
    expect(prompt).toContain("· 凭画面推测声音。");
    expect(prompt.slice(0, prompt.indexOf("【禁止事项】"))).toContain("音轨内容来自你亲耳所听");
    expect(prompt.slice(0, prompt.indexOf("【禁止事项】"))).not.toContain("禁止凭画面编造声音");
    // 不再给「至少 N 段 / 至少 N 条 cue」这类数字目标（0829：数字目标会逼出编造）
    expect(prompt).not.toMatch(/至少 \d+ 段/);
    expect(prompt).not.toMatch(/(?:cue|声音事件|音轨)[^\n]*至少 \d+ 条/);
    /**
     * 0831：原先挂在禁止清单末尾的 audioSoftRules 整块删除。
     * 它把「音轨怎么写」的要求贴在禁令列表尾巴上，且七栏必填 Schema 已经管了、
     * 正向要求四也宣告过一遍——同一件事说三遍，其中一遍还带免责句。
     */
    expect(prompt).not.toContain("有几段写几段");
    expect(prompt).not.toContain("优先压缩 subtitles");
    expect(prompt).toContain("mixNotesZh");
    expect(prompt).toContain("每次真实画面切换，包括机位、景别或场景切换，都记录为新的一镜");
    expect(prompt).toContain("位置写入数字字段");
    expect(prompt).toContain("【必须遵守】");
  });

  /**
   * 0831 重构：正面区与禁止区彻底分离，删掉自相矛盾的免责句。
   *
   * 旧版在【必须遵守】下写「镜头密度属于建议项，不作为拒收依据」，
   * 同一条里又写「平均镜长偏大就是你漏记了，回去补」——一句免责一句要求。
   * 模型选免责那句，实测首发 100% 躺平（9–10 镜、输出仅用上限的 5.6%）。
   * 现在密度改为纯正向引导，拒不拒收由门禁 advisory 管，提示词不替门禁免责。
   */
  it("正面区只讲该做什么：无免责句、无禁令措辞", () => {
    const positive = prompt.slice(0, prompt.indexOf("【禁止事项】"));
    expect(positive).not.toContain("不作为拒收依据");
    expect(positive).not.toContain("禁止");
    expect(positive).toContain("如实记录全部可见、可听的证据");
    expect(positive).toContain("每次真实画面切换，包括机位、景别或场景切换，都记录为新的一镜");
    expect(positive).toContain("镜头条数与时长由实际画面切换和镜内变化决定");
    expect(positive).not.toMatch(/本段至少 \d+ 镜/);
    expect(positive).not.toContain("验收标准");
  });

  it("禁止区只讲不许做什么：不夹带任何正面要求", () => {
    const start = prompt.indexOf("【禁止事项】");
    const block = prompt.slice(start);
    expect(block).toContain("【禁止事项】");
    expect(block.slice("【禁止事项】".length)).not.toMatch(/禁止|不得|不要|严禁|一概不收|只增不减/);
    // 夹带过的三句已搬回正向区，禁止区不得再出现
    expect(block).not.toContain("同等重要");
    expect(block).not.toContain("主产物");
    expect(block).not.toContain("必须");
  });

  /**
   * 0831 用户令：把第二次重试才说的要求一同写进首发，不给模型第二次机会。
   * 实测五次重试的拒因四次是超长镜头、一次是镜数偏低——重试没教新东西，
   * 只是把首发该说的话等做错后再说一遍，代价是每片多烧一次全额视频输入。
   */
  it("生成顺序先确定边界，不要求修改已经输出的JSON", () => {
    const block = prompt.slice(prompt.indexOf("【观察与输出顺序】"), prompt.indexOf("【正向要求一"));
    expect(block).toContain("确定每条记录的起止秒位，依据已输出 keyMoments");
    expect(block).toContain("定位每次真实剪辑切换及镜内变化");
    expect(prompt).not.toMatch(/输出前自检|回去按硬约束|检查与修正/);
    expect(block).not.toMatch(/禁止|不得|不要/);
  });

  it("长镜拆分硬约束保留，且约束跟着字段走", () => {
    // 首发、自检和重试都引用单条上限；真实短镜不套用长镜拆分下限。
    expect(prompt).toContain(`每条 shots 记录最长 ${NATIVE_DEEP_READ_SHOT_LONG_TAKE_HARD_MAX_SEC} 秒`);
    expect(prompt).toContain(`transitionInZh 固定写「${NATIVE_DEEP_READ_LONG_TAKE_EVIDENCE_SPLIT_MARKER_ZH}」`);
    expect(prompt).toContain("完整覆盖原镜头");
    // 时长约束落到 startSec/endSec 字段说明上，不只在开头说一次
    expect(prompt).toContain(`单条最长 ${NATIVE_DEEP_READ_SHOT_LONG_TAKE_HARD_MAX_SEC} 秒；真实短镜按实际时长保留`);
    expect(prompt).not.toContain("至多 1 个");
    expect(prompt).not.toContain("镜头数 ≥ 24");
  });

  it("无音轨素材要求 audioResolution 返回空数组", () => {
    const silent = buildGeminiNativeDeepReadSegmentPrompt({
      episodeDurationSec: 60,
      startSec: 0,
      endSec: 60,
      segmentIndex: 0,
      segmentCount: 1,
      hasAudio: false,
    });
    expect(silent).toContain("本段素材没有音轨，audioResolution 返回空数组 []");
    expect(silent).not.toContain("audioTrack 与 cues 内时间用");
  });

  it("带拒因重试时附上一轮被拒原因并要求尽量保密度", () => {
    const retry = buildGeminiNativeDeepReadSegmentPrompt({
      episodeDurationSec: 60,
      startSec: 0,
      endSec: 60,
      segmentIndex: 0,
      segmentCount: 1,
      hasAudio: true,
      rejectedReasonZh: "音轨仅 1 段",
    });
    expect(retry).toContain("【上一轮未通过的检查】音轨仅 1 段");
    // 0831 加固：原来只有一句软性「尽量不要降低密度」，实测模型把「修正」做成砍条数＋
    // 通用词填充（35 条降 15 条、12 条描述逐字相同）。四条禁令必须逐条在场。
    expect(retry).toContain("重试时减少镜头表条数");
    expect(retry).toContain("拆成多条");
    expect(retry).not.toContain("给不同镜头填写雷同描述");
    expect(retry).toContain("重试时为了\"补足\"而增加不存在的声音事件");
  });

  it("无音轨片重试时不得追加第 4 条声音要求，否则与硬约束 6 自相矛盾", () => {
    const retry = buildGeminiNativeDeepReadSegmentPrompt({
      episodeDurationSec: 60, startSec: 0, endSec: 60, segmentIndex: 0,
      segmentCount: 1, hasAudio: false, rejectedReasonZh: "镜头证据段超过72秒",
    });
    // 硬约束 6 已写死「禁止凭画面编造声音」，重做要求再提「按听到的写」就是开口子。
    expect(retry).toContain("本段素材没有音轨，audioResolution 返回空数组 []");
    expect(retry).not.toContain("重试时为了\"补足\"而增加不存在的声音事件");
    expect(retry).not.toContain("声音部分按实际听到的写");
    // 前三条与有音轨时一致，不因无音轨而削弱。
    expect(retry).toContain("重试时减少镜头表条数");
    expect(retry).not.toContain("给不同镜头填写雷同描述");
  });
});

describe("时间坐标桥单变量候选", () => {
  it.each([
    { startSec: 0, endSec: 319, segmentIndex: 0, lenSec: 319, exampleClock: "01:09", exampleSec: 69, absoluteExample: 69, endClock: "05:19" },
    { startSec: 200, endSec: 519, segmentIndex: 1, lenSec: 319, exampleClock: "01:09", exampleSec: 69, absoluteExample: 269, endClock: "05:19" },
    { startSec: 319, endSec: 638, segmentIndex: 1, lenSec: 319, exampleClock: "01:09", exampleSec: 69, absoluteExample: 388, endClock: "05:19" },
    { startSec: 638, endSec: 957, segmentIndex: 2, lenSec: 319, exampleClock: "01:09", exampleSec: 69, absoluteExample: 707, endClock: "05:19" },
    { startSec: 1276, endSec: 1594, segmentIndex: 4, lenSec: 318, exampleClock: "01:09", exampleSec: 69, absoluteExample: 1345, endClock: "05:18" },
    { startSec: 20, endSec: 89, segmentIndex: 1, lenSec: 69, exampleClock: "01:08", exampleSec: 68, absoluteExample: 88, endClock: "01:09" },
    { startSec: 1593, endSec: 1594, segmentIndex: 4, lenSec: 1, exampleClock: "00:00", exampleSec: 0, absoluteExample: 1593, endClock: "00:01" },
  ])("$startSec..$endSec 文件时钟按真实段起点换算，示例始终在片内", (row) => {
    const prompt = buildGeminiNativeDeepReadSegmentPrompt({
      episodeDurationSec: 1594, startSec: row.startSec, endSec: row.endSec,
      segmentIndex: row.segmentIndex, segmentCount: 5, hasAudio: true, videoFps: 12,
    });
    expect(prompt).toContain(`1. 时间坐标\n所附视频文件只有本段 ${row.lenSec} 秒，文件 00:00 对应全片 ${row.startSec} 秒。`);
    expect(prompt).toContain("先定位原帧，再将文件内 MM:SS 或 HH:MM:SS 换算为本段累计秒 t = 小时×3600 + 分钟×60 + 秒");
    expect(prompt).toContain(`全片秒位 = ${row.startSec} + t，音轨局部秒位 = t`);
    expect(prompt).toContain(`例如文件 ${row.exampleClock} 对应本段 ${row.exampleSec} 秒、全片 ${row.absoluteExample} 秒`);
    expect(prompt).toContain(`文件末尾 ${row.endClock} 对应本段 ${row.lenSec} 秒、全片 ${row.endSec} 秒。`);
    expect(row.exampleSec).toBeLessThan(row.lenSec);
    expect(prompt).toContain(`本段范围为 ${row.startSec} 至 ${row.endSec} 秒`);
    expect(prompt).toContain(`音轨段号：${row.segmentIndex}`);
    expect(prompt).toContain("输入按 12fps 抽帧，采样间隔约 0.0833 秒");
  });

  it("无音轨仍按同一文件时钟换算，不改变audioResolution空数组契约", () => {
    const input = { episodeDurationSec: 638, startSec: 319, endSec: 638,
      segmentIndex: 1, segmentCount: 2, videoFps: 12 };
    const withAudio = buildGeminiNativeDeepReadSegmentPrompt({ ...input, hasAudio: true });
    const silent = buildGeminiNativeDeepReadSegmentPrompt({ ...input, hasAudio: false });
    const bridge = (prompt: string) => prompt.split("\n").find((line) => line.startsWith("所附视频文件只有本段"));
    expect(bridge(silent)).toBeDefined();
    expect(bridge(silent)).toBe(bridge(withAudio));
    expect(silent).toContain("本段素材没有音轨，audioResolution 返回空数组 []");
    expect(silent).not.toContain("audioTrack 与 cues 内时间用");
  });

  it("去冒号禁令只约束错误换算，保留起点200时合法全片513秒及音轨局部范围", () => {
    const prompt = buildGeminiNativeDeepReadSegmentPrompt({
      episodeDurationSec: 1600, startSec: 200, endSec: 519.04,
      segmentIndex: 1, segmentCount: 5, hasAudio: true, videoFps: 12,
    });
    const [positive, negative] = prompt.split("【禁止事项】");
    expect(positive).toContain("文件内 05:13 的本段累计秒 t = 5×60+13 = 313");
    expect(positive).toContain("对应全片绝对秒 = 本段起点 + 313，即 200 + 313 = 513");
    expect(positive).toContain("此示范只说明换算方法，实际秒位范围仍按本段起止确定");
    expect(positive).toContain("本段范围为 200 至 519 秒");
    expect(positive).toContain("audioTrack 与 cues 内时间用**本段局部秒**（0..319）");
    expect(positive).toContain("shots.startSec/endSec、keyMoments.atSec 使用全片绝对秒，可保留一位小数");
    expect(positive).not.toContain("去掉冒号");
    expect(negative).toContain("· 将 MM:SS 或 HH:MM:SS 去掉冒号后直接当作累计秒");
    expect(negative).toContain("文件内 05:13 的本段累计秒误写为 513");
  });

  it("重试完整复用唯一时间桥，正向追加与禁止追加各自完整保留", () => {
    const input = { episodeDurationSec: 1594, startSec: 638, endSec: 957,
      segmentIndex: 2, segmentCount: 5, videoFps: 12, hasAudio: true };
    const first = buildGeminiNativeDeepReadSegmentPrompt(input);
    const retry = buildGeminiNativeDeepReadSegmentPrompt({ ...input, rejectedReasonZh: "镜头证据段超过72秒" });
    expect(first.match(/所附视频文件只有本段/g)).toHaveLength(1);
    expect(retry.match(/所附视频文件只有本段/g)).toHaveLength(1);
    /**
     * 后缀是纯字面量，**必须全等，不许放松成 startsWith/toContain**。
     * 审查实测：放松后有两类回归能全绿逃逸——(1) 在四条规则后再追加
     * 「镜头表压缩到 10 条以内」之类的降密度指令；(2) 把规则 1 反转成
     * 「其余可酌情精简…但不强求」而仍含子串「重试时减少镜头表条数」。
     * 这两类正是本轮生产改动要根除的那个 bug，绝不能从测试里漏过去。
     */
    const [firstPositive, firstProhibitions] = first.split("【禁止事项】");
    const [retryPositive, retryProhibitions] = retry.split("【禁止事项】");
    const expectedPositiveSuffix = `
【上一轮未通过的检查】镜头证据段超过60秒输出上限

本轮重做要求：
1. 只修正上面点名的问题，其余一律照常完整观察。
2. 证据段过长时的唯一正确做法是**按前文长镜拆分规则拆成多条**（每段 ${NATIVE_DEEP_READ_LONG_TAKE_EVIDENCE_SPLIT_MIN_SEC}—${NATIVE_DEEP_READ_SHOT_LONG_TAKE_HARD_MAX_SEC} 秒，
   后续段 transitionInZh 写固定标记）。
3. 每条证据的画面描述必须来自你在该时间段真实看到的内容。
4. 声音部分按实际听到的写，安静段落本来就少。`;
    const expectedProhibitionSuffix = `

· 重试时减少镜头表条数。
· 修正过长证据段时删掉、合并记录，或拉长单条覆盖。
· 重试时用「剧情推进」「人物交替出现」「交谈与动作」「表情自然」这类通用词填充字段。
· 重试时为了"补足"而增加不存在的声音事件。`;
    expect(retryPositive!.trimEnd()).toBe(`${firstPositive!.trimEnd()}\n${expectedPositiveSuffix}`);
    expect(retryProhibitions).toBe(`${firstProhibitions}${expectedProhibitionSuffix}`);
  });
});

describe("Gemini 请求体（Google 原生格式，Vertex/EvoLink 同构）", () => {
  it("探针依赖是生产依赖副本，不会改写生产默认通道", async () => {
    const original = createNativeDeepReadRunnerDeps();
    const custom = createNativeDeepReadRunnerDeps({ postVertex: vi.fn() });
    expect(custom.postVertex).not.toBe(original.postVertex);
    expect(createNativeDeepReadRunnerDeps().postVertex).toBe(original.postVertex);
    expect(custom.prepareVideos).toBe(original.prepareVideos);
    // 0907 用户拍板：重试稿合并接成生产默认
    const { mergeNativeDeepReadRetryDrafts } = await import("./manhuaNativeDeepReadRetryDraftMerge");
    expect(original.mergeRetryDrafts).toBe(mergeNativeDeepReadRetryDrafts);
  });
  it("实际序列化后不再发送 mediaResolution，视频fps与Schema保持原值", () => {
    const serialized = JSON.parse(JSON.stringify(buildGeminiNativeDeepReadSegmentRequest({
          segmentContext: { startSec: 0, endSec: 319, segmentIndex: 0, hasAudio: true },
      fileUri: "gs://bucket/segment.mp4", fps: 10, prompt: "测试",
    })));
    // 0831 改：0830 实测「设了等于没设」（传 MEDIUM 与不传，输入 token 210,198 vs 210,134），
    // 官方文档亦写明视频档 默认／LOW／MEDIUM 同为 70 token/帧。既然无效就不发，别留噪音字段。
    // 这里断言「整个键不存在」而非等于某个值——写成默认字符串会让人误以为真发了参数。
    expect(serialized.generationConfig).not.toHaveProperty("mediaResolution");
    expect(serialized.generationConfig).not.toHaveProperty("media_resolution");
    expect(serialized.generationConfig.responseSchema).toEqual(buildNativeDeepReadResponseSchema({ startSec: 0, endSec: 319, segmentIndex: 0, hasAudio: true }));
    expect(serialized.contents[0].parts[0].videoMetadata.fps).toBe(10);
    expect(serialized.contents[0].parts[0]).not.toHaveProperty("mediaResolution");
    expect(serialized.contents[0].parts[0]).not.toHaveProperty("media_resolution");
  });
  it("fileData + videoMetadata.fps + 定稿 generationConfig", () => {
    const body = buildGeminiNativeDeepReadSegmentRequest({
          segmentContext: { startSec: 0, endSec: 319, segmentIndex: 0, hasAudio: true },
      fileUri: "gs://bucket/seg.mp4",
      fps: 5,
      prompt: "PROMPT",
    });
    expect(body).toEqual({
      contents: [{
        role: "user",
        parts: [
          {
            fileData: { fileUri: "gs://bucket/seg.mp4", mimeType: "video/mp4" },
            videoMetadata: { fps: 5 },
          },
          { text: "PROMPT" },
        ],
      }],
      generationConfig: { ...NATIVE_DEEP_READ_GENERATION_CONFIG, responseSchema: buildNativeDeepReadResponseSchema({ startSec: 0, endSec: 319, segmentIndex: 0, hasAudio: true }) },
    });
  });
});

/* ── 六栏段卡 fixture：满足段级双密度地板 ── */
function makeSegmentPayload(input: {
  segmentIndex: number;
  startSec: number;
  endSec: number;
  hasAudio?: boolean;
  shotCountOverride?: number;
  audioTrackOverride?: number;
  /** 0907：读片门禁拒收 0 条重点时刻；夹具默认给两条（全片绝对秒），要测零条时显式传 [] */
  keyMomentsOverride?: Array<{ atSec: number; kindZh: string; noteZh: string }>;
}): Record<string, unknown> {
  const lenSec = input.endSec - input.startSec;
  const floors = resolveNativeDeepReadSegmentFloors(lenSec);
  const shotCount = input.shotCountOverride ?? floors.minShots + 2;
  const shotLen = lenSec / shotCount;
  const shots = Array.from({ length: shotCount }, (_, i) => ({
    startSec: Math.round((input.startSec + i * shotLen) * 100) / 100,
    endSec: i === shotCount - 1
      ? input.endSec
      : Math.round((input.startSec + (i + 1) * shotLen) * 100) / 100,
    hintZh: `测试观察：本镜人物手持道具，背景留出空地`,
    unitTypeZh: "剪辑镜头",
    shotSizeZh: "近景",
    angleZh: "平视",
    compositionZh: "角色居中，前景留出运动空间",
    cameraMoveZh: "固定机位",
    blockingZh: "角色正面站位，保持对峙距离",
    bodyActionZh: "重心前移后停住",
    limbPropActionZh: "右手握住道具并抬起",
    microExpressionZh: "眉心收紧，嘴角克制",
    gazeBreathZh: "视线锁住对手，呼吸渐重",
    relationshipReactionZh: "对方后退后本角色向前压近",
    lightingZh: "顶光冷调",
    actionZh: `人物动作${i}`,
    transitionInZh: "硬切",
    evidenceRole: "story",
  }));
  const trackCount = input.audioTrackOverride ?? Math.max(floors.minAudioTracks, 4);
  const trackLen = Math.floor(lenSec / trackCount);
  const cuesPerTrack = Math.ceil((floors.minAudioCues + trackCount) / trackCount);
  const audioTrack = Array.from({ length: trackCount }, (_, i) => {
    const fromSec = i * trackLen;
    const toSec = i === trackCount - 1 ? lenSec : (i + 1) * trackLen;
    return {
      fromSec,
      toSec,
      emotionArcZh: `压迫渐强${i}`,
      toneZh: "低声克制",
      sfxZh: "环境风声",
      bgmZh: "弦乐铺底",
      atmosphereZh: "紧绷",
      silenceZh: "",
      cues: Array.from({ length: cuesPerTrack }, (_, k) => ({
        atSec: Math.min(toSec, fromSec + k),
        kind: "sfx" as const,
        detailZh: `音效事件${i}-${k}`,
      })),
    };
  });
  return {
    shots,
    keyMoments: input.keyMomentsOverride ?? [
      { atSec: Math.round((input.startSec + lenSec * 0.2) * 10) / 10, kindZh: "剧情", noteZh: `第${input.segmentIndex + 1}段冲突升级` },
      { atSec: Math.round((input.startSec + lenSec * 0.7) * 10) / 10, kindZh: "情绪", noteZh: `第${input.segmentIndex + 1}段情绪峰值` },
    ],
    subtitles: [{ atSec: input.startSec, textZh: "字幕原文" }],
    audioResolution: input.hasAudio === false ? [] : [{
      chunkIndex: input.segmentIndex,
      analysis: {
        audioTrack,
        audioBeatStructureZh: "先抑后扬",
        mixNotesZh: "对白前置",
        reusableAudioZh: "低频铺垫承压",
        genAudioHintZh: "弦乐渐强+环境声",
      },
    }],
    beatStructureZh: "憋三秒后爆",
    moodArcZh: "压抑→爆发",
    classification: {
      emotionTagsZh: ["压迫渐强"],
      narrativeFeatureTagsZh: ["信息递进"],
      performanceTagsZh: ["克制爆发"],
      audiovisualTagsZh: ["冷暖对撞"],
      audienceExperienceTagsZh: ["持续紧张"],
    },
    reusableZh: "开场即冲突的通用做法",
    genPromptHintZh: "景别递进+顶光",
  };
}

describe("v11 · 集级密度门禁全降 advisory（一集 4–8 片，密度闸逐片查＝重复计算）", () => {
  // 用生产真实分片长度 300 秒：音轨地板 ceil(300/60)=5，正好复现 0829
  // 「安静段落只有 1 段环境音」被集级判死整集的实证场景。
  const segments = [{ startSec: 0, endSec: 300 }, { startSec: 300, endSec: 600 }];
  const healthy = segments.map((segment, index) => makeSegmentPayload({
    segmentIndex: index,
    startSec: segment.startSec,
    endSec: segment.endSec,
  }));
  const gate = (rawSegments: ReadonlyArray<Record<string, unknown>>) =>
    assertNativeDeepReadEpisodeEvidence({
      episodeIndex: 1,
      durationSec: 600,
      segments,
      hasAudio: true,
      rawSegments,
    });

  it("音轨薄的分片不再判死整集：只回 advisory（用户 0829 令『音轨侧不设任何拒收线』）", () => {
    // 第2片只有 1 段音轨、1 条 cue —— 安静段落的真实产出。
    const quiet: Record<string, unknown> = {
      ...healthy[1]!,
      audioResolution: [{
        chunkIndex: 1,
        analysis: {
          audioTrack: [{
            fromSec: 0,
            toSec: 300,
            emotionArcZh: "静场",
            toneZh: "无对白",
            sfxZh: "环境风声",
            bgmZh: "无",
            atmosphereZh: "空旷",
            silenceZh: "全段留白",
            cues: [{ atSec: 0, kind: "sfx" as const, detailZh: "远处风声起" }],
          }],
          audioBeatStructureZh: "全段静场",
          mixNotesZh: "无对白",
          reusableAudioZh: "留白承压",
          genAudioHintZh: "环境声铺底",
        },
      }],
    };
    let codes: string[] = [];
    expect(() => { codes = gate([healthy[0]!, quiet]).map((row) => row.code); }).not.toThrow();
    expect(codes).toContain("episode_audio_track_thin");
    expect(codes).toContain("episode_audio_cue_thin");
  });

  it("整集镜数低于参考地板只回 advisory，不再拒收（尾片豁免不该在集级被吃掉）", () => {
    // 夹具要隔离「镜数低」这一个变量：0830 起整集卡也查 30 秒单镜硬上限，
    // 若还像旧夹具那样压成「一条 300 秒的镜」，会同时踩中两条闸，测不出本条意图。
    // 600 秒全覆盖下，镜数落在 20–60 之间即可——低于离谱地板 ceil(600/10)=60 触发
    // 密度 advisory，同时每镜 25 秒不碰 30 秒硬上限。
    const template = (healthy[0]!.shots as Array<Record<string, unknown>>)[0]!;
    const thin = healthy.map((raw, segIndex) => ({
      ...raw,
      shots: Array.from({ length: 12 }, (_, i) => ({
        ...template,
        startSec: segIndex * 300 + i * 25,
        endSec: segIndex * 300 + (i + 1) * 25,
      })),
    }));
    let codes: string[] = [];
    expect(() => { codes = gate(thin).map((row) => row.code); }).not.toThrow();
    expect(codes).toContain("episode_shot_density_low");
  });

  it("结构闸不动：音轨 zod 无效仍整集拒收", () => {
    const broken: Record<string, unknown> = {
      ...healthy[1]!,
      audioResolution: [{
        chunkIndex: 1,
        analysis: {
          audioTrack: [{
            fromSec: 0,
            toSec: 300,
            emotionArcZh: "静场",
            toneZh: "无对白",
            sfxZh: "环境风声",
            bgmZh: "无",
            atmosphereZh: "空旷",
            silenceZh: "",
            cues: [{ atSec: 0, kind: "不存在的类型", detailZh: "坏枚举" }],
          }],
          audioBeatStructureZh: "全段静场",
          mixNotesZh: "无对白",
          reusableAudioZh: "留白承压",
          genAudioHintZh: "环境声铺底",
        },
      }],
    };
    expect(() => gate([healthy[0]!, broken])).toThrow("整集拒绝入库");
  });

  it("密度全达标时不产生任何 advisory", () => {
    expect(gate(healthy)).toEqual([]);
  });
});

describe("v11 · 截断段豁免（classification 在 responseSchema 最末，一截必缺）", () => {
  const base = { episodeIndex: 1, segmentIndex: 0, startSec: 0, endSec: 60, hasAudio: true };
  const withoutClassification = () => {
    const raw = makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60 });
    delete raw.classification;
    return raw;
  };

  it("截断段缺 classification 也拒收", () => {
    expect(() => assertNativeDeepReadSegmentDensity({ ...base, raw: withoutClassification(), truncated: true }))
      .toThrow("classification 缺失");
  });

  it("非截断段缺 classification 仍硬拒（豁免只对截断段生效）", () => {
    expect(() => assertNativeDeepReadSegmentDensity({
      ...base,
      raw: withoutClassification(),
    })).toThrow("classification 缺失");
  });

  // 🔴 1008 用户令：单条证据段上限 30→60、容差 15%→30% ⇒ 拒收线 **78 秒**。
  // 期望值在此写死（78 / 78.5），不从被测常量反推——否则阈值再改一次这条又会恒真。
  it("截断段守相同长镜边界：78秒合格，78.5秒拒收（1008 上限 60 + 容差 30% → 78 秒线）", () => {
    const raw = makeSegmentPayload({ ...base });
    const shot = (raw.shots as Array<Record<string, unknown>>)[0]!;
    raw.shots = [{ ...shot, startSec: 0, endSec: 78 }, { ...shot, startSec: 78, endSec: 100 }];
    expect(() => assertNativeDeepReadSegmentDensity({ ...base, raw, truncated: true })).not.toThrow();
    raw.shots = [{ ...shot, startSec: 0, endSec: 78.5 }, { ...shot, startSec: 78.5, endSec: 100 }];
    expect(() => assertNativeDeepReadSegmentDensity({ ...base, raw, truncated: true })).toThrow(/78 秒/);
  });

  it("🔒 截断段照样守逐镜 17 字段：缺字段仍拒收", () => {
    const raw = withoutClassification();
    const shots = raw.shots as Array<Record<string, unknown>>;
    raw.keyMoments = [{ atSec: Number(shots[0]!.startSec), kindZh: "剧情", noteZh: "重点镜" }];
    const stripped = { ...shots[0]! };
    delete stripped.microExpressionZh;
    raw.shots = [stripped, ...shots.slice(1)];
    expect(() => assertNativeDeepReadSegmentDensity({
      ...base,
      raw,
      truncated: true,
    })).toThrow();
  });
});

describe("0907 读片门禁：重点时刻 0 条当场拒收重读", () => {
  const base = { episodeIndex: 1, segmentIndex: 2, startSec: 600, endSec: 900, hasAudio: true };
  it("剧情段 0 条重点时刻 → 拒收（走降温重读），不再留到入库才发现没画面", () => {
    const raw = makeSegmentPayload({ ...base, keyMomentsOverride: [] });
    expect(() => assertNativeDeepReadSegmentDensity({ ...base, raw })).toThrow("重点时刻 0 条");
    expect(() => assertNativeDeepReadSegmentDensity({ ...base, raw: makeSegmentPayload(base) })).not.toThrow();
  });
  it("截断段、整段广告不因 0 条重点时刻拒收（截断走豁免通道；广告零帧）", () => {
    const truncated = makeSegmentPayload({ ...base, keyMomentsOverride: [] });
    expect(() => assertNativeDeepReadSegmentDensity({ ...base, raw: truncated, truncated: true })).not.toThrow("重点时刻 0 条");
    // 0907 审查：段缓存复验与缓存命中复验不传 truncated，只认段卡本体的 truncated 标记，也得豁免，否则写完缓存再复验整集死
    expect(() => assertNativeDeepReadSegmentDensity({ ...base, raw: { ...truncated, truncated: true } })).not.toThrow("重点时刻 0 条");
    const adOnly = { ...makeSegmentPayload({ ...base, keyMomentsOverride: [] }), shots: [{ startSec: 600, endSec: 900, evidenceRole: "non_story_ad" }] };
    expect(() => assertNativeDeepReadSegmentDensity({ ...base, raw: adOnly })).not.toThrow("重点时刻 0 条");
  });
});

describe("覆盖率与缓存复验回归", () => {
  const base = { episodeIndex: 1, segmentIndex: 0, startSec: 0, endSec: 300, hasAudio: false };
  const withSpans = (spans: Array<[number, number]>) => ({
    ...makeSegmentPayload({ ...base, hasAudio: false }),
    shots: spans.map(([startSec, endSec]) => ({ startSec, endSec, evidenceRole: "non_story_ad" })),
  });

  it.each([
    ["6.7%", [[0, 20]], "6.7%"],
    ["89.9%", [[0, 269.7]], "89.9%"],
    ["重叠区间只算并集", [[0, 150], [120, 240]], "80.0%"],
  ] as Array<[string, Array<[number, number]>, string]>)("正常输出 %s 必须拒绝复用", (_name, spans, ratio) => {
    const input = { ...base, raw: withSpans(spans) };
    expect(() => assertNativeDeepReadSegmentDensity(input)).toThrow(ratio);
    expect(nativeDeepReadSegmentMeetsThreeItemLine(input)).toBe(false);
  });

  it("90% 边界不误重试", () => {
    const raw = makeSegmentPayload({ ...base, endSec: 270 });
    const input = { ...base, raw };
    expect(() => assertNativeDeepReadSegmentDensity(input)).not.toThrow();
    expect(nativeDeepReadSegmentMeetsThreeItemLine(input)).toBe(true);
  });

  it("覆盖率只算本段内区间，不能拿前一段补足", () => {
    const input = { ...base, startSec: 100, endSec: 200, raw: withSpans([[0, 100], [150, 180]]) };
    expect(() => assertNativeDeepReadSegmentDensity(input)).toThrow("30.0%");
    expect(nativeDeepReadSegmentMeetsThreeItemLine(input)).toBe(false);
  });

  it("classification 缺失不能先抛一项错误而掩盖 6.7% 覆盖", () => {
    const raw: Record<string, unknown> = withSpans([[0, 20]]);
    delete raw.classification;
    expect(() => assertNativeDeepReadSegmentDensity({ ...base, raw })).toThrow("6.7%");
    expect(nativeDeepReadSegmentMeetsThreeItemLine({ ...base, raw })).toBe(false);
  });

  it("MAX_TOKENS 低覆盖前缀也拒收，缓存复验不豁免", () => {
    const input = { ...base, raw: withSpans([[0, 20]]), truncated: true };
    expect(() => assertNativeDeepReadSegmentDensity(input)).toThrow("覆盖率");
    expect(nativeDeepReadSegmentMeetsThreeItemLine(input)).toBe(false);
  });

  it("合法广告省略动作字段不会被当作剧情镜缺字段拒收", () => {
    const raw = makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60, hasAudio: false });
    (raw.shots as Array<Record<string, unknown>>)[0] = { startSec: 0, endSec: 5, evidenceRole: "non_story_ad", hintZh: null };
    expect(nativeDeepReadSegmentMeetsThreeItemLine({ episodeIndex: 1, segmentIndex: 0, startSec: 0, endSec: 60, hasAudio: false, raw })).toBe(true);
  });

  it("后段越界不能用全片绝对秒作分母稀释成小于10%的偏差", () => {
    const raw = makeSegmentPayload({ segmentIndex: 3, startSec: 900, endSec: 960, hasAudio: false });
    (raw.shots as Array<Record<string, unknown>>).at(-1)!.endSec = 962;
    expect(nativeDeepReadSegmentMeetsThreeItemLine({ episodeIndex: 1, segmentIndex: 3, startSec: 900, endSec: 960, hasAudio: false, raw })).toBe(false);
  });

  it("必填正文为空不能按问题家族数量放行", () => {
    const raw = makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60, hasAudio: false });
    raw.beatStructureZh = "";
    raw.classification = { emotionTagsZh: ["紧绷"], narrativeFeatureTagsZh: [], performanceTagsZh: [], audiovisualTagsZh: [], audienceExperienceTagsZh: [] };
    (raw.shots as Array<Record<string, unknown>>)[0]!.actionZh = "";
    expect(nativeDeepReadSegmentMeetsThreeItemLine({ ...base, endSec: 60, raw })).toBe(false);
  });

  /**
   * 0831 实弹改判：音轨段数不足**不再**参与重试/复验决策。
   *
   * 旧断言锁的是「音轨 1 段 + 结构缺失 = 两家族 → 重试」。实弹证明这条是错的：
   * 一发 ¥9.75、三次重试全因「音轨仅 1 段，低于建议地板 2；声音事件仅 3 条」被拒，
   * 而整片 0–319 秒音轨本来就是连续一段、声音事件本来就只有 3 条——模型没做错。
   * 拿建议地板拒收真实产出，违反 0829「音轨有几段写几段，禁止凑数编造」
   * 与「门禁转建议，不再拒收」。
   *
   * 注意这不是放宽判据：结构类缺失照样算一家族，可执行项照样触发；
   * 音轨类也照样记进 advisory 与段卡，只是不再拿它拒收。
   */
  it("一段真实连续音轨合格；另有空结构时拒收", () => {
    const raw = makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60, audioTrackOverride: 1 });

    expect(nativeDeepReadSegmentMeetsThreeItemLine({ ...base, endSec: 60, hasAudio: true, raw })).toBe(true);
    raw.beatStructureZh = "";
    expect(nativeDeepReadSegmentMeetsThreeItemLine({ ...base, endSec: 60, hasAudio: true, raw })).toBe(false);
  });

  it("音轨结构性错误（有音轨素材却零段）仍然算数，不在豁免之列", () => {
    // 只有「密度不足」（audio_track_thin / audio_cue_thin）被排除出重试决策。
    // 零段是结构问题不是密度问题，模型改了就对，属于可执行项，照旧计入。
    const raw = makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60, audioTrackOverride: 0 });
    expect(nativeDeepReadSegmentMeetsThreeItemLine({ ...base, endSec: 60, hasAudio: true, raw })).toBe(false);
  });

  // 1008 上限 60 + 容差 30% ⇒ 78 秒拒收线。段长必须大于 78 才装得下这样一条长镜；
  // 镜数补到 12 条（≥ 120 秒段的离谱地板 ceil(120/10)=12），否则测出来的是密度不是长镜。
  it("超过78秒证据段不能被缓存的单项放行吞掉", () => {
    const raw = makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 120, hasAudio: false });
    const shot = (raw.shots as Array<Record<string, unknown>>)[0]!;
    const rest = (120 - 79) / 11;
    raw.shots = [
      { ...shot, startSec: 0, endSec: 79 },
      ...Array.from({ length: 11 }, (_, i) => ({
        ...shot,
        startSec: Math.round((79 + i * rest) * 100) / 100,
        endSec: i === 10 ? 120 : Math.round((79 + (i + 1) * rest) * 100) / 100,
      })),
    ];
    expect(nativeDeepReadSegmentMeetsThreeItemLine({ ...base, endSec: 120, raw })).toBe(false);
  });

  /**
   * 只测 34.5 秒长镜边界（0907 容差 15%），故意把镜数补到地板之上（60 秒段地板 ceil(60/10)=6 镜）——
   * 0831 加回 shot_density_low 之后，原来的 2 镜 fixture 会被密度判据带偏，
   * 测出来的就不再是「长镜边界」这一件事了。
   */
  it.each([[30, true], [72.5, true], [78, true], [78.5, false]] as const)("长镜边界%s秒，缓存可用=%s", (firstEnd, accepted) => {
    const raw = makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 120, hasAudio: false });
    const shot = (raw.shots as Array<Record<string, unknown>>)[0]!;
    const step = (120 - firstEnd) / 11;
    raw.shots = [
      { ...shot, startSec: 0, endSec: firstEnd },
      ...Array.from({ length: 11 }, (_, i) => ({
        ...shot,
        startSec: Math.round((firstEnd + i * step) * 100) / 100,
        endSec: i === 10 ? 120 : Math.round((firstEnd + (i + 1) * step) * 100) / 100,
      })),
    ];
    expect(nativeDeepReadSegmentMeetsThreeItemLine({ ...base, endSec: 120, raw })).toBe(accepted);
  });
});

describe("段级门禁（0829：硬拒收只剩字段/分类/schema/离谱地板，其余转 advisory）", () => {
  const base = { episodeIndex: 1, segmentIndex: 0, startSec: 0, endSec: 60, hasAudio: true };
  /** 跑一次段门禁并取回 advisory code 清单（不抛错才算通过）。 */
  const advisoryCodesOf = (
    input: Parameters<typeof assertNativeDeepReadSegmentDensity>[0],
  ): string[] => assertNativeDeepReadSegmentDensity(input).advisories.map((row) => row.code);

  it("密度达标放行", () => {
    expect(() => assertNativeDeepReadSegmentDensity({
      ...base,
      raw: makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60 }),
    })).not.toThrow();
  });

  it("真实剪辑镜头允许短于3秒及相邻等长，原边界保持不变", () => {
    const raw = makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60, hasAudio: false, shotCountOverride: 6 });
    const boundaries = [0, 2, 4, 6, 24, 42, 60];
    raw.shots = (raw.shots as Array<Record<string, unknown>>).map((shot, index) => ({
      ...shot, startSec: boundaries[index], endSec: boundaries[index + 1],
      unitTypeZh: "剪辑镜头", transitionInZh: "硬切",
    }));
    const original = JSON.stringify(raw);
    const decision = evaluateNativeDeepReadSegmentAcceptance({ ...base, hasAudio: false, raw });
    expect(decision.retry).toBe(false);
    expect(decision.advisories.map(row => row.code)).not.toContain("long_take_split_discontinuous");
    expect(JSON.stringify(raw)).toBe(original);
  });

  it.each([[2.9, true], [3, false]] as const)("同一长镜续接段%s秒，低于拆分下限=%s", (splitSec, underMinimum) => {
    const raw = makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60, hasAudio: false, shotCountOverride: 6 });
    const boundaries = [0, 20, 20 + splitSec, 30, 40, 50, 60];
    raw.shots = (raw.shots as Array<Record<string, unknown>>).map((shot, index) => ({
      ...shot, startSec: boundaries[index], endSec: boundaries[index + 1],
      unitTypeZh: index === 1 ? "拆分镜证据段" : "剪辑镜头",
      transitionInZh: index === 1 ? NATIVE_DEEP_READ_LONG_TAKE_EVIDENCE_SPLIT_MARKER_ZH : "硬切",
    }));
    const decision = evaluateNativeDeepReadSegmentAcceptance({ ...base, hasAudio: false, raw });
    expect(decision.advisories.some(row => row.code === "long_take_split_discontinuous")).toBe(underMinimum);
  });

  it("同一物理长镜超过 30 秒可按真实变化拆成多个连续证据段，仍只计一个长镜", () => {
    const raw = makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60 });
    const shot = (startSec: number, endSec: number, transitionInZh = "硬切") => ({
      startSec,
      endSec,
      unitTypeZh: transitionInZh === NATIVE_DEEP_READ_LONG_TAKE_EVIDENCE_SPLIT_MARKER_ZH
        ? "拆分镜证据段"
        : "剪辑镜头",
      shotSizeZh: "中景",
      angleZh: "平视",
      compositionZh: "角色从画面左侧移向右侧",
      cameraMoveZh: "缓慢横移",
      blockingZh: "两名角色前后错位移动",
      bodyActionZh: "重心随横向移动转换",
      limbPropActionZh: "双手随步伐摆动",
      microExpressionZh: "眉眼持续紧绷",
      gazeBreathZh: "视线跟随对手，呼吸加快",
      relationshipReactionZh: "前方角色移动引发后方角色追随",
      lightingZh: "侧光随角色移动发生变化",
      actionZh: `角色从画面左侧移动到右侧（${startSec}-${endSec}）`,
      transitionInZh,
      evidenceRole: "story",
    });
    raw.shots = [
      shot(0, 20),
      shot(20, 40, NATIVE_DEEP_READ_LONG_TAKE_EVIDENCE_SPLIT_MARKER_ZH),
      ...Array.from({ length: 8 }, (_, index) => shot(40 + index * 2.5, 42.5 + index * 2.5)),
    ];
    expect(() => assertNativeDeepReadSegmentDensity({ ...base, raw })).not.toThrow();
  });

  it("长镜证据拆分点不足3秒转 advisory：只记 long_take_split_discontinuous，不再拒收重买", () => {
    const raw = makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60 });
    const shot = (startSec: number, endSec: number, transitionInZh = "硬切") => ({
      startSec,
      endSec,
      unitTypeZh: transitionInZh === NATIVE_DEEP_READ_LONG_TAKE_EVIDENCE_SPLIT_MARKER_ZH
        ? "拆分镜证据段"
        : "剪辑镜头",
      shotSizeZh: "中景",
      angleZh: "平视",
      compositionZh: "角色居中保持稳定构图",
      cameraMoveZh: "固定机位",
      blockingZh: "角色原地站立",
      bodyActionZh: "躯干维持前倾",
      limbPropActionZh: "双臂维持防御姿态",
      microExpressionZh: "下颌绷紧",
      gazeBreathZh: "视线固定，呼吸短促",
      relationshipReactionZh: "持续回应画外对手",
      lightingZh: "侧光",
      actionZh: `角色持续表演（${startSec}-${endSec}）`,
      transitionInZh,
      evidenceRole: "story",
    });
    raw.shots = [
      shot(0, 20),
      shot(20, 20.5, NATIVE_DEEP_READ_LONG_TAKE_EVIDENCE_SPLIT_MARKER_ZH),
      ...Array.from({ length: 8 }, (_, index) => {
        const startSec = 20.5 + index * (39.5 / 8);
        const endSec = index === 7 ? 60 : 20.5 + (index + 1) * (39.5 / 8);
        return shot(startSec, endSec);
      }),
    ];
    expect(() => assertNativeDeepReadSegmentDensity({ ...base, raw })).not.toThrow();
    const advisories = assertNativeDeepReadSegmentDensity({ ...base, raw }).advisories;
    expect(advisories.map((row) => row.code)).toContain("long_take_split_discontinuous");
    expect(advisories.find((row) => row.code === "long_take_split_discontinuous")!.detailZh)
      .toContain("长镜证据拆分点之间必须至少相隔 3 秒");
    expect(advisories.every((row) => row.segmentIndex === 0)).toBe(true);
  });

  it("classification 五键齐全且仅两个维度非空时放行", () => {
    const raw = makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60 });
    raw.classification = {
      emotionTagsZh: ["压迫渐强"],
      narrativeFeatureTagsZh: [],
      performanceTagsZh: ["克制爆发"],
      audiovisualTagsZh: [],
      audienceExperienceTagsZh: [],
    };
    expect(() => assertNativeDeepReadSegmentDensity({ ...base, raw })).not.toThrow();
  });

  it("新模型产出缺 evidenceRole 时关闭式拒收，禁止把招商广告静默当剧情", () => {
    const raw = makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60 });
    delete (raw.shots as Array<Record<string, unknown>>)[0]!.evidenceRole;
    expect(() => assertNativeDeepReadSegmentDensity({ ...base, raw }))
      .toThrow(/evidenceRole 缺失或无效/);
  });

  it("重点镜缺可选站位字段不拒收，也不在程序中补写", () => {
    const raw = makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60 });
    // 0906 用户撤销额外内容强迫；观察与动作仍由原稿提供。
    raw.keyMoments = [{ atSec: Number((raw.shots as Array<Record<string, unknown>>)[0]!.startSec), kindZh: "剧情", noteZh: "重点镜" }];
    delete (raw.shots as Array<Record<string, unknown>>)[0]!.blockingZh;
    expect(() => assertNativeDeepReadSegmentDensity({ ...base, raw }))
      .not.toThrow();
    expect((raw.shots as Array<Record<string, unknown>>)[0]!.blockingZh).toBeUndefined();
  });

  it("unitTypeZh 只能使用批准的 enum 值", () => {
    const raw = makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60 });
    raw.keyMoments = [{ atSec: Number((raw.shots as Array<Record<string, unknown>>)[0]!.startSec), kindZh: "剧情", noteZh: "重点镜" }];
    (raw.shots as Array<Record<string, unknown>>)[0]!.unitTypeZh = "长镜头";
    expect(() => assertNativeDeepReadSegmentDensity({ ...base, raw }))
      .toThrow("unitTypeZh");
  });

  it("招商镜头保留完整时间轴但不计剧情密度；音轨门禁仍按完整 60 秒计算", () => {
    const raw = makeSegmentPayload({
      segmentIndex: 0,
      startSec: 0,
      endSec: 60,
      shotCountOverride: 10,
      audioTrackOverride: 4,
    });
    const shots = raw.shots as Array<Record<string, unknown>>;
    shots.slice(0, 8).forEach((shot) => { shot.evidenceRole = "non_story_ad"; });
    expect(() => assertNativeDeepReadSegmentDensity({ ...base, raw })).not.toThrow();
  });

  it("整段都是招商广告转 advisory：no_story_shots 只提示，不拒收重买", () => {
    const raw = makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60 });
    (raw.shots as Array<Record<string, unknown>>)
      .forEach((shot) => { shot.evidenceRole = "non_story_ad"; });
    expect(() => assertNativeDeepReadSegmentDensity({ ...base, raw })).not.toThrow();
    const advisories = assertNativeDeepReadSegmentDensity({ ...base, raw }).advisories;
    expect(advisories.map((row) => row.code)).toContain("no_story_shots");
    expect(advisories.find((row) => row.code === "no_story_shots")!.detailZh)
      .toContain("没有可学习的剧情镜头");
  });

  it("classification 原始缺键拒收，不能由 parser 默认空数组掩盖", () => {
    const raw = makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60 });
    delete (raw.classification as Record<string, unknown>).audiovisualTagsZh;
    expect(() => assertNativeDeepReadSegmentDensity({ ...base, raw }))
      .toThrow("classification.audiovisualTagsZh 缺失或不是数组");
  });

  it("classification 只有一个有效维度转 advisory：五键齐全就放行，只记 classification_thin", () => {
    const raw = makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60 });
    raw.classification = {
      emotionTagsZh: ["压迫渐强"],
      narrativeFeatureTagsZh: [],
      performanceTagsZh: [],
      audiovisualTagsZh: [],
      audienceExperienceTagsZh: [],
    };
    expect(() => assertNativeDeepReadSegmentDensity({ ...base, raw })).not.toThrow();
    expect(advisoryCodesOf({ ...base, raw })).toContain("classification_thin");
  });

  /**
   * 0831 用户拍板：镜数离谱地板加回，但**仍然不拒收**——只出 advisory。
   * 360 秒段的地板是 ceil(360/10)=36 镜，16 镜低于地板故记 shot_density_low，
   * 但 assertNativeDeepReadSegmentDensity 照旧不抛错。
   * 0830「不要管下限」的实质（不因镜数少而拒收重买）保留；变的只是「少写要留痕」。
   */
  it("🔒 镜数少不拒收（0830 用户令保留），但记 shot_density_low advisory（0831 加回）", () => {
    const input = {
      ...base,
      startSec: 0,
      endSec: 360,
      raw: makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 360, shotCountOverride: 16 }),
    };
    expect(() => assertNativeDeepReadSegmentDensity(input)).not.toThrow();
    const codes = assertNativeDeepReadSegmentDensity(input).advisories.map((r) => r.code);
    expect(codes).toContain("shot_density_low");
    // 0831 接回平均镜长门禁：16 镜 / 360 秒＝平均 22.5 秒，远超离谱线 10 秒，
    // 与 shot_density_low 是两件事——镜数地板看「够不够多」，平均镜长看「是不是等分切的」。
    expect(codes).toContain("shot_avg_too_long");
  });

  it("audioResolution 留空转 advisory：只记 audio_chunk_shape，不再拒收", () => {
    const raw = makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60 });
    raw.audioResolution = [];
    expect(() => assertNativeDeepReadSegmentDensity({ ...base, raw })).toThrow("音频分析必须提供");
  });

  it("音轨段数低于地板线转 advisory：安静段落合法，只记 audio_track_thin", () => {
    const input = {
      ...base,
      startSec: 0,
      endSec: 360,
      raw: makeSegmentPayload({
        segmentIndex: 0,
        startSec: 0,
        endSec: 360,
        // 地板固定 2 段（0830 晚）：要触发 audio_track_thin 必须回 1 段
        audioTrackOverride: 1,
      }),
    };
    expect(() => assertNativeDeepReadSegmentDensity(input)).not.toThrow();
    const advisories = assertNativeDeepReadSegmentDensity(input).advisories;
    expect(advisories.map((row) => row.code)).toContain("audio_track_thin");
    expect(advisories.find((row) => row.code === "audio_track_thin")!.detailZh).toContain("音轨仅");
  });

  it("音轨原始结构省略 cues 转 advisory：记 audio_field_missing，证据照常入库", () => {
    const raw = makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60 });
    const analysis = (raw.audioResolution as Array<{ analysis: { audioTrack: Array<Record<string, unknown>> } }>)[0]!.analysis;
    delete analysis.audioTrack[0]!.cues;
    expect(() => assertNativeDeepReadSegmentDensity({ ...base, raw })).toThrow("缺 cues");
  });

  it("min(1) 必填字段 genAudioHintZh 缺失仍硬拒收：zod schema 解析失败＝数据不可用", () => {
    const raw = makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60 });
    const analysis = (raw.audioResolution as Array<{ analysis: Record<string, unknown> }>)[0]!.analysis;
    delete analysis.genAudioHintZh;
    expect(() => assertNativeDeepReadSegmentDensity({ ...base, raw }))
      .toThrow("结构不合原生逐镜 schema");
  });

  it("整集 GLM 合并路同样检查原始音轨字段存在性", () => {
    const raw = makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60 });
    const analysis = (raw.audioResolution as Array<{ analysis: { audioTrack: Array<Record<string, unknown>> } }>)[0]!.analysis;
    delete analysis.audioTrack[0]!.cues;
    expect(() => assertNativeDeepReadEpisodeEvidence({
      episodeIndex: 1,
      durationSec: 60,
      segments: [{ startSec: 0, endSec: 60 }],
      hasAudio: true,
      rawSegments: [raw],
    })).toThrow("第1条音轨字段不完整：缺 cues");
  });

  it("音轨汇总省略 mixNotesZh 转 advisory：记 audio_field_missing，不再拒收重买", () => {
    const raw = makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60 });
    const analysis = (raw.audioResolution as Array<{ analysis: Record<string, unknown> }>)[0]!.analysis;
    delete analysis.mixNotesZh;
    expect(() => assertNativeDeepReadSegmentDensity({ ...base, raw })).toThrow("缺 mixNotesZh");
  });

  it("素材无音轨却返回 audioResolution 转 advisory：只记 audio_unexpected", () => {
    const input = {
      ...base,
      hasAudio: false,
      raw: makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60 }),
    };
    expect(() => assertNativeDeepReadSegmentDensity(input)).not.toThrow();
    expect(advisoryCodesOf(input)).toContain("audio_unexpected");
  });

  it("镜头时间轴有空档转 advisory：detailZh 必须写清缺哪一段秒位", () => {
    const raw = makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60 });
    (raw.shots as Array<{ startSec: number }>).splice(1, 1);
    expect(() => assertNativeDeepReadSegmentDensity({ ...base, raw })).not.toThrow();
    const advisories = assertNativeDeepReadSegmentDensity({ ...base, raw }).advisories;
    expect(advisories.map((row) => row.code)).toContain("timeline_gap");
    expect(advisories.find((row) => row.code === "timeline_gap")!.detailZh).toMatch(/空档：.*秒/);
  });

  it("视觉描述文本含钟表式秒位转 advisory：只记 clock_text，不再拒收", () => {
    const raw = makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60 });
    (raw.shots as Array<{ cameraMoveZh?: string }>)[0]!.cameraMoveZh = "在01:23处推近";
    expect(() => assertNativeDeepReadSegmentDensity({ ...base, raw })).not.toThrow();
    const advisories = assertNativeDeepReadSegmentDensity({ ...base, raw }).advisories;
    expect(advisories.map((row) => row.code)).toContain("clock_text");
    expect(advisories.find((row) => row.code === "clock_text")!.detailZh).toContain("钟表式秒位");
  });

  it("🔒 下限删除后：120 秒段 18 镜通过，且不再产生任何密度类 advisory", () => {
    const thin = {
      ...base,
      startSec: 0,
      endSec: 120,
      raw: makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 120, shotCountOverride: 18 }),
    };
    expect(() => assertNativeDeepReadSegmentDensity(thin)).not.toThrow();
    const codes = assertNativeDeepReadSegmentDensity(thin).advisories.map((r) => r.code);
    expect(codes).not.toContain("shot_density_low");
    expect(codes).not.toContain("shot_avg_too_long");
  });

  it("🔒 下限删除后：300 秒段 28 镜通过（旧离谱地板 30 镜已不再拒收）", () => {
    expect(() => assertNativeDeepReadSegmentDensity({
      ...base,
      startSec: 0,
      endSec: 300,
      raw: makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 300, shotCountOverride: 28 }),
    })).not.toThrow();
  });

  it("🔒 保留的两条硬约束仍在：覆盖率与 30 秒上限（含 15% 容差）", () => {
    // 覆盖率：300 秒的片只回 3 秒 → 拒（这是 0830 实弹买到的洞）
    const blank = makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 300, shotCountOverride: 2 });
    (blank.shots as Array<Record<string, unknown>>).forEach((shot, i) => {
      shot.startSec = i * 1.5; shot.endSec = (i + 1) * 1.5;
    });
    expect(() => assertNativeDeepReadSegmentDensity({
      ...base, startSec: 0, endSec: 300, raw: blank,
    })).toThrow("低于 90% 即不合格");
  });

  it("描述文本秒位门禁不误伤动作时长与文本栏字段", () => {
    const raw = makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60 });
    (raw.shots as Array<{ cameraMoveZh?: string }>)[0]!.cameraMoveZh = "1.2秒内从中景推到特写";
    raw.moodArcZh = "压抑→第8秒转折→爆发";
    expect(() => assertNativeDeepReadSegmentDensity({ ...base, raw })).not.toThrow();
  });

  it("subtitles 是钟表文本唯一例外（画面证据逐字照抄）", () => {
    const raw = makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60 });
    (raw.subtitles as Array<{ atSec: number; textZh: string }>)[0]!.textZh = "倒计时 01:23";
    expect(() => assertNativeDeepReadSegmentDensity({ ...base, raw })).not.toThrow();
  });
});

describe("整集证据门禁（段卡合并后再跑一遍，GLM 之后同样要过）", () => {
  const segments = [
    { startSec: 0, endSec: 60 },
    { startSec: 60, endSec: 120 },
  ];
  const rawSegments = segments.map((segment, index) => makeSegmentPayload({
    segmentIndex: index,
    startSec: segment.startSec,
    endSec: segment.endSec,
  }));

  it("逐段卡与 GLM 单张合成卡两种形态都能过", () => {
    expect(() => assertNativeDeepReadEpisodeEvidence({
      episodeIndex: 1,
      durationSec: 120,
      segments,
      hasAudio: true,
      rawSegments,
    })).not.toThrow();
    const merged: Record<string, unknown> = {
      shots: rawSegments.flatMap((raw) => raw.shots as unknown[]),
      subtitles: rawSegments.flatMap((raw) => raw.subtitles as unknown[]),
      audioResolution: rawSegments.flatMap((raw) => raw.audioResolution as unknown[]),
    };
    expect(() => assertNativeDeepReadEpisodeEvidence({
      episodeIndex: 1,
      durationSec: 120,
      segments,
      hasAudio: true,
      rawSegments: [merged],
    })).not.toThrow();
  });

  it("音轨分段缺一段整集拒收", () => {
    const missing = [rawSegments[0]!, { ...rawSegments[1]!, audioResolution: [] }];
    expect(() => assertNativeDeepReadEpisodeEvidence({
      episodeIndex: 1,
      durationSec: 120,
      segments,
      hasAudio: true,
      rawSegments: missing,
    })).toThrow("音轨分段不完整");
  });

  it("整集原始音轨覆盖不足也拒收", () => {
    expect(() => assertNativeDeepReadEpisodeEvidence({
      episodeIndex: 1,
      durationSec: 180,
      segments: [{ startSec: 0, endSec: 180 }],
      hasAudio: true,
      rawSegments: [rawSegments[0]!],
    })).toThrow("覆盖率");
  });

});

describe("整集卡广告剔除（段卡→整集卡合并层，原始分段卡不动）", () => {
  it("确定性拼接整行剔除 non_story_ad、相邻区间合并记账，原始分段卡完整时间轴不动", () => {
    const raw = makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60, shotCountOverride: 12 });
    const shots = raw.shots as Array<Record<string, unknown>>;
    shots[2]!.evidenceRole = "non_story_ad"; // 10..15
    shots[3]!.evidenceRole = "non_story_ad"; // 15..20，相邻区间应合并成一条
    (raw.subtitles as Array<Record<string, unknown>>).push({ atSec: 12, textZh: "招商字幕" });
    const { rows, excludedAdRanges } = stripNonStoryAdShotsForEpisodeCard([raw]);
    expect(excludedAdRanges).toEqual([{ startSec: 10, endSec: 20 }]);
    const outShots = rows[0]!.shots as Array<Record<string, unknown>>;
    expect(outShots).toHaveLength(10);
    expect(outShots.some((shot) => shot.evidenceRole === "non_story_ad")).toBe(false);
    expect(rows[0]!.excludedAdRanges).toEqual([{ startSec: 10, endSec: 20 }]);
    expect((rows[0]!.subtitles as Array<{ textZh: string }>).map((s) => s.textZh))
      .not.toContain("招商字幕");
    // 原始分段卡（Gemini 产物 / raw 审计证据）一律不动
    expect(shots).toHaveLength(12);
    expect(shots[2]!.evidenceRole).toBe("non_story_ad");
    expect(raw.excludedAdRanges).toBeUndefined();
    expect((raw.subtitles as unknown[])).toHaveLength(2);
  });

  it("整集门禁认可广告账目，原始覆盖不足90%或非法广告区间拒收", () => {
    const raw = makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60, shotCountOverride: 12 });
    (raw.shots as Array<Record<string, unknown>>)[2]!.evidenceRole = "non_story_ad";
    (raw.shots as Array<Record<string, unknown>>)[3]!.evidenceRole = "non_story_ad";
    const gate = (rawSegments: Array<Record<string, unknown>>) => () =>
      assertNativeDeepReadEpisodeEvidence({
        episodeIndex: 1,
        durationSec: 60,
        segments: [{ startSec: 0, endSec: 60 }],
        hasAudio: true,
        rawSegments,
      });
    // 整集卡里残留 non_story_ad 镜头行：直接拒（广告只许以区间账目存在）
    expect(gate([raw])).toThrow("non_story_ad 镜头行");
    // 剔除后的整集卡：广告区间视为合法缺口，门禁放行
    const { rows } = stripNonStoryAdShotsForEpisodeCard([raw]);
    expect(gate(rows)).not.toThrow();
    // 同样的缺口没有区间账目：照旧按空档拒收（分段卡门禁行为不变的对照）
    const noLedger: Record<string, unknown> = { ...rows[0]! };
    delete noLedger.excludedAdRanges;
    // 0829 晚：空档与重叠已拆成两条明确报错（修法相反，报同一句会让修复轮乱猜）
    // 0830：无账目的缺口只记 advisory 不拒收（GLM 是整形层）；广告残留行仍硬拒
    expect(gate([noLedger])).toThrow(/低于 90%/);
    // end<=start 属非法区间账目，整集拒收
    const badLedger: Record<string, unknown> = {
      ...rows[0]!,
      excludedAdRanges: [{ startSec: 20, endSec: 10 }],
    };
    expect(gate([badLedger])).toThrow("excludedAdRanges 区间无效");
  });

  it("无广告时行原样返回，excludedAdRanges 字段缺省不出现", () => {
    const raw = makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60 });
    const { rows, excludedAdRanges } = stripNonStoryAdShotsForEpisodeCard([raw]);
    expect(rows[0]).toBe(raw);
    expect(excludedAdRanges).toEqual([]);
    expect(Object.prototype.hasOwnProperty.call(rows[0]!, "excludedAdRanges")).toBe(false);
  });
});

describe("attachAudioChunkSpans：整集卡携带 audioResolution 各 chunk 的真实段界", () => {
  const segments = [
    { startSec: 0, endSec: 360 }, // 360s 旧段，非 300s，防 chunkIndex*300 猜法
    { startSec: 360, endSec: 600 },
  ];

  it("确定性多行路径：每行按自己的 chunkIndex 拿 segments spec 的真实段界", () => {
    const rows = attachAudioChunkSpans([
      { audioResolution: [{ chunkIndex: 0, analysis: {} }], shots: [] },
      { audioResolution: [{ chunkIndex: 1, analysis: {} }], shots: [] },
    ], segments, 2);
    expect(rows[0]!.chunkSpans).toEqual([{ chunkIndex: 0, startSec: 0, endSec: 360 }]);
    expect(rows[1]!.chunkSpans).toEqual([{ chunkIndex: 1, startSec: 360, endSec: 600 }]);
  });

  it("GLM 合并单行卡路径：一行多 chunk 全部注入真实段界", () => {
    const rows = attachAudioChunkSpans([
      {
        audioResolution: [
          { chunkIndex: 0, analysis: {} },
          { chunkIndex: 1, analysis: {} },
        ],
        shots: [],
      },
    ], segments, 5);
    expect(rows[0]!.chunkSpans).toEqual([
      { chunkIndex: 0, startSec: 0, endSec: 360 },
      { chunkIndex: 1, startSec: 360, endSec: 600 },
    ]);
  });

  it("无音轨行原样返回不注入字段；chunkIndex 无对应段规格关闭式失败", () => {
    const silent = { audioResolution: [], shots: [] };
    const rows = attachAudioChunkSpans([silent], segments, 1);
    expect(rows[0]).toBe(silent);
    expect(Object.prototype.hasOwnProperty.call(rows[0]!, "chunkSpans")).toBe(false);

    expect(() => attachAudioChunkSpans([
      { audioResolution: [{ chunkIndex: 2, analysis: {} }], shots: [] },
    ], segments, 3)).toThrow("第3集 audioResolution chunkIndex=2 没有对应段规格");
    expect(() => attachAudioChunkSpans([
      { audioResolution: [{ analysis: {} }], shots: [] },
    ], segments, 3)).toThrow("没有对应段规格");
  });
});

describe("GLM 结构化整形提示词纪律", () => {
  it("只整形不创作、密度只增不减、字幕并集、禁秒位、单 JSON", () => {
    const prompt = buildNativeDeepReadGlmStructuringPrompt({
      episodeIndex: 3,
      durationSec: 120,
      segments: [{ startSec: 0, endSec: 60 }, { startSec: 60, endSec: 120 }],
      hasAudio: true,
      rawSegments: [makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60 })],
      rejectedReasonZh: "镜头轴存在空档",
    });
    expect(prompt.system).toContain("结构化整形师");
    expect(prompt.system).toContain("在输入内容范围内取舍与归并");
    expect(prompt.system).toContain("能在输入里找到出处");
    expect(prompt.system).toContain(NATIVE_DEEP_READ_LONG_TAKE_EVIDENCE_SPLIT_MARKER_ZH);
    expect(prompt.system).toContain(`短于 ${NATIVE_DEEP_READ_LONG_TAKE_EVIDENCE_SPLIT_MIN_SEC} 秒或相邻时长相同也各自保留`);
    expect(prompt.user).toContain(`短于 ${NATIVE_DEEP_READ_LONG_TAKE_EVIDENCE_SPLIT_MIN_SEC} 秒或相邻时长相同也各自保留`);
    expect(prompt.system).toContain(`${NATIVE_DEEP_READ_LONG_TAKE_EVIDENCE_SPLIT_MIN_SEC} 秒下限仅适用于同一长镜的拆分证据段`);
    // 🔒 0830 实弹后撤销「合并相邻」许可：GLM 把 426 镜压成 99 镜（平均镜长
    // 3.6s→15.4s，贴着 30 秒上限往上合），而知识库实测漫剧真实节奏是 2.8–4.3s/镜。
    // 覆盖秒数一秒不差、无重叠无编造——三项对账全绿也拦不住，因为合并相邻镜头
    // 本来就保覆盖。根因就是这句许可证，必须反过来写成禁令。
    expect(prompt.system).not.toContain("允许合理合并相邻证据");
    expect(prompt.system).toContain("秒位不重叠的两条镜头各自保留");
    expect(prompt.system).toContain("秒位不重叠的两条镜头各自保留");
    expect(prompt.system).toContain("能并的只有**秒位重叠的重复记录**");
    expect(prompt.system).toContain("单条记录跨度 ≤ 60 秒");
    expect(prompt.system).toContain("连续覆盖整段");
    expect(prompt.system).toContain("并集去重");
    expect(prompt.system).toContain("钟表式（01:23）留给数字字段");
    expect(prompt.system).toContain("只返回一个 JSON 对象");
    expect(prompt.user).toContain("【上一轮门禁被拒原因】镜头轴存在空档");
    expect(prompt.user).not.toContain("只有相邻 story 证据可以合理合并");
    expect(prompt.user).toContain("只有秒位重叠的重复记录可以合并");
    expect(prompt.user).toContain("镜头数大幅变少、平均镜长明显拉长即为错误产出");
    // 0830 用户拍板：一次合并的总跨度上限 59 秒；超 30 秒必须切两段、各不超 30 秒、间隔 1 秒
    expect(prompt.system).toContain("单次合并跨度 ≤ 60 秒");
    // 0830：措辞与代码真实语义对齐——SPLIT_MIN_SEC 判的是「每段各自 ≥1 秒」，
    // 不是「两段之间留 1 秒空隙」（后者会与「互不重叠、首尾相接」直接矛盾）。
    expect(prompt.system).toContain("每段 3–60 秒");
    expect(prompt.user).toContain("不得删除仍需保留的");
    expect(prompt.system).toContain("五个数组显式输出");
    // 0829 晚：删掉「至少两个维度」这个数量下限——数字目标只会逼模型编造凑数
    // （0826 实弹：安静段落被逼出不存在的声音事件）。改成有证据就写、没有写 []。
    expect(prompt.system).not.toContain("至少两个维度");
    expect(prompt.system).toContain("有证据就写");
    expect(prompt.system).toContain("evidenceRole=non_story_ad 整行剔除");
    expect(prompt.system).toContain("non_story_ad");
    expect(prompt.system).toContain("整行剔除");
    // 0830 晚：广告区间由读片侧 evidenceRole 确定性汇总，落库时代码直接写入，
    // **不再让 GLM 复述**——已知答案还去问它，答错了又拿整集撒气（v27 实锤 ¥21.76 全废）。
    expect(prompt.system).not.toContain("excludedAdRanges:[{startSec,endSec}]");
    expect(prompt.system).not.toContain("excludedAdRanges");
    expect(prompt.system).toContain("只从 story 提炼");
    expect(prompt.system).toContain("story 区间并集去重");
    expect(prompt.user).toContain("除 excludedAdRanges 外的全时间轴");
    expect(prompt.user).toContain("整行剔除并把 {startSec,endSec} 区间记入顶层 excludedAdRanges");
    expect(prompt.user).not.toContain("只有相邻 story 证据可以合理合并");
    expect(prompt.user).toContain("只有秒位重叠的重复记录可以合并");
    expect(prompt.user).toContain("镜头数大幅变少、平均镜长明显拉长即为错误产出");
  });

  it("0829 晚收口：标记不是废弃理由、同段多版本按秒位合并、去重是首要职责", () => {
    const prompt = buildNativeDeepReadGlmStructuringPrompt({
      episodeIndex: 3,
      durationSec: 120,
      segments: [{ startSec: 0, endSec: 60 }, { startSec: 60, endSec: 120 }],
      hasAudio: true,
      rawSegments: [
        makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60 }),
        { ...makeSegmentPayload({ segmentIndex: 1, startSec: 60, endSec: 120 }), truncated: true },
      ],
    });
    expect(prompt.system).toContain("truncated / advisories / gateMarked / gateMarkedZh");
    // 用户 0829 晚拍板：门禁是贴标签的，标记一律不是废弃理由
    expect(prompt.system).toContain("标注的都是真实产出");
    expect(prompt.system).toContain("gateMarked / gateMarkedZh");
    expect(prompt.system).toContain("已写出的照常采纳");
    // 同段多版本：通过版与被标记版一起喂，合格不等于更好
    expect(prompt.system).toContain("同段可能同时喂来通过版与被标记版");
    expect(prompt.system).toContain("通过的未必更好");
    // 0829 晚二次收口：矛盾消解成「记录去重，信息取并集」——去重删的是重复的记录，
    // 不丢弃保的是每一版独有的观察；同一物理镜头一条记录，但吸收所有版本的观察。
    expect(prompt.system).toContain("记录去重、信息取并集");
    expect(prompt.system).toContain("同一物理镜头只留一条，但吸收所有版本对它的观察");
    // 裁决顺序四条：骨架 / 更细优先 / 逐条比对 / 忠于原文
    expect(prompt.system).toContain("以未标记未截断那版作骨架");
    expect(prompt.system).toContain("切分粗细不同时以更细的为准");
    expect(prompt.system).toContain("秒位不重叠的全保留");
    expect(prompt.system).toContain("可润色文句、不必统一文风");
    expect(prompt.system).toContain("每条产出都要能在输入里找到出处");
    // 唯一裁判尺子：互不重叠首尾相接，重叠即错误产出
    expect(prompt.system).toContain("一组互不重叠、首尾相接");
    expect(prompt.system).toContain("互不重叠、首尾相接的区间");
    expect(prompt.system).toContain("同秒同类留一条取说明更具体的");
    expect(prompt.system).toContain("唯一合法手段是**调整切分**");
    // 五维分类不再设数量下限（数字目标只会逼出假标签）
    expect(prompt.system).toContain("有证据就写，无证据写 []");
    expect(prompt.user).toContain("被门禁标记（gateMarked）的版本都在其中，一份都不许丢");
    // truncated 标记本身随分段卡原样进入输入，不在装配前被剥掉
    expect(prompt.user).toContain(`"truncated":true`);
  });

  it("被门禁标记的版本与通过版一起进 GLM 输入，标记字段原样带上", () => {
    const passed = makeSegmentPayload({ segmentIndex: 1, startSec: 60, endSec: 120 });
    const marked = {
      ...makeSegmentPayload({ segmentIndex: 1, startSec: 60, endSec: 120, shotCountOverride: 3 }),
      gateMarked: true,
      gateMarkedZh: "第2段剧情镜头仅 22 个，低于离谱地板 30 镜",
      attemptNumber: 1,
    };
    const prompt = buildNativeDeepReadGlmStructuringPrompt({
      episodeIndex: 3,
      durationSec: 120,
      segments: [{ startSec: 0, endSec: 60 }, { startSec: 60, endSec: 120 }],
      hasAudio: true,
      rawSegments: [makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60 }), passed, marked],
    });
    // 三份卡（含同段两版本）全部进 user 正文，标记字段一个不落
    expect(prompt.user).toContain("3 份证据卡");
    expect(prompt.user).toContain(`"gateMarked":true`);
    expect(prompt.user).toContain("低于离谱地板 30 镜");
    expect(prompt.user).toContain(`"attemptNumber":1`);
  });

  it("坏 JSON 修复同样明确五键与两维契约", () => {
    const prompt = buildNativeDeepReadGlmSegmentRepairPrompt({
      episodeIndex: 3,
      segmentIndex: 0,
      startSec: 0,
      endSec: 60,
      hasAudio: true,
      badJsonText: "{bad-json",
    });
    expect(prompt.system).toContain("emotionTagsZh");
    // 0829 晚：删掉「至少两个维度」这个数量下限——数字目标只会逼模型编造凑数
    // （0826 实弹：安静段落被逼出不存在的声音事件）。改成有证据就写、没有写 []。
    expect(prompt.system).not.toContain("至少两个维度");
    expect(prompt.system).toContain("有证据就写");
    expect(prompt.system).toContain("evidenceRole 只能原样恢复");
    expect(prompt.system).toContain("原文缺失该字段则修复失败");
  });
});

/* ── 媒体准备 ── */

/** 0901 整片先落盘：runMedia 会先收到无 -ss 的整片抓取与对源文件的 ffprobe。 */
function isSourceLevelMediaCall(args: readonly unknown[]): boolean {
  // 切段调用带 -ss 且 -i 指向本地整片——不算源级；源级只有整片抓取与对整片的 ffprobe
  return !args.includes("-ss")
    && args.some((a) => String(a).includes("manhua-native-source"));
}

function makePreparedMediaProbe(duration = 10, hasAudio = true, start = 0) {
  return {
    format: { start_time: String(start), duration: String(duration) },
    streams: [
      { codec_type: "video", start_time: String(start), duration: String(duration),
        width: 1920, height: 1080, avg_frame_rate: "30/1" },
      ...(hasAudio ? [{ codec_type: "audio", start_time: String(start), duration: String(duration) }] : []),
    ],
  };
}

function makePreparationDeps(
  over: Partial<NativeDeepReadMediaPreparationDeps> = {},
): NativeDeepReadMediaPreparationDeps {
  return {
    sleepMs: async () => {},
    runMedia: vi.fn(async (cmd: string, args: readonly unknown[] = []) =>
      cmd === "ffprobe"
        ? JSON.stringify(makePreparedMediaProbe(isSourceLevelMediaCall(args) ? 100_000 : 10))
        : ""),
    statLocal: vi.fn(async () => ({ size: 200_000 })),
    readLocal: vi.fn(async () => Buffer.from("fixture")),
    unlinkLocal: vi.fn(async () => undefined),
    upload: vi.fn(async ({ objectName }: { objectName: string }) => ({
      bucket: "test-bucket",
      objectName,
      gcsUri: `gs://test-bucket/${objectName}`,
    })) as never,
    remove: vi.fn(async () => undefined),
    statfsTmp: vi.fn(async () => ({ freeBytes: 4 * 1024 * 1024 * 1024 })),
    ...over,
  };
}

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe("视频分片恢复接线", () => {
  function fixture() {
    const store = new Map<string, Buffer>();
    const cache: PreparedMediaCacheDeps = {
      bucket: () => "test-bucket",
      download: vi.fn(async ({ gcsUri }) => {
        const buffer = store.get(gcsUri.replace("gs://test-bucket/", ""));
        if (!buffer) throw new Error("gcs_stat_failed:404");
        return { buffer, bucket: "test-bucket", objectName: "index", generation: "1" };
      }),
      stat: vi.fn(async () => ({ bucket: "test-bucket", objectName: "video", generation: "7", byteLength: 200_000 })),
      upload: vi.fn(async ({ objectName, buffer }) => {
        store.set(objectName, buffer); return { bucket: "test-bucket", objectName, gcsUri: `gs://test-bucket/${objectName}` };
      }),
    };
    const deps = makePreparationDeps({ preparedMediaCache: cache });
    const episode = { episodeIndex: 1, preparedMediaSeriesKey: "series", cacheSourceDigest: "a".repeat(64),
      resolveNodes: vi.fn(async () => [{ url: "https://cdn.example/source.mp4" }]),
      segments: [{ startSec: 0, endSec: 10 }, { startSec: 10, endSec: 20 }], sourceDurationSec: 20 };
    return { store, cache, deps, episode };
  }
  it("第二次直接消费已上传分片，零下载零切片，并保留原段号", async () => {
    const { deps, episode, store } = fixture();
    const first = await prepareEpisodeVideos(episode, undefined, deps);
    expect(store.size).toBe(2); expect(first.every(row => row.reusable)).toBe(true);
    vi.mocked(deps.runMedia).mockClear(); vi.mocked(deps.upload).mockClear(); episode.resolveNodes.mockClear();
    const group = vi.fn();
    expect(await prepareEpisodeVideos(episode, undefined, deps, { onPreparedGroup: group })).toEqual(first);
    expect(deps.runMedia).not.toHaveBeenCalled(); expect(deps.upload).not.toHaveBeenCalled(); expect(episode.resolveNodes).not.toHaveBeenCalled();
    expect(group.mock.calls[0]![0].map((row: { segmentIndex: number }) => row.segmentIndex)).toEqual([0, 1]);
  });
  it("上传后调用方报错仍保存分片，下次只补缺片且重映射分组下标", async () => {
    const { deps, episode, store } = fixture();
    await expect(prepareEpisodeVideos(episode, undefined, deps, { preparedGroupSize: 1, uploadConcurrency: 1,
      onPreparedGroup: () => { throw new Error("snapshot failed"); } })).rejects.toThrow("snapshot failed");
    expect(store.size).toBe(1); expect(deps.remove).not.toHaveBeenCalled();
    vi.mocked(deps.upload).mockClear(); const groups: number[] = [];
    const result = await prepareEpisodeVideos(episode, undefined, deps, { onPreparedGroup: rows => { groups.push(...rows.map(row => row.segmentIndex)); } });
    expect(deps.upload).toHaveBeenCalledTimes(1); expect(result.map(row => row.startSec)).toEqual([0, 10]);
    expect(groups.sort()).toEqual([0, 1]);
  });
  it("索引读取故障先报错，不派备料或访问来源", async () => {
    const { cache, deps, episode } = fixture();
    vi.mocked(cache.download).mockRejectedValue(new Error("gcs_stat_failed:503"));
    await expect(prepareEpisodeVideos(episode, undefined, deps)).rejects.toThrow("503");
    expect(deps.runMedia).not.toHaveBeenCalled(); expect(episode.resolveNodes).not.toHaveBeenCalled();
  });
});

describe("精确切片与实际媒体验收", () => {
  it("精确 seek 重编码保留原分辨率、帧率与音轨，不使用会前滚的流复制", () => {
    const args = buildNativeDeepReadVideoSegmentArgs({
      node: { url: "https://cdn.example/video.mp4" },
      startSec: 301, durationSec: 360, outputPath: "/tmp/test-only.mp4",
    });
    expect(args.indexOf("-ss")).toBeLessThan(args.indexOf("-i"));
    expect(args).toContain("-accurate_seek");
    expect(args).toContain("libx264");
    expect(args).toContain("0:a?");
    expect(args[args.indexOf("-fps_mode") + 1]).toBe("passthrough");
    expect(args[args.indexOf("-t") + 1]).toBe("360");
    for (const forbidden of ["copy", "-avoid_negative_ts", "-r", "-s", "-vf", "-ar", "-ac", "-shortest"]) {
      expect(args).not.toContain(forbidden);
    }
  });

  it("只在真实尾片容许计划四舍五入的亚秒尾差，音画都验收", () => {
    expect(assertNativeDeepReadPreparedMedia(makePreparedMediaProbe(300), {
      durationSec: 300, isEpisodeTail: false,
    })).toEqual({ durationSec: 300, hasAudio: true });
    for (const duration of [99.6, 100.4]) {
      expect(assertNativeDeepReadPreparedMedia(makePreparedMediaProbe(duration, false), {
        durationSec: 100, isEpisodeTail: true,
      })).toEqual({ durationSec: duration, hasAudio: false });
      expect(() => assertNativeDeepReadPreparedMedia(makePreparedMediaProbe(duration), {
        durationSec: 100, isEpisodeTail: false,
      })).toThrow("实际时长");
    }
  });

  it("31.319 秒残片、秒级零点偏移与虚假的长容器都不能冒充 300 秒", () => {
    const expected = { durationSec: 300, isEpisodeTail: false };
    expect(() => assertNativeDeepReadPreparedMedia(makePreparedMediaProbe(31.319), expected))
      .toThrow("31.319 秒与计划 300 秒不符");
    expect(() => assertNativeDeepReadPreparedMedia(makePreparedMediaProbe(300, true, 1), expected))
      .toThrow("起点不是本段零位");
    const shortVideo = makePreparedMediaProbe(300);
    shortVideo.streams[0]!.duration = "31.319";
    expect(() => assertNativeDeepReadPreparedMedia(shortVideo, expected)).toThrow("视频流实际时长");
    const overflowAudio = makePreparedMediaProbe(300);
    overflowAudio.streams[1]!.start_time = "2";
    expect(() => assertNativeDeepReadPreparedMedia(overflowAudio, expected)).toThrow("超出实际视频");
  });

  it("真实音轨晚起、早停不等于视频截短，保留实际声音区间", () => {
    const probe = makePreparedMediaProbe(300);
    probe.streams[1]!.start_time = "5";
    probe.streams[1]!.duration = "200";
    expect(assertNativeDeepReadPreparedMedia(probe, { durationSec: 300, isEpisodeTail: false }))
      .toEqual({ durationSec: 300, hasAudio: true });
  });

  it("合法短片可低于旧 100KB 门槛，媒体完整性由实际音画验收决定", async () => {
    const deps = makePreparationDeps({ statLocal: vi.fn(async () => ({ size: 5_000 })) });
    const rows = await prepareEpisodeVideos({
      episodeIndex: 1, resolveNodes: async () => [{ url: "https://cdn.example/full.mp4" }],
      segments: [{ startSec: 0, endSec: 10 }], sourceDurationSec: 10,
    }, undefined, deps);
    expect(rows[0]?.bytes).toBe(5_000);
    expect(deps.upload).toHaveBeenCalledTimes(1);
  });

  it.each([{}, { streams: [] }, { format: {}, streams: [{ codec_type: "video" }] }])(
    "缺少真实媒体信息关闭式失败 %#", (probe) => {
      expect(() => assertNativeDeepReadPreparedMedia(probe, {
        durationSec: 300, isEpisodeTail: false,
      })).toThrow("视频分片验收失败");
    },
  );

  it("缓存补段的数组末项不等于整集尾片，只有 endSec 命中整集时长才读 EOF", async () => {
    for (const [startSec, endSec, expectEof] of [[10, 20, false], [20, 30, true]] as const) {
      const deps = makePreparationDeps();
      await prepareEpisodeVideos({
        episodeIndex: 1, resolveNodes: async () => [{ url: "https://cdn.example/full.mp4" }],
        segments: [{ startSec, endSec }], sourceDurationSec: 30,
      }, undefined, deps);
      const args = vi.mocked(deps.runMedia).mock.calls
        .find((call) => call[0] === "ffmpeg" && (call[1] as string[]).includes("-ss"))![1] as string[];
      expect(args.includes("-t")).toBe(!expectEof);
    }
  });

  it("文件足够大但时长残缺仍三次刷新重切，未验收前零上传", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const deps = makePreparationDeps({
      statLocal: vi.fn(async () => ({ size: 3_400_000 })),
      runMedia: vi.fn(async (cmd, args: readonly unknown[] = []) => cmd === "ffprobe"
        ? JSON.stringify(makePreparedMediaProbe(isSourceLevelMediaCall(args) ? 1691 : 31.319))
        : ""),
    });
    const resolveNodes = vi.fn(async () => [{ url: "https://cdn.example/full.mp4" }]);
    await expect(prepareEpisodeVideos({
      episodeIndex: 1, resolveNodes, segments: [{ startSec: 1200, endSec: 1500 }], sourceDurationSec: 1691,
    }, undefined, deps)).rejects.toThrow("实际时长 31.319 秒与计划 300 秒不符");
    // 整片只解析一次节点；段级重切在本地进行，不再刷新节点
    expect(resolveNodes).toHaveBeenCalledTimes(1);
    expect(deps.upload).not.toHaveBeenCalled();
    // 3 次段级清理 + finally 清整片 + 拉取进度文件
    expect(deps.unlinkLocal).toHaveBeenCalledTimes(5);
    warn.mockRestore();
  });

  it("ffprobe 故障不得默认为无音轨，也不能上传后才发现问题", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const deps = makePreparationDeps({ runMedia: vi.fn(async (cmd) => {
      if (cmd === "ffprobe") throw new Error("probe failed");
      return "";
    }) });
    await expect(prepareEpisodeVideos({
      episodeIndex: 1, resolveNodes: async () => [{ url: "https://cdn.example/full.mp4" }],
      segments: [{ startSec: 0, endSec: 10 }], sourceDurationSec: 10,
    }, undefined, deps)).rejects.toThrow("probe failed");
    expect(deps.upload).not.toHaveBeenCalled();
    // 源探针即抛 → 整片三连拉失败，各自清一次源文件；未进切段层，finally 无段可清
    // 每发拉取失败各清一次源文件与进度文件（3×2），未进切段层
    expect(deps.unlinkLocal).toHaveBeenCalledTimes(6);
    warn.mockRestore();
  });

  it("各片音轨存在性冲突时停在上传前，不用首片覆盖其他片的事实", async () => {
    let probes = 0;
    const deps = makePreparationDeps({ runMedia: vi.fn(async (cmd, args: readonly unknown[] = []) => {
      if (cmd !== "ffprobe") return "";
      if (isSourceLevelMediaCall(args)) return JSON.stringify(makePreparedMediaProbe(20));
      return JSON.stringify(makePreparedMediaProbe(10, ++probes === 1));
    }) });
    await expect(prepareEpisodeVideos({
      episodeIndex: 1, resolveNodes: async () => [{ url: "https://cdn.example/full.mp4" }],
      segments: [{ startSec: 0, endSec: 10 }, { startSec: 10, endSec: 20 }], sourceDurationSec: 20,
    }, undefined, deps)).rejects.toThrow("音轨存在性不一致");
    expect(deps.upload).not.toHaveBeenCalled();
  });
});

describe("模型请求前的媒体准备边界", () => {
  it("/tmp 低于 500MB 时关闭式停止，不切段也不上传", async () => {
    const deps = makePreparationDeps({
      statfsTmp: vi.fn(async () => ({ freeBytes: 100 * 1024 * 1024 })),
    });
    await expect(prepareEpisodeVideos({
      episodeIndex: 1,
      resolveNodes: async () => [{ url: "https://cdn.example/full.mp4" }],
      segments: [{ startSec: 0, endSec: 10 }],
      sourceDurationSec: 10,
    }, undefined, deps)).rejects.toThrow("已停止切段");
    expect(deps.runMedia).not.toHaveBeenCalled();
    expect(deps.upload).not.toHaveBeenCalled();
    expect(NATIVE_DEEP_READ_MIN_TMP_FREE_BYTES).toBe(500 * 1024 * 1024);
  });

  it("整片抓取失败会刷新媒体节点后重拉；段切在本地，上传后立即删段文件，产出 gs:// 不签 URL", async () => {
    const resolveNodes = vi.fn()
      .mockResolvedValueOnce([{ url: "https://cdn.example/expired.mp4" }])
      .mockResolvedValueOnce([{ url: "https://cdn.example/fresh.mp4" }]);
    const runMedia = vi.fn()
      .mockRejectedValueOnce(new Error("cdn expired"))
      .mockResolvedValueOnce("")
      .mockResolvedValueOnce(JSON.stringify(makePreparedMediaProbe(20)))
      .mockResolvedValueOnce("")
      .mockResolvedValueOnce(JSON.stringify(makePreparedMediaProbe()));
    const unlinkLocal = vi.fn(async () => undefined);
    const deps = makePreparationDeps({ runMedia, unlinkLocal });

    const prepared = await prepareEpisodeVideos({
      episodeIndex: 2,
      resolveNodes,
      segments: [{ startSec: 0, endSec: 10 }],
      sourceDurationSec: 20,
    }, undefined, deps);

    expect(resolveNodes).toHaveBeenCalledTimes(2);
    expect(runMedia.mock.calls[0]?.[1]).toContain("https://cdn.example/expired.mp4");
    expect(runMedia.mock.calls[1]?.[1]).toContain("https://cdn.example/fresh.mp4");
    expect(deps.upload).toHaveBeenCalledTimes(1);
    // 失败清理 1 次 + 上传后立即删 1 次 + finally 兜底 1 次
    expect(unlinkLocal.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(prepared).toMatchObject([{
      gsUri: expect.stringMatching(/^gs:\/\/test-bucket\//),
      startSec: 0,
      endSec: 10,
      hasAudio: true,
      temporaryGcs: { bucket: "test-bucket" },
    }]);
  });

  it("节点解析失败和空节点都计入同一段的三次刷新重试", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const resolveNodes = vi.fn()
      .mockRejectedValueOnce(new Error("resolver timeout"))
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ url: "https://cdn.example/fresh.mp4" }]);
    const deps = makePreparationDeps();

    const prepared = await prepareEpisodeVideos({
      episodeIndex: 3,
      resolveNodes,
      segments: [{ startSec: 0, endSec: 10 }],
      sourceDurationSec: 10,
    }, undefined, deps);

    expect(resolveNodes).toHaveBeenCalledTimes(3);
    const ffmpegCalls = vi.mocked(deps.runMedia).mock.calls.filter((call) => call[0] === "ffmpeg");
    expect(ffmpegCalls).toHaveLength(2);
    expect(ffmpegCalls[0]?.[1]).toContain("https://cdn.example/fresh.mp4");
    expect(ffmpegCalls[1]?.[1]).toContain("-ss");
    expect(deps.upload).toHaveBeenCalledTimes(1);
    expect(prepared).toHaveLength(1);
    warn.mockRestore();
  });

  it("默认并发上限 4：5 段先发 4 路，完成乱序仍逐片验收并按原分段顺序落位", async () => {
    const cutGates = new Map<number, ReturnType<typeof deferred>>();
    let activeCuts = 0;
    let maxActiveCuts = 0;
    let ffprobeCalls = 0;
    const runMedia = vi.fn(async (cmd: string, args: string[]) => {
      if (isSourceLevelMediaCall(args)) {
        return cmd === "ffprobe" ? JSON.stringify(makePreparedMediaProbe(100_000)) : "";
      }
      if (cmd === "ffprobe") {
        ffprobeCalls += 1;
        return JSON.stringify(makePreparedMediaProbe());
      }
      const startSec = Number(args[args.indexOf("-ss") + 1]);
      const gate = deferred();
      cutGates.set(startSec, gate);
      activeCuts += 1;
      maxActiveCuts = Math.max(maxActiveCuts, activeCuts);
      try {
        await gate.promise;
        return "";
      } finally {
        activeCuts -= 1;
      }
    });
    const deps = makePreparationDeps({ runMedia });
    const task = prepareEpisodeVideos({
      episodeIndex: 4,
      resolveNodes: async () => [{ url: "https://cdn.example/full.mp4" }],
      segments: Array.from({ length: 5 }, (_, index) => ({
        startSec: index * 10,
        endSec: (index + 1) * 10,
      })),
      sourceDurationSec: 50,
    }, undefined, deps);

    // 0901 降档：默认上限 4（真人剧小站 CDN 被 10 路并发连环 reset 的实锤）。
    // 5 段先发 4 路，放行一段后第 5 段跟上；仍是并发不是串行。
    await vi.waitFor(() => expect(cutGates.size).toBe(4));
    expect(maxActiveCuts).toBe(4);
    cutGates.get(0)!.resolve();
    await vi.waitFor(() => expect(cutGates.size).toBe(5));
    expect(Array.from(cutGates.keys()).sort((a, b) => a - b)).toEqual([0, 10, 20, 30, 40]);
    // 乱序完成：真正的不变量是「按分段下标落位」，不是「按完成顺序落位」。
    for (const startSec of [40, 10, 30, 20]) cutGates.get(startSec)!.resolve();

    const prepared = await task;
    expect(prepared.map((row) => row.startSec)).toEqual([0, 10, 20, 30, 40]);
    expect(ffprobeCalls).toBe(5);
    expect(deps.upload).toHaveBeenCalledTimes(5);
    // 上传已改并发，调用先后不再等于分段顺序；可断言的是「一段一次、对象名一一对应」。
    expect(vi.mocked(deps.upload).mock.calls.map((call) => call[0].objectName).sort()).toEqual(
      prepared.map((row) => row.temporaryGcs.objectName).sort(),
    );
  });

  it("🔓 切段并发上限可由入参覆盖（上限归用户定，不写死）", async () => {
    const cutGates = new Map<number, ReturnType<typeof deferred>>();
    let activeCuts = 0;
    let maxActiveCuts = 0;
    const runMedia = vi.fn(async (cmd: string, args: string[]) => {
      if (isSourceLevelMediaCall(args)) {
        return cmd === "ffprobe" ? JSON.stringify(makePreparedMediaProbe(100_000)) : "";
      }
      if (cmd === "ffprobe") return JSON.stringify(makePreparedMediaProbe());
      const startSec = Number(args[args.indexOf("-ss") + 1]);
      const gate = deferred();
      cutGates.set(startSec, gate);
      activeCuts += 1;
      maxActiveCuts = Math.max(maxActiveCuts, activeCuts);
      try {
        await gate.promise;
        return "";
      } finally {
        activeCuts -= 1;
      }
    });
    const deps = makePreparationDeps({ runMedia });
    const task = prepareEpisodeVideos({
      episodeIndex: 9,
      resolveNodes: async () => [{ url: "https://cdn.example/full.mp4" }],
      segments: Array.from({ length: 5 }, (_, index) => ({
        startSec: index * 10,
        endSec: (index + 1) * 10,
      })),
      sourceDurationSec: 50,
    }, undefined, deps, { cutConcurrency: 2 });

    await vi.waitFor(() => expect(cutGates.size).toBe(2));
    expect(maxActiveCuts).toBe(2);
    for (const startSec of [0, 10]) cutGates.get(startSec)!.resolve();
    await vi.waitFor(() => expect(cutGates.size).toBe(4));
    for (const startSec of [20, 30]) cutGates.get(startSec)!.resolve();
    await vi.waitFor(() => expect(cutGates.has(40)).toBe(true));
    cutGates.get(40)!.resolve();

    const prepared = await task;
    expect(prepared.map((row) => row.startSec)).toEqual([0, 10, 20, 30, 40]);
    expect(maxActiveCuts).toBe(2);
  });

  it("首个 worker 失败后停止领取新段，并等待已经在途的切片结束再失败清理", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const inFlightGates = new Map<number, ReturnType<typeof deferred>>();
    const started: number[] = [];
    const runMedia = vi.fn(async (cmd: string, args: string[]) => {
      if (isSourceLevelMediaCall(args)) {
        return cmd === "ffprobe" ? JSON.stringify(makePreparedMediaProbe(100_000)) : "";
      }
      if (cmd === "ffprobe") return JSON.stringify(makePreparedMediaProbe());
      const startSec = Number(args[args.indexOf("-ss") + 1]);
      started.push(startSec);
      if (startSec === 0) throw new Error("first segment failed");
      const gate = deferred();
      inFlightGates.set(startSec, gate);
      await gate.promise;
      return "";
    });
    const deps = makePreparationDeps({ runMedia });
    const task = prepareEpisodeVideos({
      episodeIndex: 5,
      resolveNodes: async () => [{ url: "https://cdn.example/full.mp4" }],
      segments: Array.from({ length: 6 }, (_, index) => ({
        startSec: index * 10,
        endSec: (index + 1) * 10,
      })),
      sourceDurationSec: 60,
      // 显式给上限，场景才立得住：默认 10 会让 6 段一次全发，观察不到「停止领取新段」。
      // 取 4＝原场景（1 路撞失败 + 3 路在途），与下方 inFlightGates 断言对齐。
    }, undefined, deps, { cutConcurrency: 4 });
    const outcome = task.then(
      () => ({ status: "resolved" as const }),
      (error: unknown) => ({ status: "rejected" as const, error }),
    );

    await vi.waitFor(() => {
      expect(started.filter((startSec) => startSec === 0)).toHaveLength(3);
      expect(inFlightGates.size).toBe(3);
    });
    expect(started).not.toContain(40);
    expect(started).not.toContain(50);
    expect(deps.upload).not.toHaveBeenCalled();

    for (const gate of Array.from(inFlightGates.values())) gate.resolve();
    const result = await outcome;
    expect(result.status).toBe("rejected");
    if (result.status === "rejected") {
      expect(result.error).toEqual(expect.objectContaining({ message: "first segment failed" }));
    }
    expect(started).not.toContain(40);
    expect(started).not.toContain(50);
    expect(deps.upload).not.toHaveBeenCalled();
    expect(deps.unlinkLocal).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("完整性门禁按实有槽位计数，不能用会跳过数组空洞的 some", () => {
    const src = readFileSync(
      new URL("./manhuaNativeDeepReadRunner.ts", import.meta.url),
      "utf8",
    );
    expect(src).toContain("cutRows.filter(Boolean).length !== segments.length");
    expect(src).not.toContain("cutRows.some((row) => !row)");
  });

  it("切片本地验收确实无音轨时 hasAudio=false", async () => {
    const deps = makePreparationDeps({
      runMedia: vi.fn(async (cmd: string) =>
        cmd === "ffprobe" ? JSON.stringify(makePreparedMediaProbe(10, false)) : ""),
    });
    const prepared = await prepareEpisodeVideos({
      episodeIndex: 1,
      resolveNodes: async () => [{ url: "https://cdn.example/full.mp4" }],
      segments: [{ startSec: 0, endSec: 10 }],
      sourceDurationSec: 10,
    }, undefined, deps);
    expect(prepared[0]?.hasAudio).toBe(false);
  });
});

describe("精确切片后逐片上传 GCS", () => {
  const MB = 1024 * 1024;

  it("多片总体积超过旧预算仍逐片上传，精确切片不按体积降清晰度", async () => {
    const runMedia = vi.fn(async (cmd: string, args: string[]) => {
      if (isSourceLevelMediaCall(args)) {
        return cmd === "ffprobe" ? JSON.stringify(makePreparedMediaProbe(100_000)) : "";
      }
      return cmd === "ffprobe" ? JSON.stringify(makePreparedMediaProbe(300)) : "";
    });
    const statLocal = vi.fn()
      .mockResolvedValueOnce({ size: 500 * MB })
      .mockResolvedValueOnce({ size: 60 * MB })
      .mockResolvedValueOnce({ size: 60 * MB });
    const deps = makePreparationDeps({ runMedia, statLocal });
    const prepared = await prepareEpisodeVideos({
      episodeIndex: 2,
      resolveNodes: async () => [{ url: "https://cdn.example/full.mp4" }],
      segments: [{ startSec: 0, endSec: 300 }, { startSec: 300, endSec: 600 }],
      sourceDurationSec: 601,
    }, undefined, deps);
    const ffmpegCalls = runMedia.mock.calls.filter(
      (call) => call[0] === "ffmpeg" && (call[1] as string[]).includes("-ss"),
    );
    expect(ffmpegCalls).toHaveLength(2);
    expect(ffmpegCalls.every((call) => call[1].includes("libx264"))).toBe(true);
    expect(ffmpegCalls.flatMap((call) => call[1])).not.toContain("-vf");
    expect(ffmpegCalls.flatMap((call) => call[1])).not.toContain("-r");
    expect(deps.upload).toHaveBeenCalledTimes(2);
    expect(prepared.map((row) => row.bytes)).toEqual([60 * MB, 60 * MB]);
  });
});

/* ── 主链：逐段调用 + Vertex 同通道重试 + GLM 整集整形 ── */

function geminiResponse(payload: unknown, over: {
  finishReason?: string;
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  audioTokenCount?: number;
} = {}) {
  // 测试模型按新请求生成分支标记；显式提供的错误值原样保留以检验拒收。
  const raw = payload as Record<string, any>;
  if (raw && Array.isArray(raw.shots)) {
    for (const shot of raw.shots) {
      if (shot && typeof shot === "object" && shot.detailLevel === undefined) {
        shot.detailLevel = shot.evidenceRole === "non_story_ad" ? "ad"
          : (Array.isArray(raw.keyMoments) ? raw.keyMoments : []).some((point: any) =>
            Number(point.atSec) + 6 >= Number(shot.startSec) && Number(point.atSec) - 6 <= Number(shot.endSec)) ? "key" : "brief";
      }
    }
  }
  return {
    status: 200,
    text: JSON.stringify({
      candidates: [{
        finishReason: over.finishReason ?? "STOP",
        content: { parts: [{ text: JSON.stringify(payload) }] },
      }],
      usageMetadata: {
        promptTokenCount: over.promptTokenCount ?? 100_000,
        candidatesTokenCount: over.candidatesTokenCount ?? 2_000,
        thoughtsTokenCount: 500,
        promptTokensDetails: [
          { modality: "VIDEO", tokenCount: 90_000 },
          { modality: "AUDIO", tokenCount: over.audioTokenCount ?? 8_000 },
        ],
      },
    }),
    requestId: "req-gemini-1",
  };
}

// 写入结果的最小真值形状：runner 此后只认返回的 canonical entry。
function writeResultOf(entry: NativeDeepReadSegmentCacheEntry) {
  return {
    entry,
    cacheObjectName: `manhua-template-learn/segment-cache/test_seg${entry.segmentIndex}.json`,
    evidenceObjectName: `manhua-template-learn/segment-evidence/test/seg${entry.segmentIndex}.json`,
    outcome: "created" as const,
  };
}

/**
 * 0829 起每集装配必走 GLM 整形，所以默认桩不能再是空 vi.fn()。
 * 桩行为＝忠实整形：从 user 提示词里取回真实分段卡，按秒位顺序拼成单张整集卡，
 * 剔除 non_story_ad 行并记 excludedAdRanges；用量全记 0，避免扰动既有计费断言。
 */
function readRawSegmentsFromGlmPrompt(user: string): Array<Record<string, unknown>> {
  const marker = "分段卡 JSON：";
  const at = user.lastIndexOf(marker);
  if (at < 0) throw new Error("GLM 整形提示词里找不到分段卡 JSON");
  return JSON.parse(user.slice(at + marker.length)) as Array<Record<string, unknown>>;
}

/** 1015 起18片内均分双路：多批时把各批整形输入按片序拼回，校验整集不丢片。 */
function readAllRawSegmentsFromGlmCalls(calls: ReadonlyArray<ReadonlyArray<unknown>>): Array<Record<string, unknown>> {
  return calls.flatMap(([prompt]) => readRawSegmentsFromGlmPrompt((prompt as { user: string }).user))
    .sort((a, b) => Number((a.shots as Array<{ startSec: number }>)[0]!.startSec) - Number((b.shots as Array<{ startSec: number }>)[0]!.startSec));
}
/** 每次GLM调用的首片起点；用于证明每批只首发一次、没有重发。 */
function glmCallFirstStarts(calls: ReadonlyArray<ReadonlyArray<unknown>>): number[] {
  return calls.map(([prompt]) => Number((readRawSegmentsFromGlmPrompt((prompt as { user: string }).user)[0]!.shots as Array<{ startSec: number }>)[0]!.startSec))
    .sort((a, b) => a - b);
}

const validGeneratedAnalysisFixture = { templateTitleZh: "测试剧情推进·情绪递进型", classificationProseZh: { emotionZh: "压迫渐强", narrativeZh: "信息递进", performanceZh: "克制爆发", audiovisualZh: "冷暖对撞", audienceZh: "持续紧张" } };

function makeGlmStructuringStub() {
  return vi.fn(async (prompt: { system: string; user: string }) => {
    // 正式输入每段只有选中的一份原稿，失败标记不能导致整形丢掉来源。
    const rows = readRawSegmentsFromGlmPrompt(prompt.user)
      .map(unwrapNativeDeepReadStructuredAnswerEnvelope);
    const pick = <T>(key: string) => rows.flatMap((row) => (row[key] as T[]) || []);
    const joinText = (key: string) =>
      rows.map((row) => String(row[key] || "").trim()).filter(Boolean).join("；");
    const allShots = pick<Record<string, unknown>>("shots");
    const adShots = allShots.filter((shot) => shot.evidenceRole === "non_story_ad");
    const merged: Record<string, unknown> = {
      templateTitleZh: "测试剧情推进·情绪递进型",
      classificationProseZh: { emotionZh: "压迫渐强", narrativeZh: "信息递进", performanceZh: "克制爆发", audiovisualZh: "冷暖对撞", audienceZh: "持续紧张" },
      shots: allShots.filter((shot) => shot.evidenceRole !== "non_story_ad"),
      keyMoments: pick("keyMoments"),
      subtitles: pick("subtitles"),
      audioResolution: pick("audioResolution"),
      beatStructureZh: joinText("beatStructureZh"),
      moodArcZh: joinText("moodArcZh"),
      classification: rows[0]?.classification,
      reusableZh: joinText("reusableZh"),
      genPromptHintZh: joinText("genPromptHintZh"),
    };
    if (adShots.length > 0) {
      merged.excludedAdRanges = adShots.map((shot) => ({
        startSec: shot.startSec, endSec: shot.endSec,
      }));
    }
    return {
      raw: merged,
      // 0829 改线后回执记的是**实际交卷**的网关与模型，不再由调用方拿常量硬写。
      gateway: "openrouter" as const,
      model: "z-ai/glm-5.3",
      inputTokens: 0,
      outputTokens: 0,
      reasoningTokens: 0,
      costUsd: 0,
      finishReason: "stop",
    };
  });
}

/** 走正式请求恢复、request/raw/parsed证据链，仅替换存储和最外层网关。 */
function realStructuringHarness(hooks: {
  recovery?: (first: number) => Promise<void>;
  request?: (first: number) => Promise<void>;
  invoke?: (first: number) => Promise<void>;
} = {}) {
  const calls: Array<{ first: number; at: number; route: string }> = [];
  const saved: string[] = [];
  const objects=new Map<string,Buffer>();
  const invoke = vi.fn(async (prompt: {system:string;user:string}, signal?:AbortSignal, context?:any) => {
    const rows=readRawSegmentsFromGlmPrompt(prompt.user);
    const first=Number((rows[0]!.shots as any[])[0]!.startSec);
    return invokeNativeDeepReadGlmStructuring(prompt,signal,context,{
      evidence:{getBucket:()=>"mv-studio-pro-vertex-video-temp",
        download:async input=>{await hooks.recovery?.(first);const name=input.gcsUri.replace(/^gs:\/\/[^/]+\//,"");const buffer=objects.get(name);if(buffer)return {buffer,generation:"1",bucket:"mv-studio-pro-vertex-video-temp",objectName:name};throw new Error("gcs_download_failed:404");},
        upload:async input=>{if(input.objectName.endsWith("request.json"))await hooks.request?.(first);saved.push(input.objectName);objects.set(input.objectName,Buffer.from(input.buffer));return {created:true,generation:"1"};}},
      invoke:async params=>{
        calls.push({first,at:Date.now(),route:String(params.preferredGlmGateway)});
        await hooks.invoke?.(first);
        const result=await makeGlmStructuringStub()(prompt),content=JSON.stringify(result.raw);
        const gateway=params.preferredGlmGateway!;
        await params.onRawResponse!({gateway,model:"test-glm",httpStatus:200,contentType:"application/json",bodyText:JSON.stringify({content}),bodyComplete:true,receivedBytes:Buffer.byteLength(content)});
        params.validateContent!(content);
        return {gateway,model:"test-glm",gatewayTrace:[],usage:{prompt_tokens:10,completion_tokens:10,cost:0.01},choices:[{finish_reason:"stop"}]} as never;
      },
    });
  });
  return {invoke,calls,saved};
}

function makeRunnerDeps(over: Partial<NativeDeepReadBatchRunnerDeps> = {}): NativeDeepReadBatchRunnerDeps {
  const selectAttemptWithQwen = vi.fn(async (input: {
    candidates: Array<{ attemptNumber: 1 | 2 | 3; passedGate: boolean }>;
  }) => {
    const selectedAttemptNumber = input.candidates.find((row) => row.passedGate)?.attemptNumber || 1;
    return {
      selectedAttemptNumber,
      reasonZh: "测试裁判选出的完整数据",
      gateway: "plan_sg_qwen",
      model: "qwen3.8-max",
      inputTokens: 10,
      outputTokens: 2,
      reasoningTokens: 0,
      costUsd: 0.001,
      evidence: {
        callId: "native-segment-selection-test",
        requestObjectName: "manhua-template-learn/segment-selection-evidence/test/request.json",
        rawObjectNames: ["manhua-template-learn/segment-selection-evidence/test/raw-1.json"],
        parsedObjectName: "manhua-template-learn/segment-selection-evidence/test/parsed.json",
      },
    };
  });
  return {
    prepareVideos: vi.fn(async (episode: { segments: readonly { startSec: number; endSec: number }[] }) =>
      episode.segments.map((segment, index) => ({
        gsUri: `gs://test-bucket/seg-${index}.mp4`,
        startSec: segment.startSec,
        endSec: segment.endSec,
        temporaryGcs: { bucket: "test-bucket", objectName: `seg-${index}.mp4` },
        bytes: 10 * 1024 * 1024,
        hasAudio: true,
      }))) as never,
    remove: vi.fn(async () => undefined),
    postVertex: vi.fn() as never,
    postEvolink: vi.fn() as never,
    signReadUrl: vi.fn(() => "https://storage.googleapis.com/signed.mp4"),
    invokeGlmStructuring: makeGlmStructuringStub() as never,
    readSegmentCache: vi.fn(async () => null) as never,
    writeSegmentCache: vi.fn(async (entry: NativeDeepReadSegmentCacheEntry) => writeResultOf(entry)) as never,
    readRawAttemptEvidence: vi.fn(async () => null) as never,
    writeRawAttemptEvidence: vi.fn(async (input: { segmentIndex: number; attemptNumber: number; responseText: string; repeatableDiagnostic?: boolean; batchRequestId: string }) => ({
      objectName: `manhua-template-learn/segment-evidence-raw/test/${input.repeatableDiagnostic ? `${input.batchRequestId}/` : ""}seg${input.segmentIndex}-attempt${input.attemptNumber}.json`,
      bytes: Buffer.byteLength(input.responseText),
      sha256: "a".repeat(64),
    })) as never,
    writeParsedAttemptEvidence: vi.fn(async (input: NativeDeepReadParsedAttemptEvidenceInput) => ({
      objectName: `manhua-template-learn/segment-evidence-parsed-attempt/test/${input.callId}.json`,
      bytes: Buffer.byteLength(JSON.stringify(input.parsed)),
      sha256: "b".repeat(64),
    })) as never,
    writeStructuredCard: vi.fn(async () => "manhua-template-learn/structured-card/" + "e".repeat(64) + ".json"),
    readStructuredBatchCache: vi.fn(async () => null) as never,
    writeStructuredBatchCache: vi.fn(async (entry) => entry) as never,
    waitForRetry: vi.fn(async () => undefined),
    ...over,
    selectAttemptWithQwen: (over.selectAttemptWithQwen || selectAttemptWithQwen) as never,
  };
}

function makeSuccessfulEpisodePostVertex(
  segments: readonly { startSec: number; endSec: number }[],
) {
  return vi.fn(async (body: unknown) => {
    const fileUri = (body as {
      contents: Array<{ parts: Array<{ fileData?: { fileUri: string } }> }>;
    }).contents[0]!.parts[0]!.fileData!.fileUri;
    const segmentIndex = Number(/seg-(\d+)/.exec(fileUri)?.[1]);
    const segment = segments[segmentIndex]!;
    return geminiResponse(makeSegmentPayload({
      segmentIndex,
      startSec: segment.startSec,
      endSec: segment.endSec,
    }));
  });
}

const twoSegmentEpisode = {
  episodeIndex: 1,
  resolveNodes: async () => [{ url: "https://cdn.example/full.mp4" }],
  segments: [
    { startSec: 0, endSec: 60 },
    { startSec: 60, endSec: 120 },
  ],
  sourceDurationSec: 120,
};

describe("已有分片选段诊断：共用生产尝试器，不装配整集", () => {
  const fullSegments = [0, 319, 638, 957, 1276].map((startSec, index) => ({
    startSec, endSec: index === 4 ? 1594 : startSec + 319,
  }));
  function selectedParams(indexes: number[]): NativeDeepReadSelectedSegmentsParams {
    return {
      seriesKey: "test_selected_segments", sourceDigest: "c".repeat(64),
      sourceDurationSec: 1594, segments: fullSegments, videoFps: 12,
      selectedSegmentIndexes: indexes,
      preparedVideos: indexes.map((index) => ({
        ...fullSegments[index]!, gsUri: `gs://test-bucket/seg-${index}.mp4`,
        temporaryGcs: { bucket: "test-bucket", objectName: `seg-${index}.mp4` },
        bytes: 123456, hasAudio: true,
      })),
    };
  }
  function expectNoAssemblyOrMediaMutation(deps: NativeDeepReadBatchRunnerDeps) {
    expect(deps.prepareVideos).not.toHaveBeenCalled();
    expect(deps.readSegmentCache).not.toHaveBeenCalled();
    expect(deps.writeSegmentCache).not.toHaveBeenCalled();
    expect(deps.invokeGlmStructuring).not.toHaveBeenCalled();
    expect(deps.postEvolink).not.toHaveBeenCalled();
    expect(deps.remove).not.toHaveBeenCalled();
  }

  it("选段诊断沿用调用方已选择的标准档模型（Hydrogen），不静默切到默认Pro", async () => {
    const deps = makeRunnerDeps({ postVertex: makeSuccessfulEpisodePostVertex(fullSegments) });
    await runManhuaNativeDeepReadSelectedSegments({ ...selectedParams([3]), readModel: "gemini-4-hydrogen" }, deps);
    expect(deps.postVertex).toHaveBeenCalledTimes(1);
    expect((deps.postVertex as ReturnType<typeof vi.fn>).mock.calls[0]![3]).toBe("gemini-4-hydrogen");
    expectNoAssemblyOrMediaMutation(deps);
  });

  it.each([[3], [4, 1], [4, 1, 3]])("只调用原索引%s，保留全1594秒/5片/12fps身份", async (...indexes) => {
    const selected = indexes as number[];
    const params = selectedParams(selected);
    const deps = makeRunnerDeps({ postVertex: makeSuccessfulEpisodePostVertex(fullSegments) });
    const result = await runManhuaNativeDeepReadSelectedSegments(params, deps);
    const expectedIndexes = [...selected].sort((a, b) => a - b);
    expect(result).toMatchObject({
      mode: "gemini_selected", sourceDurationSec: 1594, totalSegmentCount: 5,
      selectedSegmentIndexes: expectedIndexes, sourceDigest: params.sourceDigest,
      assemblyComplete: false, glmStatus: "not_run", productAcceptance: "not_run",
    });
    expect(result).not.toHaveProperty("episodes");
    expect(result.segments.map((row) => row.segmentIndex)).toEqual(expectedIndexes);
    expect(deps.postVertex).toHaveBeenCalledTimes(selected.length);
    expect(deps.writeRawAttemptEvidence).toHaveBeenCalledTimes(selected.length);
    expect(deps.writeParsedAttemptEvidence).toHaveBeenCalledTimes(selected.length);
    for (const row of result.segments) {
      const span = fullSegments[row.segmentIndex]!;
      expect(row).toMatchObject({ ...span, hasAudio: true });
      const expectedPayload = makeSegmentPayload({ segmentIndex: row.segmentIndex, ...span });
      const keySecs = nativeDeepReadKeyMomentSecs(expectedPayload);
      expect(row.raw.shots).toEqual((expectedPayload.shots as Array<Record<string, unknown>>).map(shot => ({ ...shot, detailLevel: isNativeDeepReadKeyShot(shot as never, keySecs) ? "key" : "brief" })));
      const expectedFingerprint = nativeDeepReadSegmentCacheFingerprint({
        sourceDigest: params.sourceDigest, episodeIndex: 1, episodeDurationSec: 1594,
        segment: span, segmentIndex: row.segmentIndex, segmentCount: 5, hasAudio: true, videoFps: 12,
      });
      expect(row.requestFingerprint).toBe(expectedFingerprint);
      const rawInput = vi.mocked(deps.writeRawAttemptEvidence).mock.calls.find(([input]) => input.segmentIndex === row.segmentIndex)![0];
      expect(rawInput).toMatchObject({ segmentCount: 5, requestFingerprint: expectedFingerprint, temperature: 0.7 });
      const request = vi.mocked(deps.postVertex).mock.calls.map(([body]) => body as any)
        .find((body) => body.contents[0].parts[0].fileData.fileUri === `gs://test-bucket/seg-${row.segmentIndex}.mp4`);
      expect(request).toEqual(buildGeminiNativeDeepReadSegmentRequest({
          segmentContext: { ...span, segmentIndex: row.segmentIndex, hasAudio: true },
        fileUri: `gs://test-bucket/seg-${row.segmentIndex}.mp4`, fps: 12,
        prompt: buildGeminiNativeDeepReadSegmentPrompt({ episodeDurationSec: 1594,
          ...span, segmentIndex: row.segmentIndex, segmentCount: 5, hasAudio: true, videoFps: 12 }),
      }));
    }
    expect(result.usage.inputTokens).toBe(100_000 * selected.length);
    expectNoAssemblyOrMediaMutation(deps);
    expect(params.selectedSegmentIndexes).toEqual(selected);
  });

  it.each([[], [0, 1, 2, 3], [1, 1], [-1], [5], [1.5], [NaN]])("非法原索引%s在任何I/O前拒绝", async (...indexes) => {
    const deps = makeRunnerDeps();
    const params = { ...selectedParams([1]), selectedSegmentIndexes: indexes as number[] };
    await expect(runManhuaNativeDeepReadSelectedSegments(params, deps)).rejects.toThrow("选段诊断");
    expect(deps.postVertex).not.toHaveBeenCalled();
    expect(deps.writeRawAttemptEvidence).not.toHaveBeenCalled();
    expectNoAssemblyOrMediaMutation(deps);
  });

  it("缺首/缺尾/伪造短片长或媒体错位都在模型调用前拒绝", async () => {
    for (const change of [
      { segments: fullSegments.slice(1) },
      { segments: fullSegments.slice(0, 4) },
      { sourceDurationSec: 319 },
      { preparedVideos: selectedParams([2]).preparedVideos },
      { preparedVideos: [{ ...selectedParams([1]).preparedVideos[0]!, gsUri: "gs://test-bucket/wrong.mp4" }] },
    ]) {
      const deps = makeRunnerDeps();
      await expect(runManhuaNativeDeepReadSelectedSegments({ ...selectedParams([1]), ...change }, deps)).rejects.toThrow();
      expect(deps.postVertex).not.toHaveBeenCalled();
      expectNoAssemblyOrMediaMutation(deps);
    }
  });

  it("覆盖缺口超过300字仍完整传到真实下一发，保留每发证据", async () => {
    const span = fullSegments[0]!;
    const healthy = makeSegmentPayload({ segmentIndex: 0, ...span, shotCountOverride: 80 });
    healthy.keyMoments = Array.from({ length: 20 }, (_, index) => ({ atSec: 5 + index * 16, kindZh: "剧情", noteZh: "测试关键动作" }));
    const bad = structuredClone(healthy);
    for (const shot of bad.shots as Array<Record<string, unknown>>) shot.endSec = Number(shot.startSec) + 1;
    const feedback = buildNativeDeepReadPrimaryRepairFeedback({ raw: bad, ...span })!;
    expect(feedback.length).toBeGreaterThan(300);
    const postVertex = vi.fn().mockResolvedValueOnce(geminiResponse(bad)).mockResolvedValueOnce(geminiResponse(healthy));
    const deps = makeRunnerDeps({ postVertex });
    await runManhuaNativeDeepReadSelectedSegments(selectedParams([0]), deps);
    const retryText = postVertex.mock.calls[1]![0].contents[0].parts[1].text;
    expect(retryText).toContain(feedback);
    expect(retryText).not.toMatch(/允许.{0,8}[5五]|容差|容忍/);
    expect(postVertex).toHaveBeenCalledTimes(2);
    expect(deps.writeRawAttemptEvidence).toHaveBeenCalledTimes(2);
    expect(deps.writeParsedAttemptEvidence).toHaveBeenCalledTimes(2);
  });

  it("只有音轨缺尾时按局部秒补读，第二发使用原冻结温度且不重买画面两次以外的调用", async () => {
    const span = fullSegments[1]!;
    const healthy = makeSegmentPayload({ segmentIndex: 1, ...span });
    const bad = structuredClone(healthy);
    const audio = (bad.audioResolution as any[])[0].analysis;
    const track = audio.audioTrack[0];
    audio.audioTrack = [{ ...track, fromSec: 0, toSec: 10, cues: [] }];
    const feedback = buildNativeDeepReadPrimaryRepairFeedback({ raw: bad, ...span, hasAudio: true, segmentIndex: 1 })!;
    expect(feedback).toContain(`音轨时间轴未记录10–${span.endSec - span.startSec}秒`);
    expect(feedback).toContain(`0秒对应全片${span.startSec}秒`);
    expect(feedback).not.toContain("画面时间轴未记录");
    const postVertex = vi.fn().mockResolvedValueOnce(geminiResponse(bad)).mockResolvedValueOnce(geminiResponse(healthy));
    const deps = makeRunnerDeps({ postVertex });
    await runManhuaNativeDeepReadSelectedSegments(selectedParams([1]), deps);
    expect(postVertex).toHaveBeenCalledTimes(2);
    expect(postVertex.mock.calls[1]![0].contents[0].parts[1].text).toContain(feedback);
    expect(postVertex.mock.calls.map(([body]) => body.generationConfig.temperature)).toEqual([0.7, 0.65]);
    for (const [body] of postVertex.mock.calls) {
      expect(body.generationConfig.thinkingConfig).toEqual({ thinkingLevel: "MEDIUM", includeThoughts: false });
      expect(body.generationConfig.maxOutputTokens).toBe(65536);
    }
    expect(deps.writeRawAttemptEvidence).toHaveBeenCalledTimes(2);
    expect(deps.writeParsedAttemptEvidence).toHaveBeenCalledTimes(2);
    expectNoAssemblyOrMediaMutation(deps);
  });

  it("两次门禁失败后第三次通过，直接消费第三发（五档梯度下仍提前收工），不调用选择器", async () => {
    const span = fullSegments[3]!;
    const short = makeSegmentPayload({ segmentIndex: 3, startSec: span.startSec, endSec: span.startSec + 20 });
    const healthy = makeSegmentPayload({ segmentIndex: 3, ...span });
    const postVertex = vi.fn().mockResolvedValueOnce(geminiResponse(short))
      .mockResolvedValueOnce(geminiResponse(short)).mockResolvedValueOnce(geminiResponse(healthy));
    const deps = makeRunnerDeps({ postVertex });
    const result = await runManhuaNativeDeepReadSelectedSegments(selectedParams([3]), deps);
    expect(postVertex).toHaveBeenCalledTimes(3);
    // 五档梯度前三发＝0.7→0.65→0.65（0.6 要到第四发才出现），第三发过门禁即收工
    expect(postVertex.mock.calls.map(([body]) => body.generationConfig.temperature)).toEqual([0.7, 0.65, 0.65]);
    expect(postVertex.mock.calls[1]![0].contents[0].parts[1].text).toContain("画面时间轴未记录977–1276秒");
    expect(deps.waitForRetry).toHaveBeenCalledTimes(2);
    expect(deps.waitForRetry).toHaveBeenNthCalledWith(1, NATIVE_DEEP_READ_RETRY_INTERVAL_MS, undefined);
    expect(deps.writeRawAttemptEvidence).toHaveBeenCalledTimes(3);
    expect(deps.writeParsedAttemptEvidence).toHaveBeenCalledTimes(3);
    expect(deps.selectAttemptWithQwen).not.toHaveBeenCalled();
    expect(result.rawAttemptEvidenceObjectNames).toHaveLength(3);
    expect(result.segments[0]!.raw.shots).toEqual(healthy.shots);
    expect(result.segments[0]!.raw.attemptSelection).toBeUndefined();
    expect(result.segments[0]!.paidUsage).toMatchObject({ inputTokens: 300_000, outputTokens: 7_500 });
    expect(result.usage).toMatchObject({ inputTokens: 300_000, outputTokens: 7_500 });
    expectNoAssemblyOrMediaMutation(deps);
  });

  it("声音事件越界拒收，下一档修正后才通过", async () => {
    const span = fullSegments[3]!;
    const invalid = makeSegmentPayload({ segmentIndex: 3, ...span });
    const firstTrack = (invalid.audioResolution as Array<{
      analysis: { audioTrack: Array<{ cues: Array<{ atSec: number }> }> };
    }>)[0]!.analysis.audioTrack[0]!;
    firstTrack.cues[0]!.atSec = 999;
    const healthy = makeSegmentPayload({ segmentIndex: 3, ...span });
    const postVertex = vi.fn()
      .mockResolvedValueOnce(geminiResponse(invalid))
      .mockResolvedValueOnce(geminiResponse(healthy));
    const receipts: Array<Record<string, unknown>> = [];
    const deps = makeRunnerDeps({ postVertex });
    const result = await runManhuaNativeDeepReadSelectedSegments({
      ...selectedParams([3]),
      onModelReceipt: (receipt) => { receipts.push(receipt as unknown as Record<string, unknown>); },
    }, deps);
    expect(postVertex.mock.calls.map(([body]) => body.generationConfig.temperature)).toEqual([0.7, 0.65]);
    expect(deps.waitForRetry).toHaveBeenCalledTimes(1);
    expect(deps.selectAttemptWithQwen).not.toHaveBeenCalled();
    expect(result.segments[0]!.raw.shots).toEqual(healthy.shots);
  });

  it("0906 重试稿合并：接了 mergeRetryDrafts 时，第 2 发过门禁 → 与第 1 发合并后进缓存并留 advisory；不接则行为不变", async () => {
    const { mergeNativeDeepReadRetryDrafts } = await import("./manhuaNativeDeepReadRetryDraftMerge");
    const span = fullSegments[3]!;
    // 第 1 发只覆盖前 20 秒 → 覆盖门禁必拒；它的第一镜观察独有
    const invalid = makeSegmentPayload({ segmentIndex: 3, startSec: span.startSec, endSec: span.startSec + 20 });
    (invalid.shots as Array<Record<string, unknown>>)[0]!.hintZh = "第一发独有镜";
    // 第 2 发覆盖全段但开头 6 秒没镜 → 合并应把第 1 发开头那镜补进来
    const healthy = makeSegmentPayload({ segmentIndex: 3, ...span });
    healthy.shots = (healthy.shots as Array<Record<string, unknown>>).filter((s) => Number(s.startSec) >= span.startSec + 6);
    const postVertex = vi.fn().mockResolvedValueOnce(geminiResponse(invalid)).mockResolvedValueOnce(geminiResponse(healthy));
    const deps = makeRunnerDeps({ postVertex, mergeRetryDrafts: mergeNativeDeepReadRetryDrafts });
    const receipts: Array<Record<string, unknown>> = [];
    const result = await runManhuaNativeDeepReadSelectedSegments({
      ...selectedParams([3]),
      onModelReceipt: (receipt) => { receipts.push(receipt as unknown as Record<string, unknown>); },
    }, deps);
    const hints = (result.segments[0]!.raw.shots as Array<{ hintZh: string }>).map((s) => s.hintZh);
    expect(hints).toContain("第一发独有镜");
    expect(result.segments[0]!.advisories.some((a) => a.code === "retry_drafts_merged")).toBe(true);
    // 0907：合并统计也作为进度回执发出（面板进度行）
    const mergedReceipt = receipts.find((row) => row.route === "retry_drafts_merged");
    expect(mergedReceipt).toBeDefined();
    expect(String(mergedReceipt!.model)).toMatch(/^第4段 2 稿合并：以第2稿为底/);
    expect(mergedReceipt!.chunkIndex).toBe(3);
    // 不接函数：第 2 发原样
    const postVertex2 = vi.fn().mockResolvedValueOnce(geminiResponse(invalid)).mockResolvedValueOnce(geminiResponse(healthy));
    const plain = await runManhuaNativeDeepReadSelectedSegments(selectedParams([3]), makeRunnerDeps({ postVertex: postVertex2 }));
    expect((plain.segments[0]!.raw.shots as Array<{ hintZh: string }>).map((s) => s.hintZh)).not.toContain("第一发独有镜");
  });

  it("503 只等待60秒并保持0.7同温重跑，不消耗门禁降档", async () => {
    const span = fullSegments[3]!;
    const overloaded = Object.assign(new Error("RESOURCE_EXHAUSTED"), { nativeDeepReadHttpStatus: 503 });
    const postVertex = vi.fn()
      .mockRejectedValueOnce(overloaded)
      .mockResolvedValueOnce(geminiResponse(makeSegmentPayload({ segmentIndex: 3, ...span })));
    const receipts: Array<Record<string, unknown>> = [];
    const deps = makeRunnerDeps({ postVertex });
    await runManhuaNativeDeepReadSelectedSegments({
      ...selectedParams([3]),
      onModelReceipt: (receipt) => { receipts.push(receipt as unknown as Record<string, unknown>); },
    }, deps);
    expect(postVertex.mock.calls.map(([body]) => body.generationConfig.temperature)).toEqual([0.7, 0.7]);
    // 只挨了一次 503 → 只退避一次；门禁降档一次都没用掉（五档梯度与这条无关）
    expect(deps.waitForRetry).toHaveBeenCalledTimes(1);
    expect(deps.selectAttemptWithQwen).not.toHaveBeenCalled();
    expect(receipts).toEqual(expect.arrayContaining([
      expect.objectContaining({ route: "resource_retry_pending", attemptNumber: 1, temperature: 0.7 }),
    ]));
    expect(receipts.some((row) => row.route === "gate_retry_pending")).toBe(false);
  });

  it("资源拥堵在当前温度最多重试4次（0916 用户令），第4次仍失败就停止并保留断点", async () => {
    const overloaded = Object.assign(new Error("RESOURCE_EXHAUSTED"), { nativeDeepReadHttpStatus: 503 });
    const postVertex = vi.fn(async (_body: any) => { throw overloaded; });
    const receipts: Array<Record<string, unknown>> = [];
    const deps = makeRunnerDeps({ postVertex });
    await expect(runManhuaNativeDeepReadSelectedSegments({
      ...selectedParams([3]),
      onModelReceipt: (receipt) => { receipts.push(receipt as unknown as Record<string, unknown>); },
    }, deps)).rejects.toThrow("RESOURCE_EXHAUSTED");
    // 首发 1 次 + 资源重试 4 次 = 5 次调用，全程不降温
    expect(postVertex).toHaveBeenCalledTimes(5);
    expect(postVertex.mock.calls.map(([body]) => body.generationConfig.temperature))
      .toEqual([0.7, 0.7, 0.7, 0.7, 0.7]);
    expect(deps.waitForRetry).toHaveBeenCalledTimes(4);
    // 退避间隔走 503 专用的 30 秒线，不是门禁降温那条 60 秒线
    expect(vi.mocked(deps.waitForRetry).mock.calls.map(([ms]) => ms))
      .toEqual([18_000, 18_000, 18_000, 18_000]);
    const resourceRetries = receipts.filter((row) => row.route === "resource_retry_pending");
    expect(resourceRetries.map((row) => [row.resourceRetryNumber, row.resourceRetryMax]))
      .toEqual([[1, 4], [2, 4], [3, 4], [4, 4]]);
    expect(receipts.some((row) => row.route === "gate_retry_pending")).toBe(false);
  });

  it("即使环境存在 GEMINI_API_KEY，503 也只走 Vertex 四次重试，不切 Gemini API", async () => {
    const overloaded = Object.assign(new Error("RESOURCE_EXHAUSTED"), { nativeDeepReadHttpStatus: 503 });
    const postVertex = vi.fn(async (_body: any) => { throw overloaded; });
    const previous = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = "test-key";
    try {
      const deps = makeRunnerDeps({ postVertex });
      await expect(runManhuaNativeDeepReadSelectedSegments(selectedParams([3]), deps)).rejects.toThrow("RESOURCE_EXHAUSTED");
      expect(postVertex).toHaveBeenCalledTimes(5);
      expect(deps.waitForRetry).toHaveBeenCalledTimes(4);
    } finally {
      if (previous === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = previous;
    }
  });

  it("第5片五次均不合格：保留五稿及用量，五选一不得越过硬门", async () => {
    const span = fullSegments[4]!;
    const postVertex = vi.fn().mockResolvedValue(geminiResponse(makeSegmentPayload({
      segmentIndex: 4, startSec: span.startSec, endSec: span.startSec + 20,
    })));
    const deps = makeRunnerDeps({ postVertex });
    const error = await runManhuaNativeDeepReadSelectedSegments(selectedParams([4]), deps).catch(error => error);
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toContain("覆盖率");
    // 五档全不合格：5 发 × 每发 100k 入 / 2.5k 出，五稿全留
    expect(error.nativeDeepReadUsage).toMatchObject({ inputTokens: 500_000, outputTokens: 12_500 });
    expect(postVertex).toHaveBeenCalledTimes(5);
    expect(deps.writeRawAttemptEvidence).toHaveBeenCalledTimes(5);
    expect(deps.writeParsedAttemptEvidence).toHaveBeenCalledTimes(5);
    expect(deps.selectAttemptWithQwen).not.toHaveBeenCalled();
    expectNoAssemblyOrMediaMutation(deps);
  });

  it("第4片五次均不合格：保留五稿及用量，五选一不得越过硬门", async () => {
    const span = fullSegments[3]!;
    const postVertex = vi.fn().mockResolvedValue(geminiResponse(makeSegmentPayload({
      segmentIndex: 3, startSec: span.startSec, endSec: span.startSec + 20,
    })));
    const deps = makeRunnerDeps({ postVertex });
    const error = await runManhuaNativeDeepReadSelectedSegments(selectedParams([3]), deps).catch(error => error);
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toContain("覆盖率");
    // 五档全不合格：5 发 × 每发 100k 入 / 2.5k 出，五稿全留
    expect(error.nativeDeepReadUsage).toMatchObject({ inputTokens: 500_000, outputTokens: 12_500 });
    expect(postVertex).toHaveBeenCalledTimes(5);
    expect(deps.writeRawAttemptEvidence).toHaveBeenCalledTimes(5);
    expect(deps.writeParsedAttemptEvidence).toHaveBeenCalledTimes(5);
    expect(deps.selectAttemptWithQwen).not.toHaveBeenCalled();
    expectNoAssemblyOrMediaMutation(deps);
  });

  it("选段调度失败后不领取后续原索引，不误发未选择分片", async () => {
    const postVertex = vi.fn().mockRejectedValue(new Error("test network unavailable"));
    const deps = makeRunnerDeps({ postVertex });
    await expect(runManhuaNativeDeepReadSelectedSegments({
      ...selectedParams([4, 1, 3]), segmentModelConcurrency: 1,
    }, deps)).rejects.toThrow("test network unavailable");
    expect(postVertex).toHaveBeenCalledTimes(1);
    expect(postVertex.mock.calls.map(([body]) => body.contents[0].parts[0].fileData.fileUri))
      .toEqual(["gs://test-bucket/seg-1.mp4"]);
    expectNoAssemblyOrMediaMutation(deps);
  });

  it("非法索引空洞、重复媒体和音轨矛盾不能进入付费尝试", async () => {
    const sparse: number[] = new Array(1);
    for (const params of [
      { ...selectedParams([1]), selectedSegmentIndexes: sparse },
      { ...selectedParams([1, 3]), preparedVideos: Array(2).fill(selectedParams([1]).preparedVideos[0]) },
      { ...selectedParams([1, 3]), preparedVideos: selectedParams([1, 3]).preparedVideos
        .map((row, index) => ({ ...row, hasAudio: index === 0 })) },
    ]) {
      const deps = makeRunnerDeps();
      await expect(runManhuaNativeDeepReadSelectedSegments(params, deps)).rejects.toThrow();
      expect(deps.postVertex).not.toHaveBeenCalled();
      expectNoAssemblyOrMediaMutation(deps);
    }
  });

  it("坏结构和低覆盖截断稿跑满五档仍拒收；完整截断JSON可通过", async () => {
    const raw = makeSegmentPayload({ segmentIndex: 3, ...fullSegments[3]! });
    const invalidDeps = makeRunnerDeps({ postVertex: vi.fn().mockResolvedValue(geminiResponse({ ...raw, shots: "坏结构" })) });
    await expect(runManhuaNativeDeepReadSelectedSegments(selectedParams([3]), invalidDeps)).rejects.toThrow("schema");
    expect(invalidDeps.postVertex).toHaveBeenCalledTimes(5);
    expect(invalidDeps.selectAttemptWithQwen).not.toHaveBeenCalled();
    expectNoAssemblyOrMediaMutation(invalidDeps);
    const truncatedDeps = makeRunnerDeps({ postVertex: vi.fn().mockResolvedValue(geminiResponse(raw, { finishReason: "MAX_TOKENS" })) });
    const result = await runManhuaNativeDeepReadSelectedSegments(selectedParams([3]), truncatedDeps);
    expect(result.segments[0]!.truncated).toBe(true);
    expect(result.segments[0]!.raw.shots).toEqual(raw.shots);
    expect(truncatedDeps.postVertex).toHaveBeenCalledTimes(1);
    expectNoAssemblyOrMediaMutation(truncatedDeps);
  });

  it("同配置再次诊断确实重测，绝不拿旧cache冒充第二轮", async () => {
    const params = selectedParams([3]);
    const deps = makeRunnerDeps({ postVertex: makeSuccessfulEpisodePostVertex(fullSegments) });
    const first = await runManhuaNativeDeepReadSelectedSegments(params, deps);
    const second = await runManhuaNativeDeepReadSelectedSegments(params, deps);
    expect(deps.postVertex).toHaveBeenCalledTimes(2);
    expect(vi.mocked(deps.postVertex).mock.calls[0]![0]).toEqual(vi.mocked(deps.postVertex).mock.calls[1]![0]);
    expect(first.batchRequestId).not.toBe(second.batchRequestId);
    expect(first.rawAttemptEvidenceObjectNames[0]).not.toBe(second.rawAttemptEvidenceObjectNames[0]);
    expectNoAssemblyOrMediaMutation(deps);
  });

  it("原始或解析稿落盘失败不重买，预先中止零模型调用", async () => {
    for (const key of ["writeRawAttemptEvidence", "writeParsedAttemptEvidence"] as const) {
      const deps = makeRunnerDeps({ postVertex: makeSuccessfulEpisodePostVertex(fullSegments),
        [key]: vi.fn(async () => { throw new Error("test evidence failure"); }) });
      await expect(runManhuaNativeDeepReadSelectedSegments(selectedParams([3]), deps)).rejects.toThrow("落盘失败");
      expect(deps.postVertex).toHaveBeenCalledTimes(1);
      expect(deps.waitForRetry).not.toHaveBeenCalled();
      expectNoAssemblyOrMediaMutation(deps);
    }
    const controller = new AbortController();
    controller.abort(new Error("test abort"));
    const deps = makeRunnerDeps();
    await expect(runManhuaNativeDeepReadSelectedSegments({ ...selectedParams([3]), abortSignal: controller.signal }, deps)).rejects.toThrow("test abort");
    expect(deps.postVertex).not.toHaveBeenCalled();
    expectNoAssemblyOrMediaMutation(deps);
  });
});

describe("Vertex 主线：每段一次调用（不再多段合包）", () => {
  it("调用方即使传入16并发，分片模型扇出也不超过5（0920 用户令由 4 改回 5）", async () => {
    const segments = Array.from({ length: 6 }, (_, index) => ({ startSec: index * 60, endSec: (index + 1) * 60 }));
    let active = 0;
    let peak = 0;
    let releaseFirstWave!: () => void;
    const firstWave = new Promise<void>((resolve) => { releaseFirstWave = resolve; });
    const postVertex = vi.fn(async (body: unknown) => {
      active += 1;
      peak = Math.max(peak, active);
      // 第一波按上限 5 路一起卡住，第 6 片必须等有人腾出位置才允许发
      if (postVertex.mock.calls.length <= 5) await firstWave;
      const fileUri = (body as {
        contents: Array<{ parts: Array<{ fileData?: { fileUri: string } }> }>;
      }).contents[0]!.parts[0]!.fileData!.fileUri;
      const segmentIndex = Number(/seg-(\d+)/.exec(fileUri)?.[1]);
      active -= 1;
      return geminiResponse(makeSegmentPayload({ segmentIndex, ...segments[segmentIndex]! }));
    });
    const deps = makeRunnerDeps({ postVertex: postVertex as never });
    const running = runManhuaNativeDeepReadBatch({
      episodes: [{ ...twoSegmentEpisode, segments, sourceDurationSec: 360 }],
      segmentModelConcurrency: 16,
    }, deps);
    await vi.waitFor(() => expect(postVertex).toHaveBeenCalledTimes(5));
    expect(peak).toBe(5);
    releaseFirstWave();
    await running;
    expect(postVertex).toHaveBeenCalledTimes(6);
    expect(peak).toBe(5);
  });

  it("单集入口319秒/12fps穿透首发、重试、尾片、提示词与段缓存指纹", async () => {
    const segments = [{ startSec: 0, endSec: 319 }, { startSec: 319, endSec: 400 }];
    const postVertex = makeSuccessfulEpisodePostVertex(segments)
      .mockImplementationOnce(async () => {
        throw Object.assign(new Error("RESOURCE_EXHAUSTED"), { nativeDeepReadHttpStatus: 503 });
      });
    const deps = makeRunnerDeps({ postVertex });
    const sourceDigest = "a".repeat(64);
    const result = await runManhuaNativeDeepRead({
      seriesKey: "test_fps_series", sourceDigest, sourceDurationSec: 400, videoFps: 12,
      resolveNodes: async () => [{ url: "https://cdn.example/full.mp4" }], segments,
    }, deps);
    expect(result.assemblyComplete).toBe(true);
    expect(postVertex).toHaveBeenCalledTimes(3);
    for (const [body] of postVertex.mock.calls) {
      const request = body as { contents: Array<{ parts: Array<{ videoMetadata?: { fps: number }; text?: string }> }> };
      expect(request.contents[0]!.parts[0]!.videoMetadata?.fps).toBe(12);
      expect(request.contents[0]!.parts[1]!.text).toContain("输入按 12fps 抽帧，采样间隔约 0.0833 秒");
    }
    const writes = vi.mocked(deps.writeSegmentCache).mock.calls.map(([entry]) => entry);
    expect(writes).toHaveLength(2);
    for (const entry of writes) {
      expect(entry.requestedFps).toBe(12);
      const identity = {
        sourceDigest, episodeIndex: 1, episodeDurationSec: 400, segment: segments[entry.segmentIndex]!,
        segmentIndex: entry.segmentIndex, segmentCount: 2, hasAudio: true,
      };
      expect(entry.fingerprint).toBe(nativeDeepReadSegmentCacheFingerprint({ ...identity, videoFps: 12 }));
      expect(entry.fingerprint).not.toBe(nativeDeepReadSegmentCacheFingerprint({ ...identity, videoFps: 10 }));
    }
  });

  it("非法fps在备料与付费调用前被拒绝", async () => {
    const deps = makeRunnerDeps();
    await expect(runManhuaNativeDeepReadBatch({
      episodes: [{ ...twoSegmentEpisode, videoFps: 25 }],
    }, deps)).rejects.toThrow();
    expect(deps.prepareVideos).not.toHaveBeenCalled();
    expect(deps.postVertex).not.toHaveBeenCalled();
  });

  it("两段=两次 Vertex 调用；gs:// 直挂；用量按段累计；合并后出集卡", async () => {
    const receipts: Array<Record<string, unknown>> = [];
    const postVertex = vi.fn(async (body: unknown) => {
      const fileUri = (body as {
        contents: Array<{ parts: Array<{ fileData?: { fileUri: string } }> }>;
      }).contents[0]!.parts[0]!.fileData!.fileUri;
      const segmentIndex = Number(/seg-(\d+)/.exec(fileUri)?.[1]);
      const segment = twoSegmentEpisode.segments[segmentIndex]!;
      return geminiResponse(makeSegmentPayload({
        segmentIndex,
        startSec: segment.startSec,
        endSec: segment.endSec,
      }));
    });
    const deps = makeRunnerDeps({ postVertex: postVertex as never });

    const result = await runManhuaNativeDeepReadBatch({
      episodes: [twoSegmentEpisode],
      onModelReceipt: (receipt) => { receipts.push(receipt as unknown as Record<string, unknown>); },
    }, deps);

    expect(postVertex).toHaveBeenCalledTimes(2);
    expect(deps.postEvolink).not.toHaveBeenCalled();
    expect(deps.signReadUrl).not.toHaveBeenCalled();
    // 0829 统一收口：Vertex 主线也必走 GLM 整形；1015 起两片均分双路，每批只首发一次（门禁一次过就不重整）
    expect(deps.invokeGlmStructuring).toHaveBeenCalledTimes(2);
    expect(glmCallFirstStarts(vi.mocked(deps.invokeGlmStructuring).mock.calls)).toEqual([0, 60]);

    const started = receipts.filter((r) => r.stage === "visual_model" && r.status === "started");
    expect(started).toHaveLength(2);
    expect(started.every((r) => r.route === "vertex_gcs_video" && r.videoCount === 1)).toBe(true);
    expect(started.map((r) => r.chunkIndex)).toEqual([0, 1]);

    const only = result.episodes[0]!.result;
    expect(only.model).toBe("gemini-3.1-pro-preview");
    expect(only.usingPlanQuota).toBe(false);
    expect(only.hasAudio).toBe(true);
    expect(only.visualRoutes).toEqual(["vertex_gcs_video"]);
    expect(only.degradedFpsSegmentIndexes).toEqual([]);
    expect(only.usage.inputTokens).toBe(200_000);
    expect(only.usage.outputTokens).toBe(2 * 2_500);
    expect(only.audioInputTokens).toBe(16_000);
    // ¥8.75/M 输入 + ¥70/M 输出（$1.25/$10 × 7，待账单核实）
    expect(only.usage.costCny).toBeCloseTo(200_000 * 8.75 / 1e6 + 5_000 * 70 / 1e6, 6);
    expect(only.resolvedAudioChunks.map((row) => row.chunkIndex)).toEqual([0, 1]);
    expect(only.attemptedSegments).toBe(2);
    // 用后删：两个 GCS 临时对象都清理
    expect(deps.remove).toHaveBeenCalledTimes(2);
  });

  it("坏 JSON 这类真失败才带拒因原地重试一次；重试成功后两次调用的钱都入账", async () => {
    const segment = { startSec: 0, endSec: 60 };
    // 0829 重试语义收窄：密度/覆盖不再触发重买，只有真失败（HTTP 错误 / JSON 解析不了）才重试
    const badJson = {
      status: 200,
      text: JSON.stringify({
        candidates: [{ finishReason: "STOP", content: { parts: [{ text: "{bad-json" }] } }],
        usageMetadata: {
          promptTokenCount: 100_000,
          candidatesTokenCount: 2_500,
          thoughtsTokenCount: 500,
          promptTokensDetails: [
            { modality: "VIDEO", tokenCount: 90_000 },
            { modality: "AUDIO", tokenCount: 8_000 },
          ],
        },
      }),
      requestId: "req-bad-json-retry",
    };
    const good = makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60 });
    const postVertex = vi.fn()
      .mockResolvedValueOnce(badJson)
      .mockImplementationOnce(async (body: unknown) => {
        const text = String((body as {
          contents: Array<{ parts: Array<{ text?: string }> }>;
        }).contents[0]!.parts[1]!.text);
        expect(text).toContain("【上一轮未通过的检查】");
        return geminiResponse(good);
      });
    const deps = makeRunnerDeps({
      prepareVideos: vi.fn(async () => [{
        gsUri: "gs://test-bucket/seg-0.mp4",
        startSec: segment.startSec,
        endSec: segment.endSec,
        temporaryGcs: { bucket: "test-bucket", objectName: "seg-0.mp4" },
        bytes: 1_000_000,
        hasAudio: true,
      }]) as never,
      postVertex: postVertex as never,
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      const result = await runManhuaNativeDeepReadBatch({
        episodes: [{
          episodeIndex: 1,
          resolveNodes: async () => [],
          segments: [segment],
          sourceDurationSec: 60,
        }],
      }, deps);
      expect(postVertex).toHaveBeenCalledTimes(2);
      // 两次调用都计费（门禁拒收的那次钱也真实花掉了）
      expect(result.usage.inputTokens).toBe(200_000);
      expect(result.episodes[0]!.result.usage.inputTokens).toBe(200_000);
    } finally {
      warn.mockRestore();
    }
  });
});

describe("GLM 5.3 统一收口：每集装配都走结构化整形（0829）", () => {
  it("四片固定拆成2+2并发，两批由OpenRouter与EvoLink分别首发，整集只做本地确定性拼接", async () => {
    const segments = Array.from({ length: 4 }, (_, index) => ({
      startSec: index * 60,
      endSec: (index + 1) * 60,
    }));
    const base = makeGlmStructuringStub();
    let active = 0;
    let maxActive = 0;
    const invokeGlmStructuring = vi.fn(async (
      prompt: { system: string; user: string },
      _signal: unknown,
      context: { gatewayOrder?: readonly string[] },
    ) => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((resolve) => setTimeout(resolve, 10));
      const result = await base(prompt);
      active -= 1;
      return { ...result, gateway: context.gatewayOrder?.[0] ?? "openrouter" };
    });
    const deps = makeRunnerDeps({
      postVertex: makeSuccessfulEpisodePostVertex(segments) as never,
      invokeGlmStructuring: invokeGlmStructuring as never,
    });

    const result = await runManhuaNativeDeepReadBatch({
      episodes: [{
        episodeIndex: 1,
        resolveNodes: async () => [],
        segments,
        sourceDurationSec: 240,
        cacheSourceDigest: "4".repeat(64),
      }],
      segmentCacheSeriesKey: "four_segments_two_lanes",
    }, deps);

    expect(invokeGlmStructuring).toHaveBeenCalledTimes(2);
    expect(invokeGlmStructuring.mock.calls.map(([prompt]) =>
      readRawSegmentsFromGlmPrompt((prompt as { user: string }).user).map((row) =>
        (row.shots as Array<{ startSec: number }>)[0]!.startSec))).toEqual([[0, 60], [120, 180]]);
    expect(invokeGlmStructuring.mock.calls.map((call) => call[2]?.gatewayOrder)).toEqual([
      ["openrouter", "evolink_glm"],
      ["evolink_glm", "openrouter"],
    ]);
    expect(maxActive).toBe(2);
    expect(result.episodes[0]!.result.glmEvidence).toBeUndefined();
    expect(deps.writeStructuredBatchCache).toHaveBeenCalledTimes(2);
  });

  it.each(Array.from({ length: 17 }, (_, i) => i + 2))("%i片新整形均分到两个真实调用，保留路由及分片身份", async (count) => {
    const segments = Array.from({ length: count }, (_, index) => ({
      startSec: index * 60,
      endSec: (index + 1) * 60,
    }));
    const base = makeGlmStructuringStub();
    let active = 0;
    let maxActive = 0;
    const invokeGlmStructuring = vi.fn(async (
      prompt: { system: string; user: string },
      _signal: unknown,
      context: { gatewayOrder?: readonly string[] },
    ) => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((resolve) => setTimeout(resolve, 10));
      const result = await base(prompt);
      active -= 1;
      return { ...result, gateway: context.gatewayOrder?.[0] ?? "openrouter" };
    });
    const deps = makeRunnerDeps({
      postVertex: makeSuccessfulEpisodePostVertex(segments) as never,
      invokeGlmStructuring: invokeGlmStructuring as never,
    });

    const result = await runManhuaNativeDeepReadBatch({
      episodes: [{
        episodeIndex: 1,
        resolveNodes: async () => [],
        segments,
        sourceDurationSec: count * 60,
        cacheSourceDigest: "4".repeat(64),
      }],
      segmentCacheSeriesKey: "balanced_segments_two_lanes",
    }, deps);

    expect(invokeGlmStructuring).toHaveBeenCalledTimes(2);
    expect(invokeGlmStructuring.mock.calls.map(([prompt]) =>
      readRawSegmentsFromGlmPrompt((prompt as { user: string }).user).map((row) =>
        (row.shots as Array<{ startSec: number }>)[0]!.startSec))).toEqual([Array.from({ length: Math.ceil(count / 2) }, (_, i) => i * 60), Array.from({ length: Math.floor(count / 2) }, (_, i) => (Math.ceil(count / 2) + i) * 60)]);
    expect(invokeGlmStructuring.mock.calls.map((call) => call[2]?.gatewayOrder)).toEqual([
      ["openrouter", "evolink_glm"],
      ["evolink_glm", "openrouter"],
    ]);
    expect(maxActive).toBe(2);
    expect(result.episodes[0]!.result.glmEvidence).toBeUndefined();
    expect(deps.writeStructuredBatchCache).toHaveBeenCalledTimes(2);
  });

  it("18片内均分双路且不丢片不重复，更长任务均分到两路各两批", async () => {
    const { nativeDeepReadStructuringGroups: groups } = await import("./manhuaNativeDeepReadRunner");
    const cases = [[1, [1]], [2, [1, 1]], [3, [2, 1]], [4, [2, 2]],
      [5, [3, 2]], [6, [3, 3]], [7, [4, 3]], [8, [4, 4]], [9, [5, 4]],
      [10, [5, 5]], [11, [6, 5]], [12, [6, 6]], [13, [7, 6]], [14, [7, 7]], [15, [8, 7]], [16, [8, 8]], [17, [9, 8]], [18, [9, 9]],
      [19, [5, 5, 4, 5]], [20, [5, 5, 5, 5]], [25, [6, 7, 6, 6]], [26, [6, 7, 6, 7]]] as const;
    for (const [count, sizes] of cases) {
      const result = groups(count);
      expect(result.map(row => row.length)).toEqual(sizes);
      expect(result.flat()).toEqual(Array.from({ length: count }, (_, i) => i));
    }
    for (const count of [0, -1, 1.5, NaN, Infinity]) expect(() => groups(count)).toThrow("正整数");
  });

  it.each(["openrouter", "evolink_glm"] as const)("25片四批分属两路：旧选择%s不能挤掉另一网关", async (legacyGateway) => {
    const segments = Array.from({ length: 25 }, (_, index) => ({
      startSec: index * 60,
      endSec: (index + 1) * 60,
    }));
    const base = makeGlmStructuringStub();
    const slowFirst = deferred();
    const started: Array<{ firstStart: number; route: string }> = [];
    let active = 0;
    let maxActive = 0;
    const invokeGlmStructuring = vi.fn(async (
      prompt: { system: string; user: string },
      _signal: unknown,
      context: { gatewayOrder?: readonly string[] },
    ) => {
      const rows = readRawSegmentsFromGlmPrompt(prompt.user);
      const firstStart = (rows[0]!.shots as Array<{ startSec: number }>)[0]!.startSec;
      const route = String(context.gatewayOrder?.[0]);
      started.push({ firstStart, route });
      active += 1;
      maxActive = Math.max(maxActive, active);
      if (started.length === 4) slowFirst.resolve();
      await slowFirst.promise;
      const result = await base(prompt);
      active -= 1;
      return { ...result, gateway: route };
    });
    const deps = makeRunnerDeps({
      postVertex: makeSuccessfulEpisodePostVertex(segments) as never,
      invokeGlmStructuring: invokeGlmStructuring as never,
    });

    await runManhuaNativeDeepReadBatch({
      episodes: [{
        episodeIndex: 1,
        resolveNodes: async () => [],
        segments,
        sourceDurationSec: 1500,
        cacheSourceDigest: "d".repeat(64),
      }],
      segmentCacheSeriesKey: "dynamic_two_lane_queue",
      structuringGateway: legacyGateway,
    }, deps);

    expect(maxActive).toBe(4);
    expect(started.slice().sort((a,b)=>a.firstStart-b.firstStart)).toEqual([
      { firstStart: 0, route: "openrouter" },
      { firstStart: 360, route: "openrouter" },
      { firstStart: 780, route: "evolink_glm" },
      { firstStart: 1140, route: "evolink_glm" },
    ]);
  });

  it.each([19, 20, 25, 26])("超过18片四批同时在途且同路第二批错峰4秒（%s片）", async count => {
    const segments = Array.from({ length: count }, (_, index) => ({ startSec: index * 60, endSec: (index + 1) * 60 }));
    const lane1 = Math.ceil(count / 2), lane2 = Math.floor(count / 2);
    const sizes = [Math.floor(lane1 / 2), Math.ceil(lane1 / 2), Math.floor(lane2 / 2), Math.ceil(lane2 / 2)];
    const starts = [0, sizes[0]!, lane1, lane1 + sizes[2]!].map(n => n * 60);
    const finish = deferred(), stagger = deferred();
    const started: Array<{ first: number; size: number; route: string }> = [];
    let active=0,maxActive=0;
    const harness=realStructuringHarness({invoke:async first=>{
      const row=harness.calls.at(-1)!;
      started.push({first,size:sizes[starts.indexOf(first)]!,route:row.route});
      maxActive=Math.max(maxActive,++active);await finish.promise;active--;
    }});
    const invoke=harness.invoke;
    const deps = makeRunnerDeps({ postVertex: makeSuccessfulEpisodePostVertex(segments) as never,
      invokeGlmStructuring: invoke as never,
      waitForRetry: vi.fn(async ms => { expect(ms).toBeGreaterThan(3_500); expect(ms).toBeLessThanOrEqual(4_000); await stagger.promise; }) });
    const task = runManhuaNativeDeepReadBatch({ episodes: [{ episodeIndex: 1, resolveNodes: async () => [],
      segments, sourceDurationSec: count * 60, cacheSourceDigest: "a".repeat(64) }],
      segmentCacheSeriesKey: `four_batches_${count}` }, deps);
    await vi.waitFor(() => expect(deps.waitForRetry).toHaveBeenCalledTimes(2));
    expect(started).toEqual([{ first: 0, size: sizes[0], route: "openrouter" },
      { first: starts[2], size: sizes[2], route: "evolink_glm" }]);
    stagger.resolve();
    await vi.waitFor(() => expect(started).toHaveLength(4));
    expect(maxActive).toBe(4);
    expect(started.filter(row => row.route === "openrouter").map(row => row.size)).toEqual(sizes.slice(0, 2));
    expect(started.filter(row => row.route === "evolink_glm").map(row => row.size))
      .toEqual(sizes.slice(2));
    finish.resolve();
    const result = await task;
    expect(result.episodes[0]!.result.completedSegmentIndexes).toEqual(Array.from({ length: count }, (_, i) => i));
    expect(deps.writeStructuredBatchCache).toHaveBeenCalledTimes(4);
    expect(result.episodes[0]!.result.glmEvidence).toBeUndefined();
  });

  it.each(["recovery","request"] as const)("LEARN-DISPATCH-2：首批%s延迟，真实网关仍先发首批并错开4秒",async phase=>{
    const segments=Array.from({length:20},(_,i)=>({startSec:i*60,endSec:(i+1)*60}));
    const hold=deferred(),finish=deferred();let now=0;
    const clock=vi.spyOn(Date,"now").mockImplementation(()=>now);
    const harness=realStructuringHarness({[phase]:async(first:number)=>{if(first===0)await hold.promise;},invoke:async()=>{await finish.promise;}});
    const deps=makeRunnerDeps({postVertex:makeSuccessfulEpisodePostVertex(segments) as never,invokeGlmStructuring:harness.invoke as never,
      waitForRetry:vi.fn(async ms=>{now+=ms;})});
    const task=runManhuaNativeDeepReadBatch({episodes:[{episodeIndex:1,resolveNodes:async()=>[],segments,sourceDurationSec:1200,cacheSourceDigest:"a".repeat(64)}],segmentCacheSeriesKey:"real_boundary_"+phase},deps);
    try {
      await vi.waitFor(()=>expect(harness.calls.some(row=>row.first===900)).toBe(true));
      expect(harness.calls.some(row=>row.first===0||row.first===300)).toBe(false);
      now=10_000;hold.resolve();await vi.waitFor(()=>expect(harness.calls).toHaveLength(4));
      const first=harness.calls.find(row=>row.first===0)!,second=harness.calls.find(row=>row.first===300)!;
      expect(second.at-first.at).toBeGreaterThanOrEqual(4_000);expect(harness.calls.indexOf(second)).toBeGreaterThan(harness.calls.indexOf(first));
      finish.resolve();await task;
    } finally {hold.resolve();finish.resolve();clock.mockRestore();}
  });

  it.each(["cache","retry","recovery","request"] as const)("LEARN-DISPATCH-2-A：终态失败后释放%s，不再付费且在途结果保存",async phase=>{
    const segments=Array.from({length:20},(_,i)=>({startSec:i*60,endSec:(i+1)*60}));
    const hold=deferred(),fail=deferred(),inflight=deferred();let waiting=false;
    const controller = new AbortController();
    const hooks:any={invoke:async(first:number)=>{
      if(first===0){await fail.promise;throw new Error("终态证据错误");}
      if(first===300)await inflight.promise;
      if(first===600&&phase==="retry")throw new Error("HTTP 503");
    }};
    if(phase==="recovery"||phase==="request")hooks[phase]=async(first:number)=>{if(first===600){waiting=true;await hold.promise;}};
    const harness=realStructuringHarness(hooks);
    const deps=makeRunnerDeps({postVertex:makeSuccessfulEpisodePostVertex(segments) as never,invokeGlmStructuring:harness.invoke as never,
      readStructuredBatchCache:vi.fn(async(input:any)=>{if(phase==="cache"&&input.segmentIndexes[0]===10&&input.segmentIndexes.length===5){waiting=true;await hold.promise;}return null;}) as never,
      waitForRetry:vi.fn(async ms=>{if(ms===18_000){waiting=true;await hold.promise;}})});
    const observed=runManhuaNativeDeepReadBatch({episodes:[{episodeIndex:1,resolveNodes:async()=>[],segments,sourceDurationSec:1200,cacheSourceDigest:"a".repeat(64)}],segmentCacheSeriesKey:"terminal_"+phase,abortSignal:controller.signal},deps).catch(error=>error);
    if (phase === "cache") {
      await vi.waitFor(() => expect(waiting).toBe(true));
      expect(harness.calls).toHaveLength(0);
      controller.abort(new Error("缓存预检期间终止")); hold.resolve();
      expect(await observed).toBeInstanceOf(Error);
      expect(harness.calls).toHaveLength(0);
      return;
    }
    await vi.waitFor(()=>{expect(waiting).toBe(true);expect(harness.calls.some(row=>row.first===300)).toBe(true);});
    fail.resolve();await new Promise(resolve=>setTimeout(resolve,20));
    hold.resolve();inflight.resolve();expect(await observed).toBeInstanceOf(Error);
    expect(harness.calls.filter(row=>row.first===600)).toHaveLength(phase==="retry"?1:0);
    expect(harness.saved.some(name=>name.endsWith("raw-1.json"))).toBe(true);
    expect(harness.saved.some(name=>name.endsWith("parsed.json"))).toBe(true);
    expect(deps.writeStructuredBatchCache).toHaveBeenCalled();
  });

  it("四批已有同源整形缓存时零新调用，不等待错峰也不重买", async () => {
    const segments = Array.from({ length: 18 }, (_, index) => ({ startSec: index * 60, endSec: (index + 1) * 60 }));
    const keys = new Set(["0-1-2-3-4", "5-6-7-8-9", "10-11-12-13", "14-15-16-17"]);
    const readCache = vi.fn(async (input: { segmentIndexes: readonly number[]; rawSegments: ReadonlyArray<Record<string, unknown>> }) => {
      if (!keys.has(input.segmentIndexes.join("-"))) return null;
      return { schemaVersion: 1 as const, frozenContractSha256: "f".repeat(64), seriesKey: "four_cached",
        sourceDigest: "8".repeat(64), episodeIndex: 1, segmentIndexes: [...input.segmentIndexes], inputDigest: "a".repeat(64),
        raw: { ...deterministicallyMergeNativeDeepReadRawSegments(input.rawSegments), ...validGeneratedAnalysisFixture },
        gateway: "openrouter" as const, model: "z-ai/glm-5.3", inputTokens: 1, outputTokens: 1, reasoningTokens: 1,
        costUsd: 0.01, savedAtIso: "2026-09-01T00:00:00.000Z", source: "manual_import" as const };
    });
    const deps = makeRunnerDeps({ postVertex: makeSuccessfulEpisodePostVertex(segments) as never,
      readStructuredBatchCache: readCache as never });
    const result = await runManhuaNativeDeepReadBatch({ episodes: [{ episodeIndex: 1, resolveNodes: async () => [],
      segments, sourceDurationSec: 1080, cacheSourceDigest: "8".repeat(64) }], segmentCacheSeriesKey: "four_cached" }, deps);
    expect(deps.invokeGlmStructuring).not.toHaveBeenCalled();
    expect(deps.waitForRetry).not.toHaveBeenCalled();
    expect(deps.writeStructuredBatchCache).not.toHaveBeenCalled();
    expect(result.episodes[0]!.result.completedSegmentIndexes).toEqual(Array.from({ length: 18 }, (_, i) => i));
  });

  it("四批错峰等待取消后不发第二批，已在途两批收尾", async () => {
    // 1015 用户令：18片以内只两批；超过18片才四批错峰，故用20片（5+5+5+5）。
    const segments = Array.from({ length: 20 }, (_, index) => ({ startSec: index * 60, endSec: (index + 1) * 60 }));
    const finish = deferred(), controller = new AbortController();
    const harness=realStructuringHarness({invoke:async()=>{await finish.promise;}});
    const invoke=harness.invoke;
    const deps = makeRunnerDeps({ postVertex: makeSuccessfulEpisodePostVertex(segments) as never,
      invokeGlmStructuring: invoke as never,
      waitForRetry: vi.fn(async (_ms, signal) => new Promise<void>((_resolve, reject) => {
        if (signal?.aborted) { reject(signal.reason); return; }
        signal?.addEventListener("abort", () => reject(signal.reason), { once: true });
      })) });
    const task = runManhuaNativeDeepReadBatch({ episodes: [{ episodeIndex: 1, resolveNodes: async () => [],
      segments, sourceDurationSec: 1200, cacheSourceDigest: "a".repeat(64) }],
      abortSignal: controller.signal, segmentCacheSeriesKey: "four_batches_cancel" }, deps);
    const observed = task.catch(error => error);
    await vi.waitFor(() => expect(deps.waitForRetry).toHaveBeenCalledTimes(2));
    expect(harness.calls).toHaveLength(2);
    controller.abort(new Error("用户取消错峰")); finish.resolve();
    expect(await observed).toBeInstanceOf(Error);
    expect(harness.calls).toHaveLength(2);
  });

  it("整形批次遇到503时每隔18秒补发三次，第四发成功后继续派发", async () => {
    const segments = Array.from({ length: 4 }, (_, index) => ({
      startSec: index * 60,
      endSec: (index + 1) * 60,
    }));
    const base = makeGlmStructuringStub();
    let firstBatchAttempts = 0;
    const invokeGlmStructuring = vi.fn(async (prompt: { system: string; user: string }) => {
      const rows = readRawSegmentsFromGlmPrompt(prompt.user);
      const firstStart = (rows[0]!.shots as Array<{ startSec: number }>)[0]!.startSec;
      if (firstStart === 0 && firstBatchAttempts++ < 3) throw new Error("HTTP 503：服务器繁忙");
      return base(prompt);
    });
    const deps = makeRunnerDeps({
      postVertex: makeSuccessfulEpisodePostVertex(segments) as never,
      invokeGlmStructuring: invokeGlmStructuring as never,
    });

    await runManhuaNativeDeepReadBatch({
      episodes: [{ episodeIndex: 1, resolveNodes: async () => [], segments, sourceDurationSec: 240,
        cacheSourceDigest: "5".repeat(64) }],
      segmentCacheSeriesKey: "retry_three_then_succeed",
    }, deps);

    expect(firstBatchAttempts).toBe(4);
    expect(invokeGlmStructuring).toHaveBeenCalledTimes(5);
    expect(deps.waitForRetry).toHaveBeenCalledTimes(3);
    expect(vi.mocked(deps.waitForRetry).mock.calls.map(([ms]) => ms)).toEqual([
      NATIVE_DEEP_READ_STRUCTURING_DISPATCH_RETRY_INTERVAL_MS,
      NATIVE_DEEP_READ_STRUCTURING_DISPATCH_RETRY_INTERVAL_MS,
      NATIVE_DEEP_READ_STRUCTURING_DISPATCH_RETRY_INTERVAL_MS,
    ]);
    expect(NATIVE_DEEP_READ_STRUCTURING_DISPATCH_RETRY_MAX).toBe(3);
  });

  it("整形批次初发加三次补发仍为503才停派，并等待另一条已在途调用收口", async () => {
    const segments = Array.from({ length: 18 }, (_, index) => ({
      startSec: index * 60,
      endSec: (index + 1) * 60,
    }));
    const base = makeGlmStructuringStub();
    const started: number[] = [];
    const invokeGlmStructuring = vi.fn(async (prompt: { system: string; user: string }) => {
      const rows = readRawSegmentsFromGlmPrompt(prompt.user);
      const firstStart = (rows[0]!.shots as Array<{ startSec: number }>)[0]!.startSec;
      started.push(firstStart);
      if (firstStart === 0) throw new Error("HTTP 503：服务器繁忙");
      await new Promise((resolve) => setTimeout(resolve, 25));
      return base(prompt);
    });
    const deps = makeRunnerDeps({
      postVertex: makeSuccessfulEpisodePostVertex(segments) as never,
      invokeGlmStructuring: invokeGlmStructuring as never,
    });

    await expect(runManhuaNativeDeepReadBatch({
      episodes: [{ episodeIndex: 1, resolveNodes: async () => [], segments, sourceDurationSec: 1080,
        cacheSourceDigest: "6".repeat(64) }],
      segmentCacheSeriesKey: "stop_after_three_dispatch_retries",
    }, deps)).rejects.toThrow("HTTP 503");

    expect(started.filter((start) => start === 0)).toHaveLength(4);
    expect(started.filter((start) => start === 540)).toHaveLength(1);
    expect(started.every(start => start === 0 || start === 540)).toBe(true);
    expect(deps.waitForRetry).toHaveBeenCalledTimes(3);
    // 整形失败只停后续整形派发；此前 Gemini 已通过的 18 片段缓存必须全部保留，供下次断点续学。
    expect(deps.writeSegmentCache).toHaveBeenCalledTimes(18);
    expect(vi.mocked(deps.writeSegmentCache).mock.calls.map(([entry]) => entry.segmentIndex))
      .toEqual(Array.from({ length: 18 }, (_, index) => index));
  });

  it("历史整形缓存读取503先退避三次，未确认付费结果前不派发新请求", async () => {
    const segments = Array.from({ length: 26 }, (_, index) => ({
      startSec: index * 60,
      endSec: (index + 1) * 60,
    }));
    const base = makeGlmStructuringStub();
    let firstBatchCacheReads = 0;
    const readStructuredBatchCache = vi.fn(async (input: { segmentIndexes: readonly number[] }) => {
      if (input.segmentIndexes[0] === 0) {
        firstBatchCacheReads += 1;
        throw new Error("gcs_stat_failed:503");
      }
      return null;
    });
    const invokeGlmStructuring = vi.fn(async (prompt: { system: string; user: string }) => {
      await new Promise((resolve) => setTimeout(resolve, 25));
      return base(prompt);
    });
    const deps = makeRunnerDeps({
      postVertex: makeSuccessfulEpisodePostVertex(segments) as never,
      readStructuredBatchCache: readStructuredBatchCache as never,
      invokeGlmStructuring: invokeGlmStructuring as never,
    });

    await expect(runManhuaNativeDeepReadBatch({
      episodes: [{ episodeIndex: 1, resolveNodes: async () => [], segments, sourceDurationSec: 1560,
        cacheSourceDigest: "8".repeat(64) }],
      segmentCacheSeriesKey: "retry_cache_read_then_stop",
    }, deps)).rejects.toThrow("gcs_stat_failed:503");

    expect(firstBatchCacheReads).toBe(4);
    expect(deps.waitForRetry).toHaveBeenCalledTimes(3);
    expect(invokeGlmStructuring).not.toHaveBeenCalled();
    // 旧尾批只读探测允许；终态失败后不得领取第三个新批次。
    expect(readStructuredBatchCache.mock.calls.some(([input]) => input.segmentIndexes[0] === 10 && input.segmentIndexes.length === 5)).toBe(false);
    expect(deps.writeSegmentCache).toHaveBeenCalledTimes(26);
  });

  it("整形证据落盘失败不可当网络抖动补发，避免重复付费", async () => {
    const segments = Array.from({ length: 4 }, (_, index) => ({
      startSec: index * 60,
      endSec: (index + 1) * 60,
    }));
    const base = makeGlmStructuringStub();
    const invokeGlmStructuring = vi.fn(async (prompt: { system: string; user: string }) => {
      const rows = readRawSegmentsFromGlmPrompt(prompt.user);
      const firstStart = (rows[0]!.shots as Array<{ startSec: number }>)[0]!.startSec;
      if (firstStart === 0) throw new GlmGatewayError("解析证据保存失败", [
        { gateway: "openrouter", model: "z-ai/glm-5.3", outcome: "evidence_persistence_failed" },
      ]);
      await new Promise((resolve) => setTimeout(resolve, 10));
      return base(prompt);
    });
    const deps = makeRunnerDeps({
      postVertex: makeSuccessfulEpisodePostVertex(segments) as never,
      invokeGlmStructuring: invokeGlmStructuring as never,
    });

    await expect(runManhuaNativeDeepReadBatch({
      episodes: [{ episodeIndex: 1, resolveNodes: async () => [], segments, sourceDurationSec: 240,
        cacheSourceDigest: "7".repeat(64) }],
      segmentCacheSeriesKey: "do_not_retry_evidence_persistence",
    }, deps)).rejects.toThrow("解析证据保存失败");

    expect(invokeGlmStructuring.mock.calls.filter(([prompt]) => {
      const rows = readRawSegmentsFromGlmPrompt((prompt as { user: string }).user);
      return (rows[0]!.shots as Array<{ startSec: number }>)[0]!.startSec === 0;
    })).toHaveLength(1);
    expect(deps.waitForRetry).not.toHaveBeenCalled();
  });

  it("Vertex 主线全合规也走 GLM，输入含本集全部分段卡且一份不丢", async () => {
    const invokeGlmStructuring = makeGlmStructuringStub();
    const deps = makeRunnerDeps({
      postVertex: makeSuccessfulEpisodePostVertex(twoSegmentEpisode.segments) as never,
      invokeGlmStructuring: invokeGlmStructuring as never,
    });
    await runManhuaNativeDeepReadBatch({ episodes: [twoSegmentEpisode] }, deps);

    // 1015 起两片均分双路：两批合起来含本集全部分段卡、一份不丢
    expect(invokeGlmStructuring).toHaveBeenCalledTimes(2);
    const sent = readAllRawSegmentsFromGlmCalls(invokeGlmStructuring.mock.calls);
    expect(sent).toHaveLength(2);
    expect(sent.map((row) => (row.shots as Array<{ startSec: number }>)[0]!.startSec)).toEqual([0, 60]);
    for (const [prompt] of invokeGlmStructuring.mock.calls) {
      expect((prompt as { system: string }).system).toContain("记录去重、信息取并集");
    }
  });

  it("九片按5+4并发整形成两张批次卡，再由代码确定性拼成整集", async () => {
    const segments = Array.from({ length: 9 }, (_, index) => ({
      startSec: index * 60,
      endSec: (index + 1) * 60,
    }));
    const invokeGlmStructuring = makeGlmStructuringStub();
    const deps = makeRunnerDeps({
      postVertex: makeSuccessfulEpisodePostVertex(segments) as never,
      invokeGlmStructuring: invokeGlmStructuring as never,
    });
    const result = await runManhuaNativeDeepReadBatch({
      episodes: [{
        episodeIndex: 1,
        resolveNodes: async () => [],
        segments,
        sourceDurationSec: 540,
        cacheSourceDigest: "9".repeat(64),
      }],
      segmentCacheSeriesKey: "hierarchy_9_segments",
    }, deps);

    expect(invokeGlmStructuring).toHaveBeenCalledTimes(2);
    const sent = invokeGlmStructuring.mock.calls.map(([prompt]) =>
      readRawSegmentsFromGlmPrompt((prompt as { user: string }).user));
    expect(sent.map((rows) => rows.length)).toEqual([5, 4]);
    expect((invokeGlmStructuring.mock.calls[0]![0] as { user: string }).user)
      .toContain('"segments":[{"segmentIndex":0');
    expect((invokeGlmStructuring.mock.calls[1]![0] as { user: string }).user)
      .toContain('"segments":[{"segmentIndex":5');
    // 1015 起先探查当前布局（2 次未命中），付费首发前各批再核一次缓存防重复付费（2 次）
    expect(deps.readStructuredBatchCache).toHaveBeenCalledTimes(4);
    expect(deps.writeStructuredBatchCache).toHaveBeenCalledTimes(2);
    expect(result.episodes[0]!.result.segmentCount).toBe(9);
    expect(result.episodes[0]!.result.attemptedSegments).toBe(9);
  });

  it("五片续跑可消费历史answer外壳批次缓存，并零付费恢复最终整形证据", async () => {
    const segments = Array.from({ length: 5 }, (_, index) => ({
      startSec: index * 60,
      endSec: (index + 1) * 60,
    }));
    const readStructuredBatchCache = vi.fn(async (input: {
      segmentIndexes: readonly number[];
      rawSegments: ReadonlyArray<Record<string, unknown>>;
    }) => JSON.stringify(input.segmentIndexes) === JSON.stringify([0, 1, 2, 3, 4]) ? {
      schemaVersion: 1 as const,
      frozenContractSha256: "f".repeat(64),
      seriesKey: "legacy_answer_envelope",
      sourceDigest: "6".repeat(64),
      episodeIndex: 1,
      segmentIndexes: [...input.segmentIndexes],
      inputDigest: "a".repeat(64),
      raw: {
        answer: JSON.stringify({ ...deterministicallyMergeNativeDeepReadRawSegments(input.rawSegments), ...validGeneratedAnalysisFixture }),
      },
      gateway: "openrouter" as const,
      model: "z-ai/glm-5.3",
      inputTokens: 1,
      outputTokens: 1,
      reasoningTokens: 1,
      costUsd: 0.01,
      savedAtIso: "2026-09-01T00:00:00.000Z",
      source: "formal" as const,
    } : null);
    const base = makeGlmStructuringStub();
    const invokeGlmStructuring = vi.fn(async (prompt: { system: string; user: string }) => ({
      ...(await base(prompt)),
      recoveredPaidEvidence: true,
      inputTokens: 52_412,
      outputTokens: 55_231,
      reasoningTokens: 6_043,
      costUsd: 0.31632024,
    }));
    const receipts: Array<{ route: string; status: string }> = [];
    const deps = makeRunnerDeps({
      postVertex: makeSuccessfulEpisodePostVertex(segments) as never,
      invokeGlmStructuring: invokeGlmStructuring as never,
      readStructuredBatchCache: readStructuredBatchCache as never,
    });

    const result = await runManhuaNativeDeepReadBatch({
      episodes: [{
        episodeIndex: 1,
        resolveNodes: async () => [],
        segments,
        sourceDurationSec: 300,
        cacheSourceDigest: "6".repeat(64),
      }],
      segmentCacheSeriesKey: "legacy_answer_envelope",
      onModelReceipt: (receipt) => { receipts.push(receipt); },
    }, deps);

    expect(readStructuredBatchCache).toHaveBeenCalledTimes(3);
    expect(invokeGlmStructuring).toHaveBeenCalledTimes(0);
    expect(deps.writeStructuredBatchCache).toHaveBeenCalledTimes(0);
    expect(receipts.filter((row) => row.route === NATIVE_DEEP_READ_GLM_STRUCTURING_ROUTE)).toEqual([]);
    expect(result.episodes[0]!.result.beatGrid).toHaveLength(60);
    expect(result.episodes[0]!.result.segmentCount).toBe(5);
  });

  it("六片已有旧五片整形缓存时只补最后一片，不为3+3重复付费", async () => {
    const segments = Array.from({ length: 6 }, (_, index) => ({
      startSec: index * 60,
      endSec: (index + 1) * 60,
    }));
    const readStructuredBatchCache = vi.fn(async (input: {
      segmentIndexes: readonly number[];
      rawSegments: ReadonlyArray<Record<string, unknown>>;
    }) => JSON.stringify(input.segmentIndexes) === JSON.stringify([0, 1, 2, 3, 4]) ? {
      schemaVersion: 1 as const,
      frozenContractSha256: "f".repeat(64),
      seriesKey: "legacy_answer_envelope",
      sourceDigest: "6".repeat(64),
      episodeIndex: 1,
      segmentIndexes: [...input.segmentIndexes],
      inputDigest: "a".repeat(64),
      raw: {
        answer: JSON.stringify({ ...deterministicallyMergeNativeDeepReadRawSegments(input.rawSegments), ...validGeneratedAnalysisFixture }),
      },
      gateway: "openrouter" as const,
      model: "z-ai/glm-5.3",
      inputTokens: 1,
      outputTokens: 1,
      reasoningTokens: 1,
      costUsd: 0.01,
      savedAtIso: "2026-09-01T00:00:00.000Z",
      source: "formal" as const,
    } : null);
    const base = makeGlmStructuringStub();
    const invokeGlmStructuring = vi.fn(async (prompt: { system: string; user: string }) => ({
      ...(await base(prompt)),
      recoveredPaidEvidence: true,
      inputTokens: 52_412,
      outputTokens: 55_231,
      reasoningTokens: 6_043,
      costUsd: 0.31632024,
    }));
    const receipts: Array<{ route: string; status: string }> = [];
    const deps = makeRunnerDeps({
      postVertex: makeSuccessfulEpisodePostVertex(segments) as never,
      invokeGlmStructuring: invokeGlmStructuring as never,
      readStructuredBatchCache: readStructuredBatchCache as never,
    });

    const result = await runManhuaNativeDeepReadBatch({
      episodes: [{
        episodeIndex: 1,
        resolveNodes: async () => [],
        segments,
        sourceDurationSec: 360,
        cacheSourceDigest: "6".repeat(64),
      }],
      segmentCacheSeriesKey: "legacy_answer_envelope",
      onModelReceipt: (receipt) => { receipts.push(receipt); },
    }, deps);

    expect(readStructuredBatchCache.mock.calls.some(([input]) => input.segmentIndexes.length === 5)).toBe(true);
    expect(invokeGlmStructuring).toHaveBeenCalledTimes(1);
    expect(readRawSegmentsFromGlmPrompt(invokeGlmStructuring.mock.calls[0]![0].user)).toHaveLength(1);
    expect(deps.writeStructuredBatchCache).toHaveBeenCalledTimes(1);
    expect(vi.mocked(deps.writeStructuredBatchCache).mock.calls[0]![0].segmentIndexes).toEqual([5]);
    expect(result.episodes[0]!.result.beatGrid).toHaveLength(72);
    expect(result.episodes[0]!.result.segmentCount).toBe(6);
  });

  it.each([false, true])("十二片完整缓存优先且零重复付费（新缓存=%s）", async currentComplete => {
    const segments = Array.from({ length: 12 }, (_, index) => ({
      startSec: index * 60,
      endSec: (index + 1) * 60,
    }));
    const readStructuredBatchCache = vi.fn(async (input: {
      segmentIndexes: readonly number[];
      rawSegments: ReadonlyArray<Record<string, unknown>>;
    }) => (currentComplete ? [6, 1].includes(input.segmentIndexes.length) : [5, 1].includes(input.segmentIndexes.length)) ? {
      schemaVersion: 1 as const,
      frozenContractSha256: "f".repeat(64),
      seriesKey: "legacy_answer_envelope",
      sourceDigest: "6".repeat(64),
      episodeIndex: 1,
      segmentIndexes: [...input.segmentIndexes],
      inputDigest: "a".repeat(64),
      raw: {
        answer: JSON.stringify({ ...deterministicallyMergeNativeDeepReadRawSegments(input.rawSegments), ...validGeneratedAnalysisFixture }),
      },
      gateway: "openrouter" as const,
      model: "z-ai/glm-5.3",
      inputTokens: 1,
      outputTokens: 1,
      reasoningTokens: 1,
      costUsd: 0.01,
      savedAtIso: "2026-09-01T00:00:00.000Z",
      source: "formal" as const,
    } : null);
    const base = makeGlmStructuringStub();
    const invokeGlmStructuring = vi.fn(async (prompt: { system: string; user: string }) => ({
      ...(await base(prompt)),
      recoveredPaidEvidence: true,
      inputTokens: 52_412,
      outputTokens: 55_231,
      reasoningTokens: 6_043,
      costUsd: 0.31632024,
    }));
    const receipts: Array<{ route: string; status: string }> = [];
    const deps = makeRunnerDeps({
      postVertex: makeSuccessfulEpisodePostVertex(segments) as never,
      invokeGlmStructuring: invokeGlmStructuring as never,
      readStructuredBatchCache: readStructuredBatchCache as never,
    });

    const result = await runManhuaNativeDeepReadBatch({
      episodes: [{
        episodeIndex: 1,
        resolveNodes: async () => [],
        segments,
        sourceDurationSec: 720,
        cacheSourceDigest: "6".repeat(64),
      }],
      segmentCacheSeriesKey: "legacy_answer_envelope",
      onModelReceipt: (receipt) => { receipts.push(receipt); },
    }, deps);

    expect(invokeGlmStructuring).not.toHaveBeenCalled();
    expect(deps.writeStructuredBatchCache).not.toHaveBeenCalled();
    expect(result.episodes[0]!.result.beatGrid).toHaveLength(144);
    expect(result.episodes[0]!.result.segmentCount).toBe(12);
  });

  it("九片5+4的两路GLM都返回answer外壳时仍生成完整整集卡", async () => {
    const segments = Array.from({ length: 9 }, (_, index) => ({
      startSec: index * 60,
      endSec: (index + 1) * 60,
    }));
    const base = makeGlmStructuringStub();
    const invokeGlmStructuring = vi.fn(async (prompt: { system: string; user: string }) => {
      const result = await base(prompt);
      return { ...result, raw: { answer: JSON.stringify(result.raw) } };
    });
    const deps = makeRunnerDeps({
      postVertex: makeSuccessfulEpisodePostVertex(segments) as never,
      invokeGlmStructuring: invokeGlmStructuring as never,
    });

    const result = await runManhuaNativeDeepReadBatch({
      episodes: [{
        episodeIndex: 1,
        resolveNodes: async () => [],
        segments,
        sourceDurationSec: 540,
        cacheSourceDigest: "5".repeat(64),
      }],
      segmentCacheSeriesKey: "answer_envelope_9_segments",
    }, deps);

    expect(invokeGlmStructuring).toHaveBeenCalledTimes(2);
    expect(deps.writeStructuredBatchCache).toHaveBeenCalledTimes(2);
    expect(result.episodes[0]!.result.beatGrid).toHaveLength(108);
    expect(result.episodes[0]!.result.segmentCount).toBe(9);
  });

  it("0916 观察锁失败按原稿恢复，两个批次各调用一次", async () => {
    const segments = Array.from({ length: 9 }, (_, index) => ({ startSec: index * 60, endSec: (index + 1) * 60 }));
    const base = makeGlmStructuringStub();
    const seen: Array<{ segs: string; callId?: string; gatewayOrder?: readonly string[]; temperature?: number }> = [];
    let badLeft = 2; // 第二路 5,6,7,8：前两次交坏卷，第三次换档才交好卷
    const invokeGlmStructuring = vi.fn(async (prompt: { system: string; user: string }, _signal: unknown, context: { callId?: string; gatewayOrder?: readonly string[]; temperature?: number }) => {
      const result = await base(prompt);
      const rows = readRawSegmentsFromGlmPrompt(prompt.user);
      const firstStart = Math.min(...rows.flatMap((r) => ((r as { shots?: Array<{ startSec: number }> }).shots || []).map((s) => Number(s.startSec))));
      const segs = firstStart < 300 ? "0,1,2,3,4" : "5,6,7,8";
      seen.push({ segs, callId: context?.callId, gatewayOrder: context?.gatewayOrder, temperature: context?.temperature });
      const gateway = context?.gatewayOrder?.[0] ?? "plan_bj_qwen";
      if (segs === "5,6,7,8" && badLeft > 0) {
        badLeft -= 1;
        const shots = (result.raw.shots as Array<Record<string, unknown>>).map((s, i) => i === 0 ? { ...s, hintZh: "被模型改写过的观察" } : s);
        return { ...result, gateway, raw: { ...result.raw, shots } };
      }
      return { ...result, gateway };
    });
    const receipts: Array<Record<string, unknown>> = [];
    const deps = makeRunnerDeps({
      postVertex: makeSuccessfulEpisodePostVertex(segments) as never,
      invokeGlmStructuring: invokeGlmStructuring as never,
    });
    const result = await runManhuaNativeDeepReadBatch({
      episodes: [{ episodeIndex: 7, resolveNodes: async () => [], segments, sourceDurationSec: 540, cacheSourceDigest: "7".repeat(64) }],
      segmentCacheSeriesKey: "lock_retry_9_segments",
      onModelReceipt: (receipt) => { receipts.push(receipt as unknown as Record<string, unknown>); },
    }, deps);
    expect(invokeGlmStructuring).toHaveBeenCalledTimes(2);
    expect(seen.filter(row => row.segs === "5,6,7,8")).toHaveLength(1);
    expect(deps.writeStructuredBatchCache).toHaveBeenCalledTimes(2);
    expect(receipts.filter(row => row.route === "structuring_retry_pending")).toHaveLength(0);
    expect(JSON.stringify(result)).not.toContain("被模型改写过的观察");
    expect(result.episodes[0]!.result.segmentCount).toBe(9);
  });

  it("0916 GLM 漏掉音轨分析总结 → 按 chunkIndex 从分片原稿补回，一次整形即入库", async () => {
    const segments = Array.from({ length: 3 }, (_, index) => ({ startSec: index * 60, endSec: (index + 1) * 60 }));
    const base = makeGlmStructuringStub();
    let calls = 0;
    const invokeGlmStructuring = vi.fn(async (prompt: { system: string; user: string }, _s: unknown, context: { temperature?: number }) => {
      const result = await base(prompt); calls += 1;
      if (calls === 1) {
        const raw = JSON.parse(JSON.stringify(result.raw)) as Record<string, unknown>;
        for (const chunk of raw.audioResolution as Array<{ analysis: Record<string, unknown> }>) { delete chunk.analysis.reusableAudioZh; delete chunk.analysis.genAudioHintZh; }
        return { ...result, gateway: "openrouter", raw };
      }
      // 第二个并发批次也是首发，不是第一批的重试。
      expect(context.temperature).toBe(0.7);
      return { ...result, gateway: "openrouter" };
    });
    const receipts: Array<Record<string, unknown>> = [];
    const deps = makeRunnerDeps({ postVertex: makeSuccessfulEpisodePostVertex(segments) as never, invokeGlmStructuring: invokeGlmStructuring as never });
    const result = await runManhuaNativeDeepReadBatch({
      episodes: [{ episodeIndex: 9, resolveNodes: async () => [], segments, sourceDurationSec: 180, cacheSourceDigest: "9".repeat(64) }],
      segmentCacheSeriesKey: "schema_retry",
      onModelReceipt: (receipt) => { receipts.push(receipt as unknown as Record<string, unknown>); },
    }, deps);
    expect(invokeGlmStructuring).toHaveBeenCalledTimes(2);
    expect(receipts.some((row) => row.route === "structuring_retry_pending")).toBe(false);
    expect(result.episodes[0]!.result.segmentCount).toBe(3);
  });

  it("0907 整形输出整份漏掉 keyMoments（b28ec016fa44 第 1 集实弹）→ 从读片稿确定性补回，不重整形，回执打进进度行", async () => {
    const segments = Array.from({ length: 3 }, (_, index) => ({ startSec: index * 60, endSec: (index + 1) * 60 }));
    const postVertex = vi.fn(async (body: unknown) => {
      const fileUri = (body as { contents: Array<{ parts: Array<{ fileData?: { fileUri: string } }> }> }).contents[0]!.parts[0]!.fileData!.fileUri;
      const segmentIndex = Number(/seg-(\d+)/.exec(fileUri)?.[1]);
      const segment = segments[segmentIndex]!;
      const payload = makeSegmentPayload({ segmentIndex, startSec: segment.startSec, endSec: segment.endSec });
      // 每段两条重点时刻，全片绝对秒（与镜头同一坐标系；生产证据 seg2 给的就是 583.4 这种绝对秒）
      payload.keyMoments = [
        { atSec: segment.startSec + 10.5, kindZh: "剧情", noteZh: `第${segmentIndex + 1}段冲突升级` },
        { atSec: segment.startSec + 40, kindZh: "情绪", noteZh: `第${segmentIndex + 1}段情绪峰值` },
      ];
      return geminiResponse(payload);
    });
    const base = makeGlmStructuringStub();
    const invokeGlmStructuring = vi.fn(async (prompt: { system: string; user: string }) => {
      const result = await base(prompt);
      const raw = JSON.parse(JSON.stringify(result.raw)) as Record<string, unknown>;
      delete raw.keyMoments;
      return { ...result, gateway: "openrouter", raw };
    });
    const receipts: Array<Record<string, unknown>> = [];
    const deps = makeRunnerDeps({ postVertex: postVertex as never, invokeGlmStructuring: invokeGlmStructuring as never });
    const result = await runManhuaNativeDeepReadBatch({
      episodes: [{ episodeIndex: 1, resolveNodes: async () => [], segments, sourceDurationSec: 180, cacheSourceDigest: "b".repeat(64) }],
      segmentCacheSeriesKey: "keymoments_backfill",
      onModelReceipt: (receipt) => { receipts.push(receipt as unknown as Record<string, unknown>); },
    }, deps);
    // 漏键不算坏输出：三片均分两批（2+1），每批一次整形就过，不烧第二发
    expect(invokeGlmStructuring).toHaveBeenCalledTimes(2);
    expect(glmCallFirstStarts(invokeGlmStructuring.mock.calls)).toEqual([0, 120]);
    expect(receipts.some((row) => row.route === "structuring_retry_pending")).toBe(false);
    const backfills = receipts.filter((row) => row.route === "structuring_keymoments_backfilled").map((row) => String(row.model));
    expect(backfills).toHaveLength(2);
    expect(backfills.some((model) => model.includes("第1—2片") && model.includes("从读片稿补回 4 条"))).toBe(true);
    expect(backfills.some((model) => model.includes("第3—3片") && model.includes("从读片稿补回 2 条"))).toBe(true);
    const episode = result.episodes[0]!.result;
    expect(episode.segmentCount).toBe(3);
    expect((episode.keyMoments ?? []).map((row) => row.atSec)).toEqual([10.5, 40, 70.5, 100, 130.5, 160]);
  });

  it("0907 审查：整形输出里格式坏的重点时刻（atSec 字符串 / 缺 noteZh）当缺，用输入稿同键顶上，免得集卡 schema 把整批 catch 成空", () => {
    const rows = [{ keyMoments: [{ atSec: 12.5, kindZh: "剧情", noteZh: "输入稿" }, { atSec: 30, kindZh: "情绪", noteZh: "输入稿 2" }] }];
    const structured = { shots: [], keyMoments: [{ atSec: "12.5", kindZh: "剧情", noteZh: "字符串秒位" }, { atSec: 30, kindZh: "情绪" }] };
    const fixed = repairNativeDeepReadStructuredKeyMoments(structured, rows);
    expect(fixed.backfilled).toBe(2);
    expect(fixed.raw.keyMoments).toEqual([{ atSec: 12.5, kindZh: "剧情", noteZh: "输入稿" }, { atSec: 30, kindZh: "情绪", noteZh: "输入稿 2" }]);
    expect(nativeDeepReadSegmentSchema.safeParse({ ...makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60 }), keyMoments: fixed.raw.keyMoments }).success).toBe(true);
  });

  it("0907 审查：整形输出与读片稿都没有重点时刻（单段集三档全空）→ 按剧情镜中点造兜底，不让整集烧完再死", () => {
    const payload = makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 300, keyMomentsOverride: [] });
    const structured = { ...payload, shots: [{ startSec: 0, endSec: 5, evidenceRole: "non_story_ad" }, ...(payload.shots as Array<Record<string, unknown>>)] };
    const fixed = repairNativeDeepReadStructuredKeyMoments(structured, [payload]);
    expect(fixed.synthesized).toBeGreaterThan(0);
    expect(fixed.synthesized).toBeLessThanOrEqual(12);
    expect(fixed.total).toBe(fixed.synthesized);
    for (const moment of fixed.raw.keyMoments as Array<{ atSec: number; kindZh: string; noteZh: string }>) {
      expect(moment.kindZh).toBe("剧情");
      expect(moment.atSec).toBeGreaterThanOrEqual(5); // 广告镜不取
      expect(moment.atSec).toBeLessThan(300);
      expect(moment.noteZh.length).toBeGreaterThan(0);
    }
  });

  it("0907 整形输出只保留部分 keyMoments → 缺的补回、已有的原样保留（按 0.1 秒 + 类型去重）", () => {
    const rows = [
      { keyMoments: [{ atSec: 3.2, kindZh: "切镜", noteZh: "输入稿 A" }, { atSec: 15.6, kindZh: "剧情", noteZh: "输入稿 B" }] },
      { keyMoments: [{ atSec: 291.5, kindZh: "剧情", noteZh: "输入稿 C" }, { atSec: "bad", kindZh: "剧情", noteZh: "非法秒位不补" }] },
    ];
    const structured = { shots: [], keyMoments: [{ atSec: 15.6, kindZh: "剧情", noteZh: "整形保留的 B（说明改写过）" }] };
    const fixed = repairNativeDeepReadStructuredKeyMoments(structured, rows);
    expect(fixed.backfilled).toBe(2);
    expect(fixed.total).toBe(3);
    expect((fixed.raw.keyMoments as Array<{ atSec: number; noteZh: string }>).map((row) => `${row.atSec}:${row.noteZh}`))
      .toEqual(["3.2:输入稿 A", "15.6:整形保留的 B（说明改写过）", "291.5:输入稿 C"]);
    // 输出齐全时原样返回同一个对象
    const intact = repairNativeDeepReadStructuredKeyMoments(fixed.raw, rows);
    expect(intact.backfilled).toBe(0);
    expect(intact.raw).toBe(fixed.raw);
  });

  it("0916 坏缓存按原稿恢复，保留原缓存且不再整形", async () => {
    const segments = Array.from({ length: 3 }, (_, index) => ({ startSec: index * 60, endSec: (index + 1) * 60 }));
    const base = makeGlmStructuringStub();
    const invokeGlmStructuring = vi.fn(async (prompt: { system: string; user: string }) => ({ ...(await base(prompt)), gateway: "plan_bj_qwen" }));
    const readStructuredBatchCache = vi.fn(async (input: { rawSegments: ReadonlyArray<Record<string, unknown>> }) => {
      const good = await base({ system: "", user: `分段卡 JSON：${JSON.stringify(input.rawSegments)}` });
      const shots = (good.raw.shots as Array<Record<string, unknown>>).map((s, i) => i === 0 ? { ...s, hintZh: "坏缓存改写的观察" } : s);
      return { schemaVersion: 1 as const, frozenContractSha256: "x", seriesKey: "s", sourceDigest: "3".repeat(64), episodeIndex: 3, segmentIndexes: [0, 1, 2],
        inputDigest: "d", raw: { ...good.raw, shots }, gateway: "plan_bj_qwen", model: "qwen3.8-max", inputTokens: 1, outputTokens: 1, reasoningTokens: 0, costUsd: 0, savedAtIso: new Date().toISOString(), source: "formal" as const };
    });
    const deps = makeRunnerDeps({
      postVertex: makeSuccessfulEpisodePostVertex(segments) as never,
      invokeGlmStructuring: invokeGlmStructuring as never,
      readStructuredBatchCache: readStructuredBatchCache as never,
    });
    const result = await runManhuaNativeDeepReadBatch({
      episodes: [{ episodeIndex: 3, resolveNodes: async () => [], segments, sourceDurationSec: 180, cacheSourceDigest: "3".repeat(64) }],
      segmentCacheSeriesKey: "bad_cache_delete",
    }, deps);
    const removed = vi.mocked(deps.remove).mock.calls.map(([input]) => (input as { objectName: string }).objectName);
    expect(removed.some((name) => /native-structuring-cache\/bad_cache_delete\/.*\/ep-003\/segments-0-1-2\/.*\.json$/.test(name))).toBe(false);
    expect(invokeGlmStructuring).not.toHaveBeenCalled();
    expect(deps.writeStructuredBatchCache).not.toHaveBeenCalled();
    expect(result.episodes[0]!.result.segmentCount).toBe(3);
  });

  it("命中GCS缓存的批次不重跑，只补未缓存批次；整集由代码拼接", async () => {
    const segments = Array.from({ length: 9 }, (_, index) => ({
      startSec: index * 60,
      endSec: (index + 1) * 60,
    }));
    const readStructuredBatchCache = vi.fn(async (input: {
      segmentIndexes: readonly number[];
      rawSegments: ReadonlyArray<Record<string, unknown>>;
    }) => (
      JSON.stringify(input.segmentIndexes) === JSON.stringify([0, 1, 2, 3, 4])
    ) ? {
          schemaVersion: 1 as const,
          frozenContractSha256: "f".repeat(64),
          seriesKey: "hierarchy_cache_hit",
          sourceDigest: "8".repeat(64),
          episodeIndex: 1,
          segmentIndexes: [...input.segmentIndexes],
          inputDigest: "a".repeat(64),
          raw: { ...deterministicallyMergeNativeDeepReadRawSegments(input.rawSegments), ...validGeneratedAnalysisFixture },
          gateway: "openrouter" as const,
          model: "z-ai/glm-5.3",
          inputTokens: 1,
          outputTokens: 1,
          reasoningTokens: 1,
          costUsd: 0.01,
          savedAtIso: "2026-09-01T00:00:00.000Z",
          source: "manual_import" as const,
        }
      : null);
    const invokeGlmStructuring = makeGlmStructuringStub();
    const deps = makeRunnerDeps({
      postVertex: makeSuccessfulEpisodePostVertex(segments) as never,
      invokeGlmStructuring: invokeGlmStructuring as never,
      readStructuredBatchCache: readStructuredBatchCache as never,
    });
    const result = await runManhuaNativeDeepReadBatch({
      episodes: [{
        episodeIndex: 1,
        resolveNodes: async () => [],
        segments,
        sourceDurationSec: 540,
        cacheSourceDigest: "8".repeat(64),
      }],
      segmentCacheSeriesKey: "hierarchy_cache_hit",
    }, deps);

    // 9 片＝[0..4]+[5..8]；第一批命中缓存，只补第二批。
    expect(readStructuredBatchCache).toHaveBeenCalledTimes(3);
    expect(invokeGlmStructuring).toHaveBeenCalledTimes(1);
    expect(invokeGlmStructuring.mock.calls.map(([prompt]) =>
      readRawSegmentsFromGlmPrompt((prompt as { user: string }).user).length)).toEqual([4]);
    expect(deps.writeStructuredBatchCache).toHaveBeenCalledTimes(1);
    // 没有整集级 GLM 证据：报告导出必须走分段卡拼装，不许指向某一半批次卡
    expect(result.episodes[0]!.result.glmEvidence).toBeUndefined();
  });

  it("整形缓存缺失但永久付费证据恢复时不重记用量、不发模型回执，并补写结构缓存", async () => {
    const harness=realStructuringHarness();
    const receipts:Array<{route:string;status:string}>=[];
    const deps=makeRunnerDeps({postVertex:makeSuccessfulEpisodePostVertex(twoSegmentEpisode.segments) as never,invokeGlmStructuring:harness.invoke as never});
    const input={episodes:[{...twoSegmentEpisode,cacheSourceDigest:"7".repeat(64)}],segmentCacheSeriesKey:"glm_recovery"};
    await runManhuaNativeDeepReadBatch(input,deps);
    // 两片沿既有双路拆成两个单片批次；先证明真实付费生产者各只调用一次。
    expect(harness.calls.map(row=>row.first)).toEqual([0,60]);
    const savedBefore=harness.saved.length;
    vi.mocked(deps.writeStructuredBatchCache).mockClear();
    const result=await runManhuaNativeDeepReadBatch({...input,onModelReceipt:receipt=>{receipts.push(receipt);}},deps);
    expect(harness.calls.map(row=>row.first)).toEqual([0,60]); // 恢复没有新增网关调用。
    expect(harness.saved).toHaveLength(savedBefore); // request/raw/parsed全部复用。
    expect(result.usage).toMatchObject({inputTokens:200_000,outputTokens:5_000});
    expect(result.usage.costCny).toBeCloseTo(2.1,8);
    expect(receipts.filter(row=>row.route===NATIVE_DEEP_READ_GLM_STRUCTURING_ROUTE)).toEqual([]);
    expect(deps.writeStructuredBatchCache).toHaveBeenCalledTimes(2);
    expect(deps.writeStructuredBatchCache).toHaveBeenCalledWith(expect.objectContaining({inputTokens:10,outputTokens:10,costUsd:0.01,evidence:expect.objectContaining({parsed:expect.any(Object)})}));
    expect(result.episodes[0]!.result.glmEvidence).toBeUndefined(); // 两批保留各自证据，不冒充整集单发。
  });

  it("两条GLM供应商因网络与HTTP故障全败时补发三次，仍失败则停止而不伪造本地整形", async () => {
    const temperaturesByBatch = new Map<number, number[]>();
    const invokeGlmStructuring = vi.fn(async (prompt: { user: string }, _signal: unknown, context: { temperature?: number }) => {
      const rows = readRawSegmentsFromGlmPrompt(prompt.user);
      const startSec = Number((rows[0]!.shots as Array<{ startSec: number }>)[0]!.startSec);
      const temperatures = temperaturesByBatch.get(startSec) ?? [];
      temperatures.push(context.temperature!);
      temperaturesByBatch.set(startSec, temperatures);
      throw new GlmGatewayError("两档失败", [
        { gateway: "evolink_glm", model: "glm-5.3", outcome: "network_error" },
        { gateway: "openrouter", model: "z-ai/glm-5.3", outcome: "http_error" },
      ]);
    });
    const deps = makeRunnerDeps({
      postVertex: makeSuccessfulEpisodePostVertex(twoSegmentEpisode.segments) as never,
      invokeGlmStructuring: invokeGlmStructuring as never,
    });
    await expect(runManhuaNativeDeepReadBatch({ episodes: [twoSegmentEpisode] }, deps))
      .rejects.toThrow("两档失败");
    // 两个并发批次各首发一次、传输失败补发三次。
    expect(invokeGlmStructuring).toHaveBeenCalledTimes(8);
    expect(deps.waitForRetry).toHaveBeenCalledTimes(6);
    expect(Array.from(temperaturesByBatch.keys()).sort((a, b) => a - b)).toEqual([0, 60]);
    for (const temperatures of Array.from(temperaturesByBatch.values())) {
      expect(temperatures).toEqual([0.7, 0.7, 0.65, 0.6]);
    }
    expect(deps.writeStructuredBatchCache).not.toHaveBeenCalled();
  });

  it("供应商已交卷后解析证据落盘失败时关闭式停止，不用本地fallback掩盖", async () => {
    const failure = new GlmGatewayError("整集GLM解析证据保存失败", [
      { gateway: "evolink_glm", model: "glm-5.3", outcome: "ok" },
    ], { inputTokens: 100, outputTokens: 20, reasoningTokens: 5, costUsd: 0.01 });
    const invokeGlmStructuring = vi.fn(async () => { throw failure; });
    const deps = makeRunnerDeps({
      postVertex: makeSuccessfulEpisodePostVertex(twoSegmentEpisode.segments) as never,
      invokeGlmStructuring: invokeGlmStructuring as never,
    });
    await expect(runManhuaNativeDeepReadBatch({ episodes: [twoSegmentEpisode] }, deps))
      .rejects.toBe(failure);
    // 两片双路两批各首发一次；交卷后落盘失败不补发、不本地fallback
    expect(invokeGlmStructuring).toHaveBeenCalledTimes(2);
    expect(glmCallFirstStarts(invokeGlmStructuring.mock.calls)).toEqual([0, 60]);
    expect(deps.writeStructuredBatchCache).not.toHaveBeenCalled();
  });

  /**
   * 造一份「3 项不合标准但不撞硬门」的段卡：
   * 丢 classification（classification_thin）+ 空 beatStructureZh（empty_beat_structure）
   * + 一个空 actionZh（empty_action）＝ 恰好 3 项。
   */
  function makeThreeFailurePayload(input: { segmentIndex: number; startSec: number; endSec: number }) {
    // 家族计项（0830 晚）：同家族只算 1 项，所以必须命中三个**不同家族**——
    // 音轨（audio_track_thin）+ 结构（classification_thin/empty_beat_structure）+ 镜头（empty_action）
    const raw = makeSegmentPayload({ ...input, audioTrackOverride: 1 }) as Record<string, unknown>;
    // 五键必须齐全（那是硬门，删掉只会变成 1 项直接放行），这里只让维度「薄」：
    // 仅一维有值 → classification_thin 是 advisory，不是硬门。
    raw.classification = {
      emotionTagsZh: ["紧绷"],
      narrativeFeatureTagsZh: [],
      performanceTagsZh: [],
      audiovisualTagsZh: [],
      audienceExperienceTagsZh: [],
    };
    raw.beatStructureZh = "";
    const shots = raw.shots as Array<Record<string, unknown>>;
    shots[0]!.actionZh = "";
    return raw;
  }

  /**
   * 0831 实弹改判：音轨类不再计入重试家族，所以这份原本「三项」的 payload
   * 现在只剩镜头＋结构两家族，落在重试线（3 项）之下——不重试，两段共两次调用。
   *
   * 改判依据是实弹而非推理：三次重试全因「音轨仅 1 段，低于建议地板 2；
   * 声音事件仅 3 条，低于建议地板 14」被拒，烧掉 ¥9.75，而音轨本来就只有一段。
   * 「三项线」本身没有放宽，变的是哪些项有资格计入。
   */
  it("声音数量不凑数，但缺必填正文仍重试", async () => {
    const postVertex = vi.fn()
      .mockResolvedValueOnce(geminiResponse(makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60 })))
      .mockResolvedValueOnce(geminiResponse(makeThreeFailurePayload({ segmentIndex: 1, startSec: 60, endSec: 120 })))
      .mockResolvedValueOnce(geminiResponse(makeSegmentPayload({ segmentIndex: 1, startSec: 60, endSec: 120 })));
    const invokeGlmStructuring = makeGlmStructuringStub();
    const deps = makeRunnerDeps({
      postVertex: postVertex as never,
      invokeGlmStructuring: invokeGlmStructuring as never,
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    try {
      await runManhuaNativeDeepReadBatch({ episodes: [twoSegmentEpisode] }, deps);
      // 镜头＋结构＝2 家族 < 3 项线 → 不重试（2 段各一次）
      expect(postVertex).toHaveBeenCalledTimes(3);
      // 1015 起两片均分双路：两批输入合起来核对
      const sent = readAllRawSegmentsFromGlmCalls(invokeGlmStructuring.mock.calls);
      // 两段都直接入库，没有被标记版
      expect(sent).toHaveLength(2);
      expect(sent.filter((row) => row.gateMarked === true)).toHaveLength(0);
    } finally {
      warn.mockRestore();
      info.mockRestore();
    }
  });

  it("截断段缺必填正文同样重试，完整下一发才消费", async () => {
    // 截断段必然同时命中 classification_thin + empty_beat_structure + empty_action 类
    // ＝恰好 3 项；不豁免就会重试，而重试大概率仍截断 → 梯度耗尽 → 整集抛错。
    const postVertex = vi.fn()
      .mockResolvedValueOnce(geminiResponse(makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60 })))
      .mockResolvedValueOnce(geminiResponse(
        makeThreeFailurePayload({ segmentIndex: 1, startSec: 60, endSec: 120 }),
        { finishReason: "MAX_TOKENS" },
      ))
      .mockResolvedValueOnce(geminiResponse(makeSegmentPayload({ segmentIndex: 1, startSec: 60, endSec: 120 })));
    const invokeGlmStructuring = makeGlmStructuringStub();
    const deps = makeRunnerDeps({
      postVertex: postVertex as never,
      invokeGlmStructuring: invokeGlmStructuring as never,
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    try {
      await runManhuaNativeDeepReadBatch({ episodes: [twoSegmentEpisode] }, deps);
      // 🔴 关键断言：截断段不重买，只打 2 发
      expect(postVertex).toHaveBeenCalledTimes(3);
      const sent = readAllRawSegmentsFromGlmCalls(invokeGlmStructuring.mock.calls);
      expect(sent).toHaveLength(2);
      expect(sent[1]!.truncated).not.toBe(true);
    } finally {
      warn.mockRestore();
      info.mockRestore();
    }
  });

  it("必填证据不合格即重跑，数值容差固定30%（1008 用户令）", async () => {
    // 造 2 项：音轨 1 段（地板 5，偏差 80%）+ 声音事件 1 条（地板 5，偏差 80%）
    // 60 秒段的地板：音轨 max(1,ceil(60/60))=1 ⇒ 需要更长的段才能压出偏差，
    // 故直接用 audioTrackOverride 制造，并断言「重跑发生」这一行为本身。
    const thin = makeSegmentPayload({
      segmentIndex: 1, startSec: 60, endSec: 120, audioTrackOverride: 1,
    }) as Record<string, unknown>;
    thin.beatStructureZh = "";
    const shots = thin.shots as Array<Record<string, unknown>>;
    shots[0]!.actionZh = "";
    const postVertex = vi.fn()
      .mockResolvedValueOnce(geminiResponse(makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60 })))
      .mockResolvedValueOnce(geminiResponse(thin))
      .mockResolvedValueOnce(geminiResponse(makeSegmentPayload({ segmentIndex: 1, startSec: 60, endSec: 120 })));
    const deps = makeRunnerDeps({
      postVertex: postVertex as never,
      invokeGlmStructuring: makeGlmStructuringStub() as never,
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    try {
      await runManhuaNativeDeepReadBatch({ episodes: [twoSegmentEpisode] }, deps);
      // 常量本身是看守重点：改动它即改变重买行为
      expect(NATIVE_DEEP_READ_GATE_DEVIATION_RETRY_RATIO).toBe(0.30);
      // 🔒 白名单看守（用户 0830 晚圈定）：音轨段数与镜头覆盖进 20% 判据，
      // 声音事件条数（≈音轨长度密度）不进——安静段落天然少，不该为此重买。
      expect(NATIVE_DEEP_READ_GATE_DEVIATION_RETRY_CODES.has("audio_track_thin")).toBe(true);
      expect(NATIVE_DEEP_READ_GATE_DEVIATION_RETRY_CODES.has("coverage_tail_gap")).toBe(true);
      expect(NATIVE_DEEP_READ_GATE_DEVIATION_RETRY_CODES.has("audio_cue_thin")).toBe(false);
    } finally {
      warn.mockRestore();
      info.mockRestore();
    }
  });

  it("最后一片超过72秒证据段跑满五档后选择原稿整形", async () => {
    // 0920 上限 60 + 容差 20% ⇒ 72 秒线。段长放到 90 秒，第2段首发把整 90 秒当成一个镜头
    // （90 > 72 必拒），覆盖仍然完整，尾片不享受任何特例。
    const segments = [{ startSec: 0, endSec: 90 }, { startSec: 90, endSec: 180 }];
    const markedFirst = makeSegmentPayload({
      segmentIndex: 1, startSec: 90, endSec: 180, shotCountOverride: 1,
    });
    const postVertex = vi.fn()
      .mockResolvedValueOnce(geminiResponse(makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 90 })))
      .mockResolvedValue(geminiResponse(markedFirst));
    const invokeGlmStructuring = makeGlmStructuringStub();
    const deps = makeRunnerDeps({
      postVertex: postVertex as never,
      invokeGlmStructuring: invokeGlmStructuring as never,
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    try {
      await runManhuaNativeDeepReadBatch({ episodes: [{ ...twoSegmentEpisode, segments, sourceDurationSec: 180 }] }, deps);
      // 两片双路各一批；第2片批次用选中的原稿整形
      expect(invokeGlmStructuring).toHaveBeenCalledTimes(2);
      expect(readAllRawSegmentsFromGlmCalls(invokeGlmStructuring.mock.calls)[1]!.shots).toEqual(markedFirst.shots);
      // 第1片一发过 + 第2片五档全撞 72 秒线 ⇒ 6 发、4 次降温等待
      expect(postVertex).toHaveBeenCalledTimes(6);
      expect(deps.waitForRetry).toHaveBeenCalledTimes(4);
      expect(deps.selectAttemptWithQwen).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
      info.mockRestore();
    }
  });

  it("STOP覆盖6.7%即使缺classification也重试；拒因传到下一发并保留首发证据", async () => {
    const episode = { ...twoSegmentEpisode, segments: [{ startSec: 0, endSec: 300 }], sourceDurationSec: 300 };
    const incomplete = makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 20 });
    delete incomplete.classification;
    const healthy = makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 300 });
    const postVertex = vi.fn().mockResolvedValueOnce(geminiResponse(incomplete)).mockResolvedValueOnce(geminiResponse(healthy));
    const invokeGlmStructuring = makeGlmStructuringStub();
    const deps = makeRunnerDeps({ postVertex: postVertex as never, invokeGlmStructuring: invokeGlmStructuring as never });
    await runManhuaNativeDeepReadBatch({ episodes: [episode] }, deps);
    expect(postVertex).toHaveBeenCalledTimes(2);
    expect(deps.waitForRetry).toHaveBeenCalledTimes(1);
    const retryBody = postVertex.mock.calls[1]![0] as { contents: Array<{ parts: Array<{ text?: string }> }> };
    expect(retryBody.contents[0]!.parts[1]!.text).toContain("画面时间轴未记录20–300秒");
    const sent = readRawSegmentsFromGlmPrompt(invokeGlmStructuring.mock.calls[0]![0].user);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.shots).toEqual(healthy.shots);
  });

  it("MAX_TOKENS非空原稿进入整形，完全无镜头结构仍停止", async () => {
    const episode = { ...twoSegmentEpisode, cacheSourceDigest: "a".repeat(64), segments: [{ startSec: 0, endSec: 60 }], sourceDurationSec: 60 };
    const incomplete = makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 20 });
    for (const raw of [incomplete, { ...incomplete, shots: "不是数组" }]) {
      const deps = makeRunnerDeps({ postVertex: vi.fn().mockResolvedValue(geminiResponse(raw, { finishReason: "MAX_TOKENS" })) });
      const run = runManhuaNativeDeepReadBatch({ episodes: [episode], segmentCacheSeriesKey: "strict-regression" }, deps);
      if (Array.isArray(raw.shots)) await run;
      else await expect(run).rejects.toThrow();
      expect(deps.postVertex).toHaveBeenCalledTimes(5);
      expect(deps.waitForRetry).toHaveBeenCalledTimes(4);
      expect(deps.selectAttemptWithQwen).not.toHaveBeenCalled();
      expect(deps.invokeGlmStructuring).toHaveBeenCalledTimes(Array.isArray(raw.shots) ? 1 : 0);
      expect(deps.writeParsedAttemptEvidence).toHaveBeenCalledTimes(5);
    }
  });

  it("带 truncated 标记的分段卡照样进 GLM 输入，不在装配前被丢弃", async () => {
    const truncatedRaw = {
      ...makeSegmentPayload({ segmentIndex: 1, startSec: 60, endSec: 120 }),
      truncated: true,
      advisories: [{ code: "audio_track_thin", detailZh: "音轨仅 1 段" }],
    };
    const postVertex = vi.fn(async (body: unknown) => {
      const fileUri = (body as {
        contents: Array<{ parts: Array<{ fileData?: { fileUri: string } }> }>;
      }).contents[0]!.parts[0]!.fileData!.fileUri;
      const segmentIndex = Number(/seg-(\d+)/.exec(fileUri)?.[1]);
      return geminiResponse(segmentIndex === 1
        ? truncatedRaw
        : makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60 }));
    });
    const invokeGlmStructuring = makeGlmStructuringStub();
    const deps = makeRunnerDeps({
      postVertex: postVertex as never,
      invokeGlmStructuring: invokeGlmStructuring as never,
    });
    await runManhuaNativeDeepReadBatch({ episodes: [twoSegmentEpisode] }, deps);

    // 两片双路各一批，合起来两份都进 GLM 输入
    expect(invokeGlmStructuring).toHaveBeenCalledTimes(2);
    const sent = readAllRawSegmentsFromGlmCalls(invokeGlmStructuring.mock.calls);
    expect(sent).toHaveLength(2);
    expect(sent[1]!.truncated).toBe(true);
    expect(sent[1]!.advisories).toEqual([{ code: "audio_track_thin", detailZh: "音轨仅 1 段" }]);
  });

  /**
   * 0830 用户拍板：「一個差六秒就給我鋸掉」——2817 秒的整集，GLM 合并少了 6 秒
   * （0.2%），旧代码先重整一发（多烧一次 GLM），过了覆盖又倒在音轨完整性上，
   * 整集判死：10 片视觉证据全好、钱全花完，一片都没入库。
   * 集级门禁与带拒因重整**双双拿掉**，GLM 出什么就入什么。本测试看守这条。
   */
  it("GLM 合并后尾部空 6 秒且弄丢一段音轨，照常入库且每批只调用一次 GLM（0830 集级门禁已拿掉）", async () => {
    const base = makeGlmStructuringStub();
    const invokeGlmStructuring = vi.fn(async (prompt: { system: string; user: string }) => {
      const out = await base(prompt);
      const raw = out.raw as {
        shots: Array<Record<string, unknown>>;
        audioResolution: Array<Record<string, unknown>>;
      };
      const tailEnd = Number(raw.shots.at(-1)!.endSec) - 6;
      raw.shots = raw.shots.filter(shot => Number(shot.startSec) < tailEnd);
      raw.shots[raw.shots.length - 1]!.endSec = tailEnd; // 合法正时长镜头，尾部空6秒
      raw.audioResolution = raw.audioResolution.slice(0, -1); // ② GLM 合并弄丢末段音轨
      return out;
    });
    const deps = makeRunnerDeps({
      postVertex: makeSuccessfulEpisodePostVertex(twoSegmentEpisode.segments) as never,
      invokeGlmStructuring: invokeGlmStructuring as never,
    });
    // 旧代码在这里会：音轨分段不完整 → 带拒因重整第 2 发 → 再拒 →「整集拒绝入库」抛错
    // ——真人剧 2817 秒实弹就是这样死的：10 片视觉证据全好，钱全花完，一片没入库。
    await runManhuaNativeDeepReadBatch({ episodes: [twoSegmentEpisode] }, deps);
    // 1015 起两片均分双路：每批只首发一次，无带拒因重整
    expect(invokeGlmStructuring).toHaveBeenCalledTimes(2);
    expect(glmCallFirstStarts(invokeGlmStructuring.mock.calls)).toEqual([0, 60]);
    for (const [prompt] of invokeGlmStructuring.mock.calls) {
      expect((prompt as { user: string }).user).not.toContain("【上一轮门禁被拒原因】");
    }
  });
});

describe("Vertex 同通道五档重试（禁止 EvoLink fallback）", () => {
  const segment = { startSec: 0, endSec: 60 };
  const episode = {
    episodeIndex: 1,
    resolveNodes: async () => [],
    segments: [segment],
    sourceDurationSec: 60,
  };
  const singlePrep = vi.fn(async () => [{
    gsUri: "gs://test-bucket/seg-0.mp4",
    startSec: segment.startSec,
    endSec: segment.endSec,
    temporaryGcs: { bucket: "test-bucket", objectName: "seg-0.mp4" },
    bytes: 1_000_000,
    hasAudio: true,
  }]);

  it("Vertex 非资源类 4xx 不降档，立即保留原错失败", async () => {
    const receipts: Array<Record<string, unknown>> = [];
    const postVertex = vi.fn(async () => ({
      status: 400,
      text: JSON.stringify({ error: { code: "INVALID_ARGUMENT", message: "bad video" } }),
      requestId: "req-vertex-400",
    }));
    const deps = makeRunnerDeps({
      prepareVideos: singlePrep as never,
      postVertex: postVertex as never,
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      await expect(runManhuaNativeDeepReadBatch({
        episodes: [episode],
        onModelReceipt: (receipt) => { receipts.push(receipt as unknown as Record<string, unknown>); },
      }, deps)).rejects.toThrow("bad video");
      expect(postVertex).toHaveBeenCalledTimes(1);
      expect(deps.waitForRetry).not.toHaveBeenCalled();
      expect(deps.postEvolink).not.toHaveBeenCalled();
      expect(deps.signReadUrl).not.toHaveBeenCalled();
      expect(deps.invokeGlmStructuring).not.toHaveBeenCalled();
      const started = receipts.filter(
        (row) => row.route === "vertex_gcs_video" && row.status === "started",
      );
      expect(started.map((row) => [row.attemptNumber, row.temperature])).toEqual([[1, 0.7]]);
      const failed = receipts.filter(
        (row) => row.route === "vertex_gcs_video" && row.status === "failed",
      );
      expect(failed).toHaveLength(1);
      expect(failed.every((row) =>
        (row.providerError as { httpStatus?: number })?.httpStatus === 400)).toBe(true);
    } finally {
      warn.mockRestore();
    }
  });

  it("Vertex 普通网络失联不降档，立即原错失败且不调用 EvoLink", async () => {
    const postVertex = vi.fn(async () => { throw new Error("socket hang up"); });
    const deps = makeRunnerDeps({
      prepareVideos: singlePrep as never,
      postVertex: postVertex as never,
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      await expect(runManhuaNativeDeepReadBatch({ episodes: [episode] }, deps))
        .rejects.toThrow("socket hang up");
      expect(postVertex).toHaveBeenCalledTimes(1);
      expect(deps.waitForRetry).not.toHaveBeenCalled();
      expect(deps.postEvolink).not.toHaveBeenCalled();
      expect(deps.signReadUrl).not.toHaveBeenCalled();
      expect(deps.invokeGlmStructuring).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  it("五档坏 JSON 耗尽后原错失败，不再发起 GLM 结构化调用", async () => {
    const badJsonResponse = {
      status: 200,
      text: JSON.stringify({
        candidates: [{ finishReason: "STOP", content: { parts: [{ text: "{bad-json" }] } }],
        usageMetadata: {
          promptTokenCount: 100_000,
          candidatesTokenCount: 100,
          thoughtsTokenCount: 50,
          promptTokensDetails: [{ modality: "AUDIO", tokenCount: 8_000 }],
        },
      }),
      requestId: "req-bad-json",
    };
    const deps = makeRunnerDeps({
      prepareVideos: singlePrep as never,
      postVertex: vi.fn(async () => badJsonResponse) as never,
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      const failure = await runManhuaNativeDeepReadBatch({ episodes: [episode] }, deps)
        .then(() => undefined, (error: unknown) => error);
      expect(deps.postVertex).toHaveBeenCalledTimes(5);
      expect(deps.waitForRetry).toHaveBeenCalledTimes(4);  // 0920 五档＝4 次等待
      expect(deps.invokeGlmStructuring).not.toHaveBeenCalled();
      expect(failure).toEqual(expect.objectContaining({
        message: expect.stringContaining("没有返回可解析的 JSON"),
      }));
      expect(deps.postEvolink).not.toHaveBeenCalled();
      expect(deps.signReadUrl).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });
});

describe("坏 JSON 收敛为门禁类可重试错误（0826 实弹第8集）", () => {
  it("语法错误 JSON 抛标准门禁文案,不漏原始 SyntaxError（否则重试分类器不认,整集停机）", async () => {
    const { parseJsonObject } = await import("./manhuaNativeDeepReadRunner");
    const bad = '前导杂讯 {"episodes": [{"episodeIndex" 8}]} 尾部';
    expect(() => parseJsonObject(bad)).toThrow("没有返回可解析的 JSON 对象");
    expect(() => parseJsonObject("完全不是 JSON")).toThrow("没有返回可解析的 JSON 对象");
  });
});

describe("段级产物缓存：已付费段恢复与关闭式账本", () => {
  const sourceDigest = "a".repeat(64);
  const cacheSeriesKey = "cache_series_01";
  const makeEpisode = (segments: Array<{ startSec: number; endSec: number; hintZh?: string }>) => ({
    episodeIndex: 3,
    resolveNodes: async () => [],
    segments,
    sourceDurationSec: segments.at(-1)!.endSec,
    hintZh: "本集提示",
    cacheSourceDigest: sourceDigest,
  });

  function makeCacheEntry(input: {
    episode: ReturnType<typeof makeEpisode>;
    segmentIndex: number;
    hasAudio?: boolean;
    route?: "vertex_gcs_video" | "evolink_gemini_video";
  }): NativeDeepReadSegmentCacheEntry {
    const hasAudio = input.hasAudio ?? true;
    const segment = input.episode.segments[input.segmentIndex]!;
    const route = input.route ?? "vertex_gcs_video";
    return {
      schemaVersion: NATIVE_DEEP_READ_SEGMENT_CACHE_SCHEMA_VERSION,
      fingerprint: nativeDeepReadSegmentCacheFingerprint({
        sourceDigest,
        episodeIndex: input.episode.episodeIndex,
        episodeDurationSec: input.episode.sourceDurationSec,
        segment,
        segmentIndex: input.segmentIndex,
        segmentCount: input.episode.segments.length,
        hasAudio,
        hintZh: input.episode.hintZh,
      }),
      sourceDigest,
      seriesKey: cacheSeriesKey,
      episodeIndex: input.episode.episodeIndex,
      segmentIndex: input.segmentIndex,
      startSec: segment.startSec,
      endSec: segment.endSec,
      hasAudio,
      requestedFps: resolveNativeDeepReadRequestFps(segment.endSec - segment.startSec),
      visualRoute: route,
      degraded: route === "evolink_gemini_video",
      raw: makeSegmentPayload({
        segmentIndex: input.segmentIndex,
        startSec: segment.startSec,
        endSec: segment.endSec,
        hasAudio,
      }),
      paidUsage: {
        inputTokens: 100_000,
        outputTokens: 2_500,
        audioInputTokens: hasAudio ? 8_000 : 0,
        reasoningTokens: 500,
        costCny: 1.08,
      },
      savedAtIso: "2026-08-26T12:00:00.000Z",
    };
  }

  it.each([false, true])("重学只恢复同次缓存，旧缓存必须重新读片（同次=%s）", async sameRun => {
    const relearnRequestId = "11111111-1111-4111-8111-111111111111";
    const episode = makeEpisode([{ startSec: 0, endSec: 60 }]);
    const entry = { ...makeCacheEntry({ episode, segmentIndex: 0 }), relearnRequestId: sameRun ? relearnRequestId : undefined };
    const deps = makeRunnerDeps({ postVertex: makeSuccessfulEpisodePostVertex(episode.segments) as never, readSegmentCache: vi.fn(async () => ({ entry, generation: "1" })) as never });
    await runManhuaNativeDeepReadBatch({ episodes: [episode], segmentCacheSeriesKey: cacheSeriesKey, relearnRequestId }, deps);
    if (sameRun) {
      expect(deps.prepareVideos).not.toHaveBeenCalled();
      expect(deps.postVertex).not.toHaveBeenCalled();
      expect(deps.readRawAttemptEvidence).not.toHaveBeenCalled();
    } else {
      expect(deps.postVertex).toHaveBeenCalledTimes(1);
      expect(deps.readRawAttemptEvidence).toHaveBeenCalledWith(expect.objectContaining({ relearnRequestId }));
      expect(deps.writeRawAttemptEvidence).toHaveBeenCalledWith(expect.objectContaining({ relearnRequestId }));
      expect(deps.writeParsedAttemptEvidence).toHaveBeenCalledWith(expect.objectContaining({ relearnRequestId }));
      expect(deps.writeSegmentCache).toHaveBeenCalledWith(expect.objectContaining({ relearnRequestId }));
    }
  });

  it("仅重新整形使用完整永久JSON进入GLM，原生模型与视频准备均为零", async () => {
    const structuringModel = "glm-5.3" as const;
    const episode = makeEpisode([{ startSec: 0, endSec: 60 }]);
    const entry = makeCacheEntry({ episode, segmentIndex: 0 });
    const deps = makeRunnerDeps({ readPermanentSegment: vi.fn(async () => ({ entry, generation: "1" })) as never });
    const result = await runManhuaNativeDeepReadBatch({ episodes: [episode], segmentCacheSeriesKey: cacheSeriesKey, structuringOnly: true, structuringModel }, deps);
    expect(deps.prepareVideos).not.toHaveBeenCalled();
    expect(deps.postVertex).not.toHaveBeenCalled();
    expect(deps.postEvolink).not.toHaveBeenCalled();
    expect(deps.invokeGlmStructuring).toHaveBeenCalled();
    expect((result.episodes[0]!.result.reusableZh ?? "").length).toBeGreaterThan(1);
  });

  it.each(["长标题", "缺分析"])("模型%s按原稿恢复，只调用一次且保留原输入", async kind => {
    const episode = makeEpisode([{ startSec: 0, endSec: 60 }]);
    const entry = makeCacheEntry({ episode, segmentIndex: 0 });
    const base = makeGlmStructuringStub();
    let attempts = 0;
    const invokeGlmStructuring = vi.fn(async (prompt: { system: string; user: string }) => {
      const response = await base(prompt);
      response.raw.templateTitleZh = kind === "长标题" && attempts === 0 ? "长".repeat(61) : "短标题";
      delete response.raw.classificationProseZh;
      if (kind !== "缺分析" || attempts > 0) response.raw.classificationProseZh = {
        emotionZh: "情绪分析", narrativeZh: "叙事分析", performanceZh: "表演分析", audiovisualZh: "视听分析", audienceZh: "观众分析",
      };
      attempts += 1;
      return response;
    });
    const deps = makeRunnerDeps({ readSegmentCache: vi.fn(async () => ({ entry, generation: "1" })) as never, invokeGlmStructuring: invokeGlmStructuring as never });
    const original = JSON.stringify(entry.raw);
    await runManhuaNativeDeepReadBatch({ episodes: [episode], segmentCacheSeriesKey: cacheSeriesKey, structuringOnly: true }, deps);
    expect(invokeGlmStructuring).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(entry.raw)).toBe(original);
    expect(deps.writeStructuredBatchCache).toHaveBeenCalledTimes(1);
    expect(vi.mocked(deps.writeStructuredBatchCache).mock.calls[0]![0].raw).not.toHaveProperty("templateTitleZh");
  });

  it("旧缓存分析不完整时本地恢复，零模型调用且不覆盖缓存", async () => {
    const episode = makeEpisode([{ startSec: 0, endSec: 60 }]);
    const entry = makeCacheEntry({ episode, segmentIndex: 0 });
    const badRaw = { ...entry.raw, templateTitleZh: "正文混入标题".repeat(20) };
    const original = JSON.stringify(badRaw);
    const deps = makeRunnerDeps({ readSegmentCache: vi.fn(async () => ({ entry, generation: "1" })) as never,
      readStructuredBatchCache: vi.fn(async () => ({ raw: badRaw })) as never });
    await runManhuaNativeDeepReadBatch({ episodes: [episode], segmentCacheSeriesKey: cacheSeriesKey, structuringOnly: true }, deps);
    expect(deps.invokeGlmStructuring).not.toHaveBeenCalled();
    expect(deps.remove).not.toHaveBeenCalled();
    expect(deps.writeStructuredBatchCache).not.toHaveBeenCalled();
    expect(JSON.stringify(badRaw)).toBe(original);
  });

  it("仅重新整形收到取消后立即终止，不走本地fallback或下一轮付费", async () => {
    const episode = makeEpisode([{ startSec: 0, endSec: 60 }]);
    const entry = makeCacheEntry({ episode, segmentIndex: 0 });
    const controller = new AbortController();
    const deps = makeRunnerDeps({ readSegmentCache: vi.fn(async () => ({ entry, generation: "1" })) as never,
      invokeGlmStructuring: vi.fn(async () => {
        controller.abort(new Error("用户取消"));
        throw new GlmGatewayError("两档失败", [{ gateway: "openrouter", model: "z-ai/glm-5.3", outcome: "network_error" }]);
      }) as never });
    await expect(runManhuaNativeDeepReadBatch({ episodes: [episode], segmentCacheSeriesKey: cacheSeriesKey,
      structuringOnly: true, abortSignal: controller.signal }, deps)).rejects.toThrow("用户取消");
    expect(deps.invokeGlmStructuring).toHaveBeenCalledTimes(1);
    expect(deps.writeStructuredBatchCache).not.toHaveBeenCalled();
    expect(deps.postVertex).not.toHaveBeenCalled();
  });

  it.each([false, true])("续整形缺一片只补该片，已通过的前后片不重复读（错指纹=%s）", async mismatch => {
    const episode = makeEpisode([{ startSec: 0, endSec: 60 }, { startSec: 60, endSec: 120 }, { startSec: 120, endSec: 180 }]);
    const entries = episode.segments.map((_, segmentIndex) => makeCacheEntry({ episode, segmentIndex }));
    if (mismatch) entries[1]!.fingerprint = "f".repeat(64);
    const success = makeSuccessfulEpisodePostVertex(episode.segments);
    const progress: string[] = [];
    const deps = makeRunnerDeps({
      readSegmentCache: vi.fn(async input => input.segmentIndex === 1 && !mismatch ? null : { entry: entries[input.segmentIndex]!, generation: "1" }) as never,
      prepareVideos: vi.fn(async (row: { segments: Array<{ startSec: number; endSec: number }> }) => row.segments.map(segment => ({
        ...segment, gsUri: `gs://test-bucket/seg-${segment.startSec / 60}.mp4`, hasAudio: true, bytes: 100,
        temporaryGcs: { bucket: "test-bucket", objectName: `seg-${segment.startSec / 60}.mp4` },
      }))) as never,
      postVertex: success as never,
    });
    const result = await runManhuaNativeDeepReadBatch({ episodes: [episode], segmentCacheSeriesKey: cacheSeriesKey,
      structuringOnly: true, onMediaProgressZh: zh => { progress.push(zh); } }, deps);
    expect(deps.prepareVideos).toHaveBeenCalledTimes(1);
    expect(vi.mocked(deps.prepareVideos).mock.calls[0]![0].segments).toEqual([episode.segments[1]]);
    expect(success).toHaveBeenCalledTimes(1);
    expect((success.mock.calls[0]![0] as any).contents[0].parts[0].fileData.fileUri).toBe("gs://test-bucket/seg-1.mp4");
    expect(result.episodes[0]!.result.completedSegmentIndexes).toEqual([0, 1, 2]);
    expect(result.usage.inputTokens).toBe(100_000);
    expect(deps.invokeGlmStructuring).toHaveBeenCalled();
    expect(progress.some(zh => zh.includes("只补读第2片"))).toBe(true);
    expect(progress.some(zh => zh.includes("3/3片已齐，进入整形准备"))).toBe(true);
  });

  it("固定旧指纹的双缓存恢复缺栏，不重读、不重整形、不重复计费", async () => {
    const episode = makeEpisode([{ startSec: 0, endSec: 60 }]);
    const entry = makeCacheEntry({ episode, segmentIndex: 0 });
    // 固定值来自 PR 原提交，不能用当前实现动态生成来掩盖身份变化。
    const oldFingerprint = "80ff654102a94fa9e3aad3c2a0af748b1ec52ecab86644725396d43a16b0d7ef";
    expect(entry.fingerprint).not.toBe(oldFingerprint);
    entry.fingerprint = oldFingerprint;
    const deps = makeRunnerDeps({
      readSegmentCache: vi.fn(async () => ({ entry, generation: "7" })) as never,
      readStructuredBatchCache: vi.fn(async () => ({
        raw: { answer: JSON.stringify({ ...entry.raw, ...validGeneratedAnalysisFixture, reusableZh: undefined, genPromptHintZh: " " }) },
      })) as never,
    });
    const result = await runManhuaNativeDeepReadBatch({
      episodes: [episode], segmentCacheSeriesKey: cacheSeriesKey,
    }, deps);
    expect(deps.prepareVideos).not.toHaveBeenCalled();
    expect(deps.postVertex).not.toHaveBeenCalled();
    expect(deps.postEvolink).not.toHaveBeenCalled();
    expect(deps.invokeGlmStructuring).not.toHaveBeenCalled();
    expect(result.episodes[0]!.result.reusableZh).toContain("开场即冲突的通用做法");
    expect(result.episodes[0]!.result.genPromptHintZh).toContain("景别递进+顶光");
    expect(result.usage.costCny).toBe(0);
  });

  it("整形提示词撤销措辞强迫后使用新身份，旧缓存通过兼容读取保留", async () => {
    const { nativeDeepReadStructuredBatchCallId } = await import("./manhuaNativeDeepReadRunner");
    expect(nativeDeepReadStructuredBatchCallId({
      seriesKey: cacheSeriesKey, sourceDigest, episodeIndex: 3, segmentIndexes: [0],
      rawSegments: [{ reusableZh: "真实手法", genPromptHintZh: "真实要素" }],
    })).not.toBe("native-structuring-99efa2146186f84346c411a6b7e2d3c8ee020c7bc4de125e6f2830bf154da3b9");
  });

  it("指纹包含真实来源、hint、段参数和 fps，任一变化均失效", () => {
    const episode = makeEpisode([{ startSec: 0, endSec: 60 }]);
    const base = nativeDeepReadSegmentCacheFingerprint({
      sourceDigest,
      episodeIndex: 3,
      episodeDurationSec: 60,
      segment: episode.segments[0]!,
      segmentIndex: 0,
      segmentCount: 1,
      hasAudio: true,
      hintZh: "A",
    });
    expect(base).toMatch(/^[0-9a-f]{64}$/);
    expect(nativeDeepReadSegmentCacheFingerprint({
      sourceDigest: "b".repeat(64), episodeIndex: 3, episodeDurationSec: 60,
      segment: episode.segments[0]!, segmentIndex: 0, segmentCount: 1,
      hasAudio: true, hintZh: "A",
    })).not.toBe(base);
    expect(nativeDeepReadSegmentCacheFingerprint({
      sourceDigest, episodeIndex: 3, episodeDurationSec: 60,
      segment: episode.segments[0]!, segmentIndex: 0, segmentCount: 1,
      hasAudio: true, hintZh: "B",
    })).not.toBe(base);
    expect(nativeDeepReadSegmentCacheFingerprint({
      sourceDigest, episodeIndex: 3, episodeDurationSec: 181,
      segment: { startSec: 0, endSec: 181 }, segmentIndex: 0, segmentCount: 1,
      hasAudio: true, hintZh: "A",
    })).not.toBe(base);
  });

  it("非连续待备段按原 segmentIndex 装配，不靠 startSec find 猜位置", async () => {
    const episode = makeEpisode([
      { startSec: 0, endSec: 60 },
      { startSec: 60, endSec: 120 },
      { startSec: 120, endSec: 180 },
      { startSec: 180, endSec: 240 },
    ]);
    const cached = new Map([
      [0, makeCacheEntry({ episode, segmentIndex: 0 })],
      [2, makeCacheEntry({ episode, segmentIndex: 2 })],
    ]);
    const prepareVideos = vi.fn(async (row: { segments: typeof episode.segments }) =>
      row.segments.map((segment) => ({
        gsUri: `gs://bucket/seg-${segment.startSec}.mp4`,
        startSec: segment.startSec,
        endSec: segment.endSec,
        temporaryGcs: { bucket: "bucket", objectName: `seg-${segment.startSec}.mp4` },
        bytes: 1_000_000,
        hasAudio: true,
      })));
    const postVertex = vi.fn(async (body: unknown) => {
      const prompt = String((body as { contents: Array<{ parts: Array<{ text?: string }> }> })
        .contents[0]!.parts[1]!.text);
      const segmentIndex = Number(/第 (\d+)\/4 段/.exec(prompt)?.[1]) - 1;
      const segment = episode.segments[segmentIndex]!;
      return geminiResponse(makeSegmentPayload({
        segmentIndex, startSec: segment.startSec, endSec: segment.endSec,
      }));
    });
    const deps = makeRunnerDeps({
      prepareVideos: prepareVideos as never,
      readSegmentCache: vi.fn(async ({ segmentIndex }: { segmentIndex: number }) => {
        const entry = cached.get(segmentIndex);
        return entry ? { entry, generation: String(segmentIndex + 1) } : null;
      }) as never,
      writeSegmentCache: vi.fn(async (entry: NativeDeepReadSegmentCacheEntry) => writeResultOf(entry)) as never,
      postVertex: postVertex as never,
    });
    await runManhuaNativeDeepReadBatch({
      episodes: [episode], segmentCacheSeriesKey: cacheSeriesKey,
    }, deps);
    expect(prepareVideos).toHaveBeenCalledTimes(1);
    expect(prepareVideos.mock.calls[0]![0].segments.map((row) => row.startSec)).toEqual([60, 180]);
    expect(postVertex).toHaveBeenCalledTimes(2);
  });

  it.each([false, true])("全缓存命中不伪造模型回执；历史路由恢复后 GLM 整形仍按本轮真实计费（本地上传=%s）", async (local) => {
    const episode = { ...makeEpisode([{ startSec: 0, endSec: 60 }]),
      ...(local ? { localVideoUpload: { userId: "1", uploadId: "12345678-1234-4123-8123-123456789abc", sha256: "a".repeat(64) } } : {}) };
    const entry = makeCacheEntry({ episode, segmentIndex: 0, route: "evolink_gemini_video" });
    const receipts: Array<Record<string, unknown>> = [];
    const deps = makeRunnerDeps({
      readSegmentCache: vi.fn(async () => ({ entry, generation: "7" })) as never,
      invokeGlmStructuring: vi.fn(async () => ({
        raw: { ...entry.raw, ...validGeneratedAnalysisFixture }, inputTokens: 11, outputTokens: 2, reasoningTokens: 1,
        costUsd: 0.01, finishReason: "stop",
        gateway: "openrouter" as const, model: "z-ai/glm-5.3",
      })) as never,
    });
    const result = await runManhuaNativeDeepReadBatch({
      episodes: [episode], segmentCacheSeriesKey: cacheSeriesKey,
      onModelReceipt: (receipt) => { receipts.push(receipt as unknown as Record<string, unknown>); },
    }, deps);
    expect(deps.prepareVideos).not.toHaveBeenCalled();
    expect(deps.postVertex).not.toHaveBeenCalled();
    expect(result.usage.inputTokens).toBe(11);
    expect(result.usage.outputTokens).toBe(2);
    expect(result.usage.costCny).toBeGreaterThan(0);
    expect(result.episodes[0]!.result.audioInputTokens).toBe(8_000);
    expect(result.episodes[0]!.result.visualRoutes).toEqual(["evolink_gemini_video"]);
    expect(result.episodes[0]!.result.degradedFpsSegmentIndexes).toEqual([0]);
    expect(receipts.find((row) => row.route === "segment_cache_hit")).toBeUndefined();
    // 0905：完成回执的 model 带模型名 + 网关；0920 换档后模型名是「GLM-5.3 Flash」
    expect(receipts.some((row) => String(row.model).startsWith("GLM-5.3 · OpenRouter（z-ai/glm-5.3）") && row.status === "completed")).toBe(true);
  });

  it("历史尾片无条件放行标记不再有效，好片复用且只重跑坏尾片", async () => {
    const episode = makeEpisode([
      { startSec: 0, endSec: 60 },
      { startSec: 60, endSec: 120 },
    ]);
    const entries = [
      makeCacheEntry({ episode, segmentIndex: 0 }),
      makeCacheEntry({ episode, segmentIndex: 1 }),
    ];
    entries[1]!.raw = {
      ...makeSegmentPayload({ segmentIndex: 1, startSec: 60, endSec: 70 }),
      gateMarked: true,
      gateMarkedZh: "尾片内容门禁已记录并按规则放行",
      advisories: [{
        code: "last_segment_unconditional_admit",
        detailZh: "尾片内容门禁已记录并按规则放行",
        segmentIndex: 1,
      }],
    };
    const postVertex = vi.fn(async () => geminiResponse(makeSegmentPayload({
      segmentIndex: 1,
      startSec: 60,
      endSec: 120,
    })));
    const deps = makeRunnerDeps({
      readSegmentCache: vi.fn(async ({ segmentIndex }: { segmentIndex: number }) => ({
        entry: entries[segmentIndex]!,
        generation: String(segmentIndex + 1),
      })) as never,
      postVertex: postVertex as never,
    });
    await runManhuaNativeDeepReadBatch({
      episodes: [episode],
      segmentCacheSeriesKey: cacheSeriesKey,
    }, deps);
    expect(deps.prepareVideos).toHaveBeenCalledTimes(1);
    expect(deps.postVertex).toHaveBeenCalledTimes(1);
  });

  it.each([false, true])("缓存只有20/60秒，truncated=%s时与首发判据一致", async (truncated) => {
    const episode = makeEpisode([{ startSec: 0, endSec: 60 }]);
    const entry = makeCacheEntry({ episode, segmentIndex: 0 });
    entry.raw = { ...makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 20 }), truncated };
    const before = JSON.stringify(entry.raw);
    const postVertex = makeSuccessfulEpisodePostVertex(episode.segments);
    const deps = makeRunnerDeps({
      readSegmentCache: vi.fn(async () => ({ entry, generation: "7" })) as never,
      postVertex: postVertex as never,
    });
    await runManhuaNativeDeepReadBatch({ episodes: [episode], segmentCacheSeriesKey: cacheSeriesKey }, deps);
    expect(postVertex).toHaveBeenCalledTimes(1);
    expect(deps.prepareVideos).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(entry.raw)).toBe(before);
  });

  it("全命中缓存 hasAudio 互相冲突时停止，不备料也不调模型", async () => {
    const episode = makeEpisode([{ startSec: 0, endSec: 60 }, { startSec: 60, endSec: 120 }]);
    const entries = [
      makeCacheEntry({ episode, segmentIndex: 0, hasAudio: true }),
      makeCacheEntry({ episode, segmentIndex: 1, hasAudio: false }),
    ];
    const deps = makeRunnerDeps({
      readSegmentCache: vi.fn(async ({ segmentIndex }: { segmentIndex: number }) => ({
        entry: entries[segmentIndex]!, generation: String(segmentIndex + 1),
      })) as never,
    });
    await expect(runManhuaNativeDeepReadBatch({
      episodes: [episode], segmentCacheSeriesKey: cacheSeriesKey,
    }, deps)).rejects.toThrow("hasAudio 证据互相冲突");
    expect(deps.prepareVideos).not.toHaveBeenCalled();
    expect(deps.postVertex).not.toHaveBeenCalled();
  });

  it("缓存读取异常关闭式停止；缓存写失败时等待已在途兄弟段，不额外重试模型", async () => {
    const episode = makeEpisode([{ startSec: 0, endSec: 60 }, { startSec: 60, endSec: 120 }]);
    const readFailureDeps = makeRunnerDeps({
      readSegmentCache: vi.fn(async () => { throw new Error("gcs_stat_failed:503"); }) as never,
    });
    await expect(runManhuaNativeDeepReadBatch({
      episodes: [episode], segmentCacheSeriesKey: cacheSeriesKey,
    }, readFailureDeps)).rejects.toThrow("gcs_stat_failed:503");
    expect(readFailureDeps.postVertex).not.toHaveBeenCalled();

    const postVertex = makeSuccessfulEpisodePostVertex(episode.segments);
    const writeFailureDeps = makeRunnerDeps({
      postVertex: postVertex as never,
      writeSegmentCache: vi.fn(async () => { throw new Error("cache write failed"); }) as never,
    });
    await expect(runManhuaNativeDeepReadBatch({
      episodes: [episode], segmentCacheSeriesKey: cacheSeriesKey,
    }, writeFailureDeps)).rejects.toThrow("cache write failed");
    expect(postVertex).toHaveBeenCalledTimes(2);
    expect(writeFailureDeps.waitForRetry).not.toHaveBeenCalled();
    expect(writeFailureDeps.postEvolink).not.toHaveBeenCalled();
  });

  it("F6：六片普通续读先恢复第5片，Runner接真实Ingest/CAS不误判分叉",async()=>{
    const gcs=await import("./gcs.js"),{ingestNativeDeepReadEpisode}=await import("./manhuaNativeDeepReadIngest");
    let stored:Buffer|undefined,generation=0;
    const spies=[vi.spyOn(gcs,"getGcsBucketName").mockReturnValue("test-bucket"),
      vi.spyOn(gcs,"uploadBufferToGcsIfAbsent").mockImplementation(async input=>{
        if(stored)return {created:false,generation:String(generation)};
        stored=Buffer.from(input.buffer);return {created:true,generation:String(++generation)};
      }),
      vi.spyOn(gcs,"downloadGcsObjectVersioned").mockImplementation(async()=>({buffer:stored!,generation:String(generation)}) as never),
      vi.spyOn(gcs,"uploadBufferToGcs").mockImplementation(async input=>{
        expect(input.ifGenerationMatch).toBe(String(generation));stored=Buffer.from(input.buffer);generation++;
        return {bucket:"test-bucket",objectName:input.objectName,gsUri:"gs://test-bucket/test"} as never;
      })];
    const episode=makeEpisode(Array.from({length:6},(_,i)=>({startSec:i*60,endSec:(i+1)*60}))),entry=makeCacheEntry({episode,segmentIndex:4});
    const {buildNativeDeepReadDirectAudioAnalysis}=await import("./manhuaNativeDeepReadExecution");
    const snapshots:number[][]=[];
    const ingest=async(snapshot:any)=>{
      snapshots.push([...snapshot.completedSegmentIndexes]);
      return ingestNativeDeepReadEpisode({seriesKey:cacheSeriesKey,episodeIndex:episode.episodeIndex,sourceUrl:"https://example.com/episode",durationSec:360,
        segmentSpans:episode.segments,videoFps:12,result:{...snapshot.result,audioAnalysis:buildNativeDeepReadDirectAudioAnalysis({
          durationSec:snapshot.learnedThroughSec,segments:snapshot.completedSegmentIndexes.map((index:number)=>episode.segments[index]!),
          segmentIndexes:snapshot.completedSegmentIndexes,visualResult:snapshot.result})}});
    };
    const deps=makeRunnerDeps({prepareVideos:vi.fn(async(row:{segments:Array<{startSec:number;endSec:number}>})=>row.segments.map(segment=>({gsUri:`gs://test-bucket/seg-${segment.startSec/60}.mp4`,...segment,temporaryGcs:{bucket:"test-bucket",objectName:`seg-${segment.startSec/60}.mp4`},bytes:100,hasAudio:true}))) as never,postVertex:makeSuccessfulEpisodePostVertex(episode.segments) as never,
      readSegmentCache:vi.fn(async({segmentIndex})=>segmentIndex===4?{entry,generation:"1"}:null) as never});
    try{
      // 首次运行真实落下第5片部分卡后中断，第二次续读必须兼容持久层已有[4]。
      await expect(runManhuaNativeDeepReadBatch({episodes:[episode],segmentCacheSeriesKey:cacheSeriesKey,segmentModelConcurrency:1,
        onSegmentSnapshotCommitted:async snapshot=>{await ingest(snapshot);throw new Error("test-only interruption after persisted partial");}},deps))
        .rejects.toThrow("test-only interruption after persisted partial");
      expect(snapshots).toEqual([[4]]);expect(stored).toBeDefined();expect(deps.postVertex).not.toHaveBeenCalled();
      const persistedBeforeResume=Buffer.from(stored!);
      snapshots.length=0;
      const result=await runManhuaNativeDeepReadBatch({episodes:[episode],segmentCacheSeriesKey:cacheSeriesKey,segmentModelConcurrency:1,
        onSegmentSnapshotCommitted:async snapshot=>{await ingest(snapshot);}},deps);
      expect(persistedBeforeResume.length).toBeGreaterThan(0);
      expect(snapshots[0]).toEqual([4]);expect(snapshots[1]).toEqual([0,4]);
      expect(snapshots.every(row=>row.includes(4))).toBe(true);
      expect(deps.postVertex).toHaveBeenCalledTimes(5);expect(generation).toBeGreaterThan(1);
      expect(result.episodes[0]!.result.completedSegmentIndexes).toEqual([0,1,2,3,4,5]);
    }finally{spies.forEach(spy=>spy.mockRestore());}
  });

  it("待审同步先恢复旧缓存，不等待缺片备料或截图", async () => {
    const episode = makeEpisode([{ startSec: 0, endSec: 60 }, { startSec: 60, endSec: 120 }]);
    const entry = makeCacheEntry({ episode, segmentIndex: 0 });
    const gate = deferred(), snapshots = vi.fn(), order: string[] = [];
    const defaults = makeRunnerDeps();
    const deps = makeRunnerDeps({
      readSegmentCache: vi.fn(async input => input.segmentIndex === 0 ? { entry, generation: "1" } : null) as never,
      prepareVideos: vi.fn(async (...args: Parameters<typeof defaults.prepareVideos>) => {
        await gate.promise; order.push("prepared"); return defaults.prepareVideos(...args);
      }),
      postVertex: vi.fn(async () => geminiResponse(makeSegmentPayload({ segmentIndex: 1, startSec: 60, endSec: 120 }))) as never,
    });
    const task = runManhuaNativeDeepReadBatch({ episodes: [episode], segmentCacheSeriesKey: cacheSeriesKey,
      onSegmentSnapshotCommitted: async snapshot => { order.push("snapshot"); snapshots(snapshot); },
      onSegmentRead: async () => { order.push("frames"); },
    }, deps);
    try {
      await vi.waitFor(() => expect(snapshots).toHaveBeenCalled());
      expect(snapshots.mock.calls[0]![0].completedSegmentIndexes).toEqual([0]);
      expect(order[0]).toBe("snapshot"); expect(order).not.toContain("prepared");
      expect(deps.postVertex).not.toHaveBeenCalled();
    } finally { gate.resolve(); }
    await task;
    expect(deps.postVertex).toHaveBeenCalledTimes(1);
  });

  it("乱序保存：首片未返回，后片先缓存并保存部分提案，不等待截图或片号", async () => {
    const episode = makeEpisode([{startSec:0,endSec:60},{startSec:60,endSec:120},{startSec:120,endSec:180}]);
    const first = deferred(), frames = deferred(), snapshots: number[][] = [];
    const success = makeSuccessfulEpisodePostVertex(episode.segments);
    const cache = new Map<number, NativeDeepReadSegmentCacheEntry>();
    const deps = makeRunnerDeps({ prepareVideos: vi.fn(async(row:{segments:Array<{startSec:number;endSec:number}>})=>row.segments.map(segment=>({gsUri:`gs://test-bucket/seg-${segment.startSec/60}.mp4`,...segment,temporaryGcs:{bucket:"test-bucket",objectName:`seg-${segment.startSec/60}.mp4`},bytes:100,hasAudio:true}))) as never, postVertex: vi.fn(async (body: unknown) => {
      const uri = (body as any).contents[0].parts[0].fileData.fileUri;
      if (uri.endsWith("seg-0.mp4")) await first.promise;
      return success(body);
    }) as never, writeSegmentCache: vi.fn(async (entry: NativeDeepReadSegmentCacheEntry) => {
      cache.set(entry.segmentIndex, entry); return writeResultOf(entry);
    }) as never });
    const task = runManhuaNativeDeepReadBatch({ episodes:[episode],segmentCacheSeriesKey:cacheSeriesKey,
      onSegmentSnapshotCommitted:snapshot=>{snapshots.push([...snapshot.completedSegmentIndexes]);},
      onSegmentRead: async row => { if(row.segmentIndex===1) await frames.promise; },
    },deps);
    await vi.waitFor(()=>expect(snapshots.some(row=>JSON.stringify(row)==="[1,2]")).toBe(true));
    expect(Array.from(cache.keys()).sort()).toEqual([1,2]);
    expect(snapshots.every(row=>!row.includes(0))).toBe(true);
    frames.resolve();first.resolve();
    const result=await task;expect(result.episodes[0]?.result.completedSegmentIndexes).toEqual([0,1,2]);
    expect(deps.postVertex).toHaveBeenCalledTimes(3);
  });

  it("乱序保存：后片已成功、首片失败，续跑复用后片缓存只读失败片", async () => {
    const episode=makeEpisode([{startSec:0,endSec:60},{startSec:60,endSec:120}]);
    const first=deferred(),cache=new Map<number,NativeDeepReadSegmentCacheEntry>(),snapshots:number[][]=[];
    let failFirst=true;
    const success=makeSuccessfulEpisodePostVertex(episode.segments);
    const postVertex=vi.fn(async(body:unknown)=>{
      const uri=(body as any).contents[0].parts[0].fileData.fileUri;
      if(uri.endsWith("seg-0.mp4")&&failFirst){await first.promise;return {status:200,text:JSON.stringify({candidates:[{finishReason:"STOP",content:{parts:[{text:"{bad-json"}]}}]}),requestId:"test-invalid"};}
      return success(body);
    });
    const deps=makeRunnerDeps({postVertex:postVertex as never,
      readSegmentCache:vi.fn(async({segmentIndex}:{segmentIndex:number})=>cache.has(segmentIndex)?{entry:cache.get(segmentIndex)!,generation:"1"}:null) as never,
      writeSegmentCache:vi.fn(async(entry:NativeDeepReadSegmentCacheEntry)=>{cache.set(entry.segmentIndex,entry);return writeResultOf(entry);}) as never});
    const task=runManhuaNativeDeepReadBatch({episodes:[episode],segmentCacheSeriesKey:cacheSeriesKey,
      onSegmentSnapshotCommitted:snapshot=>{snapshots.push([...snapshot.completedSegmentIndexes]);}},deps);
    const observed=task.catch(error=>error);
    await vi.waitFor(()=>expect(snapshots).toEqual([[1]]));first.resolve();
    expect(await observed).toBeInstanceOf(Error);expect(cache.has(1)).toBe(true);expect(cache.has(0)).toBe(false);
    const before=postVertex.mock.calls.length;failFirst=false;
    const result=await runManhuaNativeDeepReadBatch({episodes:[episode],segmentCacheSeriesKey:cacheSeriesKey},deps);
    expect(postVertex.mock.calls.length-before).toBe(1);
    expect(result.usage.inputTokens).toBe(100_000);
    expect(result.episodes[0]?.result.completedSegmentIndexes).toEqual([0,1]);
  });

  it("部分提案回调失败时等待已在途兄弟段，后续不再触发部分快照", async () => {
    const episode = makeEpisode([{ startSec: 0, endSec: 60 }, { startSec: 60, endSec: 120 }]);
    const postVertex = makeSuccessfulEpisodePostVertex(episode.segments);
    const writeSegmentCache = vi.fn(async (entry: NativeDeepReadSegmentCacheEntry) => writeResultOf(entry));
    const onSegmentSnapshotCommitted = vi.fn(async () => {
      throw new Error("部分提案暂存失败");
    });
    const deps = makeRunnerDeps({
      postVertex: postVertex as never,
      writeSegmentCache: writeSegmentCache as never,
    });

    await expect(runManhuaNativeDeepReadBatch({
      episodes: [episode],
      segmentCacheSeriesKey: cacheSeriesKey,
      onSegmentSnapshotCommitted,
    }, deps)).rejects.toThrow("部分提案暂存失败");
    expect(writeSegmentCache).toHaveBeenCalledTimes(2);
    expect(onSegmentSnapshotCommitted).toHaveBeenCalledWith(expect.objectContaining({
      episodeIndex: 3,
      completedSegmentIndexes: [0],
      learnedThroughSec: 60,
      result: expect.objectContaining({
        segmentCount: 1,
        attemptedSegments: 2,
        failedSegmentCount: 1,
        assemblyComplete: false,
      }),
    }));
    expect(onSegmentSnapshotCommitted).toHaveBeenCalledTimes(1);
    expect(postVertex).toHaveBeenCalledTimes(2);
    expect(deps.waitForRetry).not.toHaveBeenCalled();
    expect(deps.postEvolink).not.toHaveBeenCalled();
  });

  it("首轮一段成功一段真失败（坏 JSON 五档耗尽），第二轮只调用失败段且本次只记该段费用", async () => {
    const episode = makeEpisode([{ startSec: 0, endSec: 60 }, { startSec: 60, endSec: 120 }]);
    const store = new Map<number, NativeDeepReadSegmentCacheEntry>();
    // 0829：密度不足已转 advisory 不再拒收，这里用坏 JSON 制造真失败
    const badJson = {
      status: 200,
      text: JSON.stringify({
        candidates: [{ finishReason: "STOP", content: { parts: [{ text: "{bad-json" }] } }],
        usageMetadata: {
          promptTokenCount: 100_000,
          candidatesTokenCount: 2_000,
          thoughtsTokenCount: 500,
          promptTokensDetails: [
            { modality: "VIDEO", tokenCount: 90_000 },
            { modality: "AUDIO", tokenCount: 8_000 },
          ],
        },
      }),
      requestId: "req-bad-json-cache",
    };
    const good0 = makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60 });
    const good1 = makeSegmentPayload({ segmentIndex: 1, startSec: 60, endSec: 120 });
    const postVertex = vi.fn()
      .mockResolvedValueOnce(geminiResponse(good0))
      // 0920 五档梯度：首轮失败段必须五发全坏才算真失败（少一发就会在第 4 发拿到好稿，测不到真失败）。
      .mockResolvedValueOnce(badJson)
      .mockResolvedValueOnce(badJson)
      .mockResolvedValueOnce(badJson)
      .mockResolvedValueOnce(badJson)
      .mockResolvedValueOnce(badJson)
      .mockResolvedValueOnce(geminiResponse(good1));
    const prepareVideos = vi.fn(async (row: { segments: typeof episode.segments }) =>
      row.segments.map((segment) => ({
        gsUri: `gs://bucket/seg-${segment.startSec}.mp4`,
        startSec: segment.startSec,
        endSec: segment.endSec,
        temporaryGcs: { bucket: "bucket", objectName: `seg-${segment.startSec}.mp4` },
        bytes: 1_000_000,
        hasAudio: true,
      })));
    const deps = makeRunnerDeps({
      prepareVideos: prepareVideos as never,
      postVertex: postVertex as never,
      readSegmentCache: vi.fn(async ({ segmentIndex }: { segmentIndex: number }) => {
        const entry = store.get(segmentIndex);
        return entry ? { entry, generation: String(segmentIndex + 1) } : null;
      }) as never,
      writeSegmentCache: vi.fn(async (entry: NativeDeepReadSegmentCacheEntry) => {
        store.set(entry.segmentIndex, entry);
        return writeResultOf(entry);
      }) as never,
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const partialSnapshots: number[][] = [];
    try {
      await expect(runManhuaNativeDeepReadBatch({
        episodes: [episode], segmentCacheSeriesKey: cacheSeriesKey,
        onSegmentSnapshotCommitted: (snapshot) => {
          partialSnapshots.push(snapshot.completedSegmentIndexes);
        },
      }, deps)).rejects.toThrow("没有返回可解析的 JSON");
      expect(store.has(0)).toBe(true);
      expect(store.has(1)).toBe(false);
      expect(partialSnapshots).toEqual([[0]]);
      const second = await runManhuaNativeDeepReadBatch({
        episodes: [episode], segmentCacheSeriesKey: cacheSeriesKey,
      }, deps);
      // 0920 五档梯度：首轮 1 成功 + 五档全坏 = 6 发；第二轮命中缓存只补失败段，
      // 该段第一发即拿到好 JSON = 1 发，累计 7 发
      expect(postVertex).toHaveBeenCalledTimes(7);
      expect(prepareVideos.mock.calls[1]![0].segments.map((row) => row.startSec)).toEqual([60]);
      // 第二轮补跑的那一段一发即过 ⇒ 1 × 100k（本次只记该段费用，首轮四发不重复计）
      expect(second.usage.inputTokens).toBe(100_000);
      expect(second.episodes[0]!.result.audioInputTokens).toBe(16_000);
      expect(second.episodes[0]!.result.segmentEvidenceObjectNames).toHaveLength(2);
      expect(second.episodes[0]!.result.segmentEvidenceObjectNames?.[0]).toMatch(
        /^manhua-template-learn\/segment-evidence\/tpl_native_cache_series_01_ep003\/[a-f0-9]{64}\/seg0-[a-f0-9]{64}-[a-f0-9]{64}\.json$/,
      );
    } finally {
      warn.mockRestore();
    }
  });
});

describe("门禁前解析稿持久化接线", () => {
  const episode = {
    ...twoSegmentEpisode, segments: [{ startSec: 0, endSec: 60 }], sourceDurationSec: 60,
    cacheSourceDigest: "d".repeat(64),
  };
  const params = { episodes: [episode], segmentCacheSeriesKey: "test_parsed_attempt" };

  it("五次拒收先永久保存五份解析稿，再将选中原稿整形", async () => {
    const events: string[] = [];
    const saved: NativeDeepReadParsedAttemptEvidenceInput[] = [];
    const response = geminiResponse(makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 4 }));
    const defaults = makeRunnerDeps();
    const deps = makeRunnerDeps({
      postVertex: vi.fn(async () => { events.push("model"); return response; }) as never,
      writeRawAttemptEvidence: vi.fn(async (input) => {
        events.push("raw");
        return defaults.writeRawAttemptEvidence(input);
      }),
      writeParsedAttemptEvidence: vi.fn(async (input) => {
        events.push("parsed");
        saved.push(JSON.parse(JSON.stringify(input)));
        return defaults.writeParsedAttemptEvidence(input);
      }),
    });
    await runManhuaNativeDeepReadBatch(params, deps);
    expect(events).toEqual([
      "model", "raw", "parsed", "model", "raw", "parsed", "model", "raw", "parsed",
      "model", "raw", "parsed", "model", "raw", "parsed",
    ]);
    expect(saved.map((row) => row.attemptNumber)).toEqual([1, 2, 3, 4, 5]);
    expect(new Set(saved.map((row) => row.callId)).size).toBe(5);
    expect(saved.every((row) => row.parsed.gateMarked === undefined)).toBe(true);
    expect(saved.every((row) => row.rawAttemptEvidenceObjectName.includes(`attempt${row.attemptNumber}`))).toBe(true);
    expect(deps.writeSegmentCache).toHaveBeenCalledTimes(1);
    expect(vi.mocked(deps.writeSegmentCache).mock.calls[0]![0].attemptSelection?.selectedAttemptNumber).toBe(1);
    expect(deps.invokeGlmStructuring).toHaveBeenCalledTimes(1);
    expect(deps.selectAttemptWithQwen).not.toHaveBeenCalled();
  });

  it("五档选覆盖最好的一稿；落盘、最终快照和只重整形恢复不再重读视频", async () => {
    // 五发都过不了覆盖门禁，第 2 发覆盖 40 秒最高 → 选它（后两发 25/35 都更差，不许把选择改掉）
    const raws = [20, 40, 30, 25, 35].map(endSec => makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec }));
    const deps = makeRunnerDeps({ postVertex: vi.fn()
      .mockResolvedValueOnce(geminiResponse(raws[0]!))
      .mockResolvedValueOnce(geminiResponse(raws[1]!))
      .mockResolvedValueOnce(geminiResponse(raws[2]!))
      .mockResolvedValueOnce(geminiResponse(raws[3]!))
      .mockResolvedValueOnce(geminiResponse(raws[4]!)) });
    const result = await runManhuaNativeDeepReadBatch(params, deps);
    const entry = vi.mocked(deps.writeSegmentCache).mock.calls[0]![0];
    expect(entry.attemptSelection).toMatchObject({ attemptedCount: 5, selectedAttemptNumber: 2 });
    expect(entry.raw.shots).toEqual(raws[1]!.shots);
    expect(entry.paidUsage.inputTokens).toBe(500_000);
    expect(deps.postVertex).toHaveBeenCalledTimes(5);
    expect(deps.selectAttemptWithQwen).not.toHaveBeenCalled();
    expect(deps.invokeGlmStructuring).toHaveBeenCalledTimes(1);
    const sent = readRawSegmentsFromGlmPrompt(vi.mocked(deps.invokeGlmStructuring).mock.calls[0]![0].user);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.shots).toEqual(raws[1]!.shots);
    expect(result.episodes[0]!.result.shotCount).toBeGreaterThan(0);
    expect(result.episodes[0]!.result.structuredCardObjectName).toMatch(/structured-card/);
    expect(deps.writeStructuredCard).toHaveBeenCalledTimes(1);
    const saved = vi.mocked(deps.writeStructuredCard!).mock.calls[0]![0];
    expect(saved.raw.shots).toEqual(raws[1]!.shots);
    expect(saved.segmentEvidenceObjectNames).toEqual(result.episodes[0]!.result.segmentEvidenceObjectNames);

    const resumed = makeRunnerDeps({ readSegmentCache: vi.fn(async () => ({ entry, generation: "1" })) });
    const again = await runManhuaNativeDeepReadBatch({ ...params, structuringOnly: true }, resumed);
    expect(resumed.postVertex).not.toHaveBeenCalled();
    expect(resumed.prepareVideos).not.toHaveBeenCalled();
    expect(resumed.invokeGlmStructuring).toHaveBeenCalledTimes(1);
    expect(again.usage).toMatchObject({ inputTokens: 0, outputTokens: 0, costCny: 0 });
    expect(again.episodes[0]!.result.shotCount).toBe(result.episodes[0]!.result.shotCount);
  });

  it("并发写回返回另一份合格canonical证据时，整形和provenance都采用存储真值", async () => {
    const healthy = makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60 });
    const deps = makeRunnerDeps({
      postVertex: vi.fn(async () => geminiResponse(makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 20 }))),
      writeSegmentCache: vi.fn(async entry => writeResultOf({ ...entry, raw: healthy, attemptSelection: undefined,
        rawAttemptEvidenceObjectName: "manhua-template-learn/segment-evidence-raw/canonical/seg0-attempt1.json" })),
    });
    const result = await runManhuaNativeDeepReadBatch(params, deps);
    const sent = readRawSegmentsFromGlmPrompt(vi.mocked(deps.invokeGlmStructuring).mock.calls[0]![0].user);
    expect(sent[0]!.shots).toEqual(healthy.shots);
    expect(result.episodes[0]!.result.shotCount).toBe(12);
    expect(deps.postVertex).toHaveBeenCalledTimes(5);
    expect(deps.writeStructuredCard).not.toHaveBeenCalled();
  });

  it("原稿音轨段号有错时交整形修复，最终快照不得重新解析坏原稿", async () => {
    const raw = makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60 });
    (raw.audioResolution as Array<{ chunkIndex: number }>)[0]!.chunkIndex = 99;
    const base = makeGlmStructuringStub();
    const deps = makeRunnerDeps({ postVertex: vi.fn(async () => geminiResponse(raw)),
      invokeGlmStructuring: vi.fn(async (prompt) => {
        const result = await base(prompt);
        (result.raw.audioResolution as Array<{ chunkIndex: number }>)[0]!.chunkIndex = 0;
        return result;
      }) });
    const result = await runManhuaNativeDeepReadBatch(params, deps);
    expect(deps.postVertex).toHaveBeenCalledTimes(5);
    expect(deps.invokeGlmStructuring).toHaveBeenCalledTimes(1);
    expect(result.episodes[0]!.result.shotCount).toBe(12);
    const saved = vi.mocked(deps.writeStructuredCard!).mock.calls[0]![0];
    expect((saved.raw.audioResolution as Array<{ chunkIndex: number }>)[0]!.chunkIndex).toBe(0);
    expect((vi.mocked(deps.writeSegmentCache).mock.calls[0]![0].raw.audioResolution as Array<{ chunkIndex: number }>)[0]!.chunkIndex).toBe(99);
  });

  it("多批整形使用真实最终产物落盘，候选不入中间快照而通过片独立保存", async () => {
    const segments = Array.from({ length: 6 }, (_, i) => ({ startSec: i * 60, endSec: (i + 1) * 60 }));
    const snapshot = vi.fn();
    const deps = makeRunnerDeps({ postVertex: vi.fn(async (body) => {
      const request = body as { contents: Array<{ parts: Array<{ fileData?: { fileUri: string } }> }> };
      const index = Number(/seg-(\d+)/.exec(request.contents[0]!.parts[0]!.fileData!.fileUri)?.[1]);
      const segment = segments[index]!;
      return geminiResponse(makeSegmentPayload({ segmentIndex: index, startSec: segment.startSec, endSec: index === 0 ? 20 : segment.endSec }));
    }) });
    const result = await runManhuaNativeDeepReadBatch({ ...params, episodes: [{ ...episode, segments, sourceDurationSec: 360 }],
      onSegmentSnapshotCommitted: snapshot }, deps);
    // 第 0 片覆盖只到 20 秒 → 五档全不合格（5 发），其余 5 片各一发过门禁 ⇒ 10 发
    expect(deps.postVertex).toHaveBeenCalledTimes(10);
    expect(deps.invokeGlmStructuring).toHaveBeenCalledTimes(2);
    for (const [partial] of snapshot.mock.calls as unknown as Array<[{completedSegmentIndexes:number[]}]>) {
      expect(partial.completedSegmentIndexes.length).toBeGreaterThan(0);
      expect(partial.completedSegmentIndexes).not.toContain(0);
    }
    expect(result.episodes[0]!.result.glmEvidence).toBeUndefined();
    const final = vi.mocked(deps.writeStructuredCard!).mock.calls[0]![0];
    expect(final.segmentEvidenceObjectNames).toHaveLength(6);
    expect(final.raw.shots).toHaveLength(result.episodes[0]!.result.shotCount);
    expect((final.raw.audioResolution as unknown[])).toHaveLength(6);
    expect(result.episodes[0]!.result.structuredCardObjectName).toContain("structured-card");
  });

  it("选中原稿后整形丢光镜头仍拒收，保留缓存和五次读片用量", async () => {
    const stub = makeGlmStructuringStub();
    const deps = makeRunnerDeps({ postVertex: vi.fn(async () => geminiResponse(makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 20 }))),
      invokeGlmStructuring: vi.fn(async (prompt) => {
        const value = await stub(prompt); value.raw.shots = []; return value;
      }) });
    const error = await runManhuaNativeDeepReadBatch(params, deps).catch(error => error);
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toContain("镜头留存率仅 0.0%");
    expect(error.nativeDeepReadUsage.inputTokens).toBe(500_000);
    expect(deps.writeSegmentCache).toHaveBeenCalledTimes(1);
    expect(deps.postVertex).toHaveBeenCalledTimes(5);
    expect(deps.writeStructuredCard).not.toHaveBeenCalled();
  });

  it("最终消费证据落盘失败直接停止，不重买读片或整形", async () => {
    const deps = makeRunnerDeps({ postVertex: vi.fn(async () => geminiResponse(makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 20 }))),
      writeStructuredCard: vi.fn(async () => { throw new Error("test final persistence failure"); }) });
    await expect(runManhuaNativeDeepReadBatch(params, deps)).rejects.toThrow("test final persistence failure");
    expect(deps.postVertex).toHaveBeenCalledTimes(5);
    expect(deps.invokeGlmStructuring).toHaveBeenCalledTimes(1);
    expect(deps.writeSegmentCache).toHaveBeenCalledTimes(1);
  });

  it("schema拒收前已保存解析稿且五发后仍必须选一份，语法坏JSON保留原始响应", async () => {
    const invalid = { ...makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60 }), shots: "错误类型" };
    const deps = makeRunnerDeps({ postVertex: vi.fn(async () => geminiResponse(invalid)) as never });
    await expect(runManhuaNativeDeepReadBatch(params, deps)).rejects.toThrow("schema");
    expect(deps.writeParsedAttemptEvidence).toHaveBeenCalledTimes(5);
    expect(deps.postVertex).toHaveBeenCalledTimes(5);
    expect(deps.waitForRetry).toHaveBeenCalledTimes(4);
    expect(deps.selectAttemptWithQwen).not.toHaveBeenCalled();
    expect(deps.invokeGlmStructuring).not.toHaveBeenCalled();
    expect(deps.writeSegmentCache).not.toHaveBeenCalled();
    const badJson = { status: 200, text: JSON.stringify({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: "{bad" }] } }] }) };
    const badDeps = makeRunnerDeps({ postVertex: vi.fn(async () => badJson) as never });
    await expect(runManhuaNativeDeepReadBatch(params, badDeps)).rejects.toThrow("没有返回可解析的 JSON");
    expect(badDeps.writeRawAttemptEvidence).toHaveBeenCalledTimes(5);
    expect(badDeps.writeParsedAttemptEvidence).not.toHaveBeenCalled();
  });

  it.each([["gemini-3.1-pro-preview", false], ["gemini-4-argon", false], ["gemini-4-argon", true]] as const)("%s 历史无温度=%s active缓存缺失但永久raw存在时零外呼补齐缓存与截图回调", async (readModel, legacyTemperature) => {
    const response = geminiResponse(makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60 }));
    if (readModel === "gemini-4-argon") {
      const envelope = JSON.parse(response.text);
      envelope.usageMetadata.promptTokensDetails = [{ modality: "VIDEO", tokenCount: 100_000 }];
      response.text = JSON.stringify(envelope);
    }
    const onSegmentRead = vi.fn();
    const responseBytes = Buffer.byteLength(response.text);
    const responseSha256 = createHash("sha256").update(response.text).digest("hex");
    const parsedWrites: NativeDeepReadParsedAttemptEvidenceInput[] = [];
    const receipts: Array<{ stage: string; status: string }> = [];
    const deps = makeRunnerDeps({
      readRawAttemptEvidence: vi.fn(async () => ({
        objectName: "manhua-template-learn/segment-evidence-raw/recovered/seg0-attempt1.json",
        responseText: response.text,
        callId: "11111111-1111-1111-1111-111111111111",
        batchRequestId: "historical-batch-request",
        providerRequestId: "historical-provider-request",
        responseBytes,
        responseSha256,
        httpStatus: 200,
        visualRoute: "gemini_api_files_video",
      })) as never,
      writeParsedAttemptEvidence: vi.fn(async (input) => {
        parsedWrites.push(input);
        return {
          objectName: "manhua-template-learn/segment-evidence-parsed-attempt/recovered/seg0-attempt1.json",
          bytes: Buffer.byteLength(JSON.stringify(input.parsed)),
          sha256: "b".repeat(64),
        };
      }) as never,
    });

    const fingerprintInput = { model: readModel, sourceDigest: episode.cacheSourceDigest,
      episodeIndex: episode.episodeIndex, episodeDurationSec: episode.sourceDurationSec,
      segment: episode.segments[0]!, segmentIndex: 0, segmentCount: 1, hasAudio: true };
    const legacyFingerprint = nativeDeepReadSegmentCacheFingerprint({ ...fingerprintInput, legacyArgonWithoutTemperature: true });
    if (legacyTemperature) vi.mocked(deps.readRawAttemptEvidence).mockResolvedValueOnce(null);
    const result = await runManhuaNativeDeepReadBatch({
      ...params, readModel, onSegmentRead,
      onModelReceipt: (row) => { receipts.push({ stage: row.stage, status: row.status }); },
    }, deps);

    expect(deps.postVertex).not.toHaveBeenCalled();
    expect(deps.writeRawAttemptEvidence).not.toHaveBeenCalled();
    expect(onSegmentRead).toHaveBeenCalled();
    const cached = vi.mocked(deps.writeSegmentCache).mock.calls[0]![0];
    expect(cached.model).toBe(readModel);
    if (legacyTemperature) {
      expect(vi.mocked(deps.readRawAttemptEvidence).mock.calls[1]![0].requestFingerprint).toBe(legacyFingerprint);
      expect(parsedWrites[0]!.requestFingerprint).toBe(legacyFingerprint);
      expect(cached.fingerprint).not.toBe(legacyFingerprint);
      // 旧缓存也须直接命中，不能因新增温度触发模型调用。
      cached.fingerprint = legacyFingerprint;
    }
    if (readModel === "gemini-4-argon") expect(cached.paidUsage.audioInputTokens).toBe(0);
    expect(parsedWrites[0]?.visualRoute).toBe("gemini_api_files_video");
    expect(vi.mocked(deps.writeSegmentCache).mock.calls[0]?.[0].visualRoute).toBe("gemini_api_files_video");
    expect(deps.writeParsedAttemptEvidence).toHaveBeenCalledTimes(1);
    expect(parsedWrites[0]).toMatchObject({
      batchRequestId: "historical-batch-request",
      callId: "11111111-1111-1111-1111-111111111111",
      rawResponseBytes: responseBytes,
      rawResponseSha256: responseSha256,
    });
    expect(deps.writeSegmentCache).toHaveBeenCalledTimes(1);
    expect(vi.mocked(deps.writeSegmentCache).mock.calls[0]![0].paidUsage.inputTokens).toBe(100_000);
    expect(result.usage).toMatchObject({ inputTokens: 0, outputTokens: 0, costCny: 0 });
    expect(receipts.filter((row) => row.stage === "visual_model")).toEqual([]);
    // 真正再走一次缓存消费，漏传Argon指纹会重新访问raw证据或外呼。
    const resumed = makeRunnerDeps({ readSegmentCache: vi.fn(async () => ({ entry: cached, generation: "1" })) as never });
    await runManhuaNativeDeepReadBatch({ ...params, readModel }, resumed);
    expect(resumed.readRawAttemptEvidence).not.toHaveBeenCalled();
    expect(resumed.postVertex).not.toHaveBeenCalled();
    expect(resumed.prepareVideos).not.toHaveBeenCalled();
  });

  it("MAX_TOKENS低覆盖原稿逐发存档，五次后交整形并保留截断状态", async () => {
    const raw = makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 20 });
    const saved: NativeDeepReadParsedAttemptEvidenceInput[] = [];
    const defaults = makeRunnerDeps();
    const deps = makeRunnerDeps({
      postVertex: vi.fn(async () => geminiResponse(raw, { finishReason: "MAX_TOKENS" })) as never,
      writeParsedAttemptEvidence: vi.fn(async (input) => {
        saved.push(JSON.parse(JSON.stringify(input)));
        return defaults.writeParsedAttemptEvidence(input);
      }),
    });
    const result = await runManhuaNativeDeepReadBatch(params, deps);
    expect(result.episodes[0]!.result.truncated).toBe(true);
    expect(saved).toHaveLength(5);
    expect(saved[0]).toMatchObject({ finishReason: "MAX_TOKENS", truncated: true, parsed: raw });
    expect(saved[0]!.parsed).not.toHaveProperty("truncated");
    expect(deps.postVertex).toHaveBeenCalledTimes(5);
    expect(deps.invokeGlmStructuring).toHaveBeenCalledTimes(1);
  });

  it("0917 根因回归：五档未过 + 合并稿改了 raw → 选择记录按最终稿盖章，段卡能落盘；续跑命中缓存零外呼", async () => {
    const { hasNativeAttemptSelection } = await import("./manhuaNativeDeepReadAttemptSelection");
    const { mergeNativeDeepReadRetryDrafts } = await import("./manhuaNativeDeepReadRetryDraftMerge");
    // 0920 起「镜数低于地板」已降成 advisory、不再触发重试，所以这条回归改用**仍在
    // NATIVE_DEEP_READ_GATE_DEVIATION_RETRY_CODES 里的拒因**制造五发不过：音轨只有 1 段
    // （60 秒段的建议地板是 2 段）→ audio_track_thin 触发降档重试；
    // 字幕各不相同 → 合并稿必定与底稿 raw 不同，正是 0917 盖章错位的复现条件。
    const uniqueSubtitles = ["你把晚风留在窗外", "剑气未收人已至", "山门今日不开", "灯下无人对饮", "旧案卷宗重开"];
    const drafts = uniqueSubtitles.map((textZh, i) => {
      const raw = makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60 });
      // 每发各缺**两个相邻**镜头（覆盖率 ≈83%，低于 90% 硬门 → 五发全拒、全部进候选）；
      // 五发缺的窗口互不相同，合并后覆盖被补齐 → 合并稿必定≠底稿，正是 0917 盖章错位的复现条件。
      // （不能只缺一个：那只有 8% 偏差，覆盖/时间轴类要超过 20% 才算可重试拒因。）
      const shots = raw.shots as Array<Record<string, unknown>>;
      const hole = [1 + i * 2, 2 + i * 2];
      raw.shots = shots.filter((_, index) => !hole.includes(index));
      // 秒位相隔 > 合并窗口 3 秒、文本互不相似，合并才会真的把其他两发补进底稿
      raw.subtitles = [{ atSec: 4 + i * 6, textZh }];
      return raw;
    });
    const postVertex = vi.fn()
      .mockResolvedValueOnce(geminiResponse(drafts[0]))
      .mockResolvedValueOnce(geminiResponse(drafts[1]))
      .mockResolvedValueOnce(geminiResponse(drafts[2]))
      .mockResolvedValueOnce(geminiResponse(drafts[3]))
      .mockResolvedValueOnce(geminiResponse(drafts[4]));
    const written: NativeDeepReadSegmentCacheEntry[] = [];
    // 生产默认接了 mergeRetryDrafts（runner 默认依赖），测试桩要显式接上才走真实合并路径
    const deps = makeRunnerDeps({
      postVertex: postVertex as never,
      mergeRetryDrafts: mergeNativeDeepReadRetryDrafts,
      writeSegmentCache: vi.fn(async (entry: NativeDeepReadSegmentCacheEntry) => { written.push(entry); return writeResultOf(entry); }) as never,
    });
    await runManhuaNativeDeepReadBatch(params, deps);
    expect(postVertex).toHaveBeenCalledTimes(5);
    expect(written).toHaveLength(1);
    const entry = written[0]!;
    // 合并确实改了 raw（补进了其他两发的字幕），否则本测试无法区分新旧代码
    expect((entry.raw.subtitles as Array<{ textZh: string }>).map((s) => s.textZh).sort()).toEqual([...uniqueSubtitles].sort());
    expect(entry.raw).not.toHaveProperty("gateMarked");
    // 旧代码在此抛「三档候选选择记录与原始证据不一致」（sha 盖在合并前的 raw 上）
    expect(hasNativeAttemptSelection(entry)).toBe(true);
    expect(deps.invokeGlmStructuring).toHaveBeenCalledTimes(1);

    // 续跑：段缓存命中 → 不再重放三份失败稿，模型外呼 0
    const resumed = makeRunnerDeps({
      postVertex: vi.fn() as never,
      readSegmentCache: vi.fn(async () => ({ entry, generation: "1" })) as never,
    });
    await runManhuaNativeDeepReadBatch(params, resumed);
    expect(resumed.postVertex).not.toHaveBeenCalled();
    expect(resumed.readRawAttemptEvidence).not.toHaveBeenCalled();
    expect(resumed.invokeGlmStructuring).toHaveBeenCalledTimes(1);
  });

  it("GLM原文保存失败时不把已知Gemini用量冒充完整账单", async () => {
    const failure = Object.assign(new Error("原始响应未保存，本次GLM用量未知"), { currentAttemptUsageUnavailable: true });
    const deps = makeRunnerDeps({
      postVertex: vi.fn(async () => geminiResponse(makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60 }))) as never,
      invokeGlmStructuring: vi.fn(async () => { throw failure; }) as never,
    });
    const error = await runManhuaNativeDeepReadBatch(params, deps).catch((value) => value);
    expect(error).toBe(failure);
    expect(error.nativeDeepReadUsage).toMatchObject({ inputTokens: 100_000, outputTokens: 2_500, receiptComplete: false });
    expect(deps.invokeGlmStructuring).toHaveBeenCalledTimes(1);
  });

  it("解析稿落盘失败保留已付费用量，停止重试、缓存和GLM", async () => {
    const receipts: Array<{ status: string }> = [];
    const deps = makeRunnerDeps({
      postVertex: vi.fn(async () => geminiResponse(makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60 }))) as never,
      writeParsedAttemptEvidence: vi.fn(async () => { throw new Error("test parsed storage down"); }),
    });
    const failure = await runManhuaNativeDeepReadBatch({ ...params, onModelReceipt: (row) => { receipts.push(row); } }, deps)
      .then(() => null, (error: Error & { nativeDeepReadUsage?: { inputTokens: number; outputTokens: number; costCny: number } }) => error);
    expect(failure?.name).toBe("NativeDeepReadEvidencePersistenceError");
    expect(failure?.nativeDeepReadUsage).toMatchObject({ inputTokens: 100_000, outputTokens: 2_500 });
    expect(failure?.nativeDeepReadUsage?.costCny).toBeGreaterThan(0);
    expect(receipts.some((row) => row.status === "completed")).toBe(true);
    expect(deps.postVertex).toHaveBeenCalledTimes(1);
    expect(deps.waitForRetry).not.toHaveBeenCalled();
    expect(deps.writeSegmentCache).not.toHaveBeenCalled();
    expect(deps.invokeGlmStructuring).not.toHaveBeenCalled();
  });
});

describe("参数契约冻结 0901：0.70→0.65→0.60 + thinkingLevel MEDIUM", () => {
  it("generationConfig逐字段保持：thinkingConfig只有 MEDIUM 与 includeThoughts false，绝无 thinkingBudget", () => {
    expect(NATIVE_DEEP_READ_GENERATION_CONFIG.temperature).toBe(0.7);
    expect(NATIVE_DEEP_READ_GENERATION_CONFIG.maxOutputTokens).toBe(65_536);
    expect(NATIVE_DEEP_READ_GENERATION_CONFIG.candidateCount).toBe(1);
    expect(NATIVE_DEEP_READ_GENERATION_CONFIG.audioTimestamp).toBe(true);
    expect(NATIVE_DEEP_READ_GENERATION_CONFIG.responseMimeType).toBe("application/json");
    expect(NATIVE_DEEP_READ_GENERATION_CONFIG.thinkingConfig).toEqual({ thinkingLevel: "MEDIUM", includeThoughts: false });
    expect(NATIVE_DEEP_READ_GENERATION_CONFIG.thinkingConfig).not.toHaveProperty("thinkingBudget");
    expect(JSON.stringify(NATIVE_DEEP_READ_GENERATION_CONFIG)).not.toContain("thinkingBudget");
  });

  it("候选固定0.70/0.65x2/0.60x2 共五发与下限0.60（0920 用户令）", () => {
    expect([...NATIVE_DEEP_READ_RETRY_TEMPERATURES]).toEqual([0.7, 0.65, 0.65, 0.6, 0.6]);
    expect(NATIVE_DEEP_READ_TEMPERATURE_MIN).toBe(0.6);
  });

  it("候选参数：温度0.7/0.65x2/0.6x2 + MEDIUM + 默认12fps", () => {
    expect(NATIVE_DEEP_READ_GENERATION_CONFIG.temperature).toBe(0.7);
    expect([...NATIVE_DEEP_READ_RETRY_TEMPERATURES]).toEqual([0.7, 0.65, 0.65, 0.6, 0.6]);
    expect(NATIVE_DEEP_READ_GENERATION_CONFIG.thinkingConfig)
      .toEqual({ thinkingLevel: "MEDIUM", includeThoughts: false });
    expect(NATIVE_DEEP_READ_GENERATION_CONFIG.thinkingConfig).not.toHaveProperty("thinkingBudget");
    // fps由面板/CLI传入，缺省12；本轮不提高采样率。
    expect(NATIVE_DEEP_READ_DEFAULT_VIDEO_FPS).toBe(12);
    expect(parseNativeDeepReadVideoFps(undefined)).toBe(12);
  });

  it("门禁阈值冻结：离谱地板 10 秒/镜、分级线 120 秒", () => {
    expect(NATIVE_DEEP_READ_SHOT_SANITY_FLOOR_INTERVAL_SEC).toBe(10);
    expect(NATIVE_DEEP_READ_SANITY_FLOOR_MIN_SEGMENT_SEC).toBe(120);
  });

  it("建议线阈值冻结：镜数 6 秒/镜、平均镜长 6 秒、音轨 60 秒/段、cue 24 秒/条", () => {
    expect(NATIVE_DEEP_READ_SHOT_FLOOR_INTERVAL_SEC).toBe(6);
    expect(NATIVE_DEEP_READ_SHOT_AVG_MAX_SEC).toBe(6);
    expect(NATIVE_DEEP_READ_AUDIO_TRACK_FLOOR_INTERVAL_SEC).toBe(60);
    expect(NATIVE_DEEP_READ_AUDIO_CUE_FLOOR_INTERVAL_SEC).toBe(24);
    expect(NATIVE_DEEP_READ_AUDIO_TRACK_FLOOR_MIN).toBe(2);
  });

  it("正负分区版本门禁阈值：单条证据段硬上限 60 秒（0920 用户令），拆分下限仍 3 秒", () => {
    expect(NATIVE_DEEP_READ_SHOT_LONG_TAKE_HARD_MAX_SEC).toBe(60);
    expect(NATIVE_DEEP_READ_LONG_TAKE_EVIDENCE_SPLIT_MIN_SEC).toBe(3);
    expect(NATIVE_DEEP_READ_VISUAL_PLAN_VERSION).toBe("time-custom-20260905-key-shot-tiers-v3");
  });
});


describe("生成前契约与实际门禁同源", () => {
  it.each([1, 31, 120, 300, 319])("%s秒前置镜数提示词参考值仍按10%%（进缓存指纹，不随门禁 15%% 变），区别参考值与硬线", lenSec => {
    const rule = resolveNativeDeepReadDensityContract(lenSec);
    expect(rule.referenceShots).toBe(Math.ceil(lenSec / 10));
    expect(rule.minStoryShots).toBe(Math.ceil(Math.ceil(lenSec / 10) * 0.9));
    expect(rule.maxAverageSec).toBe(11);
    const prompt = buildGeminiNativeDeepReadSegmentPrompt({ episodeDurationSec: 1594,
      startSec: 319, endSec: 319 + lenSec, segmentIndex: 1, segmentCount: 5, hasAudio: true });
    const schema = buildNativeDeepReadResponseSchema({ startSec: 319, endSec: 319 + lenSec, segmentIndex: 1, hasAudio: true }) as any;
    expect(prompt).toContain(`story 至少 ${rule.minStoryShots} 条`);
    expect(schema.properties.shots.description).toContain(`story 至少 ${rule.minStoryShots} 条`);
    expect(schema.properties.shots.type).toBe("ARRAY");
    expect(schema.properties.shots.items.anyOf).toHaveLength(3);
    const keyBranch = schema.properties.shots.items.anyOf[0];
    expect(keyBranch.required).toHaveLength(6);
    expect(Object.keys(keyBranch.properties)).toHaveLength(19);
    expect(keyBranch.description).toContain("依据实际画面详写相关字段");
    expect(schema.properties.shots.items.anyOf[2].properties.hintZh.type).toBe("NULL");
    expect(schema.properties.shots.items.anyOf[1].required).toEqual(["startSec", "endSec", "evidenceRole", "detailLevel", "hintZh", "actionZh"]);
    expect(keyBranch.properties.evidenceRole.enum).toEqual(["story"]);
    expect(keyBranch.properties.startSec.description).toContain(`范围 319 至 ${319 + lenSec} 秒`);
    expect(schema.properties.keyMoments.items.properties.atSec.description).toContain(`范围 319 至 ${318.9 + lenSec} 秒`);
    expect(schema.properties.audioResolution.items.properties.chunkIndex.description).toContain("原分片序号 1");
    expect(schema.properties.audioResolution.items.properties.analysis.properties.audioTrack.items.properties.toSec.description).toContain(`本段局部整数秒，范围 0 至 ${lenSec} 秒`);
    expect(JSON.stringify(schema)).not.toContain('"maxLength"');
    expect(JSON.stringify(schema)).not.toContain('"uniqueItems"');
  });
  it("精华定义与实际秒位回看同时前置，无声结构仍为空数组", () => {
    const context = { startSec: 0, endSec: 319, segmentIndex: 0, hasAudio: false };
    const schema = buildNativeDeepReadResponseSchema(context) as any;
    const prompt = buildGeminiNativeDeepReadSegmentPrompt({ ...context, episodeDurationSec: 319, segmentCount: 1 });
    expect(prompt).toContain(schema.properties.keyMoments.description);
    expect(prompt).toContain("冲突升级、反转、真相揭示");
    expect(prompt).toContain("平淡区间可以留空");
    expect(schema.properties.audioResolution.description).toBe("本段素材没有音轨，返回空数组 []。");
    expect(schema.properties.audioResolution.type).toBe("ARRAY");
    expect(schema.properties.keyMoments).not.toHaveProperty("minItems");
    expect(schema.properties.keyMoments.items.properties).not.toHaveProperty("verified");
  });
});

it("真实schema跨段错配会在探针审计处阻止模型出站", async () => {
  const { createNativeProbeAuditedPost } = await import("./manhuaNativeDeepReadProbeRuntime.js");
  const context = { startSec: 319, endSec: 638, segmentIndex: 1, hasAudio: true };
  const body = buildGeminiNativeDeepReadSegmentRequest({ fileUri: "gs://test-bucket/segment.mp4", fps: 12,
    prompt: "离线验证", segmentContext: context });
  const post = vi.fn(async () => "仅测试");
  const audited = createNativeProbeAuditedPost(post, () => {});
  await expect(audited(body, undefined, { ...context, segmentIndex: 0 })).rejects.toThrow("不合规");
  expect(post).not.toHaveBeenCalled();
  expect(await audited(body, undefined, context)).toBe("仅测试");
  expect(post).toHaveBeenCalledTimes(1);
});

it("关键帧的小数起点向片内取值，微尾段无可表示秒位时为空", () => {
  const schema = buildNativeDeepReadResponseSchema({ startSec: 313.04, endSec: 626.04, segmentIndex: 1, hasAudio: true }) as any;
  expect(schema.properties.keyMoments.items.properties.atSec.description).toContain("范围 313.1 至 626 秒");
  const tiny = buildNativeDeepReadResponseSchema({ startSec: 313.01, endSec: 313.04, segmentIndex: 1, hasAudio: true }) as any;
  expect(tiny.properties.keyMoments.description).toContain("返回空数组 []");
  expect(tiny.properties.keyMoments.items.properties.atSec.description).toContain("keyMoments返回空数组 []");
  expect(tiny.properties.keyMoments).not.toHaveProperty("maxItems");
});

it.each([319.066667, 313.04])("实际%s秒素材的出站schema仅保留精简结构，目录不被构造过程修改", endSec => {
  const before = JSON.stringify(NATIVE_DEEP_READ_RESPONSE_SCHEMA);
  const context = { startSec: 0, endSec, segmentIndex: 0, hasAudio: true };
  const request = buildGeminiNativeDeepReadSegmentRequest({
    fileUri: "gs://test-bucket/segment.mp4", fps: 12, prompt: "离线检查，不调用模型", segmentContext: context,
  }) as any;
  // 这是本次选择的精简请求契约，不是供应商支持字段的完整清单。
  const allowed = new Set(["type", "format", "description", "nullable", "enum", "properties", "required", "items", "propertyOrdering", "anyOf"]);
  const walk = (node: Record<string, any>) => {
    for (const key of Object.keys(node)) expect(allowed.has(key), `出站schema多出${key}`).toBe(true);
    for (const child of Object.values(node.properties || {})) walk(child as Record<string, any>);
    if (node.items) walk(node.items);
    if (node.anyOf) node.anyOf.forEach(walk);
  };
  walk(request.generationConfig.responseSchema);
  expect(request.generationConfig.responseSchema.properties.audioResolution.description).toContain("包含且仅包含1个分析对象");
  expect(request.generationConfig.responseSchema.properties.keyMoments.items.properties.atSec.description)
    .toContain(`范围 0 至 ${Math.floor(endSec)} 秒`);
  expect(request.generationConfig.thinkingConfig).toEqual({ thinkingLevel: "MEDIUM", includeThoughts: false });
  expect(request.generationConfig.temperature).toBe(0.7);
  expect(request.contents[0].parts[0].videoMetadata.fps).toBe(12);
  expect(JSON.stringify(NATIVE_DEEP_READ_RESPONSE_SCHEMA)).toBe(before);
});

describe("逐镜动态观察的生产与消费", () => {
  it("新请求缺观察明确拒收，旧证据仍可只读解析；广告仅接受null占位", () => {
    const raw = makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60, hasAudio: false });
    const shots = raw.shots as Record<string, unknown>[];
    delete shots[0]!.hintZh;
    const context = { episodeIndex: 1, segmentIndex: 0, startSec: 0, endSec: 60, hasAudio: false, raw };
    expect(() => evaluateNativeDeepReadSegmentAcceptance(context)).not.toThrow();
    expect(() => evaluateNativeDeepReadSegmentAcceptance({ ...context, requireShotObservations: true }))
      .toThrow("hintZh应填写本镜实际观察");
    expect(nativeDeepReadSegmentMeetsThreeItemLine({ ...context, requireShotObservations: true })).toBe(false);
    expect(() => assertNativeDeepReadShotObservations({ shots: [
      { startSec: 0, endSec: 3, evidenceRole: "non_story_ad", hintZh: null },
      { startSec: 3, endSec: 6, evidenceRole: "story", hintZh: "背景未入画，道具无法辨认" },
    ] })).not.toThrow();
    expect(() => assertNativeDeepReadShotObservations({ shots: [
      { startSec: 0, endSec: 3, evidenceRole: "non_story_ad", hintZh: "广告商品" },
    ] })).toThrow("广告hintZh应为null");
    expect(() => assertNativeDeepReadShotObservations({ shots: [
      { startSec: 3, endSec: 6, evidenceRole: "story", hintZh: "近景" },
      { startSec: 0, endSec: 3, evidenceRole: "story", hintZh: "远景" },
    ] })).toThrow("按startSec升序");
  });

  it("GLM可保留同镜拆分观察，不能把正确文字挪到别的时间或补造观察", () => {
    const first = { startSec: 0, endSec: 10, evidenceRole: "story", hintZh: "庭院中可见长凳" };
    const second = { startSec: 10, endSec: 20, evidenceRole: "story", hintZh: "面部特写，背景未入画" };
    const sources = [{ shots: [first, second] }];
    expect(() => assertNativeDeepReadShotObservationsPreserved(sources, { shots: [
      { ...first, endSec: 5 }, { ...first, startSec: 5 }, second,
    ] })).not.toThrow();
    expect(() => assertNativeDeepReadShotObservationsPreserved(sources, { shots: [
      { ...second, hintZh: first.hintZh },
    ] })).toThrow("超出来源镜头时间");
    expect(() => assertNativeDeepReadShotObservationsPreserved(sources, { shots: [
      { ...first, hintZh: "有一把未见的长剑" },
    ] })).toThrow("hintZh丢失、改写");
  });

  it("0907 观察锁只抹平引号/空白差异：直引号来源 vs 弯引号输出通过，改字仍判改写", () => {
    const src = { startSec: 504.8, endSec: 510.5, evidenceRole: "story", hintZh: "谢小姐胸有成竹提出'投其所好'攻心之策特写。" };
    const sources = [{ shots: [src] }];
    expect(() => assertNativeDeepReadShotObservationsPreserved(sources, { shots: [{ ...src, hintZh: "谢小姐胸有成竹提出‘投其所好’攻心之策特写。" }] })).not.toThrow();
    expect(() => assertNativeDeepReadShotObservationsPreserved(sources, { shots: [{ ...src, hintZh: "谢小姐 胸有成竹提出“投其所好”攻心之策特写。" }] })).not.toThrow();
    expect(() => assertNativeDeepReadShotObservationsPreserved(sources, { shots: [{ ...src, hintZh: "谢小姐胸有成竹提出‘投其所恶’攻心之策特写。" }] })).toThrow("hintZh丢失、改写");
  });

  it("GLM来源与输出可展开answer字符串外壳", () => {
    const shot = { startSec: 0, endSec: 4.1, evidenceRole: "story", hintZh: "荒漠中小狗咬住男子的手" };
    const wrappedSource = { answer: JSON.stringify({ shots: [shot] }) };
    const wrappedOutput = { answer: JSON.stringify({ shots: [shot] }) };

    expect(unwrapNativeDeepReadStructuredAnswerEnvelope(wrappedSource)).toEqual({ shots: [shot] });
    expect(() => assertNativeDeepReadShotObservationsPreserved(
      [wrappedSource], wrappedOutput,
    )).not.toThrow();
    expect(deterministicallyMergeNativeDeepReadRawSegments([wrappedSource]).shots).toEqual([shot]);
  });

  it("实际批量入口GLM丢观察后本地补回，原始解析证据保留", async () => {
    const segments = [{ startSec: 0, endSec: 60 }];
    const base = makeGlmStructuringStub();
    const invokeGlmStructuring = vi.fn(async (prompt: { system: string; user: string }) => {
      const out = await base(prompt);
      delete (out.raw.shots as Record<string, unknown>[])[0]!.hintZh;
      return out;
    });
    const deps = makeRunnerDeps({ postVertex: makeSuccessfulEpisodePostVertex(segments) as never,
      invokeGlmStructuring: invokeGlmStructuring as never });
    await expect(runManhuaNativeDeepReadBatch({ segmentCacheSeriesKey: "hint-test", structuringModel: "glm-5.3",
      episodes: [{ episodeIndex: 1, segments, cacheSourceDigest: "a".repeat(64),
      sourceDurationSec: 60, resolveNodes: async () => [] }] }, deps)).resolves.toHaveProperty("episodes");
    expect(deps.postVertex).toHaveBeenCalledTimes(1);
    // 内容失败只按原稿恢复，GLM 不再提交。
    expect(invokeGlmStructuring).toHaveBeenCalledTimes(1);
    expect(deps.writeRawAttemptEvidence).toHaveBeenCalledTimes(1);
    expect(deps.writeParsedAttemptEvidence).toHaveBeenCalledTimes(1);
    expect(vi.mocked(deps.writeParsedAttemptEvidence).mock.calls[0]![0].parsed.shots).toEqual(
      expect.arrayContaining([expect.objectContaining({ hintZh: expect.any(String) })]));
  });
});

describe("0905 · 整片拉取真实进度（不用预估值）", () => {
  it("解析 ffmpeg -progress 文件取最后一次 out_time，三种键都认，缺失回 null", async () => {
    const { parseFfmpegProgressOutTimeSec, formatClockSec, buildNativeDeepReadSourceFetchArgs } = await import(
      "./manhuaNativeDeepReadRunner"
    );
    expect(parseFfmpegProgressOutTimeSec("frame=1\nout_time_us=1500000\nprogress=continue\nout_time_us=2573000000\nprogress=end\n")).toBe(2573);
    expect(parseFfmpegProgressOutTimeSec("out_time_ms=90000000\n")).toBe(90);
    expect(parseFfmpegProgressOutTimeSec("out_time=00:42:53.000000\n")).toBe(2573);
    expect(parseFfmpegProgressOutTimeSec("frame=1\nspeed=2x\n")).toBeNull();
    expect(parseFfmpegProgressOutTimeSec("")).toBeNull();
    expect(formatClockSec(2573)).toBe("42:53");
    expect(formatClockSec(3725)).toBe("1:02:05");
    const args = buildNativeDeepReadSourceFetchArgs({ node: { url: "https://cdn.example/x.m3u8" }, outputPath: "/tmp/a.mp4", progressPath: "/tmp/a.mp4.progress" });
    expect(args.slice(0, 8)).toEqual(["-nostdin", "-hide_banner", "-loglevel", "error", "-xerror", "-y", "-progress", "/tmp/a.mp4.progress"]);
    expect(buildNativeDeepReadSourceFetchArgs({ node: { url: "https://cdn.example/x.m3u8" }, outputPath: "/tmp/a.mp4" })).not.toContain("-progress");
  });
});

describe("0905 · 字幕只取 keyMoments 前后 2 秒", () => {
  it("过滤掉不在任何 keyMoment ±2 秒内的字幕；无 keyMoments 时原样返回", async () => {
    const { filterNativeDeepReadSubtitlesToKeyMoments } = await import("./manhuaNativeDeepReadRunner");
    const raw = {
      keyMoments: [{ atSec: 10 }, { atSec: 100.4 }],
      subtitles: [
        { atSec: 8, textZh: "留" }, { atSec: 12, textZh: "留" }, { atSec: 13, textZh: "丢" },
        { atSec: 99, textZh: "留" }, { atSec: 50, textZh: "丢" },
      ],
    };
    const out = filterNativeDeepReadSubtitlesToKeyMoments(raw);
    expect((out.subtitles as Array<{ atSec: number }>).map((s) => s.atSec)).toEqual([8, 12, 99]);
    expect(filterNativeDeepReadSubtitlesToKeyMoments({ subtitles: raw.subtitles })).toEqual({ subtitles: raw.subtitles });
  });
});

describe("0905 · 整形 JSON Schema（Qwen strict）", () => {
  it("Gemini 格式转标准 JSON Schema：类型小写、nullable 变联合、对象封闭；整形卡带三个顶层可选字段与 craftReadZh", async () => {
    const { geminiSchemaToJsonSchema, nativeDeepReadStructuringJsonSchema } = await import("./manhuaNativeDeepReadRunner");
    expect(geminiSchemaToJsonSchema({ type: "OBJECT", properties: { a: { type: "STRING", nullable: true, maxLength: 5 }, b: { type: "ARRAY", items: { type: "NUMBER" } } }, required: ["a"] } as never)).toEqual({
      type: "object", additionalProperties: false, required: ["a"],
      properties: { a: { type: ["string", "null"], maxLength: 5 }, b: { type: "array", items: { type: "number" } } },
    });
    const schema = nativeDeepReadStructuringJsonSchema() as { properties: Record<string, { type: unknown; items?: { properties?: Record<string, unknown> } }>; required: string[] };
    expect(schema.properties.excludedAdRanges.type).toBe("array");
    expect(Object.keys(schema.properties.classificationProseZh)).toContain("properties");
    expect(schema.properties.templateTitleZh.type).toBe("string");
    expect(schema.properties.methodBrief.type).toBe("object");
    expect(schema.required).toContain("methodBrief");
    expect(schema.properties.shots.items?.properties).toHaveProperty("craftReadZh");
    expect(schema.required).toContain("shots");
    for (const key of ["reusableZh", "genPromptHintZh"]) {
      expect(schema.required).toContain(key);
      expect(schema.properties[key]).toMatchObject({ type: "string", minLength: 2 });
      expect(schema.properties[key]).not.toHaveProperty("pattern");
    }
    expect(JSON.stringify(schema)).not.toMatch(/"type":"(OBJECT|ARRAY|STRING|NUMBER|INTEGER)"/);
  });
});

describe("0907 · 八坑补齐：费用闸 / 集级留存率不可达 / 三稿全败合并 / 提示词参考值与门禁分离", () => {
  it("内容判坏只支付首发，直接恢复不等累计费用上限", async () => {
    const { NATIVE_DEEP_READ_STRUCTURING_BATCH_COST_CAP_CNY } = await import("./manhuaNativeDeepReadRunner");
    expect(NATIVE_DEEP_READ_STRUCTURING_BATCH_COST_CAP_CNY).toBe(20);
    const segments = Array.from({ length: 3 }, (_, index) => ({ startSec: index * 60, endSec: (index + 1) * 60 }));
    const base = makeGlmStructuringStub();
    const invokeGlmStructuring = vi.fn(async (prompt: { system: string; user: string }) => {
      const result = await base(prompt);
      const shots = (result.raw.shots as Array<Record<string, unknown>>).map((s, i) => i === 0 ? { ...s, hintZh: "每发都改写" } : s);
      // 每发 $2 ≈ ¥14.5：第 2 发累计 ¥29 > ¥20 → 第 2 发判坏后停，不发第 3 发
      return { ...result, gateway: "openrouter", raw: { ...result.raw, shots }, costUsd: 2 };
    });
    const deps = makeRunnerDeps({ postVertex: makeSuccessfulEpisodePostVertex(segments) as never, invokeGlmStructuring: invokeGlmStructuring as never });
    await expect(runManhuaNativeDeepReadBatch({
      episodes: [{ episodeIndex: 1, resolveNodes: async () => [], segments, sourceDurationSec: 180, cacheSourceDigest: "c".repeat(64) }],
      segmentCacheSeriesKey: "cost_cap",
    }, deps)).resolves.toHaveProperty("episodes");
    // 三片均分两批（2+1），每批只付首发，判坏后从原稿恢复、不补发
    expect(invokeGlmStructuring).toHaveBeenCalledTimes(2);
    expect(glmCallFirstStarts(invokeGlmStructuring.mock.calls)).toEqual([0, 120]);
  });

  it("集级留存率闸不可达：各批留存率都过线时，确定性拼接不会再降到线下（拼接只合并同秒位同角色的重复镜）", async () => {
    const { deterministicallyMergeNativeDeepReadRawSegments, NATIVE_DEEP_READ_EPISODE_SHOT_KEEP_RATE_REJECT } = await import("./manhuaNativeDeepReadRunner");
    const mk = (offset: number, n: number) => ({ shots: Array.from({ length: n }, (_, i) => ({ startSec: offset + i * 2, endSec: offset + i * 2 + 2, evidenceRole: "story", hintZh: `镜${offset + i}` })), keyMoments: [], subtitles: [], audioResolution: [] });
    const a = mk(0, 50), b = mk(100, 50);
    const merged = deterministicallyMergeNativeDeepReadRawSegments([a, b]);
    expect((merged.shots as unknown[]).length).toBe(100);
    expect(100 / 100).toBeGreaterThanOrEqual(NATIVE_DEEP_READ_EPISODE_SHOT_KEEP_RATE_REJECT);
  });

  it("三稿全败：以评分最佳稿为底合并其他两稿，合并稿再过分片门禁；合并把越界内容挡在外面", async () => {
    const { mergeNativeDeepReadRetryDrafts } = await import("./manhuaNativeDeepReadRetryDraftMerge");
    const span = { startSec: 900, endSec: 1200 };
    const short = (hint: string, subAt: number) => {
      const raw = makeSegmentPayload({ segmentIndex: 3, startSec: span.startSec, endSec: span.startSec + 20 });
      (raw.shots as Array<Record<string, unknown>>)[0]!.hintZh = hint;
      (raw.subtitles as Array<Record<string, unknown>>).push({ atSec: subAt, textZh: hint === "稿一" ? "只有第一稿听到的这句话" : hint === "稿二" ? "越界的台词" : "第三稿自己的台词" });
      return raw;
    };
    const drafts = [
      { attemptNumber: 1, raw: short("稿一", span.startSec + 5), passedGate: false },
      { attemptNumber: 2, raw: short("稿二", span.endSec + 50), passedGate: false },   // 越界字幕
      { attemptNumber: 3, raw: short("稿三", span.startSec + 8), passedGate: false },
    ];
    const merged = mergeNativeDeepReadRetryDrafts({ segmentIndex: 3, startSec: span.startSec, endSec: span.endSec, drafts, baseAttemptNumber: 3 });
    expect(merged.stats.baseAttemptNumber).toBe(3);
    const subs = (merged.raw.subtitles as Array<{ atSec: number }>).map((s) => s.atSec);
    expect(subs).toContain(span.startSec + 5);
    expect(subs).not.toContain(span.endSec + 50);
  });

  it("提示词参考值仍按 10%（进缓存指纹），门禁判定线 30%（1008 用户令，不进指纹）", async () => {
    const m = await import("./manhuaNativeDeepReadRunner");
    expect(m.NATIVE_DEEP_READ_PROMPT_SHOT_FLOOR_RATIO).toBe(0.10);
    expect(m.NATIVE_DEEP_READ_GATE_DEVIATION_RETRY_RATIO).toBe(0.30);
    expect(m.NATIVE_DEEP_READ_GATE_TOLERANCE_RATIO).toBe(0.30);
    expect(m.resolveNativeDeepReadDensityContract(300).minStoryShots).toBe(Math.ceil(30 * 0.9));
  });
});

describe("0907 · 整形输出音轨块编号对不上段号", () => {
  it("0916 GLM 漏掉或留空的音频总结按 chunkIndex 从分片原稿补回，不覆盖 GLM 有效内容", () => {
    const rows = [0, 1].map((segmentIndex) => makeSegmentPayload({ segmentIndex, startSec: segmentIndex * 60, endSec: (segmentIndex + 1) * 60 }));
    const raw = {
      audioResolution: [
        { chunkIndex: 1, analysis: { audioTrack: [{ fromSec: 0, toSec: 60 }], audioBeatStructureZh: "GLM 保留", mixNotesZh: "   ", reusableAudioZh: "GLM 复用", genAudioHintZh: "" } },
        { chunkIndex: 0, analysis: { audioTrack: [{ fromSec: 0, toSec: 60 }], mixNotesZh: "GLM 混音" } },
      ],
    };
    (rows[1]!.audioResolution as Array<{analysis: Record<string, unknown>}>)[0]!.analysis.mixNotesZh = "第二片独有混音";
    const fixed = repairNativeDeepReadStructuredAudioSummaries(raw, rows);
    expect(fixed.restored).toBe(5);
    expect(fixed.chunks).toBe(2);
    const chunks = fixed.raw.audioResolution as Array<{ chunkIndex: number; analysis: Record<string, unknown> }>;
    expect(chunks[0]!.analysis).toMatchObject({ audioBeatStructureZh: "GLM 保留", mixNotesZh: "第二片独有混音", reusableAudioZh: "GLM 复用", genAudioHintZh: "弦乐渐强+环境声" });
    expect(chunks[1]!.analysis).toMatchObject({ audioBeatStructureZh: "先抑后扬", mixNotesZh: "GLM 混音", reusableAudioZh: "低频铺垫承压", genAudioHintZh: "弦乐渐强+环境声" });
    expect((raw.audioResolution[0]!.analysis as Record<string, unknown>).mixNotesZh).toBe("   ");
  });

  it("0916 原稿也缺字段时不编造，且输出齐全时保持对象身份", () => {
    const missingSource = { audioResolution: [{ chunkIndex: 2, analysis: { audioTrack: [] } }] };
    const missingOutput = { audioResolution: [{ chunkIndex: 2, analysis: { audioTrack: [] } }] };
    const missing = repairNativeDeepReadStructuredAudioSummaries(missingOutput, [missingSource]);
    expect(missing.restored).toBe(0);
    expect(missing.raw).toBe(missingOutput);
    const source = makeSegmentPayload({ segmentIndex: 0, startSec: 0, endSec: 60 });
    const intact = { audioResolution: source.audioResolution };
    expect(repairNativeDeepReadStructuredAudioSummaries(intact, [source]).raw).toBe(intact);
  });

  it("整体偏移（1 起）确定性映射回段号；多一块或对不上则判坏", async () => {
    const m = await import("./manhuaNativeDeepReadRunner");
    const mk = (idx: number[]) => ({ audioResolution: idx.map((chunkIndex) => ({ chunkIndex, analysis: {} })) });
    expect(m.normalizeNativeDeepReadStructuredAudioChunkIndexes(mk([3, 4, 5]), [3, 4, 5])).toMatchObject({ remapped: false });
    const shifted = m.normalizeNativeDeepReadStructuredAudioChunkIndexes(mk([4, 5, 6]), [3, 4, 5]);
    expect(shifted?.remapped).toBe(true);
    expect((shifted!.raw.audioResolution as Array<{ chunkIndex: number }>).map((c) => c.chunkIndex)).toEqual([3, 4, 5]);
    expect(m.normalizeNativeDeepReadStructuredAudioChunkIndexes(mk([0, 1, 2, 4]), [0, 1, 2, 3])).toBeNull();
    expect(m.normalizeNativeDeepReadStructuredAudioChunkIndexes(mk([0, 1, 2, 3, 4]), [0, 1, 2, 3])).toBeNull();
    expect(m.normalizeNativeDeepReadStructuredAudioChunkIndexes({ shots: [] }, [0, 1])).toMatchObject({ remapped: false });
    // 块数少于段数不判坏（0830 用户拍板丢一段音轨照常入库，覆盖修补兜住）；编号越界修不了才判坏
    expect(m.repairNativeDeepReadStructuredAudioChunks(mk([0, 1]), [0, 1, 2], true)).toMatchObject({ remapped: false });
    expect(m.repairNativeDeepReadStructuredAudioChunks(mk([1, 2, 3]), [0, 1, 2], true)?.remapped).toBe(true);
    expect(m.repairNativeDeepReadStructuredAudioChunks(mk([0, 1, 2, 4]), [0, 1, 2], true)).toBeNull();
  });

  it("缓存音轨编号错误按原稿恢复，不重整形", async () => {
    const segments = Array.from({ length: 3 }, (_, index) => ({ startSec: index * 60, endSec: (index + 1) * 60 }));
    const base = makeGlmStructuringStub();
    const invokeGlmStructuring = vi.fn(async (prompt: { system: string; user: string }) => ({ ...(await base(prompt)), gateway: "openrouter" }));
    const readStructuredBatchCache = vi.fn(async (input: { rawSegments: ReadonlyArray<Record<string, unknown>> }) => {
      const good = await base({ system: "", user: `分段卡 JSON：${JSON.stringify(input.rawSegments)}` });
      const raw = JSON.parse(JSON.stringify(good.raw)) as { audioResolution: Array<Record<string, unknown>> };
      raw.audioResolution.push({ ...raw.audioResolution[0]!, chunkIndex: 4 });
      return { schemaVersion: 1 as const, frozenContractSha256: "x", seriesKey: "s", sourceDigest: "7".repeat(64), episodeIndex: 9, segmentIndexes: [0, 1, 2],
        inputDigest: "d", raw, gateway: "openrouter", model: "glm-5.3", inputTokens: 1, outputTokens: 1, reasoningTokens: 0, costUsd: 0, savedAtIso: new Date().toISOString(), source: "formal" as const };
    });
    const deps = makeRunnerDeps({ postVertex: makeSuccessfulEpisodePostVertex(segments) as never, invokeGlmStructuring: invokeGlmStructuring as never, readStructuredBatchCache: readStructuredBatchCache as never });
    const result = await runManhuaNativeDeepReadBatch({
      episodes: [{ episodeIndex: 9, resolveNodes: async () => [], segments, sourceDurationSec: 180, cacheSourceDigest: "7".repeat(64) }],
      segmentCacheSeriesKey: "bad_cache_chunk",
    }, deps);
    expect(vi.mocked(deps.remove)).toHaveBeenCalled();
    expect(invokeGlmStructuring).not.toHaveBeenCalled();
    expect(result.episodes[0]!.result.segmentCount).toBe(3);
  });

  it("输出越界音轨按原稿恢复，无第二发", async () => {
    const segments = Array.from({ length: 3 }, (_, index) => ({ startSec: index * 60, endSec: (index + 1) * 60 }));
    const base = makeGlmStructuringStub();
    let calls = 0;
    const invokeGlmStructuring = vi.fn(async (prompt: { system: string; user: string }, _s: unknown, context: { temperature?: number }) => {
      const result = await base(prompt); calls += 1;
      if (calls === 1) {
        const raw = JSON.parse(JSON.stringify(result.raw)) as { audioResolution: Array<Record<string, unknown>> };
        raw.audioResolution.push({ ...raw.audioResolution[0]!, chunkIndex: 4 });
        return { ...result, gateway: "openrouter", raw };
      }
      // 第二个并发批次也是首发，不是第一批的重试。
      expect(context.temperature).toBe(0.7);
      return { ...result, gateway: "openrouter" };
    });
    const deps = makeRunnerDeps({ postVertex: makeSuccessfulEpisodePostVertex(segments) as never, invokeGlmStructuring: invokeGlmStructuring as never });
    const result = await runManhuaNativeDeepReadBatch({
      episodes: [{ episodeIndex: 9, resolveNodes: async () => [], segments, sourceDurationSec: 180, cacheSourceDigest: "8".repeat(64) }],
      segmentCacheSeriesKey: "chunk_index_retry",
    }, deps);
    expect(invokeGlmStructuring).toHaveBeenCalledTimes(2);
    expect(result.episodes[0]!.result.segmentCount).toBe(3);
  });
});

describe("0906 · 整形缓存与证据按整形模型分命名空间", () => {
  it("GLM 链的 callId 与 Qwen 链不同；Qwen 链与历史（无策略）callId 逐字相同，已付费缓存不失配", async () => {
    const { nativeDeepReadStructuredBatchCallId } = await import("./manhuaNativeDeepReadRunner");
    const base = { seriesKey: "series_x", sourceDigest: "a".repeat(64), episodeIndex: 7, segmentIndexes: [3, 4, 5], rawSegments: [{ shots: [] }] };
    const legacy = nativeDeepReadStructuredBatchCallId(base);
    const qwen = nativeDeepReadStructuredBatchCallId({ ...base, structuringPolicy: "structuring_chain_qwen_first" });
    const glm = nativeDeepReadStructuredBatchCallId({ ...base, structuringPolicy: "structuring_chain" });
    expect(qwen).toBe(legacy);
    expect(glm).not.toBe(legacy);
    expect(glm).toMatch(/^native-structuring-[a-f0-9]{64}$/);
  });
});

describe("0905 · 整形按批次序号分流链", () => {
  it("Qwen 首发：第 1 批 北京→EvoLink→OpenRouter，第 2 批 新加坡→OpenRouter→EvoLink；GLM 各批一律 OpenRouter 首发", async () => {
    const { nativeDeepReadStructuringGatewayOrder } = await import("./manhuaNativeDeepReadRunner");
    expect(nativeDeepReadStructuringGatewayOrder("structuring_chain_qwen_first", 0)).toEqual(["plan_bj_qwen", "evolink_glm", "openrouter"]);
    expect(nativeDeepReadStructuringGatewayOrder("structuring_chain_qwen_first", 1)).toEqual(["plan_sg_qwen", "openrouter", "evolink_glm"]);
    expect(nativeDeepReadStructuringGatewayOrder("structuring_chain_qwen_first", 2)).toEqual(["plan_bj_qwen", "evolink_glm", "openrouter"]);
    expect(nativeDeepReadStructuringGatewayOrder("structuring_chain", 0)[0]).toBe("openrouter");
    expect(nativeDeepReadStructuringGatewayOrder("structuring_chain", 1)[0]).toBe("evolink_glm");
  });

  it("整形模型只允许 GLM；旧 Qwen 值明确拒绝", async () => {
    const m = await import("./manhuaNativeDeepReadRunner");
    expect(() => m.nativeDeepReadStructuringPolicyForModel("qwen3.8-max")).toThrow("只允许 glm-5.3-flashx");
    expect(m.nativeDeepReadStructuringPolicyForModel(undefined)).toBe("structuring_chain");
    expect(m.nativeDeepReadStructuringPolicyForModel("glm-5.3")).toBe("structuring_chain");
    expect(m.nativeDeepReadStructuringStartedLabel("structuring_chain")).not.toMatch(/^Qwen3\.8-Max/);
    // GLM 链的兜底档必须含 Qwen 两档，Qwen 链的兜底档必须含 GLM 两档（两档败切对方）
    // 0907 用户令：GLM 并发批次分流首发，第 1 批 OpenRouter→EvoLink，第 2 批 EvoLink→OpenRouter；不切 Qwen
    expect(m.nativeDeepReadStructuringGatewayOrder("structuring_chain", 0)).toEqual(["openrouter", "evolink_glm"]);
    expect(m.nativeDeepReadStructuringGatewayOrder("structuring_chain", 1)).toEqual(["evolink_glm", "openrouter"]);
  });

  it("上下文里的 gatewayPolicy / gatewayOrder 原样落到网关请求；严格 schema 始终随请求", async () => {
    const { invokeNativeDeepReadGlmStructuring } = await import("./manhuaNativeDeepReadRunner");
    const seen: Array<Record<string, unknown>> = [];
    const invoke = vi.fn(async (p: GlmParams) => {
      seen.push(p as unknown as Record<string, unknown>);
      const content = '{"shots":[{"startSec":0,"endSec":12}]}';
      await p.onRawResponse!({ gateway: "plan_bj_qwen", model: "qwen3.8-max", httpStatus: 200, contentType: "application/json",
        bodyText: JSON.stringify({ content }), bodyComplete: true, receivedBytes: 10 });
      p.validateContent!(content);
      return { gateway: "plan_bj_qwen", model: "qwen3.8-max", gatewayTrace: [], usage: { prompt_tokens: 1, completion_tokens: 1 },
        choices: [{ finish_reason: "stop" }], requestId: "r" } as never;
    });
    const upload = vi.fn(async () => ({ created: true, generation: "1" }));
    const deps = { invoke, evidence: { upload: upload as never, getBucket: () => "mv-studio-pro-vertex-video-temp" } };
    for (const policy of ["structuring_chain", "structuring_chain_qwen_first"] as const) {
      await invokeNativeDeepReadGlmStructuring({ system: "s", user: "u" }, undefined,
        { callId: `c-${policy}`, gatewayPolicy: policy, gatewayOrder: policy === "structuring_chain" ? ["evolink_glm", "openrouter"] : ["plan_bj_qwen", "evolink_glm"] }, deps);
    }
    expect(seen[0]).toMatchObject({ gatewayPolicy: "structuring_chain", gatewayOrder: ["evolink_glm", "openrouter"] });
    expect(seen[1]).toMatchObject({ gatewayPolicy: "structuring_chain_qwen_first", gatewayOrder: ["plan_bj_qwen", "evolink_glm"] });
    for (const p of seen) {
      expect(p.responseJsonSchema).toMatchObject({ name: expect.any(String) });
      expect(p.thinkingBudget).toBe(32_768);
      expect(p.gatewayTimeoutMsOverrides).toMatchObject({ plan_bj_qwen: 25 * 60_000, evolink_glm: 20 * 60_000 });
    }
  });
});


describe("0906 学习两栏必填与整形漏栏恢复", () => {
  for (const key of ["reusableZh", "genPromptHintZh"]) {
    for (const value of [undefined, "", " \n "]) {
      it(`${key} 缺省或空白不通过新分片检查`, () => {
        const input = { episodeIndex: 1, segmentIndex: 0, startSec: 0, endSec: 60, hasAudio: true };
        expect(() => assertNativeDeepReadSegmentDensity({ ...input,
          raw: { ...makeSegmentPayload(input), [key]: value },
        })).toThrow("必须有非空内容");
      });
    }
  }
  it.each(["reusableZh", "genPromptHintZh"])("实际门禁不把 %s 缺失与低覆盖组合降成放行警告", async (key) => {
    const { NativeDeepReadRequiredEvidenceError } = await import("./manhuaNativeDeepReadRunner");
    const input = { episodeIndex: 1, segmentIndex: 0, startSec: 0, endSec: 60, hasAudio: true, requireShotObservations: true };
    const raw = { ...makeSegmentPayload({ ...input, endSec: 1 }), [key]: undefined };
    expect(() => evaluateNativeDeepReadSegmentAcceptance({ ...input, raw }))
      .toThrow(NativeDeepReadRequiredEvidenceError);
    try { evaluateNativeDeepReadSegmentAcceptance({ ...input, raw }); } catch (error) {
      expect(error).toMatchObject({ code: "required_summary_missing" });
    }
    // 补齐摘要以后，原有覆盖率硬门依然拒绝这份仅覆盖1秒的原稿。
    expect(() => evaluateNativeDeepReadSegmentAcceptance({ ...input, raw: {
      ...raw, reusableZh: "真实手法", genPromptHintZh: "真实要素",
    } })).toThrow("覆盖率");
  });
  it("实际runner缺栏首发不放行，下一发正文齐全后才进入整形", async () => {
    const segment = { segmentIndex: 0, startSec: 0, endSec: 60, hasAudio: true };
    const postVertex = vi.fn()
      .mockResolvedValueOnce(geminiResponse({ ...makeSegmentPayload(segment), reusableZh: undefined }))
      .mockResolvedValueOnce(geminiResponse(makeSegmentPayload(segment)));
    const deps = makeRunnerDeps({ postVertex: postVertex as never });
    const result = await runManhuaNativeDeepReadBatch({ episodes: [{
      ...twoSegmentEpisode, segments: [{ startSec: 0, endSec: 60 }], sourceDurationSec: 60,
    }] }, deps);
    expect(postVertex).toHaveBeenCalledTimes(2);
    expect(deps.invokeGlmStructuring).toHaveBeenCalledTimes(1);
    expect(result.episodes[0]!.result.reusableZh).toContain("开场即冲突的通用做法");
    expect(result.episodes[0]!.result.genPromptHintZh).toContain("景别递进+顶光");
  });
  it("单批整形漏掉两栏，从原始证据恢复且不追加模型调用", async () => {
    const base = makeGlmStructuringStub();
    const invokeGlmStructuring = vi.fn(async (prompt: { system: string; user: string }) => {
      const result = await base(prompt);
      delete result.raw.reusableZh;
      result.raw.genPromptHintZh = " ";
      return result;
    });
    const deps = makeRunnerDeps({
      postVertex: makeSuccessfulEpisodePostVertex(twoSegmentEpisode.segments) as never,
      invokeGlmStructuring: invokeGlmStructuring as never,
    });
    const result = await runManhuaNativeDeepReadBatch({ episodes: [twoSegmentEpisode] }, deps);
    expect(result.episodes[0]!.result.reusableZh).toContain("开场即冲突的通用做法");
    expect(result.episodes[0]!.result.genPromptHintZh).toContain("景别递进+顶光");
    // 1015 起两片均分双路：每批各一次整形，漏栏不追加调用
    expect(invokeGlmStructuring).toHaveBeenCalledTimes(2);
    expect(glmCallFirstStarts(invokeGlmStructuring.mock.calls)).toEqual([0, 60]);
    expect(deps.postVertex).toHaveBeenCalledTimes(2);
  });
});


describe("0906 摘要必填跨路径回归", () => {
  it("两栏非空检查不改变原始读片 schema，历史请求指纹保持", () => {
    const previous = JSON.parse(JSON.stringify(NATIVE_DEEP_READ_RESPONSE_SCHEMA));
    expect(createHash("sha256").update(JSON.stringify(previous)).digest("hex"))
      .toBe("188453ff58a8cd15464da434a0664f15bde6e57602ca9f4cd9d05b65e1b0be75");
  });
  it("九片5+4整形各自漏栏，逐批恢复完整两栏且只有两次整形", async () => {
    const segments = Array.from({ length: 9 }, (_, index) => ({ startSec: index * 60, endSec: (index + 1) * 60 }));
    const base = makeGlmStructuringStub();
    const invokeGlmStructuring = vi.fn(async (prompt: { system: string; user: string }) => {
      const result = await base(prompt);
      delete result.raw.reusableZh;
      delete result.raw.genPromptHintZh;
      return result;
    });
    const deps = makeRunnerDeps({ postVertex: makeSuccessfulEpisodePostVertex(segments) as never, invokeGlmStructuring: invokeGlmStructuring as never });
    const result = await runManhuaNativeDeepReadBatch({ episodes: [{ ...twoSegmentEpisode, segments, sourceDurationSec: 540 }] }, deps);
    expect(result.episodes[0]!.result.reusableZh).toContain("开场即冲突的通用做法");
    expect(result.episodes[0]!.result.genPromptHintZh).toContain("景别递进+顶光");
    expect(invokeGlmStructuring).toHaveBeenCalledTimes(2);
    expect(deps.postVertex).toHaveBeenCalledTimes(9);
  });
  it("缺栏整形缓存直接从对应原稿恢复，不删除缓存、不重整形", async () => {
    const readStructuredBatchCache = vi.fn(async (input: { rawSegments: Array<Record<string, unknown>> }) => ({
      raw: { answer: JSON.stringify({ ...deterministicallyMergeNativeDeepReadRawSegments(input.rawSegments), ...validGeneratedAnalysisFixture, reusableZh: undefined, genPromptHintZh: " " }) },
    }));
    const deps = makeRunnerDeps({ postVertex: makeSuccessfulEpisodePostVertex(twoSegmentEpisode.segments) as never, readStructuredBatchCache: readStructuredBatchCache as never });
    const result = await runManhuaNativeDeepReadBatch({ episodes: [{ ...twoSegmentEpisode, cacheSourceDigest: "a".repeat(64) }], segmentCacheSeriesKey: "summary_cache_test" }, deps);
    expect(result.episodes[0]!.result.reusableZh).toContain("开场即冲突的通用做法");
    expect(result.episodes[0]!.result.genPromptHintZh).toContain("景别递进+顶光");
    expect(deps.invokeGlmStructuring).not.toHaveBeenCalled();
    expect(deps.remove).not.toHaveBeenCalledWith(expect.objectContaining({ objectName: expect.stringContaining("structured") }));
  });
});

describe("三分支必填结构与实际时间类型", () => {
  const context = { episodeIndex: 1, segmentIndex: 0, startSec: 0, endSec: 6, hasAudio: false, requireShotObservations: true, requireShotDetailLevels: true };
  const full = () => {
    const raw = makeSegmentPayload({ ...context });
    raw.keyMoments = [{ atSec: 3, kindZh: "剧情", noteZh: "测试关键动作" }];
    for (const shot of raw.shots as Array<Record<string, unknown>>) shot.detailLevel = "key";
    return raw;
  };
  it("先记录时间与实际内容，保留详简分支但不强迫18项全写", () => {
    const schema = buildNativeDeepReadResponseSchema(context) as any;
    for (const branch of schema.properties.shots.items.anyOf) {
      expect(branch.propertyOrdering.slice(0, 4)).toEqual(["startSec", "endSec", "evidenceRole", "detailLevel"]);
    }
    const prompt = buildGeminiNativeDeepReadSegmentPrompt({ episodeDurationSec: 6, ...context, segmentCount: 1 });
    expect(prompt).toContain("实际相同的呈现方式可以重复");
    expect(prompt).toContain("覆盖100%");
    expect(prompt).not.toMatch(/完整生成本镜18项|所有必填描述非空|看不清时|至少覆盖.*90%/);
    expect(prompt).not.toContain("每条shots先输出detailLevel");
    expect(prompt).not.toMatch(/允许.{0,8}[5五]|容差|容忍/);
  });
  it("重试反馈列出画面缺口，不再把可选字段缺失当作补读要求", () => {
    const feedback = buildNativeDeepReadPrimaryRepairFeedback({ startSec: 0, endSec: 60, raw: {
      keyMoments: [{ atSec: 47.5 }], shots: [{ startSec: 0, endSec: 41.5, evidenceRole: "story", hintZh: "观察", actionZh: "动作" },
        { startSec: 42.6, endSec: 44.8, evidenceRole: "story", hintZh: "观察", actionZh: "动作" }],
    } })!;
    expect(feedback).toContain("画面时间轴未记录41.5–42.6秒，44.8–60秒");
    expect(feedback).toContain("全片绝对秒");
    expect(feedback).not.toContain("lightingZh");
    expect(feedback).not.toMatch(/允许|容差|90%|不合格/);
  });
  it("剧情保留五项基础内容与标记，详简都允许可选细节，广告保持占位", () => {
    const schema = buildNativeDeepReadResponseSchema(context) as any;
    const branches = schema.properties.shots.items.anyOf;
    expect(branches.map((branch: any) => branch.properties.detailLevel.enum)).toEqual([["key"], ["brief"], ["ad"]]);
    expect(branches.map((branch: any) => branch.required.length)).toEqual([6, 6, 5]);
    for (const branch of branches.slice(0, 2)) {
      expect(branch.required).toEqual(["startSec", "endSec", "evidenceRole", "detailLevel", "hintZh", "actionZh"]);
      expect(Object.keys(branch.properties)).toHaveLength(19);
    }
    expect(branches[2].required).toEqual(Object.keys(branches[2].properties));
    expect(branches[0].properties.hintZh.nullable).toBe(false);
    expect(branches[2].properties.hintZh.type).toBe("NULL");
  });
  it("基础字段缺失拒收，可选描述缺省或为空均不强迫补写", () => {
    const good = full();
    expect(evaluateNativeDeepReadSegmentAcceptance({ ...context, raw: good }).retry).toBe(false);
    for (const field of Object.keys(NATIVE_DEEP_READ_RESPONSE_SCHEMA.properties.shots.items.properties)) {
      const raw = structuredClone(good);
      delete (raw.shots as Array<Record<string, unknown>>)[0]![field];
      if (["startSec", "endSec", "evidenceRole", "hintZh", "actionZh"].includes(field)) {
        expect(() => evaluateNativeDeepReadSegmentAcceptance({ ...context, raw }), field).toThrow();
      } else {
        expect(evaluateNativeDeepReadSegmentAcceptance({ ...context, raw }).retry, field).toBe(false);
        expect((raw.shots as Array<Record<string, unknown>>)[0]![field]).toBeUndefined();
        if (field !== "unitTypeZh") {
          (raw.shots as Array<Record<string, unknown>>)[0]![field] = "";
          expect(evaluateNativeDeepReadSegmentAcceptance({ ...context, raw }).retry, field).toBe(false);
        }
      }
    }
  });
  it("详简不增加字段非空要求，广告不能标为剧情分支", () => {
    const wrongKey = full();
    (wrongKey.shots as any[])[0].detailLevel = "brief";
    expect(evaluateNativeDeepReadSegmentAcceptance({ ...context, raw: wrongKey }).retry).toBe(false);
    delete (wrongKey.shots as any[])[0].lightingZh;
    expect(evaluateNativeDeepReadSegmentAcceptance({ ...context, raw: wrongKey }).retry).toBe(false);
    expect(() => assertNativeDeepReadShotDetailLevels({ shots: [{ startSec: 0, endSec: 6, evidenceRole: "non_story_ad", detailLevel: "key", hintZh: null }] })).toThrow("应为ad");
  });
  it("普通镜额外写重点细节在新响应和缓存复验均通过，保留原文", () => {
    // 0907 起读片门禁拒收 0 条重点时刻，改为保留重点时刻、把所有镜标成简写镜（简写镜多写了重点细节照样放行）
    const detailedBrief = full();
    for (const shot of detailedBrief.shots as Array<Record<string, unknown>>) shot.detailLevel = "brief";
    const original = structuredClone(detailedBrief);
    expect(evaluateNativeDeepReadSegmentAcceptance({ ...context, raw: detailedBrief }).retry).toBe(false);
    expect(nativeDeepReadSegmentMeetsThreeItemLine({ ...context, requireShotDetailLevels: false, raw: detailedBrief })).toBe(true);
    expect(detailedBrief).toEqual(original);
  });
  it("新响应缺标记拒绝；历史无标记或缺可选描述可复用", () => {
    const raw = full();
    for (const shot of raw.shots as any[]) delete shot.detailLevel;
    expect(() => evaluateNativeDeepReadSegmentAcceptance({ ...context, raw })).toThrow("detailLevel 缺失");
    expect(evaluateNativeDeepReadSegmentAcceptance({ ...context, requireShotDetailLevels: false, raw }).retry).toBe(false);
    delete (raw.shots as any[])[0].lightingZh;
    expect(evaluateNativeDeepReadSegmentAcceptance({ ...context, requireShotDetailLevels: false, raw }).retry).toBe(false);
  });
  it("简写镜仅5项内容、广告仅分类时间和null观察可通过", () => {
    const brief = makeSegmentPayload(context);
    brief.shots = (brief.shots as any[]).map(shot => ({ detailLevel: "brief", startSec: shot.startSec, endSec: shot.endSec, evidenceRole: "story", hintZh: shot.hintZh, actionZh: shot.actionZh }));
    expect(evaluateNativeDeepReadSegmentAcceptance({ ...context, raw: brief }).retry).toBe(false);
    const briefShots = brief.shots as Array<Record<string, unknown>>;
    const ad = { ...brief, shots: [{ detailLevel: "ad", startSec: 0, endSec: 1, evidenceRole: "non_story_ad", hintZh: null }, { ...briefShots[0], startSec: 1 }, ...briefShots.slice(1)] };
    expect(evaluateNativeDeepReadSegmentAcceptance({ ...context, raw: ad }).retry).toBe(false);
  });
  it("全部历史指纹和整形Schema保持字节身份，新请求使用新指纹", async () => {
    const input = { sourceDigest: "a".repeat(64), episodeIndex: 1, episodeDurationSec: 1122, segment: { startSec: 281, endSec: 562 }, segmentIndex: 1, segmentCount: 4, hasAudio: true, videoFps: 10 };
    expect(nativeDeepReadSegmentCacheFingerprint({ ...input, legacyBeforeCoverage0906: true, legacyBefore0920: true })).toBe("f3872c24c83082deae199217143260d47944cb496224f89afa60af382b666ea3");
    expect(nativeDeepReadSegmentCacheFingerprint({ ...input, legacyBeforeExplicitShotWindows0906: true, legacyBefore0920: true })).toBe("6f637b3628b5b7e919456911caa9789fd5b5e55e3d539458990e3d42a6be6bb6");
    expect(nativeDeepReadSegmentCacheFingerprint({ ...input, legacyBeforeRequiredBranches0906: true, legacyBefore0920: true })).toBe("ce7d5593718e491e66b24c4b9389f8719006557e376a0071c76b10a1a52d6434");
    expect(nativeDeepReadSegmentCacheFingerprint({ ...input, legacyBeforeStrict0906: true, legacyBefore0920: true })).toBe("7e41253732e877823905f0d834f8eacd9c83e8c663cd0623bb3716a9230ee47f");
    expect(nativeDeepReadSegmentCacheFingerprint(input)).not.toBe("ce7d5593718e491e66b24c4b9389f8719006557e376a0071c76b10a1a52d6434");
    const { nativeDeepReadStructuringJsonSchema } = await import("./manhuaNativeDeepReadRunner");
    // 1004（2538a8e0）整形Schema按需求新增必填 methodBrief，c343b78c… → 93f34623…；整形缓存对象名不含Schema，不影响已付费批次复用。
    expect(createHash("sha256").update(JSON.stringify(nativeDeepReadStructuringJsonSchema())).digest("hex")).toBe("93f346236b64c0b444d529a48e6bccef3e092a6e61fd6b3abb846c8be2a3878a");
  });
});


describe("音画覆盖补读与实测字数上限", () => {
  it("局部声音与绝对画面缺口分别标注，重叠和越界不能增加覆盖", () => {
    const raw = { shots: [{ startSec: 250, endSec: 305 }, { startSec: 300, endSec: 305 }, { startSec: 310, endSec: 330 }],
      audioResolution: [{ chunkIndex: 3, analysis: { audioTrack: [{ fromSec: -5, toSec: 10 }, { fromSec: 0, toSec: 10 }] } }] };
    const feedback = buildNativeDeepReadPrimaryRepairFeedback({ raw, startSec: 300, endSec: 320, hasAudio: true, segmentIndex: 3 });
    expect(feedback).toContain("画面时间轴未记录305–310秒（全片绝对秒）");
    expect(feedback).toContain("音轨时间轴未记录10–20秒（本段局部秒，0秒对应全片300秒）");
    expect(feedback).not.toMatch(/90%|18项|缺字段|lightingZh/);
  });
  it("空响应仍能反馈整段音画缺口，无音轨素材不产生声音补读", () => {
    const input = { raw: {}, startSec: 281, endSec: 562 };
    expect(buildNativeDeepReadPrimaryRepairFeedback({ ...input, hasAudio: true })).toContain("音轨时间轴未记录0–281秒");
    expect(buildNativeDeepReadPrimaryRepairFeedback({ ...input, hasAudio: false })).not.toContain("音轨时间轴未记录");
  });
  it("错误音轨分片身份不冒充当前分片已听完", () => {
    const raw = { shots: [{ startSec: 281, endSec: 562 }], audioResolution: [{ chunkIndex: 0, analysis: { audioTrack: [{ fromSec: 0, toSec: 281 }] } }] };
    expect(buildNativeDeepReadPrimaryRepairFeedback({ raw, startSec: 281, endSec: 562, hasAudio: true, segmentIndex: 1 }))
      .toContain("音轨时间轴未记录0–281秒");
  });
  it("可选描述缺省不制造补读请求，不填充原始证据", () => {
    const raw = { keyMoments: [{ atSec: 3 }], shots: [{ startSec: 0, endSec: 6, evidenceRole: "story", hintZh: "男子站在门边", actionZh: "男子保持站立" }] };
    const before = structuredClone(raw);
    expect(buildNativeDeepReadPrimaryRepairFeedback({ raw, startSec: 0, endSec: 6, hasAudio: false })).toBeUndefined();
    expect(raw).toEqual(before);
  });
  it("原有14项字数上限逐项保留，首发重试都不带内容非空和差异化强迫", () => {
    const caps = { hintZh: 80, compositionZh: 80, cameraMoveZh: 80, blockingZh: 70, bodyActionZh: 70, limbPropActionZh: 70,
      relationshipReactionZh: 60, actionZh: 60, microExpressionZh: 58, gazeBreathZh: 58, lightingZh: 58, transitionInZh: 50, shotSizeZh: 28, angleZh: 28 };
    const context = { startSec: 0, endSec: 60, segmentIndex: 0, hasAudio: true };
    const schema = buildNativeDeepReadResponseSchema(context) as any;
    for (const branch of schema.properties.shots.items.anyOf.slice(0, 2)) {
      for (const [field, cap] of Object.entries(caps)) expect(branch.properties[field].description, field).toContain(`≤${cap}字`);
    }
    for (const rejectedReasonZh of [undefined, "音轨时间轴未记录45–60秒"]) {
      const prompt = buildGeminiNativeDeepReadSegmentPrompt({ ...context, episodeDurationSec: 60, segmentCount: 1, rejectedReasonZh });
      expect(prompt).toContain("覆盖100%");
      expect(prompt).not.toMatch(/18字段|18 字段|18项|看不清时|未入画时明确|无法辨认时明确|逐字相同|雷同描述|至少覆盖.*90%/);
      expect(JSON.stringify(schema)).not.toMatch(/18项内容|18字段逐项非空|至少覆盖.*90%/);
    }
  });
});


it("本地恢复保留有效GLM分析；原稿也不完整时仍拒绝且不编造", async () => {
  const {recoverNativeStructuringFromSource} = await import("./manhuaNativeDeepReadRunner");
  const rows = [makeSegmentPayload({segmentIndex:0,startSec:0,endSec:60})];
  const raw = structuredClone(rows[0]!);
  raw.templateTitleZh = "保留标题";
  raw.classificationProseZh = {emotionZh:"情绪",narrativeZh:"叙事",performanceZh:"表演",audiovisualZh:"视听",audienceZh:"观众"};
  (raw.shots as Record<string,unknown>[])[0]!.hintZh = "错误改写";
  const fixed = recoverNativeStructuringFromSource(raw, rows, [0], true);
  expect(fixed.templateTitleZh).toBe("保留标题");
  expect(fixed.classificationProseZh).toEqual(raw.classificationProseZh);
  expect(fixed.shots).toEqual(rows[0]!.shots);
  expect(() => recoverNativeStructuringFromSource({}, [], [0], true)).toThrow();
});

/**
 * 0920 用户令：「單一分片如果連讀五次都不通過，就升級成Gemini 3.1 pro來讀」
 * 「如果重是五次都不通過，保留分片，不報錯，換Gemini 3.1 pro來讀，直接從0.7--0.65--0.6」。
 * 1110 用户令：升级模型按配置决定（MANHUA_DEEP_READ_ESCALATION_MODEL，缺省同首读模型 = 不升级），不再写死 3.1 Pro。
 */
describe("0920 读片升级档（1110 起升级模型按配置）：单片五发不过 → 不报错 → 升级配置的模型三档重读", () => {
  afterEach(() => { vi.unstubAllEnvs(); });
  const fullSegments = [0, 319, 638, 957, 1276].map((startSec, index) => ({
    startSec, endSec: index === 4 ? 1594 : startSec + 319,
  }));
  function selectedParams(indexes: number[]): NativeDeepReadSelectedSegmentsParams {
    return {
      seriesKey: "test_escalation_0920", sourceDigest: "e".repeat(64),
      sourceDurationSec: 1594, segments: fullSegments, videoFps: 12,
      selectedSegmentIndexes: indexes,
      preparedVideos: indexes.map((index) => ({
        ...fullSegments[index]!, gsUri: `gs://test-bucket/seg-${index}.mp4`,
        temporaryGcs: { bucket: "test-bucket", objectName: `seg-${index}.mp4` },
        bytes: 123456, hasAudio: true,
      })),
    };
  }
  const modelsOf = (spy: unknown) => (spy as ReturnType<typeof vi.fn>).mock.calls.map((call) => call[3]);
  const tempsOf = (spy: unknown) => (spy as ReturnType<typeof vi.fn>).mock.calls
    .map((call) => (call[0] as { generationConfig: { temperature: number } }).generationConfig.temperature);

  it("1110 缺省配置（2026-12-17 起首读 Hydrogen）：升级模型同首读 → 不升级、不转 Pro，停在五发", async () => {
    vi.stubEnv("GEMINI_DEFAULT_MODEL", "");
    vi.stubEnv("MANHUA_DEEP_READ_MODEL", "");
    vi.stubEnv("MANHUA_DEEP_READ_ESCALATION_MODEL", "");
    const short = makeSegmentPayload({ segmentIndex: 3, startSec: 957, endSec: 977 });
    const deps = makeRunnerDeps({ postVertex: vi.fn().mockResolvedValue(geminiResponse(short)) });
    const error = await runManhuaNativeDeepReadSelectedSegments(
      { ...selectedParams([3]), readModel: "gemini-4-hydrogen" }, deps).catch((e) => e);
    expect(error).toBeInstanceOf(Error);
    expect(deps.postVertex).toHaveBeenCalledTimes(5);
    expect(new Set(modelsOf(deps.postVertex))).toEqual(new Set(["gemini-4-hydrogen"]));
    expect(deps.writeRawAttemptEvidence).toHaveBeenCalledTimes(5);
  });

  it("站长 2026-12-17 Q2：Hydrogen 五发都不过不升级（不改 3.8 Flash、即使 env 配 Carbon / 3.1 Pro 也不升），停在五发", async () => {
    for (const escalation of ["gemini-4-carbon", "gemini-3.1-pro-preview", "gemini-3.8-flash"]) {
      vi.stubEnv("MANHUA_DEEP_READ_ESCALATION_MODEL", escalation);
      const short = makeSegmentPayload({ segmentIndex: 3, startSec: 957, endSec: 977 });
      const deps = makeRunnerDeps({ postVertex: vi.fn().mockResolvedValue(geminiResponse(short)), postEvolink: vi.fn() });
      const error = await runManhuaNativeDeepReadSelectedSegments(
        { ...selectedParams([3]), readModel: "gemini-4-hydrogen" }, deps).catch((e) => e);
      expect(error).toBeInstanceOf(Error);
      expect(deps.postVertex).toHaveBeenCalledTimes(5);
      expect(deps.postEvolink).not.toHaveBeenCalled();
      expect(new Set(modelsOf(deps.postVertex))).toEqual(new Set(["gemini-4-hydrogen"]));
    }
  });

  it("配置 MANHUA_DEEP_READ_ESCALATION_MODEL=3.1 Pro（用户批准时）：配置首读模型五发全不过再跑 3.1 Pro 三档（共 8 发），温度从 0.7 重新开始", async () => {
    // 首读用配置出来的非 Hydrogen 样本（当前合同模型）；Hydrogen 按 Q2 不升级，见上一例
    vi.stubEnv("MANHUA_DEEP_READ_MODEL", "gemini-3.9-flash");
    vi.stubEnv("MANHUA_DEEP_READ_ESCALATION_MODEL", "gemini-3.1-pro-preview");
    const short = makeSegmentPayload({ segmentIndex: 3, startSec: 957, endSec: 977 });
    const deps = makeRunnerDeps({ postVertex: vi.fn().mockResolvedValue(geminiResponse(short)) });
    // 「不报错」指的是**五发不过不停手、改升级**；升级三档也全废时仍按既有硬门拒收（覆盖率 6.3%）
    const error = await runManhuaNativeDeepReadSelectedSegments(
      { ...selectedParams([3]), readModel: "gemini-3.9-flash" }, deps).catch((e) => e);
    expect(error).toBeInstanceOf(Error);
    expect(String(error.message)).toContain("覆盖率");
    expect(deps.postVertex).toHaveBeenCalledTimes(8);
    expect(modelsOf(deps.postVertex)).toEqual([
      "gemini-3.9-flash", "gemini-3.9-flash", "gemini-3.9-flash", "gemini-3.9-flash", "gemini-3.9-flash",
      "gemini-3.1-pro-preview", "gemini-3.1-pro-preview", "gemini-3.1-pro-preview",
    ]);
    expect(tempsOf(deps.postVertex)).toEqual([0.7, 0.65, 0.65, 0.6, 0.6, 0.7, 0.65, 0.6]);
    // 保留分片：八发的原稿与解析稿都落了永久证据，下次续跑不重买
    expect(deps.writeRawAttemptEvidence).toHaveBeenCalledTimes(8);
    expect(deps.writeParsedAttemptEvidence).toHaveBeenCalledTimes(8);
  });

  it("升级档第一发就过：总共 6 发，采用配置升级模型那一稿", async () => {
    vi.stubEnv("MANHUA_DEEP_READ_MODEL", "gemini-3.9-flash");
    vi.stubEnv("MANHUA_DEEP_READ_ESCALATION_MODEL", "gemini-3.1-pro-preview");
    const short = makeSegmentPayload({ segmentIndex: 3, startSec: 957, endSec: 977 });
    const healthy = makeSegmentPayload({ segmentIndex: 3, startSec: 957, endSec: 1276 });
    const postVertex = vi.fn()
      .mockResolvedValueOnce(geminiResponse(short)).mockResolvedValueOnce(geminiResponse(short))
      .mockResolvedValueOnce(geminiResponse(short)).mockResolvedValueOnce(geminiResponse(short))
      .mockResolvedValueOnce(geminiResponse(short))
      .mockResolvedValueOnce(geminiResponse(healthy));
    const deps = makeRunnerDeps({ postVertex });
    const result = await runManhuaNativeDeepReadSelectedSegments(
      { ...selectedParams([3]), readModel: "gemini-3.9-flash" }, deps);
    expect(postVertex).toHaveBeenCalledTimes(6);
    expect(modelsOf(postVertex)[5]).toBe("gemini-3.1-pro-preview");
    expect(tempsOf(postVertex)[5]).toBe(0.7);
    expect(result.segments[0]!.raw.shots).toEqual(healthy.shots);
  });

  it("配置的新读片模型同样按配置升级（不写死模型名）", async () => {
    vi.stubEnv("MANHUA_DEEP_READ_MODEL", "gemini-3.9-flash");
    vi.stubEnv("MANHUA_DEEP_READ_ESCALATION_MODEL", "gemini-4.0-flash");
    const short = makeSegmentPayload({ segmentIndex: 3, startSec: 957, endSec: 977 });
    const deps = makeRunnerDeps({ postVertex: vi.fn().mockResolvedValue(geminiResponse(short)) });
    await runManhuaNativeDeepReadSelectedSegments(
      { ...selectedParams([3]), readModel: "gemini-3.9-flash" }, deps).catch((e) => e);
    expect(modelsOf(deps.postVertex)).toEqual([
      "gemini-3.9-flash", "gemini-3.9-flash", "gemini-3.9-flash", "gemini-3.9-flash", "gemini-3.9-flash",
      "gemini-4.0-flash", "gemini-4.0-flash", "gemini-4.0-flash",
    ]);
  });

  it("在途旧 3.1 Pro 任务保持原合同：不升级，仍然只发五次", async () => {
    const short = makeSegmentPayload({ segmentIndex: 3, startSec: 957, endSec: 977 });
    const deps = makeRunnerDeps({ postVertex: vi.fn().mockResolvedValue(geminiResponse(short)) });
    const error = await runManhuaNativeDeepReadSelectedSegments(
      { ...selectedParams([3]), readModel: "gemini-3.1-pro-preview" }, deps).catch((e) => e);
    expect(error).toBeInstanceOf(Error);
    // 没有升级档可走：停在五发，不会多烧三发
    expect(deps.postVertex).toHaveBeenCalledTimes(5);
    expect(new Set(modelsOf(deps.postVertex))).toEqual(new Set(["gemini-3.1-pro-preview"]));
  });

  it("Argon完整候选失败也不转Pro；每发MEDIUM且不透传candidateCount", async () => {
    const short = makeSegmentPayload({ segmentIndex: 3, startSec: 957, endSec: 977 });
    const deps = makeRunnerDeps({ postVertex: vi.fn().mockResolvedValue(geminiResponse(short)) });
    const receipts: Array<Record<string, unknown>> = [];
    const error = await runManhuaNativeDeepReadSelectedSegments({ ...selectedParams([3]), readModel: "gemini-4-argon", onModelReceipt: row => { receipts.push(row); } }, deps).catch(e => e);
    expect(receipts.filter(r => r.model === "gemini-4-argon" && r.stage === "visual_model" && r.status === "started").map(r => r.temperature)).toEqual([0.7, 0.65, 0.65, 0.6, 0.6]);
    expect((deps.postVertex as ReturnType<typeof vi.fn>).mock.calls.map(([body]) => body.generationConfig.temperature)).toEqual([0.7, 0.65, 0.65, 0.6, 0.6]);
    expect(error).toBeInstanceOf(Error);
    expect(deps.postVertex).toHaveBeenCalledTimes(5);
    expect(new Set(modelsOf(deps.postVertex))).toEqual(new Set(["gemini-4-argon"]));
    for (const [body] of (deps.postVertex as ReturnType<typeof vi.fn>).mock.calls) {
      expect(body.generationConfig.thinkingConfig.thinkingLevel).toBe("MEDIUM");
      expect(body.generationConfig).not.toHaveProperty("candidateCount");
    }
    expect(deps.postEvolink).not.toHaveBeenCalled();
  });

  it("升级档温度仍按 0920 原话 0.7/0.65/0.6 三发；升级模型不再有写死常量", async () => {
    expect([...NATIVE_DEEP_READ_ESCALATION_TEMPERATURES]).toEqual([0.7, 0.65, 0.6]);
    expect(NATIVE_DEEP_READ_ESCALATION_TEMPERATURES).toHaveLength(3);
    const runner = await import("./manhuaNativeDeepReadRunner");
    expect("NATIVE_DEEP_READ_ESCALATION_MODEL" in runner).toBe(false);
    const src = readFileSync(new URL("./manhuaNativeDeepReadRunner.ts", import.meta.url), "utf8");
    expect(src).not.toMatch(/=== "gemini-3\.8-flash"|!== "gemini-3\.8-flash"/);
  });
});


it("FlashX completion labels preserve the actual historical model identity", async () => {
  const { glmGatewayDisplayLabel } = await import("./manhuaNativeDeepReadRunner");
  expect(glmGatewayDisplayLabel("evolink_glm")).toBe("GLM-5.3 FlashX · EvoLink");
  expect(glmGatewayDisplayLabel("openrouter", "z-ai/glm-5.3-flashx")).toBe("GLM-5.3 FlashX · OpenRouter");
  expect(glmGatewayDisplayLabel("openrouter", "z-ai/glm-5.3-flash")).toBe("GLM-5.3 Flash · OpenRouter");
  expect(glmGatewayDisplayLabel("openrouter", "z-ai/glm-5.3")).toBe("GLM-5.3 · OpenRouter");
});


describe("截图与GCS分片清理生命周期", () => {
  it("先等待截图消费与保存，再清理同一批分片", async () => {
    const segments = [{ startSec: 0, endSec: 60 }];
    const order: string[] = [];
    const deps = makeRunnerDeps({ postVertex: makeSuccessfulEpisodePostVertex(segments) as never,
      remove: vi.fn(async () => { order.push("cleanup"); }) });
    await runManhuaNativeDeepReadBatch({ episodes: [{ episodeIndex: 1, resolveNodes: async () => [],
      segments, sourceDurationSec: 60 }], onSegmentRead: async ({ raw, preparedVideos }) => {
      expect(raw).toHaveProperty("keyMoments");
      expect(preparedVideos).toHaveLength(1);
      expect(preparedVideos[0]!.gsUri).toBe("gs://test-bucket/seg-0.mp4");
      expect(deps.remove).not.toHaveBeenCalled();
      await Promise.resolve();
      order.push("frames-persisted");
    } }, deps);
    expect(order).toEqual(["frames-persisted", "cleanup"]);
    expect(deps.postVertex).toHaveBeenCalledTimes(1);
  });
});


it("GCS截图时序契约：同次模型响应截图，再整形，最后清理分片", async () => {
  const segments = [{ startSec: 0, endSec: 60 }, { startSec: 60, endSec: 120 }];
  const events: string[] = [];
  const glm = makeGlmStructuringStub();
  const deps = makeRunnerDeps({
    postVertex: makeSuccessfulEpisodePostVertex(segments) as never,
    invokeGlmStructuring: vi.fn(async (...args: Parameters<typeof glm>) => {
      expect(events.filter(event => event.startsWith("frame-"))).toHaveLength(2);
      const result = await glm(...args);
      events.push("structured");
      return result;
    }) as never,
    remove: vi.fn(async () => { events.push("cleanup"); }),
  });
  await runManhuaNativeDeepReadBatch({ episodes: [{ episodeIndex: 1, resolveNodes: async () => [],
    segments, sourceDurationSec: 120 }], onSegmentRead: async ({ segmentIndex, preparedVideos }) => {
      expect(deps.remove).not.toHaveBeenCalled();
      expect(deps.invokeGlmStructuring).not.toHaveBeenCalled();
      expect(preparedVideos[0]?.gsUri).toBe(`gs://test-bucket/seg-${segmentIndex}.mp4`);
      events.push(`frame-${segmentIndex}`);
    } }, deps);
  expect(deps.postVertex).toHaveBeenCalledTimes(2);
  expect(deps.postEvolink).not.toHaveBeenCalled();
  expect(events).toContain("structured");
  expect(events.indexOf("cleanup")).toBeGreaterThan(events.lastIndexOf("structured"));
});

it("历史页面路由值不能限制并发分流或移除fallback，显示实际首发与备用", async () => {
  const m = await import("./manhuaNativeDeepReadRunner");
  for (const legacyGateway of ["openrouter", "evolink_glm"] as const) {
    for (const lane of [0, 1, 4]) {
      const order = m.nativeDeepReadStructuringGatewayOrder("structuring_chain", lane, legacyGateway);
      expect(order).toEqual(lane % 2 ? ["evolink_glm", "openrouter"] : ["openrouter", "evolink_glm"]);
      const label = m.nativeDeepReadStructuringStartedLabel("structuring_chain", order[0] as "openrouter" | "evolink_glm");
      expect(label).toContain(`当前路由：${order[0] === "openrouter" ? "OpenRouter（Z.AI）" : "EvoLink"}`);
      expect(label).toContain(`失败后切换 ${order[1] === "openrouter" ? "OpenRouter（Z.AI）" : "EvoLink"}`);
      expect(label).not.toMatch(/Qwen|第[12]批/);
    }
  }
  const first = m.nextNativeDeepReadGlmPreferredGateway();
  expect(m.nextNativeDeepReadGlmPreferredGateway()).not.toBe(first);
});


it("整形准备进度按原片号上报，旁路进度失败不阻断整形", async () => {
  const segments = [{ startSec: 0, endSec: 60 }, { startSec: 60, endSec: 120 }];
  const messages: string[] = [];
  const glm = makeGlmStructuringStub();
  const deps = makeRunnerDeps({ postVertex: makeSuccessfulEpisodePostVertex(segments) as never,
    invokeGlmStructuring: vi.fn(async (...args: Parameters<typeof glm>) => {
      expect(messages.some(zh => zh.includes("2/2片已齐，进入整形准备"))).toBe(true);
      expect(messages.filter(zh => /整形前补扫 [12]\/2片$/.test(zh))).toEqual([
        "第1集 · 整形前补扫 1/2片", "第1集 · 整形前补扫 2/2片",
      ]);
      return glm(...args);
    }) as never });
  await runManhuaNativeDeepReadBatch({ episodes: [{ episodeIndex: 1, segments, sourceDurationSec: 120,
    resolveNodes: async () => [] }], onMediaProgressZh: zh => { messages.push(zh); throw new Error("test-only-progress-write-failed"); } }, deps);
  expect(deps.invokeGlmStructuring).toHaveBeenCalled();
});


describe("Argon复用原生音画builder", () => {
  it("保持影片/声音输入和schema，只发送兼容参数；Flash冻结配置不变", () => {
    const input = { segmentContext: { startSec: 0, endSec: 60, segmentIndex: 0, hasAudio: true },
      fileUri: "gs://test-bucket/real-av.mp4", fps: 12, prompt: "原生学习同一提示词" };
    const flash = buildGeminiNativeDeepReadSegmentRequest({ ...input, model: "gemini-3.8-flash" });
    const argon = buildGeminiNativeDeepReadSegmentRequest({ ...input, model: "gemini-4-argon" });
    expect(argon.contents).toEqual(flash.contents);
    const config = argon.generationConfig as Record<string, unknown>;
    expect(config.responseSchema).toEqual((flash.generationConfig as Record<string, unknown>).responseSchema);
    expect(config).toMatchObject({ maxOutputTokens: 32768, audioTimestamp: true, thinkingConfig: { thinkingLevel: "MEDIUM", includeThoughts: false } });
    expect(config.temperature).toBe(0.7);
    for (const field of ["candidateCount", "topP", "topK"]) expect(config).not.toHaveProperty(field);
    expect(flash.generationConfig).toMatchObject({ temperature: 0.7, maxOutputTokens: 65536, candidateCount: 1 });
    expect(nativeDeepReadFrozenContractSha256()).toBe(NATIVE_DEEP_READ_FROZEN_CONTRACT_SHA256);
  });
});


describe("标准档（Hydrogen；此前 3.8 Flash）学习首读只走Vertex五路、EvoLink只兜底", () => {
  const segments = Array.from({ length: 22 }, (_, index) => ({ startSec: index * 30, endSec: (index + 1) * 30 }));
  const episode = { episodeIndex: 1, resolveNodes: async () => [], segments, sourceDurationSec: 660 };

  it.each([0, 429, 500, 503, 523, 400])("在途峰值Vertex五路，Vertex状态%s时该片转EvoLink", async (failureStatus) => {
    const active = { vertex: 0, evolink: 0 };
    const peak = { vertex: 0, evolink: 0 };
    const calls: Array<{ route: string; index: number; body: any }> = [];
    const releases: Array<() => void> = [];
    let released = false;
    let failed = false;
    const success = makeSuccessfulEpisodePostVertex(segments);
    const post = (route: "vertex" | "evolink") => vi.fn(async (body: any, _signal?: AbortSignal, context?: any) => {
      const index = context.segmentIndex as number;
      active[route] += 1;
      peak[route] = Math.max(peak[route], active[route]);
      calls.push({ route, index, body });
      try {
        if (!released) await new Promise<void>(resolve => releases.push(resolve));
        if (route === "vertex" && index === 0 && failureStatus && !failed) {
          failed = true;
          return { status: failureStatus, text: JSON.stringify({ error: { message: "拥堵" } }) };
        }
        return await success(body);
      } finally { active[route] -= 1; }
    });
    const deps = makeRunnerDeps({ postVertex: post("vertex"), postEvolink: post("evolink"),
      signReadUrl: vi.fn((uri: string) => uri.replace("gs://test-bucket/", "https://storage.googleapis.com/test-bucket/")) });
    const run = runManhuaNativeDeepReadBatch({ episodes: [episode], readModel: "gemini-4-hydrogen" }, deps);
    try {
      await vi.waitFor(() => expect(active).toEqual({ vertex: 5, evolink: 0 }));
      expect(calls).toHaveLength(5);
      // 1113 站长令：首读不分流到EvoLink；其余片排队等Vertex空位。
      await new Promise(resolve => setTimeout(resolve, 20));
      expect(peak.evolink).toBe(0);
      released = true;
      releases.forEach(resolve => resolve());
      const result = await run;
      expect(result.episodes).toHaveLength(1);
      expect(peak).toEqual({ vertex: 5, evolink: failureStatus ? 1 : 0 });
      expect(calls).toHaveLength(22 + (failureStatus ? 1 : 0));
      expect(calls.filter(call => call.route === "evolink")).toHaveLength(failureStatus ? 1 : 0);
      if (failureStatus) expect(calls.filter(call => call.index === 0).map(call => call.route)).toEqual(["vertex", "evolink"]);
      for (const call of calls) {
        expect(call.body.contents[0].parts[0].fileData.fileUri.startsWith(call.route === "vertex" ? "gs://" : "https://")).toBe(true);
        expect(call.body.contents[0].parts[0].videoMetadata.fps).toBeGreaterThan(0);
        const { responseSchema, ...config } = call.body.generationConfig;
        const { responseSchema: _schema, ...firstConfig } = calls[0]!.body.generationConfig;
        expect(config).toEqual(firstConfig);
        const sameSegment = calls.find(row => row.index === call.index)!;
        expect(responseSchema).toEqual(sameSegment.body.generationConfig.responseSchema);
      }
      expect(deps.waitForRetry).not.toHaveBeenCalled();
    } finally { released = true; releases.forEach(resolve => resolve()); await run.catch(() => undefined); }
  });
});


it.each([false, true])("3.8双通道（-g38f 旧车道）恢复已有Vertex原稿，零外呼且沿用真实路由（失败恢复%s）；被取代型号防护不挡零外呼恢复", async (evolinkOnly) => {
  const segments = Array.from({ length: 11 }, (_, index) => ({ startSec: index * 30, endSec: (index + 1) * 30 }));
  const responseFor = (index: number) => geminiResponse(makeSegmentPayload({ segmentIndex: index, ...segments[index]! }));
  const deps = makeRunnerDeps({ readRawAttemptEvidence: vi.fn(async (input: any) => {
    const response = responseFor(input.segmentIndex);
    return { objectName: `manhua-template-learn/segment-evidence-raw/recovered/seg${input.segmentIndex}.json`,
      responseText: response.text, callId: `old-call-${input.segmentIndex}`, batchRequestId: "old-batch",
      responseBytes: Buffer.byteLength(response.text), responseSha256: createHash("sha256").update(response.text).digest("hex"),
      httpStatus: 200, visualRoute: "vertex_gcs_video" };
  }) as never });
  await runManhuaNativeDeepReadBatch({ evolinkOnly, readModel: "gemini-3.8-flash", segmentCacheSeriesKey: "dual_recovery",
    episodes: [{ episodeIndex: 1, resolveNodes: async () => [], segments, sourceDurationSec: 330, cacheSourceDigest: "c".repeat(64) }] }, deps);
  expect(deps.postVertex).not.toHaveBeenCalled();
  expect(deps.postEvolink).not.toHaveBeenCalled();
  expect(deps.signReadUrl).not.toHaveBeenCalled();
  expect(deps.writeRawAttemptEvidence).not.toHaveBeenCalled();
  expect(vi.mocked(deps.writeSegmentCache).mock.calls.every(([entry]) => entry.visualRoute === "vertex_gcs_video")).toBe(true);
  // 首读只走Vertex；仅失败恢复按EvoLink通道查找（证据身份不含路由，仍能复用Vertex原稿）。
  expect(vi.mocked(deps.readRawAttemptEvidence).mock.calls.some(([input]) => input.visualRoute === "evolink_gemini_video")).toBe(evolinkOnly);
});


it("备料首五片、次六片、其后逐片上传回调", async () => {
  const groups: number[][] = [];
  const segments = Array.from({ length: 13 }, (_, index) => ({ startSec: index * 10, endSec: (index + 1) * 10 }));
  await prepareEpisodeVideos({ episodeIndex: 1, resolveNodes: async () => [{ url: "https://cdn.example/video.mp4" }],
    segments, sourceDurationSec: 130 }, undefined, makePreparationDeps(), {
      preparedGroupSizes: [5, 6, 1], onPreparedGroup: rows => { groups.push(rows.map(row => row.segmentIndex)); },
    });
  expect(groups.map(group => group.length)).toEqual([5, 6, 1, 1]);
  expect(groups.flat().sort((a, b) => a - b)).toEqual(segments.map((_, index) => index));
});

it("首读备料不再按五加六分批，续片只补Vertex空位", async () => {
  const segments = Array.from({ length: 13 }, (_, index) => ({ startSec: index * 30, endSec: (index + 1) * 30 }));
  const second = deferred();
  const calls: Array<{ route: string; index: number; release: () => void }> = [];
  let open = false;
  const post = (route: string) => vi.fn(async (_body: unknown, _signal?: AbortSignal, ctx?: any) => {
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    calls.push({ route, index: ctx.segmentIndex, release });
    if (!open) await gate;
    return geminiResponse(makeSegmentPayload({ segmentIndex: ctx.segmentIndex, ...segments[ctx.segmentIndex]! }));
  });
  const deps = makeRunnerDeps({ postVertex: post("vertex"), postEvolink: post("evolink"),
    prepareVideos: vi.fn(async (_episode, _signal, _deps, limits) => {
      expect(limits?.preparedGroupSizes).toBeUndefined();
      const videos = segments.map((segment, index) => ({ ...segment, gsUri: `gs://test-bucket/seg-${index}.mp4`,
        temporaryGcs: { bucket: "test-bucket", objectName: `seg-${index}.mp4` }, bytes: 100000, hasAudio: true }));
      const send = async (indexes: number[]) => limits?.onPreparedGroup?.(indexes.map(index => ({ segmentIndex: index, video: videos[index]! })));
      await send([2, 3, 4, 5, 6]);
      await second.promise;
      await send([0, 1, 7, 8, 9, 10, 11, 12]);
      return videos;
    }) });
  const run = runManhuaNativeDeepReadBatch({ readModel: "gemini-4-hydrogen",
    episodes: [{ episodeIndex: 1, resolveNodes: async () => [], segments, sourceDurationSec: 390 }] }, deps);
  try {
    await vi.waitFor(() => expect(calls).toHaveLength(5));
    expect(calls.map(call => call.index)).toEqual([2, 3, 4, 5, 6]);
    second.resolve();
    // Vertex五路满载：其余片就绪后排队，不分流到EvoLink。
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(calls).toHaveLength(5);
    calls[0]!.release();
    await vi.waitFor(() => expect(calls).toHaveLength(6));
  } finally {
    open = true; second.resolve(); calls.forEach(call => call.release());
    await run;
  }
  expect(calls).toHaveLength(13);
  expect(calls.every(call => call.route === "vertex")).toBe(true);
});


it("网络中断后续读只请求缺失片，五片成功缓存不重新调用模型", async () => {
  const segments = Array.from({ length: 6 }, (_, index) => ({ startSec: index * 30, endSec: (index + 1) * 30 }));
  const cache = new Map<number, NativeDeepReadSegmentCacheEntry>();
  let shouldFail = true;
  const requested: number[] = [];
  const post = vi.fn(async (_body: unknown, _signal?: AbortSignal, context?: any) => {
    requested.push(context.segmentIndex);
    if (shouldFail && context.segmentIndex === 5) {
      await vi.waitFor(() => expect(cache.size).toBe(5));
      throw new Error("socket hang up");
    }
    return geminiResponse(makeSegmentPayload({ segmentIndex: context.segmentIndex, ...segments[context.segmentIndex]! }));
  });
  const deps = makeRunnerDeps({ postVertex: vi.fn(post), postEvolink: vi.fn(post),
    readSegmentCache: vi.fn(async input => { const entry = cache.get(input.segmentIndex); return entry ? { entry, objectName: `test-cache/seg${input.segmentIndex}.json`, generation: "1" } : null; }),
    writeSegmentCache: vi.fn(async entry => { cache.set(entry.segmentIndex, entry); return writeResultOf(entry); }),
  });
  const params = { readModel: "gemini-4-hydrogen" as const, segmentCacheSeriesKey: "dual_resume",
    episodes: [{ episodeIndex: 1, resolveNodes: async () => [], segments, sourceDurationSec: 180, cacheSourceDigest: "c".repeat(64) }] };
  await expect(runManhuaNativeDeepReadBatch(params, deps)).rejects.toThrow("socket hang up");
  expect(cache.size).toBe(5);
  // 第6片先在Vertex断线，转EvoLink兜底再断线后才整体失败。
  expect(requested.sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 5]);
  shouldFail = false; requested.length = 0;
  vi.mocked(deps.postVertex).mockClear(); vi.mocked(deps.postEvolink).mockClear();
  const result = await runManhuaNativeDeepReadBatch({ ...params, evolinkOnly: true }, deps);
  expect(deps.postVertex).not.toHaveBeenCalled();
  expect(deps.postEvolink).toHaveBeenCalledTimes(1);
  expect(requested).toEqual([5]);
  expect(cache.size).toBe(6);
  expect(result.episodes).toHaveLength(1);
});


it("失败恢复只走Evolink六路，后续补片不回Vertex", async () => {
  const segments = Array.from({ length: 13 }, (_, index) => ({ startSec: index * 30, endSec: (index + 1) * 30 }));
  const success = makeSuccessfulEpisodePostVertex(segments);
  let active = 0, peak = 0, released = false;
  const releases: Array<() => void> = [];
  const deps = makeRunnerDeps({ postVertex: vi.fn(async () => { throw new Error("失败恢复不允许Vertex"); }),
    postEvolink: vi.fn(async (body: any) => {
      active += 1; peak = Math.max(peak, active);
      try {
        if (!released) await new Promise<void>(resolve => releases.push(resolve));
        return await success(body);
      } finally { active -= 1; }
    }), signReadUrl: vi.fn((uri: string) => uri.replace("gs://test-bucket/", "https://storage.googleapis.com/test-bucket/")) });
  const run = runManhuaNativeDeepReadBatch({ evolinkOnly: true, readModel: "gemini-4-hydrogen",
    episodes: [{ episodeIndex: 1, resolveNodes: async () => [], segments, sourceDurationSec: 390 }] }, deps);
  try {
    await vi.waitFor(() => expect(active).toBe(6));
    expect(deps.postVertex).not.toHaveBeenCalled();
    released = true; releases.forEach(resolve => resolve());
    expect((await run).episodes).toHaveLength(1);
    expect(peak).toBe(6);
    expect(deps.postEvolink).toHaveBeenCalledTimes(13);
    expect(deps.postVertex).not.toHaveBeenCalled();
  } finally { released = true; releases.forEach(resolve => resolve()); await run.catch(() => undefined); }
});

it("失败恢复标记不能更换历史模型合同", async () => {
  const deps = makeRunnerDeps();
  await expect(runManhuaNativeDeepReadBatch({ evolinkOnly: true, readModel: "gemini-4-argon", episodes: [twoSegmentEpisode] }, deps))
    .rejects.toThrow("仅限标准档原任务恢复");
  expect(deps.postVertex).not.toHaveBeenCalled();
  expect(deps.postEvolink).not.toHaveBeenCalled();
});


it.each(["network", "timeout", "error-envelope"])("Vertex上游%s立即切换同片Evolink", async mode => {
  const segments = twoSegmentEpisode.segments;
  const success = makeSuccessfulEpisodePostVertex(segments);
  const vertex = vi.fn(async () => {
    if (mode === "error-envelope") return { status: 200, text: JSON.stringify({ error: { code: 500, message: "upstream internal", status: "INTERNAL" } }) };
    throw Object.assign(new Error(mode === "timeout" ? "request timed out" : "fetch failed"), { name: mode === "timeout" ? "TimeoutError" : "TypeError" });
  });
  const deps = makeRunnerDeps({ postVertex: vertex, postEvolink: vi.fn(success),
    signReadUrl: vi.fn((uri: string) => uri.replace("gs://test-bucket/", "https://storage.googleapis.com/test-bucket/")) });
  await runManhuaNativeDeepReadBatch({ readModel: "gemini-4-hydrogen", episodes: [twoSegmentEpisode] }, deps);
  expect(vertex).toHaveBeenCalledTimes(2);
  expect(deps.postEvolink).toHaveBeenCalledTimes(2);
  expect(deps.waitForRetry).not.toHaveBeenCalled();
});

it("Evolink上游失败不反切Vertex或无限循环", async () => {
  const deps = makeRunnerDeps({ postVertex: vi.fn(async () => ({ status: 523, text: "origin unreachable" })),
    postEvolink: vi.fn(async () => { throw new Error("evolink network failure"); }),
    signReadUrl: vi.fn(() => "https://storage.googleapis.com/test/video.mp4") });
  await expect(runManhuaNativeDeepReadBatch({ readModel: "gemini-4-hydrogen", segmentModelConcurrency: 1,
    episodes: [twoSegmentEpisode] }, deps)).rejects.toThrow();
  expect(deps.postVertex).toHaveBeenCalledTimes(1);
  expect(deps.postEvolink).toHaveBeenCalledTimes(1);
});

it("用户取消的Vertex调用不触发备用付费调用", async () => {
  const controller = new AbortController();
  const deps = makeRunnerDeps({ postVertex: vi.fn(async () => { controller.abort(); throw new Error("cancelled"); }), postEvolink: vi.fn() });
  await expect(runManhuaNativeDeepReadBatch({ readModel: "gemini-4-hydrogen", abortSignal: controller.signal,
    segmentModelConcurrency: 1, episodes: [twoSegmentEpisode] }, deps)).rejects.toThrow();
  expect(deps.postEvolink).not.toHaveBeenCalled();
});


it.each(["writeRawAttemptEvidence", "writeParsedAttemptEvidence"] as const)("本地%s失败不误切Evolink", async key => {
  const deps = makeRunnerDeps({ postVertex: vi.fn(makeSuccessfulEpisodePostVertex(twoSegmentEpisode.segments)),
    [key]: vi.fn(async () => { throw new Error("test persistence failure"); }) });
  await expect(runManhuaNativeDeepReadBatch({ readModel: "gemini-4-hydrogen", segmentModelConcurrency: 1,
    segmentCacheSeriesKey: "fallback-persistence", episodes: [{ ...twoSegmentEpisode, cacheSourceDigest: "d".repeat(64) }] }, deps)).rejects.toThrow("落盘失败");
  expect(deps.postVertex).toHaveBeenCalledTimes(1);
  expect(deps.postEvolink).not.toHaveBeenCalled();
});

it("成功响应的本地解析门禁失败沿原梯度重试，不切Evolink", async () => {
  const success = makeSuccessfulEpisodePostVertex(twoSegmentEpisode.segments);
  let first = true;
  const deps = makeRunnerDeps({ postVertex: vi.fn(async (body: any) => {
    if (first) {
      first = false;
      return { status: 200, text: JSON.stringify({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: "{invalid" }] } }], usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 20 } }) };
    }
    return success(body);
  }) });
  await runManhuaNativeDeepReadBatch({ readModel: "gemini-4-hydrogen", segmentModelConcurrency: 1, episodes: [twoSegmentEpisode] }, deps);
  expect(deps.postVertex).toHaveBeenCalledTimes(3);
  expect(deps.postEvolink).not.toHaveBeenCalled();
  expect(deps.waitForRetry).toHaveBeenCalledTimes(1);
});

describe("站长 2026-12-17：被取代型号（3.8 Flash）在发出请求前拦下", () => {
  const cachedEpisode = { ...twoSegmentEpisode, cacheSourceDigest: "d".repeat(64) };
  it.each([false, true])("已入队的 3.8 任务（失败续跑%s）：不签名、不发回执、不外呼、不转通道、不重试，证据与缓存不写，整单干净失败", async (evolinkOnly) => {
    const receipts: Array<Record<string, unknown>> = [];
    const deps = makeRunnerDeps({ postVertex: makeSuccessfulEpisodePostVertex(twoSegmentEpisode.segments),
      postEvolink: makeSuccessfulEpisodePostVertex(twoSegmentEpisode.segments) });
    const error = await runManhuaNativeDeepReadBatch({ evolinkOnly, readModel: "gemini-3.8-flash", segmentModelConcurrency: 1,
      segmentCacheSeriesKey: "retired_guard-g38f", episodes: [cachedEpisode], onModelReceipt: row => { receipts.push(row); } }, deps).catch((e) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toContain(NATIVE_DEEP_READ_RETIRED_MODEL_ZH);
    expect(error.name).toBe(NATIVE_DEEP_READ_RETIRED_MODEL_ERROR_NAME);
    expect(error.nativeDeepReadUpstreamFailure).toBeUndefined();
    expect(NATIVE_DEEP_READ_RETIRED_MODEL_ZH).not.toMatch(/gemini|flash|hydrogen|3\.8/i);
    expect(deps.postVertex).not.toHaveBeenCalled();
    expect(deps.postEvolink).not.toHaveBeenCalled();
    expect(deps.signReadUrl).not.toHaveBeenCalled();
    expect(deps.waitForRetry).not.toHaveBeenCalled();
    expect(deps.writeRawAttemptEvidence).not.toHaveBeenCalled();
    expect(deps.writeParsedAttemptEvidence).not.toHaveBeenCalled();
    expect(deps.writeSegmentCache).not.toHaveBeenCalled();
    expect(deps.invokeGlmStructuring).not.toHaveBeenCalled();
    expect(receipts.filter(row => row.stage === "visual_model")).toEqual([]);
  });
  it("已付费原稿仍可零外呼恢复（防护只挡真要外呼的那一发）；同批缺片要外呼时才拦下", async () => {
    const responseFor = (index: number) => geminiResponse(makeSegmentPayload({ segmentIndex: index, ...twoSegmentEpisode.segments[index]! }));
    const deps = makeRunnerDeps({ postVertex: makeSuccessfulEpisodePostVertex(twoSegmentEpisode.segments),
      readRawAttemptEvidence: vi.fn(async (input: any) => {
        if (input.segmentIndex !== 0) return null;
        const response = responseFor(0);
        return { objectName: "manhua-template-learn/segment-evidence-raw/recovered/seg0.json", responseText: response.text,
          callId: "old-call-0", batchRequestId: "old-batch", responseBytes: Buffer.byteLength(response.text),
          responseSha256: createHash("sha256").update(response.text).digest("hex"), httpStatus: 200, visualRoute: "vertex_gcs_video" };
      }) as never });
    const error = await runManhuaNativeDeepReadBatch({ readModel: "gemini-3.8-flash", segmentModelConcurrency: 1,
      segmentCacheSeriesKey: "retired_partial-g38f", episodes: [cachedEpisode] }, deps).catch((e) => e);
    expect(error.message).toContain(NATIVE_DEEP_READ_RETIRED_MODEL_ZH);
    // 两片都先查已付费原稿；第 0 片命中零外呼，第 1 片未命中才在外呼前被拦
    expect(vi.mocked(deps.readRawAttemptEvidence).mock.calls.map(([input]: any) => input.segmentIndex).sort()).toEqual([0, 1]);
    expect(deps.postVertex).not.toHaveBeenCalled();
    expect(deps.postEvolink).not.toHaveBeenCalled();
    expect(deps.writeRawAttemptEvidence).not.toHaveBeenCalled();
  });
  it("Hydrogen 不受防护影响，正常外呼", async () => {
    const deps = makeRunnerDeps({ postVertex: makeSuccessfulEpisodePostVertex(twoSegmentEpisode.segments) });
    await runManhuaNativeDeepReadBatch({ readModel: "gemini-4-hydrogen", segmentModelConcurrency: 1, episodes: [twoSegmentEpisode] }, deps);
    expect(deps.postVertex).toHaveBeenCalledTimes(2);
  });
});

describe("1111 Carbon 整集精读升级档车道：EvoLink → Vertex（可配），Gemini API 不读视频", () => {
  afterEach(() => { vi.unstubAllEnvs(); });
  const signed = () => vi.fn((uri: string) => uri.replace("gs://test-bucket/", "https://storage.googleapis.com/test-bucket/"));
  const modelsOf = (spy: unknown) => (spy as ReturnType<typeof vi.fn>).mock.calls.map((call) => call[3]);

  it("Carbon 车道首选 EvoLink：成功即不碰 Vertex，不记降级；请求不带 candidateCount、输出上限与思考档不变", async () => {
    const receipts: Array<Record<string, unknown>> = [];
    const deps = makeRunnerDeps({ postVertex: vi.fn(), postEvolink: makeSuccessfulEpisodePostVertex(twoSegmentEpisode.segments), signReadUrl: signed() });
    await runManhuaNativeDeepReadBatch({ readModel: "gemini-4-carbon", episodes: [twoSegmentEpisode], onModelReceipt: row => { receipts.push(row); } }, deps);
    expect(deps.postVertex).not.toHaveBeenCalled();
    expect(deps.postEvolink).toHaveBeenCalledTimes(2);
    expect(new Set(modelsOf(deps.postEvolink))).toEqual(new Set(["gemini-4-carbon"]));
    for (const [body] of (deps.postEvolink as ReturnType<typeof vi.fn>).mock.calls) {
      expect(body.generationConfig).not.toHaveProperty("candidateCount");
      expect(body.generationConfig.maxOutputTokens).toBe(65_536);
      expect(body.generationConfig.thinkingConfig.thinkingLevel).toBe("MEDIUM");
      expect(body.contents[0].parts[0].fileData.fileUri).toMatch(/^https:\/\/storage\.googleapis\.com\//);
    }
    expect(receipts.filter(r => r.stage === "visual_model" && r.status === "started").every(r => !r.degraded)).toBe(true);
  });

  it("EvoLink 上游失败（断线 / 超时 / 错误包）→ 同片切 Vertex，Vertex 读 gs://", async () => {
    const evolink = vi.fn(async () => { throw Object.assign(new Error("fetch failed"), { name: "TypeError" }); });
    const deps = makeRunnerDeps({ postVertex: makeSuccessfulEpisodePostVertex(twoSegmentEpisode.segments), postEvolink: evolink, signReadUrl: signed() });
    await runManhuaNativeDeepReadBatch({ readModel: "gemini-4-carbon", segmentModelConcurrency: 1, episodes: [twoSegmentEpisode] }, deps);
    expect(evolink).toHaveBeenCalledTimes(2);
    expect(deps.postVertex).toHaveBeenCalledTimes(2);
    expect(new Set(modelsOf(deps.postVertex))).toEqual(new Set(["gemini-4-carbon"]));
    for (const [body] of (deps.postVertex as ReturnType<typeof vi.fn>).mock.calls) expect(body.contents[0].parts[0].fileData.fileUri).toMatch(/^gs:\/\//);
    expect(deps.waitForRetry).not.toHaveBeenCalled();
  });

  it("两通道都失败：不循环、不换别的模型，按原错失败", async () => {
    // 非资源拥堵类失败（资源拥堵仍按冻结规则同通道 30 秒 ×4 重试，见上方既有用例）
    const deps = makeRunnerDeps({ postVertex: vi.fn(async () => { throw new Error("vertex network failure"); }),
      postEvolink: vi.fn(async () => { throw new Error("evolink network failure"); }), signReadUrl: signed() });
    await expect(runManhuaNativeDeepReadBatch({ readModel: "gemini-4-carbon", segmentModelConcurrency: 1, episodes: [twoSegmentEpisode] }, deps)).rejects.toThrow();
    expect(deps.postEvolink).toHaveBeenCalledTimes(1);
    expect(deps.postVertex).toHaveBeenCalledTimes(1);
  });

  it("MANHUA_DEEP_READ_CARBON_ROUTES=vertex,evolink 时 Vertex 先发（Vertex 复测通过后可调回首位）", async () => {
    vi.stubEnv("MANHUA_DEEP_READ_CARBON_ROUTES", "vertex,evolink");
    const deps = makeRunnerDeps({ postVertex: makeSuccessfulEpisodePostVertex(twoSegmentEpisode.segments), postEvolink: vi.fn(), signReadUrl: signed() });
    await runManhuaNativeDeepReadBatch({ readModel: "gemini-4-carbon", episodes: [twoSegmentEpisode] }, deps);
    expect(deps.postVertex).toHaveBeenCalledTimes(2);
    expect(deps.postEvolink).not.toHaveBeenCalled();
  });

  it("升级重读配成 Carbon 时（站长开 env）：配置首读模型五发后 Carbon 三档走 EvoLink；未配置时缺省不升级；Hydrogen 首读一律不升（Q2）", async () => {
    const shortPost = () => vi.fn(async (body: any) => {
      const segmentIndex = Number(/seg-(\d+)/.exec(body.contents[0].parts[0].fileData.fileUri)?.[1]);
      const segment = twoSegmentEpisode.segments[segmentIndex]!;
      return geminiResponse(makeSegmentPayload({ segmentIndex, startSec: segment.startSec, endSec: segment.startSec + 5 }));
    });
    vi.stubEnv("MANHUA_DEEP_READ_MODEL", "gemini-3.9-flash");
    vi.stubEnv("MANHUA_DEEP_READ_ESCALATION_MODEL", "gemini-4-carbon");
    const deps = makeRunnerDeps({ postVertex: shortPost(), postEvolink: shortPost(), signReadUrl: signed() });
    await runManhuaNativeDeepReadBatch({ readModel: "gemini-3.9-flash", segmentModelConcurrency: 1, episodes: [twoSegmentEpisode] }, deps).catch((e) => e);
    expect(new Set(modelsOf(deps.postVertex))).toEqual(new Set(["gemini-3.9-flash"]));
    expect(modelsOf(deps.postEvolink).length).toBeGreaterThanOrEqual(3);
    expect(new Set(modelsOf(deps.postEvolink))).toEqual(new Set(["gemini-4-carbon"]));
    // Q2：同样配了 Carbon 升级，Hydrogen 首读五发不过也不升
    const hydrogen = makeRunnerDeps({ postVertex: shortPost(), postEvolink: shortPost(), signReadUrl: signed() });
    await runManhuaNativeDeepReadBatch({ readModel: "gemini-4-hydrogen", segmentModelConcurrency: 1, episodes: [twoSegmentEpisode] }, hydrogen).catch((e) => e);
    expect(modelsOf(hydrogen.postVertex)).not.toContain("gemini-4-carbon");
    expect(modelsOf(hydrogen.postEvolink)).not.toContain("gemini-4-carbon");
    expect(new Set([...modelsOf(hydrogen.postVertex), ...modelsOf(hydrogen.postEvolink)])).toEqual(new Set(["gemini-4-hydrogen"]));
    vi.unstubAllEnvs();
    vi.stubEnv("MANHUA_DEEP_READ_ESCALATION_MODEL", "");
    vi.stubEnv("MANHUA_DEEP_READ_MODEL", "");
    vi.stubEnv("GEMINI_DEFAULT_MODEL", "");
    const plain = makeRunnerDeps({ postVertex: shortPost(), postEvolink: shortPost(), signReadUrl: signed() });
    await runManhuaNativeDeepReadBatch({ readModel: "gemini-4-hydrogen", segmentModelConcurrency: 1, episodes: [twoSegmentEpisode] }, plain).catch((e) => e);
    expect(modelsOf(plain.postEvolink)).not.toContain("gemini-4-carbon");
    expect(modelsOf(plain.postVertex)).not.toContain("gemini-4-carbon");
  });
});
