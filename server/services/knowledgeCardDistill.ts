import { createHash } from "node:crypto";
import { KNOWLEDGE_MODEL_CHANNEL_MAX, knowledgePooled, knowledgeStageConcurrency } from "../../shared/knowledgeConcurrency";
import { knowledgeStructuredDistillContext, invokeKnowledgeStructuredDistill, type KnowledgeDistillGap } from './knowledgeCardStructuredDistill';
import { collectKnowledgeDistillDiagnostic, type KnowledgeDistillSegmentDiagnostic } from './knowledgeDistillDiagnostics';
import { knowledgeChannelSkipped, knowledgeRouteKeepaliveOnlyTimeoutMs, knowledgeRouteIdleTimeoutMs } from './knowledgePublicationRoutes';
import type { KnowledgeRouteEvidence } from './knowledgePublicationRoutes';
import { KNOWLEDGE_PENDING_RESEARCH_INSTRUCTION, preserveKnowledgePendingResearch } from './knowledgeVerificationPolicy';
import { KNOWLEDGE_NARRATIVE_STYLE } from '../../shared/knowledgeNarrativeStyle';
import type { KnowledgeReadingChunk } from "../../shared/knowledgeReadingPreparation";
/**
 * 图文知识卡片：上传/长文 → 读文/读图 + 提炼 → Markdown。
 *
 * 2026-09-08 用户拍板：
 * - 档位与通道已多次调整；现行（2026-12-09）：分段读档 FlashX→GLM 5.4，统稿标准 GLM 5.4、优良 Vertex Gemini 链→GLM 5.4。
 * - PDF / EPUB（后台转 PDF）逐页渲染成图随文字一起给模型看，模型在小节末尾标
 *   「〔参考原页 docKey:pNN〕」，出图时按标记取原页图当参考。
 * - 页数、文件大小、附图张数不设上限；长书按页对齐分段提炼再合并。
 *
 * 提炼/读图成本含在页费中，本模块不单独扣积分。
 *
 * @see https://evolink.ai/gpt-5-6
 */
import { extractFirstChoicePlainText } from "../_core/llm.js";
export { knowledgeCardDistillActivity, touchKnowledgeCardDistillActivity } from "./knowledgeCardDistillActivity.js";
import { touchKnowledgeCardDistillActivity } from "./knowledgeCardDistillActivity.js";
import { KNOWLEDGE_CARD_CHAIN_RETRY_DELAY_MS, KNOWLEDGE_CARD_CHAIN_RETRY_ROUNDS, retryKnowledgeCardChain, waitAbortable } from "./knowledgeCardChainRetry.js";
import { shouldSkipKnowledgeCardDistill } from "../../shared/knowledgeCardPagination.js";
import {
  resolveKnowledgeCardDetailLevel,
  suggestKnowledgeCardMinSections,
  type KnowledgeCardDetailLevel,
} from "../../shared/knowledgeCardDistillSections.js";
import {
  KNOWLEDGE_CARD_DISTILL_MODEL_GLM54,
  KNOWLEDGE_CARD_DISTILL_MODEL_HYDROGEN,
  KNOWLEDGE_CARD_DISTILL_MODEL_OPUS55,
  resolveKnowledgeCardDistillModel,
  preserveStoredKnowledgeCardModel,
  type KnowledgeCardDistillModelId,
} from "../../shared/knowledgeCardDistillModels.js";
import { GLM_53_FLASHX_EVOLINK_MODEL, GLM_53_FLASHX_OPENROUTER_MODEL, GLM_54_EVOLINK_MODEL, GLM_54_OPENROUTER_MODEL, OPENROUTER_GLM_PROVIDER_LOCK, glm53ReasoningEffort } from "./glmModels.js";
import { callKnowledgeVertexGeminiChain, knowledgeHydrogenConfigured, KNOWLEDGE_HYDROGEN_MAX_OUTPUT_TOKENS, type KnowledgeHydrogenPart } from "./knowledgeVertexHydrogen.js";
import { assertSseContentSafety, isSseContentSafetyError, isSseIncompleteStreamError, isSseResponse, readGlmSseStream } from "./sseChatStream.js";
import { claudeOpusConfigured, CLAUDE_OPUS_MAX_OUTPUT_TOKENS } from "./claudeOpusCall.js";
import { callKnowledgeOpusHop } from "./knowledgeClaudeOpusHop.js";
import {
  KNOWLEDGE_CARD_DEEPSEEK_FIRST_ORDER,
  KNOWLEDGE_CARD_GLM_FIRST_ORDER,
  KNOWLEDGE_CARD_CHUNK_READ_ORDER,
  knowledgeCardTierOrderForModel,
  KNOWLEDGE_CARD_PREMIUM_FALLBACK_TAIL,
  filterConfiguredSteps,
  knowledgeCardChainForPrimary,
  openRouterProviderLockForTier,
  type KnowledgeCardGatewayStep,
} from "./knowledgeCardGatewayOrder.js";
import {
  getEvolinkApiKey,
  getOfficialOpenAiApiKey,
  OPENAI_OFFICIAL_CHAT_COMPLETIONS_URL,
} from "./gpt56CopywritingGateway.js";
import { extractDocumentText } from "../growth/documentExtract.js";
import {
  formatKnowledgeCardPageRef,
  isKnowledgeCardScannedPage,
  prepareKnowledgeCardDocumentPages,
  knowledgeCardConvertedPdfKey,
  type KnowledgeCardContactSheet,
  type KnowledgeCardDocumentPageSet,
  type KnowledgeCardPageSelection,
} from "./knowledgeCardDocumentPages.js";
import { convertEpubToPdf, isEpubFile } from "./knowledgeCardEpubToPdf.js";
import { archiveConvertedEpubPdf, type KnowledgeCardConvertedPdf } from "./knowledgeCardEpubPdfArchive.js";
import { looksLikeTriageJson, invokePageTriageJson } from "./knowledgeCardPageTriage.js";
import { KnowledgeAdaptiveWorkerLimit, KNOWLEDGE_DISTILL_WORKERS_START } from "../../shared/knowledgeConcurrency";
import { knowledgeDistillRouteControls, knowledgeDistillWorkersCeiling, knowledgeDistillIdentityModel } from './knowledgeCardStructuredDistill';

export const KNOWLEDGE_CARD_DISTILL_CAPACITY_MESSAGE = "算力紧张，请稍后再试";
/** Evolink/OR 网关 524 或本端 Abort：长书一气呵成常见 */
export const KNOWLEDGE_CARD_DISTILL_TIMEOUT_MESSAGE =
  "文档较长，提炼超时，请稍后重试；超长书会自动分段提炼后再合并";

/** @deprecated 用 resolveKnowledgeCardDistillModel */
export const KNOWLEDGE_CARD_DISTILL_MODEL = resolveKnowledgeCardDistillModel(
  process.env.KNOWLEDGE_CARD_DISTILL_MODEL,
);

const DISTILL_MAX_TOKENS = Math.min(
  Math.max(Number(process.env.KNOWLEDGE_CARD_DISTILL_MAX_TOKENS) || 32_768, 4096),
  65_536,
);
/** 最终统稿一次要吐出整份成稿（完整版 96 节约 4–6 万 token）：输出上限给到模型允许的高位，超时放到 15 分钟 */
const DISTILL_FINAL_MAX_TOKENS = Math.min(
  Math.max(Number(process.env.KNOWLEDGE_CARD_DISTILL_FINAL_MAX_TOKENS) || 65_536, DISTILL_MAX_TOKENS),
  120_000,
);
const DISTILL_FINAL_REFINE_TIMEOUT_MS = Math.min(
  Math.max(Number(process.env.KNOWLEDGE_CARD_DISTILL_FINAL_TIMEOUT_MS) || 15 * 60_000, 480_000),
  60 * 60_000,
);

/**
 * 两档分别调参（2026-08-05 实测 FDE PDF 前 25k 字 / 3 段；Kimi 档已下架，数据留作对照）：
 *
 * | 档 | 25k×3 段耗时 | 输出 | 结论 |
 * |---|---|---|---|
 * | Kimi K3 | 43s | 7443 字 / 39 节 | 最快；段可放大、并发可高 |
 * | Sol | 194s | 10129 字 / 64 节 | 最详细但慢；分段降中档 |
 *
 * `effortChunk` 只用于分段抽要点，`effortFinal` 用于短文直出与合并稿统稿。
 * Kimi 官方档位只有 low|high|max（无 xhigh / medium）；
 * Sol 顶档为 xhigh。
 *
 * @see https://platform.kimi.ai/docs/guide/kimi-k3-quickstart
 */
type KnowledgeCardDistillProfile = {
  /** 源文超过此长度才切段 */
  chunkThreshold: number;
  /** 每段字数 */
  chunkChars: number;
  /** 同时在跑的段数 */
  concurrency: number;
  effortChunk: string;
  effortFinal: string;
  /** 单次上游请求墙钟 */
  requestTimeoutMs: number;
  /** 单段失败重试次数（退避）；仍失败再对半细切 */
  chunkRetries: number;
  /** 每段 `##` 小节数下限；实际值由总目标节数分摊，此项只兜底防某模型压成一节 */
  minSectionsPerChunk: number;
  /** 单次统稿的输入字数上限；超出则先按 `##` 分组压一层（0 = 不分组）。统稿本身绝不跳过 */
  refineMaxChars: number;
  /**
   * 每个 `##` 小节要写多少条要点。
   *
   * 三档拿的是同一个目标节数，丰度差别全在节内：实测同一份 25k 源文，
   * 便宜档压缩过度时条数总往下限压；0908 先图后文后条数收成 2–4 / 3–5，信息靠「图：」行与表格承载。
   * 2026-12-09：两档都用 3–5，把节内写满，而不是靠多切节来凑字数。
   */
  bulletsPerSection: { min: number; max: number };
};

function envNum(key: string, fallback: number, min: number, max: number): number {
  const raw = Number(process.env[key]);
  if (!Number.isFinite(raw)) return fallback;
  return Math.min(Math.max(raw, min), max);
}

function envStr(key: string, fallback: string): string {
  const raw = String(process.env[key] || "").trim();
  return raw || fallback;
}

const DISTILL_PROFILES: Record<KnowledgeCardDistillModelId, KnowledgeCardDistillProfile> = {
  // 2026-12-09：两档都沿用原 GLM 档参数（每节 3–5 条）；分段读档本身固定 FlashX→GLM 5.4。
  // DeepSeek V4.1 Flash（0911 由 V4 Flash 升版，原生多模态）。单价约 Sol 的 1/20，段切大到 2.4 万字、并发 4；
  // 思考档 high（用户令：不用 low，差不了多少钱）；1M 上下文，统稿分组可放到 4.8 万字
  [KNOWLEDGE_CARD_DISTILL_MODEL_GLM54]: {
    chunkThreshold: envNum("KNOWLEDGE_CARD_DISTILL_GLM_CHUNK_THRESHOLD", 24_000, 6_000, 60_000),
    chunkChars: envNum("KNOWLEDGE_CARD_DISTILL_GLM_CHUNK_CHARS", 24_000, 4_000, 48_000),
    concurrency: envNum("KNOWLEDGE_CARD_DISTILL_GLM_CONCURRENCY", 4, 1, 8),
    // GLM 5.3 恒开思考关不掉，档位只有 low/high/max 真正生效：用户令 high
    effortChunk: envStr("KNOWLEDGE_CARD_DISTILL_GLM_EFFORT_CHUNK", "high"),
    effortFinal: envStr("KNOWLEDGE_CARD_DISTILL_GLM_EFFORT_FINAL", "high"),
    requestTimeoutMs: envNum("KNOWLEDGE_CARD_DISTILL_GLM_TIMEOUT_MS", 240_000, 60_000, 480_000),
    // 2026-10-13：每段隔 20 秒重试 4 次
    chunkRetries: envNum("KNOWLEDGE_CARD_DISTILL_GLM_CHUNK_RETRIES", KNOWLEDGE_CARD_CHAIN_RETRY_ROUNDS, 0, 4),
    minSectionsPerChunk: envNum("KNOWLEDGE_CARD_DISTILL_GLM_MIN_SECTIONS", 3, 2, 24),
    refineMaxChars: envNum("KNOWLEDGE_CARD_DISTILL_GLM_REFINE_MAX_CHARS", 48_000, 0, 200_000),
    bulletsPerSection: { min: 3, max: 5 },
  },
  // GLM 5.3 Flash（0911 起的轻量档参数）：100 万上下文、原生视觉，段切与并发按 DeepSeek 同口径；
  // 便宜档保留「写满」倾向：节内条数比 DeepSeek 抬 1 条，别把一节压成两条干标题
  [KNOWLEDGE_CARD_DISTILL_MODEL_HYDROGEN]: {
    chunkThreshold: envNum("KNOWLEDGE_CARD_DISTILL_GLM_CHUNK_THRESHOLD", 24_000, 6_000, 60_000),
    chunkChars: envNum("KNOWLEDGE_CARD_DISTILL_GLM_CHUNK_CHARS", 24_000, 4_000, 48_000),
    concurrency: envNum("KNOWLEDGE_CARD_DISTILL_GLM_CONCURRENCY", 4, 1, 8),
    // GLM 5.3 恒开思考关不掉，档位只有 low/high/max 真正生效：用户令 high
    effortChunk: envStr("KNOWLEDGE_CARD_DISTILL_GLM_EFFORT_CHUNK", "high"),
    effortFinal: envStr("KNOWLEDGE_CARD_DISTILL_GLM_EFFORT_FINAL", "high"),
    requestTimeoutMs: envNum("KNOWLEDGE_CARD_DISTILL_GLM_TIMEOUT_MS", 240_000, 60_000, 480_000),
    // 2026-10-13：每段隔 20 秒重试 4 次
    chunkRetries: envNum("KNOWLEDGE_CARD_DISTILL_GLM_CHUNK_RETRIES", KNOWLEDGE_CARD_CHAIN_RETRY_ROUNDS, 0, 4),
    minSectionsPerChunk: envNum("KNOWLEDGE_CARD_DISTILL_GLM_MIN_SECTIONS", 3, 2, 24),
    refineMaxChars: envNum("KNOWLEDGE_CARD_DISTILL_GLM_REFINE_MAX_CHARS", 48_000, 0, 200_000),
    bulletsPerSection: { min: 3, max: 5 },
  },
  // 卓越档（Opus 5.5，站长 12-20）：只决定统稿 / 派生 / 审校 / 顾问；分段读档仍固定 FlashX → GLM 5.4，故段切参数与另两档相同。
  [KNOWLEDGE_CARD_DISTILL_MODEL_OPUS55]: {
    chunkThreshold: envNum("KNOWLEDGE_CARD_DISTILL_GLM_CHUNK_THRESHOLD", 24_000, 6_000, 60_000),
    chunkChars: envNum("KNOWLEDGE_CARD_DISTILL_GLM_CHUNK_CHARS", 24_000, 4_000, 48_000),
    concurrency: envNum("KNOWLEDGE_CARD_DISTILL_GLM_CONCURRENCY", 4, 1, 8),
    // GLM 5.3 恒开思考关不掉，档位只有 low/high/max 真正生效：用户令 high
    effortChunk: envStr("KNOWLEDGE_CARD_DISTILL_GLM_EFFORT_CHUNK", "high"),
    effortFinal: envStr("KNOWLEDGE_CARD_DISTILL_GLM_EFFORT_FINAL", "high"),
    requestTimeoutMs: envNum("KNOWLEDGE_CARD_DISTILL_GLM_TIMEOUT_MS", 240_000, 60_000, 480_000),
    // 2026-10-13：每段隔 20 秒重试 4 次
    chunkRetries: envNum("KNOWLEDGE_CARD_DISTILL_GLM_CHUNK_RETRIES", KNOWLEDGE_CARD_CHAIN_RETRY_ROUNDS, 0, 4),
    minSectionsPerChunk: envNum("KNOWLEDGE_CARD_DISTILL_GLM_MIN_SECTIONS", 3, 2, 24),
    refineMaxChars: envNum("KNOWLEDGE_CARD_DISTILL_GLM_REFINE_MAX_CHARS", 48_000, 0, 200_000),
    bulletsPerSection: { min: 3, max: 5 },
  },
};

export function knowledgeCardDistillProfile(
  modelName: KnowledgeCardDistillModelId,
): KnowledgeCardDistillProfile {
  return DISTILL_PROFILES[resolveKnowledgeCardDistillModel(modelName)];
}

/**
 * 超过此长度改走后台任务（前端轮询进度）：
 * 十余段串行要数分钟，压在一个同步 HTTP 里会被网关掐断，且已跑完的段全丢。
 * 约 3 万字以下仍同步直出（探针：Sol 2.5 万字 3 段约 194s），省去轮询。
 */
export function shouldRunKnowledgeCardDistillAsync(textLength: number): boolean {
  const threshold = envNum("KNOWLEDGE_CARD_DISTILL_ASYNC_THRESHOLD", 30_000, 8_000, 200_000);
  return Math.max(0, Number(textLength) || 0) > threshold;
}

/** 预估分段数，供前端提示「约 N 段」。 */
export function estimateKnowledgeCardDistillChunks(
  modelName: KnowledgeCardDistillModelId,
  textLength: number,
): number {
  const profile = DISTILL_PROFILES[resolveKnowledgeCardDistillModel(modelName)];
  const n = Math.max(0, Number(textLength) || 0);
  if (n <= profile.chunkThreshold) return 1;
  return Math.max(1, Math.ceil(n / profile.chunkChars));
}

/** 多模态（含图 OCR）走 api.evolink.ai */
const EVOLINK_CHAT_URL = String(
  process.env.EVOLINK_CHAT_COMPLETIONS_URL ||
    (process.env.EVOLINK_API_BASE
      ? `${String(process.env.EVOLINK_API_BASE).replace(/\/$/, "")}/v1/chat/completions`
      : "") ||
    "https://api.evolink.ai/v1/chat/completions",
).trim();

/**
 * 纯文本长连接优先 direct（Evolink 文档：长文/长推理更稳，减少 CF 524）。
 * 有附图时仍走 api。
 */
const EVOLINK_DIRECT_CHAT_URL = String(
  process.env.EVOLINK_DIRECT_CHAT_COMPLETIONS_URL || "https://direct.evolink.ai/v1/chat/completions",
).trim();

/**
 * 目标 `##` 小节数。实现已挪到 shared，前端要用同一份来预估提炼后的页数
 * （「要不要提炼」的弹窗靠它算账），两边算法必须一致。
 */
export { suggestKnowledgeCardMinSections, distillOneChunkOrSkip, countMarkdownSections };

/** 默认的节内条数（各档按 profile 覆盖，见 `bulletsPerSection`） */
const DISTILL_DEFAULT_BULLETS = { min: 2, max: 4 } as const;

/**
 * 每小节要点条数与举例要求。
 *
 * 条数沿用 2026-06-27 定下的原始口径（详尽充实、宁详勿略、含定义/数字/方法/示例）；
 * 2026-08-05 曾被改成「有限要点 3–5 条 + 多留白」，与「详尽 + 条列 + 举例」相悖，已改回。
 * 区间按提炼档位取（轻量档抬高，避免它把每节压成三条干标题）。
 */
function distillSectionShape(bullets: { min: number; max: number }): string {
  return `每个 \`## 小节\` 内（**先图后文、图重于文**，2026-09-08 用户定案）：
   - 第一行写 \`图：<要画什么>\`——从「分式图解 / 流程链（A→B→C）/ 对比表 / 思维导图 / 指标图标组 / 结构示意」里选一种，写清画面元素与它们的关系（例：\`图：扶阳操五式分式图解，五个人物小图按站桩→抱球→和合→归真→打圈排成一行，各配一句动作要领\`）。这一行是给绘图模型的指令，不是正文。
   - 然后 **${bullets.min}–${bullets.max} 条**要点，**每条 ≤16 字**，是结论不是解释，读一句就懂；数字、步骤、条件放进要点或图里。
   - 该小节涉及方法/流程/判断标准时，其中一条以「例：」开头，≤16 字，引用原文真实例子，不许编造。
   - 小节标题本身就是这一节的结论（≤14 字）。**不要把原文句子换个说法铺开**；多维内容直接写成 Markdown 表格（表头清楚、每格一句短语）。`;
}

