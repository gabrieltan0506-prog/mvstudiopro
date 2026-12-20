/**
 * 隔离探针（2026-12-20 站长令「图文手册加卓越档、小说可选 Opus 5.5，走官方 API」）：动工前先确认官方通道本身可用。
 * 只打一条极短文字题：用正式调用层同一个请求体构造函数（buildAnthropicRequestBody）与同一组请求头，
 * 直连官方 Messages API，型号 claude-opus-5-5。确认：工作机上有没有配官方密钥、密钥能不能用、回包自报型号是不是 Opus 5.5。
 * request / raw 在解析之前永久落 GCS、只增不覆盖：probe-evidence/claude-opus55-access/<runId>/。
 * 只在工作机运行，凭证不出 Fly。live.json 只写状态、型号名、耗时、用量与计数，不写正文、密钥与地址。终态 stage = diagnosed | failed。
 */
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { randomUUID } from "node:crypto";
import { assertWorkerProbeLease } from "../server/services/workerProbeLease";
import { uploadBufferToGcsIfAbsent } from "../server/services/gcs";
import { buildAnthropicRequestBody } from "../server/_core/llm";

const MODEL = "claude-opus-5-5";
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
const prefix = `probe-evidence/claude-opus55-access/${runId}`;
const saveJson = async (name: string, value: unknown) => {
  const saved = await uploadBufferToGcsIfAbsent({ objectName: `${prefix}/${name}.json`, buffer: Buffer.from(JSON.stringify(value)), contentType: "application/json" });
  if (!saved.created) throw new Error("探针证据已存在，未覆盖原记录");
};
await live("running", { runId });

const apiKey = String(process.env.ANTHROPIC_API_KEY || "").trim();
const result: Record<string, unknown> = { model: MODEL, keyConfigured: Boolean(apiKey), envModelOverride: Boolean(String(process.env.ANTHROPIC_MODEL || "").trim()) };
if (apiKey) {
  const body = buildAnthropicRequestBody({ messages: [{ role: "user", content: "用一句话回答：一年有几个季节？" }], reasoningEffort: "low" } as never, MODEL);
  await saveJson("request", { model: MODEL, body });
  const started = Date.now();
  try {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01", "anthropic-beta": "server-side-fallback-2026-07-01" },
      signal: AbortSignal.timeout(120_000),
      body: JSON.stringify(body),
    });
    const text = await response.text();
    // 原始回包先落档，再解析。
    await saveJson("raw", { model: MODEL, status: response.status, text });
    let payload: any;
    try { payload = JSON.parse(text); } catch { payload = undefined; }
    const blocks = Array.isArray(payload?.content) ? payload.content : [];
    const answerChars = blocks.filter((b: any) => b?.type === "text" && typeof b.text === "string").reduce((n: number, b: any) => n + b.text.length, 0);
    const reported = typeof payload?.model === "string" ? payload.model.slice(0, 80) : null;
    Object.assign(result, {
      status: response.status, ms: Date.now() - started,
      reportedModel: reported, reportedMatches: reported ? reported.toLowerCase().includes("opus-5-5") : false,
      stopReason: payload?.stop_reason ?? null, answerChars,
      blockTypes: blocks.map((b: any) => String(b?.type)).slice(0, 8),
      usage: { input: payload?.usage?.input_tokens ?? null, output: payload?.usage?.output_tokens ?? null },
      // 失败时只记上游的错误类型名，不记错误正文。
      ...(payload?.error ? { errorType: typeof payload.error.type === "string" ? payload.error.type.slice(0, 60) : null } : {}),
    });
  } catch (error) {
    Object.assign(result, { ms: Date.now() - started, error: clean(error) });
  }
  await saveJson("parsed", result).catch(() => undefined);
}
const summary = { runId, evidencePrefix: prefix, pass: result.status === 200 && Number(result.answerChars) > 0 && result.reportedMatches === true, result };
let summarySaved = true;
try { await saveJson("summary", { at: new Date().toISOString(), ...summary }); } catch { summarySaved = false; }
await writeFile(join(dir, "opus55-access.json"), JSON.stringify({ ...summary, summarySaved }, null, 2));
await live("diagnosed", { ...summary, summarySaved });
console.log(JSON.stringify({ ...summary, summarySaved }));
process.exit(0);
