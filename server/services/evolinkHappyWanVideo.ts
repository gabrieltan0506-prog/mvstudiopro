/**
 * HappyWan 1.0 标准 / Prime · EvoLink 建单（站长 2026-12-21 裁定接入漫剧工厂）。
 *
 * 只有 EvoLink 一条通道（本机知识库入库口径）；轮询复用 `pollEvolinkVideoTaskOnce`（GET /v1/tasks/{id}）。
 * 参数真源见 `shared/happyWanEvolinkModels.ts`。**未实际出片**，第一发须按「接线前必须核实参数」复核。
 *
 * 结果分型沿用 submitOutcomeErrors：
 * - 明确 4xx（400/401/403/404/413/415/422）= 上游确定没建单 → SubmitRejectedError（可退款）；
 * - 网络断 / 5xx / 408 / 409 / 429 / 2xx 缺任务号 = 可能已建单 → SubmitUnknownError（转对账，不退不重投）。
 *
 * 留证：调用方传 `persistSubmitReceipt` 时，原始回包在解析前先交出去落盘；
 * 画布任务另有 `canvasVideoUpstreamEvidence` 逐次保存 request / raw / parsed。
 */
import { formatEvolinkReferencePrompt } from "../../shared/evolinkReferencePrompt.js";
import {
  HAPPYWAN_PROMPT_MAX_BYTES,
  HAPPYWAN_REFERENCE_MAX,
  clampHappyWanDuration,
  happyWanReferenceOverLimit,
  normalizeHappyWanAspectRatio,
  normalizeHappyWanResolution,
  resolveHappyWanEvolinkModelId,
  resolveHappyWanMode,
  type HappyWanMode,
  type HappyWanTier,
} from "../../shared/happyWanEvolinkModels.js";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { HAPPYWAN_REFERENCE_TOTAL_SEC_MAX } from "../../shared/happyWanEvolinkModels.js";
import { SubmitRejectedError, SubmitUnknownError } from "./submitOutcomeErrors.js";

const EVOLINK_BASE = String(process.env.EVOLINK_API_BASE || "https://api.evolink.ai").replace(/\/$/, "");
const EVOLINK_DEFINITE_REJECT = new Set([400, 401, 403, 404, 413, 415, 422]);

export function isEvolinkHappyWanConfigured(): boolean {
  return Boolean(String(process.env.EVOLINK_API_KEY || "").trim());
}

export type HappyWanSubmitInput = {
  tier: HappyWanTier;
  prompt: string;
  imageUrls?: string[];
  videoUrls?: string[];
  audioUrls?: string[];
  duration?: number;
  resolution?: string;
  aspectRatio?: string;
  generateAudio?: boolean;
  /** 回包原文在解析前交给调用方落盘（MV 镜头 / 代码动画等专属证据） */
  persistSubmitReceipt?: (receipt: { status: number; body: string }) => Promise<void>;
};

