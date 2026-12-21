/**
 * 场景 3DGS 世界（PR-8）：场景参考图派生的可选 3D 世界（World Labs Marble → 2026-12-21 起改接 Atlas）。
 * 产物工作副本在 Fly 卷（中国可达，稳定地址），归档 gs://；两者都记，长期身份以 gs:// 为准。
 */
export const MANHUA_WORLD_3D_STATUSES = ["queued", "running", "succeeded", "failed", "reconcile_manual"] as const;
export type ManhuaWorld3dStatus = (typeof MANHUA_WORLD_3D_STATUSES)[number];

/**
 * 模型档：Marble 四档只供读旧记录（Marble 与 Marble API 于 2027-01-08 停服）；新任务走 Atlas 正式 / 草稿两档。
 * 服务端开关 MANHUA_WORLD_PROVIDER（marble|atlas，缺省 = 有 Atlas 钥匙才切 atlas）决定 Marble 档请求是否改投 Atlas。
 */
export const MANHUA_WORLD_MARBLE_MODELS = ["marble-1.1-plus", "marble-1.1", "marble-1.0", "marble-1.0-draft"] as const;
export const MANHUA_WORLD_ATLAS_MODELS = ["atlas-refined", "atlas-draft"] as const;
export type ManhuaWorldMarbleModel = (typeof MANHUA_WORLD_MARBLE_MODELS)[number];
export type ManhuaWorldAtlasModel = (typeof MANHUA_WORLD_ATLAS_MODELS)[number];
export type ManhuaWorld3dModel = ManhuaWorldMarbleModel | ManhuaWorldAtlasModel;
/** z.enum 用的元组（读旧记录 + 新提交都认） */
export const MANHUA_WORLD_3D_MODEL_ENUM = [...MANHUA_WORLD_MARBLE_MODELS, ...MANHUA_WORLD_ATLAS_MODELS] as const;
export const MANHUA_WORLD_3D_MODELS: readonly ManhuaWorld3dModel[] = MANHUA_WORLD_3D_MODEL_ENUM;
export type ManhuaWorldProvider = "marble" | "atlas";

export function isManhuaWorldAtlasModel(model: string): model is ManhuaWorldAtlasModel {
  return (MANHUA_WORLD_ATLAS_MODELS as readonly string[]).includes(model);
}
export function manhuaWorldModelProvider(model: ManhuaWorld3dModel): ManhuaWorldProvider {
  return isManhuaWorldAtlasModel(model) ? "atlas" : "marble";
}
/** 档次：草稿 / 正式（与 shared/manhuaWorldAtlasPricing 的 ManhuaWorldTier 同值） */
export function manhuaWorldModelTier(model: ManhuaWorld3dModel): "standard" | "draft" {
  return model === "atlas-draft" || model === "marble-1.0-draft" ? "draft" : "standard";
}
/** 跨供应商同档映射：Marble 草稿 ↔ Atlas 草稿，其余 ↔ 正式 */
export function manhuaWorldModelForProvider(model: ManhuaWorld3dModel, provider: ManhuaWorldProvider): ManhuaWorld3dModel {
  if (manhuaWorldModelProvider(model) === provider) return model;
  const draft = manhuaWorldModelTier(model) === "draft";
  if (provider === "atlas") return draft ? "atlas-draft" : "atlas-refined";
  return draft ? "marble-1.0-draft" : "marble-1.1";
}

export const MANHUA_WORLD_3D_MODEL_LABEL_ZH: Record<ManhuaWorld3dModel, string> = {
  "marble-1.1-plus": "1.1 大场景（≈$1.2–2.4）",
  "marble-1.1": "1.1 正式（≈$1.2）",
  "marble-1.0": "1.0（≈$1.2）",
  "marble-1.0-draft": "草稿（≈$0.12，试提示词）",
  "atlas-refined": "正式（约 20–30 分钟）",
  "atlas-draft": "草稿（约 1–3 分钟，先试构图）",
};

/**
 * 上游单价（上游自家积分单位，不是站内积分）：
 * - Marble 0916 文档价 $1 = 1250 credits；draft 150、1.1 1500、plus 1500–3000（depth_to_rgb 以 Operation.cost 回执为准）。
 * - Atlas $1 = 1000 credits；正式重建 5000、草稿 500（官方 posedImages2Splats 页）；另加转网格（第三方记约 500）、
 *   估相机（约 2/张）与生成新视角（未公开）→ 整包粗估：正式 6000–6600、草稿 1500–2000，付费试打后按帐单校正。
 */
