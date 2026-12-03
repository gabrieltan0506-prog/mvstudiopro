/**
 * 隔离探针：课程讲座视频分段「音画直读」（盲派八字课程整理用）。
 *
 * 读 gs://<默认桶>/course-materials/<course>/ 下已上传的分片（如 bazi44-L01-s000.mp4），每段一次 Gemini 调用：
 * Vertex fileData gs:// + videoMetadata.fps（缺省 3）+ 音轨 + 思考 HIGH，流式；失败按 Vertex → EvoLink（EvoLink 忽略 fps，标降级）。
 * 编排与调用层：server/services/courseLectureReadRunner.ts；提示词 / Schema / 校验：shared/courseLectureRead.ts。
 *
 * 运行约束（同 scripts/probe-*.mts 隔离探针）：
 * - 只在工作机（FLY_PROCESS_GROUP=rig）运行，经 with-worker-probe-lease 包装器持有租约，入口先 assertWorkerProbeLease()；
 * - 凭证只用 Fly 机内环境（launch.mjs 从 /proc/1/environ 继承），不打印、不外传；日志只写阶段、计数、用量、对象名 / 字节 / SHA-256，不写讲课正文；
 * - 证据只增不覆盖：course-lecture-read/<course>/segments/<stem>/g<generation>/<model>-fps<N>-v1/{attempts/<id>/*.json, parsed.json}；
 *   进度 course-lecture-read/<course>/runs/<runId>/progress.json（运行中覆盖更新，可不看日志直接读）；
 * - 收尾只清本探针自建的临时目录（os.tmpdir()/course-lecture-read-<runId>-*）；其中残留的流原文先移入探针目录 evidence-spool/（永久保留）再清。
 *
 * 命盘细读（mode = "charts"，站长 2026-12-03：读片矛盾的命盘抽帧对照时间轴细读）：
 *   { "course": "bazi44", "mode": "charts", "tasks": [{ "stem": "bazi44-L09-s005", "startSec": 12, "endSec": 300, "caseId": "demo-c1" }] }
 *   每项：时间窗内每秒 1 帧（fps）抽原分辨率 PNG（frameFormat，可选 jpeg = q:v 2）+ 160×90 灰度缩略图 → 本机帧差去重 → 代表帧预筛（思考 LOW）
 *   → 每段同盘画面取 3 帧（samplesPerRun）逐帧细读（思考 HIGH）→ 命例多帧表决 + 干支校验 → verified / partial / unresolved。
 *   任务清单只许分片名、秒数、命例 id（仓库公开）；可选 spokenGanzhi（讲解提到的干支关键词）。其余可选项见 shared/courseLectureCharts.ts。
 *
 * 用法（launch.mjs 调用）：node lease.mjs node entry.mjs <config.json> <prepare|run>
 *   prepare：只列举、核对来源版本与已有结果，写 plan.json 与进度，不调用模型；live.json stage=prepared。
 *   run：按 config.mode 执行 trial 或 run；结束 stage=diagnosed（有失败段时 summary.failed>0），异常 stage=failed。
 *
 * config（request.json 的 .config）：
 *   试读一段并做 fps A/B：{ "course": "bazi44", "mode": "trial", "segment": "bazi44-L01-s000", "fps": 3, "compareFps": 2 }
 *   整读课次范围：        { "course": "bazi44", "mode": "run", "lessons": "L01-L44", "fps": 3, "concurrency": 5 }
 *   换模型重读难段：      { "course": "bazi44", "mode": "run", "segments": ["bazi44-L07-s003"], "model": "gemini-…" }
 *                         或 "modelDomain": "manhuaDeepReadEscalation"（借用已配置领域的模型）
 *   可选：runId、routes（缺省 ["vertex"]；EvoLink 未充值，站长 1203 定不作必经第二跳）、thinkingLevel（缺省 HIGH）、temperature、maxSegmentSec（缺省 330）、backoffMs、heartbeatMs。
 *   模型缺省：env COURSE_LECTURE_READ_MODEL → GEMINI_DEFAULT_MODEL → gemini-3.8-flash。
 *
 * SAFETY 拦截后的抽帧读法（站长 2026-12-03 裁定，只在整段直读被 SAFETY 拦截时触发）：
 *   ffprobe 取时长；ffmpeg 抽帧（framesFallbackFps，缺省 0.5 = 每 2 秒 1 帧，fps 滤镜 round=up，JPEG q:v 3）与导出音轨（16kHz 单声道 mp3，同 growth/analyzeVideo）；
 *   预计帧数超过 framesFallbackMaxFramesPerRequest 不抽（内存护栏）；ffmpeg 失败只外抛脱敏后的退出码与 stderr 尾部（不含签名 URL）；
 *   ffmpeg 直接读分片的 V4 签名 https（不整片下载进内存）；帧与音轨传 gs://<桶>/course-lecture-read-tmp/... 临时前缀，以 gs:// 交 Vertex，读完即删；
 *   本机抽帧临时目录 os.tmpdir()/course-lecture-frames-<runId>-*，每段用完即删，收尾再兜底清一次。
 *   可选：safetyEscalationModel（缺省 gemini-4-hydrogen，空串不升级）、framesFallbackFps、framesFallbackMaxFramesPerRequest（缺省 3000）、
 *   framesFallbackMaxBytesPerRequest（缺省 100MB）、framesFallbackMaxInputTokens（缺省 900000）。
 */