function resolveDistillBullets(modelName?: string | null): { min: number; max: number } {
  const profile = modelName
    ? DISTILL_PROFILES[modelName as KnowledgeCardDistillModelId]
    : undefined;
  // 完整版：内容靠表格/图表压实，要点条数与精华版同档（多出来的信息进表格，不进长列表）
  return profile?.bulletsPerSection ?? DISTILL_DEFAULT_BULLETS;
}

/** 模型旁白禁令：0908 探针里「第 17 页配对与前文冲突」「材料认为」这类审稿口吻被印上了卡片 */
const DISTILL_NO_META_ZH = `**不要写审稿旁白**：不得出现「材料认为 / 原文提到 / 第 N 页 / 与前文冲突 / 以前文为准 / 本段 / 以上」这类指向原稿或提炼过程的话；直接陈述知识本身。`;

export function buildDistillSystem(minSections: number, modelName?: string | null, docKeys?: string[], detailLevel?: KnowledgeCardDetailLevel): string {
  const bullets = resolveDistillBullets(modelName);
  const levelRule = detailLevel === "full"
    ? `\n0. **成稿档：完整版（第一重点 + 详细解说）**：本材料的每个章节、方法、表格/清单都要落进成稿，第一重点逐条给出详细解说（为什么、怎么做、什么条件下成立），次要内容也不因「取重点」被舍弃；数字、步骤、条件全部保留。**优先级**：要点条数仍按第 3 条（每条 ≤16 字、条数不超上限），装不下的信息**一律进 Markdown 表格或「图：」行**，不靠加长列表。**能表格化的一律表格化**：分类/对比/参数/时辰-经脉-做法这类多维内容写成 Markdown 表格（表头清楚、每格一句短语，不超过 6 列）；步骤/流程写成「A → B → C」一行流程链；同类清单合并成一张表而不是散成多节。表格承载信息量，小节数量不要为了铺开而增加。原文中已有的必要解说、适用条件、操作注意与例外另起独立普通段落，与图示/要点/表格之间空一行，供手册文字说明使用；不要把这些解释全部塞进「图：」行或表格，也不要重复已在图表中表达的信息，不编造原文没有的补白。`
    : `\n0. **成稿档：精华版（优先重点 + 简单解说）**：只取优先级最高的重点，每条配一句到位的简单解说（说清是什么、怎么用即可），不铺陈次要分支、不展开长论证；篇幅短、页数少是这档的目的。`;
  const refRule = docKeys?.length
    ? `\n7. **参考原页标记**：用户会附上原稿中版式有特色的页（表格、思维导图、分式图解、左右对比），每张图前都标了「原稿 docKey 第 N 页」。某小节的内容对应这些页时，在该小节末尾单独一行写标记，格式 \`${docKeys.map((k) => formatKnowledgeCardPageRef(k, [1])).join("\` 或 \`")}\`（docKey 照抄该图前标注的那个，页码写该图标注的真实页码，多页用逗号）。只能引用本次附带的图；没有对应参考页的小节不写标记；不得编造 docKey 或页码。`
    : `\n7. **没有原稿参考页时自己出表格**（0926 用户令）：本次没有附带值得重画的原稿页，凡是分类、对比、参数、时间线、步骤、优缺点这类有结构的内容，都由你整理成 Markdown 表格（表头清楚、每格一句短语、不超过 6 列）承载，不要散成长列表。`;
  return `你是知识卡片内容主编。任务：把用户提供的文稿/幻灯片抽字/图片 OCR 结果，提炼成可直接做「疏朗图文知识卡片」的简体中文 Markdown（读图 OCR 与提炼同时完成，不要只吐生文本）。

**目标**：让没读过原文的人在几分钟内读懂这份材料**讲了什么、关键结论是什么、怎么用**。${detailLevel === "full" ? "是**主要与次要重点全收**：宁多勿漏，用表格压实。" : "是**精华版：只提炼主要重点**，不是逐段搬运。"}

${KNOWLEDGE_PENDING_RESEARCH_INSTRUCTION}

硬性要求：${levelRule}
1. **抓主干**：优先保留核心论点、关键结论、可操作方法、决定性数据与对比、反直觉洞察。删掉铺垫、重复、寒暄、案例复述、广告水词、与主题无关的枝节。
2. 结构：以 \`# 总标题\` 开头（总标题要点出全文主旨，不是书名照抄），下文用 \`## 小节\` 承载重点；小节标题本身就是一句有信息量的判断，不用「概述 / 背景介绍」这类空标题。
3. ${distillSectionShape(bullets)}
4. **篇幅**：约 **${minSections}** 个 \`## 小节\`（可上下浮动 2 个）。宁可少而精，**禁止**为凑数把同一论点拆成多节，也禁止把整本压成两三节总括。
5. **不要**把原文长段落原样倒进输出；**不要**注水扩写；**不要**「首先其次综上所述」公文腔。
6. 只输出 Markdown 正文，不要 JSON、不要前言后记、不要解释你做了什么。
7. ${DISTILL_NO_META_ZH}\n${KNOWLEDGE_NARRATIVE_STYLE}${refRule.replace("\n7. ", "\n8. ")}`;
}

export type KnowledgeCardUploadFile = {
  /** 前端直传 GCS 后的对象地址（`gs://bucket/object`）；不论大小一律直传，不走 base64（媒体传输铁律） */
  gcsUri: string;
  mimeType: string;
  fileName?: string;
};

/** 主通道 EvoLink 或各档官方兜底任一可用即可发起。 */
function hasDistillGateway(modelName: KnowledgeCardDistillModelId): boolean {
  if (getEvolinkApiKey()) return true;
  return Boolean(officialFallbackKey(modelName));
}

/** 本业务的 OpenAI 兼容通道仅 OpenRouter 与 EvoLink（Vertex 另走 knowledgeVertexHydrogen）。 */
function officialFallbackKey(_modelName: KnowledgeCardDistillModelId): string {
  return getOpenRouterApiKey();
}

/** 2026-11-06 用户指定精确 1017 版本；历史档位 ID 与实际模型名分离。 */
const DEEPSEEK_EVOLINK_VISION_MODEL = envStr("KNOWLEDGE_CARD_DEEPSEEK_EVOLINK_VISION_MODEL", "deepseek-v4.1-flash-1017");
const DEEPSEEK_EVOLINK_TEXT_MODEL = envStr("KNOWLEDGE_CARD_DEEPSEEK_EVOLINK_MODEL", DEEPSEEK_EVOLINK_VISION_MODEL);
/** OpenRouter 同款（锁 DeepSeek 自营，见 openRouterProviderLockForTier）：一样图文同模型 */
const DEEPSEEK_OPENROUTER_TEXT_MODEL = envStr("KNOWLEDGE_CARD_DEEPSEEK_OPENROUTER_TEXT_MODEL", "deepseek/deepseek-v4.1-flash-1017");
const DEEPSEEK_OPENROUTER_VISION_MODEL = envStr("KNOWLEDGE_CARD_DEEPSEEK_OPENROUTER_VISION_MODEL", DEEPSEEK_OPENROUTER_TEXT_MODEL);
/** 0911 用户令：降档第一手换成 GLM 5.3 FlashX（原生视觉、图文都吃） */
// 读档要吃图：这里只能用 **Flash**（GLM 5.3 是纯长文本，不收图；两者不可混用）
const GLM_OPENROUTER_MODEL = envStr("KNOWLEDGE_CARD_GLM_OPENROUTER_MODEL", GLM_53_FLASHX_OPENROUTER_MODEL);
const GLM_EVOLINK_MODEL = envStr("KNOWLEDGE_CARD_GLM_EVOLINK_MODEL", GLM_53_FLASHX_EVOLINK_MODEL);
/** 2026-12-09：FlashX 失败后的接力与标准档统稿模型 GLM 5.4（吃图、1M 上下文、输出 ≤131,072） */
const GLM54_EVOLINK_MODEL_ID = envStr("KNOWLEDGE_CARD_GLM54_EVOLINK_MODEL", GLM_54_EVOLINK_MODEL);
const GLM54_OPENROUTER_MODEL_ID = envStr("KNOWLEDGE_CARD_GLM54_OPENROUTER_MODEL", GLM_54_OPENROUTER_MODEL);
/** GLM 官方输出上限 131,072（含思维链） */
const GLM_MAX_TOKENS = 131_072;
/**
 * 读档链温度（0911 用户拍板 0.7）：全链同一个值，免得换跳换出另一种文风。
 * 夹在 [0,1]（按四家里最窄的 GLM 取值域）；`|| 0.7` 会把合法的 0 吞掉，所以按 isFinite 判（复审 P2）。
 * 与本文件其它 env 常量一样在模块加载期求值，运行期改环境变量要重启才生效。
 */
const KNOWLEDGE_CARD_DISTILL_TEMPERATURE = (() => {
  const raw = Number(process.env.KNOWLEDGE_CARD_DISTILL_TEMPERATURE);
  return Number.isFinite(raw) ? Math.min(1, Math.max(0, raw)) : 0.7;
})();
const OPENROUTER_CHAT_URL = "https://openrouter.ai/api/v1/chat/completions";
function getOpenRouterApiKey(): string {
  return String(process.env.OPENROUTER_API_KEY || "").trim();
}

/**
 * DeepSeek 输出上限：思考 high 的推理 token 也计入 max_tokens（官方上限 384k），
 * 按正文上限翻倍留给思维链，避免正文被截成 finish_reason=length。
 */
function deepseekMaxTokens(bodyMax: number): number {
  return Math.min(bodyMax * 2, 384_000);
}

/** DeepSeek 思考档：官方只认 low/high/max；medium/xhigh 归到 high */
function deepseekReasoningEffort(effort: string): "low" | "high" | "max" {
  const e = String(effort || "").toLowerCase();
  if (e === "low") return "low";
  if (e === "max") return "max";
  return "high";
}

function isImageFile(mimeType: string, fileName?: string): boolean {
  const mime = String(mimeType || "").toLowerCase();
  const name = String(fileName || "").toLowerCase();
  return (
    mime.startsWith("image/") ||
    name.endsWith(".png") ||
    name.endsWith(".jpg") ||
    name.endsWith(".jpeg") ||
    name.endsWith(".webp")
  );
}

/** 抽文档文本；图片留给视觉 OCR，不在此解码为文字。 */
/**
 * 从 GCS 取回直传的文件（文档抽字用；图片不下载，直接签名给模型）。
 * 所有上传不论大小一律前端直传 GCS（0908 用户令；媒体传输铁律禁止 base64 塞请求体）。
 */
async function readGcsUploadBuffer(gcsUri: string, abortSignal?: AbortSignal): Promise<Buffer> {
  abortSignal?.throwIfAborted();
  const { signGsUriV4ReadUrl } = await import("./gcs.js");
  const url = await signGsUriV4ReadUrl(gcsUri, 3600);
  abortSignal?.throwIfAborted();
  const res = await fetch(url, { signal: abortSignal ? AbortSignal.any([abortSignal, AbortSignal.timeout(180_000)]) : AbortSignal.timeout(180_000) });
  if (!res.ok) throw new Error(`读取上传文件失败（${res.status}）`);
  return Buffer.from(await res.arrayBuffer());
}

export type KnowledgeCardExtractProgress = {
  stage: "converting" | "reading" | "selecting" | "rendering";
  done: number;
  total: number;
  fileName: string;
  /** 第几个文件 / 共几个（0-based），进度折算用，避免多文件时百分比倒退 */
  fileIndex: number;
  fileTotal: number;
};

export type KnowledgeCardExtractResult = {
  documentText: string;
  /** 只含没有逐页备料的文档（docx/pptx/无 userId 的 pdf）；分段时作为「补充文字」，避免与逐页正文重复提炼 */
  nonPageDocumentText: string;
  /** 用户上传图片的签名 https（GCS），喂模型读图 */
  imageUrls: string[];
  methods: string[];
  /** PDF / EPUB 逐页备料（含选中页图）；docx/pptx 只有文字 */
  documents: KnowledgeCardDocumentPageSet[];
  /** EPUB 转好的 PDF（0923 用户令：给下载按钮）；签名 https，7 天有效 */
  convertedPdfs?: KnowledgeCardConvertedPdf[];
};

export type { KnowledgeCardConvertedPdf } from "./knowledgeCardEpubPdfArchive.js";

function isPdfFile(mimeType: string, fileName?: string): boolean {
  return String(mimeType || "").toLowerCase() === "application/pdf" || String(fileName || "").toLowerCase().endsWith(".pdf");
}

/**
 * 抽文档文本 + 原稿逐页备料。
 * - 图片：留给视觉读图，不在此解码为文字；
 * - PDF：逐页文字 + 目录页扫读挑页 + 选中页渲染；
 * - EPUB：后台转 PDF 后同 PDF；
 * - docx/pptx：只抽文字。
 * `selectPages` 不传（或无 userId）时不做逐页备料，退回纯抽字。
 */
export async function extractKnowledgeCardUploads(
  files: KnowledgeCardUploadFile[],
  options: {
    userId?: number;
    abortSignal?: AbortSignal;
    selectPages?: (sheets: KnowledgeCardContactSheet[], pageCount: number) => Promise<KnowledgeCardPageSelection[]>;
    onProgress?: (p: KnowledgeCardExtractProgress) => void | Promise<void>;
    onReadingSource?: (sourceKey: string, parts: string[]) => Promise<void>;
    /** EPUB 一转完就回调（后面提炼失败也能下载转好的 PDF） */
    onConvertedPdf?: (all: KnowledgeCardConvertedPdf[]) => void | Promise<void>;
    /**
     * 手册读档的逐页备料缓存（用户级续做根）：按原文件字节 sha256 + 档位缓存 EPUB 转换、逐页文字、挑页与页图结果。
     * 同一任务被自动重排、或用户再提交同一份文件时，直接复用上次的原稿身份（docKey、参考页、分段），
     * 不重新转换、不重新挑页——已完成分段的身份因此与上次完全一致，零模型调用复用（不依赖 Chromium 输出是否确定）。
     */
    documentCache?: KnowledgeRouteEvidence;
    documentCacheModel?: string;
    /** 返回 false 时本文件备料不写缓存（挑页有失败组）；EPUB 降级为去图版本时同样不写。 */
    documentCacheEligible?: () => boolean;
  } = {},
): Promise<KnowledgeCardExtractResult> {
  const docParts: string[] = [];
  const nonPageParts: string[] = [];
  const imageUrls: string[] = [];
  const methods: string[] = [];
  const documents: KnowledgeCardDocumentPageSet[] = [];
  const convertedPdfs: KnowledgeCardConvertedPdf[] = [];
  const pagesEnabled = Boolean(options.selectPages && options.userId && options.userId > 0);
  const fileTotal = files.length;

  for (let fileIndex = 0; fileIndex < files.length; fileIndex++) {
    options.abortSignal?.throwIfAborted();
    const file = files[fileIndex]!;
    const name = String(file.fileName || "upload");
    const report = (stage: KnowledgeCardExtractProgress["stage"], done: number, total: number) =>
      options.onProgress?.({ stage, done, total, fileName: name, fileIndex, fileTotal });
    const gcsUri = String(file.gcsUri || "").trim();

    if (!gcsUri) {
      methods.push(`${name}:missing_gcs_uri`);
      continue;
    }
    if (isImageFile(file.mimeType, file.fileName)) {
      // 图片走视觉读图：签名 https 直接给模型，不下载不转 base64
      const { signGsUriV4ReadUrl } = await import("./gcs.js");
      imageUrls.push(signGsUriV4ReadUrl(gcsUri, 4 * 3600));
      methods.push(`${name}:image_vision_url`);
      continue;
    }

    let buffer: Buffer;
    try {
      buffer = await readGcsUploadBuffer(gcsUri, options.abortSignal);
      methods.push(`${name}:gcs_direct`);
    } catch (e) {
      options.abortSignal?.throwIfAborted();
      methods.push(`${name}:gcs_read_failed`);
      console.warn(`[knowledgeCardDistill] 取回文档失败 ${gcsUri}:`, e);
      continue;
    }
    if (!buffer.length) {
      methods.push(`${name}:empty`);
      continue;
    }

    const cacheKey = options.documentCache && pagesEnabled && (isEpubFile(file.mimeType, file.fileName) || isPdfFile(file.mimeType, file.fileName))
      ? `${options.documentCache.prefix}/documents/${KNOWLEDGE_DOCUMENT_CACHE_VERSION}-${createHash("sha256").update(buffer).digest("hex")}-${options.documentCacheModel || "default"}.json`
      : "";
    const cached = cacheKey ? await options.documentCache!.read(cacheKey).catch(() => null) : null;
    if (cached && cached.version === KNOWLEDGE_DOCUMENT_CACHE_VERSION && cached.set?.docKey && Array.isArray(cached.set.pages)) {
      const set = cached.set as KnowledgeCardDocumentPageSet;
      methods.push(...(Array.isArray(cached.methods) ? cached.methods : []), `${name}:document_pages_resumed`);
      const textReady = set.pages.map(p => p.text).filter(Boolean).join("\n\n").trim();
      if (textReady) await options.onReadingSource?.(`file-${fileIndex}:${set.docKey}`, splitSourceTextForDistill(textReady, 5999));
      // 转换后 PDF 的下载链接只有 7 天且用户下载后会删存档：回放时按对象地址重新签名，对象已不在则不回放。
      if (cached.convertedPdf) {
        const refreshed = await refreshConvertedPdfLink(cached.convertedPdf);
        if (refreshed) { convertedPdfs.push(refreshed); await options.onConvertedPdf?.(convertedPdfs.slice()); }
      }
      documents.push(set);
      if (textReady) docParts.push(`【文件·${name}】\n${textReady}`);
      continue;
    }
    const methodsBefore = methods.length;
    let archivedPdf: KnowledgeCardConvertedPdf | undefined;
    let epubStripped = false;
    let pdfBuffer: Buffer | null = null;
    let pdfDocKey: string | undefined;
    let mimeType = file.mimeType;
    if (isEpubFile(file.mimeType, file.fileName)) {
      await report("converting", 0, 1);
      const converted = await convertEpubToPdf(buffer, { abortSignal: options.abortSignal });
      pdfBuffer = converted.pdf;
      // 转换产物带当次时间戳：按去元数据后的内容定身份，同一本书再提交时页图与分段身份不变（可续做）
      pdfDocKey = knowledgeCardConvertedPdfKey(converted.pdf);
      mimeType = "application/pdf";
      epubStripped = converted.mode === "stripped";
      if (converted.mode === "stripped") {
        // 让用户知道哪几片的插图被剥了，不只藏在 methods 里
        methods.push(
          `${name}:notice:${converted.strippedShards.map((n) => converted.shardLabels[n - 1] || `第 ${n} 片`).join("；")} 插图过多导致转换崩溃，这几片已只保留文字重新转换（共 ${converted.shardCount} 片，${converted.images.stripped} 张插图未进知识卡）`,
        );
      }
      methods.push(
        `${name}:epub_to_pdf(${converted.chapterCount} chapters, images ${converted.images.total}/downscaled ${converted.images.downscaled}, shards ${converted.shardCount}${converted.mode === "stripped" ? `/stripped shards ${converted.strippedShards.join("+")} (${converted.images.stripped} images)` : ""})`,
      );
      await report("converting", 1, 1);
      if (options.userId && options.userId > 0) {
        const archived = await archiveConvertedEpubPdf({ pdf: converted.pdf, fileName: name, userId: options.userId, abortSignal: options.abortSignal });
        if (archived) {
          archivedPdf = archived;
          convertedPdfs.push(archived);
          await options.onConvertedPdf?.(convertedPdfs.slice());
        }
      }
    } else if (isPdfFile(file.mimeType, file.fileName)) {
      pdfBuffer = buffer;
    }

    if (pdfBuffer && pagesEnabled) {
      const set = await prepareKnowledgeCardDocumentPages({
        abortSignal: options.abortSignal,
        buffer: pdfBuffer,
        docKey: pdfDocKey,
        textCache: options.documentCache,
        existingSheets: options.documentCache ? async prefix => {
          const { listGcsObjectNamesByPrefix, getGcsBucketName, signGsUriV4ReadUrl } = await import("./gcs.js");
          const names = await listGcsObjectNamesByPrefix({ prefix, allPages: true });
          return new Map(names.map(name => {
            const gcsUri = `gs://${getGcsBucketName()}/${name}`;
            return [name, { gcsUri, url: signGsUriV4ReadUrl(gcsUri, 4 * 3600) }];
          }));
        } : undefined,
        fileName: name,
        userId: options.userId!,
        selectPages: options.selectPages!,
        onTextReady: async document => {
          const text = document.pages.map(p => p.text).filter(Boolean).join("\n\n").trim();
          if (text) await options.onReadingSource?.(`file-${fileIndex}:${document.docKey}`, splitSourceTextForDistill(text, 5999));
        },
        onProgress: async (stage, done, total) => {
          const mapped = stage === "text" ? "reading" : stage === "thumbs" ? "reading" : stage === "select" ? "selecting" : "rendering";
          await report(mapped, done, total);
        },
      });
      documents.push(set);
      // 残缺结果不固化：挑页有失败组、或 EPUB 有分片降级为去图版本时不写缓存；这种情况下本任务的原稿身份不保证可复用，
      // 由上层把本次失败判为「不自动续做」（见 knowledgeDistillRequeuePlan）。
      const cacheable = Boolean(cacheKey) && (options.documentCacheEligible?.() ?? true) && !epubStripped;
      if (cacheKey && !cacheable) {
        const store = knowledgeStructuredDistillContext.getStore();
        if (store) store.documentsResumable = false;
        methods.push(`${name}:document_pages_not_cached`);
      }
      if (cacheable) {
        // 只记本文件的转换/备料说明（notice 等），复用时原样回放；缓存失败不影响本次读档。
        await options.documentCache!.save(cacheKey, { version: KNOWLEDGE_DOCUMENT_CACHE_VERSION, set, methods: methods.slice(methodsBefore), ...(archivedPdf ? { convertedPdf: archivedPdf } : {}) })
          .catch(error => {
            const store = knowledgeStructuredDistillContext.getStore(); if (store) store.documentsResumable = false;
            console.warn(`[knowledgeCardDistill] 逐页备料缓存写入失败（不影响本次）：${String((error as Error)?.message || error).slice(0, 120)}`);
          });
      }
      const text = set.pages.map((pg) => pg.text).filter(Boolean).join("\n\n").trim();
      const ocrPages = set.pages.filter((pg) => pg.ocrImageUrl).length;
      if (text) {
        docParts.push(`【文件·${name}】\n${text}`);
        methods.push(`${name}:pdf_pages(${set.pageCount}p, ref ${set.selectedPages.length}p${ocrPages ? `, ocr ${ocrPages}p` : ""})`);
      } else if (ocrPages) {
        // 0926 扫描版：没有文字层，页图交给分段提炼读字（每次 8 页）
        methods.push(`${name}:pdf_scanned_ocr(${set.pageCount}p, ocr ${ocrPages}p, ref ${set.selectedPages.length}p)`);
      } else {
        methods.push(`${name}:pdf_pages_no_text`);
      }
      continue;
    }

    const extracted = await extractDocumentText({
      abortSignal: options.abortSignal,
      buffer: pdfBuffer || buffer,
      mimeType,
      fileName: pdfBuffer ? `${name}.pdf` : file.fileName,
    });
    if (extracted.text.trim()) {
      const part = `【文件·${name}】\n${extracted.text.trim()}`;
      await options.onReadingSource?.(`file-${fileIndex}`, splitSourceTextForDistill(part, 5999));
      docParts.push(part);
      nonPageParts.push(part);
      methods.push(`${name}:${extracted.method}`);
    } else {
      methods.push(`${name}:none`);
    }
  }

  return {
    documentText: docParts.join("\n\n").trim(),
    nonPageDocumentText: nonPageParts.join("\n\n").trim(),
    imageUrls,
    methods,
    documents,
    convertedPdfs,
  };
}

