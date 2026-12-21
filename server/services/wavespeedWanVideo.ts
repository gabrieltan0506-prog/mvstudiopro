/**
 * Wan 3.0（公测）· WaveSpeed reference-to-video：提交 + 单次轮询。
 *
 * 与 wavespeedVideoUpscale 同一套异步 REST 形态：POST 拿 prediction id →
 * 轮 `/predictions/{id}/result` → 终态取 outputs[0]（短期直链，须镜像 GCS）。
 * 公测期排队极长（实弹见 2026-08-20 双单),轮询期限由 canvasVideoTask 统一治理。
 */
import {
  WAN30_REFERENCE_MAX,
  WAN30_WAVESPEED_PATH,
  clampWan30Duration,
  normalizeWan30AspectRatio,
  normalizeWan30Resolution,
} from "../../shared/wanWavespeedModels.js";
import { SubmitRejectedError, SubmitUnknownError } from "./submitOutcomeErrors.js";
import { getWavespeedApiKey } from "./wavespeedVideoUpscale.js";

function apiBase(): string {
  return String(process.env.WAVESPEED_API_BASE || "https://api.wavespeed.ai").replace(/\/$/, "");
}

export function isWavespeedWanConfigured(): boolean {
  return Boolean(getWavespeedApiKey());
}

/**
 * 通用 predictions 提交（wan / happyhorse 等共用）。
 * 七审分型口径：POST 已发出后网络断/超时 = 任务可能已被受理（排队极长的上游尤甚），
 * 归 unknown——上层禁回落禁退款转对账；只有明确 4xx 才算确定没建单。
 */
