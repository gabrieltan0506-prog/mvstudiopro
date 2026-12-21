/**
 * 隔离探针（2026-12-21，app 机）：blog 比较用——拿旧 Marble 世界的同一张原图，以管理员身份建一单 Atlas 正式档（atlas-refined）。
 * 站长已同意此单（约 $5.5–6.5），同时当 Atlas 试打；开关仍为 marble，管理员可显式指定 atlas 档。
 * 走正式代码 submitManhuaWorldForUser（与网站入口同一路径）；建单后由 app 进程的世界 worker 接续推进。
 * 本探针在建单后最多守 40 分钟，期间每 30 秒把任务状态（阶段、步骤、错误，不含地址）写进 live.json；终态即退出。
 * config：{ "sourceTaskId": "mw_...", "mode": "submit" | "watch", "taskId"?: "mw_..." }
 *   submit：建单并守候；watch：只读已建任务的状态并守候（不建新单、不花钱）。
 * 终态 stage = succeeded | failed | timeout | refused。
 */
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { assertWorkerProbeLease } from "../server/services/workerProbeLease";
import { submitManhuaWorldForUser } from "../server/services/manhuaWorldSubmit";

if (!["rig", "app"].includes(String(process.env.FLY_PROCESS_GROUP))) throw Error("只能在 Fly 机器执行");
const configPath = process.argv[2];
if (!configPath) throw Error("缺少配置文件路径");
const dir = dirname(configPath);
const live = (stage: string, summary: Record<string, unknown> = {}) =>
  writeFile(join(dir, "live.json"), JSON.stringify({ at: new Date().toISOString(), stage, summary }));
const clean = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/(https?|gs):\/\/\S+/g, "[地址]").slice(0, 240);

await assertWorkerProbeLease();
const config = JSON.parse(await readFile(configPath, "utf8")) as { sourceTaskId?: string; mode?: string; taskId?: string };
const taskDir = process.env.MANHUA_WORLD_TASK_DIR || "/data/growth/manhua-world";
const readRec = async (id: string) => JSON.parse(await readFile(join(taskDir, `${id}.json`), "utf8")) as Record<string, any>;
const summary: Record<string, unknown> = { mode: config.mode, sourceTaskId: config.sourceTaskId };

try {
  let taskId = config.taskId || "";
  if (config.mode === "submit") {
    if (!/^mw_[a-f0-9]{24}$/.test(String(config.sourceTaskId))) throw Error("sourceTaskId 无效");
    const src = await readRec(String(config.sourceTaskId));
    if (!String(src.model || "").startsWith("marble") || src.status !== "succeeded") throw Error("来源不是成功的 Marble 世界");
    if (src.prompt?.type !== "image") throw Error("来源不是图生世界");
    const view = await submitManhuaWorldForUser({ id: Number(src.userId), role: "admin" }, {
      sceneRef: String(src.sceneRef),
      sourceVersion: `${src.sourceVersion}-atlas-compare-1221`,
      sourceImageUrl: String(src.sourceImageUrl),
      ...(src.sourceImageGcsUri ? { sourceImageGcsUri: String(src.sourceImageGcsUri) } : {}),
      displayName: `${String(src.displayName || "场景")} · Atlas 对比`,
      model: "atlas-refined",
      prompt: src.prompt,
    });
    taskId = view.taskId;
    summary.taskId = taskId;
    summary.submittedModel = (view as Record<string, unknown>).model;
    if (!String((view as Record<string, unknown>).model || "").startsWith("atlas")) {
      await live("refused", { ...summary, reason: "未按 Atlas 档建单（可能未配置钥匙），未继续" });
      process.exit(0);
    }
  }
  if (!/^mw_[a-f0-9]{24}$/.test(taskId)) throw Error("taskId 无效");
  summary.taskId = taskId;
  const started = Date.now();
  while (Date.now() - started < 40 * 60_000) {
    const r = await readRec(taskId);
    const snap = {
      status: r.status, stage: r.stage, model: r.model, provider: r.provider,
      atlasSteps: Object.fromEntries(Object.entries(r.atlas || {}).map(([k, v]: [string, any]) => [k, v && typeof v === "object" ? { done: Boolean(v.done ?? v.parsed ?? v.completedAt), operation: Boolean(v.operationId) } : Boolean(v)])),
      errorZh: r.errorZh ? clean(r.errorZh) : undefined,
      metricScaleFactor: r.assets?.metricScaleFactor ?? r.metricScaleFactor,
      groundPlaneOffset: r.assets?.groundPlaneOffset ?? r.groundPlaneOffset,
      archived: Boolean(r.assets?.spz500kGcsUri || r.assets?.spzGcsUris || r.archivedAt),
      elapsedMin: Math.round((Date.now() - Date.parse(r.createdAt)) / 60000),
    };
    summary.task = snap;
    if (r.status === "succeeded" || r.status === "failed") {
      await writeFile(join(dir, "record.json"), JSON.stringify(r, null, 2));
      await live(r.status, summary);
      process.exit(0);
    }
    await live("running", summary);
    await new Promise(res => setTimeout(res, 30_000));
  }
  await live("timeout", summary);
} catch (e) {
  summary.error = clean(e);
  await live("failed", summary);
  process.exit(1);
}
