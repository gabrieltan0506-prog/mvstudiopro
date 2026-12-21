/** 完整文字稿保持不变；本模块只产生内部重点配图选段。 */
import {KNOWLEDGE_MODEL_CHANNEL_MAX,knowledgeStageConcurrency} from '../../shared/knowledgeConcurrency';
import { countMarkdownSections, mergeDistilledMarkdownChunks } from "./knowledgeCardDistill.js";
import { touchKnowledgeCardDistillActivity } from "./knowledgeCardDistillActivity.js";
import { assertKnowledgeCardDeriveTablesComplete } from "../../shared/knowledgeCardDeriveIntegrity.js";
import { retryKnowledgeCardChain } from "./knowledgeCardChainRetry.js";
import { OPENROUTER_GLM_PROVIDER_LOCK, GLM_54_EVOLINK_MODEL, GLM_54_OPENROUTER_MODEL, glm53ReasoningEffort } from "./glmModels.js";
import { assertSseContentSafety, isSseContentSafetyError, isSseResponse, readGlmSseStream } from "./sseChatStream.js";
import {
  KNOWLEDGE_CARD_DISTILL_MODEL_HYDROGEN,
  KNOWLEDGE_CARD_DISTILL_MODEL_OPUS55,
  resolveKnowledgeCardDistillModel,
} from "../../shared/knowledgeCardDistillModels.js";
import { claudeOpusConfigured, CLAUDE_OPUS_MAX_OUTPUT_TOKENS } from "./claudeOpusCall.js";
import { callKnowledgeOpusHop, KnowledgeOpusTruncatedError } from "./knowledgeClaudeOpusHop.js";
import {
  callKnowledgeVertexGeminiChain,
  knowledgeHydrogenConfigured,
  KNOWLEDGE_HYDROGEN_MAX_OUTPUT_TOKENS,
} from "./knowledgeVertexHydrogen.js";

/**
 * 2026-12-09 站长裁定：派生精华版按档位走——标准 GLM 5.4（EvoLink → OpenRouter）；
 * 优良 Vertex Gemini 链 Hydrogen→Neon→Carbon（单次输出上限 65,536）全失败才落 GLM 5.4（EvoLink → OpenRouter）。
 * 卓越（12-20）：Opus 5.5 官方 → GLM 5.4（EvoLink → OpenRouter）→ Vertex Gemini 链。
 * 旧档位（DeepSeek / FlashX）由 resolveKnowledgeCardDistillModel 迁到新档；旧的第三模型跳已拿掉。
 */
export const KNOWLEDGE_CARD_DERIVE_MODEL_GLM54_EVOLINK = String(process.env.KNOWLEDGE_CARD_DERIVE_MODEL_GLM54_EVOLINK || GLM_54_EVOLINK_MODEL).trim();
export const KNOWLEDGE_CARD_DERIVE_MODEL_GLM54_OPENROUTER = String(process.env.KNOWLEDGE_CARD_DERIVE_MODEL_GLM54_OPENROUTER || GLM_54_OPENROUTER_MODEL).trim();
/** GLM 5.4 输出上限 131,072（思考计入） */
const GLM54_MAX_OUTPUT_TOKENS = 131_072;
const EVOLINK_DIRECT_CHAT_URL = String(process.env.EVOLINK_DIRECT_CHAT_URL || "https://direct.evolink.ai/v1/chat/completions").trim();
const OPENROUTER_CHAT_URL = "https://openrouter.ai/api/v1/chat/completions";
/**
 * 每批最多喂多少字。0923 用户拍板 3 万字：8 万字一批时思考 high 先吃掉大半输出额度，
 * 五个通道全部「上游输出被截断（预算耗尽）」，8.5 万字的书派生拖了 20 分钟。
 */
const DERIVE_BATCH_MAX_CHARS = Math.max(20_000, Number(process.env.KNOWLEDGE_CARD_DERIVE_BATCH_CHARS) || 30_000);
/** 派生每批输出额度保底（0923 用户拍板提高）：思考与正文共用 max_tokens，按字数÷2 给会被思考吃光 */
export const DERIVE_MIN_OUTPUT_TOKENS = 64_000;
/** 所有通道都截断时给用户看的话：如实说是长度不够，不说成算力紧张 */
export const KNOWLEDGE_CARD_DERIVE_TRUNCATED_MESSAGE = "精华版压缩超出输出长度（所有通道都没写完），请稍后重试";
const DERIVE_TIMEOUT_MS = Math.max(120_000, Number(process.env.KNOWLEDGE_CARD_DERIVE_TIMEOUT_MS) || 15 * 60_000);