import { appendFileSync, mkdirSync } from "node:fs";
import { copyFile, mkdtemp, readdir, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { readFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Agent, fetch as undiciFetch } from "undici";
import { assertWorkerProbeLease } from "../../server/services/workerProbeLease";
import { classifyRemoteFfmpegFailure } from "../../server/services/manhuaRemoteMediaSampler";
import {
  deleteGcsObject,
  downloadGcsObject,
  getGcsBucketName,
  listGcsObjectNamesByPrefix,
  signGsUriV4ReadUrl,
  statGcsObjectVersion,
  uploadBufferToGcs,
  uploadBufferToGcsIfAbsent,
} from "../../server/services/gcs";
import { getVertexAuthHeaders, getVertexProjectId } from "../../server/services/vertexMedia";
import { isManhuaDramaVertexAudioAvailable } from "../../server/gemini-audio";
import { GEMINI_CARBON_TEXT_TIMEOUT_MS } from "../../server/services/geminiCarbonCall";
import {
  COURSE_LECTURE_VERTEX_LOCATION_DEFAULT,
  redactCourseLectureUrls,
  runCourseLectureRead,
  type CourseLectureCallDeps,
  type CourseLectureFetch,
  type CourseLectureFramesMediaDeps,
  type CourseLectureRunnerDeps,
  type CourseLectureStreamSpool,
} from "../../server/services/courseLectureReadRunner";
import { COURSE_LECTURE_FRAMES_MAX_IMAGES_PER_REQUEST, COURSE_LECTURE_FRAMES_TEMP_ROOT, courseLectureReadConfigSchema } from "../../shared/courseLectureRead";
import { courseLectureChartsConfigSchema } from "../../shared/courseLectureCharts";
import { buildCourseLectureChartFfmpegArgs, runCourseLectureCharts, type CourseLectureChartsMediaDeps } from "../../server/services/courseLectureChartsRunner";

if (process.env.FLY_PROCESS_GROUP !== "rig") throw Error("只能在工作机执行");
await assertWorkerProbeLease();

const [configPath, launchMode = "run"] = process.argv.slice(2);
if (!configPath) throw Error("缺少配置文件路径");
if (launchMode !== "prepare" && launchMode !== "run") throw Error("启动模式只允许 prepare 或 run");
const probeDir = dirname(resolve(configPath));
const rawConfig = JSON.parse(await readFile(configPath, "utf8")) as { mode?: unknown };
// mode = "charts"：命盘细读（任务清单只含分片名、秒数、命例 id）；其余走课程直读原配置。
const chartsConfig = rawConfig?.mode === "charts" ? courseLectureChartsConfigSchema.parse(rawConfig) : null;
const config = chartsConfig ? null : courseLectureReadConfigSchema.parse(rawConfig);
const runId = (chartsConfig ?? config)!.runId ?? `${(chartsConfig ?? config)!.mode}-${new Date().toISOString().slice(0, 10)}-${randomUUID().slice(0, 8)}`;
const sha = (buffer: Buffer) => createHash("sha256").update(buffer).digest("hex");
const log = (line: string) => console.log(line);
const live = (stage: string, summary: Record<string, unknown> = {}) =>
  writeFile(join(probeDir, "live.json"), JSON.stringify({ at: new Date().toISOString(), runId, stage, summary }));

// ── 中止：租约失联 / stop 动作发 SIGTERM → 停止派新段，在途流中止并落证据，随后正常收尾清理 ──
const controller = new AbortController();
const onSignal = (name: string) => { log(`[courseLectureRead] 收到 ${name}，停止派新段并收尾`); controller.abort(new Error(name)); };
process.once("SIGTERM", () => onSignal("SIGTERM"));
process.once("SIGINT", () => onSignal("SIGINT"));

// ── 临时目录（本探针自建，收尾必清）与永久 spool（证据，永不删）──
const tempRoot = tmpdir();
const tempDir = await mkdtemp(join(tempRoot, `course-lecture-read-${runId}-`));
const spoolDir = join(probeDir, "evidence-spool");
const preserveFile = async (file: string, reasonZh: string) => {
  mkdirSync(spoolDir, { recursive: true });
  const target = join(spoolDir, file.split(sep).pop()!);
  await copyFile(file, target);
  await writeFile(`${target}.reason.txt`, `${new Date().toISOString()} ${reasonZh}\n`);
  await unlink(file);
  log(`[courseLectureRead] 流原文已移入永久 spool：${target}`);
};
const openSpool = (tag: string): CourseLectureStreamSpool => {
  const file = join(tempDir, `${tag.replace(/[^a-zA-Z0-9._-]/g, "_")}.sse`);
  appendFileSync(file, "");
  let closed = false;
  return {
    append: (text) => { if (!closed) appendFileSync(file, text); },
    commit: async () => { if (closed) return; closed = true; await unlink(file).catch(() => {}); },
    preserve: async (reasonZh) => { if (closed) return; closed = true; await preserveFile(file, reasonZh); },
  };
};
const cleanupTemp = async () => {
  // 只清自建目录：路径必须在系统临时目录下且带本探针前缀。
  if (!tempDir.startsWith(`${tempRoot}${sep}course-lecture-read-`)) throw Error(`拒绝清理非本探针目录：${tempDir}`);
  for (const name of await readdir(tempDir).catch(() => [] as string[])) {
    // 残留流原文 = 未落 GCS 的模型产出，按证据处理：移入永久 spool，不删。
    await preserveFile(join(tempDir, name), "收尾时仍在临时目录（未确认已落 GCS）").catch((error) => log(`[courseLectureRead] spool 迁移失败，保留临时目录：${String(error)}`));
  }
  const left = await readdir(tempDir).catch(() => [] as string[]);
  if (left.length) { log(`[courseLectureRead] 临时目录仍有 ${left.length} 个文件未能迁移，保留不删：${tempDir}`); return; }
  await rm(tempDir, { recursive: true, force: true });
  log(`[courseLectureRead] 已清理临时目录 ${tempDir}`);
};

// ── 真实依赖 ──
const bucket = getGcsBucketName();
const isAbsentError = (error: unknown) => /gcs_stat_failed:404/.test(String((error as Error)?.message || error));
const saveEvidence: CourseLectureRunnerDeps["saveEvidence"] = async (objectName, value) => {
  const buffer = Buffer.from(JSON.stringify(value));
  const ref = { objectName, bytes: buffer.length, sha256: sha(buffer) };
  for (let attempt = 0; ; attempt += 1) {
    try {
      const saved = await uploadBufferToGcsIfAbsent({ bucket, objectName, buffer, contentType: "application/json; charset=utf-8" });
      if (saved.created) return ref;
      // 已存在：若是上一发网络重试时其实已写成功，内容必然一致；否则拒绝覆盖。
      if (attempt > 0) {
        const existing = await downloadGcsObject({ gcsUri: `gs://${bucket}/${objectName}` });
        if (sha(existing.buffer) === ref.sha256) return ref;
      }
      throw Error(`证据已存在，拒绝覆盖：${objectName}`);
    } catch (error) {
      if (/拒绝覆盖/.test(String((error as Error)?.message)) || attempt >= 3) throw error;
      await new Promise((r) => setTimeout(r, [1_000, 3_000, 5_000][attempt]));
    }
  }
};
const dispatcher = new Agent({ headersTimeout: GEMINI_CARBON_TEXT_TIMEOUT_MS, bodyTimeout: GEMINI_CARBON_TEXT_TIMEOUT_MS, connect: { timeout: 30_000 } });
const fetchStream: CourseLectureFetch = async (url, init) => {
  const response = await undiciFetch(url, { ...init, dispatcher });
  return response as unknown as Awaited<ReturnType<CourseLectureFetch>>;
};
const call: CourseLectureCallDeps = {
  fetch: fetchStream,
  vertexAuthHeaders: async () => (await getVertexAuthHeaders()) as Record<string, string>,
  vertexProjectId: getVertexProjectId,
  vertexLocation: String(process.env.COURSE_LECTURE_READ_VERTEX_LOCATION || COURSE_LECTURE_VERTEX_LOCATION_DEFAULT).trim() || COURSE_LECTURE_VERTEX_LOCATION_DEFAULT,
  evolinkBaseUrl: String(process.env.EVOLINK_DIRECT_BASE_URL || "https://direct.evolink.ai").trim().replace(/\/+$/, "") || "https://direct.evolink.ai",
  evolinkApiKey: () => String(process.env.EVOLINK_API_KEY || "").trim(),
  vertexConfigured: isManhuaDramaVertexAudioAvailable,
  signGsUri: signGsUriV4ReadUrl,
  sleep: (ms, signal) => new Promise<void>((resolveSleep, reject) => {
    if (signal?.aborted) { reject(signal.reason); return; }
    const timer = setTimeout(() => { signal?.removeEventListener("abort", onAbort); resolveSleep(); }, ms);
    const onAbort = () => { clearTimeout(timer); reject(signal?.reason); };
    signal?.addEventListener("abort", onAbort, { once: true });
  }),
  now: () => Date.now(),
  openSpool,
};
// ── 抽帧读法的媒体依赖（ffmpeg / ffprobe 读签名 https；本机临时目录每段用完即删）──
const execFileAsync = promisify(execFile);
const FFMPEG_TIMEOUT_MS = 600_000;
const framesTempRoot = await mkdtemp(join(tempRoot, `course-lecture-frames-${runId}-`));
/** 远程输入的稳健参数（ffmpeg 5.x / 6.x 均支持）：断线重连、单次读写 60 秒超时。 */
const REMOTE_INPUT_ARGS = ["-reconnect", "1", "-reconnect_streamed", "1", "-reconnect_delay_max", "10", "-rw_timeout", "60000000"];
/**
 * 跑 ffmpeg / ffprobe。失败时 execFile 的 message 是「Command failed: 完整命令行」，含 V4 签名 https（X-Goog-Credential / X-Goog-Signature），
 * stderr 也会再打一遍：一律不外抛原文，只抛「命令名 + 退出码 + 分类 + 已脱敏的 stderr 尾部」（同 manhuaRemoteMediaSampler.runRemoteFfmpeg 做法）。
 * runner 写证据 / failuresZh / 日志前还会再脱敏一遍（第二道保险）。
 */
const runMedia = async (command: "ffmpeg" | "ffprobe", args: string[], signal?: AbortSignal) => {
  try {
    const { stdout } = await execFileAsync(command, args, { maxBuffer: 16 * 1024 * 1024, timeout: FFMPEG_TIMEOUT_MS, signal });
    return String(stdout);
  } catch (error) {
    const e = (error ?? {}) as { name?: unknown; code?: unknown; signal?: unknown; stderr?: unknown; killed?: unknown };
    const stderr = String(e.stderr ?? "");
    const tail = redactCourseLectureUrls(stderr).trim().split("\n").slice(-3).join(" | ").slice(-300);
    const exit = signal?.aborted || e.name === "AbortError" ? "已中止"
      : typeof e.code === "number" ? `退出码 ${e.code}`
      : e.killed || e.signal ? `被终止（${String(e.signal || "timeout")}，时限 ${FFMPEG_TIMEOUT_MS / 1000} 秒）`
      : `启动失败（${redactCourseLectureUrls(String(e.code ?? ""))}）`;
    throw new Error(`${command} ${exit}：${classifyRemoteFfmpegFailure(stderr, "媒体处理失败")}${tail ? `；stderr 尾部：${tail}` : ""}`);
  }
};
const withMediaDir = async <T,>(fn: (dir: string) => Promise<T>): Promise<T> => {
  const dir = await mkdtemp(join(framesTempRoot, "seg-"));
  try { return await fn(dir); } finally { await rm(dir, { recursive: true, force: true }); }
};
const probeDuration = async (gsUri: string, signal?: AbortSignal) => {
  const out = await runMedia("ffprobe", ["-v", "error", "-rw_timeout", "60000000", "-show_entries", "format=duration", "-of", "json", signGsUriV4ReadUrl(gsUri, 3600)], signal);
  const duration = Number((JSON.parse(out) as { format?: { duration?: unknown } }).format?.duration);
  if (!Number.isFinite(duration) || duration <= 0) throw Error(`ffprobe 时长无效：${duration}`);
  return duration;
};
const framesMedia: CourseLectureFramesMediaDeps = {
  probeDurationSec: probeDuration,
  extractFrames: ({ gsUri, fps, signal }) => withMediaDir(async (dir) => {
    // 内存护栏：整段帧会一次读进内存；预计帧数超过单批图片数上限（framesFallbackMaxFramesPerRequest）就不抽，直接报错（runner 留证据）。
    const expected = Math.ceil((await probeDuration(gsUri, signal)) * fps);
    const maxFrames = config?.framesFallbackMaxFramesPerRequest ?? COURSE_LECTURE_FRAMES_MAX_IMAGES_PER_REQUEST;
    if (expected > maxFrames) {
      throw Error(`预计 ${expected} 帧超过 framesFallbackMaxFramesPerRequest=${maxFrames}，不抽帧（请调低 framesFallbackFps）`);
    }
    // fps 滤镜 round=up：第 k 张（0 起）取的正是 k / fps 秒处的画面（缺省 round=near 会取 (k+0.5)/fps 附近，本机 showinfo + 灰阶序号实测偏约 1 秒）。
    await runMedia("ffmpeg", ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-threads", "1", ...REMOTE_INPUT_ARGS, "-i", signGsUriV4ReadUrl(gsUri, 3600),
      "-map", "0:v:0", "-vf", `setpts=PTS-STARTPTS,fps=${fps}:round=up`, "-q:v", "3", join(dir, "f%05d.jpg")], signal);
    const files = (await readdir(dir)).filter((name) => /^f\d{5}\.jpg$/.test(name)).sort();
    const frames: Array<{ atSec: number; buffer: Buffer }> = [];
    for (let k = 0; k < files.length; k += 1) frames.push({ atSec: Math.round((k / fps) * 10) / 10, buffer: await readFile(join(dir, files[k]!)) });
    return frames;
  }),
  extractAudio: ({ gsUri, signal }) => withMediaDir(async (dir) => {
    const out = join(dir, "audio.mp3");
    await runMedia("ffmpeg", ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-threads", "1", ...REMOTE_INPUT_ARGS, "-i", signGsUriV4ReadUrl(gsUri, 3600),
      "-vn", "-acodec", "libmp3lame", "-ar", "16000", "-ac", "1", out], signal);
    return readFile(out);
  }),
  uploadTemp: async (objectName, buffer, contentType, signal) => {
    if (!objectName.startsWith(`${COURSE_LECTURE_FRAMES_TEMP_ROOT}/`)) throw Error(`临时媒体只能写入 ${COURSE_LECTURE_FRAMES_TEMP_ROOT}/：${objectName}`);
    const saved = await uploadBufferToGcsIfAbsent({ bucket, objectName, buffer, contentType, signal });
    if (!saved.created) throw Error(`临时媒体已存在：${objectName}`);
  },
  deleteTemp: async (objectNames) => {
    // 逐个删、逐个收错，最后汇总报错（不因第一个失败就停）。只删临时媒体根目录下的非 JSON 对象；证据 JSON 永远走不到这里。
    const errors: string[] = [];
    for (const objectName of objectNames) {
      if (!objectName.startsWith(`${COURSE_LECTURE_FRAMES_TEMP_ROOT}/`) || objectName.endsWith(".json")) { errors.push(`拒绝删除非临时媒体：${objectName}`); continue; }
      try { await deleteGcsObject({ bucket, objectName }); }
      catch (error) { errors.push(`${objectName}：${redactCourseLectureUrls(String((error as Error)?.message || error)).slice(0, 160)}`); }
    }
    if (errors.length) throw Error(`临时媒体 ${errors.length}/${objectNames.length} 个未删掉：${errors.slice(0, 5).join("；")}${errors.length > 5 ? "；…" : ""}`);
  },
};
// ── 命盘细读的媒体依赖：时间窗抽原分辨率帧（缺省 PNG 无损）+ 灰度缩略图；原图留本机临时目录按需读，dispose 即删 ──
const chartsMedia: CourseLectureChartsMediaDeps = {
  probeDurationSec: probeDuration,
  extractWindowFrames: async ({ gsUri, startSec, windowSec, fps, format, thumbWidth, thumbHeight, signal }) => {
    const dir = await mkdtemp(join(framesTempRoot, "win-"));
    const dispose = () => rm(dir, { recursive: true, force: true });
    try {
      await runMedia("ffmpeg", buildCourseLectureChartFfmpegArgs({
        inputUrl: signGsUriV4ReadUrl(gsUri, 3600), startSec, windowSec, fps, format, outDir: dir, thumbWidth, thumbHeight, remoteInputArgs: REMOTE_INPUT_ARGS,
      }), signal);
      const pattern = format === "png" ? /^f\d{5}\.png$/ : /^f\d{5}\.jpg$/;
      const files = (await readdir(dir)).filter((name) => pattern.test(name)).sort();
      const frames: Awaited<ReturnType<CourseLectureChartsMediaDeps["extractWindowFrames"]>>["frames"] = [];
      for (const name of files) {
        const file = join(dir, name);
        const buffer = await readFile(file);
        frames.push({ bytes: buffer.length, sha256: sha(buffer), read: () => readFile(file) });
      }
      return { frames, thumbs: await readFile(join(dir, "thumbs.gray")), dispose };
    } catch (error) {
      await dispose().catch(() => {});
      throw error;
    }
  },
  uploadTemp: framesMedia.uploadTemp,
  deleteTemp: framesMedia.deleteTemp,
};
const deps: CourseLectureRunnerDeps = {
  env: process.env as Record<string, string | undefined>,
  bucket,
  listObjectNames: (prefix) => listGcsObjectNamesByPrefix({ prefix, allPages: true }),
  statObject: async (objectName) => statGcsObjectVersion({ gcsUri: `gs://${bucket}/${objectName}` }),
  objectExists: async (objectName) => {
    try { await statGcsObjectVersion({ gcsUri: `gs://${bucket}/${objectName}` }); return true; }
    catch (error) { if (isAbsentError(error)) return false; throw error; }
  },
  saveEvidence,
  readJson: async (objectName) => JSON.parse((await downloadGcsObject({ gcsUri: `gs://${bucket}/${objectName}` })).buffer.toString("utf8")),
  writeProgress: async (objectName, value) => {
    await uploadBufferToGcs({ bucket, objectName, buffer: Buffer.from(JSON.stringify(value)), contentType: "application/json; charset=utf-8" });
  },
  writeLive: (stage, summary) => live(stage, summary),
  call,
  framesMedia,
  log,
};