export const MANHUA_WORLD_3D_MODEL_CREDITS: Record<ManhuaWorld3dModel, { min: number; max: number }> = {
  "marble-1.1-plus": { min: 1500, max: 3000 },
  "marble-1.1": { min: 1500, max: 1500 },
  "marble-1.0": { min: 1500, max: 1500 },
  "marble-1.0-draft": { min: 150, max: 150 },
  "atlas-refined": { min: 6000, max: 6600 },
  "atlas-draft": { min: 1500, max: 2000 },
};

export type ManhuaStageCameraKind = "establish" | "ots" | "single";

/**
 * 导出视角图的来源绑定（WL 交付门槛）：哪个世界（任务号/world_id/场景图版本）、哪一镜（集/段）、哪个机位、哪些人物、何时。
 * 采用到关键帧/提交时同源带走，不靠中文标签猜。
 */
export type ManhuaStageFrameBinding = {
  worldTaskId: string;
  worldId?: string;
  worldSourceVersion: string;
  cameraKind: ManhuaStageCameraKind;
  viewLabelZh: string;
  /** 本帧里确实加载成功的本段 actor.id；资产卡身份另存 actors[].assetRef（缺人不许导出） */
  actorIds: string[];
  episode?: number;
  segmentIndex?: number;
  exportedAt: number;
  /** 新导出保存实例与完整机位/演员快照；旧候选图允许缺失，不能据此宣称正式镜头已绑定。 */
  revision?: string;
  camera?: { kind: ManhuaStageCameraKind; position: [number, number, number]; target: [number, number, number]; lens: number; labelZh: string };
  actors?: Array<{ id: string; assetRef?: string; labelZh: string; glbUrl: string; stagePoint: readonly [number, number]; heightM?: number; yawDeg?: number }>;
  timeSec?: number;
};

const STAGE_CAMERA_KINDS: readonly ManhuaStageCameraKind[] = ["establish", "ots", "single"];

export function normalizeManhuaStageFrameBinding(raw: unknown): ManhuaStageFrameBinding | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const o = raw as Partial<ManhuaStageFrameBinding>;
  const worldTaskId = String(o.worldTaskId || "").trim().slice(0, 100);
  const worldSourceVersion = String(o.worldSourceVersion || "").trim().slice(0, 4_096);
  const cameraKind = String(o.cameraKind || "") as ManhuaStageCameraKind;
  if (!worldTaskId || !worldSourceVersion || !STAGE_CAMERA_KINDS.includes(cameraKind)) return undefined;
  const worldId = String(o.worldId || "").trim().slice(0, 160) || undefined;
  const actorIds = Array.isArray(o.actorIds) ? o.actorIds.map((x) => String(x || "").trim()).filter(Boolean).slice(0, 32) : [];
  const episode = Number(o.episode);
  const segmentIndex = Number(o.segmentIndex);
  const exportedAt = Number(o.exportedAt);
  return {
    worldTaskId,
    ...(worldId ? { worldId } : {}),
    worldSourceVersion,
    cameraKind,
    viewLabelZh: String(o.viewLabelZh || "").trim().slice(0, 40),
    actorIds,
    ...(Number.isInteger(episode) && episode > 0 ? { episode } : {}),
    ...(Number.isInteger(segmentIndex) && segmentIndex > 0 ? { segmentIndex } : {}),
    exportedAt: Number.isFinite(exportedAt) ? exportedAt : 0,
    ...(typeof o.revision === "string" && o.revision ? { revision: o.revision.slice(0, 100) } : {}),
    ...(o.camera && STAGE_CAMERA_KINDS.includes(o.camera.kind) && Array.isArray(o.camera.position) && o.camera.position.length === 3 && o.camera.position.every(Number.isFinite) && Array.isArray(o.camera.target) && o.camera.target.length === 3 && o.camera.target.every(Number.isFinite) && Number.isFinite(o.camera.lens) ? { camera: { kind: o.camera.kind, position: [...o.camera.position] as [number, number, number], target: [...o.camera.target] as [number, number, number], lens: o.camera.lens, labelZh: String(o.camera.labelZh || "").slice(0, 80) } } : {}),
    ...(Array.isArray(o.actors) && o.actors.every(a => a && typeof a.id === "string" && Array.isArray(a.stagePoint) && a.stagePoint.length === 2 && a.stagePoint.every(Number.isFinite)) ? { actors: o.actors.map(a => ({ id: a.id, ...(a.assetRef ? { assetRef: a.assetRef } : {}), labelZh: String(a.labelZh || ""), glbUrl: String(a.glbUrl || ""), stagePoint: [...a.stagePoint] as [number, number], ...(Number.isFinite(a.heightM) ? { heightM: a.heightM } : {}), ...(Number.isFinite(a.yawDeg) ? { yawDeg: a.yawDeg } : {}) })) } : {}),
    ...(Number.isFinite(o.timeSec) && Number(o.timeSec) >= 0 ? { timeSec: Number(o.timeSec) } : {}),
  };
}

