import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  SubmitRejectedError,
  SubmitUnknownError,
} from "./submitOutcomeErrors.js";
import {
  advanceManhua3dTask,
  assertGlbBuffer,
  createManhua3dTask,
  findExistingManhua3dImageTask,
  readExistingManhua3dTask,
  downloadGlb,
  getManhua3dTask,
  importExistingManhua3dAsset,
  retryManhua3dTask,
  getCompletedManhua3dSource,
  manhua3dIdempotencyDigestForTests,
  normalizeOptions,
  resetManhua3dTaskDependenciesForTests,
  setManhua3dTaskDependenciesForTests,
} from "./manhua3dTask.js";

function chunkedResponse(
  chunks: Buffer[],
  closeAfterChunks = true
): {
  response: Response;
  cancelled: ReturnType<typeof vi.fn>;
} {
  const cancelled = vi.fn();
  let index = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      const chunk = chunks[index++];
      if (!chunk) {
        if (closeAfterChunks) controller.close();
        return closeAfterChunks ? undefined : new Promise<void>(() => undefined);
      }
      controller.enqueue(chunk);
    },
    cancel(reason) {
      cancelled(reason);
    },
  });
  return { response: new Response(body, { status: 200 }), cancelled };
}

function validGlb(payload = Buffer.alloc(0), gltf: Record<string, unknown> = {}): Buffer {
  const json = Buffer.from(JSON.stringify({ asset: { version: "2.0" }, ...gltf }));
  const jsonPaddedLength = Math.ceil(json.byteLength / 4) * 4;
  const jsonChunkHeader = Buffer.alloc(8);
  jsonChunkHeader.writeUInt32LE(jsonPaddedLength, 0);
  jsonChunkHeader.writeUInt32LE(0x4e4f534a, 4);
  const jsonChunk = Buffer.concat([
    jsonChunkHeader,
    json,
    Buffer.alloc(jsonPaddedLength - json.byteLength, 0x20),
  ]);
  const binPaddedLength = Math.ceil(payload.byteLength / 4) * 4;
  const binChunkHeader = Buffer.alloc(8);
  binChunkHeader.writeUInt32LE(binPaddedLength, 0);
  binChunkHeader.writeUInt32LE(0x004e4942, 4);
  const body = payload.byteLength
    ? Buffer.concat([
        jsonChunk,
        binChunkHeader,
        payload,
        Buffer.alloc(binPaddedLength - payload.byteLength),
      ])
    : jsonChunk;
  const header = Buffer.alloc(12);
  header.write("glTF", 0, "ascii");
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(header.byteLength + body.byteLength, 8);
  return Buffer.concat([header, body]);
}

function inspectedGlb(buffer: Buffer) {
  return {
    header: buffer.subarray(0, 12),
    byteLength: buffer.byteLength,
    sha256: "a".repeat(64),
    generation: "42",
  };
}

