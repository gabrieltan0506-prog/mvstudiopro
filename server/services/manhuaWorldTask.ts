import { isTaskHeartbeatStatus, taskHeartbeatTime } from "./taskHeartbeat.js";
/**
 * 场景 3DGS 世界任务（PR-8）：场景参考图 → World Labs Marble → 产物落 Fly 桥（PR-9）→ 归档 GCS。
 *
 * 与 manhua3dTask 同一套状态机与纪律：
 *   - 记录文件在持久卷（/data/growth/manhua-world），排他创建 = 幂等（同人同图同模型同提示词只建一单）
 *   - 出站前先落 reconcile_manual，出站后再写 running；提交 rejected → failed（可重试），unknown → reconcile
 *   - 轮询直到 done；产物（500k spz / 全景 / 碰撞网格 / 缩略图）先写 Fly 卷（稳定地址，中国可达），再归档 gs://
 *   - 视图只回稳定地址与 gs://，不回上游会过期的链接
 *
 * 2026-12-21 Atlas 四步（Marble 2027-01-08 停服）：model 为 atlas-* 的任务走
 *   上传场景图成资产 → ① images2PosedRGBD（估相机与深度）→ ② atlasGenerate（约 10 个环绕 / 推拉新视角，带深度）
 *   → ③ posedImages2Splats（正式 refine / 草稿）→ ④ splats2Mesh（顶点色网格当碰撞网格）→ 镜像 Fly + 归档 gs://
 *   → 从网格推算比例与地面（atlasWorldScale）写回 metricScaleFactor / groundPlaneOffset。
 *   - 每步各自持久化 Idempotency-Key、请求体、operationId 与解析结果；以 done 为准；重试只补缺的步骤，已完成步骤不重付。
 *   - 提交结果不明（网络断 / 5xx）：按官方建议用同一 key 同一请求体重发（最多 3 次），仍不明才转人工对账。
 *   - 每次上游调用的 request / raw / parsed JSON 分别永久存 GCS（manhuaWorldEvidence）。
 *   - 输出 url 只有 24 小时：完成后当轮镜像；过期则用 assetId 换 15 分钟读链再镜像（资产在上游保留到删除）。
 *   - 世界段扣费（MANHUA_WORLD_CHARGE_ENABLED，manhuaWorldBilling）：任务明确 failed 时按 taskId 幂等退；结果不明不退。
 */
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type { ManhuaWorld3dAssets, ManhuaWorld3dModel, ManhuaWorld3dStatus } from "../../shared/manhuaWorld3d.js";
import { validateDepthPanoUploadMeta, type DepthPanoUploadMeta } from "../../shared/manhuaLayoutDepthPano.js";
import { archiveBridgeFileToGcs, bridgeRelPath, buildBridgeMediaUrl, writeBridgeFileFromUrl } from "./flyEditBridge.js";
import { uploadBufferToGcs } from "./gcs.js";
import {
  buildAtlasGenerateBody,
  buildAtlasMeshBody,
  buildAtlasOrbitCameras,
  buildAtlasPoseBody,
  buildAtlasSplatsBody,
  createAtlasAssetFromUrl,
  createAtlasAssetReadUrl,
  isWorldlabsAtlasConfigured,
  parseAtlasMesh,
  parseAtlasPosedFrames,
  parseAtlasSplats,
  pollAtlasOperationOnce,
  submitAtlasTask,
  type AtlasAssetRef,
  type AtlasCallEvidence,
  type AtlasMeshResult,
  type AtlasOperationSnapshot,
  type AtlasPosedFrame,
  type AtlasSplatsResult,
  type AtlasTaskName,
} from "./worldlabsAtlas.js";
import { createManhuaWorldCallEvidence, manhuaWorldEvidencePrefix, writeManhuaWorldEvidenceToGcs, type ManhuaWorldEvidenceWrite } from "./manhuaWorldEvidence.js";
import { resolveManhuaWorldProvider, resolveManhuaWorldTaskModel } from "./manhuaWorldProvider.js";
import { inferWorldScaleFromMesh } from "./atlasWorldScale.js";
import { refundManhuaWorld } from "./manhuaWorldBilling.js";
import { resolveSafeBridgeReadPath } from "./flyEditBridge.js";
import { isManhuaWorldAtlasModel, manhuaWorldModelForProvider, type ManhuaWorldProvider } from "../../shared/manhuaWorld3d.js";
import {
  deleteMarbleWorld,
  isWorldlabsMarbleConfigured,
  pollMarbleDepthToRgbOnce,
  pollMarbleOperationOnce,
  submitMarbleDepthToRgb,
  submitMarbleGenerate,
  uploadMarbleMediaAsset,
  type MarbleDepthToRgbInput,
  type MarbleDepthToRgbSnapshot,
  type MarbleGenerateInput,
  type MarbleOperationCost,
  type MarbleOperationSnapshot,
  type MarbleWorldAssets,
} from "./worldlabsMarble.js";

const PRIMARY_TASK_DIR = "/data/growth/manhua-world";
const POLL_INTERVAL_MS = Math.max(3_000, Math.min(Number(process.env.MANHUA_WORLD_POLL_INTERVAL_MS) || 15_000, 60_000));
const MAX_POLL_MS = Math.max(5 * 60_000, Math.min(Number(process.env.MANHUA_WORLD_MAX_POLL_MS) || 40 * 60_000, 3 * 60 * 60_000));
/** 产物单文件上限：full_res spz 可到几百 MB，先只镜像 500k + 全景 + 碰撞 + 缩略图 */
const MAX_PRODUCT_BYTES = 400 * 1024 * 1024;
/** layout 第一步产物在 Fly 桥/归档里的文件名 */
const DEPTH_RGB_PANO_NAME = "depth-rgb-pano.jpg";

export type ManhuaWorldTaskStatus = ManhuaWorld3dStatus;

export type ManhuaWorldPromptRecord =
  | { type: "text"; textPrompt: string }
  | { type: "image"; isPano: boolean | "auto"; textPrompt?: string }
  /**
   * PR-11 布局可控：我们渲的深度全景 → depth_to_rgb 上色 → 再以 is_pano:true 建世界（两步各记 operationId）。
   * WL-D01：depthMeta（zMin/zMax/编码/尺寸）是 API 字段，必须结构化随单走，文件名里的数字不算。
   */
  | { type: "layout"; depthPanoUrl: string; depthPanoGcsUri?: string; depthMeta: DepthPanoUploadMeta; textPrompt: string };

export const MANHUA_WORLD_ATLAS_STEPS = ["pose", "generate", "splats", "mesh"] as const;
export type ManhuaWorldAtlasStepName = (typeof MANHUA_WORLD_ATLAS_STEPS)[number];
const ATLAS_STEP_TASK: Record<ManhuaWorldAtlasStepName, AtlasTaskName> = {
  pose: "images2PosedRGBD",
  generate: "atlasGenerate",
  splats: "posedImages2Splats",
  mesh: "splats2Mesh",
};
const ATLAS_STEP_LABEL_ZH: Record<ManhuaWorldAtlasStepName, string> = {
  pose: "估算相机与深度",
  generate: "生成新视角",
  splats: "重建场景",
  mesh: "转换碰撞网格",
};
/** 环绕 / 推拉新视角数：原图 + 10 格 = 11 格（单房间官方建议 8–16 格；草稿上限 32） */
export const ATLAS_GENERATED_VIEW_COUNT = 10;
/** 提交结果不明时同 key 同请求体重发的上限 */
const ATLAS_UNKNOWN_SUBMIT_MAX = 3;
/** 比例推算失败的重试上限（之后照样成功，但空间 adopt 会因缺比例拒收） */
const ATLAS_SCALE_MAX_ATTEMPTS = 3;
/** 上游输出 url 24 小时有效：超过 23 小时就改用 createReadUrl */
const ATLAS_OUTPUT_URL_TTL_MS = 23 * 3600_000;

export type ManhuaWorldAtlasStep<T> = {
  /** 官方 Idempotency-Key（taskId:step）；同 key 必须同请求体 */
  idempotencyKey: string;
  /** 首发请求体原样持久化：结果不明重发时逐字相同 */
  requestBody: Record<string, unknown>;
  operationId?: string;
  unknownAttempts?: number;
  submittedAt?: string;
  completedAt?: string;
  result?: T;
};

export type ManhuaWorldAtlasState = {
  /** 场景图在 Atlas 的资产号（建资产不付费） */
  sourceAssetId?: string;
  pose?: ManhuaWorldAtlasStep<{ frames: AtlasPosedFrame[] }>;
  generate?: ManhuaWorldAtlasStep<{ frames: AtlasPosedFrame[]; promptUsed?: string }>;
  splats?: ManhuaWorldAtlasStep<AtlasSplatsResult>;
  mesh?: ManhuaWorldAtlasStep<AtlasMeshResult>;
  scaleAttempts?: number;
  /** 比例 / 地面推算结果原样留底（含包围盒） */
  scale?: { scale: number; groundOffsetM: number; boundsM: { x: number; y: number; z: number }; inferredAt: string };
};

