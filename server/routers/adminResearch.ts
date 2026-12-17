import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { router, adminProcedure } from "../_core/trpc";
import {
  ADMIN_RESEARCH_HINT_MAX_CHARS,
  ADMIN_RESEARCH_ID_PATTERN,
  ADMIN_RESEARCH_QUESTION_MAX_CHARS,
  AdminResearchError,
  adminResearchService,
} from "../services/adminResearchSearch";

// 调研检索花的是站长的检索额度：只限管理员，不继承监管角色。
const adminResearchProcedure = adminProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "调研检索仅限管理员" });
  return next({ ctx });
});

const ERROR_CODES = { NOT_CONFIGURED: "PRECONDITION_FAILED", BUSY: "TOO_MANY_REQUESTS", BAD_INPUT: "BAD_REQUEST" } as const;

function toTrpcError(error: unknown): never {
  if (error instanceof AdminResearchError) throw new TRPCError({ code: ERROR_CODES[error.code], message: error.message });
  // 存储或上游细节只进日志，不回给前台。
  console.warn("[adminResearch] 请求失败：", error instanceof Error ? error.message : error);
  throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "调研检索暂时不可用，请稍后重试" });
}

export const adminResearchRouter = router({
  /** 发起一次联网调研：立即返回编号，后台执行；用 get 轮询结果。 */
  start: adminResearchProcedure
    .input(z.object({
      question: z.string().trim().min(4).max(ADMIN_RESEARCH_QUESTION_MAX_CHARS),
      systemHint: z.string().trim().max(ADMIN_RESEARCH_HINT_MAX_CHARS).optional(),
      thinkingLevel: z.enum(["LOW", "MEDIUM", "HIGH"]).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      try {
        return await adminResearchService().start({ id: ctx.user.id }, input);
      } catch (error) {
        toTrpcError(error);
      }
    }),
  /** running / done（结论、实际检索词、网页来源、用量）/ failed / lost（任务随进程丢失，需重新提问）。 */
  get: adminResearchProcedure
    .input(z.object({ id: z.string().regex(ADMIN_RESEARCH_ID_PATTERN) }))
    .query(async ({ input }) => {
      let status: Awaited<ReturnType<ReturnType<typeof adminResearchService>["get"]>>;
      try {
        status = await adminResearchService().get(input.id);
      } catch (error) {
        toTrpcError(error);
      }
      if (!status) throw new TRPCError({ code: "NOT_FOUND", message: "没有这次调研检索" });
      return status;
    }),
});
