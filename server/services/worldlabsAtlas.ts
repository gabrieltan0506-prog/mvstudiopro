/**
 * World Labs Atlas HTTP 客户端（2026-12-21 接入；Marble 与 Marble API 于 2027-01-08 停服，世界段改走 Atlas）。
 *
 * 合同按 docs.atlas.worldlabs.ai（2026-12-21 读取）：
 *   POST /api/v2/assets {asset:{displayName,url}}            → 资产（同步 READY；URL 只抓一次，须无鉴权可取，GCS v4 签名链可）
 *   POST /api/v2/tasks:<task>  (Idempotency-Key ≤128)        → 201 Operation {id,name,ownerId,metadata,done,error,response,createdAtSecs,expiresAtSecs}
 *   GET  /api/v2/operations/{id}                             → Operation；done 是唯一终态信号，done=true 先看 error 再读 response
 *   POST /api/v2/assets/{id}:createReadUrl                   → {readUrl, expiresAt}（15 分钟）；任务输出里的 url 只有 24 小时
 * 本站四步链：images2PosedRGBD → atlasGenerate → posedImages2Splats → splats2Mesh（详见 manhuaWorldTask）。
 *
 * 鉴权 header：WLT-Api-Key（与 Marble 同名，但必须是 Atlas 的另一把钥匙）。
 * 钥匙只在 Fly secrets：WORLDLABS_ATLAS_API_KEY（可选 WORLDLABS_ATLAS_API_BASE）；本文件不打印、不回传、不写进证据。
 *
 * 未经官方逐字证实、需在付费试打时核对的字段形状（已集中在本文件，改一处即可）：
 *   - 相机 extrinsics.position / quaternion 是数组还是对象、四元数顺序（我们原样回传上游给的形状，只在构造新机位时按 [x,y,z,w] / {x,y,z,w} 处理）；
 *   - atlasGenerate 生成格的深度是 depthAsset（线性 EXR）还是 logDepthAsset+zMin/zMax（两种都接，原样转给重建）；
 *   - Operation.error 的结构（官方只说「failure details」：按 code/message/details 宽松读取）。
 */
import { SubmitRejectedError, SubmitUnknownError } from "./submitOutcomeErrors.js";

export const ATLAS_TASKS = ["images2PosedRGBD", "atlasGenerate", "posedImages2Splats", "splats2Mesh"] as const;
export type AtlasTaskName = (typeof ATLAS_TASKS)[number];

export type AtlasAssetRef = { assetId: string; url?: string };

/* ─────────────── 证据钩子：请求在发出前落、原始回包在解析前落（解析件由调用方另存） ─────────────── */

export type AtlasRequestEvidence = { method: string; path: string; idempotencyKey?: string; body?: unknown };
export type AtlasRawEvidence = { method: string; path: string; status?: number; bodyText?: string; networkError?: string };
export type AtlasCallEvidence = {
  request?: (r: AtlasRequestEvidence) => Promise<void>;
  raw?: (r: AtlasRawEvidence) => Promise<void>;
};

async function safeEvidence(fn: (() => Promise<void>) | undefined): Promise<void> {
  if (!fn) return;
  try {
    await fn();
  } catch (error) {
    // 证据写入失败只记日志、不阻断付费任务（与 MV 镜头证据同口径）
    console.warn("[worldlabsAtlas] evidence write failed", error instanceof Error ? error.message : String(error));
  }
}

/* ─────────────── 配置 ─────────────── */

function apiBase(): string {
  return String(process.env.WORLDLABS_ATLAS_API_BASE || "https://api.atlas.worldlabs.ai").replace(/\/+$/, "");
}
function apiKey(): string {
  return String(process.env.WORLDLABS_ATLAS_API_KEY || "").trim();
}
export function isWorldlabsAtlasConfigured(): boolean {
  return Boolean(apiKey());
}
function headers(extra: Record<string, string> = {}): Record<string, string> {
  return { "WLT-Api-Key": apiKey(), "Content-Type": "application/json", ...extra };
}

/** Idempotency-Key：官方上限 128 字；只留安全字符 */
export function sanitizeAtlasIdempotencyKey(key: string): string {
  return String(key || "").replace(/[^A-Za-z0-9_.:-]+/g, "-").slice(0, 128);
}