export type ManhuaWorldTaskRecord = {
  taskId: string;
  userId: number;
  /** 场景参考图 ref.id */
  sceneRef: string;
  /** 场景图版本（gs:// 优先） */
  sourceVersion: string;
  /** 场景图 https（签名会轮换，只用于提交；有 gs:// 时提交前重签） */
  sourceImageUrl: string;
  sourceImageGcsUri?: string;
  displayName: string;
  model: ManhuaWorld3dModel;
  prompt: ManhuaWorldPromptRecord;
  status: ManhuaWorldTaskStatus;
  operationId?: string;
  /** layout 第一步（depth_to_rgb）：先把深度 PNG 传成 Marble media asset（钥匙只在 Fly），再提交；操作号与产物分别持久化 */
  depthMediaAssetId?: string;
  depthOperationId?: string;
  /** 第一步产物：上游 pano_url（签名链会过期，只作镜像来源）→ Fly 桥稳定地址 + gs:// 归档（第二步提交前重新签名，重试不依赖过期链接） */
  depthPanoRgbUrl?: string;
  depthPanoRgbBridgeUrl?: string;
  depthPanoRgbGcsUri?: string;
  /** 上游 Operation.cost 原样记账（可空≠零费）；与用户积分不是一份账 */
  depthCost?: MarbleOperationCost;
  worldCost?: MarbleOperationCost;
  worldId?: string;
  /** 上游产物原始链接（会过期；只作镜像来源） */
  upstreamAssets?: MarbleWorldAssets;
  assets?: ManhuaWorld3dAssets;
  errorZh?: string;
  lastTransientError?: string;
  deletedAt?: string;
  /** 最近一次成功持久化的有效上游心跳。 */
  lastHeartbeatAt?: string;
  /** 2026-12-21：上游（缺省按 model 判断；atlas-* = atlas） */
  provider?: ManhuaWorldProvider;
  /** Atlas 四步状态（每步分别持久化） */
  atlas?: ManhuaWorldAtlasState;
  /** 当前阶段（给前端显示进度；不含供应商字样） */
  stage?: "upload" | ManhuaWorldAtlasStepName | "mirror" | "scale";
  /** 上游调用证据前缀 gs://<bucket>/<prefix>/... */
  evidencePrefix?: string;
  /** 明确失败后退款已结算（含开关关闭 / 无扣费的 no-op）；没结算的由 worker 退避重试 */
  refundSettledAt?: string;
  createdAt: string;
  updatedAt: string;
  startedAt?: string;
  finishedAt?: string;
};

export type ManhuaWorldTaskView = Pick<
  ManhuaWorldTaskRecord,
  "taskId" | "sceneRef" | "sourceVersion" | "displayName" | "model" | "status" | "worldId" | "assets" | "errorZh" | "createdAt" | "updatedAt" | "finishedAt" | "depthCost" | "worldCost" | "depthPanoRgbBridgeUrl" | "stage"
> & {
  /** 前台四步进度（pose / generate / splats / mesh）；上传算第一步、转存与比例算最后一步；只在排队 / 运行中给 */
  step?: ManhuaWorldAtlasStepName;
};

/** 内部阶段 → 前台四步 */
export function manhuaWorldProgressStep(stage: ManhuaWorldTaskRecord["stage"]): ManhuaWorldAtlasStepName | undefined {
  if (!stage) return undefined;
  if (stage === "upload") return "pose";
  if (stage === "mirror" || stage === "scale") return "mesh";
  return stage;
}

type Deps = {
  isConfigured: () => boolean;
  submit: (input: MarbleGenerateInput) => Promise<{ operationId: string; worldId?: string }>;
  poll: (operationId: string) => Promise<MarbleOperationSnapshot>;
  submitDepth: (input: MarbleDepthToRgbInput) => Promise<{ operationId: string }>;
  pollDepth: (operationId: string) => Promise<MarbleDepthToRgbSnapshot>;
  /** 深度 PNG（GCS 签名链）→ 字节：Fly 拉下来再传 Marble media asset */
  fetchSource: (url: string) => Promise<Uint8Array>;
  uploadMedia: (input: { bytes: Uint8Array; contentType: string; fileName: string; kind: "image" | "video"; extension: string }) => Promise<{ mediaAssetId: string }>;
  deleteWorld: (worldId: string) => Promise<boolean>;
  /** 上游产物 → Fly 卷 */
  mirror: (ref: { ns: string; id: string; name: string }, url: string) => Promise<{ relPath: string; bytes: number }>;
  /** Fly 卷 → GCS 归档 */
  archive: (relPath: string, objectName: string) => Promise<{ gcsUri: string }>;
  signSource: (gcsUri: string) => Promise<string>;
  now: () => Date;
  /* ── Atlas ── */
  isAtlasConfigured: () => boolean;
  provider: () => ManhuaWorldProvider;
  atlasCreateAsset: (input: { displayName: string; url: string }, opts: { evidence?: AtlasCallEvidence }) => Promise<{ assetId: string }>;
  atlasSubmit: (task: AtlasTaskName, body: Record<string, unknown>, opts: { idempotencyKey: string; evidence?: AtlasCallEvidence }) => Promise<{ operationId: string; immediate?: AtlasOperationSnapshot }>;
  atlasPoll: (operationId: string, opts: { evidence?: AtlasCallEvidence }) => Promise<AtlasOperationSnapshot>;
  atlasReadUrl: (assetId: string, opts: { evidence?: AtlasCallEvidence }) => Promise<string>;
  writeEvidence: ManhuaWorldEvidenceWrite;
  /** Fly 卷相对路径 → 本机绝对路径（比例推算读网格） */
  bridgeAbsPath: (relPath: string) => string;
  inferScale: (meshGlbPath: string) => Promise<{ scale: number; groundOffsetM: number; boundsM: { x: number; y: number; z: number } }>;
  /** 明确失败后按 taskId 幂等退积分（开关关闭时 no-op） */
  refund: (input: { userId: number; taskId: string; reason: string }) => Promise<void>;
};

const productionDeps: Deps = {
  isConfigured: isWorldlabsMarbleConfigured,
  submit: submitMarbleGenerate,
  poll: pollMarbleOperationOnce,
  submitDepth: submitMarbleDepthToRgb,
  pollDepth: pollMarbleDepthToRgbOnce,
  fetchSource: async (url) => {
    const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
    if (!response.ok) throw new Error(`depth_source_http_${response.status}`);
    const buf = new Uint8Array(await response.arrayBuffer());
    if (buf.length > 32 * 1024 * 1024) throw new Error("depth_source_too_large");
    return buf;
  },
  uploadMedia: uploadMarbleMediaAsset,
  deleteWorld: deleteMarbleWorld,
  mirror: (ref, url) => writeBridgeFileFromUrl(ref, url, { maxBytes: MAX_PRODUCT_BYTES }),
  archive: (relPath, objectName) => archiveBridgeFileToGcs(relPath, objectName, { upload: uploadBufferToGcs }),
  signSource: async (gcsUri) => (await import("./gcs.js")).signGsUriV4ReadUrl(gcsUri, 3 * 3600),
  now: () => new Date(),
  isAtlasConfigured: isWorldlabsAtlasConfigured,
  provider: () => resolveManhuaWorldProvider(),
  atlasCreateAsset: createAtlasAssetFromUrl,
  atlasSubmit: submitAtlasTask,
  atlasPoll: pollAtlasOperationOnce,
  atlasReadUrl: createAtlasAssetReadUrl,
  writeEvidence: writeManhuaWorldEvidenceToGcs,
  bridgeAbsPath: (relPath) => {
    const safe = resolveSafeBridgeReadPath(relPath);
    if (!safe.ok) throw new Error(`bridge_path_${safe.reason}`);
    return safe.abs;
  },
  inferScale: (meshGlbPath) => inferWorldScaleFromMesh(meshGlbPath),
  refund: (input) => refundManhuaWorld(input),
};

let deps = productionDeps;
const inflight = new Set<string>();
let workerTimer: NodeJS.Timeout | null = null;