describe("manhua3dTask", () => {
  let dir = "";

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "manhua3d-task-test-"));
    vi.stubEnv("MANHUA_3D_TASK_DIR", dir);
    vi.stubEnv("WAVESPEED_API_KEY", "test-key");
  });

  afterEach(async () => {
    resetManhua3dTaskDependenciesForTests();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    await fs.rm(dir, { recursive: true, force: true });
  });

  it("数字人未知建模只按同一来源查回，不提交、不推进，也不跨账号", async () => {
    const submit=vi.fn(async()=>({predictionId:"pred-digital-human"})),poll=vi.fn(async()=>({state:"running" as const,status:"processing"}));
    setManhua3dTaskDependenciesForTests({isConfigured:()=>true,submit,poll});
    const input={userId:7,assetRef:"dh-person-test",sourceVersion:"gs://test-bucket/person.png",sourceImageUrl:"https://test.invalid/person.png"};
    expect(await findExistingManhua3dImageTask(input)).toBeNull();expect(submit).not.toHaveBeenCalled();expect(poll).not.toHaveBeenCalled();
    const created=await createManhua3dTask(input);const calls=poll.mock.calls.length;
    expect((await findExistingManhua3dImageTask(input))?.taskId).toBe(created.taskId);
    expect(await readExistingManhua3dTask(created.taskId,8)).toBeNull();
    expect(await findExistingManhua3dImageTask({...input,sourceVersion:"gs://test-bucket/other.png"})).toBeNull();
    expect(submit).toHaveBeenCalledTimes(1);expect(poll).toHaveBeenCalledTimes(calls);
  });

  it("生成 GLB 按流读取并在累计超限时取消下载", async () => {
    const glb = validGlb(Buffer.from("streamed-mesh"));
    const accepted = chunkedResponse([
      glb.subarray(0, 7),
      glb.subarray(7, 19),
      glb.subarray(19),
    ]);
    const arrayBuffer = vi.spyOn(accepted.response, "arrayBuffer");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(accepted.response));

    await expect(
      downloadGlb("https://result.test/model.glb", glb.byteLength)
    ).resolves.toEqual(glb);
    expect(arrayBuffer).not.toHaveBeenCalled();

    const oversizedGlb = validGlb(Buffer.alloc(32));
    const oversized = chunkedResponse(
      [oversizedGlb.subarray(0, 8), oversizedGlb.subarray(8)],
      false
    );
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(oversized.response));
    await expect(
      downloadGlb("https://result.test/oversized.glb", 12)
    ).rejects.toThrow("glb_too_large");
    expect(oversized.cancelled).toHaveBeenCalledTimes(1);
  });

  it("同用户、素材、来源版本及选项只提交一次", async () => {
    const submit = vi.fn(async () => {
      await new Promise(resolve => setTimeout(resolve, 10));
      return { predictionId: "pred-idem" };
    });
    setManhua3dTaskDependenciesForTests({
      isConfigured: () => true,
      submit,
      poll: vi
        .fn()
        .mockResolvedValue({ state: "running", status: "processing" }),
    });
    const input = {
      userId: 7,
      assetRef: "character:black-horse",
      sourceVersion: "sha256:source-v1",
      sourceImageUrl: "https://assets.test/black-horse-front.png",
      options: { geometryQuality: "detailed" as const },
    };

    const [first, second] = await Promise.all([
      createManhua3dTask(input),
      createManhua3dTask(input),
    ]);
    expect(first.taskId).toBe(second.taskId);
    expect(submit).toHaveBeenCalledTimes(1);

    const signedUrlRotated = await createManhua3dTask({
      ...input,
      sourceImageUrl:
        "https://assets.test/black-horse-front.png?new-signature=test",
    });
    expect(signedUrlRotated.taskId).toBe(first.taskId);
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("多视角任务走 submitMultiview（顺序原样），与单图任务不同 taskId；视角集合换版本也是新任务；缺 multiviewVersion 直接拒", async () => {
    const submit = vi.fn().mockResolvedValue({ predictionId: "pred-single" });
    const submitMultiview = vi
      .fn()
      .mockResolvedValueOnce({ predictionId: "pred-mv-a" })
      .mockResolvedValueOnce({ predictionId: "pred-mv-b" });
    setManhua3dTaskDependenciesForTests({
      isConfigured: () => true,
      submit,
      submitMultiview,
      poll: vi.fn().mockResolvedValue({ state: "running", status: "processing" }),
    });
    const base = {
      userId: 7,
      assetRef: "character:black-horse",
      sourceVersion: "sha256:source-v1",
      sourceImageUrl: "https://assets.test/black-horse-front.png",
    };
    const views = [
      "https://assets.test/v/front.png",
      "https://assets.test/v/left.png",
      "https://assets.test/v/back.png",
      "https://assets.test/v/right.png",
    ];
    const single = await createManhua3dTask(base);
    const mv = await createManhua3dTask({ ...base, multiviewImageUrls: views, multiviewVersion: "views:v1" });
    expect(mv.taskId).not.toBe(single.taskId);
    expect(submit).toHaveBeenCalledTimes(1);
    expect(submitMultiview).toHaveBeenCalledTimes(1);
    expect(submitMultiview.mock.calls[0]?.[0]).toMatchObject({ images: views });
    const again = await createManhua3dTask({ ...base, multiviewImageUrls: views, multiviewVersion: "views:v1" });
    expect(again.taskId).toBe(mv.taskId);
    expect(submitMultiview).toHaveBeenCalledTimes(1);
    const v2 = await createManhua3dTask({ ...base, multiviewImageUrls: views, multiviewVersion: "views:v2" });
    expect(v2.taskId).not.toBe(mv.taskId);
    expect(submitMultiview).toHaveBeenCalledTimes(2);
    await expect(
      createManhua3dTask({ ...base, multiviewImageUrls: views })
    ).rejects.toThrow("invalid_manhua_3d_multiview_input");
    await expect(
      createManhua3dTask({ ...base, multiviewImageUrls: views.slice(0, 1), multiviewVersion: "views:v3" })
    ).rejects.toThrow("invalid_manhua_3d_multiview_input");
  });

  it("1469 R1 旧路径回归：multiviewImageUrls 传空数组与不传完全等价——同 taskId、走 submit 不走 submitMultiview、视图无 multiview 字段", async () => {
    const submit = vi.fn().mockResolvedValue({ predictionId: "pred-single" });
    const submitMultiview = vi.fn();
    setManhua3dTaskDependenciesForTests({
      isConfigured: () => true,
      submit,
      submitMultiview,
      poll: vi.fn().mockResolvedValue({ state: "running", status: "processing" }),
    });
    const base = { userId: 7, assetRef: "character:black-horse", sourceVersion: "sha256:single-v1", sourceImageUrl: "https://assets.test/black-horse-front.png" };
    const plain = await createManhua3dTask(base);
    const withEmpty = await createManhua3dTask({ ...base, multiviewImageUrls: [], multiviewImageGcsUris: [], multiviewVersion: "" });
    expect(withEmpty.taskId).toBe(plain.taskId);
    expect(submit).toHaveBeenCalledTimes(1);
    expect(submitMultiview).not.toHaveBeenCalled();
    expect(plain).not.toHaveProperty("multiviewImageCount");
    expect(plain).not.toHaveProperty("multiviewVersion");
    expect(plain).not.toHaveProperty("multiviewImageGcsUris");
  });

  it("1469 R1 重试：多视角任务失败后重试仍走 submitMultiview（提交前按 gs:// 重签），不退回单图；视图带 multiview 标记", async () => {
    const submit = vi.fn();
    const submitMultiview = vi
      .fn()
      .mockRejectedValueOnce(new SubmitRejectedError("bad views"))
      .mockResolvedValueOnce({ predictionId: "pred-mv-retry" });
    const signGlb = vi.fn((gs: string) => `https://signed.test/${gs.replace("gs://", "")}?fresh=1`);
    setManhua3dTaskDependenciesForTests({
      isConfigured: () => true,
      submit,
      submitMultiview,
      signGlb: signGlb as never,
      poll: vi.fn().mockResolvedValue({ state: "running", status: "processing" }),
    });
    const views = ["https://assets.test/v/front.png", "https://assets.test/v/left.png"];
    const gcs = ["gs://b/front.png", "gs://b/left.png"];
    const failed = await createManhua3dTask({
      userId: 7, assetRef: "character:black-horse", sourceVersion: "sha256:mv-retry-v1",
      sourceImageUrl: "https://assets.test/black-horse-front.png",
      multiviewImageUrls: views, multiviewImageGcsUris: gcs, multiviewVersion: "views:v1",
    });
    expect(failed.status).toBe("failed");
    expect(failed.multiviewVersion).toBe("views:v1");
    // 视图只回稳定身份与张数，不回会过期的签名 URL（1469 R2）
    expect(failed.multiviewImageCount).toBe(2);
    expect(failed.multiviewImageGcsUris).toEqual(gcs);
    expect(failed).not.toHaveProperty("multiviewImageUrls");
    expect(submitMultiview.mock.calls[0]?.[0]).toMatchObject({ images: gcs.map((g) => `https://signed.test/${g.replace("gs://", "")}?fresh=1`) });

    const retried = await retryManhua3dTask(failed.taskId, 7);
    expect(retried?.status).toBe("running");
    expect(retried?.multiviewVersion).toBe("views:v1");
    expect(submit).not.toHaveBeenCalled();
    expect(submitMultiview).toHaveBeenCalledTimes(2);
    expect(signGlb).toHaveBeenCalledWith("gs://b/front.png", 2 * 60 * 60);
  });

  it("1469 R2 ③ 视角图签名失败：没有任何出站 → failed（可重试），不是 reconcile_manual；signGlb 恢复后重试走 submitMultiview", async () => {
    const submitMultiview = vi.fn().mockResolvedValue({ predictionId: "pred-mv-after-sign" });
    const signGlb = vi
      .fn()
      .mockImplementationOnce(() => { throw new Error("kms unavailable"); })
      .mockImplementation((gs: string) => `https://signed.test/${gs.replace("gs://", "")}`);
    setManhua3dTaskDependenciesForTests({
      isConfigured: () => true,
      submit: vi.fn(),
      submitMultiview,
      signGlb: signGlb as never,
      poll: vi.fn().mockResolvedValue({ state: "running", status: "processing" }),
    });
    const failed = await createManhua3dTask({
      userId: 7, assetRef: "character:black-horse", sourceVersion: "sha256:mv-sign-v1",
      sourceImageUrl: "https://assets.test/black-horse-front.png",
      multiviewImageUrls: ["https://assets.test/v/front.png", "https://assets.test/v/left.png"],
      multiviewImageGcsUris: ["gs://b/front.png", "gs://b/left.png"], multiviewVersion: "views:v1",
    });
    expect(failed.status).toBe("failed");
    expect(failed.errorZh).toContain("未提交上游");
    expect(submitMultiview).not.toHaveBeenCalled();
    const retried = await retryManhua3dTask(failed.taskId, 7);
    expect(retried?.status).toBe("running");
    expect(submitMultiview).toHaveBeenCalledTimes(1);
  });

  it("0929 单图源图：sourceImageUrl 是 sourceVersion 同对象的旧签名 → 提交前按 gs:// 现签；其他来源原样用", async () => {
    const submit = vi.fn().mockResolvedValue({ predictionId: "pred-fresh" });
    const signGlb = vi.fn((gs: string) => `https://signed.test/${gs.replace("gs://", "")}?fresh=1`);
    setManhua3dTaskDependenciesForTests({
      isConfigured: () => true,
      submit,
      submitMultiview: vi.fn(),
      signGlb: signGlb as never,
      poll: vi.fn().mockResolvedValue({ state: "running", status: "processing" }),
    });
    const stale = "https://storage.googleapis.com/b/generated/%E5%A8%98.png?X-Goog-Date=20260928T160846Z&X-Goog-Expires=3600&X-Goog-Signature=old";
    const created = await createManhua3dTask({
      userId: 7, assetRef: "character:mother", sourceVersion: "gs://b/generated/娘.png", sourceImageUrl: stale,
    });
    expect(created.status).toBe("running");
    expect(signGlb).toHaveBeenCalledWith("gs://b/generated/娘.png", 2 * 60 * 60);
    expect(submit.mock.calls[0]?.[0]).toMatchObject({ image: "https://signed.test/b/generated/娘.png?fresh=1" });

    // 反例：版本不是 gs://，或签名链接指向别的对象 → 不重签，原样提交
    await createManhua3dTask({
      userId: 7, assetRef: "character:hash", sourceVersion: "sha256:mother-v1", sourceImageUrl: "https://assets.test/mother.png",
    });
    await createManhua3dTask({
      userId: 7, assetRef: "character:other", sourceVersion: "gs://b/generated/other.png", sourceImageUrl: stale,
    });
    expect(submit.mock.calls.map(call => call[0].image)).toEqual([
      "https://signed.test/b/generated/娘.png?fresh=1",
      "https://assets.test/mother.png",
      stale,
    ]);
    expect(signGlb).toHaveBeenCalledTimes(1);
  });

  it("0929 单图源图签名失败：没有出站 → failed（可重试），不是 reconcile_manual；恢复后重试提交新签名", async () => {
    const submit = vi.fn().mockResolvedValue({ predictionId: "pred-after-sign" });
    const signGlb = vi
      .fn()
      .mockImplementationOnce(() => { throw new Error("kms unavailable"); })
      .mockImplementation((gs: string) => `https://signed.test/${gs.replace("gs://", "")}`);
    setManhua3dTaskDependenciesForTests({
      isConfigured: () => true,
      submit,
      submitMultiview: vi.fn(),
      signGlb: signGlb as never,
      poll: vi.fn().mockResolvedValue({ state: "running", status: "processing" }),
    });
    const failed = await createManhua3dTask({
      userId: 7, assetRef: "character:mother", sourceVersion: "gs://b/m.png",
      sourceImageUrl: "https://storage.googleapis.com/b/m.png?X-Goog-Signature=old",
    });
    expect(failed.status).toBe("failed");
    expect(failed.errorZh).toContain("未提交上游");
    expect(submit).not.toHaveBeenCalled();
    const retried = await retryManhua3dTask(failed.taskId, 7);
    expect(retried?.status).toBe("running");
    expect(submit.mock.calls[0]?.[0]).toMatchObject({ image: "https://signed.test/b/m.png" });
  });

  it("1469 R2 ② 已有 predictionId 的多视角任务：worker 推进只 poll，不再提交任何一路", async () => {
    const submit = vi.fn();
    const submitMultiview = vi.fn().mockResolvedValue({ predictionId: "pred-mv-poll" });
    const poll = vi.fn().mockResolvedValue({ state: "running", status: "processing" });
    setManhua3dTaskDependenciesForTests({ isConfigured: () => true, submit, submitMultiview, poll });
    const created = await createManhua3dTask({
      userId: 7, assetRef: "character:black-horse", sourceVersion: "sha256:mv-poll-v1",
      sourceImageUrl: "https://assets.test/black-horse-front.png",
      multiviewImageUrls: ["https://assets.test/v/front.png", "https://assets.test/v/left.png"], multiviewVersion: "views:v1",
    });
    expect(created.status).toBe("running");
    const advanced = await advanceManhua3dTask(created.taskId);
    expect(advanced?.status).toBe("running");
    expect(poll).toHaveBeenCalledWith("pred-mv-poll");
    expect(submitMultiview).toHaveBeenCalledTimes(1);
    expect(submit).not.toHaveBeenCalled();
  });

  it("1469 R2 ⑤ 幂等：同 multiviewVersion、不同 options → 不同任务", async () => {
    const submitMultiview = vi.fn().mockResolvedValueOnce({ predictionId: "a" }).mockResolvedValueOnce({ predictionId: "b" });
    setManhua3dTaskDependenciesForTests({
      isConfigured: () => true, submit: vi.fn(), submitMultiview,
      poll: vi.fn().mockResolvedValue({ state: "running", status: "processing" }),
    });
    const base = {
      userId: 7, assetRef: "character:black-horse", sourceVersion: "sha256:mv-opt-v1",
      sourceImageUrl: "https://assets.test/black-horse-front.png",
      multiviewImageUrls: ["https://assets.test/v/front.png", "https://assets.test/v/left.png"], multiviewVersion: "views:v1",
    };
    const std = await createManhua3dTask({ ...base, options: { geometryQuality: "standard" } });
    const det = await createManhua3dTask({ ...base, options: { geometryQuality: "detailed" } });
    expect(det.taskId).not.toBe(std.taskId);
    expect(submitMultiview).toHaveBeenCalledTimes(2);
  });

  it("同一来源用不同质量选项会产生不同任务，避免错误复用", async () => {
    const submit = vi
      .fn()
      .mockResolvedValueOnce({ predictionId: "pred-standard" })
      .mockResolvedValueOnce({ predictionId: "pred-detailed" });
    setManhua3dTaskDependenciesForTests({
      isConfigured: () => true,
      submit,
      poll: vi
        .fn()
        .mockResolvedValue({ state: "running", status: "processing" }),
    });
    const base = {
      userId: 7,
      assetRef: "character:black-horse",
      sourceVersion: "sha256:source-v1",
      sourceImageUrl: "https://assets.test/black-horse-front.png",
    };
    const standard = await createManhua3dTask({
      ...base,
      options: { geometryQuality: "standard" },
    });
    const detailed = await createManhua3dTask({
      ...base,
      options: { geometryQuality: "detailed" },
    });

    expect(standard.taskId).not.toBe(detailed.taskId);
    expect(submit).toHaveBeenCalledTimes(2);
  });

  it("缺少服务端通道配置时不落任务、不提交上游", async () => {
    const submit = vi.fn();
    setManhua3dTaskDependenciesForTests({ isConfigured: () => false, submit });

    await expect(
      createManhua3dTask({
        userId: 7,
        assetRef: "character:black-horse",
        sourceVersion: "sha256:no-key",
        sourceImageUrl: "https://assets.test/black-horse-front.png",
      })
    ).rejects.toThrow("manhua3d_service_unavailable");
    expect(submit).not.toHaveBeenCalled();
    expect(await fs.readdir(dir)).toEqual([]);
  });

  it("导入同账号 GCS 下的有效 GLB，不调用建模上游并可幂等恢复", async () => {
    const submit = vi.fn();
    const glb = validGlb(Buffer.from("existing-model"));
    const inspectUploadedGlb = vi.fn(async () => {
      await new Promise(resolve => setTimeout(resolve, 10));
      return inspectedGlb(glb);
    });
    const immutableGcsUri = `gs://test-bucket/manhua-3d/u7/imports/character-black-horse/${"a".repeat(64)}/model.glb`;
    const rewriteUploadedGlb = vi.fn().mockResolvedValue({ gcsUri: immutableGcsUri });
    setManhua3dTaskDependenciesForTests({
      submit,
      getBucketName: () => "test-bucket",
      inspectUploadedGlb,
      rewriteUploadedGlb,
      signGlb: uri => `https://signed.test/${encodeURIComponent(uri)}`,
    });
    const input = {
      userId: 7,
      assetRef: "character:black-horse",
      sourceVersion: "sha256:source-v1",
      sourceImageUrl: "https://assets.test/black-horse-front.png",
      glbGcsUri: "gs://test-bucket/uploads/u7/existing.glb",
    };

    const [first, second] = await Promise.all([
      importExistingManhua3dAsset(input),
      importExistingManhua3dAsset(input),
    ]);
    const restored = await importExistingManhua3dAsset(input);

    expect(first.status).toBe("succeeded");
    expect(first.taskId).toMatch(/^m3d_import_/);
    expect(first.glbGcsUri).toBe(immutableGcsUri);
    expect(first.glbUrl).toContain("https://signed.test/");
    expect(second.taskId).toBe(first.taskId);
    expect(restored.taskId).toBe(first.taskId);
    expect(submit).not.toHaveBeenCalled();
    expect(inspectUploadedGlb).toHaveBeenCalledTimes(1);
    expect(rewriteUploadedGlb).toHaveBeenCalledWith({
      sourceGcsUri: input.glbGcsUri,
      sourceGeneration: "42",
      destinationObjectName: `manhua-3d/u7/imports/character-black-horse/${"a".repeat(64)}/model.glb`,
    });
  });

  it("导入 GLB 拒绝跨账号对象与伪造文件头", async () => {
    const inspectUploadedGlb = vi
      .fn()
      .mockRejectedValue(new Error("invalid_glb_magic"));
    setManhua3dTaskDependenciesForTests({
      getBucketName: () => "test-bucket",
      inspectUploadedGlb,
      rewriteUploadedGlb: vi.fn(),
    });
    const base = {
      userId: 7,
      assetRef: "character:black-horse",
      sourceVersion: "sha256:source-v1",
      sourceImageUrl: "https://assets.test/black-horse-front.png",
    };

    await expect(
      importExistingManhua3dAsset({
        ...base,
        glbGcsUri: "gs://test-bucket/uploads/u8/stolen.glb",
      })
    ).rejects.toThrow("manhua3d_glb_forbidden");
    expect(inspectUploadedGlb).not.toHaveBeenCalled();

    await expect(
      importExistingManhua3dAsset({
        ...base,
        glbGcsUri: "gs://test-bucket/uploads/u7/fake.glb",
      })
    ).rejects.toThrow("invalid_glb_magic");
  });

  it("导入流式验真超过 250MB 时保留 glb_too_large 错误分类", async () => {
    const inspectUploadedGlb = vi
      .fn()
      .mockRejectedValue(new Error("gcs_download_too_large"));
    setManhua3dTaskDependenciesForTests({
      getBucketName: () => "test-bucket",
      inspectUploadedGlb,
      rewriteUploadedGlb: vi.fn(),
    });

    await expect(
      importExistingManhua3dAsset({
        userId: 7,
        assetRef: "character:black-horse",
        sourceVersion: "sha256:oversize",
        sourceImageUrl: "https://assets.test/black-horse-front.png",
        glbGcsUri: "gs://test-bucket/uploads/u7/oversize.glb",
      })
    ).rejects.toThrow("glb_too_large");
  });

  it("不同 GLB 最多同时验真两个，拥塞时关闭式拒绝且不触发建模", async () => {
    const submit = vi.fn();
    const resolvers: Array<() => void> = [];
    const glb = validGlb(Buffer.from("mesh"));
    const inspectUploadedGlb = vi.fn(
      () =>
        new Promise<ReturnType<typeof inspectedGlb>>(resolve => {
          resolvers.push(() => resolve(inspectedGlb(glb)));
        })
    );
    setManhua3dTaskDependenciesForTests({
      submit,
      getBucketName: () => "test-bucket",
      inspectUploadedGlb,
      rewriteUploadedGlb: vi.fn(async input => ({
        gcsUri: `gs://test-bucket/${input.destinationObjectName}`,
      })),
      signGlb: uri => `https://signed.test/${encodeURIComponent(uri)}`,
    });
    const base = {
      userId: 7,
      assetRef: "character:black-horse",
      sourceVersion: "sha256:source-v1",
      sourceImageUrl: "https://assets.test/black-horse-front.png",
    };
    const first = importExistingManhua3dAsset({
      ...base,
      glbGcsUri: "gs://test-bucket/uploads/u7/first.glb",
    });
    const second = importExistingManhua3dAsset({
      ...base,
      glbGcsUri: "gs://test-bucket/uploads/u7/second.glb",
    });

    await vi.waitFor(() => expect(inspectUploadedGlb).toHaveBeenCalledTimes(2));
    await expect(
      importExistingManhua3dAsset({
        ...base,
        glbGcsUri: "gs://test-bucket/uploads/u7/third.glb",
      })
    ).rejects.toThrow("manhua3d_glb_import_busy");
    expect(submit).not.toHaveBeenCalled();

    resolvers.splice(0).forEach(resolve => resolve());
    await expect(Promise.all([first, second])).resolves.toHaveLength(2);
  });

  it("POST 结果未知后转 reconcile_manual，后续查询也不会重复提交", async () => {
    const submit = vi
      .fn()
      .mockRejectedValue(new SubmitUnknownError("socket closed"));
    setManhua3dTaskDependenciesForTests({ isConfigured: () => true, submit });

    const created = await createManhua3dTask({
      userId: 7,
      assetRef: "character:black-horse",
      sourceVersion: "sha256:unknown-v1",
      sourceImageUrl: "https://assets.test/black-horse-front.png",
    });
    expect(created.status).toBe("reconcile_manual");
    expect(created.errorZh).toContain("停止自动重试");

    const queried = await getManhua3dTask(created.taskId, 7);
    expect(queried?.status).toBe("reconcile_manual");
    expect(submit).toHaveBeenCalledTimes(1);
    await expect(retryManhua3dTask(created.taskId, 7)).rejects.toThrow(
      "manhua3d_retry_reconcile_forbidden"
    );
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("明确失败可生成新的幂等重试任务，同一失败任务不会重复提交", async () => {
    const submit = vi
      .fn()
      .mockRejectedValueOnce(new SubmitRejectedError("bad image"))
      .mockResolvedValueOnce({ predictionId: "pred-retry" });
    setManhua3dTaskDependenciesForTests({
      isConfigured: () => true,
      submit,
      poll: vi
        .fn()
        .mockResolvedValue({ state: "running", status: "processing" }),
    });
    const failed = await createManhua3dTask({
      userId: 7,
      assetRef: "character:black-horse",
      sourceVersion: "sha256:retry-v1",
      sourceImageUrl: "https://assets.test/black-horse-front.png",
    });
    expect(failed.status).toBe("failed");
    expect(await retryManhua3dTask(failed.taskId, 8)).toBeNull();
    expect(submit).toHaveBeenCalledTimes(1);

    const retried = await retryManhua3dTask(failed.taskId, 7);
    const duplicate = await retryManhua3dTask(failed.taskId, 7);
    expect(retried?.taskId).not.toBe(failed.taskId);
    expect(retried?.status).toBe("running");
    expect(duplicate?.taskId).toBe(retried?.taskId);
    expect(submit).toHaveBeenCalledTimes(2);
  });

  it("完成后验证 glTF 头、上传 GCS，并持久返回重新签发的下载地址", async () => {
    const glb = validGlb(Buffer.from("mesh-test"));
    const uploadGlb = vi.fn().mockResolvedValue({
      bucket: "test-bucket",
      objectName: "manhua-3d/u7/model.glb",
      gcsUri: "gs://test-bucket/manhua-3d/u7/model.glb",
    });
    setManhua3dTaskDependenciesForTests({
      isConfigured: () => true,
      submit: vi.fn().mockResolvedValue({ predictionId: "pred-success" }),
      poll: vi.fn().mockResolvedValue({
        state: "completed",
        sourceGlbUrl: "https://result.test/model.glb",
      }),
      downloadGlb: vi.fn().mockResolvedValue(glb),
      uploadGlb,
      signGlb: vi.fn().mockReturnValue("https://storage.test/signed-model.glb"),
      now: () => new Date("2026-09-04T00:00:00.000Z"),
    });

    const task = await createManhua3dTask({
      userId: 7,
      assetRef: "character:black-horse",
      sourceVersion: "sha256:success-v1",
      sourceImageUrl: "https://assets.test/black-horse-front.png",
      options: { texture: true, pbr: true },
    });
    expect(task).toMatchObject({
      status: "succeeded",
      predictionId: "pred-success",
      glbGcsUri: "gs://test-bucket/manhua-3d/u7/model.glb",
      glbUrl: "https://storage.test/signed-model.glb",
      glbBytes: glb.byteLength,
    });
    expect(task.glbSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(uploadGlb).toHaveBeenCalledWith(
      expect.objectContaining({
        contentType: "model/gltf-binary",
        buffer: glb,
      })
    );

    const disk = JSON.parse(
      await fs.readFile(path.join(dir, `${task.taskId}.json`), "utf8")
    );
    expect(disk.glbGcsUri).toBe(task.glbGcsUri);
    expect(disk.glbUrl).toBe(task.glbUrl);
  });

  it("过期地址续签失败时清除旧 URL，但保留成功任务与 GCS 身份", async () => {
    const glb = validGlb(Buffer.from("mesh-sign-refresh"));
    let now = new Date("2026-09-04T00:00:00.000Z");
    const signGlb = vi
      .fn()
      .mockReturnValueOnce("https://storage.test/first-signed.glb")
      .mockImplementationOnce(() => {
        throw new Error("signer unavailable");
      });
    setManhua3dTaskDependenciesForTests({
      isConfigured: () => true,
      submit: vi.fn().mockResolvedValue({ predictionId: "pred-sign-refresh" }),
      poll: vi.fn().mockResolvedValue({
        state: "completed",
        sourceGlbUrl: "https://result.test/model.glb",
      }),
      downloadGlb: vi.fn().mockResolvedValue(glb),
      uploadGlb: vi.fn().mockResolvedValue({
        bucket: "test-bucket",
        objectName: "manhua-3d/u7/sign-refresh/model.glb",
        gcsUri: "gs://test-bucket/manhua-3d/u7/sign-refresh/model.glb",
      }),
      signGlb,
      now: () => now,
    });
    const created = await createManhua3dTask({
      userId: 7,
      assetRef: "character:black-horse",
      sourceVersion: "sha256:sign-refresh-v1",
      sourceImageUrl: "https://assets.test/black-horse-front.png",
    });
    expect(created.glbUrl).toBe("https://storage.test/first-signed.glb");

    now = new Date("2026-09-12T00:00:00.000Z");
    const refreshed = await getManhua3dTask(created.taskId, 7);
    expect(refreshed).toMatchObject({
      taskId: created.taskId,
      status: "succeeded",
      glbGcsUri: "gs://test-bucket/manhua-3d/u7/sign-refresh/model.glb",
    });
    expect(refreshed?.glbUrl).toBeUndefined();
    expect(refreshed?.glbUrlExpiresAt).toBeUndefined();

    const disk = JSON.parse(
      await fs.readFile(path.join(dir, `${created.taskId}.json`), "utf8")
    );
    expect(disk.status).toBe("succeeded");
    expect(disk.taskId).toBe(created.taskId);
    expect(disk.glbGcsUri).toBe(refreshed?.glbGcsUri);
    expect(disk.glbUrl).toBeUndefined();
    expect(disk.glbUrlExpiresAt).toBeUndefined();
    expect(disk.lastTransientError).toBe("sign_failed:signer unavailable");
  });

  it("拒绝伪装成 GLB 的上游文件，不上传坏产物", async () => {
    const uploadGlb = vi.fn();
    setManhua3dTaskDependenciesForTests({
      isConfigured: () => true,
      submit: vi.fn().mockResolvedValue({ predictionId: "pred-invalid" }),
      poll: vi.fn().mockResolvedValue({
        state: "completed",
        sourceGlbUrl: "https://result.test/not-a-model.bin",
      }),
      downloadGlb: vi.fn().mockResolvedValue(Buffer.from("not-a-glb")),
      uploadGlb,
    });

    const task = await createManhua3dTask({
      userId: 7,
      assetRef: "character:black-horse",
      sourceVersion: "sha256:invalid-v1",
      sourceImageUrl: "https://assets.test/black-horse-front.png",
    });
    expect(task.status).toBe("failed");
    expect(task.errorZh).toBe("生成结果不是有效的 GLB 模型");
    expect(uploadGlb).not.toHaveBeenCalled();
    expect(() => assertGlbBuffer(Buffer.from("not-a-glb"))).toThrow(
      "invalid_glb_magic"
    );
  });
});


describe("0917 回执镜像到 GCS（rig 进程组无 /data 卷）", () => {
  let dir = "";
  const mirror = new Map<string, Buffer>();
  const record = (taskId: string) => ({
    taskId, userId: 7, assetRef: "cust_a", status: "succeeded", createdAt: "2026-09-17T00:00:00.000Z", updatedAt: "2026-09-17T00:00:00.000Z",
    glbGcsUri: "gs://test-bucket/manhua-3d/u7/a.glb", glbSha256: "a".repeat(64), glbBytes: 1234,
  });
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "manhua3d-mirror-test-"));
    vi.stubEnv("MANHUA_3D_TASK_DIR", dir);
    mirror.clear();
    setManhua3dTaskDependenciesForTests({
      getBucketName: () => "test-bucket",
      mirrorRecord: async (objectName: string, buffer: Buffer) => { mirror.set(objectName, Buffer.from(buffer)); },
      mirrorRecordIfAbsent: async (objectName: string, buffer: Buffer) => {
        if (mirror.has(objectName)) return false;
        mirror.set(objectName, Buffer.from(buffer));
        return true;
      },
      readMirroredRecord: async (objectName: string) => mirror.get(objectName) ?? null,
    });
  });
  afterEach(async () => {
    resetManhua3dTaskDependenciesForTests();
    vi.unstubAllEnvs();
    await fs.rm(dir, { recursive: true, force: true });
  });

  it("本地没有回执时从 GCS 镜像读到，并落一份本地缓存", async () => {
    mirror.set("manhua-3d/task-records/m3d_x1.json", Buffer.from(JSON.stringify(record("m3d_x1"))));
    const source = await getCompletedManhua3dSource("m3d_x1", 7, "cust_a");
    expect(source).toMatchObject({ taskId: "m3d_x1", sha256: "a".repeat(64), bytes: 1234 });
    expect(JSON.parse(await fs.readFile(path.join(dir, "m3d_x1.json"), "utf8")).taskId).toBe("m3d_x1");
  });
  it("代理镜像跨进程恢复且仅白模选择代理，默认仍取人物主模型", async () => {
    const proxy = {gcsUri: "gs://test-bucket/uploads/u7/auto-rig/r1/model-proxy.glb", sha256: "b".repeat(64), bytes: 321, vertices: 44394};
    mirror.set("manhua-3d/task-records/m3d_proxy.json", Buffer.from(JSON.stringify({...record("m3d_proxy"), previsProxy: proxy})));
    expect(await getCompletedManhua3dSource("m3d_proxy", 7, "cust_a", {prefer: "previs"})).toMatchObject(proxy);
    expect(await getCompletedManhua3dSource("m3d_proxy", 7, "cust_a")).toMatchObject({gcsUri: record("m3d_proxy").glbGcsUri});
    expect(JSON.parse(await fs.readFile(path.join(dir, "m3d_proxy.json"), "utf8")).previsProxy).toEqual(proxy);
  });
  it("代理越权或缺计数不静默回退中模", async () => {
    for (const [id, proxy] of Object.entries({
      foreign: {gcsUri:"gs://test-bucket/uploads/u8/proxy.glb", sha256:"b".repeat(64), bytes:321, vertices:44394},
      broken: {gcsUri:"gs://test-bucket/uploads/u7/proxy.glb", sha256:"b".repeat(64), bytes:321},
    })) {
      mirror.set(`manhua-3d/task-records/m3d_${id}.json`, Buffer.from(JSON.stringify({...record(`m3d_${id}`), previsProxy: proxy})));
      await expect(getCompletedManhua3dSource(`m3d_${id}`,7,"cust_a",{prefer:"previs"})).rejects.toThrow("白模代理回执损坏或来源不符");
    }
  });
  it("镜像里是未完成的回执：读得到但不落本地缓存（rig 机不推进任务，缓存会永远停在旧状态）", async () => {
    mirror.set("manhua-3d/task-records/m3d_run.json", Buffer.from(JSON.stringify({ ...record("m3d_run"), status: "running" })));
    await expect(getCompletedManhua3dSource("m3d_run", 7, "cust_a")).rejects.toThrow("本人已完成角色模型或完整来源回执不存在");
    await expect(fs.access(path.join(dir, "m3d_run.json"))).rejects.toMatchObject({ code: "ENOENT" });
  });
  it("导入 GLB 的回执（wx 独占创建、一出生就 succeeded）也要进镜像，否则 rig 机永远读不到采用后的模型", async () => {
    setManhua3dTaskDependenciesForTests({
      getBucketName: () => "test-bucket",
      mirrorRecord: async (objectName: string, buffer: Buffer) => { mirror.set(objectName, Buffer.from(buffer)); },
      inspectUploadedGlb: async () => inspectedGlb(validGlb(Buffer.from("adopted-model"))),
      rewriteUploadedGlb: async () => ({ gcsUri: "gs://test-bucket/manhua-3d/u7/imported.glb" }),
      signGlb: ((uri: string) => `https://signed.test/${encodeURIComponent(uri)}`) as never,
    });
    const view = await importExistingManhua3dAsset({
      userId: 7, assetRef: "cust_a", sourceVersion: "v1", sourceImageUrl: "https://example.com/a.png",
      glbGcsUri: "gs://test-bucket/uploads/u7/auto-rig/r1/model.glb",
    });
    const mirrored = mirror.get(`manhua-3d/task-records/${view.taskId}.json`);
    expect(mirrored, "创建即镜像").toBeTruthy();
    expect(JSON.parse(mirrored!.toString()).status).toBe("succeeded");
  });
  it("带骨全模导入并恢复后主模型与低模代理保持独立，正常预演仍取低模", async () => {
    const fullUri = "gs://test-bucket/uploads/u7/auto-rig/r-full/model-full.glb";
    const immutableUri = "gs://test-bucket/manhua-3d/u7/imported-full.glb";
    const proxy = { gcsUri: "gs://test-bucket/uploads/u7/auto-rig/r-full/model-proxy.glb",
      sha256: "b".repeat(64), bytes: 321, vertices: 40_497 };
    const submit = vi.fn(() => { throw Error("禁止模型生成"); });
    const rewriteUploadedGlb = vi.fn(async () => ({ gcsUri: immutableUri }));
    setManhua3dTaskDependenciesForTests({
      submit, getBucketName: () => "test-bucket",
      mirrorRecord: async (name, buffer) => { mirror.set(name, Buffer.from(buffer)); },
      readMirroredRecord: async name => mirror.get(name) ?? null,
      inspectUploadedGlb: async uri => ({
        ...inspectedGlb(validGlb(Buffer.from("existing-full-model"))),
        ...(uri === proxy.gcsUri ? { sha256: proxy.sha256, byteLength: proxy.bytes } : {}),
      }),
      rewriteUploadedGlb,
      signGlb: uri => `https://signed.test/${encodeURIComponent(uri)}`,
    });
    const view = await importExistingManhua3dAsset({
      userId: 7, assetRef: "cust_a", sourceVersion: "v1", sourceImageUrl: "https://example.com/a.png",
      glbGcsUri: fullUri, previsProxy: proxy,
    });
    expect(rewriteUploadedGlb).toHaveBeenCalledWith(expect.objectContaining({ sourceGcsUri: fullUri }));
    const mirrored = JSON.parse(mirror.get(`manhua-3d/task-records/${view.taskId}.json`)!.toString());
    expect(mirrored).toMatchObject({ glbGcsUri: immutableUri, previsProxy: proxy });
    await fs.unlink(path.join(dir, `${view.taskId}.json`));
    const restored = await getManhua3dTask(view.taskId, 7);
    expect(restored?.glbGcsUri).toBe(immutableUri);
    expect(await getCompletedManhua3dSource(view.taskId, 7, "cust_a")).toMatchObject({ gcsUri: immutableUri });
    expect(await getCompletedManhua3dSource(view.taskId, 7, "cust_a", { prefer: "previs" })).toMatchObject(proxy);
    expect(submit).not.toHaveBeenCalled();
  });
  it("本地与镜像都没有 → 仍报「回执不存在」，不伪造", async () => {
    await expect(getCompletedManhua3dSource("m3d_none", 7, "cust_a")).rejects.toThrow("本人已完成角色模型或完整来源回执不存在");
  });
  it("启动补镜像：只补缺的，已有的跳过", async () => {
    await fs.writeFile(path.join(dir, "m3d_old1.json"), JSON.stringify(record("m3d_old1")));
    await fs.writeFile(path.join(dir, "m3d_old2.json"), JSON.stringify(record("m3d_old2")));
    mirror.set("manhua-3d/task-records/m3d_old2.json", Buffer.from("{}"));
    const { mirrorManhua3dRecordsOnStartup } = await import("./manhua3dTask");
    expect(await mirrorManhua3dRecordsOnStartup()).toEqual({ mirrored: 1, skipped: 1 });
    expect(mirror.has("manhua-3d/task-records/m3d_old1.json")).toBe(true);
    expect(mirror.get("manhua-3d/task-records/m3d_old2.json")?.toString()).toBe("{}");
  });
});