export async function submitWavespeedPredictionRequest(
  predictionPath: string,
  body: Record<string, unknown>,
  labelZh: string,
  /** 可选：拿到上游原始响应体（逐字）——调用方据此永久留存 raw JSON 证据；回调异常不影响提交结果 */
  onRawResponse?: (raw: { httpStatus: number; body: string }) => void,
): Promise<{ predictionId: string }> {
  const apiKey = getWavespeedApiKey();
  if (!apiKey) throw new SubmitRejectedError(`${labelZh} 通道未配置`);
  let res: Response;
  try {
    res = await fetch(`${apiBase()}${predictionPath}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    });
  } catch (e) {
    throw new SubmitUnknownError(
      `${labelZh} 提交结果未知：${e instanceof Error ? e.message : String(e)}`,
    );
  }
  let json: WavespeedPrediction = {};
  if (onRawResponse) {
    // 要留证时读逐字响应体再自行解析；未要求留证的旧调用方保持原 res.json() 行为不变
    const rawBody = await res.text().catch(() => "");
    try {
      onRawResponse({ httpStatus: res.status, body: rawBody });
    } catch {
      // 证据回调失败不改变提交分型
    }
    try {
      json = ((rawBody ? JSON.parse(rawBody) : {}) ?? {}) as WavespeedPrediction;
    } catch {
      json = {};
    }
  } else {
    json = (await res.json().catch(() => ({}))) as WavespeedPrediction;
  }
  const created = pickPrediction(json);
  if (!res.ok || !created.id) {
    const detail = created.error || `${labelZh} 任务创建失败 (${res.status})`;
    if ([400, 401, 403, 404, 413, 415, 422].includes(res.status)) {
      throw new SubmitRejectedError(detail);
    }
    // 5xx / 2xx 缺 id：单可能已建，禁回落
    throw new SubmitUnknownError(detail);
  }
  return { predictionId: created.id };
}

type WavespeedPrediction = {
  data?: { id?: string; status?: string; outputs?: string[]; error?: string };
  id?: string;
  status?: string;
  outputs?: string[];
  message?: string;
};

function pickPrediction(json: WavespeedPrediction) {
  const d = json?.data ?? json;
  return {
    id: String(d?.id || "").trim(),
    status: String(d?.status || "").trim().toLowerCase(),
    outputs: Array.isArray(d?.outputs) ? d.outputs.filter((u) => typeof u === "string") : [],
    error: String((d as { error?: string })?.error || json?.message || "").trim(),
  };
}

export async function submitWavespeedWanVideo(input: {
  prompt: string;
  imageUrls: string[];
  audioUrls?: string[];
  videoUrls?: string[];
  duration?: number;
  resolution?: string;
  aspectRatio?: string;
  /** 复杂漫剧提示词默认开(上游深思模式);简单镜头可关 */
  thinkingMode?: boolean;
  /** 0..2147483647;持久化到任务记录供复现 */
  seed?: number;
  enableAudio?: boolean;
}): Promise<{ predictionId: string }> {
  const apiKey = getWavespeedApiKey();
  if (!apiKey) throw new Error("Wan 3.0 通道暂不可用，请稍后重试");

  const images = (input.imageUrls || [])
    .map((u) => String(u || "").trim())
    .filter((u) => /^https?:\/\//i.test(u))
    .slice(0, WAN30_REFERENCE_MAX.image);
  if (!images.length) throw new Error("Wan 3.0 成片需要至少一张参考图");
  const audios = (input.audioUrls || [])
    .map((u) => String(u || "").trim())
    .filter((u) => /^https?:\/\//i.test(u))
    .slice(0, WAN30_REFERENCE_MAX.audio);
  const videos = Array.from(
    new Set(
      (input.videoUrls || [])
        .map((u) => String(u || "").trim())
        .filter((u) => /^https?:\/\//i.test(u)),
    ),
  );
  if (videos.length > WAN30_REFERENCE_MAX.video) {
    throw new SubmitRejectedError(
      `当前视频引擎参考视频上限 ${WAN30_REFERENCE_MAX.video} 条，实际收到 ${videos.length} 条`,
    );
  }

  const body: Record<string, unknown> = {
    prompt: String(input.prompt || "").trim(),
    reference_images: images,
    duration: clampWan30Duration(input.duration),
    resolution: normalizeWan30Resolution(input.resolution),
    aspect_ratio: normalizeWan30AspectRatio(input.aspectRatio),
    thinking_mode: input.thinkingMode !== false,
    enable_audio: input.enableAudio !== false,
  };
  const seed = Math.floor(Number(input.seed));
  if (Number.isFinite(seed) && seed >= 0 && seed <= 2147483647) body.seed = seed;
  if (audios.length) body.reference_audios = audios;
  if (videos.length) body.reference_videos = videos;

  return submitWavespeedPredictionRequest(WAN30_WAVESPEED_PATH, body, "Wan 3.0");
}

export type WavespeedWanPollSnapshot =
  | { state: "completed"; sourceUrl: string }
  | { state: "failed"; error: string }
  | { state: "running"; status: string };

export async function pollWavespeedWanOnce(
  predictionId: string,
): Promise<WavespeedWanPollSnapshot> {
  const apiKey = getWavespeedApiKey();
  if (!apiKey) return { state: "failed", error: "Wan 3.0 通道暂不可用" };
  let res: Response;
  try {
    res = await fetch(`${apiBase()}/api/v3/predictions/${encodeURIComponent(predictionId)}/result`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    return { state: "running", status: "transient_fetch_error" };
  }
  if (res.status >= 500 || res.status === 429) {
    return { state: "running", status: `transient_http_${res.status}` };
  }
  if (res.status === 400 || res.status === 401 || res.status === 403 || res.status === 422) {
    // 明确不可重试:鉴权/参数错误再轮几小时也不会好,立即终态退分
    return { state: "failed", error: `Wan 3.0 查询被拒 HTTP ${res.status}(不可重试)` };
  }
  if (res.status === 404) {
    // 创建后最终一致性窗口:标记 transient,由任务框架的期限+对账治理,不无限白轮
    return { state: "running", status: "transient_http_404" };
  }
  const json = (await res.json().catch(() => ({}))) as WavespeedPrediction;
  const p = pickPrediction(json);
  if (p.status === "completed" || p.status === "succeeded") {
    const sourceUrl = p.outputs[0];
    if (!sourceUrl) return { state: "failed", error: "Wan 3.0 任务完成但未返回视频" };
    return { state: "completed", sourceUrl };
  }
  if (
    p.status === "failed" ||
    p.status === "error" ||
    p.status === "canceled" ||
    p.status === "cancelled" ||
    p.status === "timeout"
  ) {
    return { state: "failed", error: p.error || "Wan 3.0 生成失败" };
  }
  return { state: "running", status: p.status || "transient_empty_status" };
}