export const MANHUA_WORLD_SPLAT_COORDINATE_SYSTEMS = ["rub", "opencv"] as const;
export type ManhuaWorldSplatCoordinateSystem = (typeof MANHUA_WORLD_SPLAT_COORDINATE_SYSTEMS)[number];

export type ManhuaWorld3dAssets = {
  /** Fly 桥稳定地址（不过期）；键名即文件名 */
  spz500kUrl?: string;
  spzFullUrl?: string;
  colliderGlbUrl?: string;
  /** Atlas splats2Mesh 的直立碰撞盒（每盒一个节点）；Marble 没有 */
  colliderBoxesGlbUrl?: string;
  panoUrl?: string;
  thumbnailUrl?: string;
  /** 归档 gs://（长期身份） */
  spz500kGcsUri?: string;
  spzFullGcsUri?: string;
  colliderGlbGcsUri?: string;
  colliderBoxesGlbGcsUri?: string;
  panoGcsUri?: string;
  /**
   * SPZ 原始坐标系：Atlas 世界写 "rub"（x 右、y 上、z 后）；Marble 世界不写（缺省按 "opencv"：x 右、y 下、z 前）。
   * 只拿到 SPZ 网址的下游（代码动画空间制作、数字人方案试看）按它决定翻转。
   */
  splatCoordinateSystem?: ManhuaWorldSplatCoordinateSystem;
  /** Marble：上游语义元数据；Atlas：从转出的网格推算后写回同名字段（atlasWorldScale） */
  metricScaleFactor?: number;
  groundPlaneOffset?: number;
  caption?: string;
  worldMarbleUrl?: string;
};

export type ManhuaWorld3dRef = {
  status: ManhuaWorld3dStatus;
  taskId: string;
  /** 派生自哪一版场景图（gs:// 优先，否则 https） */
  sourceVersion: string;
  model: ManhuaWorld3dModel;
  worldId?: string;
  assets?: ManhuaWorld3dAssets;
  errorZh?: string;
  updatedAt: number;
};

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function pickHttps(v: unknown): string | undefined {
  const s = String(v || "").trim();
  return isHttpsUrl(s) ? s : undefined;
}
function pickGs(v: unknown): string | undefined {
  const s = String(v || "").trim();
  return /^gs:\/\//i.test(s) ? s : undefined;
}
function pickNum(v: unknown): number | undefined {
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

export function normalizeManhuaWorld3dAssets(raw: unknown): ManhuaWorld3dAssets | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const o = raw as Record<string, unknown>;
  const out: ManhuaWorld3dAssets = {};
  const put = <K extends keyof ManhuaWorld3dAssets>(k: K, v: ManhuaWorld3dAssets[K] | undefined) => {
    if (v !== undefined) out[k] = v;
  };
  put("spz500kUrl", pickHttps(o.spz500kUrl));
  put("spzFullUrl", pickHttps(o.spzFullUrl));
  put("colliderGlbUrl", pickHttps(o.colliderGlbUrl));
  put("colliderBoxesGlbUrl", pickHttps(o.colliderBoxesGlbUrl));
  put("panoUrl", pickHttps(o.panoUrl));
  put("thumbnailUrl", pickHttps(o.thumbnailUrl));
  put("spz500kGcsUri", pickGs(o.spz500kGcsUri));
  put("spzFullGcsUri", pickGs(o.spzFullGcsUri));
  put("colliderGlbGcsUri", pickGs(o.colliderGlbGcsUri));
  put("colliderBoxesGlbGcsUri", pickGs(o.colliderBoxesGlbGcsUri));
  put("panoGcsUri", pickGs(o.panoGcsUri));
  if ((MANHUA_WORLD_SPLAT_COORDINATE_SYSTEMS as readonly string[]).includes(String(o.splatCoordinateSystem))) {
    out.splatCoordinateSystem = String(o.splatCoordinateSystem) as ManhuaWorldSplatCoordinateSystem;
  }
  put("metricScaleFactor", pickNum(o.metricScaleFactor));
  put("groundPlaneOffset", pickNum(o.groundPlaneOffset));
  const caption = String(o.caption || "").trim().slice(0, 600);
  if (caption) out.caption = caption;
  put("worldMarbleUrl", pickHttps(o.worldMarbleUrl));
  return Object.keys(out).length ? out : undefined;
}

