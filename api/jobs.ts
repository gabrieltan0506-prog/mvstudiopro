import { isPublicRenderObjectPath, signPublicRenderMediaRedirect } from "../server/services/publicRenderMedia.js";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import fs from "node:fs/promises";
import crypto from "node:crypto";
import { randomUUID } from "node:crypto";
import { resolveManhuaAssembleAccess } from "../server/services/manhuaAssembleAccess.js";
import { CREDIT_COSTS } from "../server/plans.js";
import type { PaidJobDeductSnapshot } from "../server/services/paidJobLedger.js";
import type { CanvasIntentJobStep } from "../server/services/canvasGenerationIntent.js";
import sharp from "sharp";
import { get as getLegacyPublicBlob } from "@vercel/blob";
import { putPublicStoredMedia as put, isPublicStoredObjectPath, signPublicStoredMediaRedirect } from "../server/services/publicStoredMedia";
import { env, getEnvStatus } from "../server/vercel-api-core/env.js";
import { renderWorkflowFinalVideo } from "../server/vercel-api-core/render.js";
import { generateImageWithBanana } from "../server/vercel-api-core/banana.js";
import { getCometApiBaseUrl, getCometApiKey } from "../server/services/cometapi.js";
import {
  getWorkflow as getCoreWorkflow,
  saveWorkflow as saveCoreWorkflow,
  startWorkflow as startCoreWorkflow,
  type WorkflowTask,
} from "../server/vercel-api-core/workflow.js";
import { buildScriptPrompt } from "../server/workflow/prompts/scriptPrompt.js";
import { resolveGeminiModel } from "../shared/geminiModelConfig.js";
import { buildStoryboardPrompt } from "../server/workflow/prompts/storyboardPrompt.js";
import { buildStoryboardImagePrompt } from "../server/workflow/prompts/storyboardImagePrompt.js";
import { buildCharacterLockPrompt } from "../server/workflow/prompts/characterLockPrompt.js";
import { buildVideoPrompt } from "../server/workflow/prompts/videoPrompt.js";
import { buildVoicePrompt } from "../server/workflow/prompts/voicePrompt.js";
import { buildMusicPrompt } from "../server/workflow/prompts/musicPrompt.js";
import { characterLockStep } from "../server/workflow/steps/characterLockStep.js";
import { backgroundRemoveStep } from "../server/workflow/steps/backgroundRemoveStep.js";
import { synthesizeVoiceAudio } from "../server/models/voiceSynthesis.js";
import { resolveSafeFlyPlatformImageReadPath } from "../server/services/flyVolumeGeneratedImages.js";
import { bridgeMimeFor, resolveSafeBridgeReadPath } from "../server/services/flyEditBridge.js";
import { createReadStream as createBridgeReadStream } from "node:fs";
import {
  decideLegacyJobsOpAccess,
  hasSupervisorRole,
  isSupervisorWorkflowOp,
  legacyJobsOpAccess,
} from "../shared/internalMediaEndpointPolicy.js";
import { isInternalGatewayRequest } from "../server/services/internalGatewayAuth.js";
import { canViewModelInfo, redactModelInfoForRole } from "../shared/modelInfoExposure.js";
import { logAndSanitizeUpstreamError, sanitizeUpstreamErrorForClient } from "../shared/upstreamErrorForClient.js";
import { isKlingRetired } from "../shared/klingRetired.js";
import { isKlingCreateJobsOp, klingRetiredBody, KLING_RETIRED_HTTP_STATUS } from "../server/kling/retired.js";
function s(v: any): string { if (v == null) return ""; if (Array.isArray(v)) return String(v[0] ?? ""); return String(v); }
function jparse(t: string): any { try { return JSON.parse(t); } catch { return null; } }
function getBody(req: VercelRequest): any {
  const b: any = (req as any).body;
  if (!b) return {};
  if (typeof b === "string") return jparse(b) ?? {};
  return b;
}
function b64url(buf: Buffer) {
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function jwtHS256(iss: string, secret: string) {
  const header = b64url(Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" }), "utf-8"));
  const now = Math.floor(Date.now() / 1000);
  const payload = b64url(Buffer.from(JSON.stringify({ iss, iat: now, nbf: now, exp: now + 3600 }), "utf-8"));
  const unsigned = `${header}.${payload}`;
  const sig = crypto.createHmac("sha256", secret).update(unsigned).digest();
  return `${unsigned}.${b64url(sig)}`;
}
async function fetchJson(url: string, init: RequestInit) {
  const r = await fetch(url, init);
  const text = await r.text();
  const json = jparse(text);
  return { ok: r.ok, status: r.status, url, json, rawText: text.slice(0, 4000) };
}

async function fetchImageAsset(imageUrl: string): Promise<{ buffer: Buffer; contentType: string }> {
  const url = s(imageUrl).trim();
  if (!url) throw new Error("missing_image_url");

  const tokens = Array.from(
    new Set(
      [process.env.MVSP_READ_WRITE_TOKEN, process.env.BLOB_READ_WRITE_TOKEN].map((value) => s(value).trim()).filter(Boolean),
    ),
  );
  const headers: Record<string, string> = { "User-Agent": "mvstudiopro/1.0 (+fetch)" };

  let r = await fetch(url, { redirect: "follow", headers });
  if ((r.status === 403 || r.status === 404) && tokens.length) {
    for (const token of tokens) {
      headers.Authorization = `Bearer ${token}`;
      r = await fetch(url, { redirect: "follow", headers });
      if (r.ok) break;
    }
  }
  if (!r.ok) throw new Error(`image_fetch_failed:${r.status}`);
  const buffer = Buffer.from(await r.arrayBuffer());
  if (!buffer.length) throw new Error("empty_image");
  if (buffer.length > 20 * 1024 * 1024) throw new Error("image_too_large");
  return {
    buffer,
    contentType: s(r.headers.get("content-type") || "image/jpeg").trim() || "image/jpeg",
  };
}

function imageContentTypeToExtension(contentType: string) {
  const normalized = s(contentType).trim().toLowerCase();
  if (normalized.includes("png")) return "png";
  if (normalized.includes("webp")) return "webp";
  if (normalized.includes("gif")) return "gif";
  return "jpg";
}

const WORKFLOW_VIDEO_REF_MAX_EDGE = 1280;

/** Seedance：fal duration 枚举 4–15 或 auto */
function parseSeedanceDurationInput(raw: any): number | "auto" {
  if (raw == null || raw === "") return "auto";
  const str = String(raw).trim().toLowerCase();
  if (str === "auto") return "auto";
  const n = Number(raw);
  if (!Number.isFinite(n)) return "auto";
  return Math.min(15, Math.max(4, Math.floor(n)));
}

async function uploadWorkflowImageToBlob(imageUrl: string, filenameBase = "workflow-scene", options?: { mode?: "original" | "video" }) {
  const sourceUrl = s(imageUrl).trim();
  if (!sourceUrl) throw new Error("missing_image_url");

  const asset = await fetchImageAsset(sourceUrl);
  const safeName = filenameBase.replace(/[^a-zA-Z0-9_-]+/g, "-") || "workflow-scene";
  let out = asset.buffer;
  let contentType = asset.contentType;
  let ext = imageContentTypeToExtension(contentType);

  if (options?.mode === "video") {
    out = await sharp(asset.buffer, { failOnError: false })
      .rotate()
      .resize({
        width: WORKFLOW_VIDEO_REF_MAX_EDGE,
        height: WORKFLOW_VIDEO_REF_MAX_EDGE,
        fit: "inside",
        withoutEnlargement: true,
      })
      .jpeg({ quality: 84, mozjpeg: true })
      .toBuffer();
    contentType = "image/jpeg";
    ext = "jpg";
    if (out.length > 10 * 1024 * 1024) {
      out = await sharp(out, { failOnError: false }).jpeg({ quality: 72, mozjpeg: true }).toBuffer();
    }
    const meta = await sharp(out, { failOnError: false }).metadata();
    const width = Number(meta.width || 0);
    const height = Number(meta.height || 0);
    if (!width || !height) {
      throw new Error("invalid_video_reference_metadata");
    }
    if (Math.max(width, height) > WORKFLOW_VIDEO_REF_MAX_EDGE) {
      throw new Error(`video_reference_edge_exceeds_${WORKFLOW_VIDEO_REF_MAX_EDGE}`);
    }
    if (out.length > 10 * 1024 * 1024) {
      throw new Error("image_too_large_after_compress");
    }
  }

  const blob = await put(`refs/${Date.now()}-${safeName}.${ext}`, out, {
    access: "public",
    contentType,
  });
  return buildBlobMediaUrlFromPath(s(blob.pathname).trim());
}

async function uploadWorkflowImagesToBlob(imageUrls: string[], filenameBase: string) {
  const urls = Array.isArray(imageUrls) ? imageUrls.map((url) => s(url).trim()).filter(Boolean) : [];
  const uploaded: string[] = [];
  for (let i = 0; i < urls.length; i += 1) {
    uploaded.push(await uploadWorkflowImageToBlob(urls[i], `${filenameBase}-${i + 1}`));
  }
  return uploaded;
}

async function uploadWorkflowAudioToBlob(sourceUrl: string, filenameBase = "workflow-audio") {
  const target = s(sourceUrl).trim();
  if (!target) throw new Error("missing_audio_url");

  const resp = await fetch(target, {
    redirect: "follow",
    headers: { "User-Agent": "mvstudiopro/1.0 (+audio-fetch)" },
  });
  if (!resp.ok) throw new Error(`audio_fetch_failed:${resp.status}`);

  const buffer = Buffer.from(await resp.arrayBuffer());
  if (!buffer.length) throw new Error("empty_audio");
  if (buffer.length > 30 * 1024 * 1024) throw new Error("audio_too_large");

  const contentType = s(resp.headers.get("content-type")).trim() || "audio/mpeg";
  const ext =
    /audio\/wav/i.test(contentType) ? "wav" :
    /audio\/ogg/i.test(contentType) ? "ogg" :
    /audio\/mpeg|audio\/mp3/i.test(contentType) ? "mp3" :
    "mp3";
  const safeName = filenameBase.replace(/[^a-zA-Z0-9_-]+/g, "-") || "workflow-audio";
  const blob = await put(`music/${Date.now()}-${safeName}.${ext}`, buffer, {
    access: "public",
    contentType,
  });
  return buildBlobMediaUrlFromPath(s(blob.pathname).trim());
}

function computeScaledSize(w0:number,h0:number,maxEdge:number){
  const m = Math.max(w0,h0);
  const scale = m <= maxEdge ? 1 : maxEdge / m;
  return { w: Math.max(1, Math.round(w0*scale)), h: Math.max(1, Math.round(h0*scale)) };
}

async function klingGenerateSceneBackground(klingBase:string, imageToken:string, prompt:string): Promise<Buffer> {
  const cometKey = getCometApiKey();
  const useComet = Boolean(cometKey);
  const baseUrl = useComet ? `${getCometApiBaseUrl()}/v1` : `${klingBase}/v1`;
  const headers = useComet
    ? { "Authorization":"Bearer "+cometKey, "Content-Type":"application/json", "Accept":"application/json" }
    : { "Authorization":"Bearer "+imageToken, "Content-Type":"application/json", "Accept":"application/json" };
  const body = useComet
    ? { model: "nano-banana-pro", prompt, size: "1280x720", n: 1 }
    : { prompt, n: 1, image_size: "1024x576" };
  const r = await fetchJson(`${baseUrl}/images/generations`,{
    method:"POST",
    headers,
    body: JSON.stringify(body)
  });
  if(!r.ok) throw new Error(`kling_image_generation_failed:${r.status}`);
  const sceneUrl = r.json?.data?.[0]?.url || r.json?.data?.[0]?.image_url || "";
  if(!sceneUrl) throw new Error("kling_image_no_url");
  const img = await fetch(sceneUrl, { redirect:"follow", headers:{ "User-Agent":"mvstudiopro/1.0 (+scene)" }});
  if(!img.ok) throw new Error(`scene_download_failed:${img.status}`);
  const buf = Buffer.from(await img.arrayBuffer());
  if(!buf.length) throw new Error("scene_empty");
  return buf;
}

async function buildFirstFrameJpeg(input: Buffer, prompt: string, klingBase: string, imageToken: string) {
  const meta = await sharp(input, { failOnError: false }).metadata();
  const w0 = meta.width || 0;
  const h0 = meta.height || 0;
  if (!w0 || !h0) throw new Error("invalid_image_metadata");
  if (w0 < 300 || h0 < 300) throw new Error(`image_too_small:${w0}x${h0}`);

  const { w, h } = computeScaledSize(w0, h0, 1280);
  const hasAlpha = Boolean(meta.hasAlpha);

  if (hasAlpha) {
    // Compose first frame:
    // 1) generate a background scene via Kling Image (no people)
    // 2) composite transparent PNG foreground onto the scene
    const bgPrompt = `${prompt}\n\nbackground scene only, no people, no characters, no person, no human, no face`;
    const bgBuf = await klingGenerateSceneBackground(klingBase, imageToken, bgPrompt);

    const bg = await sharp(bgBuf, { failOnError: false })
      .resize(w, h, { fit: "cover" })
      .toBuffer();

    const fg = await sharp(input, { failOnError: false })
      .resize(w, h, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 }, withoutEnlargement: true })
      .png()
      .toBuffer();

    const jpeg = await sharp(bg, { failOnError: false })
      .composite([{ input: fg }])
      .jpeg({ quality: 92, mozjpeg: true })
      .toBuffer();

    return { jpeg, bytes: jpeg.length };
  }

  const jpeg = await sharp(input, { failOnError: false })
    .resize({ width: 1280, height: 1280, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 90, mozjpeg: true })
    .toBuffer();
  return { jpeg, bytes: jpeg.length };
}

async function createKlingI2VTask(
  klingBase: string,
  videoToken: string,
  imageToken: string,
  imageUrl: string,
  prompt: string,
  model: string,
  duration = "5"
) {
  const { buffer: buf } = await fetchImageAsset(imageUrl);
  const first = await buildFirstFrameJpeg(buf, prompt, klingBase, imageToken);
  const cometKey = getCometApiKey();
  const useComet = Boolean(cometKey);
  const baseUrl = useComet ? `${getCometApiBaseUrl()}/kling/v1` : `${klingBase}/v1`;
  const headers = useComet
    ? { Authorization: "Bearer " + cometKey, "Content-Type": "application/json", Accept: "application/json" }
    : { Authorization: "Bearer " + videoToken, "Content-Type": "application/json", Accept: "application/json" };
  const r = await fetchJson(`${baseUrl}/videos/image2video`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model_name: model || "kling-v2-6",
      image: first.jpeg.toString("base64"),
      prompt,
      duration,
      mode: "pro",
      sound: "off",
    }),
  });
  return { taskId: r.json?.data?.task_id || null, raw: r };
}

async function pollKlingI2VTask(klingBase: string, videoToken: string, taskId: string, timeoutMs = 240_000) {
  const pollMs = 5_000;
  const startedAt = Date.now();
  const cometKey = getCometApiKey();
  const useComet = Boolean(cometKey);
  const baseUrl = useComet ? `${getCometApiBaseUrl()}/kling/v1` : `${klingBase}/v1`;
  const headers = useComet
    ? { Authorization: "Bearer " + cometKey, Accept: "application/json" }
    : { Authorization: "Bearer " + videoToken, Accept: "application/json" };
  while (Date.now() - startedAt < timeoutMs) {
    await new Promise((resolve) => setTimeout(resolve, pollMs));
    const r = await fetchJson(`${baseUrl}/videos/image2video/${encodeURIComponent(taskId)}`, {
      method: "GET",
      headers,
    });
    const taskStatus = s(r.json?.data?.task_status || "");
    if (taskStatus === "succeed") {
      const videoUrl = r.json?.data?.task_result?.videos?.[0]?.url || null;
      if (videoUrl) return { ok: true, videoUrl };
      return { ok: false, error: "kling succeeded without video url" };
    }
    if (taskStatus === "failed") {
      return { ok: false, error: s(r.json?.data?.task_status_msg || "kling generation failed") };
    }
  }
  return { ok: false, error: "kling generation timeout" };
}

async function createKlingT2VTask(klingBase: string, videoToken: string, prompt: string, model: string) {
  const cometKey = getCometApiKey();
  const useComet = Boolean(cometKey);
  const baseUrl = useComet ? `${getCometApiBaseUrl()}/kling/v1` : `${klingBase}/v1`;
  const headers = useComet
    ? { Authorization: "Bearer " + cometKey, "Content-Type": "application/json", Accept: "application/json" }
    : { Authorization: "Bearer " + videoToken, "Content-Type": "application/json", Accept: "application/json" };
  const r = await fetchJson(`${baseUrl}/videos/text2video`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model_name: model || "kling-v2-6",
      prompt,
      duration: "5",
      mode: "pro",
      aspect_ratio: "16:9",
      sound: "off",
    }),
  });
  return { taskId: r.json?.data?.task_id || null, raw: r };
}

async function pollKlingT2VTask(klingBase: string, videoToken: string, taskId: string, timeoutMs = 240_000) {
  const pollMs = 5_000;
  const startedAt = Date.now();
  const cometKey = getCometApiKey();
  const useComet = Boolean(cometKey);
  const baseUrl = useComet ? `${getCometApiBaseUrl()}/kling/v1` : `${klingBase}/v1`;
  const headers = useComet
    ? { Authorization: "Bearer " + cometKey, Accept: "application/json" }
    : { Authorization: "Bearer " + videoToken, Accept: "application/json" };
  while (Date.now() - startedAt < timeoutMs) {
    await new Promise((resolve) => setTimeout(resolve, pollMs));
    const r = await fetchJson(`${baseUrl}/videos/text2video/${encodeURIComponent(taskId)}`, {
      method: "GET",
      headers,
    });
    const taskStatus = s(r.json?.data?.task_status || "");
    if (taskStatus === "succeed") {
      const videoUrl = r.json?.data?.task_result?.videos?.[0]?.url || null;
      if (videoUrl) return { ok: true, videoUrl };
      return { ok: false, error: "kling succeeded without video url" };
    }
    if (taskStatus === "failed") {
      return { ok: false, error: s(r.json?.data?.task_status_msg || "kling generation failed") };
    }
  }
  return { ok: false, error: "kling generation timeout" };
}

async function generateSceneVoice(input: { dialogueText: string; voicePrompt?: string; voice?: string; voiceType?: string; voiceStyle?: string }) {
  try {
    const synthesized = await synthesizeVoiceAudio(input);
    if (!synthesized.audioBuffer.length) {
      return {
        voiceProvider: synthesized.provider,
        voiceModel: synthesized.model,
        voiceVoice: synthesized.voice,
        voiceUrl: "",
        voiceIsFallback: true,
        voiceErrorMessage: synthesized.errorMessage,
      };
    }

    const blobKey = `voices/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${synthesized.extension}`;
    const blob = await put(blobKey, synthesized.audioBuffer, {
      access: "public",
      contentType: synthesized.contentType,
    });

    return {
      voiceProvider: synthesized.provider,
      voiceModel: synthesized.model,
      voiceVoice: synthesized.voice,
      voiceUrl: buildBlobMediaUrlFromPath(s(blob.pathname).trim()),
      voiceIsFallback: synthesized.isFallback,
      voiceErrorMessage: "",
    };
  } catch (error: any) {
    return {
      voiceProvider: "vertex" as const,
      voiceModel: s(process.env.VERTEX_TTS_MODEL || "gemini-2.5-flash-preview-tts") as string,
      voiceVoice: s(process.env.VERTEX_TTS_VOICE_FEMALE || "Kore") as string,
      voiceUrl: "",
      voiceIsFallback: true,
      voiceErrorMessage: error?.message || String(error),
    };
  }
}

type WorkflowStoryboardScene = {
  sceneIndex: number;
  sceneTitle?: string;
  scenePrompt: string;
  primarySubject?: string;
  voiceover?: string;
  voiceType?: string;
  voiceStyle?: string;
  environment?: string;
  character?: string;
  duration: number;
  camera: string;
  mood: string;
  lighting?: string;
  action?: string;
  renderStillNeeded?: boolean;
  renderStillPrompt?: string;
};

type WorkflowStoryboardImageItem = {
  sceneIndex: number;
  images: string[];
  imageUrls?: string[];
  characterImages?: string[];
  characterImageUrl?: string;
  sceneImages?: string[];
  sceneImageUrls?: string[];
  selectedSceneImageUrl?: string;
  renderStillImageUrl?: string;
  renderStillPrompt?: string;
  prompt?: string;
  duration?: number;
  sceneVideoUrl?: string;
  sceneVoiceUrl?: string;
  sceneVoicePrompt?: string;
  sceneVoiceType?: string;
  sceneVoiceStyle?: string;
  sceneVoiceVoice?: string;
  characterLocked?: boolean;
  referenceCharacterUrl?: string;
  characterPngUrl?: string;
  backgroundStatus?: string;
};

