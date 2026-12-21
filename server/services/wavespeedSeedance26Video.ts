/**
 * Seedance 2.6 / 2.6 Flash · WaveSpeed 备用通道（站长 2026-12-20：EvoLink 主、WaveSpeed fallback）。
 *
 * 只在 EvoLink **建单明确失败**（SubmitRejectedError，kind=rejected，或 EvoLink 未配置）时由
 * canvasVideoTask 调用；EvoLink 已建单成功或结果未决（网络断、5xx、缺任务号）一律不得重投。
 *
 * 只做官网模型页能确认请求体的三种模式：文生、图生、多模态参考（见 shared/seedanceWavespeedModels.ts）。
 * 编辑 / 延长不走这里。
 *
 * 原始提交回执与终态回执通过 persist* 回调交给调用方永久落档（与 EvoLink 2.5 路径同一套钩子），
 * 必须先落原文再解析。
 */
import {
  SEEDANCE_26_WAVESPEED_ASPECT_RATIOS,
  SEEDANCE_26_WAVESPEED_REFERENCE_MAX,
  formatSeedance26WavespeedPrompt,
  isSeedance26WavespeedFallbackMode,
  resolveSeedance26WavespeedPath,
} from "../../shared/seedanceWavespeedModels.js";
import {
  clampSeedanceDuration,
  inferSeedanceMode,
  normalizeSeedanceQuality,
  type Seedance26Version,
  type SeedanceEvolinkMode,
} from "../../shared/seedanceEvolinkModels.js";
import { SubmitRejectedError, SubmitUnknownError } from "./submitOutcomeErrors.js";
import { getWavespeedApiKey } from "./wavespeedVideoUpscale.js";

function apiBase(): string {
  return String(process.env.WAVESPEED_API_BASE || "https://api.wavespeed.ai").replace(/\/$/, "");
}

export function isWavespeedSeedance26Configured(): boolean {
  return Boolean(getWavespeedApiKey());
}

export type Seedance26WavespeedInput = {
  version: Seedance26Version;
  mode?: SeedanceEvolinkMode;
  prompt: string;
  imageUrl?: string;
  imageUrls?: string[];
  videoUrls?: string[];
  audioUrls?: string[];
  aspectRatio?: string;
  duration?: number;
  quality?: string;
  generateAudio?: boolean;
};

function uniq(list: Array<string | undefined> | undefined): string[] {
  return Array.from(
    new Set((list || []).map(u => String(u || "").trim()).filter(Boolean)),
  );
}