export type KnowledgeCardDeriveTier = "glm54" | "hydrogen" | "opus55";
type DeriveGateway = {
  name: "evolink" | "openrouter" | "vertex" | "anthropic";
  /** 该跳的模型档：参数契约按 (name, tier) 定，不靠 model 名前缀猜（环境别名会破坏判断） */
  tier: KnowledgeCardDeriveTier;
  url: string;
  key: string;
  model: string;
};
function deriveGateways(model?: string, primary?: "openrouter" | "evolink"): DeriveGateway[] {
  const evo = String(process.env.EVOLINK_API_KEY || "").trim();
  const or = String(process.env.OPENROUTER_API_KEY || "").trim();
  const tierModel = resolveKnowledgeCardDistillModel(model);
  const hydrogen: DeriveGateway[] = knowledgeHydrogenConfigured()
    ? [{ name: "vertex", tier: "hydrogen", url: "", key: "", model: KNOWLEDGE_CARD_DISTILL_MODEL_HYDROGEN }] : [];
  const glm: DeriveGateway[] = [];
  if (evo) glm.push({ name: "evolink", tier: "glm54", url: EVOLINK_DIRECT_CHAT_URL, key: evo, model: KNOWLEDGE_CARD_DERIVE_MODEL_GLM54_EVOLINK });
  if (or) glm.push({ name: "openrouter", tier: "glm54", url: OPENROUTER_CHAT_URL, key: or, model: KNOWLEDGE_CARD_DERIVE_MODEL_GLM54_OPENROUTER });
  // GLM 一律 EvoLink 优先；并行双工位时 OpenRouter 工位以 OpenRouter 首发（分流，不是回退序）
  if (primary === "openrouter") glm.reverse();
  // 卓越档：Opus 5.5 官方 → GLM 5.4 → Vertex Hydrogen（站长 12-20）
  if (tierModel === KNOWLEDGE_CARD_DISTILL_MODEL_OPUS55) {
    const opus: DeriveGateway[] = claudeOpusConfigured() ? [{ name: "anthropic", tier: "opus55", url: "", key: "", model: KNOWLEDGE_CARD_DISTILL_MODEL_OPUS55 }] : [];
    return [...opus, ...glm, ...hydrogen];
  }
  // 优良档先打 Vertex Hydrogen；标准档与 Hydrogen 失败后都落 GLM 5.4
  return [...(tierModel === KNOWLEDGE_CARD_DISTILL_MODEL_HYDROGEN ? hydrogen : []), ...glm];
}

export function isKnowledgeCardDeriveReady(): boolean {
  return deriveGateways().length > 0;
}

/** 精华版目标节数：完整版节数的约 1/6，最少 12，最多 120（36 页上下） */
export function compactTargetSections(fullSections: number): number {
  return Math.max(12, Math.min(120, Math.round(fullSections / 6)));
}

