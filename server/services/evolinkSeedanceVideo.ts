import { SubmitRejectedError } from "./submitOutcomeErrors.js";
import { isTaskHeartbeatStatus } from "./taskHeartbeat.js";
import { formatEvolinkReferencePrompt } from "../../shared/evolinkReferencePrompt.js";
import {
  SEEDANCE_25_COMING_SOON_LABEL_EN,
  clampSeedanceDuration,
  isSeedance25PubliclyEnabled,
  inferSeedanceMode,
  isSeedanceFiveModeVersion,
  normalizeSeedanceQuality,
  parseSeedanceVersion,
  resolveSeedanceModelId,
  type SeedanceEvolinkMode,
  type SeedanceEvolinkVersion,
} from "../../shared/seedanceEvolinkModels.js";
import { mirrorSeedanceMp4ToGcsSignedUrl } from "./seedanceVideo.js";

const EVOLINK_BASE = String(process.env.EVOLINK_API_BASE || "https://api.evolink.ai").replace(/\/$/, "");
const POLL_INTERVAL_MS = 4000;
// 实测 4K 对白 5s 片要 968s（2026-08-09），900s 默认线会误杀已扣费的正常任务；
// 默认 1500s，帽 3600s 留给 env 上调空间。超线不等于失败——canvasVideoTask 会
// 转入 timed_out_pending_reconcile 继续对账，不立即退分。
const MAX_POLL_MS = Math.min(
  Math.max(Number(process.env.EVOLINK_SEEDANCE_POLL_TIMEOUT_MS) || 1_500_000, 120_000),
  3_600_000,
);

export function isEvolinkSeedanceConfigured(): boolean {
  return Boolean(String(process.env.EVOLINK_API_KEY || "").trim());
}

/** 到 `SEEDANCE_25_LAUNCH_AT_ISO` 自动开放；上线前仅 SEEDANCE_25_ENABLED=1 可走真实请求（内部联调）。 */
export function isSeedance25Enabled(): boolean {
  if (isSeedance25PubliclyEnabled()) return true;
  return /^(1|true|yes)$/i.test(String(process.env.SEEDANCE_25_ENABLED || ""));
}

type EvolinkVideoTask = {
  id?: string;
  status?: string;
  progress?: number;
  results?: string[];
  result?: { video_url?: string; thumbnail_url?: string };
  output?: { video_url?: string; url?: string };
  error?: { code?: string; message?: string };
  message?: string;
};