/** 长书分段提炼：按段落边界切开，避免 Evolink/OR 单请求 524。 */
export function splitSourceTextForDistill(text: string, chunkChars = 10_000): string[] {
  const s = String(text || "").trim();
  if (!s) return [];
  if (s.length <= chunkChars) return [s];
  const parts: string[] = [];
  let rest = s;
  while (rest.length > chunkChars) {
    const window = rest.slice(0, chunkChars);
    let cut = window.lastIndexOf("\n\n");
    if (cut < chunkChars * 0.45) cut = window.lastIndexOf("\n");
    if (cut < chunkChars * 0.45) cut = window.lastIndexOf("。");
    if (cut < chunkChars * 0.45) cut = chunkChars;
    const piece = rest.slice(0, cut + 1).trim();
    if (piece) parts.push(piece);
    rest = rest.slice(cut + 1).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

/** 合并多段提炼 Markdown：保留首个 # 标题，后续只拼 ## 小节。 */
export function mergeDistilledMarkdownChunks(parts: string[]): string {
  const cleaned = parts.map((p) => String(p || "").trim()).filter(Boolean);
  if (!cleaned.length) return "";
  if (cleaned.length === 1) return cleaned[0]!;

  let title = "";
  const sections: string[] = [];
  for (let i = 0; i < cleaned.length; i++) {
    const raw = cleaned[i]!;
    const lines = raw.split("\n");
    let bodyStart = 0;
    if (lines[0]?.match(/^#\s+/)) {
      if (!title) title = lines[0]!.trim();
      bodyStart = 1;
      while (bodyStart < lines.length && !lines[bodyStart]!.trim()) bodyStart++;
    }
    const body = lines.slice(bodyStart).join("\n").trim();
    if (body) sections.push(body);
  }
  const head = title || "# 知识要点";
  return [head, "", ...sections].join("\n").trim();
}

function isTimeoutUpstream(status: number, body: string): boolean {
  if (status === 524 || status === 504 || status === 408) return true;
  return /524:\s*A timeout|timeout occurred|Gateway Time-out|Cloudflare/i.test(String(body || ""));
}

/** 把非上游容量类的失败如实转成用户可读原因；含供应商/英文技术细节的只给通用说明，原文留在 cause 与日志。 */
export function knowledgeCardDistillFailure(message: string, cause?: unknown): Error {
  if (message === KNOWLEDGE_CARD_DISTILL_CAPACITY_MESSAGE || message === KNOWLEDGE_CARD_DISTILL_TIMEOUT_MESSAGE) return new Error(message, { cause });
  const technical = /https?:|[A-Za-z]{4,}|\{|\}/.test(message);
  const reason = technical ? "整理步骤内部出错，详情已记录" : message.slice(0, 120);
  return new Error(`读档整理未完成：${reason}。原文件已保留，可重新开始读档`, { cause });
}

function mapDistillUpstreamError(status: number, body: string): Error {
  const t = String(body || "");
  if (status === 402 || /insufficient|credit|余额|积分不足|quota/i.test(t)) {
    return new Error("提炼账户额度不足，请稍后重试或联系管理员");
  }
  /**
   * 404 的两种含义必须分开（终审 P2）：
   * 1) 「No endpoints found…」= 这一跳当下没有可用端点。锁了自营供应商（allow_fallbacks:false）时
   *    这是正常表现，连 OpenRouter 最常见的那句 "No endpoints found matching your data policy"
   *    说的也是**这家 OpenRouter 账号策略下选不出供应商**，换 EvoLink 这种另一家网关照样能跑。
   *    → 归可恢复，按链序换下一跳。
   * 2) 真正的安全/内容策略拒答（guardrail / moderation / flagged）= 换谁都一样，
   *    → 归确定性失败，isFatalDistillError 终止整链，不靠换供应商绕过。
   * 判定顺序：先认「No endpoints」，再认安全拒答；反过来会把第 1 种误判成第 2 种，
   * 首跳 404 就把六跳链掐死（这正是终审复现出来的 bug）。
   */
  if (status === 404 && /No endpoints/i.test(t)) {
    return new Error(KNOWLEDGE_CARD_DISTILL_CAPACITY_MESSAGE);
  }
  // 限定状态码（复审 P2）：不限定的话，429/503 的 body 里带上 "safety" 这类词
  // （上游文案、模型名、文档链接都可能带）就会误判成确定性拒答、整链终止
  if ((status === 400 || status === 403 || status === 404) && /guardrail|moderation|flagged|content policy|safety/i.test(t)) {
    return new Error("当前提炼通道不可用，请改用其他提炼档位后重试");
  }
  if (isTimeoutUpstream(status, t)) {
    return new Error(KNOWLEDGE_CARD_DISTILL_TIMEOUT_MESSAGE);
  }
  if (status === 429 || /rate.?limit/i.test(t)) {
    return new Error(KNOWLEDGE_CARD_DISTILL_CAPACITY_MESSAGE);
  }
  if (status >= 500) {
    return new Error(KNOWLEDGE_CARD_DISTILL_CAPACITY_MESSAGE);
  }
  return new Error(KNOWLEDGE_CARD_DISTILL_CAPACITY_MESSAGE);
}

function distillFetchTimeoutMs(
  modelName: KnowledgeCardDistillModelId,
  timeoutOverrideMs?: number,
): number {
  if (Number.isFinite(timeoutOverrideMs) && Number(timeoutOverrideMs) > 0) {
    // 调用方显式给的超时（最终统稿 15 分钟）优先于环境变量，允许超过默认 8 分钟上限
    return Math.min(Number(timeoutOverrideMs), 60 * 60_000);
  }
  const override = Number(process.env.KNOWLEDGE_CARD_DISTILL_TIMEOUT_MS);
  if (Number.isFinite(override) && override >= 60_000) return Math.min(override, 480_000);
  return DISTILL_PROFILES[resolveKnowledgeCardDistillModel(modelName)].requestTimeoutMs;
}

/**
 * 统稿比单段慢得多（输入是整本的提炼稿、输出还要重排全局），
 * 探针里 Kimi 用分段档超时会直接 abort，把 32 节的中间稿留给用户。
 */
function distillRefineTimeoutMs(_modelName: KnowledgeCardDistillModelId): number {
  // 0926 用户令：分组统稿 / 收紧节数单跳 10 分钟（旧 4 分钟 × 1.8 ≈ 7.2 分钟，0923 GLM 两家都超时）
  return KNOWLEDGE_CARD_REFINE_TIMEOUT_MS;
}

export const KNOWLEDGE_CARD_REFINE_TIMEOUT_MS = 10 * 60_000;

/** 统稿按档位：标准 GLM 5.4（EvoLink→OpenRouter）；优良 Hydrogen@Vertex，失败落 GLM 5.4；卓越 Opus 5.5@官方 → GLM 5.4 → Hydrogen@Vertex */
export function knowledgeCardRefineChain(modelName: KnowledgeCardDistillModelId | string | null | undefined): DistillChainStep[] {
  const resolved = resolveKnowledgeCardDistillModel(modelName);
  return filterDistillSteps(
    resolved === KNOWLEDGE_CARD_DISTILL_MODEL_OPUS55
      ? KNOWLEDGE_CARD_REFINE_EXCELLENT_ORDER
      : resolved === KNOWLEDGE_CARD_DISTILL_MODEL_HYDROGEN
        ? KNOWLEDGE_CARD_REFINE_PREMIUM_ORDER
        : KNOWLEDGE_CARD_REFINE_STANDARD_ORDER,
  );
}

function mapFetchAbortError(err: unknown): Error {
  if (isSseContentSafetyError(err)) throw err;
  const name = err instanceof Error ? err.name : "";
  const msg = err instanceof Error ? err.message : String(err);
  if (name === "TimeoutError" || name === "AbortError" || /aborted due to timeout|The operation was aborted/i.test(msg)) {
    return new Error(KNOWLEDGE_CARD_DISTILL_TIMEOUT_MESSAGE);
  }
  return err instanceof Error ? err : new Error(msg);
}

export type DistillPageImage = { docKey: string; pageNumber: number; url: string; reason?: string };

function buildDistillUserContent(params: {
  sourceText: string;
  imageUrls: string[];
  pageImages?: DistillPageImage[];
  /** 扫描页读字图（0926）：只读字，不打〔参考原页〕标记 */
  ocrImages?: DistillPageImage[];
  minSections: number;
  /** 本次只提炼整本中的一段（分段模式） */
  chunkLabel?: string;
}): Array<Record<string, unknown>> {
  const pageImages = params.pageImages || [];
  const ocrImages = params.ocrImages || [];
  const textBlock = [
    params.chunkLabel
      ? `本次只处理长文档的${params.chunkLabel}。只就本段内容**挑出最值得记住的重点**（约 ${params.minSections} 个 ## 小节），次要枝节可以整段舍弃；不要复述其它章节、不要写「本段/以上」这类过渡语，不要输出未经提炼的长原文：`
      : `请一次性完成：读文/读图 + 提炼。输出疏朗知识卡片 Markdown，约 ${params.minSections} 个 ## 小节，取重点、不要输出未经提炼的长原文：`,
    params.sourceText.trim() || "（无纯文本，请主要依据附图提炼）",
    params.imageUrls.length
      ? `\n附图 ${params.imageUrls.length} 张：请提取文字与图表要点，并入精华，去掉重复。`
      : "",
    ocrImages.length
      ? `\n扫描页 ${ocrImages.length} 张（原稿没有文字层，已标页码）：先识读页上文字当作本段原文，再按上面的要求提炼。广告页、版权页、出版信息、封面封底、空白页、与正文无关的单独插页一律跳过，不写进成稿。这些扫描页只用来读字，**不要**为它们写〔参考原页〕标记。`
      : "",
    pageImages.length
      ? `\n原稿参考页 ${pageImages.length} 张（已标页码）：这些页的版式结构有特色（表格/导图/分式图解/对比）。提炼对应知识点时保留其结构关系（表头与行列、导图分支、步骤顺序、对比两侧），并在对应小节末尾单独一行写 ${formatKnowledgeCardPageRef(pageImages[0]!.docKey, [pageImages[0]!.pageNumber])} 这种标记（页码写真实参考页，可写多页）。`
      : "",
  ]
    .filter(Boolean)
    .join("\n");

  const userContent: Array<Record<string, unknown>> = [{ type: "text", text: textBlock }];
  for (const url of params.imageUrls) {
    userContent.push({ type: "image_url", image_url: { url, detail: "high" } });
  }
  for (const page of ocrImages) {
    userContent.push({ type: "text", text: `【扫描页 第 ${page.pageNumber} 页（只读字）】` });
    userContent.push({ type: "image_url", image_url: { url: page.url, detail: "high" } });
  }
  for (const page of pageImages) {
    userContent.push({ type: "text", text: `【原稿 ${page.docKey} 第 ${page.pageNumber} 页${page.reason ? `：${page.reason}` : ""}】` });
    userContent.push({ type: "image_url", image_url: { url: page.url, detail: "high" } });
  }
  return userContent;
}

type DistillGateway = KnowledgeCardGatewayStep["gateway"] | "openai_official";
/**
 * 2026-12-09 站长裁定：glm=GLM 5.3 FlashX（分段读档主跳）；glm54=GLM 5.4；hydrogen=Gemini 4 Hydrogen（只走 Vertex）；
 * 12-20 加 opus55=Claude Opus 5.5（只走 Anthropic 官方，卓越档统稿 / 派生）。
 * deepseek 只剩挑参考页在用。
 */
export type DistillTier = KnowledgeCardGatewayStep["tier"];
export type DistillChainStep = KnowledgeCardGatewayStep;
/** 分段读档：两档都固定 FlashX（EvoLink→OpenRouter），失败切 GLM 5.4（EvoLink→OpenRouter）；顺序真源在 knowledgeCardGatewayOrder */
export const KNOWLEDGE_CARD_READING_ORDER: readonly DistillChainStep[] = KNOWLEDGE_CARD_CHUNK_READ_ORDER;
/**
 * 统稿 / 派生按档位（真源 knowledgeCardTierOrderForModel）。Vertex 的 Hydrogen→Neon→Carbon 由
 * callKnowledgeVertexGeminiChain 在一跳内走完，这里把三个 Vertex 跳收成一跳，避免整条 Gemini 链被重复打三遍。
 */
function refineOrderForModel(modelName: string): DistillChainStep[] {
  let vertexSeen = false;
  const out: DistillChainStep[] = [];
  for (const step of knowledgeCardTierOrderForModel(modelName)) {
    if (step.gateway === "vertex") {
      if (vertexSeen) continue;
      vertexSeen = true;
      out.push({ gateway: "vertex", tier: "hydrogen" });
    } else out.push(step);
  }
  return out;
}
export const KNOWLEDGE_CARD_REFINE_STANDARD_ORDER: readonly DistillChainStep[] = refineOrderForModel(KNOWLEDGE_CARD_DISTILL_MODEL_GLM54);
export const KNOWLEDGE_CARD_REFINE_PREMIUM_ORDER: readonly DistillChainStep[] = refineOrderForModel(KNOWLEDGE_CARD_DISTILL_MODEL_HYDROGEN);
/** 卓越档：Opus 5.5@官方 → GLM 5.4（EvoLink → OpenRouter）→ Vertex Gemini 链（一跳） */
export const KNOWLEDGE_CARD_REFINE_EXCELLENT_ORDER: readonly DistillChainStep[] = refineOrderForModel(KNOWLEDGE_CARD_DISTILL_MODEL_OPUS55);
function distillConfiguredGateways(): Record<KnowledgeCardGatewayStep["gateway"], boolean> {
  return {
    evolink: Boolean(getEvolinkApiKey()),
    openrouter: Boolean(getOpenRouterApiKey()),
    vertex: knowledgeHydrogenConfigured(),
    anthropic: claudeOpusConfigured(),
  };
}
function filterDistillSteps(order: readonly DistillChainStep[]): DistillChainStep[] {
  const configured = distillConfiguredGateways();
  return order.filter((s) => configured[s.gateway]);
}
/** 并行双工位：同模型内按 primary 首发，模型之间顺序不变（分流，不是回退序） */
export function distillChainForPrimary(order: readonly DistillChainStep[], primary: "openrouter" | "evolink"): DistillChainStep[] {
  const tiers = Array.from(new Set(order.map((step) => step.tier)));
  return tiers.flatMap((tier) => {
    const steps = order.filter((step) => step.tier === tier);
    return [...steps.filter((step) => step.gateway === primary), ...steps.filter((step) => step.gateway !== primary)];
  });
}

/**
 * 读档鏈的一跳：网关 + 该跳真正执行的模型档。顺序唯一定义在 knowledgeCardGatewayOrder.ts，
 * 这里只按已配置钥匙过滤（0911 终审第五条：三条链共用同一份顺序）。
 */
export type DistillGatewayStep = DistillChainStep;

function gatewayLabel(g: DistillGateway, tier?: DistillTier): string {
  const base = g === "evolink" ? "EvoLink" : g === "openai_official" ? "OpenAI 官方" : g === "openrouter" ? "OpenRouter" : g === "anthropic" ? "Anthropic 官方" : "Vertex";
  return tier ? `${base}(${tier === "glm" ? "GLM FlashX" : tier === "glm54" ? "GLM 5.4" : tier === "hydrogen" ? "Hydrogen" : tier === "neon" ? "Neon" : tier === "carbon" ? "Carbon" : tier === "opus55" ? "Opus 5.5" : "DeepSeek"})` : base;
}

/**
 * 单通道一次请求（OpenAI 兼容 chat/completions）。
 * - EvoLink：有图走 api、纯文本走 direct（降 524）；DeepSeek 走 Vision 版真实 id，`thinking` 开 + 档位 high；
 * - OpenRouter：`reasoning.effort`，GLM / DeepSeek 各锁自营；
 * - Vertex：Gemini 链（见 invokeDistillViaHydrogen）；
 * - Anthropic 官方：卓越档 Opus 5.5（见 invokeDistillViaOpus）；
 * - OpenAI 官方：仅历史 Sol 路径保留，档位表里已无 Sol。
 */
async function invokeDistillViaGateway(params: {
  gateway: DistillGateway;
  /** 该跳的模型档（见 DistillGatewayStep）；缺省按 modelName 推 */
  tier?: DistillTier;
  /** 用户点「终止」时 abort：在途请求立刻断 */
  abortSignal?: AbortSignal;
  /** 输出最短字数（默认 20）；JSON 任务（挑页）传小值，别把合法空表当算力异常 */
  minOutputChars?: number;
  sourceText: string;
  imageUrls: string[];
  pageImages?: DistillPageImage[];
  ocrImages?: DistillPageImage[];
  modelName: KnowledgeCardDistillModelId;
  minSections: number;
  effort: string;
  chunkLabel?: string;
  systemOverride?: string;
  timeoutMs?: number;
  docKeys?: string[];
  detailLevel?: KnowledgeCardDetailLevel;
  /** 覆盖默认输出上限（最终统稿用） */
  maxTokens?: number;
  /**
   * JSON 模式（挑页用）：OpenRouter 跳带 response_format json_object。
   * 0923 实测：选 GLM 时挑页走本通用通道，无 JSON 约束，GLM 两家都回提炼稿而非挑页 JSON。
   * 只加 OpenRouter 的 GLM / DeepSeek 跳：锁定的 Z.AI、DeepSeek 自营均支持 response_format（公开 endpoints 核过；
   * Z.AI 不支持 structured_outputs，所以用 json_object 不用 json_schema strict）。EvoLink 未核不加。
   */
  jsonObject?: boolean;
  /**
   * 0926 用户令：挑页等非提炼任务的用户消息不套提炼外壳（「请一次性完成：读文/读图 + 提炼…」）。
   * 实测 GLM 两家被外壳带偏，把挑页答成提炼稿；与 DeepSeek 挑页专链一样只发原话 + 图。
   */
  plainUserContent?: boolean;
  /**
   * 心跳规则（站长 2026-11-14，挑页用）：两项都给时本跳不设固定总时长，改为
   * 等响应头或读流连续 idleTimeoutMs 无字节、或只收到保活（无实质增量）keepaliveOnlyTimeoutMs 即判本跳失败换下一跳（与 knowledgePublicationRoutes 同口径）。
   * 不给时行为不变（固定总时长 distillFetchTimeoutMs）。
   */
  keepaliveOnlyTimeoutMs?: number;
  idleTimeoutMs?: number;
}): Promise<string> {
  const userContent: Array<Record<string, unknown>> = params.plainUserContent
    ? [
        { type: "text", text: params.sourceText },
        ...params.imageUrls.map((url) => ({ type: "image_url", image_url: { url, detail: "high" } })),
      ]
    : buildDistillUserContent(params);
  const hasImages = params.imageUrls.length > 0 || (params.pageImages?.length ?? 0) > 0 || (params.ocrImages?.length ?? 0) > 0;
  // 这一跳实际执行的模型档：链里给了就用链里的；没给（旧调用/测试）按请求档位
  // 没给（旧调用/测试）＝分段读档主跳 FlashX（2026-12-09：DeepSeek 退出读档）
  const tier: DistillTier = params.tier ?? "glm";
  const body: Record<string, unknown> = {
    /**
     * 占位而已：下面每条网关分支都会按 (gateway, tier) 覆盖成该家真实的模型 id。
     * `params.modelName` 是**档位 id**（下拉选单、计费与 receipt 用），不是任何一家的模型名——
     * 0911 实弹教训：档位 id 叫 deepseek-v4.1-flash，而我们这把 EvoLink 钥匙只有 deepseek-v4-flash，
     * 每个分支必须选择对应供应商的模型；合法模型可能与档位同名，不能只比较字符串。
     */
    model: params.modelName,
    /**
     * 0911 用户令：读档链温度 0.7。
     * 之前这里**一个温度都没发**——省略这个键等于落到供应商默认（GLM 官方默认 1.0），
     * 提炼这种「照着原稿压实」的活跑在 1.0 上会自由发挥（漫剧学习链 0830 也踩过同一脚，
     * 那边的结论就是「永远显式发温度」）。
     */
    temperature: KNOWLEDGE_CARD_DISTILL_TEMPERATURE,
    messages: [
      {
        role: "system",
        content: params.systemOverride || buildDistillSystem(params.minSections, params.modelName, params.docKeys, params.detailLevel),
      },
      { role: "user", content: userContent },
    ],
  };
  if (params.gateway === "anthropic" || tier === "opus55") {
    return invokeDistillViaOpus(params, body);
  }
  if (params.gateway === "vertex" || tier === "hydrogen" || tier === "neon" || tier === "carbon") {
    return invokeDistillViaHydrogen(params, body, hasImages);
  }
  let url: string;
  let key: string;
  if (params.gateway === "evolink") {
    key = getEvolinkApiKey();
    url = hasImages ? EVOLINK_CHAT_URL : EVOLINK_DIRECT_CHAT_URL;
    if (tier === "glm54") {
      // GLM 5.4：恒开思考；reasoning_effort 不传按 max 计费 → 显式传（low/high/max），不发 thinking 开关
      body.model = GLM54_EVOLINK_MODEL_ID;
      body.reasoning_effort = glm53ReasoningEffort(params.effort);
      body.max_tokens = Math.min(params.maxTokens ?? DISTILL_MAX_TOKENS, GLM_MAX_TOKENS);
    } else if (tier === "glm") {
      // EvoLink GLM 5.3 Flash：恒开思考（关不掉），reasoning_effort 只有 low/high/max 真正生效；
      // 原生视觉，图文一条模型吃下（带图仍走 api.evolink.ai）
      body.model = GLM_EVOLINK_MODEL;
      body.reasoning_effort = glm53ReasoningEffort(params.effort);
      body.max_tokens = Math.min(params.maxTokens ?? DISTILL_MAX_TOKENS, GLM_MAX_TOKENS);
    } else {
      body.model = hasImages ? DEEPSEEK_EVOLINK_VISION_MODEL : DEEPSEEK_EVOLINK_TEXT_MODEL;
      // 带图走 api.evolink.ai（direct 只给纯文本）。按 hasImages 判，不按模型名——
      // V4.1 起文本与视觉是同一个 id，比名字会把纯文本请求也推去多模态端点（审查建议）。
      // 上面 url 已按 hasImages 选好，这里不再二次改写。
      // DeepSeek 官方：thinking 只开关，档位是顶层 reasoning_effort（low/high/max）
      body.thinking = { type: "enabled" };
      body.reasoning_effort = deepseekReasoningEffort(params.effort);
      body.max_tokens = deepseekMaxTokens(params.maxTokens ?? DISTILL_MAX_TOKENS);
    }
  } else if (params.gateway === "openai_official") {
    key = getOfficialOpenAiApiKey();
    url = OPENAI_OFFICIAL_CHAT_COMPLETIONS_URL;
    body.reasoning_effort = params.effort;
    body.max_completion_tokens = params.maxTokens ?? DISTILL_MAX_TOKENS;
  } else if (params.gateway === "openrouter") {
    key = getOpenRouterApiKey();
    url = OPENROUTER_CHAT_URL;
    body.model =
      tier === "glm54"
          ? GLM54_OPENROUTER_MODEL_ID
        : tier === "glm"
          ? GLM_OPENROUTER_MODEL
          : hasImages
            ? DEEPSEEK_OPENROUTER_VISION_MODEL
            : DEEPSEEK_OPENROUTER_TEXT_MODEL;
    // OpenRouter 的 DeepSeek / GLM 跳各锁各的自营，不落到转售方（0911 用户令）
    const providerLock = tier === "glm54" ? { ...OPENROUTER_GLM_PROVIDER_LOCK } : openRouterProviderLockForTier(tier);
    if (providerLock) body.provider = providerLock;
    if (params.jsonObject) body.response_format = { type: "json_object" };
    // 档位按 tier 各自映射：GLM 只认 low/high/max（medium 会被静默降级），DeepSeek 走自己的表
    body.reasoning = { effort: tier === "glm" || tier === "glm54" ? glm53ReasoningEffort(params.effort) : deepseekReasoningEffort(params.effort) };
    // 审查 P1：降档跳（GLM）不能沿用 DeepSeek 的翻倍逻辑——统稿 120k×2=240k 超其输出上限，
    // 兜底末跳会确定性 400
    body.max_tokens =
      tier === "deepseek"
        ? deepseekMaxTokens(params.maxTokens ?? DISTILL_MAX_TOKENS)
        : Math.min(params.maxTokens ?? DISTILL_MAX_TOKENS, GLM_MAX_TOKENS);
  } else {
    throw new Error(`提炼通道未配置（${gatewayLabel(params.gateway)}），请稍后重试`);
  }
  if (!key) throw new Error(`提炼通道未配置（${gatewayLabel(params.gateway)}），请稍后重试`);
  // GLM 的档位 id 与 EvoLink 真实模型名可以合法同名，不能据此判定未接线。
  // 0911 用户令：全链流式。非流式时长输入 + 强制思考的首字节会撞 Cloudflare ~100 秒与
  // undici 写死的 300 秒 headersTimeout（漫剧学习链 0830 实弹），开流后两个计时器都不触发。
  body.stream = true;
  body.stream_options = { include_usage: true };

  let res: Response;
  // 单次统稿可达 15 分钟，超过卡死阈值：请求在途也按分钟 touch 心跳，别把自己判死
  const inflightBeat = setInterval(() => touchKnowledgeCardDistillActivity(), 60_000);
  let raw: string;
  // 心跳模式（见 keepaliveOnlyTimeoutMs）：本跳自己的中断器；它触发的中断按「本跳无数据」失败换跳，不当作用户取消。
  const heartbeat = params.keepaliveOnlyTimeoutMs !== undefined && params.idleTimeoutMs !== undefined
    ? { keepaliveOnlyMs: params.keepaliveOnlyTimeoutMs, idleMs: params.idleTimeoutMs, hop: new AbortController(), cause: "" as "" | "headers" | "keepalive_only" }
    : undefined;
  let keepaliveWatch: ReturnType<typeof setInterval> | undefined;
  try {
    const headerTimer = heartbeat ? setTimeout(() => { heartbeat.cause = "headers"; heartbeat.hop.abort(); }, heartbeat.idleMs) : undefined;
    try {
      res = await fetch(url, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        // 终止信号与超时合并：用户点停要立刻断在途请求，超时保护同时保留（心跳模式不设固定总时长）
        signal: heartbeat
          ? (params.abortSignal ? AbortSignal.any([params.abortSignal, heartbeat.hop.signal]) : heartbeat.hop.signal)
          : params.abortSignal
            ? AbortSignal.any([params.abortSignal, AbortSignal.timeout(distillFetchTimeoutMs(params.modelName, params.timeoutMs))])
            : AbortSignal.timeout(distillFetchTimeoutMs(params.modelName, params.timeoutMs)),
        body: JSON.stringify(body),
      });
    } finally { if (headerTimer) clearTimeout(headerTimer); }
    if (heartbeat && res.ok && isSseResponse(res) && res.body) {
      let lastSubstantiveAt = Date.now();
      keepaliveWatch = setInterval(() => {
        if (Date.now() - lastSubstantiveAt >= heartbeat.keepaliveOnlyMs) { heartbeat.cause = "keepalive_only"; heartbeat.hop.abort(); }
      }, Math.max(1_000, Math.min(15_000, Math.floor(heartbeat.keepaliveOnlyMs / 10))));
      raw = await readGlmSseStream(res.body, undefined, {
        strictCompletion: true, idleTimeoutMs: heartbeat.idleMs, idleRejectBeforeCancel: true,
        onSubstantiveDelta: () => { lastSubstantiveAt = Date.now(); },
      });
    } else
    // 按**响应类型**决定读法：上游忽略 stream 直接回 JSON 时用 SSE 读取器会读出空正文
    // 先看状态码再决定读法（复审 P2）：上游用 text/event-stream 回非 200 时，
    // strict 会先抛断流错误，mapDistillUpstreamError 根本轮不到——402「额度不足」
    // 这种确定性失败会被当可恢复，白烧完整条链还叠上重试细切。
    // 严格完整性：断流（error 帧 / 畸形帧 / 没有结束帧）一律判本跳失败换下一家，
    // 不把半截正文当成稿（终审 P1）
    raw = res.ok && isSseResponse(res) && res.body
      ? await readGlmSseStream(res.body, undefined, { strictCompletion: true })
      : await res.text();
  } catch (err) {
    // 本跳心跳中断（用户未取消）：普通失败，由链换下一跳；文案不含取消字样。
    if (heartbeat?.cause && !params.abortSignal?.aborted) {
      throw new Error(heartbeat.cause === "keepalive_only"
        ? `上游 ${Math.round(heartbeat.keepaliveOnlyMs / 1000)} 秒只有保活无实质内容，判本跳失败并切下一跳`
        : `上游 ${Math.round(heartbeat.idleMs / 1000)} 秒未返回响应头，判本跳失败并切下一跳`);
    }
    throw mapFetchAbortError(err);
  } finally {
    clearInterval(inflightBeat);
    if (keepaliveWatch) clearInterval(keepaliveWatch);
  }
  if (!res.ok) {
    console.warn(
      `[knowledgeCardDistill] ${gatewayLabel(params.gateway, tier)} ${String(body.model || params.modelName)} HTTP ${res.status}: ${raw.slice(0, 400)}`,
    );
    throw mapDistillUpstreamError(res.status, raw);
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    if (isTimeoutUpstream(res.status, raw)) throw new Error(KNOWLEDGE_CARD_DISTILL_TIMEOUT_MESSAGE);
    throw new Error(KNOWLEDGE_CARD_DISTILL_CAPACITY_MESSAGE);
  }
  const finish = String(
    (json as { choices?: Array<{ finish_reason?: string | null }> })?.choices?.[0]?.finish_reason || "",
  );
  assertSseContentSafety(finish);
  // 截断不当成功：半截稿会顺利通过下游长度检查并照常收费
  if (finish === "length" || finish === "max_tokens") throw new Error(KNOWLEDGE_CARD_DISTILL_TIMEOUT_MESSAGE);
  const out = extractFirstChoicePlainText(json as Parameters<typeof extractFirstChoicePlainText>[0]).trim();
  // 正文默认 20 字下限；挑页这类 JSON 任务由调用方降门槛——合法的 {"pages":[]} 只有 13 字（终审第五条）
  const minOut = params.minOutputChars ?? 20;
  if (!out || out.length < minOut) {
    throw new Error(KNOWLEDGE_CARD_DISTILL_CAPACITY_MESSAGE);
  }
  return out;
}

/**
 * 优良档统稿一跳：Vertex Gemini 链 Hydrogen→Neon→Carbon（15:35Z 追加裁定），全失败才由外层链落 GLM 5.4。输出上限 65,536（思考计入），请求更大时按上限发、不硬送；
 * 打不通由链落 GLM 5.4。图片按 https 地址转 fileData。
 */
async function invokeDistillViaHydrogen(
  params: Parameters<typeof invokeDistillViaGateway>[0],
  body: Record<string, unknown>,
  hasImages: boolean,
): Promise<string> {
  const messages = body.messages as Array<{ role: string; content: unknown }>;
  const system = String(messages[0]?.content || "");
  const userContent = messages[1]?.content;
  const parts: KnowledgeHydrogenPart[] = [];
  for (const item of Array.isArray(userContent) ? userContent : [{ type: "text", text: String(userContent || "") }]) {
    const entry = item as { type?: string; text?: string; image_url?: { url?: string } };
    if (entry.type === "image_url" && entry.image_url?.url) {
      parts.push({ fileData: { fileUri: entry.image_url.url, mimeType: "image/jpeg" } });
    } else if (typeof entry.text === "string" && entry.text) {
      parts.push({ text: entry.text });
    }
  }
  void hasImages;
  const effort = String(params.effort || "").toLowerCase();
  const inflightBeat = setInterval(() => touchKnowledgeCardDistillActivity(), 60_000);
  try {
    const result = await callKnowledgeVertexGeminiChain({
      systemInstruction: system,
      contents: [{ role: "user", parts }],
      maxOutputTokens: Math.min(params.maxTokens ?? DISTILL_MAX_TOKENS, KNOWLEDGE_HYDROGEN_MAX_OUTPUT_TOKENS),
      temperature: KNOWLEDGE_CARD_DISTILL_TEMPERATURE,
      thinkingLevel: effort === "low" ? "LOW" : "HIGH",
      ...(params.jsonObject ? { responseMimeType: "application/json" as const } : {}),
      signal: params.abortSignal,
      timeoutMs: distillFetchTimeoutMs(params.modelName, params.timeoutMs),
    });
    const finish = String(result.finishReason || "").toUpperCase();
    if (finish === "SAFETY" || finish === "PROHIBITED_CONTENT" || finish === "BLOCKLIST") assertSseContentSafety("content_filter");
    // 截断不当成功
    if (finish === "MAX_TOKENS") throw new Error(KNOWLEDGE_CARD_DISTILL_TIMEOUT_MESSAGE);
    const out = result.text.trim();
    if (!out || out.length < (params.minOutputChars ?? 20)) throw new Error(KNOWLEDGE_CARD_DISTILL_CAPACITY_MESSAGE);
    // 如实记录实际成功的型号（Hydrogen / Neon / Carbon），不一律记成 Hydrogen
    console.info(`[knowledgeCardDistill] Vertex 实际成功型号 ${result.model}；尝试 ${result.attempts.map((a) => `${a.model}:${a.ok ? "ok" : a.status ?? "err"}`).join(" → ")}`);
    return out;
  } catch (err) {
    if (isSseContentSafetyError(err)) throw err;
    if (isKnowledgeCardCancelledError(err, params.abortSignal)) throw err;
    // Vertex 失败一律按可恢复处理，交给链落 GLM 5.4（不把上游原文拼进 message）
    console.warn(`[knowledgeCardDistill] Vertex Gemini 链（Hydrogen→Neon→Carbon）全失败，落 GLM 5.4：${String(err instanceof Error ? err.message : err).slice(0, 160)}`);
    throw new Error(KNOWLEDGE_CARD_DISTILL_CAPACITY_MESSAGE);
  } finally {
    clearInterval(inflightBeat);
  }
}

/**
 * 卓越档统稿 / 派生一跳：Opus 5.5 官方（站长 12-20）。request / raw / parsed 在解析前永久落 GCS（见 knowledgeClaudeOpusHop）；
 * 不发温度（Opus 不收）；JSON 模式只靠提示词约束；stop_reason=max_tokens 判截断失败。失败一律按可恢复处理，交给链落 GLM 5.4 → Hydrogen。
 */
async function invokeDistillViaOpus(
  params: Parameters<typeof invokeDistillViaGateway>[0],
  body: Record<string, unknown>,
): Promise<string> {
  const messages = body.messages as Array<{ role: string; content: unknown }>;
  const system = String(messages[0]?.content || "");
  const userContent = messages[1]?.content;
  const user: Array<{ type: "text"; text: string } | { type: "image_url"; image_url: { url: string; detail: "high" } }> = [];
  for (const item of Array.isArray(userContent) ? userContent : [{ type: "text", text: String(userContent || "") }]) {
    const entry = item as { type?: string; text?: string; image_url?: { url?: string } };
    if (entry.type === "image_url" && entry.image_url?.url) user.push({ type: "image_url", image_url: { url: entry.image_url.url, detail: "high" } });
    else if (typeof entry.text === "string" && entry.text) user.push({ type: "text", text: entry.text });
  }
  const effort = String(params.effort || "").toLowerCase();
  const inflightBeat = setInterval(() => touchKnowledgeCardDistillActivity(), 60_000);
  try {
    const result = await callKnowledgeOpusHop({
      area: "distill",
      system,
      user,
      maxTokens: Math.min(params.maxTokens ?? DISTILL_MAX_TOKENS, CLAUDE_OPUS_MAX_OUTPUT_TOKENS),
      effort: effort === "low" ? "low" : effort === "medium" ? "medium" : "high",
      jsonOnly: params.jsonObject === true,
      signal: params.abortSignal,
      timeoutMs: distillFetchTimeoutMs(params.modelName, params.timeoutMs),
    });
    const out = result.text.trim();
    if (!out || out.length < (params.minOutputChars ?? 20)) throw new Error(KNOWLEDGE_CARD_DISTILL_CAPACITY_MESSAGE);
    return out;
  } catch (err) {
    if (isKnowledgeCardCancelledError(err, params.abortSignal)) throw err;
    // Opus 失败（含截断、拒答、限流）一律交给链落 GLM 5.4 → Hydrogen（不把上游原文拼进 message）
    console.warn(`[knowledgeCardDistill] Opus 5.5 失败，落 GLM 5.4：${String(err instanceof Error ? err.message : err).slice(0, 160)}`);
    throw new Error(KNOWLEDGE_CARD_DISTILL_CAPACITY_MESSAGE);
  } finally {
    clearInterval(inflightBeat);
  }
}

/**
 * 分段读档链（2026-12-09 站长裁定）：两档都固定 FlashX（EvoLink→OpenRouter）→ GLM 5.4（EvoLink→OpenRouter）。
 * 档位只决定统稿 / 派生（见 knowledgeCardRefineChain）。并行双工位时 OpenRouter 工位以 distillChainForPrimary(…, "openrouter") 首发。
 */
export function distillGatewayChain(_modelName?: KnowledgeCardDistillModelId | string | null): DistillChainStep[] {
  return filterDistillSteps(KNOWLEDGE_CARD_READING_ORDER);
}

/** 测试可注入的单通道执行器 */
let distillGatewayInvoker = invokeDistillViaGateway;
export function __setKnowledgeCardDistillGatewayInvokerForTest(
  fn: typeof invokeDistillViaGateway | null,
): void {
  distillGatewayInvoker = fn || invokeDistillViaGateway;
}

export async function invokeDistillLlm(params: {
  sourceText: string;
  imageUrls: string[];
  pageImages?: DistillPageImage[];
  /** 扫描页读字图（0926） */
  ocrImages?: DistillPageImage[];
  modelName: KnowledgeCardDistillModelId;
  minSections: number;
  effort: string;
  chunkLabel?: string;
  systemOverride?: string;
  timeoutMs?: number;
  docKeys?: string[];
  detailLevel?: KnowledgeCardDetailLevel;
  /**
   * 内容校验：返回非空字符串＝这家网关回的是坏内容（比如 233 万字稿子只回 103 字），
   * 按失败处理换下一家。0910 事故：EvoLink 回坏内容算「成功」，OpenAI 官方根本没被试到。
   */
  validate?: (text: string) => string | null;
  /** 覆盖默认输出上限（最终统稿用） */
  maxTokens?: number;
  /** 输出最短字数（透传单跳；挑页 JSON 传小值） */
  minOutputChars?: number;
  /** 用户点「终止」时 abort：在途请求立刻断 */
  abortSignal?: AbortSignal;
  /** 覆盖链序（统稿按档位、挑页按 GLM→DeepSeek 等） */
  chainOverride?: readonly DistillChainStep[];
  /**
   * 整链重试开关（默认开）。分段提炼自己在「每一段」这层隔 20 秒重试 4 次，传 false 关掉这层，
   * 避免两层相乘（0923 用户拍板：只放一层）。
   */
  chainRetry?: boolean;
  /** 挑页 JSON 模式，透传到单跳（见 invokeDistillViaGateway） */
  jsonObject?: boolean;
  /** 不套提炼外壳（挑页用，见 invokeDistillViaGateway） */
  plainUserContent?: boolean;
  /** 按心跳换跳、不设固定总时长（挑页用，两项须同时给；见 invokeDistillViaGateway） */
  keepaliveOnlyTimeoutMs?: number;
  idleTimeoutMs?: number;
}): Promise<string> {
  if (knowledgeStructuredDistillContext.getStore() && !params.plainUserContent) return invokeKnowledgeStructuredDistill(params);
  if (params.chainRetry === false) return invokeDistillChainOnce(params);
  // 0923 用户令：整条通道链都失败（模型服务异常）隔 20 秒重跑，最多 4 次，不直接报到前端
  return retryKnowledgeCardChain(() => invokeDistillChainOnce(params), {
    label: "knowledgeCardDistill",
    abortSignal: params.abortSignal,
    isRetryable: (err) => {
      if (isKnowledgeCardCancelledError(err, params.abortSignal) || isSseContentSafetyError(err)) return false;
      // 额度/配置/安全拒答等确定性失败：重试也一样
      return isSseIncompleteStreamError(err) || !isFatalDistillError(err);
    },
  });
}

async function invokeDistillChainOnce(params: Parameters<typeof invokeDistillLlm>[0]): Promise<string> {
  const chain = params.chainOverride ? filterDistillSteps(params.chainOverride) : distillGatewayChain(params.modelName);
  if (!chain.length) throw new Error("提炼通道未配置，请稍后重试");
  let lastError: Error | null = null;
  for (let i = 0; i < chain.length; i++) {
    // 进网关之前先看有没有被叫停（复审 P1：已取消的信号进主路，以前仍会打一枪）
    params.abortSignal?.throwIfAborted();
    const step = chain[i]!;
    touchKnowledgeCardDistillActivity();
    const hopStartedAt = Date.now();
    try {
      const out = await distillGatewayInvoker({ ...params, gateway: step.gateway, tier: step.tier, modelName: params.modelName });
      const problem = params.validate?.(out);
      if (problem) throw new Error(`坏输出：${problem}`);
      // 0926 用户令：每跳成功记路由与用时，超时等参数按实测定，不靠猜
      console.info(
        `[knowledgeCardDistill] 成功 ${gatewayLabel(step.gateway, step.tier)} 用时 ${Math.round((Date.now() - hopStartedAt) / 1000)}s` +
          `${params.chunkLabel ? ` · ${params.chunkLabel}` : ""}` +
          `${params.ocrImages?.length ? ` · 读字图 ${params.ocrImages.length}` : ""}${params.pageImages?.length ? ` · 参考图 ${params.pageImages.length}` : ""}` +
          `${i > 0 ? ` · 第 ${i + 1} 跳` : ""}`,
      );
      return out;
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      // 用户终止：立刻收口，不再换下一跳
      if (isKnowledgeCardCancelledError(err, params.abortSignal)) throw lastError;
      if (isSseContentSafetyError(err)) throw err;
      // 流没跑完＝本跳不可用，恒可恢复：先短路，别让上游原文落进下面的文本正则（复审 P1）
      if (!isSseIncompleteStreamError(err)) {
        // 额度/配置/安全拒答等确定性失败不换通道（换了也一样，还可能双花）
        if (isFatalDistillError(lastError) && !/未配置/.test(lastError.message)) throw lastError;
      }
      if (i < chain.length - 1) {
        const next = chain[i + 1]!;
        console.warn(
          `[knowledgeCardDistill] ${gatewayLabel(step.gateway, step.tier)} 失败 → 改走 ${gatewayLabel(next.gateway, next.tier)}：${lastError.message.slice(0, 160)}`,
        );
      }
    }
  }
  throw lastError || new Error(KNOWLEDGE_CARD_DISTILL_CAPACITY_MESSAGE);
}

/**
 * 用户点了终止（或外部 abort）：这不是「这家挂了」，绝不能当成换跳理由——
 * 否则一次取消会把六跳全试一遍、每跳还退避重试，最后报「算力紧张」，
 * 既慢又误导（0911 回归测试抓到）。
 */
export function isKnowledgeCardCancelledError(err: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) return true;
  const e = err as { name?: string; message?: string } | null;
  if (e?.name === "AbortError") return true;
  return /停止读档|已取消|The operation was aborted/i.test(String(e?.message || ""));
}

/** 提炼无法靠重试救回的错（额度/配置/通道），不必再退避。 */
function isFatalDistillError(error: unknown): boolean {
  if (isSseContentSafetyError(error)) return true;
  const message = error instanceof Error ? error.message : String(error);
  // 401/403/安全拒答/未配置是确定性失败：重试+递归细切只会放大请求量。
  // 注意：这把尺子只量**我们自己造的**错误文案；上游原文一律不许拼进 message（复审 P1）。
  return /额度不足|通道不可用|未配置|请先输入|未能从文件|HTTP 40[13]|安全分类器拒答|内容被安全策略拦截/.test(message);
}


/**
 * 单段提炼：失败退避重试，仍失败则把该段对半细切分别提再拼。
 * 用户口径：个别失败的重新提炼，然后合并写框（不接受半途整批废）。
 */
async function distillOneChunkWithRetry(params: {
  /** 用户点「终止」：在途请求立刻断 */
  abortSignal?: AbortSignal;
  chunk: string;
  imageUrls: string[];
  pageImages?: DistillPageImage[];
  /** 扫描页读字图（0926） */
  ocrImages?: DistillPageImage[];
  modelName: KnowledgeCardDistillModelId;
  minSections: number;
  chunkLabel: string;
  retries: number;
  effort: string;
  docKeys?: string[];
  detailLevel?: KnowledgeCardDetailLevel;
  /** 这一段走哪条路（0923 双路由）：不传＝默认链序（OpenRouter 先） */
  chainOverride?: readonly DistillChainStep[];
}): Promise<string> {
  let lastError: Error | null = null;
  for (let attempt = 0; attempt <= params.retries; attempt++) {
    try {
      return await invokeDistillLlm({
        // 重试放在本层（隔 20 秒 × 4 次），整链那层关掉，不叠加
        chainRetry: false,
        chainOverride: params.chainOverride,
        // 读图段 6 分钟（0926 用户令）；纯文字段不传，走 profile 默认
        ...(params.ocrImages?.length ? { timeoutMs: KNOWLEDGE_CARD_OCR_CHUNK_TIMEOUT_MS } : {}),
        abortSignal: params.abortSignal,
        sourceText: params.chunk,
        imageUrls: params.imageUrls,
        pageImages: params.pageImages,
        ocrImages: params.ocrImages,
        modelName: params.modelName,
        minSections: params.minSections,
        effort: params.effort,
        chunkLabel: params.chunkLabel,
        docKeys: params.docKeys,
        detailLevel: params.detailLevel,
      });
    } catch (err) {
      if (knowledgeStructuredDistillContext.getStore()) throw err;
      lastError = err instanceof Error ? err : new Error(String(err));
      // 用户终止：不退避、不细切，直接收口
      if (isKnowledgeCardCancelledError(err, params.abortSignal)) throw lastError;
      if (isSseContentSafetyError(err)) throw err;
      if (!isSseIncompleteStreamError(lastError) && isFatalDistillError(lastError)) throw lastError;
      console.warn(
        `[knowledgeCardDistill] ${params.chunkLabel} attempt ${attempt + 1}/${params.retries + 1} failed: ${lastError.message.slice(0, 160)}`,
      );
      // 0923 用户令：隔 20 秒重试（原 2 秒、4 秒递增作废）；间隔按调用时读，测试可置 0
      const backoffMs = Number(process.env.KNOWLEDGE_CARD_DISTILL_RETRY_BACKOFF_MS);
      const wait = Number.isFinite(backoffMs) && backoffMs >= 0 ? backoffMs : KNOWLEDGE_CARD_CHAIN_RETRY_DELAY_MS;
      if (attempt < params.retries && wait > 0) {
        // 等待期间刷心跳、可被终止打断
        touchKnowledgeCardDistillActivity();
        await waitAbortable(wait, params.abortSignal);
        touchKnowledgeCardDistillActivity();
      }
    }
  }

  // 四次重试用尽即记录失败，不再递归细切绕过重试上限。
  throw lastError || new Error(KNOWLEDGE_CARD_DISTILL_TIMEOUT_MESSAGE);
}

/**
 * 单段重试 + 细切都失败后不再拖垮整本：该段落成一段占位说明进正文，并发提醒让用户知道哪段没提到。
 * 致命错误（额度/通道/拒答）照旧整本失败——那不是「一段抽风」而是全书都过不去。
 * 0910 一本 1957 页的书上百段，任何一段模型返回垃圾就整本作废，用户只看到「算力紧张」。
 */
/**
 * 分段结果：成功才带正文。
 * 审查 P1：上一版把「未能提炼」占位当正文返回，15 段全失败也能拼出「成稿」并照常分页出图。
 * 失败必须是结构化记录，不进正文，也不参与字数/内容门槛。
 */
export type DistillChunkResult =
  | { ok: true; markdown: string }
  | { ok: false; whereZh: string; reasonZh: string };

async function distillOneChunkOrSkip(
  onNotice: ((noticeZh: string) => void) | undefined,
  totalChunks: number,
  idx: number,
  label: string,
  run: () => Promise<string>,
): Promise<DistillChunkResult> {
  try {
    const markdown = String(await run() || "").trim();
    if (!markdown) {
      const where = `第 ${idx + 1}/${totalChunks} 段（${label}）`;
      onNotice?.(`${where}提炼返回空稿已跳过，这一段内容不在本次知识卡里`);
      return { ok: false, whereZh: where, reasonZh: "模型返回空稿" };
    }
    return { ok: true, markdown };
  } catch (err) {
    if (knowledgeStructuredDistillContext.getStore()) throw err;
    const message = err instanceof Error ? err.message : String(err);
    // 用户终止不能被「跳过该段」吞掉：整本立刻停
    if (isKnowledgeCardCancelledError(err)) throw err;
    if (isSseContentSafetyError(err)) throw err;
    if (!isSseIncompleteStreamError(err) && isFatalDistillError(err)) throw err;
    const where = `第 ${idx + 1}/${totalChunks} 段（${label}）`;
    console.warn(`[knowledgeCardDistill] ${where} 重试与细切后仍失败，跳过该段：${message.slice(0, 160)}`);
    onNotice?.(`${where}提炼失败已跳过（${message.slice(0, 60)}），这一段内容不在本次知识卡里`);
    return { ok: false, whereZh: where, reasonZh: message.slice(0, 120) };
  }
}

/** 全部分段都失败时抛这个：调用方按失败结算，不许当成稿往下走 */
export const KNOWLEDGE_CARD_ALL_CHUNKS_FAILED_MESSAGE =
  "全部分段都没能提炼成功（模型连续返回异常），本次未产出知识卡稿；请稍后重试或换文件";

type RefineStage = "group" | "final" | "tighten";

function buildRefineSystemBody(
  minSections: number,
  stage: RefineStage,
  currentSections?: number,
  modelName?: string | null,
  detailLevel?: KnowledgeCardDetailLevel,
): string {
  const bullets = resolveDistillBullets(modelName);
  if (detailLevel === "full" && stage !== "tighten") {
    // 完整版：只去重、理主线，不压缩（0908 探针 79 节被压到 60 节、字数少四成，用户判「比纯文字还少」）
    return `你是知识卡片内容主编。下面这份 Markdown 由同一份长文档**分段提炼后机械拼接**而成，段与段之间可能重复、粒度不齐、缺少全局主线。请把它整理成一份连贯的**完整版**知识卡片 Markdown。

硬性要求：
1. **不压缩**：这是完整版，内容要完整。只合并**讲同一件事**的重复小节，其余小节全部保留；合并后总节数不少于 ${Math.max(2, Math.floor((currentSections || minSections) * 0.9))} 个 \`## 小节\`（当前 ${currentSections || "?"} 个）。
2. **不删要点，但要压实**：每节的要点、数字、步骤、条件、例子一条不少；合并小节时把两边要点合在一起，不挑选。能表格化的一律改成 Markdown 表格（分类/对比/参数/时辰-经脉-做法等多维内容），步骤写成「A → B → C」流程链，同类清单并成一张表；用表格承载而不是拉长列表。
3. **理主线**：\`# 总标题\` 点出主旨，小节按「是什么 → 为什么 → 怎么做 → 边界与例外」之类的自然顺序重排，读下来是一条线。
4. ${distillSectionShape(bullets)}
5. 去掉分段痕迹：「本段 / 以上 / 续上」这类过渡语、重复标题、空节。${DISTILL_NO_META_ZH}
6. 已有的「〔参考原页 …〕」标记随所属小节保留（合并小节时把页码合到一行），不要新造、不要丢。
7. 原稿已有的独立解说、适用条件、注意与例外保留为独立普通段落，与图示/要点/表格之间空一行；不得全部并入「图：」行或表格，不重复已有图表内容，不编造补白。
8. 只输出 Markdown 正文，不要前言后记、不要解释取舍过程。`;
  }
  if (stage === "tighten") {
    return `你是知识卡片内容主编。下面这份知识卡片 Markdown **小节太多了**${
      currentSections ? `（当前 ${currentSections} 个 \`##\` 小节）` : ""
    }，读者会读不完，等于回去读原文。

请重写成 **${minSections} 个 \`## 小节\`**（这是硬指标，最多 ${minSections + 2} 个）。

怎么删：
1. 把讲同一主题的多个小节**合并成一节**，标题取信息量最大的那句，正文只留最强的要点与例子。
2. 删掉枝节、重复举例、只在局部成立的细节、可由其它小节推出的内容。
3. 保住全局主线：\`# 总标题\` 点出主旨，小节按「是什么 → 为什么 → 怎么做 → 边界与例外」之类的自然顺序排列。
4. ${distillSectionShape(bullets)}
5. 已有的「〔参考原页 …〕」标记随所属小节保留（合并小节时把页码合到一行），不要新造、不要丢。
6. 只输出 Markdown 正文，不要前言后记、不要解释你删了什么。`;
  }

  const head =
    stage === "final"
      ? `你是知识卡片内容主编。下面这份 Markdown 由同一份长文档**分段提炼后机械拼接**而成，段与段之间重复、粒度不齐、缺少全局主线。请把它**精选统稿**成一份连贯的疏朗知识卡片 Markdown。

这一步是**取舍**，不是誊抄：读者要靠这份卡片在几分钟内读懂整份文档讲了什么、关键结论是什么、怎么用。`
      : `你是知识卡片内容主编。下面这份 Markdown 是一份长文档若干相邻章节的提炼稿拼接，小节偏多、粒度不齐、彼此重复。请**合并同类、只留最值得记住的重点**，压缩成更少的小节，供后续统稿使用。`;

  const mainline =
    stage === "final"
      ? `1. **先定主线**：判断全文真正的核心论点，用 \`# 总标题\` 点出主旨，再按「是什么 → 为什么 → 怎么做 → 边界与例外」之类的自然顺序重排小节，读下来是一条线，不是小节堆叠。`
      : `1. **同类合并**：把讲同一件事的小节并成一节（标题取信息量最大的写法），不同主题不要硬凑；本轮不必追求全局主线，但节内必须自洽。`;

  return `${head}

硬性要求：
${mainline}
2. **精选到 ${minSections} 个 \`## 小节\`**（硬指标，最多 ${minSections + 2} 个）：合并同义小节，删掉枝节、重复举例、只在原文局部成立的细节。**删内容是本步的职责**，不要为了「不丢东西」而堆节。
3. ${distillSectionShape(bullets)}
4. 小节标题写成有信息量的一句判断，不要「概述 / 其他 / 补充」这类空标题。
5. 去掉分段痕迹：「本段 / 以上 / 续上」这类过渡语、重复标题、空节。${DISTILL_NO_META_ZH}
6. 已有的「〔参考原页 …〕」标记随所属小节保留（合并小节时把页码合到一行），不要新造、不要丢。
7. 只输出 Markdown 正文，不要前言后记、不要解释取舍过程。`;
}

