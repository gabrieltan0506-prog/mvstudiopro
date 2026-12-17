/**
 * 隔离探针：旧 Gemini 文本型号换成 Hydrogen、Pro 级位置换成 Neon 之后，用本分支源码在工作机上对真实上游各打一发，确认：
 *   1) resolver          工作机真实 env 下各领域解析出的模型：本次改到的领域不应再落到 4 代以前；Pro 级三处应为 gemini-4-neon。
 *                        env 里仍写着旧型号的变量名单列出来（只列变量名，不列值以外的任何内容）。
 *   2) neonGuide         首页智能向导同款调用（callGemini3_1_Pro，调用方上限 2048）：Neon 走 Vertex，不能空回。
 *   3) neonScript        画布脚本同款请求形态（callGemini3_1_Pro 缺省：上限 65536 + 思考 HIGH、不送采样参数）。
 *   4) neonAgent         企业 Agent 正式函数 callGeminiForAgent（Gemini API key 通道）：确认该通道认得 Neon。
 *   5) llmFlash          invokeLLM 的 flash 档（4 代分支：不送采样参数、输出上限抬到 4096）。
 *   6) copywriting       Flash 文案正式函数 callGemini35FlashCopywriting（带联网搜索）。
 *   7) imageTranslation  生图英文化正式函数 callGemini35FlashImageTranslation（JSON 输出）。
 *   8) mascotCare        吉祥物关怀正式函数 generateMascotCareMessage（JSON 输出，上限 4096）。
 *   9) coverStrategist   封面企划正式函数 runAgenticCoverStrategist（Vertex SDK，JSON 输出）。
 *  10) dashboardNews     首页即时新闻正式函数 executeDashboardNews（Vertex + 联网搜索）。
 *
 * 全部走产品同一份调用代码。探针在进程内包一层 fetch：凡是发往 Gemini / Vertex 的 generateContent 请求，
 * 在调用方解析之前把 request（请求体，不含任何请求头）、raw（回包原文）、parsed（解析后的摘要）三份分别永久落 GCS、只增不覆盖：
 *   probe-evidence/gemini-old-models/<runId>/<用例>/call-<序号>-{request,raw,parsed}.json
 * 只在工作机运行，凭证不出 Fly。live.json 只写状态、通道、模型名、耗时、用量与计数，不写正文、密钥与地址。
 * 本探针不上传任何媒体，没有需要清理的对象。终态 stage = diagnosed | failed。
 *
 * request.json 的 config（可省略）：{ "cases": ["resolver","neonGuide", ...] }
 */
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { randomUUID } from "node:crypto";
import { assertWorkerProbeLease } from "../server/services/workerProbeLease";
import { GEMINI_MODEL_DOMAIN_ENVS, isGemini4Model, resolveGeminiModel, type GeminiModelDomain } from "../shared/geminiModelConfig";
import { uploadBufferToGcsIfAbsent } from "../server/services/gcs";

const ALL_CASES = [
  "resolver", "neonGuide", "neonScript", "neonAgent", "llmFlash",
  "copywriting", "imageTranslation", "mascotCare", "coverStrategist", "dashboardNews",
] as const;
type CaseName = (typeof ALL_CASES)[number];
const HYDROGEN = "gemini-4-hydrogen";
const NEON = "gemini-4-neon";
/** 本次改为 Neon 的三个领域（站长 2026-12-17 裁定：Pro 级位置用 Neon）。 */
const NEON_DOMAINS = ["geminiScript", "enterpriseAgent", "vertexProText"] as const;
/** 本次从旧型号改到全局缺省的领域（解析结果应为 4 代）。 */
const MOVED_DOMAINS = [
  "llmFlashTier", "flashCopywriting", "compositeFlashTranslation", "coverTranslation", "growthCampExtractor",
  "geminiScriptFallback", "testLabTranslate", "mascotCare", "dashboardTrafficVertex", "dashboardNewsVertex",
  "dashboardTrafficConsumer", "dashboardNewsConsumer", "platformCoverStrategist", "audioAnalysis",
] as const;
const CASE_TIMEOUT_MS = 240_000;