describe("2026-12-21 Tripo H3.1 → H3.5 升级", () => {
  let dir = "";
  const evidence = new Map<string, Buffer>();
  const saveEvidence = vi.fn(async (objectName: string, buffer: Buffer) => {
    if (!evidence.has(objectName)) evidence.set(objectName, Buffer.from(buffer));
  });
  /** H3.1 时期 normalizeOptions({}) 的逐字形状（键序即旧摘要输入） */
  const LEGACY_H31_DEFAULT_OPTIONS = {
    texture: true,
    pbr: true,
    textureQuality: "standard",
    geometryQuality: "standard",
    textureAlignment: "original_image",
    orientation: "align_image",
    autoSize: false,
    quad: false,
  };
  const legacyTaskId = (userId: number, assetRef: string, sourceVersion: string, extra: unknown[] = []) =>
    `m3d_${createHash("sha256").update(JSON.stringify([userId, assetRef, sourceVersion, LEGACY_H31_DEFAULT_OPTIONS, ...extra])).digest("hex").slice(0, 24)}`;

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "manhua3d-h35-test-"));
    vi.stubEnv("MANHUA_3D_TASK_DIR", dir);
    vi.stubEnv("WAVESPEED_API_KEY", "test-key");
    evidence.clear();
    saveEvidence.mockClear();
  });
  afterEach(async () => {
    resetManhua3dTaskDependenciesForTests();
    vi.unstubAllEnvs();
    await fs.rm(dir, { recursive: true, force: true });
  });

  it("B2：旧默认请求的幂等摘要与升级前逐字节相同；只有偏离默认的新字段才改变 taskId", async () => {
    const submit = vi.fn().mockResolvedValue({ predictionId: "pred-h35" });
    setManhua3dTaskDependenciesForTests({
      isConfigured: () => true,
      submit,
      saveEvidence,
      poll: vi.fn().mockResolvedValue({ state: "running", status: "processing" }),
    });
    const base = { userId: 7, assetRef: "character:a", sourceVersion: "gs://b/a.png" };
    const expected = legacyTaskId(7, "character:a", "gs://b/a.png");
    // 2026-12-21 默认翻转后：“旧默认请求”= 显式 delight:false + autoSize:false，摘要与升级前逐字节相同
    const OLD_DEFAULT = { delight: false, autoSize: false } as const;
    expect(
      `m3d_${manhua3dIdempotencyDigestForTests({ ...base, options: normalizeOptions(OLD_DEFAULT) }).slice(0, 24)}`
    ).toBe(expected);
    // 不带选项 = 新默认（去光影 + 真实尺寸）→ 不同模型，不同 taskId
    expect(
      `m3d_${manhua3dIdempotencyDigestForTests({ ...base, options: normalizeOptions({}) }).slice(0, 24)}`
    ).not.toBe(expected);
    // 旧调用方带 quad / 显式默认值，摘要不变
    expect(
      `m3d_${manhua3dIdempotencyDigestForTests({ ...base, options: normalizeOptions({ quad: true, faceLimit: 250_000, exportUv: true, delight: false, autoSize: false }) }).slice(0, 24)}`
    ).toBe(expected);
    // 多视角摘要同样稳定
    expect(
      `m3d_${manhua3dIdempotencyDigestForTests({ ...base, options: normalizeOptions(OLD_DEFAULT), multiviewVersion: "views:v1" }).slice(0, 24)}`
    ).toBe(legacyTaskId(7, "character:a", "gs://b/a.png", ["multiview", "views:v1"]));

    const created = await createManhua3dTask({ ...base, sourceImageUrl: "https://assets.test/a.png", options: OLD_DEFAULT });
    expect(created.taskId).toBe(expected);
    // 只有旧默认任务时，数字人查回退查到它
    expect((await findExistingManhua3dImageTask(base))?.taskId).toBe(expected);

    const higher = await createManhua3dTask({ ...base, sourceImageUrl: "https://assets.test/a.png", options: { ...OLD_DEFAULT, faceLimit: 600_000 } });
    const delit = await createManhua3dTask({ ...base, sourceImageUrl: "https://assets.test/a.png", options: { ...OLD_DEFAULT, delight: true } });
    const fresh = await createManhua3dTask({ ...base, sourceImageUrl: "https://assets.test/a.png" });
    expect(new Set([expected, higher.taskId, delit.taskId, fresh.taskId]).size).toBe(4);
    expect(submit).toHaveBeenCalledTimes(4);
    // 新默认出站：去光影 + 真实尺寸开
    expect(submit.mock.calls[3]?.[0]).toMatchObject({ delight: true, autoSize: true, texture: true });
    expect(submit.mock.calls[0]?.[0]).toMatchObject({ delight: false, autoSize: false });
    // 两个都在、都未成功：优先当前默认
    expect((await findExistingManhua3dImageTask(base))?.taskId).toBe(fresh.taskId);
  });

  it("B2：升级前落盘的 H3.1 成功回执（无 engine、quad=true）仍被数字人查回，旧默认请求不重新建模", async () => {
    const submit = vi.fn();
    setManhua3dTaskDependenciesForTests({ isConfigured: () => true, submit, saveEvidence, signGlb: vi.fn().mockReturnValue("https://signed.test/old.glb") as never });
    const taskId = legacyTaskId(7, "character:old", "gs://b/old.png");
    await fs.writeFile(path.join(dir, `${taskId}.json`), JSON.stringify({
      taskId, userId: 7, assetRef: "character:old", sourceVersion: "gs://b/old.png", sourceImageUrl: "https://assets.test/old.png",
      status: "succeeded", options: { ...LEGACY_H31_DEFAULT_OPTIONS, quad: true }, predictionId: "pred-old",
      glbGcsUri: "gs://test-bucket/manhua-3d/u7/character-old/abc/model.glb", glbBytes: 100, glbSha256: "b".repeat(64),
      createdAt: "2026-11-01T00:00:00.000Z", updatedAt: "2026-11-01T00:00:00.000Z",
    }));
    const found = await findExistingManhua3dImageTask({ userId: 7, assetRef: "character:old", sourceVersion: "gs://b/old.png" });
    expect(found).toMatchObject({ taskId, status: "succeeded", glbGcsUri: "gs://test-bucket/manhua-3d/u7/character-old/abc/model.glb" });
    const again = await createManhua3dTask({ userId: 7, assetRef: "character:old", sourceVersion: "gs://b/old.png", sourceImageUrl: "https://assets.test/old.png", options: { delight: false, autoSize: false } });
    expect(again.taskId).toBe(taskId);
    expect(submit).not.toHaveBeenCalled();
  });

  it("已在 H3.1 提交的运行中旧回执：只按 predictionId 续查，不重新提交；完成后 GLB 写到按任务+内容唯一的新对象", async () => {
    const glb = validGlb(Buffer.from("old-inflight-mesh"));
    const submit = vi.fn();
    const poll = vi.fn().mockResolvedValue({ state: "completed", sourceGlbUrl: "https://result.test/m.glb", upstreamStatus: "completed", raw: { httpStatus: 200, body: '{"data":{"status":"completed"}}' } });
    const uploadGlb = vi.fn(async ({ objectName }: { objectName: string }) => ({ gcsUri: `gs://test-bucket/${objectName}` }));
    setManhua3dTaskDependenciesForTests({
      isConfigured: () => true, submit, poll, saveEvidence, uploadGlb,
      downloadGlb: vi.fn().mockResolvedValue(glb),
      signGlb: vi.fn().mockReturnValue("https://signed.test/new.glb") as never,
    });
    const now = new Date().toISOString();
    await fs.writeFile(path.join(dir, "m3d_oldinflight.json"), JSON.stringify({
      taskId: "m3d_oldinflight", userId: 7, assetRef: "character:old", sourceVersion: "gs://b/old.png", sourceImageUrl: "https://assets.test/old.png",
      status: "running", options: { ...LEGACY_H31_DEFAULT_OPTIONS, quad: true }, predictionId: "pred-h31-inflight",
      createdAt: now, updatedAt: now, startedAt: now,
    }));
    const done = await advanceManhua3dTask("m3d_oldinflight");
    expect(submit).not.toHaveBeenCalled();
    expect(poll).toHaveBeenCalledWith("pred-h31-inflight");
    expect(done?.status).toBe("succeeded");
    expect(done?.engine).toBeUndefined(); // 旧回执不冒充 H3.5
    const sha = createHash("sha256").update(glb).digest("hex");
    expect(done?.glbGcsUri).toMatch(new RegExp(`/m3d_oldinflight/${sha}/model\\.glb$`));
    expect(evidence.has("manhua-3d/evidence/u7/m3d_oldinflight/poll-completed.raw.json")).toBe(true);
  });

  it("B1：同一定妆图重建（新任务）不覆盖旧任务的 GLB 对象", async () => {
    const uploadGlb = vi.fn(async ({ objectName }: { objectName: string }) => ({ gcsUri: `gs://test-bucket/${objectName}` }));
    const glbs = [validGlb(Buffer.from("mesh-one")), validGlb(Buffer.from("mesh-two"))];
    let n = 0;
    setManhua3dTaskDependenciesForTests({
      isConfigured: () => true,
      submit: vi.fn().mockImplementation(async () => ({ predictionId: `pred-${n}` })),
      submitMultiview: vi.fn().mockImplementation(async () => ({ predictionId: `pred-mv-${n}` })),
      poll: vi.fn().mockResolvedValue({ state: "completed", sourceGlbUrl: "https://result.test/m.glb" }),
      downloadGlb: vi.fn().mockImplementation(async () => glbs[n++]),
      uploadGlb, saveEvidence,
      signGlb: vi.fn().mockReturnValue("https://signed.test/x.glb") as never,
    });
    const base = { userId: 7, assetRef: "character:same", sourceVersion: "gs://b/same.png", sourceImageUrl: "https://assets.test/same.png" };
    const single = await createManhua3dTask(base);
    const mv = await createManhua3dTask({ ...base, multiviewImageUrls: ["https://assets.test/f.png", "https://assets.test/l.png"], multiviewVersion: "views:v1" });
    expect(single.status).toBe("succeeded");
    expect(mv.status).toBe("succeeded");
    expect(single.glbGcsUri).not.toBe(mv.glbGcsUri);
    expect(single.glbGcsUri).toContain(`/${single.taskId}/`);
    expect(mv.glbGcsUri).toContain(`/${mv.taskId}/`);
    expect(single.glbGcsUri).toContain(`/${single.glbSha256}/`);
  });

  it("排队中的 H3.1 旧回执（quad=true、无 predictionId）升级后按 H3.5 提交：不带 quad、带默认面数，并记 engine/成本", async () => {
    const submit = vi.fn().mockResolvedValue({ predictionId: "pred-new", engine: "h3.5", requestBody: { face_limit: 250000 }, raw: { httpStatus: 200, body: '{"data":{"id":"pred-new"}}' } });
    setManhua3dTaskDependenciesForTests({
      isConfigured: () => true, submit, saveEvidence,
      poll: vi.fn().mockResolvedValue({ state: "running", status: "processing", upstreamStatus: "processing", raw: { httpStatus: 200, body: '{"data":{"status":"processing"}}' } }),
    });
    const now = new Date().toISOString();
    await fs.writeFile(path.join(dir, "m3d_oldqueued.json"), JSON.stringify({
      taskId: "m3d_oldqueued", userId: 7, assetRef: "character:q", sourceVersion: "sha256:q", sourceImageUrl: "https://assets.test/q.png",
      status: "queued", options: { ...LEGACY_H31_DEFAULT_OPTIONS, quad: true, textureQuality: "detailed", geometryQuality: "detailed" },
      createdAt: now, updatedAt: now,
    }));
    const advanced = await advanceManhua3dTask("m3d_oldqueued");
    const sent = submit.mock.calls[0]?.[0];
    expect(sent).toMatchObject({ image: "https://assets.test/q.png", faceLimit: 250_000, textureQuality: "detailed", geometryQuality: "detailed", quad: false });
    // H3.1 回执缺 delight：按当时的 false 出站，不套 2026-12-21 新默认（与它的幂等摘要一致）
    expect(sent).toMatchObject({ delight: false, autoSize: false });
    expect(advanced).toMatchObject({ status: "running", predictionId: "pred-new", engine: "h3.5", upstreamCostUsdEstimate: 0.78 });
  });

  it("B3：提交与轮询的 raw / parsed 证据永久留存；同一状态重复轮询不重复写", async () => {
    const poll = vi.fn()
      .mockResolvedValueOnce({ state: "running", status: "processing", upstreamStatus: "processing", raw: { httpStatus: 200, body: '{"data":{"status":"processing","n":1}}' } })
      .mockResolvedValueOnce({ state: "running", status: "processing", upstreamStatus: "processing", raw: { httpStatus: 200, body: '{"data":{"status":"processing","n":2}}' } })
      .mockResolvedValueOnce({ state: "failed", error: "upstream boom", upstreamStatus: "failed", raw: { httpStatus: 200, body: '{"data":{"status":"failed","error":"upstream boom"}}' } });
    setManhua3dTaskDependenciesForTests({
      isConfigured: () => true,
      submit: vi.fn().mockResolvedValue({ predictionId: "pred-ev", engine: "h3.5", requestBody: { image: "https://assets.test/e.png", face_limit: 250000 }, raw: { httpStatus: 200, body: '{"data":{"id":"pred-ev","status":"created"}}' } }),
      poll, saveEvidence,
    });
    const created = await createManhua3dTask({ userId: 7, assetRef: "character:e", sourceVersion: "sha256:e", sourceImageUrl: "https://assets.test/e.png" });
    await advanceManhua3dTask(created.taskId);
    const final = await advanceManhua3dTask(created.taskId);
    expect(final?.status).toBe("failed");
    const prefix = `manhua-3d/evidence/u7/${created.taskId}/`;
    expect(evidence.get(`${prefix}submit.raw.json`)?.toString()).toBe('{"data":{"id":"pred-ev","status":"created"}}');
    const submitParsed = JSON.parse(evidence.get(`${prefix}submit.parsed.json`)!.toString());
    expect(submitParsed).toMatchObject({ outcome: "created", predictionId: "pred-ev", engine: "h3.5", requestBody: { face_limit: 250000 }, upstreamCostUsdEstimate: 0.48 });
    // processing 只在首次出现时写一次（第二次轮询不写）
    expect(evidence.get(`${prefix}poll-processing.raw.json`)?.toString()).toContain('"n":1');
    expect(saveEvidence.mock.calls.filter(([name]) => String(name).includes("poll-processing")).length).toBe(2);
    expect(evidence.get(`${prefix}poll-failed.raw.json`)?.toString()).toContain("upstream boom");
    expect(JSON.parse(evidence.get(`${prefix}poll-failed.parsed.json`)!.toString()).snapshot).toMatchObject({ state: "failed", error: "upstream boom" });
  });

  it("B3：提交被拒也留存上游逐字响应；重试时旧 H3.1 选项转成 H3.5 形状", async () => {
    const rejected = Object.assign(new SubmitRejectedError("bad image"), { raw: { httpStatus: 400, body: '{"message":"bad image"}' }, requestBody: { face_limit: 250000 } });
    const submit = vi.fn().mockRejectedValueOnce(rejected).mockResolvedValueOnce({ predictionId: "pred-retry" });
    setManhua3dTaskDependenciesForTests({ isConfigured: () => true, submit, saveEvidence, poll: vi.fn().mockResolvedValue({ state: "running", status: "processing" }) });
    const failed = await createManhua3dTask({ userId: 7, assetRef: "character:r", sourceVersion: "sha256:r", sourceImageUrl: "https://assets.test/r.png", options: { quad: true } as never });
    expect(failed.status).toBe("failed");
    expect(evidence.get(`manhua-3d/evidence/u7/${failed.taskId}/submit.raw.json`)?.toString()).toBe('{"message":"bad image"}');
    expect(JSON.parse(evidence.get(`manhua-3d/evidence/u7/${failed.taskId}/submit.parsed.json`)!.toString())).toMatchObject({ outcome: "rejected" });
    const retried = await retryManhua3dTask(failed.taskId, 7);
    expect(retried?.status).toBe("running");
    const disk = JSON.parse(await fs.readFile(path.join(dir, `${retried!.taskId}.json`), "utf8"));
    expect(disk.options).toMatchObject({ quad: false, faceLimit: 250_000, exportUv: true });
    expect(disk.engine).toBe("h3.5");
  });
});

