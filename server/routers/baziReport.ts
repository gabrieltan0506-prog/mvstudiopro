/**
 * 「国学传统 · 盲派八字诊断」报告导出 tRPC 过程（由诊断路由并进 `bazi` 路由：`...baziReportProcedures`）。
 * 实现见 server/services/baziReport/exportPdf.ts：只导本人已完成的单；站长专属按请求者剔除；重复导出复用；不扣积分。
 */
import { TRPCError } from "@trpc/server";
import { protectedProcedure } from "../_core/trpc";
import { BaziReportExportError, baziReportExportInputSchema, exportBaziReportPdf } from "../services/baziReport/exportPdf";

/** 业务错误原样给前台（文案已是业务句）；其余一律通用句，原始错误只进服务端日志。 */
function toTrpcError(error: unknown): TRPCError {
  if (error instanceof TRPCError) return error;
  if (error instanceof BaziReportExportError) return new TRPCError({ code: error.code, message: error.message });
  console.error("[baziReport] export_pdf_error", error instanceof Error ? error.name : "error");
  return new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "导出暂时不可用，请稍后再试" });
}

export const baziReportProcedures = {
  /** 导出整份报告 PDF：返回带文件名的限时下载链接（1 小时；过期再点一次即复用已生成的文件重签） */
  exportPdf: protectedProcedure
    .input(baziReportExportInputSchema)
    .mutation(async ({ ctx, input }): Promise<{ url: string }> => {
      try {
        const { url } = await exportBaziReportPdf({ id: ctx.user.id, role: ctx.user.role }, input);
        return { url };
      } catch (error) {
        throw toTrpcError(error);
      }
    }),
};
