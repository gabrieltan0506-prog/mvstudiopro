import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Seedance 2.6 / Flash 通道（站长 2026-12-20）：EvoLink 主、WaveSpeed 备。
 * - EvoLink 建单**明确拒绝**（kind=rejected）→ 换 WaveSpeed，只建一单
 * - EvoLink 结果未决（断线 / 5xx / 缺任务号）→ 转对账，**不换通道、不退款、不重投**
 * - EvoLink 已建单后上游失败 → 照常失败退款，不换通道
 * - 编辑 / 延长没有备用 → EvoLink 拒单即失败退款
 * - 重启时见到提交标记却无句柄 → 对账，不发第二单
 * 全部用 mock，不打任何真实上游。
 */
vi.setConfig({ testTimeout: 60_000 });

const EVOLINK_MAX = 1_500_000;
const RECONCILE_MIN = 300_000; // CANVAS_VIDEO_RECONCILE_EXTRA_MS 的下限 clamp

const evolinkSubmit = vi.fn();
const evolinkConfigured = vi.hoisted(() => ({ value: true }));
const evolinkPoll = vi.fn();
vi.mock("./evolinkSeedanceVideo.js", () => ({
  EVOLINK_SEEDANCE_MAX_POLL_MS: 1_500_000,
  // worker tick = min(两个 interval)，给大值让后台 worker 在测试期内不插手
  EVOLINK_SEEDANCE_POLL_INTERVAL_MS: 600_000,
  isEvolinkSeedanceConfigured: () => evolinkConfigured.value,
  buildEvolinkSeedanceRequest: vi.fn(() => ({})),
  submitEvolinkSeedanceVideo: (...args: unknown[]) => evolinkSubmit(...args),
  pollEvolinkVideoTaskOnce: (...args: unknown[]) => evolinkPoll(...args),
}));

vi.mock("./byteplusSeedanceVideo.js", () => ({
  BYTEPLUS_SEEDANCE_MAX_POLL_MS: 1_500_000,
  isByteplusFallbackableError: () => false,
  isByteplusSeedanceConfigured: () => false,
  pollByteplusVideoTaskOnce: vi.fn(),
  submitByteplusSeedance25Video: vi.fn(),
}));

vi.mock("./openrouterVideoCore.js", () => ({
  OPENROUTER_VIDEO_MAX_POLL_MS: 1_500_000,
  OPENROUTER_VIDEO_POLL_INTERVAL_MS: 600_000,
  mirrorOpenRouterVideoSourceUrl: vi.fn(async (u: string) => `mirrored:${u}`),
  pollOpenRouterVideoJobOnce: vi.fn(),
  submitOpenRouterVideoJob: vi.fn(),
  // wan30Channels（0825 三通道路由）在模块加载期引用的导出，缺了会整文件炸
  isOpenRouterVideoConfigured: vi.fn(() => false),
  isOpenRouterSubmitRejected: vi.fn(() => false),
  isOpenRouterSubmitUnknown: vi.fn(() => false),
}));

const upscaleSubmit = vi.hoisted(() => vi.fn());
const frameSubmit = vi.hoisted(() => vi.fn());
vi.mock("./wavespeedVideoUpscale.js", () => ({
  WAVESPEED_UPSCALE_MAX_POLL_MS: 3_600_000,
  pollWavespeedUpscaleOnce: vi.fn(),
  submitWavespeedVideoUpscale: upscaleSubmit,
  submitWavespeedVideoFrameIncrease: frameSubmit,
}));

vi.mock("./openrouterSeedanceVideo.js", () => ({ buildOpenRouterSeedanceSubmitBody: vi.fn() }));
vi.mock("./openrouterHailuoVideo.js", () => ({ buildOpenRouterHailuoSubmitBody: vi.fn() }));
vi.mock("./openrouterHappyHorseVideo.js", () => ({
  buildOpenRouterHappyHorseSubmitBody: vi.fn(() => ({ model: "alibaba/happyhorse-1.1" })),
  isOpenRouterHappyHorseConfigured: () => true,
}));

const hhSubmit = vi.fn();
vi.mock("./happyHorseChannels.js", () => ({
  submitHappyHorseViaChannels: (...args: unknown[]) => hhSubmit(...args),
}));
vi.mock("./openrouterGptImage2.js", () => ({ getOpenRouterApiKey: () => "test-key" }));
vi.mock("./seedanceVideo.js", () => ({
  mirrorSeedanceMp4ToGcsSignedUrl: vi.fn(async (u: string) => `mirrored:${u}`),
}));

