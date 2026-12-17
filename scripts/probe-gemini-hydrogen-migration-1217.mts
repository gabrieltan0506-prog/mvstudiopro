/**
 * 隔离探针（PR #1844）：3.8 Flash 全线改 Hydrogen 之后，用本分支源码在工作机上对真实上游各打一发，确认：
 *   1) resolver      工作机真实 env 下各领域解析出的模型：不应再有 gemini-3.8-flash；env 仍写旧型号的变量名单列出来。
 *   2) songHearing   正式听歌函数 hearSongIndependently（Q3：回执不单列 AUDIO 也算听成）。一首约 209 秒的歌，Vertex 读 gs://。
 *   3) vertexVideo   通用两跳 geminiAudioJsonWithFallback 读一段 4 秒带音轨视频（videoFps=2，拉片同款形态），停在首跳。
 *   4) evolinkVideo  同一素材，首跳回包按「写坏」拒收一次，强制落到 EvoLink 跳（签名 https）：确认 EvoLink 能跑缺省模型。
 *   5) webEvidence   正式联网摘要函数 buildWebEvidenceForQuestion（Q4：总时限 60 秒、输出上限 16384、思考 MEDIUM）。
 *   6) neonPing      只供参考、不计入通过与否：gemini-4-neon 在 Vertex 与 EvoLink 各打一条极短文字题，看本项目能不能用。
 *
 * 全部走产品同一份调用代码。每跳 request / raw / decoded / parsed 由调用层在解析之前永久落 GCS、只增不覆盖：
 * 听歌与联网摘要落各自的正式前缀；两跳用例与本次汇总落 probe-evidence/gemini-hydrogen-migration/<runId>/。
 * 只在工作机运行，凭证不出 Fly。live.json 只写状态、通道、模型名、耗时、用量与计数，不写正文、密钥与地址。
 * 收尾只删本探针自己上传的两份临时媒体（JSON 证据不删）。终态 stage = diagnosed | failed。
 *
 * 素材取自镜像内的博客静态文件（站长自己的 MV 歌曲与一段 4 秒样片）；镜像里没有时改从正式站下载，再不行用 ffmpeg 合成。
 *
 * request.json 的 config（都可省略）：{ "cases": ["resolver","songHearing","vertexVideo","evolinkVideo","webEvidence","neonPing"] }
 */