function extractEvolinkVideoUrl(task: EvolinkVideoTask): string {
  const fromResults = (task.results || []).find((u) => typeof u === "string" && /^https?:\/\//i.test(u));
  if (fromResults) return fromResults.trim();
  const nested =
    (typeof task.result?.video_url === "string" && task.result.video_url) ||
    (typeof task.output?.video_url === "string" && task.output.video_url) ||
    (typeof task.output?.url === "string" && task.output.url) ||
    "";
  return nested.trim();
}

export type EvolinkVideoPollSnapshot =
  | { state: "completed"; sourceUrl: string }
  | { state: "failed"; error: string }
  | { state: "running"; status: string };

/** 单次查询 EvoLink 任务；供画布异步成片在部署后续跑。 */
export async function pollEvolinkVideoTaskOnce(
  taskId: string,
  label: string,
  persistTerminalReceipt?: (receipt:{status:number;body:string})=>Promise<void>,
): Promise<EvolinkVideoPollSnapshot> {
  const apiKey = String(process.env.EVOLINK_API_KEY || "").trim();
  if (!apiKey) return { state: "failed", error: "EVOLINK_API_KEY 未配置" };

  // 查询接口自身的故障（网络抖动 / 限流 / 网关 5xx）说明不了任务死活——上游任务
  // 不可取消、积分已扣，把这类错误当终态失败会触发「假失败真退分，上游照跑照收钱」。
  // 一律视作仍在跑，交给下一轮轮询；真正的失败只认 2xx 响应体里的 failed/cancelled。
  let r: Response;
  try {
    r = await fetch(`${EVOLINK_BASE}/v1/tasks/${encodeURIComponent(taskId)}`, {
      method: "GET",
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(60_000),
    });
  } catch (e) {
    return {
      state: "running",
      status: `transient_fetch_error:${e instanceof Error ? e.name : "unknown"}`,
    };
  }
  let raw="";
  const json = (persistTerminalReceipt ? await (async()=>{raw=await r.text();try{return JSON.parse(raw);}catch{return {};}})() : await r.json().catch(()=>({}))) as EvolinkVideoTask;
  if (!r.ok) {
    return { state: "running", status: `transient_http_${r.status}` };
  }

  const status = String(json.status || "").toLowerCase();
  if (persistTerminalReceipt && ["completed","succeeded","success","failed","cancelled"].includes(status)) await persistTerminalReceipt({status:r.status,body:raw});
  if (status === "completed" || status === "succeeded" || status === "success") {
    const url = extractEvolinkVideoUrl(json);
    if (!url) {
      return { state: "failed", error: `${label} 任务完成但未返回视频 URL` };
    }
    return { state: "completed", sourceUrl: url };
  }
  if (status === "failed" || status === "cancelled") {
    return {
      state: "failed",
      error: json.error?.message || `${label} 视频生成失败`,
    };
  }
  return { state: "running", status: status || "transient_empty_status" };
}

async function pollEvolinkVideoTask(taskId: string, label: string): Promise<string> {
  let lastHeartbeatAt = Date.now();
  while (Date.now() - lastHeartbeatAt < MAX_POLL_MS) {
    const snap = await pollEvolinkVideoTaskOnce(taskId, label);
    if (snap.state === "running" && isTaskHeartbeatStatus(snap.status)) lastHeartbeatAt = Date.now();
    if (snap.state === "completed") return snap.sourceUrl;
    if (snap.state === "failed") throw new Error(snap.error);
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }

  throw new Error(`${label} 任务超时（${Math.round(MAX_POLL_MS / 60_000)} 分钟）`);
}

export async function submitEvolinkSeedanceVideo(
  input: EvolinkSeedanceRunInput,
): Promise<{
  model: string;
  mode: SeedanceEvolinkMode;
  version: SeedanceEvolinkVersion;
  evolinkTaskId: string;
  immediateSourceUrl?: string;
}> {
  const version: SeedanceEvolinkVersion = parseSeedanceVersion(input.version);
  if (version === "2.5" && !isSeedance25Enabled()) {
    throw new Error(
      `${SEEDANCE_25_COMING_SOON_LABEL_EN}（EvoLink 尚未开放，请先用 Seedance 2.0 / Mini）`,
    );
  }

  const apiKey = String(process.env.EVOLINK_API_KEY || "").trim();
  if (!apiKey) throw new Error(`EVOLINK_API_KEY 未配置，无法使用 Seedance ${version}`);

  const built = buildEvolinkSeedanceRequest(input);
  const { body, model, mode } = built;

  const createRes = await fetch(`${EVOLINK_BASE}/v1/videos/generations`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60_000),
  });

  const rawBody = await createRes.text();
  if (input.persistSubmitReceipt) await input.persistSubmitReceipt({ status: createRes.status, body: rawBody });
  const createJson = (() => { try { return JSON.parse(rawBody); } catch { return {}; } })() as EvolinkVideoTask;
  if (!createRes.ok) {
    const message = createJson.error?.message || createJson.message || `EvoLink 创建任务失败 (${createRes.status})`;
    if (createRes.status >= 400 && createRes.status < 500 && ![408,409,429].includes(createRes.status)) throw new SubmitRejectedError(message);
    throw new Error(message);
  }

  const immediateUrl = extractEvolinkVideoUrl(createJson);
  if (immediateUrl && String(createJson.status || "").toLowerCase() === "completed") {
    return {
      model,
      mode,
      version,
      evolinkTaskId: String(createJson.id || "").trim() || `immediate-${Date.now()}`,
      immediateSourceUrl: immediateUrl,
    };
  }

  const taskId = String(createJson.id || "").trim();
  if (!taskId) throw new Error("EvoLink 未返回任务 ID");
  return { model, mode, version, evolinkTaskId: taskId };
}

export {
  POLL_INTERVAL_MS as EVOLINK_SEEDANCE_POLL_INTERVAL_MS,
  MAX_POLL_MS as EVOLINK_SEEDANCE_MAX_POLL_MS,
};

export type EvolinkSeedanceRunInput = {
  prompt: string;
  /** 兼容旧调用：单图图生 */
  imageUrl?: string;
  imageUrls?: string[];
  videoUrls?: string[];
  audioUrls?: string[];
  aspectRatio?: string;
  duration?: number;
  quality?: string;
  generateAudio?: boolean;
  contentFilter?: boolean;
  /** 2.5 text-to-video 可选联网增强 */
  webSearch?: boolean;
  /** 映客持久化原始创建回执，必须在解释状态/提取任务号之前完成。 */
  persistSubmitReceipt?: (receipt: { status: number; body: string }) => Promise<void>;
  /** 强制模式；默认按素材推断 */
  mode?: SeedanceEvolinkMode;
  version?: SeedanceEvolinkVersion;
};