/* ─────────────── Operation 解析 ─────────────── */

type AtlasOperationJson = {
  id?: string;
  name?: string;
  done?: boolean;
  error?: unknown;
  response?: unknown;
  metadata?: { task?: string; progress?: unknown; status?: unknown; state?: unknown } | null;
};

/** error 可能是 null / 对象 / 字符串；只有非空才算失败 */
export function atlasOperationErrorText(error: unknown): string {
  if (error == null) return "";
  if (typeof error === "string") return error.trim().slice(0, 400);
  if (typeof error !== "object") return String(error).slice(0, 400);
  const e = error as { code?: unknown; message?: unknown; status?: unknown };
  const code = e.code == null || e.code === "" ? "" : String(e.code);
  const message = String(e.message || e.status || "").trim();
  if (!code && !message) return Object.keys(error).length ? JSON.stringify(error).slice(0, 400) : "";
  return `${code ? `[${code}] ` : ""}${message || "unknown_error"}`.slice(0, 400);
}

export function pickAtlasOperationId(json: unknown): string {
  const j = (json || {}) as AtlasOperationJson;
  const id = String(j.id || "").trim();
  if (id) return id;
  // 只有 name（accounts/.../operations/<id>）时取最后一段
  const name = String(j.name || "").trim();
  return name ? name.split("/").filter(Boolean).pop() || "" : "";
}

export type AtlasOperationSnapshot =
  | { state: "completed"; response: unknown }
  | { state: "failed"; error: string }
  | { state: "running"; status: string }
  | { state: "reconcile"; error: string };

export function interpretAtlasOperation(json: unknown): AtlasOperationSnapshot {
  const j = (json || {}) as AtlasOperationJson;
  if (j.done !== true) {
    const meta = j.metadata || {};
    const raw = (meta as { status?: unknown; state?: unknown }).status ?? (meta as { state?: unknown }).state;
    const status = typeof raw === "string" && raw.trim() ? raw.trim() : "running";
    return { state: "running", status: status.slice(0, 80) };
  }
  const error = atlasOperationErrorText(j.error);
  if (error) return { state: "failed", error };
  if (j.response == null) return { state: "reconcile", error: "上游任务已结束但没有结果" };
  return { state: "completed", response: j.response };
}

/* ─────────────── HTTP ─────────────── */

async function postJson(
  path: string,
  body: unknown,
  opts: { idempotencyKey?: string; evidence?: AtlasCallEvidence; timeoutMs: number; label: string },
): Promise<unknown> {
  const idem = opts.idempotencyKey ? sanitizeAtlasIdempotencyKey(opts.idempotencyKey) : undefined;
  await safeEvidence(opts.evidence?.request && (() => opts.evidence!.request!({ method: "POST", path, ...(idem ? { idempotencyKey: idem } : {}), body })));
  let response: Response;
  try {
    response = await fetch(`${apiBase()}${path}`, {
      method: "POST",
      headers: headers(idem ? { "Idempotency-Key": idem } : {}),
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(opts.timeoutMs),
    });
  } catch (error) {
    const networkError = error instanceof Error ? error.name : "unknown";
    await safeEvidence(opts.evidence?.raw && (() => opts.evidence!.raw!({ method: "POST", path, networkError })));
    // 网络断：任务可能已建成，不能当作没建（同 Idempotency-Key 同请求体重发是官方推荐的恢复方式）
    throw new SubmitUnknownError(`atlas_${opts.label}_network:${networkError}`);
  }
  const text = await response.text().catch(() => "");
  await safeEvidence(opts.evidence?.raw && (() => opts.evidence!.raw!({ method: "POST", path, status: response.status, bodyText: text })));
  if (response.status === 409) {
    // 同 key 不同请求体：说明本地持久化的请求体与首发不一致，绝不能换 key 重发（会重复付费）
    throw new SubmitUnknownError(`atlas_${opts.label}_idempotency_conflict:${text.slice(0, 200)}`);
  }
  if (response.status >= 400 && response.status < 500) {
    throw new SubmitRejectedError(`atlas_${opts.label}_rejected_${response.status}:${text.slice(0, 200)}`);
  }
  if (!response.ok) throw new SubmitUnknownError(`atlas_${opts.label}_http_${response.status}`);
  try {
    return JSON.parse(text);
  } catch {
    throw new SubmitUnknownError(`atlas_${opts.label}_bad_json`);
  }
}

