import { submitWavespeedPredictionRequest } from "./wavespeedWanVideo.js";
import { getWavespeedApiKey } from "./wavespeedVideoUpscale.js";

/**
 * 2026-12-21：建模通道由 Tripo H3.1 升到 H3.5（同走 WaveSpeed）。新提交一律 H3.5，不再保留 H3.1 选项。
 * 已在 H3.1 上提交的任务只靠 predictionId 轮询（/api/v3/predictions/{id}/result 与端点无关），升级后照常续查。
 */
export const WAVESPEED_TRIPO_ENGINE = "h3.5" as const;
export type WavespeedTripoEngine = "h3.1" | "h3.5";
export const WAVESPEED_TRIPO_H35_IMAGE_TO_3D_PATH =
  "/api/v3/tripo3d/h3.5/image-to-3d" as const;
/** 2–4 张正交视角（顺序 前/左/后/右，前视必填），背面侧面不再靠猜（0916 起在 H3.1 验证，H3.5 同契约） */
export const WAVESPEED_TRIPO_H35_MULTIVIEW_TO_3D_PATH =
  "/api/v3/tripo3d/h3.5/multiview-to-3d" as const;
export const WAVESPEED_TRIPO_MULTIVIEW_MIN = 2;
export const WAVESPEED_TRIPO_MULTIVIEW_MAX = 4;

/** 上游 face_limit 合法区间：5000 起；standard 几何上限 200 万面，detailed 几何上限 500 万面 */
export const TRIPO_FACE_LIMIT_MIN = 5_000;
export const TRIPO_FACE_LIMIT_MAX_STANDARD = 2_000_000;
export const TRIPO_FACE_LIMIT_MAX_DETAILED = 5_000_000;
/**
 * 默认 face_limit = 25 万面（上游不传则自适应：standard 最高 200 万面，detailed 最高 500 万面）。理由——
 * GLB 的最终消费者是 Blender 自动绑骨与白模预演，二者都有硬门禁，超了模型直接被拒、钱白花：
 * - 绑骨源 GLB ≤64MB（manhuaAutoRigTask / manhuaAutoRigRender / previs_rigged_model.inspect_glb），
 *   预演单模型 ≤64MB、总量 ≤128MB（manhuaPrevisModels），glTF 顶点 ≤200 万（SOURCE_MAX_VERTICES）。
 * - 实测体积：H3.1 不限面输出 141.9 万面 / 41.8MB（docs/manhua-3d-texture-0907.md，贴图仅 3×768²），
 *   几何约 29.5 字节/面；按此 25 万面 ≈ 7.4MB 几何，给 detailed 4K PBR 贴图（三张可达数十 MB）留足余量，
 *   多人同场预演也压得进 128MB；而 detailed 几何不限面可到 500 万面 ≈ 150MB，必然被拒。
 * - run_manhua_auto_rig.py 反正把原模减到求解代理 4.5 万顶点、导出中模 ≤24 万顶点：25 万面（约 12.5–37 万顶点）
 *   已覆盖中模预算，再多的细节在绑骨/预演里全被减掉，只会拖慢 Blender 里逐顶点的焊点、体素重建与权重转移。
 * 对 standard / detailed 两档统一生效（detailed 档的收益在于同面数下的几何精度）；调用方确需更高面数时显式传 faceLimit，
 * 会被夹到上游上限，但超过约 100 万面不再保证能进绑骨/预演链路。
 */
export const TRIPO_FACE_LIMIT_DEFAULT = 250_000;

export type TripoGeometryQuality = "standard" | "detailed";
/**
 * extreme = 8K 贴图：超出绑骨链路单张 4096² / 总像素 3355 万上限，只适合纯展示，绝不作默认。
 * fast 与 standard 同价。
 */
export type TripoTextureQuality = "standard" | "detailed" | "extreme" | "fast";
export type TripoTextureAlignment = "original_image" | "geometry";
export type TripoOrientation = "default" | "align_image";

export const TRIPO_TEXTURE_QUALITIES: readonly TripoTextureQuality[] = [
  "standard",
  "detailed",
  "extreme",
  "fast",
];