export function buildEvolinkSeedanceRequest(input: EvolinkSeedanceRunInput): {
  body: Record<string, unknown>;
  model: string;
  mode: SeedanceEvolinkMode;
  version: SeedanceEvolinkVersion;
  duration: number;
} {
  const version: SeedanceEvolinkVersion = parseSeedanceVersion(input.version);
  const prompt = formatEvolinkReferencePrompt(String(input.prompt || "").trim(), "seedance");
  if (!prompt) throw new Error(`Seedance ${version} 需要提示词`);

  const imageUrls = [
    ...((input.imageUrls || []).map(u => String(u || "").trim()).filter(Boolean)),
    ...(String(input.imageUrl || "").trim() ? [String(input.imageUrl).trim()] : []),
  ];
  const uniqueImages = Array.from(new Set(imageUrls));
  const videoUrls = Array.from(
    new Set((input.videoUrls || []).map(u => String(u || "").trim()).filter(Boolean)),
  );
  const audioUrls = Array.from(
    new Set((input.audioUrls || []).map(u => String(u || "").trim()).filter(Boolean)),
  );
  const mode = input.mode || inferSeedanceMode({ imageUrls: uniqueImages, videoUrls, audioUrls });
  // 编号必须对应完整参考数组；超限不能裁掉角色或声轨后继续收费。
  if (mode === "reference_to_video") {
    // 2.6 / Flash 的 EvoLink 参数文档未公布，按 2.5 同形态（30/10/10）发
    // Flash 按 WaveSpeed 官网同模型上限 10/5/5 收紧，保证备用通道也收得下
    const limits = version === "2.6-flash" ? [10, 5, 5] : isSeedanceFiveModeVersion(version) ? [30, 10, 10] : [9, 3, 3];
    const references = [uniqueImages, videoUrls, audioUrls];
    for (let index = 0; index < references.length; index++) {
      const urls = references[index];
      if (urls.length > limits[index]) {
        throw new Error(`Seedance ${version} 参考${["图片", "视频", "音频"][index]}最多 ${limits[index]} 项，当前 ${urls.length} 项；请调整素材后生成`);
      }
    }
  }
  const model = resolveSeedanceModelId(version, mode);
  const duration =
    mode === "video_edit"
      ? -1
      : isSeedanceFiveModeVersion(version) && Number(input.duration) === -1
        ? -1
        : clampSeedanceDuration(version, input.duration);
  const aspectRatio =
    mode === "image_to_video" || mode === "video_edit" || mode === "video_extend"
      ? "adaptive"
      : String(input.aspectRatio || "adaptive").trim() || "adaptive";
  const body: Record<string, unknown> = {
    model,
    prompt,
    duration,
    aspect_ratio: aspectRatio,
    generate_audio: input.generateAudio !== false,
    content_filter: input.contentFilter !== false,
    quality: normalizeSeedanceQuality(version, input.quality),
    output_format: "mp4",
  };

  if (version === "2.5" && mode === "text_to_video" && input.webSearch === true) {
    body.model_params = { web_search: true };
  }

  if (mode === "image_to_video") {
    if (uniqueImages.length < 1) throw new Error(`${version} 图生视频需要 1–2 张图片`);
    body.image_urls = uniqueImages.slice(0, 2);
  } else if (mode === "reference_to_video") {
    if (uniqueImages.length + videoUrls.length + audioUrls.length < 1) {
      throw new Error(`${version} 多模态参考需要至少 1 个图片、视频或音频素材`);
    }
    if (uniqueImages.length) body.image_urls = uniqueImages;
    if (videoUrls.length) body.video_urls = videoUrls;
    if (audioUrls.length) body.audio_urls = audioUrls;
  } else if (mode === "video_edit" || mode === "video_extend") {
    if (!isSeedanceFiveModeVersion(version)) throw new Error("视频编辑与视频延长仅支持 Seedance 2.5 / 2.6");
    if (!videoUrls.length) {
      throw new Error(mode === "video_edit" ? "视频编辑需要至少 1 条原视频" : "视频延长需要至少 1 条原视频");
    }
    body.video_urls = videoUrls.slice(0, 10);
    if (uniqueImages.length) body.image_urls = uniqueImages.slice(0, 30);
    if (audioUrls.length) body.audio_urls = audioUrls.slice(0, 10);
  }

  return { body, model, mode, version, duration };
}

/**
 * EvoLink Seedance · 文生 / 图生 / 参考生视频（2.0 默认开放；2.5 受闸门控制）
 */
export async function runEvolinkSeedanceVideo(
  input: EvolinkSeedanceRunInput,
): Promise<{ videoUrl: string; model: string; provider: "evolink"; version: SeedanceEvolinkVersion; mode: SeedanceEvolinkMode }> {
  const submitted = await submitEvolinkSeedanceVideo(input);
  const label = `Seedance ${submitted.version}`;
  const sourceUrl =
    submitted.immediateSourceUrl ||
    (await pollEvolinkVideoTask(submitted.evolinkTaskId, label));
  const videoUrl = await mirrorSeedanceMp4ToGcsSignedUrl(sourceUrl);
  return {
    videoUrl,
    model: submitted.model,
    provider: "evolink",
    version: submitted.version,
    mode: submitted.mode,
  };
}

/** @deprecated 兼容旧名；等同 runEvolinkSeedanceVideo（2.0） */
export async function runEvolinkSeedance20(
  input: Omit<EvolinkSeedanceRunInput, "version">,
): Promise<{ videoUrl: string; model: string; provider: "evolink" }> {
  const out = await runEvolinkSeedanceVideo({ ...input, version: "2.0" });
  return { videoUrl: out.videoUrl, model: out.model, provider: out.provider };
}
