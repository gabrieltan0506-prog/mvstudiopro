import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildAtlasGenerateBody,
  buildAtlasMeshBody,
  buildAtlasOrbitCameras,
  buildAtlasPoseBody,
  buildAtlasSplatsBody,
  createAtlasAssetFromUrl,
  interpretAtlasOperation,
  parseAtlasMesh,
  parseAtlasPosedFrames,
  parseAtlasSplats,
  pollAtlasOperationOnce,
  sanitizeAtlasIdempotencyKey,
  submitAtlasTask,
  type AtlasCamera,
} from "./worldlabsAtlas.js";

const camera: AtlasCamera = {
  extrinsics: { position: [0, 0, 0], quaternion: [0, 0, 0, 1], coordinateSystem: "rub" },
  intrinsics: { fx: 900, fy: 900, cx: 640, cy: 360, width: 1280, height: 720 },
};
const frame = {
  imageAsset: { assetId: "asset_img", url: "https://atlas.invalid/img.jpg" },
  depth: { depthAsset: { assetId: "asset_depth", url: "https://atlas.invalid/d.exr" }, confidenceAsset: { assetId: "asset_conf" } },
  camera,
};

function jsonResponse(status: number, body: unknown): Response {
  return new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

describe("worldlabsAtlas", () => {
  beforeEach(() => {
    process.env.WORLDLABS_ATLAS_API_KEY = "test-key";
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.WORLDLABS_ATLAS_API_KEY;
  });

  it("Operation：done 是唯一终态；done 后先看 error 再读 response", () => {
    expect(interpretAtlasOperation({ id: "op1", done: false, metadata: { task: "atlasGenerate" } })).toEqual({ state: "running", status: "running" });
    expect(interpretAtlasOperation({ id: "op1", done: true, error: { code: "INTERNAL", message: "boom" }, response: { frames: [] } })).toEqual({ state: "failed", error: "[INTERNAL] boom" });
    expect(interpretAtlasOperation({ id: "op1", done: true, error: null, response: { ok: 1 } })).toEqual({ state: "completed", response: { ok: 1 } });
    expect(interpretAtlasOperation({ id: "op1", done: true, error: null, response: null }).state).toBe("reconcile");
  });

  it("结果解析：帧（相机 + 深度 + 图）、splat 档按点数排序、网格与碰撞盒", () => {
    expect(parseAtlasPosedFrames({ frames: [frame, { imageAsset: { assetId: "x" } }] })).toHaveLength(1);
    const splats = parseAtlasSplats({ refinedSplats: { "2000000": { assetId: "s2m", url: "https://a/2m.spz" }, "500000": { assetId: "s500k" } } });
    expect(splats.refined.map((r) => r.points)).toEqual([500000, 2000000]);
    expect(parseAtlasSplats({ refinedSplats: {}, draftSplat: { assetId: "draft" } }).draft).toEqual({ assetId: "draft" });
    expect(parseAtlasMesh({ mesh: { assetId: "m", url: "https://a/m.glb" }, colliderBoxes: { assetId: "b" } })).toEqual({ mesh: { assetId: "m", url: "https://a/m.glb" }, colliderBoxes: { assetId: "b" } });
  });

  it("请求体只引用 assetId（不带会过期的 url）；生成带深度；重建按档 refine；网格顶点色 15 万面", () => {
    expect(buildAtlasPoseBody("asset_src")).toEqual({ frames: [{ imageAsset: { assetId: "asset_src" } }], canonicalizeToFirstFrame: true, targetResolution: [1280, 720] });
    const gen = buildAtlasGenerateBody({ context: frame, targetCameras: [camera], prompt: " 雨夜 " });
    expect(gen).toMatchObject({ returnDepth: true, prompt: "雨夜", contextFrames: [{ imageAsset: { assetId: "asset_img" }, depth: { depthAsset: { assetId: "asset_depth" } } }] });
    expect(JSON.stringify(gen)).not.toContain("https://");
    expect(buildAtlasSplatsBody({ frames: [frame, frame], refine: false })).toMatchObject({ refine: false, posedFrames: [{ imageAsset: { assetId: "asset_img" } }, {}] });
    expect(buildAtlasMeshBody("s2m")).toEqual({ splatAsset: { assetId: "s2m" }, targetFaces: 150000, textureMode: "vertex_color" });
  });

  it("环绕机位：数量对、每个都带平移（纯旋转 + returnDepth 会 422）、内参不变、保持上游形状", () => {
    const cams = buildAtlasOrbitCameras(camera, { count: 10 });
    expect(cams).toHaveLength(10);
    for (const c of cams) {
      const p = c.extrinsics.position as number[];
      expect(Math.hypot(p[0], p[1], p[2])).toBeGreaterThan(0.05);
      const q = c.extrinsics.quaternion as number[];
      expect(Math.hypot(...q)).toBeCloseTo(1, 5);
      expect(c.intrinsics).toEqual(camera.intrinsics);
      expect(c.extrinsics.coordinateSystem).toBe("rub");
    }
    const objCam = { ...camera, extrinsics: { position: { x: 1, y: 2, z: 3 }, quaternion: { x: 0, y: 0, z: 0, w: 1 } } };
    const objOut = buildAtlasOrbitCameras(objCam, { count: 2 });
    expect(objOut[0].extrinsics.position).toMatchObject({ x: expect.any(Number), y: 2, z: expect.any(Number) });
    expect(objOut[0].extrinsics.quaternion).toMatchObject({ w: expect.any(Number) });
  });

  it("建任务：带 Idempotency-Key 与 WLT-Api-Key；请求证据先于原始回包；201 取 operation id", async () => {
    const order: string[] = [];
    const fetchMock = vi.fn(async () => {
      order.push("fetch");
      return jsonResponse(201, { id: "op_123", name: "accounts/a/projects/p/operations/op_123", done: false });
    });
    vi.stubGlobal("fetch", fetchMock);
    const out = await submitAtlasTask("images2PosedRGBD", { frames: [] }, {
      idempotencyKey: "mw_abc:pose",
      evidence: { request: async () => void order.push("request"), raw: async (r) => void order.push(`raw:${r.status}`) },
    });
    expect(out).toEqual({ operationId: "op_123" });
    expect(order).toEqual(["request", "fetch", "raw:201"]);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.atlas.worldlabs.ai/api/v2/tasks:images2PosedRGBD");
    expect((init.headers as Record<string, string>)["Idempotency-Key"]).toBe("mw_abc:pose");
    expect((init.headers as Record<string, string>)["WLT-Api-Key"]).toBe("test-key");
  });

  it("提交分型：4xx = rejected；409 / 5xx / 网络断 / 缺 id = unknown；没钥匙不出站", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(400, { error: "bad" })));
    await expect(submitAtlasTask("atlasGenerate", {}, { idempotencyKey: "k" })).rejects.toMatchObject({ kind: "rejected" });
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(409, { error: "conflict" })));
    await expect(submitAtlasTask("atlasGenerate", {}, { idempotencyKey: "k" })).rejects.toMatchObject({ kind: "unknown" });
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(503, "x")));
    await expect(submitAtlasTask("atlasGenerate", {}, { idempotencyKey: "k" })).rejects.toMatchObject({ kind: "unknown" });
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("fetch failed"); }));
    await expect(submitAtlasTask("atlasGenerate", {}, { idempotencyKey: "k" })).rejects.toMatchObject({ kind: "unknown" });
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(201, { done: false })));
    await expect(submitAtlasTask("atlasGenerate", {}, { idempotencyKey: "k" })).rejects.toMatchObject({ kind: "unknown" });
    delete process.env.WORLDLABS_ATLAS_API_KEY;
    const never = vi.fn();
    vi.stubGlobal("fetch", never);
    await expect(submitAtlasTask("atlasGenerate", {}, { idempotencyKey: "k" })).rejects.toMatchObject({ kind: "rejected" });
    expect(never).not.toHaveBeenCalled();
  });

  it("轮询：429/5xx/网络断视为仍在跑；4xx 转对账；done 读结果", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(503, "x")));
    expect((await pollAtlasOperationOnce("op1")).state).toBe("running");
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(404, "x")));
    expect((await pollAtlasOperationOnce("op1")).state).toBe("reconcile");
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(200, { id: "op1", done: true, response: { mesh: { assetId: "m" } } })));
    expect(await pollAtlasOperationOnce("op1")).toEqual({ state: "completed", response: { mesh: { assetId: "m" } } });
  });

  it("建资产：url 由服务端抓取，返回 id；Idempotency-Key 截到 128", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(200, { id: "asset_1", state: "READY" })));
    expect(await createAtlasAssetFromUrl({ displayName: "场景", url: "https://signed.invalid/x.png" })).toEqual({ assetId: "asset_1" });
    expect(sanitizeAtlasIdempotencyKey("a b/c".repeat(60)).length).toBeLessThanOrEqual(128);
  });
});
