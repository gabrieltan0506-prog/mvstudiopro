/**
 * 国学传统 · 盲派八字诊断 tRPC 路由：契约见 shared/baziDiagnosis.ts，实现见 server/services/baziDiagnosis/。
 * 全部 protectedProcedure；任务按本人前缀存取（bazi-diagnosis/<uid>/<jobId>/…），只能查本人的。
 * 计费：金额只来自契约 baziDiagnosisCredits；管理员 / supervisor 0 扣；失败全额退；同 requestId 幂等。
 * 站长专属内容只对管理员本人（role=admin，同 courseMaterial 路由口径；supervisor 不算）开放。
 */
import { TRPCError } from "@trpc/server";
import { baziDiagnosisInputSchema, type BaziDiagnosisView, type BaziOutlookSpan } from "../../shared/baziDiagnosis";
import { protectedProcedure, router } from "../_core/trpc";
// PDF 导出由另一人实现（server/routers/baziReport.ts），按约定并入本路由。
import { reportRouter } from "./fullReport";
import { baziReportProcedures } from "./baziReport";
import {
  BaziDiagnosisError,
  baziDiagnosisCapability,
  baziGetInputSchema,
  baziQuoteInputSchema,
  getBaziDiagnosis,
  quoteBaziDiagnosis,
  startBaziDiagnosis,
} from "../services/baziDiagnosis";

/** 业务错误原样给前台（文案已是业务句）；其余一律通用句，原始错误只进服务端日志。 */
function toTrpcError(error: unknown, scope: string): TRPCError {
  if (error instanceof TRPCError) return error;
  if (error instanceof BaziDiagnosisError) return new TRPCError({ code: error.code, message: error.message });
  console.error(`[bazi] ${scope}_error`, error instanceof Error ? `${error.name}: ${error.message.slice(0, 300)}` : "error");
  return new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "诊断暂不可用，请稍后重试" });
}

export const baziRouter = router({
  fullReport: reportRouter(),
  /** 报价：credits 为标价（契约函数，含逐月加购）；privileged=管理员 / supervisor，前台据此显示「本次不扣积分」；monthlyAddonCredits=null 表示逐月加购未开放。 */
  quote: protectedProcedure
    .input(baziQuoteInputSchema)
    .query(({ ctx, input }): { credits: number; privileged: boolean; monthlyAddonCredits: number | null; outlookCredits: number; outlookSpan: BaziOutlookSpan | null } => {
      try {
        return quoteBaziDiagnosis(ctx.user, input);
      } catch (error) {
        throw toTrpcError(error, "quote");
      }
    }),
  /** 能力：只有管理员本人可勾「含站长专属内容」。 */
  capability: protectedProcedure.query(({ ctx }): { canIncludeAdminOnly: boolean } => baziDiagnosisCapability(ctx.user)),
  /** 开单（幂等：同 requestId 返回同一 jobId，不重复扣费、不重复成文）；后台执行，不阻塞请求。 */
  start: protectedProcedure
    .input(baziDiagnosisInputSchema)
    .mutation(async ({ ctx, input }): Promise<{ jobId: string }> => {
      try {
        const { jobId } = await startBaziDiagnosis(ctx.user, input);
        return { jobId };
      } catch (error) {
        throw toTrpcError(error, "start");
      }
    }),
  /** 查询（只能查本人的）：进行中也返回已完成的部分。 */
  get: protectedProcedure
    .input(baziGetInputSchema)
    .query(async ({ ctx, input }): Promise<BaziDiagnosisView> => {
      try {
        return await getBaziDiagnosis(ctx.user, input);
      } catch (error) {
        throw toTrpcError(error, "get");
      }
    }),
  /** PDF 导出（实现见 server/routers/baziReport.ts，读任务走 getBaziDiagnosis）。 */
  exportPdf: baziReportProcedures.exportPdf,
});