const enhancement = vi.hoisted(() => ({ finalize: vi.fn(), preserve: vi.fn() }));
vi.mock("./videoEnhanceOutput.js", () => ({
  VideoEnhanceOutputMismatch: class extends Error {},
  finalizeEnhancedVideo: enhancement.finalize,
  preserveOriginalVideoAudio: enhancement.preserve,
}));

const registerActiveJob = vi.fn(async (..._args: unknown[]) => {});
const refundCreditsOnFailure = vi.fn(async (..._args: unknown[]) => ({ refunded: true, creditsRefunded: 388, status: "refunded" }));
const pauseActiveJob = vi.fn(async (..._args: unknown[]) => {});
const unregisterActiveJob = vi.fn(async (..._args: unknown[]) => ({ ok: true }));
vi.mock("./paidJobLedger.js", () => ({
  heartbeatActiveJob: vi.fn(async () => {}),
  pauseActiveJob: (...args: unknown[]) => pauseActiveJob(...args),
  registerActiveJob: (...args: unknown[]) => registerActiveJob(...args),
  refundCreditsOnFailure: (...args: unknown[]) => refundCreditsOnFailure(...args),
  unregisterActiveJob: (...args: unknown[]) => unregisterActiveJob(...args),
}));

vi.mock("../credits.js", () => ({ refundCredits: vi.fn(async () => {}) }));

const wan30Submit = vi.fn();
vi.mock("./wan30Channels.js", () => ({
  submitWan30ViaChannels: (...args: unknown[]) => wan30Submit(...args),
}));

const omni = vi.hoisted(() => ({ submit: vi.fn(), poll: vi.fn(), quote: vi.fn(), prepare: vi.fn(), save: vi.fn() }));
vi.mock("./wavespeedOmniHuman", () => ({ submitWavespeedOmniHuman: omni.submit, pollWavespeedOmniHuman: omni.poll, quoteWavespeedOmniHuman: omni.quote }));
vi.mock("./digitalHumanOmni", () => ({ prepareDigitalHumanOmni: omni.prepare, omniProviderInput: (v: unknown) => v }));
vi.mock("./digitalHumanOmniOutput", () => ({ saveDigitalHumanOmniOutput: omni.save, DigitalHumanOmniOutputQualityError: class extends Error {} }));


const ws = vi.hoisted(() => ({ submit: vi.fn(), poll: vi.fn(), configured: { value: true } }));
vi.mock("./wavespeedSeedance26Video.js", () => ({
  buildSeedance26WavespeedBody: vi.fn(() => ({ path: "/x", body: {}, mode: "text_to_video", model: "bytedance/seedance-2.6/text-to-video" })),
  isWavespeedSeedance26Configured: () => ws.configured.value,
  submitSeedance26Wavespeed: (...args: unknown[]) => ws.submit(...args),
  pollSeedance26WavespeedOnce: (...args: unknown[]) => ws.poll(...args),
}));

