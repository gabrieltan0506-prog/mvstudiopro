import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "../_core/context.js";

const mocks = vi.hoisted(() => ({
  createManhua3dTask: vi.fn(),
  getManhua3dTask: vi.fn(),
  importExistingManhua3dAsset: vi.fn(),
  retryManhua3dTask: vi.fn(),
  readExistingManhua3dTask: vi.fn(),
  expectedManhua3dTaskId: vi.fn(),
  readManhua3dRetryBillingPlan: vi.fn(),
}));
const credits = vi.hoisted(() => ({
  deductCreditsAmount: vi.fn(),
  refundChargeByKey: vi.fn(),
}));

vi.mock("../services/manhua3dTask.js", () => mocks);
vi.mock("../credits.js", () => credits);

import { manhua3dRouter } from "./manhua3d.js";
import { resetUsageLimitsForTest } from "../_core/usageLimits.js";
import { resetManhua3dBillingCacheForTests } from "../services/manhua3dBilling.js";
import {
  MANHUA_3D_DETAILED_BUILD_CREDITS,
  MANHUA_3D_STANDARD_BUILD_CREDITS,
} from "../../shared/manhua3dPricing.js";

function ctx(role: "user" | "admin" | "supervisor", id = 7): TrpcContext {
  return {
    user: { id, role, openId: `test-${role}-${id}` },
  } as unknown as TrpcContext;
}

const taskView = {
  taskId: "m3d_0123456789abcdef01234567",
  assetRef: "character:black-horse",
  sourceVersion: "sha256:test-v1",
  sourceImageUrl: "https://assets.test/black-horse-front.png",
  status: "running" as const,
  predictionId: "pred-test",
  createdAt: "2026-09-04T00:00:00.000Z",
  updatedAt: "2026-09-04T00:00:01.000Z",
};