function taskDir(): string {
  return String(process.env.MANHUA_WORLD_TASK_DIR || PRIMARY_TASK_DIR).trim() || PRIMARY_TASK_DIR;
}
function isoNow(): string {
  return deps.now().toISOString();
}
function recordPath(taskId: string): string {
  return path.join(taskDir(), `${String(taskId || "").replace(/[^a-zA-Z0-9_.-]+/g, "_")}.json`);
}
async function ensureStore(): Promise<void> {
  try {
    await fs.mkdir(taskDir(), { recursive: true });
  } catch (error) {
    console.error("[manhuaWorldTask] persistent task store unavailable", error);
    throw new Error("manhua_world_task_store_unavailable");
  }
}
async function writeRecord(record: ManhuaWorldTaskRecord): Promise<void> {
  await ensureStore();
  record.updatedAt = isoNow();
  const target = recordPath(record.taskId);
  const temporary = `${target}.tmp.${process.pid}.${randomUUID()}`;
  await fs.writeFile(temporary, JSON.stringify(record, null, 2));
  await fs.rename(temporary, target);
}
async function createRecordExclusive(record: ManhuaWorldTaskRecord): Promise<boolean> {
  await ensureStore();
  try {
    await fs.writeFile(recordPath(record.taskId), JSON.stringify(record, null, 2), { flag: "wx" });
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code === "EEXIST") return false;
    throw error;
  }
}
async function readRecord(taskId: string): Promise<ManhuaWorldTaskRecord | null> {
  await ensureStore();
  try {
    return JSON.parse(await fs.readFile(recordPath(taskId), "utf8")) as ManhuaWorldTaskRecord;
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code === "ENOENT") return null;
    throw error;
  }
}
async function listRecords(): Promise<ManhuaWorldTaskRecord[]> {
  await ensureStore();
  const names = await fs.readdir(taskDir()).catch(() => [] as string[]);
  const out: ManhuaWorldTaskRecord[] = [];
  for (const name of names) {
    if (!name.endsWith(".json")) continue;
    const rec = await readRecord(name.slice(0, -5)).catch(() => null);
    if (rec) out.push(rec);
  }
  return out;
}

export function toManhuaWorldTaskView(record: ManhuaWorldTaskRecord): ManhuaWorldTaskView {
  return {
    taskId: record.taskId,
    sceneRef: record.sceneRef,
    sourceVersion: record.sourceVersion,
    displayName: record.displayName,
    model: record.model,
    status: record.status,
    ...(record.worldId ? { worldId: record.worldId } : {}),
    ...(record.assets ? { assets: record.assets } : {}),
    ...(record.depthCost ? { depthCost: record.depthCost } : {}),
    ...(record.worldCost ? { worldCost: record.worldCost } : {}),
    ...(record.depthPanoRgbBridgeUrl ? { depthPanoRgbBridgeUrl: record.depthPanoRgbBridgeUrl } : {}),
    ...(record.errorZh ? { errorZh: record.errorZh } : {}),
    ...(record.stage && (record.status === "queued" || record.status === "running") ? { stage: record.stage, step: manhuaWorldProgressStep(record.stage) } : {}),
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    ...(record.finishedAt ? { finishedAt: record.finishedAt } : {}),
  };
}

function idempotencyDigest(input: { userId: number; sceneRef: string; sourceVersion: string; model: string; prompt: ManhuaWorldPromptRecord }): string {
  return createHash("sha256").update(JSON.stringify([input.userId, input.sceneRef, input.sourceVersion, input.model, input.prompt])).digest("hex");
}

function normalizeImagePrompt(prompt: Extract<ManhuaWorldPromptRecord, { type: "image" }>): Extract<ManhuaWorldPromptRecord, { type: "image" }> {
  return { type: "image", isPano: prompt.isPano, ...(prompt.textPrompt?.trim() ? { textPrompt: prompt.textPrompt.trim().slice(0, 2_000) } : {}) };
}

/** 断网恢复只查同一提交意图的持久记录，不能调用创建或推进任务。 */
export async function findExistingManhuaWorldImageTask(input: {
  userId: number;
  sceneRef: string;
  sourceVersion: string;
  model: ManhuaWorld3dModel;
  prompt: Extract<ManhuaWorldPromptRecord, { type: "image" }>;
}): Promise<ManhuaWorldTaskView | null> {
  const sceneRef = String(input.sceneRef || "").trim();
  const sourceVersion = String(input.sourceVersion || "").trim();
  if (!Number.isInteger(input.userId) || input.userId <= 0 || !sceneRef || !sourceVersion) throw new Error("invalid_manhua_world_task_input");
  const model = resolveManhuaWorldTaskModel(input.model, deps.provider());
  const digest = idempotencyDigest({ ...input, model, sceneRef, sourceVersion, prompt: normalizeImagePrompt(input.prompt) });
  return getManhuaWorldTask(`mw_${digest.slice(0, 24)}`, input.userId);
}

function isAtlasRecord(record: Pick<ManhuaWorldTaskRecord, "model" | "provider">): boolean {
  return record.provider ? record.provider === "atlas" : isManhuaWorldAtlasModel(record.model);
}

async function markFailed(record: ManhuaWorldTaskRecord, errorZh: string, internal?: unknown) {
  record.status = "failed";
  record.errorZh = errorZh;
  record.lastTransientError = internal == null ? undefined : String(internal instanceof Error ? internal.message : internal).slice(0, 280);
  record.finishedAt = isoNow();
  await writeRecord(record);
  // 明确失败 → 按 taskId 幂等退积分（扣费开关关闭 / 未扣过时为 no-op；退款异常不影响任务状态，下次查询或重试前再退）
  if (isAtlasRecord(record)) await settleAtlasRefund(record);
  return record;
}

async function settleAtlasRefund(record: ManhuaWorldTaskRecord): Promise<void> {
  if (record.status !== "failed" || record.refundSettledAt) return;
  try {
    await deps.refund({ userId: record.userId, taskId: record.taskId, reason: record.errorZh || "3D 世界生成失败" });
    record.refundSettledAt = isoNow();
    await writeRecord(record);
  } catch (error) {
    console.error("[manhuaWorldTask] refund failed; worker will retry", record.taskId, error instanceof Error ? error.message : String(error));
    await writeRecord(record).catch(() => undefined);
  }
}
async function markReconcile(record: ManhuaWorldTaskRecord, errorZh: string, internal?: unknown) {
  record.status = "reconcile_manual";
  record.errorZh = errorZh;
  record.lastTransientError = internal == null ? undefined : String(internal instanceof Error ? internal.message : internal).slice(0, 280);
  record.finishedAt = isoNow();
  await writeRecord(record);
  return record;
}

/** 镜像清单：文件名固定，前端按名取；full_res 不镜像（太大，需要时再按 gs:// 拉） */
const MIRROR_PLAN: Array<{ name: string; pick: (a: MarbleWorldAssets) => string | undefined; url: keyof ManhuaWorld3dAssets; gcs: keyof ManhuaWorld3dAssets; required: boolean }> = [
  { name: "scene-500k.spz", pick: (a) => a.spzUrls["500k"] || a.spzUrls.full_res || a.spzUrls["100k"], url: "spz500kUrl", gcs: "spz500kGcsUri", required: true },
  { name: "pano.jpg", pick: (a) => a.panoUrl, url: "panoUrl", gcs: "panoGcsUri", required: false },
  { name: "collider.glb", pick: (a) => a.colliderMeshUrl, url: "colliderGlbUrl", gcs: "colliderGlbGcsUri", required: false },
  { name: "thumb.jpg", pick: (a) => a.thumbnailUrl, url: "thumbnailUrl", gcs: "thumbnailUrl", required: false },
];

/** 桥地址 → 相对路径（buildBridgeMediaUrl 的逆；解不出给空串） */
function bridgeRelPathFromMediaUrl(url: string): string {
  try {
    const rel = new URL(url).searchParams.get("relPath") || "";
    return rel.split("/").length === 3 && !rel.includes("..") ? rel : "";
  } catch {
    return "";
  }
}

function archiveObjectName(record: ManhuaWorldTaskRecord, name: string): string {
  return `manhua-world/u${record.userId}/${record.taskId}/${name}`;
}

