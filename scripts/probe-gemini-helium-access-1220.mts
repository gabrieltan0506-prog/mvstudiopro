/**
 * 隔离探针（2026-12-20 站长令「先看 Vertex 有没有 Helium 的使用权限」「测 EvoLink 会不会又跳模型」）：
 * 只打极短文字题，不读媒体、不带联网检索，确认两件事：
 *   1) vertexAccess   本项目 Vertex（与正式读片同一端点、同一凭证）能不能调 gemini-helium；
 *   2) evolinkRoute   EvoLink 原生端点收到 gemini-helium 后，回包自报型号是不是 Helium（12-17 实测 Neon 在该跳回 200 但自报别的型号）。
 * 每条线路各打两发：思考 LOW（两代都收）与 MINIMAL（只有 Helium 收，4 代其余型号回 400）——MINIMAL 能过是「确实落在 Helium」的第二个旁证。
 * gemini-4-hydrogen 同题各打一发 LOW 作对照（同一凭证、同一端点下 Hydrogen 的回包长什么样）。
 *
 * 全部走正式读片的发送函数（postVertexNativeDeepRead / postEvolinkNativeDeepRead）。每发 request / raw 在解析之前永久落 GCS、只增不覆盖：
 * probe-evidence/gemini-helium-access/<runId>/。只在工作机运行，凭证不出 Fly。
 * live.json 只写状态、通道、型号名、耗时、用量与计数，不写正文、密钥与地址。终态 stage = diagnosed | failed。
 */
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { randomUUID } from "node:crypto";
import { assertWorkerProbeLease } from "../server/services/workerProbeLease";
import { uploadBufferToGcsIfAbsent } from "../server/services/gcs";

const HELIUM_MODEL = "gemini-helium";
const HYDROGEN_MODEL = "gemini-4-hydrogen";
type Route = "vertex" | "evolink";
type Level = "LOW" | "MINIMAL";

if (process.env.FLY_PROCESS_GROUP !== "rig") throw Error("只能在工作机执行");
const configPath = process.argv[2];
if (!configPath) throw Error("缺少配置文件路径");
const dir = dirname(configPath);
const clean = (error: unknown) =>
  (error instanceof Error ? error.message : String(error))
    .replace(/(https?|gs):\/\/\S+/g, "[地址]")
    .replace(/(key|token|signature|sig)=[^&\s]+/gi, "$1=[…]")
    .slice(0, 240);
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
await readFile(configPath, "utf8");
const runId = `${new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 14)}-${randomUUID().slice(0, 8)}`;
const prefix = `probe-evidence/gemini-helium-access/${runId}`;
const hops: Array<Record<string, unknown>> = [];
await live("running", { runId, hops });

const saveJson = async (name: string, value: unknown) => {
  const saved = await uploadBufferToGcsIfAbsent({ objectName: `${prefix}/${name}.json`, buffer: Buffer.from(JSON.stringify(value)), contentType: "application/json" });
  if (!saved.created) throw new Error("探针证据已存在，未覆盖原记录");
};

const runner = await import("../server/services/manhuaNativeDeepReadRunner");
const ping = async (route: Route, model: string, level: Level) => {
  const name = `${route}-${model}-${level.toLowerCase()}`;
  const body = {
    contents: [{ role: "user", parts: [{ text: "用一句话回答：一年有几个季节？" }] }],
    generationConfig: { maxOutputTokens: 4096, thinkingConfig: { thinkingLevel: level } },
  };
  const started = Date.now();
  await saveJson(`${name}-request`, { route, model, level, body });
  try {
    const signal = AbortSignal.timeout(90_000);
    const response = route === "vertex"
      ? await runner.postVertexNativeDeepRead(body, signal, undefined, model as never)
      : await runner.postEvolinkNativeDeepRead(body, signal, undefined, model as never);
    // 原始回包先落档，再解析。
    await saveJson(`${name}-raw`, { route, model, level, status: response.status, text: response.text });
    let payload: any;
    try { payload = JSON.parse(response.text); } catch { payload = undefined; }
    const parts = payload?.candidates?.[0]?.content?.parts;
    const answerChars = Array.isArray(parts)
      ? parts.filter((part: any) => !part?.thought && typeof part?.text === "string").reduce((n: number, part: any) => n + String(part.text).length, 0)
      : 0;
    const usage = payload?.usageMetadata ?? {};
    const upstreamError = payload?.error;
    const modelVersion = typeof payload?.modelVersion === "string" ? payload.modelVersion.slice(0, 80) : null;
    const hop = {
      route, model, level, status: response.status, ms: Date.now() - started,
      finish: payload?.candidates?.[0]?.finishReason ?? null,
      modelVersion,
      // 自报型号是否与请求型号同名（Helium 看是否含 helium，Hydrogen 看是否含 hydrogen）。
      modelVersionMatches: modelVersion ? modelVersion.toLowerCase().includes(model === HELIUM_MODEL ? "helium" : "hydrogen") : false,
      usage: { prompt: usage.promptTokenCount ?? null, output: usage.candidatesTokenCount ?? null, thoughts: usage.thoughtsTokenCount ?? null, total: usage.totalTokenCount ?? null },
      answerChars,
      // 失败时只记上游的错误码与状态名，不记错误正文（可能带项目标识）。
      ...(upstreamError ? { errorCode: upstreamError.code ?? null, errorStatus: typeof upstreamError.status === "string" ? upstreamError.status.slice(0, 40) : null } : {}),
    };
    hops.push(hop);
    await saveJson(`${name}-parsed`, hop);
  } catch (error) {
    hops.push({ route, model, level, ms: Date.now() - started, error: clean(error) });
    await saveJson(`${name}-error`, { route, model, level, reasonZh: clean(error) }).catch(() => undefined);
  }
  await live("running", { runId, hops });
};

for (const route of ["vertex", "evolink"] as const) {
  await ping(route, HELIUM_MODEL, "LOW");
  await ping(route, HELIUM_MODEL, "MINIMAL");
  await ping(route, HYDROGEN_MODEL, "LOW");
}

const ok = (route: Route, model: string, level: Level) =>
  hops.find(hop => hop.route === route && hop.model === model && hop.level === level && hop.status === 200 && Number(hop.answerChars) > 0);
const vertexLow = ok("vertex", HELIUM_MODEL, "LOW");
const vertexMinimal = ok("vertex", HELIUM_MODEL, "MINIMAL");
const evolinkLow = ok("evolink", HELIUM_MODEL, "LOW");
const evolinkMinimal = ok("evolink", HELIUM_MODEL, "MINIMAL");
const summary = {
  runId, evidencePrefix: prefix,
  // Vertex：能调通且自报型号是 Helium。
  vertexAccess: { pass: Boolean(vertexLow?.modelVersionMatches), minimalAccepted: Boolean(vertexMinimal) },
  // EvoLink：能调通、自报型号是 Helium；MINIMAL 也被接受作旁证。
  evolinkRoute: { pass: Boolean(evolinkLow?.modelVersionMatches), reachable: Boolean(evolinkLow), selfReported: evolinkLow?.modelVersion ?? null, minimalAccepted: Boolean(evolinkMinimal) },
  hops,
};
let summarySaved = true;
try { await saveJson("summary", { at: new Date().toISOString(), ...summary }); } catch { summarySaved = false; }
await writeFile(join(dir, "helium-access.json"), JSON.stringify({ ...summary, summarySaved }, null, 2));
await live("diagnosed", { ...summary, summarySaved });
console.log(JSON.stringify({ ...summary, summarySaved }));
process.exit(0);