/** URL → Atlas 资产（同步 READY）。不扣上游积分；失败可安全重来（多建一个资产无害）。 */
export async function createAtlasAssetFromUrl(
  input: { displayName: string; url: string },
  opts: { evidence?: AtlasCallEvidence } = {},
): Promise<{ assetId: string }> {
  if (!isWorldlabsAtlasConfigured()) throw new SubmitRejectedError("atlas_not_configured");
  const json = (await postJson(
    "/api/v2/assets",
    { asset: { displayName: String(input.displayName || "scene").slice(0, 120), url: input.url } },
    { evidence: opts.evidence, timeoutMs: 120_000, label: "asset" },
  )) as { id?: unknown; assetId?: unknown; asset?: { id?: unknown; assetId?: unknown } };
  const assetId = String(json?.id || json?.assetId || json?.asset?.id || json?.asset?.assetId || "").trim();
  if (!assetId) throw new SubmitUnknownError("atlas_asset_missing_id");
  return { assetId };
}

/** 建任务（四步通用）。4xx → rejected（没建成）；网络断 / 5xx / 409 / 缺 id → unknown。 */
export async function submitAtlasTask(
  task: AtlasTaskName,
  body: Record<string, unknown>,
  opts: { idempotencyKey: string; evidence?: AtlasCallEvidence },
): Promise<{ operationId: string; immediate?: AtlasOperationSnapshot }> {
  if (!isWorldlabsAtlasConfigured()) throw new SubmitRejectedError("atlas_not_configured");
  if (!ATLAS_TASKS.includes(task)) throw new SubmitRejectedError(`atlas_unknown_task:${task}`);
  const json = await postJson(`/api/v2/tasks:${task}`, body, { idempotencyKey: opts.idempotencyKey, evidence: opts.evidence, timeoutMs: 60_000, label: task });
  const operationId = pickAtlasOperationId(json);
  if (!operationId) throw new SubmitUnknownError(`atlas_${task}_missing_operation_id`);
  const snapshot = interpretAtlasOperation(json);
  return { operationId, ...(snapshot.state !== "running" ? { immediate: snapshot } : {}) };
}

export async function pollAtlasOperationOnce(operationId: string, opts: { evidence?: AtlasCallEvidence } = {}): Promise<AtlasOperationSnapshot> {
  if (!isWorldlabsAtlasConfigured()) return { state: "reconcile", error: "3D 世界查询通道未配置" };
  const path = `/api/v2/operations/${encodeURIComponent(operationId)}`;
  await safeEvidence(opts.evidence?.request && (() => opts.evidence!.request!({ method: "GET", path })));
  let response: Response;
  try {
    response = await fetch(`${apiBase()}${path}`, { headers: headers(), signal: AbortSignal.timeout(30_000) });
  } catch (error) {
    const networkError = error instanceof Error ? error.name : "unknown";
    await safeEvidence(opts.evidence?.raw && (() => opts.evidence!.raw!({ method: "GET", path, networkError })));
    return { state: "running", status: `transient_fetch_error:${networkError}` };
  }
  const text = await response.text().catch(() => "");
  await safeEvidence(opts.evidence?.raw && (() => opts.evidence!.raw!({ method: "GET", path, status: response.status, bodyText: text })));
  if (response.status === 429 || response.status >= 500) return { state: "running", status: `transient_http_${response.status}` };
  if ([400, 401, 403, 404, 422].includes(response.status)) return { state: "reconcile", error: `3D 世界任务状态无法确认（HTTP ${response.status}）` };
  if (!response.ok) return { state: "running", status: `transient_http_${response.status}` };
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { state: "running", status: "transient_bad_json" };
  }
  return interpretAtlasOperation(json);
}