/** 把上游产物镜像到 Fly 桥并归档；部分失败保留 lastTransientError 下轮再补，不丢已成的 */
async function mirrorProducts(record: ManhuaWorldTaskRecord, upstream: MarbleWorldAssets): Promise<{ done: boolean; assets: ManhuaWorld3dAssets }> {
  const assets: ManhuaWorld3dAssets = { ...(record.assets || {}) };
  if (typeof upstream.metricScaleFactor === "number") assets.metricScaleFactor = upstream.metricScaleFactor;
  if (typeof upstream.groundPlaneOffset === "number") assets.groundPlaneOffset = upstream.groundPlaneOffset;
  if (upstream.caption) assets.caption = upstream.caption;
  if (upstream.worldMarbleUrl) assets.worldMarbleUrl = upstream.worldMarbleUrl;
  let done = true;
  for (const item of MIRROR_PLAN) {
    if (assets[item.url]) {
      // 已镜像但归档没成：按确定性相对路径补归档（不重新下载）
      if (item.gcs !== item.url && !assets[item.gcs]) {
        try {
          const archived = await deps.archive(bridgeRelPath({ ns: "world", id: record.taskId, name: item.name }), archiveObjectName(record, item.name));
          (assets as Record<string, unknown>)[item.gcs] = archived.gcsUri;
        } catch (error) {
          record.lastTransientError = `archive_failed:${item.name}:${error instanceof Error ? error.message : String(error)}`.slice(0, 280);
          done = false;
        }
      }
      continue;
    }
    const src = item.pick(upstream);
    if (!src) {
      if (item.required) done = false;
      continue;
    }
    try {
      const mirrored = await deps.mirror({ ns: "world", id: record.taskId, name: item.name }, src);
      (assets as Record<string, unknown>)[item.url] = buildBridgeMediaUrl(mirrored.relPath);
      if (item.gcs !== item.url) {
        try {
          const archived = await deps.archive(mirrored.relPath, archiveObjectName(record, item.name));
          (assets as Record<string, unknown>)[item.gcs] = archived.gcsUri;
        } catch (error) {
          // 归档失败不挡使用：Fly 副本已可看；下轮 advance 再补归档
          record.lastTransientError = `archive_failed:${item.name}:${error instanceof Error ? error.message : String(error)}`.slice(0, 280);
          done = false;
        }
      }
    } catch (error) {
      record.lastTransientError = `mirror_failed:${item.name}:${error instanceof Error ? error.message : String(error)}`.slice(0, 280);
      if (item.required) done = false;
    }
  }
  return { done, assets };
}

/** 已付费上色产物的独立归档路径；不受第二步 operationId 影响。 */
async function archiveDepthPano(record: ManhuaWorldTaskRecord): Promise<boolean> {
  if (record.prompt.type !== "layout" || !record.depthPanoRgbUrl || record.depthPanoRgbGcsUri) return true;
  try {
    let relPath = record.depthPanoRgbBridgeUrl ? bridgeRelPathFromMediaUrl(record.depthPanoRgbBridgeUrl) : "";
    if (!relPath) {
      const mirrored = await deps.mirror({ ns: "world", id: record.taskId, name: DEPTH_RGB_PANO_NAME }, record.depthPanoRgbUrl);
      relPath = mirrored.relPath;
      record.depthPanoRgbBridgeUrl = buildBridgeMediaUrl(relPath);
      await writeRecord(record);
    }
    const archived = await deps.archive(relPath, archiveObjectName(record, DEPTH_RGB_PANO_NAME));
    record.depthPanoRgbGcsUri = archived.gcsUri;
    record.lastTransientError = undefined;
    await writeRecord(record);
    return true;
  } catch (error) {
    record.lastTransientError = `depth_pano_archive_failed:${error instanceof Error ? error.message : String(error)}`.slice(0, 280);
    await writeRecord(record);
    return false;
  }
}

/* ─────────────────────────────── Atlas 四步状态机 ─────────────────────────────── */

function atlasEvidence(record: ManhuaWorldTaskRecord, step: string, kind: string) {
  return createManhuaWorldCallEvidence({ userId: record.userId, taskId: record.taskId, step, kind }, deps.writeEvidence, deps.now);
}

function atlasState(record: ManhuaWorldTaskRecord): ManhuaWorldAtlasState {
  if (!record.atlas) record.atlas = {};
  return record.atlas;
}

function atlasPromptText(record: ManhuaWorldTaskRecord): string {
  const p = record.prompt;
  return p.type === "layout" ? p.textPrompt : String(p.textPrompt || "").trim();
}

/** 每步请求体（只在首次提交前算一次并持久化；之后重发逐字复用） */
function buildAtlasStepBody(record: ManhuaWorldTaskRecord, step: ManhuaWorldAtlasStepName): Record<string, unknown> {
  const a = atlasState(record);
  if (step === "pose") return buildAtlasPoseBody(a.sourceAssetId!);
  const context = a.pose!.result!.frames[0];
  if (step === "generate") {
    return buildAtlasGenerateBody({ context, targetCameras: buildAtlasOrbitCameras(context.camera, { count: ATLAS_GENERATED_VIEW_COUNT }), prompt: atlasPromptText(record) });
  }
  if (step === "splats") {
    const frames = [context, ...a.generate!.result!.frames];
    return buildAtlasSplatsBody({ frames, refine: record.model !== "atlas-draft", prompt: a.generate!.result!.promptUsed || atlasPromptText(record) });
  }
  return buildAtlasMeshBody(pickAtlasMeshSource(a.splats!.result!)!.assetId);
}

/** 网格用最高点数那档（几何最准）；草稿只有一个 */
function pickAtlasMeshSource(r: AtlasSplatsResult): AtlasAssetRef | undefined {
  return r.refined.length ? r.refined[r.refined.length - 1].asset : r.draft;
}
/** 预览 / 舞台用最低点数那档（沿用 scene-500k.spz 文件名与字段，下游不用改） */
function pickAtlasPreviewSplat(r: AtlasSplatsResult): AtlasAssetRef | undefined {
  return r.refined.length ? r.refined[0].asset : r.draft;
}

type AtlasStepOutcome = { kind: "done" } | { kind: "wait"; record: ManhuaWorldTaskRecord };

function parseAtlasStepResult(step: ManhuaWorldAtlasStepName, response: unknown): unknown | null {
  if (step === "pose") {
    const frames = parseAtlasPosedFrames(response);
    return frames.length ? { frames } : null;
  }
  if (step === "generate") {
    const frames = parseAtlasPosedFrames(response);
    if (frames.length < 2) return null;
    const promptUsed = String((response as { promptUsed?: unknown } | null)?.promptUsed || "").trim().slice(0, 4_000);
    return { frames, ...(promptUsed ? { promptUsed } : {}) };
  }
  if (step === "splats") {
    const r = parseAtlasSplats(response);
    return pickAtlasPreviewSplat(r) ? r : null;
  }
  const r = parseAtlasMesh(response);
  return r.mesh ? r : null;
}

async function runAtlasStep(record: ManhuaWorldTaskRecord, step: ManhuaWorldAtlasStepName): Promise<AtlasStepOutcome> {
  const a = atlasState(record);
  const label = ATLAS_STEP_LABEL_ZH[step];
  let state = a[step] as ManhuaWorldAtlasStep<unknown> | undefined;
  if (state?.result) return { kind: "done" };
  record.stage = step;
  if (!state) {
    let requestBody: Record<string, unknown>;
    try {
      requestBody = buildAtlasStepBody(record, step);
    } catch (error) {
      return { kind: "wait", record: await markFailed(record, `${label}的输入无效，未提交上游`, error) };
    }
    state = { idempotencyKey: `${record.taskId}:${step}`, requestBody };
    (a as Record<string, unknown>)[step] = state;
    await writeRecord(record);
  }
  let immediate: AtlasOperationSnapshot | undefined;
  if (!state.operationId) {
    // 出站前先落 reconcile_manual：进程在出站后崩掉也不会被当成没建
    record.status = "reconcile_manual";
    record.errorZh = "提交结果正在确认，为避免重复生成不会自动重试";
    record.startedAt = record.startedAt || isoNow();
    await writeRecord(record);
    const ev = atlasEvidence(record, step, "submit");
    try {
      const submitted = await deps.atlasSubmit(ATLAS_STEP_TASK[step], state.requestBody, { idempotencyKey: state.idempotencyKey, evidence: ev.call });
      await ev.parsed({ operationId: submitted.operationId, immediate: submitted.immediate ?? null });
      state.operationId = submitted.operationId;
      state.submittedAt = isoNow();
      state.unknownAttempts = undefined;
      immediate = submitted.immediate;
      record.status = "running";
      record.errorZh = undefined;
      record.lastTransientError = undefined;
      record.lastHeartbeatAt = isoNow();
      await writeRecord(record);
    } catch (error) {
      const kind = (error as { kind?: string } | null)?.kind;
      await ev.parsed({ error: error instanceof Error ? error.message : String(error), kind: kind ?? "unknown" });
      if (kind === "rejected") return { kind: "wait", record: await markFailed(record, `3D 世界${label}未能创建（上游拒绝）`, error) };
      // 结果不明：官方建议同 key 同请求体重发；超过上限才转人工
      state.unknownAttempts = (state.unknownAttempts || 0) + 1;
      if (state.unknownAttempts >= ATLAS_UNKNOWN_SUBMIT_MAX) {
        return { kind: "wait", record: await markReconcile(record, "提交结果无法确认，为避免重复生成已停止自动重试", error) };
      }
      record.status = "running";
      record.errorZh = undefined;
      record.lastTransientError = `${step}_submit_unknown:${error instanceof Error ? error.message : String(error)}`.slice(0, 280);
      await writeRecord(record);
      return { kind: "wait", record };
    }
  }
  if (deps.now().getTime() - taskHeartbeatTime(record) > MAX_POLL_MS) {
    return { kind: "wait", record: await markReconcile(record, `3D 世界${label}长时间没有终态，已转人工对账`) };
  }
  let snapshot = immediate;
  if (!snapshot) {
    const ev = atlasEvidence(record, step, "poll");
    snapshot = await deps.atlasPoll(state.operationId!, { evidence: ev.call });
    await ev.parsed(snapshot);
  }
  if (snapshot.state === "reconcile") return { kind: "wait", record: await markReconcile(record, snapshot.error) };
  if (snapshot.state === "failed") return { kind: "wait", record: await markFailed(record, `3D 世界${label}失败`, snapshot.error) };
  if (snapshot.state === "running") {
    if (isTaskHeartbeatStatus(snapshot.status)) record.lastHeartbeatAt = isoNow();
    record.status = "running";
    record.lastTransientError = `${step}:${snapshot.status}`.slice(0, 280);
    await writeRecord(record);
    return { kind: "wait", record };
  }
  const result = parseAtlasStepResult(step, snapshot.response);
  await atlasEvidence(record, step, "result").parsed({ operationId: state.operationId, result });
  if (!result) return { kind: "wait", record: await markReconcile(record, `3D 世界${label}已完成但结果无法解析，已转人工对账`) };
  state.result = result;
  state.completedAt = isoNow();
  record.lastHeartbeatAt = isoNow();
  record.lastTransientError = undefined;
  await writeRecord(record);
  return { kind: "done" };
}