export type WavespeedTripo3dInput = {
  image: string;
  texture?: boolean;
  pbr?: boolean;
  textureQuality?: TripoTextureQuality;
  geometryQuality?: TripoGeometryQuality;
  textureAlignment?: TripoTextureAlignment;
  orientation?: TripoOrientation;
  /**
   * 按真实尺寸（米）输出（上游默认 false）。2026-12-21 站长裁定：带纹理建模默认打开——
   * 舞台/预演要按模型实际身高摆人，GLB 不再是归一化单位。只有显式 false 才关。
   */
  autoSize?: boolean;
  /**
   * 去除原图烘焙的光影后再上贴图（上游默认 false；无附加费）。2026-12-21 站长裁定：带纹理建模默认打开，
   * 只有显式 false 才关。无纹理 / 拆部件时恒关。
   */
  delight?: boolean;
  /** 5000..200 万（detailed 几何 500 万）；不传用 TRIPO_FACE_LIMIT_DEFAULT */
  faceLimit?: number;
  /** 拆分为无贴图的独立部件（上游忽略 texture/pbr；单价同 8K 档） */
  generateParts?: boolean;
  exportUv?: boolean;
  enableImageAutofix?: boolean;
  modelSeed?: number;
  textureSeed?: number;
  /** H3.1 旧回执字段：H3.5 已无 quad 参数，只为旧记录能照常读入，出站一律不发 */
  quad?: boolean;
};

/** 上游逐字响应（永久留证用，不做任何改写） */
export type WavespeedTripoRawResponse = { httpStatus: number; body: string };

export type WavespeedTripo3dSubmitResult = {
  predictionId: string;
  engine: WavespeedTripoEngine;
  /** 实际出站请求体（已去 quad、已夹 face_limit） */
  requestBody: Record<string, unknown>;
  raw?: WavespeedTripoRawResponse;
};

type WavespeedPredictionJson = {
  data?: {
    id?: string;
    status?: string;
    outputs?: unknown[];
    error?: string;
  };
  id?: string;
  status?: string;
  outputs?: unknown[];
  error?: string;
  message?: string;
};

/**
 * raw = 上游逐字响应；只有真正拿到响应体时才有（网络异常 / 5xx 瞬态没有可留的 JSON）。
 * upstreamStatus = 解析出的上游状态字（completed / processing …），用于“状态首次出现才留证”。
 */
type PollEvidence = { raw?: WavespeedTripoRawResponse; upstreamStatus?: string };
export type WavespeedTripo3dPollSnapshot =
  | ({ state: "completed"; sourceGlbUrl: string } & PollEvidence)
  | ({ state: "failed"; error: string } & PollEvidence)
  | ({ state: "running"; status: string } & PollEvidence)
  | ({ state: "reconcile"; error: string } & PollEvidence);

function apiBase(): string {
  return String(
    process.env.WAVESPEED_API_BASE || "https://api.wavespeed.ai"
  ).replace(/\/$/, "");
}

function pickPrediction(json: WavespeedPredictionJson) {
  const value = json?.data ?? json;
  return {
    id: String(value?.id || "").trim(),
    status: String(value?.status || "")
      .trim()
      .toLowerCase(),
    outputs: Array.isArray(value?.outputs)
      ? value.outputs.map(item => String(item || "").trim()).filter(Boolean)
      : [],
    error: String(value?.error || json?.message || "").trim(),
  };
}

function optionalSeed(value: unknown): number | undefined {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ? value
    : undefined;
}

/** 把 face_limit 夹到上游合法区间；非有限数 / 未传 → 默认 25 万面 */
export function clampTripoFaceLimit(
  value: unknown,
  geometryQuality: TripoGeometryQuality = "standard"
): number {
  const max =
    geometryQuality === "detailed"
      ? TRIPO_FACE_LIMIT_MAX_DETAILED
      : TRIPO_FACE_LIMIT_MAX_STANDARD;
  const n =
    typeof value === "number" && Number.isFinite(value)
      ? Math.floor(value)
      : TRIPO_FACE_LIMIT_DEFAULT;
  return Math.max(TRIPO_FACE_LIMIT_MIN, Math.min(max, n));
}

/**
 * WaveSpeed Tripo H3.5 单次请求价（美元，2026-12 官方表），几何 standard / detailed 各一列。
 * 只用于记账与对账：本功能仅管理员可用，不向用户扣积分。
 */