export function splitMarkdownSections(md: string): { head: string; sections: string[] } {
  const parts = md.split(/^(?=##\s)/m);
  const head = parts[0]?.startsWith("## ") ? "" : parts[0] || "";
  const sections = parts.filter((p) => p.startsWith("## "));
  return { head, sections };
}

/** 按字数把小节切成批，不拆小节 */
export function batchSections(sections: string[], maxChars = DERIVE_BATCH_MAX_CHARS): string[][] {
  const batches: string[][] = [];
  let cur: string[] = [];
  let curChars = 0;
  for (const s of sections) {
    if (cur.length && curChars + s.length > maxChars) {
      batches.push(cur);
      cur = [];
      curChars = 0;
    }
    cur.push(s);
    curChars += s.length;
  }
  if (cur.length) batches.push(cur);
  return batches;
}

function buildDeriveSystem(keep: number, given: number): string {
  return [
    "你是知识卡片主编。下面是一本书的完整版提炼稿的一部分，由若干「## 标题」小节组成，每节含「图：」示意说明、要点列表与表格。",
    `请从这 ${given} 节里挑出最能代表全书主线、对读者最有用的 ${keep} 节，**原样保留**每节的「## 标题」「图：」「要点」「表格」四件套格式，不要改写成散文。`,
    "允许把两节强相关的内容合并成一节（标题可重拟），但合并后仍要保留图示说明、要点与表格。",
    "去掉重复、只有细节没有结论的节。不要输出任何前言、说明或总结，只输出 Markdown 小节。",
    `严格控制在 ${keep} 节以内。`,
  ].join("\n");
}

async function chatOnce(gw: DeriveGateway, params: { system: string; user: string; maxTokens: number; abortSignal?: AbortSignal }): Promise<string> {
  // 一批可达 15 分钟，超过卡死阈值：在途也按分钟 touch 心跳
  const inflightBeat = setInterval(() => touchKnowledgeCardDistillActivity(), 60_000);
  try {
    return await chatOnceInner(gw, params);
  } finally {
    clearInterval(inflightBeat);
  }
}

async function chatOnceInner(gw: DeriveGateway, params: { system: string; user: string; maxTokens: number; abortSignal?: AbortSignal }): Promise<string> {
  if (gw.tier === "hydrogen") return hydrogenOnce(params);
  if (gw.tier === "opus55") return opusOnce(params);
  const outputTokens = Math.min(params.maxTokens, GLM54_MAX_OUTPUT_TOKENS);
  // GLM 5.4 恒开思考、关不掉；reasoning_effort 不传按 max 计费 → 每跳显式传 high（不发 thinking 开关）
  const effort = glm53ReasoningEffort("high");
  const generationOptions: Record<string, unknown> = gw.name === "evolink"
    ? { max_tokens: outputTokens, reasoning_effort: effort }
    : { max_tokens: outputTokens, reasoning: { effort }, provider: { ...OPENROUTER_GLM_PROVIDER_LOCK } };
  const res = await fetch(gw.url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${gw.key}`,
      "Content-Type": "application/json",
      ...(gw.name === "openrouter" ? { "HTTP-Referer": "https://mvstudiopro.com", "X-Title": "mvstudiopro knowledge card" } : {}),
    },
    body: JSON.stringify({
      model: gw.model,
      messages: [
        { role: "system", content: params.system },
        { role: "user", content: params.user },
      ],
      temperature: 0.2,
      // 0911 用户令：全链流式（首字节太久会被 Cloudflare 524 / undici 300 秒掐断）
      stream: true,
      stream_options: { include_usage: true },
      ...generationOptions,
    }),
    // 取消与超时合并：以前传了 abortSignal 就没有超时保护了
    signal: params.abortSignal
      ? AbortSignal.any([params.abortSignal, AbortSignal.timeout(DERIVE_TIMEOUT_MS)])
      : AbortSignal.timeout(DERIVE_TIMEOUT_MS),
  });
  // 上游忽略 stream 时按普通 JSON 读，不能只看「我发了 stream:true」
  // 非 200 一律按文本读：错误正文要留给下面的状态码判定，别被 strict 先抛掉（复审 P2）
  const text = res.ok && isSseResponse(res) && res.body
    ? await readGlmSseStream(res.body, undefined, { strictCompletion: true })
    : await res.text();
  if (!res.ok) throw new Error(`derive_upstream_failed:${gw.name}:${res.status}:${text.slice(0, 200)}`);
  let json: { choices?: Array<{ message?: { content?: unknown }; finish_reason?: string }> };
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`derive_bad_json:${gw.name}:${text.slice(0, 120)}`);
  }
  assertSseContentSafety(json.choices?.[0]?.finish_reason);
  const content = json.choices?.[0]?.message?.content;
  const out = typeof content === "string" ? content.trim() : "";
  if (!out) throw new Error(`精华版派生：${gw.name} 没有返回内容`);
  if (json.choices?.[0]?.finish_reason === "length") throw new Error(`精华版派生：${gw.name} 输出被截断，请缩小批次`);
  assertKnowledgeCardDeriveTablesComplete(out);
  return out;
}

/** 优良档 Vertex Gemini 链（Hydrogen→Neon→Carbon，全失败才落 GLM 5.4）一跳：输出上限 65,536，超过就按上限发，不硬送更大值 */
async function hydrogenOnce(params: { system: string; user: string; maxTokens: number; abortSignal?: AbortSignal }): Promise<string> {
  const result = await callKnowledgeVertexGeminiChain({
    systemInstruction: params.system,
    contents: [{ role: "user", parts: [{ text: params.user }] }],
    maxOutputTokens: Math.min(params.maxTokens, KNOWLEDGE_HYDROGEN_MAX_OUTPUT_TOKENS),
    temperature: 0.2,
    thinkingLevel: "HIGH",
    signal: params.abortSignal,
    timeoutMs: DERIVE_TIMEOUT_MS,
  });
  const finish = String(result.finishReason || "").toUpperCase();
  if (finish === "SAFETY" || finish === "PROHIBITED_CONTENT" || finish === "BLOCKLIST") assertSseContentSafety("content_filter");
  if (finish === "MAX_TOKENS") throw new Error("精华版派生：vertex 输出被截断，请缩小批次");
  const out = result.text.trim();
  if (!out) throw new Error("精华版派生：vertex 没有返回内容");
  // 如实记录实际成功的型号（Hydrogen / Neon / Carbon）
  console.info(`[knowledgeCardLevelDerive] Vertex 实际成功型号 ${result.model}；尝试 ${result.attempts.map((a) => `${a.model}:${a.ok ? "ok" : a.status ?? "err"}`).join(" → ")}`);
  assertKnowledgeCardDeriveTablesComplete(out);
  return out;
}

/** 卓越档 Opus 5.5 官方一跳：request / raw / parsed 解析前永久落 GCS；不发温度；max_tokens 截断判失败 */
async function opusOnce(params: { system: string; user: string; maxTokens: number; abortSignal?: AbortSignal }): Promise<string> {
  let result;
  try {
    result = await callKnowledgeOpusHop({
      area: "level-derive",
      system: params.system,
      user: params.user,
      maxTokens: Math.min(params.maxTokens, CLAUDE_OPUS_MAX_OUTPUT_TOKENS),
      effort: "high",
      signal: params.abortSignal,
      timeoutMs: DERIVE_TIMEOUT_MS,
    });
  } catch (err) {
    if (err instanceof KnowledgeOpusTruncatedError) throw new Error("精华版派生：anthropic 输出被截断，请缩小批次");
    throw new Error(`derive_upstream_failed:anthropic:${String(err instanceof Error ? err.message : err).slice(0, 200)}`);
  }
  const out = result.text.trim();
  if (!out) throw new Error("精华版派生：anthropic 没有返回内容");
  assertKnowledgeCardDeriveTablesComplete(out);
  return out;
}

/** 按网关链调用；整条链都失败时隔 20 秒重跑，最多 4 次（0923 用户令） */
async function deriveChat(params: { selectionKey?: string; selectionKeep?: number; system: string; user: string; model?: string; maxTokens: number; abortSignal?: AbortSignal; executionChannel?: "openrouter" | "evolink" }): Promise<string> {
  return retryKnowledgeCardChain(() => deriveChainOnce(params), {
    label: "knowledgeCardLevelDerive",
    abortSignal: params.abortSignal,
    isRetryable: (err) => !isSseContentSafetyError(err) && !/未配置/.test(err instanceof Error ? err.message : String(err)),
  });
}

/** 按网关链调用一遍：一家坏了（HTTP 错 / 空内容 / 截断）换下一家 */
async function deriveChainOnce(params: { system: string; user: string; model?: string; maxTokens: number; abortSignal?: AbortSignal; executionChannel?: "openrouter" | "evolink" }): Promise<string> {
  // 终审第五条：model（来自服务端 receipt）决定链序，不再丢弃
  const gateways = deriveGateways(params.model,params.executionChannel);
  if (!gateways.length) throw new Error("精华版派生未配置（EVOLINK_API_KEY / OPENROUTER_API_KEY）");
  let lastError: Error | null = null;
  // 如实报错：只有每一跳都是截断，才说「所有通道都没写完」
  let allTruncated = true;
  for (let i = 0; i < gateways.length; i++) {
    params.abortSignal?.throwIfAborted();
    const gw = gateways[i]!;
    touchKnowledgeCardDistillActivity();
    const hopStartedAt = Date.now();
    try {
      const out = await chatOnce(gw, params);
      console.info(`[knowledgeCardLevelDerive] 成功 ${gw.name}:${gw.tier} 用时 ${Math.round((Date.now() - hopStartedAt) / 1000)}s${i > 0 ? ` · 第 ${i + 1} 跳` : ""}`);
      return out;
    } catch (err) {
      if (isSseContentSafetyError(err) || params.abortSignal?.aborted) throw err;
      lastError = err instanceof Error ? err : new Error(String(err));
      if (!/截断/.test(lastError.message)) allTruncated = false;
      if (i < gateways.length - 1) console.warn(`[knowledgeCardLevelDerive] ${gw.name} 失败 → 改走 ${gateways[i + 1]!.name}：${lastError.message.slice(0, 160)}`);
    }
  }
  if (lastError && allTruncated) throw new Error(KNOWLEDGE_CARD_DERIVE_TRUNCATED_MESSAGE, { cause: lastError });
  throw lastError || new Error("精华版派生失败");
}

/** 仅测试用：暴露链构造（不带凭证真值，只反映顺序与模型选择） */
export const __testDeriveGateways = deriveGateways;

export type DeriveProgress = { doneBatches: number; totalBatches: number; pass: number };

/**
 * 选节保留数分配版本（2026-11-21）。旧分配：每批 max(2, ceil(目标×本批/当前))，逐批向上取整；
 * 当前节数只略高于目标时各批之和 ≥ 当前节数，该轮零压缩并抛「没有压缩效果」（替身实测 300～4200 节的书全部命中）。
 * remainder-v1：仅在「旧分配之和 ≥ 当前节数」（旧逻辑注定零压缩）的那一轮，以及最后一轮旧分配之和超过目标时，改按目标总数做最大余数分配，
 * 各批之和恰为目标；其余各轮保留数、请求文字与旧逻辑逐字相同。只给新建任务开启（调用方写入版本标记），
 * 旧任务续跑仍走旧分配，已存的逐批回执身份不变。
 */
export const KNOWLEDGE_SELECTION_ALLOCATION = "remainder-v1" as const;
export type KnowledgeSelectionAllocation = typeof KNOWLEDGE_SELECTION_ALLOCATION;

/** 旧分配（逐批向上取整，每批至少 2 节）。 */
export function legacySelectionKeeps(batchSizes: readonly number[], current: number, target: number) {
  return batchSizes.map(size => Math.max(2, Math.ceil((target * size) / current)));
}

/**
 * 本轮各批保留数。未开新版，或旧分配之和 < 当前节数（且不是最后一轮超目标）时与旧分配逐项相同；
 * 否则按 target 做最大余数分配（份额 target×本批/当前，先取整数部分，余数按小数部分从大到小、同大取靠前批补 1），
 * 每批不超过本批节数，总和恰为 min(target, 当前节数−1)。保留数为 0 的批不发请求。
 */
export function selectionKeeps(batchSizes: readonly number[], current: number, target: number, allocation?: KnowledgeSelectionAllocation, finalPass = false) {
  const legacy = legacySelectionKeeps(batchSizes, current, target);
  const sum = legacy.reduce((a, b) => a + b, 0);
  // 第二种同类问题：最后一轮（第 3 轮）逐批向上取整累加超过目标，旧逻辑就此停在目标之上（如 4200 节停在 121 节）。
  if (allocation !== KNOWLEDGE_SELECTION_ALLOCATION || (sum < current && !(finalPass && sum > target))) return legacy;
  const total = Math.max(1, Math.min(target, current - 1));
  const quotas = batchSizes.map(size => (total * size) / current);
  const keeps = quotas.map((q, i) => Math.min(batchSizes[i]!, Math.floor(q)));
  let left = total - keeps.reduce((a, b) => a + b, 0);
  const order = quotas.map((q, i) => ({ i, frac: q - Math.floor(q) })).sort((a, b) => b.frac - a.frac || a.i - b.i);
  while (left > 0) {
    let progressed = false;
    for (const { i } of order) {
      if (left <= 0) break;
      if (keeps[i]! < batchSizes[i]!) { keeps[i]!++; left--; progressed = true; }
    }
    if (!progressed) break;
  }
  return keeps;
}

/**
 * 从完整稿挑选重点配图；全文始终由调用方独立保留。
 * 任何一批输出坏了（节数为 0 或远超要求）整次失败，不把半成品当成稿。
 */
export async function deriveKnowledgeCardCompact(params: {
  fullMarkdown: string;
  targetSections?: number;
  model?: string;
  /** 用户点「终止」时 abort：在途请求立刻断，批与批之间也不再往下跑 */
  abortSignal?: AbortSignal;
  onProgress?: (p: DeriveProgress) => void | Promise<void>;
  chat?: typeof deriveChat;
  /** 新建任务传 KNOWLEDGE_SELECTION_ALLOCATION；缺省 = 旧分配，请求逐字不变。 */
  allocation?: KnowledgeSelectionAllocation;
}): Promise<{ markdown: string; sections: number; targetSections: number; passes: number }> {
  const chat = params.chat || deriveChat;
  const model = params.model;
  const { head, sections } = splitMarkdownSections(params.fullMarkdown);
  if (!sections.length) throw new Error("完整版稿子里没有「## 」小节，无法派生精华版");
  const target = Math.max(3, Math.floor(params.targetSections || compactTargetSections(sections.length)));
  if (sections.length <= target) {
    assertKnowledgeCardDeriveTablesComplete(params.fullMarkdown);
    return { markdown: params.fullMarkdown.trim(), sections: sections.length, targetSections: target, passes: 0 };
  }
  let current = sections;
  let passes = 0;
  while (current.length > target && passes < 3) {
    passes += 1;
    const batches = batchSections(current);
    const outputs: string[] = new Array(batches.length).fill("");
    const keeps = selectionKeeps(batches.map(b => b.length), current.length, target, params.allocation, passes === 3);
    let doneBatches=0;
    await params.onProgress?.({doneBatches,totalBatches:batches.length,pass:passes});
    const workerCount=knowledgeStageConcurrency(batches.length,{max:KNOWLEDGE_MODEL_CHANNEL_MAX.openrouter+KNOWLEDGE_MODEL_CHANNEL_MAX.evolink});
    const settled=await Promise.allSettled(Array.from({length:workerCount},async(_,worker)=>{
    for (let i = worker; i < batches.length; i+=workerCount) {
      const batch = batches[i]!;
      const keep = keeps[i]!;
      params.abortSignal?.throwIfAborted();
      // 最大余数分配给 0 的批整批不留，不发请求（只会出现在新分配的那一轮）。
      if (!keep) { await params.onProgress?.({doneBatches:++doneBatches,totalBatches:batches.length,pass:passes}); continue; }
      const raw = await chat({
        selectionKey: `${passes}-${i}`,
        selectionKeep: keep,
        system: buildDeriveSystem(keep, batch.length),
        user: batch.join("\n\n"),
        executionChannel:i%2===0?"evolink":"openrouter",
        model,
        abortSignal: params.abortSignal,
        maxTokens: Math.min(120_000, Math.max(DERIVE_MIN_OUTPUT_TOKENS, Math.ceil(batch.join("").length / 2))),
      });
      const got = countMarkdownSections(raw);
      assertKnowledgeCardDeriveTablesComplete(raw);
      if (got < 1 || got > keep * 2 + 2) {
        throw new Error(`精华版派生第 ${passes} 轮第 ${i + 1}/${batches.length} 批输出异常（要 ${keep} 节，回 ${got} 节）`);
      }
      outputs[i]=raw;
      await params.onProgress?.({doneBatches:++doneBatches,totalBatches:batches.length,pass:passes});
    }
    }));
    const failed=settled.find((r):r is PromiseRejectedResult=>r.status==='rejected');
    if(failed)throw failed.reason;
    await params.onProgress?.({ doneBatches: batches.length, totalBatches: batches.length, pass: passes });
    const merged = mergeDistilledMarkdownChunks(outputs);
    const next = splitMarkdownSections(merged).sections;
    if (next.length >= current.length) throw new Error("精华版派生没有压缩效果，已停止");
    current = next;
  }
  const markdown = [head.trim(), current.join("\n\n")].filter(Boolean).join("\n\n");
  return { markdown, sections: current.length, targetSections: target, passes };
}