if (process.env.FLY_PROCESS_GROUP !== "rig") throw Error("只能在工作机执行");
const configPath = process.argv[2];
if (!configPath) throw Error("缺少配置文件路径");
const dir = dirname(configPath);
const clean = (error: unknown) =>
  (error instanceof Error ? error.message : String(error))
    .replace(/(https?|gs):\/\/\S+/g, "[地址]")
    .replace(/(key|token|signature|sig)=[^&\s]+/gi, "$1=[…]")
    .replace(/\s+/g, " ")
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
const config = JSON.parse(await readFile(configPath, "utf8")) as { cases?: string[] };
const cases = (config.cases?.length ? config.cases : [...ALL_CASES]).filter((c): c is CaseName => (ALL_CASES as readonly string[]).includes(c));
const runId = `${new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 14)}-${randomUUID().slice(0, 8)}`;
const prefix = `probe-evidence/gemini-old-models/${runId}`;
const results: Record<string, Record<string, unknown>> = {};
const progress = () => live("running", { runId, cases, results });
await progress();

// ───────────────────────── 进程内 fetch 观察层：只看 generateContent，不改请求 ─────────────────────────
type ObservedCall = {
  channel: "vertex" | "geminiApi";
  model: string;
  status: number;
  elapsedMs: number;
  modelVersion?: string;
  finishReason?: string;
  textChars: number;
  usage: { prompt?: number; output?: number; thoughts?: number; total?: number };
  sent: { sampling: string[]; maxOutputTokens?: number; thinkingLevel?: string; thinkingBudget: boolean; googleSearch: boolean; bodyReadable: boolean };
  evidenceSaved: number;
  evidenceFailed: number;
};
let currentCase = "";
const observed: Record<string, ObservedCall[]> = {};
const originalFetch = globalThis.fetch.bind(globalThis);
const urlOf = (input: unknown) => (typeof input === "string" ? input : input instanceof URL ? input.href : String((input as { url?: string })?.url ?? ""));
const saveEvidence = async (caseName: string, name: string, value: unknown) => {
  await uploadBufferToGcsIfAbsent({ objectName: `${prefix}/${caseName}/${name}.json`, buffer: Buffer.from(JSON.stringify(value)), contentType: "application/json" });
};
/** 回包可能是普通 JSON，也可能是 SSE（多行 data:）；逐块取出再合并统计。 */
const chunksOf = (rawText: string): unknown[] => {
  try { return [JSON.parse(rawText)]; } catch { /* 可能是 SSE */ }
  const chunks: unknown[] = [];
  for (const line of rawText.split(/\r?\n/)) {
    if (!line.startsWith("data:")) continue;
    try { chunks.push(JSON.parse(line.slice(5).trim())); } catch { /* 跳过非 JSON 行 */ }
  }
  return chunks;
};
globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
  const url = urlOf(input);
  // 主机可能是 aiplatform.googleapis.com，也可能带区域前缀（如 us-central1-aiplatform.googleapis.com）。
  const match = /^https:\/\/(?:[a-z0-9-]+[.-])?(aiplatform|generativelanguage)\.googleapis\.com\/.*\/models\/([^:/?]+):(?:stream)?[gG]enerateContent/.exec(url);
  if (!match || !currentCase) return originalFetch(input, init);
  const caseName = currentCase;
  const list = (observed[caseName] ??= []);
  const index = list.length + 1;
  const call: ObservedCall = {
    channel: match[1] === "aiplatform" ? "vertex" : "geminiApi", model: decodeURIComponent(match[2]), status: 0, elapsedMs: 0, textChars: 0, usage: {},
    sent: { sampling: [], thinkingBudget: false, googleSearch: false, bodyReadable: false }, evidenceSaved: 0, evidenceFailed: 0,
  };
  list.push(call);
  const track = (work: Promise<void>) => work.then(() => { call.evidenceSaved += 1; }, () => { call.evidenceFailed += 1; });
  // 请求体（不含请求头与地址）：先落证据，再发请求。
  let requestBody: unknown;
  if (typeof init?.body === "string") {
    try { requestBody = JSON.parse(init.body); call.sent.bodyReadable = true; } catch { requestBody = { unparsedLength: init.body.length }; }
  }
  const generationConfig = ((requestBody as { generationConfig?: Record<string, unknown> } | undefined)?.generationConfig ?? {}) as Record<string, unknown>;
  const thinkingConfig = (generationConfig.thinkingConfig ?? {}) as Record<string, unknown>;
  call.sent.sampling = ["temperature", "topP", "topK"].filter(key => generationConfig[key] !== undefined);
  call.sent.maxOutputTokens = generationConfig.maxOutputTokens as number | undefined;
  call.sent.thinkingLevel = thinkingConfig.thinkingLevel as string | undefined;
  call.sent.thinkingBudget = thinkingConfig.thinkingBudget !== undefined;
  call.sent.googleSearch = JSON.stringify((requestBody as { tools?: unknown } | undefined)?.tools ?? []).includes("googleSearch");
  await track(saveEvidence(caseName, `call-${index}-request`, { channel: call.channel, model: call.model, body: requestBody ?? null }));
  const started = Date.now();
  const response = await originalFetch(input, init);
  call.status = response.status;
  // 回包原文：在调用方解析之前落证据（克隆一份读，不影响调用方读原回包）。
  const rawText = await response.clone().text().catch(() => "");
  call.elapsedMs = Date.now() - started;
  await track(saveEvidence(caseName, `call-${index}-raw`, { status: response.status, contentType: response.headers.get("content-type"), body: rawText }));
  for (const chunk of chunksOf(rawText) as Array<Record<string, unknown>>) {
    const usage = (chunk?.usageMetadata ?? {}) as Record<string, number | undefined>;
    if (usage.promptTokenCount !== undefined) call.usage.prompt = usage.promptTokenCount;
    if (usage.candidatesTokenCount !== undefined) call.usage.output = usage.candidatesTokenCount;
    if (usage.thoughtsTokenCount !== undefined) call.usage.thoughts = usage.thoughtsTokenCount;
    if (usage.totalTokenCount !== undefined) call.usage.total = usage.totalTokenCount;
    if (typeof chunk?.modelVersion === "string") call.modelVersion = chunk.modelVersion;
    const candidate = (chunk?.candidates as Array<{ finishReason?: string; content?: { parts?: Array<{ text?: string; thought?: boolean }> } }> | undefined)?.[0];
    if (candidate?.finishReason) call.finishReason = candidate.finishReason;
    for (const part of candidate?.content?.parts ?? []) if (typeof part?.text === "string" && !part.thought) call.textChars += part.text.length;
  }
  await track(saveEvidence(caseName, `call-${index}-parsed`, { ...call }));
  return response;
}) as typeof fetch;

