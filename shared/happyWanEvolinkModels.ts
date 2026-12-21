/**
 * HappyWan 1.0（阿里，2026-12-08 发布）· EvoLink 通道参数真源（站长 2026-12-21 裁定接入漫剧工厂）。
 *
 * 只记已核对的事实（本机知识库「引擎调用参数对照-Seedance2.6与HappyWan-2026-12-20」
 * + EvoLink 站长帐号 get_model 官方参数，2026-12-21 复核；**未实际出片**，第一发须复核）：
 * - 型号：标准 `happywan-1.0-{text-to-video,image-to-video,reference-video,video-edit,video-extend}`；
 *   Prime 为 `happywan-1.0-prime-…` 同五种。画布只用文生与参考生（reference-video）。
 * - 时长 `duration` 2–45 秒（-1 自动）；**产品只开到 30 秒**：定价只覆盖单段 ≤15 / 加长 ≤30，
 *   45 秒档未定价，不卖。
 * - 画质字段叫 `quality`（不是 resolution，传 resolution 会被拒）：480p / 720p / 1080p；
 *   站长只开 720p / 1080p。
 * - 画幅 `aspect_ratio`：adaptive（缺省）/ 16:9 / 9:16 / 1:1 / 4:3 / 3:4 / 21:9。
 * - 参考上限（reference-video）：图 50、视频 10（合计 ≤45 秒）、音频 10（合计 ≤45 秒）。
 * - `generate_audio` 缺省 true；`output_format` mp4（缺省）/ mov。文档**没有 seed 字段**，不送。
 * - 提示词内引用：「图1／视频1／音频1」或英文 Image 1 / Video 1 / Audio 1，各类分别从 1 编号；
 *   **不是 Seedance 方言**（@图N、音频四标记无依据），沿用 Wan 口径。
 * - 提示词取前 25000 字符；超过 60000 UTF-8 字节回 400。
 * - 计费坑：带参考视频（参考 / 编辑 / 延长）按「输入视频秒数 + 输出秒数」同一单价计费。
 */

export const CANVAS_VIDEO_MODEL_HAPPYWAN = "happywan-1.0" as const;
export const CANVAS_VIDEO_MODEL_HAPPYWAN_PRIME = "happywan-1.0-prime" as const;
export type HappyWanVideoModel =
  | typeof CANVAS_VIDEO_MODEL_HAPPYWAN
  | typeof CANVAS_VIDEO_MODEL_HAPPYWAN_PRIME;

export type HappyWanTier = "standard" | "prime";
export type HappyWanMode = "text-to-video" | "reference-video";

/**
 * EvoLink 型号 ID。环境变量只作逃生门（上游改名时不必改代码），缺省即官方文档值。
 * 只改这里，不在调用点拼字符串。
 */
const HAPPYWAN_EVOLINK_MODEL_DEFAULTS: Readonly<Record<HappyWanTier, Readonly<Record<HappyWanMode, string>>>> = {
  standard: {
    "text-to-video": "happywan-1.0-text-to-video",
    "reference-video": "happywan-1.0-reference-video",
  },
  prime: {
    "text-to-video": "happywan-1.0-prime-text-to-video",
    "reference-video": "happywan-1.0-prime-reference-video",
  },
};

const HAPPYWAN_EVOLINK_MODEL_ENVS: Readonly<Record<HappyWanTier, Readonly<Record<HappyWanMode, string>>>> = {
  standard: {
    "text-to-video": "HAPPYWAN_EVOLINK_T2V_MODEL",
    "reference-video": "HAPPYWAN_EVOLINK_R2V_MODEL",
  },
  prime: {
    "text-to-video": "HAPPYWAN_PRIME_EVOLINK_T2V_MODEL",
    "reference-video": "HAPPYWAN_PRIME_EVOLINK_R2V_MODEL",
  },
};

export function resolveHappyWanEvolinkModelId(
  tier: HappyWanTier,
  mode: HappyWanMode,
  env: Record<string, string | undefined> = typeof process !== "undefined" ? process.env : {},
): string {
  const override = String(env[HAPPYWAN_EVOLINK_MODEL_ENVS[tier][mode]] || "").trim();
  if (/^happywan-[a-z0-9.-]+$/i.test(override)) return override;
  return HAPPYWAN_EVOLINK_MODEL_DEFAULTS[tier][mode];
}

export const HAPPYWAN_REFERENCE_MAX = { image: 50, video: 10, audio: 10 } as const;
/** 上游参考视频 / 音频各自合计秒数上限 */
export const HAPPYWAN_REFERENCE_TOTAL_SEC_MAX = { video: 45, audio: 45 } as const;