export function estimateTripoH35UsdPerRequest(input: {
  texture?: boolean;
  textureQuality?: TripoTextureQuality;
  geometryQuality?: TripoGeometryQuality;
  generateParts?: boolean;
}): number {
  const detailedGeometry = input.geometryQuality === "detailed";
  const pick = (standard: number, detailed: number) =>
    detailedGeometry ? detailed : standard;
  if (input.generateParts === true) return pick(0.72, 0.9);
  if (input.texture === false) return pick(0.36, 0.54);
  switch (input.textureQuality) {
    case "extreme":
      return pick(0.72, 0.9);
    case "detailed":
      return pick(0.6, 0.78);
    default:
      return pick(0.48, 0.66);
  }
}

export function buildWavespeedTripo3dBody(
  input: WavespeedTripo3dInput
): Record<string, unknown> {
  const image = String(input.image || "").trim();
  if (!/^https:\/\//i.test(image)) {
    throw new Error("tripo3d_source_image_must_be_https");
  }
  const geometryQuality: TripoGeometryQuality =
    input.geometryQuality === "detailed" ? "detailed" : "standard";
  const generateParts = input.generateParts === true;
  // 拆部件模式上游产出无贴图部件并忽略 texture/pbr；显式发 false，不发矛盾参数。
  const texture = !generateParts && input.texture !== false;
  // 上游 pbr=true 会强制开纹理；我们以 texture 为准——关闭纹理时同步关闭 PBR，保证 pbr ⇒ texture。
  const pbr = texture && input.pbr !== false;
  const textureQuality = TRIPO_TEXTURE_QUALITIES.includes(
    input.textureQuality as TripoTextureQuality
  )
    ? (input.textureQuality as TripoTextureQuality)
    : "standard";
  const modelSeed = optionalSeed(input.modelSeed);
  const textureSeed = optionalSeed(input.textureSeed);
  // 注：H3.5 已无 quad 参数；input.quad 只是旧回执里的字段，故意不发。
  return {
    image,
    texture_alignment:
      input.textureAlignment === "geometry" ? "geometry" : "original_image",
    // align_image 与 auto_size 只对带纹理输出有效；无纹理时回上游默认值。
    // 带纹理时仍默认 align_image（上游默认已改为 default）：沿用 H3.1 时期口径，
    // 绑骨链路的前向轴检查（run_manhua_auto_rig.py orientationCheck）是按这批输出校准的。
    orientation: texture
      ? input.orientation === "default"
        ? "default"
        : "align_image"
      : "default",
    texture,
    pbr,
    texture_quality: textureQuality,
    geometry_quality: geometryQuality,
    face_limit: clampTripoFaceLimit(input.faceLimit, geometryQuality),
    // 2026-12-21：delight / auto_size 带纹理时默认开（显式 false 才关）；无纹理、拆部件恒关
    delight: texture && input.delight !== false,
    generate_parts: generateParts,
    export_uv: input.exportUv !== false,
    enable_image_autofix: input.enableImageAutofix === true,
    auto_size: texture && input.autoSize !== false,
    ...(modelSeed === undefined ? {} : { model_seed: modelSeed }),
    ...(textureSeed === undefined ? {} : { texture_seed: textureSeed }),
  };
}

export function isWavespeedTripo3dConfigured(): boolean {
  return Boolean(getWavespeedApiKey());
}

export type WavespeedTripo3dMultiviewInput = Omit<WavespeedTripo3dInput, "image"> & {
  /** 顺序固定 前/左/后/右；至少 2 张，第一张（前视）必填 */
  images: string[];
};

