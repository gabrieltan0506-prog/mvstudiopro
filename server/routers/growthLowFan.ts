import { TRPCError } from "@trpc/server";
import { router, adminProcedure } from "../_core/trpc";
import { lowFanQuerySchema } from "@shared/lowFanHighLike";
import { queryLowFanHighLike, LowFanQueryError } from "../growth/lowFanHighLikeQuery";
import { runLowFanFieldCensus } from "../growth/lowFanFieldCensus";

// 只读已采集数据；与外部采集同口径，仅限管理员（监管角色不继承）。
const lowFanProcedure = adminProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "低粉高赞名单仅限管理员" });
  return next({ ctx });
});

export const growthLowFanRouter = router({
  list: lowFanProcedure.input(lowFanQuerySchema).query(async ({ input }) => {
    try {
      return await queryLowFanHighLike(input);
    } catch (error) {
      if (error instanceof LowFanQueryError) {
        throw new TRPCError({ code: error.kind === "BUSY" ? "TOO_MANY_REQUESTS" : "PRECONDITION_FAILED", message: error.message });
      }
      console.warn("[growthLowFan] 名单查询失败", error instanceof Error ? error.message : String(error));
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "名单暂时无法读取，请稍后重试" });
    }
  }),
  fieldCensus: lowFanProcedure.query(async () => {
    try {
      return await runLowFanFieldCensus();
    } catch (error) {
      console.warn("[growthLowFan] 字段体检失败", error instanceof Error ? error.message : String(error));
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "字段体检暂时无法完成，请稍后重试" });
    }
  }),
});