/** 观察到的调用是否符合 4 代口径：模型对、没送采样参数与思考预算、状态 200、证据三份齐全。Neon 用例另看回包自报型号。 */
const judgeCalls = (caseName: string, expectedModel: string) => {
  const list = observed[caseName] ?? [];
  const last = list[list.length - 1];
  const problems: string[] = [];
  if (!list.length) problems.push("没观察到 generateContent 请求");
  for (const [i, call] of list.entries()) {
    if (call.model !== expectedModel) problems.push(`第${i + 1}次送的是 ${call.model}`);
    if (call.sent.sampling.length) problems.push(`第${i + 1}次仍送了采样参数 ${call.sent.sampling.join("/")}`);
    if (call.sent.thinkingBudget) problems.push(`第${i + 1}次送了 thinkingBudget`);
    if (call.sent.thinkingLevel === "MINIMAL") problems.push(`第${i + 1}次送了 MINIMAL 思考档`);
    if (call.evidenceFailed) problems.push(`第${i + 1}次证据落盘失败 ${call.evidenceFailed} 份`);
  }
  if (last && last.status !== 200) problems.push(`最后一次状态 ${last.status}`);
  if (last && expectedModel === NEON && !/neon/i.test(String(last.modelVersion ?? ""))) problems.push(`回包自报型号不是 Neon：${last.modelVersion ?? "未报"}`);
  return {
    problems,
    calls: list.map(call => ({
      channel: call.channel, model: call.model, status: call.status, elapsedMs: call.elapsedMs, modelVersion: call.modelVersion, finishReason: call.finishReason,
      textChars: call.textChars, usage: call.usage, sent: call.sent, evidenceSaved: call.evidenceSaved,
    })),
  };
};
const withTimeout = <T,>(work: Promise<T>) =>
  Promise.race([work, new Promise<never>((_, reject) => setTimeout(() => reject(Error(`用例超过 ${CASE_TIMEOUT_MS / 1000} 秒未返回`)), CASE_TIMEOUT_MS).unref())]);
/** 跑一个真实调用用例：produced 是产品函数的返回摘要（只含长度 / 计数，不含正文）。 */
const runCallCase = async (caseName: CaseName, expectedModel: string, work: () => Promise<{ ok: boolean; produced: Record<string, unknown> }>) => {
  if (!cases.includes(caseName)) return;
  const started = Date.now();
  currentCase = caseName;
  try {
    const outcome = await withTimeout(work());
    const judged = judgeCalls(caseName, expectedModel);
    results[caseName] = { ok: outcome.ok && judged.problems.length === 0, expectedModel, elapsedMs: Date.now() - started, produced: outcome.produced, problems: judged.problems, calls: judged.calls };
  } catch (error) {
    const judged = judgeCalls(caseName, expectedModel);
    results[caseName] = { ok: false, expectedModel, elapsedMs: Date.now() - started, error: clean(error), problems: judged.problems, calls: judged.calls };
  } finally {
    currentCase = "";
  }
  await progress();
};

