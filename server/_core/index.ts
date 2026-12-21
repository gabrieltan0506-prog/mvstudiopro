import { registerStaticSiteVideos } from "../routers/staticSiteVideos";
import { registerStaticSiteWorlds } from "../routers/staticSiteWorlds";
import { startTopicDigestScheduler, stopTopicDigestScheduler } from "../services/topicDigest.js";
import { apiCorsMiddleware, applyApiCors, isAllowedCorsOrigin } from "./apiCors";
import {registerManhuaStageWorldBridge} from "../services/manhuaStageWorldBridge";
import { registerCreativeVoice } from "../routers/creativeVoice";
import { registerManhuaTemplateCatalogStream } from "../routers/manhuaTemplateCatalogStream";
import { startRuntimeMemorySampling } from "../services/runtimeMemory";
import "dotenv/config";
import { resolveJobWorkerRole } from "../jobs/workerRole.js";
// 必须在任何图像处理模块之前载入：全局限制 sharp/libvips 内存（0911 OOM 事故）
import "./sharpLimits.js";
import { registerFileConversionTransfer } from "../routers/fileConversionTransfer";
import { registerGcsTransfer } from "../routers/gcsTransfer";
import { registerArtMotionEvidence } from "../services/artMotionEvidence";
import express from "express";
import { registerPhotoTemporaryMedia } from "../routers/photoTemporaryMedia";
import { createServer } from "http";
import net from "net";
import { nanoid } from "nanoid";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerOAuthRoutes } from "./oauth";
import { registerManhuaAdvisorStream } from "../routers/manhuaAdvisorStream";
import { registerBaziDiagnosisStream } from "../routers/baziStream";
import { registerBaziMatchStream } from "../routers/baziMatchStream";
import { appRouter } from "../routers";
import uploadRouter from "../upload";
import manhuaLocalVideoUploadRouter from "../manhuaLocalVideoUpload.js";
import { registerStripeWebhook } from "../stripe-webhook";
import { sweepOrphanNativeDeepReadClaimsOnStartup } from "../services/manhuaNativeDeepReadClaimAdmin";
import { createContext } from "./context";
import { resolveManhuaAssembleAccess, hasCurrentManhuaAssembleBillingContract } from "../services/manhuaAssembleAccess.js";
import { serveStatic, setupVite } from "./vite";
import {
  createJob,
  createManhuaLearnJobWithAdmission,
  findActiveManhuaTemplateLearnJobForSource,
  getJobById,
  hideManhuaTemplateLearnSeriesForUser,
  clearManhuaTemplateLearnJobsExceptSeriesForUser,
  isGrowthCampAnalyzeJobRecord,
  isManhuaTemplateLearnJobRecord,
  recoverInterruptedManhuaBgmJobsOnStartup,
  recoverInterruptedManhuaTemplateLearnJobsOnStartup,
  listManhuaTemplateLearnJobsForUser,
  requestManhuaTemplateLearnEpisodeSkip,
  requestManhuaTemplateLearnJobCancel,
  type JobType,
} from "../jobs/repository";
import {
  processGrowthAnalyzeJobsOnce,
  processJobsOnce,
  processManhuaLearnJobsOnce,
  abortRunningManhuaLearnJob,
  startJobWorker,
  MANHUA_LEARN_JOB_WORKER_CONCURRENCY,
} from "../jobs/runner";
import { startStaleJobsReaper } from "../jobs/staleJobsReaper";
import { getProviderDiagnostics, getProviderDiagnosticsFallback } from "../services/provider-diagnostics";
import { getTierProviderChain, resolveUserTier } from "../services/tier-provider-routing";
import { getSupervisorAllowlist, resolveSiteOwnerOnlyAllowed } from "../services/access-policy";
import { shapeManhuaJobOutputForViewer } from "../services/manhuaNativeModelReceiptAccess";
import { warnLegacyKlingEnvIgnored } from "../config/klingCn";
import { isKlingRetired } from "../../shared/klingRetired";
import { isKlingJobAction, klingRetiredBody, KLING_RETIRED_HTTP_STATUS } from "../kling/retired";
import { registerAuthApiRoutes } from "../routers/authApi";
import { registerSmsAuthRoutes } from "../routers/smsAuth";
import { registerSpeechApiRoutes } from "../routers/speechApi";
import { registerEnterpriseAgentUploadRoutes } from "../routers/enterpriseAgentUpload";
import { registerManhuaAgentBridgeHttpRoutes } from "../routers/manhuaAgentBridgeHttp";
import { registerWeixinChannelsCollectorHttpRoutes } from "../routers/weixinChannelsCollectorHttp";
import { registerSupervisorSessionRoutes } from "../routers/supervisorSession";
import { saveVideoShortLink } from "../services/video-short-links";
import { bootstrapGrowthTrendScheduler } from "../growth/trendScheduler";
import { startVercelPreviewScheduler, stopVercelPreviewScheduler } from "../ops/vercelPreviewScheduler";
import workflowJobsHandler from "../../api/jobs";
import blobPutImageHandler from "../../api/blob-put-image";
import exportHandler from "../../api/export";
import googleHandler from "../../api/google";
import klingImageHandler from "../../api/kling-image";
import {
  CREATIVE_NANO_IMAGE_ACTION,
} from "../../shared/creativeNanoImageJobInput";
import { hasSupervisorRole, isLegacyUnbilledKlingJobAction } from "../../shared/internalMediaEndpointPolicy";

function isGrowthTrendSchedulerDisabled() {
  const raw = String(process.env.DISABLE_GROWTH_TREND_SCHEDULER || "").trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes" || raw === "on";
}

function buildRoutingMap() {
  return {
    free: {
      image: getTierProviderChain("free", "image"),
      video: getTierProviderChain("free", "video"),
      text: getTierProviderChain("free", "text"),
    },
    beta: {
      image: getTierProviderChain("beta", "image"),
      video: getTierProviderChain("beta", "video"),
      text: getTierProviderChain("beta", "text"),
    },
    paid: {
      image: getTierProviderChain("paid", "image"),
      video: getTierProviderChain("paid", "video"),
      text: getTierProviderChain("paid", "text"),
    },
    supervisor: {
      image: getTierProviderChain("supervisor", "image"),
      video: getTierProviderChain("supervisor", "video"),
      text: getTierProviderChain("supervisor", "text"),
    },
  };
}

function isPortAvailable(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const server = net.createServer();
    server.listen(port, () => {
      server.close(() => resolve(true));
    });
    server.on("error", () => resolve(false));
  });
}

async function findAvailablePort(startPort: number = 3000): Promise<number> {
  for (let port = startPort; port < startPort + 20; port++) {
    if (await isPortAvailable(port)) {
      return port;
    }
  }
  throw new Error(`No available port found starting from ${startPort}`);
}

