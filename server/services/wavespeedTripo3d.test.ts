import { afterEach, describe, expect, it, vi } from "vitest";
import {
  TRIPO_FACE_LIMIT_DEFAULT,
  WAVESPEED_TRIPO_H35_IMAGE_TO_3D_PATH,
  WAVESPEED_TRIPO_H35_MULTIVIEW_TO_3D_PATH,
  buildWavespeedTripo3dBody,
  clampTripoFaceLimit,
  estimateTripoH35UsdPerRequest,
  buildWavespeedTripo3dMultiviewBody,
  submitWavespeedTripo3dMultiview,
  pollWavespeedTripo3dOnce,
  submitWavespeedTripo3d,
} from "./wavespeedTripo3d.js";

describe("wavespeedTripo3d", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("按官方 H3.5 image-to-3d 契约提交，并在关闭纹理时同步关闭 PBR", async () => {
    vi.stubEnv("WAVESPEED_API_KEY", "test-key");
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: { id: "pred-test-1", status: "created" },
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    expect(
      buildWavespeedTripo3dBody({
        image: "https://assets.test/black-horse.png",
        texture: false,
        pbr: true,
        geometryQuality: "detailed",
      })
    ).toEqual({
      image: "https://assets.test/black-horse.png",
      texture_alignment: "original_image",
      orientation: "default",
      texture: false,
      pbr: false,
      texture_quality: "standard",
      geometry_quality: "detailed",
      face_limit: TRIPO_FACE_LIMIT_DEFAULT,
      delight: false,
      generate_parts: false,
      export_uv: true,
      enable_image_autofix: false,
      auto_size: false,
    });

    const submitted = await submitWavespeedTripo3d({
      image: "https://assets.test/black-horse.png",
    });
    expect(submitted).toMatchObject({
      predictionId: "pred-test-1",
      engine: "h3.5",
      raw: { httpStatus: 200 },
    });
    expect(JSON.parse(submitted.raw!.body)).toEqual({
      data: { id: "pred-test-1", status: "created" },
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      `https://api.wavespeed.ai${WAVESPEED_TRIPO_H35_IMAGE_TO_3D_PATH}`
    );
    expect(WAVESPEED_TRIPO_H35_IMAGE_TO_3D_PATH).toBe("/api/v3/tripo3d/h3.5/image-to-3d");
    const sent = JSON.parse(String((fetchMock.mock.calls[0]?.[1] as RequestInit).body));
    expect(sent).not.toHaveProperty("quad");
    expect(sent).toMatchObject({ texture: true, pbr: true, orientation: "align_image", face_limit: 250_000 });
  });

  it("完成时优先选择 GLB 输出而不是预览文件", async () => {
    vi.stubEnv("WAVESPEED_API_KEY", "test-key");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            data: {
              id: "pred-test-2",
              status: "completed",
              outputs: [
                "https://result.test/preview.png",
                "https://result.test/model.glb?token=test",
              ],
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      )
    );

    const snapshot = await pollWavespeedTripo3dOnce("pred-test-2");
    expect(snapshot).toMatchObject({
      state: "completed",
      sourceGlbUrl: "https://result.test/model.glb?token=test",
      upstreamStatus: "completed",
      raw: { httpStatus: 200 },
    });
    // raw 逐字保留上游响应体（永久留证用）
    expect(JSON.parse(snapshot.raw!.body).data.outputs).toHaveLength(2);
  });

  it("查询返回 404 时转人工对账，不把已提交任务当作失败重建", async () => {
    vi.stubEnv("WAVESPEED_API_KEY", "test-key");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("missing", { status: 404 }))
    );

    await expect(pollWavespeedTripo3dOnce("pred-test-3")).resolves.toEqual({
      state: "reconcile",
      error: "三维资产任务状态无法确认（HTTP 404）",
      raw: { httpStatus: 404, body: "missing" },
      upstreamStatus: "http_404",
    });
  });

  it("多视角：2–4 张 https、顺序原样、去掉 image 字段、其余选项与单图同契约；提交走 multiview-to-3d 路径", async () => {
    vi.stubEnv("WAVESPEED_API_KEY", "test-key");
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ data: { id: "pred-mv-1", status: "created" } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetchMock);
    const images = [
      "https://assets.test/front.png",
      "https://assets.test/left.png",
      "https://assets.test/back.png",
      "https://assets.test/right.png",
    ];
    expect(buildWavespeedTripo3dMultiviewBody({ images, geometryQuality: "detailed", quad: true })).toEqual({
      images,
      texture_alignment: "original_image",
      orientation: "align_image",
      texture: true,
      pbr: true,
      texture_quality: "standard",
      geometry_quality: "detailed",
      face_limit: TRIPO_FACE_LIMIT_DEFAULT,
      // 2026-12-21：带纹理时去光影、真实尺寸默认开
      delight: true,
      generate_parts: false,
      export_uv: true,
      enable_image_autofix: false,
      auto_size: true,
    });
    // 显式关仍可关
    expect(buildWavespeedTripo3dMultiviewBody({ images, delight: false, autoSize: false })).toMatchObject({ delight: false, auto_size: false });
    expect(() => buildWavespeedTripo3dMultiviewBody({ images: images.slice(0, 1) })).toThrow("2_to_4");
    expect(() => buildWavespeedTripo3dMultiviewBody({ images: [...images, images[0]!] })).toThrow("2_to_4");
    expect(() => buildWavespeedTripo3dMultiviewBody({ images: ["http://x/a.png", images[1]!] })).toThrow("https");
    await expect(submitWavespeedTripo3dMultiview({ images: images.slice(0, 2) })).resolves.toMatchObject({ predictionId: "pred-mv-1", engine: "h3.5" });
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`https://api.wavespeed.ai${WAVESPEED_TRIPO_H35_MULTIVIEW_TO_3D_PATH}`);
    expect(WAVESPEED_TRIPO_H35_MULTIVIEW_TO_3D_PATH).toBe("/api/v3/tripo3d/h3.5/multiview-to-3d");
    const sent = JSON.parse(String((fetchMock.mock.calls[0]?.[1] as RequestInit).body));
    expect(sent.images).toEqual(images.slice(0, 2));
    expect(sent.image).toBeUndefined();
  });

  it("H3.5 出站体：任何组合都不发 quad，且 pbr ⇒ texture", () => {
    const image = "https://assets.test/a.png";
    for (const texture of [undefined, true, false]) {
      for (const pbr of [undefined, true, false]) {
        for (const generateParts of [undefined, true, false]) {
          for (const quad of [undefined, true, false]) {
            const body = buildWavespeedTripo3dBody({ image, texture, pbr, generateParts, quad });
            expect(body).not.toHaveProperty("quad");
            if (body.pbr) expect(body.texture).toBe(true);
          }
        }
      }
    }
    expect(buildWavespeedTripo3dBody({ image, texture: true, pbr: true })).toMatchObject({ texture: true, pbr: true });
    expect(buildWavespeedTripo3dBody({ image, pbr: false })).toMatchObject({ texture: true, pbr: false });
  });

  it("face_limit 夹在 5000..200 万（detailed 几何 500 万），未传 / 非法用默认 25 万", () => {
    const image = "https://assets.test/a.png";
    const face = (faceLimit: unknown, geometryQuality?: "standard" | "detailed") =>
      buildWavespeedTripo3dBody({ image, faceLimit: faceLimit as number, geometryQuality }).face_limit;
    expect(TRIPO_FACE_LIMIT_DEFAULT).toBe(250_000);
    expect(face(undefined)).toBe(250_000);
    expect(face(undefined, "detailed")).toBe(250_000);
    expect(face(Number.NaN)).toBe(250_000);
    expect(face("900000")).toBe(250_000);
    expect(face(1)).toBe(5_000);
    expect(face(-10)).toBe(5_000);
    expect(face(123_456.9)).toBe(123_456);
    expect(face(9_000_000)).toBe(2_000_000);
    expect(face(3_000_000, "standard")).toBe(2_000_000);
    expect(face(3_000_000, "detailed")).toBe(3_000_000);
    expect(face(9_000_000, "detailed")).toBe(5_000_000);
    expect(face(Number.POSITIVE_INFINITY, "detailed")).toBe(250_000);
    expect(clampTripoFaceLimit(5_000_000)).toBe(2_000_000);
  });

  it("拆部件模式：generate_parts=true 时显式关纹理/PBR、朝向回默认、auto_size/delight 关", () => {
    const body = buildWavespeedTripo3dBody({
      image: "https://assets.test/a.png",
      generateParts: true,
      texture: true,
      pbr: true,
      autoSize: true,
      delight: true,
      orientation: "align_image",
    });
    expect(body).toMatchObject({
      generate_parts: true,
      texture: false,
      pbr: false,
      orientation: "default",
      auto_size: false,
      delight: false,
    });
    expect(estimateTripoH35UsdPerRequest({ generateParts: true })).toBe(0.72);
    expect(estimateTripoH35UsdPerRequest({ generateParts: true, geometryQuality: "detailed" })).toBe(0.9);
  });

  it("新增可选参数：贴图档位含 extreme/fast、去光照、UV、自动修图、种子只在合法整数时发送", () => {
    const image = "https://assets.test/a.png";
    expect(buildWavespeedTripo3dBody({ image, textureQuality: "extreme" }).texture_quality).toBe("extreme");
    expect(buildWavespeedTripo3dBody({ image, textureQuality: "fast" }).texture_quality).toBe("fast");
    expect(buildWavespeedTripo3dBody({ image, textureQuality: "ultra" as never }).texture_quality).toBe("standard");
    const body = buildWavespeedTripo3dBody({
      image,
      delight: true,
      exportUv: false,
      enableImageAutofix: true,
      modelSeed: 42,
      textureSeed: 0,
      orientation: "default",
      textureAlignment: "geometry",
      autoSize: true,
    });
    expect(body).toMatchObject({
      delight: true,
      export_uv: false,
      enable_image_autofix: true,
      model_seed: 42,
      texture_seed: 0,
      orientation: "default",
      texture_alignment: "geometry",
      auto_size: true,
    });
    const noSeed = buildWavespeedTripo3dBody({ image, modelSeed: -1, textureSeed: 1.5 });
    expect(noSeed).not.toHaveProperty("model_seed");
    expect(noSeed).not.toHaveProperty("texture_seed");
  });

  it("H3.5 单价表（美元/次，standard / detailed 几何）", () => {
    const usd = estimateTripoH35UsdPerRequest;
    expect([usd({ texture: false }), usd({ texture: false, geometryQuality: "detailed" })]).toEqual([0.36, 0.54]);
    expect([usd({}), usd({ geometryQuality: "detailed" })]).toEqual([0.48, 0.66]);
    expect(usd({ textureQuality: "fast" })).toBe(0.48);
    expect([usd({ textureQuality: "detailed" }), usd({ textureQuality: "detailed", geometryQuality: "detailed" })]).toEqual([0.6, 0.78]);
    expect([usd({ textureQuality: "extreme" }), usd({ textureQuality: "extreme", geometryQuality: "detailed" })]).toEqual([0.72, 0.9]);
  });

  it("提交被上游 4xx 拒绝时，异常上带回逐字响应体供留证", async () => {
    vi.stubEnv("WAVESPEED_API_KEY", "test-key");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response('{"message":"bad image"}', { status: 400 }))
    );
    const error = await submitWavespeedTripo3d({ image: "https://assets.test/a.png" }).catch(e => e);
    expect(error).toMatchObject({ kind: "rejected", engine: "h3.5", raw: { httpStatus: 400, body: '{"message":"bad image"}' } });
    expect(error.requestBody).not.toHaveProperty("quad");
  });
});
