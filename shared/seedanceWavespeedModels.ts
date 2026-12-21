/**
 * WaveSpeed · Seedance 2.6 / 2.6 Flash（站长 2026-12-20 裁定：EvoLink 主、WaveSpeed fallback）。
 *
 * 请求体只按官网模型页（2026-12-20 读取）能确认的字段写：
 * - text-to-video：`prompt`、`aspect_ratio`、`resolution`、`duration`（4–30）、`generate_audio`、`output_format`
 * - image-to-video：`prompt`、`image`（首帧）、`last_image`（可选尾帧）、`resolution`、`duration`、
 *   `generate_audio`、`output_format`；**没有** `aspect_ratio`（跟首帧走）
 * - reference-to-video：`prompt`、`reference_images` / `reference_videos` / `reference_audios`、
 *   `aspect_ratio`、`resolution`、`duration`、`generate_audio`、`output_format`；
 *   提示词用 `@Image 1` / `@Video 1` / `@Audio 1` 点名
 *   参考上限：2.6 标准 图 30 / 视频 10 / 音频 10；Flash 图 10 / 视频 5 / 音频 5（视频、音频合计各 ≤30 秒）
 *
 * video-edit / video-extend 的请求体官网页未逐项核对，**不做 fallback**（EvoLink 失败即失败退款）。
 *
 * 官网牌价（折后，仅供成本注释，非扣费依据）：
 * - 2.6 标准：720p $0.342/s、1080p $0.855/s（比 EvoLink 2.6 $0.312 / $0.78 略贵）
 * - 2.6 Flash：720p $0.144/s、1080p $0.288/s
 * - 带参考视频另有费率（页上只给总价示例）
 *
 * @see https://wavespeed.ai/models/bytedance/seedance-2.6/text-to-video
 * @see https://wavespeed.ai/models/bytedance/seedance-2.6/image-to-video
 * @see https://wavespeed.ai/models/bytedance/seedance-2.6/reference-to-video
 * @see https://wavespeed.ai/models/bytedance/seedance-2.6-flash/reference-to-video
 */
import type { Seedance26Version, SeedanceEvolinkMode } from "./seedanceEvolinkModels.js";

/** 可走 WaveSpeed fallback 的模式（编辑 / 延长不在内） */
export const SEEDANCE_26_WAVESPEED_FALLBACK_MODES: readonly SeedanceEvolinkMode[] = [
  "text_to_video",
  "image_to_video",
  "reference_to_video",
] as const;

export function isSeedance26WavespeedFallbackMode(mode: unknown): mode is SeedanceEvolinkMode {
  return (SEEDANCE_26_WAVESPEED_FALLBACK_MODES as readonly unknown[]).includes(mode);
}

const MODE_SLUG: Partial<Record<SeedanceEvolinkMode, string>> = {
  text_to_video: "text-to-video",
  image_to_video: "image-to-video",
  reference_to_video: "reference-to-video",
};

/** WaveSpeed 型号根路径（`bytedance/seedance-2.6` / `bytedance/seedance-2.6-flash`） */
export const SEEDANCE_26_WAVESPEED_MODEL_ROOT: Readonly<Record<Seedance26Version, string>> = {
  "2.6": "bytedance/seedance-2.6",
  "2.6-flash": "bytedance/seedance-2.6-flash",
};

/** 完整 prediction 提交路径，如 `/api/v3/bytedance/seedance-2.6/text-to-video`；不支持的模式抛错 */
export function resolveSeedance26WavespeedPath(
  version: Seedance26Version,
  mode: SeedanceEvolinkMode,
): string {
  const slug = MODE_SLUG[mode];
  if (!slug) throw new Error(`Seedance ${version} 的 ${mode} 模式没有备用通道`);
  return `/api/v3/${SEEDANCE_26_WAVESPEED_MODEL_ROOT[version]}/${slug}`;
}

export const SEEDANCE_26_WAVESPEED_REFERENCE_MAX: Readonly<
  Record<Seedance26Version, { image: number; video: number; audio: number }>
> = {
  "2.6": { image: 30, video: 10, audio: 10 },
  "2.6-flash": { image: 10, video: 5, audio: 5 },
};

export const SEEDANCE_26_WAVESPEED_ASPECT_RATIOS = ["16:9", "9:16", "4:3", "3:4", "1:1", "21:9"] as const;

/** EvoLink 口径 `@image1` → WaveSpeed 口径 `@Image 1`（只换引用，不动剧情与对白） */
export function formatSeedance26WavespeedPrompt(prompt: string): string {
  return String(prompt || "").replace(
    /@(?:图片|图|image)\s*(\d+)|@(?:视频|影片|video)\s*(\d+)|@(?:音频|声音|audio)\s*(\d+)/gi,
    (_m, image, video, audio) => {
      const kind = image ? "Image" : video ? "Video" : "Audio";
      return `@${kind} ${image || video || audio}`;
    },
  );
}
