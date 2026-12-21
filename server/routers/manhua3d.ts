import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { adminProcedure, router } from "../_core/trpc.js";
import {
  createManhua3dTask,
  getManhua3dTask,
  importExistingManhua3dAsset,
  retryManhua3dTask,
} from "../services/manhua3dTask.js";

const httpsUrl = z
  .string()
  .url()
  .max(4_096)
  .refine(value => /^https:\/\//i.test(value), "参考图必须使用 HTTPS 地址");

/**
 * H3.5 建模参数（仅管理员）。默认与 H3.1 时期行为一致：带纹理 + PBR、standard/standard、original_image 对齐、align_image 朝向。
 * faceLimit 不传 = 服务端默认 25 万面（见 wavespeedTripo3d.TRIPO_FACE_LIMIT_DEFAULT，按绑骨/预演 64MB 门禁定）。
 * quad：H3.5 已无此参数；旧前端仍可能带上，接受但忽略。
 */
const optionsSchema = z.object({
  texture: z.boolean().default(true),
  pbr: z.boolean().default(true),
  textureQuality: z
    .enum(["standard", "detailed", "extreme", "fast"])
    .default("standard"),
  geometryQuality: z.enum(["standard", "detailed"]).default("standard"),
  textureAlignment: z
    .enum(["original_image", "geometry"])
    .default("original_image"),
  orientation: z.enum(["default", "align_image"]).default("align_image"),
  autoSize: z.boolean().default(false),
  quad: z.boolean().optional(),
  faceLimit: z.number().int().min(5_000).max(5_000_000).optional(),
  delight: z.boolean().default(false),
  generateParts: z.boolean().default(false),
  exportUv: z.boolean().default(true),
  enableImageAutofix: z.boolean().default(false),
  modelSeed: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  textureSeed: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
});

export function mapManhua3dTaskError(error: unknown): never {
  const message = error instanceof Error ? error.message : String(error);
  if (message === "manhua3d_service_unavailable") {
    throw new TRPCError({
      code: "SERVICE_UNAVAILABLE",
      message: "三维生成服务暂未配置，请联系管理员",
    });
  }
  if (message === "manhua3d_task_store_unavailable") {
    throw new TRPCError({
      code: "SERVICE_UNAVAILABLE",
      message: "三维任务存储暂不可用，请稍后再试",
    });
  }
  if (message === "manhua3d_retry_reconcile_forbidden") {
    throw new TRPCError({
      code: "CONFLICT",
      message: "任务结果仍待核对，为避免重复计费暂不能重试",
    });
  }
  if (message === "manhua3d_retry_not_failed") {
    throw new TRPCError({
      code: "CONFLICT",
      message: "只有明确失败的三维任务可以重试",
    });
  }
  if (message === "manhua3d_glb_forbidden") {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "只能导入当前账号刚上传的 GLB 文件",
    });
  }
  if (message === "manhua3d_glb_import_busy") {
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: "正在校验其他三维文件，请稍后重新导入；当前人物参考未改变",
    });
  }
  if (error instanceof Error && error.name === "TimeoutError") {
    throw new TRPCError({
      code: "TIMEOUT",
      message: "三维文件校验超时，请稍后重新导入；当前人物参考未改变",
    });
  }
  if (message === "invalid_manhua_3d_multiview_input") {
    throw new TRPCError({ code: "BAD_REQUEST", message: "多视角参数无效：需 2–4 张 https 视角图、稳定的视角版本，gs:// 数量与图数一致" });
  }
  if (/^invalid_glb_|^glb_too_large$/.test(message)) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message:
        message === "glb_too_large"
          ? "GLB 文件不能超过 250 MB"
          : "文件不是有效的 GLB 2.0 模型",
    });
  }
  throw new TRPCError({
    code: "INTERNAL_SERVER_ERROR",
    message: "三维资产任务处理失败，请稍后再试",
  });
}

export const manhua3dRouter = router({
  importExisting: adminProcedure
    .input(
      z.object({
        assetRef: z.string().trim().min(1).max(160),
        sourceVersion: z.string().trim().min(1).max(4_096),
        sourceImageUrl: httpsUrl,
        glbGcsUri: z.string().trim().min(12).max(4_096),
      })
    )
    .mutation(async ({ ctx, input }) => {
      try {
        return await importExistingManhua3dAsset({
          userId: ctx.user.id,
          ...input,
        });
      } catch (error) {
        return mapManhua3dTaskError(error);
      }
    }),

  submit: adminProcedure
    .input(
      z.object({
        assetRef: z.string().trim().min(1).max(160),
        sourceVersion: z.string().trim().min(1).max(4_096),
        sourceImageUrl: httpsUrl,
        options: optionsSchema.optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      try {
        return await createManhua3dTask({
          userId: ctx.user.id,
          assetRef: input.assetRef,
          sourceVersion: input.sourceVersion,
          sourceImageUrl: input.sourceImageUrl,
          options: input.options,
        });
      } catch (error) {
        return mapManhua3dTaskError(error);
      }
    }),

  /** 0916 多视角：2–4 张正交视角（前/左/后/右）→ Tripo H3.5 multiview-to-3d（2026-12-21 起；detailed 几何+detailed 贴图 $0.78/次） */
  submitMultiview: adminProcedure
    .input(
      z.object({
        assetRef: z.string().trim().min(1).max(160),
        sourceVersion: z.string().trim().min(1).max(4_096),
        sourceImageUrl: httpsUrl,
        multiviewImageUrls: z.array(httpsUrl).min(2).max(4),
        multiviewImageGcsUris: z.array(z.string().trim().regex(/^gs:\/\//)).max(4).optional(),
        multiviewVersion: z.string().trim().min(1).max(4_096),
        options: optionsSchema.optional(),
      })
      .superRefine((value, ctx) => {
        // 1469 R1：gs:// 与 https 必须一一对应（按位重签），长度不等在路由层就拒成 BAD_REQUEST，不落到 500
        if (value.multiviewImageGcsUris && value.multiviewImageGcsUris.length !== value.multiviewImageUrls.length) {
          ctx.addIssue({ code: "custom", path: ["multiviewImageGcsUris"], message: "视角图 gs:// 数量须与 https 数量一致" });
        }
      })
    )
    .mutation(async ({ ctx, input }) => {
      try {
        return await createManhua3dTask({
          userId: ctx.user.id,
          assetRef: input.assetRef,
          sourceVersion: input.sourceVersion,
          sourceImageUrl: input.sourceImageUrl,
          multiviewImageUrls: input.multiviewImageUrls,
          multiviewImageGcsUris: input.multiviewImageGcsUris,
          multiviewVersion: input.multiviewVersion,
          options: input.options,
        });
      } catch (error) {
        return mapManhua3dTaskError(error);
      }
    }),
  retry: adminProcedure
    .input(z.object({ taskId: z.string().trim().min(8).max(100) }))
    .mutation(async ({ ctx, input }) => {
      try {
        const task = await retryManhua3dTask(input.taskId, ctx.user.id);
        if (!task) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "三维资产任务不存在",
          });
        }
        return task;
      } catch (error) {
        if (error instanceof TRPCError) throw error;
        return mapManhua3dTaskError(error);
      }
    }),

  getStatus: adminProcedure
    .input(z.object({ taskId: z.string().trim().min(8).max(100) }))
    .query(async ({ ctx, input }) => {
      try {
        const task = await getManhua3dTask(input.taskId, ctx.user.id);
        if (!task) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "三维资产任务不存在",
          });
        }
        return task;
      } catch (error) {
        if (error instanceof TRPCError) throw error;
        return mapManhua3dTaskError(error);
      }
    }),
});
