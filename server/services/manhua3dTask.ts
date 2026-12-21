import { isTaskHeartbeatStatus, taskHeartbeatTime } from "./taskHeartbeat.js";
import { previsProxySchema, type PrevisProxy } from "./manhuaPrevisProxy";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {
  SubmitRejectedError,
  SubmitUnknownError,
} from "./submitOutcomeErrors.js";
import {
  downloadGcsObject,
  getGcsBucketName,
  inspectGcsObjectBounded,
  rewriteGcsObjectGenerationIfAbsent,
  signGsUriV4ReadUrl,
  statGcsObjectVersion,
  uploadBufferToGcs,
  uploadBufferToGcsIfAbsent,
} from "./gcs.js";
import { assertValidGlb2, Glb2StreamValidator } from "../../shared/glbValidation.js";
import { measureGlbBounds } from "../../shared/glbBounds.js";
import { trustedModelHeightM } from "../../shared/manhuaModelHeight.js";
import { gsUriFromSignedGcsUrl } from "../../shared/manhuaMultiview.js";
import {
  TRIPO_FACE_LIMIT_DEFAULT,
  WAVESPEED_TRIPO_ENGINE,
  clampTripoFaceLimit,
  estimateTripoH35UsdPerRequest,
  pollWavespeedTripo3dOnce,
  isWavespeedTripo3dConfigured,
  submitWavespeedTripo3d,
  submitWavespeedTripo3dMultiview,
  TRIPO_TEXTURE_QUALITIES,
  type TripoGeometryQuality,
  type TripoOrientation,
  type TripoTextureAlignment,
  type TripoTextureQuality,
  type WavespeedTripo3dInput,
  type WavespeedTripo3dMultiviewInput,
  type WavespeedTripo3dPollSnapshot,
  type WavespeedTripo3dSubmitResult,
  type WavespeedTripoEngine,
  type WavespeedTripoRawResponse,
} from "./wavespeedTripo3d.js";

const PRIMARY_TASK_DIR = "/data/growth/manhua-3d";
const POLL_INTERVAL_MS = Math.max(
  3_000,
  Math.min(Number(process.env.MANHUA_3D_POLL_INTERVAL_MS) || 10_000, 60_000)
);
const MAX_POLL_MS = Math.max(
  5 * 60_000,
  Math.min(
    Number(process.env.MANHUA_3D_MAX_POLL_MS) || 45 * 60_000,
    6 * 60 * 60_000
  )
);
const MAX_GLB_BYTES = 250 * 1024 * 1024;
const SIGNED_URL_TTL_SECONDS = 7 * 24 * 60 * 60;

export type Manhua3dTaskStatus =
  | "queued"
  | "running"
  | "succeeded"
  | "failed"
  | "reconcile_manual";

/**
 * 前 8 个字段是 H3.1 时期的形状（含 quad），顺序与取值必须保持——它们原样进幂等摘要，
 * 旧默认请求的 taskId 才能与升级前一致（数字人 findExistingManhua3dImageTask 靠它查回旧模型）。
 * quad：H3.5 已无此参数，恒为 false，只为摘要兼容与旧回执读入。
 * 之后是 H3.5 新增字段，只有偏离默认值时才进摘要（见 idempotencyOptions）。
 */
export type Manhua3dTaskOptions = {
  texture: boolean;
  pbr: boolean;
  textureQuality: TripoTextureQuality;
  geometryQuality: TripoGeometryQuality;
  textureAlignment: TripoTextureAlignment;
  orientation: TripoOrientation;
  autoSize: boolean;
  quad: boolean;
  faceLimit: number;
  delight: boolean;
  generateParts: boolean;
  exportUv: boolean;
  enableImageAutofix: boolean;
  modelSeed?: number;
  textureSeed?: number;
};

/** 旧回执里的 options 可能缺 H3.5 字段或带 quad=true；读入时一律容忍 */
export type Manhua3dTaskOptionsInput = Partial<Manhua3dTaskOptions>;

export type Manhua3dTaskRecord = {
  taskId: string;
  userId: number;
  assetRef: string;
  sourceVersion: string;
  sourceImageUrl: string;
  /**
   * 0916 多视角：正交视角图签名 URL，顺序 前/左/后/右（2–4 张）。有它就走 multiview-to-3d。
   * 签名 URL 会轮换：有 gs:// 时提交前重签，不拿过期链接出站。
   */
  multiviewImageUrls?: string[];
  multiviewImageGcsUris?: string[];
  /** 视角图集合的稳定版本（调用方按视角图 gs:// 或内容摘要算），进幂等摘要 */
  multiviewVersion?: string;
  status: Manhua3dTaskStatus;
  /** 旧回执可能是 H3.1 形状（无 faceLimit 等、可能 quad=true）；提交/重试前经 normalizeOptions */
  options: Manhua3dTaskOptions;
  /** 建模引擎版本；缺省 = 2026-12-21 升级前的 H3.1 回执 */
  engine?: WavespeedTripoEngine;
  /** 按官方单价表估算的上游成本（美元/次），只记账，不扣用户积分 */
  upstreamCostUsdEstimate?: number;
  /** 最近一次已留证的上游状态字；状态首次出现才写 raw/parsed 证据，避免每次轮询刷屏 */
  lastUpstreamStatus?: string;
  /** 证据写入失败的最近原因（证据仍会在下一次状态变化/终态重试） */
  lastEvidenceError?: string;
  predictionId?: string;
  sourceGlbUrl?: string;
  glbGcsUri?: string;
  glbUrl?: string;
  glbUrlExpiresAt?: string;
  glbBytes?: number;
  glbSha256?: string;
  /**
   * 2026-12-21：模型实际高度（米），GLB 落盘时从 JSON 块的 POSITION min/max 量出（不读顶点、不需 Blender）。
   * 只有按真实尺寸输出（autoSize 开、带纹理）的 H3.5 结果才记——旧模型是归一化单位，量出来的数不是身高。
   * 舞台 / 绑骨 / 预演据此按实际尺寸摆人（shared/manhuaModelHeight）。
   */
  glbHeightM?: number;
  previsProxy?: PrevisProxy;
  errorZh?: string;
  lastTransientError?: string;
  /** 最近一次成功持久化的有效上游心跳。 */
  lastHeartbeatAt?: string;
  /**
   * 2026-12-21：明确 failed 任务的积分结算（按扣费键幂等退款，或确认无扣费可退）完成时刻。
   * 背景 worker 据此只补结算一次；缺省 = 尚未由后台确认结算（查询路径退过也无妨，退款键在 DB 层幂等）。
   */
  billingSettledAt?: string;
  createdAt: string;
  updatedAt: string;
  startedAt?: string;
  finishedAt?: string;
};

export type Manhua3dTaskView = Pick<
  Manhua3dTaskRecord,
  | "taskId"
  | "assetRef"
  | "sourceVersion"
  | "sourceImageUrl"
  /** 0916 多视角：前端据此分辨任务类型。只回稳定身份（版本 / gs://）与张数，不回会过期的签名 URL（1469 R2） */
  | "multiviewVersion"
  | "multiviewImageGcsUris"
  | "status"
  | "predictionId"
  | "glbGcsUri"
  | "glbUrl"
  | "glbUrlExpiresAt"
  | "glbBytes"
  | "glbSha256"
  | "glbHeightM"
  | "errorZh"
  | "createdAt"
  | "updatedAt"
  | "finishedAt"
> & { multiviewImageCount?: number };

