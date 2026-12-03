import { z } from "zod";

/** 课程素材上传（仅管理员）：单文件上限、课程标识与分片文件名规则，前后端共用一处真源。 */
export const COURSE_MATERIAL_MAX_BYTES = 300 * 1024 * 1024;
export const COURSE_MATERIAL_PREFIX = "course-materials";
export const COURSE_MATERIAL_CONTENT_TYPES = ["video/mp4", "application/pdf", "image/png", "image/jpeg"] as const;

/** 课程标识：小写字母、数字、连字符，例如 course01。 */
export const courseMaterialCourseSchema = z.string().regex(/^[a-z0-9][a-z0-9-]{1,39}$/, "课程标识只能用小写字母、数字和连字符");

/** 文件名只留字母、数字、点、下划线、连字符；对象名由它决定，同名即同一对象（重传覆盖、可续传）。 */
export function courseMaterialSafeFileName(fileName: string): string {
  const cleaned = String(fileName || "").normalize("NFKC").replace(/[^A-Za-z0-9._-]/g, "-").replace(/-{2,}/g, "-").replace(/^[-.]+/, "").slice(-120);
  if (!cleaned || !/\.[A-Za-z0-9]{2,5}$/.test(cleaned)) throw new Error("文件名无效：需要英文数字文件名和扩展名");
  return cleaned;
}

export function courseMaterialObjectName(course: string, fileName: string): string {
  return `${COURSE_MATERIAL_PREFIX}/${courseMaterialCourseSchema.parse(course)}/${courseMaterialSafeFileName(fileName)}`;
}

export const courseMaterialCreateUploadInputSchema = z.object({
  course: courseMaterialCourseSchema,
  fileName: z.string().min(1).max(200),
  contentType: z.enum(COURSE_MATERIAL_CONTENT_TYPES),
  bytes: z.number().int().positive().max(COURSE_MATERIAL_MAX_BYTES, "单个文件不能超过 300MB"),
});
