/**
 * 隔离探针（合并前，2026-12-20）：图文手册卓越档与小说三档换线后，用本分支源码在工作机上对真实上游各打一发极短题，确认：
 *   1) novelOpus      小说调用层选卓越：实际由 Opus 5.5 完成（tier=opus、回包自报型号含 opus-5-5）。
 *   2) novelGlm54     选优秀：GLM 5.4 完成（tier=glm54）。
 *   3) novelHydrogen  选完美：Hydrogen 完成（tier=hydrogen）。
 *   4) novelFallback  选卓越，第一跳的结果按「写坏」拒收一次：应落到 GLM 5.4（tier=glm54），不是整次失败。
 *   5) novelJson      选卓越、要 JSON：Opus 只靠提示词约束也能回出可解析的 JSON 对象。
 *   6) handbookOpus   图文手册统稿 / 派生共用的 Opus 一跳（callKnowledgeOpusHop）。
 * 全部走产品同一份调用代码；每跳 request / raw / parsed 由调用层在解析之前永久落 GCS（各自的正式证据前缀）。
 * 只在工作机运行，凭证不出 Fly。live.json 只写状态、线路、型号名、耗时与计数，不写正文、密钥与地址。终态 stage = diagnosed | failed。
 */
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { randomUUID } from "node:crypto";
import { assertWorkerProbeLease } from "../server/services/workerProbeLease";
import { uploadBufferToGcsIfAbsent } from "../server/services/gcs";
import { callNovelStage } from "../server/services/manhuaNovelAdaptationRun";
import { callKnowledgeOpusHop } from "../server/services/knowledgeClaudeOpusHop";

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
const prefix = `probe-evidence/opus55-tiers/${runId}`;
const results: Record<string, Record<string, unknown>> = {};
await live("running", { runId, results });

const runCase = async (name: string, fn: () => Promise<Record<string, unknown> & { pass: boolean }>) => {
  const started = Date.now();
  try { results[name] = { ...(await fn()), ms: Date.now() - started }; }
  catch (error) { results[name] = { pass: false, ms: Date.now() - started, reason: clean(error) }; }
  await live("running", { runId, results });
};
const saver = (name: string) => async (file: string, value: unknown) => {
  const saved = await uploadBufferToGcsIfAbsent({ objectName: `${prefix}/${name}/${file.replace(/[^a-zA-Z0-9._-]+/g, "_")}${file.endsWith(".json") ? "" : ".json"}`, buffer: Buffer.from(JSON.stringify(value)), contentType: "application/json" });
  if (!saved.created) throw new Error("探针证据已存在，未覆盖原记录");
  return saved;
};
const PROMPT = "用两三句话写一个雨夜里有人敲门的小说开场，直接给正文。";
const novel = async (name: string, preference: "opus" | "glm54" | "hydrogen", expectTier: string, options: { json?: boolean; rejectFirst?: boolean } = {}) =>
  runCase(name, async () => {
    const hops: Array<Record<string, unknown>> = [];
    let rejected = false;
    const out = await callNovelStage(
      options.json ? "输出一个 JSON 对象，只含两个字段：title（四个字以内的中文标题）、opening（一句中文开场）。" : PROMPT,
      Boolean(options.json),
      `probe-${runId}-${name}`,
      {
        modelPreference: preference,
        saveEvidence: saver(name),
        onRouteEvent: async event => { if (event.phase !== "input") hops.push({ phase: event.phase, tier: (event.route as { tier?: string }).tier ?? null, gateway: event.route.gateway, model: event.route.model, ...("status" in event && event.status !== undefined ? { status: event.status } : {}), ...(event.phase === "failure" ? { willFallback: event.willFallback } : {}) }); },
        ...(options.rejectFirst ? { validate: () => { if (!rejected) { rejected = true; throw new Error("探针按写坏拒收首跳"); } } } : {}),
      },
    );
    let jsonOk: boolean | undefined;
    if (options.json) { try { const v = JSON.parse(out.text.trim().replace(/^```(?:json)?\s*|\s*```$/g, "")); jsonOk = Boolean(v && typeof v === "object" && typeof v.title === "string"); } catch { jsonOk = false; } }
    return {
      pass: out.tier === expectTier && out.text.trim().length > 0 && (jsonOk ?? true),
      tier: out.tier ?? null, model: String(out.model).slice(0, 80), gateway: out.route?.gateway ?? null, chars: out.text.length,
      ...(jsonOk === undefined ? {} : { jsonOk }), ...(options.rejectFirst ? { rejectedFirst: rejected } : {}), hops,
    };
  });

await novel("novelOpus", "opus", "opus");
await novel("novelGlm54", "glm54", "glm54");
await novel("novelHydrogen", "hydrogen", "hydrogen");
await novel("novelFallback", "opus", "glm54", { rejectFirst: true });
await novel("novelJson", "opus", "opus", { json: true });
await runCase("handbookOpus", async () => {
  const out = await callKnowledgeOpusHop({
    area: "probe-1220",
    system: "你是知识卡整理助手。把用户给的要点整理成一条不超过四十字的中文结论。",
    user: "要点：多喝水有助于代谢；每天饮水量因人而异；口渴才喝已经偏晚。",
    maxTokens: 4000,
    effort: "low",
  });
  return { pass: out.text.trim().length > 0 && String(out.model).includes("opus-5-5"), model: String(out.model).slice(0, 80), stopReason: out.stopReason, chars: out.text.length, usage: out.usage };
});

const failed = Object.keys(results).filter(name => results[name]?.pass !== true);
const summary = { runId, evidencePrefix: prefix, pass: failed.length === 0, failed, results };
let summarySaved = true;
try { await uploadBufferToGcsIfAbsent({ objectName: `${prefix}/summary.json`, buffer: Buffer.from(JSON.stringify({ at: new Date().toISOString(), ...summary })), contentType: "application/json" }); } catch { summarySaved = false; }
await writeFile(join(dir, "opus55-tiers.json"), JSON.stringify({ ...summary, summarySaved }, null, 2));
await live("diagnosed", { ...summary, summarySaved });
console.log(JSON.stringify({ ...summary, summarySaved }));
process.exit(0);