type Manhua3dTaskDependencies = {
  /** 0917：回执镜像到 GCS——rig 进程组没有 /data 卷，读不到主机本地回执 */
  mirrorRecord: (objectName: string, buffer: Buffer) => Promise<void>;
  /** 只在镜像不存在时写（GCS ifGenerationMatch=0 一次调用），启动补镜像用；返回是否新建 */
  mirrorRecordIfAbsent: (objectName: string, buffer: Buffer) => Promise<boolean>;
  readMirroredRecord: (objectName: string) => Promise<Buffer | null>;
  isConfigured: () => boolean;
  submit: (input: WavespeedTripo3dInput) => Promise<{ predictionId: string } & Partial<WavespeedTripo3dSubmitResult>>;
  submitMultiview: (input: WavespeedTripo3dMultiviewInput) => Promise<{ predictionId: string } & Partial<WavespeedTripo3dSubmitResult>>;
  poll: (predictionId: string) => Promise<WavespeedTripo3dPollSnapshot>;
  downloadGlb: (url: string) => Promise<Buffer>;
  /** 只在对象不存在时写（不覆盖既有模型）；对象名已按 taskId + sha256 唯一 */
  uploadGlb: (params: { objectName: string; buffer: Buffer; contentType: string }) => Promise<{ gcsUri: string }>;
  /** 永久证据（上游 raw / parsed JSON）：只在不存在时写，永不删除、不覆盖 */
  saveEvidence: (objectName: string, buffer: Buffer, contentType: string) => Promise<void>;
  inspectUploadedGlb: (gcsUri: string) => Promise<{
    header: Buffer;
    byteLength: number;
    sha256: string;
    generation: string;
  }>;
  rewriteUploadedGlb: (input: {
    sourceGcsUri: string;
    sourceGeneration: string;
    destinationObjectName: string;
  }) => Promise<{ gcsUri: string }>;
  getBucketName: () => string;
  signGlb: typeof signGsUriV4ReadUrl;
  now: () => Date;
  /**
   * 明确 failed 任务的积分结算（幂等退款）；失败须抛错，worker 下一轮重试。
   * 生产走 manhua3dBilling 的严格结算（动态 import，避免与计费模块循环依赖）。
   */
  settleFailedBilling: (task: { taskId: string; userId: number }) => Promise<void>;
};

const productionDependencies: Manhua3dTaskDependencies = {
  mirrorRecord: async (objectName, buffer) => {
    if (!gcsCredentialsPresent()) return; // 本机/测试无 GCS 凭证：不镜像，本地仍是真源
    await uploadBufferToGcs({ objectName, buffer, contentType: "application/json" });
  },
  mirrorRecordIfAbsent: async (objectName, buffer) => {
    if (!gcsCredentialsPresent()) return false;
    const { created } = await uploadBufferToGcsIfAbsent({ objectName, buffer, contentType: "application/json" });
    return created;
  },
  readMirroredRecord: async (objectName) => {
    if (!gcsCredentialsPresent()) return null;
    try {
      const { buffer } = await downloadGcsObject({ gcsUri: `gs://${getGcsBucketName()}/${objectName}` });
      return buffer;
    } catch (error) {
      // downloadGcsObject 对象不存在时抛 `gcs_download_failed:404:<body>`；只认状态码段，不误吃响应体里的 404 字样
      if (/^gcs_download_failed:404(?::|$)/.test(error instanceof Error ? error.message : String(error))) return null;
      throw error;
    }
  },
  isConfigured: isWavespeedTripo3dConfigured,
  submit: submitWavespeedTripo3d,
  submitMultiview: submitWavespeedTripo3dMultiview,
  poll: pollWavespeedTripo3dOnce,
  downloadGlb: downloadGlb,
  uploadGlb: async ({ objectName, buffer, contentType }) => {
    // B1：不可覆盖写——旧任务回执里的 glbGcsUri/sha256 永远指向原字节，绑骨/预演来源核对不被新建模打断
    await uploadBufferToGcsIfAbsent({ objectName, buffer, contentType });
    return { gcsUri: `gs://${getGcsBucketName()}/${objectName}` };
  },
  saveEvidence: async (objectName, buffer, contentType) => {
    if (!gcsCredentialsPresent()) return; // 本机/测试无 GCS 凭证：不写
    await uploadBufferToGcsIfAbsent({ objectName, buffer, contentType });
  },
  inspectUploadedGlb: async gcsUri => {
    const signal = AbortSignal.timeout(120_000);
    const version = await statGcsObjectVersion({ gcsUri, signal });
    const validator = new Glb2StreamValidator();
    const inspected = await inspectGcsObjectBounded({
      gcsUri,
      maxBytes: MAX_GLB_BYTES,
      headerBytes: 12,
      timeoutMs: 120_000,
      signal,
      generation: version.generation,
      onChunk: chunk => validator.push(chunk),
    });
    validator.finish();
    return { ...inspected, generation: version.generation };
  },
  rewriteUploadedGlb: input =>
    rewriteGcsObjectGenerationIfAbsent({
      ...input,
      timeoutMs: 120_000,
    }),
  getBucketName: getGcsBucketName,
  signGlb: signGsUriV4ReadUrl,
  now: () => new Date(),
  settleFailedBilling: async task => {
    const { settleManhua3dFailedTaskRefundStrict } = await import("./manhua3dBilling.js");
    await settleManhua3dFailedTaskRefundStrict(task.userId, task.taskId);
  },
};

let dependencies = productionDependencies;
const inflight = new Set<string>();
const importedGlbInflight = new Map<string, Promise<Manhua3dTaskView>>();
const MAX_CONCURRENT_IMPORTED_GLB_INSPECTIONS = 2;
let activeImportedGlbInspections = 0;
let workerTimer: NodeJS.Timeout | null = null;

const RECORD_MIRROR_PREFIX = "manhua-3d/task-records/";
function gcsCredentialsPresent(): boolean {
  return Boolean(process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON || process.env.GOOGLE_APPLICATION_CREDENTIALS);
}
function recordMirrorObjectName(taskId: string): string {
  return `${RECORD_MIRROR_PREFIX}${String(taskId || "").replace(/[^a-zA-Z0-9_.-]+/g, "_")}.json`;
}

function taskDir(): string {
  return (
    String(process.env.MANHUA_3D_TASK_DIR || PRIMARY_TASK_DIR).trim() ||
    PRIMARY_TASK_DIR
  );
}

function isoNow(): string {
  return dependencies.now().toISOString();
}

function safePart(value: string): string {
  return (
    String(value || "asset")
      .trim()
      .replace(/[^a-zA-Z0-9_.-]+/g, "-")
      .replace(/-{2,}/g, "-")
      .slice(0, 80) || "asset"
  );
}

/**
 * B2：幂等摘要里的 options。H3.1 八字段按原顺序原样保留（quad 恒 false）；H3.5 新字段只在偏离**冻结基线**时追加。
 * 因此“旧默认请求”的摘要与升级前逐字节相同：数字人查回、重复点击都落到同一个 taskId，不会重新建模。
 * 引擎版本记在任务回执 engine 上，不进摘要。
 *
 * 2026-12-21 默认值翻转（delight、autoSize 带纹理时默认开）与摘要的关系——
 * 摘要编码的是**选项的绝对取值**，比较基线是冻结的 H3.1 时期取值（delight=false、autoSize=false、faceLimit=25 万…），
 * 不是“当前产品默认”。理由：幂等键必须只在两次请求会产出同一模型时相同；去光影 / 真实尺寸的模型与旧模型不是同一个东西，
 * 若让基线跟着默认走，翻转后的默认请求会撞上旧 taskId，直接把没去光影的旧模型当新结果交回，等于默认打开没有生效。
 * 结果：
 * - 显式带旧值（delight:false, autoSize:false）的请求 → 与升级前同一 taskId（逐字节不变）；
 * - 不带选项的新默认请求 → 新 taskId（真正去光影 + 真实尺寸重建一次）；
 * - 数字人只读查回（findExistingManhua3dImageTask）先查新默认、再退查旧默认，所以升级前的成品照常被找回、不重建。
 * autoSize 在 H3.1 时期就是八字段之一，取值直接进摘要；delight 只在 true 时追加。
 */