// ───────────────────────── 1) resolver ─────────────────────────
if (cases.includes("resolver")) {
  const domains = Object.keys(GEMINI_MODEL_DOMAIN_ENVS) as GeminiModelDomain[];
  const resolved: Record<string, string> = {};
  for (const domain of domains) resolved[domain] = resolveGeminiModel(domain);
  const envNames = [...new Set(["GEMINI_DEFAULT_MODEL", ...domains.flatMap(domain => [...GEMINI_MODEL_DOMAIN_ENVS[domain]])])];
  const envSet = envNames.filter(name => String(process.env[name] ?? "").trim());
  /** env 里写的不是 4 代文本型号的变量（只列变量名与所写型号名，型号名不是机密）。 */
  const envNamingOlder = envSet.filter(name => !isGemini4Model(String(process.env[name]).trim())).map(name => ({ name, value: String(process.env[name]).trim().slice(0, 60) }));
  const neonWrong = NEON_DOMAINS.filter(domain => resolved[domain] !== NEON);
  const movedNot4 = MOVED_DOMAINS.filter(domain => !isGemini4Model(resolved[domain]));
  results.resolver = {
    ok: neonWrong.length === 0 && movedNot4.length === 0,
    domainCount: domains.length,
    neonDomains: Object.fromEntries(NEON_DOMAINS.map(domain => [domain, resolved[domain]])),
    movedDomains: Object.fromEntries(MOVED_DOMAINS.map(domain => [domain, resolved[domain]])),
    neonWrong, movedNot4,
    allNot4: domains.filter(domain => !isGemini4Model(resolved[domain])).map(domain => ({ domain, model: resolved[domain] })),
    envOverridesSet: envSet, envNamingOlder,
  };
  await progress();
}

// ───────────────────────── 2) 3) Neon 走 Vertex ─────────────────────────
await runCallCase("neonGuide", NEON, async () => {
  const { callGemini3_1_Pro } = await import("../server/services/vertexGemini31ProGlobal");
  const reply = (await callGemini3_1_Pro(
    "你是站内智能向导。请用简体中文、分三条、总共不超过 120 字回答。\n\n用户问题：\n第一次用视频创作工具，应该先准备哪三样东西？",
    { maxOutputTokens: 2048, temperature: 0.65 },
  )).trim();
  return { ok: reply.length > 0, produced: { replyChars: reply.length } };
});
await runCallCase("neonScript", NEON, async () => {
  const { callGemini3_1_Pro } = await import("../server/services/vertexGemini31ProGlobal");
  const reply = (await callGemini3_1_Pro(
    "请写一段 30 秒短视频的分镜脚本，主题：雨夜便利店里的一次偶遇。共 4 个镜头，每个镜头写：画面、台词、时长。只输出脚本。",
  )).trim();
  return { ok: reply.length > 0, produced: { replyChars: reply.length } };
});

// ───────────────────────── 4) Neon 走 Gemini API key（企业 Agent） ─────────────────────────
await runCallCase("neonAgent", NEON, async () => {
  const { callGeminiForAgent } = await import("../server/services/enterpriseAgentService");
  const out = await callGeminiForAgent({
    systemInstruction: "你是一家烘焙店的客服助手，只根据下面的知识回答。知识：门店营业时间 9:00–21:00，周一店休。",
    userQuery: "周一可以去买面包吗？请用一句话回答。",
  });
  return { ok: out.markdown.trim().length > 0 && out.model === NEON, produced: { replyChars: out.markdown.trim().length, modelReturnedByService: out.model } };
});

// ───────────────────────── 5) invokeLLM flash 档 ─────────────────────────
await runCallCase("llmFlash", HYDROGEN, async () => {
  const { invokeLLM } = await import("../server/_core/llm");
  const out = await invokeLLM({
    model: "flash",
    messages: [
      { role: "system", content: "你是标题助手，只输出一个不超过 16 个字的中文标题。" },
      { role: "user", content: "给一支讲雨夜便利店偶遇的短视频起标题。" },
    ],
    maxTokens: 512,
  });
  const content = out.choices?.[0]?.message?.content;
  const text = typeof content === "string" ? content : JSON.stringify(content ?? "");
  return { ok: text.trim().length > 0, produced: { replyChars: text.trim().length, finishReason: out.choices?.[0]?.finish_reason ?? null } };
});

