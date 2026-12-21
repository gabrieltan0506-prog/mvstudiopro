import { submitWavespeedOmniHuman, pollWavespeedOmniHuman, quoteWavespeedOmniHuman } from "./wavespeedOmniHuman";
import { saveDigitalHumanOmniOutput, DigitalHumanOmniOutputQualityError } from "./digitalHumanOmniOutput";
import { isTaskHeartbeatStatus, taskHeartbeatTime } from "./taskHeartbeat.js";
import { submitEvolinkH3, EVOLINK_H3_MODEL } from "./evolinkHailuoVideo.js";
import { preflightH3ReferenceMedia } from "./hailuoReferencePreflight.js";
import { SubmitRejectedError } from "./submitOutcomeErrors.js";
import { normalizeSeedanceReferenceVideo, ReferenceVideoPending, ReferenceVideoUnknown, type ReferenceVideoUpscaleRecord } from "./seedanceReferenceVideoSize.js";
import { normalizeSeedanceReferenceImage } from "./seedanceReferenceImageSize.js";
/**
 * 画布成片异步任务（Seedance OpenRouter / Hailuo / Happy Horse /
 * Seedance 2.5 BytePlus 主路径 + EvoLink fallback）。
 *
 * 原先 seedanceI2V / hailuo3Video 单条 HTTP 同步等上游数分钟，部署 SIGINT 会掐断。
 * 现：扣费 → 提交上游 → 立刻返回 taskId → worker/status 短轮询 → 镜像可读 URL。
 */

import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { refundCredits } from "../credits.js";
import {
  heartbeatActiveJob,
  pauseActiveJob,
  registerActiveJob,
  refundCreditsOnFailure,
  unregisterActiveJob,
  type PaidJobDeductSnapshot,
} from "./paidJobLedger.js";
import { buildOpenRouterSeedanceSubmitBody } from "./openrouterSeedanceVideo.js";
import { buildOpenRouterHailuoSubmitBody } from "./openrouterHailuoVideo.js";
import { getOpenRouterApiKey } from "./openrouterGptImage2.js";
import {
  isOpenRouterVideoConfigured,
  mirrorOpenRouterVideoSourceUrl,
  OPENROUTER_VIDEO_MAX_POLL_MS,
  OPENROUTER_VIDEO_POLL_INTERVAL_MS,
  pollOpenRouterVideoJobOnce,
  submitOpenRouterVideoJob,
} from "./openrouterVideoCore.js";
import {
  BYTEPLUS_SEEDANCE_MAX_POLL_MS,
  buildByteplusSeedance25SubmitBody,
  isByteplusFallbackableError,
  isByteplusSeedanceConfigured,
  pollByteplusVideoTaskOnce,
  submitByteplusSeedance25Video,
} from "./byteplusSeedanceVideo.js";
import {
  EVOLINK_SEEDANCE_MAX_POLL_MS,
  EVOLINK_SEEDANCE_POLL_INTERVAL_MS,
  buildEvolinkSeedanceRequest,
  isEvolinkSeedanceConfigured,
  pollEvolinkVideoTaskOnce,
  submitEvolinkSeedanceVideo,
  type EvolinkSeedanceRunInput,
} from "./evolinkSeedanceVideo.js";
import { mirrorSeedanceMp4ToGcsSignedUrl } from "./seedanceVideo.js";
import { persistMvShotReceipt, type MvShotEvidencePair, type MvShotTaskIdentity } from "./canvasMusicMvShotEvidence.js";
import {
  pollWavespeedUpscaleOnce,
  submitWavespeedVideoUpscale,
  submitWavespeedVideoFrameIncrease,
  WAVESPEED_UPSCALE_MAX_POLL_MS,
} from "./wavespeedVideoUpscale.js";
import type { WavespeedUpscaleTarget } from "../../shared/wavespeedVideoUpscaleModels.js";
import { pollWavespeedWanOnce } from "./wavespeedWanVideo.js";
import { submitWan30ViaChannels } from "./wan30Channels.js";
import { buildEvolinkHappyWanRequestBody, submitEvolinkHappyWanVideo } from "./evolinkHappyWanVideo.js";
import { canvasVideoEvidencePrefix, runWithCanvasVideoEvidence } from "./canvasVideoUpstreamEvidence.js";
import { submitHappyHorseViaChannels } from "./happyHorseChannels.js";
import {
  BAILIAN_HAPPYHORSE_I2V_MODEL,
  pollBailianHappyHorseOnce,
} from "./bailianHappyHorseVideo.js";
import { getGcsBucketName, signGcsObjectPathV4ReadUrl } from "./gcs.js";
import { verifyCanvasMediaOwnership } from "./canvasMediaOwnership.js";
import { assertManhuaStockReferenceObject } from "./manhuaStockFootageGuard.js";
import { resolveCanvasVideoAudioUrls } from "./canvasVideoAudioReference.js";
import {
  normalizePostProdObjectName,
  userUploadsPrefix,
} from "./postProdMediaSource.js";
import {
  SEEDANCE_EVOLINK_CONTENT_FILTER,
  type Seedance26Version,
  type SeedanceEvolinkMode,
} from "../../shared/seedanceEvolinkModels.js";
import { isSeedance26WavespeedFallbackMode } from "../../shared/seedanceWavespeedModels.js";
import {
  buildSeedance26WavespeedBody,
  isWavespeedSeedance26Configured,
  pollSeedance26WavespeedOnce,
  submitSeedance26Wavespeed,
} from "./wavespeedSeedance26Video.js";
import type { ManhuaPilotSubmission } from "../../shared/manhuaPilotReview.js";

const TASK_TYPE = "canvasVideo" as const;
const PRIMARY_DIR =
  process.env.CANVAS_VIDEO_TASK_DIR || "/data/growth/canvas-video";

/**
 * 越过 maxPollMs 之后的对账窗口：上游任务不可取消、积分已扣，超线不能当失败退分
 * （实测 4K 968s，超线任务常常晚点就成功）。窗口内继续轮询；窗口也尽了才转人工。
 */
const RECONCILE_EXTRA_MS = Math.min(
  Math.max(Number(process.env.CANVAS_VIDEO_RECONCILE_EXTRA_MS) || 2_700_000, 300_000),
  7_200_000,
);

/** Wan 3.0 公测排队极长（实测数十分钟到数小时），默认 3h 轮询,之后进对账窗口 */
const WAN30_MAX_POLL_MS = Math.min(
  Math.max(Number(process.env.WAN30_VIDEO_POLL_TIMEOUT_MS) || 10_800_000, 600_000),
  21_600_000,
);

export type CanvasVideoEngine =
  | "omnihuman2-wavespeed"
  | "seedance-openrouter"
  | "hailuo-openrouter"
  | "hailuo-evolink"
  /** HappyHorse 旧引擎名：在途老单（含百炼 bailianTaskId）轮询收尾用；新提交也可被钉回 OpenRouter */
  | "happyhorse-openrouter"
  /** HappyHorse · EvoLink i2v（0825 拆百炼三通道） */
  | "happyhorse-evolink"
  /** HappyHorse · WaveSpeed i2v */
  | "happyhorse-wavespeed"
  /** HappyHorse · 待路由（提交时选通道后改写成具体引擎） */
  | "happyhorse-auto"
  | "seedance25-byteplus"
  | "seedance25-evolink"
  /** Seedance 2.6 / 2.6 Flash 主通道（站长 2026-12-20）；版本看 seedanceVersion */
  | "seedance26-evolink"
  /** Seedance 2.6 / 2.6 Flash 备用通道：EvoLink 建单明确失败才换过来，或 EvoLink 未配置 */
  | "seedance26-wavespeed"
  /** Mini 新任务优先 BytePlus，旧 EvoLink 任务继续原通道。 */
  | "seedance-mini-byteplus"
  | "seedance-mini-evolink"
  /** Seedance 2.0 标准档·仿真人正向路由：真人照参考被 BytePlus/OpenRouter 拦，扣费前直切 EvoLink */
  | "seedance20-evolink"
  /** WaveSpeed 字节视频超分（2K/4K）：复用同一套异步任务框架，入参走 upscale* 字段 */
  | "wavespeed-upscale"
  /** Wan 3.0 · WaveSpeed reference-to-video（0820 实弹验证的老通道） */
  | "wan30-wavespeed"
  /** Wan 3.0 · OpenRouter alibaba/wan-3.0（0825 拍板加档；文档无参考音频字段，带音频不走它） */
  | "wan30-openrouter"
  /** Wan 3.0 · EvoLink wan3.0-reference-video（0825 拍板加档；image/audio/video_urls 全模态） */
  | "wan30-evolink"
  /** Wan 3.0 · 待路由：提交时由 wan30Channels 依序选通道，成功后改写成上面三个之一 */
  | "wan30-auto"
  /** HappyWan 1.0 标准 / Prime · EvoLink 单通道（站长 2026-12-21）；档位看 happyWanTier */
  | "happywan-evolink";

export type CanvasVideoTaskStatus =
  | "queued"
  | "running"
  | "succeeded"
  | "failed"
  /** 越过轮询期限但上游任务还在（不可取消、已扣费）：继续对账轮询，不退分 */
  | "timed_out_pending_reconcile"
  /** 对账窗口也尽了、上游终态仍无法确认：停止轮询，等人工/账本 24h 硬底处理，不自动退分 */
  | "reconcile_manual";

export type CanvasVideoTaskRecord = {
  taskId: string;
  userId: number;
  status: CanvasVideoTaskStatus;
  creditsCharged: number;
  inkProduction?: import("./codeMotionProductionGrant").CodeMotionProductionSlot;
  inkProductionSubmissionStartedAt?: string;
  /** Paid INK BytePlus creation marker: an unknown response must not be resubmitted/refunded. */
  inkProductionByteplusSubmissionStartedAt?: string;
  inkProductionEvidence?: { raw: {objectName:string;bytes:number;sha256:string}; parsed: {objectName:string;bytes:number;sha256:string} };
  omni?: import("./digitalHumanOmni").DigitalHumanOmniPrepared & { requestId: string; maxPriceUsd: number };
  omniSubmissionStartedAt?: string;
  omniQuoteEvidence?: Awaited<ReturnType<typeof quoteWavespeedOmniHuman>>["evidence"];
  omniSubmitEvidence?: Awaited<ReturnType<typeof submitWavespeedOmniHuman>>["evidence"];
  engine: CanvasVideoEngine;
  label: string;
  prompt: string;
  imageUrl?: string;
  imageUrls?: string[];
  /** 提交前实际图片对象，原始imageUrls保留用于恢复与对账。 */
  seedancePreparedImageObjects?: string[];
  seedancePreparedVideoObjects?: string[];
  seedanceReferenceVideoUpscales?: Record<string, ReferenceVideoUpscaleRecord>;
  videoUrls?: string[];
  audioUrls?: string[];
  aspectRatio: string;
  duration: number;
  resolution?: string;
  generateAudio: boolean;
  /** OpenRouter Seedance 2.0 / 2.0-fast；EvoLink Mini 记 2.0-mini；2.5 仅 BytePlus 回落 OpenRouter 时写入 */
  seedanceVersion?: "2.0" | "2.0-fast" | "2.0-mini" | "2.5" | "2.6" | "2.6-flash";
  /** Seedance 2.5 工作模式 */
  workMode?: SeedanceEvolinkMode;
  /** 1109 MV 镜头身份：reference_to_video 硬锁 + 回执永久证据 */
  mvShot?: MvShotTaskIdentity;
  mvShotEvidence?: { submit?: Record<string, MvShotEvidencePair>; terminal?: Record<string, MvShotEvidencePair> };
  openRouterJobId?: string;
  pollingUrl?: string;
  evolinkTaskId?: string;
  /** BytePlus ModelArk contents/generations task id */
  byteplusTaskId?: string;
  /** 百炼官方 HappyHorse 异步任务 id(主通道;OpenRouter 兜底时此字段为空) */
  bailianTaskId?: string;
  /** 若从 BytePlus 回落到 EvoLink，记下原因摘要 */
  fallbackReason?: string;
  model?: string;
  provider?: string;
  videoUrl?: string;
  error?: string;
  /** 最近一次成功持久化的有效上游心跳。 */
  lastHeartbeatAt?: string;
  createdAt: string;
  updatedAt: string;
  startedAt?: string;
  finishedAt?: string;
  /** 首次越过轮询期限的时刻；进入 timed_out_pending_reconcile 时写入 */
  timedOutAt?: string;
  /** 最近一次瞬态故障（查询接口挂 / 镜像失败），仅诊断展示用，不代表任务失败 */
  lastTransientError?: string;
  /** 客户端幂等键；同键重复创建返回同一任务（见 createCanvasVideoTask） */
  idempotencyKey?: string;
  /** 漫剧试片服务端身份；旧任务没有该字段，绝不据此自动批准。 */
  manhuaPilot?: ManhuaPilotSubmission & { videoModel: string };
  /** 扣费来源快照：hold 丢失时按此同源退回（团队扣款不得退进个人） */
  deduct?: PaidJobDeductSnapshot;
  /** wavespeed-upscale 专用：要放大的源视频（必须是真实成片 URL）与目标档 */
  upscaleSourceUrl?: string;
  upscaleTarget?: WavespeedUpscaleTarget;
  frameTargetFps?: 30 | 60;
  framePasses?: number;
  framePassesCompleted?: number;
  framePredictionIds?: string[];
  enhancePhase?: "upscale" | "interpolate";
  frameStageUrl?: string;
  originalAudioSource?: string;
  originalAudioPrepared?: boolean;
  enhancePipelineVersion?: "wavespeed-original-audio-v1";
  enhanceOriginalSource?: string;
  enhanceScopeKey?: string;
  wavespeedPredictionId?: string;
  /** 超分发送前落盘，崩溃后无句柄只能对账，禁止重投。 */
  upscaleSubmissionStartedAt?: string;
  h3SubmissionStartedAt?: string;
  miniByteplusSubmissionStartedAt?: string;
  /**
   * 2.6 付费建单发出前落盘（含通道）：崩溃 / 结果未决时据此转对账，
   * 禁止重投、禁止换通道（避免双倍扣上游费）。只有明确拒绝（kind=rejected）才清掉换通道。
   */
  seedance26SubmissionStartedAt?: string;
  seedance26SubmissionChannel?: "evolink" | "wavespeed";
  /** wan30:提交上游的随机种子,复现用 */
  seed?: number;
  /** wan30:连续 404 计数——创建后最终一致性只容忍有限次,防无效单白轮数小时(审查 P2) */
  wan404Count?: number;
  /** HappyWan 档位：缺了拒绝提交，绝不默认成别的档（扣费已按该档价） */
  happyWanTier?: "standard" | "prime";
  /** HappyWan 付费建单发出前落盘：崩溃 / 结果未决时据此转对账，禁止重投 */
  happyWanSubmissionStartedAt?: string;
  /** 本任务每次上游调用的 request / raw / parsed 永久证据目录（GCS 对象前缀） */
  upstreamEvidencePrefix?: string;
};