describe("2026-12-21 模型实际尺寸 glbHeightM", () => {
  let dir = "";
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "manhua3d-height-test-"));
    vi.stubEnv("MANHUA_3D_TASK_DIR", dir);
    vi.stubEnv("WAVESPEED_API_KEY", "test-key");
  });
  afterEach(async () => {
    resetManhua3dTaskDependenciesForTests();
    vi.unstubAllEnvs();
    await fs.rm(dir, { recursive: true, force: true });
  });
  const quantizedHuman = {
    extensionsUsed: ["KHR_mesh_quantization"],
    extensionsRequired: ["KHR_mesh_quantization"],
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, scale: [0.86, 0.86, 0.86], translation: [0, 0.86, 0] }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    accessors: [{ componentType: 5122, normalized: true, count: 3, type: "VEC3", min: [-20000, -32767, -9000], max: [20000, 32767, 9000] }],
  };
  const run = async (options: Record<string, unknown> | undefined) => {
    const glb = validGlb(Buffer.from("mesh"), quantizedHuman);
    setManhua3dTaskDependenciesForTests({
      isConfigured: () => true,
      submit: vi.fn().mockResolvedValue({ predictionId: "pred-h" }),
      poll: vi.fn().mockResolvedValue({ state: "completed", sourceGlbUrl: "https://result.test/m.glb" }),
      downloadGlb: vi.fn().mockResolvedValue(glb),
      uploadGlb: vi.fn(async ({ objectName }: { objectName: string }) => ({ gcsUri: `gs://test-bucket/${objectName}` })),
      signGlb: vi.fn().mockReturnValue("https://signed.test/m.glb") as never,
      saveEvidence: vi.fn(async () => undefined),
    });
    const created = await createManhua3dTask({ userId: 7, assetRef: "character:h", sourceVersion: "gs://b/h.png", sourceImageUrl: "https://assets.test/h.png", ...(options ? { options } : {}) });
    return (await getManhua3dTask(created.taskId, 7))!;
  };
  it("默认（真实尺寸开）：落盘时按量化包围盒量出身高（米）记在回执与视图", async () => {
    const view = await run(undefined);
    expect(view.status).toBe("succeeded");
    expect(view.glbHeightM).toBeCloseTo(1.72, 3);
  });
  it("显式关真实尺寸（归一化单位）：不记身高，下游退回 1.7 米", async () => {
    const view = await run({ autoSize: false });
    expect(view.status).toBe("succeeded");
    expect(view.glbHeightM).toBeUndefined();
  });
});
