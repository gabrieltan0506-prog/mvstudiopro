import { z } from "zod";

// 普通浏览、搜索与手动加入不会启用推荐。补充的定位仅用于本次选题。
export const ideaRequestSchema = z
  .object({
    positioning: z.string().trim().max(300),
  })
  .strict();

export type IdeaRequest = z.infer<typeof ideaRequestSchema>;

export function creatorBackground(context = "") {
  return context
    .split(/\r?\n/)
    .filter(line => !line.trimStart().startsWith("【视频创意 "))
    .join("\n")
    .trim();
}

export function ideaProfileError(context: string, limit: number) {
  if (context.trim().length > limit)
    return `请先将上方需求精简至 ${limit} 字以内。`;
  if (creatorBackground(context).length < 6)
    return "请在上方填写你的身份、账号方向和目标读者。";
}