/**
 * 画布 Seedance 2.5：有 BytePlus Key 则主路径；否则 EvoLink。
 * video_edit / video_extend 例外：强制 EvoLink——BytePlus 通道对 edit 发固定 15s
 * （官方契约只收 -1 等长）、adaptive 画幅被反转成 16:9，且该通道这两个模式从未实测；
 * EvoLink 是官方文档口径的实测通路。
 */
export function resolveSeedance25CanvasEngine(
  mode?: SeedanceEvolinkMode,
  opts?: {
    /** 兼容旧调用参数；不再据此跳过 BytePlus。 */
    photoreal?: boolean;
    provider?: "auto" | "evolink";
  },
): CanvasVideoEngine {
  if (opts?.provider === "evolink") return "seedance25-evolink";
  if (mode === "video_edit" || mode === "video_extend") return "seedance25-evolink";
  // 参考生成先请求 BytePlus，由明确的人脸拒绝决定回落，不凭素材风格预判。
  if (isByteplusSeedanceConfigured()) return "seedance25-byteplus";
  return "seedance25-evolink";
}

/**
 * 画布 Seedance 2.6 / 2.6 Flash 选通道：EvoLink 主；EvoLink 未配置且模式有备用时直接走 WaveSpeed；
 * 都不行返回 null（调用方 503，不扣费）。**不接 BytePlus**（帐号未开通 2.6）。
 */
export function resolveSeedance26CanvasEngine(mode?: SeedanceEvolinkMode): CanvasVideoEngine | null {
  if (isEvolinkSeedanceConfigured()) return "seedance26-evolink";
  if (isSeedance26WavespeedFallbackMode(mode ?? "text_to_video") && isWavespeedSeedance26Configured()) {
    return "seedance26-wavespeed";
  }
  return null;
}

/**
 * 是否该从 EvoLink 换 WaveSpeed：只认**建单明确失败**（kind=rejected：4xx 拒单、未配置），
 * 且模式有备用通道。网络断、超时、5xx、缺任务号 = 可能已建单，绝不换（防双扣）。
 */
export function shouldFallbackSeedance26ToWavespeed(
  error: unknown,
  mode: SeedanceEvolinkMode | undefined,
  opts: { wavespeedConfigured: boolean },
): boolean {
  if ((error as { kind?: string } | null)?.kind !== "rejected") return false;
  if (!isSeedance26WavespeedFallbackMode(mode ?? "text_to_video")) return false;
  return opts.wavespeedConfigured;
}

let resolvedDir: string | null = null;
const inflight = new Set<string>();
let workerTimer: NodeJS.Timeout | null = null;

async function getTaskDir(): Promise<string> {
  if (resolvedDir) return resolvedDir;
  try {
    await fs.mkdir(PRIMARY_DIR, { recursive: true });
    const probe = path.join(PRIMARY_DIR, ".write-probe");
    await fs.writeFile(probe, String(Date.now()));
    await fs.unlink(probe).catch(() => {});
    resolvedDir = PRIMARY_DIR;
    return resolvedDir;
  } catch (error) {
    const fallback = path.join(os.tmpdir(), "mvstudiopro-canvas-video");
    console.warn(
      `[canvasVideoTask] primary dir unavailable, fallback=${fallback}`,
      error instanceof Error ? error.message : error,
    );
    await fs.mkdir(fallback, { recursive: true });
    resolvedDir = fallback;
    return resolvedDir;
  }
}

function taskPath(dir: string, taskId: string): string {
  const safe = String(taskId).replace(/[^a-zA-Z0-9_.-]+/g, "_");
  return path.join(dir, `${safe}.json`);
}

async function writeTask(record: CanvasVideoTaskRecord): Promise<void> {
  const dir = await getTaskDir();
  const file = taskPath(dir, record.taskId);
  // 同一进程可在同一毫秒并发写同一任务；仅用 pid + Date.now() 会让两个写入撞临时文件，
  // 先完成 rename 的请求会令另一个请求得到 ENOENT。每次写入使用独立 UUID 保持原子替换。
  const tmp = `${file}.tmp.${process.pid}.${randomUUID()}`;
  record.updatedAt = new Date().toISOString();
  await fs.writeFile(tmp, JSON.stringify(record, null, 2));
  await fs.rename(tmp, file);
}

async function readTask(taskId: string): Promise<CanvasVideoTaskRecord | null> {
  const dir = await getTaskDir();
  try {
    const raw = await fs.readFile(taskPath(dir, taskId), "utf8");
    return JSON.parse(raw) as CanvasVideoTaskRecord;
  } catch {
    return null;
  }
}

async function listActiveTaskIds(): Promise<string[]> {
  const dir = await getTaskDir();
  try {
    const names = await fs.readdir(dir);
    const ids: string[] = [];
    for (const name of names) {
      if (!name.endsWith(".json")) continue;
      const taskId = name.slice(0, -".json".length);
      const task = await readTask(taskId);
      if (
        task &&
        (task.status === "queued" ||
          task.status === "running" ||
          task.status === "timed_out_pending_reconcile")
      ) {
        ids.push(taskId);
      }
    }
    return ids;
  } catch {
    return [];
  }
}

function maxPollMs(engine: CanvasVideoEngine): number {
  if (engine === "seedance25-evolink" || engine === "seedance25-byteplus" || engine === "seedance-mini-byteplus") {
    return Math.max(EVOLINK_SEEDANCE_MAX_POLL_MS, BYTEPLUS_SEEDANCE_MAX_POLL_MS);
  }
  if (engine === "seedance-mini-evolink" || engine === "seedance20-evolink" || engine === "seedance26-evolink" || engine === "seedance26-wavespeed" || engine === "happywan-evolink") {
    return EVOLINK_SEEDANCE_MAX_POLL_MS;
  }
  if (engine === "wavespeed-upscale") return WAVESPEED_UPSCALE_MAX_POLL_MS;
  if (isWan30Engine(engine)) return WAN30_MAX_POLL_MS;
  return OPENROUTER_VIDEO_MAX_POLL_MS;
}

/** 轮询期间保活写状态：已进对账态的不许被「running」冲回去，否则超时判定来回震荡 */
function activePollStatus(task: CanvasVideoTaskRecord): CanvasVideoTaskStatus {
  return task.status === "timed_out_pending_reconcile" ? "timed_out_pending_reconcile" : "running";
}

/** 已拿到上游任务号/查询地址 = 上游在跑、钱已烧出去，超时只能对账不能退分 */
function hasProviderTask(task: CanvasVideoTaskRecord): boolean {
  return Boolean(
    task.evolinkTaskId ||
      task.byteplusTaskId ||
      task.pollingUrl ||
      task.wavespeedPredictionId ||
      task.bailianTaskId || Object.values(task.seedanceReferenceVideoUpscales || {}).some(record => Boolean(record.predictionId || record.submissionStartedAt)),
  );
}

/** Wan 3.0 系引擎（含未路由的 auto）；三通道 + auto 共用同一套提交路由 */
function isWan30Engine(engine: CanvasVideoEngine): boolean {
  return engine === "wan30-wavespeed" || engine === "wan30-openrouter"
    || engine === "wan30-evolink" || engine === "wan30-auto";
}

/** HappyHorse 系引擎（含旧名与未路由 auto） */
function isHappyHorseEngine(engine: CanvasVideoEngine): boolean {
  return engine === "happyhorse-openrouter" || engine === "happyhorse-evolink"
    || engine === "happyhorse-wavespeed" || engine === "happyhorse-auto";
}

/** 走 EvoLink 任务号轮询的引擎（2.5 / Mini / 2.0 仿真人共用同一套 submit/poll） */
function usesEvolinkTaskId(engine: CanvasVideoEngine): boolean {
  return (
    engine === "hailuo-evolink"
    || engine === "seedance25-evolink"
    || engine === "seedance26-evolink"
    || engine === "seedance-mini-evolink"
    || engine === "seedance20-evolink"
    || engine === "happywan-evolink"
  );
}

/**
 * 六审第7条:是否还需要向上游提交,按引擎认对应任务号——HH 官方单(bailianTaskId)
 * 此前不在判定里,worker 每轮都会重复提交百炼任务(重复烧钱)。抽成纯函数供测试。
 */
export function canvasVideoTaskNeedsSubmit(task: CanvasVideoTaskRecord): boolean {
  if (usesEvolinkTaskId(task.engine)) return !task.evolinkTaskId;
  if (task.engine === "seedance25-byteplus" || task.engine === "seedance-mini-byteplus") return !task.byteplusTaskId;
  if (task.engine === "omnihuman2-wavespeed" || task.engine === "wavespeed-upscale" || task.engine === "wan30-wavespeed" || task.engine === "seedance26-wavespeed") {
    return !task.wavespeedPredictionId;
  }
  if (task.engine === "wan30-evolink") return !task.evolinkTaskId;
  if (task.engine === "wan30-openrouter") return !task.pollingUrl;
  if (task.engine === "wan30-auto") {
    // 路由未定：任一上游句柄在手都算已提交（引擎名改写落盘失败的容错，防重复建单）
    return !task.wavespeedPredictionId && !task.evolinkTaskId && !task.pollingUrl;
  }
  if (task.engine === "happyhorse-openrouter") {
    return !task.bailianTaskId && !task.pollingUrl;
  }
  if (task.engine === "happyhorse-evolink") return !task.evolinkTaskId;
  if (task.engine === "happyhorse-wavespeed") return !task.wavespeedPredictionId;
  if (task.engine === "happyhorse-auto") {
    return !task.bailianTaskId && !task.pollingUrl
      && !task.evolinkTaskId && !task.wavespeedPredictionId;
  }
  return !task.pollingUrl;
}

/**
 * H3 任务记录 -> OpenRouter 实际提交体。
 *
 * 画质在 API 扣费前已经归一并持久化到 `task.resolution`；这里必须继续透传，
 * 否则 builder 会按缺省值回落到 2K，造成草稿档按 768p 计费却实际提交 2K。
 * 抽成纯函数是为了让回归测试直接核对最终上游请求体，而不是只测中间任务字段。
 */
export function buildHailuoSubmitBodyFromTask(
  task: Pick<
    CanvasVideoTaskRecord,
    | "prompt"
    | "imageUrl"
    | "imageUrls"
    | "aspectRatio"
    | "duration"
    | "resolution"
    | "generateAudio"
  >,
): Record<string, unknown> {
  return buildOpenRouterHailuoSubmitBody({
    prompt: task.prompt,
    imageUrl: task.imageUrl,
    imageUrls: task.imageUrls,
    aspectRatio: task.aspectRatio,
    duration: task.duration,
    resolution: task.resolution,
    generateAudio: task.generateAudio,
  });
}

function seedance25RunInput(task: CanvasVideoTaskRecord): EvolinkSeedanceRunInput {
  return {
    prompt: task.prompt,
    imageUrl: task.imageUrl,
    imageUrls: task.imageUrls,
    videoUrls: task.videoUrls,
    audioUrls: task.audioUrls,
    quality: task.resolution,
    aspectRatio: task.aspectRatio,
    duration: task.duration,
    generateAudio: task.generateAudio,
    // 8-09 拍板值（放宽送审，EvoLink 不挡人脸是仿真人档的前提）；原先是三处硬编码 true 的死常量
    contentFilter: SEEDANCE_EVOLINK_CONTENT_FILTER,
    mode: task.workMode,
    version: "2.5",
  };
}

type ResolvedSeedanceTaskReferences = Pick<
  EvolinkSeedanceRunInput,
  "imageUrl" | "imageUrls" | "videoUrls" | "audioUrls"
>;

/**
 * Seedance 的供应商不能读取画布登录链，也不能读取已经过期的 GCS 签名链。
 * 任务记录仍保留原始稳定身份；只在提交前按当前用户的权威来源重签。
 */
async function resolveSeedanceTaskReferences(
  task: CanvasVideoTaskRecord,
): Promise<ResolvedSeedanceTaskReferences> {
  const editQuote = task.inkProduction ? await (await import("./codeMotionRevision")).getCodeMotionRevisionPrice(String(task.userId),task.inkProduction.projectId) : null;
  if(editQuote?.shot.editSource) {
    await (await import("./codeMotionRevisionEdit")).verifyCodeMotionEditSource(String(task.userId),editQuote.shot.editSource);
    if(task.engine.startsWith("seedance25-") && editQuote.shot.editSource.width*editQuote.shot.editSource.height < 407696) throw Error("原片尺寸不满足已确认编辑范围，不自动付费放大");
  }
  const rawReferences = [
    task.imageUrl,
    ...(task.imageUrls || []),
    ...(task.videoUrls || []),
  ].filter((url): url is string => Boolean(url));
  const ownedVideoObjects = rawReferences.some((url) =>
    Boolean(extractSystemGcsObjectPath(url)),
  )
    ? await loadSucceededCanvasVideoOutputObjects(task.userId)
    : new Set<string>();
  const resolve = (url: string) =>
    resolveProtectedTaskMediaUrl(task, url, ownedVideoObjects);
  const imageCache = new Map<string, Promise<string>>();
  const resolveImage = (url: string) => {
    let pending = imageCache.get(url);
    if (!pending) {
      pending = resolve(url).then(resolved => isFiveModeSeedanceTask(task)
        ? normalizeSeedanceReferenceImage(resolved, task.userId) : resolved);
      imageCache.set(url, pending);
    }
    return pending;
  };
  const videoUrls: string[] = [];
  for (const url of task.videoUrls || []) {
    const resolved = await resolve(url);
    const key = extractSystemGcsObjectPath(url) || url;
    const record = (task.seedanceReferenceVideoUpscales ||= {})[key] ||= {};
    videoUrls.push(!editQuote?.shot.editSource && (isFiveModeSeedanceTask(task))
      ? await normalizeSeedanceReferenceVideo(resolved, task.userId, record, () => writeTask(task), `${task.taskId}-reference-${videoUrls.length}`)
      : resolved);
  }
  const references = {
    imageUrl: task.imageUrl ? await resolveImage(task.imageUrl) : undefined,
    imageUrls: await Promise.all((task.imageUrls || []).map(resolveImage)),
    videoUrls,
    audioUrls: await resolveCanvasVideoAudioUrls(task.audioUrls, task.userId),
  };
  if (isFiveModeSeedanceTask(task)) {
    task.seedancePreparedImageObjects = [references.imageUrl, ...references.imageUrls]
      .filter((url): url is string => Boolean(url))
      .map(url => extractSystemGcsObjectPath(url))
      .filter((objectPath): objectPath is string => Boolean(objectPath));
    task.seedancePreparedVideoObjects = references.videoUrls.map(url => extractSystemGcsObjectPath(url)).filter((value): value is string => Boolean(value));
    await writeTask(task);
  }
  return references;
}