/** 产品时长：上游 2–45，定价只到 30（加长档），所以产品封顶 30 */
export const HAPPYWAN_DURATION = { min: 2, max: 30, default: 30, upstreamMax: 45 } as const;

/** 站长只开 720p / 1080p（上游另有 480p，不卖） */
export const HAPPYWAN_RESOLUTIONS = ["720p", "1080p"] as const;
export type HappyWanResolution = (typeof HAPPYWAN_RESOLUTIONS)[number];
export const HAPPYWAN_DEFAULT_RESOLUTION: HappyWanResolution = "720p";

export const HAPPYWAN_ASPECT_RATIOS = ["adaptive", "16:9", "9:16", "1:1", "4:3", "3:4", "21:9"] as const;

/** 提示词上限：上游只取前 25000 字符，超 60000 UTF-8 字节回 400 */
export const HAPPYWAN_PROMPT_MAX_CHARS = 25000;
export const HAPPYWAN_PROMPT_MAX_BYTES = 60000;

export function isHappyWanVideoModel(raw?: string | null): raw is HappyWanVideoModel {
  return normalizeHappyWanVideoModel(raw) !== null;
}

/** 别名 → 画布引擎 ID；不是 HappyWan 返回 null */
export function normalizeHappyWanVideoModel(raw?: string | null): HappyWanVideoModel | null {
  const k = String(raw || "").trim().toLowerCase();
  if (!k) return null;
  if (
    k === CANVAS_VIDEO_MODEL_HAPPYWAN_PRIME ||
    k === "happywan-prime" ||
    k === "happywan1.0-prime" ||
    k === "alibaba/happywan-prime"
  ) {
    return CANVAS_VIDEO_MODEL_HAPPYWAN_PRIME;
  }
  if (
    k === CANVAS_VIDEO_MODEL_HAPPYWAN ||
    k === "happywan" ||
    k === "happywan1.0" ||
    k === "alibaba/happywan"
  ) {
    return CANVAS_VIDEO_MODEL_HAPPYWAN;
  }
  return null;
}

export function happyWanTierForVideoModel(raw?: string | null): HappyWanTier | null {
  const m = normalizeHappyWanVideoModel(raw);
  if (!m) return null;
  return m === CANVAS_VIDEO_MODEL_HAPPYWAN_PRIME ? "prime" : "standard";
}

export function happyWanVideoModelForTier(tier: HappyWanTier): HappyWanVideoModel {
  return tier === "prime" ? CANVAS_VIDEO_MODEL_HAPPYWAN_PRIME : CANVAS_VIDEO_MODEL_HAPPYWAN;
}

export function clampHappyWanDuration(raw?: unknown): number {
  const n = Math.floor(Number(raw));
  if (!Number.isFinite(n)) return HAPPYWAN_DURATION.default;
  return Math.min(HAPPYWAN_DURATION.max, Math.max(HAPPYWAN_DURATION.min, n));
}

export function normalizeHappyWanResolution(raw?: unknown): HappyWanResolution {
  const key = String(raw || "").trim().toLowerCase();
  return (HAPPYWAN_RESOLUTIONS as readonly string[]).includes(key)
    ? (key as HappyWanResolution)
    : HAPPYWAN_DEFAULT_RESOLUTION;
}

export function normalizeHappyWanAspectRatio(raw?: unknown): string {
  const key = String(raw || "").trim();
  return (HAPPYWAN_ASPECT_RATIOS as readonly string[]).includes(key) ? key : "adaptive";
}

/** 有任何参考素材 = reference-video；纯文字 = text-to-video */
export function resolveHappyWanMode(counts: { image?: number; video?: number; audio?: number }): HappyWanMode {
  return (counts.image || 0) + (counts.video || 0) + (counts.audio || 0) > 0
    ? "reference-video"
    : "text-to-video";
}

/** 超限说明（中文、无供应商名）；空数组 = 通过 */
export function happyWanReferenceOverLimit(counts: { image: number; video: number; audio: number }): string[] {
  return [
    counts.image > HAPPYWAN_REFERENCE_MAX.image
      ? `参考图上限 ${HAPPYWAN_REFERENCE_MAX.image} 张，实际收到 ${counts.image} 张`
      : "",
    counts.video > HAPPYWAN_REFERENCE_MAX.video
      ? `参考视频上限 ${HAPPYWAN_REFERENCE_MAX.video} 条，实际收到 ${counts.video} 条`
      : "",
    counts.audio > HAPPYWAN_REFERENCE_MAX.audio
      ? `参考音频上限 ${HAPPYWAN_REFERENCE_MAX.audio} 条，实际收到 ${counts.audio} 条`
      : "",
  ].filter(Boolean);
}
