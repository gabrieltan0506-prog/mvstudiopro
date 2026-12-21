/**
 * 隔离探针（2026-12-21）：只核对 World Labs 两把钥匙能不能用，不建任何任务、不产生费用。
 *   - 读工作机 env：WORLDLABS_ATLAS_API_KEY / WORLDLABS_API_KEY 是否存在（只报有无与长度，不报值），MANHUA_WORLD_PROVIDER 的值。
 *   - Atlas：GET /api/v2/operations/<不存在的 id>。404 = 钥匙有效；401/403 = 钥匙无效。
 *   - Marble：GET /marble/v1/worlds/<不存在的 id>。同上判读。
 * 每次上游调用把 request（不含请求头）、raw、parsed 三份永久落 GCS：probe-evidence/worldlabs-keys/<runId>/<name>-{request,raw,parsed}.json。
 * live.json 只写状态码与判读，不写钥匙、地址。终态 stage = diagnosed | failed。
 */
import { writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { randomUUID } from "node:crypto";
import { assertWorkerProbeLease } from "../server/services/workerProbeLease";
import { uploadBufferToGcsIfAbsent } from "../server/services/gcs";

if (process.env.FLY_PROCESS_GROUP !== "rig") throw Error("只能在工作机执行");
const configPath = process.argv[2];
if (!configPath) throw Error("缺少配置文件路径");
const dir = dirname(configPath);
const live = (stage: string, summary: Record<string, unknown> = {}) =>
  writeFile(join(dir, "live.json"), JSON.stringify({ at: new Date().toISOString(), stage, summary }));
const clean = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/(https?|gs):\/\/\S+/g, "[地址]").slice(0, 200);
process.on("unhandledRejection", e => { void live("failed", { reason: clean(e) }).then(() => process.exit(1)); });

await assertWorkerProbeLease();
const runId = `${new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 14)}-${randomUUID().slice(0, 8)}`;
const prefix = `probe-evidence/worldlabs-keys/${runId}`;
const save = (name: string, value: unknown) =>
  uploadBufferToGcsIfAbsent({ objectName: `${prefix}/${name}.json`, buffer: Buffer.from(JSON.stringify(value)), contentType: "application/json" }).then(() => true, () => false);

const envInfo = (name: string) => {
  const v = String(process.env[name] || "").trim();
  return { present: v.length > 0, length: v.length };
};
const summary: Record<string, unknown> = {
  runId,
  env: {
    WORLDLABS_ATLAS_API_KEY: envInfo("WORLDLABS_ATLAS_API_KEY"),
    WORLDLABS_API_KEY: envInfo("WORLDLABS_API_KEY"),
    MANHUA_WORLD_PROVIDER: String(process.env.MANHUA_WORLD_PROVIDER ?? "(未设)"),
    WORLDLABS_ATLAS_API_BASE_set: Boolean(process.env.WORLDLABS_ATLAS_API_BASE),
  },
};
await live("running", summary);

const check = async (name: string, base: string, path: string, keyEnv: string) => {
  const key = String(process.env[keyEnv] || "").trim();
  if (!key) return { verdict: "未配置钥匙" };
  const request = { method: "GET", base, path };
  const reqSaved = await save(`${name}-request`, request);
  const started = Date.now();
  try {
    const res = await fetch(`${base}${path}`, { headers: { "WLT-Api-Key": key }, signal: AbortSignal.timeout(30_000) });
    const body = await res.text();
    const rawSaved = await save(`${name}-raw`, { status: res.status, contentType: res.headers.get("content-type"), body });
    const verdict =
      res.status === 404 ? "钥匙有效（查不存在的单回 404，未产生费用）" :
      res.status === 401 || res.status === 403 ? "钥匙无效或无权限" :
      res.status === 400 ? "钥匙已通过鉴权（请求格式被拒，未产生费用）" :
      res.status >= 500 ? "上游服务异常" : `其他状态 ${res.status}`;
    const parsed = { status: res.status, elapsedMs: Date.now() - started, verdict, bodyChars: body.length, errorText: body.slice(0, 160) };
    const parsedSaved = await save(`${name}-parsed`, parsed);
    return { ...parsed, evidence: [reqSaved, rawSaved, parsedSaved].filter(Boolean).length };
  } catch (e) {
    const parsed = { status: 0, elapsedMs: Date.now() - started, verdict: "网络错误", error: clean(e) };
    await save(`${name}-raw`, { error: clean(e) });
    await save(`${name}-parsed`, parsed);
    return parsed;
  }
};

const atlasBase = String(process.env.WORLDLABS_ATLAS_API_BASE || "https://api.atlas.worldlabs.ai").replace(/\/+$/, "");
const marbleBase = String(process.env.WORLDLABS_API_BASE || "https://api.worldlabs.ai").replace(/\/+$/, "");
summary.atlas = await check("atlas", atlasBase, "/api/v2/operations/probe-nonexistent-1221", "WORLDLABS_ATLAS_API_KEY");
summary.marble = await check("marble", marbleBase, "/marble/v1/worlds/probe-nonexistent-1221", "WORLDLABS_API_KEY");
await live("diagnosed", summary);
console.log("diagnosed");