/** 2.5 / 2.6 / 2.6 Flash 任务：参考图视频规整等 2.5 专属准备一并适用 */
function isFiveModeSeedanceTask(task: CanvasVideoTaskRecord): boolean {
  return task.seedanceVersion === "2.5" || task.engine.startsWith("seedance25-") || task.engine.startsWith("seedance26-");
}

async function resolveTaskVideoReferences(
  task: CanvasVideoTaskRecord,
  urls: readonly string[],
): Promise<string[]> {
  const ownedVideoObjects = urls.some((url) => Boolean(extractSystemGcsObjectPath(url)))
    ? await loadSucceededCanvasVideoOutputObjects(task.userId)
    : new Set<string>();
  return Promise.all(
    urls.map((url) => resolveProtectedTaskMediaUrl(task, url, ownedVideoObjects)),
  );
}

async function submitSeedance25Evolink(task: CanvasVideoTaskRecord): Promise<void> {
  const references = await resolveSeedanceTaskReferences(task);
  if (task.inkProduction) { task.inkProductionSubmissionStartedAt = new Date().toISOString(); await writeTask(task); }
  const submitted = await submitEvolinkSeedanceVideo({
    ...seedance25RunInput(task),
    ...(task.inkProduction ? { persistSubmitReceipt: (receipt: { status: number; body: string }) => persistInkVideoSubmitReceipt(task, receipt) } : {}),
    ...references,
  });
  task.engine = "seedance25-evolink";
  task.evolinkTaskId = submitted.evolinkTaskId;
  task.model = submitted.model;
  task.workMode = submitted.mode;
  task.provider = "evolink";
  task.status = "running";
  task.startedAt = task.startedAt || new Date().toISOString();
  await writeTask(task);
  if (submitted.immediateSourceUrl) {
    const videoUrl = await mirrorSeedanceMp4ToGcsSignedUrl(submitted.immediateSourceUrl);
    await succeedTask(task, videoUrl, submitted.model, "evolink");
  }
}

/** 任务记录里的 2.6 版本；缺了就拒绝，**绝不**默认成 2.5 或别的引擎 */
function seedance26TaskVersion(task: CanvasVideoTaskRecord): Seedance26Version {
  if (task.seedanceVersion === "2.6" || task.seedanceVersion === "2.6-flash") return task.seedanceVersion;
  throw new SubmitRejectedError("Seedance 2.6 任务缺少版本，已拒绝提交");
}

/**
 * HappyWan 标准 / Prime 建单（EvoLink 单通道）：发出前落盘提交标记，结果未知转对账、不重投不退款；
 * 只有明确 4xx（kind=rejected）才走失败退款。
 */
async function submitHappyWan(task: CanvasVideoTaskRecord): Promise<void> {
  const tier = task.happyWanTier;
  if (tier !== "standard" && tier !== "prime") {
    throw new SubmitRejectedError("成片任务缺少引擎档位，已拒绝提交");
  }
  const resolveProtectedMediaUrl = (u: string) => resolveProtectedTaskMediaUrl(task, u);
  const images: string[] = [];
  for (const u of (task.imageUrls || []).filter(Boolean)) images.push(await resolveProtectedMediaUrl(u));
  if (!images.length && task.imageUrl) images.push(await resolveProtectedMediaUrl(task.imageUrl));
  const videos: string[] = [];
  for (const u of (task.videoUrls || []).filter(Boolean)) videos.push(await resolveProtectedMediaUrl(u));
  const audios: string[] = [];
  for (const u of (task.audioUrls || []).filter(Boolean)) audios.push(await resolveProtectedMediaUrl(u));
  const input = {
    tier,
    prompt: task.prompt,
    imageUrls: images,
    videoUrls: videos,
    audioUrls: audios,
    duration: task.duration,
    resolution: task.resolution,
    aspectRatio: task.aspectRatio,
    generateAudio: task.generateAudio,
    ...(task.mvShot ? { persistSubmitReceipt: (receipt: { status: number; body: string }) => persistMvShotSubmitReceipt(task, "evolink", receipt) } : {}),
  };
  // 先在本地构造一遍：参数不合规直接拒（未发请求、可退），不留提交标记
  buildEvolinkHappyWanRequestBody(input);
  task.happyWanSubmissionStartedAt = new Date().toISOString();
  try {
    await writeTask(task);
  } catch {
    task.happyWanSubmissionStartedAt = undefined;
    throw new SubmitRejectedError("提交前保存失败，未发送请求");
  }
  const submitted = await submitEvolinkHappyWanVideo(input);
  task.provider = "evolink";
  task.model = submitted.model;
  task.evolinkTaskId = submitted.evolinkTaskId;
  task.status = "running";
  task.startedAt = task.startedAt || new Date().toISOString();
  await writeTask(task);
  if (submitted.immediateSourceUrl) {
    try {
      const videoUrl = await mirrorSeedanceMp4ToGcsSignedUrl(submitted.immediateSourceUrl);
      await succeedTask(task, videoUrl, submitted.model, "evolink");
    } catch (mirrorError) {
      // 句柄已落盘、上游已完成并计费：镜像抖动是瞬态，留 running 让轮询重取
      task.lastTransientError = (mirrorError instanceof Error ? mirrorError.message : String(mirrorError)).slice(0, 280);
      await writeTask(task);
    }
  }
}

async function persistSeedance26SubmitMarker(task: CanvasVideoTaskRecord, channel: "evolink" | "wavespeed") {
  task.seedance26SubmissionStartedAt = new Date().toISOString();
  task.seedance26SubmissionChannel = channel;
  await writeTask(task);
}

/**
 * Seedance 2.6 / Flash 建单：EvoLink 主 → 明确拒单才换 WaveSpeed。
 * 每次 POST 前都落 marker；结果未决（非 rejected）的错误原样抛给 advanceTask 转对账。
 */
async function submitSeedance26(task: CanvasVideoTaskRecord): Promise<void> {
  const version = seedance26TaskVersion(task);
  const references = await resolveSeedanceTaskReferences(task);
  if (task.engine === "seedance26-evolink") {
    let evolinkError: unknown = null;
    if (!isEvolinkSeedanceConfigured()) {
      evolinkError = new SubmitRejectedError("主通道未配置");
    } else {
      // 纯函数契约先过：本地参数错不算「上游拒单」，也不落 marker
      buildEvolinkSeedanceRequest({ ...seedance25RunInput(task), ...references, version });
      await persistSeedance26SubmitMarker(task, "evolink");
      try {
        const submitted = await submitEvolinkSeedanceVideo({
          ...seedance25RunInput(task),
          ...(task.mvShot ? { persistSubmitReceipt: (receipt: { status: number; body: string }) => persistMvShotSubmitReceipt(task, "evolink", receipt) } : {}),
          ...references,
          version,
        });
        task.evolinkTaskId = submitted.evolinkTaskId;
        task.model = submitted.model;
        task.workMode = submitted.mode;
        task.provider = "evolink";
        task.status = "running";
        task.startedAt = task.startedAt || new Date().toISOString();
        await writeTask(task);
        if (submitted.immediateSourceUrl) {
          const videoUrl = await mirrorSeedanceMp4ToGcsSignedUrl(submitted.immediateSourceUrl);
          await succeedTask(task, videoUrl, submitted.model, "evolink");
        }
        return;
      } catch (error) {
        evolinkError = error;
      }
    }
    if (!shouldFallbackSeedance26ToWavespeed(evolinkError, task.workMode, { wavespeedConfigured: isWavespeedSeedance26Configured() })) {
      throw evolinkError;
    }
    const reason = evolinkError instanceof Error ? evolinkError.message : String(evolinkError);
    console.warn(`[canvasVideoTask] Seedance ${version} 主通道明确拒单，换备用通道 · task=${task.taskId} · ${reason}`);
    task.fallbackReason = reason.slice(0, 200);
    task.seedance26SubmissionStartedAt = undefined;
    task.seedance26SubmissionChannel = undefined;
    task.engine = "seedance26-wavespeed";
    await writeTask(task);
  }
  if (task.engine !== "seedance26-wavespeed") throw new Error(`Seedance 2.6 引擎不明：${task.engine}`);
  const wsInput = {
    version,
    mode: task.workMode,
    prompt: task.prompt,
    ...references,
    aspectRatio: task.aspectRatio,
    duration: task.duration,
    quality: task.resolution,
    generateAudio: task.generateAudio,
  };
  buildSeedance26WavespeedBody(wsInput);
  await persistSeedance26SubmitMarker(task, "wavespeed");
  const submitted = await submitSeedance26Wavespeed({
    ...wsInput,
    ...(task.mvShot ? { persistSubmitReceipt: (receipt: { status: number; body: string }) => persistMvShotSubmitReceipt(task, "wavespeed", receipt) } : {}),
  });
  task.wavespeedPredictionId = submitted.predictionId;
  task.model = submitted.model;
  task.workMode = submitted.mode;
  task.provider = "wavespeed";
  task.status = "running";
  task.startedAt = task.startedAt || new Date().toISOString();
  await writeTask(task);
}

/**
 * Mini 的既有 EvoLink 提交路径，供旧任务与明确拒绝后的 fallback 使用。
 */
async function submitSeedanceMiniEvolink(task: CanvasVideoTaskRecord): Promise<void> {
  task.engine = "seedance-mini-evolink";
  return submitSeedanceEvolinkVersioned(task, "2.0-mini");
}

/** 2.0 仿真人：标准/快速各按原档走 EvoLink 九模型（fast 有对应型号，不降不换档） */
async function submitSeedance20Evolink(task: CanvasVideoTaskRecord): Promise<void> {
  return submitSeedanceEvolinkVersioned(
    task,
    task.seedanceVersion === "2.0-fast" ? "2.0-fast" : "2.0",
  );
}

async function submitSeedanceEvolinkVersioned(
  task: CanvasVideoTaskRecord,
  version: "2.0" | "2.0-fast" | "2.0-mini",
): Promise<void> {
  const references = await resolveSeedanceTaskReferences(task);
  if (task.inkProduction) { task.inkProductionSubmissionStartedAt = new Date().toISOString(); await writeTask(task); }
  const submitted = await submitEvolinkSeedanceVideo({
    ...(task.inkProduction ? { persistSubmitReceipt: (receipt: { status: number; body: string }) => persistInkVideoSubmitReceipt(task, receipt) } : {}),
    ...(task.mvShot ? { persistSubmitReceipt: (receipt: { status: number; body: string }) => persistMvShotSubmitReceipt(task, "evolink", receipt) } : {}),
    mode: task.workMode,
    prompt: task.prompt,
    ...references,
    quality: task.resolution,
    aspectRatio: task.aspectRatio,
    duration: task.duration,
    generateAudio: task.generateAudio,
    // 8-09 拍板值（放宽送审，EvoLink 不挡人脸是仿真人档的前提）；原先是三处硬编码 true 的死常量
    contentFilter: SEEDANCE_EVOLINK_CONTENT_FILTER,
    version,
  });
  task.evolinkTaskId = submitted.evolinkTaskId;
  task.model = submitted.model;
  task.provider = "evolink";
  task.status = "running";
  task.startedAt = task.startedAt || new Date().toISOString();
  await writeTask(task);
  if (submitted.immediateSourceUrl) {
    const videoUrl = await mirrorSeedanceMp4ToGcsSignedUrl(submitted.immediateSourceUrl);
    await succeedTask(task, videoUrl, submitted.model, "evolink");
  }
}

async function submitSeedance25Byteplus(task: CanvasVideoTaskRecord): Promise<void> {
  const mini = task.engine === "seedance-mini-byteplus";
  // 素材归属失败不是供应商失败，必须在回落捕获范围之外拒绝。
  const references = await resolveSeedanceTaskReferences(task);
  if (mini) {
    // 先纯校验再持久化单次创建意图；不得将本地参数错误记成已受理。
    buildByteplusSeedance25SubmitBody({ prompt: task.prompt, ...references, version: "2.0-mini", aspectRatio: task.aspectRatio, duration: task.duration, resolution: task.resolution, generateAudio: task.generateAudio, mode: task.workMode });
    task.miniByteplusSubmissionStartedAt = new Date().toISOString();
    await writeTask(task);
  }
  if (task.inkProduction && !mini) {
    buildByteplusSeedance25SubmitBody({prompt:task.prompt,...references,version:"2.5",aspectRatio:task.aspectRatio,duration:task.duration,resolution:task.resolution,generateAudio:task.generateAudio,mode:task.workMode});
    task.inkProductionByteplusSubmissionStartedAt = new Date().toISOString();
    await writeTask(task);
  }
  try {
    const submitted = await submitByteplusSeedance25Video({
      ...(task.mvShot ? { persistSubmitReceipt: (receipt: { status: number; body: string }) => persistMvShotSubmitReceipt(task, "byteplus", receipt) } : {}),
      prompt: task.prompt,
      version: mini ? "2.0-mini" : "2.5",
      ...references,
      aspectRatio: task.aspectRatio,
      duration: task.duration,
      resolution: task.resolution,
      generateAudio: task.generateAudio,
      watermark: false,
      mode: task.workMode,
    });
    task.engine = mini ? "seedance-mini-byteplus" : "seedance25-byteplus";
    task.byteplusTaskId = submitted.byteplusTaskId;
    task.model = submitted.model;
    task.workMode = submitted.mode;
    task.provider = "byteplus";
    task.status = "running";
    task.startedAt = task.startedAt || new Date().toISOString();
    await writeTask(task);
    if (submitted.immediateSourceUrl) {
      const videoUrl = await mirrorSeedanceMp4ToGcsSignedUrl(submitted.immediateSourceUrl);
      await succeedTask(task, videoUrl, submitted.model, "byteplus");
    }
  } catch (error) {
    if ((mini || task.inkProduction) && (error as { kind?: string })?.kind !== "rejected") throw error;
    if (!isByteplusFallbackableError(error, !mini)) {
      throw error;
    }
    const reason = error instanceof Error ? error.message : String(error);
    if (!isEvolinkSeedanceConfigured()) {
      throw error;
    }
    console.warn(
      `[canvasVideoTask] BytePlus Seedance 2.5 提交失败，回落 EvoLink · task=${task.taskId} · ${reason}`,
    );
    task.fallbackReason = reason.slice(0, 200);
    task.byteplusTaskId = undefined;
    await writeTask(task);
    if (mini) await submitSeedanceMiniEvolink(task);
    else await submitSeedance25Evolink(task);
  }
}

