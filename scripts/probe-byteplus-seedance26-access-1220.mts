/**
 * 隔离探针（2026-12-20 站长令「先查 BytePlus 的 Seedance 2.6 有没有开通权限」）：不出片、不建任务、不花钱。
 * 做法：对建单端点发一个**故意缺内容**的请求体（content 为空数组），只看上游按什么理由拒绝：
 *   - 已开通的型号：参数校验报错（与对照 Seedance 2.5 同一类错误码）；
 *   - 未开通 / 不存在的型号：型号或权限类报错（与对照的虚构型号同一类错误码）。
 * 四个型号各发一次：2.6、2.6 Flash、对照 2.5（已在用）、对照虚构型号。任何一发若意外返回任务 ID，记 unexpectedTask=true 并立即停止后续请求。
 * request / raw 在解析之前永久落 GCS：probe-evidence/byteplus-seedance26-access/<runId>/。只在工作机运行，凭证不出 Fly。
 * live.json 只写状态码、错误码与耗时，不写正文、密钥与地址。终态 stage = diagnosed | failed。
 */
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { randomUUID } from "node:crypto";
import { assertWorkerProbeLease } from "../server/services/workerProbeLease";
import { uploadBufferToGcsIfAbsent } from "../server/services/gcs";

const MODELS = [
  { key: "seedance26", model: "dreamina-seedance-2-6-261215" },
  { key: "seedance26Flash", model: "dreamina-seedance-2-6-flash-261215" },
  { key: "control25", model: "dreamina-seedance-2-5-260628" },
  { key: "controlBogus", model: "dreamina-seedance-9-9-991231" },
] as const;
if (process.env.FLY_PROCESS_GROUP !== "rig") throw Error("只能在工作机执行");
const configPath = process.argv[2];
if (!configPath) throw Error("缺少配置文件路径");
const dir = dirname(configPath);
const clean = (error: unknown) => (error instanceof Error ? error.message : String(error)).replace(/(https?|gs):\/\/\S+/g, "[地址]").slice(0, 200);
const live = (stage: string, summary: Record<string, unknown> = {}) =>
  writeFile(join(dir, "live.json"), JSON.stringify({ at: new Date().toISOString(), stage, summary }));
const failAndExit = async (error: unknown) => { await live("failed", { reason: clean(error) }).catch(() => undefined); process.exit(1); };
process.on("uncaughtException", error => { void failAndExit(error); });
process.on("unhandledRejection", error => { void failAndExit(error); });

await assertWorkerProbeLease();
await readFile(configPath, "utf8");
const runId = `${new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 14)}-${randomUUID().slice(0, 8)}`;
const prefix = `probe-evidence/byteplus-seedance26-access/${runId}`;
const saveJson = async (name: string, value: unknown) => {
  const saved = await uploadBufferToGcsIfAbsent({ objectName: `${prefix}/${name}.json`, buffer: Buffer.from(JSON.stringify(value)), contentType: "application/json" });
  if (!saved.created) throw new Error("探针证据已存在，未覆盖原记录");
};
const apiKey = String(process.env.BYTEPLUS_ARK_API_KEY || process.env.ARK_API_KEY || "").trim();
const base = String(process.env.BYTEPLUS_ARK_API_BASE || "https://ark.ap-southeast.bytepluses.com/api/v3").replace(/\/+$/, "");
const results: Record<string, Record<string, unknown>> = {};
await live("running", { runId, keyConfigured: Boolean(apiKey) });
let stop = false;
if (apiKey) for (const { key, model } of MODELS) {
  if (stop) break;
  const body = { model, content: [] as unknown[] };
  await saveJson(`${key}-request`, body);
  const started = Date.now();
  try {
    const response = await fetch(`${base}/contents/generations/tasks`, {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(60_000), body: JSON.stringify(body),
    });
    const text = await response.text();
    await saveJson(`${key}-raw`, { status: response.status, text });
    let payload: any; try { payload = JSON.parse(text); } catch { payload = undefined; }
    const unexpectedTask = response.ok && typeof payload?.id === "string";
    if (unexpectedTask) stop = true;
    results[key] = {
      model, status: response.status, ms: Date.now() - started, unexpectedTask,
      errorCode: typeof payload?.error?.code === "string" ? payload.error.code.slice(0, 80) : null,
      errorType: typeof payload?.error?.type === "string" ? payload.error.type.slice(0, 60) : null,
      // 错误说明只取前 120 字，并抹掉账号、端点等标识。
      errorHint: typeof payload?.error?.message === "string" ? payload.error.message.replace(/\b(\d{6,}|ep-[\w-]+|[0-9a-f]{16,})\b/gi, "[…]").slice(0, 120) : null,
    };
  } catch (error) { results[key] = { model, ms: Date.now() - started, error: clean(error) }; }
  await live("running", { runId, results });
}
const same = (a?: Record<string, unknown>, b?: Record<string, unknown>) => Boolean(a && b && a.status === b.status && a.errorCode === b.errorCode);
const verdict = (key: string) => same(results[key], results.control25) && !same(results.control25, results.controlBogus) ? "open" : same(results[key], results.controlBogus) && !same(results.control25, results.controlBogus) ? "not_open" : "inconclusive";
const summary = { runId, evidencePrefix: prefix, keyConfigured: Boolean(apiKey), seedance26: verdict("seedance26"), seedance26Flash: verdict("seedance26Flash"), results };
await saveJson("summary", { at: new Date().toISOString(), ...summary }).catch(() => undefined);
await live("diagnosed", summary);
console.log(JSON.stringify(summary));
process.exit(0);
