import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { router, adminProcedure } from "../_core/trpc";
import {
  COURSE_MATERIAL_PREFIX,
  courseMaterialCourseSchema,
  courseMaterialCreateUploadInputSchema,
  courseMaterialObjectName,
} from "@shared/courseMaterial";

// 课程素材只供管理员整理内部资料：不继承监管角色。
const courseMaterialProcedure = adminProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "课程素材上传仅限管理员" });
  return next({ ctx });
});

export const courseMaterialRouter = router({
  /** 签发直传地址：对象名由课程标识与文件名决定，大小上限按声明字节签进链接。 */
  createUpload: courseMaterialProcedure.input(courseMaterialCreateUploadInputSchema).mutation(async ({ input }) => {
    let objectName: string;
    try {
      objectName = courseMaterialObjectName(input.course, input.fileName);
    } catch (error) {
      throw new TRPCError({ code: "BAD_REQUEST", message: error instanceof Error ? error.message : "文件名无效" });
    }
    const { createGcsSignedUploadUrl } = await import("../services/gcs");
    const signed = await createGcsSignedUploadUrl({ objectName, contentType: input.contentType, expiresInMinutes: 60, maxBytes: input.bytes });
    return {
      uploadUrl: signed.uploadUrl,
      objectName: signed.objectName,
      contentType: input.contentType,
      ...(signed.requiredHeaders ? { requiredHeaders: signed.requiredHeaders } : {}),
    };
  }),
  /** 已入库文件名（不含前缀），供页面跳过已传文件、断点续传。 */
  list: courseMaterialProcedure.input(z.object({ course: courseMaterialCourseSchema })).query(async ({ input }) => {
    const { listGcsObjectNamesByPrefix } = await import("../services/gcs");
    const prefix = `${COURSE_MATERIAL_PREFIX}/${input.course}/`;
    const names = await listGcsObjectNamesByPrefix({ prefix, allPages: true });
    return { fileNames: names.map(name => name.slice(prefix.length)).filter(Boolean).sort() };
  }),
});