import { access, readFile, unlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { createHash, randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { assertWorkerProbeLease } from "../server/services/workerProbeLease";
import { GEMINI_MODEL_DOMAIN_ENVS, isRetiredGeminiModel, resolveGeminiModel, type GeminiModelDomain } from "../shared/geminiModelConfig";
import {
  gcsAudioTwoHopMedia,
  geminiAudioJsonWithFallback,
  isManhuaDramaEvolinkAudioAvailable,
  isManhuaDramaVertexAudioAvailable,
  resolveGeminiAudioTwoHopModel,
} from "../server/gemini-audio";
import { hearSongIndependently, songHearingSucceeded } from "../server/services/musicMvSongHearing";
import { deleteGcsObject, uploadBufferToGcs, uploadBufferToGcsIfAbsent } from "../server/services/gcs";

const run = promisify(execFile);
const ALL_CASES = ["resolver", "songHearing", "vertexVideo", "evolinkVideo", "webEvidence", "neonPing"] as const;
/** 只供参考的用例：结果照记，但不计入整体通过与否。 */
const NON_GATING: ReadonlySet<string> = new Set(["neonPing"]);
const NEON_MODEL = "gemini-4-neon";
type CaseName = (typeof ALL_CASES)[number];
const EXPECTED_MODEL = "gemini-4-hydrogen";
const REPLACED_MODEL = "gemini-3.8-flash";
const SONG_REL = "blog-assets/mv-rainy-duet/mv-rainy-duet-song-20261111.mp3";
const CLIP_REL = "blog-assets/seedance-480p-4s.mp4";
/** 仓库内两份样本的指纹与时长（ffprobe 不可用时的回退）。 */
const KNOWN_DURATION_SEC: Record<string, number> = {
  c455ca2dad437a969f4ad2f30155e5356ced57f4ddd538cf1a06a4bc3b33e6ec: 208.704,
  a0e43bb8e90d7b89ff90aa2da8325a0201a9ccc71c25f01ffad553e5337553fd: 4.063,
};

if (process.env.FLY_PROCESS_GROUP !== "rig") throw Error("只能在工作机执行");
const configPath = process.argv[2];
if (!configPath) throw Error("缺少配置文件路径");
const dir = dirname(configPath);
const clean = (error: unknown) =>
  (error instanceof Error ? error.message : String(error))
    .replace(/(https?|gs):\/\/\S+/g, "[地址]")
    .replace(/(key|token|signature|sig)=[^&\s]+/gi, "$1=[…]")
    .slice(0, 240);
/** 多跳失败时逐跳拆开（调用层用「；」连接），每条压成一行、各自截断，便于看到第二跳的拒因。 */
const reasonsOf = (error: unknown) =>
  (error instanceof Error ? error.message : String(error))
    .split("；").map(part => clean(part.replace(/\s+/g, " ")).slice(0, 180)).filter(Boolean).slice(0, 4);
const live = (stage: string, summary: Record<string, unknown> = {}) =>
  writeFile(join(dir, "live.json"), JSON.stringify({ at: new Date().toISOString(), stage, summary }));
const failAndExit = async (error: unknown) => {
  console.error(`错误：${clean(error)}`);
  await live("failed", { reason: clean(error) }).catch(() => undefined);
  process.exit(1);
};
process.on("uncaughtException", error => { void failAndExit(error); });
process.on("unhandledRejection", error => { void failAndExit(error); });

await assertWorkerProbeLease();
const config = JSON.parse(await readFile(configPath, "utf8")) as { cases?: string[] };
const cases = (config.cases?.length ? config.cases : [...ALL_CASES]).filter((c): c is CaseName => (ALL_CASES as readonly string[]).includes(c));
const runId = `${new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 14)}-${randomUUID().slice(0, 8)}`;
const prefix = `probe-evidence/gemini-hydrogen-migration/${runId}`;
const results: Record<string, Record<string, unknown>> = {};
const uploadedMedia: Array<{ bucket: string; objectName: string }> = [];
const progress = () => live("running", { runId, cases, results });
await progress();

type Usage = { prompt?: number; output?: number; thoughts?: number; total?: number; promptModalities: Record<string, number> };
const usageOf = (payload: unknown): Usage => {
  const u = (payload as { usageMetadata?: Record<string, unknown> } | null | undefined)?.usageMetadata ?? {};
  const promptModalities: Record<string, number> = {};
  for (const row of (u.promptTokensDetails as Array<{ modality?: unknown; tokenCount?: number }> | undefined) ?? []) {
    const key = String(row?.modality);
    promptModalities[key] = (promptModalities[key] ?? 0) + (row?.tokenCount ?? 0);
  }
  return {
    prompt: u.promptTokenCount as number | undefined, output: u.candidatesTokenCount as number | undefined,
    thoughts: u.thoughtsTokenCount as number | undefined, total: u.totalTokenCount as number | undefined, promptModalities,
  };
};
const finishOf = (payload: unknown) => (payload as { candidates?: Array<{ finishReason?: string }> } | null | undefined)?.candidates?.[0]?.finishReason;
const modelVersionOf = (payload: unknown) => (payload as { modelVersion?: string } | null | undefined)?.modelVersion;

const firstExisting = async (paths: string[]) => {
  for (const path of paths) { try { await access(path); return path; } catch { /* 下一个 */ } }
  return undefined;
};
/** 取样本：镜像内静态文件 → 正式站下载 → ffmpeg 合成；并上传到本次探针的临时媒体位置。 */
const stageSample = async (rel: string, name: string, contentType: string, synthArgs: string[]) => {
  const ext = name.slice(name.lastIndexOf("."));
  const local = await firstExisting([`/app/client/public/${rel}`, `/app/server/_core/public/${rel}`, `/app/client/dist/${rel}`, `/app/dist/public/${rel}`]);
  let buffer: Buffer | undefined;
  let source = "image";
  if (local) buffer = await readFile(local);
  if (!buffer) {
    try {
      const response = await fetch(`https://www.mvstudiopro.com/${rel}`, { signal: AbortSignal.timeout(45_000) });
      if (response.ok && /audio|video|octet-stream/.test(response.headers.get("content-type") || "")) { buffer = Buffer.from(await response.arrayBuffer()); source = "site"; }
    } catch { /* 改用合成 */ }
  }
  const tmpPath = join(tmpdir(), `hydrogen-probe-${runId}${ext}`);
  try {
    if (!buffer) {
      await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...synthArgs, tmpPath], { timeout: 60_000 });
      buffer = await readFile(tmpPath);
      source = "synthetic";
    } else {
      await writeFile(tmpPath, buffer);
    }
    const sha256 = createHash("sha256").update(buffer).digest("hex");
    let durationSec = KNOWN_DURATION_SEC[sha256];
    try {
      const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", tmpPath], { timeout: 30_000 });
      const probed = Number(String(stdout).trim());
      if (Number.isFinite(probed) && probed > 0) durationSec = probed;
    } catch { /* 用已知时长 */ }
    if (!(durationSec > 0)) throw new Error("取不到样本时长");
    const uploaded = await uploadBufferToGcs({ objectName: `${prefix}/media/${name}`, buffer, contentType });
    uploadedMedia.push({ bucket: uploaded.bucket, objectName: uploaded.objectName });
    return { gcsUri: uploaded.gcsUri, sha256, durationSec, bytes: buffer.length, source };
  } finally {
    await unlink(tmpPath).catch(() => undefined);
  }
};