describe("manhua3dRouter", () => {
  beforeEach(() => {
    mocks.createManhua3dTask.mockReset().mockResolvedValue(taskView);
    mocks.getManhua3dTask.mockReset().mockResolvedValue(taskView);
    mocks.importExistingManhua3dAsset.mockReset().mockResolvedValue({
      ...taskView,
      status: "succeeded",
      glbGcsUri: "gs://test-bucket/uploads/u7/existing.glb",
      glbUrl: "https://signed.test/existing.glb",
    });
    mocks.retryManhua3dTask.mockReset().mockResolvedValue(taskView);
    mocks.readExistingManhua3dTask.mockReset().mockResolvedValue(null);
    mocks.expectedManhua3dTaskId.mockReset().mockReturnValue(taskView.taskId);
    mocks.readManhua3dRetryBillingPlan.mockReset().mockResolvedValue({
      nextTaskId: "m3d_retry0123456789abcdef0123",
      status: "failed",
      detailedGeometry: false,
    });
    credits.deductCreditsAmount.mockReset().mockResolvedValue({ success: true, cost: 18, remainingBalance: 100, source: "personal" });
    credits.refundChargeByKey.mockReset().mockResolvedValue({ refunded: 18 });
    resetUsageLimitsForTest();
    resetManhua3dBillingCacheForTests();
  });

  it("H3.5 参数：接受 extreme/fast 贴图档、旧前端带的 quad、新可选字段；face_limit 越界被 zod 拒", async () => {
    const admin = manhua3dRouter.createCaller(ctx("admin"));
    const base = {
      assetRef: "character:black-horse",
      sourceVersion: "sha256:test-v1",
      sourceImageUrl: "https://assets.test/black-horse-front.png",
    };
    for (const textureQuality of ["standard", "detailed", "extreme", "fast"] as const) {
      await admin.submit({ ...base, options: { textureQuality } });
    }
    await admin.submit({
      ...base,
      options: { quad: true, faceLimit: 300_000, delight: true, exportUv: false, enableImageAutofix: true, modelSeed: 1, textureSeed: 2, generateParts: false },
    });
    expect(mocks.createManhua3dTask).toHaveBeenLastCalledWith(
      expect.objectContaining({
        options: expect.objectContaining({ quad: true, faceLimit: 300_000, delight: true, exportUv: false, enableImageAutofix: true, modelSeed: 1, textureSeed: 2 }),
      })
    );
    await admin.submit({ ...base, options: {} });
    // 不传 faceLimit 时路由不塞值，交给服务端默认（25 万面）
    expect(mocks.createManhua3dTask.mock.lastCall?.[0].options).not.toHaveProperty("faceLimit");
    await expect(admin.submit({ ...base, options: { faceLimit: 4_999 } })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(admin.submit({ ...base, options: { faceLimit: 5_000_001 } })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(admin.submit({ ...base, options: { textureQuality: "ultra" as never } })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("管理员可提交多视角任务：2–4 张 https，参数透传；少于 2 张被 zod 拒", async () => {
    const admin = manhua3dRouter.createCaller(ctx("admin"));
    const views = ["https://assets.test/v/front.png", "https://assets.test/v/left.png", "https://assets.test/v/back.png"];
    await admin.submitMultiview({
      assetRef: "character:black-horse",
      sourceVersion: "sha256:test-v1",
      sourceImageUrl: "https://assets.test/black-horse-front.png",
      multiviewImageUrls: views,
      multiviewImageGcsUris: ["gs://b/f.png", "gs://b/l.png", "gs://b/b.png"],
      multiviewVersion: "views:v1",
      options: { geometryQuality: "detailed" },
    });
    expect(mocks.createManhua3dTask).toHaveBeenCalledWith(
      expect.objectContaining({ multiviewImageUrls: views, multiviewVersion: "views:v1", multiviewImageGcsUris: ["gs://b/f.png", "gs://b/l.png", "gs://b/b.png"] })
    );
    await expect(
      admin.submitMultiview({
        assetRef: "character:black-horse",
        sourceVersion: "sha256:test-v1",
        sourceImageUrl: "https://assets.test/black-horse-front.png",
        multiviewImageUrls: views.slice(0, 1),
        multiviewVersion: "views:v1",
      })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("1469 R1：gs:// 数量与 https 数量不一致在路由层就是 BAD_REQUEST；服务层 invalid_manhua_3d_multiview_input 也映射 BAD_REQUEST 而非 500", async () => {
    const admin = manhua3dRouter.createCaller(ctx("admin"));
    const views = ["https://assets.test/v/front.png", "https://assets.test/v/left.png"];
    await expect(
      admin.submitMultiview({
        assetRef: "character:black-horse", sourceVersion: "sha256:test-v1",
        sourceImageUrl: "https://assets.test/black-horse-front.png",
        multiviewImageUrls: views, multiviewImageGcsUris: ["gs://b/f.png"], multiviewVersion: "views:v1",
      })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(mocks.createManhua3dTask).not.toHaveBeenCalled();
    mocks.createManhua3dTask.mockRejectedValueOnce(new Error("invalid_manhua_3d_multiview_input"));
    await expect(
      admin.submitMultiview({
        assetRef: "character:black-horse", sourceVersion: "sha256:test-v1",
        sourceImageUrl: "https://assets.test/black-horse-front.png",
        multiviewImageUrls: views, multiviewVersion: "views:v1",
      })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("2026-12-21 起普通登录用户可提交、查询、重试、导入，且按积分价扣费（服务层按 userId 校验归属）", async () => {
    const caller = manhua3dRouter.createCaller(ctx("user"));
    await expect(
      caller.submit({
        assetRef: "character:black-horse",
        sourceVersion: "sha256:test-v1",
        sourceImageUrl: "https://assets.test/black-horse-front.png",
      })
    ).resolves.toEqual(taskView);
    expect(credits.deductCreditsAmount).toHaveBeenCalledWith(
      7, MANHUA_3D_STANDARD_BUILD_CREDITS, "manhua3dBuild", expect.any(String),
      { chargeKey: `manhua3d:${taskView.taskId}` },
    );
    await expect(caller.getStatus({ taskId: taskView.taskId })).resolves.toEqual(taskView);
    await expect(caller.retry({ taskId: taskView.taskId })).resolves.toEqual(taskView);
    expect(credits.deductCreditsAmount).toHaveBeenLastCalledWith(
      7, MANHUA_3D_STANDARD_BUILD_CREDITS, "manhua3dBuild", expect.any(String),
      { chargeKey: "manhua3d:m3d_retry0123456789abcdef0123" },
    );
    await expect(
      caller.importExisting({
        assetRef: taskView.assetRef,
        sourceVersion: taskView.sourceVersion,
        sourceImageUrl: taskView.sourceImageUrl,
        glbGcsUri: "gs://test-bucket/uploads/u7/existing.glb",
      }),
    ).resolves.toMatchObject({ status: "succeeded" });
    expect(credits.deductCreditsAmount).toHaveBeenCalledTimes(2);
  });

  it("多视角建模按精细几何价扣费", async () => {
    const caller = manhua3dRouter.createCaller(ctx("user"));
    await caller.submitMultiview({
      assetRef: "character:black-horse",
      sourceVersion: "sha256:test-v1",
      sourceImageUrl: "https://assets.test/black-horse-front.png",
      multiviewImageUrls: ["https://assets.test/v/front.png", "https://assets.test/v/left.png"],
      multiviewVersion: "views:v1",
      options: { geometryQuality: "detailed", textureQuality: "standard" },
    });
    expect(credits.deductCreditsAmount).toHaveBeenCalledWith(
      7, MANHUA_3D_DETAILED_BUILD_CREDITS, "manhua3dBuild", expect.any(String), expect.anything(),
    );
  });

  it("归属：别人的任务查询 / 重试一律 NOT_FOUND，且不扣费", async () => {
    mocks.getManhua3dTask.mockResolvedValue(null);
    mocks.readManhua3dRetryBillingPlan.mockResolvedValue(null);
    const stranger = manhua3dRouter.createCaller(ctx("user", 99));
    await expect(stranger.getStatus({ taskId: taskView.taskId })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(stranger.retry({ taskId: taskView.taskId })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(mocks.getManhua3dTask).toHaveBeenCalledWith(taskView.taskId, 99);
    expect(mocks.retryManhua3dTask).not.toHaveBeenCalled();
    expect(credits.deductCreditsAmount).not.toHaveBeenCalled();
  });

  it("余额不足：PAYMENT_REQUIRED 中文提示，任务模块零调用", async () => {
    credits.deductCreditsAmount.mockRejectedValue(Object.assign(new Error("Credits 不足"), { code: "INSUFFICIENT_CREDITS" }));
    const caller = manhua3dRouter.createCaller(ctx("user"));
    await expect(
      caller.submit({
        assetRef: "character:black-horse",
        sourceVersion: "sha256:test-v1",
        sourceImageUrl: "https://assets.test/black-horse-front.png",
      })
    ).rejects.toMatchObject({ code: "PAYMENT_REQUIRED", message: expect.stringContaining(`${MANHUA_3D_STANDARD_BUILD_CREDITS} 积分`) });
    expect(mocks.createManhua3dTask).not.toHaveBeenCalled();
  });

  it("retryQuote 按原任务实际模式只回一个价：单图 18、多视角 24；只读不扣；非本人 NOT_FOUND", async () => {
    const caller = manhua3dRouter.createCaller(ctx("user"));
    await expect(caller.retryQuote({ taskId: taskView.taskId })).resolves.toEqual({
      taskId: taskView.taskId,
      credits: MANHUA_3D_STANDARD_BUILD_CREDITS,
      detailedGeometry: false,
      exempt: false,
    });
    mocks.readManhua3dRetryBillingPlan.mockResolvedValueOnce({
      nextTaskId: "m3d_retry0123456789abcdef0123",
      status: "failed",
      detailedGeometry: true,
    });
    await expect(caller.retryQuote({ taskId: taskView.taskId })).resolves.toMatchObject({
      credits: MANHUA_3D_DETAILED_BUILD_CREDITS,
      detailedGeometry: true,
    });
    await expect(manhua3dRouter.createCaller(ctx("admin")).retryQuote({ taskId: taskView.taskId })).resolves.toMatchObject({ exempt: true });
    mocks.readManhua3dRetryBillingPlan.mockResolvedValueOnce(null);
    await expect(manhua3dRouter.createCaller(ctx("user", 8)).retryQuote({ taskId: taskView.taskId })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(credits.deductCreditsAmount).not.toHaveBeenCalled();
    expect(mocks.retryManhua3dTask).not.toHaveBeenCalled();
  });

  it("getStatus 观察到 failed 才退款，reconcile_manual 不退", async () => {
    const caller = manhua3dRouter.createCaller(ctx("user"));
    mocks.getManhua3dTask.mockResolvedValueOnce({ ...taskView, status: "reconcile_manual" });
    await caller.getStatus({ taskId: taskView.taskId });
    expect(credits.refundChargeByKey).not.toHaveBeenCalled();
    mocks.getManhua3dTask.mockResolvedValue({ ...taskView, status: "failed" });
    await caller.getStatus({ taskId: taskView.taskId });
    await caller.getStatus({ taskId: taskView.taskId });
    expect(credits.refundChargeByKey).toHaveBeenCalledTimes(1);
    expect(credits.refundChargeByKey).toHaveBeenCalledWith(expect.objectContaining({
      userId: 7,
      chargeKey: `manhua3d:${taskView.taskId}`,
      refundKey: `refund:manhua3d:${taskView.taskId}`,
    }));
  });

  it("admin 可登记本人已上传的 GLB，服务层负责归属和文件验真", async () => {
    const caller = manhua3dRouter.createCaller(ctx("admin"));
    await expect(
      caller.importExisting({
        assetRef: taskView.assetRef,
        sourceVersion: taskView.sourceVersion,
        sourceImageUrl: taskView.sourceImageUrl,
        glbGcsUri: "gs://test-bucket/uploads/u7/existing.glb",
      }),
    ).resolves.toMatchObject({ status: "succeeded" });
    expect(mocks.importExistingManhua3dAsset).toHaveBeenCalledWith({
      userId: 7,
      assetRef: taskView.assetRef,
      sourceVersion: taskView.sourceVersion,
      sourceImageUrl: taskView.sourceImageUrl,
      glbGcsUri: "gs://test-bucket/uploads/u7/existing.glb",
    });
  });

  it("导入伪造 GLB 时返回可操作的 BAD_REQUEST", async () => {
    mocks.importExistingManhua3dAsset.mockRejectedValue(
      new Error("invalid_glb_magic"),
    );
    const caller = manhua3dRouter.createCaller(ctx("admin"));
    await expect(
      caller.importExisting({
        assetRef: taskView.assetRef,
        sourceVersion: taskView.sourceVersion,
        sourceImageUrl: taskView.sourceImageUrl,
        glbGcsUri: "gs://test-bucket/uploads/u7/fake.glb",
      }),
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "文件不是有效的 GLB 2.0 模型",
    });
  });

  it.each([
    { error: new Error("manhua3d_glb_import_busy"), code: "TOO_MANY_REQUESTS", message: "正在校验其他三维文件，请稍后重新导入；当前人物参考未改变" },
    { error: new DOMException("expired", "TimeoutError"), code: "TIMEOUT", message: "三维文件校验超时，请稍后重新导入；当前人物参考未改变" },
  ])("导入资源边界返回可操作错误：$code", async ({ error, code, message }) => {
    mocks.importExistingManhua3dAsset.mockRejectedValue(error);
    const caller = manhua3dRouter.createCaller(ctx("admin"));
    await expect(caller.importExisting({
      assetRef: taskView.assetRef,
      sourceVersion: taskView.sourceVersion,
      sourceImageUrl: taskView.sourceImageUrl,
      glbGcsUri: "gs://test-bucket/uploads/u7/existing.glb",
    })).rejects.toMatchObject({ code, message });
    expect(mocks.createManhua3dTask).not.toHaveBeenCalled();
  });

  it("admin 可提交，supervisor 可查询，且不经过公开扣费参数；管理员 / 监管不扣积分", async () => {
    const admin = manhua3dRouter.createCaller(ctx("admin"));
    await expect(
      admin.submit({
        assetRef: "character:black-horse",
        sourceVersion: `gs://test-bucket/${"v".repeat(180)}`,
        sourceImageUrl: "https://assets.test/black-horse-front.png",
        options: { geometryQuality: "detailed" },
      })
    ).resolves.toEqual(taskView);
    expect(mocks.createManhua3dTask).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 7,
        assetRef: "character:black-horse",
        options: expect.objectContaining({ geometryQuality: "detailed" }),
      })
    );

    const supervisor = manhua3dRouter.createCaller(ctx("supervisor"));
    await expect(
      supervisor.getStatus({ taskId: taskView.taskId })
    ).resolves.toEqual(taskView);
    expect(mocks.getManhua3dTask).toHaveBeenCalledWith(taskView.taskId, 7);

    await expect(
      supervisor.retry({ taskId: taskView.taskId })
    ).resolves.toEqual(taskView);
    expect(mocks.retryManhua3dTask).toHaveBeenCalledWith(taskView.taskId, 7);
    expect(credits.deductCreditsAmount).not.toHaveBeenCalled();
  });

  it("人工对账态禁止重试并保留明确错误", async () => {
    mocks.retryManhua3dTask.mockRejectedValue(
      new Error("manhua3d_retry_reconcile_forbidden")
    );
    const caller = manhua3dRouter.createCaller(ctx("admin"));
    await expect(
      caller.retry({ taskId: taskView.taskId })
    ).rejects.toMatchObject({
      code: "CONFLICT",
      message: "任务结果仍待核对，为避免重复计费暂不能重试",
    });
  });

  it("缺服务端配置映射为 SERVICE_UNAVAILABLE", async () => {
    mocks.createManhua3dTask.mockRejectedValue(
      new Error("manhua3d_service_unavailable")
    );
    const caller = manhua3dRouter.createCaller(ctx("admin"));
    await expect(
      caller.submit({
        assetRef: "character:black-horse",
        sourceVersion: "sha256:test-v1",
        sourceImageUrl: "https://assets.test/black-horse-front.png",
      })
    ).rejects.toMatchObject({
      code: "SERVICE_UNAVAILABLE",
      message: "三维生成服务暂未配置，请联系管理员",
    });
  });
});