/** hold 缺失/账本异常时的兜底直退：按任务里持久化的 deduct 同源退回。
 * 退前查真账 refundKey，重复调用不双退（与 paidJobLedger 对账同一套 marker）。 */
async function refundTaskDirect(task: CanvasVideoTaskRecord, reason: string): Promise<void> {
  if (task.creditsCharged <= 0) return;
  const d = task.deduct;
  if (d?.source === "admin" || d?.source === "none") return;
  const { hasRefundMarker, refundMarkerFor } = await import("./paidJobLedger.js");
  const seen = await hasRefundMarker(task.userId, refundMarkerFor(TASK_TYPE, task.taskId));
  if (seen === true) return; // 已在账，勿重复
  if (seen === null) throw new Error("db_unavailable_refund_deferred");
  if (d?.source === "team" && d.teamId != null && d.teamMemberId != null) {
    const { refundCreditsForDeductAmount } = await import("../credits.js");
    await refundCreditsForDeductAmount(
      task.userId,
      reason,
      {
        success: true,
        cost: task.creditsCharged,
        remainingBalance: -1,
        source: "team",
        teamId: d.teamId,
        teamMemberId: d.teamMemberId,
      } as Awaited<ReturnType<typeof import("../credits.js")["deductCreditsAmount"]>>,
      task.label,
    );
    return;
  }
  await refundCredits(task.userId, task.creditsCharged, reason);
}

async function failTask(
  task: CanvasVideoTaskRecord,
  error: string,
): Promise<CanvasVideoTaskRecord> {
  task.status = "failed";
  task.error = error.slice(0, 280);
  task.finishedAt = new Date().toISOString();
  await writeTask(task);
  const refundReason = `${task.label}·生成失败退回 [refundKey:${TASK_TYPE}/${task.taskId}]`;
  try {
    const out = await refundCreditsOnFailure(task.taskId, TASK_TYPE, "task_failed", task.error);
    // hold 缺失时账本正常 resolve {status:"missing"} 而非 reject——不兜底就一分不退
    if (out.status === "missing" && !out.refunded) {
      await refundTaskDirect(task, refundReason).catch((e) => {
        console.error("[canvasVideoTask] direct refund after missing hold failed", task.taskId, e);
      });
    }
  } catch {
    await refundTaskDirect(task, refundReason).catch((e) => {
      console.error("[canvasVideoTask] direct refund after ledger error failed", task.taskId, e);
    });
  }
  return task;
}

async function succeedTask(
  task: CanvasVideoTaskRecord,
  videoUrl: string,
  model: string,
  provider: string,
): Promise<CanvasVideoTaskRecord> {
  if (task.inkProduction) {
    const {settleCodeMotionRevisionCost}=await import("./codeMotionRevisionPricing.js");
    await settleCodeMotionRevisionCost(task, videoUrl);
  }
  task.status = "succeeded";
  task.videoUrl = videoUrl;
  task.model = model;
  task.provider = provider;
  task.finishedAt = new Date().toISOString();
  task.error = undefined;
  await writeTask(task);
  try {
    await unregisterActiveJob(task.taskId, TASK_TYPE, "settled");
  } catch (e) {
    // 结算失败不许静默吞：转 settlement_pending 持久态，reaper 只补结算不退款
    console.warn("[canvasVideoTask] settle 失败，转 settlement_pending", task.taskId, e);
    const { markSettlementPending } = await import("./paidJobLedger.js");
    await markSettlementPending(task.taskId, TASK_TYPE);
  }
  return task;
}

/**
 * 站内受保护稳定链(/api/canvas-media/…)外部供应商拿不到登录 Cookie,直接喂会 401(复审 P1-4)。
 * 提交前在已授权的服务端把它解析回短期签名 HTTPS;签名前必须验 task.userId 对该对象的
 * 真实归属(三审 P0-3,与 /api/canvas-media 路由同一把尺),未通过一律拒任务。
 */
/**
 * 扣费前读参考素材（如 HappyWan 实测参考视频时长）：与提交时同一套归属校验与签名，
 * 别人的素材在这里就拒，不会被拿去探测。
 */
export async function resolveCanvasVideoReferenceUrlForUser(userId: number, url: string): Promise<string> {
  return resolveProtectedTaskMediaUrl({ userId } as CanvasVideoTaskRecord, url);
}

