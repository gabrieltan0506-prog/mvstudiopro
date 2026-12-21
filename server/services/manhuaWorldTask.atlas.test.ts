import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { SubmitRejectedError, SubmitUnknownError } from "./submitOutcomeErrors.js";
import {
  advanceManhuaWorldTask,
  createManhuaWorldTask,
  manhuaWorldProgressStep,
  planManhuaWorldTask,
  readManhuaWorldRetryBillingPlan,
  resetManhuaWorldTaskDependenciesForTests,
  retryManhuaWorldTask,
  setManhuaWorldTaskDependenciesForTests,
  shouldManhuaWorldWorkerTouch,
  type ManhuaWorldTaskRecord,
} from "./manhuaWorldTask.js";
import { normalizeManhuaWorld3dAssets, normalizeManhuaWorld3dRef } from "../../shared/manhuaWorld3d.js";
import { imageWorldIntentSchema } from "../../shared/imageWorld.js";

const camera = {
  extrinsics: { position: [0, 0, 0], quaternion: [0, 0, 0, 1], coordinateSystem: "rub" },
  intrinsics: { fx: 900, fy: 900, cx: 640, cy: 360, width: 1280, height: 720 },
};
const frame = (id: string) => ({ imageAsset: { assetId: `img_${id}`, url: `https://atlas.invalid/${id}.jpg` }, depth: { depthAsset: { assetId: `dep_${id}` } }, camera });
const RESPONSES: Record<string, unknown> = {
  images2PosedRGBD: { frames: [frame("src")] },
  atlasGenerate: { frames: Array.from({ length: 10 }, (_, i) => frame(`g${i}`)), promptUsed: "rainy deck, enhanced" },
  posedImages2Splats: { refinedSplats: { "2000000": { assetId: "spz_2m", url: "https://atlas.invalid/2m.spz" }, "500000": { assetId: "spz_500k", url: "https://atlas.invalid/500k.spz" } } },
  splats2Mesh: { mesh: { assetId: "mesh_1", url: "https://atlas.invalid/mesh.glb" }, colliderBoxes: { assetId: "boxes_1", url: "https://atlas.invalid/boxes.glb" } },
};

function input(over: Partial<Parameters<typeof createManhuaWorldTask>[0]> = {}) {
  return {
    userId: 7,
    sceneRef: "scene:deck",
    sourceVersion: "gs://b/deck.png",
    sourceImageUrl: "https://signed.invalid/deck.png?sig=1",
    sourceImageGcsUri: "gs://b/deck.png",
    displayName: "船甲板",
    model: "atlas-refined" as const,
    prompt: { type: "image" as const, isPano: "auto" as const, textPrompt: "暴风雨夜" },
    ...over,
  };
}

