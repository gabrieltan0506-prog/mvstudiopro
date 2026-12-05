/**
 * 国学传统 · 合婚 tRPC 路由：契约见 shared/baziMatch.ts，实现见 server/services/baziMatchServer/。
 * 全部 protectedProcedure（免费档也要登录）；深度档任务按本人前缀存取（bazi-match/<uid>/<jobId>/…），只能查本人的。
 * 免费档：每人累计 BAZI_MATCH_FREE_QUOTA 次，同 requestId 只记一次；用完返回 { ok:false, code:"freeQuotaExhausted" }。
 * 深度档：BAZI_MATCH_DEEP_CREDITS 积分；管理员 / supervisor 0 扣；资料档不可用不扣；失败全额退；同 requestId 幂等。
 */
import { TRPCError } from "@trpc/server";
import {
  baziMatchDeepInputSchema,
  baziMatchFreeInputSchema,
  type BaziMatchDeepQuote,
  type BaziMatchDeepStartResponse,
  type BaziMatchDeepView,
  type BaziMatchFreeQuotaView,
  type BaziMatchFreeResponse,
} from "../../shared/baziMatch";
import { protectedProcedure, router } from "../_core/trpc";
import {
  BaziMatchError,
  baziMatchGetInputSchema,
  getBaziMatchDeep,
  getBaziMatchFreeQuota,
  quoteBaziMatchDeep,
  runBaziMatchFree,
  startBaziMatchDeep,
} from "../services/baziMatchServer";

/** 业务错误原样给前台（文案已是业务句）；其余一律通用句，原始错误只进服务端日志。 */
function toTrpcError(error: unknown, scope: string): TRPCError {
  if (error instanceof TRPCError) return error;
  if (error instanceof BaziMatchError) return new TRPCError({ code: error.code, message: error.message });
  console.error(`[baziMatch] ${scope}_error`, error instanceof Error ? `${error.name}: ${error.message.slice(0, 300)}` : "error");
  return new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "合婚暂不可用，请稍后重试" });
}

export const baziMatchRouter = router({
  /** 免费剩余次数；unlimited=true 为管理员 / supervisor */
  freeQuota: protectedProcedure.query(async ({ ctx }): Promise<BaziMatchFreeQuotaView> => {
    try {
      return await getBaziMatchFreeQuota(ctx.user);
    } catch (error) {
      throw toTrpcError(error, "freeQuota");
    }
  }),
  /** 免费档（民间四法，纯函数，不调模型） */
  free: protectedProcedure
    .input(baziMatchFreeInputSchema)
    .mutation(async ({ ctx, input }): Promise<BaziMatchFreeResponse> => {
      try {
        return await runBaziMatchFree(ctx.user, input);
      } catch (error) {
        throw toTrpcError(error, "free");
      }
    }),
  /** 深度档报价：credits 为标价；privileged=true 时前台显示「本次不扣积分」 */
  deepQuote: protectedProcedure.query(({ ctx }): BaziMatchDeepQuote => quoteBaziMatchDeep(ctx.user)),
  /**
   * 深度档开单（幂等：同 requestId 返回同一 jobId，不重复扣费、不重复成文）；后台执行。
   * 资料档不可用 → SERVICE_UNAVAILABLE（message = BAZI_MATCH_TEXT_ZH.deepUnavailable），在扣费之前，不扣积分。
   */
  deepStart: protectedProcedure
    .input(baziMatchDeepInputSchema)
    .mutation(async ({ ctx, input }): Promise<BaziMatchDeepStartResponse> => {
      try {
        const { jobId } = await startBaziMatchDeep(ctx.user, input);
        return { jobId };
      } catch (error) {
        throw toTrpcError(error, "deepStart");
      }
    }),
  /** 深度档查询（只能查本人的）：进行中返回状态与两张盘，完成返回完整报告 */
  deepGet: protectedProcedure
    .input(baziMatchGetInputSchema)
    .query(async ({ ctx, input }): Promise<BaziMatchDeepView> => {
      try {
        return await getBaziMatchDeep(ctx.user, input);
      } catch (error) {
        throw toTrpcError(error, "deepGet");
      }
    }),
});