/** 上游资产 → 可下载 url：24 小时内用任务输出的 url，过期或镜像失败时换读链 */
async function atlasAssetUrl(record: ManhuaWorldTaskRecord, asset: AtlasAssetRef, completedAt: string | undefined, forceFresh: boolean): Promise<string> {
  const fresh = completedAt && deps.now().getTime() - Date.parse(completedAt) < ATLAS_OUTPUT_URL_TTL_MS;
  if (asset.url && fresh && !forceFresh) return asset.url;
  const ev = atlasEvidence(record, "mirror", "read_url");
  const url = await deps.atlasReadUrl(asset.assetId, { evidence: ev.call });
  await ev.parsed({ assetId: asset.assetId, readUrlIssued: true });
  return url;
}

type AtlasMirrorItem = { name: string; asset?: AtlasAssetRef; completedAt?: string; url: keyof ManhuaWorld3dAssets; gcs?: keyof ManhuaWorld3dAssets; required: boolean };

function atlasMirrorPlan(a: ManhuaWorldAtlasState): AtlasMirrorItem[] {
  const splats = a.splats?.result;
  const preview = splats ? pickAtlasPreviewSplat(splats) : undefined;
  const largest = splats && splats.refined.length > 1 ? splats.refined[splats.refined.length - 1].asset : undefined;
  return [
    { name: "scene-500k.spz", asset: preview, completedAt: a.splats?.completedAt, url: "spz500kUrl", gcs: "spz500kGcsUri", required: true },
    { name: "collider.glb", asset: a.mesh?.result?.mesh, completedAt: a.mesh?.completedAt, url: "colliderGlbUrl", gcs: "colliderGlbGcsUri", required: true },
    { name: "scene-full.spz", asset: largest, completedAt: a.splats?.completedAt, url: "spzFullUrl", gcs: "spzFullGcsUri", required: false },
    { name: "collider-boxes.glb", asset: a.mesh?.result?.colliderBoxes, completedAt: a.mesh?.completedAt, url: "colliderBoxesGlbUrl", gcs: "colliderBoxesGlbGcsUri", required: false },
    { name: "thumb.jpg", asset: a.pose?.result?.frames[0]?.imageAsset, completedAt: a.pose?.completedAt, url: "thumbnailUrl", required: false },
  ];
}

/** 镜像 Fly 卷 + 归档 gs://；必需项（预览 splat、碰撞网格）镜像与归档都齐才算 done */
async function mirrorAtlasProducts(record: ManhuaWorldTaskRecord): Promise<{ ready: boolean; archived: boolean }> {
  const a = atlasState(record);
  // Atlas SPZ 是 rub 坐标：写进资产，只拿 SPZ 网址的下游据此翻转
  const assets: ManhuaWorld3dAssets = { ...(record.assets || {}), splatCoordinateSystem: "rub" };
  let ready = true;
  let archived = true;
  for (const item of atlasMirrorPlan(a)) {
    const rel = bridgeRelPath({ ns: "world", id: record.taskId, name: item.name });
    if (!assets[item.url]) {
      if (!item.asset) {
        if (item.required) ready = false;
        continue;
      }
      let mirrored: { relPath: string } | null = null;
      for (const forceFresh of [false, true]) {
        try {
          const url = await atlasAssetUrl(record, item.asset, item.completedAt, forceFresh);
          mirrored = await deps.mirror({ ns: "world", id: record.taskId, name: item.name }, url);
          break;
        } catch (error) {
          record.lastTransientError = `mirror_failed:${item.name}:${error instanceof Error ? error.message : String(error)}`.slice(0, 280);
        }
      }
      if (!mirrored) {
        if (item.required) {
          ready = false;
          archived = false;
        }
        continue;
      }
      (assets as Record<string, unknown>)[item.url] = buildBridgeMediaUrl(mirrored.relPath);
    }
    if (item.gcs && !assets[item.gcs]) {
      try {
        const done = await deps.archive(rel, archiveObjectName(record, item.name));
        (assets as Record<string, unknown>)[item.gcs] = done.gcsUri;
      } catch (error) {
        record.lastTransientError = `archive_failed:${item.name}:${error instanceof Error ? error.message : String(error)}`.slice(0, 280);
        if (item.required) archived = false;
      }
    }
  }
  record.assets = assets;
  await writeRecord(record);
  return { ready, archived };
}

/** 比例与地面：从镜像下来的碰撞网格推算，写回 Marble 同名字段（下游空间 adopt / VFX 舞台照常读） */
/**
 * 返回 "ok" = 已写回；"wait" = 下轮再试；"stop" = 已转人工（网格读不出或多次失败）。
 * 绝不以 1 / 0 顶替：缺比例的世界不能标成功（代码动画空间 adopt 与 VFX 舞台会拿它摆人）。
 */
async function inferAtlasScale(record: ManhuaWorldTaskRecord): Promise<"ok" | "wait" | "stop"> {
  const a = atlasState(record);
  if (a.scale && typeof record.assets?.metricScaleFactor === "number") return "ok";
  if ((a.scaleAttempts || 0) >= ATLAS_SCALE_MAX_ATTEMPTS) return "stop";
  const meshUrl = record.assets?.colliderGlbUrl;
  if (!meshUrl) return "wait";
  record.stage = "scale";
  try {
    const rel = bridgeRelPathFromMediaUrl(meshUrl) || bridgeRelPath({ ns: "world", id: record.taskId, name: "collider.glb" });
    const inferred = await deps.inferScale(deps.bridgeAbsPath(rel));
    if (!(Number.isFinite(inferred.scale) && inferred.scale > 0 && Number.isFinite(inferred.groundOffsetM))) throw new Error("scale_not_finite");
    a.scale = { ...inferred, inferredAt: isoNow() };
    record.assets = { ...(record.assets || {}), metricScaleFactor: inferred.scale, groundPlaneOffset: inferred.groundOffsetM };
    await atlasEvidence(record, "scale", "infer").parsed(a.scale);
    await writeRecord(record);
    return "ok";
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    a.scaleAttempts = (a.scaleAttempts || 0) + 1;
    record.lastTransientError = `scale_failed:${message}`.slice(0, 280);
    await atlasEvidence(record, "scale", "infer").parsed({ error: message, attempt: a.scaleAttempts });
    // 网格本身读不出（atlas_mesh_*）重试也无用；其他错误最多重试 ATLAS_SCALE_MAX_ATTEMPTS 次
    if (/^atlas_mesh_/.test(message) || a.scaleAttempts >= ATLAS_SCALE_MAX_ATTEMPTS) {
      a.scaleAttempts = Math.max(a.scaleAttempts, ATLAS_SCALE_MAX_ATTEMPTS);
      await markReconcile(record, "3D 世界已生成，但无法从网格确定比例与地面，已转人工处理", error);
      return "stop";
    }
    await writeRecord(record);
    return "wait";
  }
}