export function buildRefineSystem(...args: Parameters<typeof buildRefineSystemBody>): string {
  return buildRefineSystemBody(...args) + '\n' + KNOWLEDGE_PENDING_RESEARCH_INSTRUCTION;
}

/** 统稿要求大幅精选，只在「结构崩塌」时才回退输入稿。 */
function refinedOutputLooksBroken(refined: string, minSections: number, inputSections?: number): boolean {
  const body = refined.trim();
  if (body.length < 400) return true;
  const sections = (body.match(/^##\s+\S/gm) || []).length;
  // 完整版目标节数大（68–96），阈值同时受输入稿节数约束，正常压缩不会被误判为崩塌
  const byTarget = Math.floor(minSections / 2);
  const byInput = Number.isFinite(inputSections) && (inputSections as number) > 0 ? Math.floor((inputSections as number) * 0.3) : byTarget;
  return sections < Math.max(2, Math.min(byTarget, byInput));
}

function countMarkdownSections(md: string): number {
  return (md.match(/^##\s+\S/gm) || []).length;
}

/**
 * 按 `##` 边界把提炼稿分成 groupCount 组（组内保持原顺序，长度尽量均匀）。
 * 用于统稿前的中间归并：一次喂不完就分组各自压缩。
 */
function groupMarkdownSections(md: string, groupCount: number): string[] {
  const lines = md.split(/\r?\n/);
  const starts: number[] = [];
  lines.forEach((l, i) => {
    if (/^##\s+\S/.test(l.trim())) starts.push(i);
  });
  if (starts.length < 2 || groupCount < 2) return [md];

  const blocks = starts.map((start, idx) =>
    lines.slice(start, idx + 1 < starts.length ? starts[idx + 1] : lines.length).join("\n").trim(),
  );
  const groups = Math.min(groupCount, blocks.length);
  const per = Math.ceil(blocks.length / groups);
  const out: string[] = [];
  for (let i = 0; i < blocks.length; i += per) {
    out.push(blocks.slice(i, i + per).join("\n\n").trim());
  }
  return out.filter(Boolean);
}

/** 单次统稿；失败或结构崩塌则原样退回输入，绝不因这一步丢掉已提炼内容。 */
async function refineOnce(params: {
  body: string;
  modelName: KnowledgeCardDistillModelId;
  minSections: number;
  stage: RefineStage;
  detailLevel?: KnowledgeCardDetailLevel;
  /** 用户点「终止」：统稿这步也要能立刻断 */
  abortSignal?: AbortSignal;
}): Promise<string> {
  params = { ...params, modelName: resolveKnowledgeCardDistillModel(params.modelName) };
  const profile = DISTILL_PROFILES[params.modelName];
  try {
    const refined = await invokeDistillLlm({
      abortSignal: params.abortSignal,
      sourceText: params.body,
      imageUrls: [],
      modelName: params.modelName,
      minSections: params.minSections,
      // 只有定全局主线的 final 值得顶档；分组压缩与收紧节数用分段档，否则又撞超时
      effort: params.stage === "final" ? profile.effortFinal : profile.effortChunk,
      systemOverride: buildRefineSystem(
        params.minSections,
        params.stage,
        countMarkdownSections(params.body),
        params.modelName,
        params.detailLevel,
      ),
      timeoutMs: params.stage === "final" ? DISTILL_FINAL_REFINE_TIMEOUT_MS : distillRefineTimeoutMs(params.modelName),
      chainOverride: knowledgeCardRefineChain(params.modelName),
      maxTokens: params.stage === "final" ? DISTILL_FINAL_MAX_TOKENS : undefined,
      // 坏内容当失败换下一家网关，而不是在这里默默保留原稿
      validate: (text) =>
        refinedOutputLooksBroken(text, params.minSections, countMarkdownSections(params.body))
          ? `${params.body.length} 字只回 ${text.trim().length} 字 / ${countMarkdownSections(text)} 节`
          : null,
    });
    return preserveKnowledgePendingResearch(params.body, refined);
  } catch (err) {
    if (knowledgeStructuredDistillContext.getStore()) throw err;
    // 复审 P1：取消必须先判。否则统稿期间点停 → 这里「保留输入稿」→ prepare 一路返回成功，
    // 用户点了终止，服务层却交了一份稿
    if (isKnowledgeCardCancelledError(err, params.abortSignal)) throw err;
    if (isSseContentSafetyError(err)) throw err;
    console.warn(
      `[knowledgeCardDistill] refine(${params.stage}) failed, keep input: ${(err instanceof Error ? err.message : String(err)).slice(0, 160)}`,
    );
    return params.body;
  }
}

/** 统稿最多归并层数：每层把小节数压掉一半左右，三层足够把上百节收到目标区间。 */
const DISTILL_REDUCE_MAX_DEPTH = 3;
/** 统稿后仍超标时最多再压几轮（探针：Kimi 一次统稿只肯降到 41 节） */
const DISTILL_TIGHTEN_MAX_ROUNDS = 2;

/**
 * 树形归并统稿（用户 2026-08-05：可以浓缩重排，但不能出 68 页）。
 *
 * 旧实现「合并稿超过 refineMaxChars 就跳过统稿」会把拼接稿原样吐给用户
 * （旧探针：14 段 × 4 节 = 56 节 → 56 页，等于看原书）。
 * 现在改为：喂不下就按 `##` 分组各自压缩，逐层收敛，最后必定做一次全局统稿。
 */
async function refineMergedDistill(params: {
  /** 用户点「终止」：统稿各轮都要能立刻断 */
  abortSignal?: AbortSignal;
  merged: string;
  modelName: KnowledgeCardDistillModelId;
  minSections: number;
  detailLevel?: KnowledgeCardDetailLevel;
}): Promise<string> {
  params = { ...params, modelName: resolveKnowledgeCardDistillModel(params.modelName) };
  const profile = DISTILL_PROFILES[params.modelName];
  let current = params.merged.trim();
  if (!current) return current;

  /**
   * 只按**字数**决定要不要先分组压一层：
   * 节数超标由后面的收紧轮解决，比多烧一整层归并快得多
   * （探针：Kimi 57 节能一次统稿到 28 节，先分组反而白等两层超时、多花约 10 分钟）。
   */
  const fitsOnePass = () =>
    profile.refineMaxChars <= 0 || current.length <= profile.refineMaxChars;

  for (let depth = 0; depth < DISTILL_REDUCE_MAX_DEPTH && !fitsOnePass(); depth += 1) {
    const sectionsBefore = countMarkdownSections(current);
    const byChars =
      profile.refineMaxChars > 0 ? Math.ceil(current.length / profile.refineMaxChars) : 1;
    const bySections = Math.ceil(sectionsBefore / (params.minSections * 2));
    const groups = groupMarkdownSections(current, Math.max(2, byChars, bySections));
    if (groups.length < 2) break;

    // 每组留出四成冗余，把最终取舍留给最后一次全局统稿
    const perGroupTarget = Math.max(3, Math.ceil((params.minSections * 1.4) / groups.length));
    console.info(
      `[knowledgeCardDistill] reduce depth=${depth} ${countMarkdownSections(current)} sections / ` +
        `${current.length} chars → ${groups.length} groups × ~${perGroupTarget} sections`,
    );

    const reduced: string[] = new Array(groups.length);
    // 2026-11-08：整层一轮发完（按组数动态并发，≤通道上限），不再按固定 4 组一轮串行等最慢的一组。
    await knowledgePooled(groups.length, async (idx) => {
      reduced[idx] = await refineOnce({
        abortSignal: params.abortSignal,
        body: groups[idx]!,
        modelName: params.modelName,
        minSections: perGroupTarget,
        stage: "group",
        detailLevel: params.detailLevel,
      });
    });
    const next = mergeDistilledMarkdownChunks(reduced);
    const sectionsAfter = countMarkdownSections(next);
    current = next;
    // 这一层没把节数压下来（模型不服从或整层降级退回）→ 别再空转烧一层，交给收紧轮
    if (sectionsAfter > sectionsBefore * 0.9) {
      console.info(
        `[knowledgeCardDistill] reduce stalled at ${sectionsAfter} sections (was ${sectionsBefore}), stop reducing`,
      );
      break;
    }
  }

  // 归并停滞但稿子仍远超一次能喂的长度（0910：23 万字 / 581 节）：不整段硬送，
  // 按目标节数强制分组收紧，每组只留自己该占的份额，直到能一次喂下或分组无效
  // 完整版是真源，不做「按份额砍节」的强制收紧（那是精华版派生的活）；只对精华版做
  for (let round = 0; params.detailLevel !== "full" && round < DISTILL_REDUCE_MAX_DEPTH && !fitsOnePass(); round += 1) {
    const sectionsBefore = countMarkdownSections(current);
    const groups = groupMarkdownSections(current, Math.max(2, Math.ceil(current.length / Math.max(1, profile.refineMaxChars))));
    if (groups.length < 2) break;
    const perGroupTarget = Math.max(2, Math.ceil(params.minSections / groups.length));
    console.info(
      `[knowledgeCardDistill] forced tighten round=${round} ${sectionsBefore} sections / ${current.length} chars → ${groups.length} groups × ${perGroupTarget} sections`,
    );
    const tightened: string[] = new Array(groups.length);
    await knowledgePooled(groups.length, async (idx) => {
      tightened[idx] = await refineOnce({
        abortSignal: params.abortSignal,
        body: groups[idx]!,
        modelName: params.modelName,
        minSections: perGroupTarget,
        stage: "tighten",
        detailLevel: params.detailLevel,
      });
    });
    const next = mergeDistilledMarkdownChunks(tightened);
    if (next.length >= current.length * 0.95) {
      console.info(`[knowledgeCardDistill] forced tighten stalled (${current.length} → ${next.length} chars), stop`);
      current = next.length < current.length ? next : current;
      break;
    }
    current = next;
  }

  // 完整版且仍喂不下：不整段硬送去改写（改写只会削真源），直接保留归并结果
  let final = params.detailLevel === "full" && !fitsOnePass()
    ? current
    : await refineOnce({
    abortSignal: params.abortSignal,
    body: current,
    modelName: params.modelName,
    // 完整版：目标节数不低于合并稿节数（统稿不压缩）
    minSections: params.detailLevel === "full" ? Math.max(params.minSections, countMarkdownSections(current)) : params.minSections,
    stage: "final",
    detailLevel: params.detailLevel,
  });
  // 有些模型一次统稿只肯降一点（探针：Kimi 36 → 41 节）。超标就再压，压不动即停，不空烧。
  // 完整版要的是完整覆盖，不做收紧轮（统稿只负责去重复、理主线）
  const hardCap = params.detailLevel === "full" ? Number.MAX_SAFE_INTEGER : Math.ceil(params.minSections * 1.35);
  for (let round = 0; round < DISTILL_TIGHTEN_MAX_ROUNDS; round += 1) {
    const before = countMarkdownSections(final);
    if (before <= hardCap) break;
    console.info(
      `[knowledgeCardDistill] tighten round ${round + 1}: ${before} sections > cap ${hardCap}`,
    );
    const tightened = await refineOnce({
      abortSignal: params.abortSignal,
      body: final,
      modelName: params.modelName,
      minSections: params.minSections,
      stage: "tighten",
      detailLevel: params.detailLevel,
    });
    if (countMarkdownSections(tightened) >= before) break;
    final = tightened;
  }

  console.info(
    `[knowledgeCardDistill] refined ${params.merged.length} chars / ` +
      `${countMarkdownSections(params.merged)} sections → ${final.length} chars / ` +
      `${countMarkdownSections(final)} sections (target ${params.minSections})`,
  );
  return final;
}

export type KnowledgeCardDistillProgress = {
  doneChunks: number;
  totalChunks: number;
  phase: "distilling" | "refining";
};

type DistillChunk = { imageUrls?: string[]; text: string; pageImages: DistillPageImage[]; ocrImages: DistillPageImage[]; label: string };

/**
 * 按页对齐分段：同一段里的文字与被选中的参考页图来自同一段页码，
 * 模型看得到图的同时也看得到该页文字，才能写出准确的「参考原页」标记。
 */
/** 单个请求最多挂几张参考页图（图多字少的书不把整本页图塞进一个请求） */
export const DISTILL_MAX_PAGE_IMAGES_PER_CALL = Math.min(
  Math.max(Number(process.env.KNOWLEDGE_CARD_DISTILL_MAX_PAGE_IMAGES) || 8, 2),
  24,
);

export function buildPageAlignedChunks(
  documents: KnowledgeCardDocumentPageSet[],
  extraText: string,
  chunkChars: number,
  maxImagesPerChunk: number = DISTILL_MAX_PAGE_IMAGES_PER_CALL,
): DistillChunk[] {
  const chunks: DistillChunk[] = [];
  let current: { parts: string[]; chars: number; images: DistillPageImage[]; ocr: DistillPageImage[]; from: string } | null = null;
  const flush = () => {
    if (!current) return;
    const text = current.parts.join("\n\n").trim();
    if (text || current.images.length || current.ocr.length) chunks.push({ text, pageImages: current.images, ocrImages: current.ocr, label: current.from });
    current = null;
  };
  for (const doc of documents) {
    for (const page of doc.pages) {
      const text = page.text ? `【${doc.fileName} 第 ${page.pageNumber} 页】\n${page.text}` : "";
      // 参考页图与扫描读字图合计不超过一次请求的上限（0926 用户定 8 页）
      const pageHasImage = Boolean(page.imageUrl || page.ocrImageUrl);
      const imagesNow = current ? current.images.length + current.ocr.length : 0;
      const overflowByChars = current && current.chars + text.length > chunkChars && (current.chars > 0 || imagesNow > 0);
      const overflowByImages = current && pageHasImage && imagesNow >= maxImagesPerChunk;
      if (overflowByChars || overflowByImages) flush();
      if (!current) current = { parts: [], chars: 0, images: [], ocr: [], from: `${doc.fileName} p${page.pageNumber}` };
      if (text) {
        current.parts.push(text);
        current.chars += text.length;
      }
      if (page.imageUrl) {
        // 参考页（扫描页被选为参考页时也只挂这一张，模型顺带读字）
        current.images.push({ docKey: doc.docKey, pageNumber: page.pageNumber, url: page.imageUrl, reason: page.reason });
      } else if (page.ocrImageUrl) {
        current.ocr.push({ docKey: doc.docKey, pageNumber: page.pageNumber, url: page.ocrImageUrl });
      }
    }
    flush();
  }
  const extra = String(extraText || "").trim();
  if (extra) {
    for (const piece of splitSourceTextForDistill(extra, chunkChars)) chunks.push({ text: piece, pageImages: [], ocrImages: [], label: "补充文字" });
  }
  return chunks;
}

/**
 * 手册分段提炼熔断（取值偏保守）：连续 5 段失败，或已结束 ≥10 段中失败 ≥60%，或两个通道都被判不可用，即停止领取新段。
 * 依据：正常运行里单段失败是零星的（各跳已在段内重试换路），连续 5 段都失败几乎只可能是系统性问题（合同写坏、余额、上游故障）；
 * 「前 10 段失败 ≥6」覆盖交错成功但整体不可用的情况。在途段（每通道当前工位上限，起步 3、上限默认 8）照常收尾，已完成段全部保存可续做。
 */
export const KNOWLEDGE_DISTILL_BREAKER_CONSECUTIVE = 5;
export const KNOWLEDGE_DISTILL_BREAKER_MIN_FINISHED = 10;
export const KNOWLEDGE_DISTILL_BREAKER_FAIL_RATIO = 0.6;
export function knowledgeDistillBreakerMessage(completed: number, total: number): string {
  return `多段连续未通过，已停止后续分段；已完成 ${completed}/${total} 段并已保存，重新提交同一份资料只补未完成段`;
}
/** 手册分段提炼部分失败的用户文案：只给段数，不带模型/通道细节（原始错误进日志与 cause）。 */
export function knowledgeDistillPartialFailureMessage(completed: number, total: number): string {
  return `已完成 ${completed}/${total} 段，${total - completed} 段未完成；已完成部分已保存，重新提交同一份资料只补未完成段`;
}

/** 短文一次直出（顶档）；长文按模型 profile 分段（中档）→ 合并 → 顶档统稿。（导出供分段失败回归用） */
/** 0926 用户令：带扫描页读字图的段单跳超时 6 分钟（读图 + 提炼比纯文字重）；纯文字段仍按 profile */
export const KNOWLEDGE_CARD_OCR_CHUNK_TIMEOUT_MS = 6 * 60_000;

/**
 * 旧裸 Markdown 读档：每路 3 个在读分段，两路总上限 6（站长 2026-11-14「并发数量减半」：原 5×2=10）；完成一份立即补下一份。
 * 手册结构化读档改为自适应工位（站长 2026-11-19）：每通道起步 KNOWLEDGE_DISTILL_WORKERS_START=3，连续成功 +1、429/无心跳减半，
 * 上限 knowledgeDistillWorkersCeiling()（默认 8/通道）。
 */
export const KNOWLEDGE_CARD_CHUNK_WORKERS_PER_ROUTE = 3;
/** 读档挑页每通道在途上限（原取 KNOWLEDGE_MODEL_CHANNEL_MAX=16，2026-11-14 减半为 8；审校/排版/生图常量不变）。 */
export const KNOWLEDGE_CARD_TRIAGE_CHANNEL_MAX = 8;
export const KNOWLEDGE_CARD_ROUTE_STAGGER_MS = 3_500;

export async function invokeDistillLlmPossiblyChunked(rawParams: Parameters<typeof invokeDistillLlmPossiblyChunkedInner>[0]): Promise<string> {
  // 批次身份沿用原始档位 ID（见 knowledgeDistillIdentityModel），迁移不作废旧证据
  return knowledgeDistillIdentityModel.run(String(rawParams.modelName || ""), () => invokeDistillLlmPossiblyChunkedInner(rawParams));
}

async function invokeDistillLlmPossiblyChunkedInner(rawParams: {
  sourceText: string;
  /** 逐页文档之外的文字（docx/pptx 抽字 + 用户贴的文本）；有逐页文档时只把它当补充段，不与逐页正文重复 */
  extraText: string;
  imageUrls: string[];
  documents: KnowledgeCardDocumentPageSet[];
  modelName: string;
  minSectionsTotal: number;
  detailLevel: KnowledgeCardDetailLevel;
  onProgress?: (p: KnowledgeCardDistillProgress) => void | Promise<void>;
  onReadingPlan?: (totalChunks: number) => Promise<void>;
  onReadingChunk?: (chunk: KnowledgeReadingChunk) => Promise<void>;
  /** 单段提炼跳过等非致命情况的提醒；上层写进 extractionMethods 的 `:notice:`，前端会弹 */
  onNotice?: (noticeZh: string) => void;
  /** 用户点「终止」：在途请求立刻断，段与段之间也不再往下跑 */
  abortSignal?: AbortSignal;
}): Promise<string> {
  const params = { ...rawParams, modelName: resolveKnowledgeCardDistillModel(rawParams.modelName) };
  const profile = DISTILL_PROFILES[params.modelName];
  const text = String(params.sourceText || "").trim();
  const urls = params.imageUrls;
  const allPageImages: DistillPageImage[] = params.documents.flatMap((d) =>
    d.pages.filter((p) => p.imageUrl).map((p) => ({ docKey: d.docKey, pageNumber: p.pageNumber, url: p.imageUrl!, reason: p.reason })),
  );

  // 扫描页读字图只在分段里按 8 页一批带（0926）；有扫描页就不走短文单发
  const hasOcrPages = params.documents.some((d) => d.pages.some((p) => p.ocrImageUrl));
  // 短文单发；但参考页图超过单请求上限时仍走分段，避免整本页图塞进一个请求
  if (!hasOcrPages && (!text || text.length <= profile.chunkThreshold) && urls.length <= 1 && urls.length + allPageImages.length <= DISTILL_MAX_PAGE_IMAGES_PER_CALL) {
    await params.onReadingPlan?.(1);
    const single = await invokeDistillLlm({
      abortSignal: params.abortSignal,
      sourceText: text,
      imageUrls: urls,
      pageImages: allPageImages,
      modelName: params.modelName,
      minSections: params.minSectionsTotal,
      effort: profile.effortFinal,
      docKeys: allPageImages.length ? Array.from(new Set(allPageImages.map((p) => p.docKey))) : [],
      detailLevel: params.detailLevel,
    });
    await params.onReadingChunk?.({index:0,total:1,markdown:single});
    return single;
  }

  // 有逐页备料的文档按页对齐分段（补充文字单独成段，不与逐页正文重复）；否则按字数切
  const pageDocs = params.documents.filter((d) => d.pages.length);
  const chunks: DistillChunk[] = pageDocs.length
    ? buildPageAlignedChunks(pageDocs, params.extraText, profile.chunkChars)
    : splitSourceTextForDistill(text, profile.chunkChars).map((piece, i) => ({ text: piece, pageImages: [], ocrImages: [], label: `第 ${i + 1} 段` }));
  // 上传图片每份独立读取，五个工位滚动补位，不能一张失败就重读同批成功图片。
  urls.forEach((url, index) => {
    chunks.push({
      text: `请读取第 ${index + 1}/${urls.length} 份上传图片中的文字、图表与要点，保留原意供整篇统稿。`,
      imageUrls: [url], pageImages: [], ocrImages: [],
      label: `上传图片 ${index + 1}/${urls.length}`,
    });
  });
  console.info(
    `[knowledgeCardDistill] long doc ${text.length} chars → ${chunks.length} chunks ` +
      `(model=${params.modelName} chunkChars=${profile.chunkChars} concurrency=${knowledgeStructuredDistillContext.getStore() ? `adaptive${KNOWLEDGE_DISTILL_WORKERS_START}-${knowledgeDistillWorkersCeiling()}` : KNOWLEDGE_CARD_CHUNK_WORKERS_PER_ROUTE}×2路 effort=${profile.effortChunk} level=${params.detailLevel} refPages=${allPageImages.length} docs=${params.documents.length})`,
  );

  await params.onReadingPlan?.(chunks.length);
  const outputs: DistillChunkResult[] = new Array(chunks.length);
  // 分段只是给统稿备料：按总目标节数分摊 + 六成冗余留出取舍空间（完整版不留冗余，全部保留）
  const minSectionsPerChunk = Math.max(
    profile.minSectionsPerChunk,
    Math.ceil((params.minSectionsTotal * (params.detailLevel === "full" ? 1.1 : 1.6)) / chunks.length),
  );
  let done = 0;
  await params.onProgress?.({ doneChunks: 0, totalChunks: chunks.length, phase: "distilling" });

  // 两路取不同文件；EvoLink 组错开 3.5 秒启动，此后完成几个就补几个。
  const defaultChain = distillGatewayChain(params.modelName);
  const routes = [
    { chain: distillChainForPrimary(defaultChain, "evolink"), delay: 0 },
    { chain: distillChainForPrimary(defaultChain, "openrouter"), delay: KNOWLEDGE_CARD_ROUTE_STAGGER_MS },
  ];
  let nextIdx = 0;
  // 某段致命失败（额度/拒答/终止）：其它工位不再领新段
  let stopped = false;
  const structuredFailures: { index: number; error: unknown }[] = [];
  /** 熔断计数（按完成先后）：连续失败段数、已结束段数、失败段数。 */
  const breaker = { consecutive: 0, finished: 0, failed: 0, tripped: "" };
  const structuredDiagnostics: KnowledgeDistillSegmentDiagnostic[] = [];
  /** 管理员可见的失败诊断（只读本批路由回执，不含正文/地址/密钥）；汇总失败不影响原错误。 */
  const recordStructuredDiagnostic = async (idx: number, err: unknown) => {
    const store = knowledgeStructuredDistillContext.getStore();
    const batch = (err as { knowledgeDistillBatch?: { prefix?: string } } | null)?.knowledgeDistillBatch;
    if (!store || !batch?.prefix) return;
    try {
      structuredDiagnostics.push(await collectKnowledgeDistillDiagnostic(store.evidence, batch.prefix, err, { segment: idx + 1, total: chunks.length, label: chunks[idx]!.label }));
    } catch { /* 诊断尽力而为 */ }
  };
  // 手册结构化读档：按通道自适应工位（见 KNOWLEDGE_CARD_CHUNK_WORKERS_PER_ROUTE 注释）。限流/无心跳信号来自该通道共享请求闸（与各请求同一组对象）。
  // 段身份（第 N/总数 段）、结果按下标写入 outputs、合并顺序均与在读数量无关；同一份资料两任务并发仍由续做租约互斥。
  const structuredStore = knowledgeStructuredDistillContext.getStore();
  const ceiling = knowledgeDistillWorkersCeiling();
  const limits = structuredStore ? (() => {
    const { gates } = knowledgeDistillRouteControls(structuredStore);
    const make = (channel: "openrouter" | "evolink") => {
      const limit = new KnowledgeAdaptiveWorkerLimit(ceiling, KNOWLEDGE_DISTILL_WORKERS_START, undefined,
        change => console.info(`[knowledgeCardDistill] 分段工位 channel=${channel} ${change.from}->${change.to} cause=${change.cause}`));
      gates[channel].onOutcome = outcome => { if (outcome === "rate_limited") limit.throttle(); };
      return limit;
    };
    return { openrouter: make("openrouter"), evolink: make("evolink") };
  })() : undefined;
  const worker = async (chain: readonly KnowledgeCardGatewayStep[]) => {
    const limit = limits?.[chain[0]?.gateway === "evolink" ? "evolink" : "openrouter"];
    while (!stopped && nextIdx < chunks.length) {
      params.abortSignal?.throwIfAborted();
      if (limit && !(await limit.acquire(() => !stopped && nextIdx < chunks.length && !params.abortSignal?.aborted))) return;
      // await 恢复前其他工位可能已取走最后一段或已叫停：同步复核，领不到就退位（不计成败）。
      if (limit && (stopped || nextIdx >= chunks.length || params.abortSignal?.aborted)) { limit.abandon(); params.abortSignal?.throwIfAborted(); return; }
      const idx = nextIdx++;
      let slotOutcome: "ok" | "error" = "error";
      try {
      try {
        const chunk = chunks[idx]!;
        outputs[idx] = await distillOneChunkOrSkip(params.onNotice, chunks.length, idx, chunk.label, () => distillOneChunkWithRetry({
          abortSignal: params.abortSignal,
          chunk: chunk.text,
          // 上传图片跟随自己的批次，原稿参考页跟随所在段。
          imageUrls: chunk.imageUrls || [],
          pageImages: chunk.pageImages,
          ocrImages: chunk.ocrImages,
          modelName: params.modelName,
          minSections: minSectionsPerChunk,
          chunkLabel: `第 ${idx + 1}/${chunks.length} 段（${chunk.label}）`,
          retries: profile.chunkRetries,
          effort: profile.effortChunk,
          // 只有带参考页图的段才下发标记规则，没图的段不给模型编标记的口子
          docKeys: chunk.pageImages.length ? Array.from(new Set(chunk.pageImages.map((p) => p.docKey))) : [],
          detailLevel: params.detailLevel,
          chainOverride: chain,
        }));
      } catch (err) {
        // 手册结构化提炼：单段失败（超时、各跳均失败、写坏）不拖停其它段——在途与剩余段照常跑完、各自落盘，
        // 最后按「已完成/未完成」段数判本次失败；重新提交同一份资料只补未完成段（已完成段按内容身份零调用复用）。
        // 手册结构化提炼只在取消时整单立刻停；其余（含单段内容审核拒绝、单段 4xx）只算本段失败，
        // 系统性问题由下面的熔断（连续失败/失败率/双通道均不可用）收口，不让一段拖垮整单。
        // 旧裸 Markdown 读档保持原规则：取消、内容安全、致命配置/额度错误叫停其它工位。
        const structured = Boolean(knowledgeStructuredDistillContext.getStore());
        if (isKnowledgeCardCancelledError(err, params.abortSignal) || (!structured && (isSseContentSafetyError(err)
          || (!isSseIncompleteStreamError(err) && isFatalDistillError(err))))) {
          stopped = true;
          if (knowledgeStructuredDistillContext.getStore() && !isKnowledgeCardCancelledError(err, params.abortSignal)) {
            await recordStructuredDiagnostic(idx, err);
            if (err && typeof err === "object") (err as { knowledgeDistillDiagnostics?: unknown }).knowledgeDistillDiagnostics = structuredDiagnostics;
          }
          throw err;
        }
        const message = err instanceof Error ? err.message : String(err);
        // 1121：本段经新目录重试与减半后仍失败，已记为缺口（原文位置与原因已落盘）：整本继续，不算未完成段、不让整本失败。
        if (structured && (err as { knowledgeDistillGap?: unknown } | null)?.knowledgeDistillGap) {
          console.warn(`[knowledgeCardDistill] 第 ${idx + 1}/${chunks.length} 段记为缺口，整本继续：${message.slice(0, 160)}`);
          outputs[idx] = { ok: false, whereZh: `第 ${idx + 1}/${chunks.length} 段`, reasonZh: "未能提炼，已保留原文位置" };
        } else {
        console.warn(`[knowledgeCardDistill] 第 ${idx + 1}/${chunks.length} 段未完成，其余段继续：${message.slice(0, 160)}`);
        structuredFailures.push({ index: idx, error: err });
        await recordStructuredDiagnostic(idx, err);
        outputs[idx] = { ok: false, whereZh: `第 ${idx + 1}/${chunks.length} 段`, reasonZh: message.slice(0, 120) };
        }
      }
      if (knowledgeStructuredDistillContext.getStore()) {
        const ok = Boolean(outputs[idx]?.ok);
        breaker.finished += 1; if (!ok) breaker.failed += 1;
        breaker.consecutive = ok ? 0 : breaker.consecutive + 1;
        const health = knowledgeStructuredDistillContext.getStore()?.channelHealth;
        const bothDown = Boolean(health) && (["openrouter", "evolink"] as const).every(c => knowledgeChannelSkipped(health, c, Date.now()));
        const reason = breaker.consecutive >= KNOWLEDGE_DISTILL_BREAKER_CONSECUTIVE ? `consecutive=${breaker.consecutive}`
          : breaker.finished >= KNOWLEDGE_DISTILL_BREAKER_MIN_FINISHED && breaker.failed / breaker.finished >= KNOWLEDGE_DISTILL_BREAKER_FAIL_RATIO ? `failed=${breaker.failed}/${breaker.finished}`
          : bothDown ? "both_channels_down" : "";
        if (reason && !breaker.tripped) {
          breaker.tripped = reason; stopped = true;
          console.warn(`[knowledgeCardDistill] 熔断：${reason}，停止领取新分段（在途分段照常收尾）`);
        }
      }
      slotOutcome = outputs[idx]?.ok ? "ok" : "error";
      } finally {
        // 工位释放放在本段任何出口（含取消/致命错误抛出）；叫停后唤醒等待中的工位让其退出。
        limit?.release(slotOutcome);
        if (stopped && limits) { limits.openrouter.wake(); limits.evolink.wake(); }
      }
      const ready = outputs[idx];
      await params.onReadingChunk?.({index:idx,total:chunks.length,markdown:ready?.ok ? ready.markdown : "",...(!ready?.ok ? {error:"本段未读取成功"} : {})});
      done += 1;
      await params.onProgress?.({ doneChunks: done, totalChunks: chunks.length, phase: "distilling" });
    }
  };
  const chunkOutcomes = await Promise.allSettled(
    routes.flatMap(({ chain, delay }) => Array.from({ length: limits ? knowledgeStageConcurrency(chunks.length, { max: ceiling }) : KNOWLEDGE_CARD_CHUNK_WORKERS_PER_ROUTE }, async () => {
      await waitAbortable(delay, params.abortSignal);
      params.abortSignal?.throwIfAborted();
      if (!stopped) await worker(chain);
    })),
  );

  const failedWorker=chunkOutcomes.find((outcome):outcome is PromiseRejectedResult=>outcome.status === "rejected");
  if(failedWorker)throw failedWorker.reason;
  if (structuredFailures.length || breaker.tripped) {
    const completed = outputs.filter(o => o?.ok).length;
    const partial = new Error(breaker.tripped ? knowledgeDistillBreakerMessage(completed, chunks.length) : knowledgeDistillPartialFailureMessage(completed, chunks.length), { cause: structuredFailures[0]?.error });
    (partial as { knowledgeDistillDiagnostics?: unknown }).knowledgeDistillDiagnostics = structuredDiagnostics.sort((a, b) => a.segment - b.segment);
    // 供任务层决定是否自动续做：熔断（含两通道均不可用）不重排；部分段未完成可续做一次。
    // 原稿准备未写入可复用缓存（挑页残缺/EPUB 降级/缓存写失败）时，同任务重排无法保证已完成段零调用复用：不自动续做。
    const notResumable = knowledgeStructuredDistillContext.getStore()?.documentsResumable === false;
    Object.assign(partial, { knowledgeDistillIncomplete: { completed, total: chunks.length },
      ...(breaker.tripped ? { knowledgeDistillNoRequeue: `breaker:${breaker.tripped}` } : notResumable ? { knowledgeDistillNoRequeue: "documents_not_resumable" } : {}) });
    throw partial;
  }

  // 1121：缺口逐条提醒（第 N 段未能提炼，已保留原文位置）；缺口记录本身随结果 distillGaps 透传。
  for (const gap of [...(knowledgeStructuredDistillContext.getStore()?.distillGaps || [])].sort((a, b) => (a.segment ?? 0) - (b.segment ?? 0))) params.onNotice?.(gap.noticeZh);
  // 审查 P1：只有真正成功的段进正文；全失败＝本次没有稿子，按失败结算
  const failedChunks = outputs.filter((o): o is Extract<DistillChunkResult, { ok: false }> => !o?.ok);
  const successMarkdowns = outputs.filter((o): o is Extract<DistillChunkResult, { ok: true }> => Boolean(o?.ok)).map((o) => o.markdown);
  if (!successMarkdowns.length) throw new Error(KNOWLEDGE_CARD_ALL_CHUNKS_FAILED_MESSAGE);
  if (failedChunks.length) {
    params.onNotice?.(
      `本次有 ${failedChunks.length}/${chunks.length} 段未能提炼，成稿只包含成功的 ${successMarkdowns.length} 段（部分提炼）`,
    );
  }
  const merged = mergeDistilledMarkdownChunks(successMarkdowns);
  // 新手册各批已经按同一JSON合同提炼；沿视频学习方式确定性合并，不再整本重写。
  if (knowledgeStructuredDistillContext.getStore()) return merged;
  await params.onProgress?.({
    doneChunks: chunks.length,
    totalChunks: chunks.length,
    phase: "refining",
  });
  return refineMergedDistill({
    abortSignal: params.abortSignal,
    merged,
    modelName: params.modelName,
    minSections: params.minSectionsTotal,
    detailLevel: params.detailLevel,
  });
}

export type PrepareKnowledgeCardCopyResult = {
  distilledMarkdown: string;
  skippedDistill: boolean;
  extractionMethods: string[];
  sourceChars: number;
  distillModel: KnowledgeCardDistillModelId | null;
  detailLevel: KnowledgeCardDetailLevel;
  /** 逐页备料摘要（不含图数据） */
  documents: Array<{ docKey: string; fileName: string; pageCount: number; selectedPages: number[] }>;
  /** EPUB 转好的 PDF 下载链接（0923 用户令） */
  convertedPdfs: KnowledgeCardConvertedPdf[];
  /** 1121：分段提炼缺口（重试与减半后仍未能提炼的段/片，含原文位置与原因类别）；无缺口时不带此字段。 */
  distillGaps?: KnowledgeDistillGap[];
};

/** 目录页扫读回包 */
type PageTriageResponse = { pages: Array<{ page: number; reason?: string }> };

function buildPageTriageSystem(): string {
  return `你是知识卡片视觉主编。用户给你一本书按页缩略的目录页（每格左上角红标是页码 pN）。
任务：挑出**版式结构有特色、清晰、值得在知识卡片里重画**的页：表格、思维导图/树状图、分步图解（动作/流程分式）、左右对比、时间轴、流程图、带标注的示意图。
不要挑：纯大段文字页、封面/版权/目录/章节扉页、只有装饰插画没有知识结构的页、重复版式（同一种版式只挑最清楚的一两页）。
数量按内容定，不设比例；没有就返回空数组。
只输出 JSON：{"pages":[{"page":41,"reason":"分式动作图解，两栏图文"},...]}，page 必须是目录页里真实出现的页码。`;
}

function parsePageTriage(raw: string): KnowledgeCardPageSelection[] {
  const text = String(raw || "").trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return [];
  try {
    const parsed = JSON.parse(text.slice(start, end + 1)) as PageTriageResponse;
    return (Array.isArray(parsed.pages) ? parsed.pages : [])
      .map((item) => ({ pageNumber: Math.floor(Number(item?.page)), reason: typeof item?.reason === "string" ? item.reason.slice(0, 80) : undefined }))
      .filter((item) => Number.isInteger(item.pageNumber) && item.pageNumber > 0);
  } catch {
    return [];
  }
}

/** 每次扫读最多几张目录页（12 格/张 → 约 96 页一发） */
const TRIAGE_SHEETS_PER_CALL = 8;
/**
 * 挑页单发请求的时长：按心跳规则不设总时长上限（站长 2026-11-14），只受提炼单跳允许的最大值约束；
 * 换路由无心跳判定（流 10 分钟无字节）与上游自身超时决定。以前固定 180 秒总时长会把仍在出字的回包掐断。
 */
const TRIAGE_REQUEST_TIMEOUT_CAP_MS = 60 * 60_000;

type KnowledgeCardPageSelectionStream = import("./knowledgeCardDocumentPages.js").KnowledgeCardPageSelectionStream;
type KnowledgeCardPageSelectorFn = import("./knowledgeCardDocumentPages.js").KnowledgeCardPageSelector;
type KnowledgeCardTriageProgress = (doneSheets: number, totalSheets: number) => void | Promise<void>;
/** 按组的挑页缓存（手册续做用）：读写失败照常上抛，不当作「本组不选参考页」吞掉 */
type KnowledgeCardTriageGroupCache = {
  read: (group: KnowledgeCardContactSheet[], pageCount: number) => Promise<KnowledgeCardPageSelection[] | null>;
  save: (group: KnowledgeCardContactSheet[], pageCount: number, pages: KnowledgeCardPageSelection[]) => Promise<void>;
};

/**
 * 一次挑页（整本或流式）：目录页每凑齐一组（8 张）就进本组通道队列，两通道各自的工位领取，
 * 工位数与以前相同（按本通道组数动态，≤挑页通道上限）。结果按组序归位，进度按完成顺序串行回报、不倒退。
 */
function createKnowledgeCardPageTriageRun(
  modelName: string,
  abortSignal: AbortSignal | undefined,
  hooks: { onGroupFailed?: () => void; groupCache?: KnowledgeCardTriageGroupCache },
  pageCount: number,
  totalSheets: number,
  onProgress?: KnowledgeCardTriageProgress,
): KnowledgeCardPageSelectionStream {
  const groupCount = Math.ceil(totalSheets / TRIAGE_SHEETS_PER_CALL);
  const groups: KnowledgeCardContactSheet[][] = Array.from({ length: groupCount }, (_, g) => new Array(Math.min(TRIAGE_SHEETS_PER_CALL, totalSheets - g * TRIAGE_SHEETS_PER_CALL)));
  const filled: number[] = groups.map(() => 0);
  const picked: KnowledgeCardPageSelection[][] = groups.map(() => []);
  const stop = new AbortController();
  const signal = abortSignal ? AbortSignal.any([abortSignal, stop.signal]) : stop.signal;
  let doneSheets = 0;
  let progress = Promise.resolve();
  /** 不再派发新组：目录页准备失败（abandon）或缓存读写失败 */
  let closed = false;
  let fatal: { error: unknown } | undefined;
  const routes = ["openrouter", "evolink"] as const;
  type Route = (typeof routes)[number];
  const routeOf = (groupIndex: number): Route => routes[groupIndex % 2]!;
  const queues: Record<Route, number[]> = { openrouter: [], evolink: [] };
  const dispatched: Record<Route, number> = { openrouter: 0, evolink: 0 };
  const routeTotal: Record<Route, number> = { openrouter: 0, evolink: 0 };
  groups.forEach((_, g) => { routeTotal[routeOf(g)] += 1; });
  let waiters: Array<() => void> = [];
  const wake = () => { const pending = waiters; waiters = []; for (const resume of pending) resume(); };
  signal.addEventListener("abort", wake, { once: true });

  const runGroup = async (groupIndex: number, primary: Route) => {
    const i = groupIndex * TRIAGE_SHEETS_PER_CALL;
    // 每组开始前先看有没有被叫停：不靠进度回调，也不等本组跑完
    signal.throwIfAborted();
    const group = groups[groupIndex]!;
    const pageNumbers = group.flatMap((sheet) => sheet.pageNumbers);
    const cached = hooks.groupCache ? await hooks.groupCache.read(group, pageCount) : null;
    if (cached) {
      picked[groupIndex] = cached.slice();
    } else {
      let succeeded = false;
      try {
        const userText = `全书共 ${pageCount} 页；本次目录页覆盖第 ${pageNumbers[0]}–${pageNumbers[pageNumbers.length - 1]} 页（共 ${group.length} 张目录页）。`;
        const imageUrls = group.map((sheet) => sheet.imageUrl);
        // 2026-11-19 共同硬规矩第 3 条：每个模型调用的回落链 GLM 两家 → DeepSeek 1017 两家（本组首选通道先打，
        // 与 knowledgePublicationRoutes 按 executionChannel 分流同口径）；不论所选档位，不再先打 DeepSeek 视觉专链。
        const raw = await invokeDistillLlm({
          abortSignal: signal,
          sourceText: userText,
          imageUrls,
          modelName: resolveKnowledgeCardDistillModel(modelName),
          minSections: 1,
          // 用户 0910 令：思考一律 high
          effort: envStr("KNOWLEDGE_CARD_PAGE_TRIAGE_EFFORT", "high"),
          systemOverride: buildPageTriageSystem(),
          timeoutMs: TRIAGE_REQUEST_TIMEOUT_CAP_MS,
          keepaliveOnlyTimeoutMs: knowledgeRouteKeepaliveOnlyTimeoutMs(), idleTimeoutMs: knowledgeRouteIdleTimeoutMs(),
          chainOverride: knowledgeCardChainForPrimary(KNOWLEDGE_CARD_GLM_FIRST_ORDER, primary),
          // 0923 热修：挑页要 JSON，OpenRouter 跳开 json_object
          jsonObject: true,
          // 0926：用户消息只发挑页原话 + 目录页图，不套提炼外壳
          plainUserContent: true,
          // 终审第五条：JSON 校验放进每一跳——回非 JSON 要在跳内判失败换下一跳；合法的 {"pages":[]} 是成功，降门槛放行
          minOutputChars: 2,
          validate: (out) => (looksLikeTriageJson(out) ? null : `挑页回包不是合法 JSON：${out.slice(0, 60)}`),
        });
        const allowed = new Set(pageNumbers);
        for (const item of parsePageTriage(raw)) if (allowed.has(item.pageNumber)) picked[groupIndex]!.push(item);
        succeeded = true;
      } catch (err) {
        // 取消原样抛：不能被「本组不选参考页」这条容错吞掉（复审 P1）
        if (isKnowledgeCardCancelledError(err, signal) || isSseContentSafetyError(err)) { stop.abort(err); throw err; }
        hooks.onGroupFailed?.();
        console.warn(`[knowledgeCardDistill] 目录页扫读失败（第 ${groupIndex + 1}/${groupCount} 组，目录页 ${i + 1}–${Math.min(totalSheets, i + TRIAGE_SHEETS_PER_CALL)}），本组不选参考页：${(err instanceof Error ? err.message : String(err)).slice(0, 160)}`);
      }
      // 只缓存扫读成功的组；失败组下次续做重扫
      if (succeeded && hooks.groupCache) await hooks.groupCache.save(group, pageCount, picked[groupIndex]!);
    }
    doneSheets += group.length;
    const completed = doneSheets;
    progress = progress.then(async () => { await onProgress?.(completed, totalSheets); });
    await progress;
  };
  const take = async (route: Route): Promise<number | undefined> => {
    for (;;) {
      signal.throwIfAborted();
      if (closed) return undefined;
      if (queues[route].length) { dispatched[route] += 1; return queues[route].shift(); }
      if (dispatched[route] >= routeTotal[route]) return undefined;
      await new Promise<void>((resolve) => waiters.push(resolve));
    }
  };
  // 两通道同时领取不同批次；完成即补位，已成功组不重发。
  const work = routes.flatMap((primary) => {
    const count = routeTotal[primary];
    // 每通道按本通道组数动态并发（≥读档每路工位数，≤挑页通道上限 8）。
    return Array.from({ length: Math.max(Math.min(KNOWLEDGE_CARD_CHUNK_WORKERS_PER_ROUTE, count), knowledgeStageConcurrency(count, { max: Math.min(KNOWLEDGE_MODEL_CHANNEL_MAX[primary], KNOWLEDGE_CARD_TRIAGE_CHANNEL_MAX) })) }, async () => {
      for (;;) {
        const groupIndex = await take(primary);
        if (groupIndex === undefined) return;
        try {
          await runGroup(groupIndex, primary);
        } catch (err) {
          if (!fatal) fatal = { error: err };
          closed = true;
          wake();
          throw err;
        }
      }
    });
  });
  const settled = Promise.allSettled(work);
  return {
    add(position, sheet) {
      const g = Math.floor(position / TRIAGE_SHEETS_PER_CALL);
      const slot = position % TRIAGE_SHEETS_PER_CALL;
      const group = groups[g];
      if (!group || slot < 0 || slot >= group.length) throw new Error("目录页序号超出挑页范围");
      if (group[slot]) return;
      group[slot] = sheet;
      filled[g] = (filled[g] || 0) + 1;
      if (filled[g] === group.length) {
        const queue = queues[routeOf(g)];
        queue.push(g);
        queue.sort((a, b) => a - b);
        wake();
      }
    },
    async finish() {
      if (filled.some((n, g) => n !== groups[g]!.length)) {
        closed = true;
        wake();
        await settled;
        throw new Error("目录页未全部就绪，挑页未完成");
      }
      const results = await settled;
      const failed = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
      if (failed) throw failed.reason;
      return picked.flat();
    },
    async abandon() {
      closed = true;
      wake();
      await settled;
    },
    failure: () => fatal?.error,
  };
}

/**
 * 目录页扫读挑页：用所选档位模型看缩略图目录，返回值得参考的页码。
 * 扫读失败不阻断整体提炼（退回无参考页）。返回的函数带 `stream`：备料时每凑齐一组目录页即开扫。
 */
export function makeKnowledgeCardPageSelector(modelName: string, abortSignal?: AbortSignal, hooks: { onGroupFailed?: () => void; groupCache?: KnowledgeCardTriageGroupCache } = {}): KnowledgeCardPageSelectorFn {
  const select = async (
    sheets: KnowledgeCardContactSheet[],
    pageCount: number,
    onProgress?: KnowledgeCardTriageProgress,
  ): Promise<KnowledgeCardPageSelection[]> => {
    const run = createKnowledgeCardPageTriageRun(modelName, abortSignal, hooks, pageCount, sheets.length, onProgress);
    sheets.forEach((sheet, position) => run.add(position, sheet));
    return run.finish();
  };
  return Object.assign(select, {
    stream: (pageCount: number, totalSheets: number, onProgress?: KnowledgeCardTriageProgress) =>
      createKnowledgeCardPageTriageRun(modelName, abortSignal, hooks, pageCount, totalSheets, onProgress),
  });
}

/** 回放缓存里的转换 PDF：解析出对象地址，存在才重新签 7 天链接；不可解析或已删除返回 null。 */
async function refreshConvertedPdfLink(pdf: KnowledgeCardConvertedPdf): Promise<KnowledgeCardConvertedPdf | null> {
  try {
    const parsed = new URL(pdf.url);
    if (parsed.hostname !== "storage.googleapis.com") return null;
    const gsUri = `gs://${decodeURIComponent(parsed.pathname.slice(1))}`;
    const { statGcsObjectVersion, signGsUriV4ReadUrl } = await import("./gcs.js");
    await statGcsObjectVersion({ gcsUri: gsUri });
    return { fileName: pdf.fileName, url: signGsUriV4ReadUrl(gsUri, 7 * 24 * 3600) };
  } catch { return null; }
}
/** 逐页备料缓存版本：转换、逐页文字、挑页或页图口径改变时递增。 */
export const KNOWLEDGE_DOCUMENT_CACHE_VERSION = "document-pages-v1";
/**
 * 挑页结果缓存的合同版本；改挑页提示词或解析口径时递增，旧缓存自然失效。
 * v2（2026-11-19）：改为按挑页组（8 张目录页）逐组缓存，组一扫完就落盘。
 */
export const KNOWLEDGE_PAGE_SELECTION_CACHE_VERSION = "page-selection-v2";
/** v1 整本挑页缓存：只读命中（已扫完的书不重扫、参考页不变），不再写入 */
const KNOWLEDGE_PAGE_SELECTION_LEGACY_VERSION = "page-selection-v1";

/**
 * 手册读档的挑页可续做：挑页是模型判断，两次提交选出的参考页不同会让分段与每段身份全变，已付费的分段无法复用。
 * 同一用户证据根下，按目录页对象（随原稿内容寻址）+ 页数 + 档位缓存挑页结果：
 * - 先查 v1 整本缓存（只读）；命中即原样返回；
 * - 否则逐组扫读，每组成功即按组落 v2 缓存，失败组不落盘并回报 onIncomplete（残缺挑页不当成完整成功）。
 * 非手册（无证据上下文）照旧每次扫读。
 */
export function knowledgeCardResumablePageSelector(modelName: string, abortSignal?: AbortSignal, onIncomplete?: () => void): KnowledgeCardPageSelectorFn {
  const context = knowledgeStructuredDistillContext.getStore();
  if (!context) return makeKnowledgeCardPageSelector(modelName, abortSignal);
  const store = context.resume || context.evidence;
  // 缓存身份用原始档位 ID（2026-12-09 档位迁移后旧书的挑页缓存照旧可读、零重购）；未知值才按解析结果
  const model = preserveStoredKnowledgeCardModel(modelName, modelName);
  const keyOf = (identity: unknown) => `${store.prefix}/page-selection/${createHash("sha256").update(JSON.stringify(identity)).digest("hex")}.json`;
  const sheetIdentity = (sheets: Pick<KnowledgeCardContactSheet, "gcsUri" | "pageNumbers">[]) => sheets.map((sheet) => ({ gcsUri: sheet.gcsUri, pageNumbers: sheet.pageNumbers }));
  const readSaved = async (identity: unknown): Promise<KnowledgeCardPageSelection[] | null> => {
    const saved = await store.read(keyOf(identity));
    return saved && JSON.stringify(saved.identity) === JSON.stringify(identity) && Array.isArray(saved.pages) ? saved.pages as KnowledgeCardPageSelection[] : null;
  };
  const readLegacy = (sheets: Pick<KnowledgeCardContactSheet, "gcsUri" | "pageNumbers">[], pageCount: number) =>
    readSaved({ version: KNOWLEDGE_PAGE_SELECTION_LEGACY_VERSION, model, pageCount, sheets: sheetIdentity(sheets) });
  const groupIdentity = (group: KnowledgeCardContactSheet[], pageCount: number) => ({ version: KNOWLEDGE_PAGE_SELECTION_CACHE_VERSION, model, pageCount, sheets: sheetIdentity(group) });
  const groupCache: KnowledgeCardTriageGroupCache = {
    read: (group, pageCount) => readSaved(groupIdentity(group, pageCount)),
    save: async (group, pageCount, pages) => { const identity = groupIdentity(group, pageCount); await store.save(keyOf(identity), { identity, pages }); },
  };
  const select = async (sheets: KnowledgeCardContactSheet[], pageCount: number, onProgress?: KnowledgeCardTriageProgress) => {
    const legacy = await readLegacy(sheets, pageCount);
    if (legacy) {
      await onProgress?.(sheets.length, sheets.length);
      return legacy;
    }
    let failedGroups = 0;
    const pages = await makeKnowledgeCardPageSelector(modelName, abortSignal, { onGroupFailed: () => { failedGroups += 1; }, groupCache })(sheets, pageCount, onProgress);
    if (failedGroups) onIncomplete?.();
    return pages;
  };
  return Object.assign(select, {
    stream: async (pageCount: number, totalSheets: number, onProgress: KnowledgeCardTriageProgress, identities: Pick<KnowledgeCardContactSheet, "gcsUri" | "pageNumbers">[]): Promise<KnowledgeCardPageSelectionStream | KnowledgeCardPageSelection[]> => {
      const legacy = await readLegacy(identities, pageCount);
      if (legacy) return legacy;
      let failedGroups = 0;
      const run = createKnowledgeCardPageTriageRun(modelName, abortSignal, { onGroupFailed: () => { failedGroups += 1; }, groupCache }, pageCount, totalSheets, onProgress);
      return {
        ...run,
        async finish() {
          const pages = await run.finish();
          if (failedGroups) onIncomplete?.();
          return pages;
        },
      };
    },
  });
}

/**
 * 合并文本框 + 上传 → 读文/读图 + 提炼 → 可分页 Markdown。
 * 短贴文且无上传：跳过提炼。
 * 长书（>~12k 字）后台分段提炼再合并；产品面仍是一次上传自动写框。
 */
export async function prepareKnowledgeCardCopy(input: {
  publicationEvidence?: KnowledgeRouteEvidence;
  /** 跨任务续做根（按用户）：已完成批次与挑页结果按内容身份复用；不传则只按本任务证据恢复 */
  publicationResumeEvidence?: KnowledgeRouteEvidence & { readVersioned?: (key: string) => Promise<{ value: any; generation: string } | null>; saveIfGeneration?: (key: string, value: unknown, generation: string) => Promise<boolean> };
  /** 本任务号与「另一任务是否仍在运行」判断：续做租约用 */
  publicationJob?: { jobId: string; jobActive: (jobId: string) => Promise<boolean> };
  sourceText?: string;
  files?: KnowledgeCardUploadFile[];
  forceDistill?: boolean;
  distillModel?: string;
  detailLevel?: string;
  /** 有 userId 才做原稿逐页备料（页图按用户前缀落 GCS） */
  userId?: number;
  /** 已备好的逐页资料（后台任务里先抽好再传进来，避免重复渲染） */
  extracted?: KnowledgeCardExtractResult;
  onProgress?: (p: KnowledgeCardDistillProgress) => void | Promise<void>;
  onReadingPlan?: (totalChunks: number) => Promise<void>;
  onReadingChunk?: (chunk: KnowledgeReadingChunk) => Promise<void>;
  onReadingSource?: (sourceKey: string, parts: string[]) => Promise<void>;
  onExtractProgress?: (p: KnowledgeCardExtractProgress) => void | Promise<void>;
  /** EPUB 一转完就回调，调用方写进任务进度让前端立刻出下载按钮 */
  onConvertedPdf?: (all: KnowledgeCardConvertedPdf[]) => void | Promise<void>;
  /** 用户点「终止」：在途请求立刻断，段与段之间也不再往下跑 */
  abortSignal?: AbortSignal;
}): Promise<PrepareKnowledgeCardCopyResult> {
  if (input.publicationEvidence && !knowledgeStructuredDistillContext.getStore())
    return knowledgeStructuredDistillContext.run({evidence:input.publicationEvidence,...(input.publicationResumeEvidence?{resume:input.publicationResumeEvidence}:{}),...(input.publicationJob?{jobId:input.publicationJob.jobId,jobActive:input.publicationJob.jobActive}:{})},()=>prepareKnowledgeCardCopy({...input,publicationEvidence:undefined,publicationResumeEvidence:undefined,publicationJob:undefined}));
  // 已经取消就别起步：抽取、挑页、提炼一律不做
  input.abortSignal?.throwIfAborted();
  const modelName = resolveKnowledgeCardDistillModel(input.distillModel);
  /** 缓存 / 证据身份用的原始档位 ID：档位迁移（2026-12-09）不得让旧书的挑页、文档与分段缓存失效 */
  const identityModel = preserveStoredKnowledgeCardModel(input.distillModel, input.distillModel);
  const detailLevel = resolveKnowledgeCardDetailLevel(input.detailLevel);
  const files = Array.isArray(input.files) ? input.files : [];
  if (!files.length && !input.extracted && input.sourceText?.trim()) {
    await input.onReadingSource?.("pasted", splitSourceTextForDistill(input.sourceText, 5999));
  }
  // 挑页有失败组：本次备料不写入逐页备料缓存（不固化残缺挑页）。
  let selectionIncomplete = false;
  const extracted: KnowledgeCardExtractResult =
    input.extracted ??
    (files.length
      ? await extractKnowledgeCardUploads(files, {
          abortSignal: input.abortSignal,
          userId: input.userId,
          selectPages: input.userId ? knowledgeCardResumablePageSelector(identityModel, input.abortSignal, () => { selectionIncomplete = true; }) : undefined,
          ...(knowledgeStructuredDistillContext.getStore()?.resume ? { documentCache: knowledgeStructuredDistillContext.getStore()!.resume, documentCacheModel: identityModel, documentCacheEligible: () => !selectionIncomplete } : {}),
          onProgress: input.onExtractProgress,
          onReadingSource: input.onReadingSource,
          onConvertedPdf: input.onConvertedPdf,
        })
      : { documentText: "", nonPageDocumentText: "", imageUrls: [], methods: [], documents: [] });

  input.abortSignal?.throwIfAborted();
  const pasted = String(input.sourceText || "").trim();
  // 有上传时：以本次抽文+附图为准；文本框旧「生 OCR」不重复灌入（避免 100+ 页原文假分页）
  const hasUploads = files.length > 0 || extracted.documents.length > 0 || extracted.imageUrls.length > 0 || Boolean(extracted.documentText);
  const mergedRaw = hasUploads
    ? [extracted.documentText, pasted.length <= 3200 ? pasted : ""].filter(Boolean).join("\n\n").trim() ||
      extracted.documentText ||
      pasted
    : pasted;
  // 0926 扫描版：页图要进分段提炼读字，文字层为空也不算「没内容」。
  // 被挑成参考页的扫描页只挂参考页图（没有 ocrImageUrl），也要算：小扫描件整本都被挑成参考页时不能报「读不出」
  const ocrPageCount = extracted.documents.reduce(
    (n, d) => n + d.pages.filter((p) => p.ocrImageUrl || (p.imageUrl && isKnowledgeCardScannedPage(p))).length,
    0,
  );
  const skip =
    !input.forceDistill &&
    shouldSkipKnowledgeCardDistill(mergedRaw, hasUploads) &&
    extracted.imageUrls.length === 0 &&
    ocrPageCount === 0;
  const documentsSummary = extracted.documents.map((d) => ({ docKey: d.docKey, fileName: d.fileName, pageCount: d.pageCount, selectedPages: d.selectedPages }));

  if (skip) {
    return {
      distilledMarkdown: mergedRaw,
      skippedDistill: true,
      extractionMethods: extracted.methods,
      sourceChars: mergedRaw.length,
      distillModel: null,
      detailLevel,
      documents: documentsSummary,
      convertedPdfs: extracted.convertedPdfs ?? [],
    };
  }

  // 判断顺序（0926 修）：旧版两条条件相同，先报「请先输入」，有上传的那句永远到不了，用户上传了还被叫去上传
  if (!mergedRaw && extracted.imageUrls.length === 0 && ocrPageCount === 0) {
    throw new Error(
      hasUploads
        ? "未能从文件读出任何内容（文件为空、读取失败或页面渲染失败），请换一份文件重试"
        : "请先输入文案或上传文件/图片",
    );
  }

  const urls = extracted.imageUrls;
  // 扫描页按每页 500 字估（与附图同口径），否则整本扫描书只按 0 字给节数
  const sourceChars = mergedRaw.length + (urls.length + ocrPageCount) * 500;
  const minSectionsTotal = suggestKnowledgeCardMinSections(Math.max(mergedRaw.length, sourceChars), detailLevel);

  try {
    const distilled = await invokeDistillLlmPossiblyChunked({
      abortSignal: input.abortSignal,
      sourceText: mergedRaw,
      extraText: [extracted.nonPageDocumentText, pasted.length <= 3200 ? pasted : ""].filter(Boolean).join("\n\n").trim(),
      imageUrls: urls,
      documents: extracted.documents,
      // 原始 ID 进去：内部按新档位路由，批次身份沿用原始 ID（见 knowledgeDistillIdentityModel）
      modelName: identityModel,
      minSectionsTotal,
      detailLevel,
      onProgress: input.onProgress,
      onReadingPlan: input.onReadingPlan,
      onReadingChunk: input.onReadingChunk,
      onNotice: (noticeZh) => extracted.methods.push(`长书:notice:${noticeZh}`),
    });
    if (mergedRaw.length >= 8000 && distilled.length < Math.min(800, mergedRaw.length * 0.02)) {
      throw new Error("提炼结果过短，疑似过度压缩，请重试");
    }
    // 交稿前最后一道：取消赢了就不交（复审 P1·B 的实测反例——signal 已 aborted 仍返回 11225 字）
    input.abortSignal?.throwIfAborted();
    const distillGaps = knowledgeStructuredDistillContext.getStore()?.distillGaps;
    return {
      distilledMarkdown: distilled,
      skippedDistill: false,
      extractionMethods: extracted.methods,
      sourceChars,
      distillModel: modelName,
      detailLevel,
      documents: documentsSummary,
      convertedPdfs: extracted.convertedPdfs ?? [],
      // 1121：有缺口才带（无缺口结果结构逐字不变）；runner 已按 distillGaps 原样透传进任务 output。
      ...(distillGaps?.length ? { distillGaps: [...distillGaps].sort((a, b) => (a.segment ?? 0) - (b.segment ?? 0)) } : {}),
    };
  } catch (err) {
    // 用户终止：原样上抛，别被下面的兜底改写成「算力紧张」——
    // 那会让用户以为是系统故障，也会让 worker 把主动取消记成失败原因
    if (isKnowledgeCardCancelledError(err, input.abortSignal)) throw err;
    if (isSseContentSafetyError(err)) throw err;
    const msg = err instanceof Error ? err.message : String(err);
    console.warn("[knowledgeCardDistill] failed:", msg.slice(0, 320));
    if (/过短|未能从文件|请先输入|额度不足|通道不可用|未配置|超时/.test(msg)) {
      throw new Error(msg);
    }
    // 只有上游真实容量/限流/5xx 才报「算力紧张」（这些在调用处已映射成该文案）。
    // 其余是本系统整理步骤自身的失败（如章节关联、结构校验），必须如实说明是哪一步出错，
    // 不能伪装成算力紧张让用户反复重试、也让排查找不到根因（2026-11-08 用户要求深挖根因）。
    throw knowledgeCardDistillFailure(msg, err);
  }
}
