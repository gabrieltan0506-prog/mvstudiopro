import { MissingScoreError } from "../services/fullReport/period";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { router, protectedProcedure } from "../_core/trpc";
import { ENV } from "../_core/env";
import {
  hasUnlimitedAccess,
  resolveSiteOwnerOnlyAllowed,
} from "../services/access-policy";
import { purchaseSchema, orderKey } from "../../shared/fullReportOrder";
import { weeklyEvent } from "../../shared/fullReportWeekly";
import { chatRequestSchema } from "../../shared/fullReportChat";
import { workspace, type Dependencies } from "../services/fullReport/workspace";
import { privateVault, ReadingError } from "../services/fullReport/vault";
import { issuer, credits } from "../services/fullReport/issue";
import { adviseWeekly, answerReportChat } from "../services/fullReport/chat";

const services: Dependencies = {
  vault: privateVault,
  billing: credits,
  prepare: issuer(privateVault),
  advisor: adviseWeekly,
  ask: answerReportChat,
};
const key = z.strictObject({ id: orderKey });
export function reportRouter(dep: Dependencies = services) {
  const secured = protectedProcedure.use(async ({ ctx, next }) => {
    const { user } = ctx;
    ctx.res?.setHeader("Cache-Control", "private, no-store");
    const reading = workspace(
      {
        id: user.id,
        owner: resolveSiteOwnerOnlyAllowed(user, ENV.ownerOpenId),
        privileged: hasUnlimitedAccess(user),
      },
      dep
    );
    const result = await next({ ctx: { ...ctx, reading } });
    if (!result.ok) {
      const cause = result.error.cause;
      if (cause instanceof MissingScoreError)
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "部分日期缺少评分依据，暂时无法生成完整内容。本次未扣积分。",
        });
      if (cause instanceof ReadingError)
        throw new TRPCError({ code: "BAD_REQUEST", message: cause.message });
      throw new TRPCError({
        code: result.error.code,
        message:
          result.error.code === "BAD_REQUEST"
            ? "请核对输入内容。"
            : "暂时无法确认结果，请回书架刷新核对。",
      });
    }
    return result;
  });
  // 私人內容只走 POST，禁止在網址或跨帳號查詢快取中保存。
  return router({
    library: secured.mutation(({ ctx }) => ctx.reading.library()),
    purchase: secured
      .input(purchaseSchema)
      .mutation(({ ctx, input }) => ctx.reading.purchase(input)),
    resume: secured
      .input(key)
      .mutation(({ ctx, input }) => ctx.reading.resume(input.id)),
    read: secured
      .input(key)
      .mutation(({ ctx, input }) => ctx.reading.read(input.id)),
    download: secured
      .input(key)
      .mutation(({ ctx, input }) => ctx.reading.download(input.id)),
    week: secured
      .input(key.extend({ event: weeklyEvent }))
      .mutation(({ ctx, input }) => ctx.reading.week(input.id, input.event)),
    chat: secured
      .input(key.extend({ request: chatRequestSchema }))
      .mutation(({ ctx, input }) => ctx.reading.chat(input.id, input.request)),
    settle: secured
      .input(
        key.extend({
          requestId: chatRequestSchema.shape.requestId,
          confirmedPoints: chatRequestSchema.shape.confirmedPoints,
        })
      )
      .mutation(({ ctx, input }) =>
        ctx.reading.settle(input.id, input.requestId, input.confirmedPoints)
      ),
  });
}