/** 两跳用例的证据落档（只增不覆盖），并记下当前在哪一跳，供「强制换跳」判断。 */
const twoHopSaver = (caseName: string) => {
  const state = { hop: "" };
  const save = async (name: string, value: unknown) => {
    const hop = /^hop-\d+-([a-z_]+?)(?:-repair)?-(?:request|raw|error|rejected|decoded|parsed|skipped|rate-limited-\d+)$/.exec(name)?.[1];
    if (hop) state.hop = hop;
    const saved = await uploadBufferToGcsIfAbsent({ objectName: `${prefix}/${caseName}/${name}.json`, buffer: Buffer.from(JSON.stringify(value)), contentType: "application/json" });
    if (!saved.created) throw new Error("探针证据已存在，未覆盖原记录");
    return saved;
  };
  return { save, state };
};
const clipSchema = {
  type: "OBJECT",
  properties: { sceneZh: { type: "STRING" }, hasAudio: { type: "BOOLEAN" }, soundZh: { type: "STRING" } },
  required: ["sceneZh", "hasAudio", "soundZh"],
};
const validateClip = (decoded: unknown) => {
  const o = decoded as { sceneZh?: unknown; hasAudio?: unknown; soundZh?: unknown } | null;
  if (!o || typeof o.sceneZh !== "string" || !o.sceneZh.trim() || typeof o.hasAudio !== "boolean") throw new Error("字段不全");
  return { sceneChars: o.sceneZh.length, hasAudio: o.hasAudio, soundChars: String(o.soundZh ?? "").length };
};
const readClip = async (caseName: string, clip: { gcsUri: string }, forceSecondHop: boolean) => {
  const { save, state } = twoHopSaver(caseName);
  const result = await geminiAudioJsonWithFallback({
    mimeType: "video/mp4",
    media: gcsAudioTwoHopMedia(clip.gcsUri),
    prompt: "看完这段短视频并听它的声音：用一句话说画面里有什么（sceneZh），有没有声音（hasAudio），听到的是什么声音（soundZh）。只输出 JSON。",
    nativeSchema: clipSchema,
    schemaName: "probe_clip_v1",
    validate: validateClip,
    save,
    videoFps: 2,
    timeoutMs: 150_000,
    rateLimitBackoffMs: [],
    ...(forceSecondHop ? { checkPayload: () => (state.hop === "vertex" ? "探针：首跳回包按写坏处理，强制换下一跳" : undefined) } : {}),
  });
  return {
    channel: result.channel, model: result.model, modelVersion: modelVersionOf(result.payload), finish: finishOf(result.payload),
    usage: usageOf(result.payload), value: result.value, failures: result.failuresZh.map(clean),
  };
};

const runCase = async (name: CaseName, fn: () => Promise<Record<string, unknown> & { pass: boolean }>) => {
  if (!cases.includes(name)) return;
  const started = Date.now();
  try { results[name] = { ...(await fn()), ms: Date.now() - started }; }
  catch (error) { results[name] = { pass: false, ms: Date.now() - started, reasons: reasonsOf(error) }; }
  await progress();
};