export function normalizeManhuaWorld3dRef(raw: unknown): ManhuaWorld3dRef | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const o = raw as Partial<ManhuaWorld3dRef>;
  const status = String(o.status || "") as ManhuaWorld3dStatus;
  const taskId = String(o.taskId || "").trim().slice(0, 100);
  const sourceVersion = String(o.sourceVersion || "").trim().slice(0, 4_096);
  const model = String(o.model || "") as ManhuaWorld3dModel;
  if (!MANHUA_WORLD_3D_STATUSES.includes(status) || !taskId || !sourceVersion || !MANHUA_WORLD_3D_MODELS.includes(model)) return undefined;
  const worldId = String(o.worldId || "").trim().slice(0, 160) || undefined;
  const errorZh = String(o.errorZh || "").trim().slice(0, 300) || undefined;
  const updatedAt = Number(o.updatedAt);
  return {
    status,
    taskId,
    sourceVersion,
    model,
    ...(worldId ? { worldId } : {}),
    ...(normalizeManhuaWorld3dAssets(o.assets) ? { assets: normalizeManhuaWorld3dAssets(o.assets) } : {}),
    ...(errorZh ? { errorZh } : {}),
    updatedAt: Number.isFinite(updatedAt) ? updatedAt : 0,
  };
}

export type ManhuaWorld3dCandidate = {
  role?: string;
  reviewStatus?: string;
  url?: string;
  gcsUri?: string;
  world3d?: ManhuaWorld3dRef;
};

export type ManhuaWorld3dEligibility = {
  eligible: boolean;
  reasonZh?: string;
  sourceVersion: string;
  /** 仅当世界确由当前这张场景图派生时才展示，换图后不再显示旧世界 */
  currentWorld3d?: ManhuaWorld3dRef;
};

/** 只有已确认的场景参考图能生成世界；与人物 3D 同口径（换图即换版本） */
export function evaluateManhuaWorld3dEligibility(input: ManhuaWorld3dCandidate): ManhuaWorld3dEligibility {
  const sourceImageUrl = String(input.url || "").trim();
  const sourceVersion = String(input.gcsUri || "").trim() || sourceImageUrl;
  if (input.role !== "scene") return { eligible: false, reasonZh: "只支持场景参考图", sourceVersion };
  if (input.reviewStatus !== "accepted" && input.reviewStatus !== "converted") {
    return { eligible: false, reasonZh: "请先确认这张场景参考图", sourceVersion };
  }
  if (!isHttpsUrl(sourceImageUrl)) return { eligible: false, reasonZh: "场景参考图地址不可用", sourceVersion };
  const currentWorld3d = input.world3d?.sourceVersion === sourceVersion ? input.world3d : undefined;
  return { eligible: true, sourceVersion, currentWorld3d };
}

/** 服务端任务视图 → 客户端引用（不带会过期的字段以外都收） */
export function toManhuaWorld3dRef(task: {
  taskId: string;
  sceneRef: string;
  sourceVersion: string;
  model: ManhuaWorld3dModel;
  status: ManhuaWorld3dStatus;
  worldId?: string;
  assets?: ManhuaWorld3dAssets;
  errorZh?: string;
  updatedAt: string;
}): ManhuaWorld3dRef {
  const updated = Date.parse(task.updatedAt);
  return {
    status: task.status,
    taskId: task.taskId,
    sourceVersion: task.sourceVersion,
    model: task.model,
    ...(task.worldId ? { worldId: task.worldId } : {}),
    ...(task.assets ? { assets: task.assets } : {}),
    ...(task.errorZh ? { errorZh: task.errorZh } : {}),
    updatedAt: Number.isFinite(updated) ? updated : Date.now(),
  };
}