/** 输出 url 过期（24 小时）后换 15 分钟读链 */
export async function createAtlasAssetReadUrl(assetId: string, opts: { evidence?: AtlasCallEvidence } = {}): Promise<string> {
  if (!isWorldlabsAtlasConfigured()) throw new SubmitRejectedError("atlas_not_configured");
  const json = (await postJson(`/api/v2/assets/${encodeURIComponent(assetId)}:createReadUrl`, {}, { evidence: opts.evidence, timeoutMs: 30_000, label: "read_url" })) as {
    readUrl?: unknown;
    url?: unknown;
  };
  const url = String(json?.readUrl || json?.url || "").trim();
  if (!/^https:\/\//i.test(url)) throw new SubmitUnknownError("atlas_read_url_missing");
  return url;
}

/* ─────────────── 各步结果解析（只取我们要的；原始全文另存证据） ─────────────── */

function pickAsset(raw: unknown): AtlasAssetRef | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const o = raw as { assetId?: unknown; id?: unknown; url?: unknown };
  const assetId = String(o.assetId || o.id || "").trim();
  if (!assetId) return undefined;
  const url = String(o.url || "").trim();
  return { assetId, ...(/^https:\/\//i.test(url) ? { url } : {}) };
}

/** 相机原样保存（形状以上游为准），只做最小校验 */
export type AtlasCamera = {
  extrinsics: { position: unknown; quaternion: unknown; coordinateSystem?: string };
  intrinsics: { fx: number; fy: number; cx: number; cy: number; width: number; height: number };
};

function pickCamera(raw: unknown): AtlasCamera | undefined {
  const c = raw as Partial<AtlasCamera> | null;
  if (!c?.extrinsics || !c.intrinsics) return undefined;
  const i = c.intrinsics;
  if (![i.fx, i.fy, i.cx, i.cy, i.width, i.height].every((v) => Number.isFinite(Number(v)))) return undefined;
  if (readVec3(c.extrinsics.position) == null || readQuat(c.extrinsics.quaternion) == null) return undefined;
  return {
    extrinsics: { position: c.extrinsics.position, quaternion: c.extrinsics.quaternion, ...(c.extrinsics.coordinateSystem ? { coordinateSystem: String(c.extrinsics.coordinateSystem) } : {}) },
    intrinsics: { fx: Number(i.fx), fy: Number(i.fy), cx: Number(i.cx), cy: Number(i.cy), width: Number(i.width), height: Number(i.height) },
  };
}

/** 深度：线性 EXR（depthAsset）或对数深度（logDepthAsset + zMin/zMax）；两种都原样转给重建 */
export type AtlasDepth = { depthAsset?: AtlasAssetRef; logDepthAsset?: AtlasAssetRef; zMin?: number; zMax?: number; confidenceAsset?: AtlasAssetRef };

function pickDepth(raw: unknown): AtlasDepth | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const d = raw as Record<string, unknown>;
  const depthAsset = pickAsset(d.depthAsset);
  const logDepthAsset = pickAsset(d.logDepthAsset);
  if (!depthAsset && !logDepthAsset) return undefined;
  const zMin = Number(d.zMin);
  const zMax = Number(d.zMax);
  const confidenceAsset = pickAsset(d.confidenceAsset);
  return {
    ...(depthAsset ? { depthAsset } : {}),
    ...(logDepthAsset ? { logDepthAsset } : {}),
    ...(Number.isFinite(zMin) ? { zMin } : {}),
    ...(Number.isFinite(zMax) ? { zMax } : {}),
    ...(confidenceAsset ? { confidenceAsset } : {}),
  };
}

export type AtlasPosedFrame = { imageAsset: AtlasAssetRef; depth: AtlasDepth; camera: AtlasCamera };

/** images2PosedRGBD / atlasGenerate 的 response.frames */
export function parseAtlasPosedFrames(response: unknown): AtlasPosedFrame[] {
  const frames = (response as { frames?: unknown } | null)?.frames;
  if (!Array.isArray(frames)) return [];
  const out: AtlasPosedFrame[] = [];
  for (const f of frames) {
    const o = (f || {}) as { imageAsset?: unknown; depth?: unknown; camera?: unknown };
    const imageAsset = pickAsset(o.imageAsset);
    const depth = pickDepth(o.depth);
    const camera = pickCamera(o.camera);
    if (imageAsset && depth && camera) out.push({ imageAsset, depth, camera });
  }
  return out;
}

export type AtlasSplatsResult = { refined: Array<{ points: number; asset: AtlasAssetRef }>; draft?: AtlasAssetRef };

export function parseAtlasSplats(response: unknown): AtlasSplatsResult {
  const r = (response || {}) as { refinedSplats?: unknown; draftSplat?: unknown };
  const refined: AtlasSplatsResult["refined"] = [];
  if (r.refinedSplats && typeof r.refinedSplats === "object") {
    for (const [key, value] of Object.entries(r.refinedSplats as Record<string, unknown>)) {
      const asset = pickAsset(value);
      const points = Number(key);
      if (asset) refined.push({ points: Number.isFinite(points) ? points : 0, asset });
    }
  }
  refined.sort((a, b) => a.points - b.points);
  const draft = pickAsset(r.draftSplat);
  return { refined, ...(draft ? { draft } : {}) };
}

export type AtlasMeshResult = { mesh?: AtlasAssetRef; colliderBoxes?: AtlasAssetRef };

export function parseAtlasMesh(response: unknown): AtlasMeshResult {
  const r = (response || {}) as { mesh?: unknown; colliderBoxes?: unknown };
  const mesh = pickAsset(r.mesh);
  const colliderBoxes = pickAsset(r.colliderBoxes);
  return { ...(mesh ? { mesh } : {}), ...(colliderBoxes ? { colliderBoxes } : {}) };
}

/* ─────────────── 请求体（纯函数，便于测试；请求体持久化后重发必须逐字相同） ─────────────── */

/** 只回传 assetId（url 会过期，且官方请求只认 assetId） */
function assetOnly(a: AtlasAssetRef): { assetId: string } {
  return { assetId: a.assetId };
}
function depthOnly(d: AtlasDepth): Record<string, unknown> {
  return {
    ...(d.depthAsset ? { depthAsset: assetOnly(d.depthAsset) } : {}),
    ...(d.logDepthAsset ? { logDepthAsset: assetOnly(d.logDepthAsset) } : {}),
    ...(d.zMin != null ? { zMin: d.zMin } : {}),
    ...(d.zMax != null ? { zMax: d.zMax } : {}),
  };
}
function posedFrameBody(f: AtlasPosedFrame): Record<string, unknown> {
  return { imageAsset: assetOnly(f.imageAsset), depth: depthOnly(f.depth), camera: f.camera };
}

export const ATLAS_TARGET_RESOLUTION = [1280, 720] as const;

export function buildAtlasPoseBody(sourceAssetId: string): Record<string, unknown> {
  return { frames: [{ imageAsset: { assetId: sourceAssetId } }], canonicalizeToFirstFrame: true, targetResolution: [...ATLAS_TARGET_RESOLUTION] };
}

export function buildAtlasGenerateBody(input: { context: AtlasPosedFrame; targetCameras: AtlasCamera[]; prompt?: string }): Record<string, unknown> {
  const prompt = String(input.prompt || "").trim().slice(0, 2_000);
  return {
    contextFrames: [posedFrameBody(input.context)],
    targetCameras: input.targetCameras,
    returnDepth: true,
    ...(prompt ? { prompt } : {}),
  };
}

export function buildAtlasSplatsBody(input: { frames: AtlasPosedFrame[]; refine: boolean; prompt?: string }): Record<string, unknown> {
  const prompt = String(input.prompt || "").trim().slice(0, 2_000);
  return { posedFrames: input.frames.map(posedFrameBody), refine: input.refine, ...(prompt ? { prompt } : {}) };
}

/** 15 万面顶点色：当碰撞网格用，远低于 VFX 舞台 200 万顶点 / 64 MB 上限 */
export const ATLAS_MESH_TARGET_FACES = 150_000;

export function buildAtlasMeshBody(splatAssetId: string): Record<string, unknown> {
  return { splatAsset: { assetId: splatAssetId }, targetFaces: ATLAS_MESH_TARGET_FACES, textureMode: "vertex_color" };
}

/* ─────────────── 环绕 / 推拉机位（纯函数） ─────────────── */

type Vec3 = [number, number, number];
type Quat = [number, number, number, number]; // x, y, z, w

function readVec3(raw: unknown): Vec3 | null {
  if (Array.isArray(raw) && raw.length === 3 && raw.every((v) => Number.isFinite(Number(v)))) return [Number(raw[0]), Number(raw[1]), Number(raw[2])];
  const o = raw as { x?: unknown; y?: unknown; z?: unknown } | null;
  if (o && typeof o === "object" && [o.x, o.y, o.z].every((v) => Number.isFinite(Number(v)))) return [Number(o.x), Number(o.y), Number(o.z)];
  return null;
}
function readQuat(raw: unknown): Quat | null {
  if (Array.isArray(raw) && raw.length === 4 && raw.every((v) => Number.isFinite(Number(v)))) return [Number(raw[0]), Number(raw[1]), Number(raw[2]), Number(raw[3])];
  const o = raw as { x?: unknown; y?: unknown; z?: unknown; w?: unknown } | null;
  if (o && typeof o === "object" && [o.x, o.y, o.z, o.w].every((v) => Number.isFinite(Number(v)))) return [Number(o.x), Number(o.y), Number(o.z), Number(o.w)];
  return null;
}
/** 按上游原形状写回（数组或对象） */
function writeVec3(like: unknown, v: Vec3): unknown {
  return Array.isArray(like) ? v : { x: v[0], y: v[1], z: v[2] };
}
function writeQuat(like: unknown, q: Quat): unknown {
  return Array.isArray(like) ? q : { x: q[0], y: q[1], z: q[2], w: q[3] };
}
function quatMul(a: Quat, b: Quat): Quat {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  return [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz];
}
function rotate(q: Quat, v: Vec3): Vec3 {
  const p = quatMul(quatMul(q, [v[0], v[1], v[2], 0]), [-q[0], -q[1], -q[2], q[3]]);
  return [p[0], p[1], p[2]];
}
function round6(n: number): number {
  return Math.round(n * 1e6) / 1e6;
}

/**
 * 以原图相机为中心生成 count 个目标机位：左右各半，偏航 ±maxYawDeg 线性分布，同时横移 + 轻推（rub 坐标：x 右、y 上、相机看 −z）。
 * 每个机位都带平移——官方：纯旋转机位配 returnDepth 会 422。
 * 横移幅度按世界单位给（Atlas 深度为世界单位）；具体幅度需付费试打后按重建质量校正。
 */
export function buildAtlasOrbitCameras(context: AtlasCamera, opts: { count?: number; maxYawDeg?: number; lateral?: number; push?: number } = {}): AtlasCamera[] {
  const count = Math.max(2, Math.min(Math.floor(opts.count ?? 10), 32));
  const maxYaw = ((opts.maxYawDeg ?? 40) * Math.PI) / 180;
  const lateral = opts.lateral ?? 0.6;
  const push = opts.push ?? 0.4;
  const p0 = readVec3(context.extrinsics.position);
  const q0 = readQuat(context.extrinsics.quaternion);
  if (!p0 || !q0) throw new Error("atlas_context_camera_invalid");
  const half = Math.ceil(count / 2);
  const out: AtlasCamera[] = [];
  for (let i = 0; i < count; i++) {
    const side = i < half ? -1 : 1;
    const rank = (i < half ? i : i - half) + 1; // 1..half
    const per = i < half ? half : count - half;
    const t = (side * rank) / per; // (-1, 1]，不含 0
    const yaw = t * maxYaw;
    const local: Vec3 = [t * lateral, 0, -Math.abs(t) * push];
    const offset = rotate(q0, local);
    const position: Vec3 = [round6(p0[0] + offset[0]), round6(p0[1] + offset[1]), round6(p0[2] + offset[2])];
    // 先平移再朝场景中心回转：向右移就向左转（绕相机本地 y）
    const qYaw: Quat = [0, Math.sin(-yaw / 2), 0, Math.cos(-yaw / 2)];
    const q = quatMul(q0, qYaw).map(round6) as Quat;
    out.push({
      extrinsics: {
        position: writeVec3(context.extrinsics.position, position),
        quaternion: writeQuat(context.extrinsics.quaternion, q),
        ...(context.extrinsics.coordinateSystem ? { coordinateSystem: context.extrinsics.coordinateSystem } : {}),
      },
      intrinsics: { ...context.intrinsics },
    });
  }
  return out;
}