try {
  await runCase("resolver", async () => {
    const domains = Object.keys(GEMINI_MODEL_DOMAIN_ENVS) as GeminiModelDomain[];
    const resolved = Object.fromEntries(domains.map(domain => [domain, resolveGeminiModel(domain, process.env)]));
    const envNames = [...new Set(["GEMINI_DEFAULT_MODEL", ...domains.flatMap(domain => [...GEMINI_MODEL_DOMAIN_ENVS[domain]] as string[])])];
    const modelCounts: Record<string, number> = {};
    for (const model of Object.values(resolved)) modelCounts[model] = (modelCounts[model] ?? 0) + 1;
    const stillReplaced = domains.filter(domain => resolved[domain] === REPLACED_MODEL);
    const twoHopModel = resolveGeminiAudioTwoHopModel();
    return {
      pass: stillReplaced.length === 0 && twoHopModel === EXPECTED_MODEL,
      twoHopModel, domains: domains.length, modelCounts, stillReplaced,
      /** env 里仍写着旧型号的变量名（值由解析器改用新型号）；只列名字。 */
      envStillNamingReplaced: envNames.filter(name => isRetiredGeminiModel(process.env[name])),
      envOverridesSet: envNames.filter(name => String(process.env[name] || "").trim()).length,
      vertexConfigured: isManhuaDramaVertexAudioAvailable(), evolinkConfigured: isManhuaDramaEvolinkAudioAvailable(),
    };
  });

  await runCase("songHearing", async () => {
    const song = await stageSample(SONG_REL, "song.mp3", "audio/mpeg", ["-f", "lavfi", "-i", "sine=frequency=440:duration=20", "-ac", "1", "-ar", "16000", "-b:a", "48k"]);
    const hearing = await hearSongIndependently({ gcsUri: song.gcsUri, mimeType: "audio/mpeg", durationSec: song.durationSec, audioSha256: song.sha256 });
    const sections = (hearing.evidence as { sections?: unknown[] } | null)?.sections;
    const succeeded = songHearingSucceeded(hearing);
    return {
      pass: succeeded && hearing.model === EXPECTED_MODEL,
      source: song.source, bytes: song.bytes, durationSec: Math.round(song.durationSec), channel: hearing.channel, model: hearing.model,
      reused: hearing.reused, audioTokens: hearing.audioTokens, audioTokensReported: hearing.audioTokensReported ?? null,
      countsAsHeard: succeeded, sections: Array.isArray(sections) ? sections.length : 0,
    };
  });

  let clip: Awaited<ReturnType<typeof stageSample>> | undefined;
  const stageClip = async () => (clip ??= await stageSample(CLIP_REL, "clip.mp4", "video/mp4", [
    "-f", "lavfi", "-i", "testsrc2=size=320x240:rate=12:duration=4", "-f", "lavfi", "-i", "sine=frequency=660:duration=4",
    "-shortest", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac",
  ]));
  await runCase("vertexVideo", async () => {
    const staged = await stageClip();
    const read = await readClip("vertex-video", staged, false);
    return { pass: read.channel === "Vertex" && read.model === EXPECTED_MODEL && read.finish === "STOP", source: staged.source, ...read };
  });
  await runCase("evolinkVideo", async () => {
    const staged = await stageClip();
    const read = await readClip("evolink-video", staged, true);
    return { pass: read.channel === "EvoLink" && read.model === EXPECTED_MODEL && read.finish === "STOP", source: staged.source, ...read };
  });

  await runCase("webEvidence", async () => {
    const qa = await import("../server/services/platformSkillQa");
    const hops: Array<Record<string, unknown>> = [];
    const deps: import("../server/services/platformSkillQa").PlatformSkillQaWebEvidenceDeps = {
      available: async route => (route === "vertex" ? isManhuaDramaVertexAudioAvailable() : isManhuaDramaEvolinkAudioAvailable()),
      post: async (route, body, model, signal) => {
        const runner = await import("../server/services/manhuaNativeDeepReadRunner");
        const started = Date.now();
        try {
          const response = route === "vertex"
            ? await runner.postVertexNativeDeepRead(body, signal, undefined, model as never)
            : await runner.postEvolinkNativeDeepRead(body, signal, undefined, model as never);
          let payload: unknown;
          try { payload = JSON.parse(response.text); } catch { payload = undefined; }
          const queries = (payload as { candidates?: Array<{ groundingMetadata?: { webSearchQueries?: unknown[] } }> } | undefined)?.candidates?.[0]?.groundingMetadata?.webSearchQueries;
          hops.push({ route, model, status: response.status, ms: Date.now() - started, finish: finishOf(payload), modelVersion: modelVersionOf(payload), usage: usageOf(payload), searchQueries: Array.isArray(queries) ? queries.length : 0 });
          return response;
        } catch (error) {
          hops.push({ route, model, ms: Date.now() - started, error: clean(error) });
          throw error;
        }
      },
      save: async (objectName, value) => {
        const saved = await uploadBufferToGcsIfAbsent({ objectName, buffer: Buffer.from(JSON.stringify(value)), contentType: "application/json" });
        if (!saved.created) throw new Error("联网摘要证据已存在，未覆盖原记录");
      },
      uuid: () => randomUUID(),
    };
    const summary = await qa.buildWebEvidenceForQuestion("请联网核实：目前公开资料里，短视频平台对 AI 生成内容的标识要求有哪些？给出公开信息摘要。", deps);
    const used = hops.find(hop => hop.status === 200);
    return {
      pass: summary.length > 0 && used?.model === EXPECTED_MODEL,
      summaryChars: summary.length, timeoutMs: qa.PLATFORM_SKILL_QA_WEB_EVIDENCE_TIMEOUT_MS, maxOutputTokens: qa.PLATFORM_SKILL_QA_WEB_EVIDENCE_MAX_OUTPUT_TOKENS, hops,
    };
  });

  await runCase("neonPing", async () => {
    const runner = await import("../server/services/manhuaNativeDeepReadRunner");
    const body = {
      contents: [{ role: "user", parts: [{ text: "用一句话回答：一年有几个季节？" }] }],
      generationConfig: { maxOutputTokens: 4096, thinkingConfig: { thinkingLevel: "LOW" } },
    };
    const saveJson = async (name: string, value: unknown) => {
      const saved = await uploadBufferToGcsIfAbsent({ objectName: `${prefix}/neon-ping/${name}.json`, buffer: Buffer.from(JSON.stringify(value)), contentType: "application/json" });
      if (!saved.created) throw new Error("探针证据已存在，未覆盖原记录");
    };
    const hops: Array<Record<string, unknown>> = [];
    for (const route of ["vertex", "evolink"] as const) {
      const started = Date.now();
      await saveJson(`${route}-request`, { route, model: NEON_MODEL, body });
      try {
        const signal = AbortSignal.timeout(90_000);
        const response = route === "vertex"
          ? await runner.postVertexNativeDeepRead(body, signal, undefined, NEON_MODEL as never)
          : await runner.postEvolinkNativeDeepRead(body, signal, undefined, NEON_MODEL as never);
        // 原始回包先落档，再解析。
        await saveJson(`${route}-raw`, { route, model: NEON_MODEL, status: response.status, text: response.text });
        let payload: unknown;
        try { payload = JSON.parse(response.text); } catch { payload = undefined; }
        const parts = (payload as { candidates?: Array<{ content?: { parts?: Array<{ text?: unknown; thought?: unknown }> } }> } | undefined)?.candidates?.[0]?.content?.parts;
        const answerChars = Array.isArray(parts) ? parts.filter(part => !part?.thought && typeof part?.text === "string").reduce((n, part) => n + String(part.text).length, 0) : 0;
        const upstreamError = (payload as { error?: { code?: unknown; status?: unknown } } | undefined)?.error;
        hops.push({
          route, status: response.status, ms: Date.now() - started, finish: finishOf(payload), modelVersion: modelVersionOf(payload), usage: usageOf(payload), answerChars,
          // 失败时只记上游的错误码与状态名，不记错误正文（可能带项目标识）。
          ...(upstreamError ? { errorCode: upstreamError.code ?? null, errorStatus: typeof upstreamError.status === "string" ? upstreamError.status.slice(0, 40) : null } : {}),
        });
      } catch (error) {
        hops.push({ route, ms: Date.now() - started, error: clean(error) });
        await saveJson(`${route}-error`, { route, model: NEON_MODEL, reasonZh: clean(error) }).catch(() => undefined);
      }
    }
    return { pass: hops.some(hop => hop.status === 200 && Number(hop.answerChars) > 0), model: NEON_MODEL, hops };
  });
} finally {
  // 只删本探针自己上传的临时媒体；JSON 证据永久保留。
  let removed = 0;
  for (const object of uploadedMedia) {
    try { await deleteGcsObject({ bucket: object.bucket, objectName: object.objectName }); removed += 1; } catch { /* 记数即可 */ }
  }
  results.cleanup = { pass: removed === uploadedMedia.length, mediaUploaded: uploadedMedia.length, mediaRemoved: removed };
}

const failed: string[] = cases.filter(name => !NON_GATING.has(name) && results[name]?.pass !== true);
const summary = { runId, evidencePrefix: prefix, pass: failed.length === 0, failed, cases, results };
// 汇总也落 GCS；存不上不掩盖各用例结果，但整体不算通过。
try {
  await uploadBufferToGcsIfAbsent({ objectName: `${prefix}/summary.json`, buffer: Buffer.from(JSON.stringify({ at: new Date().toISOString(), ...summary })), contentType: "application/json" });
} catch (error) {
  results.summarySave = { pass: false, reason: clean(error) };
  summary.pass = false;
  summary.failed.push("summarySave");
}
await writeFile(join(dir, "hydrogen-migration.json"), JSON.stringify(summary, null, 2));
await live("diagnosed", summary);
console.log(JSON.stringify(summary));
process.exit(0);