async function advanceAtlasRecord(record: ManhuaWorldTaskRecord): Promise<ManhuaWorldTaskRecord> {
  if (!record.provider) record.provider = "atlas";
  if (!record.evidencePrefix) record.evidencePrefix = manhuaWorldEvidencePrefix(record.userId, record.taskId);
  if (record.status === "failed") {
    await settleAtlasRefund(record);
    return record;
  }
  if (record.status === "reconcile_manual") return record;
  if (record.status === "succeeded") {
    // 已成功但归档 / 比例没补齐：静默补（只读 Fly 副本或换读链，不重付任何步骤）
    if (!record.assets?.spz500kGcsUri || !record.assets?.colliderGlbGcsUri) await mirrorAtlasProducts(record);
    return record;
  }
  if (!deps.isAtlasConfigured()) return markReconcile(record, "3D 世界服务暂未配置，任务已保留待恢复");
  const a = atlasState(record);
  if (!a.sourceAssetId) {
    record.stage = "upload";
    let imageUrl = record.sourceImageUrl;
    if (record.sourceImageGcsUri) {
      try {
        imageUrl = await deps.signSource(record.sourceImageGcsUri);
      } catch (error) {
        return markFailed(record, "场景图签名失败，未提交上游，可重试", error);
      }
    }
    const ev = atlasEvidence(record, "upload", "asset");
    try {
      const created = await deps.atlasCreateAsset({ displayName: record.displayName, url: imageUrl }, { evidence: ev.call });
      await ev.parsed(created);
      a.sourceAssetId = created.assetId;
      record.status = "running";
      record.startedAt = record.startedAt || isoNow();
      record.lastHeartbeatAt = isoNow();
      await writeRecord(record);
    } catch (error) {
      await ev.parsed({ error: error instanceof Error ? error.message : String(error) });
      // 建资产不付费：失败可放心重试
      return markFailed(record, "场景图上传到 3D 世界服务失败，未产生费用，可重试", error);
    }
  }
  for (const step of MANHUA_WORLD_ATLAS_STEPS) {
    const outcome = await runAtlasStep(record, step);
    if (outcome.kind === "wait") return outcome.record;
  }
  record.stage = "mirror";
  const mirrored = await mirrorAtlasProducts(record);
  if (!mirrored.ready) {
    record.status = "running";
    await writeRecord(record);
    return record;
  }
  const scale = await inferAtlasScale(record);
  if (scale === "stop") return record;
  if (scale === "wait") {
    record.status = "running";
    await writeRecord(record);
    return record;
  }
  record.status = "succeeded";
  record.stage = undefined;
  record.errorZh = undefined;
  if (mirrored.archived) record.lastTransientError = undefined;
  record.finishedAt = isoNow();
  await writeRecord(record);
  return record;
}

export async function advanceManhuaWorldTask(taskId: string): Promise<ManhuaWorldTaskRecord | null> {
  if (inflight.has(taskId)) return readRecord(taskId);
  inflight.add(taskId);
  try {
    const record = await readRecord(taskId);
    if (!record || record.deletedAt) return record;
    if (isAtlasRecord(record)) return await advanceAtlasRecord(record);
    // 兼容已有第二步的旧记录：继续补第一步归档，绝不回头提交上色。
    if (record.operationId || record.status === "succeeded") await archiveDepthPano(record);
    if (record.status === "succeeded" || record.status === "failed" || record.status === "reconcile_manual") {
      // 已成功但归档没补齐：静默补一次（不改状态）
      if (record.status === "succeeded" && record.upstreamAssets && record.assets && !record.assets.spz500kGcsUri) {
        const { assets } = await mirrorProducts(record, record.upstreamAssets);
        record.assets = assets;
        await writeRecord(record);
      }
      return record;
    }

    if (!record.operationId && record.prompt.type === "layout") {
      // 第一步：深度全景 → RGB 全景。上传/提交被拒 → failed（可重试）；提交不确定 → reconcile；
      // 第一步产物（media asset / operationId / pano_url）各自持久化，重试只补缺的那一步，不重付。
      if (!record.depthMediaAssetId) {
        // 签名 url 会过期：有 gs:// 就重新签；签不动/拉不动/传不上 → failed，不占上游（没有付费动作）
        let depthPanoUrl = record.prompt.depthPanoUrl;
        if (record.prompt.depthPanoGcsUri) {
          try {
            depthPanoUrl = await deps.signSource(record.prompt.depthPanoGcsUri);
          } catch (error) {
            return markFailed(record, "深度全景签名失败，未提交上游，可重试", error);
          }
        }
        let bytes: Uint8Array;
        try {
          bytes = await deps.fetchSource(depthPanoUrl);
        } catch (error) {
          return markFailed(record, "深度全景拉取失败，未提交上游，可重试", error);
        }
        try {
          const uploaded = await deps.uploadMedia({ bytes, contentType: "image/png", fileName: `depth-${record.taskId}.png`, kind: "image", extension: "png" });
          record.depthMediaAssetId = uploaded.mediaAssetId;
          record.startedAt = record.startedAt || isoNow();
          await writeRecord(record);
        } catch (error) {
          return markFailed(record, "深度全景上传到上游素材库失败，未提交上色，可重试", error);
        }
      }
      if (!record.depthOperationId) {
        // 元数据只在真要提交上色时校验：已经提交过（有 depthOperationId = 已付费）的记录不能因元数据回读问题被判 failed 后重付
        const metaCheck = validateDepthPanoUploadMeta(record.prompt.depthMeta);
        if (!metaCheck.ok) return markFailed(record, `深度元数据不合格，未提交上游：${metaCheck.reasonZh}`);
        record.status = "reconcile_manual";
        record.errorZh = "提交结果正在确认，为避免重复生成不会自动重试";
        record.startedAt = record.startedAt || isoNow();
        await writeRecord(record);
        try {
          const submitted = await deps.submitDepth({
            depth: { source: "media_asset", mediaAssetId: record.depthMediaAssetId! },
            textPrompt: record.prompt.textPrompt,
            zMin: metaCheck.meta.zMin,
            zMax: metaCheck.meta.zMax,
          });
          record.depthOperationId = submitted.operationId;
          record.status = "running";
          record.errorZh = undefined;
          record.lastTransientError = undefined;
          await writeRecord(record);
        } catch (error) {
          const kind = (error as { kind?: string } | null)?.kind;
          if (kind === "rejected") return markFailed(record, "深度全景上色任务未能创建（上游拒绝）", error);
          return markReconcile(record, "提交结果无法确认，为避免重复生成已停止自动重试", error);
        }
      }
      if (!record.depthPanoRgbUrl) {
        if (deps.now().getTime() - taskHeartbeatTime(record) > MAX_POLL_MS) {
          return markReconcile(record, "深度全景上色长时间没有终态，已转人工对账");
        }
        const depth = await deps.pollDepth(record.depthOperationId!);
        if (depth.state === "reconcile") return markReconcile(record, depth.error);
        if (depth.state === "failed") return markFailed(record, "深度全景上色失败", depth.error);
        if (depth.state === "running") {
          if (isTaskHeartbeatStatus(depth.status)) {
            record.lastHeartbeatAt = deps.now().toISOString();
          }
          record.status = "running";
          record.lastTransientError = `depth:${depth.status}`.slice(0, 280);
          await writeRecord(record);
          return record;
        }
        record.depthPanoRgbUrl = depth.panoUrl;
        if (depth.cost) record.depthCost = depth.cost;
        record.lastTransientError = undefined;
        await writeRecord(record);
      }
      // 第一阶段产物必须先持久归档，再进入第二次付费动作。
      if (!(await archiveDepthPano(record))) return record;
    }

    if (!record.operationId) {
      let imageUrl = record.sourceImageUrl;
      if (record.prompt.type === "image" && record.sourceImageGcsUri) {
        try {
          imageUrl = await deps.signSource(record.sourceImageGcsUri);
        } catch (error) {
          return markFailed(record, "场景图签名失败，未提交上游，可重试", error);
        }
      }
      // layout 第二步：优先用自家归档重新签名（不依赖上游过期链接）；没归档成才退回上游 pano_url
      let panoUrl = record.depthPanoRgbUrl;
      if (record.prompt.type === "layout" && record.depthPanoRgbGcsUri) {
        try {
          panoUrl = await deps.signSource(record.depthPanoRgbGcsUri);
        } catch (error) {
          return markFailed(record, "上色全景签名失败，未提交建世界，可重试（不重付上色）", error);
        }
      }
      record.status = "reconcile_manual";
      record.errorZh = "提交结果正在确认，为避免重复生成不会自动重试";
      record.startedAt = record.startedAt || isoNow();
      await writeRecord(record);
      try {
        const submitted = await deps.submit({
          displayName: record.displayName,
          model: record.model as MarbleGenerateInput["model"],
          prompt:
            record.prompt.type === "text"
              ? { type: "text", textPrompt: record.prompt.textPrompt }
              : record.prompt.type === "layout"
                ? { type: "image", imageUrl: panoUrl!, isPano: true, textPrompt: record.prompt.textPrompt }
                : { type: "image", imageUrl, isPano: record.prompt.isPano, ...(record.prompt.textPrompt ? { textPrompt: record.prompt.textPrompt } : {}) },
        });
        record.operationId = submitted.operationId;
        if (submitted.worldId) record.worldId = submitted.worldId;
        record.status = "running";
        record.errorZh = undefined;
        record.lastTransientError = undefined;
        await writeRecord(record);
      } catch (error) {
        const kind = (error as { kind?: string } | null)?.kind;
        if (kind === "rejected") return markFailed(record, "3D 世界任务未能创建（上游拒绝）", error);
        return markReconcile(record, "提交结果无法确认，为避免重复生成已停止自动重试", error);
      }
    }

    if (deps.now().getTime() - taskHeartbeatTime(record) > MAX_POLL_MS) {
      return markReconcile(record, "3D 世界任务长时间没有终态，已转人工对账");
    }

    const snapshot = await deps.poll(record.operationId!);
    if (snapshot.state === "reconcile") return markReconcile(record, snapshot.error);
    if (snapshot.state === "failed") return markFailed(record, "3D 世界生成失败", snapshot.error);
    if (snapshot.state === "running") {
      if (isTaskHeartbeatStatus(snapshot.status)) {
        record.lastHeartbeatAt = deps.now().toISOString();
      }
      record.status = "running";
      if (snapshot.worldId) record.worldId = snapshot.worldId;
      record.lastTransientError = snapshot.status.slice(0, 280);
      await writeRecord(record);
      return record;
    }

    record.worldId = snapshot.worldId;
    record.upstreamAssets = snapshot.assets;
    if (snapshot.cost) record.worldCost = snapshot.cost;
    const { done, assets } = await mirrorProducts(record, snapshot.assets);
    record.assets = assets;
    if (!assets.spz500kUrl) {
      // 主产物没镜像下来：保持 running 让下一轮重试（上游链接短期有效）
      record.status = "running";
      await writeRecord(record);
      return record;
    }
    record.status = "succeeded";
    record.errorZh = undefined;
    if (done) record.lastTransientError = undefined;
    record.finishedAt = isoNow();
    await writeRecord(record);
    return record;
  } finally {
    inflight.delete(taskId);
  }
}

