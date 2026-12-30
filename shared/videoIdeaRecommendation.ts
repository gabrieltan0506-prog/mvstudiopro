import { z } from "zod";

export const ideaMemoryLimit = 4;
export const ideaMessageLimit = 600;
export const advisorReplySchema = z.string().trim().min(10).max(1200);
const message = z.string().trim().min(1).max(ideaMessageLimit);
const priorTopic = z
  .object({
    videoIdeaId: z.number().int().min(1).max(100),
    title: z.string().trim().min(4).max(120),
    hookPreview: z.string().trim().min(1).max(180),
  })
  .strict();
const turn = z
  .object({
    message,
    reply: advisorReplySchema,
    topics: z.array(priorTopic).min(1).max(30),
  })
  .strict();

// 编号只指上一轮实际展示的顺序。天数、时长等数字不作为选择。
export function selectedIdeaNumber(text: string) {
  const hit = text.match(
    /(?:^|[，。！、\s]|请|帮我|想)(?:保留|沿用|选中?|改编|就用|继续|围绕)\s*(?:上一轮的?)?第\s*([0-9一二三四五六七八九十两]+)\s*(?:个|条|题|号)/
  );
  if (!hit) return;
  const n = hit[1].replace("两", "二");
  if (/^\d+$/.test(n)) return Number(n);
  const digit = (s: string) => "一二三四五六七八九".indexOf(s) + 1;
  if (!n.includes("十")) return digit(n);
  const [a, b] = n.split("十");
  return (a ? digit(a) : 1) * 10 + (b ? digit(b) : 0);
}

const chatSchema = z
  .object({
    message,
    history: z.array(turn).max(ideaMemoryLimit),
  })
  .strict()
  .refine(chat => {
    const index = selectedIdeaNumber(chat.message);
    return index === undefined || !!chat.history.at(-1)?.topics[index - 1];
  }, "请按上一轮的编号选择方向。");

// 旧版单轮请求无需携带对话，手动浏览与搜索无需提交任何资料。
export const ideaRequestSchema = z
  .object({
    positioning: z.string().trim().max(300),
    chat: chatSchema.optional(),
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