export function idempotencyOptions(options: Manhua3dTaskOptions): Record<string, unknown> {
  const legacy: Record<string, unknown> = {
    texture: options.texture,
    pbr: options.pbr,
    textureQuality: options.textureQuality,
    geometryQuality: options.geometryQuality,
    textureAlignment: options.textureAlignment,
    orientation: options.orientation,
    autoSize: options.autoSize,
    quad: false,
  };
  if (options.faceLimit !== TRIPO_FACE_LIMIT_DEFAULT) legacy.faceLimit = options.faceLimit;
  if (options.delight) legacy.delight = true;
  if (options.generateParts) legacy.generateParts = true;
  if (options.exportUv === false) legacy.exportUv = false;
  if (options.enableImageAutofix) legacy.enableImageAutofix = true;
  if (options.modelSeed !== undefined) legacy.modelSeed = options.modelSeed;
  if (options.textureSeed !== undefined) legacy.textureSeed = options.textureSeed;
  return legacy;
}

export function manhua3dIdempotencyDigestForTests(input: {
  userId: number;
  assetRef: string;
  sourceVersion: string;
  options: Manhua3dTaskOptions;
  multiviewVersion?: string;
}): string {
  return idempotencyDigest(input);
}

/**
 * 2026-12-21 计费钩子（只给 manhua3dBilling 用）：按 createManhua3dTask 同一算法预算 taskId，只算不建单，
 * 让扣费落在任何上游出站之前，且复用已有任务时不重复扣。改 taskId 算法时此处必须同步（manhua3dBilling.test 有一致性断言）。
 */
export function expectedManhua3dTaskId(input: {
  userId: number;
  assetRef: string;
  sourceVersion: string;
  options?: Manhua3dTaskOptionsInput;
  multiviewImageUrls?: string[];
  multiviewVersion?: string;
}): string {
  const multiview = (input.multiviewImageUrls || []).length > 0;
  const digest = idempotencyDigest({
    userId: input.userId,
    assetRef: String(input.assetRef || "").trim(),
    sourceVersion: String(input.sourceVersion || "").trim(),
    options: normalizeOptions(input.options || {}),
    ...(multiview ? { multiviewVersion: String(input.multiviewVersion || "").trim() } : {}),
  });
  return `m3d_${digest.slice(0, 24)}`;
}

/** 计费钩子：重试的下一 taskId（与 retryManhua3dTask 同算法）、原任务状态与是否精细几何；非本人任务回 null。只读。 */
export async function readManhua3dRetryBillingPlan(previousTaskId: string, userId: number): Promise<{
  nextTaskId: string;
  status: Manhua3dTaskStatus;
  detailedGeometry: boolean;
} | null> {
  const previous = await readRecord(String(previousTaskId || "").trim());
  if (!previous || previous.userId !== userId) return null;
  const retryDigest = createHash("sha256").update(JSON.stringify(["retry", previous.taskId])).digest("hex");
  return {
    nextTaskId: `m3d_${retryDigest.slice(0, 24)}`,
    status: previous.status,
    detailedGeometry: Boolean(previous.multiviewImageUrls?.length) || normalizeStoredOptions(previous.options).geometryQuality === "detailed",
  };
}

function idempotencyDigest(input: {
  userId: number;
  assetRef: string;
  sourceVersion: string;
  options: Manhua3dTaskOptions;
  multiviewVersion?: string;
}): string {
  return createHash("sha256")
    .update(
      JSON.stringify([
        input.userId,
        input.assetRef,
        input.sourceVersion,
        idempotencyOptions(input.options),
        // 多视角与单图是不同的任务；不同视角集合也是不同任务
        ...(input.multiviewVersion ? ["multiview", input.multiviewVersion] : []),
      ])
    )
    .digest("hex");
}

function recordPath(taskId: string): string {
  const safeTaskId = String(taskId || "").replace(/[^a-zA-Z0-9_.-]+/g, "_");
  return path.join(taskDir(), `${safeTaskId}.json`);
}

async function ensureTaskStore(): Promise<void> {
  try {
    await fs.mkdir(taskDir(), { recursive: true });
  } catch (error) {
    console.error("[manhua3dTask] persistent task store unavailable", error);
    throw new Error("manhua3d_task_store_unavailable");
  }
}

async function writeRecord(record: Manhua3dTaskRecord): Promise<void> {
  await ensureTaskStore();
  record.updatedAt = isoNow();
  const target = recordPath(record.taskId);
  const temporary = `${target}.tmp.${process.pid}.${randomUUID()}`;
  const body = JSON.stringify(record, null, 2);
  await fs.writeFile(temporary, body);
  await fs.rename(temporary, target);
  await mirrorRecordBestEffort(record.taskId, body);
}

/** 0917：同步镜像到 GCS，让没有 /data 卷的 rig 机也读得到；镜像失败只警告，本地仍是真源 */
async function mirrorRecordBestEffort(taskId: string, body: string): Promise<void> {
  try {
    await dependencies.mirrorRecord(recordMirrorObjectName(taskId), Buffer.from(body, "utf8"));
  } catch (error) {
    console.warn("[manhua3dTask] record mirror to GCS failed", taskId, error instanceof Error ? error.message : String(error));
  }
}

async function createRecordExclusive(
  record: Manhua3dTaskRecord
): Promise<boolean> {
  await ensureTaskStore();
  const body = JSON.stringify(record, null, 2);
  try {
    await fs.writeFile(recordPath(record.taskId), body, { flag: "wx" });
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code === "EEXIST") return false;
    throw error;
  }
  // 导入 GLB / 绑骨采用的回执一创建就是 succeeded，之后不再 writeRecord——不在这里镜像，rig 机永远读不到它
  await mirrorRecordBestEffort(record.taskId, body);
  return true;
}

async function readRecord(taskId: string): Promise<Manhua3dTaskRecord | null> {
  await ensureTaskStore();
  try {
    return JSON.parse(
      await fs.readFile(recordPath(taskId), "utf8")
    ) as Manhua3dTaskRecord;
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code !== "ENOENT") throw error;
  }
  // 本地没有（rig 机无卷、或换机）→ 读 GCS 镜像，读到就落一份本地缓存
  const mirrored = await dependencies.readMirroredRecord(recordMirrorObjectName(taskId));
  if (!mirrored) return null;
  const record = JSON.parse(mirrored.toString("utf8")) as Manhua3dTaskRecord;
  // 只缓存已完成的：succeeded 后来源字段不再变；未完成的若落本地，rig 机（无卷、不推进任务）会一直读到旧状态
  if (record.status !== "succeeded") return record;
  try {
    const target = recordPath(taskId);
    const temporary = `${target}.tmp.${process.pid}.${randomUUID()}`;
    await fs.writeFile(temporary, mirrored);
    await fs.rename(temporary, target);
  } catch {
    // 本地缓存失败不影响本次读取
  }
  return record;
}

/**
 * app 启动时把本机已有回执补镜像到 GCS（幂等：只补缺的），让 rig 机读得到历史模型。
 * 每条一次条件写（ifGenerationMatch=0），不先读再写；调用方应 `void` 掉，不阻塞启动恢复链。
 */
export async function mirrorManhua3dRecordsOnStartup(): Promise<{ mirrored: number; skipped: number }> {
  await ensureTaskStore();
  const names = await fs.readdir(taskDir()).catch(() => [] as string[]);
  let mirrored = 0, skipped = 0;
  for (const name of names) {
    if (!name.endsWith(".json")) continue;
    const taskId = name.slice(0, -5);
    try {
      const created = await dependencies.mirrorRecordIfAbsent(
        recordMirrorObjectName(taskId),
        await fs.readFile(path.join(taskDir(), name)),
      );
      if (created) mirrored += 1; else skipped += 1;
    } catch (error) {
      console.warn("[manhua3dTask] startup mirror failed", taskId, error instanceof Error ? error.message : String(error));
    }
  }
  return { mirrored, skipped };
}