describe("manhuaWorldTask · Atlas 四步", () => {
  let dir = "";
  let nowMs = Date.parse("2026-12-21T04:00:00.000Z");
  const evidence = new Map<string, unknown>();
  const opTask = new Map<string, string>();
  let opSeq = 0;
  const atlasCreateAsset = vi.fn();
  const atlasSubmit = vi.fn();
  const atlasPoll = vi.fn();
  const atlasReadUrl = vi.fn();
  const mirror = vi.fn();
  const archive = vi.fn();
  const inferScale = vi.fn();
  const refund = vi.fn();
  const marbleSubmit = vi.fn();

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "mwa-"));
    process.env.MANHUA_WORLD_TASK_DIR = dir;
    evidence.clear();
    opTask.clear();
    opSeq = 0;
    nowMs = Date.parse("2026-12-21T04:00:00.000Z");
    atlasCreateAsset.mockReset().mockImplementation(async (_i, opts) => {
      await opts.evidence?.request?.({ method: "POST", path: "/api/v2/assets", body: { asset: { url: "https://signed.invalid/deck.png?X-Goog-Signature=abc" } } });
      await opts.evidence?.raw?.({ method: "POST", path: "/api/v2/assets", status: 200, bodyText: '{"id":"asset_src"}' });
      return { assetId: "asset_src" };
    });
    atlasSubmit.mockReset().mockImplementation(async (task: string, _body, opts) => {
      await opts.evidence?.request?.({ method: "POST", path: `/api/v2/tasks:${task}`, idempotencyKey: opts.idempotencyKey, body: _body });
      const id = `op_${++opSeq}`;
      opTask.set(id, task);
      await opts.evidence?.raw?.({ method: "POST", path: `/api/v2/tasks:${task}`, status: 201, bodyText: JSON.stringify({ id, done: false }) });
      return { operationId: id };
    });
    atlasPoll.mockReset().mockImplementation(async (id: string, opts) => {
      await opts.evidence?.raw?.({ method: "GET", path: `/api/v2/operations/${id}`, status: 200, bodyText: "{}" });
      return { state: "completed", response: RESPONSES[opTask.get(id)!] };
    });
    atlasReadUrl.mockReset().mockImplementation(async (assetId: string) => `https://atlas.invalid/read/${assetId}`);
    mirror.mockReset().mockImplementation(async (ref: { ns: string; id: string; name: string }) => ({ relPath: `${ref.ns}/${ref.id}/${ref.name}`, bytes: 10 }));
    archive.mockReset().mockImplementation(async (_rel: string, objectName: string) => ({ gcsUri: `gs://bucket/${objectName}` }));
    inferScale.mockReset().mockResolvedValue({ scale: 1, groundOffsetM: 0.42, boundsM: { x: 8, y: 3, z: 6 } });
    refund.mockReset().mockResolvedValue(undefined);
    marbleSubmit.mockReset();
    setManhuaWorldTaskDependenciesForTests({
      isConfigured: () => true,
      isAtlasConfigured: () => true,
      provider: () => "atlas",
      submit: marbleSubmit,
      atlasCreateAsset,
      atlasSubmit,
      atlasPoll,
      atlasReadUrl,
      mirror,
      archive,
      inferScale,
      refund,
      bridgeAbsPath: (rel: string) => `/bridge/${rel}`,
      writeEvidence: async (name: string, value: unknown) => void evidence.set(name, value),
      signSource: async () => "https://signed.invalid/deck.png?sig=fresh",
      now: () => new Date(nowMs),
    });
  });
  afterEach(async () => {
    resetManhuaWorldTaskDependenciesForTests();
    delete process.env.MANHUA_WORLD_TASK_DIR;
    await fs.rm(dir, { recursive: true, force: true });
  });

  async function rec(taskId: string): Promise<ManhuaWorldTaskRecord> {
    return JSON.parse(await fs.readFile(path.join(dir, `${taskId}.json`), "utf8"));
  }

  it("一轮跑完四步：上传→估深度→生视角→重建→转网格→镜像同名文件→比例写回同名字段→成功", async () => {
    const view = await createManhuaWorldTask(input());
    expect(view.status).toBe("succeeded");
    expect(view.model).toBe("atlas-refined");
    expect(atlasSubmit.mock.calls.map((c) => c[0])).toEqual(["images2PosedRGBD", "atlasGenerate", "posedImages2Splats", "splats2Mesh"]);
    // Idempotency-Key = taskId:step
    expect(atlasSubmit.mock.calls.map((c) => c[2].idempotencyKey)).toEqual(["pose", "generate", "splats", "mesh"].map((s) => `${view.taskId}:${s}`));
    // 生成：10 个目标机位，带深度；重建：原图 + 10 格、refine、用增强后的提示词；网格用最高点数档
    expect(atlasSubmit.mock.calls[1][1]).toMatchObject({ returnDepth: true, prompt: "暴风雨夜" });
    expect((atlasSubmit.mock.calls[1][1] as { targetCameras: unknown[] }).targetCameras).toHaveLength(10);
    expect(atlasSubmit.mock.calls[2][1]).toMatchObject({ refine: true, prompt: "rainy deck, enhanced" });
    expect((atlasSubmit.mock.calls[2][1] as { posedFrames: unknown[] }).posedFrames).toHaveLength(11);
    expect(atlasSubmit.mock.calls[3][1]).toMatchObject({ splatAsset: { assetId: "spz_2m" } });
    // 镜像：VFX 舞台写死的 scene-500k.spz / collider.glb 文件名
    const names = mirror.mock.calls.map((c) => c[0].name);
    expect(names).toEqual(expect.arrayContaining(["scene-500k.spz", "collider.glb", "scene-full.spz", "collider-boxes.glb", "thumb.jpg"]));
    expect(mirror.mock.calls.find((c) => c[0].name === "scene-500k.spz")![1]).toBe("https://atlas.invalid/500k.spz");
    expect(view.assets).toMatchObject({
      spz500kGcsUri: `gs://bucket/manhua-world/u7/${view.taskId}/scene-500k.spz`,
      colliderGlbGcsUri: `gs://bucket/manhua-world/u7/${view.taskId}/collider.glb`,
      spzFullGcsUri: expect.stringMatching(/scene-full\.spz$/),
      metricScaleFactor: 1,
      groundPlaneOffset: 0.42,
      splatCoordinateSystem: "rub",
    });
    expect(normalizeManhuaWorld3dAssets(view.assets)?.splatCoordinateSystem).toBe("rub");
    expect(normalizeManhuaWorld3dAssets({ splatCoordinateSystem: "weird" })).toBeUndefined();
    expect(view.step).toBeUndefined();
    expect(inferScale).toHaveBeenCalledWith(`/bridge/world/${view.taskId}/collider.glb`);
    // 证据：每次调用 request / raw / parsed 三件分开存；签名参数打码
    const keys = Array.from(evidence.keys());
    for (const step of ["upload", "pose", "generate", "splats", "mesh"]) {
      expect(keys.some((k) => k.includes(`/${step}/`) && k.endsWith("-request.json"))).toBe(true);
      expect(keys.some((k) => k.includes(`/${step}/`) && k.endsWith("-raw.json"))).toBe(true);
      expect(keys.some((k) => k.includes(`/${step}/`) && k.endsWith("-parsed.json"))).toBe(true);
    }
    expect(keys.every((k) => k.startsWith(`manhua-world-evidence/7/${view.taskId}/`))).toBe(true);
    expect(JSON.stringify(Array.from(evidence.values()))).not.toContain("X-Goog-Signature=abc");
    expect(refund).not.toHaveBeenCalled();
    expect(marbleSubmit).not.toHaveBeenCalled();
  });

  it("开关为 atlas 时，Marble 档请求（含代码动画 manifest 的 marble-1.1）按同档改投 Atlas；草稿不 refine", async () => {
    expect(planManhuaWorldTask(input({ model: "marble-1.1" })).model).toBe("atlas-refined");
    const draft = await createManhuaWorldTask(input({ model: "marble-1.0-draft" }));
    expect(draft.model).toBe("atlas-draft");
    expect(atlasSubmit.mock.calls[2][1]).toMatchObject({ refine: false });
  });

  it("布局深度全景 Atlas 没有对应：建单前就拒，零上游调用", async () => {
    await expect(
      createManhuaWorldTask(input({ prompt: { type: "layout", depthPanoUrl: "https://x.invalid/d.png", depthMeta: { width: 1024, height: 512, zMin: 0.3, zMax: 60, encoding: "log_inverse_01" }, textPrompt: "雨夜" } })),
    ).rejects.toThrow("manhua_world_layout_unavailable");
    expect(atlasCreateAsset).not.toHaveBeenCalled();
  });

  it("长任务：重建还在跑就停在 running，心跳续期；下一轮只轮询不重提", async () => {
    atlasPoll.mockImplementation(async (id: string) => (opTask.get(id) === "posedImages2Splats" ? { state: "running", status: "RUNNING" } : { state: "completed", response: RESPONSES[opTask.get(id)!] }));
    const view = await createManhuaWorldTask(input());
    expect(view.status).toBe("running");
    expect(view.stage).toBe("splats");
    expect(view.step).toBe("splats");
    expect(manhuaWorldProgressStep("upload")).toBe("pose");
    expect(manhuaWorldProgressStep("scale")).toBe("mesh");
    nowMs += 20 * 60_000;
    await advanceManhuaWorldTask(view.taskId);
    expect(atlasSubmit).toHaveBeenCalledTimes(3);
    atlasPoll.mockImplementation(async (id: string) => ({ state: "completed", response: RESPONSES[opTask.get(id)!] }));
    const done = await advanceManhuaWorldTask(view.taskId);
    expect(done!.status).toBe("succeeded");
    expect(atlasSubmit).toHaveBeenCalledTimes(4);
  });

  it("提交结果不明：同 key 同请求体重发（官方建议），连续 3 次不明才转人工", async () => {
    atlasSubmit.mockImplementationOnce(async () => {
      throw new SubmitUnknownError("atlas_images2PosedRGBD_network:TypeError");
    });
    const view = await createManhuaWorldTask(input());
    expect(view.status).toBe("running");
    await advanceManhuaWorldTask(view.taskId);
    expect(atlasSubmit.mock.calls[0][2].idempotencyKey).toBe(atlasSubmit.mock.calls[1][2].idempotencyKey);
    expect(atlasSubmit.mock.calls[0][1]).toEqual(atlasSubmit.mock.calls[1][1]);

    atlasSubmit.mockReset().mockRejectedValue(new SubmitUnknownError("atlas_x_http_502"));
    const v2 = await createManhuaWorldTask(input({ sceneRef: "scene:other" }));
    await advanceManhuaWorldTask(v2.taskId);
    const r = await advanceManhuaWorldTask(v2.taskId);
    expect(r!.status).toBe("reconcile_manual");
    expect(refund).not.toHaveBeenCalled(); // 结果不明不退
  });

  it("中途明确失败 → failed + 按 taskId 退款；重试只补失败那一步之后，已完成步骤不重付", async () => {
    atlasSubmit.mockImplementation(async (task: string, _b, opts) => {
      if (task === "posedImages2Splats") throw new SubmitRejectedError("atlas_posedImages2Splats_rejected_400:bad");
      const id = `op_${++opSeq}`;
      opTask.set(id, task);
      await opts.evidence?.raw?.({ method: "POST", path: task, status: 201, bodyText: "{}" });
      return { operationId: id };
    });
    const view = await createManhuaWorldTask(input());
    expect(view.status).toBe("failed");
    expect(refund).toHaveBeenCalledWith(expect.objectContaining({ userId: 7, taskId: view.taskId }));
    expect((await rec(view.taskId)).refundSettledAt).toBeTruthy();

    const plan = await readManhuaWorldRetryBillingPlan(view.taskId, 7);
    expect(plan).toMatchObject({ status: "failed", model: "atlas-refined", provider: "atlas" });
    atlasSubmit.mockClear();
    atlasCreateAsset.mockClear();
    atlasSubmit.mockImplementation(async (task: string) => {
      const id = `op_${++opSeq}`;
      opTask.set(id, task);
      return { operationId: id };
    });
    const retried = await retryManhuaWorldTask(view.taskId, 7);
    expect(retried!.taskId).toBe(plan!.nextTaskId);
    expect(retried!.status).toBe("succeeded");
    expect(atlasCreateAsset).not.toHaveBeenCalled();
    expect(atlasSubmit.mock.calls.map((c) => c[0])).toEqual(["posedImages2Splats", "splats2Mesh"]);
    // 连点两次 = 同一个重试单
    const again = await retryManhuaWorldTask(view.taskId, 7);
    expect(again!.taskId).toBe(retried!.taskId);
    expect(atlasSubmit).toHaveBeenCalledTimes(2);
  });

  it("退款失败不影响状态，worker 退避后补退", async () => {
    refund.mockRejectedValueOnce(new Error("db down"));
    atlasSubmit.mockRejectedValueOnce(new SubmitRejectedError("atlas_images2PosedRGBD_rejected_422:x"));
    const view = await createManhuaWorldTask(input());
    expect(view.status).toBe("failed");
    const r = await rec(view.taskId);
    expect(r.refundSettledAt).toBeUndefined();
    expect(shouldManhuaWorldWorkerTouch(r, Date.parse(r.updatedAt) + 6 * 60_000)).toBe(true);
    await advanceManhuaWorldTask(view.taskId);
    expect((await rec(view.taskId)).refundSettledAt).toBeTruthy();
    expect(refund).toHaveBeenCalledTimes(2);
  });

  it("输出 url 超过 23 小时或镜像失败：用 assetId 换读链再镜像", async () => {
    mirror.mockImplementation(async (ref: { ns: string; id: string; name: string }, url: string) => {
      if (ref.name === "collider.glb" && !url.includes("/read/")) throw new Error("http_403");
      return { relPath: `${ref.ns}/${ref.id}/${ref.name}`, bytes: 10 };
    });
    const view = await createManhuaWorldTask(input());
    expect(view.status).toBe("succeeded");
    expect(atlasReadUrl).toHaveBeenCalledWith("mesh_1", expect.anything());
  });

  it("比例推算：网格读不出（atlas_mesh_*）转人工，不以 1/0 顶替；不标成功", async () => {
    inferScale.mockRejectedValueOnce(new Error("atlas_mesh_no_positions"));
    const view = await createManhuaWorldTask(input());
    expect(view.status).toBe("reconcile_manual");
    expect(view.assets?.metricScaleFactor).toBeUndefined();
    expect(view.assets?.groundPlaneOffset).toBeUndefined();
    expect(refund).not.toHaveBeenCalled();
  });

  it("比例推算临时失败：保持 running 下轮重试，第 3 次仍失败才转人工", async () => {
    inferScale.mockRejectedValue(new Error("ENOENT"));
    const view = await createManhuaWorldTask(input());
    expect(view.status).toBe("running");
    await advanceManhuaWorldTask(view.taskId);
    const r = await advanceManhuaWorldTask(view.taskId);
    expect(r!.status).toBe("reconcile_manual");
    expect(atlasSubmit).toHaveBeenCalledTimes(4);
  });

  it("开关为 atlas 时重试 Marble 旧失败任务：改投 Atlas 同档；布局全景旧任务不能重试", async () => {
    const old: ManhuaWorldTaskRecord = {
      taskId: "mw_marble_old_000000000000",
      userId: 7,
      sceneRef: "scene:deck",
      sourceVersion: "gs://b/deck.png",
      sourceImageUrl: "https://signed.invalid/deck.png",
      sourceImageGcsUri: "gs://b/deck.png",
      displayName: "船甲板",
      model: "marble-1.0-draft",
      prompt: { type: "image", isPano: "auto" },
      status: "failed",
      operationId: "marble_op",
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
    };
    await fs.writeFile(path.join(dir, `${old.taskId}.json`), JSON.stringify(old));
    const retried = await retryManhuaWorldTask(old.taskId, 7);
    expect(retried!.model).toBe("atlas-draft");
    expect(marbleSubmit).not.toHaveBeenCalled();
    const layout = { ...old, taskId: "mw_marble_layout_0000000000", prompt: { type: "layout", depthPanoUrl: "https://x.invalid/d.png", depthMeta: { width: 1024, height: 512, zMin: 0.3, zMax: 60, encoding: "log_inverse_01" }, textPrompt: "雨夜" } };
    await fs.writeFile(path.join(dir, `${layout.taskId}.json`), JSON.stringify(layout));
    await expect(retryManhuaWorldTask(layout.taskId, 7)).rejects.toThrow("manhua_world_layout_unavailable");
  });

  it("列举同时接受旧 Marble 值与 Atlas 两档（旧任务、待确认意图回查不被拒）", () => {
    for (const model of ["marble-1.1-plus", "marble-1.1", "marble-1.0", "marble-1.0-draft", "atlas-refined", "atlas-draft"]) {
      expect(normalizeManhuaWorld3dRef({ status: "succeeded", taskId: "mw_x", sourceVersion: "gs://b/x.png", model, updatedAt: 1 })?.model).toBe(model);
    }
    const intent = { kind: "world", assetRef: "a", sourceUri: "gs://b/x.png", name: "n", plan: { scene: "s", ambience: "", objects: [] } };
    for (const model of ["marble-1.1", "marble-1.0-draft", "atlas-refined", "atlas-draft"]) expect(imageWorldIntentSchema.safeParse({ ...intent, model }).success).toBe(true);
    expect(imageWorldIntentSchema.safeParse({ ...intent, model: "marble-9" }).success).toBe(false);
  });

  it("Atlas 未配置：开关为 atlas 时提交回服务未配置，不回落 Marble", async () => {
    setManhuaWorldTaskDependenciesForTests({ isAtlasConfigured: () => false, provider: () => "atlas", isConfigured: () => true, submit: marbleSubmit });
    await expect(createManhuaWorldTask(input({ model: "marble-1.1" }))).rejects.toThrow("manhua_world_service_unavailable");
    expect(marbleSubmit).not.toHaveBeenCalled();
  });
});