function upsertStoryboardImageItem(
  currentItems: any[],
  sceneIndex: number,
  buildNext: (existing: any) => WorkflowStoryboardImageItem,
) {
  const current = Array.isArray(currentItems) ? currentItems : [];
  const existing = current.find((item: any) => Number(item?.sceneIndex) === sceneIndex) || null;
  const nextItem = buildNext(existing);
  const next = current.some((item: any) => Number(item?.sceneIndex) === sceneIndex)
    ? current.map((item: any) => (Number(item?.sceneIndex) === sceneIndex ? nextItem : item))
    : [...current, nextItem];
  return next.sort((a: any, b: any) => Number(a?.sceneIndex || 0) - Number(b?.sceneIndex || 0));
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeWorkflowForResponse(input: any, fallbackId = "") {
  const workflowId = s(input?.workflowId || fallbackId).trim();
  if (!input) {
    return {
      workflowId,
      status: "not_found",
      currentStep: "input",
      outputs: {},
    };
  }
  return {
    workflowId,
    status: s(input?.status).trim() || (workflowId ? "running" : "not_found"),
    currentStep: s(input?.currentStep).trim() || "input",
    outputs: input?.outputs && typeof input.outputs === "object" ? input.outputs : {},
  };
}

function readWorkflow(workflowId: string, fallbackWorkflow?: any): any {
  const id = s(workflowId || fallbackWorkflow?.workflowId).trim();
  if (!id) throw new Error("workflowId is required");
  const task = getCoreWorkflow(id);
  if (task) return task;

  if (fallbackWorkflow && typeof fallbackWorkflow === "object") {
    const rebuilt = {
      ...fallbackWorkflow,
      workflowId: id,
      createdAt: Number(fallbackWorkflow.createdAt || Date.now()),
      updatedAt: Date.now(),
      status: s(fallbackWorkflow.status).trim() || "running",
      currentStep: s(fallbackWorkflow.currentStep).trim() || "input",
      outputs: fallbackWorkflow.outputs && typeof fallbackWorkflow.outputs === "object" ? fallbackWorkflow.outputs : {},
    } as WorkflowTask;
    saveCoreWorkflow(rebuilt);
    return rebuilt;
  }

  throw new Error("workflow not found");
}

function saveWorkflowPatch(task: any, patch: { currentStep?: string; status?: string; outputs?: Record<string, any> }) {
  const next = {
    ...task,
    updatedAt: Date.now(),
    currentStep: (patch.currentStep || task.currentStep) as any,
    status: (patch.status || task.status) as any,
    outputs: {
      ...(task.outputs || {}),
      ...(patch.outputs || {}),
    },
  } as WorkflowTask;
  saveCoreWorkflow(next);
  return next;
}

function normalizeStoryboardScene(input: any, fallbackIndex: number, fallbackDuration = 5): WorkflowStoryboardScene {
  return {
    sceneIndex: Number(input?.sceneIndex || fallbackIndex),
    sceneTitle: s(input?.sceneTitle || `Scene ${fallbackIndex}`).trim(),
    scenePrompt: s(input?.scenePrompt).trim(),
    primarySubject: s(input?.primarySubject || input?.character).trim(),
    voiceover: s(input?.voiceover || input?.scenePrompt).trim(),
    voiceType: s(input?.voiceType || "female").trim() || "female",
    voiceStyle: s(input?.voiceStyle || "").trim(),
    environment: s(input?.environment || "cinematic environment").trim(),
    character: s(input?.character || "same main character identity").trim(),
    duration: Number(input?.duration || 0) || fallbackDuration,
    camera: s(input?.camera || "medium").trim() || "medium",
    mood: s(input?.mood || "cinematic").trim() || "cinematic",
    lighting: s(input?.lighting || "dramatic lighting").trim() || "dramatic lighting",
    action: s(input?.action || "character-driven cinematic action").trim() || "character-driven cinematic action",
    renderStillNeeded: Boolean(input?.renderStillNeeded),
    renderStillPrompt: s(input?.renderStillPrompt || input?.scenePrompt).trim(),
  };
}

function getStoryboardDraftFromBody(workflow: any, body: any) {
  const scenesInput = Array.isArray(body?.storyboard) ? body.storyboard : workflow?.outputs?.storyboard;
  return Array.isArray(scenesInput)
    ? scenesInput.map((scene: any, idx: number) =>
        normalizeStoryboardScene(scene, idx + 1, Number(workflow?.outputs?.sceneDuration || 0) || 8),
      )
    : [];
}

function getSceneCharacterImages(item: any): string[] {
  const explicit = Array.isArray(item?.characterImages)
    ? item.characterImages
    : [item?.characterImageUrl || item?.characterPngUrl || item?.referenceCharacterUrl].filter(Boolean);
  const normalized = explicit.map((value: any) => s(value).trim()).filter(Boolean);
  if (normalized.length) return normalized.slice(0, 1);

  const legacy = Array.isArray(item?.imageUrls)
    ? item.imageUrls
    : Array.isArray(item?.images)
      ? item.images
      : [];
  return legacy.map((value: any) => s(value).trim()).filter(Boolean).slice(0, 1);
}

function getSceneEnvironmentImages(item: any): string[] {
  const selected = s(item?.selectedSceneImageUrl).trim();
  const explicit = Array.isArray(item?.sceneImageUrls)
    ? item.sceneImageUrls
    : Array.isArray(item?.sceneImages)
      ? item.sceneImages
      : [];
  const normalized = explicit.map((value: any) => s(value).trim()).filter(Boolean);
  if (normalized.length) {
    const ordered = selected && normalized.includes(selected)
      ? [selected, ...normalized.filter((value: string) => value !== selected)]
      : normalized;
    return ordered.slice(0, 1);
  }

  const legacy = Array.isArray(item?.imageUrls)
    ? item.imageUrls
    : Array.isArray(item?.images)
      ? item.images
      : [];
  const normalizedLegacy = legacy.map((value: any) => s(value).trim()).filter(Boolean).slice(1, 2);
  if (selected && normalizedLegacy.includes(selected)) {
    return [selected, ...normalizedLegacy.filter((value: string) => value !== selected)].slice(0, 1);
  }
  return normalizedLegacy;
}

function buildSceneAssetBundle(existing: any, sceneIndex: number, patch: Record<string, any>) {
  const nextCharacterImages = Array.isArray(patch.characterImages)
    ? patch.characterImages.map((value: any) => s(value).trim()).filter(Boolean).slice(0, 1)
    : getSceneCharacterImages(existing);
  const nextSceneImages = Array.isArray(patch.sceneImages)
    ? patch.sceneImages.map((value: any) => s(value).trim()).filter(Boolean).slice(0, 1)
    : getSceneEnvironmentImages(existing);
  const combinedImages = [...nextSceneImages, ...nextCharacterImages].filter(Boolean);

  return {
    ...(existing || {}),
    ...patch,
    sceneIndex,
    characterImages: nextCharacterImages,
    characterImageUrl: nextCharacterImages[0] || "",
    sceneImages: nextSceneImages,
    sceneImageUrls: nextSceneImages,
    selectedSceneImageUrl: s(patch.selectedSceneImageUrl ?? existing?.selectedSceneImageUrl).trim() || nextSceneImages[0] || "",
    images: combinedImages,
    imageUrls: combinedImages,
    renderStillImageUrl: s(patch.renderStillImageUrl ?? existing?.renderStillImageUrl).trim(),
    renderStillPrompt: s(patch.renderStillPrompt ?? existing?.renderStillPrompt).trim(),
    sceneVoiceUrl: s(patch.sceneVoiceUrl ?? existing?.sceneVoiceUrl).trim(),
    sceneVoicePrompt: s(patch.sceneVoicePrompt ?? existing?.sceneVoicePrompt).trim(),
    sceneVoiceType: s(patch.sceneVoiceType ?? existing?.sceneVoiceType).trim(),
    sceneVoiceStyle: s(patch.sceneVoiceStyle ?? existing?.sceneVoiceStyle).trim(),
    sceneVoiceVoice: s(patch.sceneVoiceVoice ?? existing?.sceneVoiceVoice).trim(),
  } as WorkflowStoryboardImageItem;
}

function buildCharacterReferenceImagePrompt(scene: any, lockedCharacterPrompt?: string) {
  const parts = [
    "单人角色参考图。只生成一名人物，不要第二个人，不要群像，不要多人同框。",
    "人物主体完整清晰，适合作为后续 reference-to-video 的人物参考图。",
    "背景保持干净简洁，避免复杂场景和额外角色。",
  ];
  const identity = s(lockedCharacterPrompt).trim() || s(scene?.character).trim();
  const primarySubject = s(scene?.primarySubject).trim();
  if (primarySubject) parts.push(`主要人物：${primarySubject}`);
  if (identity) parts.push(`人物设定：${identity}`);
  if (s(scene?.scenePrompt).trim()) parts.push(`镜头对应情境：${s(scene.scenePrompt).trim()}`);
  if (s(scene?.action).trim()) parts.push(`人物动作：${s(scene.action).trim()}`);
  if (s(scene?.mood).trim()) parts.push(`情绪：${s(scene.mood).trim()}`);
  if (s(scene?.lighting).trim()) parts.push(`光影：${s(scene.lighting).trim()}`);
  return parts.join(" ");
}

function buildEnvironmentReferenceImagePrompt(scene: any) {
  const parts = [
    "场景环境参考图。不要出现任何人物、人脸、肢体、剪影或倒影。",
    "只保留环境、道具、动物或其他物体，适合作为后续 reference-to-video 的场景参考图。",
  ];
  if (Boolean(scene?.renderStillNeeded)) parts.push("如果原场景有人物互动，也不要把人物画进这张场景图。");
  if (s(scene?.environment).trim()) parts.push(`环境：${s(scene.environment).trim()}`);
  if (s(scene?.scenePrompt).trim()) parts.push(`场景描述：${s(scene.scenePrompt).trim()}`);
  if (s(scene?.camera).trim()) parts.push(`镜头：${s(scene.camera).trim()}`);
  if (s(scene?.mood).trim()) parts.push(`氛围：${s(scene.mood).trim()}`);
  if (s(scene?.lighting).trim()) parts.push(`光影：${s(scene.lighting).trim()}`);
  if (s(scene?.action).trim()) parts.push(`动作感：${s(scene.action).trim()}`);
  return parts.join(" ");
}

async function generateSceneCharacterImages(scene: any, workflow: any, warnings?: string[]) {
  const lockedCharacterPrompt = s(workflow.outputs?.lockedCharacterPrompt).trim();
  const characterPrompt = buildCharacterReferenceImagePrompt(scene, lockedCharacterPrompt || undefined);
  try {
    const characterGenerated = await generateImageWithBanana({
      prompt: characterPrompt,
      numImages: 1,
      aspectRatio: "9:16",
      imageSize: "1024x1536",
    });
    return await uploadWorkflowImagesToBlob(
      (characterGenerated.imageUrls || []).slice(0, 1),
      `storyboard-scene-${scene.sceneIndex}-character`,
    );
  } catch (error: any) {
    warnings?.push(`scene ${scene.sceneIndex} character image failed: ${error?.message || String(error)}`);
    return [];
  }
}

async function generateSceneEnvironmentImages(scene: any, warnings?: string[]) {
  const environmentPrompt = buildEnvironmentReferenceImagePrompt(scene);
  try {
    const environmentGenerated = await generateImageWithBanana({
      prompt: environmentPrompt,
      numImages: 1,
      aspectRatio: "16:9",
      imageSize: "1536x864",
    });
    return await uploadWorkflowImagesToBlob(
      (environmentGenerated.imageUrls || []).slice(0, 1),
      `storyboard-scene-${scene.sceneIndex}-scene`,
    );
  } catch (error: any) {
    warnings?.push(`scene ${scene.sceneIndex} scene image failed: ${error?.message || String(error)}`);
    return [];
  }
}

async function generateSceneAssetImages(scene: any, workflow: any) {
  const warnings: string[] = [];
  const [characterImages, sceneImages] = await Promise.all([
    generateSceneCharacterImages(scene, workflow, warnings),
    generateSceneEnvironmentImages(scene, warnings),
  ]);
  return { characterImages, sceneImages, warnings };
}

function sceneNeedsRenderStill(scene: any) {
  return Boolean(scene?.renderStillNeeded);
}

function buildRenderStillPrompt(scene: any, customPrompt?: string) {
  const manual = s(customPrompt).trim();
  if (manual) return manual;
  const parts = [
    "电影感多人静态展示图",
    "高质量影视级画面",
    "用于最终 render 阶段的静态插帧，不用于 AI 视频生成",
    s(scene?.renderStillPrompt || scene?.scenePrompt).trim(),
    s(scene?.environment).trim() ? `环境：${s(scene?.environment).trim()}` : "",
    s(scene?.camera).trim() ? `镜头：${s(scene?.camera).trim()}` : "",
    s(scene?.lighting).trim() ? `光影：${s(scene?.lighting).trim()}` : "",
    s(scene?.mood).trim() ? `情绪：${s(scene?.mood).trim()}` : "",
  ].filter(Boolean);
  return parts.join("，");
}

function buildStoryboardFromScript(input: {
  script: string;
  prompt?: string;
  targetScenes?: number;
  sceneDuration?: number;
}) {
  const script = s(input.script).trim();
  const prompt = s(input.prompt).trim();
  const rawLines = script
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
  const desiredScenes = Math.min(12, Math.max(1, Number(input.targetScenes || 0) || rawLines.length || 1));
  const fallbackDuration = Math.max(1, Number(input.sceneDuration || 0) || 5);
  const lines = rawLines.length > 0 ? rawLines : [prompt || "cinematic scene"];
  const out: WorkflowStoryboardScene[] = [];
  for (let i = 0; i < desiredScenes; i += 1) {
    const line = lines[i % lines.length];
    out.push({
      sceneIndex: i + 1,
      scenePrompt: line,
      duration: fallbackDuration,
      camera: i % 2 === 0 ? "medium" : "wide",
      mood: "cinematic",
    });
  }
  return out;
}

async function callGoogleGateway(payload: Record<string, any>) {
  const mod = await import("./google.js");
  const handler = mod.default;
  const req: any = { method: "POST", body: payload, query: {}, headers: { "content-type": "application/json" } };
  const res: any = {
    statusCode: 200,
    body: undefined,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(data: any) {
      this.body = data;
      return this;
    },
  };
  await handler(req, res);
  return { statusCode: res.statusCode, ...(res.body || {}) };
}

function extractGoogleText(raw: any): string {
  return (
    raw?.candidates?.[0]?.content?.parts?.map((p: any) => p?.text || "").join("\n").trim() ||
    ""
  );
}

function stripJsonFence(text: string) {
  const src = s(text).trim();
  if (!src.startsWith("```")) return src;
  return src
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

function sanitizeScenePrompt(value: any, sceneIndex: number, topic: string) {
  const cleaned = s(value)
    .replace(/^#{1,6}\s*/gm, "")
    .replace(/^[-*]\s+/gm, "")
    .replace(/^---+$/gm, "")
    .replace(/\r/g, "")
    .trim();
  if (!cleaned) return `Scene ${sceneIndex}: ${topic}，电影感镜头推进。`;
  return cleaned;
}

function simplifySceneVideoPrompt(scene: any) {
  const source = s(scene?.scenePrompt || scene?.prompt).trim();
  const firstSentence = source.split(/[。！？!?\n]/).map((part) => part.trim()).filter(Boolean)[0] || source;
  const compact = firstSentence.replace(/\s+/g, " ").trim();
  return compact.slice(0, 120);
}

function buildSceneVoiceText(scene: any, overrideText?: string) {
  const manual = s(overrideText).trim();
  if (manual) return manual;
  return s(scene?.voiceover || scene?.scenePrompt || scene?.prompt).trim();
}

function mapSceneVoiceTypeToVoice(voiceType: string) {
  const normalized = s(voiceType).trim().toLowerCase();
  if (normalized === "male") return "onyx";
  if (normalized === "cartoon") return "echo";
  return "shimmer";
}

function buildSceneVoiceStyleText(scene: any, overrideStyle?: string) {
  const voiceType = s(scene?.voiceType || "female").trim() || "female";
  const baseStyle = s(overrideStyle || scene?.voiceStyle).trim();
  const descriptors = [
    `旁白角色类型：${voiceType}`,
    baseStyle ? `情绪风格：${baseStyle}` : "",
    voiceType === "male" ? "音色：成年男性旁白，低沉、有力、克制，明确避免女性音色" : "",
    voiceType === "cartoon" ? "音色：夸张卡通感，轻快、明亮、活泼，非写实播报腔" : "",
    voiceType === "female" ? "音色：成年女性旁白，明亮、柔和、带电影感，明确避免男性低沉音色" : "",
  ].filter(Boolean);
  return descriptors.join("，");
}

function truncateText(value: string, maxLength: number) {
  const trimmed = s(value).replace(/\s+/g, " ").trim();
  if (!trimmed) return "";
  if (trimmed.length <= maxLength) return trimmed;
  return `${trimmed.slice(0, Math.max(0, maxLength - 1)).trim()}…`;
}

function deriveMusicSeedFromStoryboard(storyboard: any[], fallbackScript: string) {
  const combined = [
    ...(Array.isArray(storyboard) ? storyboard : []).slice(0, 4).map((scene: any) => [s(scene?.scenePrompt), s(scene?.mood), s(scene?.lighting)].join(" ")),
    s(fallbackScript).trim(),
  ].join(" ");
  const style =
    /(间谍|特工|潜行|追逐|杀手)/.test(combined) ? "间谍电影风格" :
    /(拉丁|热带|舞蹈|海边)/.test(combined) ? "拉丁电影风格" :
    "电影配乐";
  const mood =
    /(紧张|惊险|悬疑|危机|追逐)/.test(combined) ? "紧张悬疑" :
    /(浪漫|温柔|治愈)/.test(combined) ? "温柔抒情" :
    /(悲伤|孤独|诀别)/.test(combined) ? "伤感克制" :
    "电影感推进";
  const instrumentation =
    /(紧张|惊险|悬疑|危机|追逐)/.test(combined)
      ? "管弦乐与电子脉冲"
      : "弦乐与钢琴";
  const lead =
    /(拉丁|热带)/.test(combined) ? "拉丁打击乐主律动" :
    /(间谍|特工|潜行|追逐|杀手)/.test(combined) ? "低音弦乐与钢琴主旋律" :
    "钢琴主旋律";
  return truncateText(`${style}，${mood}，${instrumentation}，${lead}，纯音乐，无人声。`, 100);
}

/** Nuro GET /task 常為扁平欄位；轉成與 Sonic `data[]` clip 相容，前端與 jobs runner 無需改動 */
function normalizeNuroPollJson(json: any): any {
  if (!json || typeof json !== "object") return json;
  if (Array.isArray(json.data) && json.data.length) return json;
  const status = json.status ?? json.state;
  const audio = s(json.audio_url || json.audioUrl).trim();
  const tid = s(json.task_id || json.taskId).trim();
  if (!audio && !s(status).trim() && !tid) return json;
  return {
    ...json,
    data: [
      {
        ...json,
        id: tid || 0,
        clip_id: tid || 0,
        state: status,
        status,
        audio_url: audio || json.audio_url || json.audioUrl,
      },
    ],
  };
}

function extractMusicUrlFromPayload(payload: any): string {
  const candidates: string[] = [];
  const seen = new Set<any>();
  const visit = (value: any) => {
    if (!value || seen.has(value)) return;
    if (typeof value !== "object") return;
    seen.add(value);
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    const localCandidates = [
      value.audio_url,
      value.audioUrl,
      value.music_url,
      value.musicUrl,
      value.stream_url,
      value.streamUrl,
      value.download_url,
      value.downloadUrl,
      value.url,
    ];
    for (const candidate of localCandidates) {
      const normalized = s(candidate).trim();
      if (normalized) candidates.push(normalized);
    }
    Object.values(value).forEach(visit);
  };
  visit(payload);
  return candidates.find((candidate) => /^https?:\/\//i.test(candidate)) || "";
}

function deriveMusicProvider(payload: any) {
  const text = JSON.stringify(payload || {}).toLowerCase();
  if (text.includes("udio")) return "udio";
  if (text.includes("suno")) return "suno";
  return "aimusic";
}

function normalizeMusicProvider(value: any) {
  const provider = s(value).trim().toLowerCase();
  return provider === "udio" ? "udio" : "suno";
}

function deriveMusicError(status: string, payload: any) {
  const source = payload?.data || payload?.result || payload || {};
  return (
    s(source?.error_message).trim() ||
    s(source?.errorMessage).trim() ||
    s(source?.message).trim() ||
    s(source?.error).trim() ||
    status
  );
}

function getBlobPathname(url: string) {
  try {
    const parsed = new URL(url);
    return parsed.pathname.replace(/^\/+/, "");
  } catch {
    return s(url).replace(/^\/+/, "").trim();
  }
}

function getPublicAssetBaseUrl() {
  return s(process.env.OAUTH_SERVER_URL).trim() || "https://mvstudiopro.com";
}

/**
 * 取当前登录用户；无 cookie / 校验失败一律返回 null（不抛），供各 op 做登录闸门。
 *
 * `sdk.authenticateRequest` 在缺 cookie 时是 **throw ForbiddenError**（不是返回 null），
 * 所以这里必须包 try/catch，否则未登录请求会变成 500。
 */
async function resolveJobUser(
  req: VercelRequest,
): Promise<{ userId: number; role: string } | null> {
  try {
    const { sdk } = await import("../server/_core/sdk.js");
    const user = await sdk.authenticateRequest(req as any, { silentMissing: true });
    const userId = Number((user as any)?.id);
    if (!Number.isFinite(userId) || userId <= 0) return null;
    return { userId, role: String((user as any)?.role || "") };
  } catch {
    return null;
  }
}

type PreparedManhuaPilot = Awaited<
  ReturnType<typeof import("../server/services/manhuaPilotReview.js")["prepareManhuaPilotSubmission"]>
>;

async function prepareManhuaPilotForVideo(input: {
  userId: number;
  raw: unknown;
  actualVideoModel: string;
  durationSec: number;
}): Promise<PreparedManhuaPilot> {
  const { prepareManhuaPilotSubmission } = await import(
    "../server/services/manhuaPilotReview.js"
  );
  return prepareManhuaPilotSubmission({
    userId: input.userId,
    submissionRaw: input.raw,
    actualVideoModel: input.actualVideoModel,
    durationSec: input.durationSec,
  });
}

function assertManhuaPilotMetadataPresent(
  raw: unknown,
  episodeIndex: unknown,
  clipIndex: unknown,
): void {
  const looksLikeManhuaClip = Number(episodeIndex) > 0 || Number(clipIndex) > 0;
  if (looksLikeManhuaClip && raw == null) {
    throw new Error("当前漫剧成片请求缺少试片审核身份，请刷新页面后重试");
  }
}

/**
 * D 线（0915）：建单前的意图裁决，**扣费之前**调用，七个建单点共用。
 * 决策全部来自 server/services/canvasGenerationIntent.ts；这里只把入参组起来。
 * 摘要由服务端按将要建单的内容字段算（黑名单口径），客户端摘要不作事实。
 */
export async function gateCanvasIntentBeforeCharge(input: {
  userId: number;
  intentId: string;
  operation: string;
  /** 将要传给 createCanvasVideoTask 的内容字段（不含计费/归属/任务号） */
  taskInput: Record<string, unknown>;
}): Promise<{ holderId: string; step: CanvasIntentJobStep; taskId: string }> {
  const m = await import("../server/services/canvasGenerationIntent.js");
  const holderId = m.newCanvasIntentHolderId();
  const decision = await m.acquireCanvasIntent({
    userId: input.userId,
    intentId: input.intentId,
    operation: input.operation,
    requestDigest: m.computeCanvasTaskInputDigest(input.taskInput),
    holderId,
    // 试片 registry 已预留的任务号沿用，不另造第二个号
    reservedTaskId: s(input.taskInput.taskId || "").trim() || undefined,
  });
  const step = m.planCanvasIntentJobStep(decision, input.intentId);
  return { holderId, step, taskId: step.proceed ? step.taskId : "" };
}

/** 裁决要求直接回复时的载荷：existing_task 还原既有任务；其余按 step 给的状态码 */
export async function canvasIntentStepReply(
  step: CanvasIntentJobStep,
  userId: number,
): Promise<{ status: number; body: Record<string, unknown> } | null> {
  if (step.proceed) return null;
  if (step.kind === "reply") return { status: step.status, body: step.body };
  const { peekCanvasVideoTask } = await import("../server/services/canvasVideoTask.js");
  const task = await peekCanvasVideoTask(step.taskId, userId);
  if (!task) {
    // 意图说任务已建、任务记录却不在：不一致，**不新建**，交人核对
    return {
      status: 503,
      body: {
        ok: false,
        code: "intent_unreadable",
        intentId: step.intentId,
        error: "任务记录待核对，已停止重复生成；请稍后刷新状态",
      },
    };
  }
  return {
    status: 200,
    body: {
      ok: true,
      async: true,
      taskId: task.taskId,
      status: task.status,
      videoUrl: task.videoUrl || undefined,
      engine: task.engine,
      provider: "existing",
      creditsUsed: task.creditsCharged,
      intentId: step.intentId,
    },
  };
}

/**
 * 扣费后 / 建单后各记一次阶段，供崩溃恢复凭据。
 *
 * **这是 fencing 点**：阶段推进是带 holderId 的条件 UPDATE。租约过期被别人接管后，
 * 旧执行者迟到的推进影响 0 行 → 返回 false。调用方在 `charged` 这一步拿到 false
 * **必须停下不建单**——扣费本身按 marker 幂等不会双扣，但若旧执行者继续建单/提交上游，
 * 就成了两个执行者各自推进同一次生成。建单点由静态守门保证检查了返回值。
 */
export async function markCanvasIntentStage(input: {
  userId: number;
  intentId: string;
  holderId: string;
  stage: "charged" | "task_created";
  chargeKey?: string;
}): Promise<boolean> {
  const m = await import("../server/services/canvasGenerationIntent.js");
  const out = await m.updateCanvasIntentStage(input).catch(() => null);
  if (!out) {
    console.warn(`[canvasIntent] stage=${input.stage} 未写入（已被接管或存储不可用） intent=${input.intentId}`);
    return false;
  }
  return true;
}

/**
 * 裁决层在扣费前拒绝（409 / 503）时，试片 registry 的 submitting 预留必须释放：
 * 零扣费、零建单，不该留一个两分钟后变 reconcile_manual 的孤儿预留。
 * 202 / 既有任务不释放——那是同一次生成在别处推进。返回最终回复体。
 */
async function releasePilotOnIntentReject(
  prepared: PreparedManhuaPilot,
  userId: number,
  reply: { status: number; body: Record<string, unknown> },
): Promise<Record<string, unknown>> {
  if (reply.body.ok === true) return reply.body;
  const releaseError = await markPreparedManhuaPilotFailed(
    prepared,
    userId,
    `扣费前裁决拒绝：${String(reply.body.error || "")}`,
  );
  return releaseError
    ? { ...reply.body, error: `${String(reply.body.error || "")}；${releaseError}` }
    : reply.body;
}

/**
 * 扣费失败（402 / 403 / 503）后释放占位租约（R1 1464-08）：下一次点击能立刻接管，不用空等 60 秒。
 * 不动 stage / taskId；503 若其实已扣成功，重试时按 marker 幂等命中，不二扣。
 */
export async function releaseCanvasIntentAfterChargeFailure(input: {
  userId: number;
  intentId: string;
  holderId: string;
}): Promise<void> {
  const m = await import("../server/services/canvasGenerationIntent.js");
  await m.releaseCanvasIntentLease(input).catch(() => false);
}

/** 被 fencing 出局时的回复：这次生成已由另一执行者持有，客户端按意图查询即可，不重复扣费 */
function canvasIntentFencedReply(intentId: string): { status: number; body: Record<string, unknown> } {
  return {
    status: 202,
    body: {
      ok: true,
      async: true,
      pending: true,
      intentId,
      status: "creating",
      message: "同一次生成已由另一执行者接管，请稍候查询结果；本次未重复扣费",
    },
  };
}

/**
 * Seedance 2.5 主链是**对象返回**、由 `canvas` / `seedance25` 两个 op 统一落 HTTP。
 * 裁决层的 202「creating」与 fencing 202 必须以 `pending: true + intentId` 原样到达客户端
 * （客户端 `resolvePendingCanvasIntentTaskId` 只认 HTTP 202 或 `pending === true`），
 * 不能被压成 200 无 taskId。既有任务则按主链正常形态回（带 intentId）。
 */
type Seedance25PendingReply = {
  ok: true;
  async: true;
  pending: true;
  intentId: string;
  status: "creating";
  leaseExpiresAt?: string;
  message?: string;
};

function seedance25ReplyFromIntentBody(
  status: number,
  body: Record<string, unknown>,
  shape: { resolution: "480p" | "720p" | "1080p"; duration: number; workMode: string },
):
  | Seedance25PendingReply
  | {
      ok: true;
      async: true;
      taskId: string;
      status: string;
      credits: number;
      resolution: "480p" | "720p" | "1080p";
      duration: number;
      workMode: string;
      videoUrl?: string;
      provider?: string;
      intentId?: string;
      pending?: false;
    } {
  if (status === 202 || body.pending === true) {
    return {
      ok: true,
      async: true,
      pending: true,
      intentId: s(body.intentId || ""),
      status: "creating",
      ...(body.leaseExpiresAt ? { leaseExpiresAt: s(body.leaseExpiresAt) } : {}),
      ...(body.message ? { message: s(body.message) } : {}),
    };
  }
  return {
    ok: true,
    async: true,
    taskId: s(body.taskId || ""),
    status: s(body.status || ""),
    credits: Number(body.creditsUsed) || 0,
    resolution: shape.resolution,
    duration: shape.duration,
    workMode: shape.workMode,
    ...(body.videoUrl ? { videoUrl: s(body.videoUrl) } : {}),
    ...(body.provider ? { provider: s(body.provider) } : {}),
    ...(body.intentId ? { intentId: s(body.intentId) } : {}),
  };
}

/** 两个 op 共用：把 2.5 主链结果落成 HTTP（202 pending 原样透传） */
function sendSeedance25Result(
  res: VercelResponse,
  result: Awaited<ReturnType<typeof runSeedance25EvolinkJob>>,
  version: SeedanceFiveModeJobVersion = "2.5",
) {
  if (!result.ok) {
    return res.status(result.status).json({
      ok: false,
      error: result.error,
      version,
      ...(result.paidOnly ? { paidOnly: true } : {}),
    });
  }
  if (result.pending === true) {
    return res.status(202).json({ ...result, version });
  }
  return res.status(200).json({
    ok: true,
    async: true,
    taskId: result.taskId,
    status: result.status,
    videoUrl: result.videoUrl || undefined,
    version,
    workMode: result.workMode,
    resolution: result.resolution,
    duration: result.duration,
    creditsUsed: result.credits,
    ...(result.intentId ? { intentId: result.intentId } : {}),
  });
}

function manhuaPilotTaskFields(prepared: PreparedManhuaPilot): Record<string, unknown> {
  if (prepared.kind !== "pilot" && prepared.kind !== "full") return {};
  return {
    ...(prepared.kind === "pilot" ? { taskId: prepared.taskId } : {}),
    manhuaPilot: { ...prepared.submission, videoModel: prepared.scope.videoModel },
  };
}

async function markPreparedManhuaPilotFailed(
  prepared: PreparedManhuaPilot,
  userId: number,
  reason: string,
): Promise<string | null> {
  if (prepared.kind !== "pilot") return null;
  const { markManhuaPilotReservationFailed } = await import(
    "../server/services/manhuaPilotReview.js"
  );
  try {
    await markManhuaPilotReservationFailed({
      userId,
      scope: prepared.scope,
      taskId: prepared.taskId,
      reason,
    });
    return null;
  } catch {
    return "试片状态暂未确认，已锁定重复生成；请刷新后核对任务";
  }
}

async function markPreparedManhuaPilotManual(
  prepared: PreparedManhuaPilot,
  userId: number,
  reason: string,
): Promise<string | null> {
  if (prepared.kind !== "pilot") return null;
  const { markManhuaPilotReservationReconcileManual } = await import(
    "../server/services/manhuaPilotReview.js"
  );
  try {
    await markManhuaPilotReservationReconcileManual({
      userId,
      scope: prepared.scope,
      taskId: prepared.taskId,
      reason,
    });
    return null;
  } catch {
    return "试片状态无法持久确认，已停止重复生成；请联系管理员核对任务";
  }
}

async function settlePreparedManhuaPilotChargeFailure(
  prepared: PreparedManhuaPilot,
  userId: number,
  failure: { status: number; error: string },
): Promise<string | null> {
  if ([401, 402, 403].includes(failure.status)) {
    return markPreparedManhuaPilotFailed(prepared, userId, failure.error);
  }
  if (prepared.kind !== "pilot") return null;
  const persistenceError = await markPreparedManhuaPilotManual(
    prepared,
    userId,
    `扣费结果未知：${failure.error}`,
  );
  return persistenceError || "扣费结果待核对，已停止重复生成；请联系管理员核对任务";
}

async function settlePreparedManhuaPilotCreateFailure(
  prepared: PreparedManhuaPilot,
  userId: number,
  reason: string,
): Promise<{ message: string | null; allowRefund: boolean }> {
  if (prepared.kind !== "pilot") return { message: null, allowRefund: true };
  const { peekCanvasVideoTask } = await import("../server/services/canvasVideoTask.js");
  let task: Awaited<ReturnType<typeof peekCanvasVideoTask>>;
  try {
    task = await peekCanvasVideoTask(prepared.taskId, userId);
  } catch {
    const persistenceError = await markPreparedManhuaPilotManual(
      prepared,
      userId,
      "任务持久状态读取失败，提交结果未知",
    );
    return {
      message:
        persistenceError || "任务提交结果待核对，已停止重复生成；请联系管理员核对任务",
      allowRefund: false,
    };
  }
  const definitelyNotSubmitted =
    reason === "paid_job_ledger_register_failed" &&
    task?.status === "failed" &&
      !task.openRouterJobId &&
      !task.pollingUrl &&
      !task.evolinkTaskId &&
      !task.byteplusTaskId &&
      !task.bailianTaskId &&
      !task.wavespeedPredictionId;
  if (definitelyNotSubmitted) {
    return {
      message: await markPreparedManhuaPilotFailed(prepared, userId, reason),
      allowRefund: true,
    };
  }
  const persistenceError = await markPreparedManhuaPilotManual(
    prepared,
    userId,
    `任务提交结果未知：${reason}`,
  );
  return {
    message:
      persistenceError || "任务提交结果待核对，已停止重复生成；请联系管理员核对任务",
    allowRefund: false,
  };
}

async function reconcilePreparedManhuaPilotTask(
  prepared: PreparedManhuaPilot,
  task: import("../server/services/canvasVideoTask.js").CanvasVideoTaskRecord,
): Promise<void> {
  if (prepared.kind !== "pilot") return;
  const { reconcileManhuaPilotTask } = await import(
    "../server/services/manhuaPilotReview.js"
  );
  await reconcileManhuaPilotTask(task).catch(() => {
    console.warn(`[manhuaPilot] registry reconcile failed taskId=${task.taskId}`);
  });
}

async function existingManhuaPilotTaskPayload(prepared: PreparedManhuaPilot, userId: number) {
  if (prepared.kind !== "reuse") return null;
  const { peekCanvasVideoTask } = await import("../server/services/canvasVideoTask.js");
  const task = prepared.review.taskId
    ? await peekCanvasVideoTask(prepared.review.taskId, userId)
    : null;
  return {
    taskId: prepared.review.taskId,
    status: task?.status || (prepared.review.status === "generated" ? "succeeded" : "queued"),
    videoUrl: prepared.review.outputUrl || task?.videoUrl || undefined,
    creditsUsed: task?.creditsCharged || 0,
    missingTask: !task,
  };
}

/**
 * 画布成片扣费：验登录 → 预检余额 → 扣 → 跑 → 失败退回。
 *
 * 此前 `/canvas` 与漫剧编剧室的成片**一分钱不收**（本文件从无扣费、画布前端也没扣），
 * 一集 4–6 段等于白烧上游账单。这里统一收口在服务端，前端绕不过去。
 *
 * - supervisor / admin 免扣（内部验收），与 `server/jobs/runner.ts` 的成长营口径一致。
 * - 自动重试不会重复扣：失败即退回，只有真正出片的那次留下扣款。
 * - 探针请求（`probe=1`）由调用方决定是否走这里，默认不扣。
 */
type CanvasVideoChargeOpts = {
  /** 成片秒数，决定 15 秒档还是加长档 */
  durationSec?: number | null;
  /** 漫剧集号：有值即按整集折算段价 */
  episodeIndex?: unknown;
  /** 账本描述后缀，便于对账 */
  label: string;
  /** 探针请求（`probe=1`）：脚本没有 cookie，既不验登录也不扣费 */
  skipCharge?: boolean;
  /**
   * 客户端幂等键：会以 [chargeKey:…] 埋进扣费描述。重试请求先按标记查账，
   * 查到（上一次扣完费在建任务前崩了）就直接复用那笔扣费，不再扣第二次。
   */
  idempotencyKey?: string;
  /** 输出分辨率：1080p 单价是 720p 的 2.25 倍 */
  resolution?: string | null;
  /**
   * 成片引擎。只有 Mini 草稿档要靠它分流到单独一个价（39 / 整集段 28）；
   * 其余引擎不传也不影响，仍按时长与画质分档。
   */
  videoModel?: string | null;
  /** 代码动画制作沿用 2.5 旧价（见 canvasGenerationPricing 同名字段） */
  freezeSeedance25LegacyPrice?: boolean;
  /** HappyWan 参考视频总秒数（扣费前服务端实测；按同一计价函数加价） */
  referenceVideoSec?: number | null;
  /** 首页照片人物动起来按秒计费；缺省保持原画布分档计费。 */
  pricingMode?: "canvas" | "homePhotoAnimate" | "inkRevisionVideo";
  inkRevisionSlot?: import("../server/services/codeMotionProductionGrant").CodeMotionProductionSlot;
};

/** 只扣费、立刻返回；异步成片用。失败路径由 canvasVideoTask 退款。 */
/** 幂等键 → 扣费标记：进扣费描述（creditTransactions / stripeUsageLogs 均可查） */
function chargeMarkerFor(userId: number, idempotencyKey: string): string {
  const hash = crypto
    .createHash("sha256")
    .update(`${userId}:${idempotencyKey}`)
    .digest("hex")
    .slice(0, 24);
  return `[chargeKey:${hash}]`;
}

/** 查这笔幂等扣费是否已入账（上一次「扣费成功→建任务前」崩溃的补救线） */
async function findPriorChargeByMarker(
  userId: number,
  marker: string,
): Promise<{ credits: number; deduct: PaidJobDeductSnapshot } | null> {
  try {
    const { getDb } = await import("../server/db.js");
    const db = await getDb();
    if (!db) return null;
    const { stripeUsageLogs } = await import("../drizzle/schema.js");
    const { and, eq, like } = await import("drizzle-orm");
    const [row] = await db
      .select({
        creditsCost: stripeUsageLogs.creditsCost,
        metadata: stripeUsageLogs.metadata,
      })
      .from(stripeUsageLogs)
      .where(and(eq(stripeUsageLogs.userId, userId), like(stripeUsageLogs.description, `%${marker}%`)))
      .limit(1);
    if (!row) return null;
    let deduct: PaidJobDeductSnapshot = { source: "personal" };
    try {
      const meta = JSON.parse(String(row.metadata || "{}")) as {
        source?: string;
        teamId?: number;
        memberId?: number;
      };
      if (meta.source === "team" && meta.teamId != null && meta.memberId != null) {
        deduct = { source: "team", teamId: meta.teamId, teamMemberId: meta.memberId };
      }
    } catch {
      // metadata 缺失/损坏按个人来源处理
    }
    return { credits: Math.max(0, Number(row.creditsCost) || 0), deduct };
  } catch (e: any) {
    console.warn(`[chargeCanvasVideoCredits] findPriorChargeByMarker 查询失败：${e?.message}`);
    return null;
  }
}

export async function chargeCanvasVideoCredits(
  req: VercelRequest,
  opts: CanvasVideoChargeOpts,
): Promise<
  | {
      ok: true;
      credits: number;
      userId: number;
      deduct?: PaidJobDeductSnapshot;
      alreadyCharged?: boolean;
      /** 幂等扣费 marker（有 idempotencyKey 时）；创建失败退款用它做稳定 refund jobId */
      chargeKey?: string;
    }
  | { ok: false; status: number; error: string }
> {
  if (opts.skipCharge) {
    const viewer = await resolveJobUser(req);
    return { ok: true, credits: 0, userId: viewer?.userId ?? 0 };
  }
  const viewer = await resolveJobUser(req);
  if (!viewer) return { ok: false, status: 401, error: "请先登录后再生成成片" };

  /**
   * 成片一律限正式会员（用户 2026-08-05 明文：不开放给邀请码用户）。
   * 邀请码兑换的只是积分，plan 仍是 free，有余额也不放行。
   */
  const { resolvePaidVideoAccess } = await import("../shared/paidVideoAccess.js");
  const { getUserPlan } = await import("../server/credits.js");
  const plan = await getUserPlan(viewer.userId).catch(() => "free");
  const access = resolvePaidVideoAccess({ plan: String(plan || "free"), role: viewer.role });
  if (!access.allowed) {
    return { ok: false, status: 403, error: access.message || "成片功能仅向正式会员开放" };
  }

  const episodeIndex = Number(opts.episodeIndex);
  const isEpisodeSegment = Number.isFinite(episodeIndex) && episodeIndex > 0;
  let credits: number;
  if (opts.pricingMode === "inkRevisionVideo") {
    if (!opts.inkRevisionSlot || opts.idempotencyKey!==opts.inkRevisionSlot.requestId) return {ok:false,status:400,error:"局部修改扣费授权不一致"};
    const {codeMotionRevisionCharge}=await import("../server/services/codeMotionRevisionPricing.js");
    credits=await codeMotionRevisionCharge(String(viewer.userId),opts.inkRevisionSlot);
  } else if (opts.pricingMode === "homePhotoAnimate") {
    const {
      HOME_PHOTO_ANIMATE_DEFAULT_RESOLUTION,
      homePhotoAnimateCredits,
      isHomePhotoAnimateDuration,
      isHomePhotoAnimateResolution,
    } = await import("../shared/homePhotoTools.js");
    if (!isHomePhotoAnimateDuration(opts.durationSec)) {
      return { ok: false, status: 400, error: "照片动起来只支持 5、10 或 15 秒" };
    }
    const resolution = isHomePhotoAnimateResolution(opts.resolution)
      ? opts.resolution
      : HOME_PHOTO_ANIMATE_DEFAULT_RESOLUTION;
    credits = homePhotoAnimateCredits(opts.durationSec, resolution);
  } else {
    const { canvasVideoClipCredits } = await import("../shared/canvasGenerationPricing.js");
    credits = canvasVideoClipCredits({
      durationSec: opts.durationSec ?? undefined,
      isEpisodeSegment,
      resolution: opts.resolution ?? undefined,
      videoModel: opts.videoModel ?? undefined,
      freezeSeedance25LegacyPrice: opts.freezeSeedance25LegacyPrice === true,
      referenceVideoSec: opts.referenceVideoSec ?? undefined,
    });
  }

  const idemKey = String(opts.idempotencyKey || "").trim();
  const marker = idemKey ? chargeMarkerFor(viewer.userId, idemKey) : "";
  if (marker) {
    const prior = await findPriorChargeByMarker(viewer.userId, marker);
    if (prior) {
      if (opts.pricingMode === "inkRevisionVideo" && prior.credits !== credits) return {ok:false,status:409,error:"原扣费回执与局部修改报价不一致，请恢复原任务核对"};
      return {
        ok: true,
        credits: prior.credits,
        userId: viewer.userId,
        deduct: prior.deduct,
        alreadyCharged: true,
        chargeKey: marker,
      };
    }
  }

  const { deductCreditsAmount, InsufficientCreditsError } = await import("../server/credits.js");
  try {
    const action = opts.pricingMode === "homePhotoAnimate" ? "homePhotoAnimate" : "canvasVideoClip";
    const out = await deductCreditsAmount(
      viewer.userId,
      credits,
      action,
      marker ? `${opts.label} ${marker}` : opts.label,
      // DB 唯一索引兜底：SELECT-再-扣 的 TOCTOU（旧执行超时未取消 vs 重排执行并跑）
      marker ? { chargeKey: marker } : undefined,
    );
    return {
      ok: true,
      credits: out.cost,
      userId: viewer.userId,
      deduct: {
        source: out.source,
        teamId: "teamId" in out ? out.teamId : undefined,
        teamMemberId: "teamMemberId" in out ? out.teamMemberId : undefined,
      },
      chargeKey: marker || undefined,
    };
  } catch (error) {
    // 只有明确余额不足才回 402；数据库响应异常不证明事务未提交。
    // 不引导充值或直接重试，先核对原扣费记录。
    if (error instanceof InsufficientCreditsError) {
      return {
        ok: false,
        status: 402,
        error: `积分不足：本段成片需要 ${credits} 积分，请补充积分后重试`,
      };
    }
    console.error("[chargeCanvasVideoCredits] deduct result unconfirmed:", error);
    return {
      ok: false,
      status: 503,
      error: "扣费服务响应异常，结果尚未确认，请先核对原任务记录",
    };
  }
}

/**
 * 成片任务「已扣费、创建失败」的统一退款（第七轮 P0·1 重写）。
 * 两段独立处理，禁止一个大 catch：
 *   1) 注册 hold 失败（hold 明确不存在）→ 允许按 deduct 同源直退，
 *      退款认领键 = canonicalRefundKey（与账本同一把）——即使注册"写成功但返回异常"，
 *      之后 reaper 对同一 hold 退款也因同键 DB 唯一认领只会到账一次；
 *   2) hold 已注册、账本退款失败 → 绝不直退，保持 active/refund_pending 交给 reaper 对账。
 * chargeKey 存在时 jobId 稳定：重试复用旧扣费又失败，不会重复退。
 */
export async function refundCanvasChargeOnCreateFail(
  charged: { userId: number; credits: number; deduct?: PaidJobDeductSnapshot; chargeKey?: string },
  label: string,
  reasonSuffix = "创建失败退回",
): Promise<"refunded" | "pending" | "failed" | "skipped"> {
  if (!(charged.credits > 0)) return "skipped";
  const d = charged.deduct;
  if (d?.source === "admin" || d?.source === "none") return "skipped";

  const { registerActiveJob, refundCreditsOnFailure, refundMarkerFor, canonicalRefundKey } =
    await import("../server/services/paidJobLedger.js");
  const { createHash } = await import("node:crypto");
  const jobId = charged.chargeKey
    ? `cf_${createHash("sha256").update(charged.chargeKey).digest("hex").slice(0, 24)}`
    : `cf_${Date.now().toString(36)}_${createHash("sha256").update(`${label}:${Math.random()}`).digest("hex").slice(0, 12)}`;
  const marker = refundMarkerFor("canvasVideoCreateFail", jobId);
  const refundKey = canonicalRefundKey("canvasVideoCreateFail", jobId);
  const reason = `${label}·${reasonSuffix} ${marker}`;

  // 同源直退（个人/团队都走同一把 canonical 认领键）
  const refundDirectSameSource = async (): Promise<void> => {
    const { refundCredits, refundCreditsForDeductAmount } = await import("../server/credits.js");
    if (d?.source === "team" && d.teamId != null && d.teamMemberId != null) {
      await refundCreditsForDeductAmount(
        charged.userId,
        reason,
        {
          success: true,
          cost: charged.credits,
          remainingBalance: -1,
          source: "team",
          teamId: d.teamId,
          teamMemberId: d.teamMemberId,
        } as Awaited<ReturnType<typeof import("../server/credits.js")["deductCreditsAmount"]>>,
        label,
        { refundKey },
      );
      return;
    }
    await refundCredits(charged.userId, charged.credits, reason, { refundKey });
  };

  // 第一段：只管注册 hold
  try {
    await registerActiveJob({
      jobId,
      taskType: "canvasVideoCreateFail",
      userId: charged.userId,
      creditsBilled: charged.credits,
      action: `${label}·${reasonSuffix}`.slice(0, 80),
      deduct: d,
    });
  } catch (registerError) {
    console.error(`[canvasVideo] create-fail hold 注册失败，转同源直退 label=${label}`, registerError);
    try {
      await refundDirectSameSource();
      return "refunded";
    } catch (directError) {
      console.error(`[canvasVideo] create-fail 直退也失败（需人工对账）label=${label}`, directError);
      return "failed";
    }
  }

  // 第二段：账本两阶段退款；失败绝不直退（hold 已在，reaper 会对账补偿）
  try {
    const out = await refundCreditsOnFailure(
      jobId,
      "canvasVideoCreateFail",
      "task_failed",
      `${label}·${reasonSuffix}`,
    );
    if (out.refunded || out.status === "refunded" || out.status === "settled") return "refunded";
    return "pending";
  } catch (ledgerError) {
    console.error(
      `[canvasVideo] create-fail 账本退款未完成（hold 已注册，等 reaper 对账）jobId=${jobId}`,
      ledgerError,
    );
    return "pending";
  }
}

async function chargeCanvasVideoAndRun<T>(
  req: VercelRequest,
  opts: CanvasVideoChargeOpts,
  work: () => Promise<T>,
): Promise<{ ok: true; result: T; credits: number } | { ok: false; status: number; error: string }> {
  if (opts.skipCharge) return { ok: true, result: await work(), credits: 0 };
  const charged = await chargeCanvasVideoCredits(req, opts);
  if (!charged.ok) return charged;
  try {
    return { ok: true, result: await work(), credits: charged.credits };
  } catch (err) {
    let refundFailed = false;
    if (charged.credits > 0) {
      const refundOutcome = await refundCanvasChargeOnCreateFail(charged, opts.label, "生成失败退回");
      refundFailed = refundOutcome === "failed";
      if (opts.pricingMode === "homePhotoAnimate") {
        if (refundFailed) {
          throw new Error("照片动画生成失败；积分退款处理异常，请联系客服核对");
        }
        if (refundOutcome === "pending") {
          throw new Error("照片动画生成失败，退款处理中，将自动补退");
        }
        if (charged.credits > 0) {
          throw new Error("照片动画生成失败，积分已自动退回");
        }
      }
    }
    if (opts.pricingMode === "homePhotoAnimate") {
      throw new Error("照片动画生成失败，请稍后重试");
    }
    throw err;
  }
}

/**
 * Seedance 2.5：正式上线后仍只向正式会员（pro/enterprise）开放。
 * 2.6 / 2.6 Flash 比照 2.5 的准入规则（站长 2026-12-20），只换提示里的引擎名。
 */
async function assertSeedance25PaidAccess(
  req: VercelRequest,
  engineLabel = "Seedance 2.5",
): Promise<{ ok: true; userId: number } | { ok: false; status: number; error: string }> {
  const { resolveSeedance25Access } = await import("../shared/seedance25Access.js");
  try {
    const { sdk } = await import("../server/_core/sdk.js");
    const user = await sdk.authenticateRequest(req as any, { silentMissing: true });
    const userId = Number((user as any)?.id);
    if (!Number.isFinite(userId) || userId <= 0) {
      return { ok: false, status: 401, error: `请先登录后再使用 ${engineLabel}` };
    }
    const role = String((user as any)?.role || "");
    const { getUserPlan } = await import("../server/credits.js");
    const plan = await getUserPlan(userId);
    const access = resolveSeedance25Access({ plan, role });
    if (!access.allowed) {
      return {
        ok: false,
        status: access.reason === "before_launch" ? 503 : 403,
        error: engineLabel === "Seedance 2.5"
          ? access.message || "Seedance 2.5 暂不可用"
          : (access.message || `${engineLabel} 暂不可用`).replace(/Seedance 2\.5/g, engineLabel),
      };
    }
    return { ok: true, userId };
  } catch (e: any) {
    const msg = String(e?.message || e || "");
    if (/Invalid session|Forbidden|Unauthorized|未登录|登录/i.test(msg)) {
      return { ok: false, status: 401, error: `请先登录后再使用 ${engineLabel}` };
    }
    throw e;
  }
}

/** 五模式主链版本：2.5，以及站长 2026-12-20 新增的 2.6 / 2.6 Flash */
type SeedanceFiveModeJobVersion = "2.5" | "2.6" | "2.6-flash";

/**
 * Seedance 2.5 / 2.6 / 2.6 Flash 五模式共用主链：契约预检 → 服务配置 → 服务端计费 → 异步落盘任务。
 * 两个历史 API 入口都必须调用这里，避免 `/canvas` 与兼容入口再次分叉。
 *
 * 版本从入口一路带到扣费（videoModel=`seedance-<version>`）与任务记录（seedanceVersion），
 * 不得在任何一步落回 2.5 或按 2.5 价扣。2.6 通道：EvoLink 主、WaveSpeed 备（见 canvasVideoTask）。
 */
async function runSeedance25EvolinkJob(
  req: VercelRequest,
  body: any,
  query: any,
  labelPrefix: string,
  version: SeedanceFiveModeJobVersion = "2.5",
): Promise<
  | { ok: false; status: number; error: string; paidOnly?: boolean }
  | {
      ok: true;
      async: true;
      taskId: string;
      status: string;
      credits: number;
      resolution: "480p" | "720p" | "1080p";
      duration: number;
      workMode: string;
      videoUrl?: string;
      provider?: string;
      /** D（0915）：意图裁决命中既有任务时回带，客户端据此关联本地意图 */
      intentId?: string;
      pending?: false;
    }
  | Seedance25PendingReply
> {
  const engineLabel = version === "2.6-flash" ? "Seedance 2.6 Flash" : `Seedance ${version}`;
  const isV26 = version === "2.6" || version === "2.6-flash";
  const access = await assertSeedance25PaidAccess(req, engineLabel);
  if (!access.ok) return { ...access, paidOnly: true };

  const prompt =
    s(body.prompt || query.prompt || "").trim() ||
    "Cinematic motion shot with stable camera and rich detail.";
  const imageUrl = s(body.imageUrl || query.imageUrl || "").trim() || undefined;
  const imageUrls = Array.isArray(body.imageUrls)
    ? body.imageUrls.map((url: unknown) => s(url).trim()).filter(Boolean)
    : [];
  const videoUrls = Array.isArray(body.videoUrls)
    ? body.videoUrls.map((url: unknown) => s(url).trim()).filter(Boolean)
    : [];
  const rawAudioUrls = Array.isArray(body.audioUrls)
    ? body.audioUrls.map((url: unknown) => s(url).trim()).filter(Boolean)
    : [];
  let audioUrls: string[];
  let audioReferences: string[];
  try {
    const { resolveCanvasVideoAudioReference } = await import(
      "../server/services/canvasVideoAudioReference.js"
    );
    const resolvedAudio = await Promise.all(rawAudioUrls.map((reference: string) =>
      resolveCanvasVideoAudioReference({
        reference,
        ownerUserId: access.userId,
      }),
    ));
    audioUrls = resolvedAudio.map(audio => audio.url);
    audioReferences = resolvedAudio.map(audio => audio.storedReference);
  } catch {
    return { ok: false, status: 403, error: "参考音频不可用，请重新选择本人素材" };
  }
  const {
    clampSeedanceDuration,
    normalizeSeedance25EvolinkMode,
    normalizeSeedanceQuality,
    SEEDANCE_EVOLINK_CONTENT_FILTER,
  } = await import("../shared/seedanceEvolinkModels.js");
  const mode = normalizeSeedance25EvolinkMode(body.workMode || query.workMode, {
    imageUrls: [...(imageUrl ? [imageUrl] : []), ...imageUrls],
    videoUrls,
    audioUrls,
  });
  // 1109 MV 镜头：必须显式 reference_to_video 且参考非空（用户硬规则），身份进任务记录供回执证据
  const { parseMvShotTaskIdentity: parseMvShot25 } = await import("../server/services/canvasMusicMvShotEvidence.js");
  const mvShot25 = parseMvShot25((body as Record<string, unknown>).mvShot);
  if ((body as Record<string, unknown>).mvShot != null && !mvShot25) {
    return { ok: false, status: 400, error: "MV 镜头身份无效，未提交" };
  }
  if (mvShot25) {
    // 与 Mini 路线同一闸（#1769 审查 #5）：reference_to_video + ≥1 张图 + 总参考 ≥2；再查多人互动 × 角色表（#3）
    const { checkMvShotReferenceRequirement, checkMvShotPromptCastInteraction } = await import("../shared/canvasMusicMvShotGuards.js");
    const refCheck = checkMvShotReferenceRequirement({
      mode,
      imageCount: (imageUrl ? 1 : 0) + imageUrls.length,
      videoCount: videoUrls.length,
      audioCount: audioUrls.length,
    });
    if (!refCheck.ok) return { ok: false, status: 400, error: refCheck.error };
    const castCheck = checkMvShotPromptCastInteraction(prompt);
    if (!castCheck.ok) return { ok: false, status: 400, error: castCheck.error };
  }
  const rawDuration = body.duration ?? query.duration ?? body.durationSec ?? 15;
  // extend 官方支持 -1 自动（跟内容走）；显式时长 4–30s。原实现把 -1 clamp 成 4，自动档不可达
  const wantsAutoDuration =
    Number(rawDuration) === -1 || String(rawDuration).trim().toLowerCase() === "auto";
  /**
   * edit 产出与主片等长：时长由服务端 ffprobe 亲测远程主片，
   * 客户端传值（editSourceDurationSec）一律不信——可被改成 1s 把
   * 30s 编辑压成最低价（2026-08-11 审计 P0 高风险）。
   * 探测失败按 clamp 上限 30s 报价：fail-closed，宁多勿漏；
   * 多收的部分产出短于报价时走既有对账退款路径。
   */
  let editSourceSec = 0;
  if (mode === "video_edit") {
    const mainVideoUrl = String(videoUrls?.[0] || "").trim();
    if (/^https:\/\//i.test(mainVideoUrl)) {
      try {
        const { execFile } = await import("node:child_process");
        const { promisify } = await import("node:util");
        const probe = await promisify(execFile)(
          "ffprobe",
          [
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            mainVideoUrl,
          ],
          { timeout: 15_000 },
        );
        const parsed = Number(String(probe.stdout || "").trim());
        if (Number.isFinite(parsed) && parsed > 0) {
          editSourceSec = Math.max(1, Math.round(parsed));
        }
      } catch {
        // 探测不到就走上限，不回落到客户端值
      }
    }
    if (!editSourceSec) editSourceSec = 30;
  }
  const duration = clampSeedanceDuration(
    version,
    mode === "video_edit" && editSourceSec > 0
      ? editSourceSec
      : wantsAutoDuration
        ? mode === "video_extend"
          ? 5 // 官方 extend 自动档默认产出 5s，计费按 5 不多收
          : 15
        : rawDuration,
  );
  const providerDuration =
    mode === "video_edit" ? -1 : mode === "video_extend" && wantsAutoDuration ? -1 : duration;
  /** 2.6 / Flash 漫剧整集段保留 1080p（站长 2026-12-21），按画质取段价：720p 346 / 168，1080p 866 / 337。 */
  const resolution = normalizeSeedanceQuality(version, body.resolution || query.resolution || "720p");
  const aspectRatio = s(body.aspectRatio || query.aspectRatio || "16:9").trim() || "16:9";
  const generateAudio = !(
    String(body.generateAudio ?? query.generateAudio ?? "1").trim() === "0" ||
    body.generateAudio === false
  );
  const {
    buildEvolinkSeedanceRequest,
    isEvolinkSeedanceConfigured,
  } = await import("../server/services/evolinkSeedanceVideo.js");
  const {
    buildByteplusSeedance25SubmitBody,
    isByteplusSeedanceConfigured,
  } = await import("../server/services/byteplusSeedanceVideo.js");
  const { resolveSeedance25CanvasEngine, resolveSeedance26CanvasEngine } = await import(
    "../server/services/canvasVideoTask.js"
  );
  const selectedEngine = isV26
    ? resolveSeedance26CanvasEngine(mode)
    : resolveSeedance25CanvasEngine(mode, { provider: body.seedance25Provider === "evolink" ? "evolink" : "auto" });
  if (!selectedEngine) {
    return { ok: false, status: 503, error: "视频服务暂不可用，请稍后重试" };
  }
  const preferByteplus = selectedEngine === "seedance25-byteplus";
  if (!isV26 && !preferByteplus && !isEvolinkSeedanceConfigured()) {
    return { ok: false, status: 503, error: "视频服务暂不可用，请稍后重试" };
  }

  const runInput = {
    prompt,
    imageUrl,
    imageUrls,
    videoUrls,
    audioUrls,
    quality: resolution,
    aspectRatio,
    duration: providerDuration,
    generateAudio,
    contentFilter: SEEDANCE_EVOLINK_CONTENT_FILTER,
    mode,
    version,
  };
  try {
    // 扣费前先跑纯函数契约验证，缺素材不应经历“先扣再退”。
    if (preferByteplus) {
      buildByteplusSeedance25SubmitBody({
        prompt,
        imageUrl,
        imageUrls,
        videoUrls,
        audioUrls,
        aspectRatio,
        duration: providerDuration === -1 ? 15 : providerDuration,
        resolution,
        generateAudio,
        watermark: false,
        mode,
      });
      // 预校验 EvoLink 契约，保证 BytePlus 失败时可无感回落
      if (isEvolinkSeedanceConfigured()) {
        buildEvolinkSeedanceRequest(runInput);
      }
    } else if (selectedEngine === "seedance26-wavespeed") {
      const { buildSeedance26WavespeedBody } = await import(
        "../server/services/wavespeedSeedance26Video.js"
      );
      buildSeedance26WavespeedBody({ ...runInput, version: version as "2.6" | "2.6-flash" });
    } else {
      buildEvolinkSeedanceRequest(runInput);
    }
  } catch (error: any) {
    return { ok: false, status: 400, error: error?.message || `${engineLabel} 请求参数无效` };
  }

  const modeLabel = {
    text_to_video: "文生视频",
    image_to_video: "图生视频",
    reference_to_video: "多模态参考生成",
    video_edit: "视频编辑",
    video_extend: "视频延长",
  }[mode];
  const label = `${labelPrefix}·${modeLabel}（${duration}s）`;
  let preparedPilot: PreparedManhuaPilot = { kind: "none" };
  if (mode !== "video_edit") {
    try {
      assertManhuaPilotMetadataPresent(body.manhuaPilot, body.episodeIndex, body.clipIndex);
      preparedPilot = await prepareManhuaPilotForVideo({
        userId: access.userId,
        raw: body.manhuaPilot,
        actualVideoModel: `seedance-${version}`,
        durationSec: duration,
      });
      const existing = await existingManhuaPilotTaskPayload(preparedPilot, access.userId);
      if (existing?.missingTask) {
        throw new Error("试片提交状态待服务端核对，已停止重复生成；请稍后刷新状态");
      }
      if (existing?.taskId) {
        return {
          ok: true,
          async: true,
          taskId: existing.taskId,
          status: existing.status,
          credits: existing.creditsUsed,
          resolution,
          duration,
          workMode: mode,
          videoUrl: existing.videoUrl,
          provider: "existing",
        };
      }
    } catch (error) {
      return {
        ok: false,
        status: 409,
        error: error instanceof Error ? error.message : "试片审核状态不可用，请稍后重试",
      };
    }
  }
  try {
    // 第五轮复审 P0·6：稳定请求键——客户端带则用客户端的（跨重试稳定），
    // 缺省服务端生成（至少保证本次扣费与其退款/任务稳定关联）
    const requestKey =
      (preparedPilot.kind === "pilot" ? preparedPilot.idempotencyKey : "") ||
      String((body as Record<string, unknown>).idempotencyKey || "").trim() ||
      `srv25_${Date.now().toString(36)}_${randomUUID().slice(0, 8)}`;
    // D（0915）：意图裁决先于扣费。试片以 registry 键为准；否则认客户端 intentId；缺省等于旧 requestKey
    const intentId =
      (preparedPilot.kind === "pilot" ? preparedPilot.idempotencyKey : "") ||
      String((body as Record<string, unknown>).intentId || "").trim() ||
      requestKey;
    const taskInput = {
      ...manhuaPilotTaskFields(preparedPilot),
      engine: selectedEngine,
      // 2.6 / Flash 必须带版本进任务记录：提交、轮询、回落全靠它选型号，缺了会落回 2.5
      ...(isV26 ? { seedanceVersion: version as "2.6" | "2.6-flash" } : {}),
      label,
      prompt,
      imageUrl,
      imageUrls,
      videoUrls,
      // 上方扣费前契约校验用已签地址；任务保存长期身份，恢复/回落时再验权现签。
      audioUrls: audioReferences,
      aspectRatio,
      duration: providerDuration,
      resolution,
      generateAudio,
      workMode: mode,
      // 1109 MV 镜头身份（回执 raw/parsed 永久证据）；非 MV 请求为 undefined
      mvShot: mvShot25,
    };
    const intentGate = await gateCanvasIntentBeforeCharge({
      userId: access.userId,
      intentId,
      operation: isV26 ? "seedance26Video" : "seedance25Video",
      taskInput,
    });
    const intentReply = await canvasIntentStepReply(intentGate.step, access.userId);
    if (intentReply) {
      // 试片预留在扣费之前被裁决层挡回（409 冲突 / 503 读不出来）：**零扣费**，
      // 必须释放 registry 里的 submitting 预留，否则两分钟后被 refreshUnderLock 判成
      // reconcile_manual，一次数据库瞬断就把试片锁进人工核对（R1 审查 1464-06）。
      if (intentReply.body.ok !== true) {
        const releaseError = await markPreparedManhuaPilotFailed(
          preparedPilot,
          access.userId,
          `扣费前裁决拒绝：${String(intentReply.body.error || "")}`,
        );
        return {
          ok: false,
          status: intentReply.status,
          error: releaseError
            ? `${String(intentReply.body.error || "")}；${releaseError}`
            : String(intentReply.body.error || ""),
        };
      }
      // 本函数是对象返回、由两个 op 统一落 HTTP：202 creating 与既有任务都要保住
      // pending / intentId，否则调用方会把 creating 压成 200 无 taskId，客户端当失败（R1 1464-04）
      return seedance25ReplyFromIntentBody(intentReply.status, intentReply.body, {
        resolution,
        duration: providerDuration,
        workMode: mode,
      });
    }
    const charged = await chargeCanvasVideoCredits(req, {
      durationSec: duration,
      episodeIndex: body.episodeIndex,
      label,
      idempotencyKey: intentId,
      // 按引擎取价（2.5 98/196、2.6、Flash 各自一套）；不传就会按 2.0 档 118/240 扣
      videoModel: `seedance-${version}`,
      resolution,
    });
    if (!charged.ok) {
      await releaseCanvasIntentAfterChargeFailure({ userId: access.userId, intentId, holderId: intentGate.holderId });
      const stateError = await settlePreparedManhuaPilotChargeFailure(
        preparedPilot,
        access.userId,
        charged,
      );
      return stateError ? { ...charged, status: 503, error: `${charged.error}；${stateError}` } : charged;
    }

    // fencing：被接管的旧执行者在这里出局，不得继续建单
    const intentCharged = await markCanvasIntentStage({
      userId: access.userId,
      intentId,
      holderId: intentGate.holderId,
      stage: "charged",
      chargeKey: charged.chargeKey,
    });
    if (!intentCharged) {
      const fenced = canvasIntentFencedReply(intentId);
      return seedance25ReplyFromIntentBody(fenced.status, fenced.body, {
        resolution,
        duration: providerDuration,
        workMode: mode,
      });
    }
    const { createCanvasVideoTask } = await import("../server/services/canvasVideoTask.js");
    try {
      const task = await createCanvasVideoTask({
        ...taskInput,
        taskId: intentGate.taskId,
        userId: charged.userId,
        creditsCharged: charged.credits,
        deduct: charged.deduct,
        idempotencyKey: intentId,
      });
      await markCanvasIntentStage({
        userId: access.userId,
        intentId,
        holderId: intentGate.holderId,
        stage: "task_created",
      });
      await reconcilePreparedManhuaPilotTask(preparedPilot, task);
      return {
        ok: true,
        async: true,
        taskId: task.taskId,
        status: task.status,
        credits: charged.credits,
        resolution,
        duration,
        workMode: mode,
        videoUrl: task.videoUrl,
        provider: task.provider || (preferByteplus ? "byteplus" : selectedEngine === "seedance26-wavespeed" ? "wavespeed" : "evolink"),
      };
    } catch (error: any) {
      const pilotSettlement = await settlePreparedManhuaPilotCreateFailure(
        preparedPilot,
        access.userId,
        error instanceof Error ? error.message : "试片任务创建失败",
      );
      const refundOutcome = pilotSettlement.allowRefund
        ? await refundCanvasChargeOnCreateFail(charged, label)
        : "skipped";
      if (error instanceof Error && refundOutcome !== "skipped") {
        error.message +=
              refundOutcome === "refunded"
                ? "（费用已退回）"
                : refundOutcome === "pending"
                  ? "（退款处理中，将自动补退）"
                  : "（退款受阻已记录，需人工对账）";
      }
      if (error instanceof Error && !pilotSettlement.allowRefund) {
        error.message += "（任务结果待核对，未自动退款）";
      }
      if (error instanceof Error && pilotSettlement.message) {
        error.message += `；${pilotSettlement.message}`;
      }
      throw error;
    }
  } catch (error: any) {
    return { ok: false, status: 502, error: error?.message || (isV26 ? "seedance26_failed" : "seedance25_failed") };
  }
}

function buildBlobMediaUrlFromPath(pathname: string) {
  const normalized = s(pathname).replace(/^\/+/, "").trim();
  if (!normalized) return "";
  return `${getPublicAssetBaseUrl()}/api/jobs?op=blobMedia&blobPath=${encodeURIComponent(normalized)}`;
}

/** 旧公开媒体只读兼容；新产物继续写入 GCS，令牌始终只在服务端使用。 */
async function proxyBlobAssetByPath(pathname: string) {
  const target = s(pathname).trim().replace(/^\/+/, "");
  if (!target) throw new Error("legacy_media_unavailable");
  // URL 入口只允许公开 Blob 主机，不能借旧媒体兼容读取私有对象或转发令牌。
  if (/^[a-z][a-z0-9+.-]*:/i.test(target)) {
    const url = new URL(target);
    if (url.protocol !== "https:" || !/^[a-z0-9-]+\.public\.blob\.vercel-storage\.com$/i.test(url.hostname)
      || url.username || url.password || url.port) throw new Error("legacy_media_unavailable");
  }
  const tokens = Array.from(new Set([env.mvspReadWriteToken, process.env.MVSP_READ_WRITE_TOKEN,
    process.env.BLOB_READ_WRITE_TOKEN].map(value => s(value).trim()).filter(Boolean)));
  if (!tokens.length) throw new Error("legacy_media_unavailable");
  const abortSignal = AbortSignal.timeout(30_000);
  let uncertain = false;
  for (const token of tokens) {
    try {
      const asset = await getLegacyPublicBlob(target, { token, access: "public", useCache: true, abortSignal });
      if (asset === null) continue;
      if (asset.statusCode !== 200 || !asset.stream) { uncertain = true; continue; }
      return {
        buffer: Buffer.from(await new Response(asset.stream).arrayBuffer()),
        contentType: asset.blob.contentType || "application/octet-stream",
        cacheControl: asset.blob.cacheControl || "public, max-age=300",
      };
    } catch {
      // 不把上游错误、令牌或 URL 放进公开响应；一个 store 失败仍可查另一 store。
      uncertain = true;
      if (abortSignal.aborted) break;
    }
  }
  if (uncertain) throw new Error("legacy_media_unavailable");
  return null;
}

/** 普通远端取图沿用 fetch；旧 Blob URL 通过受限的公开读取兼容入口。 */
async function fetchRemoteAsset(url: string) {
  const target = s(url).trim();
  if (!target) throw new Error("url is required");
  if (/\.blob\.vercel-storage\.com\//i.test(target)) return proxyBlobAssetByPath(target);
  const response = await fetch(target, { redirect: "follow" });
  if (!response.ok) throw new Error(`asset_fetch_failed:${response.status}`);
  return {
    buffer: Buffer.from(await response.arrayBuffer()),
    contentType: response.headers.get("content-type") || "application/octet-stream",
    cacheControl: response.headers.get("cache-control") || "public, max-age=300",
  };
}

function callGeminiScriptGateway(prompt: string) {
  return callGoogleGateway({ op: "geminiScript", prompt });
}

function normalizeStructuredStoryboard(input: {
  rawScenes: any;
  targetScenes: number;
  sceneDuration: number;
  topic: string;
  mainCharacter?: any;
}) {
  const targetScenes = Math.max(1, Math.min(12, Number(input.targetScenes || 0) || 6));
  const sceneDuration = Math.max(1, Number(input.sceneDuration || 0) || 5);
  const src = Array.isArray(input.rawScenes) ? input.rawScenes : [];
  const mainAppearance = s(input.mainCharacter?.appearance).trim();
  const mainOutfit = s(input.mainCharacter?.outfit).trim();
  const out: WorkflowStoryboardScene[] = [];
  for (let i = 0; i < targetScenes; i += 1) {
    const item = src[i] || {};
    const character = s(item?.character).trim() || [mainAppearance, mainOutfit].filter(Boolean).join(", ");
    out.push({
      sceneIndex: i + 1,
      sceneTitle: s(item?.sceneTitle).trim() || `Scene ${i + 1}`,
      scenePrompt: sanitizeScenePrompt(item?.scenePrompt, i + 1, input.topic),
      environment: s(item?.environment).trim() || "cinematic environment",
      character: character || "same main character identity",
      duration: sceneDuration,
      camera: s(item?.camera || "medium").trim() || "medium",
      mood: s(item?.mood || "cinematic").trim() || "cinematic",
      lighting: s(item?.lighting || "dramatic lighting").trim() || "dramatic lighting",
      action: s(item?.action || "character-driven cinematic action").trim() || "character-driven cinematic action",
    });
  }
  return out;
}

async function generateScriptViaPromptBuilder(input: {
  prompt: string;
  targetWords?: number;
  targetScenes?: number;
  sceneDuration?: number;
}) {
  const prompt = s(input.prompt).trim();
  const targetWords = Number(input.targetWords || 0) || 900;
  const targetScenes = Number(input.targetScenes || 0) || 6;
  const sceneDuration = Number(input.sceneDuration || 0) || 5;
  if (!prompt) throw new Error("prompt is required");

  const scriptPrompt = buildScriptPrompt({ prompt, targetWords, targetScenes, sceneDuration });
  const scriptResult = await callGeminiScriptGateway(scriptPrompt);
  if (scriptResult?.ok !== true) {
    throw new Error(s(scriptResult?.message || scriptResult?.error || "gemini_script_failed") || "gemini_script_failed");
  }
  const script = stripJsonFence(extractGoogleText(scriptResult?.raw));
  if (!script) throw new Error("empty_script");

  const storyboardPrompt = buildStoryboardPrompt({
    prompt,
    script,
    targetScenes,
    sceneDuration,
  });
  const storyboardResult = await callGeminiScriptGateway(storyboardPrompt);
  if (storyboardResult?.ok !== true) {
    throw new Error(s(storyboardResult?.message || storyboardResult?.error || "gemini_storyboard_failed") || "gemini_storyboard_failed");
  }
  const storyboardText = stripJsonFence(extractGoogleText(storyboardResult?.raw));
  const parsed = jparse(storyboardText);
  if (!parsed || typeof parsed !== "object") throw new Error("gemini_storyboard_invalid_json");

  const storyboard = normalizeStructuredStoryboard({
    rawScenes: (parsed as any).scenes,
    targetScenes,
    sceneDuration,
    topic: prompt,
    mainCharacter: (parsed as any).mainCharacter,
  });
  return {
    script,
    storyboard,
    provider: "google-vertex",
    // 与 op=geminiScript 实际解析一致（领域 geminiScript：GEMINI_SCRIPT_MODEL → VERTEX_GEMINI_MODEL → 领域缺省 gemini-4-neon）
    model: resolveGeminiModel("geminiScript"),
  };
}

async function generateScriptOnlyViaPromptBuilder(input: {
  prompt: string;
  targetWords?: number;
  targetScenes?: number;
  sceneDuration?: number;
}) {
  const scriptPrompt = buildScriptPrompt(input);
  const scriptResult = await callGeminiScriptGateway(scriptPrompt);
  if (scriptResult?.ok !== true) {
    throw new Error(s(scriptResult?.message || scriptResult?.error || "gemini_script_failed") || "gemini_script_failed");
  }
  const script = stripJsonFence(extractGoogleText(scriptResult?.raw));
  if (!script) throw new Error("empty_script");
  // 只回脚本正文：模型/通道名不进响应（前台零技术泄漏）；调用本身不变。
  return { script };
}

function createServerWorkflowTask(input: {
  sourceType: string;
  inputType?: "script" | "image";
  prompt: string;
  imageUrl?: string;
  targetWords?: number;
  targetScenes?: number;
}) {
  const inputType = input.inputType === "image" ? "image" : "script";
  const now = Date.now();
  const task: WorkflowTask = {
    workflowId: randomUUID(),
    sourceType: input.sourceType || "workflow",
    inputType,
    payload: {
      prompt: input.prompt,
      imageUrl: s(input.imageUrl).trim(),
      targetWords: input.targetWords,
      targetScenes: input.targetScenes,
    },
    currentStep: inputType === "image" ? "image" : "script",
    status: "pending",
    outputs: {},
    createdAt: now,
    updatedAt: now,
  } as WorkflowTask;
  return task;
}

function fail(error: string, message?: string, extra?: Record<string, any>) {
  return {
    ok: false,
    error,
    message: message || error,
    ...(extra || {}),
  };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    const q: any = req.query || {};
    const b: any = req.method === "POST" ? getBody(req) : {};
    const queryOp =
      s(q.op).trim() ||
      s(q.OP).trim() ||
      s(q.Op).trim() ||
      s(q.oP).trim();
    const bodyOp = s(b.op || b.OP || b.Op || b.oP).trim();
    const op = queryOp || bodyOp;
    const opNormalized = op.toLowerCase();

    // 前后端分批部署时先握手；不查账号／账本，也不读取或访问供应商配置。
    if (opNormalized === "manhuaassemblecapabilities") {
      res.setHeader("Cache-Control", "no-store");
      if (req.method !== "GET") return res.status(405).json(fail("Method not allowed"));
      return res.status(200).json({
        ok: true,
        billingContractVersion: "manhua-assemble-v1",
        implicitMusic: false,
        finalRenderCredits: CREDIT_COSTS.workflowFinalRender,
      });
    }

    /**
     * 大师级视频基地是监管验收工具。整个 workflow 命名空间（含 test/status/poll/save
     * 与未来新动作）以及 startWorkflow 都在任何读写或付费上游之前统一鉴权，避免手写
     * 付费动作清单漏掉 workflowTest 这类可启动完整生成链的旁门。
     */
    if (isSupervisorWorkflowOp(opNormalized)) {
      const wfUser = await resolveJobUser(req);
      if (!wfUser) {
        return res.status(401).json({ ok: false, error: "请先登录后再使用大师级视频基地" });
      }
      if (!hasSupervisorRole(wfUser.role)) {
        return res.status(403).json({
          ok: false,
          code: "WORKFLOW_REQUIRES_SUPERVISOR",
          error: "大师级视频基地仅供监管验收",
        });
      }
    }
    if (!op) return res.status(400).json({ ok: false, error: "missing_op" });

    // 可灵停用（方案 A）：新建可灵任务的 op 一律 410，先于鉴权与任何上游调用；klingTask 轮询不拦，在途任务可收尾。
    if (isKlingCreateJobsOp(opNormalized) && isKlingRetired()) {
      res.setHeader("Cache-Control", "no-store");
      return res.status(KLING_RETIRED_HTTP_STATUS).json(klingRetiredBody());
    }

    // 历史上不认人的付费/代取入口统一在任何上游调用之前鉴权（档位见 shared/internalMediaEndpointPolicy.ts）。
    const legacyAccess = legacyJobsOpAccess(opNormalized);
    if (legacyAccess) {
      const internal = isInternalGatewayRequest(req);
      const legacyViewer = internal ? null : await resolveJobUser(req);
      const decision = decideLegacyJobsOpAccess(legacyAccess, {
        internal,
        userId: legacyViewer?.userId,
        role: legacyViewer?.role,
      });
      if (!decision.ok) {
        res.setHeader("Cache-Control", "no-store");
        return res.status(decision.status).json(
          decision.status === 401
            ? { ok: false, error: "请先登录后再使用", code: "AUTHENTICATION_REQUIRED" }
            : { ok: false, error: "该入口仅供监管验收", code: "SUPERVISOR_ONLY" },
        );
      }
    }

    const KLING_BASE = (s(process.env.KLING_CN_BASE_URL) || "https://api-beijing.klingai.com").replace(/\/+$/, "");
    const COMET_KEY = getCometApiKey();
    const VAK = s(process.env.KLING_CN_VIDEO_ACCESS_KEY).trim();
    const VSK = s(process.env.KLING_CN_VIDEO_SECRET_KEY).trim();
    const IAK = s(process.env.KLING_CN_IMAGE_ACCESS_KEY).trim();
    const ISK = s(process.env.KLING_CN_IMAGE_SECRET_KEY).trim();

    const AIM_BASE = (s(process.env.AIMUSIC_BASE_URL) || "https://api.aimusicapi.ai").replace(/\/+$/, "");
    const AIM_KEY  = s(process.env.AIMUSIC_API_KEY || process.env.AIMUSICAPI_KEY).trim();

    if (opNormalized === "envstatus") {
      if (req.method !== "GET") {
        return res.status(405).json({ ok: false, error: "Method not allowed" });
      }
      return res.status(200).json({
        ok: true,
        env: getEnvStatus(),
      });
    }

    /**
     * 密钥探针（不回传密钥本身）：
     * - OpenRouter 生图：`POST /api/v1/images` · openai/gpt-image-2
     * - OpenAI 官方文案：`POST /v1/chat/completions` · gpt-5.6-sol
     * - OpenRouter 文案：`POST /api/v1/chat/completions` · openai/gpt-5.6-sol
     * - OpenAI 生图：gpt-image-2
     * which=sol → 同时打官方 Sol + OpenRouter Sol（跳过生图）
     */
    if (opNormalized === "probegptkeys") {
      if (req.method !== "POST" && req.method !== "GET") {
        return res.status(405).json({ ok: false, error: "Method not allowed" });
      }
      const want = String(b.which || q.which || "all")
        .trim()
        .toLowerCase();
      const runOrImg = want === "all" || want === "openrouter" || want === "or";
      const runOpenAiChat =
        want === "all" || want === "openai_chat" || want === "sol" || want === "gpt56" || want === "openai_sol";
      const runOrChat =
        want === "all" ||
        want === "sol" ||
        want === "gpt56" ||
        want === "openrouter_sol" ||
        want === "or_sol" ||
        want === "openrouter_chat";
      const runImg = want === "all" || want === "openai_image" || want === "image";

      const out: Record<string, unknown> = { ok: true, at: new Date().toISOString() };

      if (runOrImg) {
        const t0 = Date.now();
        try {
          const { isOpenRouterGptImage2Configured, postOpenRouterGptImage2AndUpload } = await import(
            "../server/services/openrouterGptImage2.js"
          );
          const configured = isOpenRouterGptImage2Configured();
          if (!configured) {
            out.openrouter_image = { ok: false, configured: false, error: "OPENROUTER_API_KEY missing/invalid", ms: Date.now() - t0 };
          } else {
            const err: { message?: string } = {};
            const url = await postOpenRouterGptImage2AndUpload(
              "A simple red ceramic mug on a white table, soft studio light, no text.",
              "probe-openrouter",
              { aspectRatio: "9:16", quality: "low", captureError: err },
            );
            out.openrouter_image = {
              ok: Boolean(url),
              configured: true,
              ms: Date.now() - t0,
              imageUrlPrefix: url ? String(url).slice(0, 120) : null,
              error: err.message || null,
            };
          }
        } catch (e: any) {
          out.openrouter_image = { ok: false, error: e?.message || String(e), ms: Date.now() - t0 };
        }
      }

      if (runOpenAiChat) {
        const t0 = Date.now();
        const apiKey = String(process.env.OPENAI_API_KEY || process.env.OPENAI_CHAT_API_KEY || "").trim();
        const keyShape = !apiKey
          ? "missing"
          : /^sk-[A-Za-z0-9]/.test(apiKey)
            ? `sk…len=${apiKey.length}`
            : `invalid_shape len=${apiKey.length}`;
        if (!apiKey || !/^sk-[A-Za-z0-9]/.test(apiKey)) {
          out.openai_gpt56_sol = { ok: false, configured: false, keyShape, error: "OPENAI_API_KEY missing/invalid", ms: Date.now() - t0 };
        } else {
          try {
            const r = await fetch("https://api.openai.com/v1/chat/completions", {
              method: "POST",
              headers: {
                Authorization: `Bearer ${apiKey}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                model: "gpt-5.6-sol",
                messages: [{ role: "user", content: "Reply with exactly: pong" }],
                max_completion_tokens: 16,
              }),
              signal: AbortSignal.timeout(60_000),
            });
            const json: any = await r.json().catch(() => ({}));
            const text = String(json?.choices?.[0]?.message?.content || "").trim();
            out.openai_gpt56_sol = {
              ok: r.ok && Boolean(text),
              configured: true,
              keyShape,
              status: r.status,
              ms: Date.now() - t0,
              reply: text.slice(0, 80) || null,
              error: r.ok ? null : json?.error?.message || JSON.stringify(json).slice(0, 240),
            };
          } catch (e: any) {
            out.openai_gpt56_sol = { ok: false, configured: true, keyShape, error: e?.message || String(e), ms: Date.now() - t0 };
          }
        }
      }

      if (runOrChat) {
        const t0 = Date.now();
        const orKey = String(process.env.OPENROUTER_API_KEY || "").trim();
        const configured = Boolean(orKey && /^sk-[A-Za-z0-9]/.test(orKey));
        if (!configured) {
          out.openrouter_gpt56_sol = {
            ok: false,
            configured: false,
            error: "OPENROUTER_API_KEY missing/invalid",
            ms: Date.now() - t0,
          };
        } else {
          try {
            // 连通性测法：显式 HTTP-Referer / X-Title + 简短 Connection test（model 用 gpt-5.6-sol）
            const model = String(b.model || q.model || "gpt-5.6-sol").trim() || "gpt-5.6-sol";
            const referer = String(
              b.httpReferer || process.env.OPENROUTER_HTTP_REFERER || "https://your-drama-website.com",
            )
              .trim()
              .replace(/\/+$/, "");
            const title = String(
              b.xTitle || process.env.OPENROUTER_APP_TITLE || "Comic Drama Automation Workflow",
            ).trim() || "Comic Drama Automation Workflow";
            const r = await fetch("https://openrouter.ai/api/v1/chat/completions", {
              method: "POST",
              headers: {
                Authorization: `Bearer ${orKey}`,
                "Content-Type": "application/json",
                "HTTP-Referer": referer,
                "X-Title": title,
              },
              body: JSON.stringify({
                model,
                messages: [{ role: "user", content: "Connection test. Please reply with only 'OK'." }],
              }),
              signal: AbortSignal.timeout(90_000),
            });
            const json: any = await r.json().catch(() => ({}));
            const text = String(json?.choices?.[0]?.message?.content || "").trim();
            out.openrouter_gpt56_sol = {
              ok: r.ok && Boolean(text),
              configured: true,
              model,
              httpReferer: referer,
              xTitle: title,
              status: r.status,
              ms: Date.now() - t0,
              reply: text.slice(0, 240) || null,
              error: r.ok ? null : json?.error?.message || JSON.stringify(json).slice(0, 240),
            };
          } catch (e: any) {
            out.openrouter_gpt56_sol = {
              ok: false,
              configured: true,
              error: e?.message || String(e),
              ms: Date.now() - t0,
            };
          }
        }
      }

      if (runImg) {
        const t0 = Date.now();
        try {
          const { isOpenAiGptImage2Configured, postOpenAiGptImage2AndUpload } = await import(
            "../server/services/openaiGptImage2.js"
          );
          const configured = isOpenAiGptImage2Configured();
          if (!configured) {
            out.openai_gpt_image2 = { ok: false, configured: false, error: "OPENAI_IMAGE/API_KEY missing/invalid", ms: Date.now() - t0 };
          } else {
            const err: { message?: string } = {};
            const url = await postOpenAiGptImage2AndUpload(
              "A simple red ceramic mug on a white table, soft studio light, no text.",
              "probe-openai-image",
              { aspectRatio: "9:16", quality: "low", captureError: err },
            );
            out.openai_gpt_image2 = {
              ok: Boolean(url),
              configured: true,
              ms: Date.now() - t0,
              imageUrlPrefix: url ? String(url).slice(0, 120) : null,
              error: err.message || null,
            };
          }
        } catch (e: any) {
          out.openai_gpt_image2 = { ok: false, error: e?.message || String(e), ms: Date.now() - t0 };
        }
      }

      const fails = ["openrouter_image", "openai_gpt56_sol", "openrouter_gpt56_sol", "openai_gpt_image2"].filter(
        (k) => out[k] && (out[k] as { ok?: boolean }).ok === false,
      );
      out.ok = fails.length === 0;
      out.failed = fails;
      return res.status(fails.length ? 502 : 200).json(out);
    }

    /**
     * Responses API 探针：`POST /v1/responses` · gpt-5.6-sol
     * which=pro → reasoning.mode=pro；默认 standard；store=false
     */
    if (opNormalized === "proberesponses") {
      if (req.method !== "POST" && req.method !== "GET") {
        return res.status(405).json({ ok: false, error: "Method not allowed" });
      }
      const which = String(b.which || q.which || "standard")
        .trim()
        .toLowerCase();
      const usePro = which === "pro" || which === "gpt56pro";
      const t0 = Date.now();
      try {
        const { getOfficialOpenAiApiKey } = await import("../server/services/gpt56CopywritingGateway.js");
        const { invokeGpt56Responses } = await import("../server/services/gpt56ResponsesClient.js");
        const key = getOfficialOpenAiApiKey();
        if (!key) {
          return res.status(200).json({
            ok: false,
            configured: false,
            error: "OPENAI_API_KEY missing/invalid",
            ms: Date.now() - t0,
          });
        }
        const r = await invokeGpt56Responses({
          input: "Reply with exactly: pong",
          reasoningMode: usePro ? "pro" : "standard",
          reasoningEffort: "medium",
          store: false,
          fallbackChatCompletions: false,
          timeoutMs: 90_000,
        });
        return res.status(200).json({
          ok: Boolean(r.text),
          configured: true,
          via: r.via,
          reasoningMode: r.reasoningMode,
          reply: String(r.text || "").slice(0, 80),
          responseId: r.responseId || null,
          ms: Date.now() - t0,
        });
      } catch (e: any) {
        return res.status(502).json({
          ok: false,
          configured: true,
          error: e?.message || String(e),
          ms: Date.now() - t0,
        });
      }
    }

    /** IA 参谋：产出 /platform 主次 UI 文案简报（Responses Pro） */
    if (opNormalized === "platformiabrief") {
      if (req.method !== "POST" && req.method !== "GET") {
        return res.status(405).json({ ok: false, error: "Method not allowed" });
      }
      const t0 = Date.now();
      try {
        const { invokeGpt56ResponsesText } = await import("../server/services/gpt56ResponsesClient.js");
        const markdown = await invokeGpt56ResponsesText({
          reasoningMode: "pro",
          reasoningEffort: "medium",
          store: false,
          timeoutMs: 180_000,
          instructions: `你是产品信息架构顾问。只输出 Markdown，不要代码围栏。面向中文创作者，语气干脆、可落地。`,
          input: `产品：mvstudiopro /platform。Skill 墙挡住主功能；动效PPT 被打断；选题扩写难找；全案不应强迫用户翻完整 Skill 墙。
主功能大字：趋势分析、全案创作分析、选题初选/扩写、动效PPT（Tab 直达）。
陪衬中小号：Skill 折叠、顾问、上传。
核心 Skill 默认开；分类折叠；智能推荐非核心。
请输出：两区线框说明、CTA/字阶、推荐 Skill 摘要文案、动效PPT 不断档原则、ASCII 线框。`,
        });
        return res.status(200).json({
          ok: Boolean(markdown && markdown.length > 80),
          markdown,
          ms: Date.now() - t0,
        });
      } catch (e: any) {
        return res.status(502).json({
          ok: false,
          error: e?.message || String(e),
          ms: Date.now() - t0,
        });
      }
    }

    /** IA 参谋：产出 /canvas 模式选择文案简报（Responses Pro） */
    if (opNormalized === "canvasiabrief") {
      if (req.method !== "POST" && req.method !== "GET") {
        return res.status(405).json({ ok: false, error: "Method not allowed" });
      }
      const t0 = Date.now();
      try {
        const { invokeGpt56ResponsesText } = await import("../server/services/gpt56ResponsesClient.js");
        const markdown = await invokeGpt56ResponsesText({
          reasoningMode: "pro",
          reasoningEffort: "medium",
          store: false,
          timeoutMs: 180_000,
          instructions: `你是产品信息架构顾问。只输出 Markdown，不要代码围栏。面向中文创作者，语气干脆、可落地。`,
          input: `当前产品形态：/canvas 先让用户选模式，而不是左右分栏同屏铺开。
- 选「漫剧创作」→ 展开编剧室→编导→工厂画布节点→成片坞
- 选「自由画布」→ 不铺漫剧流水线，只开多节点自由接线（文生图/文生视频/图生视频、提文字、文案整理等）
- 可「切换模式」回到选择页；不拆路由

请输出一份简报，含：
1. 模式选择页两张卡文案（漫剧创作 / 自由画布）：标题、一句说明、主 CTA
2. Hero 主标题 + 副句（禁止以供应商/模型名作品牌主角）
3. 用户决策树：连载短剧 / 单次图视频任务 / 只有一句题材
4. 按钮命名建议（扩写剧情、确认进编导、切换模式等）
5. 附录：/platform 若要商用加值，列 5 条以后可做的引导点（本阶段不实现）

约束：模式切换、非左右分栏；文案短、可直接贴进 UI。`,
        });
        return res.status(200).json({
          ok: Boolean(markdown && markdown.length > 80),
          markdown,
          ms: Date.now() - t0,
        });
      } catch (e: any) {
        return res.status(502).json({
          ok: false,
          error: e?.message || String(e),
          ms: Date.now() - t0,
        });
      }
    }

    if (opNormalized === "blobmedia") {
      if (req.method !== "GET") {
        return res.status(405).json({ ok: false, error: "Method not allowed" });
      }
      const blobPath = s(q.blobPath || b.blobPath).trim();
      if (blobPath.startsWith("gcs-public/")) {
        if (!isPublicStoredObjectPath(blobPath)) {
          return res.status(400).json({ ok: false, error: "invalid_media_path" });
        }
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("Location", signPublicStoredMediaRedirect(blobPath));
        return res.status(302).end();
      }
      if (blobPath) {
        if (blobPath.startsWith("gcs-renders/")) {
          if (!isPublicRenderObjectPath(blobPath)) {
            return res.status(400).json({ ok: false, error: "invalid_public_render_path" });
          }
          res.setHeader("Cache-Control", "no-store");
          res.setHeader("Location", signPublicRenderMediaRedirect(blobPath));
          return res.status(302).end();
        }
        try {
          const asset = await proxyBlobAssetByPath(blobPath);
          if (!asset) return res.status(410).json({ ok: false, error: "media_not_found" });
          res.setHeader("Content-Type", asset.contentType);
          res.setHeader("Cache-Control", asset.cacheControl);
          return res.status(200).send(asset.buffer);
        } catch {
          return res.status(503).json({ ok: false, error: "legacy_media_unavailable" });
        }
      }
      const targetUrl = s(q.url || b.url).trim();
      if (!targetUrl) {
        return res.status(400).json({ ok: false, error: "url or blobPath is required" });
      }
      const asset = await fetchRemoteAsset(targetUrl);
      if (!asset) return res.status(410).json({ ok: false, error: "media_not_found" });
      res.setHeader("Content-Type", asset.contentType);
      res.setHeader("Cache-Control", asset.cacheControl);
      return res.status(200).send(asset.buffer);
    }

    if (opNormalized === "flyvolumemedia") {
      if (req.method !== "GET") {
        return res.status(405).json({ ok: false, error: "Method not allowed" });
      }
      const relPath = s(q.relPath || q.relpath || b.relPath).trim();
      if (!relPath) {
        return res.status(400).json({ ok: false, error: "relPath is required" });
      }
      const resolved = resolveSafeFlyPlatformImageReadPath(relPath);
      if (!resolved.ok) {
        return res.status(400).json({ ok: false, error: `invalid_rel_path:${resolved.reason}` });
      }
      try {
        const buf = await fs.readFile(resolved.abs);
        if (!buf.length) {
          return res.status(404).json({ ok: false, error: "empty_file" });
        }
        const lower = resolved.abs.toLowerCase();
        const mime = lower.endsWith(".png")
          ? "image/png"
          : lower.endsWith(".webp")
            ? "image/webp"
            : "image/jpeg";
        res.setHeader("Content-Type", mime);
        res.setHeader("Cache-Control", "public, max-age=3600");
        return res.status(200).send(buf);
      } catch {
        return res.status(404).json({ ok: false, error: "not_found" });
      }
    }

    if (opNormalized === "manhuabridgemedia") {
      // PR-9 Fly 编辑桥：卷上工作副本的公开读取（spz/glb/全景等，可能上百 MB → 流式 + Range）
      // 3D 预览运行在 sandbox iframe（Origin: null）；公开桥资源需要允许无凭证跨源 fetch。
      // 只作用于此公开媒体分支，不放宽其他鉴权 API 的 CORS。
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.removeHeader("Access-Control-Allow-Credentials");
      res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Range");
      res.setHeader("Access-Control-Expose-Headers", "Content-Length, Content-Range, Accept-Ranges");
      res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
      if (req.method === "OPTIONS") return res.status(204).end();
      if (req.method !== "GET" && req.method !== "HEAD") {
        return res.status(405).json({ ok: false, error: "Method not allowed" });
      }
      const relPath = s(q.relPath || q.relpath).trim();
      const resolved = resolveSafeBridgeReadPath(relPath);
      if (!resolved.ok) {
        return res.status(400).json({ ok: false, error: `invalid_rel_path:${resolved.reason}` });
      }
      let size = 0;
      try {
        const st = await fs.stat(resolved.abs);
        if (!st.isFile() || st.size <= 0) return res.status(404).json({ ok: false, error: "not_found" });
        size = st.size;
      } catch {
        return res.status(404).json({ ok: false, error: "not_found" });
      }
      res.setHeader("Content-Type", bridgeMimeFor(resolved.abs));
      res.setHeader("Cache-Control", "public, max-age=86400, immutable");
      res.setHeader("Accept-Ranges", "bytes");
      const range = s(req.headers.range).trim();
      const m = /^bytes=(\d*)-(\d*)$/.exec(range);
      let start = 0;
      let end = size - 1;
      if (m && (m[1] || m[2])) {
        start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
        end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : end;
        if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) {
          res.setHeader("Content-Range", `bytes */${size}`);
          return res.status(416).end();
        }
        res.setHeader("Content-Range", `bytes ${start}-${end}/${size}`);
        res.status(206);
      } else {
        res.status(200);
      }
      res.setHeader("Content-Length", String(end - start + 1));
      if (req.method === "HEAD") return res.end();
      const stream = createBridgeReadStream(resolved.abs, { start, end });
      stream.on("error", () => {
        if (!res.headersSent) res.status(500);
        res.end();
      });
      stream.pipe(res as unknown as NodeJS.WritableStream);
      return;
    }

    if (opNormalized === "workflowstatus") {
      if (req.method !== "GET") {
        return res.status(405).json({ ok: false, error: "Method not allowed" });
      }
      const id = s(q.id || q.workflowId || q.workflow_id || b.id || b.workflowId).trim();
      const workflow = id ? getCoreWorkflow(id) : null;
      return res.status(200).json({
        ok: true,
        workflow: normalizeWorkflowForResponse(workflow, id),
      });
    }

    if (opNormalized === "workflowtest") {
      if (req.method !== "POST") {
        return res.status(405).json({ ok: false, error: "Method not allowed" });
      }
      const sourceType = b.sourceType;
      const inputType = s(b.inputType || "script").trim().toLowerCase();
      const payload = b.payload ?? {};

      if (sourceType !== "direct" && sourceType !== "remix" && sourceType !== "showcase" && sourceType !== "workflow") {
        return res.status(400).json({ ok: false, error: "sourceType must be direct/remix/showcase/workflow" });
      }
      if (inputType !== "script" && inputType !== "image") {
        return res.status(400).json({ ok: false, error: "inputType must be script or image" });
      }
      if (sourceType === "remix" && inputType !== "image") {
        return res.status(400).json({ ok: false, error: "remix only supports image workflow" });
      }
      if (inputType === "script" && !s(payload.prompt).trim()) {
        return res.status(400).json({ ok: false, error: "payload.prompt is required for script workflow" });
      }
      if (sourceType === "remix" && !s(payload.imageUrl).trim()) {
        return res.status(400).json({ ok: false, error: "payload.imageUrl is required for remix workflow" });
      }
      if (inputType === "image" && !s(payload.imageUrl).trim() && !s(payload.prompt).trim()) {
        return res.status(400).json({ ok: false, error: "payload.imageUrl or payload.prompt is required for image workflow" });
      }
      const task = createServerWorkflowTask({
        sourceType,
        inputType: inputType as "script" | "image",
        prompt: s(payload.prompt).trim(),
        imageUrl: s(payload.imageUrl).trim(),
        targetWords: Number(payload.targetWords || 0) || undefined,
        targetScenes: Number(payload.targetScenes || 0) || undefined,
      });
      saveCoreWorkflow(task);
      if (sourceType === "remix") {
        try {
          const completedWorkflow = await startCoreWorkflow(task);
          return res.status(200).json({
            ok: true,
            workflowId: completedWorkflow?.workflowId || task.workflowId,
            status: completedWorkflow?.status || task.status,
            currentStep: completedWorkflow?.currentStep || task.currentStep,
            workflow: completedWorkflow || task,
          });
        } catch {
          const failedWorkflow = getCoreWorkflow(task.workflowId) || task;
          return res.status(200).json({
            ok: true,
            workflowId: failedWorkflow.workflowId,
            status: failedWorkflow.status,
            currentStep: failedWorkflow.currentStep,
            workflow: failedWorkflow,
          });
        }
      }
      void startCoreWorkflow(task).catch(() => {
        // startWorkflow persists its own failed status/error path
      });
      return res.status(200).json({
        ok: true,
        workflowId: task.workflowId,
        status: task.status,
        currentStep: task.currentStep,
        workflow: task,
      });
    }

    if (opNormalized === "startworkflow") {
      if (req.method !== "POST") {
        return res.status(405).json({ ok: false, error: "Method not allowed" });
      }
      const prompt = s(b.prompt).trim();
      if (!prompt) return res.status(400).json({ ok: false, error: "prompt is required" });
      const task = createServerWorkflowTask({
        sourceType: "workflow",
        prompt,
        targetWords: Number(b.targetWords || 0) || undefined,
        targetScenes: Number(b.targetScenes || 0) || undefined,
      });
      saveCoreWorkflow(task);
      return res.status(200).json({
        ok: true,
        workflowId: task.workflowId,
        status: "pending",
        currentStep: "script",
        workflow: task,
      });
    }

    if (opNormalized === "workflowgeneratescript") {
      if (req.method !== "POST") return res.status(405).json(fail("Method not allowed"));
      const prompt = s(b.prompt).trim();
      if (!prompt) return res.status(400).json(fail("prompt is required"));

      const workflowId = s(b.workflowId).trim();
      const targetWords = Number(b.targetWords || 0) || undefined;
      const targetScenes = Number(b.targetScenes || 0) || undefined;
      const sceneDuration = Number(b.sceneDuration || 0) || 5;

      let task: WorkflowTask;
      if (workflowId) {
        try {
          task = readWorkflow(workflowId, b.workflow);
        } catch (error: any) {
          if ((error?.message || "") !== "workflow not found") throw error;
          task = createServerWorkflowTask({ sourceType: "workflow", prompt, targetWords, targetScenes });
          saveCoreWorkflow(task);
        }
      } else {
        task = createServerWorkflowTask({ sourceType: "workflow", prompt, targetWords, targetScenes });
        saveCoreWorkflow(task);
      }

      let generated: { script: string; storyboard: WorkflowStoryboardScene[]; provider: string; model: string };
      try {
        generated = await generateScriptViaPromptBuilder({
          prompt,
          targetWords,
          targetScenes,
          sceneDuration,
        });
      } catch (error: any) {
        const message = error?.message || String(error) || "script_generation_failed";
        return res.status(502).json(fail("script_generation_failed", message));
      }
      const script = generated.script;
      const storyboard = generated.storyboard;
      const scriptProvider = generated.provider;
      const scriptModel = generated.model;
      const scriptIsFallback = false;
      const scriptErrorMessage = "";
      const workflow = saveWorkflowPatch(task, {
        currentStep: "script",
        status: "running",
        outputs: {
          script,
          scriptProvider,
          scriptModel,
          scriptIsFallback,
          scriptErrorMessage,
          storyboard,
          storyboardStructuredStatus: "structured",
          storyboardConfirmed: false,
          targetWords,
          targetScenes,
          sceneDuration,
        },
      });
      return res.status(200).json({
        ok: true,
        script,
        storyboard,
        scriptProvider,
        scriptModel,
        scriptIsFallback,
        scriptErrorMessage,
        workflowId: workflow.workflowId,
        workflow,
      });
    }

    if (opNormalized === "workflowgeneratestoryboard") {
      if (req.method !== "POST") return res.status(405).json(fail("Method not allowed"));
      const workflow = readWorkflow(b.workflowId || b.id, b.workflow);
      const script = s(workflow.outputs?.script || b.script).trim();
      const storyboardCurrent = Array.isArray(workflow.outputs?.storyboard) ? workflow.outputs.storyboard : [];
      if (!script) return res.status(400).json(fail("script is required"));
      if (!storyboardCurrent.length) return res.status(400).json(fail("storyboard is required from workflowGenerateScript"));
      const next = saveWorkflowPatch(workflow, {
        currentStep: "storyboard",
        status: "running",
        outputs: {
          script,
          storyboard: storyboardCurrent,
          storyboardConfirmed: false,
        },
      });
      return res.status(200).json({ ok: true, workflow: next });
    }

    if (opNormalized === "workflowgeneratestoryboardimages") {
      if (req.method !== "POST") return res.status(405).json(fail("Method not allowed"));
      const workflow = readWorkflow(b.workflowId || b.id, b.workflow);
      const scenes = getStoryboardDraftFromBody(workflow, b);
      if (!Array.isArray(scenes) || scenes.length === 0) {
        return res.status(400).json(fail("storyboard is required"));
      }
      const warnings: string[] = [];
      const settled = await Promise.allSettled(
        scenes.map(async (scene) => {
          const generatedAssets = await generateSceneAssetImages(scene, workflow);
          return {
            sceneIndex: scene.sceneIndex,
            warnings: generatedAssets.warnings || [],
            bundle: buildSceneAssetBundle(null, scene.sceneIndex, {
              prompt: scene.scenePrompt,
              duration: 8,
              sceneVideoUrl: "",
              renderStillPrompt: s(scene.renderStillPrompt || scene.scenePrompt).trim(),
              characterLocked: false,
              referenceCharacterUrl: "",
              backgroundStatus: "not_removed",
              characterImages: generatedAssets.characterImages,
              sceneImages: generatedAssets.sceneImages,
            }),
          };
        }),
      );
      const results: WorkflowStoryboardImageItem[] = [];
      for (const result of settled) {
        if (result.status === "fulfilled") {
          warnings.push(...result.value.warnings);
          results.push(result.value.bundle);
        } else {
          warnings.push(result.reason?.message || String(result.reason) || "scene asset generation failed");
        }
      }
      results.sort((a, b) => Number(a?.sceneIndex || 0) - Number(b?.sceneIndex || 0));
      const next = saveWorkflowPatch(workflow, {
        currentStep: "storyboardImages",
        status: "running",
        outputs: {
          script: s(b.script || workflow.outputs?.script).trim(),
          storyboard: scenes,
          storyboardImages: results,
          storyboardImageWarnings: warnings,
          storyboardConfirmed: false,
        },
      });
      return res.status(200).json({ ok: true, workflow: next, warnings });
    }

    if (opNormalized === "workflowregeneratesceneimages") {
      if (req.method !== "POST") return res.status(405).json(fail("Method not allowed"));
      const workflow = readWorkflow(b.workflowId || b.id, b.workflow);
      const sceneIndex = Number(b.sceneIndex || 0);
      if (!sceneIndex) return res.status(400).json(fail("sceneIndex is required"));
      const storyboard = getStoryboardDraftFromBody(workflow, b);
      const currentImages = Array.isArray(workflow.outputs?.storyboardImages) ? workflow.outputs.storyboardImages : [];
      const targetScene = storyboard.find((scene: any) => Number(scene?.sceneIndex) === sceneIndex);
      if (!targetScene) return res.status(404).json(fail("scene not found"));
      const generatedAssets = await generateSceneAssetImages(targetScene, workflow);
      const updated = upsertStoryboardImageItem(currentImages, sceneIndex, (existing: any) => buildSceneAssetBundle(existing, sceneIndex, {
        prompt: s(targetScene.scenePrompt).trim(),
        duration: 8,
        sceneVideoUrl: s(existing?.sceneVideoUrl).trim(),
        renderStillPrompt: s(targetScene.renderStillPrompt || targetScene.scenePrompt).trim(),
        backgroundStatus: s(existing?.backgroundStatus).trim() || "not_removed",
        characterLocked: Boolean(existing?.characterLocked),
        referenceCharacterUrl: s(existing?.referenceCharacterUrl).trim(),
        characterPngUrl: s(existing?.characterPngUrl).trim(),
        characterImages: generatedAssets.characterImages,
        sceneImages: generatedAssets.sceneImages,
      }));
      const next = saveWorkflowPatch(workflow, {
        currentStep: "storyboardImages",
        outputs: {
          script: s(b.script || workflow.outputs?.script).trim(),
          storyboard,
          storyboardImages: updated,
          storyboardImageWarnings: generatedAssets.warnings || [],
          storyboardConfirmed: false,
        },
      });
      return res.status(200).json({ ok: true, workflow: next, warnings: generatedAssets.warnings || [] });
    }

    if (opNormalized === "workflowgeneratesceneimage") {
      if (req.method !== "POST") return res.status(405).json(fail("Method not allowed"));
      const workflow = readWorkflow(b.workflowId || b.id, b.workflow);
      const sceneIndex = Number(b.sceneIndex || 0);
      if (!sceneIndex) return res.status(400).json(fail("sceneIndex is required"));
      const storyboard = getStoryboardDraftFromBody(workflow, b);
      const targetScene = storyboard.find((scene: any) => Number(scene?.sceneIndex) === sceneIndex);
      if (!targetScene) return res.status(404).json(fail("scene not found"));
      const generatedAssets = await generateSceneAssetImages(targetScene, workflow);

      const currentImages = Array.isArray(workflow.outputs?.storyboardImages) ? workflow.outputs.storyboardImages : [];
      const storyboardImages = upsertStoryboardImageItem(currentImages, sceneIndex, (existing: any) => buildSceneAssetBundle(existing, sceneIndex, {
        prompt: s(targetScene.scenePrompt).trim(),
        duration: 8,
        sceneVideoUrl: s(existing?.sceneVideoUrl).trim(),
        renderStillPrompt: s(targetScene.renderStillPrompt || targetScene.scenePrompt).trim(),
        backgroundStatus: s(existing?.backgroundStatus).trim() || "not_removed",
        characterLocked: Boolean(existing?.characterLocked),
        referenceCharacterUrl: s(existing?.referenceCharacterUrl).trim(),
        characterPngUrl: s(existing?.characterPngUrl).trim(),
        characterImages: generatedAssets.characterImages,
        sceneImages: generatedAssets.sceneImages,
      }));

      const next = saveWorkflowPatch(workflow, {
        currentStep: "storyboardImages",
        outputs: {
          script: s(b.script || workflow.outputs?.script).trim(),
          storyboard,
          storyboardImages,
          storyboardImageWarnings: generatedAssets.warnings || [],
          storyboardConfirmed: false,
        },
      });
      return res.status(200).json({ ok: true, workflow: next, warnings: generatedAssets.warnings || [] });
    }

    if (opNormalized === "workflowregeneratesceneasset") {
      if (req.method !== "POST") return res.status(405).json(fail("Method not allowed"));
      const workflow = readWorkflow(b.workflowId || b.id, b.workflow);
      const sceneIndex = Number(b.sceneIndex || 0);
      const assetType = s(b.assetType || "").trim().toLowerCase();
      if (!sceneIndex) return res.status(400).json(fail("sceneIndex is required"));
      if (assetType !== "character" && assetType !== "scene") return res.status(400).json(fail("assetType must be character or scene"));
      const storyboard = getStoryboardDraftFromBody(workflow, b);
      const targetScene = storyboard.find((scene: any) => Number(scene?.sceneIndex) === sceneIndex);
      if (!targetScene) return res.status(404).json(fail("scene not found"));

      const warnings: string[] = [];
      const generatedImages = assetType === "character"
        ? await generateSceneCharacterImages(targetScene, workflow, warnings)
        : await generateSceneEnvironmentImages(targetScene, warnings);

      const currentImages = Array.isArray(workflow.outputs?.storyboardImages) ? workflow.outputs.storyboardImages : [];
      const storyboardImages = upsertStoryboardImageItem(currentImages, sceneIndex, (existing: any) => buildSceneAssetBundle(existing, sceneIndex, {
        prompt: s(targetScene.scenePrompt).trim(),
        duration: 8,
        sceneVideoUrl: s(existing?.sceneVideoUrl).trim(),
        renderStillPrompt: s(targetScene.renderStillPrompt || targetScene.scenePrompt).trim(),
        backgroundStatus: s(existing?.backgroundStatus).trim() || "not_removed",
        characterLocked: Boolean(existing?.characterLocked),
        referenceCharacterUrl: s(existing?.referenceCharacterUrl).trim(),
        characterPngUrl: s(existing?.characterPngUrl).trim(),
        characterImages: assetType === "character" ? generatedImages : getSceneCharacterImages(existing),
        sceneImages: assetType === "scene" ? generatedImages : getSceneEnvironmentImages(existing),
        selectedSceneImageUrl: assetType === "scene" ? s(generatedImages[0]).trim() : s(existing?.selectedSceneImageUrl).trim(),
      }));

      const next = saveWorkflowPatch(workflow, {
        currentStep: "storyboardImages",
        outputs: {
          script: s(b.script || workflow.outputs?.script).trim(),
          storyboard,
          storyboardImages,
          storyboardImageWarnings: warnings,
          storyboardConfirmed: false,
        },
      });
      return res.status(200).json({ ok: true, workflow: next, warnings });
    }

    if (opNormalized === "workflowuploadsceneimage") {
      if (req.method !== "POST") return res.status(405).json(fail("Method not allowed"));
      const workflow = readWorkflow(b.workflowId || b.id, b.workflow);
      const sceneIndex = Number(b.sceneIndex || 0);
      const imageUrl = s(b.imageUrl).trim();
      const assetType = s(b.assetType || "scene").trim().toLowerCase();
      if (!sceneIndex) return res.status(400).json(fail("sceneIndex is required"));
      if (!imageUrl) return res.status(400).json(fail("imageUrl is required"));

      const currentImages = Array.isArray(workflow.outputs?.storyboardImages) ? workflow.outputs.storyboardImages : [];
      const storyboard = getStoryboardDraftFromBody(workflow, b);
      const targetScene: any = storyboard.find((scene: any) => Number(scene?.sceneIndex) === sceneIndex) || {};
      const storyboardImages = upsertStoryboardImageItem(currentImages, sceneIndex, (existing: any) => {
        const currentCharacterImages = getSceneCharacterImages(existing);
        const currentSceneImages = getSceneEnvironmentImages(existing);
        return buildSceneAssetBundle(existing, sceneIndex, {
          prompt: s(targetScene.scenePrompt || existing?.prompt).trim(),
          duration: 8,
          sceneVideoUrl: s(existing?.sceneVideoUrl).trim(),
          renderStillImageUrl: assetType === "renderstill" ? imageUrl : s(existing?.renderStillImageUrl).trim(),
          renderStillPrompt: s(targetScene.renderStillPrompt || targetScene.scenePrompt || existing?.renderStillPrompt).trim(),
          backgroundStatus: s(existing?.backgroundStatus).trim() || "not_removed",
          characterLocked: Boolean(existing?.characterLocked),
          referenceCharacterUrl: s(existing?.referenceCharacterUrl).trim(),
          characterPngUrl: s(existing?.characterPngUrl).trim(),
          characterImages: assetType === "character" ? [imageUrl] : currentCharacterImages,
          sceneImages: assetType === "character"
            ? currentSceneImages
            : assetType === "scene"
              ? [imageUrl, ...currentSceneImages.filter((value: string) => value !== imageUrl)].slice(0, 1)
              : currentSceneImages,
        });
      });

      const next = saveWorkflowPatch(workflow, {
        currentStep: "storyboardImages",
        outputs: {
          script: s(b.script || workflow.outputs?.script).trim(),
          storyboard,
          storyboardImages,
          storyboardConfirmed: false,
        },
      });
      return res.status(200).json({ ok: true, workflow: next });
    }

    if (opNormalized === "workflowselectsceneimage") {
      if (req.method !== "POST") return res.status(405).json(fail("Method not allowed"));
      const workflow = readWorkflow(b.workflowId || b.id, b.workflow);
      const sceneIndex = Number(b.sceneIndex || 0);
      const imageUrl = s(b.imageUrl).trim();
      if (!sceneIndex) return res.status(400).json(fail("sceneIndex is required"));
      if (!imageUrl) return res.status(400).json(fail("imageUrl is required"));

      const currentImages = Array.isArray(workflow.outputs?.storyboardImages) ? workflow.outputs.storyboardImages : [];
      const storyboard = getStoryboardDraftFromBody(workflow, b);
      const storyboardImages = upsertStoryboardImageItem(currentImages, sceneIndex, (existing: any) => {
        const currentSceneImages = getSceneEnvironmentImages(existing);
        if (!currentSceneImages.includes(imageUrl)) {
          return buildSceneAssetBundle(existing, sceneIndex, {
            selectedSceneImageUrl: s(existing?.selectedSceneImageUrl).trim() || currentSceneImages[0] || "",
          });
        }
        return buildSceneAssetBundle(existing, sceneIndex, {
          selectedSceneImageUrl: imageUrl,
          sceneImages: [imageUrl, ...currentSceneImages.filter((value) => value !== imageUrl)].slice(0, 1),
        });
      });

      const next = saveWorkflowPatch(workflow, {
        currentStep: "storyboardImages",
        outputs: {
          script: s(b.script || workflow.outputs?.script).trim(),
          storyboard,
          storyboardImages,
        },
      });
      return res.status(200).json({ ok: true, workflow: next, selectedSceneImageUrl: imageUrl });
    }

    if (opNormalized === "workflowgeneraterenderstill") {
      if (req.method !== "POST") return res.status(405).json(fail("Method not allowed"));
      const workflow = readWorkflow(b.workflowId || b.id, b.workflow);
      const sceneIndex = Number(b.sceneIndex || 0);
      if (!sceneIndex) return res.status(400).json(fail("sceneIndex is required"));
      const storyboard = getStoryboardDraftFromBody(workflow, b);
      const scene = storyboard.find((item: any) => Number(item?.sceneIndex) === sceneIndex);
      if (!scene) return res.status(404).json(fail("scene not found"));
      const prompt = buildRenderStillPrompt(scene, b.renderStillPrompt);
      if (!prompt) return res.status(400).json(fail("renderStillPrompt is required"));

      const generated = await generateImageWithBanana({
        prompt,
        numImages: 1,
        aspectRatio: "16:9",
        imageSize: "1536x864",
      });
      const uploadedImages = await uploadWorkflowImagesToBlob(
        (generated.imageUrls || []).slice(0, 1),
        `storyboard-scene-${sceneIndex}-render-still`,
      );
      const renderStillImageUrl = s(uploadedImages[0]).trim();
      if (!renderStillImageUrl) return res.status(502).json(fail("render still generation failed"));

      const currentImages = Array.isArray(workflow.outputs?.storyboardImages) ? workflow.outputs.storyboardImages : [];
      const storyboardImages = upsertStoryboardImageItem(currentImages, sceneIndex, (existing: any) =>
        buildSceneAssetBundle(existing, sceneIndex, {
          prompt: s(scene?.scenePrompt || existing?.prompt).trim(),
          duration: 8,
          sceneVideoUrl: s(existing?.sceneVideoUrl).trim(),
          renderStillImageUrl,
          renderStillPrompt: prompt,
          backgroundStatus: s(existing?.backgroundStatus).trim() || "not_removed",
          characterLocked: Boolean(existing?.characterLocked),
          referenceCharacterUrl: s(existing?.referenceCharacterUrl).trim(),
          characterPngUrl: s(existing?.characterPngUrl).trim(),
        }),
      );

      const nextStoryboard = storyboard.map((item: any) =>
        Number(item?.sceneIndex) === sceneIndex ? { ...item, renderStillNeeded: true, renderStillPrompt: prompt } : item,
      );
      const next = saveWorkflowPatch(workflow, {
        currentStep: "storyboardImages",
        outputs: {
          script: s(b.script || workflow.outputs?.script).trim(),
          storyboard: nextStoryboard,
          storyboardImages,
          storyboardConfirmed: false,
        },
      });
      return res.status(200).json({ ok: true, workflow: next, renderStillImageUrl });
    }

    if (opNormalized === "workflowlockcharacter") {
      if (req.method !== "POST") return res.status(405).json(fail("Method not allowed"));
      const workflow = readWorkflow(b.workflowId || b.id, b.workflow);
      const sceneIndex = Number(b.sceneIndex || 0);
      if (!sceneIndex) return res.status(400).json(fail("sceneIndex is required"));
      const locked = Boolean(b.locked);
      const storyboard = Array.isArray(workflow.outputs?.storyboard) ? workflow.outputs.storyboard : [];
      const scene = storyboard.find((item: any) => Number(item?.sceneIndex) === sceneIndex) || {};
      const lockPrompt = buildCharacterLockPrompt({
        gender: s(b.gender).trim(),
        age: s(b.age).trim(),
        appearance: s(b.appearance || scene.character).trim(),
        outfit: s(b.outfit).trim(),
        hair: s(b.hair).trim(),
        optionalReferenceImage: s(b.optionalReferenceImage).trim(),
      });
      const currentImages = Array.isArray(workflow.outputs?.storyboardImages) ? workflow.outputs.storyboardImages : [];
      const sceneImage = currentImages.find((item: any) => Number(item?.sceneIndex) === sceneIndex)?.images?.[0] || "";
      const lockResult = locked && sceneImage ? await characterLockStep({ sceneImageUrl: sceneImage }) : { referenceCharacterUrl: "" };
      const updated = currentImages.map((item: any) =>
        Number(item?.sceneIndex) === sceneIndex
          ? { ...item, characterLocked: locked, referenceCharacterUrl: lockResult.referenceCharacterUrl || item?.referenceCharacterUrl }
          : item,
      );
      const next = saveWorkflowPatch(workflow, {
        currentStep: "characterLock",
        outputs: {
          storyboardImages: updated,
          storyboardConfirmed: false,
          lockedCharacterPrompt: lockPrompt,
          referenceCharacterUrl: lockResult.referenceCharacterUrl || workflow.outputs?.referenceCharacterUrl || "",
        },
      });
      return res.status(200).json({ ok: true, workflow: next });
    }

    if (opNormalized === "workflowuploadreferencecharacter") {
      if (req.method !== "POST") return res.status(405).json(fail("Method not allowed"));
      const workflow = readWorkflow(b.workflowId || b.id, b.workflow);
      const sceneIndex = Number(b.sceneIndex || 0);
      const referenceCharacterUrl = s(b.referenceCharacterUrl).trim();
      if (!sceneIndex) return res.status(400).json(fail("sceneIndex is required"));
      if (!referenceCharacterUrl) return res.status(400).json(fail("referenceCharacterUrl is required"));
      const currentImages = Array.isArray(workflow.outputs?.storyboardImages) ? workflow.outputs.storyboardImages : [];
      const updated = currentImages.map((item: any) =>
        Number(item?.sceneIndex) === sceneIndex ? { ...item, referenceCharacterUrl } : item,
      );
      const next = saveWorkflowPatch(workflow, {
        currentStep: "characterLock",
        outputs: {
          storyboardImages: updated,
          storyboardConfirmed: false,
          referenceImages: Array.from(new Set([...(workflow.outputs?.referenceImages || []), referenceCharacterUrl])),
          lockedCharacters: [{ characterId: `scene-${sceneIndex}`, referenceImage: referenceCharacterUrl }],
          referenceCharacterUrl,
        },
      });
      return res.status(200).json({ ok: true, workflow: next });
    }

    if (opNormalized === "workflowbackgroundremove") {
      if (req.method !== "POST") return res.status(405).json(fail("Method not allowed"));
      const workflow = readWorkflow(b.workflowId || b.id, b.workflow);
      const sceneIndex = Number(b.sceneIndex || 0);
      if (!sceneIndex) return res.status(400).json(fail("sceneIndex is required"));
      const currentImages = Array.isArray(workflow.outputs?.storyboardImages) ? workflow.outputs.storyboardImages : [];
      const target = currentImages.find((item: any) => Number(item?.sceneIndex) === sceneIndex);
      const sourceUrl = s(target?.referenceCharacterUrl || target?.images?.[0]).trim();
      if (!sourceUrl) return res.status(400).json(fail("reference character image is required"));
      const removed = await backgroundRemoveStep({ imageUrl: sourceUrl });
      const updated = currentImages.map((item: any) =>
        Number(item?.sceneIndex) === sceneIndex
          ? { ...item, backgroundStatus: "removed", characterPngUrl: removed.characterPngUrl }
          : item,
      );
      const next = saveWorkflowPatch(workflow, {
        currentStep: "backgroundRemove",
        outputs: {
          storyboardImages: updated,
          storyboardConfirmed: false,
          characterPngUrl: removed.characterPngUrl,
        },
      });
      return res.status(200).json({ ok: true, workflow: next });
    }

    if (opNormalized === "workflowconfirmstoryboard") {
      if (req.method !== "POST") return res.status(405).json(fail("Method not allowed"));
      const workflow = readWorkflow(b.workflowId || b.id, b.workflow);
      const scenesInput = Array.isArray(b.storyboard) ? b.storyboard : workflow.outputs?.storyboard;
      if (!Array.isArray(scenesInput) || scenesInput.length === 0) {
        return res.status(400).json(fail("storyboard is required"));
      }
      const scenes = scenesInput.map((scene: any, idx: number) =>
        normalizeStoryboardScene(scene, idx + 1, Number(workflow.outputs?.sceneDuration || 0) || 5),
      );
      const next = saveWorkflowPatch(workflow, {
        currentStep: "storyboard",
        outputs: { storyboard: scenes, storyboardConfirmed: true, storyboardConfirmedAt: Date.now() },
      });
      return res.status(200).json({ ok: true, workflow: next });
    }

    if (opNormalized === "workflowgeneratevideo") {
      if (req.method !== "POST") return res.status(405).json(fail("Method not allowed"));
      const workflow = readWorkflow(b.workflowId || b.id, b.workflow);
      if (!COMET_KEY && (!VAK || !VSK || !IAK || !ISK)) {
        return res.status(500).json(fail("COMETAPI_KEY or KLING_CN_VIDEO_ACCESS_KEY/KLING_CN_VIDEO_SECRET_KEY and KLING_CN_IMAGE_ACCESS_KEY/KLING_CN_IMAGE_SECRET_KEY are required"));
      }
      const storyboard = Array.isArray(workflow.outputs?.storyboard) ? workflow.outputs.storyboard : [];
      const storyboardImages = Array.isArray(workflow.outputs?.storyboardImages) ? workflow.outputs.storyboardImages : [];
      const lockedCharacterPrompt = s(workflow.outputs?.lockedCharacterPrompt).trim();
      const promptFromStoryboard = storyboard
        .map((scene: any) =>
          buildVideoPrompt({
            scenePrompt: s(scene?.scenePrompt).trim(),
            character: s(scene?.character).trim(),
            action: s(scene?.action).trim(),
            camera: s(scene?.camera).trim(),
            mood: s(scene?.mood).trim(),
            lighting: s(scene?.lighting).trim(),
            sceneDuration: Number(scene?.duration || 0) || Number(workflow.outputs?.sceneDuration || 0) || 5,
            lockedCharacterPrompt: lockedCharacterPrompt || undefined,
          }),
        )
        .filter(Boolean)
        .join("\n");
      const prompt = promptFromStoryboard || buildVideoPrompt({
        scenePrompt: s(workflow.outputs?.script || workflow.payload?.prompt).trim(),
        sceneDuration: Number(workflow.outputs?.sceneDuration || 0) || 5,
        lockedCharacterPrompt: lockedCharacterPrompt || undefined,
      });
      if (!prompt) return res.status(400).json(fail("missing prompt for video generation"));

      const uploadedRef = s(b.referenceImageUrl || b.referenceCharacterUrl || "").trim();
      const refsFromScenes = storyboardImages
        .map((item: any) =>
          s(
            item?.characterPngUrl ||
            item?.referenceCharacterUrl ||
            (Array.isArray(item?.images) ? item.images[0] : ""),
          ).trim(),
        )
        .filter(Boolean);
      const refsFromOutputs = [
        s(workflow.outputs?.characterPngUrl).trim(),
        s(workflow.outputs?.referenceCharacterUrl).trim(),
        ...(Array.isArray(workflow.outputs?.referenceImages) ? workflow.outputs.referenceImages.map((x: any) => s(x).trim()) : []),
      ].filter(Boolean);
      const referenceCandidates = Array.from(new Set([uploadedRef, ...refsFromScenes, ...refsFromOutputs].filter(Boolean)));
      const referenceImageUrl = referenceCandidates[0] || "";
      if (!referenceImageUrl) {
        return res.status(400).json(fail("reference image is required before video generation"));
      }

      const videoToken = jwtHS256(VAK, VSK);
      const imageToken = jwtHS256(IAK, ISK);
      const model = s(b.model || "kling-v2-6").trim() || "kling-v2-6";
      const created = await createKlingI2VTask(
        KLING_BASE,
        videoToken,
        imageToken,
        referenceImageUrl,
        prompt,
        model,
        "5"
      );
      if (!created.taskId) {
        const rawDetail = created.raw.json ?? created.raw.rawText;
        const rawMessage =
          s((created.raw.json as any)?.message).trim() ||
          s((created.raw.json as any)?.error).trim() ||
          s((created.raw.json as any)?.detail).trim() ||
          "";
        const detailMessage = rawMessage || "kling i2v task creation failed";
        return res.status(502).json(fail("kling i2v task creation failed", detailMessage, { raw: rawDetail }));
      }
      const polled = await pollKlingI2VTask(KLING_BASE, videoToken, created.taskId);
      if (!polled.ok) return res.status(502).json(fail(String(polled.error || "video generation failed")));
      const next = saveWorkflowPatch(workflow, {
        currentStep: "video",
        outputs: {
          videoProvider: "kling",
          videoModel: model,
          videoUrl: polled.videoUrl,
          referenceCharacterUrl: s(workflow.outputs?.referenceCharacterUrl).trim() || referenceImageUrl,
          referenceImages: Array.from(new Set([...(workflow.outputs?.referenceImages || []), referenceImageUrl])),
          videoErrorMessage: "",
        },
      });
      return res.status(200).json({ ok: true, workflow: next });
    }

    if (opNormalized === "workflowgeneratescenevideo") {
      if (req.method !== "POST") return res.status(405).json(fail("Method not allowed"));
      const workflow = readWorkflow(b.workflowId || b.id, b.workflow);
      const sceneIndex = Number(b.sceneIndex || 0);
      if (!sceneIndex) return res.status(400).json(fail("sceneIndex is required"));

      const storyboard = getStoryboardDraftFromBody(workflow, b);
      const storyboardImages = Array.isArray(workflow.outputs?.storyboardImages) ? workflow.outputs.storyboardImages : [];
      const scene = storyboard.find((item: any) => Number(item?.sceneIndex) === sceneIndex);
      if (!scene) return res.status(404).json(fail("scene not found"));
      const effectiveScene = {
        ...scene,
        scenePrompt: s(b.scenePrompt || scene.scenePrompt).trim() || s(scene.scenePrompt).trim(),
        primarySubject: s(b.primarySubject || scene.primarySubject || scene.character).trim() || s(scene.primarySubject || scene.character).trim(),
        character: s(b.character || scene.character).trim() || s(scene.character).trim(),
        action: s(b.action || scene.action).trim() || s(scene.action).trim(),
        camera: s(b.camera || scene.camera).trim() || s(scene.camera).trim(),
        mood: s(b.mood || scene.mood).trim() || s(scene.mood).trim(),
        lighting: s(b.lighting || scene.lighting).trim() || s(scene.lighting).trim(),
      };
      if (sceneNeedsRenderStill(effectiveScene)) {
        return res.status(409).json(fail(
          "multi-character scenes must use render stills instead of AI scene video generation",
          "此分镜检测为多角色或多人场景，请改为上传或生成静态展示图，最终在 Render 阶段插入。",
        ));
      }
      const sceneBundle = storyboardImages.find((item: any) => Number(item?.sceneIndex) === sceneIndex) || {};
      const characterImageUrl =
        s(sceneBundle?.characterPngUrl).trim() ||
        s(sceneBundle?.referenceCharacterUrl).trim() ||
        getSceneCharacterImages(sceneBundle)[0] ||
        "";
      const sceneImageUrls = getSceneEnvironmentImages(sceneBundle);
      const referenceImages = [...sceneImageUrls.slice(0, 1), characterImageUrl].map((value) => s(value).trim()).filter(Boolean);
      if (!characterImageUrl) return res.status(400).json(fail("character image is required before scene video generation"));
      if (!sceneImageUrls.length) return res.status(400).json(fail("at least one scene image is required before scene video generation"));

      const videoEngine = s(b.videoEngine || "seedance").trim().toLowerCase();
      if (videoEngine !== "seedance") {
        return res.status(410).json(fail("video_engine_retired", "Veo 已下线，请使用 Seedance"));
      }

      const prompt = simplifySceneVideoPrompt(effectiveScene);
      const preparedReferenceImages = await Promise.all(
        referenceImages.map((imageUrl, idx) => uploadWorkflowImageToBlob(imageUrl, `scene-video-${sceneIndex}-ref-${idx + 1}`, { mode: "video" })),
      );

      const aspectRatioInput = s(b.aspectRatio || "16:9").trim() || "16:9";
      const videoResolution = s(b.videoResolution || "720p").trim() === "1080p" ? "1080p" : "720p";

      let sceneVideoUrl = "";
      let videoDurationForUi = 8;
      let videoModel = "seedance-2.0";
      try {
        const { isEvolinkSeedanceConfigured, runEvolinkSeedanceVideo } = await import(
          "../server/services/evolinkSeedanceVideo.js"
        );
        if (!isEvolinkSeedanceConfigured()) {
          return res.status(503).json(fail("evolink_not_configured", "EVOLINK_API_KEY 未配置，Seedance 仅支持 EvoLink"));
        }
        const durationInput = parseSeedanceDurationInput(b.videoDuration ?? b.duration ?? effectiveScene.duration);
        const seedanceOut = await runEvolinkSeedanceVideo({
          prompt,
          imageUrl: preparedReferenceImages[0] || "",
          quality: videoResolution,
          duration: durationInput === "auto" ? 8 : durationInput,
          aspectRatio: aspectRatioInput,
          generateAudio: b.generateSceneVideoAudio !== false && b.generateSceneVideoAudio !== 0,
          version: "2.0",
        });
        sceneVideoUrl = seedanceOut.videoUrl;
        videoModel = seedanceOut.model;
        videoDurationForUi = durationInput === "auto" ? 8 : durationInput;
      } catch (err: any) {
        return res.status(502).json(fail("seedance_failed", err?.message || "Seedance 视频生成失败"));
      }

      const savedScene: any = storyboard.find((item: any) => Number(item?.sceneIndex) === sceneIndex) || {};
      const nextStoryboardImages = upsertStoryboardImageItem(storyboardImages, sceneIndex, (existing: any) => buildSceneAssetBundle(existing, sceneIndex, {
        prompt: s(savedScene?.scenePrompt).trim(),
        duration: videoDurationForUi,
        sceneVideoUrl,
        backgroundStatus: s(existing?.backgroundStatus).trim() || "not_removed",
        characterLocked: Boolean(existing?.characterLocked),
        referenceCharacterUrl: s(existing?.referenceCharacterUrl).trim(),
        characterPngUrl: s(existing?.characterPngUrl).trim(),
      }));
      const next = saveWorkflowPatch(workflow, {
        currentStep: "video",
        outputs: {
          script: s(b.script || workflow.outputs?.script).trim(),
          storyboard: storyboard.map((item: any) =>
            Number(item?.sceneIndex) === sceneIndex ? effectiveScene : item,
          ),
          storyboardImages: nextStoryboardImages,
          videoProvider: "evolink",
          videoModel,
          sceneVideoAspectRatio: aspectRatioInput,
          sceneVideoResolution: videoResolution,
        },
      });
      return res.status(200).json({
        ok: true,
        workflow: next,
        sceneVideoUrl,
        sceneIndex,
        status: "completed",
        videoEngine: "seedance",
      });
    }

    if (opNormalized === "workflowveopoll" || opNormalized === "workflowveosave") {
      return res.status(410).json(fail("video_engine_retired", "Veo 已下线，请使用 Seedance"));
    }

    if (opNormalized === "workflowgeneratevoice") {
      if (req.method !== "POST") return res.status(405).json(fail("Method not allowed"));
      const workflow = readWorkflow(b.workflowId || b.id, b.workflow);
      const dialogueText = s(b.dialogueText).trim() || s(workflow.outputs?.script).trim();
      const voicePrompt = buildVoicePrompt({
        dialogueText,
        style: s(b.voicePrompt || workflow.outputs?.voicePrompt).trim(),
        language: s(b.language || "中文").trim() || "中文",
      });
      const voice = s(b.voice || "nova").trim() || "nova";
      const voiceType = s(b.voiceType || workflow.outputs?.voiceType || "female").trim() || "female";
      const voiceStyle = s(b.voiceStyle || workflow.outputs?.voiceStyle).trim();
      if (!dialogueText) return res.status(400).json(fail("dialogueText is required"));
      const voiceResult = await generateSceneVoice({ dialogueText, voicePrompt, voice, voiceType, voiceStyle });
      if (!s(voiceResult.voiceUrl).trim()) {
        return res.status(502).json(
          fail(
            "voice_generation_failed",
            voiceResult.voiceErrorMessage || "Voice synthesis did not return a voiceUrl",
            {
              provider: voiceResult.voiceProvider,
              model: voiceResult.voiceModel,
              voice: voiceResult.voiceVoice,
            },
          ),
        );
      }
      const next = saveWorkflowPatch(workflow, {
        currentStep: "voice",
        outputs: {
          dialogueText,
          voicePrompt,
          voiceProvider: voiceResult.voiceProvider,
          voiceModel: voiceResult.voiceModel,
          voiceVoice: voiceResult.voiceVoice,
          voiceUrl: voiceResult.voiceUrl,
          voiceIsFallback: voiceResult.voiceIsFallback,
          voiceErrorMessage: voiceResult.voiceErrorMessage,
        },
      });
      return res.status(200).json({ ok: true, workflow: next });
    }

    if (opNormalized === "workflowgeneratescenevoice") {
      if (req.method !== "POST") return res.status(405).json(fail("Method not allowed"));
      const workflow = readWorkflow(b.workflowId || b.id, b.workflow);
      const sceneIndex = Number(b.sceneIndex || 0);
      if (!sceneIndex) return res.status(400).json(fail("sceneIndex is required"));
      const storyboard = getStoryboardDraftFromBody(workflow, b);
      const scene = storyboard.find((item: any) => Number(item?.sceneIndex) === sceneIndex);
      if (!scene) return res.status(404).json(fail("scene not found"));

      const dialogueText = buildSceneVoiceText(scene, b.dialogueText);
      if (!dialogueText) return res.status(400).json(fail("dialogueText is required"));
      const voiceType = s(b.voiceType || scene.voiceType || "female").trim() || "female";
      const voiceStyle = s(b.voiceStyle || scene.voiceStyle).trim();
      const voicePrompt = buildVoicePrompt({
        dialogueText,
        style: [s(b.voicePrompt || workflow.outputs?.voicePrompt).trim(), buildSceneVoiceStyleText(scene, voiceStyle)].filter(Boolean).join("，"),
        language: s(b.language || "中文").trim() || "中文",
      });
      const voice = s(b.voice || mapSceneVoiceTypeToVoice(voiceType)).trim() || mapSceneVoiceTypeToVoice(voiceType);
      const voiceResult = await generateSceneVoice({ dialogueText, voicePrompt, voice, voiceType, voiceStyle });
      if (!s(voiceResult.voiceUrl).trim()) {
        return res.status(502).json(
          fail(
            "voice_generation_failed",
            voiceResult.voiceErrorMessage || "Voice synthesis did not return a voiceUrl",
            { provider: voiceResult.voiceProvider, model: voiceResult.voiceModel, voice: voiceResult.voiceVoice },
          ),
        );
      }

      const currentImages = Array.isArray(workflow.outputs?.storyboardImages) ? workflow.outputs.storyboardImages : [];
      const storyboardImages = upsertStoryboardImageItem(currentImages, sceneIndex, (existing: any) =>
        buildSceneAssetBundle(existing, sceneIndex, {
          prompt: s(scene?.scenePrompt || existing?.prompt).trim(),
          sceneVoiceUrl: voiceResult.voiceUrl,
          sceneVoicePrompt: voicePrompt,
          sceneVoiceType: voiceType,
          sceneVoiceStyle: voiceStyle,
          sceneVoiceVoice: voiceResult.voiceVoice,
        }),
      );
      const nextStoryboard = storyboard.map((item: any) =>
        Number(item?.sceneIndex) === sceneIndex ? { ...item, voiceover: dialogueText, voiceType, voiceStyle } : item,
      );

      const next = saveWorkflowPatch(workflow, {
        currentStep: "voice",
        outputs: {
          storyboard: nextStoryboard,
          storyboardImages,
          voiceProvider: voiceResult.voiceProvider,
          voiceModel: voiceResult.voiceModel,
          voiceVoice: voiceResult.voiceVoice,
        },
      });
      return res.status(200).json({
        ok: true,
        workflow: next,
        sceneVoiceUrl: voiceResult.voiceUrl,
        sceneVoiceVoice: voiceResult.voiceVoice,
        sceneVoiceType: voiceType,
        sceneVoiceStyle: voiceStyle,
      });
    }

    if (opNormalized === "workflowgeneratemusic") {
      if (req.method !== "POST") return res.status(405).json(fail("Method not allowed"));
      if (!AIM_KEY) return res.status(500).json(fail("missing_env", "AIMUSIC_API_KEY is required", { detail: "AIMUSIC_API_KEY" }));
      const workflow = readWorkflow(b.workflowId || b.id, b.workflow);
      const requestedMusicProvider = normalizeMusicProvider(b.musicProvider || workflow.outputs?.musicProvider || "suno");
      const musicDuration = Number(b.musicDuration || 0) || 30;
      const storyboard = getStoryboardDraftFromBody(workflow, b);
      const scriptText = s(b.script || workflow.outputs?.script || workflow.payload?.prompt).trim();

      // ── 用 Gemini 3.1 Pro 生成 Suno 专用 music prompt（与成长营同链路）──
      let aiMusicPrompt = s(b.musicPrompt).trim(); // 若前端手动传入则直接用
      if (!aiMusicPrompt) {
        const storyboardMoodSummary = (Array.isArray(storyboard) ? storyboard : [])
          .slice(0, 20)
          .map((sc: any, idx: number) => {
            const themeLine = s(sc?.theme || sc?.mood || "").trim();
            const lighting = s(sc?.lighting).trim();
            const action = s(sc?.action).trim();
            const camera = s(sc?.camera).trim();
            const excerpt = truncateText(s(sc?.scenePrompt || ""), 140);
            return [
              `[Scene ${idx + 1}]`,
              themeLine && `theme:${themeLine}`,
              lighting && `light:${lighting}`,
              action && `action:${truncateText(action, 80)}`,
              camera && `camera:${camera}`,
              excerpt && `prompt:${excerpt}`,
            ].filter(Boolean).join(" · ");
          })
          .join("\n");
        const geminiMusicPromptRequest = `You are a professional film composer and music director.

The FIRST LINE must be one short English phrase distilling the **overall video theme / north-star mood** (like a logline for the score).

After that, on the same output, write the **Suno AI V5.5 instrumental prompt** (English only):
- Max 120 words total (including the first line)
- Genre, mood, tempo, key instruments, energy arc
- Purely instrumental, no vocals
- Suitable as cinematic short-video BGM

Output only this combined text (first line = theme distill, then the Suno prompt). No bullets, no explanation.

Script (excerpt):
${truncateText(scriptText, 500)}

Per-scene distilled themes / moods / beats:
${truncateText(storyboardMoodSummary, 3500)}`;

        try {
          const geminiResult = await callGeminiScriptGateway(geminiMusicPromptRequest);
          const geminiText = extractGoogleText(geminiResult?.raw).trim();
          if (geminiText) aiMusicPrompt = truncateText(geminiText, 200);
        } catch (_err) {
          // Gemini 失败时回退到关键词推导
        }
      }

      // 最终兜底：机械推导
      if (!aiMusicPrompt) {
        aiMusicPrompt = deriveMusicSeedFromStoryboard(storyboard, scriptText);
      }
      if (!aiMusicPrompt) return res.status(400).json(fail("musicPrompt is required"));

      // 送给 Suno 的 prompt 直接使用 Gemini 输出，不再套 buildMusicPrompt 壳
      const prompt = aiMusicPrompt;

      const createUrl = requestedMusicProvider === "udio" ? `${AIM_BASE}/api/v1/nuro/create` : `${AIM_BASE}/api/v1/sonic/create`;
      const taskUrlBase = requestedMusicProvider === "udio" ? `${AIM_BASE}/api/v1/nuro/task/` : `${AIM_BASE}/api/v1/sonic/task/`;
      const nuroWorkflowDuration = Math.max(30, Math.min(120, Math.floor(Number(musicDuration) || 60)));
      const createBody = requestedMusicProvider === "udio"
        ? {
            type: "bgm",
            version: "v2.0",
            description: truncateText(prompt, 200),
            duration: nuroWorkflowDuration,
          }
        : {
            task_type: "create_music",
            custom_mode: false,
            mv: "sonic-v5-5",
            gpt_description_prompt: prompt,
          };

      const created = await fetchJson(createUrl, {
        method: "POST",
        headers: { Authorization: `Bearer ${AIM_KEY}`, "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(createBody),
      });
      if (!created.ok) return res.status(502).json(fail("music_create_failed", "Music create request failed", { provider: requestedMusicProvider, raw: created.json ?? created.rawText }));
      const taskId = s(
        created.json?.data?.task_id ||
          created.json?.task_id ||
          created.json?.taskId ||
          created.json?.data?.id ||
          created.json?.id,
      ).trim();
      if (!taskId) return res.status(502).json(fail("missing_music_task_id", "Music task id is missing", { provider: requestedMusicProvider, raw: created.json ?? created.rawText }));

      let musicUrl = "";
      let rawTask: any = null;
      for (let i = 0; i < 40; i += 1) {
        await sleep(3000);
        const polled = await fetchJson(`${taskUrlBase}${encodeURIComponent(taskId)}`, {
          method: "GET",
          headers: { Authorization: `Bearer ${AIM_KEY}`, Accept: "application/json" },
        });
        let pollJson: any = polled.json ?? polled.rawText;
        if (requestedMusicProvider === "udio") {
          pollJson = normalizeNuroPollJson(pollJson);
        }
        rawTask = pollJson;
        const status = s(
          pollJson?.status ||
            pollJson?.state ||
            pollJson?.data?.[0]?.status ||
            pollJson?.data?.[0]?.state ||
            "",
        ).toLowerCase();
        musicUrl = extractMusicUrlFromPayload(pollJson);
        if (musicUrl) break;
        if (status === "failed" || status === "error" || status === "cancelled") {
          return res.status(502).json(fail("music_task_failed", deriveMusicError(status, rawTask), { provider: requestedMusicProvider, raw: rawTask }));
        }
      }
      if (!musicUrl) return res.status(502).json(fail("music_task_timeout_or_missing_music_url", "Music task timeout or missing music url", { provider: requestedMusicProvider, raw: rawTask }));
      let persistedMusicUrl = "";
      try {
        persistedMusicUrl = await uploadWorkflowAudioToBlob(musicUrl, "workflow-music");
      } catch (error: any) {
        return res.status(502).json(fail("music_download_failed", error?.message || String(error) || "music download failed", { provider: requestedMusicProvider, raw: rawTask }));
      }

      const next = saveWorkflowPatch(workflow, {
        currentStep: "music",
        outputs: {
          storyboard,
          musicProvider: requestedMusicProvider,
          musicPrompt: aiMusicPrompt,
          musicModel: "sonic-v5-5",
          musicDuration,
          musicUrl: persistedMusicUrl,
        },
      });
      return res.status(200).json({ ok: true, workflow: next, musicPrompt: aiMusicPrompt });
    }

    if (opNormalized === "workflowrendervideo" || opNormalized === "workflowrenderfinalvideo") {
      if (req.method !== "POST") return res.status(405).json(fail("Method not allowed"));
      const workflow = readWorkflow(b.workflowId || b.id, b.workflow);
      const storyboardImages = Array.isArray(workflow.outputs?.storyboardImages) ? workflow.outputs.storyboardImages : [];
      const storyboard = Array.isArray(workflow.outputs?.storyboard) ? workflow.outputs.storyboard : [];
      const includeSceneVoiceIndexes = Array.isArray(b.includeSceneVoiceIndexes)
        ? b.includeSceneVoiceIndexes.map((value: any) => Number(value || 0)).filter((value: number) => value > 0)
        : [];
      const hasExplicitSceneVoiceSelection = Array.isArray(b.includeSceneVoiceIndexes);
      const includeSceneVoiceSet = new Set(includeSceneVoiceIndexes);
      const sceneVideos = storyboardImages
        .filter((item: any) => s(item?.sceneVideoUrl).trim())
        .sort((a: any, b: any) => Number(a?.sceneIndex || 0) - Number(b?.sceneIndex || 0))
        .map((item: any) => ({
          sceneIndex: Number(item?.sceneIndex || 0),
          url: s(item?.sceneVideoUrl).trim(),
          duration: "8s",
          stillImageUrl: s(item?.renderStillImageUrl).trim() || undefined,
          stillDuration: sceneNeedsRenderStill(storyboard.find((scene: any) => Number(scene?.sceneIndex) === Number(item?.sceneIndex || 0))) ? "1.5s" : undefined,
          voiceUrl: !hasExplicitSceneVoiceSelection
            ? s(item?.sceneVoiceUrl).trim() || undefined
            : includeSceneVoiceSet.has(Number(item?.sceneIndex || 0))
            ? s(item?.sceneVoiceUrl).trim() || undefined
            : undefined,
          includeVoice: !hasExplicitSceneVoiceSelection || includeSceneVoiceSet.has(Number(item?.sceneIndex || 0)),
        }));
      if (!sceneVideos.length) return res.status(400).json(fail("sceneVideos are required before render"));
      const musicStartSec = Number(b.musicStartSec || 0);
      const musicEndSec = Number(b.musicEndSec || 0);
      const musicVolume = Number(b.musicVolume);
      const voiceVolume = Number(b.voiceVolume);
      const musicFadeInSec = Number(b.musicFadeInSec || 0);
      const musicFadeOutSec = Number(b.musicFadeOutSec || 0);
      const finalVideoUrl = await renderWorkflowFinalVideo({
        sceneVideos,
        musicUrl: s(b.musicUrl || workflow.outputs?.musicUrl || workflow.outputs?.generatedMusicUrl || "").trim() || undefined,
        voiceUrl: s(b.voiceUrl || workflow.outputs?.voiceUrl || workflow.outputs?.generatedVoiceUrl || "").trim() || undefined,
        musicStartSec: Number.isFinite(musicStartSec) && musicStartSec >= 0 ? musicStartSec : undefined,
        musicEndSec: Number.isFinite(musicEndSec) && musicEndSec > 0 ? musicEndSec : undefined,
        musicVolume: Number.isFinite(musicVolume) ? Math.max(0, musicVolume) : undefined,
        voiceVolume: Number.isFinite(voiceVolume) ? Math.max(0, voiceVolume) : undefined,
        musicFadeInSec: Number.isFinite(musicFadeInSec) && musicFadeInSec >= 0 ? musicFadeInSec : undefined,
        musicFadeOutSec: Number.isFinite(musicFadeOutSec) && musicFadeOutSec >= 0 ? musicFadeOutSec : undefined,
      });
      const next = saveWorkflowPatch(workflow, {
        currentStep: "render",
        status: "done",
        outputs: {
          finalVideoUrl,
          sceneVideos,
          musicStartSec: Number.isFinite(musicStartSec) && musicStartSec >= 0 ? musicStartSec : 0,
          musicEndSec: Number.isFinite(musicEndSec) && musicEndSec > 0 ? musicEndSec : 0,
          musicVolume: Number.isFinite(musicVolume) ? Math.max(0, musicVolume) : 0.35,
          voiceVolume: Number.isFinite(voiceVolume) ? Math.max(0, voiceVolume) : 1,
          musicFadeInSec: Number.isFinite(musicFadeInSec) && musicFadeInSec >= 0 ? musicFadeInSec : 0,
          musicFadeOutSec: Number.isFinite(musicFadeOutSec) && musicFadeOutSec >= 0 ? musicFadeOutSec : 0,
          includeSceneVoiceIndexes,
          renderProvider: "workflow-render",
          renderIsFallback: false,
          renderErrorMessage: "",
        },
      });
      return res.status(200).json({ ok: true, workflow: next, finalVideoUrl });
    }

    /**
     * 漫剧成片坞：各集 clip → 配乐 → 同源 Final Render 拼成长片。
     * Body: { clips?: [...], sceneVideos?: [...], musicUrl?, musicPrompt?, topic?, seriesTitle?, logline?, musicDuration? }
     */
    if (opNormalized === "manhuaassemblefinal") {
      if (req.method !== "POST") return res.status(405).json(fail("Method not allowed"));
      const viewer = await resolveJobUser(req);
      const access = resolveManhuaAssembleAccess({
        user: viewer ? { id: viewer.userId } : null, claimedUserId: b.userId,
      });
      if (!access.ok) return res.status(access.status).json(fail(access.error));
      // 旧同步口没有持久任务号，不能绕开正式队列的扣费、恢复与退款账本。
      return res.status(409).json(fail("manhua_assemble_queue_required", "请返回成片坞，通过正式合成按钮提交任务"));
    }

    if (opNormalized === "generatevoice") {
      if (req.method !== "POST") {
        return res.status(405).json({ ok: false, error: "Method not allowed" });
      }

      const dialogueText = s(b.dialogueText || b.text).trim();
      const voicePrompt = buildVoicePrompt({
        dialogueText,
        style: [s(b.voicePrompt).trim(), s(b.voiceStyle).trim()].filter(Boolean).join("，"),
        language: s(b.language || "中文").trim() || "中文",
      });
      const voice = s(b.voice || "nova").trim() || "nova";
      const voiceType = s(b.voiceType || "female").trim() || "female";
      const voiceStyle = s(b.voiceStyle).trim();
      const workflowId = s(b.workflowId).trim();

      const voiceResult = await generateSceneVoice({ dialogueText, voicePrompt, voice, voiceType, voiceStyle });
      let workflow: any = undefined;
      if (workflowId) {
        const current = getCoreWorkflow(workflowId);
        if (current) {
          workflow = {
            ...current,
            updatedAt: Date.now(),
            outputs: {
              ...(current.outputs || {}),
              dialogueText,
              voicePrompt,
              voiceProvider: voiceResult.voiceProvider,
              voiceModel: voiceResult.voiceModel,
              voiceVoice: voiceResult.voiceVoice,
              voiceUrl: voiceResult.voiceUrl,
              voiceIsFallback: voiceResult.voiceIsFallback,
              voiceErrorMessage: voiceResult.voiceErrorMessage,
              voiceType,
              voiceStyle,
            },
          };
          saveCoreWorkflow(workflow as any);
        }
      }

      return res.status(200).json({
        ok: true,
        ...voiceResult,
        workflow,
      });
    }

    if (op === "scriptGenerate") {
      if (req.method !== "POST") {
        return res.status(405).json({ ok: false, error: "Method not allowed" });
      }
      const prompt = s(b.prompt).trim();
      if (!prompt) return res.status(400).json({ ok: false, error: "missing prompt" });
      const generated = await generateScriptOnlyViaPromptBuilder({
        prompt,
        targetWords: Number(b.targetWords || 0) || undefined,
        targetScenes: Number(b.targetScenes || 0) || undefined,
        sceneDuration: Number(b.sceneDuration || 0) || undefined,
      });

      return res.status(200).json({
        ok: true,
        script: generated.script,
      });
    }

    if (op === "bananaGenerate" || op === "falImageGenerate" || op === "falImage") {
      if (req.method !== "POST") {
        return res.status(405).json({ ok: false, error: "Method not allowed" });
      }
      const prompt = s(b.prompt).trim();
      const numImages = Number(b.numImages || 1);
      const aspectRatio = s(b.aspectRatio || "auto");
      if (!prompt) return res.status(400).json({ ok: false, error: "missing prompt" });

      const result = await generateImageWithBanana({ prompt, numImages, aspectRatio });
      return res.status(200).json({
        ok: true,
        ...result,
        imageUrl: result.imageUrls[0] || null,
      });
    }

    /**
     * 六审第1条:旧同步出图入口停用(410)。真实主链=短入队 worker(canvas_gpt_image2),
     * 本入口曾是不扣费直调付费上游的旁门——无论登录与否一律拒绝,绝不触发图片上游。
     */
    if (opNormalized === "canvasgptimage2") {
      res.setHeader("Cache-Control", "no-store");
      return res.status(410).json({
        ok: false,
        error: "该同步出图入口已停用，请升级客户端并通过异步任务生成图片",
        code: "CANVAS_GPT_IMAGE2_SYNC_REMOVED",
      });
    }

    if (op === "klingT2V" || op === "klingI2V") {
      if (req.method !== "POST") {
        return res.status(405).json({ ok: false, error: "Method not allowed" });
      }
      const model = s(b.model || "kling-video").trim();
      const prompt = s(b.prompt).trim();

      if (!COMET_KEY && (!VAK || !VSK)) {
        return res.status(500).json({ ok: false, error: "COMETAPI_KEY or KLING_CN_VIDEO_ACCESS_KEY/KLING_CN_VIDEO_SECRET_KEY is not configured" });
      }
      const videoToken = jwtHS256(VAK, VSK);

      if (op === "klingI2V" && !s(b.imageUrl).trim()) {
        return res.status(400).json({ ok: false, error: "missing imageUrl" });
      }
      if (op === "klingT2V" && !prompt) {
        return res.status(400).json({ ok: false, error: "missing prompt" });
      }

      if (op === "klingI2V") {
        if (!COMET_KEY && (!IAK || !ISK)) {
          return res.status(500).json({ ok: false, error: "COMETAPI_KEY or KLING_CN_IMAGE_ACCESS_KEY/KLING_CN_IMAGE_SECRET_KEY is not configured" });
        }
        const imageToken = jwtHS256(IAK, ISK);
        const created = await createKlingI2VTask(
          KLING_BASE,
          videoToken,
          imageToken,
          s(b.imageUrl).trim(),
          prompt || "Cinematic motion shot with stable camera and rich detail.",
          model
        );
        if (!created.taskId) {
          const rawDetail = created.raw.json ?? created.raw.rawText;
          const rawMessage =
            s((created.raw.json as any)?.message).trim() ||
            s((created.raw.json as any)?.error).trim() ||
            s((created.raw.json as any)?.detail).trim() ||
            "kling i2v task creation failed";
          return res.status(502).json({ ok: false, error: rawMessage, raw: rawDetail });
        }
        const polled = await pollKlingI2VTask(KLING_BASE, videoToken, created.taskId);
        if (!polled.ok) return res.status(502).json({ ok: false, error: polled.error });
        return res.status(200).json({ ok: true, videoUrl: polled.videoUrl, provider: "kling", model });
      }

      const created = await createKlingT2VTask(KLING_BASE, videoToken, prompt, model);
      if (!created.taskId) {
        return res.status(502).json({ ok: false, error: "kling t2v task creation failed", raw: created.raw.json ?? created.raw.rawText });
      }
      const polled = await pollKlingT2VTask(KLING_BASE, videoToken, created.taskId);
      if (!polled.ok) {
        return res.status(502).json({ ok: false, error: polled.error });
      }
      return res.status(200).json({
        ok: true,
        videoUrl: polled.videoUrl,
      });
    }

    if (op === "aimusicSunoCreate") {
      if (!AIM_KEY) return res.status(500).json({ ok:false, error:"missing_env", detail:"AIMUSIC_API_KEY" });
      const r = await fetchJson(`${AIM_BASE}/api/v1/sonic/create`,{
        method:"POST",
        headers:{ "Authorization":"Bearer "+AIM_KEY, "Content-Type":"application/json", "Accept":"application/json" },
        body: JSON.stringify({ task_type:"create_music", custom_mode:false, mv:"sonic-v5-5", gpt_description_prompt: s(b.gpt_description_prompt || q.gpt_description_prompt || b.prompt || q.prompt || "") })
      });
      return res.status(r.ok?200:502).json({ ok:r.ok, status:r.status, url:r.url, raw:r.json ?? r.rawText });
    }

    if (op === "aimusicSunoTask") {
      if (!AIM_KEY) return res.status(500).json({ ok:false, error:"missing_env", detail:"AIMUSIC_API_KEY" });
      const taskId = s(q.taskId || q.task_id || b.taskId || b.task_id).trim();
      if (!taskId) return res.status(400).json({ ok:false, error:"missing_task_id" });
      const r = await fetchJson(`${AIM_BASE}/api/v1/sonic/task/${encodeURIComponent(taskId)}`,{
        method:"GET",
        headers:{ "Authorization":"Bearer "+AIM_KEY, "Accept":"application/json" }
      });
      return res.status(r.ok?200:502).json({ ok:r.ok, status:r.status, url:r.url, raw:r.json ?? r.rawText });
    }

    if (op === "aimusicUdioCreate") {
      if (!AIM_KEY) return res.status(500).json({ ok:false, error:"missing_env", detail:"AIMUSIC_API_KEY" });
      const desc = s(b.prompt || q.prompt || "").trim();
      const durRaw = Number(b.duration ?? q.duration ?? 60);
      const duration = Math.max(30, Math.min(120, Number.isFinite(durRaw) ? Math.floor(durRaw) : 60));
      const r = await fetchJson(`${AIM_BASE}/api/v1/nuro/create`,{
        method:"POST",
        headers:{ "Authorization":"Bearer "+AIM_KEY, "Content-Type":"application/json", "Accept":"application/json" },
        body: JSON.stringify({
          type: "bgm",
          version: "v2.0",
          description: truncateText(desc || "instrumental background music", 200),
          duration,
        }),
      });
      return res.status(r.ok?200:502).json({ ok:r.ok, status:r.status, url:r.url, raw:r.json ?? r.rawText });
    }

    if (op === "aimusicUdioTask") {
      if (!AIM_KEY) return res.status(500).json({ ok:false, error:"missing_env", detail:"AIMUSIC_API_KEY" });
      const taskId = s(q.taskId || q.task_id || b.taskId || b.task_id).trim();
      if (!taskId) return res.status(400).json({ ok:false, error:"missing_task_id" });
      const r = await fetchJson(`${AIM_BASE}/api/v1/nuro/task/${encodeURIComponent(taskId)}`,{
        method:"GET",
        headers:{ "Authorization":"Bearer "+AIM_KEY, "Accept":"application/json" }
      });
      const rawOut = normalizeNuroPollJson(r.json ?? null) ?? r.rawText;
      return res.status(r.ok?200:502).json({ ok:r.ok, status:r.status, url:r.url, raw: rawOut });
    }

    /**
     * Seedance：产品档 2.0 / 2.0-fast → OpenRouter（不回退 EvoLink）。
     * 已去掉产品侧 Mini 选项；仅 `probe=1` 内部探针可走 EvoLink Mini。
     * 2.5 仍走独立 op=seedance25。
     */
    /** 成片静音检测 → 建议细剪进出点（MVP，无大模型） */
    if (op === "suggestClipCuts") {
      if (req.method !== "POST") {
        return res.status(405).json({ ok: false, error: "Method not allowed" });
      }
      const videoUrl = s(b.videoUrl || q.videoUrl || "").trim();
      if (!/^https:\/\//i.test(videoUrl)) {
        return res.status(400).json({ ok: false, error: "请提供成片 HTTPS 地址" });
      }
      // 服务端要按这个链接代取视频：主机不得指向本机/内网/保留地址
      try {
        const { assertSafePublicUrl } = await import("../server/services/remoteImageFetch.js");
        await assertSafePublicUrl(new URL(videoUrl));
      } catch {
        return res.status(400).json({ ok: false, error: "成片地址不可用，请换一个公开可访问的地址" });
      }
      const rawShots = Array.isArray(b.shots) ? b.shots : [];
      const shots = rawShots
        .map((row: any) => ({
          shotIndex: Math.floor(Number(row?.shotIndex) || 0),
          durationSec: Number(row?.durationSec) || 0,
        }))
        .filter((row: { shotIndex: number; durationSec: number }) => row.shotIndex >= 1);
      const directorPrompt = s(b.directorPrompt || q.directorPrompt || "").trim();
      try {
        const { suggestManhuaClipCutsFromVideo } = await import(
          "../server/services/manhuaSuggestClipCuts.js"
        );
        const out = await suggestManhuaClipCutsFromVideo({
          videoUrl,
          shots,
          directorPrompt: directorPrompt || undefined,
        });
        return res.status(200).json({
          ok: true,
          durationSec: out.durationSec,
          speechRegions: out.speechRegions,
          segmentTrim: out.segmentTrim,
          segmentLabelZh: out.segmentLabelZh,
          fineCutByShot: out.fineCutByShot,
          windows: out.windows,
          windowSource: out.windowSource,
          shotPieces: out.shotPieces,
        });
      } catch (e: any) {
        const msg = String(e?.message || "suggest_failed");
        return res.status(502).json({
          ok: false,
          error:
            /ffmpeg|ffprobe|ENOENT/i.test(msg)
              ? "切点分析失败，请稍后重试"
              : msg.includes("download")
                ? "成片下载失败，请稍后重试"
                : "切点分析失败，请稍后重试",
        });
      }
    }

    /** 从有声成片抠参考音色 mp3（挂到 @角色 声线锁） */
    if (op === "extractClipAudio") {
      if (req.method !== "POST") {
        return res.status(405).json({ ok: false, error: "Method not allowed" });
      }
      const videoUrl = s(b.videoUrl || q.videoUrl || "").trim();
      const startSec = Number(b.startSec ?? q.startSec ?? 0);
      const durationSec = Number(b.durationSec ?? q.durationSec ?? 8);
      if (!/^https:\/\//i.test(videoUrl)) {
        return res.status(400).json({ ok: false, error: "请提供成片 HTTPS 地址" });
      }
      // 服务端要按这个链接代取视频：主机不得指向本机/内网/保留地址
      try {
        const { assertSafePublicUrl } = await import("../server/services/remoteImageFetch.js");
        await assertSafePublicUrl(new URL(videoUrl));
      } catch {
        return res.status(400).json({ ok: false, error: "成片地址不可用，请换一个公开可访问的地址" });
      }
      try {
        const { extractManhuaClipAudioToGcs } = await import(
          "../server/services/manhuaExtractClipAudio.js"
        );
        const out = await extractManhuaClipAudioToGcs({
          videoUrl,
          startSec,
          durationSec,
        });
        return res.status(200).json({
          ok: true,
          audioUrl: out.audioUrl,
          gcsUri: out.gcsUri,
          startSec: out.startSec,
          durationSec: out.durationSec,
          bytes: out.bytes,
        });
      } catch (e: any) {
        const msg = String(e?.message || "extract_failed");
        return res.status(502).json({
          ok: false,
          error:
            /ffmpeg|ENOENT/i.test(msg)
              ? "音频提取失败，请稍后重试"
              : msg.includes("download")
                ? "成片下载失败，请稍后重试"
                : "音频提取失败，请稍后重试",
        });
      }
    }

    /** 成片左上角标后期修补（本地 ffmpeg，不走上游无标导出） */
    if (op === "eraseAiCornerMark") {
      if (req.method !== "POST") {
        return res.status(405).json({ ok: false, error: "Method not allowed" });
      }
      const videoUrl = s(b.videoUrl || q.videoUrl || "").trim();
      if (!/^https:\/\//i.test(videoUrl)) {
        return res.status(400).json({ ok: false, error: "请提供成片 HTTPS 地址" });
      }
      // 服务端要按这个链接代取视频：主机不得指向本机/内网/保留地址
      try {
        const { assertSafePublicUrl } = await import("../server/services/remoteImageFetch.js");
        await assertSafePublicUrl(new URL(videoUrl));
      } catch {
        return res.status(400).json({ ok: false, error: "成片地址不可用，请换一个公开可访问的地址" });
      }
      try {
        const { eraseAiCornerMarkToGcs } = await import(
          "../server/services/eraseAiCornerMark.js"
        );
        const out = await eraseAiCornerMarkToGcs({ videoUrl });
        return res.status(200).json({
          ok: true,
          videoUrl: out.videoUrl,
          gcsUri: out.gcsUri,
          bytes: out.bytes,
          width: out.width,
          height: out.height,
          roi: out.roi,
        });
      } catch (e: any) {
        const msg = String(e?.message || "erase_failed");
        return res.status(502).json({
          ok: false,
          error:
            /ffmpeg|ffprobe|ENOENT/i.test(msg)
              ? "清除角标失败，请稍后重试"
              : /download/i.test(msg)
                ? "成片下载失败，请稍后重试"
                : /too_large/i.test(msg)
                  ? "成片过大，请缩短后再试"
                  : "清除角标失败，请稍后重试",
        });
      }
    }

    if (op === "manhuaCropSheet2x2") {
      if (req.method !== "POST") {
        return res.status(405).json({ ok: false, error: "Method not allowed" });
      }
      const viewer = await resolveJobUser(req);
      if (!viewer) return res.status(401).json({ ok: false, error: "请先登录" });
      const sheetUrl = s(b.sheetUrl || q.sheetUrl || "").trim();
      if (!/^https:\/\//i.test(sheetUrl) && !sheetUrl.startsWith("/api/canvas-media/")) {
        return res.status(400).json({ ok: false, error: "请提供拼板 HTTPS 地址" });
      }
      try {
        const { cropManhuaSheet2x2ToGcs } = await import(
          "../server/services/manhuaSheetGridCrop.js"
        );
        const tiles = await cropManhuaSheet2x2ToGcs({
          sheetUrl,
          userId: viewer.userId,
          existingTiles: b.existingTiles && typeof b.existingTiles === "object" ? b.existingTiles : undefined,
          objectPrefix: s(b.objectPrefix || q.objectPrefix || "").trim() || undefined,
        });
        return res.status(200).json({
          ok: true,
          tiles: tiles.map((t) => ({
            slot: t.slot,
            labelZh: t.labelZh,
            url: t.url,
            bytes: t.bytes,
          })),
        });
      } catch (e: any) {
        const msg = String(e?.message || "crop_failed");
        return res.status(502).json({
          ok: false,
          error: /download/i.test(msg)
            ? "拼板下载失败，请稍后重试"
            : /too_small|invalid/i.test(msg)
              ? "这张图不是四格拼板，无法切分"
              : "拼板切分失败，请稍后重试",
        });
      }
    }

    /**
     * 视频高清放大（WaveSpeed · ByteDance Video Upscaler）。
     *
     * **不绑漫剧**：自由画布的单条成片、合成后的整集、用户自己上传的视频都能走这条，
     * 单独按秒计费。有人就是拿 2.5 出单条视频、根本不做漫剧，这条也得赚得到。
     *
     * 为什么必须有：**2K 在 Seedance 全系不存在**（上游枚举只有 480p/720p/1080p/4K），
     * 2.5 更是只到 720p —— 用最贵的模型反而卡在最低画质。超分把 720p 补到 2K/4K，
     * 成本只占总花费的 12.7%（4K 超分 $0.0288/秒 vs 原生 4K 生成 $1.0126/秒）。
     */
    if (op === "videoEnhanceImport") {
      if (req.method !== "POST") return res.status(405).json({ ok: false });
      const viewer = await resolveJobUser(req);
      if (!viewer) return res.status(401).json({ ok: false, error: "请先登录" });
      try {
        const { importVideoEnhanceSource } = await import("../server/services/videoEnhanceSource.js");
        return res.status(200).json({ ok: true, source: await importVideoEnhanceSource(viewer.userId, s(b.videoUrl).trim()) });
      } catch (error) { return res.status(400).json({ ok: false, error: error instanceof Error ? error.message : "成品导入失败" }); }
    }

    if (op === "videoEnhanceProbe" || op === "videoEnhanceList") {
      const viewer = await resolveJobUser(req);
      if (!viewer) return res.status(401).json({ ok: false, error: "请先登录" });
      if (op === "videoEnhanceList") {
        const { listVideoEnhanceTasks } = await import("../server/services/canvasVideoTask.js");
        return res.status(200).json({ ok: true, tasks: await listVideoEnhanceTasks(viewer.userId, s(q.scopeKey).trim()) });
      }
      if (req.method !== "POST") return res.status(405).json({ ok: false });
      try {
        const { probeVideoEnhanceSource } = await import("../server/services/videoEnhanceSource.js");
        const measured = await probeVideoEnhanceSource(viewer.userId, s(b.videoUrl).trim(), true);
        const { verifiedSourceUrl, canonicalSource, ...metadata } = measured;
        return res.status(200).json({ ok: true, metadata: { ...metadata, sourceUrl: s(b.videoUrl).trim() } });
      } catch {
        return res.status(400).json({ ok: false, error: "无法读取本人已登记的成片，请重新选择可播放的当前版本" });
      }
    }

    if (op === "videoUpscale" || op === "videoInterpolate") {
      if (req.method !== "POST") {
        return res.status(405).json({ ok: false, error: "Method not allowed" });
      }
      const {
        canWavespeedUpscale,
        normalizeWavespeedUpscaleTarget,
      } = await import("../shared/wavespeedVideoUpscaleModels.js");
      const { canvasVideoUpscaleCredits } = await import("../shared/canvasGenerationPricing.js");
      const { isWavespeedUpscaleConfigured } = await import(
        "../server/services/wavespeedVideoUpscale.js"
      );
      if (!isWavespeedUpscaleConfigured()) {
        return res.status(503).json({ ok: false, error: "高清放大暂不可用，请稍后重试" });
      }

      const videoUrl = s(b.videoUrl || b.url || q.videoUrl || "").trim();
      if (!/^(?:https?:\/\/|gs:\/\/)/i.test(videoUrl)) {
        return res.status(400).json({ ok: false, error: "请提供一条可访问的视频地址" });
      }
      if (b.frameInterpolationProvider !== undefined && b.frameInterpolationProvider !== "wavespeed") return res.status(400).json({ ok: false, error: "请选择当前可用的AI补帧方式" });
      const frameTargetFps = b.targetFps === undefined ? undefined : Number(b.targetFps);
      const normalizedTarget = normalizeWavespeedUpscaleTarget(b.target ?? b.resolution ?? q.target);
      const target = op === "videoInterpolate" || normalizedTarget === "1080p" ? undefined : normalizedTarget ?? undefined;
      if ((op === "videoInterpolate" || frameTargetFps !== undefined) && frameTargetFps !== 30) {
        return res.status(400).json({ ok: false, error: "当前只支持30帧，60帧功能已停用；未扣积分" });
      }
      if (op === "videoUpscale" && !target) {
        return res.status(400).json({ ok: false, error: "高清放大目标只支持 2K 或 4K" });
      }
      const viewer = await resolveJobUser(req);
      if (!viewer) return res.status(401).json({ ok: false, error: "请先登录后再使用高清放大" });
      const declaredDuration = Number(b.durationSec ?? q.durationSec);
      if (!Number.isFinite(declaredDuration) || declaredDuration <= 0 || declaredDuration > 600) {
        return res.status(400).json({ ok: false, error: "请提供1至600秒的有效视频时长" });
      }
      const { probeVideoEnhanceSource } = await import("../server/services/videoEnhanceSource.js");
      let measured;
      try { measured = await probeVideoEnhanceSource(viewer.userId, videoUrl, Boolean(b.scopeKey) || op === "videoInterpolate"); }
      catch { return res.status(400).json({ ok: false, error: "无法核验视频，请重新上传可播放且不超过600秒的视频" }); }
      const { durationSec, sourceResolution } = measured;
      if (durationSec !== Math.ceil(declaredDuration)) {
        return res.status(409).json({ ok: false, error: "视频实际时长与报价不同，请重新选择原片确认费用" });
      }
      if (op === "videoUpscale" && !canWavespeedUpscale(sourceResolution, target)) {
        return res.status(400).json({ ok: false, error: "原片已达到目标档位，或不支持继续放大" });
      }

      // 增强按每开始30秒统一定价；纯补帧不重复扣超分积分。
      const { canvasVideoFrameCredits } = await import("../shared/canvasGenerationPricing.js");
      if (frameTargetFps && (!measured.fps || measured.fps <= 0)) return res.status(400).json({ ok: false, error: "补帧需要有效的原片帧率" });
      const framePasses = frameTargetFps && measured.fps! < frameTargetFps - 0.1 ? Math.ceil(Math.log2((frameTargetFps - 0.1) / measured.fps!)) : 0;
      if (framePasses && (sourceResolution === "2k" || sourceResolution === "4k")) return res.status(400).json({ ok: false, error: "请使用未超分原视频先做AI补帧，再选择2K或4K超分" });
      if (op === "videoInterpolate" && !framePasses) return res.status(400).json({ ok: false, error: "原片已达到目标帧率，或无法核验有效帧率" });
      const credits = frameTargetFps ? canvasVideoFrameCredits(durationSec, frameTargetFps as 30 | 60) + (target ? canvasVideoUpscaleCredits(target, durationSec) : 0) : canvasVideoUpscaleCredits(target!, durationSec);
      const label = frameTargetFps ? `${target ? target.toUpperCase() + "超分·" : "云端补帧·"}${frameTargetFps}帧（${durationSec}s）` : `高清放大·${target!.toUpperCase()}（${durationSec}s）`;


      /**
       * 异步任务化（原先同步等上游 3–10+ 分钟，部署重启会「钱扣了、退款逻辑随进程
       * 一起死」）。幂等键缺省用「用户+源视频+档位」这个天然业务键：同一条片升同一档，
       * POST 重试/断线重发都只有一笔扣费一个任务。既有任务 failed（已退分）时放行重开。
       */
      const idemKey =
        s(b.idempotencyKey || "").trim() || (frameTargetFps
          ? `enhance:${measured.canonicalSource}:${target || "source"}:${frameTargetFps}:wavespeed-audio-v1`
          : `upscale:${measured.canonicalSource}:${target}`);
      // D（0915）：意图裁决先于扣费；扣费 marker 与建单键都跟 intentId 走（缺省即旧 idemKey）
      const intentId = s(b.intentId || q.intentId || "").trim() || idemKey;
      const taskInput = {
        engine: "wavespeed-upscale" as const,
        label,
        prompt: "",
        duration: durationSec,
        resolution: target || sourceResolution,
        upscaleSourceUrl: measured.canonicalSource,
        upscaleTarget: target,
        frameTargetFps: frameTargetFps as 30 | 60 | undefined,
        framePasses: frameTargetFps ? framePasses : undefined,
        enhanceOriginalSource: measured.canonicalSource,
        enhanceScopeKey: s(b.scopeKey).trim() || undefined,
      };
      const intentGate = await gateCanvasIntentBeforeCharge({
        userId: viewer.userId,
        intentId,
        operation: op,
        taskInput,
      });
      const intentReply = await canvasIntentStepReply(intentGate.step, viewer.userId);
      if (intentReply) return res.status(intentReply.status).json(intentReply.body);
      const marker = chargeMarkerFor(viewer.userId, intentId);
      const { deductCreditsAmount, refundCredits } = await import("../server/credits.js");
      let charged = 0;
      let reusedPriorCharge = false;
      let deduct: PaidJobDeductSnapshot | undefined;
      const prior = await findPriorChargeByMarker(viewer.userId, marker);
      if (prior) {
        charged = prior.credits;
        deduct = prior.deduct;
        reusedPriorCharge = true;
      } else {
        try {
          const out = await deductCreditsAmount(
            viewer.userId,
            credits,
            "canvasVideoClip",
            `${label} ${marker}`,
            // DB 唯一键：并发重试双扣的最后防线（第五轮复审 P0·7）
            { chargeKey: marker },
          );
          charged = out.cost;
          deduct = {
            source: out.source,
            teamId: "teamId" in out ? out.teamId : undefined,
            teamMemberId: "teamMemberId" in out ? out.teamMemberId : undefined,
          };
        } catch (deductError) {
          await releaseCanvasIntentAfterChargeFailure({ userId: viewer.userId, intentId, holderId: intentGate.holderId });
          const { InsufficientCreditsError } = await import("../server/credits.js");
          if (deductError instanceof InsufficientCreditsError) {
            return res.status(402).json({
              ok: false,
              error: `积分不足：本次高清放大需要 ${credits} 积分`,
            });
          }
          console.error("[videoUpscale] 扣费失败（未扣费）:", deductError);
          return res.status(503).json({ ok: false, error: "扣费服务暂不可用，本次未扣费，请稍后重试" });
        }
      }
      // fencing：被接管的旧执行者在这里出局，不得继续建单
      const intentCharged = await markCanvasIntentStage({
        userId: viewer.userId,
        intentId,
        holderId: intentGate.holderId,
        stage: "charged",
        chargeKey: marker,
      });
      if (!intentCharged) {
        const fenced = canvasIntentFencedReply(intentId);
        return res.status(fenced.status).json(fenced.body);
      }
      try {
        const { createCanvasVideoTask } = await import("../server/services/canvasVideoTask.js");
        const task = await createCanvasVideoTask({
          ...taskInput,
          taskId: intentGate.taskId,
          userId: viewer.userId,
          creditsCharged: charged,
          idempotencyKey: intentId,
          deduct,
        });
        await markCanvasIntentStage({
          userId: viewer.userId,
          intentId,
          holderId: intentGate.holderId,
          stage: "task_created",
        });
        return res.status(200).json({
          ok: true,
          async: true,
          taskId: task.taskId,
          status: task.status,
          target,
          targetFps: frameTargetFps,
          durationSec,
          creditsUsed: task.creditsCharged || charged,
          provider: "wavespeed",
          videoUrl: task.videoUrl || undefined,
        });
      } catch (error: unknown) {
        // 只退本请求周期新扣的那笔；复用的旧扣费属于上一次周期，乱退会与其任务对不上账。
        // 统一走账本两阶段退款：按 deduct 同源退（团队不退个人）、失败有 durable 兜底
        let refundNote = "";
        if (charged > 0 && !reusedPriorCharge) {
          const outcome = await refundCanvasChargeOnCreateFail(
            { userId: viewer.userId, credits: charged, deduct, chargeKey: marker },
            label,
          );
          refundNote =
            outcome === "refunded"
              ? "（费用已退回）"
              : outcome === "pending"
                ? "（退款处理中，将自动补退）"
                : "（退款受阻已记录，需人工对账）";
        }
        return res.status(502).json({
          ok: false,
          error: (error instanceof Error ? error.message : "高清放大失败，请稍后重试") + refundNote,
        });
      }
    }

    /**
     * MiniMax H3（Hailuo 3）· OpenRouter POST /api/v1/videos。
     * 画布 videoModel=minimax-hailuo-3；音视频参考使用 EvoLink，纯图保留既有通道。
     */
    if (op === "hailuo3Video") {
      if (req.method !== "POST") {
        return res.status(405).json({ ok: false, error: "Method not allowed" });
      }
      // 成片一段真金白银（2K · 15s），未登录不得起片
      const hailuoViewer = await resolveJobUser(req);
      if (!hailuoViewer) {
        return res.status(401).json({ ok: false, error: "请先登录后再生成成片" });
      }
      const prompt =
        s(b.prompt || q.prompt || "").trim() || "Cinematic motion shot with stable camera and rich detail.";
      const imageUrl = s(b.imageUrl || q.imageUrl || "").trim() || undefined;
      const imageUrls = Array.isArray(b.imageUrls)
        ? b.imageUrls.map((u: unknown) => s(u)).filter(Boolean)
        : undefined;
      const videoUrls = Array.isArray(b.videoUrls) ? b.videoUrls.map((u: unknown) => s(u).trim()).filter(Boolean) : [];
      const rawAudioUrls = Array.isArray(b.audioUrls) ? b.audioUrls.map((u: unknown) => s(u).trim()).filter(Boolean) : [];
      const useEvolink = videoUrls.length > 0 || rawAudioUrls.length > 0;
      let audioReferences: string[] = [];
      const aspectRatio = s(b.aspectRatio || q.aspectRatio || "16:9").trim() || "16:9";
      const generateAudio = !(
        String(b.generateAudio ?? q.generateAudio ?? "1").trim() === "0" || b.generateAudio === false
      );
      if (useEvolink && !generateAudio) {
        return res.status(400).json({ ok: false, error: "H3参考模式生成原生音频，不支持关闭；本次未扣费" });
      }
      try {
        const { isOpenRouterHailuoConfigured } = await import(
          "../server/services/openrouterHailuoVideo.js"
        );
        const { isEvolinkH3Configured, buildEvolinkH3Body } = await import("../server/services/evolinkHailuoVideo.js");
        if (useEvolink ? !isEvolinkH3Configured() : !isOpenRouterHailuoConfigured()) {
          return res.status(503).json({
            ok: false,
            error: "视频服务暂不可用，请稍后重试",
          });
        }
        const {
          CANVAS_VIDEO_MODEL_HAILUO_H3,
          clampHailuoOpenRouterDuration,
          normalizeHailuoOpenRouterResolution,
        } = await import("../shared/hailuoOpenRouterModels.js");
        /**
         * 时长三档 5/10/15，画质两档 768p/2K（用户 2026-08-09 拍板）。
         * 认不出一律回落 15s / 768p——宁可便宜出片，不要按高清收钱却拿不到高清。
         */
        const duration = clampHailuoOpenRouterDuration(b.duration ?? q.duration);
        const resolution = normalizeHailuoOpenRouterResolution(
          b.videoResolution ?? b.resolution ?? q.resolution,
        );
        /**
         * 只算一次，label / 扣费 / 任务参数 / 响应全用它，避免四处各归一化一遍再漂移。
         * 计价表没有 768p 档，H3 草稿档折到 720p 价；2K 才按 2K 收。
         */
        if (useEvolink) {
          try {
            const { resolveCanvasVideoAudioReference } = await import("../server/services/canvasVideoAudioReference.js");
            const audio = await Promise.all(rawAudioUrls.map((reference: string) => resolveCanvasVideoAudioReference({ reference, ownerUserId: hailuoViewer.userId })));
            audioReferences = audio.map(a => a.storedReference);
            const media = { videoUrls, audioUrls: audio.map(a => a.url) };
            buildEvolinkH3Body({ prompt, imageUrls: Array.from(new Set([imageUrl, ...(imageUrls || [])].filter(Boolean) as string[])), ...media, duration, resolution, aspectRatio });
            const { preflightH3ReferenceMedia } = await import("../server/services/hailuoReferencePreflight.js");
            await preflightH3ReferenceMedia(media);
          } catch {
            return res.status(400).json({ ok: false, error: "H3 参考素材校验未通过，请核对格式、归属与音视频各合计不超过15秒；本次未扣费" });
          }
        }
        const billedResolution = resolution === "2K" ? "2K" : "720p";
        const label = `画布成片·H3（${resolution}·${duration}s）`;
        let preparedPilot: PreparedManhuaPilot;
        try {
          assertManhuaPilotMetadataPresent(b.manhuaPilot, b.episodeIndex, b.clipIndex);
          preparedPilot = await prepareManhuaPilotForVideo({
            userId: hailuoViewer.userId,
            raw: b.manhuaPilot,
            actualVideoModel: "minimax-hailuo-3",
            durationSec: duration,
          });
          const existing = await existingManhuaPilotTaskPayload(preparedPilot, hailuoViewer.userId);
          if (existing?.missingTask) {
            throw new Error("试片提交状态待服务端核对，已停止重复生成；请稍后刷新状态");
          }
          if (existing?.taskId) {
            return res.status(200).json({
              ok: true,
              async: true,
              ...existing,
              provider: "existing",
              version: "hailuo-3",
              resolution,
            });
          }
        } catch (error) {
          return res.status(409).json({
            ok: false,
            error: error instanceof Error ? error.message : "试片审核状态不可用，请稍后重试",
          });
        }
        const requestKey =
          (preparedPilot.kind === "pilot" ? preparedPilot.idempotencyKey : "") ||
          s(b.idempotencyKey || q.idempotencyKey || "").trim() ||
          `srvh3_${Date.now().toString(36)}_${randomUUID().slice(0, 8)}`;
        // D（0915）：意图裁决先于扣费。试片以 registry 键为准；否则认客户端 intentId；缺省等于旧 requestKey
        const intentId =
          (preparedPilot.kind === "pilot" ? preparedPilot.idempotencyKey : "") ||
          s(b.intentId || q.intentId || "").trim() ||
          requestKey;
        const taskInput = {
          ...manhuaPilotTaskFields(preparedPilot),
          engine: useEvolink ? "hailuo-evolink" as const : "hailuo-openrouter" as const,
          videoUrls: useEvolink ? videoUrls : undefined,
          audioUrls: useEvolink ? audioReferences : undefined,
          label,
          prompt,
          imageUrl,
          imageUrls,
          aspectRatio,
          duration,
          resolution,
          generateAudio,
        };
        const intentGate = await gateCanvasIntentBeforeCharge({
          userId: hailuoViewer.userId,
          intentId,
          operation: "hailuo3Video",
          taskInput,
        });
        const intentReply = await canvasIntentStepReply(intentGate.step, hailuoViewer.userId);
        if (intentReply) {
          // 409/503 零扣费：释放试片 submitting 预留（R1 1464-06）；202/既有任务不释放
          return res
            .status(intentReply.status)
            .json(await releasePilotOnIntentReject(preparedPilot, hailuoViewer.userId, intentReply));
        }
        const charged = await chargeCanvasVideoCredits(req, {
          idempotencyKey: intentId,
          durationSec: duration,
          episodeIndex: b.episodeIndex,
          label,
          resolution: billedResolution,
          videoModel: CANVAS_VIDEO_MODEL_HAILUO_H3,
        });
        if (!charged.ok) {
          await releaseCanvasIntentAfterChargeFailure({ userId: hailuoViewer.userId, intentId, holderId: intentGate.holderId });
          const stateError = await settlePreparedManhuaPilotChargeFailure(
            preparedPilot,
            hailuoViewer.userId,
            charged,
          );
          return res.status(stateError ? 503 : charged.status).json({
            ok: false,
            error: stateError ? `${charged.error}；${stateError}` : charged.error,
          });
        }
        try {
          // fencing：被接管的旧执行者在这里出局，不得继续建单
          const intentCharged = await markCanvasIntentStage({
            userId: hailuoViewer.userId,
            intentId,
            holderId: intentGate.holderId,
            stage: "charged",
            chargeKey: charged.chargeKey,
          });
          if (!intentCharged) {
            const fenced = canvasIntentFencedReply(intentId);
            return res.status(fenced.status).json(fenced.body);
          }
          const { createCanvasVideoTask } = await import("../server/services/canvasVideoTask.js");
          const task = await createCanvasVideoTask({
            ...taskInput,
            taskId: intentGate.taskId,
            userId: charged.userId,
            creditsCharged: charged.credits,
            deduct: charged.deduct,
            idempotencyKey: intentId,
          });
          await markCanvasIntentStage({
            userId: hailuoViewer.userId,
            intentId,
            holderId: intentGate.holderId,
            stage: "task_created",
          });
          await reconcilePreparedManhuaPilotTask(preparedPilot, task);
          return res.status(200).json({
            ok: true,
            async: true,
            taskId: task.taskId,
            status: task.status,
            videoUrl: task.videoUrl || undefined,
            provider: useEvolink ? "evolink" : "openrouter",
            version: "hailuo-3",
            resolution,
            creditsUsed: charged.credits,
          });
        } catch (error: any) {
          const pilotSettlement = await settlePreparedManhuaPilotCreateFailure(
            preparedPilot,
            hailuoViewer.userId,
            error instanceof Error ? error.message : "试片任务创建失败",
          );
          const refundOutcome = pilotSettlement.allowRefund
            ? await refundCanvasChargeOnCreateFail(charged, label)
            : "skipped";
          if (error instanceof Error && refundOutcome !== "skipped") {
            error.message +=
              refundOutcome === "refunded"
                ? "（费用已退回）"
                : refundOutcome === "pending"
                  ? "（退款处理中，将自动补退）"
                  : "（退款受阻已记录，需人工对账）";
          }
          if (error instanceof Error && !pilotSettlement.allowRefund) {
            error.message += "（任务结果待核对，未自动退款）";
          }
          if (error instanceof Error && pilotSettlement.message) {
            error.message += `；${pilotSettlement.message}`;
          }
          throw error;
        }
      } catch (e: any) {
        return res.status(502).json({ ok: false, error: e?.message || "hailuo3_failed" });
      }
    }

    /**
     * Happy Horse 1.1 · OpenRouter。
     * 画布 videoModel=happyhorse-1.1；首帧图生；时长钳制 5/10/15（最长 15s）。
     */
    if (op === "wan30Video") {
      if (req.method !== "POST") {
        return res.status(405).json({ ok: false, error: "Method not allowed" });
      }
      const wanViewer = await resolveJobUser(req);
      if (!wanViewer) {
        return res.status(401).json({ ok: false, error: "请先登录后再生成成片" });
      }
      const prompt =
        s(b.prompt || q.prompt || "").trim() || "Cinematic motion shot with stable camera and rich detail.";
      const rawImages: unknown[] = Array.isArray(b.imageUrls) ? b.imageUrls : [];
      const imageUrls = rawImages
        .map((u) => s(u).trim())
        .filter((u) => /^https?:\/\//i.test(u));
      const firstImage = s(b.imageUrl || q.imageUrl || "").trim();
      if (firstImage && !imageUrls.includes(firstImage)) imageUrls.unshift(firstImage);
      if (!imageUrls.length) {
        return res.status(400).json({ ok: false, error: "Wan 3.0 成片需要至少一张参考图" });
      }
      const rawAudios: unknown[] = Array.isArray(b.audioUrls) ? b.audioUrls : [];
      const audioUrls = rawAudios
        .map((u) => s(u).trim())
        .filter((u) => /^https?:\/\//i.test(u));
      const rawVideos: unknown[] = Array.isArray(b.videoUrls) ? b.videoUrls : [];
      const videoUrls = Array.from(
        new Set(
          rawVideos
            .map((u) => s(u).trim())
            .filter((u) => /^https?:\/\//i.test(u)),
        ),
      );
      const aspectRatio = s(b.aspectRatio || q.aspectRatio || "9:16").trim() || "9:16";
      try {
        // 0825 拍板：Wan 3.0 三通道（OpenRouter → EvoLink → WaveSpeed）。
        // 七审第9条：闸口按**本单资格**判——带参考音频/视频的单子必须有一条吃得下的通道，
        // 否则会先扣费后必然全链拒单（扣费/退款摩擦）。
        const { clampWan30Duration, normalizeWan30Resolution, WAN30_REFERENCE_MAX } = await import(
          "../shared/wanWavespeedModels.js"
        );
        const overLimit = [
          imageUrls.length > WAN30_REFERENCE_MAX.image
            ? `参考图上限 ${WAN30_REFERENCE_MAX.image} 张，实际收到 ${imageUrls.length} 张`
            : "",
          audioUrls.length > WAN30_REFERENCE_MAX.audio
            ? `参考音频上限 ${WAN30_REFERENCE_MAX.audio} 条，实际收到 ${audioUrls.length} 条`
            : "",
          videoUrls.length > WAN30_REFERENCE_MAX.video
            ? `参考视频上限 ${WAN30_REFERENCE_MAX.video} 条，实际收到 ${videoUrls.length} 条`
            : "",
        ].filter(Boolean);
        if (overLimit.length) {
          return res
            .status(400)
            .json({ ok: false, error: `当前视频引擎：${overLimit.join("；")}` });
        }
        const { hasEligibleWan30Channel } = await import("../server/services/wan30Channels.js");
        if (!hasEligibleWan30Channel({
          hasAudioRefs: audioUrls.length > 0,
          hasVideoRefs: videoUrls.length > 0,
        })) {
          return res.status(503).json({ ok: false, error: "视频生成通道暂不可用，请稍后重试" });
        }
        const duration = clampWan30Duration(b.duration ?? b.durationSec ?? q.duration);
        const resolution = normalizeWan30Resolution(b.resolution || q.resolution);
        const label = `画布成片·Wan 3.0（${resolution}·${duration}s·排队较长）`;
        let preparedPilot: PreparedManhuaPilot;
        try {
          assertManhuaPilotMetadataPresent(b.manhuaPilot, b.episodeIndex, b.clipIndex);
          preparedPilot = await prepareManhuaPilotForVideo({
            userId: wanViewer.userId,
            raw: b.manhuaPilot,
            actualVideoModel: "wan-3.0",
            durationSec: duration,
          });
          const existing = await existingManhuaPilotTaskPayload(preparedPilot, wanViewer.userId);
          if (existing?.missingTask) {
            throw new Error("试片提交状态待服务端核对，已停止重复生成；请稍后刷新状态");
          }
          if (existing?.taskId) {
            return res.status(200).json({
              ok: true,
              async: true,
              ...existing,
              provider: "existing",
              version: "wan-3.0",
              resolution,
            });
          }
        } catch (error) {
          return res.status(409).json({
            ok: false,
            error: error instanceof Error ? error.message : "试片审核状态不可用，请稍后重试",
          });
        }
        const requestKey =
          (preparedPilot.kind === "pilot" ? preparedPilot.idempotencyKey : "") ||
          s(b.idempotencyKey || q.idempotencyKey || "").trim() ||
          `srvwan_${Date.now().toString(36)}_${randomUUID().slice(0, 8)}`;
        // D（0915）：意图裁决先于扣费。试片以 registry 键为准；否则认客户端 intentId；缺省等于旧 requestKey
        const intentId =
          (preparedPilot.kind === "pilot" ? preparedPilot.idempotencyKey : "") ||
          s(b.intentId || q.intentId || "").trim() ||
          requestKey;
        const taskInput = {
          ...manhuaPilotTaskFields(preparedPilot),
          engine: "wan30-auto" as const,
          label,
          prompt,
          imageUrl: imageUrls[0],
          imageUrls,
          audioUrls,
          videoUrls,
          aspectRatio,
          duration,
          resolution,
          generateAudio: b.generateAudio !== false,
          ...(Number.isFinite(Number(b.seed)) && Number(b.seed) >= 0 && Number(b.seed) <= 2147483647
            ? { seed: Math.floor(Number(b.seed)) }
            : {}),
        };
        const intentGate = await gateCanvasIntentBeforeCharge({
          userId: wanViewer.userId,
          intentId,
          operation: "wan30Video",
          taskInput,
        });
        const intentReply = await canvasIntentStepReply(intentGate.step, wanViewer.userId);
        if (intentReply) {
          // 409/503 零扣费：释放试片 submitting 预留（R1 1464-06）；202/既有任务不释放
          return res
            .status(intentReply.status)
            .json(await releasePilotOnIntentReject(preparedPilot, wanViewer.userId, intentReply));
        }
        const charged = await chargeCanvasVideoCredits(req, {
          idempotencyKey: intentId,
          durationSec: duration,
          episodeIndex: b.episodeIndex,
          label,
          resolution,
        });
        if (!charged.ok) {
          await releaseCanvasIntentAfterChargeFailure({ userId: wanViewer.userId, intentId, holderId: intentGate.holderId });
          const stateError = await settlePreparedManhuaPilotChargeFailure(
            preparedPilot,
            wanViewer.userId,
            charged,
          );
          return res.status(stateError ? 503 : charged.status).json({
            ok: false,
            error: stateError ? `${charged.error}；${stateError}` : charged.error,
          });
        }
        try {
          // fencing：被接管的旧执行者在这里出局，不得继续建单
          const intentCharged = await markCanvasIntentStage({
            userId: wanViewer.userId,
            intentId,
            holderId: intentGate.holderId,
            stage: "charged",
            chargeKey: charged.chargeKey,
          });
          if (!intentCharged) {
            const fenced = canvasIntentFencedReply(intentId);
            return res.status(fenced.status).json(fenced.body);
          }
          const { createCanvasVideoTask } = await import("../server/services/canvasVideoTask.js");
          const task = await createCanvasVideoTask({
            ...taskInput,
            taskId: intentGate.taskId,
            userId: charged.userId,
            creditsCharged: charged.credits,
            deduct: charged.deduct,
            idempotencyKey: intentId,
          });
          await markCanvasIntentStage({
            userId: wanViewer.userId,
            intentId,
            holderId: intentGate.holderId,
            stage: "task_created",
          });
          await reconcilePreparedManhuaPilotTask(preparedPilot, task);
          return res.status(200).json({
            ok: true,
            async: true,
            taskId: task.taskId,
            status: task.status,
            videoUrl: task.videoUrl || undefined,
            provider: "wan30",
            version: "wan-3.0",
            resolution,
            creditsUsed: charged.credits,
          });
        } catch (error: any) {
          const pilotSettlement = await settlePreparedManhuaPilotCreateFailure(
            preparedPilot,
            wanViewer.userId,
            error instanceof Error ? error.message : "试片任务创建失败",
          );
          const refundOutcome = pilotSettlement.allowRefund
            ? await refundCanvasChargeOnCreateFail(charged, label)
            : "skipped";
          if (error instanceof Error && refundOutcome !== "skipped") {
            error.message +=
              refundOutcome === "refunded"
                ? "（费用已退回）"
                : refundOutcome === "pending"
                  ? "（退款处理中，将自动补退）"
                  : "（退款受阻已记录，需人工对账）";
          }
          if (error instanceof Error && !pilotSettlement.allowRefund) {
            error.message += "（任务结果待核对，未自动退款）";
          }
          if (error instanceof Error && pilotSettlement.message) {
            error.message += `；${pilotSettlement.message}`;
          }
          throw error;
        }
      } catch (e: any) {
        return res.status(502).json({ ok: false, error: e?.message || "wan30_failed" });
      }
    }

    /**
     * HappyWan 1.0 标准 / Prime · EvoLink（站长 2026-12-21 裁定接入漫剧工厂）。
     * 画布 videoModel=happywan-1.0 / happywan-1.0-prime；纯文字走文生，带参考走多模态参考；
     * 时长 2–30 秒（产品封顶 30），画质 720p / 1080p。价按引擎取（shared HAPPYWAN_PRICES）：
     * 必须把 videoModel 传给扣费，否则会落回 2.0 档 118 / 240。
     */
    if (op === "happyWanVideo") {
      if (req.method !== "POST") {
        return res.status(405).json({ ok: false, error: "Method not allowed" });
      }
      const hwViewer = await resolveJobUser(req);
      if (!hwViewer) {
        return res.status(401).json({ ok: false, error: "请先登录后再生成成片" });
      }
      const {
        clampHappyWanDuration,
        happyWanReferenceOverLimit,
        happyWanTierForVideoModel,
        happyWanVideoModelForTier,
        normalizeHappyWanAspectRatio,
        normalizeHappyWanResolution,
      } = await import("../shared/happyWanEvolinkModels.js");
      const tier = happyWanTierForVideoModel(s(b.videoModel || q.videoModel || ""));
      if (!tier) {
        return res.status(400).json({ ok: false, error: "请选择成片引擎档位" });
      }
      const videoModel = happyWanVideoModelForTier(tier);
      const prompt = s(b.prompt || q.prompt || "").trim();
      const httpList = (raw: unknown): string[] =>
        Array.from(
          new Set(
            (Array.isArray(raw) ? raw : [])
              .map((u) => s(u).trim())
              .filter((u) => /^https?:\/\//i.test(u)),
          ),
        );
      const imageUrls = httpList(b.imageUrls);
      const firstImage = s(b.imageUrl || q.imageUrl || "").trim();
      if (/^https?:\/\//i.test(firstImage) && !imageUrls.includes(firstImage)) imageUrls.unshift(firstImage);
      const audioUrls = httpList(b.audioUrls);
      const videoUrls = httpList(b.videoUrls);
      if (!prompt && !imageUrls.length && !videoUrls.length && !audioUrls.length) {
        return res.status(400).json({ ok: false, error: "请填写视频提示词" });
      }
      const overLimit = happyWanReferenceOverLimit({
        image: imageUrls.length,
        video: videoUrls.length,
        audio: audioUrls.length,
      });
      if (overLimit.length) {
        return res.status(400).json({ ok: false, error: `当前视频引擎：${overLimit.join("；")}` });
      }
      const { isEvolinkHappyWanConfigured } = await import("../server/services/evolinkHappyWanVideo.js");
      if (!isEvolinkHappyWanConfigured()) {
        return res.status(503).json({ ok: false, error: "视频生成通道暂不可用，请稍后重试" });
      }
      const aspectRatio = normalizeHappyWanAspectRatio(b.aspectRatio || q.aspectRatio || "9:16");
      try {
        const duration = clampHappyWanDuration(b.duration ?? b.durationSec ?? q.duration);
        const resolution = normalizeHappyWanResolution(b.resolution || q.resolution);
        /**
         * 参考视频按上游「输入视频秒数 + 输出秒数」计费：扣费前实测每条参考视频时长（先过归属校验再签名读），
         * 读不到时长就拒单，不得按 0 秒算。
         */
        let referenceVideoSec = 0;
        if (videoUrls.length) {
          const { probeHappyWanReferenceVideoSeconds } = await import("../server/services/evolinkHappyWanVideo.js");
          const { resolveCanvasVideoReferenceUrlForUser } = await import("../server/services/canvasVideoTask.js");
          const probed = await probeHappyWanReferenceVideoSeconds(videoUrls, {
            resolve: (url) => resolveCanvasVideoReferenceUrlForUser(hwViewer.userId, url),
          });
          if (!probed.ok) return res.status(400).json({ ok: false, error: probed.error });
          referenceVideoSec = probed.totalSec;
        }
        const label = `画布成片·全能参考引擎${tier === "prime" ? "（高阶）" : "（标准）"}（${resolution}·${duration}s${referenceVideoSec ? `·参考视频${Math.ceil(referenceVideoSec)}s` : ""}）`;
        let preparedPilot: PreparedManhuaPilot;
        try {
          assertManhuaPilotMetadataPresent(b.manhuaPilot, b.episodeIndex, b.clipIndex);
          preparedPilot = await prepareManhuaPilotForVideo({
            userId: hwViewer.userId,
            raw: b.manhuaPilot,
            actualVideoModel: videoModel,
            durationSec: duration,
          });
          const existing = await existingManhuaPilotTaskPayload(preparedPilot, hwViewer.userId);
          if (existing?.missingTask) {
            throw new Error("试片提交状态待服务端核对，已停止重复生成；请稍后刷新状态");
          }
          if (existing?.taskId) {
            return res.status(200).json({
              ok: true,
              async: true,
              ...existing,
              provider: "existing",
              version: videoModel,
              resolution,
            });
          }
        } catch (error) {
          return res.status(409).json({
            ok: false,
            error: error instanceof Error ? error.message : "试片审核状态不可用，请稍后重试",
          });
        }
        const requestKey =
          (preparedPilot.kind === "pilot" ? preparedPilot.idempotencyKey : "") ||
          s(b.idempotencyKey || q.idempotencyKey || "").trim() ||
          `srvhw_${Date.now().toString(36)}_${randomUUID().slice(0, 8)}`;
        const intentId =
          (preparedPilot.kind === "pilot" ? preparedPilot.idempotencyKey : "") ||
          s(b.intentId || q.intentId || "").trim() ||
          requestKey;
        const taskInput = {
          ...manhuaPilotTaskFields(preparedPilot),
          engine: "happywan-evolink" as const,
          happyWanTier: tier,
          label,
          prompt,
          imageUrl: imageUrls[0],
          imageUrls,
          audioUrls,
          videoUrls,
          aspectRatio,
          duration,
          resolution,
          generateAudio: b.generateAudio !== false,
        };
        const intentGate = await gateCanvasIntentBeforeCharge({
          userId: hwViewer.userId,
          intentId,
          operation: "happyWanVideo",
          taskInput,
        });
        const intentReply = await canvasIntentStepReply(intentGate.step, hwViewer.userId);
        if (intentReply) {
          return res
            .status(intentReply.status)
            .json(await releasePilotOnIntentReject(preparedPilot, hwViewer.userId, intentReply));
        }
        const charged = await chargeCanvasVideoCredits(req, {
          idempotencyKey: intentId,
          durationSec: duration,
          episodeIndex: b.episodeIndex,
          label,
          resolution,
          // 按引擎取价（标准 47/94、Prime 70/140 …）；不传就会按 2.0 档扣
          videoModel,
          // 参考视频秒数加价（同一计价函数 canvasVideoClipCredits）
          referenceVideoSec,
        });
        if (!charged.ok) {
          await releaseCanvasIntentAfterChargeFailure({ userId: hwViewer.userId, intentId, holderId: intentGate.holderId });
          const stateError = await settlePreparedManhuaPilotChargeFailure(
            preparedPilot,
            hwViewer.userId,
            charged,
          );
          return res.status(stateError ? 503 : charged.status).json({
            ok: false,
            error: stateError ? `${charged.error}；${stateError}` : charged.error,
          });
        }
        try {
          const intentCharged = await markCanvasIntentStage({
            userId: hwViewer.userId,
            intentId,
            holderId: intentGate.holderId,
            stage: "charged",
            chargeKey: charged.chargeKey,
          });
          if (!intentCharged) {
            const fenced = canvasIntentFencedReply(intentId);
            return res.status(fenced.status).json(fenced.body);
          }
          const { createCanvasVideoTask } = await import("../server/services/canvasVideoTask.js");
          const task = await createCanvasVideoTask({
            ...taskInput,
            taskId: intentGate.taskId,
            userId: charged.userId,
            creditsCharged: charged.credits,
            deduct: charged.deduct,
            idempotencyKey: intentId,
          });
          await markCanvasIntentStage({
            userId: hwViewer.userId,
            intentId,
            holderId: intentGate.holderId,
            stage: "task_created",
          });
          await reconcilePreparedManhuaPilotTask(preparedPilot, task);
          return res.status(200).json({
            ok: true,
            async: true,
            taskId: task.taskId,
            status: task.status,
            videoUrl: task.videoUrl || undefined,
            provider: "happywan",
            version: videoModel,
            resolution,
            creditsUsed: charged.credits,
          });
        } catch (error: any) {
          const pilotSettlement = await settlePreparedManhuaPilotCreateFailure(
            preparedPilot,
            hwViewer.userId,
            error instanceof Error ? error.message : "试片任务创建失败",
          );
          const refundOutcome = pilotSettlement.allowRefund
            ? await refundCanvasChargeOnCreateFail(charged, label)
            : "skipped";
          if (error instanceof Error && refundOutcome !== "skipped") {
            error.message +=
              refundOutcome === "refunded"
                ? "（费用已退回）"
                : refundOutcome === "pending"
                  ? "（退款处理中，将自动补退）"
                  : "（退款受阻已记录，需人工对账）";
          }
          if (error instanceof Error && !pilotSettlement.allowRefund) {
            error.message += "（任务结果待核对，未自动退款）";
          }
          if (error instanceof Error && pilotSettlement.message) {
            error.message += `；${pilotSettlement.message}`;
          }
          throw error;
        }
      } catch (e: any) {
        return res.status(502).json({ ok: false, error: e?.message || "happywan_failed" });
      }
    }

    if (op === "happyHorseVideo") {
      if (req.method !== "POST") {
        return res.status(405).json({ ok: false, error: "Method not allowed" });
      }
      if (b.manhuaPilot != null || Number(b.episodeIndex) > 0 || Number(b.clipIndex) > 0) {
        return res.status(400).json({
          ok: false,
          error: "当前生成档未接入试片审核，请先选择受支持的漫剧成片引擎",
        });
      }
      const hhViewer = await resolveJobUser(req);
      if (!hhViewer) {
        return res.status(401).json({ ok: false, error: "请先登录后再生成成片" });
      }
      const prompt =
        s(b.prompt || q.prompt || "").trim() || "Cinematic motion shot with stable camera and rich detail.";
      // 0825 自由画布 r2v：可带多图参考（≤9）；首图=首帧，≥2 张时服务端自动切多图参考模式
      const hhRawImages: unknown[] = Array.isArray(b.imageUrls) ? b.imageUrls : [];
      const hhImageUrls = hhRawImages
        .map((u) => s(u).trim())
        .filter((u) => /^https?:\/\//i.test(u))
        .slice(0, 9);
      const imageUrl = s(b.imageUrl || q.imageUrl || "").trim() || hhImageUrls[0] || "";
      if (!imageUrl) {
        return res.status(400).json({ ok: false, error: "Happy Horse 成片需要至少一张首帧参考图" });
      }
      const aspectRatio = s(b.aspectRatio || q.aspectRatio || "9:16").trim() || "9:16";
      try {
        // 0825 拆百炼三通道:EvoLink → OpenRouter → WaveSpeed,任一在配即可开闸
        const { isAnyHappyHorseChannelConfigured } = await import(
          "../server/services/happyHorseChannels.js"
        );
        if (!isAnyHappyHorseChannelConfigured()) {
          return res.status(503).json({
            ok: false,
            error: "视频服务暂不可用，请稍后重试",
          });
        }
        const {
          clampHappyHorseCanvasDuration,
          normalizeHappyHorseCanvasResolution,
        } = await import("../shared/happyHorseOpenRouterModels.js");
        const duration = clampHappyHorseCanvasDuration(b.duration ?? b.durationSec ?? q.duration);
        const resolution = normalizeHappyHorseCanvasResolution(b.resolution || q.resolution);
        const label = `画布成片·Happy Horse 1.1（${resolution}·${duration}s）`;
        const requestKey =
          s(b.idempotencyKey || q.idempotencyKey || "").trim() ||
          `srvhh_${Date.now().toString(36)}_${randomUUID().slice(0, 8)}`;
        // D（0915）：意图裁决先于扣费。试片以 registry 键为准；否则认客户端 intentId；缺省等于旧 requestKey
        const intentId = s(b.intentId || q.intentId || "").trim() || requestKey;
        const taskInput = {
          engine: "happyhorse-auto" as const,
          label,
          prompt,
          imageUrl,
          imageUrls: hhImageUrls,
          aspectRatio,
          duration,
          resolution,
          generateAudio: true,
        };
        const intentGate = await gateCanvasIntentBeforeCharge({
          userId: hhViewer.userId,
          intentId,
          operation: "happyHorseVideo",
          taskInput,
        });
        const intentReply = await canvasIntentStepReply(intentGate.step, hhViewer.userId);
        if (intentReply) return res.status(intentReply.status).json(intentReply.body);
        const charged = await chargeCanvasVideoCredits(req, {
          idempotencyKey: intentId,
          durationSec: duration,
          episodeIndex: b.episodeIndex,
          label,
          resolution,
        });
        if (!charged.ok) {
          await releaseCanvasIntentAfterChargeFailure({ userId: hhViewer.userId, intentId, holderId: intentGate.holderId });
          return res.status(charged.status).json({ ok: false, error: charged.error });
        }
        try {
          // fencing：被接管的旧执行者在这里出局，不得继续建单
          const intentCharged = await markCanvasIntentStage({
            userId: hhViewer.userId,
            intentId,
            holderId: intentGate.holderId,
            stage: "charged",
            chargeKey: charged.chargeKey,
          });
          if (!intentCharged) {
            const fenced = canvasIntentFencedReply(intentId);
            return res.status(fenced.status).json(fenced.body);
          }
          const { createCanvasVideoTask } = await import("../server/services/canvasVideoTask.js");
          const task = await createCanvasVideoTask({
            ...taskInput,
            taskId: intentGate.taskId,
            userId: charged.userId,
            creditsCharged: charged.credits,
            deduct: charged.deduct,
            idempotencyKey: intentId,
          });
          await markCanvasIntentStage({
            userId: hhViewer.userId,
            intentId,
            holderId: intentGate.holderId,
            stage: "task_created",
          });
          return res.status(200).json({
            ok: true,
            async: true,
            taskId: task.taskId,
            status: task.status,
            videoUrl: task.videoUrl || undefined,
            provider: "openrouter",
            version: "happyhorse-1.1",
            resolution,
            creditsUsed: charged.credits,
          });
        } catch (error: any) {
          const refundOutcome = await refundCanvasChargeOnCreateFail(charged, label);
          if (error instanceof Error && refundOutcome !== "skipped") {
            error.message +=
              refundOutcome === "refunded"
                ? "（费用已退回）"
                : refundOutcome === "pending"
                  ? "（退款处理中，将自动补退）"
                  : "（退款受阻已记录，需人工对账）";
          }
          throw error;
        }
      } catch (e: any) {
        return res.status(502).json({ ok: false, error: e?.message || "happyhorse_failed" });
      }
    }

    if (op === "homePhotoAnimate") {
      if (req.method !== "POST") {
        return res.status(405).json({ ok: false, error: "Method not allowed" });
      }
      const imageUrl = s(b.imageUrl || "").trim();
      if (!imageUrl) {
        return res.status(400).json({ ok: false, error: "请先上传一张照片" });
      }
      const duration = Number(b.duration ?? b.durationSec);
      const {
        HOME_PHOTO_ANIMATE_DEFAULT_RESOLUTION,
        isHomePhotoAnimateDuration,
        isHomePhotoAnimateResolution,
        isHomePhotoVideoModel,
      } = await import("../shared/homePhotoTools.js");
      if (!isHomePhotoAnimateDuration(duration)) {
        return res.status(400).json({ ok: false, error: "照片动起来只支持 5、10 或 15 秒" });
      }
      const resolutionRaw = s(b.resolution || HOME_PHOTO_ANIMATE_DEFAULT_RESOLUTION).trim();
      if (!isHomePhotoAnimateResolution(resolutionRaw)) {
        return res.status(400).json({ ok: false, error: "照片动起来只支持 720p 或 1080p" });
      }
      const modelChoice = b.modelChoice ?? "seedance-2.0";
      if (!isHomePhotoVideoModel(modelChoice)) {
        return res.status(400).json({ ok: false, error: "请选择可用的照片动画模型" });
      }
      if (resolutionRaw !== "720p") {
        return res.status(400).json({ ok: false, error: "照片动画当前提供720p，请刷新页面重新选择" });
      }
      const resolution = resolutionRaw;
      const prompt =
        s(b.prompt || "").trim().slice(0, 500) ||
        "让照片中的人物做自然、克制的微动作，保持身份、脸部特征、服装、背景与原始构图稳定；动作连贯，镜头稳定，不新增人物或物件。";
      const aspectRatio = s(b.aspectRatio || "16:9").trim() || "16:9";

      try {
        const { isHomePhotoVideoConfigured, validateHomePhotoVideoImage } = await import("../server/services/homePhotoVideo.js");
        if (!isHomePhotoVideoConfigured()) {
          return res.status(503).json({ ok: false, error: "视频服务暂不可用，请稍后重试" });
        }

        const viewer = await resolveJobUser(req);
        if (!viewer) {
          return res.status(401).json({ ok: false, error: "请先登录后再生成成片" });
        }
        const { resolvePaidVideoAccess } = await import("../shared/paidVideoAccess.js");
        const { deductCreditsAmount, getUserPlan, refundCredits } = await import(
          "../server/credits.js"
        );
        const { homePhotoAnimateCredits } = await import("../shared/homePhotoTools.js");
        const plan = await getUserPlan(viewer.userId).catch(() => "free");
        const access = resolvePaidVideoAccess({
          plan: String(plan || "free"),
          role: viewer.role,
        });
        if (!access.allowed) {
          return res
            .status(403)
            .json({ ok: false, error: access.message || "成片功能仅向正式会员开放" });
        }

        const requestKey = s(b.requestKey || "").trim();
        if (!/^[a-zA-Z0-9_-]{16,100}$/.test(requestKey)) {
          return res.status(400).json({ ok: false, error: "请刷新页面后重新提交照片动画" });
        }
        const stableTaskId = `hpa_${crypto.createHash("sha256").update(`${viewer.userId}:${requestKey}`).digest("hex")}`;
        const { getHomePhotoAnimateTask } = await import("../server/services/homePhotoAnimateTask.js");
        const existing = await getHomePhotoAnimateTask(stableTaskId, viewer.userId);
        if (existing) return res.status(200).json({ ok: true, async: true, taskId: existing.taskId, status: existing.status,
          duration: existing.duration, resolution: existing.resolution, creditsUsed: existing.creditsCharged, videoUrl: existing.videoUrl });
        // 在鉴权、会员检查之后，扣费之前按实际文件字节与像素校验；不压缩。
        let inputImage;
        try {
          inputImage = await validateHomePhotoVideoImage(imageUrl, modelChoice);
        } catch (error) {
          return res.status(400).json({ ok: false, submission: "not_started",
            error: error instanceof Error ? error.message : "照片校验失败，请重新选择照片" });
        }
        const creditsNeeded = homePhotoAnimateCredits(duration, resolution);
        const hpaChargeKey = `hpanim:${stableTaskId}`;
        let creditsCharged = 0;
        let hpaDeduct: PaidJobDeductSnapshot | undefined;
        try {
          const out = await deductCreditsAmount(
            viewer.userId,
            creditsNeeded,
            "homePhotoAnimate",
            `首页照片人物动起来（${resolution} · ${duration}s）[chargeKey:${hpaChargeKey}]`,
            { chargeKey: hpaChargeKey },
          );
          creditsCharged = out.cost;
          hpaDeduct = {
            source: out.source,
            teamId: "teamId" in out ? out.teamId : undefined,
            teamMemberId: "teamMemberId" in out ? out.teamMemberId : undefined,
          };
        } catch (deductError) {
          const { InsufficientCreditsError } = await import("../server/credits.js");
          if (deductError instanceof InsufficientCreditsError) {
            return res.status(402).json({
              ok: false,
              error: `积分不足：本次照片动画需要 ${creditsNeeded} 积分，请补充积分后重试`,
            });
          }
          console.error("[homePhotoAnimate] 扣费失败（未扣费）:", deductError);
          return res.status(503).json({ ok: false, error: "扣费服务暂不可用，本次未扣费，请稍后重试" });
        }

        // 异步：扣费后立刻落盘并提交上游，返回 taskId；客户端短轮询，部署不会掐掉整段等待。
        try {
          const { createHomePhotoAnimateTask } = await import(
            "../server/services/homePhotoAnimateTask.js"
          );
          const task = await createHomePhotoAnimateTask({
            taskId: stableTaskId,
            deduct: hpaDeduct,
            userId: viewer.userId,
            creditsCharged,
            imageUrl,
            modelChoice,
            inputImage,
            prompt,
            duration,
            resolution,
            aspectRatio,
          });
          console.info(
            `[homePhotoAnimate] accepted taskId=${task.taskId} duration=${duration}s resolution=${resolution} credits=${creditsCharged}`,
          );
          return res.status(200).json({
            ok: true,
            async: true,
            taskId: task.taskId,
            status: task.status,
            duration,
            resolution,
            creditsUsed: creditsCharged,
            videoUrl: task.videoUrl || undefined,
          });
        } catch (error: any) {
          const outcome = await refundCanvasChargeOnCreateFail(
            { userId: viewer.userId, credits: creditsCharged, deduct: hpaDeduct, chargeKey: hpaChargeKey },
            "首页照片人物动起来",
          );
          if (error instanceof Error && outcome !== "skipped") {
            error.message +=
              outcome === "refunded"
                ? "（费用已退回）"
                : outcome === "pending"
                  ? "（退款处理中，将自动补退）"
                  : "（退款受阻已记录，需人工对账）";
          }
          throw error;
        }
      } catch (error: any) {
        const message = String(error?.message || "照片动起来失败，请稍后重试");
        console.error("[homePhotoAnimate] failed", message);
        return res.status(502).json({
          ok: false,
          error: message,
        });
      }
    }

    if (op === "homePhotoAnimateStatus") {
      if (req.method !== "GET" && req.method !== "POST") {
        return res.status(405).json({ ok: false, error: "Method not allowed" });
      }
      let taskId = s(b.taskId || q.taskId || "").trim();
      const requestKey = s(b.requestKey || q.requestKey || "").trim();
      if (!taskId && !/^[a-zA-Z0-9_-]{16,100}$/.test(requestKey)) {
        return res.status(400).json({ ok: false, error: "缺少任务编号" });
      }
      const viewer = await resolveJobUser(req);
      if (!viewer) {
        return res.status(401).json({ ok: false, error: "请先登录后再查询进度" });
      }
      if (!taskId) taskId = `hpa_${crypto.createHash("sha256").update(`${viewer.userId}:${requestKey}`).digest("hex")}`;
      try {
        const { getHomePhotoAnimateTask } = await import(
          "../server/services/homePhotoAnimateTask.js"
        );
        const task = await getHomePhotoAnimateTask(taskId, viewer.userId);
        if (!task) {
          return res.status(404).json({ ok: false, error: "任务不存在或无权查看" });
        }
        return res.status(200).json({
          ok: true,
          taskId: task.taskId,
          status: task.status,
          videoUrl: task.videoUrl || undefined,
          error: task.error || undefined,
          duration: task.duration,
          resolution: task.resolution,
          creditsUsed: task.creditsCharged,
        });
      } catch (error: any) {
        return res.status(502).json({
          ok: false,
          error: error?.message || "查询照片动画进度失败",
        });
      }
    }

    if (op === "homePhotoUpscale") {
      if (req.method !== "POST") {
        return res.status(405).json({ ok: false, error: "Method not allowed" });
      }
      const imageUrl = s(b.imageUrl || "").trim();
      if (!imageUrl) {
        return res.status(400).json({ ok: false, error: "请先上传一张照片" });
      }
      const upscaleFactorRaw = s(b.upscaleFactor || "").trim();
      if (upscaleFactorRaw !== "x2" && upscaleFactorRaw !== "x4") {
        return res.status(400).json({ ok: false, error: "仅支持 2× 或 4× 高清放大" });
      }
      const upscaleFactor = upscaleFactorRaw as "x2" | "x4";
      const qualityWarningAccepted = b.qualityWarningAccepted === true;
      const sourceBlurScore =
        typeof b.sourceBlurScore === "number" && Number.isFinite(b.sourceBlurScore)
          ? Number(b.sourceBlurScore)
          : undefined;

      try {
        const { isImageUpscaleConfigured } = await import(
          "../server/services/geminiApiImageUpscale.js"
        );
        if (!isImageUpscaleConfigured(upscaleFactor)) {
          return res.status(503).json({ ok: false, error: "高清放大服务暂不可用，请稍后重试" });
        }

        const viewer = await resolveJobUser(req);
        if (!viewer) {
          return res.status(401).json({ ok: false, error: "请先登录后再高清放大" });
        }
        const { deductCreditsAmount, refundCredits } = await import("../server/credits.js");
        const { imageUpscaleTotalCredits } = await import("../shared/plans.js");
        const creditsNeeded = imageUpscaleTotalCredits("homePhotoUpscaleBase", upscaleFactor);

        const hpuChargeKey = `hpupscale:${viewer.userId}:${Date.now().toString(36)}:${randomUUID().slice(0, 8)}`;
        let creditsCharged = 0;
        let hpuDeduct: PaidJobDeductSnapshot | undefined;
        try {
          const out = await deductCreditsAmount(
            viewer.userId,
            creditsNeeded,
            "imageUpscale",
            `首页照片高清放大 ${upscaleFactor}${
              qualityWarningAccepted ? "；已确认原图模糊风险提示" : ""
            }[chargeKey:${hpuChargeKey}]`,
            { chargeKey: hpuChargeKey },
          );
          creditsCharged = out.cost;
          hpuDeduct = {
            source: out.source,
            teamId: "teamId" in out ? out.teamId : undefined,
            teamMemberId: "teamMemberId" in out ? out.teamMemberId : undefined,
          };
        } catch (deductError) {
          const { InsufficientCreditsError } = await import("../server/credits.js");
          if (deductError instanceof InsufficientCreditsError) {
            return res.status(402).json({
              ok: false,
              error: `积分不足：本次高清放大需要 ${creditsNeeded} 积分，请补充积分后重试`,
            });
          }
          console.error("[homePhotoUpscale] 扣费失败（未扣费）:", deductError);
          return res.status(503).json({ ok: false, error: "扣费服务暂不可用，本次未扣费，请稍后重试" });
        }

        try {
          const { createHomePhotoUpscaleTask } = await import(
            "../server/services/homePhotoUpscaleTask.js"
          );
          const task = await createHomePhotoUpscaleTask({
            deduct: hpuDeduct,
            userId: viewer.userId,
            creditsCharged,
            imageUrl,
            upscaleFactor,
            qualityWarningAccepted,
            sourceBlurScore,
          });
          console.info(
            `[homePhotoUpscale] accepted taskId=${task.taskId} factor=${upscaleFactor} credits=${creditsCharged}`,
          );
          return res.status(200).json({
            ok: true,
            async: true,
            taskId: task.taskId,
            status: task.status,
            upscaleFactor,
            creditsUsed: creditsCharged,
            imageUrl: task.resultImageUrl || undefined,
          });
        } catch (error: any) {
          const outcome = await refundCanvasChargeOnCreateFail(
            { userId: viewer.userId, credits: creditsCharged, deduct: hpuDeduct, chargeKey: hpuChargeKey },
            "首页照片高清放大",
          );
          if (error instanceof Error && outcome !== "skipped") {
            error.message +=
              outcome === "refunded"
                ? "（费用已退回）"
                : outcome === "pending"
                  ? "（退款处理中，将自动补退）"
                  : "（退款受阻已记录，需人工对账）";
          }
          throw error;
        }
      } catch (error: any) {
        const message = String(error?.message || "高清放大失败，请稍后重试");
        console.error("[homePhotoUpscale] failed", message);
        return res.status(502).json({ ok: false, error: message });
      }
    }

    if (op === "homePhotoUpscaleStatus") {
      if (req.method !== "GET" && req.method !== "POST") {
        return res.status(405).json({ ok: false, error: "Method not allowed" });
      }
      const taskId = s(b.taskId || q.taskId || "").trim();
      if (!taskId) {
        return res.status(400).json({ ok: false, error: "缺少任务编号" });
      }
      const viewer = await resolveJobUser(req);
      if (!viewer) {
        return res.status(401).json({ ok: false, error: "请先登录后再查询进度" });
      }
      try {
        const { getHomePhotoUpscaleTask } = await import(
          "../server/services/homePhotoUpscaleTask.js"
        );
        const task = await getHomePhotoUpscaleTask(taskId, viewer.userId);
        if (!task) {
          return res.status(404).json({ ok: false, error: "任务不存在或无权查看" });
        }
        return res.status(200).json({
          ok: true,
          taskId: task.taskId,
          status: task.status,
          imageUrl: task.resultImageUrl || undefined,
          error: task.error || undefined,
          upscaleFactor: task.upscaleFactor,
          creditsUsed: task.creditsCharged,
          inputWidth: task.inputWidth,
          inputHeight: task.inputHeight,
          outputWidth: task.outputWidth,
          outputHeight: task.outputHeight,
        });
      } catch (error: any) {
        return res.status(502).json({
          ok: false,
          error: error?.message || "查询高清放大进度失败",
        });
      }
    }

    if (op === "seedanceI2V") {
      if (req.method !== "POST") {
        return res.status(405).json({ ok: false, error: "Method not allowed" });
      }
      const prompt =
        s(b.prompt || q.prompt || "").trim() || "Cinematic motion shot with stable camera and rich detail.";
      const imageUrl = s(b.imageUrl || q.imageUrl || "").trim() || undefined;
      const imageUrls = Array.isArray(b.imageUrls)
        ? b.imageUrls.map((u: unknown) => s(u)).filter(Boolean)
        : undefined;
      const videoUrls = Array.isArray(b.videoUrls)
        ? b.videoUrls.map((u: unknown) => s(u)).filter(Boolean)
        : undefined;
      const audioUrls = Array.isArray(b.audioUrls)
        ? b.audioUrls.map((u: unknown) => s(u)).filter(Boolean)
        : undefined;

      const {
        parseSeedanceProductVersion,
        isOpenRouterSeedanceVersion,
        normalizeSeedanceOpenRouterQuality,
      } = await import("../shared/seedanceOpenRouterModels.js");
      const { parseSeedanceVersion, normalizeSeedanceQuality } = await import(
        "../shared/seedanceEvolinkModels.js"
      );
      let isProbe =
        b.probe === true || String(b.probe ?? q.probe ?? "").trim() === "1";
      if (isProbe) {
        // 审查必须修（P0）：probe=1 曾是公网免登录免扣费的真实上游开关。
        // 收紧为须匹配服务端密钥；未配置密钥则一律拒绝探针。
        // 只收专用 header（query/body 会进网关日志与浏览器历史）；恒时比较防时序侧信道。
        const headerSecret = String(req.headers["x-canvas-probe-secret"] ?? "").trim();
        const expected = String(process.env.CANVAS_PROBE_SECRET || "").trim();
        const { timingSafeEqual, createHash: sha } = await import("node:crypto");
        const ok =
          Boolean(expected) &&
          Boolean(headerSecret) &&
          timingSafeEqual(
            sha("sha256").update(headerSecret).digest(),
            sha("sha256").update(expected).digest(),
          );
        if (!ok) {
          return res.status(403).json({ ok: false, error: "探针未授权" });
        }
      }
      const productVersion = parseSeedanceProductVersion(b.version || q.version || "2.0");
      /** Seedance 2.5 / 2.6 / 2.6 Flash：五种路由，共用计费与异步任务主链。 */
      if (productVersion === "2.5" || productVersion === "2.6" || productVersion === "2.6-flash") {
        const label = productVersion === "2.6-flash" ? "Seedance 2.6 Flash" : `Seedance ${productVersion}`;
        const result = await runSeedance25EvolinkJob(req, b, q, `画布 ${label}`, productVersion);
        return sendSeedance25Result(res, result, productVersion);
      }
      const aspectRatio = s(b.aspectRatio || q.aspectRatio || "16:9").trim() || "16:9";
      const generateAudio = !(
        String(b.generateAudio ?? q.generateAudio ?? "1").trim() === "0" || b.generateAudio === false
      );

      try {
        if (isOpenRouterSeedanceVersion(productVersion)) {
          const { isOpenRouterSeedanceConfigured, runOpenRouterSeedanceVideo } = await import(
            "../server/services/openrouterSeedanceVideo.js"
          );
          /**
           * 闸门顺序（审查必须修）：先识别 photoreal 信号定通道，再只校验被选中的通道。
           * 老写法先要求 OpenRouter 配置——EvoLink 可用时仿真人请求被误 503；
           * 反过来 EvoLink 缺配置时 photoreal 静默降级 OpenRouter，扣费后必撞人脸拦截。
           * 信号覆盖全部参考素材（含 videoUrls，2.0 r2v 也吃参考视频）。
           */
          const { hasPhotorealReferenceUrl: hasPhotorealSignal } = await import(
            "../shared/photorealMediaSignal.js"
          );
          const { isEvolinkSeedanceConfigured: evolinkConfigured } = await import(
            "../server/services/evolinkSeedanceVideo.js"
          );
          const isPhotorealRequest = hasPhotorealSignal([
            imageUrl,
            ...(imageUrls || []),
            ...(videoUrls || []),
          ]);
          if (isPhotorealRequest && !evolinkConfigured()) {
            return res.status(503).json({
              ok: false,
              error: "仿真人通道暂不可用，请稍后重试",
            });
          }
          if (!isPhotorealRequest && !isOpenRouterSeedanceConfigured()) {
            return res.status(503).json({
              ok: false,
              error: "视频服务暂不可用，请稍后重试",
            });
          }
          /**
           * 只算一次，label / 扣费 / 上游参数 / 响应全用同一个值。
           *
           * 之前 `normalizeSeedanceOpenRouterQuality` 对标准 2.0 会放行 "2K"/"4K"，
           * 而扣费那边又没传 videoModel，`resolveCanvasVideoResolution` 拿不到引擎就放行全档
           * —— 2K 照 388 收、照发上游，然后被 BytePlus 拒（实测：Supported values 里没有 2K）。
           * 先按引擎钳一次，再喂给 provider 的归一化，两层同源。
           */
          /**
           * 仿真人正向路由（2026-08-10）：真人照参考（photoreal 素材路径）在
           * BytePlus/OpenRouter 必被拦，老路是撞一次失败再退费。现在扣费前就按
           * 信号切 EvoLink（不拦真人脸；官方 2.0 九模型 standard/fast/mini 齐全）。
           * 标准/快速各按原档交付计费，不换档不换价。
           */
          const photorealToEvolink = isPhotorealRequest;

          const { resolveCanvasVideoResolution } = await import(
            "../shared/canvasGenerationPricing.js"
          );
          const billingVideoModel =
            productVersion === "2.0-fast"
              ? ("seedance-2.0-fast" as const)
              : ("seedance-2.0" as const);
          const requestedResolution = b.resolution || q.resolution || "720p";
          const effectiveResolution = resolveCanvasVideoResolution(
            billingVideoModel,
            requestedResolution,
          );
          // EvoLink 2.0 标准最高 1080p（fast 720p）：photoreal 下 4K 请求按最近档 1080p 交付并计费
          const resolution = photorealToEvolink
            ? normalizeSeedanceQuality(
                productVersion === "2.0-fast" ? "2.0-fast" : "2.0",
                /^4k$/i.test(String(effectiveResolution)) ? "1080p" : effectiveResolution,
              )
            : normalizeSeedanceOpenRouterQuality(productVersion, effectiveResolution);
          const duration = parseSeedanceDurationInput(
            b.duration ?? q.duration ?? b.durationSec ?? 15,
          );
          const durationSec = typeof duration === "number" ? duration : 15;
          const label = `画布成片·${productVersion === "2.0-fast" ? "快速" : "标准"}${
            photorealToEvolink ? "·仿真人" : ""
          }·${resolution}（${durationSec}s）`;
          if (isProbe && b.manhuaPilot != null) {
            return res.status(400).json({ ok: false, error: "服务探针不能代替漫剧试片审核" });
          }
          // 探针仍走同步，方便脚本一次拿结果；正式用户走异步 task
          if (isProbe) {
            const charged = await chargeCanvasVideoAndRun(
              req,
              { durationSec, episodeIndex: b.episodeIndex, resolution, label, skipCharge: true },
              async () => {
                // 探针复用正式 provider 选择：photoreal 走 EvoLink，与真实用户同路
                if (photorealToEvolink) {
                  const { runEvolinkSeedanceVideo } = await import(
                    "../server/services/evolinkSeedanceVideo.js"
                  );
                  return runEvolinkSeedanceVideo({
                    prompt,
                    imageUrl,
                    imageUrls,
                    videoUrls,
                    audioUrls,
                    quality: resolution,
                    aspectRatio,
                    duration: durationSec,
                    generateAudio,
                    version: productVersion === "2.0-fast" ? "2.0-fast" : "2.0",
                  });
                }
                return runOpenRouterSeedanceVideo({
                  prompt,
                  imageUrl,
                  imageUrls,
                  audioUrls,
                  quality: resolution,
                  aspectRatio,
                  duration: durationSec,
                  generateAudio,
                  version: productVersion,
                });
              },
            );
            if (!charged.ok) {
              return res.status(charged.status).json({ ok: false, error: charged.error });
            }
            const out = charged.result;
            return res.status(200).json({
              ok: true,
              videoUrl: out.videoUrl,
              provider: out.provider,
              model: out.model,
              version: out.version,
              resolution,
              creditsUsed: charged.credits,
            });
          }
          let preparedPilot: PreparedManhuaPilot = { kind: "none" };
          let pilotViewerId = 0;
          if (!isProbe) {
            try {
              assertManhuaPilotMetadataPresent(b.manhuaPilot, b.episodeIndex, b.clipIndex);
            } catch (error) {
              return res.status(409).json({
                ok: false,
                error: error instanceof Error ? error.message : "试片审核身份无效",
              });
            }
          }
          if (b.manhuaPilot != null) {
            const viewer = await resolveJobUser(req);
            if (!viewer) return res.status(401).json({ ok: false, error: "请先登录后再生成成片" });
            pilotViewerId = viewer.userId;
            try {
              preparedPilot = await prepareManhuaPilotForVideo({
                userId: viewer.userId,
                raw: b.manhuaPilot,
                actualVideoModel: `seedance-${productVersion}`,
                durationSec,
              });
              const existing = await existingManhuaPilotTaskPayload(preparedPilot, viewer.userId);
              if (existing?.missingTask) {
                throw new Error("试片提交状态待服务端核对，已停止重复生成；请稍后刷新状态");
              }
              if (existing?.taskId) {
                return res.status(200).json({
                  ok: true,
                  async: true,
                  ...existing,
                  version: productVersion,
                  resolution,
                });
              }
            } catch (error) {
              return res.status(409).json({
                ok: false,
                error: error instanceof Error ? error.message : "试片审核状态不可用，请稍后重试",
              });
            }
          }
          const requestKey =
            (preparedPilot.kind === "pilot" ? preparedPilot.idempotencyKey : "") ||
            s(b.idempotencyKey || q.idempotencyKey || "").trim() ||
            `srv20_${Date.now().toString(36)}_${randomUUID().slice(0, 8)}`;
          const intentViewerId = pilotViewerId || (await resolveJobUser(req))?.userId || 0;
          if (!intentViewerId) return res.status(401).json({ ok: false, error: "请先登录后再生成成片" });
          // D（0915）：意图裁决先于扣费。试片以 registry 键为准；否则认客户端 intentId；缺省等于旧 requestKey
          const intentId =
            (preparedPilot.kind === "pilot" ? preparedPilot.idempotencyKey : "") ||
            s(b.intentId || q.intentId || "").trim() ||
            requestKey;
          const taskInput = {
            ...manhuaPilotTaskFields(preparedPilot),
            engine: (photorealToEvolink ? "seedance20-evolink" : "seedance-openrouter") as
              | "seedance20-evolink"
              | "seedance-openrouter",
            label,
            prompt,
            imageUrl,
            imageUrls,
            // 连续性素材：EvoLink reference-to-video 收 0–3 条视频；OpenRouter 路径不消费无副作用
            videoUrls,
            audioUrls,
            aspectRatio,
            duration: durationSec,
            resolution,
            generateAudio,
            seedanceVersion: (productVersion === "2.0-fast" ? "2.0-fast" : "2.0") as "2.0-fast" | "2.0",
          };
          const intentGate = await gateCanvasIntentBeforeCharge({
            userId: intentViewerId,
            intentId,
            operation: "seedanceI2V",
            taskInput,
          });
          const intentReply = await canvasIntentStepReply(intentGate.step, intentViewerId);
          if (intentReply) {
            // 409/503 零扣费：释放试片 submitting 预留（R1 1464-06）；202/既有任务不释放
            return res
              .status(intentReply.status)
              .json(await releasePilotOnIntentReject(preparedPilot, intentViewerId, intentReply));
          }
          const charged = await chargeCanvasVideoCredits(req, {
            idempotencyKey: intentId,
            durationSec,
            episodeIndex: b.episodeIndex,
            resolution,
            label,
            // 不传 videoModel 的话按引擎钳制拿不到引擎，等于没钳；仿真人按标准 2.0 口径
            videoModel: billingVideoModel,
          });
          if (!charged.ok) {
            await releaseCanvasIntentAfterChargeFailure({ userId: intentViewerId, intentId, holderId: intentGate.holderId });
            const stateError = await settlePreparedManhuaPilotChargeFailure(
              preparedPilot,
              pilotViewerId,
              charged,
            );
            return res.status(stateError ? 503 : charged.status).json({
              ok: false,
              error: stateError ? `${charged.error}；${stateError}` : charged.error,
            });
          }
          try {
            // fencing：被接管的旧执行者在这里出局，不得继续建单
            const intentCharged = await markCanvasIntentStage({
              userId: intentViewerId,
              intentId,
              holderId: intentGate.holderId,
              stage: "charged",
              chargeKey: charged.chargeKey,
            });
            if (!intentCharged) {
              const fenced = canvasIntentFencedReply(intentId);
              return res.status(fenced.status).json(fenced.body);
            }
            const { createCanvasVideoTask } = await import("../server/services/canvasVideoTask.js");
            const task = await createCanvasVideoTask({
              ...taskInput,
              taskId: intentGate.taskId,
              userId: charged.userId,
              creditsCharged: charged.credits,
              deduct: charged.deduct,
              idempotencyKey: intentId,
            });
            await markCanvasIntentStage({
              userId: intentViewerId,
              intentId,
              holderId: intentGate.holderId,
              stage: "task_created",
            });
            await reconcilePreparedManhuaPilotTask(preparedPilot, task);
            return res.status(200).json({
              ok: true,
              async: true,
              taskId: task.taskId,
              status: task.status,
              videoUrl: task.videoUrl || undefined,
              version: productVersion,
              resolution,
              creditsUsed: charged.credits,
            });
          } catch (error: any) {
            const pilotSettlement = await settlePreparedManhuaPilotCreateFailure(
              preparedPilot,
              pilotViewerId,
              error instanceof Error ? error.message : "试片任务创建失败",
            );
            const refundOutcome = pilotSettlement.allowRefund
              ? await refundCanvasChargeOnCreateFail(charged, label)
              : "skipped";
            if (error instanceof Error && refundOutcome !== "skipped") {
              error.message +=
              refundOutcome === "refunded"
                ? "（费用已退回）"
                : refundOutcome === "pending"
                  ? "（退款处理中，将自动补退）"
                  : "（退款受阻已记录，需人工对账）";
            }
            if (error instanceof Error && !pilotSettlement.allowRefund) {
              error.message += "（任务结果待核对，未自动退款）";
            }
            if (error instanceof Error && pilotSettlement.message) {
              error.message += `；${pilotSettlement.message}`;
            }
            throw error;
          }
        }

        /**
         * Mini 草稿档正式生成优先 BytePlus，保留明确人脸隐私拒绝时的 EvoLink fallback。
         * 2.5 在本函数开头已被 runSeedance25EvolinkJob 接走，走不到这里。
         */
        const seedanceVersion = parseSeedanceVersion(productVersion);
        if (seedanceVersion !== "2.0-mini") {
          return res.status(400).json({
            ok: false,
            error: "请使用成片·草稿、成片·标准或成片·快速",
          });
        }
        const resolution = normalizeSeedanceQuality(
          seedanceVersion,
          b.resolution || q.resolution || (isProbe ? "480p" : "720p"),
        );
        const rawDuration = parseSeedanceDurationInput(
          b.duration ?? q.duration ?? b.durationSec ?? (isProbe ? 5 : 15),
        );
        const durationSec = typeof rawDuration === "number" ? rawDuration : isProbe ? 5 : 15;
        const { isEvolinkSeedanceConfigured, runEvolinkSeedanceVideo, buildEvolinkSeedanceRequest } = await import(
          "../server/services/evolinkSeedanceVideo.js"
        );
        const { isByteplusSeedanceConfigured, buildByteplusSeedance25SubmitBody } = await import(
          "../server/services/byteplusSeedanceVideo.js"
        );
        /**
         * 1109 MV 镜头参考生视频：客户端显式传 workMode（下划线枚举）与 mvShot 身份。
         * MV 镜头必须 reference_to_video 且参考数组非空——无参考不得静默退回文生（用户硬规则）。
         * 参考含真人实拍（Pexels）时直接走不挡脸通道，省一次 BytePlus 扣费后退回。
         */
        const { isSeedance25EvolinkMode: isMiniModeEnum } = await import("../shared/seedanceEvolinkModels.js");
        const { parseMvShotTaskIdentity } = await import("../server/services/canvasMusicMvShotEvidence.js");
        const requestedMiniMode = String(b.workMode || q.workMode || "").trim();
        const miniWorkMode = isMiniModeEnum(requestedMiniMode) ? requestedMiniMode : undefined;
        if (miniWorkMode === "video_edit" || miniWorkMode === "video_extend") {
          return res.status(400).json({ ok: false, error: "草稿档不支持视频编辑或延长" });
        }
        const mvShot = parseMvShotTaskIdentity(b.mvShot);
        if (b.mvShot != null && !mvShot) {
          return res.status(400).json({ ok: false, error: "MV 镜头身份无效，未提交" });
        }
        const miniReferenceCount = (imageUrl ? 1 : 0) + (imageUrls?.length || 0) + (videoUrls?.length || 0) + (audioUrls?.length || 0);
        if (mvShot) {
          // 与 2.5 路线同一闸（#1769 审查 #5）；再查多人互动 × 角色表（#3）
          const { checkMvShotReferenceRequirement, checkMvShotPromptCastInteraction } = await import("../shared/canvasMusicMvShotGuards.js");
          const refCheck = checkMvShotReferenceRequirement({
            mode: miniWorkMode,
            imageCount: (imageUrl ? 1 : 0) + (imageUrls?.length || 0),
            videoCount: videoUrls?.length || 0,
            audioCount: audioUrls?.length || 0,
          });
          if (!refCheck.ok) return res.status(400).json({ ok: false, error: refCheck.error });
          const castCheck = checkMvShotPromptCastInteraction(prompt);
          if (!castCheck.ok) return res.status(400).json({ ok: false, error: castCheck.error });
        }
        if (miniWorkMode === "reference_to_video" && miniReferenceCount === 0) {
          return res.status(400).json({ ok: false, error: "多模态参考需要至少一张图片、一条视频或一条音频，本次未提交、未扣费" });
        }
        const mvShotHasRealPerson = mvShot?.hasRealPerson === true;
        const preferByteplusMini = !isProbe && !mvShotHasRealPerson && isByteplusSeedanceConfigured();
        if (!preferByteplusMini && !isEvolinkSeedanceConfigured()) {
          return res.status(503).json({ ok: false, error: "视频服务暂不可用，请稍后重试" });
        }
        if (!isProbe) {
          const miniInput = { prompt, imageUrl, imageUrls, videoUrls, audioUrls, aspectRatio, duration: durationSec, resolution, generateAudio, version: "2.0-mini" as const, mode: miniWorkMode };
          if (preferByteplusMini) buildByteplusSeedance25SubmitBody(miniInput);
          // 只有EvoLink作为主通道时预检；备用通道不能阻挡合法BytePlus主通道请求。
          else buildEvolinkSeedanceRequest({ ...miniInput, quality: resolution });
        }
        const label = `画布成片·草稿·${resolution}（${durationSec}s）`;
        if (isProbe && b.manhuaPilot != null) {
          return res.status(400).json({ ok: false, error: "服务探针不能代替漫剧试片审核" });
        }
        // 探针仍走同步，方便脚本一次拿结果；正式用户走异步 task，避免 HTTP 超时
        if (isProbe) {
          const probeReceipts: Array<{ status: number; body: string }> = [];
          const out = await runEvolinkSeedanceVideo({
            prompt,
            imageUrl,
            imageUrls,
            videoUrls,
            audioUrls,
            quality: resolution,
            aspectRatio,
            duration: durationSec,
            generateAudio,
            version: seedanceVersion,
            mode: miniWorkMode,
            persistSubmitReceipt: async receipt => { probeReceipts.push(receipt); },
          });
          return res.status(200).json({
            ok: true,
            videoUrl: out.videoUrl,
            provider: out.provider,
            model: out.model,
            mode: out.mode,
            version: out.version,
            resolution,
            // 探针脚本负责把原始回执落 GCS（原始/解析分存）；这里原样返回不解析。
            submitReceipts: probeReceipts,
            referenceCounts: {
              image: (imageUrl ? 1 : 0) + (imageUrls?.length || 0),
              video: videoUrls?.length || 0,
              audio: audioUrls?.length || 0,
            },
          });
        }
        let preparedPilot: PreparedManhuaPilot = { kind: "none" };
        let pilotViewerId = 0;
        if (!isProbe) {
          try {
            assertManhuaPilotMetadataPresent(b.manhuaPilot, b.episodeIndex, b.clipIndex);
          } catch (error) {
            return res.status(409).json({
              ok: false,
              error: error instanceof Error ? error.message : "试片审核身份无效",
            });
          }
        }
        if (b.manhuaPilot != null) {
          const viewer = await resolveJobUser(req);
          if (!viewer) return res.status(401).json({ ok: false, error: "请先登录后再生成成片" });
          pilotViewerId = viewer.userId;
          try {
            preparedPilot = await prepareManhuaPilotForVideo({
              userId: viewer.userId,
              raw: b.manhuaPilot,
              actualVideoModel: "seedance-2.0-mini",
              durationSec,
            });
            const existing = await existingManhuaPilotTaskPayload(preparedPilot, viewer.userId);
            if (existing?.missingTask) {
              throw new Error("试片提交状态待服务端核对，已停止重复生成；请稍后刷新状态");
            }
            if (existing?.taskId) {
              return res.status(200).json({
                ok: true,
                async: true,
                ...existing,
                version: "2.0-mini",
                resolution,
              });
            }
          } catch (error) {
            return res.status(409).json({
              ok: false,
              error: error instanceof Error ? error.message : "试片审核状态不可用，请稍后重试",
            });
          }
        }
        const requestKey =
          (preparedPilot.kind === "pilot" ? preparedPilot.idempotencyKey : "") ||
          s(b.idempotencyKey || q.idempotencyKey || "").trim() ||
          `srvmini_${Date.now().toString(36)}_${randomUUID().slice(0, 8)}`;
        const intentViewerId = pilotViewerId || (await resolveJobUser(req))?.userId || 0;
        if (!intentViewerId) return res.status(401).json({ ok: false, error: "请先登录后再生成成片" });
        // D（0915）：意图裁决先于扣费。试片以 registry 键为准；否则认客户端 intentId；缺省等于旧 requestKey
        const intentId =
          (preparedPilot.kind === "pilot" ? preparedPilot.idempotencyKey : "") ||
          s(b.intentId || q.intentId || "").trim() ||
          requestKey;
        const taskInput = {
          ...manhuaPilotTaskFields(preparedPilot),
          engine: preferByteplusMini ? "seedance-mini-byteplus" as const : "seedance-mini-evolink" as const,
          label,
          prompt,
          imageUrl,
          imageUrls,
          videoUrls,
          audioUrls,
          aspectRatio,
          duration: durationSec,
          resolution,
          generateAudio,
          seedanceVersion: "2.0-mini" as const,
          workMode: miniWorkMode,
          mvShot,
        };
        const intentGate = await gateCanvasIntentBeforeCharge({
          userId: intentViewerId,
          intentId,
          operation: "seedanceMiniI2V",
          taskInput,
        });
        const intentReply = await canvasIntentStepReply(intentGate.step, intentViewerId);
        if (intentReply) {
          // 409/503 零扣费：释放试片 submitting 预留（R1 1464-06）；202/既有任务不释放
          return res
            .status(intentReply.status)
            .json(await releasePilotOnIntentReject(preparedPilot, intentViewerId, intentReply));
        }
        const chargedMini = await chargeCanvasVideoCredits(req, {
          idempotencyKey: intentId,
          durationSec,
          episodeIndex: b.episodeIndex,
          resolution,
          videoModel: "seedance-2.0-mini",
          label,
        });
        if (!chargedMini.ok) {
          await releaseCanvasIntentAfterChargeFailure({ userId: intentViewerId, intentId, holderId: intentGate.holderId });
          const stateError = await settlePreparedManhuaPilotChargeFailure(
            preparedPilot,
            pilotViewerId,
            chargedMini,
          );
          return res.status(stateError ? 503 : chargedMini.status).json({
            ok: false,
            error: stateError ? `${chargedMini.error}；${stateError}` : chargedMini.error,
          });
        }
        try {
          // fencing：被接管的旧执行者在这里出局，不得继续建单
          const intentCharged = await markCanvasIntentStage({
            userId: intentViewerId,
            intentId,
            holderId: intentGate.holderId,
            stage: "charged",
            chargeKey: chargedMini.chargeKey,
          });
          if (!intentCharged) {
            const fenced = canvasIntentFencedReply(intentId);
            return res.status(fenced.status).json(fenced.body);
          }
          const { createCanvasVideoTask } = await import("../server/services/canvasVideoTask.js");
          const task = await createCanvasVideoTask({
            ...taskInput,
            taskId: intentGate.taskId,
            userId: chargedMini.userId,
            creditsCharged: chargedMini.credits,
            deduct: chargedMini.deduct,
            idempotencyKey: intentId,
          });
          await markCanvasIntentStage({
            userId: intentViewerId,
            intentId,
            holderId: intentGate.holderId,
            stage: "task_created",
          });
          await reconcilePreparedManhuaPilotTask(preparedPilot, task);
          return res.status(200).json({
            ok: true,
            async: true,
            taskId: task.taskId,
            status: task.status,
            videoUrl: task.videoUrl || undefined,
            version: "2.0-mini",
            resolution,
            creditsUsed: chargedMini.credits,
          });
        } catch (error: any) {
          const pilotSettlement = await settlePreparedManhuaPilotCreateFailure(
            preparedPilot,
            pilotViewerId,
            error instanceof Error ? error.message : "试片任务创建失败",
          );
          const refundOutcome = pilotSettlement.allowRefund
            ? await refundCanvasChargeOnCreateFail(chargedMini, label)
            : "skipped";
          if (error instanceof Error && refundOutcome !== "skipped") {
            error.message +=
              refundOutcome === "refunded"
                ? "（费用已退回）"
                : refundOutcome === "pending"
                  ? "（退款处理中，将自动补退）"
                  : "（退款受阻已记录，需人工对账）";
          }
          if (error instanceof Error && !pilotSettlement.allowRefund) {
            error.message += "（任务结果待核对，未自动退款）";
          }
          if (error instanceof Error && pilotSettlement.message) {
            error.message += `；${pilotSettlement.message}`;
          }
          throw error;
        }
      } catch (e: any) {
        return res.status(502).json({ ok: false, error: e?.message || "seedance_failed" });
      }
    }

    /** Seedance 2.5 兼容入口；与 `/canvas` 共用同一条 EvoLink 五模式主链。 */
    if (op === "seedance25") {
      if (req.method !== "POST") {
        return res.status(405).json({ ok: false, error: "Method not allowed" });
      }
      const result = await runSeedance25EvolinkJob(req, b, q, "Seedance 2.5");
      return sendSeedance25Result(res, result);
    }

    if (op === "manhuaPilotStatus") {
      res.setHeader("Cache-Control", "private, no-store");
      if (req.method !== "GET") {
        return res.status(405).json({ ok: false, error: "Method not allowed" });
      }
      const viewer = await resolveJobUser(req);
      if (!viewer) return res.status(401).json({ ok: false, error: "请先登录后再查看试片" });
      try {
        const { getManhuaPilotReviewState } = await import(
          "../server/services/manhuaPilotReview.js"
        );
        const review = await getManhuaPilotReviewState({
          userId: viewer.userId,
          scopeRaw: {
            projectVersion: s(q.projectVersion).trim(),
            episodeIndex: Number(q.episodeIndex),
            videoModel: s(q.videoModel).trim(),
          },
        });
        return res.status(200).json({ ok: true, review });
      } catch (error) {
        return res.status(400).json({
          ok: false,
          error: error instanceof Error ? error.message : "试片状态查询失败",
        });
      }
    }

    if (op === "manhuaPilotReview") {
      res.setHeader("Cache-Control", "private, no-store");
      if (req.method !== "POST") {
        return res.status(405).json({ ok: false, error: "Method not allowed" });
      }
      const viewer = await resolveJobUser(req);
      if (!viewer) return res.status(401).json({ ok: false, error: "请先登录后再审阅试片" });
      try {
        const { reviewManhuaPilot } = await import(
          "../server/services/manhuaPilotReview.js"
        );
        const review = await reviewManhuaPilot({ userId: viewer.userId, decisionRaw: b });
        return res.status(200).json({ ok: true, review });
      } catch (error) {
        return res.status(409).json({
          ok: false,
          error: error instanceof Error ? error.message : "试片审核失败，请刷新后重试",
        });
      }
    }

    /**
     * D（0915）：按意图查恢复。客户端收到 202 creating / 断网丢回执后用它核实，
     * **不诱导重新生成**。授权依据是登录态 + 服务端归属；不需要重新批准生成。
     */
    if (op === "canvasIntentStatus") {
      if (req.method !== "GET" && req.method !== "POST") {
        return res.status(405).json({ ok: false, error: "Method not allowed" });
      }
      const intentId = s(b.intentId || q.intentId || "").trim();
      if (!intentId) return res.status(400).json({ ok: false, error: "缺少生成意图编号" });
      const viewer = await resolveJobUser(req);
      if (!viewer) return res.status(401).json({ ok: false, error: "请先登录后再查询进度" });
      const { lookupCanvasIntent } = await import("../server/services/canvasGenerationIntent.js");
      const found = await lookupCanvasIntent({ userId: viewer.userId, intentId });
      if (found.kind === "none") {
        return res.status(404).json({ ok: false, code: "intent_not_found", error: "没有这次生成的记录" });
      }
      if (found.kind === "unreadable") {
        return res.status(503).json({ ok: false, code: "intent_unreadable", error: found.reasonZh });
      }
      const rec = found.record;
      if (rec.stage !== "task_created") {
        // 占位中 / 已扣费未建单：都是「正在核实」，不是失败
        return res.status(200).json({
          ok: true,
          pending: true,
          intentId,
          stage: rec.stage,
          leaseExpiresAt: rec.leaseExpiresAt,
          updatedAt: rec.updatedAt,
        });
      }
      const { peekCanvasVideoTask } = await import("../server/services/canvasVideoTask.js");
      const task = await peekCanvasVideoTask(rec.taskId, viewer.userId);
      if (!task) {
        return res.status(503).json({
          ok: false,
          code: "intent_unreadable",
          intentId,
          error: "任务记录待核对，已停止重复生成；请稍后刷新状态",
        });
      }
      return res.status(200).json({
        ok: true,
        pending: false,
        intentId,
        stage: rec.stage,
        taskId: task.taskId,
        status: task.status,
        videoUrl: task.videoUrl || undefined,
        error: task.error || undefined,
        engine: task.engine,
        creditsUsed: task.creditsCharged,
      });
    }
    if (op === "canvasVideoStatus") {
      if (req.method !== "GET" && req.method !== "POST") {
        return res.status(405).json({ ok: false, error: "Method not allowed" });
      }
      const taskId = s(b.taskId || q.taskId || "").trim();
      if (!taskId) {
        return res.status(400).json({ ok: false, error: "缺少任务编号" });
      }
      const viewer = await resolveJobUser(req);
      if (!viewer) {
        return res.status(401).json({ ok: false, error: "请先登录后再查询进度" });
      }
      try {
        const { getCanvasVideoTask } = await import("../server/services/canvasVideoTask.js");
        const task = await getCanvasVideoTask(taskId, viewer.userId);
        if (!task) {
          return res.status(404).json({ ok: false, error: "任务不存在或无权查看" });
        }
        if (task.manhuaPilot?.intent === "pilot") {
          const { reconcileManhuaPilotTask } = await import(
            "../server/services/manhuaPilotReview.js"
          );
          await reconcileManhuaPilotTask(task).catch(() => {
            console.warn(`[manhuaPilot] registry reconcile failed taskId=${task.taskId}`);
          });
        }
        // 任务报错多为上游原文：普通用户只拿脱敏版（去地址、模型与供应商名、截断），监管/管理员原样
        const privileged = canViewModelInfo(viewer.role);
        const clientError = (value: unknown) =>
          value ? (privileged ? value : sanitizeUpstreamErrorForClient(value, { fallback: "成片生成失败，请查看退款记录" })) : undefined;
        // 模型/通道/引擎代号只给监管与管理员；前端轮询只读 status/videoUrl/workMode/error。
        return res.status(200).json(redactModelInfoForRole({
          ok: true,
          taskId: task.taskId,
          status: task.status,
          videoUrl: task.videoUrl || undefined,
          error: clientError(task.error),
          engine: task.engine,
          provider: task.provider,
          model: task.model,
          workMode: task.workMode,
          resolution: task.resolution,
          duration: task.duration,
          creditsUsed: task.creditsCharged,
          // MV 镜头：参考计数与回执证据对象名（原始/解析分存），供前端与探针核对
          mvShot: task.mvShot || undefined,
          mvShotEvidence: task.mvShotEvidence || undefined,
          // 超分任务：原片地址与目标档（结果在 videoUrl，原片不被覆盖）
          upscaleSourceUrl: task.upscaleSourceUrl || undefined,
          upscaleTarget: task.upscaleTarget || undefined,
          frameTargetFps: task.frameTargetFps || undefined,
          // 超时对账诊断：UI 把 timed_out_pending_reconcile 显示为「超时对账中，不会白扣」
          timedOutAt: task.timedOutAt || undefined,
          lastTransientError: clientError(task.lastTransientError),
        }, viewer.role));
      } catch (error: any) {
        return res.status(502).json({
          ok: false,
          error: logAndSanitizeUpstreamError("canvasVideoStatus", error, { fallback: "查询成片进度失败" }),
        });
      }
    }

    if (op === "klingCreate") {
      if (!COMET_KEY && (!VAK || !VSK)) return res.status(500).json({ ok:false, error:"missing_env", detail:"COMETAPI_KEY or KLING_CN_VIDEO_ACCESS_KEY/SECRET_KEY" });
      if (!COMET_KEY && (!IAK || !ISK)) return res.status(500).json({ ok:false, error:"missing_env", detail:"COMETAPI_KEY or KLING_CN_IMAGE_ACCESS_KEY/SECRET_KEY" });

      const videoToken = jwtHS256(VAK, VSK);
      const imageToken = jwtHS256(IAK, ISK);

      const imageUrl = s(b.imageUrl || q.imageUrl).trim();
      if (!imageUrl) return res.status(400).json({ ok:false, error:"missing_image_url" });

      const prompt = s(b.prompt || q.prompt || "");
      const duration = s(b.duration || "10");
      if (duration !== "5" && duration !== "10") return res.status(400).json({ ok:false, error:"invalid_duration", detail:duration });

      const { buffer: buf } = await fetchImageAsset(imageUrl);
      const first = await buildFirstFrameJpeg(buf, prompt, KLING_BASE, imageToken);

      const r = await fetchJson(`${KLING_BASE}/v1/videos/image2video`,{
        method:"POST",
        headers:{ "Authorization":"Bearer "+videoToken, "Content-Type":"application/json", "Accept":"application/json" },
        body: JSON.stringify({ model_name: s(b.model_name || "kling-v2-6"), image: first.jpeg.toString("base64"), prompt, duration, mode: s(b.mode || "pro"), sound: s(b.sound || "off") })
      });

      const taskId = r.json?.data?.task_id || null;
      return res.status(r.ok?200:502).json({ ok:r.ok, status:r.status, taskId, imageBytes:first.bytes, raw:r.json ?? r.rawText });
    }

    if (op === "klingTask") {
      if (!COMET_KEY && (!VAK || !VSK)) return res.status(500).json({ ok:false, error:"missing_env", detail:"COMETAPI_KEY or KLING_CN_VIDEO_ACCESS_KEY/SECRET_KEY" });
      const videoToken = jwtHS256(VAK, VSK);
      const taskId = s(q.taskId || q.task_id || b.taskId || b.task_id).trim();
      if (!taskId) return res.status(400).json({ ok:false, error:"missing_task_id" });

      const r = await fetchJson(`${KLING_BASE}/v1/videos/image2video/${encodeURIComponent(taskId)}`,{
        method:"GET",
        headers:{ "Authorization":"Bearer "+videoToken, "Accept":"application/json" }
      });

      const taskStatus = s(r.json?.data?.task_status || "");
      const videoUrl = r.json?.data?.task_result?.videos?.[0]?.url || null;
      return res.status(r.ok?200:502).json({ ok:r.ok, status:r.status, taskStatus, videoUrl, raw:r.json ?? r.rawText });
    }

    return res.status(400).json(fail("unknown_op", "unknown_op", { op }));
  } catch (e: any) {
    const message = e?.message || String(e) || "server_error";
    return res.status(500).json(fail("server_error", message));
  }
}