/** 一次扫盘：在途任务（要推进）+ 明确 failed 但后台尚未确认积分结算的任务（要补退）。 */
async function scanWorkerTaskIds(): Promise<{ active: string[]; unsettledFailed: string[] }> {
  await ensureTaskStore();
  const names = await fs.readdir(taskDir()).catch(() => [] as string[]);
  const active: string[] = [];
  const unsettledFailed: string[] = [];
  for (const name of names) {
    if (!name.endsWith(".json")) continue;
    const taskId = name.slice(0, -5);
    const task = await readRecord(taskId).catch(() => null);
    if (!task) continue;
    if (task.status === "queued" || task.status === "running") active.push(taskId);
    else if (task.status === "failed" && !task.billingSettledAt) unsettledFailed.push(taskId);
  }
  return { active, unsettledFailed };
}

/**
 * 明确 failed 的任务按扣费键幂等退款，成功后在回执记 billingSettledAt，之后不再扫。
 * 只认 failed；reconcile_manual（结果不明）、succeeded、在途一律不动。结算失败只记日志，下一轮再试。
 */
async function settleFailedTaskBilling(taskId: string): Promise<void> {
  if (inflight.has(taskId)) return;
  const record = await readRecord(taskId);
  if (!record || record.status !== "failed" || record.billingSettledAt) return;
  try {
    await dependencies.settleFailedBilling({ taskId: record.taskId, userId: record.userId });
  } catch (error) {
    console.warn("[manhua3dTask] background refund settle failed; retry next tick", taskId, error instanceof Error ? error.message : String(error));
    return;
  }
  // 重读再写：结算期间若有其他路径改了回执（理论上 failed 为终态，不会再变），不覆盖其改动
  const latest = await readRecord(taskId);
  if (!latest || latest.status !== "failed" || latest.billingSettledAt) return;
  latest.billingSettledAt = isoNow();
  await writeRecord(latest);
}

/**
 * 背景 worker 一轮：推进在途任务；推进中一到 failed 终态或扫到未结算的 failed 任务，当轮幂等退款。
 * 用户不再打开页面也会退；查询路径与后台路径共用同一退款键 `refund:manhua3d:<taskId>`，DB 唯一索引兜死只退一次。
 */
export async function runManhua3dWorkerTick(): Promise<void> {
  const { active, unsettledFailed } = await scanWorkerTaskIds();
  const toSettle = new Set(unsettledFailed);
  for (const taskId of active) {
    const advanced = await advanceManhua3dTask(taskId).catch(error => {
      console.warn("[manhua3dTask] worker tick failed", taskId, error);
      return null;
    });
    if (advanced?.status === "failed" && !advanced.billingSettledAt) toSettle.add(taskId);
  }
  for (const taskId of Array.from(toSettle)) {
    await settleFailedTaskBilling(taskId).catch(error => {
      console.warn("[manhua3dTask] worker settle failed", taskId, error);
    });
  }
}

function seedOrUndefined(value: unknown): number | undefined {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}

export function normalizeOptions(
  input: Manhua3dTaskOptionsInput
): Manhua3dTaskOptions {
  const generateParts = input.generateParts === true;
  const texture = !generateParts && input.texture !== false;
  const geometryQuality: TripoGeometryQuality = input.geometryQuality === "detailed" ? "detailed" : "standard";
  const modelSeed = seedOrUndefined(input.modelSeed);
  const textureSeed = seedOrUndefined(input.textureSeed);
  return {
    texture,
    pbr: texture && input.pbr !== false,
    // 默认 standard，绝不默认 extreme（8K 贴图超出绑骨链路 4096² 上限）
    textureQuality: TRIPO_TEXTURE_QUALITIES.includes(input.textureQuality as TripoTextureQuality)
      ? (input.textureQuality as TripoTextureQuality)
      : "standard",
    geometryQuality,
    textureAlignment: input.textureAlignment === "geometry" ? "geometry" : "original_image",
    orientation: input.orientation === "default" ? "default" : "align_image",
    // 2026-12-21：带纹理时默认按真实尺寸输出。显式值原样保留（含无纹理时显式 true），保证旧显式请求的摘要不变；
    // 出站时 buildWavespeedTripo3dBody 仍按“仅带纹理有效”收口。
    autoSize: input.autoSize === undefined ? texture : input.autoSize === true,
    // H3.5 无 quad：旧回执/旧调用方传 true 也忽略
    quad: false,
    faceLimit: clampTripoFaceLimit(input.faceLimit, geometryQuality),
    // 2026-12-21 站长裁定：去光影默认打开（带纹理时）。显式值原样保留，理由同 autoSize。
    delight: input.delight === undefined ? texture : input.delight === true,
    generateParts,
    exportUv: input.exportUv !== false,
    enableImageAutofix: input.enableImageAutofix === true,
    ...(modelSeed === undefined ? {} : { modelSeed }),
    ...(textureSeed === undefined ? {} : { textureSeed }),
  };
}

/**
 * 已落盘回执的 options 归一：H3.1 时期的回执没有 delight 字段（H3.5 起 normalizeOptions 总会写明 delight/autoSize），
 * 缺省按当时的取值 false 读，不能套用 2026-12-21 翻转后的新默认——否则旧回执续提交 / 重试出站的参数与它的幂等摘要不符。
 */
export function normalizeStoredOptions(stored: Manhua3dTaskOptionsInput | undefined | null): Manhua3dTaskOptions {
  const input = stored || {};
  return normalizeOptions({
    ...input,
    delight: input.delight === true,
    autoSize: input.autoSize === true,
  });
}

/** 按真实尺寸输出的结果才量身高；量不出或不可信就不记（调用方退回 1.7 米） */
export function measuredGlbHeightM(buffer: Buffer, options: Manhua3dTaskOptions): number | undefined {
  if (!options.texture || !options.autoSize || options.generateParts) return undefined;
  try {
    return trustedModelHeightM(measureGlbBounds(buffer)?.heightM);
  } catch {
    return undefined;
  }
}

export function assertGlbBuffer(buffer: Buffer): void {
  assertValidGlb2(buffer);
}

