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
 * 用法（launch.mjs 调用）：node lease.mjs node entry.mjs <config.json> <prepare|run>
 *   prepare：只列举、核对来源版本与已有结果，写 plan.json 与进度，不调用模型；live.json stage=prepared。
 *   run：按 config.mode 执行 trial 或 run；结束 stage=diagnosed（有失败段时 summary.failed>0），异常 stage=failed。
 *
 * config（request.json 的 .config）：
 *   试读一段并做 fps A/B：{ "course": "bazi44", "mode": "trial", "segment": "bazi44-L01-s000", "fps": 3, "compareFps": 2 }
 *   整读课次范围：        { "course": "bazi44", "mode": "run", "lessons": "L01-L44", "fps": 3, "concurrency": 5 }
 *   换模型重读难段：      { "course": "bazi44", "mode": "run", "segments": ["bazi44-L07-s003"], "model": "gemini-…" }
 *                         或 "modelDomain": "manhuaDeepReadEscalation"（借用已配置领域的模型）
 *   可选：runId、routes（缺省 ["vertex","evolink"]）、thinkingLevel（缺省 HIGH）、temperature、maxSegmentSec（缺省 330）、backoffMs、heartbeatMs。
 *   模型缺省：env COURSE_LECTURE_READ_MODEL → GEMINI_DEFAULT_MODEL → gemini-3.8-flash。
 */
import { appendFileSync, mkdirSync } from "node:fs";
import { copyFile, mkdtemp, readdir, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { readFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { Agent, fetch as undiciFetch } from "undici";
import { assertWorkerProbeLease } from "../../server/services/workerProbeLease";
import {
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
  runCourseLectureRead,
  type CourseLectureCallDeps,
  type CourseLectureFetch,
  type CourseLectureRunnerDeps,
  type CourseLectureStreamSpool,
} from "../../server/services/courseLectureReadRunner";
import { courseLectureReadConfigSchema } from "../../shared/courseLectureRead";

if (process.env.FLY_PROCESS_GROUP !== "rig") throw Error("只能在工作机执行");
await assertWorkerProbeLease();

const [configPath, launchMode = "run"] = process.argv.slice(2);
if (!configPath) throw Error("缺少配置文件路径");
if (launchMode !== "prepare" && launchMode !== "run") throw Error("启动模式只允许 prepare 或 run");
const probeDir = dirname(resolve(configPath));
const config = courseLectureReadConfigSchema.parse(JSON.parse(await readFile(configPath, "utf8")));
const runId = config.runId ?? `${config.mode}-${new Date().toISOString().slice(0, 10)}-${randomUUID().slice(0, 8)}`;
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
  log,
};

let exitCode = 0;
try {
  const outcome = await runCourseLectureRead(config, { runId, deps, signal: controller.signal, prepareOnly: launchMode === "prepare" });
  const summary = { runId, model: outcome.model, progressObject: `gs://${bucket}/${outcome.progressObject}`, ...outcome.totals, failedSegments: outcome.failures.map((f) => `${f.stem}@fps${f.fps}`) };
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
  await dispatcher.close().catch(() => {});
}
process.exitCode = exitCode;