function cleanUrls(list: unknown): string[] {
  return Array.from(
    new Set(
      (Array.isArray(list) ? list : [])
        .map((u) => String(u || "").trim())
        .filter((u) => /^https?:\/\//i.test(u)),
    ),
  );
}

/** 纯函数：任务输入 → EvoLink 请求体（不截断参考；超限直接拒，不静默丢） */
export function buildEvolinkHappyWanRequestBody(input: HappyWanSubmitInput): {
  model: string;
  mode: HappyWanMode;
  body: Record<string, unknown>;
} {
  const images = cleanUrls(input.imageUrls);
  const videos = cleanUrls(input.videoUrls);
  const audios = cleanUrls(input.audioUrls);
  const over = happyWanReferenceOverLimit({ image: images.length, video: videos.length, audio: audios.length });
  if (over.length) throw new SubmitRejectedError(`当前视频引擎：${over.join("；")}`);
  const mode = resolveHappyWanMode({ image: images.length, video: videos.length, audio: audios.length });
  const prompt = formatEvolinkReferencePrompt(String(input.prompt || "").trim(), "wan");
  if (!prompt && mode === "text-to-video") throw new SubmitRejectedError("请填写视频提示词");
  if (Buffer.byteLength(prompt, "utf8") > HAPPYWAN_PROMPT_MAX_BYTES) {
    throw new SubmitRejectedError("提示词过长，请精简后重试");
  }
  const model = resolveHappyWanEvolinkModelId(input.tier, mode);
  const body: Record<string, unknown> = {
    model,
    prompt,
    duration: clampHappyWanDuration(input.duration),
    // EvoLink 画质字段叫 quality（传 resolution 会被拒）
    quality: normalizeHappyWanResolution(input.resolution),
    aspect_ratio: normalizeHappyWanAspectRatio(input.aspectRatio),
    generate_audio: input.generateAudio !== false,
    output_format: "mp4",
  };
  if (mode === "reference-video") {
    if (images.length) body.image_urls = images.slice(0, HAPPYWAN_REFERENCE_MAX.image);
    if (videos.length) body.video_urls = videos.slice(0, HAPPYWAN_REFERENCE_MAX.video);
    if (audios.length) body.audio_urls = audios.slice(0, HAPPYWAN_REFERENCE_MAX.audio);
  }
  return { model, mode, body };
}

export async function submitEvolinkHappyWanVideo(
  input: HappyWanSubmitInput,
): Promise<{ model: string; mode: HappyWanMode; evolinkTaskId: string; immediateSourceUrl?: string }> {
  const apiKey = String(process.env.EVOLINK_API_KEY || "").trim();
  if (!apiKey) throw new SubmitRejectedError("视频生成通道未配置");
  const { model, mode, body } = buildEvolinkHappyWanRequestBody(input);
  let res: Response;
  try {
    res = await fetch(`${EVOLINK_BASE}/v1/videos/generations`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    });
  } catch (e) {
    throw new SubmitUnknownError(`EvoLink 提交结果未知：${e instanceof Error ? e.message : String(e)}`);
  }
  let rawBody = "";
  try {
    rawBody = await res.text();
  } catch (e) {
    throw new SubmitUnknownError(`EvoLink 回包读取中断：${e instanceof Error ? e.message : String(e)}`);
  }
  if (input.persistSubmitReceipt) {
    await input.persistSubmitReceipt({ status: res.status, body: rawBody }).catch((error) => {
      console.error(`[happyWan] 提交回执落盘失败 · ${error instanceof Error ? error.message : String(error)}`);
    });
  }
  let json: {
    id?: string; status?: string; error?: { message?: string }; message?: string;
    results?: string[]; video_url?: string; output?: { video_url?: string };
  } = {};
  try {
    json = JSON.parse(rawBody);
  } catch {
    json = {};
  }
  if (!res.ok) {
    const detail = `HTTP ${res.status} ${json.error?.message || json.message || ""}`.trim();
    if (EVOLINK_DEFINITE_REJECT.has(res.status)) throw new SubmitRejectedError(detail);
    throw new SubmitUnknownError(detail);
  }
  const taskId = String(json.id || "").trim();
  if (!taskId) throw new SubmitUnknownError("EvoLink 2xx 但未返回任务 ID");
  const immediate = String(
    (json.results || []).find((u) => typeof u === "string" && /^https?:\/\//i.test(u)) ||
      json.video_url ||
      json.output?.video_url ||
      "",
  ).trim();
  return {
    model,
    mode,
    evolinkTaskId: taskId,
    immediateSourceUrl:
      immediate && String(json.status || "").toLowerCase() === "completed" ? immediate : undefined,
  };
}

/** ffprobe 读远端媒体头部时长（不下片）；失败抛错，错误信息不带签名 URL */
async function ffprobeDurationSec(url: string): Promise<number> {
  let stdout = "";
  try {
    ({ stdout } = await promisify(execFile)(
      "ffprobe",
      ["-v", "error", "-rw_timeout", "15000000", "-show_entries", "format=duration", "-print_format", "json", "-i", url],
      { timeout: 25_000, maxBuffer: 1024 * 1024 },
    ));
  } catch {
    throw new Error("参考视频时长读取失败");
  }
  const sec = Number((JSON.parse(stdout || "{}") as { format?: { duration?: string } }).format?.duration);
  if (!Number.isFinite(sec) || sec <= 0) throw new Error("参考视频时长读取失败");
  return sec;
}

/**
 * HappyWan 参考视频总秒数（扣费前）：逐条先过归属校验再签名读时长。
 * 任一条读不到时长就拒单（不得按 0 秒算）；合计超上游 45 秒上限也拒（上游必拒，免得先扣再退）。
 */
export async function probeHappyWanReferenceVideoSeconds(
  urls: string[],
  deps: { resolve: (url: string) => Promise<string>; probe?: (signedUrl: string) => Promise<number> },
): Promise<{ ok: true; totalSec: number; perVideoSec: number[] } | { ok: false; error: string }> {
  const probe = deps.probe ?? ffprobeDurationSec;
  const perVideoSec: number[] = [];
  for (let i = 0; i < urls.length; i++) {
    let signed: string;
    try {
      signed = await deps.resolve(urls[i]);
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "参考视频不可用，已在扣费前停止" };
    }
    let sec: number;
    try {
      sec = await probe(signed);
    } catch {
      return { ok: false, error: `第 ${i + 1} 条参考视频读不到时长，无法计价，已在扣费前停止；请换一条可播放的视频后重试` };
    }
    if (!Number.isFinite(sec) || sec <= 0) {
      return { ok: false, error: `第 ${i + 1} 条参考视频读不到时长，无法计价，已在扣费前停止；请换一条可播放的视频后重试` };
    }
    perVideoSec.push(sec);
  }
  const totalSec = perVideoSec.reduce((a, b) => a + b, 0);
  if (totalSec > HAPPYWAN_REFERENCE_TOTAL_SEC_MAX.video + 0.5) {
    return { ok: false, error: `参考视频合计 ${Math.ceil(totalSec)} 秒，超过上限 ${HAPPYWAN_REFERENCE_TOTAL_SEC_MAX.video} 秒；请减少或缩短参考视频` };
  }
  return { ok: true, totalSec, perVideoSec };
}