export async function downloadGlb(
  url: string,
  maxBytes = MAX_GLB_BYTES
): Promise<Buffer> {
  if (!/^https:\/\//i.test(String(url || "")))
    throw new Error("invalid_glb_source_url");
  const signal = AbortSignal.timeout(120_000);
  const byteLimit = Math.max(
    1,
    Math.min(
      MAX_GLB_BYTES,
      Math.floor(Number(maxBytes) || MAX_GLB_BYTES)
    )
  );
  const response = await fetch(url, { signal });
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error(`glb_download_http_${response.status}`);
  }
  const declaredBytes = Number(response.headers.get("content-length"));
  if (Number.isFinite(declaredBytes) && declaredBytes > byteLimit) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error("glb_too_large");
  }
  if (!response.body) throw new Error("glb_download_empty");

  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  const validator = new Glb2StreamValidator();
  let byteLength = 0;
  let completed = false;
  try {
    while (true) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = Buffer.from(value.buffer, value.byteOffset, value.byteLength);
      byteLength += chunk.byteLength;
      if (byteLength > byteLimit) throw new Error("glb_too_large");
      validator.push(chunk);
      chunks.push(chunk);
    }
    validator.finish();
    completed = true;
    return Buffer.concat(chunks, byteLength);
  } finally {
    if (!completed) await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

function glbObjectName(task: Manhua3dTaskRecord, sha256: string): string {
  const versionDigest = createHash("sha256")
    .update(task.sourceVersion)
    .digest("hex")
    .slice(0, 16);
  // B1：每个任务、每份内容一个不可变对象。旧版只按 sourceVersion 定路径并覆盖写，同一定妆图重建（单图↔多视角、H3.1→H3.5）
  // 会改写旧回执指向的字节，导致绑骨/预演“本人模型与已登记版本不一致”。旧回执里的 glbGcsUri 保持原样，不迁移不删除。
  return `manhua-3d/u${task.userId}/${safePart(task.assetRef)}/${versionDigest}/${safePart(task.taskId)}/${sha256}/model.glb`;
}

function importedGlbObjectName(input: {
  userId: number;
  assetRef: string;
  sha256: string;
}): string {
  return `manhua-3d/u${input.userId}/imports/${safePart(input.assetRef)}/${input.sha256}/model.glb`;
}

/** 提交前把视角图重签成新鲜读链（有 gs:// 才重签；没有就用记录里的 https） */
async function resolveMultiviewImageUrls(record: Manhua3dTaskRecord): Promise<string[]> {
  const urls = record.multiviewImageUrls || [];
  const gcs = record.multiviewImageGcsUris || [];
  const out: string[] = [];
  for (let i = 0; i < urls.length; i += 1) {
    const gs = gcs[i];
    if (gs && /^gs:\/\//i.test(gs)) {
      out.push(await dependencies.signGlb(gs, 2 * 60 * 60));
    } else {
      out.push(urls[i]!);
    }
  }
  return out;
}

/**
 * 单图源图：sourceImageUrl 是 sourceVersion 同一 gs:// 对象的签名链接时，提交前现签——
 * 前端给的是页面打开时缓存的签名，可能早已过期（0929 娘建模：签名过期 37 分钟，上游下载失败仍计费）。
 * 其他来源原样使用。
 */
function resolveSourceImageUrl(record: Manhua3dTaskRecord): string {
  const gs = String(record.sourceVersion || "").trim();
  if (!/^gs:\/\/[^/]+\/.+/i.test(gs) || gsUriFromSignedGcsUrl(record.sourceImageUrl) !== gs) {
    return record.sourceImageUrl;
  }
  return dependencies.signGlb(gs, 2 * 60 * 60);
}

function toView(record: Manhua3dTaskRecord): Manhua3dTaskView {
  const {
    taskId,
    assetRef,
    sourceVersion,
    sourceImageUrl,
    multiviewImageUrls,
    multiviewImageGcsUris,
    multiviewVersion,
    status,
    predictionId,
    glbGcsUri,
    glbUrl,
    glbUrlExpiresAt,
    glbBytes,
    glbSha256,
    glbHeightM,
    errorZh,
    createdAt,
    updatedAt,
    finishedAt,
  } = record;
  return {
    taskId,
    assetRef,
    sourceVersion,
    sourceImageUrl,
    ...(multiviewImageUrls?.length
      ? {
          multiviewImageCount: multiviewImageUrls.length,
          multiviewVersion,
          ...(multiviewImageGcsUris?.length ? { multiviewImageGcsUris: [...multiviewImageGcsUris] } : {}),
        }
      : {}),
    status,
    predictionId,
    glbGcsUri,
    glbUrl,
    glbUrlExpiresAt,
    glbBytes,
    glbSha256,
    ...(glbHeightM === undefined ? {} : { glbHeightM }),
    errorZh,
    createdAt,
    updatedAt,
    finishedAt,
  };
}

async function refreshSignedUrl(
  record: Manhua3dTaskRecord
): Promise<Manhua3dTaskRecord> {
  if (!record.glbGcsUri) return record;
  const expiresMs = Date.parse(record.glbUrlExpiresAt || "");
  if (
    record.glbUrl &&
    Number.isFinite(expiresMs) &&
    expiresMs - dependencies.now().getTime() > 60_000
  ) {
    return record;
  }
  record.glbUrl = undefined;
  record.glbUrlExpiresAt = undefined;
  try {
    record.glbUrl = dependencies.signGlb(
      record.glbGcsUri,
      SIGNED_URL_TTL_SECONDS
    );
    record.glbUrlExpiresAt = new Date(
      dependencies.now().getTime() + SIGNED_URL_TTL_SECONDS * 1_000
    ).toISOString();
    record.lastTransientError = undefined;
    await writeRecord(record);
  } catch (error) {
    record.lastTransientError =
      `sign_failed:${error instanceof Error ? error.message : String(error)}`.slice(
        0,
        280
      );
    await writeRecord(record);
  }
  return record;
}

async function markReconcile(
  record: Manhua3dTaskRecord,
  errorZh: string,
  internal?: unknown
) {
  record.status = "reconcile_manual";
  record.errorZh = errorZh;
  record.lastTransientError =
    internal == null
      ? undefined
      : String(internal instanceof Error ? internal.message : internal).slice(
          0,
          280
        );
  record.finishedAt = isoNow();
  await writeRecord(record);
  return record;
}

async function markFailed(
  record: Manhua3dTaskRecord,
  errorZh: string,
  internal?: unknown
) {
  record.status = "failed";
  record.errorZh = errorZh;
  record.lastTransientError =
    internal == null
      ? undefined
      : String(internal instanceof Error ? internal.message : internal).slice(
          0,
          280
        );
  record.finishedAt = isoNow();
  await writeRecord(record);
  return record;
}

function evidencePrefix(record: Manhua3dTaskRecord): string {
  return `manhua-3d/evidence/u${record.userId}/${safePart(record.taskId)}/`;
}

/**
 * CLAUDE.md 第 5 条：模型调用的原始 JSON 与解析后 JSON 分别永久保存。写入只在不存在时进行，永不删除。
 * 证据写入失败不改变任务分型（上游可能已建单/已出结果），只记在 lastEvidenceError 上，下次状态变化再补。
 */
async function saveEvidencePair(
  record: Manhua3dTaskRecord,
  name: string,
  raw: WavespeedTripoRawResponse | undefined,
  parsed: Record<string, unknown>
): Promise<boolean> {
  const prefix = evidencePrefix(record);
  try {
    if (raw) {
      await dependencies.saveEvidence(
        `${prefix}${name}.raw.json`,
        Buffer.from(raw.body, "utf8"),
        "application/json"
      );
    }
    await dependencies.saveEvidence(
      `${prefix}${name}.parsed.json`,
      Buffer.from(
        JSON.stringify(
          {
            taskId: record.taskId,
            engine: record.engine || "h3.1",
            predictionId: record.predictionId,
            httpStatus: raw?.httpStatus,
            rawSaved: Boolean(raw),
            recordedAt: isoNow(),
            ...parsed,
          },
          null,
          2
        ),
        "utf8"
      ),
      "application/json"
    );
    return true;
  } catch (error) {
    record.lastEvidenceError = `${name}:${error instanceof Error ? error.message : String(error)}`.slice(0, 280);
    console.error("[manhua3dTask] evidence write failed", record.taskId, name, record.lastEvidenceError);
    return false;
  }
}

function evidenceSlug(value: string): string {
  return String(value || "unknown").toLowerCase().replace(/[^a-z0-9_-]+/g, "_").slice(0, 40) || "unknown";
}

export async function advanceManhua3dTask(
  taskId: string
): Promise<Manhua3dTaskRecord | null> {
  if (inflight.has(taskId)) return readRecord(taskId);
  inflight.add(taskId);
  try {
    const record = await readRecord(taskId);
    if (!record) return null;
    if (["succeeded", "failed", "reconcile_manual"].includes(record.status)) {
      return refreshSignedUrl(record);
    }

    if (!record.predictionId) {
      // 1469 R2：视角图重签是**本地**动作，放在预落 reconcile_manual 之前——签名失败没有任何出站，
      // 必须是可重试的 failed，而不是「提交结果不确定」的人工对账（那会把任务卡死、连 retry 都被禁）。
      let multiviewImages: string[] | null = null;
      if (record.multiviewImageUrls?.length) {
        try {
          multiviewImages = await resolveMultiviewImageUrls(record);
        } catch (error) {
          return markFailed(record, "视角图签名失败，未提交上游，可重试", error);
        }
      }
      let sourceImage = record.sourceImageUrl;
      if (!multiviewImages) {
        try {
          sourceImage = resolveSourceImageUrl(record);
        } catch (error) {
          return markFailed(record, "源图签名失败，未提交上游，可重试", error);
        }
      }
      // POST 前先落“待人工对账”。若进程恰在出站后、句柄落盘前退出，重启也绝不重复建单。
      record.status = "reconcile_manual";
      record.errorZh = "提交结果正在确认，为避免重复生成不会自动重试";
      record.startedAt = record.startedAt || isoNow();
      // 旧回执（H3.1 形状、可能 quad=true）在这里统一成 H3.5 选项再出站
      const submitOptions = normalizeStoredOptions(record.options);
      record.engine = WAVESPEED_TRIPO_ENGINE;
      record.upstreamCostUsdEstimate = estimateTripoH35UsdPerRequest(submitOptions);
      await writeRecord(record);
      try {
        const submitted = multiviewImages
          ? await dependencies.submitMultiview({
              images: multiviewImages,
              ...submitOptions,
            })
          : await dependencies.submit({
              image: sourceImage,
              ...submitOptions,
            });
        record.predictionId = submitted.predictionId;
        record.engine = submitted.engine || WAVESPEED_TRIPO_ENGINE;
        record.status = "running";
        record.errorZh = undefined;
        record.lastTransientError = undefined;
        await saveEvidencePair(record, "submit", submitted.raw, {
          outcome: "created",
          requestBody: submitted.requestBody,
          upstreamCostUsdEstimate: record.upstreamCostUsdEstimate,
        });
        await writeRecord(record);
      } catch (error) {
        const failure = error as { raw?: WavespeedTripoRawResponse; requestBody?: unknown; kind?: string } | null;
        await saveEvidencePair(record, "submit", failure?.raw, {
          outcome: failure?.kind || "error",
          error: error instanceof Error ? error.message.slice(0, 500) : String(error).slice(0, 500),
          requestBody: failure?.requestBody,
          upstreamCostUsdEstimate: record.upstreamCostUsdEstimate,
        });
        if (
          error instanceof SubmitRejectedError ||
          (error as { kind?: string } | null)?.kind === "rejected"
        ) {
          return markFailed(record, "三维资产任务未能创建", error);
        }
        if (
          error instanceof SubmitUnknownError ||
          (error as { kind?: string } | null)?.kind === "unknown"
        ) {
          return markReconcile(
            record,
            "提交结果无法确认，为避免重复生成已停止自动重试",
            error
          );
        }
        return markReconcile(
          record,
          "提交过程异常，为避免重复生成已停止自动重试",
          error
        );
      }
    }

    if (
      dependencies.now().getTime() - taskHeartbeatTime(record) >
      MAX_POLL_MS
    ) {
      return markReconcile(record, "三维资产任务长时间没有终态，已转人工对账");
    }

    const snapshot = await dependencies.poll(record.predictionId);
    // B3：上游状态首次出现（含终态）才留 raw + parsed，同一状态的重复轮询不重复写
    if (snapshot.raw && snapshot.upstreamStatus && snapshot.upstreamStatus !== record.lastUpstreamStatus) {
      const { raw: _raw, ...parsedSnapshot } = snapshot;
      const saved = await saveEvidencePair(record, `poll-${evidenceSlug(snapshot.upstreamStatus)}`, snapshot.raw, {
        snapshot: parsedSnapshot,
      });
      if (saved) record.lastUpstreamStatus = snapshot.upstreamStatus;
    }
    if (snapshot.state === "reconcile") {
      return markReconcile(record, snapshot.error);
    }
    if (snapshot.state === "failed") {
      return markFailed(record, "三维资产生成失败", snapshot.error);
    }
    if (snapshot.state === "running") {
      if (isTaskHeartbeatStatus(snapshot.status)) {
        record.lastHeartbeatAt = dependencies.now().toISOString();
      }
      record.status = "running";
      record.lastTransientError = snapshot.status.slice(0, 280);
      await writeRecord(record);
      return record;
    }

    record.sourceGlbUrl = snapshot.sourceGlbUrl;
    let buffer: Buffer;
    try {
      buffer = await dependencies.downloadGlb(snapshot.sourceGlbUrl);
      // 测试依赖也必须经过同一验真，禁止 mock 绕过 glTF magic。
      assertGlbBuffer(buffer);
    } catch (error) {
      if (
        /invalid_glb|glb_too_large/i.test(
          error instanceof Error ? error.message : String(error)
        )
      ) {
        return markFailed(record, "生成结果不是有效的 GLB 模型", error);
      }
      record.lastTransientError =
        `mirror_download_failed:${error instanceof Error ? error.message : String(error)}`.slice(
          0,
          280
        );
      await writeRecord(record);
      return record;
    }

    try {
      const sha256 = createHash("sha256").update(buffer).digest("hex");
      const uploaded = await dependencies.uploadGlb({
        objectName: glbObjectName(record, sha256),
        buffer,
        contentType: "model/gltf-binary",
      });
      record.glbGcsUri = uploaded.gcsUri;
      record.glbBytes = buffer.byteLength;
      record.glbSha256 = sha256;
      const glbHeightM = measuredGlbHeightM(buffer, normalizeStoredOptions(record.options));
      if (glbHeightM !== undefined) record.glbHeightM = glbHeightM;
      record.status = "succeeded";
      record.errorZh = undefined;
      record.finishedAt = isoNow();
      await writeRecord(record);
      return refreshSignedUrl(record);
    } catch (error) {
      record.lastTransientError =
        `mirror_upload_failed:${error instanceof Error ? error.message : String(error)}`.slice(
          0,
          280
        );
      await writeRecord(record);
      return record;
    }
  } finally {
    inflight.delete(taskId);
  }
}

export async function createManhua3dTask(input: {
  userId: number;
  assetRef: string;
  sourceVersion: string;
  sourceImageUrl: string;
  options?: Manhua3dTaskOptionsInput;
  /** 0916 多视角：2–4 张 https，顺序 前/左/后/右；给了就走 multiview-to-3d */
  multiviewImageUrls?: string[];
  multiviewImageGcsUris?: string[];
  multiviewVersion?: string;
}): Promise<Manhua3dTaskView> {
  const assetRef = String(input.assetRef || "").trim();
  const sourceVersion = String(input.sourceVersion || "").trim();
  const sourceImageUrl = String(input.sourceImageUrl || "").trim();
  if (!Number.isInteger(input.userId) || input.userId <= 0)
    throw new Error("invalid_user_id");
  if (!assetRef || !sourceVersion || !/^https:\/\//i.test(sourceImageUrl)) {
    throw new Error("invalid_manhua_3d_task_input");
  }
  const multiviewImageUrls = (input.multiviewImageUrls || []).map(u => String(u || "").trim());
  const multiviewImageGcsUris = (input.multiviewImageGcsUris || []).map(u => String(u || "").trim());
  const multiviewVersion = String(input.multiviewVersion || "").trim();
  if (multiviewImageUrls.length) {
    if (
      multiviewImageUrls.length < 2 ||
      multiviewImageUrls.length > 4 ||
      multiviewImageUrls.some(u => !/^https:\/\//i.test(u)) ||
      (multiviewImageGcsUris.length && multiviewImageGcsUris.length !== multiviewImageUrls.length) ||
      !multiviewVersion
    ) {
      // 视角集合没有稳定版本就没法幂等：不猜，直接拒
      throw new Error("invalid_manhua_3d_multiview_input");
    }
  }
  if (!dependencies.isConfigured()) {
    // 缺凭证时上游明确没有出站可能，必须在建任务前失败；不能伪装成“结果未知”。
    throw new Error("manhua3d_service_unavailable");
  }

  const options = normalizeOptions(input.options || {});
  const digest = idempotencyDigest({
    userId: input.userId,
    assetRef,
    sourceVersion,
    options,
    ...(multiviewImageUrls.length ? { multiviewVersion } : {}),
  });
  const taskId = `m3d_${digest.slice(0, 24)}`;
  const now = isoNow();
  const record: Manhua3dTaskRecord = {
    taskId,
    userId: input.userId,
    assetRef,
    sourceVersion,
    sourceImageUrl,
    ...(multiviewImageUrls.length
      ? {
          multiviewImageUrls,
          ...(multiviewImageGcsUris.length ? { multiviewImageGcsUris } : {}),
          multiviewVersion,
        }
      : {}),
    status: "queued",
    options,
    engine: WAVESPEED_TRIPO_ENGINE,
    upstreamCostUsdEstimate: estimateTripoH35UsdPerRequest(options),
    createdAt: now,
    updatedAt: now,
  };
  const created = await createRecordExclusive(record);
  if (!created) {
    const existing = await readRecord(taskId);
    if (!existing) throw new Error("manhua3d_idempotency_record_missing");
    // sourceImageUrl 常为同一 GCS 对象的短期签名地址，刷新后字符串会变化；
    // 幂等真源是 sourceVersion，不能因签名 URL 轮换而重复建单或误报冲突。
    return toView(await refreshSignedUrl(existing));
  }

  const advanced = (await advanceManhua3dTask(taskId)) || record;
  ensureManhua3dWorker();
  return toView(advanced);
}

/**
 * 把用户已经拥有的 GLB 绑定到当前人物图版本。
 * 文件先走用户隔离的 GCS 直传，再由服务端重新读取并验真；此路径不调用建模上游。
 */
export async function importExistingManhua3dAsset(input: {
  userId: number;
  assetRef: string;
  sourceVersion: string;
  sourceImageUrl: string;
  glbGcsUri: string;
  previsProxy?: PrevisProxy;
  /** 服务端内部用：绑骨采用时传绑骨身高（带骨 GLB 已按它归一，单位米）；用户上传导入不传 */
  glbHeightM?: number;
}): Promise<Manhua3dTaskView> {
  const assetRef = String(input.assetRef || "").trim();
  const sourceVersion = String(input.sourceVersion || "").trim();
  const sourceImageUrl = String(input.sourceImageUrl || "").trim();
  const glbGcsUri = String(input.glbGcsUri || "").trim();
  if (!Number.isInteger(input.userId) || input.userId <= 0)
    throw new Error("invalid_user_id");
  if (!assetRef || !sourceVersion || !/^https:\/\//i.test(sourceImageUrl)) {
    throw new Error("invalid_manhua_3d_task_input");
  }
  const ownedPrefix = `gs://${dependencies.getBucketName()}/uploads/u${input.userId}/`;
  if (!glbGcsUri.startsWith(ownedPrefix)) {
    throw new Error("manhua3d_glb_forbidden");
  }

  const proxy = input.previsProxy === undefined ? undefined : previsProxySchema.parse(input.previsProxy);
  if (proxy && !proxy.gcsUri.startsWith(ownedPrefix)) throw Error("manhua3d_proxy_forbidden");
  const digest = createHash("sha256")
    .update(
      JSON.stringify([
        "existing-glb",
        input.userId,
        assetRef,
        sourceVersion,
        glbGcsUri,
        ...(proxy ? [proxy] : []),
      ])
    )
    .digest("hex");
  const taskId = `m3d_import_${digest.slice(0, 20)}`;
  const persisted = await readRecord(taskId);
  if (persisted) {
    if (persisted.userId !== input.userId || persisted.status !== "succeeded") {
      throw new Error("manhua3d_idempotency_record_missing");
    }
    return toView(await refreshSignedUrl(persisted));
  }
  const inProgress = importedGlbInflight.get(taskId);
  if (inProgress) return inProgress;
  if (activeImportedGlbInspections >= MAX_CONCURRENT_IMPORTED_GLB_INSPECTIONS) {
    throw new Error("manhua3d_glb_import_busy");
  }

  const operation = (async () => {
    activeImportedGlbInspections += 1;
    try {
      let inspection: Awaited<
        ReturnType<Manhua3dTaskDependencies["inspectUploadedGlb"]>
      >;
      try {
        inspection = await dependencies.inspectUploadedGlb(glbGcsUri);
      } catch (error) {
        if (
          (error instanceof Error ? error.message : String(error)) ===
          "gcs_download_too_large"
        ) {
          throw new Error("glb_too_large");
        }
        throw error;
      }
      if (inspection.byteLength > MAX_GLB_BYTES)
        throw new Error("glb_too_large");
      if (!/^\d+$/.test(inspection.generation)) {
        throw new Error("invalid_gcs_generation");
      }
      const immutable = await dependencies.rewriteUploadedGlb({
        sourceGcsUri: glbGcsUri,
        sourceGeneration: inspection.generation,
        destinationObjectName: importedGlbObjectName({
          userId: input.userId,
          assetRef,
          sha256: inspection.sha256,
        }),
      });

      if (proxy) {
        const verified = await dependencies.inspectUploadedGlb(proxy.gcsUri);
        if (verified.sha256 !== proxy.sha256 || verified.byteLength !== proxy.bytes)
          throw Error("白模代理字节已变化，禁止采用");
      }
      const now = isoNow();
      const record: Manhua3dTaskRecord = {
        ...(proxy ? { previsProxy: proxy } : {}),
        taskId,
        userId: input.userId,
        assetRef,
        sourceVersion,
        sourceImageUrl,
        status: "succeeded",
        options: normalizeOptions({}),
        sourceGlbUrl: glbGcsUri,
        glbGcsUri: immutable.gcsUri,
        glbBytes: inspection.byteLength,
        glbSha256: inspection.sha256,
        ...(trustedModelHeightM(input.glbHeightM) === undefined ? {} : { glbHeightM: trustedModelHeightM(input.glbHeightM) }),
        createdAt: now,
        updatedAt: now,
        finishedAt: now,
      };
      const created = await createRecordExclusive(record);
      const stored = created ? record : await readRecord(taskId);
      if (
        !stored ||
        stored.userId !== input.userId ||
        stored.status !== "succeeded"
      ) {
        throw new Error("manhua3d_idempotency_record_missing");
      }
      return toView(await refreshSignedUrl(stored));
    } finally {
      activeImportedGlbInspections -= 1;
    }
  })();
  importedGlbInflight.set(taskId, operation);
  try {
    return await operation;
  } finally {
    if (importedGlbInflight.get(taskId) === operation) {
      importedGlbInflight.delete(taskId);
    }
  }
}

/**
 * 只允许对“明确失败”的任务重试。新任务 id 由上一次 taskId 派生：
 * 同一次重试请求保持幂等，而连续失败后仍可从最新 taskId 发起下一次重试。
 * reconcile_manual 代表上游是否建单未知，绝不能据此再提交。
 */
export async function retryManhua3dTask(
  taskId: string,
  userId: number
): Promise<Manhua3dTaskView | null> {
  const previous = await readRecord(String(taskId || "").trim());
  if (!previous || previous.userId !== userId) return null;
  if (previous.status === "reconcile_manual") {
    throw new Error("manhua3d_retry_reconcile_forbidden");
  }
  if (previous.status !== "failed") {
    throw new Error("manhua3d_retry_not_failed");
  }
  if (!dependencies.isConfigured()) {
    throw new Error("manhua3d_service_unavailable");
  }

  const retryDigest = createHash("sha256")
    .update(JSON.stringify(["retry", previous.taskId]))
    .digest("hex");
  const nextTaskId = `m3d_${retryDigest.slice(0, 24)}`;
  const now = isoNow();
  const next: Manhua3dTaskRecord = {
    taskId: nextTaskId,
    userId,
    assetRef: previous.assetRef,
    sourceVersion: previous.sourceVersion,
    sourceImageUrl: previous.sourceImageUrl,
    // 1469 R1：多视角任务重试必须仍是多视角（原先只抄单图字段 → 重试静默退回单图生成）
    ...(previous.multiviewImageUrls?.length
      ? {
          multiviewImageUrls: [...previous.multiviewImageUrls],
          ...(previous.multiviewImageGcsUris?.length ? { multiviewImageGcsUris: [...previous.multiviewImageGcsUris] } : {}),
          ...(previous.multiviewVersion ? { multiviewVersion: previous.multiviewVersion } : {}),
        }
      : {}),
    status: "queued",
    // 旧 H3.1 回执的 options（可能 quad=true、缺 faceLimit）重试时转成 H3.5 形状；重试一律走 H3.5
    // 重试复现上一次请求：H3.1 回执缺 delight 时按当时的 false 读（normalizeStoredOptions），不套新默认
    options: normalizeStoredOptions(previous.options),
    engine: WAVESPEED_TRIPO_ENGINE,
    upstreamCostUsdEstimate: estimateTripoH35UsdPerRequest(normalizeStoredOptions(previous.options)),
    createdAt: now,
    updatedAt: now,
  };
  const created = await createRecordExclusive(next);
  if (!created) {
    const existing = await readRecord(nextTaskId);
    if (!existing) throw new Error("manhua3d_idempotency_record_missing");
    return toView(await refreshSignedUrl(existing));
  }

  const advanced = (await advanceManhua3dTask(nextTaskId)) || next;
  ensureManhua3dWorker();
  return toView(advanced);
}

export async function getManhua3dTask(
  taskId: string,
  userId: number
): Promise<Manhua3dTaskView | null> {
  const record = await readRecord(String(taskId || "").trim());
  if (!record || record.userId !== userId) return null;
  const advanced =
    record.status === "queued" || record.status === "running"
      ? await advanceManhua3dTask(record.taskId)
      : await refreshSignedUrl(record);
  ensureManhua3dWorker();
  return advanced ? toView(advanced) : null;
}

/** 白模只读消费已成功的本人模型；不推进任务、不签URL、不启动轮询或新生成。 */
/** 来源核对的业务判定失败（身份/归属/回执不闭合），区别于读盘、读 GCS 等基础设施异常。 */
export class Manhua3dSourceRejectedError extends Error {
  readonly sourceRejected = true as const;
}
export async function getCompletedManhua3dSource(taskId: string, userId: number, assetRef: string, options?: { prefer: "previs" }): Promise<{ taskId: string; assetRef: string; gcsUri: string; sha256: string; bytes: number; vertices?: number }> {
  if (!/^m3d_[a-zA-Z0-9_.-]{1,150}$/.test(taskId) || !Number.isSafeInteger(userId) || userId <= 0)
    throw new Manhua3dSourceRejectedError("角色模型身份无效");
  const record = await readRecord(taskId);
  if (!record || record.taskId !== taskId || record.userId !== userId ||
      record.assetRef !== assetRef || record.status !== "succeeded" ||
      !record.glbGcsUri?.startsWith(`gs://${dependencies.getBucketName()}/`) ||
      !record.glbSha256 || !/^[a-f0-9]{64}$/.test(record.glbSha256) ||
      !Number.isSafeInteger(record.glbBytes) || record.glbBytes! < 20)
    throw new Manhua3dSourceRejectedError("本人已完成角色模型或完整来源回执不存在");
  if (options?.prefer === "previs" && record.previsProxy !== undefined) {
    const proxy = previsProxySchema.safeParse(record.previsProxy);
    if (!proxy.success || !proxy.data.gcsUri.startsWith(`gs://${dependencies.getBucketName()}/uploads/u${userId}/`))
      throw new Manhua3dSourceRejectedError("白模代理回执损坏或来源不符");
    return { taskId, assetRef, ...proxy.data };
  }
  return { taskId, assetRef, gcsUri:record.glbGcsUri, sha256:record.glbSha256, bytes:record.glbBytes! };
}

export function ensureManhua3dWorker(): void {
  if (workerTimer || process.env.NODE_ENV === "test") return;
  let ticking = false;
  workerTimer = setInterval(() => {
    if (ticking) return; // 上一轮（含退款）没跑完不叠加
    ticking = true;
    void runManhua3dWorkerTick()
      .catch(error => console.warn("[manhua3dTask] worker scan failed", error))
      .finally(() => {
        ticking = false;
      });
  }, POLL_INTERVAL_MS);
  workerTimer.unref?.();
}

export async function resumeManhua3dTasksOnStartup(): Promise<void> {
  ensureManhua3dWorker();
  // 重启后：在途续推 + 停机前已 failed 却没来得及退的补退
  await runManhua3dWorkerTick();
}

/** 仅供 Vitest 注入虚构依赖；生产代码不得调用。 */
export function setManhua3dTaskDependenciesForTests(
  overrides: Partial<Manhua3dTaskDependencies>
): void {
  if (process.env.NODE_ENV !== "test")
    throw new Error("test_dependencies_only");
  dependencies = { ...productionDependencies, ...overrides };
}

export function resetManhua3dTaskDependenciesForTests(): void {
  if (process.env.NODE_ENV !== "test")
    throw new Error("test_dependencies_only");
  dependencies = productionDependencies;
  inflight.clear();
  importedGlbInflight.clear();
  activeImportedGlbInspections = 0;
}

/** 2026-12-21 默认翻转前的默认请求（去光影、真实尺寸都关）；只用于查回升级前的成品 */
const PRE_DELIGHT_DEFAULT_OPTIONS: Manhua3dTaskOptionsInput = { delight: false, autoSize: false };

/**
 * 数字人复用单图建模时的只读恢复；不创建或重试上游任务。
 * 先查当前默认（去光影 + 真实尺寸）的任务，再退查翻转前的旧默认任务：已有成功的优先，其次任何存在的回执。
 */
export async function findExistingManhua3dImageTask(input: { userId: number; assetRef: string; sourceVersion: string }) {
  if (!Number.isSafeInteger(input.userId) || input.userId <= 0 || !input.assetRef.trim() || !input.sourceVersion.trim()) throw new Error("invalid_manhua_3d_task_input");
  const found: Manhua3dTaskView[] = [];
  for (const options of [normalizeOptions({}), normalizeOptions(PRE_DELIGHT_DEFAULT_OPTIONS)]) {
    const digest = idempotencyDigest({ userId: input.userId, assetRef: input.assetRef.trim(), sourceVersion: input.sourceVersion.trim(), options });
    const view = await readExistingManhua3dTask(`m3d_${digest.slice(0, 24)}`, input.userId);
    if (view) found.push(view);
  }
  return found.find(view => view.status === "succeeded") ?? found[0] ?? null;
}

/** 查询已存在的模型回执及续签链接，不启动worker或推进供应商任务。 */
export async function readExistingManhua3dTask(taskId: string, userId: number): Promise<Manhua3dTaskView | null> {
  const record = await readRecord(taskId);
  if (!record || record.userId !== userId) return null;
  return toView(await refreshSignedUrl(record));
}