let exitCode = 0;
try {
  const outcome = chartsConfig
    ? await runCourseLectureCharts(chartsConfig, { runId, deps: { ...deps, chartsMedia }, signal: controller.signal, prepareOnly: launchMode === "prepare" })
    : await runCourseLectureRead(config!, { runId, deps, signal: controller.signal, prepareOnly: launchMode === "prepare" });
  const summary = {
    runId, model: outcome.model, progressObject: `gs://${bucket}/${outcome.progressObject}`, ...outcome.totals, failedSegments: outcome.failures.map((f) => `${f.stem}@fps${f.fps}`),
    ...("verdicts" in outcome ? { verdicts: outcome.verdicts } : {}),
  };
  log(`[courseLectureRead] 结束 ${JSON.stringify(summary)}`);
  await live(launchMode === "prepare" ? "prepared" : controller.signal.aborted ? "failed" : "diagnosed", summary);
  if (outcome.totals.failed || controller.signal.aborted) exitCode = 2;
} catch (error) {
  exitCode = 1;
  const message = String((error as Error)?.message || error).slice(0, 300);
  log(`[courseLectureRead] 失败：${message}`);
  await live("failed", { error: message }).catch(() => {});
} finally {
  await cleanupTemp().catch((error) => log(`[courseLectureRead] 临时目录清理失败：${String(error)}`));
  // 抽帧本机临时目录：只含 ffmpeg 产出的帧与音轨（临时媒体，无模型 JSON），按本探针前缀核对后整目录删除。
  if (framesTempRoot.startsWith(`${tempRoot}${sep}course-lecture-frames-`)) await rm(framesTempRoot, { recursive: true, force: true }).catch(() => {});
  await dispatcher.close().catch(() => {});
}
process.exitCode = exitCode;
