import { digitalHumanBackups } from "../services/digitalHumanBackup";
import { digitalHumanBackupIdSchema } from "../../shared/digitalHumanBackup";
import { digitalHumanKeyframeGenerationInputSchema } from "../../shared/digitalHumanKeyframeGeneration";
import { queueDigitalHumanKeyframeGeneration, getDigitalHumanKeyframeGeneration } from "../services/digitalHumanKeyframeGeneration";
import { digitalHumanOmniInputSchema, digitalHumanOmniSubmitSchema } from "../../shared/digitalHumanOmni";
import { quoteDigitalHumanOmni, queueDigitalHumanOmni, getDigitalHumanOmni } from "../services/digitalHumanOmni";
import { z } from "zod";
import { inspectDigitalHumanNarration } from "../services/digitalHumanRecording";
import { digitalHumanProductionRequestSchema } from "../../shared/digitalHumanProduction";
import { queueDigitalHumanProduction, getDigitalHumanProduction } from "../services/digitalHumanProductionTask";
import { TRPCError } from "@trpc/server";
import { digitalHumanDraftSchema } from "../../shared/digitalHumanStudio";
import { DigitalHumanDraftConflict, readDigitalHumanCloudDraft, writeDigitalHumanCloudDraft } from "../services/digitalHumanDraftStore";
import { adminProcedure, protectedProcedure, router } from "../_core/trpc";
import { digitalHumanSceneInputSchema } from "../../shared/digitalHumanStudio";
import {
  queueDigitalHumanScene,
  getDigitalHumanScene,
} from "../services/digitalHumanScene";

import { findExistingManhuaWorldImageTask } from "../services/manhuaWorldTask";
import { resolveManhuaWorldSubmitModel } from "../services/manhuaWorldProvider";
import { MANHUA_WORLD_3D_MODEL_ENUM } from "../../shared/manhuaWorld3d";
import {
  findExistingManhua3dImageTask,
  readExistingManhua3dTask,
} from "../services/manhua3dTask";

export const digitalHumanRouter = router({
  createKeyframe: protectedProcedure.input(digitalHumanKeyframeGenerationInputSchema).mutation(({ ctx, input }) => queueDigitalHumanKeyframeGeneration(ctx.user.id, input)),
  getKeyframe: protectedProcedure.input(z.object({ requestId: z.string().uuid() }).strict()).query(({ ctx, input }) => getDigitalHumanKeyframeGeneration(ctx.user.id, input.requestId)),
  inspectNarration: protectedProcedure.input(z.object({ source: z.string().min(1).max(5000) }).strict()).mutation(({ ctx, input }) => inspectDigitalHumanNarration(String(ctx.user.id), input.source)),
  quoteOmni: adminProcedure.input(digitalHumanOmniInputSchema).mutation(({ ctx, input }) => quoteDigitalHumanOmni(ctx.user.id, input)),
  startOmni: adminProcedure.input(digitalHumanOmniSubmitSchema).mutation(({ ctx, input }) => queueDigitalHumanOmni(ctx.user.id, input)),
  getOmni: adminProcedure.input(z.object({ requestId: z.string().uuid() }).strict()).query(({ ctx, input }) => getDigitalHumanOmni(ctx.user.id, input.requestId)),
  queueProduction: protectedProcedure.input(digitalHumanProductionRequestSchema).mutation(({ ctx, input }) => queueDigitalHumanProduction(ctx.user.id, input)),
  getProduction: protectedProcedure.input(z.object({ requestId: z.string().uuid() }).strict()).query(({ ctx, input }) => getDigitalHumanProduction(ctx.user.id, input.requestId)),
  listBackups: protectedProcedure.query(({ ctx }) => digitalHumanBackups.list(ctx.user.id)),
  createBackup: protectedProcedure.input(z.object({ expectedGeneration: z.string().regex(/^\d+$/), requestId: z.string().uuid(), localDraft: digitalHumanDraftSchema.optional() }).strict())
    .mutation(({ ctx, input }) => digitalHumanBackups.create(ctx.user.id, { ...input, reason: input.localDraft ? "local-copy" : "manual" })),
  advanceBackup: protectedProcedure.input(z.object({ id: digitalHumanBackupIdSchema }).strict())
    .mutation(({ ctx, input }) => digitalHumanBackups.advance(ctx.user.id, input.id)),
  restoreBackup: protectedProcedure.input(z.object({ id: digitalHumanBackupIdSchema, expectedGeneration: z.string().regex(/^\d+$/) }).strict())
    .mutation(async ({ ctx, input }) => {
      try { return await digitalHumanBackups.restore(ctx.user.id, input.id, input.expectedGeneration); }
      catch (e) { throw new TRPCError({ code: e instanceof DigitalHumanDraftConflict ? "CONFLICT" : "SERVICE_UNAVAILABLE", message: e instanceof Error ? e.message : "云端回填未完成" }); }
    }),
  getDraft: protectedProcedure.query(({ ctx }) => readDigitalHumanCloudDraft(ctx.user.id)),
  saveDraft: protectedProcedure.input(z.object({ draft: digitalHumanDraftSchema, expectedGeneration: z.string().regex(/^\d+$/) }).strict())
    .mutation(async ({ ctx, input }) => {
      try { return await writeDigitalHumanCloudDraft(ctx.user.id, input.draft, input.expectedGeneration); }
      catch (e) { throw new TRPCError({ code: e instanceof DigitalHumanDraftConflict ? "CONFLICT" : "SERVICE_UNAVAILABLE", message: e instanceof Error ? e.message : "数字人稿件保存失败" }); }
    }),
  // 2026-12-21：3D 建模对一般登录用户开放；只读查回本人回执（任务模块按 userId 校验归属）
  getModel: protectedProcedure
    .input(z.object({ taskId: z.string().trim().min(8).max(100) }))
    .query(({ ctx, input }) =>
      readExistingManhua3dTask(input.taskId, ctx.user.id)
    ),
  getExistingWorld: adminProcedure
    .input(
      z.object({
        sceneRef: z.string().trim().min(1).max(160),
        sourceVersion: z.string().trim().min(1).max(4096),
        model: z.enum(MANHUA_WORLD_3D_MODEL_ENUM),
        textPrompt: z.string().max(2000),
      })
    )
    .query(({ ctx, input }) =>
      findExistingManhuaWorldImageTask({
        userId: ctx.user.id,
        sceneRef: input.sceneRef,
        sourceVersion: input.sourceVersion,
        model: resolveManhuaWorldSubmitModel(input.model, ctx.user),
        prompt: { type: "image", isPano: false, textPrompt: input.textPrompt },
      })
    ),
  getExistingModel: protectedProcedure
    .input(
      z.object({
        assetRef: z.string().trim().min(1).max(160),
        sourceVersion: z.string().trim().min(1).max(4096),
      })
    )
    .query(({ ctx, input }) =>
      findExistingManhua3dImageTask({ userId: ctx.user.id, ...input })
    ),
  getScene: protectedProcedure
    .input(z.object({ requestId: z.string().uuid() }))
    .query(({ ctx, input }) =>
      getDigitalHumanScene(ctx.user.id, input.requestId)
    ),
  createScene: protectedProcedure
    .input(digitalHumanSceneInputSchema)
    .mutation(({ ctx, input }) => queueDigitalHumanScene(ctx.user.id, input)),
});