async function runAutoMigrations() {
  try {
    const { getDb } = await import("../db");
    const db = await getDb();
    if (!db) return;

    // 内测码系统表（幂等，IF NOT EXISTS 安全重跑）
    const { sql } = await import("drizzle-orm");
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS \`beta_invite_codes\` (
        \`id\`         INT AUTO_INCREMENT PRIMARY KEY,
        \`code\`       VARCHAR(20) NOT NULL UNIQUE,
        \`credits\`    INT NOT NULL DEFAULT 200,
        \`max_uses\`   INT NOT NULL DEFAULT 1,
        \`used_count\` INT NOT NULL DEFAULT 0,
        \`created_by\` INT NOT NULL,
        \`note\`       VARCHAR(120),
        \`expires_at\` TIMESTAMP NULL,
        \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS \`beta_code_usages\` (
        \`id\`              INT AUTO_INCREMENT PRIMARY KEY,
        \`code_id\`         INT NOT NULL,
        \`user_id\`         INT NOT NULL,
        \`credits_awarded\` INT NOT NULL,
        \`redeemed_at\`     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY \`uq_code_user\` (\`code_id\`, \`user_id\`)
      )
    `);
    console.log("[AutoMigrate] beta_invite_codes & beta_code_usages: OK");

    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS \`user_feedback\` (
        \`id\`              INT AUTO_INCREMENT PRIMARY KEY,
        \`userId\`          INT NOT NULL,
        \`subject\`         VARCHAR(200) NOT NULL,
        \`message\`         TEXT NOT NULL,
        \`status\`          ENUM('pending','adopted','dismissed') NOT NULL DEFAULT 'pending',
        \`creditsAwarded\`  INT NULL,
        \`adoptedAt\`       TIMESTAMP NULL,
        \`adoptedBy\`        INT NULL,
        \`adminNote\`       VARCHAR(500) NULL,
        \`createdAt\`       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
    console.log("[AutoMigrate] user_feedback: OK");
  } catch (err) {
    console.warn("[AutoMigrate] skipped (non-fatal):", err instanceof Error ? err.message : err);
  }
}

async function startServer() {
  warnLegacyKlingEnvIgnored();
  void runAutoMigrations();

  const app = express();
  // Fly / Vercel 反代在最前層；開啟後 req.hostname 才會跟使用者的公開域名一致（登入 Set-Cookie 的 Domain 才推斷得對）
  app.set("trust proxy", 1);
  const server = createServer(app);
  registerCreativeVoice(server);
  // PDF：Deep Research Max 全链路可逼近 1h；须略大于 routers PDF_PROXY_FETCH_TIMEOUT_MS。
  server.setTimeout(3_450_000);
  server.keepAliveTimeout = 3_455_000;
  server.headersTimeout = 3_460_000;
  // Stripe webhook MUST be registered BEFORE express.json() for signature verification
  registerStripeWebhook(app);
  // 视频分块入口先鉴权并自行限制请求体，不能经过通用大 JSON 解析器。
  app.use(manhuaLocalVideoUploadRouter);
  // Keep JSON/urlencoded limits aligned with larger creator uploads and long debug payloads.
  // Global CORS middleware for all API routes
  registerStaticSiteVideos(app);
  registerStaticSiteWorlds(app);
  app.use("/api", apiCorsMiddleware);
  registerFileConversionTransfer(app);
  registerGcsTransfer(app);
  registerArtMotionEvidence(app);
  registerManhuaStageWorldBridge(app);
  app.use(express.json({ limit: "650mb" }));
  app.use(express.urlencoded({ limit: "650mb", extended: true }));

  // OAuth callback under /api/oauth/callback
  registerOAuthRoutes(app);
  // File upload
  app.use(uploadRouter);
  registerAuthApiRoutes(app);
  registerManhuaAdvisorStream(app);
  registerBaziDiagnosisStream(app);
  registerBaziMatchStream(app);
  registerManhuaTemplateCatalogStream(app);
  registerPhotoTemporaryMedia(app);
  registerSmsAuthRoutes(app);
  registerSpeechApiRoutes(app);
  registerEnterpriseAgentUploadRoutes(app);
  registerManhuaAgentBridgeHttpRoutes(app);
  registerWeixinChannelsCollectorHttpRoutes(app);
  registerSupervisorSessionRoutes(app);

  app.all("/api/blob-put-image", async (req, res) => {
    return blobPutImageHandler(req as any, res as any);
  });

  app.all("/api/export", async (req, res) => {
    return exportHandler(req as any, res as any);
  });

  app.all("/api/google", async (req, res) => {
    return googleHandler(req as any, res as any);
  });

  app.all("/api/kling-image", async (req, res) => {
    return klingImageHandler(req as any, res as any);
  });

  app.all("/api/jobs", async (req, res) => {
    const op = typeof req.query?.op === "string" ? req.query.op.trim() : "";
    if (op) {
      return workflowJobsHandler(req as any, res as any);
    }

    if (req.method !== "POST") {
      return res.status(405).json({ error: "Method not allowed" });
    }

    try {
      const { type, input, userId } = (req.body ?? {}) as {
        type?: JobType;
        input?: unknown;
        userId?: string;
      };

      if (type !== "video" && type !== "image" && type !== "audio") {
        return res.status(400).json({ error: "Invalid job type" });
      }
      if (!input || typeof input !== "object") {
        return res.status(400).json({ error: "input is required" });
      }
      const inputRecord = input as Record<string, unknown>;

      const ctx = await createContext({ req: req as any, res: res as any } as any);
      let resolvedUserId = "public";
      if (typeof userId === "string" && userId.trim()) {
        if (!ctx.user) {
          return res.status(401).json({ error: "Unauthorized" });
        }
        if (String(ctx.user.id) !== userId && ctx.user.openId !== userId) {
          return res.status(403).json({ error: "Forbidden" });
        }
        resolvedUserId = userId;
      } else if (ctx.user) {
        resolvedUserId = String(ctx.user.id ?? ctx.user.openId);
      }

      const action = typeof (input as any).action === "string" ? String((input as any).action) : "";
      if (action === "manhua_assemble_final") {
        const access = resolveManhuaAssembleAccess({ user: ctx.user, claimedUserId: userId, type });
        if (!access.ok) return res.status(access.status).json({ error: access.error });
        if (!hasCurrentManhuaAssembleBillingContract(inputRecord.params)) {
          return res.status(409).json({ error: "合成计费协议已更新，请刷新页面后重新确认，未重复扣费" });
        }
        resolvedUserId = access.userId;
      }
      if (action === "canvas_gpt_image2" || action === CREATIVE_NANO_IMAGE_ACTION) {
        /**
         * 五审 P0-2:这条队列调用付费 GPT-Image-2,曾允许匿名(public)入队+客户端
         * chargeOnServer 决定收费,省略两者即可免费打上游。现一律要求已登录的
         * 正整数用户,且 userId 只信会话——客户端 body 里的 userId 只做一致性校验,
         * 不做身份来源。
         */
        if (!ctx.user || !Number.isFinite(Number(ctx.user.id)) || Number(ctx.user.id) <= 0) {
          return res.status(401).json({ error: "请先登录后再生成图片" });
        }
        if (type !== "image") {
          return res.status(400).json({ error: `${action} only supports image jobs` });
        }
        resolvedUserId = String(ctx.user.id);
      }
      if (isKlingJobAction(action) && isKlingRetired()) {
        // 可灵停用（方案 A）：新建可灵任务一律 410，不入队、不扣费、不打上游。
        return res.status(KLING_RETIRED_HTTP_STATUS).json(klingRetiredBody());
      }
      if (action === "nano_image" || action === "kling_image") {
        /**
         * 旧通用图片 action 没有服务端计费，且当前没有正式前端调用方。只留给监管探针；
         * 普通用户必须走有固定价格和持久账本的产品 action，不能从队列旁路白打上游。
         */
        if (!ctx.user) {
          return res.status(401).json({ error: "请先登录后再生成图片" });
        }
        if (!hasSupervisorRole(ctx.user.role)) {
          return res.status(403).json({ error: "legacy_image_job_requires_supervisor" });
        }
        if (type !== "image") {
          return res.status(400).json({ error: `${action} only supports image jobs` });
        }
        resolvedUserId = String(ctx.user.id);
      }
      if (action === "manhua_template_learn") {
        if (!ctx.user) {
          return res.status(401).json({ error: "请先登录后再学节奏" });
        }
        const {
          resolvePlatformSupervisorOpsAllowed,
          resolveSiteOwnerOnlyAllowed,
        } = await import("../services/access-policy");
        if (!resolvePlatformSupervisorOpsAllowed(ctx.user, ctx.supervisorSession)) {
          return res.status(403).json({ error: "学节奏为监管专用（视频音频学习有模型成本）" });
        }
        resolvedUserId = String(ctx.user.id);
        const learnParams = (input as any)?.params || {};
        if (learnParams.nativeDeepReadConfirmed !== true || learnParams.refreshPreviewFrames === true) {
          return res.status(400).json({ error: "旧抽帧学习已停用；请重新预览并确认原生视频音频学习，历史结果仍可查看。", code: "MANHUA_LEGACY_LEARNING_RETIRED" });
        }
        if (learnParams.operation === "aggregate_series") return res.status(400).json({ error: "学习只生成分集结果，不再生成额外系列模板" });
        const importedGcsUri = String(learnParams.gcsUri || "").trim();
        const {
          hasNativeDeepReadJobFields,
          parseNewNativeDeepReadJobConfirmation,
          NATIVE_DEEP_READ_RETIRED_SERIES_RESUME_ZH,
        } = await import("../../shared/manhuaNativeDeepReadJob.js");
        const hasNativeFields = hasNativeDeepReadJobFields(learnParams);
        if (hasNativeFields) {
          if (!resolveSiteOwnerOnlyAllowed(ctx.user)) {
            return res.status(403).json({ error: "原生精读发车仅限站点拥有者" });
          }
          try {
            const { readManhuaLearnExtraSourceHosts } = await import(
              "../services/manhuaLearn0996Source.js"
            );
            // 续学：已入库 / 在途的系列按其保存的模型续学；系列是否真已入库由服务端核实，不信客户端声明。
            const { resolveStoredManhuaNativeResumeSeriesKey } = await import("../services/manhuaTemplateLearnService.js");
            const storedSeriesKey = await resolveStoredManhuaNativeResumeSeriesKey(learnParams);
            const confirmation = parseNewNativeDeepReadJobConfirmation(learnParams, {
              extraSourceHosts: readManhuaLearnExtraSourceHosts(),
              storedSeriesKey,
            });
            // 只把核实过的系列键留给 worker 做续学绑定；未核实的声明不落任务参数。
            if (storedSeriesKey) learnParams.nativeResumeSeriesKey = storedSeriesKey;
            else delete learnParams.nativeResumeSeriesKey;
            learnParams.nativeReadModel = confirmation.readModel;
            if (learnParams.localVideoUploadId !== undefined) {
              const { parseManhuaLocalVideoSourceRef } = await import("../../shared/manhuaLocalVideoUpload.js");
              const source = parseManhuaLocalVideoSourceRef(confirmation.url);
              if (source?.userId !== resolvedUserId) {
                return res.status(403).json({ error: "上传来源不属于当前账号" });
              }
              // 仅重新整形复用原任务 JSON，由下方本人同源任务门禁验证；不依赖原视频仍在盘上。
              if (!confirmation.structuringOnly) {
                const { resolveOwnedManhuaLocalVideoUpload } = await import("../services/manhuaLocalVideoUploadService.js");
                const uploaded = await resolveOwnedManhuaLocalVideoUpload({
                  userId: resolvedUserId,
                  uploadId: String(learnParams.localVideoUploadId),
                });
                if (confirmation.url !== uploaded.sourceRef) {
                  return res.status(400).json({ error: "上传来源与已完成文件不一致，请重新选择已上传视频" });
                }
                learnParams.fileName = uploaded.fileName;
              }
              // 同源并发门禁必须使用核验后的身份，不能由客户端另填去重键绕过。
              learnParams.dedupeKey = confirmation.url;
            }
            if (confirmation.structuringOnly) {
              const { getJobByIdStrict } = await import("../jobs/repository.js");
              const { assertNativeStructuringPreviousJob } = await import("../../shared/manhuaNativeStructuringOnly.js");
              assertNativeStructuringPreviousJob({ confirmation, userId: resolvedUserId,
                previousJob: await getJobByIdStrict(confirmation.structuringPreviousJobId!), extraSourceHosts: readManhuaLearnExtraSourceHosts() });
            }
          } catch (error) {
            // 站长 2026-12-17 Q1：被取代型号系列（-g38f）续学的拒因原样回给前端（不含模型名），提示另起新学习。
            if (error instanceof Error && error.message === NATIVE_DEEP_READ_RETIRED_SERIES_RESUME_ZH) {
              return res.status(400).json({ error: error.message });
            }
            return res.status(400).json({ error: "原生精读确认参数不完整或相互冲突" });
          }
        }
        if (importedGcsUri) {
          const [{ getGcsBucketName }, { isOwnedManhuaLearnImportGcsUri }] = await Promise.all([
            import("../services/gcs"),
            import("../../shared/manhuaLearnVideoSegments.js"),
          ]);
          if (!isOwnedManhuaLearnImportGcsUri({
            gcsUri: importedGcsUri,
            bucket: getGcsBucketName(),
            userId: ctx.user.id,
          })) {
            return res.status(403).json({ error: "手动导入视频不属于当前用户" });
          }
        }
      }
      if (action === "growth_analyze_video" || action === "growth_analyze_images") {
        // 审查必须修（P0·租户边界）：公共 job 主链曾允许匿名 "public" 入队 +
        // 任意 gs:// 让服务账号代读 + NaN userId 免扣费。收紧为须真实登录数字 id；
        // gcsUri 归属在 worker 层按本人前缀二次校验（入队校验可被绕，worker 是终闸）。
        if (!ctx.user || !Number.isFinite(Number(ctx.user.id)) || Number(ctx.user.id) <= 0) {
          return res.status(401).json({ error: "请先登录后再提交分析" });
        }
        resolvedUserId = String(ctx.user.id);
      }
      if (isLegacyUnbilledKlingJobAction(action)) {
        /**
         * 旧可灵视频 action（文生/图生/分镜/动作迁移/对口型）没有服务端计费，也没有正式前端调用方，
         * 曾可匿名入队直打付费上游。同旧图片 action：只留给监管探针。
         */
        if (!ctx.user) {
          return res.status(401).json({ error: "请先登录后再生成视频" });
        }
        if (!hasSupervisorRole(ctx.user.role)) {
          return res.status(403).json({ error: "legacy_video_job_requires_supervisor" });
        }
        resolvedUserId = String(ctx.user.id);
      }
      /**
       * 终闸：这条队列的 video/image/audio 任务都会打付费上游，一律不收匿名（"public"）入队 ——
       * 上面按 action 的专门校验可能漏掉新增或历史 action（如音乐生成曾可匿名免费出歌）。
       */
      if (resolvedUserId === "public") {
        if (ctx.authUnavailable) {
          return res.status(503).json({ error: "Auth store unavailable, retry" });
        }
        return res.status(401).json({ error: "请先登录后再提交任务" });
      }
      const provider =
        type === "audio"
          ? "suno"
          : action === "manhua_assemble_final"
          ? "manhua-assemble"
          : action === "manhua_template_learn"
          ? "manhua-template-learn"
          : type === "video"
          ? "kling-cn"
          : action === "nano_image"
          ? "nano"
          : action === CREATIVE_NANO_IMAGE_ACTION
          ? "vertex-nano-banana-2"
          : action === "canvas_gpt_image2"
          ? "openai-gpt-image-2"
          : "kling-cn";

      if (action === "manhua_template_learn") {
        const params = (input as any)?.params || {};
        // 同一来源不并行：原生确认码只决定本次计划，不应绕过来源级并发门禁。
        const sourceKey = String(params.dedupeKey || params.gcsUri || params.url || "").trim();
        if (sourceKey) {
          const active = await findActiveManhuaTemplateLearnJobForSource(resolvedUserId, sourceKey);
          if (active) {
            const currentParams = params as Record<string, unknown>;
            const activeInput = active.input && typeof active.input === "object" && !Array.isArray(active.input)
              ? active.input as Record<string, unknown>
              : {};
            const activeParams = activeInput.params && typeof activeInput.params === "object" && !Array.isArray(activeInput.params)
              ? activeInput.params as Record<string, unknown>
              : {};
            const {
              MANHUA_NATIVE_DEEP_READ_ACTIVE_PARAMS_CONFLICT_CODE,
              hasNativeDeepReadJobFields,
              parseNativeDeepReadJobConfirmation,
              sameNativeDeepReadJobConfirmation,
            } = await import("../../shared/manhuaNativeDeepReadJob.js");
            const currentNative = hasNativeDeepReadJobFields(currentParams);
            const activeNative = hasNativeDeepReadJobFields(activeParams);
            let sameConfirmedPlan = currentNative === activeNative;
            // 0903 双模型对照例外：同一来源、其余确认参数全同、只有读片模型不同
            // （3.1 Pro vs 3.8 Flash 对照学）→ 自动放行为新任务排队，不判冲突。
            let onlyReadModelDiffers = false;
            if (currentNative && activeNative) {
              try {
                const { readManhuaLearnExtraSourceHosts } = await import(
                  "../services/manhuaLearn0996Source.js"
                );
                const options = { extraSourceHosts: readManhuaLearnExtraSourceHosts() };
                const current = parseNativeDeepReadJobConfirmation(currentParams, options);
                const activeConf = parseNativeDeepReadJobConfirmation(activeParams, options);
                sameConfirmedPlan = sameNativeDeepReadJobConfirmation(current, activeConf);
                onlyReadModelDiffers = !sameConfirmedPlan
                  && current.readModel !== activeConf.readModel
                  && sameNativeDeepReadJobConfirmation(
                    { ...current, readModel: activeConf.readModel },
                    activeConf,
                  );
              } catch {
                sameConfirmedPlan = false;
              }
            } else if (sameConfirmedPlan && currentNative) {
              sameConfirmedPlan = false;
            }
            if (!sameConfirmedPlan && !onlyReadModelDiffers) {
              return res.status(409).json({
                code: MANHUA_NATIVE_DEEP_READ_ACTIVE_PARAMS_CONFLICT_CODE,
                error: "同一来源已有使用另一组确认参数的任务；已保留原任务，未用旧 jobId 冒充本次设置。请先停止原任务后再提交。",
              });
            }
            if (sameConfirmedPlan) {
              void processManhuaLearnJobsOnce().catch(() => {});
              return res.status(200).json({
                jobId: active.id,
                status: active.status,
                reused: true,
                reuseMatch: currentNative ? "native_confirmation" : "source_only",
              });
            }
            // onlyReadModelDiffers：不复用旧 jobId，继续向下正常建新任务（串行排队）
          }
        }
      }

      // 旧客户端可能仍把监管密钥塞进 params；鉴权已改走 HttpOnly 会话，落库前必须剥掉，
      // 不能让历史兼容流把明文密钥写进 jobs 表或后续列表响应。
      let persistedInput = input;
      if (action === "manhua_template_learn") {
        const rawParams = inputRecord.params && typeof inputRecord.params === "object" && !Array.isArray(inputRecord.params)
          ? inputRecord.params as Record<string, unknown>
          : {};
        const { supervisorToken: _legacySecret, ...safeParams } = rawParams;
        persistedInput = { ...inputRecord, params: safeParams };
      }

      const jobId = nanoid(16);
      await (action === "manhua_template_learn" ? createManhuaLearnJobWithAdmission : createJob)({
        id: jobId,
        userId: resolvedUserId,
        type,
        provider,
        input: persistedInput,
      });

      void processJobsOnce().catch(() => {});
      if (action === "growth_analyze_video" || action === "growth_analyze_images") {
        void processGrowthAnalyzeJobsOnce().catch(() => {});
      }
      if (action === "manhua_template_learn") {
        void processManhuaLearnJobsOnce().catch(() => {});
      }

      return res.status(200).json({ jobId, status: "queued" });
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && error.code === "MANHUA_LEARN_CAPACITY_FULL") {
        return res.status(409).json({ error: error instanceof Error ? error.message : "学习并发已满", code: "MANHUA_LEARN_CAPACITY_FULL" });
      }
      console.error("[Jobs] POST /api/jobs failed:", error);
      return res.status(500).json({
        error: "Failed to create job",
        detail: error instanceof Error ? error.message : String(error),
      });
    }
  });

  // 博客媒体:桶是私有的,静态博客页不能写死会过期的签名链接。
  // 固定站内地址 → 请求时现签短时读链接 302 跳转;拖动进度由 GCS 原生 Range/206 承担。
  app.get("/api/blog-media/:file", async (req, res) => {
    try {
      const file = String(req.params.file || "");
      // 白名单:仅普通文件名的 mp4,防路径穿越/防签任意对象
      if (!/^[A-Za-z0-9_.-]+\.mp4$/.test(file) || file.includes("..")) {
        return res.status(404).json({ error: "not found" });
      }
      const { signGcsObjectPathV4ReadUrl, getGcsBucketName } = await import("../services/gcs");
      const url = signGcsObjectPathV4ReadUrl(getGcsBucketName(), `blog-media/dual-engine-night/${file}`, 3600);
      res.setHeader("Cache-Control", "private, max-age=0");
      return res.redirect(302, url);
    } catch (error) {
      console.error("[BlogMedia] sign failed:", error);
      return res.status(404).json({ error: "not found" });
    }
  });

  // 画布生成图媒体:成图永久镜像在私有桶 generated/ 前缀下,快照里存本路由的固定地址,
  // 请求时现签短时读链 302 跳转——根治「备份里的七天签名链过期=图消失」(2026-08-20 用户回填丢图案)。
  /**
   * 鉴权模型(P0 审查修复):①必须登录;②对象必须出现在**请求者本人**的云端画布快照里
   * (所有权按引用判定,带 60s 内存缓存)。generated/ 前缀还有其他功能的产物,
   * 任何"任意已登录用户可续签任意路径"的口子都不留。
   */
  app.get(/^\/api\/canvas-media\/(.+)$/, async (req, res) => {
    try {
      const objectPath = decodeURIComponent(String(req.params[0] || ""));
      const { sdk } = await import("./sdk");
      const user = await sdk.authenticateRequest(req as any, { silentMissing: true }).catch(() => null);
      const userId = Number((user as any)?.id);
      if (!Number.isFinite(userId) || userId <= 0) {
        return res.status(401).json({ error: "unauthorized" });
      }
      // 所有权判定与 worker 同源同尺(server/services/canvasMediaOwnership.ts,三审 P0-3)
      const { verifyCanvasMediaOwnership } = await import("../services/canvasMediaOwnership");
      if (!(await verifyCanvasMediaOwnership(userId, objectPath))) {
        return res.status(403).json({ error: "forbidden" });
      }
      const { signGcsObjectPathV4ReadUrl, getGcsBucketName } = await import("../services/gcs");
      const url = signGcsObjectPathV4ReadUrl(getGcsBucketName(), objectPath, 3600);
      res.setHeader("Cache-Control", "private, max-age=0");
      // Authenticated JSON read URL avoids credentialed cross-origin fetch redirects.
      if (req.query.format === "json") return res.json({ url });
      return res.redirect(302, url);
    } catch (error) {
      console.error("[CanvasMedia] sign failed:", error);
      return res.status(404).json({ error: "not found" });
    }
  });

  // 白模预览与分层下载统一经 Fly 中转，避免中国网络直连 GCS 失败。
  // 对象地址只从本人已成功任务回执读取；客户端不能提交任意 gs://。
  app.get("/api/manhua-previs-media/:jobId/:asset", async (req, res) => {
    try {
      res.setHeader("Cache-Control", "private, no-store, max-age=0");
      const jobId = String(req.params.jobId || "");
      const asset = String(req.params.asset || "");
      if (!/^prv_[a-f0-9]{48}$/.test(jobId) || (asset !== "preview" && asset !== "layers" && asset !== "scene" && asset !== "animation" && asset !== "animation-frames")) {
        return res.status(404).json({ error: "not found" });
      }
      const ctx = await createContext({ req: req as any, res: res as any } as any);
      const userId = Number(ctx.user?.id);
      if (!Number.isFinite(userId) || userId <= 0) {
        if (ctx.authUnavailable) return res.status(503).json({ error: "Auth store unavailable, retry" });
        return res.status(401).json({ error: "Unauthorized" });
      }
      const { getJobByIdStrict } = await import("../jobs/repository.js");
      const { resolveManhuaPrevisMedia } = await import("../services/manhuaPrevisMedia.js");
      const source = resolveManhuaPrevisMedia(
        await getJobByIdStrict(jobId),
        userId,
        asset,
      );
      if (!source) return res.status(404).json({ error: "not found" });
      const range = String(req.headers.range || "").trim();
      if (range && !/^bytes=\d*-\d*$/.test(range)) {
        return res.status(416).end();
      }
      const { signGsUriV4ReadUrl } = await import("../services/gcs.js");
      const upstream = await fetch(signGsUriV4ReadUrl(source.gcsUri, 300), {
        headers: range ? { Range: range } : undefined,
      });
      if (!upstream.ok && upstream.status !== 206) {
        await upstream.body?.cancel().catch(() => {});
        return res.status(upstream.status === 416 ? 416 : 502).json({ error: "media unavailable" });
      }
      res.status(upstream.status);
      for (const header of ["content-length", "content-range", "accept-ranges", "etag", "last-modified"] as const) {
        const value = upstream.headers.get(header);
        if (value) res.setHeader(header, value);
      }
      res.setHeader("Content-Type", upstream.headers.get("content-type") || source.contentType);
      res.setHeader("Content-Disposition", `${asset === "preview" ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(source.fileName)}`);
      if (!upstream.body) return res.end();
      const { Readable } = await import("node:stream");
      Readable.fromWeb(upstream.body as any).on("error", () => res.destroy()).pipe(res);
    } catch (error) {
      console.error("[ManhuaPrevisMedia] proxy failed:", error);
      if (!res.headersSent) return res.status(503).json({ error: "media temporarily unavailable" });
      return res.destroy();
    }
  });

  // 音轨试听经 Fly 临时盘中转；客户端只提交已登记的 gs:// 身份，服务端逐次验主。
  app.get("/api/manhua-audio-media", async (req, res) => {
    try {
      const ctx = await createContext({ req: req as any, res: res as any } as any);
      const userId = Number(ctx.user?.id);
      if (!Number.isFinite(userId) || userId <= 0) {
        return res.status(ctx.authUnavailable ? 503 : 401).json({ error: "unauthorized" });
      }
      const uri = typeof req.query.gcsUri === "string" ? req.query.gcsUri : "";
      if (uri.length > 512 || !/^gs:\/\/[^/]+\/.+\.(?:mp3|wav|m4a|aac|ogg|opus)$/i.test(uri)) {
        return res.status(404).json({ error: "not found" });
      }
      const { resolveRegisteredPostProdMediaSource } = await import("../services/postProdMediaSource.js");
      const verified = await resolveRegisteredPostProdMediaSource({ userId: String(userId), source: uri });
      const { serveManhuaAudioFromFly } = await import("../services/manhuaAudioFlyCache.js");
      await serveManhuaAudioFromFly(req, res, verified);
    } catch (error) {
      console.error("[ManhuaAudioMedia] unavailable:", error instanceof Error ? error.message : String(error));
      if (error instanceof Error && error.message === "audio source missing" && !res.headersSent) {
        return res.status(410).json({ error: "音频原件已丢失，Fly 暂存也不可用，需要重新生成" });
      }
      if (!res.headersSent) return res.status(503).json({ error: "audio temporarily unavailable" });
      res.destroy();
    }
  });

  app.get("/api/jobs/manhua-learn", async (req, res) => {
    try {
      res.setHeader("Cache-Control", "private, no-store, max-age=0");
      const ctx = await createContext({ req: req as any, res: res as any } as any);
      if (!ctx.user) return res.status(401).json({ error: "请先登录" });
      const {
        resolvePlatformSupervisorOpsAllowed,
      } = await import("../services/access-policy");
      if (!resolvePlatformSupervisorOpsAllowed(ctx.user, ctx.supervisorSession)) {
        return res.status(403).json({ error: "学节奏为监管专用" });
      }
      const ownerAllowed = resolveSiteOwnerOnlyAllowed(ctx.user);
      const pageJobId = typeof req.query.jobId === "string" ? req.query.jobId.trim() : undefined;
      const rows = await listManhuaTemplateLearnJobsForUser(String(ctx.user.id), 30, pageJobId);
      return res.status(200).json({
        // 与 worker 执行槽位同一真源；入队另受真实在途最多两部限制。
        maxConcurrent: MANHUA_LEARN_JOB_WORKER_CONCURRENCY,
        items: rows.map((job) => {
          const rawInput = job.input && typeof job.input === "object" && !Array.isArray(job.input)
            ? job.input as Record<string, unknown>
            : {};
          const rawParams = rawInput.params && typeof rawInput.params === "object" && !Array.isArray(rawInput.params)
            ? rawInput.params as Record<string, unknown>
            : {};
          const { supervisorToken: _secret, ...safeParams } = rawParams;
          const safeOutput = shapeManhuaJobOutputForViewer(job.output, ownerAllowed);
          return {
          jobId: job.id,
          status: job.status,
          input: { action: "manhua_template_learn", params: safeParams },
          output: safeOutput,
          error: job.error ?? undefined,
          createdAt: job.createdAt,
          updatedAt: job.updatedAt,
          };
        }),
      });
    } catch (error) {
      console.error("[Jobs] GET /api/jobs/manhua-learn failed:", error);
      return res.status(500).json({ error: "Failed to list manhua learn jobs" });
    }
  });

  app.post("/api/jobs/manhua-learn/:id/cancel", async (req, res) => {
    try {
      const ctx = await createContext({ req: req as any, res: res as any } as any);
      if (!ctx.user) return res.status(401).json({ error: "请先登录" });
      const { resolvePlatformSupervisorOpsAllowed } = await import("../services/access-policy");
      if (!resolvePlatformSupervisorOpsAllowed(ctx.user, ctx.supervisorSession)) {
        return res.status(403).json({ error: "学节奏为监管专用" });
      }
      const job = await requestManhuaTemplateLearnJobCancel({
        jobId: String(req.params.id || ""),
        userId: String(ctx.user.id),
      });
      if (!job) return res.status(404).json({ error: "学习任务不存在或不属于当前用户" });
      abortRunningManhuaLearnJob(job.id);
      return res.status(200).json({ jobId: job.id, status: job.status, messageZh: "已请求停止学习" });
    } catch (error) {
      console.error("[Jobs] cancel manhua learn failed:", error);
      return res.status(500).json({ error: "停止学习失败，请稍后重试" });
    }
  });

  /**
   * 读档 / 精华版派生的「终止」（0911 用户令：面板要有终止按钮）。
   * 只标记 jobs.input.cancelRequestedAt，真正收口交给 worker——它在下一次进度回调
   * （读档本就按段回调）看到就 abort 在途请求并把任务判失败。
   * 计费点在提炼返回之后，所以中途停＝一分不扣，不存在退款。
   */
  // A refresh can happen before enqueue returns an ID; cancel by the preallocated request identity.
  app.post("/api/jobs/knowledge-card/request/:requestId/cancel", async (req, res) => {
    try {
      const origin = String(req.headers.origin || "");
      if (origin && !isAllowedCorsOrigin(origin)) return res.status(403).json({ error: "无效的请求来源" });
      const ctx = await createContext({ req: req as any, res: res as any } as any);
      if (!ctx.user) return res.status(401).json({ error: "请先登录" });
      const { KNOWLEDGE_CARD_REQUEST_ID, KNOWLEDGE_CARD_PAGE_ACTIONS } = await import("../../shared/knowledgeCardPageTask");
      const requestId = String(req.params.requestId || "");
      const action = String(req.query.action || "");
      if (!KNOWLEDGE_CARD_REQUEST_ID.test(requestId) || !KNOWLEDGE_CARD_PAGE_ACTIONS.includes(action as any)) {
        return res.status(400).json({ error: "无效的读档停止请求" });
      }
      const { cancelKnowledgeCardPageRequest } = await import("../jobs/knowledgeCardPageTask");
      // reason=user：面板「停止」按钮（明确意图）；离页信标与刷新恢复不带
      const explicit = String(req.query.reason || "") === "user";
      const job = await cancelKnowledgeCardPageRequest({ userId: String(ctx.user.id), requestId, action: action as typeof KNOWLEDGE_CARD_PAGE_ACTIONS[number], explicit });
      if (!job) return res.status(503).json({ error: "暂时无法确认停止状态" });
      const { KNOWLEDGE_CARD_FOLLOW_DETACHED_MESSAGE } = await import("../jobs/knowledgeCardPageTask");
      const followDetached = "followDetached" in job && job.followDetached === true;
      const handedOff = "handedOff" in job && job.handedOff === true;
      return res.status(200).json({
        jobId: job.id, status: job.status, cancelled: Boolean((job.input as any)?.cancelRequestedAt),
        ...(followDetached ? { followDetached: true, messageZh: job.error || KNOWLEDGE_CARD_FOLLOW_DETACHED_MESSAGE } : {}),
        ...(handedOff ? { handedOff: true } : {}),
      });
    } catch (error) {
      console.error("[Jobs] cancel knowledge card page request failed:", error);
      return res.status(503).json({ error: "暂时无法确认停止状态，请稍后重试" });
    }
  });

  app.post("/api/jobs/knowledge-card/:id/cancel", async (req, res) => {
    try {
      const ctx = await createContext({ req: req as any, res: res as any } as any);
      if (!ctx.user) return res.status(401).json({ error: "请先登录" });
      const { requestPlatformJobCancel, getKnowledgeCardSettlement } = await import("../jobs/repository");
      // 跟进页（挂靠原任务）的停止：只解除本页跟进，不停原任务
      const { detachKnowledgeCardFollow, KNOWLEDGE_CARD_FOLLOW_DETACHED_MESSAGE } = await import("../jobs/knowledgeCardPageTask");
      const detached = await detachKnowledgeCardFollow({ userId: String(ctx.user.id), jobId: String(req.params.id || ""), explicit: true });
      if (detached) {
        return res.status(200).json({ jobId: detached.id, status: detached.status, cancelled: true, followDetached: true, messageZh: detached.error || KNOWLEDGE_CARD_FOLLOW_DETACHED_MESSAGE });
      }
      const job = await requestPlatformJobCancel({
        jobId: String(req.params.id || ""),
        userId: String(ctx.user.id),
        actions: ["knowledge_card_distill", "knowledge_card_derive_level"],
        queuedError: "已按你的要求停止读档（未开始执行）",
      });
      if (!job) return res.status(404).json({ error: "读档任务不存在或不属于当前用户" });
      // 已经跑完的任务：如实说「已完成，无法取消」，不许承诺「未开始计费」（复审 P2）
      if (job.status === "succeeded") {
        return res.status(200).json({
          jobId: job.id,
          status: job.status,
          cancelled: false,
          messageZh: "任务已完成，无法取消；结果与已产生的计费保留",
        });
      }
      if (getKnowledgeCardSettlement(job.output)) {
        return res.status(200).json({ jobId: job.id, status: job.status, cancelled: false,
          messageZh: "成稿已生成，正在保存结果与结算，无法取消" });
      }
      const requested = Boolean((job.input as { cancelRequestedAt?: unknown })?.cancelRequestedAt);
      return res.status(200).json({
        jobId: job.id, status: job.status, cancelled: requested,
        messageZh: requested
          ? job.status === "failed" ? "已停止读档（未开始计费）" : "已请求停止，正在收口…"
          : "任务已结束，请查看原任务结果与错误信息",
      });
    } catch (error) {
      // 复审 P2：读库失败不许伪装成 404「任务不存在」——那会让用户以为任务没了
      console.error("[Jobs] cancel knowledge card failed:", error);
      return res.status(503).json({ error: "暂时无法确认停止状态，请稍后重试或查看原任务；请勿重复提交读档" });
    }
  });

  app.post("/api/jobs/manhua-learn/:id/skip", async (req, res) => {
    try {
      const ctx = await createContext({ req: req as any, res: res as any } as any);
      if (!ctx.user) return res.status(401).json({ error: "请先登录" });
      const { resolvePlatformSupervisorOpsAllowed } = await import("../services/access-policy");
      if (!resolvePlatformSupervisorOpsAllowed(ctx.user, ctx.supervisorSession)) {
        return res.status(403).json({ error: "学节奏为监管专用" });
      }
      const job = await requestManhuaTemplateLearnEpisodeSkip({
        jobId: String(req.params.id || ""),
        userId: String(ctx.user.id),
      });
      if (!job) return res.status(409).json({ error: "当前任务尚未运行或已经结束，无法跳过本集" });
      return res.status(200).json({ jobId: job.id, status: job.status, messageZh: "已请求跳过当前集" });
    } catch (error) {
      console.error("[Jobs] skip manhua episode failed:", error);
      return res.status(500).json({ error: "跳过本集失败，请稍后重试" });
    }
  });

  app.post("/api/jobs/manhua-learn/:id/hide", async (req, res) => {
    try {
      const ctx = await createContext({ req: req as any, res: res as any } as any);
      if (!ctx.user) return res.status(401).json({ error: "请先登录" });
      const { resolvePlatformSupervisorOpsAllowed } = await import("../services/access-policy");
      if (!resolvePlatformSupervisorOpsAllowed(ctx.user, ctx.supervisorSession)) {
        return res.status(403).json({ error: "学节奏为监管专用" });
      }
      const hidden = await hideManhuaTemplateLearnSeriesForUser({
        jobId: String(req.params.id || ""),
        userId: String(ctx.user.id),
      });
      if (!hidden) return res.status(404).json({ error: "学习任务不存在或不属于当前用户" });
      hidden.runningJobIds.forEach((jobId) => abortRunningManhuaLearnJob(jobId));
      return res.status(200).json({
        hiddenCount: hidden.hiddenJobIds.length,
        hiddenJobIds: hidden.hiddenJobIds,
        messageZh: "已从列表删除；已落盘学习成果保留",
      });
    } catch (error) {
      console.error("[Jobs] hide manhua learn series failed:", error);
      return res.status(500).json({ error: "从列表删除失败，请稍后重试" });
    }
  });

  // 0903 一键清空：只留 :id 同一部剧，其余任务行真删（running 隐藏+取消）
  app.post("/api/jobs/manhua-learn/:id/clear-others", async (req, res) => {
    try {
      const ctx = await createContext({ req: req as any, res: res as any } as any);
      if (!ctx.user) return res.status(401).json({ error: "请先登录" });
      const { resolvePlatformSupervisorOpsAllowed } = await import("../services/access-policy");
      if (!resolvePlatformSupervisorOpsAllowed(ctx.user, ctx.supervisorSession)) {
        return res.status(403).json({ error: "学节奏为监管专用" });
      }
      const cleared = await clearManhuaTemplateLearnJobsExceptSeriesForUser({
        keepJobId: String(req.params.id || ""),
        userId: String(ctx.user.id),
      });
      if (!cleared) return res.status(404).json({ error: "学习任务不存在或不属于当前用户" });
      cleared.runningJobIds.forEach((jobId) => abortRunningManhuaLearnJob(jobId));
      return res.status(200).json({
        removedJobIds: cleared.removedJobIds,
        keptJobIds: cleared.keptJobIds,
        messageZh: `已清空 ${cleared.removedJobIds.length} 条，保留当前剧；已落盘学习成果不受影响`,
      });
    } catch (error) {
      console.error("[Jobs] clear manhua learn list failed:", error);
      return res.status(500).json({ error: "清空列表失败，请稍后重试" });
    }
  });

  app.get("/api/jobs/:id", async (req, res) => {
    try {
      /** 輪詢任務狀態：禁止任何 CDN／瀏覽器快取 404/200，否則正式域名經 Vercel 時可能長時間誤顯「Job not found」。 */
      res.setHeader("Cache-Control", "private, no-store, max-age=0");

      const jobId = req.params.id;
      if (!jobId) {
        return res.status(400).json({ error: "Job id is required" });
      }

      let job = await getJobById(jobId);
      if (!job) {
        return res.status(404).json({ error: "Job not found" });
      }

      const ctx = await createContext({ req: req as any, res: res as any } as any);
      if (job.userId !== "public") {
        if (!ctx.user) {
          // 鉴权依赖抖动别判成登录失效：长任务轮询会据此重试，而不是直接判死
          if (ctx.authUnavailable) {
            return res.status(503).json({ error: "Auth store unavailable, retry" });
          }
          return res.status(401).json({ error: "Unauthorized" });
        }
        if (
          String(ctx.user.id) !== String(job.userId) &&
          ctx.user.openId !== String(job.userId)
        ) {
          return res.status(403).json({ error: "Forbidden" });
        }
      }

      // 读档跟进记录（第二页挂靠原任务）：本页编号映射到原任务的进度与结果，并续跟进心跳
      {
        const { isKnowledgeCardFollowJob, resolveKnowledgeCardFollowJob } = await import("../jobs/knowledgeCardPageTask");
        if (isKnowledgeCardFollowJob(job)) {
          const view = await resolveKnowledgeCardFollowJob(job as any);
          job = { ...job, status: view.status as typeof job.status, output: view.output as typeof job.output, error: view.error ?? null };
        }
      }

      if (job.status === "queued") {
        void processJobsOnce().catch(() => {});
        if (isGrowthCampAnalyzeJobRecord(job)) {
          void processGrowthAnalyzeJobsOnce().catch(() => {});
        }
        if (isManhuaTemplateLearnJobRecord(job)) {
          void processManhuaLearnJobsOnce().catch(() => {});
        }
      }

      const rawOutput = job.output && typeof job.output === "object" && !Array.isArray(job.output)
        ? job.output
        : undefined;
      const output = shapeManhuaJobOutputForViewer(
        rawOutput,
        Boolean(ctx.user && resolveSiteOwnerOnlyAllowed(ctx.user)),
      ) as Record<string, unknown> | undefined;
      // 读档失败诊断含通道/模型代号：只给站长账号，其他人（含任务本人）只看中性错误文案。
      if (output && !(ctx.user && resolveSiteOwnerOnlyAllowed(ctx.user))) delete output.distillFailureDiagnostics;

      if (job.status === "succeeded" && output) {
        const taskId = typeof output.taskId === "string" ? output.taskId.trim() : "";
        const videoUrl = typeof output.videoUrl === "string" ? output.videoUrl.trim() : "";
        if (taskId && videoUrl) {
          await saveVideoShortLink(taskId, videoUrl);
          output.shortUrl = `/api/v/${encodeURIComponent(taskId)}`;
        }
      }

      return res.status(200).json({
        status: job.status,
        updatedAt: job.updatedAt,
        output,
        error: job.error ?? undefined,
      });
    } catch (error) {
      console.error("[Jobs] GET /api/jobs/:id failed:", error);
      return res.status(500).json({
        error: "Failed to fetch job",
        detail: error instanceof Error ? error.message : String(error),
      });
    }
  });

  // 1111 收口：原先匿名可调，每次都对各上游探活并回传供应商与路由表 → 仅管理员 / 监管（前台无调用点）
  app.get("/api/diag/providers", async (req, res) => {
    try {
      const diagCtx = await createContext({ req: req as any, res: res as any } as any).catch(() => null);
      const diagRole = diagCtx?.user?.role;
      if (!diagCtx?.user || (diagRole !== "admin" && diagRole !== "supervisor")) {
        return res.status(diagCtx?.user ? 403 : 401).json({ error: diagCtx?.user ? "Forbidden" : "Unauthorized" });
      }
      let effectiveTier: "free" | "beta" | "paid" | "supervisor" | "unknown" = "unknown";
      try {
        const ctx = diagCtx;
        const rawUserId = ctx.user?.id;
        const userId = Number(rawUserId);
        if (rawUserId != null && Number.isFinite(userId)) {
          effectiveTier = await resolveUserTier(userId, ctx.user?.role === "admin");
        }
      } catch (tierError) {
        console.warn("[Diag] unable to resolve effectiveTier:", tierError);
      }
      const diagnostics = await getProviderDiagnostics(8000, effectiveTier);
      const routingMap = (diagnostics as any).routingMap ?? diagnostics.routing ?? buildRoutingMap();

      return res.status(200).json({
        ...diagnostics,
        routingMap,
        supervisorAllowlist: getSupervisorAllowlist(true),
        effectiveTier,
      });
    } catch (error) {
      console.error("[Diag] GET /api/diag/providers failed:", error);
      const routingMap = buildRoutingMap();
      return res.status(200).json({
        ...getProviderDiagnosticsFallback("unknown"),
        routing: routingMap,
        routingMap,
        supervisorAllowlist: getSupervisorAllowlist(true),
        effectiveTier: "unknown",
      });
    }
  });

  // Keep Fly health checks on a cheap route that never falls through to SPA static handling.
  // Also allow browser CORS preflight from www / Vercel / fly.dev so the client can gate Fly-direct tRPC.
  app.get("/api/health", (req, res) => {
    applyApiCors(req, res);
    res.status(200).type("text/plain").send("ok");
  });

  /**
   * 运维 REST：完整系统状态。权限来自服务端 session（admin / supervisor），不信任客户端 role。
   * 正式产品路径请走 tRPC getGrowthSystemStatus（public，供分析中健康摘要）。
   */
  app.get("/api/getGrowthSystemStatus", async (req, res) => {
    applyApiCors(req, res);
    try {
      const ctx = await createContext({ req: req as any, res: res as any } as any);
      const role = ctx.user?.role;
      if (!ctx.user || (role !== "admin" && role !== "supervisor")) {
        res.status(403).json({ error: "Forbidden" });
        return;
      }
      const caller = appRouter.createCaller(ctx as any);
      const result = await caller.mvAnalysis.getGrowthSystemStatus();
      res.status(200).json(result);
    } catch (error) {
      console.error("[Growth] GET /api/getGrowthSystemStatus failed:", error);
      const code = (error as { code?: string })?.code;
      if (code === "FORBIDDEN" || code === "UNAUTHORIZED") {
        res.status(403).json({ error: "Forbidden" });
        return;
      }
      res.status(500).json({
        error: error instanceof Error ? error.message : "Failed to fetch growth status",
      });
    }
  });

  // tRPC API
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );
  // development mode uses Vite, production mode uses static files
  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const preferredPort = parseInt(process.env.PORT || "3000");
  const isDevelopment = process.env.NODE_ENV === "development";
  const port = isDevelopment ? await findAvailablePort(preferredPort) : preferredPort;

  if (isDevelopment && port !== preferredPort) {
    console.log(`Port ${preferredPort} is busy, using port ${port} instead`);
  }

  const host =
    String(process.env.HOST ?? "").trim() ||
    (isDevelopment ? "127.0.0.1" : "0.0.0.0");

  server.listen(port, host, () => {
    console.log(`Server listening on http://${host}:${port}/ (NODE_ENV=${process.env.NODE_ENV || "undefined"})`);
    startRuntimeMemorySampling();
    // 漫剧学习逐集落盘；部署/崩溃会留下 running 行。先恢复为 queued 再启动 worker，
    // 让任务跳过已完成集并继续总分析，避免页面永久卡在“正在合成”。
    const recoverManhuaThenStartWorkers = async (attempt = 1): Promise<void> => {
      const { startPostProdRecovery } = await import("../jobs/postProdRecovery");
      startPostProdRecovery();
      // 局部修改：重启后只续查已有上游任务号并对账（不重新提交）；本地收尾需要 app 的媒体环境
      if (resolveJobWorkerRole() !== "rig") (await import("../services/videoPartialEditRecovery")).startVideoPartialEditRecovery();
      // 0917：rig 进程组只跑 Blender 后期任务，启动期的学习/配乐恢复交给 app 做，避免两台机同时 requeue
      if (resolveJobWorkerRole() === "rig") {
        // 不起 stale reaper：reaper 判 manhua_assemble_final 活性要读 /data 上的 paidJobLedger，
        // rig 没挂卷会读到空账本，把 app 上仍在心跳的合成任务误判失活且退不了款；app 的 reaper
        // 只看 updatedAt，足以清理 rig 崩掉留下的 post_prod running 行。
        console.warn("[boot] JOB_WORKER_ROLE=rig：恢复学习队列，跳过配乐账本与 stale reaper，启动已配置工作机");
        const { heavyWorkerSplitEnabled } = await import("../jobs/workerRole");
        if (heavyWorkerSplitEnabled()) {
          try {
            await (await import("../jobs/heavyMediaWorker")).assertHeavyWorkerReady();
            await recoverInterruptedManhuaTemplateLearnJobsOnStartup();
          }
          catch {
            console.error("[heavy-worker] not ready; no jobs claimed");
            setTimeout(() => { void recoverManhuaThenStartWorkers(); }, 30_000).unref();
            return;
          }
        }
        startJobWorker();
        return;
      }
      (await import("../services/digitalHumanBackup")).startDigitalHumanBackupWorker();
      try {
        // 0917：把本机 3D 模型回执补镜像到 GCS（幂等），rig 进程组才读得到历史模型。
        // 目录里可能几百个 json，逐条走 GCS；后台跑，不拖住学习/配乐恢复与 worker 启动
        void import("../services/manhua3dTask.js")
          .then(({ mirrorManhua3dRecordsOnStartup }) => mirrorManhua3dRecordsOnStartup())
          .then(mirror => {
            if (mirror.mirrored > 0) console.warn(`[manhua3d] startup record mirror: mirrored=${mirror.mirrored} skipped=${mirror.skipped}`);
          })
          .catch(error => console.warn("[manhua3d] startup record mirror failed:", error));
        const { heavyWorkerSplitEnabled } = await import("../jobs/workerRole");
        const { requeued, cancelled, completed, exhausted } = heavyWorkerSplitEnabled()
          ? { requeued: 0, cancelled: 0, completed: 0, exhausted: 0 }
          : await recoverInterruptedManhuaTemplateLearnJobsOnStartup();
        if (requeued > 0 || cancelled > 0 || completed > 0 || exhausted > 0) {
          console.warn(
            `[manhua-learn] startup recovery: requeued=${requeued} cancelled=${cancelled} completed=${completed} exhausted=${exhausted}`,
          );
        }
        // 0902：部署重启即扫孤儿精读占位（旧进程必死），用户不必再等 45 分钟判死。
        // 清扫失败只警告不阻塞——判死兜底与面板「弃置」仍在。
        try {
          const claimSweep = heavyWorkerSplitEnabled() ? { swept: 0, kept: 0 } : await sweepOrphanNativeDeepReadClaimsOnStartup();
          if (claimSweep.swept > 0) {
            console.warn(
              `[manhua-learn] startup claim sweep: swept=${claimSweep.swept} kept=${claimSweep.kept}`,
            );
          }
        } catch (error) {
          console.warn("[manhua-learn] startup claim sweep failed:", error);
        }
        const bgmRecovery = await recoverInterruptedManhuaBgmJobsOnStartup();
        if (bgmRecovery.resumed > 0 || bgmRecovery.completed > 0 || bgmRecovery.manual > 0) {
          console.warn(
            `[manhua-bgm] startup recovery: resumed=${bgmRecovery.resumed} completed=${bgmRecovery.completed} manual=${bgmRecovery.manual}`,
          );
        }
        // 1111 拉片：中断单结单退款。延迟到判死阈值之后（重启前刚心跳过的单也能判到），之后每 30 分钟补扫一次（含待退款重试）。
        const sweepVideoBreakdown = () => void import("../services/videoBreakdown")
          .then(m => m.recoverInterruptedVideoBreakdownJobs())
          .catch(error => console.warn("[videoBreakdown] recovery sweep failed:", error instanceof Error ? error.name : "error"));
        setTimeout(() => {
          sweepVideoBreakdown();
          setInterval(sweepVideoBreakdown, 30 * 60_000).unref();
        }, 6 * 60_000).unref();
        setTimeout(() => { const sweepBazi = () => void import("../services/baziDiagnosis").then(m => m.recoverInterruptedBaziDiagnosisJobs()).catch(error => console.warn("[baziDiagnosis] recovery sweep failed:", error instanceof Error ? error.name : "error")); sweepBazi(); setInterval(sweepBazi, 30 * 60_000).unref(); }, 6 * 60_000).unref(); // 八字诊断：中断单结单退款（同拉片节奏）
        setTimeout(() => { const sweepBaziMatch = () => void import("../services/baziMatchServer").then(m => m.recoverInterruptedBaziMatchJobs()).catch(error => console.warn("[baziMatch] recovery sweep failed:", error instanceof Error ? error.name : "error")); sweepBaziMatch(); setInterval(sweepBaziMatch, 30 * 60_000).unref(); }, 6 * 60_000).unref(); // 合婚深度档：中断单结单退款（同八字诊断节奏）
        startJobWorker();
        startStaleJobsReaper();
        const { scheduleKnowledgeCancelRecovery } = await import("../jobs/repository");
        scheduleKnowledgeCancelRecovery();
      } catch (error) {
        // 不可在恢复失败后直接启动 worker：数据库稍后恢复时，queued 会继续跑，
        // 旧 running 却永远无人接管，形成“前一条僵尸挡住后一条”的假学习中。
        const retryMs = Math.min(30_000, 2_000 * attempt);
        console.error(
          `[manhua-learn] startup recovery failed; retrying in ${retryMs}ms:`,
          error,
        );
        const retryTimer = setTimeout(
          () => void recoverManhuaThenStartWorkers(attempt + 1),
          retryMs,
        );
        if (typeof retryTimer.unref === "function") retryTimer.unref();
      }
    };
    void recoverManhuaThenStartWorkers();
    // 0917：以下启动恢复/常驻回收器全部依赖 /data 卷上的任务记录与付费账本；rig 没挂卷，
    // 跑起来只会对着空目录空转、并打出「账本降级到 tmpdir」的误导告警，一律只在 app 跑。
    if (resolveJobWorkerRole() === "rig") {
      console.warn("[boot] JOB_WORKER_ROLE=rig：跳过 /data 依赖的启动恢复与账本回收器");
      return;
    }
    // 研报生成链路 1113 已下线：启动时把未终态的遗留 deepResearch 任务标失败并按规则幂等退积分（不再重新拉起）
    import("../services/deepResearchService").then(({ recoverOrphanedJobs }) => {
      recoverOrphanedJobs().catch((e) => console.warn("[deepResearch] recover failed:", e));
    }).catch(() => {});
    import("../services/homePhotoAnimateTask").then(({ resumeHomePhotoAnimateTasksOnStartup }) => {
      resumeHomePhotoAnimateTasksOnStartup().catch((e) =>
        console.warn("[homePhotoAnimateTask] resume failed:", e),
      );
    }).catch(() => {});
    import("../services/homePhotoUpscaleTask").then(({ resumeHomePhotoUpscaleTasksOnStartup }) => {
      resumeHomePhotoUpscaleTasksOnStartup().catch((e) =>
        console.warn("[homePhotoUpscaleTask] resume failed:", e),
      );
    }).catch(() => {});
    import("../services/canvasVideoTask").then(({ resumeCanvasVideoTasksOnStartup }) => {
      resumeCanvasVideoTasksOnStartup().catch((e) =>
        console.warn("[canvasVideoTask] resume failed:", e),
      );
    }).catch(() => {});
    import("../services/manhua3dTask").then(({ resumeManhua3dTasksOnStartup }) => {
      resumeManhua3dTasksOnStartup().catch((e) =>
        console.warn("[manhua3dTask] resume failed:", e),
      );
    }).catch(() => {});
    import("../services/manhuaWorldTask").then(({ resumeManhuaWorldTasksOnStartup }) => {
      resumeManhuaWorldTasksOnStartup().catch((e) =>
        console.warn("[manhuaWorldTask] resume failed:", e),
      );
    }).catch(() => {});
    // 启动即扫 + 每 5 分钟常驻补扫；防止退款失败只有等下次部署才会恢复。
    import("../services/paidJobLedger").then(({ startPaidJobLedgerReaper }) => {
      startPaidJobLedgerReaper();
    }).catch(() => {});
    startVercelPreviewScheduler();
    startTopicDigestScheduler();
    import("../growth/guaikei/automation").then(({ startGuaikeiAutomation }) => startGuaikeiAutomation()).catch(() => {
      console.warn("[guaikei] 调度启动失败，未新增采集");
    });
    if (isGrowthTrendSchedulerDisabled()) {
      console.warn("[growth.scheduler] disabled by DISABLE_GROWTH_TREND_SCHEDULER");
    } else {
      bootstrapGrowthTrendScheduler().catch((error) => {
        console.warn("[growth.scheduler] bootstrap failed:", error);
      });
    }
  });

  // ── SIGTERM / SIGINT：部署中断或 Ctrl+C 时立刻把所有 active hold 全部退积分 ───
  //   * Fly/PM2/k8s 关闭进程前会发 SIGTERM
  //   * 调用 reapStuckPaidJobs({ forceAll: true, reason: "process_killed" }) →
  //     幂等地把所有还活着的付费任务全部退分（用户不会被部署中断套钱）
  //   * 只挂一次（避免重复 listener 警告）
  //   * 等本机媒体清理与回执，最多 30s；保留强制退出兜底。
  let shuttingDown = false;
  const handleShutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    stopVercelPreviewScheduler();
    stopTopicDigestScheduler();
    console.warn(`[server] 收到 ${signal} 信号，开始优雅退出 + 兜底退积分…`);
    // Heavy rig must be allowed to close children and persist results within Fly's 300s window.
    // This is explicit shutdown cleanup, never the long-task/heartbeat deadline.
    const shutdownGraceMs = resolveJobWorkerRole() === "rig" && process.env.MANHUA_HEAVY_WORKER_SPLIT === "1" ? 250_000 : 30_000;
    const forceExitTimer = setTimeout(() => {
      console.warn(`[server] 优雅退出超过 ${shutdownGraceMs / 1000}s，强制退出 process`);
      process.exit(0);
    }, shutdownGraceMs);
    forceExitTimer.unref?.();
    (async () => {
      let draining: Promise<void> | undefined;
      try {
        const { drainPostProdOnShutdown } = await import("../jobs/runner");
        const { stopPostProdRecovery } = await import("../jobs/postProdRecovery");
        stopPostProdRecovery();
        (await import("../services/videoPartialEditRecovery")).stopVideoPartialEditRecovery();
        draining = drainPostProdOnShutdown().catch(error => { console.error("[post-prod] shutdown cleanup", error); });
        // Only app owns /data and paid holds. Rig shutdown must never inspect/refund another machine's ledger.
        if (resolveJobWorkerRole() === "rig") return;
        const { reapStuckPaidJobs, writeAuditLog } = await import("../services/paidJobLedger");
        const result = await reapStuckPaidJobs({
          forceAll: true,
          reason: "deploy_killed",
        });
        await writeAuditLog({
          event: "shutdown_reap",
          signal,
          scanned: result.scanned,
          refunded: result.refunded,
          errors: result.errors,
          cancelled: result.cancelled,
        }).catch(() => {});
        if (result.refunded > 0 || result.errors > 0) {
          console.warn(
            `[server] ${signal} 扫描 ${result.scanned} 笔付费任务，` +
              `已幂等退积分 ${result.refunded} 笔，失败 ${result.errors} 笔`,
          );
        } else {
          console.log(`[server] ${signal} 扫描 ${result.scanned} 笔付费任务，无活跃 hold`);
        }
      } catch (e: any) {
        console.error("[server] shutdown reap 失败：", e?.message ?? e);
      } finally {
        await draining;
        clearTimeout(forceExitTimer);
        try { server.close(() => process.exit(0)); } catch { process.exit(0); }
      }
    })();
  };
  process.once("SIGTERM", () => handleShutdown("SIGTERM"));
  process.once("SIGINT", () => handleShutdown("SIGINT"));
}

startServer().catch(console.error);