export type ManhuaWorldCreateInput = {
  userId: number;
  sceneRef: string;
  sourceVersion: string;
  sourceImageUrl: string;
  sourceImageGcsUri?: string;
  displayName: string;
  model: ManhuaWorld3dModel;
  prompt: ManhuaWorldPromptRecord;
};

/**
 * 建单前的纯计算（不建单、不出站）：校验输入、按开关解析实际模型、算出幂等 taskId。
 * 扣费模块用它在建单前拿 taskId（扣费键），与 createManhuaWorldTask 同一算法。
 */
export function planManhuaWorldTask(input: ManhuaWorldCreateInput): {
  taskId: string;
  model: ManhuaWorld3dModel;
  provider: ManhuaWorldProvider;
  prompt: ManhuaWorldPromptRecord;
  sceneRef: string;
  sourceVersion: string;
  sourceImageUrl: string;
  displayName: string;
} {
  const sceneRef = String(input.sceneRef || "").trim();
  const sourceVersion = String(input.sourceVersion || "").trim();
  const sourceImageUrl = String(input.sourceImageUrl || "").trim();
  const displayName = String(input.displayName || "").trim().slice(0, 120) || sceneRef;
  if (!Number.isInteger(input.userId) || input.userId <= 0) throw new Error("invalid_user_id");
  if (!sceneRef || !sourceVersion || !/^https:\/\//i.test(sourceImageUrl)) throw new Error("invalid_manhua_world_task_input");
  if (input.prompt.type === "text" && !String(input.prompt.textPrompt || "").trim()) throw new Error("invalid_manhua_world_task_input");
  if (input.prompt.type === "layout" && (!String(input.prompt.textPrompt || "").trim() || !/^https:\/\//i.test(String(input.prompt.depthPanoUrl || "")))) {
    throw new Error("invalid_manhua_world_task_input");
  }
  // WL-D01：缺/坏深度元数据在建单前就拒，零上游调用
  const depthMeta = input.prompt.type === "layout" ? validateDepthPanoUploadMeta(input.prompt.depthMeta) : null;
  if (depthMeta && !depthMeta.ok) throw new Error(`invalid_manhua_world_depth_meta:${depthMeta.reasonZh}`);
  const model = resolveManhuaWorldTaskModel(input.model, deps.provider());
  const provider: ManhuaWorldProvider = isManhuaWorldAtlasModel(model) ? "atlas" : "marble";
  // 布局深度全景（Marble depth_to_rgb）Atlas 没有对应：本轮关闭
  if (provider === "atlas" && input.prompt.type === "layout") throw new Error("manhua_world_layout_unavailable");

  const prompt: ManhuaWorldPromptRecord =
    input.prompt.type === "text"
      ? { type: "text", textPrompt: String(input.prompt.textPrompt).trim().slice(0, 2_000) }
      : input.prompt.type === "layout"
        ? {
            type: "layout",
            depthPanoUrl: String(input.prompt.depthPanoUrl).trim().slice(0, 4_096),
            ...(input.prompt.depthPanoGcsUri && /^gs:\/\//i.test(input.prompt.depthPanoGcsUri) ? { depthPanoGcsUri: String(input.prompt.depthPanoGcsUri).trim().slice(0, 2_048) } : {}),
            depthMeta: (depthMeta as { ok: true; meta: DepthPanoUploadMeta }).meta,
            textPrompt: String(input.prompt.textPrompt).trim().slice(0, 2_000),
          }
        : normalizeImagePrompt(input.prompt);
  const digest = idempotencyDigest({ userId: input.userId, sceneRef, sourceVersion, model, prompt });
  return { taskId: `mw_${digest.slice(0, 24)}`, model, provider, prompt, sceneRef, sourceVersion, sourceImageUrl, displayName };
}

export async function createManhuaWorldTask(input: ManhuaWorldCreateInput): Promise<ManhuaWorldTaskView> {
  const plan = planManhuaWorldTask(input);
  const { taskId, model, provider, prompt, sceneRef, sourceVersion, sourceImageUrl, displayName } = plan;
  if (provider === "atlas" ? !deps.isAtlasConfigured() : !deps.isConfigured()) throw new Error("manhua_world_service_unavailable");
  const now = isoNow();
  const record: ManhuaWorldTaskRecord = {
    taskId,
    userId: input.userId,
    sceneRef,
    sourceVersion,
    sourceImageUrl,
    ...(input.sourceImageGcsUri && /^gs:\/\//i.test(input.sourceImageGcsUri) ? { sourceImageGcsUri: input.sourceImageGcsUri } : {}),
    displayName,
    model,
    prompt,
    status: "queued",
    ...(provider === "atlas" ? { provider, atlas: {}, evidencePrefix: manhuaWorldEvidencePrefix(input.userId, taskId) } : {}),
    createdAt: now,
    updatedAt: now,
  };
  const created = await createRecordExclusive(record);
  if (!created) {
    const existing = await readRecord(taskId);
    if (!existing) throw new Error("manhua_world_idempotency_record_missing");
    return toManhuaWorldTaskView(existing);
  }
  const advanced = (await advanceManhuaWorldTask(taskId)) || record;
  ensureManhuaWorldWorker();
  return toManhuaWorldTaskView(advanced);
}

/** 重试号只由上一次 taskId 派生；开关已切 atlas 时 Marble 旧任务按同档改投 Atlas（布局全景除外） */
function planManhuaWorldRetry(record: ManhuaWorldTaskRecord): { nextTaskId: string; model: ManhuaWorld3dModel; provider: ManhuaWorldProvider } {
  const nextTaskId = `mw_${createHash("sha256").update(JSON.stringify(["retry", record.taskId])).digest("hex").slice(0, 24)}`;
  let model = record.model;
  if (!isAtlasRecord(record) && deps.provider() === "atlas") {
    if (record.prompt.type === "layout") throw new Error("manhua_world_layout_unavailable");
    model = manhuaWorldModelForProvider(record.model, "atlas");
  }
  return { nextTaskId, model, provider: isManhuaWorldAtlasModel(model) ? "atlas" : "marble" };
}

/** 扣费模块用：重试会落在哪个 taskId / 档次（只读，不建单） */
export async function readManhuaWorldRetryBillingPlan(previousTaskId: string, userId: number): Promise<{
  nextTaskId: string;
  status: ManhuaWorldTaskStatus;
  model: ManhuaWorld3dModel;
  provider: ManhuaWorldProvider;
} | null> {
  const record = await readRecord(String(previousTaskId || "").trim());
  if (!record || record.userId !== userId) return null;
  const plan = planManhuaWorldRetry(record);
  return { ...plan, status: record.status };
}

/** 只读查回执（不推进、不启 worker） */
export async function readExistingManhuaWorldTask(taskId: string, userId: number): Promise<ManhuaWorldTaskView | null> {
  return getManhuaWorldTask(taskId, userId);
}

export async function retryManhuaWorldTask(taskId: string, userId: number): Promise<ManhuaWorldTaskView | null> {
  const record = await readRecord(taskId);
  if (!record || record.userId !== userId) return null;
  if (record.status === "reconcile_manual") throw new Error("manhua_world_retry_reconcile_forbidden");
  if (record.status !== "failed") throw new Error("manhua_world_retry_not_failed");
  const now = isoNow();
  // 1472 R1：重试号只由上一次 taskId 派生（与 manhua3dTask 同口径）——同一失败任务连点两次不会向 Marble 提交两单；
  // 重试再失败后，新失败任务号又能派生下一次。原先掺入时间戳，每次点击都是新任务 = 重复扣上游 credits。
  // layout 两步：第一步（上色）已有产物就只重做第二步，绝不重付第一步；已传好的 media asset 也留用
  const keepDepth = record.prompt.type === "layout" && Boolean(record.depthPanoRgbUrl);
  const plan = planManhuaWorldRetry(record);
  if (plan.provider === "atlas") {
    if (!deps.isAtlasConfigured()) throw new Error("manhua_world_service_unavailable");
    // Atlas：已完成的步骤（有 result）原样带走 = 不重付；失败 / 未完成那一步连同之后的步骤重做（新 Idempotency-Key = 新 taskId）
    const prevAtlas = isAtlasRecord(record) ? record.atlas || {} : {};
    const kept: ManhuaWorldAtlasState = { ...(prevAtlas.sourceAssetId ? { sourceAssetId: prevAtlas.sourceAssetId } : {}) };
    for (const step of MANHUA_WORLD_ATLAS_STEPS) {
      const st = prevAtlas[step] as ManhuaWorldAtlasStep<unknown> | undefined;
      if (!st?.result) break;
      (kept as Record<string, unknown>)[step] = st;
    }
    const retried: ManhuaWorldTaskRecord = {
      taskId: plan.nextTaskId,
      userId: record.userId,
      sceneRef: record.sceneRef,
      sourceVersion: record.sourceVersion,
      sourceImageUrl: record.sourceImageUrl,
      ...(record.sourceImageGcsUri ? { sourceImageGcsUri: record.sourceImageGcsUri } : {}),
      displayName: record.displayName,
      model: plan.model,
      prompt: record.prompt,
      status: "queued",
      provider: "atlas",
      atlas: kept,
      evidencePrefix: manhuaWorldEvidencePrefix(record.userId, plan.nextTaskId),
      createdAt: now,
      updatedAt: now,
    };
    const created = await createRecordExclusive(retried);
    if (!created) {
      const existing = await readRecord(retried.taskId);
      if (!existing) throw new Error("manhua_world_idempotency_record_missing");
      return toManhuaWorldTaskView(existing);
    }
    const advanced = (await advanceManhuaWorldTask(retried.taskId)) || retried;
    ensureManhuaWorldWorker();
    return toManhuaWorldTaskView(advanced);
  }
  const retried: ManhuaWorldTaskRecord = {
    ...record,
    taskId: plan.nextTaskId,
    status: "queued",
    operationId: undefined,
    depthMediaAssetId: record.depthMediaAssetId,
    depthOperationId: keepDepth ? record.depthOperationId : undefined,
    depthPanoRgbUrl: keepDepth ? record.depthPanoRgbUrl : undefined,
    depthPanoRgbBridgeUrl: keepDepth ? record.depthPanoRgbBridgeUrl : undefined,
    depthPanoRgbGcsUri: keepDepth ? record.depthPanoRgbGcsUri : undefined,
    depthCost: keepDepth ? record.depthCost : undefined,
    worldCost: undefined,
    worldId: undefined,
    upstreamAssets: undefined,
    assets: undefined,
    errorZh: undefined,
    lastTransientError: undefined,
    finishedAt: undefined,
    startedAt: undefined,
    createdAt: now,
    updatedAt: now,
  };
  const created = await createRecordExclusive(retried);
  if (!created) {
    const existing = await readRecord(retried.taskId);
    if (!existing) throw new Error("manhua_world_idempotency_record_missing");
    return toManhuaWorldTaskView(existing);
  }
  const advanced = (await advanceManhuaWorldTask(retried.taskId)) || retried;
  ensureManhuaWorldWorker();
  return toManhuaWorldTaskView(advanced);
}

export async function getManhuaWorldTask(taskId: string, userId: number): Promise<ManhuaWorldTaskView | null> {
  const record = await readRecord(taskId);
  if (!record || record.userId !== userId || record.deletedAt) return null;
  return toManhuaWorldTaskView(record);
}

export async function listManhuaWorldTasks(userId: number, limit = 50): Promise<ManhuaWorldTaskView[]> {
  const all = await listRecords();
  return all
    .filter((r) => r.userId === userId && !r.deletedAt)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, Math.max(1, Math.min(limit, 200)))
    .map(toManhuaWorldTaskView);
}

/** 删除：上游世界删掉（省 Marble 存储），本地记录标记删除；Fly/GCS 产物保留（归档不删） */
export async function deleteManhuaWorldTask(taskId: string, userId: number): Promise<boolean> {
  const record = await readRecord(taskId);
  if (!record || record.userId !== userId) return false;
  if (record.status === "queued" || record.status === "running") throw new Error("manhua_world_delete_busy");
  if (record.worldId) {
    const ok = await deps.deleteWorld(record.worldId).catch(() => false);
    if (!ok) record.lastTransientError = "upstream_delete_failed";
  }
  record.deletedAt = isoNow();
  await writeRecord(record);
  return true;
}

/**
 * worker 该不该推进这条记录：排队/运行中，或已成功但主产物归档还没补上（1472 R3：原先 worker 只看 queued/running，
 * 「归档失败下轮补」实际永远不会发生）。补归档只读 Fly 副本再上传，不碰上游。
 */
export const ARCHIVE_RETRY_MS = 5 * 60_000;
export function shouldManhuaWorldWorkerTouch(
  r: Pick<ManhuaWorldTaskRecord, "status" | "upstreamAssets" | "assets" | "deletedAt" | "updatedAt"> & Partial<Pick<ManhuaWorldTaskRecord, "depthPanoRgbUrl" | "depthPanoRgbGcsUri" | "atlas" | "refundSettledAt">>,
  nowMs: number = deps.now().getTime(),
): boolean {
  if (r.deletedAt) return false;
  if (r.status === "queued" || r.status === "running") return true;
  const atlasNeedsFix =
    Boolean(r.atlas?.splats?.result) &&
    (!r.assets?.spz500kGcsUri || !r.assets?.colliderGlbGcsUri);
  const needsWorldArchive = Boolean(r.upstreamAssets && r.assets && !r.assets.spz500kGcsUri) || atlasNeedsFix;
  const needsRefund = r.status === "failed" && Boolean(r.atlas) && !r.refundSettledAt;
  if (needsRefund) {
    const last = Date.parse(r.updatedAt || "");
    return !Number.isFinite(last) || nowMs - last >= ARCHIVE_RETRY_MS;
  }
  const needsDepthArchive = Boolean(r.depthPanoRgbUrl && !r.depthPanoRgbGcsUri);
  if (r.status !== "succeeded" || (!needsWorldArchive && !needsDepthArchive)) return false;
  // 补归档每次失败都会 writeRecord 刷新 updatedAt：按 5 分钟退避，GCS 长期不可用时不至于每 15s 打一次
  const last = Date.parse(r.updatedAt || "");
  return !Number.isFinite(last) || nowMs - last >= ARCHIVE_RETRY_MS;
}

export function ensureManhuaWorldWorker(): void {
  if (workerTimer || process.env.NODE_ENV === "test") return;
  workerTimer = setInterval(() => {
    void listRecords()
      .then(async (records) => {
        for (const r of records) {
          if (!shouldManhuaWorldWorkerTouch(r)) continue;
          await advanceManhuaWorldTask(r.taskId).catch((error) => console.warn("[manhuaWorldTask] worker tick failed", r.taskId, error));
        }
      })
      .catch((error) => console.warn("[manhuaWorldTask] worker scan failed", error));
  }, POLL_INTERVAL_MS);
  workerTimer.unref?.();
}

export async function resumeManhuaWorldTasksOnStartup(): Promise<void> {
  ensureManhuaWorldWorker();
  const records = await listRecords();
  for (const r of records) {
    if (!shouldManhuaWorldWorkerTouch(r)) continue;
    await advanceManhuaWorldTask(r.taskId).catch((error) => console.warn("[manhuaWorldTask] startup resume failed", r.taskId, error));
  }
}

/** 仅供 Vitest 注入虚构依赖 */
export function setManhuaWorldTaskDependenciesForTests(overrides: Partial<Deps>): void {
  if (process.env.NODE_ENV !== "test") throw new Error("test_dependencies_only");
  deps = { ...productionDeps, ...overrides };
}
export function resetManhuaWorldTaskDependenciesForTests(): void {
  if (process.env.NODE_ENV !== "test") throw new Error("test_dependencies_only");
  deps = productionDeps;
  inflight.clear();
}