describe("canvasVideoTask · Seedance 2.6 主备通道", () => {
  let tempDir = "";
  const ORIGINAL_TASK_DIR = process.env.CANVAS_VIDEO_TASK_DIR;

  beforeEach(async () => {
    vi.resetModules();
    evolinkSubmit.mockReset();
    evolinkPoll.mockReset().mockResolvedValue({ state: "running", status: "processing" });
    ws.submit.mockReset().mockResolvedValue({ predictionId: "ws-1", model: "bytedance/seedance-2.6/text-to-video", mode: "text_to_video" });
    ws.poll.mockReset().mockResolvedValue({ state: "running", status: "processing" });
    ws.configured.value = true;
    evolinkConfigured.value = true;
    refundCreditsOnFailure.mockClear();
    pauseActiveJob.mockClear();
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "canvas-video-26-"));
    process.env.CANVAS_VIDEO_TASK_DIR = tempDir;
  });

  afterEach(async () => {
    if (ORIGINAL_TASK_DIR) process.env.CANVAS_VIDEO_TASK_DIR = ORIGINAL_TASK_DIR;
    else delete process.env.CANVAS_VIDEO_TASK_DIR;
    if (tempDir) await fs.rm(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });

  async function readTaskFile(taskId: string) {
    return JSON.parse(await fs.readFile(path.join(tempDir, `${taskId}.json`), "utf8")) as Record<string, unknown>;
  }

  async function seedQueued(patch: Record<string, unknown> = {}): Promise<string> {
    const taskId = `cv_test26_${Math.random().toString(36).slice(2, 10)}`;
    const now = new Date().toISOString();
    await fs.writeFile(
      path.join(tempDir, `${taskId}.json`),
      JSON.stringify({
        taskId,
        userId: 7,
        status: "queued",
        creditsCharged: 173,
        engine: "seedance26-evolink",
        seedanceVersion: "2.6",
        workMode: "text_to_video",
        label: "测试成片",
        prompt: "虚构测试提示词",
        aspectRatio: "16:9",
        duration: 15,
        resolution: "720p",
        generateAudio: true,
        createdAt: now,
        updatedAt: now,
        ...patch,
      }),
    );
    return taskId;
  }

  it("EvoLink 正常受理：只走主通道，按 2.6 版本提交", async () => {
    evolinkSubmit.mockResolvedValue({ evolinkTaskId: "ev-26", model: "seedance-2.6-text-to-video", mode: "text_to_video" });
    const m = await import("./canvasVideoTask");
    const taskId = await seedQueued();
    const out = await m.getCanvasVideoTask(taskId, 7);
    expect(out?.status).toBe("running");
    expect(evolinkSubmit).toHaveBeenCalledTimes(1);
    expect(evolinkSubmit.mock.calls[0][0]).toMatchObject({ version: "2.6", quality: "720p" });
    expect(ws.submit).not.toHaveBeenCalled();
    expect(await readTaskFile(taskId)).toMatchObject({ engine: "seedance26-evolink", evolinkTaskId: "ev-26", seedanceVersion: "2.6" });
  });

  it("Flash 版本原样带到上游，不落回 2.5", async () => {
    evolinkSubmit.mockResolvedValue({ evolinkTaskId: "ev-flash", model: "seedance-2.6-flash-text-to-video", mode: "text_to_video" });
    const m = await import("./canvasVideoTask");
    const taskId = await seedQueued({ seedanceVersion: "2.6-flash", creditsCharged: 84 });
    await m.getCanvasVideoTask(taskId, 7);
    expect(evolinkSubmit.mock.calls[0][0]).toMatchObject({ version: "2.6-flash" });
  });

  it("EvoLink 明确拒单 → 换 WaveSpeed，只建一单，不退款", async () => {
    evolinkSubmit.mockRejectedValue(Object.assign(new Error("model not available"), { kind: "rejected" }));
    const m = await import("./canvasVideoTask");
    const taskId = await seedQueued();
    const out = await m.getCanvasVideoTask(taskId, 7);
    expect(out?.status).toBe("running");
    expect(ws.submit).toHaveBeenCalledTimes(1);
    expect(ws.submit.mock.calls[0][0]).toMatchObject({ version: "2.6", mode: "text_to_video", quality: "720p" });
    const saved = await readTaskFile(taskId);
    expect(saved).toMatchObject({ engine: "seedance26-wavespeed", wavespeedPredictionId: "ws-1", provider: "wavespeed" });
    expect(saved.fallbackReason).toContain("model not available");
    expect(refundCreditsOnFailure).not.toHaveBeenCalled();
    // 再推进只轮询，不再提交
    await m.getCanvasVideoTask(taskId, 7);
    expect(ws.submit).toHaveBeenCalledTimes(1);
    expect(evolinkSubmit).toHaveBeenCalledTimes(1);
  });

  it("EvoLink 未配置 → 直接走备用通道", async () => {
    evolinkConfigured.value = false;
    const m = await import("./canvasVideoTask");
    const taskId = await seedQueued();
    await m.getCanvasVideoTask(taskId, 7);
    expect(evolinkSubmit).not.toHaveBeenCalled();
    expect(ws.submit).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["网络断（无 kind）", new Error("fetch failed")],
    ["结果未知", Object.assign(new Error("5xx"), { kind: "unknown" })],
  ])("EvoLink %s → 转对账，不换通道、不退款、不重投", async (_label, err) => {
    evolinkSubmit.mockRejectedValue(err);
    const m = await import("./canvasVideoTask");
    const taskId = await seedQueued();
    const out = await m.getCanvasVideoTask(taskId, 7);
    expect(out?.status).toBe("reconcile_manual");
    expect(ws.submit).not.toHaveBeenCalled();
    expect(refundCreditsOnFailure).not.toHaveBeenCalled();
    await m.getCanvasVideoTask(taskId, 7);
    expect(evolinkSubmit).toHaveBeenCalledTimes(1);
  });

  it("重启见到提交标记却无句柄 → 对账，不发第二单", async () => {
    const m = await import("./canvasVideoTask");
    const taskId = await seedQueued({ seedance26SubmissionStartedAt: new Date().toISOString(), seedance26SubmissionChannel: "evolink" });
    const out = await m.getCanvasVideoTask(taskId, 7);
    expect(out?.status).toBe("reconcile_manual");
    expect(evolinkSubmit).not.toHaveBeenCalled();
    expect(ws.submit).not.toHaveBeenCalled();
    expect(refundCreditsOnFailure).not.toHaveBeenCalled();
  });

  it("编辑模式没有备用：EvoLink 拒单即失败退款，不碰 WaveSpeed", async () => {
    evolinkSubmit.mockRejectedValue(Object.assign(new Error("bad request"), { kind: "rejected" }));
    const m = await import("./canvasVideoTask");
    const taskId = await seedQueued({ workMode: "video_edit", videoUrls: [] });
    const out = await m.getCanvasVideoTask(taskId, 7);
    expect(out?.status).toBe("failed");
    expect(ws.submit).not.toHaveBeenCalled();
    expect(refundCreditsOnFailure).toHaveBeenCalledTimes(1);
  });

  it("WaveSpeed 未配置：EvoLink 拒单即失败退款", async () => {
    ws.configured.value = false;
    evolinkSubmit.mockRejectedValue(Object.assign(new Error("rejected"), { kind: "rejected" }));
    const m = await import("./canvasVideoTask");
    const taskId = await seedQueued();
    expect((await m.getCanvasVideoTask(taskId, 7))?.status).toBe("failed");
    expect(ws.submit).not.toHaveBeenCalled();
  });

  it("EvoLink 已建单后上游失败 → 失败退款，不换通道", async () => {
    evolinkPoll.mockResolvedValue({ state: "failed", error: "上游失败" });
    const m = await import("./canvasVideoTask");
    const now = new Date().toISOString();
    const taskId = await seedQueued({ status: "running", evolinkTaskId: "ev-done", startedAt: now });
    expect((await m.getCanvasVideoTask(taskId, 7))?.status).toBe("failed");
    expect(ws.submit).not.toHaveBeenCalled();
    expect(refundCreditsOnFailure).toHaveBeenCalledTimes(1);
  });

  it("备用通道轮询完成 → 成片入账，模型记 2.6", async () => {
    ws.poll.mockResolvedValue({ state: "completed", sourceUrl: "https://cdn.invalid/out.mp4" });
    const m = await import("./canvasVideoTask");
    const now = new Date().toISOString();
    const taskId = await seedQueued({ status: "running", engine: "seedance26-wavespeed", wavespeedPredictionId: "ws-9", startedAt: now, model: undefined });
    const out = await m.getCanvasVideoTask(taskId, 7);
    expect(out?.status).toBe("succeeded");
    expect(out?.videoUrl).toBe("mirrored:https://cdn.invalid/out.mp4");
  });

  it("缺版本的 2.6 任务拒建，不落回 2.5", async () => {
    const m = await import("./canvasVideoTask");
    await expect(
      m.createCanvasVideoTask({
        userId: 7,
        creditsCharged: 173,
        engine: "seedance26-evolink",
        label: "测试",
        prompt: "虚构测试提示词",
        duration: 15,
      }),
    ).rejects.toThrow(/缺少版本/);
  });

  it("纯函数：只有 kind=rejected 且模式有备用才换", async () => {
    const m = await import("./canvasVideoTask");
    const rejected = Object.assign(new Error("x"), { kind: "rejected" });
    expect(m.shouldFallbackSeedance26ToWavespeed(rejected, "text_to_video", { wavespeedConfigured: true })).toBe(true);
    expect(m.shouldFallbackSeedance26ToWavespeed(rejected, "image_to_video", { wavespeedConfigured: true })).toBe(true);
    expect(m.shouldFallbackSeedance26ToWavespeed(rejected, "reference_to_video", { wavespeedConfigured: true })).toBe(true);
    expect(m.shouldFallbackSeedance26ToWavespeed(rejected, "video_edit", { wavespeedConfigured: true })).toBe(false);
    expect(m.shouldFallbackSeedance26ToWavespeed(rejected, "video_extend", { wavespeedConfigured: true })).toBe(false);
    expect(m.shouldFallbackSeedance26ToWavespeed(rejected, "text_to_video", { wavespeedConfigured: false })).toBe(false);
    expect(m.shouldFallbackSeedance26ToWavespeed(new Error("timeout"), "text_to_video", { wavespeedConfigured: true })).toBe(false);
    expect(m.shouldFallbackSeedance26ToWavespeed(Object.assign(new Error("x"), { kind: "unknown" }), "text_to_video", { wavespeedConfigured: true })).toBe(false);
    expect(m.canvasVideoTaskNeedsSubmit({ engine: "seedance26-wavespeed", wavespeedPredictionId: "w" } as never)).toBe(false);
    expect(m.canvasVideoTaskNeedsSubmit({ engine: "seedance26-evolink", evolinkTaskId: "e" } as never)).toBe(false);
    expect(m.canvasVideoTaskNeedsSubmit({ engine: "seedance26-evolink" } as never)).toBe(true);
  });
});
