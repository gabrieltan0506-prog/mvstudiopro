import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * HappyWan 标准 / Prime（站长 2026-12-21）：EvoLink 单通道。
 * - 正常受理：按任务档位（standard / prime）提交，写入 evolinkTaskId 与提交标记
 * - 结果未决（断线 / 5xx / 缺任务号）→ 转对账，不退款、不重投
 * - 明确拒单 → 失败退款
 * - 重启时见到提交标记却无句柄 → 对账，不发第二单
 * - 缺档位 → 拒绝提交并退款（绝不默认成别的档）
 * - 已建单后轮询到完成 → 成功入账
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


const hw = vi.hoisted(() => ({ submit: vi.fn(), build: vi.fn() }));
vi.mock("./evolinkHappyWanVideo.js", () => ({
  buildEvolinkHappyWanRequestBody: (...args: unknown[]) => hw.build(...args),
  submitEvolinkHappyWanVideo: (...args: unknown[]) => hw.submit(...args),
}));

describe("canvasVideoTask · HappyWan EvoLink", () => {
  let tempDir = "";
  const ORIGINAL_TASK_DIR = process.env.CANVAS_VIDEO_TASK_DIR;

  beforeEach(async () => {
    vi.resetModules();
    evolinkSubmit.mockReset();
    evolinkPoll.mockReset().mockResolvedValue({ state: "running", status: "processing" });
    hw.submit.mockReset();
    hw.build.mockReset().mockReturnValue({ model: "happywan-1.0-reference-video", mode: "reference-video", body: {} });
    refundCreditsOnFailure.mockClear();
    pauseActiveJob.mockClear();
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "canvas-video-hw-"));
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
    const taskId = `cv_testhw_${Math.random().toString(36).slice(2, 10)}`;
    const now = new Date().toISOString();
    await fs.writeFile(
      path.join(tempDir, `${taskId}.json`),
      JSON.stringify({
        taskId,
        userId: 7,
        status: "queued",
        creditsCharged: 94,
        engine: "happywan-evolink",
        happyWanTier: "standard",
        label: "测试成片",
        prompt: "虚构测试提示词",
        imageUrls: ["https://example.invalid/a.png"],
        aspectRatio: "9:16",
        duration: 30,
        resolution: "720p",
        generateAudio: true,
        createdAt: now,
        updatedAt: now,
        ...patch,
      }),
    );
    return taskId;
  }

  it("正常受理：按档位提交一次，落提交标记与任务号", async () => {
    hw.submit.mockResolvedValue({ evolinkTaskId: "ev-hw", model: "happywan-1.0-prime-reference-video", mode: "reference-video" });
    const m = await import("./canvasVideoTask");
    const taskId = await seedQueued({ happyWanTier: "prime", creditsCharged: 140 });
    const out = await m.getCanvasVideoTask(taskId, 7);
    expect(out?.status).toBe("running");
    expect(hw.submit).toHaveBeenCalledTimes(1);
    expect(hw.submit.mock.calls[0][0]).toMatchObject({ tier: "prime", duration: 30, resolution: "720p", aspectRatio: "9:16" });
    const saved = await readTaskFile(taskId);
    expect(saved).toMatchObject({ engine: "happywan-evolink", evolinkTaskId: "ev-hw", provider: "evolink", model: "happywan-1.0-prime-reference-video" });
    expect(typeof saved.happyWanSubmissionStartedAt).toBe("string");
    // 再推进只轮询，不再提交
    await m.getCanvasVideoTask(taskId, 7);
    expect(hw.submit).toHaveBeenCalledTimes(1);
    expect(evolinkPoll).toHaveBeenCalled();
  });

  it.each([
    ["网络断（无 kind）", new Error("fetch failed")],
    ["结果未知", Object.assign(new Error("5xx"), { kind: "unknown" })],
  ])("%s → 转对账，不退款、不重投", async (_label, err) => {
    hw.submit.mockRejectedValue(err);
    const m = await import("./canvasVideoTask");
    const taskId = await seedQueued();
    const out = await m.getCanvasVideoTask(taskId, 7);
    expect(out?.status).toBe("reconcile_manual");
    expect(refundCreditsOnFailure).not.toHaveBeenCalled();
    await m.getCanvasVideoTask(taskId, 7);
    expect(hw.submit).toHaveBeenCalledTimes(1);
  });

  it("明确拒单 → 失败退款", async () => {
    hw.submit.mockRejectedValue(Object.assign(new Error("HTTP 400 bad"), { kind: "rejected" }));
    const m = await import("./canvasVideoTask");
    const taskId = await seedQueued();
    const out = await m.getCanvasVideoTask(taskId, 7);
    expect(out?.status).toBe("failed");
    expect(refundCreditsOnFailure).toHaveBeenCalledTimes(1);
  });

  it("重启见到提交标记却无句柄 → 对账，不发第二单", async () => {
    const m = await import("./canvasVideoTask");
    const taskId = await seedQueued({ happyWanSubmissionStartedAt: new Date().toISOString() });
    const out = await m.getCanvasVideoTask(taskId, 7);
    expect(out?.status).toBe("reconcile_manual");
    expect(hw.submit).not.toHaveBeenCalled();
    expect(refundCreditsOnFailure).not.toHaveBeenCalled();
  });

  it("缺档位 → 拒绝提交并退款，绝不默认成别的档", async () => {
    const m = await import("./canvasVideoTask");
    const taskId = await seedQueued({ happyWanTier: undefined });
    const out = await m.getCanvasVideoTask(taskId, 7);
    expect(out?.status).toBe("failed");
    expect(hw.submit).not.toHaveBeenCalled();
    expect(refundCreditsOnFailure).toHaveBeenCalledTimes(1);
  });

  it("已建单后轮询到完成 → 成功入账", async () => {
    hw.submit.mockResolvedValue({ evolinkTaskId: "ev-hw2", model: "happywan-1.0-reference-video", mode: "reference-video" });
    evolinkPoll.mockResolvedValue({ state: "completed", sourceUrl: "https://example.invalid/out.mp4" });
    const m = await import("./canvasVideoTask");
    const taskId = await seedQueued();
    await m.getCanvasVideoTask(taskId, 7);
    const out = await m.getCanvasVideoTask(taskId, 7);
    expect(out?.status).toBe("succeeded");
    expect(out?.videoUrl).toBe("mirrored:https://example.invalid/out.mp4");
    expect(evolinkPoll.mock.calls[0][0]).toBe("ev-hw2");
  });

  it("新建任务缺档位直接拒建", async () => {
    const m = await import("./canvasVideoTask");
    await expect(
      m.createCanvasVideoTask({
        userId: 7, creditsCharged: 94, engine: "happywan-evolink", label: "x", prompt: "虚构", duration: 30,
      }),
    ).rejects.toThrow("缺少引擎档位");
  });

  it("needsSubmit 按 evolinkTaskId 判定", async () => {
    const m = await import("./canvasVideoTask");
    const base = { engine: "happywan-evolink" } as Parameters<typeof m.canvasVideoTaskNeedsSubmit>[0];
    expect(m.canvasVideoTaskNeedsSubmit(base)).toBe(true);
    expect(m.canvasVideoTaskNeedsSubmit({ ...base, evolinkTaskId: "x" })).toBe(false);
  });
});