// ───────────────────────── 6) 7) Flash 文案 / 生图英文化 ─────────────────────────
await runCallCase("copywriting", HYDROGEN, async () => {
  const { callGemini35FlashCopywriting } = await import("../server/services/gemini35FlashRuntime");
  const text = await callGemini35FlashCopywriting({
    taskSystemInstruction: "为一家社区咖啡店写一条 60 字以内的新品上市朋友圈文案，语气亲切。",
    userText: "新品：桂花拿铁。卖点：现磨、桂花是店里自己腌的。",
    maxOutputTokens: 4096,
  });
  return { ok: text.trim().length > 0, produced: { replyChars: text.trim().length } };
});
await runCallCase("imageTranslation", HYDROGEN, async () => {
  const { callGemini35FlashImageTranslation } = await import("../server/services/gemini35FlashRuntime");
  const text = await callGemini35FlashImageTranslation({
    systemInstruction: "把用户给的中文画面描述改写成英文生图提示词。只输出 JSON：{\"prompt\": string}。",
    userText: "雨夜的便利店门口，暖黄色灯光，一个撑透明雨伞的年轻人回头。",
  });
  let parsedOk = false;
  let promptChars = 0;
  try { const parsed = JSON.parse(text) as { prompt?: unknown }; promptChars = String(parsed?.prompt ?? "").length; parsedOk = promptChars > 0; } catch { /* 记为未通过 */ }
  return { ok: parsedOk, produced: { replyChars: text.trim().length, jsonParsed: parsedOk, promptChars } };
});

// ───────────────────────── 8) 吉祥物关怀 ─────────────────────────
await runCallCase("mascotCare", HYDROGEN, async () => {
  const { generateMascotCareMessage } = await import("../server/services/mascotCareMessage");
  const message = await generateMascotCareMessage({
    currentTime: "周四 14:30", pagePath: "/", weather: { condition: "小雨", temperature: "12℃", humidity: "86%" },
    trafficSummary: "市区主干道略有缓行", newsLines: ["今日有冷空气南下"],
  });
  const last = (observed.mascotCare ?? []).at(-1);
  // 函数失败时会回一句固定的兜底话，所以以「上游这次真的回了正文」为准。
  return { ok: message.trim().length > 0 && (last?.textChars ?? 0) > 0, produced: { messageChars: message.trim().length, upstreamTextChars: last?.textChars ?? 0 } };
});

// ───────────────────────── 9) 封面企划（Vertex SDK） ─────────────────────────
await runCallCase("coverStrategist", HYDROGEN, async () => {
  const { buildCoverTaskInputFromPipeline, runAgenticCoverStrategist } = await import("../server/services/agenticCoverWorkflow");
  const flowLog: string[] = [];
  const out = await runAgenticCoverStrategist(buildCoverTaskInputFromPipeline({ topicHook: "雨夜便利店：一杯热饮改变的一天", format: "短视频" }), flowLog);
  return { ok: Boolean(out?.rawImagePrompt?.trim()), produced: { returned: Boolean(out), rawImagePromptChars: out?.rawImagePrompt?.trim().length ?? 0, flowLogLines: flowLog.length } };
});

// ───────────────────────── 10) 首页即时新闻（Vertex + 联网搜索） ─────────────────────────
await runCallCase("dashboardNews", HYDROGEN, async () => {
  const { executeDashboardNews } = await import("../server/services/hybridDashboardEngine");
  const out = await executeDashboardNews({});
  return { ok: out.news.length > 0, produced: { domestic: out.domestic.length, international: out.international.length, total: out.news.length } };
});

// ───────────────────────── 汇总 ─────────────────────────
const failed = cases.filter(name => results[name]?.ok !== true);
const summary = { runId, evidencePrefix: prefix, pass: failed.length === 0, failed, cases, results };
await uploadBufferToGcsIfAbsent({ objectName: `${prefix}/summary.json`, buffer: Buffer.from(JSON.stringify({ at: new Date().toISOString(), ...summary })), contentType: "application/json" });
await live("diagnosed", summary);
console.log(`探针结束：${failed.length === 0 ? "全部通过" : `未通过 ${failed.join("、")}`}`);
process.exit(0);