async function resolveProtectedTaskMediaUrl(
  task: CanvasVideoTaskRecord,
  u: string,
  ownedVideoObjects?: ReadonlySet<string>,
): Promise<string> {
  const source = String(u || "").trim();
  const canvasMedia = source.match(
    /^(?:https?:\/\/[^/]+)?\/api\/canvas-media\/(.+)$/i,
  );
  if (canvasMedia) {
    const objectPath = decodeURIComponent(canvasMedia[1].split("?")[0]);
    if (!(await verifyCanvasMediaOwnership(task.userId, objectPath))) {
      throw new Error("参考素材归属校验未通过,已拒绝提交(请用自己画布里的素材)");
    }
    return signGcsObjectPathV4ReadUrl(
      getGcsBucketName(),
      objectPath,
      24 * 3600,
    );
  }

  const objectPath = extractSystemGcsObjectPath(source);
  if (!objectPath) {
    const encodedBucket = getGcsBucketName().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (
      new RegExp(`^gs://${encodedBucket}/`, "i").test(source) ||
      new RegExp(`^https://storage\\.googleapis\\.com/${encodedBucket}/`, "i").test(source)
    ) {
      throw new Error("参考素材对象路径无效,已在提交前停止生成");
    }
    if (/^https?:\/\//i.test(source)) return source;
    throw new Error("视频模型参考素材必须使用可读取的 URL,已在提交前停止生成");
  }
  // 1108 图库素材：只有本人为漫剧采用的场景参考图可作生成参考（空镜/其他用途在此拒绝）
  if (await assertManhuaStockReferenceObject(task.userId, objectPath)) {
    return signGcsObjectPathV4ReadUrl(getGcsBucketName(), objectPath, 24 * 3600);
  }
  const userId = String(task.userId);
  const isOwnUpload = objectPath.startsWith(userUploadsPrefix(userId));
  const isOwnVideoOutput = ownedVideoObjects?.has(objectPath) === true;
  const isOwnedGenerated =
    !isOwnUpload && !isOwnVideoOutput
      ? await verifyCanvasMediaOwnership(task.userId, objectPath).catch(() => false)
      : false;
  if (!isOwnUpload && !isOwnedGenerated && !isOwnVideoOutput) {
    throw new Error("参考素材尚未登记到当前账号,已在提交前停止生成");
  }
  return signGcsObjectPathV4ReadUrl(
    getGcsBucketName(),
    objectPath,
    24 * 3600,
  );
}

function extractSystemGcsObjectPath(source: string): string | null {
  const bucket = getGcsBucketName();
  const gs = source.match(/^gs:\/\/([^/]+)\/(.+)$/i);
  if (gs) {
    if (gs[1] !== bucket) return null;
    return normalizePostProdObjectName(gs[2]);
  }
  const https = source.match(
    /^https:\/\/storage\.googleapis\.com\/([^/]+)\/([^?]+)(?:\?.*)?$/i,
  );
  if (!https || https[1] !== bucket) return null;
  try {
    return normalizePostProdObjectName(decodeURIComponent(https[2]));
  } catch {
    return null;
  }
}

export async function loadSucceededCanvasVideoOutputObjects(
  userId: number,
): Promise<ReadonlySet<string>> {
  const dir = await getTaskDir();
  const objects = new Set<string>();
  let names: string[] = [];
  try {
    names = await fs.readdir(dir);
  } catch {
    return objects;
  }
  for (const name of names) {
    if (!name.endsWith(".json") || name.startsWith(".")) continue;
    const prior = await readTask(name.slice(0, -5));
    if (
      prior?.status !== "succeeded" ||
      prior.userId !== userId ||
      !prior.videoUrl
    ) {
      continue;
    }
    const objectPath = extractSystemGcsObjectPath(prior.videoUrl);
    if (objectPath) objects.add(objectPath);
  }
  return objects;
}

/** 云端媒体搬运期间持续记心跳，避免账本把有效任务误判失联。 */
async function withEnhancementHeartbeat<T>(taskId: string, work: () => Promise<T>): Promise<T> {
  const pulse = setInterval(() => { void heartbeatActiveJob(taskId, TASK_TYPE).catch(() => {}); }, 30_000);
  try { return await work(); } finally { clearInterval(pulse); }
}

async function submitUpstream(task: CanvasVideoTaskRecord): Promise<void> {
  if (task.inkProduction) {
    const { assertCodeMotionProductionVideoTask } = await import("./codeMotionProductionVideo");
    await assertCodeMotionProductionVideoTask(task);
  }
  if (task.engine === "omnihuman2-wavespeed") {
    if (!task.omni) throw new Error("数字人口播缺少已确认输入");
    const { prepareDigitalHumanOmni, omniProviderInput } = await import("./digitalHumanOmni");
    const prepared = await prepareDigitalHumanOmni(task.userId, { image: task.omni.image, audio: task.omni.audio, prompt: task.omni.prompt });
    if (prepared.fingerprint !== task.omni.fingerprint) throw new Error("素材内容已变化，未提交生成，请重新核对");
    const context = { userId: task.userId, requestId: task.omni.requestId };
    const input = omniProviderInput(prepared);
    const quote = await quoteWavespeedOmniHuman(context, input);
    if (quote.discountedPriceUsd > task.omni.maxPriceUsd + 0.000001) throw new Error("费用已上涨，未提交生成，请重新核价");
    task.omniQuoteEvidence = quote.evidence;
    task.omniSubmissionStartedAt = new Date().toISOString();
    await writeTask(task);
    const submitted = await submitWavespeedOmniHuman(context, input);
    task.wavespeedPredictionId = submitted.predictionId;
    task.omniSubmitEvidence = submitted.evidence;
    task.provider = "wavespeed"; task.model = "bytedance/omni-human-2.0";
    task.status = "running"; task.lastHeartbeatAt = new Date().toISOString();
    await writeTask(task);
    return;
  }

  if (task.engine === "seedance-openrouter") {
    const body = buildOpenRouterSeedanceSubmitBody({
      variant:
        task.seedanceVersion === "2.0-fast"
          ? "2.0-fast"
          : task.seedanceVersion === "2.5"
            ? "2.5"
            : "2.0",
      prompt: task.prompt,
      imageUrl: task.imageUrl,
      imageUrls: task.imageUrls,
      audioUrls: task.seedanceVersion === "2.5"
        ? await resolveCanvasVideoAudioUrls(task.audioUrls, task.userId)
        : task.audioUrls,
      aspectRatio: task.aspectRatio,
      duration: task.duration,
      quality: task.resolution,
      generateAudio: task.generateAudio,
    });
    const submitted = await submitOpenRouterVideoJob(body);
    task.openRouterJobId = submitted.openRouterJobId;
    task.pollingUrl = submitted.pollingUrl;
    task.model = submitted.model;
    task.provider = "openrouter";
    task.status = "running";
    task.startedAt = task.startedAt || new Date().toISOString();
    await writeTask(task);
    if (submitted.immediateSourceUrl) {
      const videoUrl = await mirrorOpenRouterVideoSourceUrl(
        submitted.immediateSourceUrl,
        submitted.apiKey,
        { keyPrefix: "canvas-video/seedance", required: true },
      );
      await succeedTask(task, videoUrl, submitted.model, "openrouter");
    }
    return;
  }

  if (task.engine === "hailuo-evolink") {
    const input = {
      prompt: task.prompt,
      imageUrls: await Promise.all(Array.from(new Set([task.imageUrl, ...(task.imageUrls || [])].filter(Boolean) as string[])).map(u => resolveProtectedTaskMediaUrl(task, u))),
      videoUrls: await resolveTaskVideoReferences(task, task.videoUrls || []),
      audioUrls: await resolveCanvasVideoAudioUrls(task.audioUrls, task.userId),
      duration: task.duration, resolution: task.resolution || "768p", aspectRatio: task.aspectRatio || "16:9",
    };
    await preflightH3ReferenceMedia(input);
    task.h3SubmissionStartedAt = new Date().toISOString();
    await writeTask(task);
    try {
      const submitted = await submitEvolinkH3(input);
      task.evolinkTaskId = submitted.evolinkTaskId;
      task.model = EVOLINK_H3_MODEL;
      task.provider = "evolink";
      task.status = "running";
      task.startedAt = task.startedAt || new Date().toISOString();
      await writeTask(task);
    } catch (error) {
      if ((error as { kind?: string } | null)?.kind !== "rejected") {
        task.status = "reconcile_manual";
        task.error = "H3 提交结果待核对，已停止自动重试；不会重复生成或自动退款";
        task.finishedAt = new Date().toISOString();
        await writeTask(task);
        await pauseActiveJob(task.taskId, TASK_TYPE).catch(() => {});
        return;
      }
      throw error;
    }
    return;
  }

  if (task.engine === "hailuo-openrouter") {
    const body = buildHailuoSubmitBodyFromTask(task);
    const submitted = await submitOpenRouterVideoJob(body);
    task.openRouterJobId = submitted.openRouterJobId;
    task.pollingUrl = submitted.pollingUrl;
    task.model = submitted.model;
    task.provider = "openrouter";
    task.status = "running";
    task.startedAt = task.startedAt || new Date().toISOString();
    await writeTask(task);
    if (submitted.immediateSourceUrl) {
      const videoUrl = await mirrorOpenRouterVideoSourceUrl(
        submitted.immediateSourceUrl,
        submitted.apiKey,
        { keyPrefix: "canvas-video/hailuo", required: true },
      );
      await succeedTask(task, videoUrl, submitted.model, "openrouter");
    }
    return;
  }

  if (isHappyHorseEngine(task.engine)) {
    const imageUrl = String(task.imageUrl || task.imageUrls?.[0] || "").trim();
    if (!imageUrl) throw new Error("Happy Horse 成片需要至少一张首帧参考图");
    /**
     * 0825 拆百炼三通道：EvoLink → OpenRouter → WaveSpeed（用户拍板顺序）。
     * 百炼在途老单（bailianTaskId）needsSubmit=false 只走轮询收尾，此处不会再建。
     * 已路由过的具体引擎 pin 回原通道（句柄语义不同不能混）。
     */
    const pinChannel =
      task.engine === "happyhorse-evolink" ? ("evolink" as const)
        : task.engine === "happyhorse-wavespeed" ? ("wavespeed" as const)
          : task.engine === "happyhorse-openrouter" ? ("openrouter" as const)
            : undefined;
    let routed: Awaited<ReturnType<typeof submitHappyHorseViaChannels>>;
    try {
      const extraRefs: string[] = [];
      for (const u of (task.imageUrls || []).filter(Boolean)) {
        extraRefs.push(await resolveProtectedTaskMediaUrl(task, u));
      }
      routed = await submitHappyHorseViaChannels({
        prompt: task.prompt,
        imageUrl: await resolveProtectedTaskMediaUrl(task, imageUrl),
        // ≥2 张有效图时路由自动切 r2v 多图参考（0825 自由画布新能力）；单图保持首帧
        imageUrls: extraRefs,
        duration: task.duration,
        resolution: task.resolution || "720p",
        aspectRatio: task.aspectRatio,
        seed: task.seed,
      }, undefined, pinChannel);
    } catch (error) {
      // unknown = 上游可能已建单：转对账、不退款（与 wan30/旧百炼分支同一铁律）
      if ((error as { kind?: string } | null)?.kind === "unknown") {
        task.status = "reconcile_manual";
        task.error = "成片提交结果无法确认，为避免重复生成已停止自动重试，转人工对账";
        task.lastTransientError = (error instanceof Error ? error.message : String(error)).slice(0, 280);
        task.finishedAt = new Date().toISOString();
        await writeTask(task);
        await pauseActiveJob(task.taskId, TASK_TYPE).catch(() => {});
        return;
      }
      throw error;
    }
    const { submitted, skippedZh } = routed;
    if (skippedZh.length) {
      console.warn(`[canvasVideoTask] happyhorse 路由跳过: ${skippedZh.join("；")}`);
    }
    task.status = "running";
    task.startedAt = task.startedAt || new Date().toISOString();
    if (submitted.channel === "evolink") {
      task.engine = "happyhorse-evolink";
      task.provider = "evolink";
      task.model = task.model || "happyhorse-1.1";
      task.evolinkTaskId = submitted.evolinkTaskId;
      await writeTask(task);
      if (submitted.immediateSourceUrl) {
        // 句柄已落盘、上游已计费——镜像抖动是瞬态，交给轮询重取
        try {
          const videoUrl = await mirrorSeedanceMp4ToGcsSignedUrl(submitted.immediateSourceUrl);
          await succeedTask(task, videoUrl, task.model || "happyhorse-1.1", "evolink");
        } catch (mirrorError) {
          task.lastTransientError =
            (mirrorError instanceof Error ? mirrorError.message : String(mirrorError)).slice(0, 280);
          await writeTask(task);
        }
      }
      return;
    }
    if (submitted.channel === "wavespeed") {
      task.engine = "happyhorse-wavespeed";
      task.provider = "wavespeed";
      task.model = task.model || "happyhorse-1.1";
      task.wavespeedPredictionId = submitted.predictionId;
      await writeTask(task);
      return;
    }
    task.engine = "happyhorse-openrouter";
    task.provider = "openrouter";
    task.openRouterJobId = submitted.openRouterJobId;
    task.pollingUrl = submitted.pollingUrl;
    task.model = submitted.model;
    await writeTask(task);
    if (submitted.immediateSourceUrl) {
      try {
        const videoUrl = await mirrorOpenRouterVideoSourceUrl(
          submitted.immediateSourceUrl,
          submitted.apiKey,
          { keyPrefix: "canvas-video/happyhorse", required: true },
        );
        await succeedTask(task, videoUrl, submitted.model, "openrouter");
      } catch (mirrorError) {
        task.lastTransientError =
          (mirrorError instanceof Error ? mirrorError.message : String(mirrorError)).slice(0, 280);
        await writeTask(task);
      }
    }
    return;
  }

  if (task.engine === "seedance25-byteplus" || task.engine === "seedance-mini-byteplus") {
    await submitSeedance25Byteplus(task);
    return;
  }

  if (task.engine === "seedance26-evolink" || task.engine === "seedance26-wavespeed") {
    await submitSeedance26(task);
    return;
  }

  if (task.engine === "happywan-evolink") {
    await submitHappyWan(task);
    return;
  }

  if (task.engine === "seedance-mini-evolink") {
    await submitSeedanceMiniEvolink(task);
    return;
  }

  if (task.engine === "seedance20-evolink") {
    await submitSeedance20Evolink(task);
    return;
  }

  if (isWan30Engine(task.engine)) {
    const resolveProtectedMediaUrl = (u: string) => resolveProtectedTaskMediaUrl(task, u);
    const images: string[] = [];
    for (const u of (task.imageUrls || []).filter(Boolean)) images.push(await resolveProtectedMediaUrl(u));
    if (!images.length && task.imageUrl) images.push(await resolveProtectedMediaUrl(task.imageUrl));
    /**
     * 三通道路由（0825 拍板：OpenRouter → EvoLink → WaveSpeed，不走百炼官方）。
     * 七审第5条：已路由过的引擎（崩溃恢复重提交）用 pinChannel 真正钉死原通道——
     * 上一版只有注释承诺；跨通道重路由会让一个订单在两家各建一单。
     */
    const pinChannel =
      task.engine === "wan30-wavespeed" ? ("wavespeed" as const)
        : task.engine === "wan30-evolink" ? ("evolink" as const)
          : task.engine === "wan30-openrouter" ? ("openrouter" as const)
            : undefined;
    let routed: Awaited<ReturnType<typeof submitWan30ViaChannels>>;
    try {
      routed = await submitWan30ViaChannels({
        prompt: task.prompt,
        imageUrls: images,
        audioUrls: await Promise.all((task.audioUrls || []).map((u) => resolveProtectedMediaUrl(u))),
        videoUrls: await resolveTaskVideoReferences(task, task.videoUrls || []),
        duration: task.duration,
        resolution: task.resolution || "720p",
        aspectRatio: task.aspectRatio,
        seed: task.seed,
        thinkingMode: true,
        generateAudio: task.generateAudio !== false,
      }, undefined, pinChannel);
    } catch (error) {
      /**
       * 七审第1条（四个角度同点命中）：unknown = 上游可能已建单开跑。
       * 照 HappyHorse 样板转 reconcile_manual：停自动化、不退款、人工对账——
       * 走 failTask 退款就是「上游照烧、用户白拿退款、重试再烧一单」。
       */
      if ((error as { kind?: string } | null)?.kind === "unknown") {
        task.status = "reconcile_manual";
        task.error = "成片提交结果无法确认，为避免重复生成已停止自动重试，转人工对账";
        task.lastTransientError = (error instanceof Error ? error.message : String(error)).slice(0, 280);
        task.finishedAt = new Date().toISOString();
        await writeTask(task);
        await pauseActiveJob(task.taskId, TASK_TYPE).catch(() => {});
        return;
      }
      throw error;
    }
    const { submitted, skippedZh } = routed;
    if (skippedZh.length) {
      console.warn(`[canvasVideoTask] wan30 路由跳过: ${skippedZh.join("；")}`);
    }
    task.model = task.model || "wan-3.0";
    task.status = "running";
    task.startedAt = task.startedAt || new Date().toISOString();
    if (submitted.channel === "wavespeed") {
      task.engine = "wan30-wavespeed";
      task.provider = "wavespeed";
      task.wavespeedPredictionId = submitted.predictionId;
      await writeTask(task);
      return;
    }
    if (submitted.channel === "evolink") {
      task.engine = "wan30-evolink";
      task.provider = "evolink";
      task.evolinkTaskId = submitted.evolinkTaskId;
      await writeTask(task);
      if (submitted.immediateSourceUrl) {
        /**
         * 七审第3条：句柄已落盘、上游已完成并计费——镜像抖动是瞬态，
         * 留 running 让轮询下一轮重取，绝不 failTask 退掉一条已交付的视频。
         */
        try {
          const videoUrl = await mirrorSeedanceMp4ToGcsSignedUrl(submitted.immediateSourceUrl);
          await succeedTask(task, videoUrl, "wan-3.0", "evolink");
        } catch (mirrorError) {
          task.lastTransientError =
            (mirrorError instanceof Error ? mirrorError.message : String(mirrorError)).slice(0, 280);
          await writeTask(task);
        }
      }
      return;
    }
    task.engine = "wan30-openrouter";
    task.provider = "openrouter";
    task.openRouterJobId = submitted.openRouterJobId;
    task.pollingUrl = submitted.pollingUrl;
    await writeTask(task);
    if (submitted.immediateSourceUrl) {
      try {
        const videoUrl = await mirrorOpenRouterVideoSourceUrl(
          submitted.immediateSourceUrl,
          submitted.apiKey,
          { keyPrefix: "canvas-video/wan30", required: true },
        );
        await succeedTask(task, videoUrl, "wan-3.0", "openrouter");
      } catch (mirrorError) {
        task.lastTransientError =
          (mirrorError instanceof Error ? mirrorError.message : String(mirrorError)).slice(0, 280);
        await writeTask(task);
      }
    }
    return;
  }

  if (task.engine === "wavespeed-upscale") {
    const source = String(task.upscaleSourceUrl || "").trim();
    if (!source) throw new Error("缺少要放大的视频地址");
    if (!task.upscaleTarget && !task.frameTargetFps) throw new Error("缺少高清放大或补帧目标");
    if (!task.originalAudioPrepared && (task.upscaleTarget || task.enhancePhase === "interpolate")) {
      const { preserveOriginalVideoAudio } = await import("./videoEnhanceOutput.js");
      task.originalAudioSource = await withEnhancementHeartbeat(task.taskId, () => preserveOriginalVideoAudio(task.enhanceOriginalSource || source, task.userId)) || undefined;
      task.originalAudioPrepared = true;
      await writeTask(task);
    }
    if (task.frameTargetFps && task.enhancePhase === "interpolate") {
      task.upscaleSubmissionStartedAt = new Date().toISOString();
      try { await writeTask(task); } catch { throw new SubmitRejectedError("补帧提交前保存失败，未发送请求"); }
      const submitted = await submitWavespeedVideoFrameIncrease({
        taskId: `${task.taskId}-fps-${task.framePassesCompleted || 0}`,
        videoUrl: task.frameStageUrl || source,
      });
      task.wavespeedPredictionId = submitted.predictionId;
      task.framePredictionIds = [...(task.framePredictionIds || []), submitted.predictionId];
      task.model = "video-fps-increaser";
      task.provider = "wavespeed";
      task.status = "running";
      task.startedAt = task.startedAt || new Date().toISOString();
      await writeTask(task);
      return;
    }
    if (!task.upscaleTarget && task.frameStageUrl) {
      const { signGsUriV4ReadUrl } = await import("./gcs.js");
      await succeedTask(task, task.frameStageUrl.startsWith("gs://") ? signGsUriV4ReadUrl(task.frameStageUrl, 604800) : task.frameStageUrl, "video-fps-increaser", "wavespeed");
      return;
    }
    task.upscaleSubmissionStartedAt = new Date().toISOString();
    try { await writeTask(task); } catch { throw new SubmitRejectedError("提交前保存失败，未发送超分请求"); }
    const submitted = await submitWavespeedVideoUpscale({
      taskId: task.taskId,
      videoUrl: task.frameStageUrl || source,
      target: task.upscaleTarget,
    });
    task.wavespeedPredictionId = submitted.predictionId;
    task.model = "bytedance-video-upscaler";
    task.provider = "wavespeed";
    task.status = "running";
    task.startedAt = task.startedAt || new Date().toISOString();
    await writeTask(task);
    return;
  }

  // seedance25-evolink
  await submitSeedance25Evolink(task);
}

/**
 * 推进入口：在「本任务」证据上下文里跑，期间每次上游调用都永久保存 request / raw / parsed
 *（见 canvasVideoUpstreamEvidence；失败、重试、中止都留，无删除路径）。
 */
async function advanceTask(taskId: string): Promise<CanvasVideoTaskRecord | null> {
  if (inflight.has(taskId)) return readTask(taskId);
  const head = await readTask(taskId);
  if (!head) return null;
  if (!/^[0-9]+$/.test(String(head.userId))) return advanceTaskInner(taskId);
  return runWithCanvasVideoEvidence({ userId: head.userId, taskId: head.taskId }, () => advanceTaskInner(taskId));
}

async function advanceTaskInner(taskId: string): Promise<CanvasVideoTaskRecord | null> {
  if (inflight.has(taskId)) return readTask(taskId);
  inflight.add(taskId);
  try {
    const task = await readTask(taskId);
    if (!task) return null;
    if (
      task.status === "succeeded" ||
      task.status === "failed" ||
      task.status === "reconcile_manual"
    ) {
      return task;
    }

    await heartbeatActiveJob(task.taskId, TASK_TYPE).catch(() => {});

    if (task.engine === "omnihuman2-wavespeed" && task.omniSubmissionStartedAt && !task.wavespeedPredictionId) {
      task.status = "reconcile_manual"; task.error = "数字人口播提交回执待核对，已停止重复提交";
      await writeTask(task); await pauseActiveJob(task.taskId, TASK_TYPE).catch(() => {}); return task;
    }

    if (task.engine === "wavespeed-upscale" && task.frameTargetFps && task.enhancePhase === "interpolate" && !task.enhancePipelineVersion) {
      task.status = "reconcile_manual";
      task.error = "旧补帧任务未自动切换至AI付费链路，请核对原任务";
      await writeTask(task);
      await pauseActiveJob(task.taskId, TASK_TYPE).catch(() => {});
      return task;
    }

    if (task.inkProduction && task.inkProductionSubmissionStartedAt && !task.evolinkTaskId) {
      task.status = "reconcile_manual"; task.error = "映客视频创建回执待核对，已停止重复提交与自动退款";
      await writeTask(task); await pauseActiveJob(task.taskId, TASK_TYPE).catch(() => {}); return task;
    }

    if (task.engine === "seedance25-byteplus" && task.inkProductionByteplusSubmissionStartedAt && !task.byteplusTaskId) {
      task.status = "reconcile_manual";task.error = "映客BytePlus创建回执待核对，已停止重复提交与自动退款";
      await writeTask(task);await pauseActiveJob(task.taskId,TASK_TYPE).catch(()=>{});return task;
    }

    if (task.engine === "seedance-mini-byteplus" && task.miniByteplusSubmissionStartedAt && !task.byteplusTaskId) {
      task.status = "reconcile_manual";
      task.error = "BytePlus Mini创建回执待核对，已停止重复提交";
      await writeTask(task);
      await pauseActiveJob(task.taskId, TASK_TYPE).catch(() => {});
      return task;
    }

    if (
      (task.engine === "seedance26-evolink" || task.engine === "seedance26-wavespeed") &&
      task.seedance26SubmissionStartedAt &&
      !task.evolinkTaskId &&
      !task.wavespeedPredictionId
    ) {
      task.status = "reconcile_manual";
      task.error = "成片提交回执待核对，已停止重复提交与自动退款";
      await writeTask(task);
      await pauseActiveJob(task.taskId, TASK_TYPE).catch(() => {});
      return task;
    }

    if (task.engine === "happywan-evolink" && task.happyWanSubmissionStartedAt && !task.evolinkTaskId) {
      task.status = "reconcile_manual";
      task.error = "成片提交回执待核对，已停止重复提交与自动退款";
      await writeTask(task);
      await pauseActiveJob(task.taskId, TASK_TYPE).catch(() => {});
      return task;
    }

    if (task.engine === "hailuo-evolink" && task.h3SubmissionStartedAt && !task.evolinkTaskId) {
      task.status = "reconcile_manual";
      task.error = "H3 提交回执尚未持久化，请核对原任务；已停止自动重试";
      await writeTask(task);
      await pauseActiveJob(task.taskId, TASK_TYPE).catch(() => {});
      return task;
    }

    if (task.engine === "wavespeed-upscale" && task.upscaleSubmissionStartedAt && !task.wavespeedPredictionId) {
      task.status = "reconcile_manual";
      task.error = "超分提交结果尚未确认，已停止重复提交并转对账";
      await writeTask(task);
      await pauseActiveJob(task.taskId, TASK_TYPE).catch(() => {});
      return task;
    }

    if (task.engine === "wavespeed-upscale" && task.enhancePhase === "interpolate" && !task.wavespeedPredictionId) {
      // 仅未提交的下一阶段可排队；提交前marker防止重启后重复付费。
      task.status = "queued";
    }
    const createdMs = taskHeartbeatTime(task);
    const deadlineMs = maxPollMs(task.engine) + (task.engine === "wavespeed-upscale" && task.frameTargetFps ? 30 * 60 * 1000 * Math.max(1, task.framePasses || 0) : 0);
    if (Date.now() - createdMs > deadlineMs) {
      if (!hasProviderTask(task)) {
        // 从未提交到上游：上游没在烧钱，按失败退分是安全的
        return failTask(
          task,
          `视频生成超时（${Math.round(deadlineMs / 60_000)} 分钟）`,
        );
      }
      if (task.status !== "timed_out_pending_reconcile") {
        // 上游任务还在（不可取消、积分已扣）：不能当失败退分——实测 4K 要 968s，
        // 超线任务常常晚点就成功。转对账态继续轮询；晚到的成功照常入账。
        task.status = "timed_out_pending_reconcile";
        task.timedOutAt = task.timedOutAt || new Date().toISOString();
        await writeTask(task);
      }
      const timedOutMs = Date.parse(task.timedOutAt || "") || Date.now();
      if (Date.now() - timedOutMs > RECONCILE_EXTRA_MS) {
        // 对账窗口也尽了还确认不了终态 → 停轮询转人工；不自动退分
        // （hold 侧 pause 掉，由账本 resumable 24h 硬底做最终兜底退分）
        task.status = "reconcile_manual";
        task.error = "上游任务长时间无法确认最终状态，已转人工对账";
        task.finishedAt = new Date().toISOString();
        await writeTask(task);
        await pauseActiveJob(task.taskId, TASK_TYPE).catch(() => {});
        return task;
      }
      // 对账态继续走下面的轮询逻辑
    }

    const needsSubmit = canvasVideoTaskNeedsSubmit(task);

    if (needsSubmit) {
      try {
        await submitUpstream(task);
        const after = await readTask(taskId);
        if (
          after?.status === "succeeded" ||
          after?.status === "failed" ||
          after?.status === "reconcile_manual"
        ) {
          return after;
        }
      } catch (error) {
        if (task.engine === "omnihuman2-wavespeed" && task.omniSubmissionStartedAt && (error as { kind?: string })?.kind !== "rejected") {
          if (task.wavespeedPredictionId) { await writeTask(task).catch(() => {}); return task; }
          task.status = "reconcile_manual"; task.error = "数字人口播提交结果未知，请核对原任务，不重复生成";
          await writeTask(task).catch(() => {}); await pauseActiveJob(task.taskId, TASK_TYPE).catch(() => {}); return task;
        }
        if (error instanceof ReferenceVideoPending) {
          task.lastTransientError = error.message;
          await writeTask(task);
          return task;
        }
        if (error instanceof ReferenceVideoUnknown) {
          task.status = "reconcile_manual"; task.error = error.message;
          await writeTask(task); await pauseActiveJob(task.taskId, TASK_TYPE).catch(() => {});
          return task;
        }
        if (task.inkProduction && task.inkProductionSubmissionStartedAt && (error as { kind?: string })?.kind !== "rejected") {
          task.lastTransientError = (error instanceof Error ? error.message : String(error)).slice(0,280);
          if (task.evolinkTaskId) { await writeTask(task).catch(() => {}); return task; }
          task.status = "reconcile_manual"; task.error = "映客视频创建结果未知，请核对原任务；不重复生成或自动退款";
          await writeTask(task).catch(() => {}); await pauseActiveJob(task.taskId, TASK_TYPE).catch(() => {}); return task;
        }
        if (task.inkProduction && task.inkProductionByteplusSubmissionStartedAt && (error as {kind?:string})?.kind !== "rejected") {
          task.lastTransientError=(error instanceof Error ? error.message : String(error)).slice(0,280);
          if (task.byteplusTaskId) {await writeTask(task).catch(()=>{});return task;}
          task.status="reconcile_manual";task.error="映客BytePlus创建结果未知，请核对原任务；不重复生成或自动退款";
          await writeTask(task).catch(()=>{});await pauseActiveJob(task.taskId,TASK_TYPE).catch(()=>{});return task;
        }
        if (task.engine === "seedance-mini-byteplus" && task.miniByteplusSubmissionStartedAt && (error as { kind?: string })?.kind !== "rejected") {
          if (task.byteplusTaskId) {
            // 已受理但镜像/写盘后续故障，保留同任务轮询，不重复创建或退款。
            task.lastTransientError = (error instanceof Error ? error.message : String(error)).slice(0, 280);
            await writeTask(task).catch(() => {});
            return task;
          }
          task.status = "reconcile_manual";
          task.error = "BytePlus Mini创建结果未知，请核对原任务；不重复生成或自动退款";
          task.lastTransientError = (error instanceof Error ? error.message : String(error)).slice(0, 280);
          await writeTask(task).catch(() => {});
          await pauseActiveJob(task.taskId, TASK_TYPE).catch(() => {});
          return task;
        }
        if (
          (task.engine === "seedance26-evolink" || task.engine === "seedance26-wavespeed") &&
          task.seedance26SubmissionStartedAt &&
          (error as { kind?: string })?.kind !== "rejected"
        ) {
          task.lastTransientError = (error instanceof Error ? error.message : String(error)).slice(0, 280);
          if (task.evolinkTaskId || task.wavespeedPredictionId) {
            // 已受理、后续镜像 / 写盘故障：保留同任务轮询，不重投不退款
            await writeTask(task).catch(() => {});
            return task;
          }
          task.status = "reconcile_manual";
          task.error = "成片提交结果未知，请核对原任务；不重复生成或自动退款";
          await writeTask(task).catch(() => {});
          await pauseActiveJob(task.taskId, TASK_TYPE).catch(() => {});
          return task;
        }
        if (task.engine === "happywan-evolink" && task.happyWanSubmissionStartedAt && (error as { kind?: string })?.kind !== "rejected") {
          task.lastTransientError = (error instanceof Error ? error.message : String(error)).slice(0, 280);
          if (task.evolinkTaskId) {
            // 已受理、后续镜像 / 写盘故障：保留同任务轮询，不重投不退款
            await writeTask(task).catch(() => {});
            return task;
          }
          task.status = "reconcile_manual";
          task.error = "成片提交结果未知，请核对原任务；不重复生成或自动退款";
          await writeTask(task).catch(() => {});
          await pauseActiveJob(task.taskId, TASK_TYPE).catch(() => {});
          return task;
        }
        if (task.engine === "hailuo-evolink" && task.h3SubmissionStartedAt && (error as { kind?: string })?.kind !== "rejected") {
          task.status = "reconcile_manual";
          task.error = "H3 提交状态待核对，请勿重复生成";
          await writeTask(task).catch(() => {});
          await pauseActiveJob(task.taskId, TASK_TYPE).catch(() => {});
          return task;
        }
        if (task.engine === "wavespeed-upscale" && task.upscaleSubmissionStartedAt && (error as { kind?: string })?.kind !== "rejected") {
          task.status = "reconcile_manual";
          task.error = "超分提交结果尚未确认，已转对账，请勿重复提交";
          await writeTask(task);
          await pauseActiveJob(task.taskId, TASK_TYPE).catch(() => {});
          return task;
        }
        return failTask(task, error instanceof Error ? error.message : "成片创建失败");
      }
    }

    const current = (await readTask(taskId)) || task;
    if (current.status === "succeeded" || current.status === "failed") {
      return current;
    }

    try {
      if (current.engine === "omnihuman2-wavespeed") {
        if (!current.omni || !current.wavespeedPredictionId) throw new Error("数字人口播原任务回执缺失，请核对");
        const snap = await pollWavespeedOmniHuman({ userId: current.userId, requestId: current.omni.requestId }, current.wavespeedPredictionId);
        if (snap.state === "failed") return failTask(current, snap.error);
        if (snap.state === "running") {
          if (["created", "pending", "processing", "running", "queued"].includes(snap.status)) {
            current.lastHeartbeatAt = new Date().toISOString(); current.status = "running"; current.timedOutAt = undefined;
          }
          current.lastTransientError = snap.status.includes("unconfirmed") ? "原任务查询结果待核对" : undefined;
          await writeTask(current); return current;
        }
        current.lastHeartbeatAt = new Date().toISOString();
        await writeTask(current);
        const result = await saveDigitalHumanOmniOutput(current.userId, snap.sourceUrl, current.omni.durationSec);
        return succeedTask(current, result.url, "bytedance/omni-human-2.0", "wavespeed");
      }
      if (current.engine === "seedance25-byteplus" || current.engine === "seedance-mini-byteplus") {
        if (!current.byteplusTaskId) {
          return failTask(current, "视频服务未返回任务编号");
        }
        const snap = await pollByteplusVideoTaskOnce(
          current.byteplusTaskId,
          `Seedance ${current.seedanceVersion || "2.5"}`,
          current.mvShot ? async receipt => { await persistMvShotTerminalReceipt(current, "byteplus", receipt); } : undefined,
        );
        if (snap.state === "running") {
          if (isTaskHeartbeatStatus(snap.status)) {
            current.lastHeartbeatAt = new Date().toISOString();
            current.status = "running";
            current.timedOutAt = undefined;
          }
          current.status = activePollStatus(current);
          current.lastTransientError = snap.status.startsWith("transient_") ? snap.status : undefined;
          await writeTask(current);
          return current;
        }
        if (snap.state === "failed") {
          // 2.5 的明确失败终态统一转交；Mini 保留原有回落条件。
          const reason = snap.error;
          if (!isByteplusFallbackableError(Object.assign(new Error(reason), { kind: "rejected" }), current.engine === "seedance25-byteplus")) return failTask(current, reason);
          if (isEvolinkSeedanceConfigured() && !current.evolinkTaskId) {
            console.warn(
              `[canvasVideoTask] BytePlus 任务失败，回落 EvoLink · task=${current.taskId} · ${reason}`,
            );
            current.fallbackReason = reason.slice(0, 200);
            current.byteplusTaskId = undefined;
            const mini = current.engine === "seedance-mini-byteplus";
            current.engine = mini ? "seedance-mini-evolink" : "seedance25-evolink";
            current.status = "queued";
            await writeTask(current);
            try {
              if (mini) await submitSeedanceMiniEvolink(current);
              else await submitSeedance25Evolink(current);
              const after = await readTask(taskId);
              return after || current;
            } catch (error) {
              return failTask(
                current,
                error instanceof Error ? error.message : reason,
              );
            }
          }
          return failTask(current, snap.error);
        }
        const videoUrl = await mirrorSeedanceMp4ToGcsSignedUrl(snap.sourceUrl);
        return succeedTask(
          current,
          videoUrl,
          current.model || (current.engine === "seedance-mini-byteplus" ? "dreamina-seedance-2-0-mini" : "dreamina-seedance-2-5"),
          "byteplus",
        );
      }

      if (current.engine === "seedance26-wavespeed") {
        if (!current.wavespeedPredictionId) {
          return failTask(current, "视频服务未返回任务编号");
        }
        const snap = await pollSeedance26WavespeedOnce(
          current.wavespeedPredictionId,
          current.mvShot ? async receipt => { await persistMvShotTerminalReceipt(current, "wavespeed", receipt); } : undefined,
        );
        if (snap.state === "running") {
          if (isTaskHeartbeatStatus(snap.status)) {
            current.lastHeartbeatAt = new Date().toISOString();
            current.status = "running";
            current.timedOutAt = undefined;
          }
          current.status = activePollStatus(current);
          current.lastTransientError = snap.status.startsWith("transient_") ? snap.status : undefined;
          await writeTask(current);
          return current;
        }
        if (snap.state === "failed") return failTask(current, snap.error);
        const videoUrl = await mirrorSeedanceMp4ToGcsSignedUrl(snap.sourceUrl);
        return succeedTask(current, videoUrl, current.model || `seedance-${current.seedanceVersion}`, "wavespeed");
      }

      if (usesEvolinkTaskId(current.engine)) {
        const isMini = current.engine === "seedance-mini-evolink";
        if (!current.evolinkTaskId) {
          return failTask(current, "视频服务未返回任务编号");
        }
        const snap = await pollEvolinkVideoTaskOnce(
          current.evolinkTaskId,
          current.engine === "hailuo-evolink" ? "MiniMax H3"
            : current.engine === "happywan-evolink" ? "成片"
              : `Seedance ${current.seedanceVersion || (isMini ? "2.0-mini" : "2.5")}`,
          current.inkProduction ? async receipt => {
            const {persistCodeMotionRevisionTerminal}=await import("./codeMotionRevisionPricing.js");
            await persistCodeMotionRevisionTerminal(current,receipt);
          } : current.mvShot ? async receipt => {
            await persistMvShotTerminalReceipt(current, "evolink", receipt);
          } : undefined,
        );
        if (snap.state === "running") {
          if (isTaskHeartbeatStatus(snap.status)) {
            current.lastHeartbeatAt = new Date().toISOString();
            current.status = "running";
            current.timedOutAt = undefined;
          }
          current.status = activePollStatus(current);
          current.lastTransientError = snap.status.startsWith("transient_") ? snap.status : undefined;
          await writeTask(current);
          return current;
        }
        if (snap.state === "failed") return failTask(current, snap.error);
        const videoUrl = await mirrorSeedanceMp4ToGcsSignedUrl(snap.sourceUrl);
        return succeedTask(
          current,
          videoUrl,
          current.model ||
            (current.engine === "hailuo-evolink"
              ? EVOLINK_H3_MODEL
              : isMini
                ? "seedance-2.0-mini"
                : current.engine === "seedance26-evolink"
                  ? `seedance-${current.seedanceVersion}`
                  : "seedance-2.5"),
          "evolink",
        );
      }

      /** happyhorse-auto+句柄：按句柄归位成具体引擎（与 wan30-auto 同一容错口径） */
      if (current.engine === "happyhorse-auto") {
        if (current.evolinkTaskId) current.engine = "happyhorse-evolink";
        else if (current.wavespeedPredictionId) current.engine = "happyhorse-wavespeed";
        else if (current.pollingUrl || current.bailianTaskId) current.engine = "happyhorse-openrouter";
        if (current.engine !== "happyhorse-auto") await writeTask(current);
      }

      if (current.engine === "happyhorse-evolink") {
        if (!current.evolinkTaskId) {
          return failTask(current, "照片动画服务未返回任务编号");
        }
        const snap = await pollEvolinkVideoTaskOnce(current.evolinkTaskId, "HappyHorse");
        if (snap.state === "running") {
          if (isTaskHeartbeatStatus(snap.status)) {
            current.lastHeartbeatAt = new Date().toISOString();
            current.status = "running";
            current.timedOutAt = undefined;
          }
          current.status = activePollStatus(current);
          current.lastTransientError = snap.status.startsWith("transient_") ? snap.status : undefined;
          await writeTask(current);
          return current;
        }
        if (snap.state === "failed") return failTask(current, snap.error);
        const videoUrl = await mirrorSeedanceMp4ToGcsSignedUrl(snap.sourceUrl);
        return succeedTask(current, videoUrl, current.model || "happyhorse-1.1", "evolink");
      }

      if (current.engine === "happyhorse-wavespeed") {
        if (!current.wavespeedPredictionId) {
          return failTask(current, "照片动画服务未返回任务编号");
        }
        const snap = await pollWavespeedWanOnce(current.wavespeedPredictionId);
        if (snap.state === "running") {
          if (isTaskHeartbeatStatus(snap.status)) {
            current.lastHeartbeatAt = new Date().toISOString();
            current.status = "running";
            current.timedOutAt = undefined;
          }
          current.status = activePollStatus(current);
          current.lastTransientError = snap.status.startsWith("transient_") ? snap.status : undefined;
          await writeTask(current);
          return current;
        }
        if (snap.state === "failed") return failTask(current, snap.error);
        const videoUrl = await mirrorSeedanceMp4ToGcsSignedUrl(snap.sourceUrl);
        return succeedTask(current, videoUrl, current.model || "happyhorse-1.1", "wavespeed");
      }

      /**
       * 七审第2条：wan30-auto+句柄（引擎改写落盘失败的容错态）此前无轮询分支，
       * 会掉进 !pollingUrl 的 failTask 假失败真退款。先按句柄归位成具体引擎再走分支。
       */
      if (current.engine === "wan30-auto") {
        if (current.evolinkTaskId) current.engine = "wan30-evolink";
        else if (current.wavespeedPredictionId) current.engine = "wan30-wavespeed";
        else if (current.pollingUrl) current.engine = "wan30-openrouter";
        if (current.engine !== "wan30-auto") await writeTask(current);
      }

      if (current.engine === "wan30-evolink") {
        if (!current.evolinkTaskId) {
          return failTask(current, "Wan 3.0 服务未返回任务编号");
        }
        const snap = await pollEvolinkVideoTaskOnce(current.evolinkTaskId, "Wan 3.0");
        if (snap.state === "running") {
          if (isTaskHeartbeatStatus(snap.status)) {
            current.lastHeartbeatAt = new Date().toISOString();
            current.status = "running";
            current.timedOutAt = undefined;
          }
          current.status = activePollStatus(current);
          current.lastTransientError = snap.status.startsWith("transient_") ? snap.status : undefined;
          await writeTask(current);
          return current;
        }
        if (snap.state === "failed") return failTask(current, snap.error);
        // 上游直链短期有效，镜像 GCS 再交付（存储签名铁律）
        const videoUrl = await mirrorSeedanceMp4ToGcsSignedUrl(snap.sourceUrl);
        return succeedTask(current, videoUrl, current.model || "wan-3.0", "evolink");
      }

      if (current.engine === "wan30-wavespeed") {
        if (!current.wavespeedPredictionId) {
          return failTask(current, "Wan 3.0 服务未返回任务编号");
        }
        const snap = await pollWavespeedWanOnce(current.wavespeedPredictionId);
        if (snap.state === "running") {
          if (isTaskHeartbeatStatus(snap.status)) {
            current.lastHeartbeatAt = new Date().toISOString();
            current.status = "running";
            current.timedOutAt = undefined;
          }
          if (snap.status === "transient_http_404") {
            current.wan404Count = (current.wan404Count || 0) + 1;
            // 创建后的最终一致性窗口给足 30 轮;仍 404 = 无效单,终态退分,不再白轮
            if (current.wan404Count > 30) {
              return failTask(current, "Wan 3.0 任务编号持续无效(404),已终止轮询");
            }
          } else {
            current.wan404Count = 0;
          }
          current.status = activePollStatus(current);
          current.lastTransientError = snap.status.startsWith("transient_") ? snap.status : undefined;
          await writeTask(current);
          return current;
        }
        if (snap.state === "failed") return failTask(current, snap.error);
        const videoUrl = await mirrorSeedanceMp4ToGcsSignedUrl(snap.sourceUrl);
        return succeedTask(current, videoUrl, current.model || "wan-3.0", "wavespeed");
      }

      if (current.engine === "wavespeed-upscale") {
        if (!current.wavespeedPredictionId) {
          return failTask(current, "超分服务未返回任务编号");
        }
        const snap = await pollWavespeedUpscaleOnce(current.wavespeedPredictionId);
        if (snap.state === "running") {
          if (isTaskHeartbeatStatus(snap.status)) {
            current.lastHeartbeatAt = new Date().toISOString();
            current.status = "running";
            current.timedOutAt = undefined;
          }
          current.status = activePollStatus(current);
          current.lastTransientError = snap.status.startsWith("transient_") ? snap.status : undefined;
          await writeTask(current);
          return current;
        }
        if (snap.state === "failed") return failTask(current, snap.error);
        if (current.enhancePhase === "interpolate") {
          const completed = (current.framePassesCompleted || 0) + 1;
          const lastPass = completed >= (current.framePasses || 1);
          const { finalizeEnhancedVideo } = await import("./videoEnhanceOutput.js");
          // 仅恢复原片音频；中间翻倍结果继续输入AI，最后一轮才规范目标帧率。
          const stage = await withEnhancementHeartbeat(current.taskId, () => finalizeEnhancedVideo({
            source: current.enhanceOriginalSource || current.upscaleSourceUrl!, enhanced: snap.sourceUrl,
            userId: current.userId, targetFps: lastPass ? current.frameTargetFps : undefined,
            interpolationIntermediate: !lastPass,
            originalAudioSource: current.originalAudioSource,
          }));
          current.frameStageUrl = current.upscaleTarget || !lastPass ? stage.gcsUri || stage.url : stage.url;
          current.framePassesCompleted = completed;
          current.wavespeedPredictionId = undefined;
          current.upscaleSubmissionStartedAt = undefined;
          current.enhancePhase = lastPass ? "upscale" : "interpolate";
          current.status = "queued";
          await writeTask(current);
          return current;
        }
        const { finalizeEnhancedVideo } = await import("./videoEnhanceOutput.js");
        const videoUrl = current.enhanceOriginalSource ? await withEnhancementHeartbeat(current.taskId, () => finalizeEnhancedVideo({
          source: current.enhanceOriginalSource!, enhanced: snap.sourceUrl,
          userId: current.userId, target: current.upscaleTarget,
          targetFps: current.frameTargetFps,
          originalAudioSource: current.originalAudioSource,
        })).then(result => result.url) : await mirrorSeedanceMp4ToGcsSignedUrl(snap.sourceUrl);
        return succeedTask(
          current,
          videoUrl,
          current.model || "bytedance-video-upscaler",
          "wavespeed",
        );
      }

      if (current.engine === "happyhorse-openrouter" && current.bailianTaskId) {
        const snap = await pollBailianHappyHorseOnce(current.bailianTaskId);
        if (snap.state === "running") {
          if (isTaskHeartbeatStatus(snap.status)) {
            current.lastHeartbeatAt = new Date().toISOString();
            current.status = "running";
            current.timedOutAt = undefined;
          }
          current.status = activePollStatus(current);
          current.lastTransientError = snap.status.startsWith("transient_") ? snap.status : undefined;
          await writeTask(current);
          return current;
        }
        if (snap.state === "failed") return failTask(current, snap.error);
        // 官方产物是阿里 OSS 短期直链,镜像 GCS 再交付(存储签名铁律)
        const videoUrl = await mirrorSeedanceMp4ToGcsSignedUrl(snap.sourceUrl);
        return succeedTask(
          current,
          videoUrl,
          current.model || BAILIAN_HAPPYHORSE_I2V_MODEL,
          "bailian",
        );
      }

      if (!current.pollingUrl) {
        return failTask(current, "视频服务未返回任务查询地址");
      }
      const apiKey = getOpenRouterApiKey();
      if (!apiKey) {
        // 七审 P1-5B:已有 pollingUrl=任务已提交、上游照跑照收钱;
        // 本地查询配置缺失只是查不了,不能 failTask 假失败真退款——记瞬态等下一轮。
        current.lastTransientError = "openrouter_query_config_unavailable";
        current.status = activePollStatus(current);
        await writeTask(current);
        return current;
      }

      const snap = await pollOpenRouterVideoJobOnce(current.pollingUrl, apiKey);
      if (snap.state === "running") {
        if (isTaskHeartbeatStatus(snap.status)) {
          current.lastHeartbeatAt = new Date().toISOString();
          current.status = "running";
          current.timedOutAt = undefined;
        }
        current.status = activePollStatus(current);
        current.lastTransientError = snap.status.startsWith("transient_") ? snap.status : undefined;
        await writeTask(current);
        return current;
      }
      if (snap.state === "failed") return failTask(current, snap.error);

      const keyPrefix =
        current.engine === "hailuo-openrouter"
          ? "canvas-video/hailuo"
          : current.engine === "happyhorse-openrouter"
            ? "canvas-video/happyhorse"
            : current.engine === "wan30-openrouter"
              ? "canvas-video/wan30"
              : "canvas-video/seedance";
      const videoUrl = await mirrorOpenRouterVideoSourceUrl(
        snap.sourceUrl,
        apiKey,
        { keyPrefix, required: true },
      );
      return succeedTask(
        current,
        videoUrl,
        current.model || "openrouter-video",
        "openrouter",
      );
    } catch (error) {
      // 轮询 / 镜像阶段抛出的都是查询侧或搬运侧故障，说明不了上游任务死活——
      // 当终态会「假失败真退分」（上游不可取消、照跑照收钱）。记瞬态、等下一轮；
      // 真正的终态失败只认各 pollOnce 返回的 state:"failed"（2xx 明确终态）。
      // 长期起不来的由超时线 → 对账态 → 人工兜底，不会永远滚下去。
      const { VideoEnhanceOutputMismatch } = await import("./videoEnhanceOutput.js");
      if (error instanceof VideoEnhanceOutputMismatch || error instanceof DigitalHumanOmniOutputQualityError) return failTask(current, error.message);
      current.lastTransientError = (
        error instanceof Error ? error.message : String(error)
      ).slice(0, 280);
      current.status = activePollStatus(current);
      await writeTask(current).catch(() => {});
      return current;
    }
  } finally {
    inflight.delete(taskId);
  }
}

function idemMapPath(dir: string, userId: number, key: string): string {
  const hash = createHash("sha256").update(`${userId}:${key}`).digest("hex").slice(0, 40);
  return path.join(dir, "idem", `${hash}.json`);
}

/**
 * 按幂等键找既有任务。API 层在扣费**之前**调它：命中直接返回既有任务，
 * 不再扣第二次费——这是「POST 重试不重复扣费」的第一道闸。
 */
export async function findCanvasVideoTaskByIdemKey(
  userId: number,
  idempotencyKey: string,
): Promise<CanvasVideoTaskRecord | null> {
  const key = String(idempotencyKey || "").trim();
  if (!key) return null;
  const dir = await getTaskDir();
  try {
    const raw = JSON.parse(await fs.readFile(idemMapPath(dir, userId, key), "utf8")) as {
      taskId?: string;
    };
    const mappedId = String(raw.taskId || "").trim();
    if (!mappedId) return null;
    const task = await readTask(mappedId);
    return task && task.userId === userId ? task : null;
  } catch {
    return null;
  }
}

export async function createCanvasVideoTask(input: {
  /** 试片 registry 在扣费前预留的任务号；普通任务仍由本服务生成。 */
  taskId?: string;
  userId: number;
  creditsCharged: number;
  inkProduction?: import("./codeMotionProductionGrant").CodeMotionProductionSlot;
  omni?: CanvasVideoTaskRecord["omni"];
  engine: CanvasVideoEngine;
  label: string;
  prompt: string;
  imageUrl?: string;
  imageUrls?: string[];
  videoUrls?: string[];
  audioUrls?: string[];
  aspectRatio?: string;
  duration: number;
  resolution?: string;
  generateAudio?: boolean;
  seedanceVersion?: "2.0" | "2.0-fast" | "2.0-mini" | "2.6" | "2.6-flash";
  workMode?: SeedanceEvolinkMode;
  mvShot?: MvShotTaskIdentity;
  /** 客户端提交的稳定幂等键：同键并发/重试返回同一任务（文件 wx 原子排他当唯一约束） */
  idempotencyKey?: string;
  manhuaPilot?: ManhuaPilotSubmission & { videoModel: string };
  /** 扣费来源快照：进账本 hold，退分时按同源退回 */
  deduct?: PaidJobDeductSnapshot;
  /** wavespeed-upscale 专用 */
  upscaleSourceUrl?: string;
  upscaleTarget?: WavespeedUpscaleTarget;
  frameTargetFps?: 30 | 60;
  framePasses?: number;
  framePassesCompleted?: number;
  framePredictionIds?: string[];
  enhancePhase?: "upscale" | "interpolate";
  frameStageUrl?: string;
  enhanceOriginalSource?: string;
  enhanceScopeKey?: string;
  /** wan30:随机种子(0..2147483647),持久化供复现 */
  seed?: number;
  /** HappyWan 档位（engine=happywan-evolink 必填） */
  happyWanTier?: "standard" | "prime";
}): Promise<CanvasVideoTaskRecord> {
  const prompt = String(input.prompt || "").trim();
  if (!prompt && input.engine !== "wavespeed-upscale") throw new Error("请填写视频提示词");
  // 2.6 引擎必须带明确版本：缺了宁可拒建，也不能在提交时落回 2.5（扣费已按 2.6 价）
  if (
    (input.engine === "seedance26-evolink" || input.engine === "seedance26-wavespeed") &&
    input.seedanceVersion !== "2.6" &&
    input.seedanceVersion !== "2.6-flash"
  ) {
    throw new Error("Seedance 2.6 任务缺少版本，未创建");
  }
  if (input.engine === "happywan-evolink" && input.happyWanTier !== "standard" && input.happyWanTier !== "prime") {
    throw new Error("成片任务缺少引擎档位，未创建");
  }

  const reservedTaskId = String(input.taskId || "").trim();
  if (reservedTaskId && !/^cv_[a-z0-9_-]{8,160}$/i.test(reservedTaskId)) {
    throw new Error("试片任务编号无效");
  }
  let taskId = reservedTaskId || `cv_${Date.now().toString(36)}_${randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();

  const idemKey = String(input.idempotencyKey || "").trim();
  if (idemKey) {
    const dir = await getTaskDir();
    const mapFile = idemMapPath(dir, input.userId, idemKey);
    await fs.mkdir(path.dirname(mapFile), { recursive: true });
    // 原子排他 = 先写 tmp 再 link：link 是排他且原子的（EEXIST 即输家），
    // 且输家读到的映射文件一定是完整内容——直接 wx 写入时并发读会读到半截 JSON，
    // 半截被 catch 当「映射损坏」走新任务 = 同键出两个任务
    const tmpMap = `${mapFile}.tmp.${process.pid}.${taskId}`;
    await fs.writeFile(tmpMap, JSON.stringify({ taskId, userId: input.userId, createdAt: now }));
    try {
      await fs.link(tmpMap, mapFile);
      await fs.unlink(tmpMap).catch(() => {});
    } catch (e) {
      await fs.unlink(tmpMap).catch(() => {});
      if ((e as NodeJS.ErrnoException)?.code !== "EEXIST") throw e;
      try {
        const raw = JSON.parse(await fs.readFile(mapFile, "utf8")) as { taskId?: string };
        const mappedId = String(raw.taskId || "").trim();
        if (mappedId) {
          const existing = await readTask(mappedId);
          if (existing) {
            // 同键一律还既有任务——包括 failed(三审 P0-2):failed 已退分,若同键重开会
            // 命中旧扣费记录不再扣钱却再次真金白银打上游 = 免费重跑计费漏洞。
            // 用户主动重试必须由客户端换新提交键(newWanSubmissionKey),新键=新扣费=新任务。
            return existing;
          } else {
            // 映射在、任务文件没写成（上一次在两写之间崩了）：沿用同一 taskId 补完创建
            taskId = mappedId;
          }
        }
      } catch {
        // 映射文件损坏：当新任务处理
      }
    }
  }
  const task: CanvasVideoTaskRecord = {
    taskId,
    userId: input.userId,
    status: "queued",
    creditsCharged: Math.max(0, Number(input.creditsCharged) || 0),
    inkProduction: input.inkProduction,
    omni: input.omni,
    engine: input.engine,
    label: String(input.label || "画布成片").slice(0, 120),
    prompt,
    imageUrl: input.imageUrl,
    imageUrls: input.imageUrls,
    videoUrls: input.videoUrls,
    audioUrls: input.audioUrls,
    seed: input.seed,
    happyWanTier: input.engine === "happywan-evolink" ? input.happyWanTier : undefined,
    upstreamEvidencePrefix: (() => {
      try {
        return canvasVideoEvidencePrefix(input.userId, taskId);
      } catch {
        return undefined;
      }
    })(),
    aspectRatio: String(input.aspectRatio || "16:9").trim() || "16:9",
    duration: Number(input.duration) || 15,
    resolution: input.resolution,
    generateAudio: input.generateAudio !== false,
    seedanceVersion: input.seedanceVersion,
    workMode: input.workMode,
    mvShot: input.mvShot,
    idempotencyKey: idemKey || undefined,
    manhuaPilot: input.manhuaPilot,
    deduct: input.deduct,
    upscaleSourceUrl: input.upscaleSourceUrl,
    upscaleTarget: input.upscaleTarget,
    frameTargetFps: input.frameTargetFps,
    framePasses: input.framePasses,
    enhancePipelineVersion: input.frameTargetFps ? "wavespeed-original-audio-v1" : undefined,
    enhancePhase: input.frameTargetFps && (input.framePasses || 0) > 0 ? "interpolate" : "upscale",
    enhanceOriginalSource: input.enhanceOriginalSource,
    enhanceScopeKey: input.enhanceScopeKey,
    createdAt: now,
    updatedAt: now,
  };
  await writeTask(task);
  try {
    await registerActiveJob({
      jobId: taskId,
      taskType: TASK_TYPE,
      userId: input.userId,
      creditsBilled: task.creditsCharged,
      action: task.label,
      externalApiCostHint: task.engine,
      metadata: {
        engine: task.engine,
        duration: task.duration,
        resolution: task.resolution,
      },
      deduct: input.deduct,
      // 任务记录已持久化、启动会 resume：SIGTERM/心跳 reaper 不得退分（见 paidJobLedger）
      resumable: true,
    });
  } catch (error) {
    // hold 没登记成就提交上游 = 任务失败时账本查无此单、一分不退（永久漏退窗）。
    // fail-fast：任务落终态失败、不碰上游，抛给调用方按 deduct 同源退款；
    // 幂等映射里的 failed 任务会在付费重试时换新 taskId 重开，不挡重试。
    console.error("[canvasVideoTask] registerActiveJob failed, abort before upstream", error);
    task.status = "failed";
    task.error = "任务账本登记失败，未提交生成，费用已退回";
    task.finishedAt = new Date().toISOString();
    await writeTask(task).catch(() => {});
    throw new Error("paid_job_ledger_register_failed");
  }

  void advanceTask(taskId).catch((error) => {
    console.error("[canvasVideoTask] initial advance failed", error);
  });
  ensureCanvasVideoWorker();
  return (await readTask(taskId)) || task;
}

export async function getCanvasVideoTask(
  taskId: string,
  userId: number,
): Promise<CanvasVideoTaskRecord | null> {
  const task = await readTask(String(taskId || "").trim());
  if (!task || task.userId !== userId) return null;
  if (
    task.status === "queued" ||
    task.status === "running" ||
    task.status === "timed_out_pending_reconcile"
  ) {
    return (await advanceTask(task.taskId)) || task;
  }
  return task;
}

/** 只读任务快照，不触发轮询或外部请求；试片预留/审批 CAS 使用。 */
export async function peekCanvasVideoTask(
  taskId: string,
  userId: number,
): Promise<CanvasVideoTaskRecord | null> {
  const task = await readTask(String(taskId || "").trim());
  return task && task.userId === userId ? task : null;
}

export function ensureCanvasVideoWorker(): void {
  if (workerTimer) return;
  const tickMs = Math.min(
    OPENROUTER_VIDEO_POLL_INTERVAL_MS,
    EVOLINK_SEEDANCE_POLL_INTERVAL_MS,
  );
  workerTimer = setInterval(() => {
    void (async () => {
      const ids = await listActiveTaskIds();
      for (const id of ids) {
        await advanceTask(id).catch((error) => {
          console.warn("[canvasVideoTask] worker tick failed", id, error);
        });
      }
    })();
  }, Math.max(3_000, tickMs));
  workerTimer.unref?.();
}

export async function resumeCanvasVideoTasksOnStartup(): Promise<void> {
  ensureCanvasVideoWorker();
  const ids = await listActiveTaskIds();
  if (!ids.length) {
    console.log("[canvasVideoTask] startup: no active tasks");
    return;
  }
  console.log(`[canvasVideoTask] startup: resume ${ids.length} task(s)`);
  for (const id of ids) {
    // 恢复前补登记 hold：跨部署丢账本卷/上次 register 失败的任务，失败时才有账可退。
    // registerActiveJob 幂等且保留终态，不会把 refunded/settled 冲回 active。
    const task = await readTask(id);
    if (task) {
      await registerActiveJob({
        jobId: id,
        taskType: TASK_TYPE,
        userId: task.userId,
        creditsBilled: task.creditsCharged,
        action: task.label,
        externalApiCostHint: task.engine,
        metadata: { engine: task.engine, duration: task.duration, resolution: task.resolution },
        deduct: task.deduct,
        resumable: true,
      }).catch((error) => {
        console.warn("[canvasVideoTask] startup re-register hold failed", id, error);
      });
    }
    await advanceTask(id).catch((error) => {
      console.warn("[canvasVideoTask] startup resume failed", id, error);
    });
  }
}

/** 本人当前项目的增强任务恢复；不读取其他用户或无scope旧单。 */
export async function listVideoEnhanceTasks(userId: number, scopeKey: string) {
  if (!scopeKey || scopeKey.length > 160) return [];
  const dir = await getTaskDir();
  const tasks: CanvasVideoTaskRecord[] = [];
  for (const name of await fs.readdir(dir)) {
    if (!name.startsWith("cv_") || !name.endsWith(".json")) continue;
    const task = await readTask(name.slice(0, -5));
    if (task?.userId === userId && task.engine === "wavespeed-upscale" && task.enhanceScopeKey === scopeKey) tasks.push(task);
  }
  return tasks.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 12).map(task => ({
    taskId: task.taskId, scopeKey, sourceUrl: task.enhanceOriginalSource || task.upscaleSourceUrl,
    sourceLabel: task.label, target: task.frameTargetFps ? `${task.upscaleTarget ? task.upscaleTarget + "-" : ""}${task.frameTargetFps}fps` : task.upscaleTarget,
    status: task.status, createdAt: Date.parse(task.createdAt), creditsUsed: task.creditsCharged,
    videoUrl: task.videoUrl, error: task.error,
  }));
}

/** MV 镜头：提交回执原始/解析分存，失败不阻断提交（证据缺失记日志，由终态回执补）。 */
async function persistMvShotSubmitReceipt(task: CanvasVideoTaskRecord, provider: string, receipt: {status:number;body:string}) {
  if (!task.mvShot) return;
  try {
    const pair = await persistMvShotReceipt({ userId: task.userId, taskId: task.taskId, identity: task.mvShot, phase: "submit", provider, receipt });
    task.mvShotEvidence = { ...(task.mvShotEvidence || {}), submit: { ...(task.mvShotEvidence?.submit || {}), [provider]: pair } };
    await writeTask(task);
  } catch (error) {
    console.error(`[canvasVideoTask] MV 镜头提交回执落盘失败 · task=${task.taskId} · ${error instanceof Error ? error.message : String(error)}`);
  }
}
async function persistMvShotTerminalReceipt(task: CanvasVideoTaskRecord, provider: string, receipt: {status:number;body:string}) {
  if (!task.mvShot || task.mvShotEvidence?.terminal?.[provider]) return;
  try {
    const pair = await persistMvShotReceipt({ userId: task.userId, taskId: task.taskId, identity: task.mvShot, phase: "terminal", provider, receipt });
    task.mvShotEvidence = { ...(task.mvShotEvidence || {}), terminal: { ...(task.mvShotEvidence?.terminal || {}), [provider]: pair } };
    await writeTask(task);
  } catch (error) {
    console.error(`[canvasVideoTask] MV 镜头终态回执落盘失败 · task=${task.taskId} · ${error instanceof Error ? error.message : String(error)}`);
  }
}
async function persistInkVideoSubmitReceipt(task: CanvasVideoTaskRecord, receipt: {status:number;body:string}) {
 const slot=task.inkProduction;if(!slot)return;
 const {codeMotionStorage}=await import("./codeMotionStore");
 const prefix=`code-motion/u${task.userId}/production/${slot.projectId}/video-evidence/${slot.index}`;
 const raw={taskId:task.taskId,requestId:slot.requestId,provider:"evolink",status:receipt.status,body:receipt.body};
 const write=async(name:string,value:unknown)=>{const body=Buffer.from(JSON.stringify(value));try{await codeMotionStorage.write(name,body,"0");}catch(error){const old=await codeMotionStorage.read(name);if(!old||!old.body.equals(body))throw error;}return {objectName:name,bytes:body.length,sha256:createHash("sha256").update(body).digest("hex")};};
 const rawEvidence=await write(`${prefix}/submit-raw.json`,raw);
 let parsed:unknown;try{parsed=JSON.parse(receipt.body);}catch{parsed={invalidJson:true};}
 const parsedEvidence=await write(`${prefix}/submit-parsed.json`,{taskId:task.taskId,requestId:slot.requestId,response:parsed});
 task.inkProductionEvidence={raw:rawEvidence,parsed:parsedEvidence};
 await writeTask(task);
}