/** 纯函数：拼 WaveSpeed 请求体；不支持的模式 / 超上限抛 SubmitRejectedError（确定未建单） */
export function buildSeedance26WavespeedBody(input: Seedance26WavespeedInput): {
  path: string;
  body: Record<string, unknown>;
  mode: SeedanceEvolinkMode;
  model: string;
} {
  const version = input.version;
  const images = uniq([...(input.imageUrls || []), input.imageUrl]);
  const videos = uniq(input.videoUrls);
  const audios = uniq(input.audioUrls);
  const mode = input.mode || inferSeedanceMode({ imageUrls: images, videoUrls: videos, audioUrls: audios });
  if (!isSeedance26WavespeedFallbackMode(mode)) {
    throw new SubmitRejectedError(`Seedance ${version} 的${mode === "video_edit" ? "视频编辑" : "视频延长"}没有备用通道`);
  }
  const prompt = formatSeedance26WavespeedPrompt(String(input.prompt || "").trim());
  if (!prompt) throw new SubmitRejectedError(`Seedance ${version} 需要提示词`);
  const duration = clampSeedanceDuration(version, input.duration);
  const resolution = normalizeSeedanceQuality(version, input.quality);
  const body: Record<string, unknown> = {
    prompt,
    resolution,
    duration,
    generate_audio: input.generateAudio !== false,
    output_format: "mp4",
  };
  const aspect = String(input.aspectRatio || "").trim();
  const aspectOk = (SEEDANCE_26_WAVESPEED_ASPECT_RATIOS as readonly string[]).includes(aspect);
  if (mode === "text_to_video") {
    if (aspectOk) body.aspect_ratio = aspect;
  } else if (mode === "image_to_video") {
    // 官网：首帧 `image` + 可选尾帧 `last_image`；无 aspect_ratio（跟首帧走）
    if (images.length < 1) throw new SubmitRejectedError(`Seedance ${version} 图生视频需要 1–2 张图片`);
    if (images.length > 2) throw new SubmitRejectedError(`Seedance ${version} 图生视频最多 2 张图片（首帧 / 尾帧）`);
    body.image = images[0];
    if (images[1]) body.last_image = images[1];
  } else {
    const max = SEEDANCE_26_WAVESPEED_REFERENCE_MAX[version];
    if (images.length + videos.length + audios.length < 1) {
      throw new SubmitRejectedError(`Seedance ${version} 多模态参考需要至少 1 个图片、视频或音频素材`);
    }
    // 超限不裁剪：编号对应完整数组，裁掉会错位丢锁
    if (images.length > max.image || videos.length > max.video || audios.length > max.audio) {
      throw new SubmitRejectedError(
        `Seedance ${version} 备用通道参考上限 图 ${max.image} / 视频 ${max.video} / 音频 ${max.audio}，当前 ${images.length} / ${videos.length} / ${audios.length}`,
      );
    }
    if (images.length) body.reference_images = images;
    if (videos.length) body.reference_videos = videos;
    if (audios.length) body.reference_audios = audios;
    if (aspectOk) body.aspect_ratio = aspect;
  }
  const path = resolveSeedance26WavespeedPath(version, mode);
  return { path, body, mode, model: path.replace(/^\/api\/v3\//, "") };
}

type WavespeedPrediction = {
  data?: { id?: string; status?: string; outputs?: string[]; error?: string };
  id?: string;
  status?: string;
  outputs?: string[];
  error?: string;
  message?: string;
};

function pickPrediction(json: WavespeedPrediction) {
  const d = (json?.data ?? json) as WavespeedPrediction;
  return {
    id: String(d?.id || "").trim(),
    status: String(d?.status || "").trim().toLowerCase(),
    outputs: Array.isArray(d?.outputs) ? d.outputs.filter((u): u is string => typeof u === "string") : [],
    error: String(d?.error || json?.message || "").trim(),
  };
}

/**
 * 提交一单。分型：
 * - 明确 4xx（400/401/403/404/413/415/422）→ SubmitRejectedError（确定没建单）
 * - 网络断 / 超时 / 5xx / 2xx 缺 id → SubmitUnknownError（可能已建单：禁止再换、禁止退款，转对账）
 */
export async function submitSeedance26Wavespeed(
  input: Seedance26WavespeedInput & {
    persistSubmitReceipt?: (receipt: { status: number; body: string; request: Record<string, unknown> }) => Promise<void>;
  },
): Promise<{ predictionId: string; model: string; mode: SeedanceEvolinkMode }> {
  const apiKey = getWavespeedApiKey();
  if (!apiKey) throw new SubmitRejectedError(`Seedance ${input.version} 备用通道未配置`);
  const built = buildSeedance26WavespeedBody(input);
  let res: Response;
  try {
    res = await fetch(`${apiBase()}${built.path}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(built.body),
      signal: AbortSignal.timeout(60_000),
    });
  } catch (e) {
    throw new SubmitUnknownError(
      `Seedance ${input.version} 备用通道提交结果未知：${e instanceof Error ? e.message : String(e)}`,
    );
  }
  const raw = await res.text().catch(() => "");
  if (input.persistSubmitReceipt) {
    await input.persistSubmitReceipt({ status: res.status, body: raw, request: built.body });
  }
  const json = (() => {
    try {
      return JSON.parse(raw) as WavespeedPrediction;
    } catch {
      return {} as WavespeedPrediction;
    }
  })();
  const created = pickPrediction(json);
  if (!res.ok || !created.id) {
    const detail = created.error || `Seedance ${input.version} 备用通道建单失败 (${res.status})`;
    if ([400, 401, 403, 404, 413, 415, 422].includes(res.status)) throw new SubmitRejectedError(detail);
    throw new SubmitUnknownError(detail);
  }
  return { predictionId: created.id, model: built.model, mode: built.mode };
}

export type Seedance26WavespeedPollSnapshot =
  | { state: "completed"; sourceUrl: string }
  | { state: "failed"; error: string }
  | { state: "running"; status: string };

export async function pollSeedance26WavespeedOnce(
  predictionId: string,
  persistTerminalReceipt?: (receipt: { status: number; body: string }) => Promise<void>,
): Promise<Seedance26WavespeedPollSnapshot> {
  const apiKey = getWavespeedApiKey();
  if (!apiKey) return { state: "running", status: "transient_missing_key" };
  let res: Response;
  try {
    res = await fetch(`${apiBase()}/api/v3/predictions/${encodeURIComponent(predictionId)}/result`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    return { state: "running", status: "transient_fetch_error" };
  }
  if (res.status >= 500 || res.status === 429 || res.status === 404) {
    return { state: "running", status: `transient_http_${res.status}` };
  }
  const raw = await res.text().catch(() => "");
  if (res.status === 400 || res.status === 401 || res.status === 403 || res.status === 422) {
    if (persistTerminalReceipt) await persistTerminalReceipt({ status: res.status, body: raw });
    return { state: "failed", error: `Seedance 2.6 查询被拒 HTTP ${res.status}` };
  }
  const json = (() => {
    try {
      return JSON.parse(raw) as WavespeedPrediction;
    } catch {
      return {} as WavespeedPrediction;
    }
  })();
  const p = pickPrediction(json);
  const terminal = ["completed", "succeeded", "failed", "error", "canceled", "cancelled", "timeout"].includes(p.status);
  if (terminal && persistTerminalReceipt) await persistTerminalReceipt({ status: res.status, body: raw });
  if (p.status === "completed" || p.status === "succeeded") {
    const sourceUrl = p.outputs[0];
    if (!sourceUrl) return { state: "failed", error: "Seedance 2.6 任务完成但未返回视频" };
    return { state: "completed", sourceUrl };
  }
  if (terminal) return { state: "failed", error: p.error || "Seedance 2.6 生成失败" };
  return { state: "running", status: p.status || "transient_empty_status" };
}