export function buildWavespeedTripo3dMultiviewBody(
  input: WavespeedTripo3dMultiviewInput
): Record<string, unknown> {
  const images = (input.images || []).map(u => String(u || "").trim());
  if (images.length < WAVESPEED_TRIPO_MULTIVIEW_MIN || images.length > WAVESPEED_TRIPO_MULTIVIEW_MAX) {
    throw new Error("tripo3d_multiview_needs_2_to_4_images");
  }
  if (images.some(u => !/^https:\/\//i.test(u))) {
    throw new Error("tripo3d_multiview_images_must_be_https");
  }
  const { image: _drop, ...rest } = buildWavespeedTripo3dBody({ ...input, image: images[0]! });
  return { images, ...rest };
}

/** 提交并带回逐字响应；被拒/未知时把 raw 挂在异常上，调用方照样能留证 */
async function submitWithRaw(
  path: string,
  body: Record<string, unknown>,
  labelZh: string
): Promise<WavespeedTripo3dSubmitResult> {
  let raw: WavespeedTripoRawResponse | undefined;
  try {
    const { predictionId } = await submitWavespeedPredictionRequest(
      path,
      body,
      labelZh,
      value => {
        raw = value;
      }
    );
    return { predictionId, engine: WAVESPEED_TRIPO_ENGINE, requestBody: body, raw };
  } catch (error) {
    if (error && typeof error === "object") {
      Object.assign(error, { raw, requestBody: body, engine: WAVESPEED_TRIPO_ENGINE });
    }
    throw error;
  }
}

export async function submitWavespeedTripo3dMultiview(
  input: WavespeedTripo3dMultiviewInput
): Promise<WavespeedTripo3dSubmitResult> {
  return submitWithRaw(
    WAVESPEED_TRIPO_H35_MULTIVIEW_TO_3D_PATH,
    buildWavespeedTripo3dMultiviewBody(input),
    "三维资产（多视角）"
  );
}

export async function submitWavespeedTripo3d(
  input: WavespeedTripo3dInput
): Promise<WavespeedTripo3dSubmitResult> {
  return submitWithRaw(
    WAVESPEED_TRIPO_H35_IMAGE_TO_3D_PATH,
    buildWavespeedTripo3dBody(input),
    "三维资产"
  );
}

function selectGlbOutput(outputs: string[]): string {
  return outputs.find(url => /\.glb(?:$|[?#])/i.test(url)) || outputs[0] || "";
}

export async function pollWavespeedTripo3dOnce(
  predictionId: string
): Promise<WavespeedTripo3dPollSnapshot> {
  const key = getWavespeedApiKey();
  if (!key) return { state: "reconcile", error: "三维资产查询通道未配置" };

  let response: Response;
  try {
    response = await fetch(
      `${apiBase()}/api/v3/predictions/${encodeURIComponent(predictionId)}/result`,
      {
        headers: { Authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(30_000),
      }
    );
  } catch (error) {
    return {
      state: "running",
      status: `transient_fetch_error:${error instanceof Error ? error.name : "unknown"}`,
    };
  }

  if (response.status === 429 || response.status >= 500) {
    return { state: "running", status: `transient_http_${response.status}` };
  }
  if ([400, 401, 403, 404, 422].includes(response.status)) {
    const body = await response.text().catch(() => "");
    return {
      state: "reconcile",
      error: `三维资产任务状态无法确认（HTTP ${response.status}）`,
      raw: { httpStatus: response.status, body },
      upstreamStatus: `http_${response.status}`,
    };
  }

  const rawBody = await response.text().catch(() => "");
  if (!response.ok) {
    return { state: "running", status: `transient_http_${response.status}` };
  }
  let json: WavespeedPredictionJson = {};
  try {
    json = (rawBody ? JSON.parse(rawBody) : {}) as WavespeedPredictionJson;
  } catch {
    json = {};
  }
  const prediction = pickPrediction(json);
  const raw = { httpStatus: response.status, body: rawBody };
  const upstreamStatus = prediction.status || undefined;
  if (prediction.status === "completed" || prediction.status === "succeeded") {
    const sourceGlbUrl = selectGlbOutput(prediction.outputs);
    if (!sourceGlbUrl) {
      return { state: "failed", error: "三维资产任务完成但没有模型文件", raw, upstreamStatus };
    }
    return { state: "completed", sourceGlbUrl, raw, upstreamStatus };
  }
  if (
    ["failed", "error", "cancelled", "canceled", "timeout", "deleted"].includes(
      prediction.status
    )
  ) {
    return {
      state: "failed",
      error: prediction.error || "三维资产生成失败",
      raw,
      upstreamStatus,
    };
  }
  if (!prediction.status) {
    return { state: "running", status: "transient_empty_status" };
  }
  return { state: "running", status: prediction.status, raw, upstreamStatus };
}
