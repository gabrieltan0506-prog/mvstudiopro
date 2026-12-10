/**
 * 「国学传统 · 盲派八字诊断」服务端链路：开单扣费 → 排盘 → 函数命中规则 → 模型成文（三跳回退）→ 存档 → 查询 / 流式。
 *
 * 契约：shared/baziDiagnosis.ts（输入、计价、结果、流式事件）、shared/baziRules/types.ts（规则表、命中、匹配器签名）。
 * 样板：server/services/videoBreakdown.ts（开单幂等、按契约计价、管理员 / supervisor 0 扣、失败全额退、GCS 状态文件 + 进程内任务表）。
 *
 * 存档（默认桶，按用户前缀；只增不删，state.json 可覆写）：
 *   bazi-diagnosis/<uid>/<jobId>/request.json          —— 条件创建原子占号（同 requestId 不重复开、不重复扣、不重复调模型）
 *   bazi-diagnosis/<uid>/<jobId>/state.json            —— 状态（含规则表版本、引擎版本、扣费与退款）
 *   bazi-diagnosis/<uid>/<jobId>/chart.json            —— 盘面摘要 + 引擎完整排盘结果 + 时段流年
 *   bazi-diagnosis/<uid>/<jobId>/match.json            —— 命中结果（已按受众过滤；站长专属只记剔除条数）
 *   bazi-diagnosis/<uid>/<jobId>/evidence/<unit>/*.json —— 每次模型调用每跳的 request / raw / decoded / rejected / parsed（永久）
 *   bazi-diagnosis/<uid>/<jobId>/sections/<unit>.json  —— 已完成的开篇 / 勾选项（流式断线重连据此补发）
 *   bazi-diagnosis/<uid>/<jobId>/result.json           —— 最终结果
 *   bazi-diagnosis/_ledger/{open,closed}/<uid>__<jobId>.json
 *
 * 计费：金额只来自 baziDiagnosisCredits(span, 勾选项数)；chargeKey = baziDiagnosis/<uid>/<requestId>；
 * 管理员 / supervisor 0 扣；规则表不可用、排盘失败在扣费之前拦下（不扣）；成文三跳全败、中断等失败按 chargeKey 原路全额退（refundKey 幂等防重复退）。
 * 前台只见业务句；原始错误、模型名、通道名只进服务端日志与证据。
 */
import { createHash, randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import os from "node:os";
import { z } from "zod";
import { ENGINE_VERSION, type BaziChart, type YearContext } from "../../../shared/bazi";
import {
  BAZI_SPANS,
  BAZI_SPAN_LABEL_ZH,
  BAZI_TOPICS,
  BAZI_TOPIC_LABEL_ZH,
  BAZI_OUTLOOK_SPAN_LABEL_ZH,
  BAZI_OUTLOOK_TITLE_ZH,
  baziDiagnosisPrice,
  baziMaritalOf,
  baziMonthlyAddonCredits,
  baziMonthlyYears,
  baziOutlookPlan,
  baziQuoteInputSchema,
  type BaziMaritalStatus,
  type BaziOutlookBlock,
  type BaziOutlookSpan,
  type BaziSingleStage,
  type BaziChartSummary,
  type BaziReportFrame,
  type BaziDiagnosisInput,
  type BaziDiagnosisStatus,
  type BaziDiagnosisStreamEvent,
  type BaziDiagnosisView,
  type BaziMonthGrid,
  type BaziMonthGridYear,
  type BaziSpan,
  type BaziTopic,
  type BaziTopicSection,
} from "../../../shared/baziDiagnosis";
import type { BaziMatchOptions, BaziMatchResult, BaziRuleTable, BaziRuleTopic } from "../../../shared/baziRules/types";
import type { TimingOptions } from "../../../shared/bazi";
import {
  BAZI_DIAGNOSIS_ROOT,
  BAZI_HEARTBEAT_MS,
  BAZI_JOB_ID_RE,
  BAZI_JOB_TIMEOUT_MS,
  BAZI_STALE_MS,
  BAZI_WRITE_CONCURRENCY,
  BAZI_COVER_IMAGE_WAIT_MS,
} from "./constants";
import { withNextHints } from "./nextHints";
import { acceptCrossOutput, acceptFrameOutput, buildCrossInstructions, buildCrossPayload, buildFrameInstructions, buildFramePayload } from "./frame";
import { engineMonthsProvider, type BaziMonthFact, type BaziMonthsProvider } from "./months";
import { filterHitsForAudience, groupHits, isAdminSelf, isPrivilegedUser, matchTopicsFor, shouldIncludeAdminOnly } from "./hits";
import { BaziSpanError, buildChartSummary, luckPeriodsOf, prepareBaziChart, type BaziPrepared } from "./input";
import { buildAdminOtherInstructions, buildAdminOtherPayload, buildIntroInstructions, buildIntroPayload, buildMonthInstructions, buildMonthPayload, buildTopicInstructions, buildTopicPayload } from "./prompts";
import { BaziRuleTableUnavailableError, loadBaziRuleTable, sanitizeBaziRuleTable, type LoadedBaziRuleTable } from "./ruleTable";
import { composeTimingPoints, emptyTimingDiagnostics, timingCandidatesFromMatch, timingCluesFromHits, timingMonthAt, type ComposedTimingPoints } from "./timingPoints";
import { acceptAdminOtherOutput, acceptIntroOutput, acceptMonthOutput, acceptTopicOutput, pickWindowsFromMonths } from "./validate";
import { createLimiter, realBaziWriterDeps, writeWithFallback, type BaziWriteUsed, type BaziWriterDeps } from "./writer";
import { buildRelationIndex } from "./structure";
import { mergeGuardianPoints } from "./guardianPoints";
import { applyMaritalToTimingPoints, futureChildrenFor, singleGuideFor } from "./marital";
import { BAZI_OUTLOOK_TOPICS, acceptOutlookOutput, buildOutlookInstructions, buildOutlookPayload, outlookRanges } from "./outlook";
import { getYearsContext } from "../../../shared/bazi";
import { acceptMonthGridOutput, buildMonthGridInstructions, buildMonthGridPayload, buildMonthGridYear, monthGridColumnsFor, monthRelationIndex } from "./monthGrid";

// ─── 键与路径 ─────────────────────────────────────────

export function baziChargeKey(userId: number, requestId: string) {
  return `baziDiagnosis/${userId}/${requestId}`;
}
export function baziRefundKey(userId: number, requestId: string) {
  return `baziDiagnosis-refund/${userId}/${requestId}`;
}
/** jobId 由 (userId, requestId) 派生：同一 requestId 永远落到同一单；别人的 jobId 在本人前缀下不存在。 */
export function deriveBaziJobId(userId: number, requestId: string) {
  return `bz_${createHash("sha256").update(`${userId}:${requestId}`).digest("hex").slice(0, 32)}`;
}
export function baziJobPrefix(userId: number, jobId: string) {
  return `${BAZI_DIAGNOSIS_ROOT}/${userId}/${jobId}`;
}
function ledgerName(kind: "open" | "closed", userId: number, jobId: string) {
  return `${BAZI_DIAGNOSIS_ROOT}/_ledger/${kind}/${userId}__${jobId}.json`;
}

// ─── 状态 ─────────────────────────────────────────────

export type BaziStage = "queued" | "charting" | "matching" | "writing" | "crossing" | "appendix" | "assembling" | "done" | "failed";
const STAGE_LABEL_ZH: Record<BaziStage, string> = {
  queued: "排队中",
  charting: "正在排盘",
  matching: "正在比对命理依据",
  writing: "正在撰写报告",
  crossing: "正在合看各项",
  appendix: "正在整理附录",
  assembling: "正在整理结果",
  done: "已完成",
  failed: "未完成",
};

export type BaziFailureCode = "model_failed" | "insufficient_credits" | "interrupted" | "internal";
const FAILURE_TEXT: Record<BaziFailureCode, string> = {
  model_failed: "报告生成暂不可用，请稍后重新发起",
  insufficient_credits: "积分不足，请充值后重新发起",
  interrupted: "任务因服务重启中断，请重新发起",
  internal: "诊断失败，请稍后重新发起",
};

export type BaziJobState = {
  jobId: string;
  userId: number;
  requestId: string;
  status: BaziDiagnosisStatus;
  stage: BaziStage;
  span: BaziSpan;
  topics: BaziTopic[];
  createdAt: string;
  updatedAt: string;
  heartbeatAt: string;
  instanceId: string;
  /** 标价（契约函数算出；特权账号仍记标价，便于对账） */
  listPrice: number;
  /** 实际扣费（特权账号 0；扣费前为 0；扣费请求发出前先记标价，异常时按 chargeKey 查账退） */
  charged: number;
  privileged: boolean;
  /** 本单是否含站长专属内容（仅管理员本人 + includeAdminOnly） */
  includeAdminOnly: boolean;
  /** 逐月细断加购 */
  includeMonthly: boolean;
  /** 婚姻状况（旧单没有 = 未提供） */
  marital?: { status: BaziMaritalStatus; singleStage?: BaziSingleStage };
  /** 往后大势的长度（加购或单身在学自动带；没有 = 不出这一页） */
  outlookSpan?: BaziOutlookSpan;
  refund: "none" | "pending" | "done";
  failureCode?: BaziFailureCode;
  /** 成文调用进度（进度条用）：已完成 / 总数；匹配完成后才有总数 */
  calls?: { done: number; total: number };
  /** 已完成的成文单元（intro / frame / 勾选项 / cross） */
  written: string[];
  ruleTable: { version: string; objectName: string; generation: string; droppedRuleCount?: number };
  engineVersion: string;
};

export type BaziStoredResult = {
  jobId: string;
  span: BaziSpan;
  topics: BaziTopic[];
  startYear: number;
  chart: BaziChartSummary;
  introZh: string;
  /** 报告框架（含 cross；cover.imageUrl 可能晚到，另存 cover-image.json，读取时合并） */
  frame: BaziReportFrame;
  sections: BaziTopicSection[];
  /** 站长专属 · 不属于任何勾选项（仅管理员本人 + includeAdminOnly 的单才有） */
  adminOnlyOtherZh?: string[];
  monthlyYears: number[];
  ruleTable: BaziJobState["ruleTable"];
  engineVersion: string;
  includeAdminOnly: boolean;
  usedBy: Record<string, BaziWriteUsed>;
  completedAt: string;
  /** 婚姻状况（旧单没有） */
  marital?: BaziJobState["marital"];
};

// ─── 依赖（测试全部注入） ─────────────────────────────

export type BaziDiagnosisDeps = {
  createIfAbsent: (objectName: string, buffer: Buffer, contentType: string) => Promise<{ created: boolean }>;
  put: (objectName: string, buffer: Buffer, contentType: string) => Promise<void>;
  read: (objectName: string) => Promise<Buffer | null>;
  list: (prefix: string) => Promise<string[]>;
  ruleTable: () => Promise<LoadedBaziRuleTable>;
  match: (table: BaziRuleTable, chart: BaziChart, years: YearContext[], topics: readonly BaziRuleTopic[], opts?: BaziMatchOptions) => BaziMatchResult | Promise<BaziMatchResult>;
  writer: BaziWriterDeps;
  /** 逐月事实（引擎 getMonthsContext） */
  months: BaziMonthsProvider;
  /** 象意图（server/services/baziReport，另一人实现）：失败或 null 都不算任务失败 */
  coverImage: (args: { jobId: string; userId: number; frame: BaziReportFrame }) => Promise<{ imageUrl: string } | null>;
  /** 象意图地址读取时现签（存下来的签名地址 7 天后失效）；未提供时退回存档里的地址。 */
  signCoverImage?: (userId: number, jobId: string) => Promise<string | null>;
  balance: (userId: number) => Promise<{ totalAvailable: number }>;
  charge: (userId: number, amount: number, action: string, description: string, opts: { chargeKey: string }) => Promise<{ success: boolean; cost: number }>;
  refund: (input: { userId: number; chargeKey: string; refundKey: string; reason: string; actionForLog: string }) => Promise<{ refunded: number }>;
  now: () => number;
  log: (line: string) => void;
};

const INSTANCE_ID = `${String(process.env.FLY_MACHINE_ID || os.hostname()).slice(0, 40)}:${randomUUID().slice(0, 8)}`;

let gcsModule: typeof import("../gcs") | undefined;
async function gcs() {
  gcsModule ??= await import("../gcs");
  return gcsModule;
}
function gcsNotFound(error: unknown) {
  return error instanceof Error && /^gcs_(?:stat|download)_failed:404(?:$|:)/.test(error.message);
}
async function gsUri(objectName: string) {
  return `gs://${(await gcs()).getGcsBucketName()}/${objectName}`;
}

/**
 * 计算层应期选项：匹配器、时间点合成与成文的分运说法用同一份。
 * 现为引擎缺省（1.6.0 起大运分前后五年：天干管前五年、地支管后五年；统看条件、提前引动不用），显式写出以免各处漂移。
 */
export const BAZI_TIMING_OPTIONS: TimingOptions = { luckSplitMode: "halves", luckWholeViewConditions: false, luckEarlyTriggers: false };

/**
 * 匹配器第 5 个参数。此前 service 不传：months / monthYears 缺省为空 → scope = "month" 的流月规则一条都不判；
 * timing 与候选选项走缺省。现在：
 * - monthYears = 本单跨度内的全部干支年（流月规则逐月判定；与是否加购「逐月」无关，逐月成文另由 baziMonthlyYears 决定）；
 * - timing = BAZI_TIMING_OPTIONS（与合成层同一份）；
 * - candidates：取引擎缺省（站长 2026-12-04 定案：家里的库刑冲即开；外面的库力量不够不开，比不出来降权开）。
 */
export function baziMatchOptions(spanYears: readonly number[]): BaziMatchOptions {
  return { monthYears: spanYears.slice(), timing: BAZI_TIMING_OPTIONS, candidates: {} };
}

/** shared/baziRules/index.ts（另一人实现中）：运行时才载入，单测注入假实现不触发。 */
async function baziRulesModule() {
  return (await import("../../../shared/baziRules")) as unknown as {
    matchBaziRules: (table: BaziRuleTable, chart: BaziChart, years: YearContext[], topics: readonly BaziRuleTopic[], opts?: BaziMatchOptions) => BaziMatchResult;
    validateBaziRuleTable: (raw: unknown) => unknown;
  };
}

const realDeps: BaziDiagnosisDeps = {
  createIfAbsent: async (objectName, buffer, contentType) => ({ created: (await (await gcs()).uploadBufferToGcsIfAbsent({ objectName, buffer, contentType })).created }),
  put: async (objectName, buffer, contentType) => {
    await (await gcs()).uploadBufferToGcs({ objectName, buffer, contentType });
  },
  read: async (objectName) => {
    try {
      return (await (await gcs()).downloadGcsObjectVersioned({ gcsUri: await gsUri(objectName) })).buffer;
    } catch (error) {
      if (gcsNotFound(error)) return null;
      throw error;
    }
  },
  list: async (prefix) => (await gcs()).listGcsObjectNamesByPrefix({ prefix, allPages: true }),
  ruleTable: () => loadBaziRuleTable({
    fetch: async (objectName) => {
      try {
        const r = await (await gcs()).downloadGcsObjectVersioned({ gcsUri: await gsUri(objectName) });
        return { buffer: r.buffer, generation: r.generation };
      } catch (error) {
        if (gcsNotFound(error)) return null;
        throw error;
      }
    },
    validate: async (raw) => sanitizeBaziRuleTable((await baziRulesModule()).validateBaziRuleTable, raw),
    now: () => Date.now(),
    log: (line) => console.log(line),
  }),
  match: async (table, chart, years, topics, opts) => (await baziRulesModule()).matchBaziRules(table, chart, years, topics, opts),
  writer: realBaziWriterDeps,
  months: engineMonthsProvider,
  coverImage: async (args) => {
    const { generateBaziCoverImage } = await import("../baziReport/coverImage");
    return generateBaziCoverImage(args);
  },
  signCoverImage: async (userId, jobId) => {
    const { signBaziCoverImageUrl } = await import("../baziReport/coverImage");
    return signBaziCoverImageUrl(userId, jobId);
  },
  balance: async (userId) => (await import("../../credits")).getCredits(userId),
  charge: async (userId, amount, action, description, opts) => (await import("../../credits")).deductCreditsAmount(userId, amount, action, description, opts),
  refund: async (input) => (await import("../../credits")).refundChargeByKey(input),
  now: () => Date.now(),
  log: (line) => console.log(line),
};

type Ctx = { d: BaziDiagnosisDeps };
const ctxOf = (deps: Partial<BaziDiagnosisDeps>): Ctx => ({ d: { ...realDeps, ...deps } });
const json = (v: unknown) => Buffer.from(JSON.stringify(v));
const iso = (ms: number) => new Date(ms).toISOString();
async function readJson<T>(d: BaziDiagnosisDeps, objectName: string): Promise<T | null> {
  const buf = await d.read(objectName);
  if (!buf) return null;
  try {
    return JSON.parse(buf.toString("utf8")) as T;
  } catch {
    return null;
  }
}

// ─── 进程内任务表与事件 ───────────────────────────────

type LiveJob = { state: BaziJobState; chart?: BaziChartSummary; introZh?: string; frame?: BaziReportFrame; sections: Map<BaziTopic, BaziTopicSection>; controller: AbortController };
const live = new Map<string, LiveJob>();
/** 象意图在途（任务结束后仍可能在跑；流式推 done 前最多等它 BAZI_COVER_IMAGE_WAIT_MS） */
const coverPending = new Map<string, Promise<void>>();
const bus = new EventEmitter();
bus.setMaxListeners(0);
const notify = (jobId: string) => bus.emit(jobId);

/** 仅测试用：清进程内任务表。 */
export function resetBaziDiagnosisRuntimeForTest() {
  live.clear();
  coverPending.clear();
  bus.removeAllListeners();
}

async function writeState(c: Ctx, state: BaziJobState) {
  state.updatedAt = iso(c.d.now());
  await c.d.put(`${baziJobPrefix(state.userId, state.jobId)}/state.json`, json(state), "application/json");
  notify(state.jobId);
}

/** 失败结单：写失败状态 → 按 chargeKey 原路全额退（refundKey 幂等）→ 退成才写结单登记；退款失败保留 pending，下次查询 / 清扫重试。 */
async function failJob(c: Ctx, state: BaziJobState, code: BaziFailureCode) {
  if (state.status === "done") return;
  state.status = "failed";
  state.stage = "failed";
  state.failureCode = code;
  state.refund = state.charged > 0 ? "pending" : "none";
  await writeState(c, state).catch((error) => c.d.log(`[baziDiagnosis] state_write_failed job=${state.jobId} ${error instanceof Error ? error.name : "error"}`));
  await settleRefund(c, state);
  c.d.log(`[baziDiagnosis] failed job=${state.jobId} user=${state.userId} code=${code} refund=${state.refund}`);
}

async function settleRefund(c: Ctx, state: BaziJobState) {
  if (state.refund === "pending") {
    try {
      const r = await c.d.refund({
        userId: state.userId,
        chargeKey: baziChargeKey(state.userId, state.requestId),
        refundKey: baziRefundKey(state.userId, state.requestId),
        reason: "八字诊断失败退回",
        actionForLog: "baziDiagnosis",
      });
      // 账上查不到这笔扣费（扣费请求异常、实际未落账）：按未扣处理，前台不说「已退回」。
      if (!(r.refunded > 0)) state.charged = 0;
      state.refund = state.charged > 0 ? "done" : "none";
      await writeState(c, state);
    } catch (error) {
      c.d.log(`[baziDiagnosis] refund_pending job=${state.jobId} user=${state.userId} ${error instanceof Error ? error.name : "error"}`);
      return;
    }
  }
  await c.d.createIfAbsent(ledgerName("closed", state.userId, state.jobId), json({ at: iso(c.d.now()), status: state.status }), "application/json").catch(() => {});
}

// ─── 对外：报价 / 能力 / 开单 / 查询 / 流式 ───────────

/** 报价输入：契约里定义（与开单同一套婚姻 / 加购字段），这里转出 */
export { baziQuoteInputSchema };
export const baziGetInputSchema = z.object({ jobId: z.string().regex(BAZI_JOB_ID_RE) });

/** 业务错误：路由层映射为 TRPCError（message 即前台可见文案）。 */
export class BaziDiagnosisError extends Error {
  constructor(readonly code: "BAD_REQUEST" | "NOT_FOUND" | "PAYMENT_REQUIRED" | "SERVICE_UNAVAILABLE" | "INTERNAL_SERVER_ERROR", message: string) {
    super(message);
    this.name = "BaziDiagnosisError";
  }
}

export type BaziDiagnosisUser = { id: number; role?: string | null };

/**
 * 报价：credits 为标价（契约 baziDiagnosisPrice，含逐月与往后大势加购，与开单扣费同一个函数）；
 * monthlyAddonCredits 为本时段逐月加购价；outlookCredits / outlookSpan 为往后大势这一项实际收的钱与实际出的长度（契约 baziOutlookPlan）。
 */
export function quoteBaziDiagnosis(
  user: BaziDiagnosisUser,
  input: z.infer<typeof baziQuoteInputSchema>,
): { credits: number; privileged: boolean; monthlyAddonCredits: number; outlookCredits: number; outlookSpan: BaziOutlookSpan | null } {
  const outlook = baziOutlookPlan(input);
  return {
    credits: baziDiagnosisPrice(input),
    privileged: isPrivilegedUser(user),
    monthlyAddonCredits: baziMonthlyAddonCredits(input.span),
    outlookCredits: outlook.credits,
    outlookSpan: outlook.span,
  };
}

export function baziDiagnosisCapability(user: BaziDiagnosisUser): { canIncludeAdminOnly: boolean } {
  return { canIncludeAdminOnly: isAdminSelf(user) };
}

const SERVICE_UNAVAILABLE_TEXT = "诊断服务暂时不可用，本次未扣积分，请稍后再试";

/**
 * 开单（幂等）：jobId = f(userId, requestId)；已登记直接返回同一 jobId（不重复扣、不重复调模型）。
 * 顺序：排盘（出生信息有误 → 业务句，不扣）→ 规则表载入与校验（不可用 → 业务句，不扣）→ 余额预检
 * → request.json 条件创建占号 → 扣费（不足 → 结单、不扣）→ 后台成文。
 */
export async function startBaziDiagnosis(
  user: BaziDiagnosisUser,
  input: BaziDiagnosisInput,
  deps: Partial<BaziDiagnosisDeps> = {},
): Promise<{ jobId: string; promise?: Promise<void> }> {
  const c = ctxOf(deps);
  const jobId = deriveBaziJobId(user.id, input.requestId);
  const prefix = baziJobPrefix(user.id, jobId);
  if (live.has(jobId) || (await c.d.read(`${prefix}/request.json`))) return { jobId };

  const includeMonthly = input.includeMonthly === true;

  const nowMs = c.d.now();
  let prepared: BaziPrepared;
  try {
    prepared = prepareBaziChart(input, nowMs);
  } catch (error) {
    if (error instanceof BaziSpanError) throw new BaziDiagnosisError("BAD_REQUEST", "起算年份超出可推算范围，请调整后重试");
    c.d.log(`[baziDiagnosis] chart_failed user=${user.id} ${error instanceof Error ? error.message.slice(0, 80) : "error"}`);
    throw new BaziDiagnosisError("BAD_REQUEST", "出生信息无法排盘，请核对出生日期与时间后重试");
  }

  // 逐月事实（引擎）：取不到同样在扣费之前拦下
  const monthlyYears = baziMonthlyYears(input.span, prepared.spanYears, includeMonthly);
  const monthFacts = new Map<number, BaziMonthFact[]>();
  try {
    for (const y of monthlyYears) {
      const list = await c.d.months(prepared.chart, y, BAZI_TIMING_OPTIONS);
      if (list.length !== 12) throw new Error(`months_${y}_${list.length}`);
      monthFacts.set(y, list);
    }
  } catch (error) {
    c.d.log(`[baziDiagnosis] month_facts_unavailable user=${user.id} ${error instanceof Error ? error.message.slice(0, 80) : "error"}`);
    throw new BaziDiagnosisError("SERVICE_UNAVAILABLE", SERVICE_UNAVAILABLE_TEXT);
  }

  let table: LoadedBaziRuleTable;
  try {
    table = await c.d.ruleTable();
  } catch (error) {
    c.d.log(`[baziDiagnosis] rule_table_unavailable user=${user.id} ${error instanceof BaziRuleTableUnavailableError ? error.reason : error instanceof Error ? error.name : "error"}`);
    throw new BaziDiagnosisError("SERVICE_UNAVAILABLE", SERVICE_UNAVAILABLE_TEXT);
  }

  const privileged = isPrivilegedUser(user);
  // 标价只在契约 baziDiagnosisPrice 里算（与报价、前台显示同源）
  const listPrice = baziDiagnosisPrice(input);
  const outlookPlan = baziOutlookPlan(input);
  const maritalStatus = baziMaritalOf(input);
  const price = privileged ? 0 : listPrice;
  if (price > 0 && (await c.d.balance(user.id)).totalAvailable < price) {
    throw new BaziDiagnosisError("PAYMENT_REQUIRED", `积分不足：本次需要 ${price} 积分，请充值后再试`);
  }
  const includeAdminOnly = shouldIncludeAdminOnly(user, input.includeAdminOnly);
  const now = iso(nowMs);
  const claim = await c.d.createIfAbsent(`${prefix}/request.json`, json({
    jobId, userId: user.id, requestId: input.requestId, input, includeAdminOnlyEffective: includeAdminOnly, includeMonthly, monthlyYears, privileged, listPrice, price,
    startYear: prepared.startYear, spanYears: prepared.spanYears, ruleTableVersion: table.version, engineVersion: ENGINE_VERSION, createdAt: now,
  }), "application/json");
  if (!claim.created) return { jobId };

  const state: BaziJobState = {
    jobId, userId: user.id, requestId: input.requestId, status: "queued", stage: "queued", span: input.span, topics: [...input.topics],
    createdAt: now, updatedAt: now, heartbeatAt: now, instanceId: INSTANCE_ID, listPrice, charged: 0, privileged, includeAdminOnly, includeMonthly,
    ...(maritalStatus !== "unknown" ? { marital: { status: maritalStatus, ...(maritalStatus === "single" && input.singleStage ? { singleStage: input.singleStage } : {}) } } : {}),
    ...(outlookPlan.span ? { outlookSpan: outlookPlan.span } : {}),
    refund: "none", written: [], ruleTable: { version: table.version, objectName: table.objectName, generation: table.generation, droppedRuleCount: table.dropped.length }, engineVersion: ENGINE_VERSION,
  };
  const controller = new AbortController();
  const job: LiveJob = { state, sections: new Map(), controller };
  live.set(jobId, job);
  try {
    await writeState(c, state);
    await c.d.createIfAbsent(ledgerName("open", user.id, jobId), json({ at: now }), "application/json");
  } catch {
    live.delete(jobId);
    await failJob(c, state, "internal");
    throw new BaziDiagnosisError("INTERNAL_SERVER_ERROR", "诊断暂不可用，请稍后重新发起");
  }

  if (price > 0) {
    // 先记待扣并落盘：扣费请求异常（可能已落账）或扣费后进程中断时，失败结单按 chargeKey 查账原路退。
    // 待扣状态写不进就不扣费——否则扣了却没有记录，中断后没人退。
    state.charged = price;
    try {
      await writeState(c, state);
    } catch {
      state.charged = 0;
      live.delete(jobId);
      await failJob(c, state, "internal");
      throw new BaziDiagnosisError("INTERNAL_SERVER_ERROR", "诊断暂不可用，本次未扣积分，请稍后重新发起");
    }
    let deduction: { success: boolean; cost: number };
    try {
      deduction = await c.d.charge(user.id, price, "baziDiagnosis", `国学传统 · 八字诊断（${BAZI_SPAN_LABEL_ZH[input.span]}，${input.topics.length} 项${outlookPlan.span ? `，${BAZI_OUTLOOK_TITLE_ZH}${BAZI_OUTLOOK_SPAN_LABEL_ZH[outlookPlan.span]}` : ""}）`, { chargeKey: baziChargeKey(user.id, input.requestId) });
    } catch (error) {
      c.d.log(`[baziDiagnosis] charge_error job=${jobId} user=${user.id} ${error instanceof Error ? error.name : "error"}`);
      live.delete(jobId);
      await failJob(c, state, "internal");
      throw new BaziDiagnosisError("INTERNAL_SERVER_ERROR", "扣费暂不可用，请稍后重新发起");
    }
    if (!deduction.success) {
      state.charged = 0;
      live.delete(jobId);
      await failJob(c, state, "insufficient_credits");
      throw new BaziDiagnosisError("PAYMENT_REQUIRED", `积分不足：本次需要 ${price} 积分，请充值后再试`);
    }
    state.charged = deduction.cost;
    await writeState(c, state).catch(() => {});
    c.d.log(`[baziDiagnosis] charged job=${jobId} user=${user.id} credits=${deduction.cost}`);
  }

  c.d.log(`[baziDiagnosis] start job=${jobId} user=${user.id} span=${input.span} topics=${input.topics.length} table=${table.version} privileged=${privileged ? 1 : 0} adminOnly=${includeAdminOnly ? 1 : 0}`);
  const promise = runBaziJob(c, job, input, prepared, table, { monthlyYears, monthFacts }).finally(() => live.delete(jobId));
  void promise.catch(() => {});
  return { jobId, promise };
}

async function runBaziJob(
  c: Ctx, job: LiveJob, input: BaziDiagnosisInput, prepared: BaziPrepared, table: LoadedBaziRuleTable,
  monthly: { monthlyYears: number[]; monthFacts: Map<number, BaziMonthFact[]> },
): Promise<void> {
  const { state, controller } = job;
  const prefix = baziJobPrefix(state.userId, state.jobId);
  let timer = setTimeout(() => controller.abort(new Error("job_timeout")), BAZI_JOB_TIMEOUT_MS);
  timer.unref?.();
  /** 总时限按调用数放宽：大运档加购逐月一单可达六七十次调用 */
  const rearmTimeout = (totalCalls: number) => {
    clearTimeout(timer);
    timer = setTimeout(() => controller.abort(new Error("job_timeout")), baziJobTimeoutMs(totalCalls));
    timer.unref?.();
  };
  const heartbeat = setInterval(() => {
    state.heartbeatAt = iso(c.d.now());
    void writeState(c, state).catch(() => {});
  }, BAZI_HEARTBEAT_MS);
  heartbeat.unref?.();
  let failure: BaziFailureCode = "internal";
  const stage = async (next: BaziStage) => {
    controller.signal.throwIfAborted();
    state.status = "running";
    state.stage = next;
    state.heartbeatAt = iso(c.d.now());
    await writeState(c, state);
  };
  const aborted = new Promise<never>((_, reject) => {
    controller.signal.addEventListener("abort", () => reject(controller.signal.reason), { once: true });
  });
  void aborted.catch(() => {});

  const marital = baziMaritalOf({ maritalStatus: state.marital?.status });
  const singleStage = state.marital?.singleStage;
  const futureChildren = futureChildrenFor(marital) && state.topics.includes("children");
  const work = async () => {
    await stage("charting");
    const summary = buildChartSummary(prepared.chart, prepared.years);
    await c.d.createIfAbsent(`${prefix}/chart.json`, json({
      summary, engineVersion: ENGINE_VERSION, startYear: prepared.startYear, spanYears: prepared.spanYears,
      ...(prepared.luckStep ? { luckStep: prepared.luckStep } : {}), chart: prepared.chart, years: prepared.years,
      monthlyYears: monthly.monthlyYears, monthFacts: Object.fromEntries(monthly.monthFacts),
    }), "application/json");
    job.chart = summary;
    notify(state.jobId);

    await stage("matching");
    const matched = await c.d.match(table.table, prepared.chart, prepared.years, matchTopicsFor(state.topics), baziMatchOptions(prepared.spanYears));
    // 站长专属剔除在进提示词之前；存档里也只留过滤后的命中（被剔除的只记条数）。
    const audience = filterHitsForAudience(matched.hits, state.includeAdminOnly);
    const grouped = groupHits(audience.hits, state.topics);
    await c.d.createIfAbsent(`${prefix}/match.json`, json({
      tableVersion: matched.tableVersion, ruleTable: state.ruleTable, engineVersion: ENGINE_VERSION, topics: matchTopicsFor(state.topics),
      hits: audience.hits, removedAdminOnly: audience.removedAdminOnly,
      // 供站长调试：判不了的规则（数量、id、原因）与载入时剔除的问题规则；不进用户结果
      unevaluableCount: matched.unevaluable.length, unevaluableIds: matched.unevaluable.map((u) => u.ruleId), unevaluable: matched.unevaluable,
      droppedRuleCount: table.dropped.length, droppedRules: table.dropped,
    }), "application/json");
    // 应期点：函数按岁运推到年、月、日（模型只润色文字）；合成失败不拖垮整单，只是本单没有时间点
    let timingByTopic: ComposedTimingPoints = {};
    try {
      // 规则主题为 timing 等底层主题的按 eventTopic 归栏；缺 eventTopic 的按星动 / 宫动推唯一事项；漏斗与丢失原因进 diagnostics
      const eventTopicByRule = new Map<string, BaziTopic>();
      table.table.rules.forEach((r) => { if (r.eventTopic) eventTopicByRule.set(r.id, r.eventTopic); });
      const diagnostics = emptyTimingDiagnostics();
      const candidates = timingCandidatesFromMatch(matched.timingCandidates, audience.hits, {
        topics: state.topics, includeAdminOnly: state.includeAdminOnly, eventTopicOf: (id) => eventTopicByRule.get(id), chart: prepared.chart, diagnostics,
      });
      // 规则层线索级命中：引擎兜底时可顶一层互证
      const clues = timingCluesFromHits(audience.hits, { topics: state.topics, includeAdminOnly: state.includeAdminOnly, eventTopicOf: (id) => eventTopicByRule.get(id) });
      // 应期点只取下单时刻所在流月及之后（下单时刻 = state.createdAt，重启续跑也按原下单时刻，不随续跑漂移）
      const orderedMs = Date.parse(state.createdAt);
      const notBefore = Number.isFinite(orderedMs) ? timingMonthAt(orderedMs) : timingMonthAt(c.d.now());
      timingByTopic = composeTimingPoints({ chart: prepared.chart, years: prepared.spanYears, topics: state.topics, candidates, clues, includeAdminOnly: state.includeAdminOnly, timing: BAZI_TIMING_OPTIONS, diagnostics, notBefore });
      // 护神受伤（大运 / 流年天干克、合贵点的护神）并进财运、感情、事业的可能事件应期
      try {
        timingByTopic = mergeGuardianPoints(timingByTopic, { chart: prepared.chart, years: prepared.spanYears, topics: state.topics, timing: BAZI_TIMING_OPTIONS, notBefore });
      } catch (error) {
        c.d.log(`[baziDiagnosis] guardian_points_failed job=${state.jobId} ${error instanceof Error ? error.message.slice(0, 120) : "error"}`);
      }
      // 婚姻状况：感情应期（含兜底句）只留对应的一边；单身、离异的子女不出应期（只讲底子、不列年份）
      timingByTopic = applyMaritalToTimingPoints(timingByTopic, marital);
      await c.d.createIfAbsent(`${prefix}/timing.json`, json({ candidates, byTopic: timingByTopic, diagnostics }), "application/json");
      if (diagnostics.routing.unroutable) c.d.log(`[baziDiagnosis] timing_unroutable job=${state.jobId} count=${diagnostics.routing.unroutable}`);
    } catch (error) {
      timingByTopic = {};
      c.d.log(`[baziDiagnosis] timing_points_failed job=${state.jobId} ${error instanceof Error ? error.message.slice(0, 120) : "error"}`);
    }
    if (matched.unevaluable.length) c.d.log(`[baziDiagnosis] unevaluable job=${state.jobId} count=${matched.unevaluable.length} ids=${matched.unevaluable.map((u) => u.ruleId).slice(0, 30).join(",")}`);

    await stage("writing");
    failure = "model_failed";
    const usedBy: Record<string, BaziWriteUsed> = {};
    const saveFor = (unit: string) => (name: string, value: unknown) => c.d.createIfAbsent(`${prefix}/evidence/${unit}/${name}.json`, json(value), "application/json");
    const done = async (unit: string) => {
      if (state.status !== "running") return;
      state.written = [...state.written, unit];
      await writeState(c, state);
    };
    // 进度：开篇 + 框架 + 每项主调用 +（加购）每项 × 每年逐月 +（两项以上）合看 +（站长附录）
    const monthYears = prepared.years.filter((y) => monthly.monthlyYears.includes(y.year));
    // 各年这步运的前五年 / 后五年（与匹配器、合成层同一份 timing），给成文说清分运
    const luckPeriods = luckPeriodsOf(prepared.chart, prepared.years, BAZI_TIMING_OPTIONS);
    const adminOtherPayload = state.includeAdminOnly ? buildAdminOtherPayload({ years: prepared.years, background: grouped.background }) : null;
    // 干支关系索引（原局 + 大运 + 流年 + 已取的流月）：成文提到的关系必须在这里找得到
    const relationIndex = buildRelationIndex(prepared.chart, prepared.years, Array.from(monthly.monthFacts.values()).reduce<BaziMonthFact[]>((a, b) => a.concat(b), []));
    // 逐月三栏（财 / 情 / 事业）：加购逐月且勾了其中至少一项才出，每年一次成文
    const gridColumns = monthYears.length ? monthGridColumnsFor(state.topics) : [];
    const gridYears = gridColumns.length ? monthYears : [];
    // 将来的孩子不出逐月；多线合看只合有逐年的项
    const monthTopicCount = state.topics.length - (futureChildren ? 1 : 0);
    const crossTopicCount = state.topics.length - (futureChildren ? 1 : 0);
    const outlookOn = !!state.outlookSpan;
    const total = 2 + state.topics.length + monthTopicCount * monthYears.length + gridYears.length + (crossTopicCount >= 2 ? 1 : 0) + (adminOtherPayload?.adminHits.length ? 1 : 0) + (outlookOn ? 1 : 0);
    state.calls = { done: 0, total };
    await writeState(c, state);
    rearmTimeout(total);
    // 全单共用一个限流器（并发上限 BAZI_WRITE_CONCURRENCY），逐月调用在该项主调用写完后再入队
    const limit = createLimiter(BAZI_WRITE_CONCURRENCY, controller.signal);
    const call = async <T>(unit: string, instructions: string, payload: unknown, accept: (raw: unknown) => T): Promise<T> => {
      const r = await limit(() => writeWithFallback(c.d.writer, saveFor(unit), instructions, payload, accept));
      usedBy[unit] = r.used;
      if (state.status === "running" && state.calls) {
        state.calls = { done: state.calls.done + 1, total: state.calls.total };
        await writeState(c, state);
      }
      return r.value;
    };

    const introTask = async () => {
      const payload = buildIntroPayload({ gender: input.gender, span: state.span, summary, years: prepared.years, background: grouped.background, byTopic: grouped.byTopic, luckPeriods });
      const value = await call("intro", buildIntroInstructions(), payload, (raw) => acceptIntroOutput(raw, payload, relationIndex));
      await c.d.createIfAbsent(`${prefix}/sections/intro.json`, json({ introZh: value }), "application/json");
      job.introZh = value;
      await done("intro");
    };
    const frameTask = async () => {
      const payload = buildFramePayload({ gender: input.gender, span: state.span, topics: state.topics, chart: prepared.chart, summary, years: prepared.years, background: grouped.background, byTopic: grouped.byTopic, luckPeriods, timing: BAZI_TIMING_OPTIONS });
      const value = await call("frame", buildFrameInstructions(), payload,
        (raw) => acceptFrameOutput(raw, payload, { chart: prepared.chart, years: prepared.years, summary, span: state.span, topics: state.topics, relationIndex, coverPalette: input.coverPalette, coverStyle: input.coverStyle }));
      await c.d.createIfAbsent(`${prefix}/sections/frame.json`, json(value), "application/json");
      job.frame = value;
      startCoverImage(c, state, value);
      await done("frame");
    };
    const topicTask = async (topic: BaziTopic) => {
      const topicHits = grouped.byTopic.get(topic) ?? [];
      const future = topic === "children" && futureChildren;
      const guide = singleGuideFor(topic, marital);
      const payload = buildTopicPayload({ topic, gender: input.gender, span: state.span, summary, years: prepared.years, hits: topicHits, includeAdminOnly: state.includeAdminOnly, timingPoints: timingByTopic[topic] ?? [], luckPeriods, marital, singleStage, natalOnly: future, chart: prepared.chart });
      let section = await call(topic, buildTopicInstructions({ includeAdminOnly: !!payload.adminHits?.length, includeMonthly: state.includeMonthly, timingPoints: !!payload.timingPoints?.length, topic, marital, singleStage, futureChildren: future, singleGuide: guide }), payload,
        (raw) => acceptTopicOutput(raw, payload, topic, { span: state.span, includeMonthly: state.includeMonthly, relationIndex, marital, futureChildren: future, singleGuide: guide }));
      if (monthYears.length && !future) {
        // 逐月：按年各一次调用（输入含该项已写好的当年结论）；section 等该项全部月份完成后才推
        const rows = await Promise.all(monthYears.map(async (y) => {
          const facts = monthly.monthFacts.get(y.year) ?? [];
          const mp = buildMonthPayload({ topic, gender: input.gender, year: y, years: prepared.years, hits: topicHits, facts, section, luckPeriods, chart: prepared.chart });
          const months = await call(`${topic}/months-${y.year}`, buildMonthInstructions(), mp, (raw) => acceptMonthOutput(raw, mp, facts, relationIndex));
          await c.d.createIfAbsent(`${prefix}/sections/${topic}-months-${y.year}.json`, json(months), "application/json");
          return months;
        }));
        const months = rows.flat();
        const windows = pickWindowsFromMonths(months);
        section = { ...section, months, ...(windows.length ? { windows } : {}) };
      }
      await c.d.createIfAbsent(`${prefix}/sections/${topic}.json`, json(section), "application/json");
      job.sections.set(topic, section);
      await done(topic);
    };
    // 往后大势（加购，或单身在学自动带）：按大运前后五年分段；断语只取大运层命中（原局作底），一次成文
    let outlook: BaziOutlookBlock | undefined;
    const outlookTask = async () => {
      if (!state.outlookSpan) return;
      const ranges = outlookRanges(prepared.chart, prepared.startYear, state.outlookSpan);
      if (!ranges.length) {
        c.d.log(`[baziDiagnosis] outlook_no_range job=${state.jobId}`);
        if (state.calls) state.calls = { done: state.calls.done + 1, total: state.calls.total };
        return;
      }
      const oYears = getYearsContext(prepared.chart, { fromYear: ranges[0]!.fromYear, toYear: ranges[ranges.length - 1]!.toYear });
      const oMatch = await c.d.match(table.table, prepared.chart, oYears, matchTopicsFor(BAZI_OUTLOOK_TOPICS), baziMatchOptions(oYears.map((y) => y.year)));
      const oHits = filterHitsForAudience(oMatch.hits, false).hits;
      const birthYear = input.birth.year;
      const payload = buildOutlookPayload({ gender: input.gender, ranges, years: oYears, hits: oHits, marital, singleStage, birthYear, span: state.outlookSpan, chart: prepared.chart });
      const oIndex = buildRelationIndex(prepared.chart, oYears);
      const span = state.outlookSpan;
      outlook = await call("outlook", buildOutlookInstructions(marital), payload, (raw) => acceptOutlookOutput(raw, payload, { ranges, birthYear, marital, span, relationIndex: oIndex }));
      await c.d.createIfAbsent(`${prefix}/sections/outlook.json`, json(outlook), "application/json");
      await done("outlook");
    };
    await Promise.all([introTask(), frameTask(), ...state.topics.map(topicTask), outlookTask()]);
    const sections = state.topics.map((t) => job.sections.get(t)!);

    let frame: BaziReportFrame = job.frame!;
    if (outlook) {
      frame = { ...frame, outlook };
      job.frame = { ...(job.frame ?? frame), outlook };
    }

    // 逐月三栏：引动关系由函数分栏（引擎值），模型每年写一次意思句与年总纲；成文失败只留引动关系，不拖垮整单
    if (gridYears.length) {
      const gridHits = gridColumns.reduce<typeof audience.hits>((a, c) => a.concat(grouped.byTopic.get(c) ?? []), []);
      const gridRows = await Promise.all(gridYears.map(async (y): Promise<BaziMonthGridYear> => {
        const facts = monthly.monthFacts.get(y.year) ?? [];
        const base = buildMonthGridYear({ chart: prepared.chart, year: y, facts, columns: gridColumns, hits: gridHits });
        const gp = buildMonthGridPayload({ gender: input.gender, year: y, years: prepared.years, grid: base, columns: gridColumns, hits: gridHits, sections, natalStructure: summary.natalStructure, luckPeriods });
        let value = base;
        try {
          value = await call(`grid-${y.year}`, buildMonthGridInstructions(), gp,
            (raw) => acceptMonthGridOutput(raw, base, (mi) => monthRelationIndex(prepared.chart, y, facts.find((f) => f.monthIndex === mi) ?? facts[0]!)));
        } catch (error) {
          if (controller.signal.aborted) throw error;
          c.d.log(`[baziDiagnosis] grid_write_failed job=${state.jobId} year=${y.year} ${error instanceof Error ? error.message.slice(0, 120) : "error"}`);
          if (state.status === "running" && state.calls) state.calls = { done: state.calls.done + 1, total: state.calls.total };
        }
        await c.d.createIfAbsent(`${prefix}/sections/grid-${y.year}.json`, json(value), "application/json");
        return value;
      }));
      const monthGrid: BaziMonthGrid = { columns: gridColumns, years: gridRows };
      await c.d.createIfAbsent(`${prefix}/sections/grid.json`, json(monthGrid), "application/json");
      frame = { ...frame, monthGrid };
      job.frame = { ...(job.frame ?? frame), monthGrid };
      await done("grid");
    }

    // 多线合看：勾选两项以上才出；格子取各节 yearScores，模型只写重点卡与结语（需各节完成后才能写，故单独一次调用）
    // 「将来的孩子」不列年份，不进多线合看
    const crossSections = sections.filter((s) => !s.futureChildren);
    if (crossSections.length >= 2) {
      await stage("crossing");
      const payload = buildCrossPayload(prepared.spanYears, crossSections);
      const cross = await call("cross", buildCrossInstructions(), payload, (raw) => acceptCrossOutput(raw, prepared.spanYears, crossSections));
      await c.d.createIfAbsent(`${prefix}/sections/cross.json`, json(cross), "application/json");
      frame = { ...frame, cross };
      job.frame = { ...(job.frame ?? frame), cross };
      await done("cross");
    }

    // 站长专属 · 不属于任何勾选项：仅管理员本人 + includeAdminOnly 且确有此类命中时单独一次调用
    let adminOnlyOtherZh: string[] | undefined;
    if (adminOtherPayload?.adminHits.length) {
      const payload = adminOtherPayload;
      {
        await stage("appendix");
        const notes = await call("admin-other", buildAdminOtherInstructions(), payload, (raw) => acceptAdminOtherOutput(raw, payload));
        await c.d.createIfAbsent(`${prefix}/sections/admin-other.json`, json({ adminOnlyOtherZh: notes }), "application/json");
        adminOnlyOtherZh = notes;
        await done("admin-other");
      }
    }

    await stage("assembling");
    failure = "internal";
    const coverUrl = job.frame?.cover.imageUrl;
    if (coverUrl) frame = { ...frame, cover: { ...frame.cover, imageUrl: coverUrl } };
    // 各节末尾的「下一页」预告：按章节顺序由代码生成（不调模型）
    frame = withNextHints(frame, sections);
    const stored: BaziStoredResult = {
      jobId: state.jobId, span: state.span, topics: state.topics, startYear: prepared.startYear, chart: summary,
      introZh: job.introZh ?? "", frame, sections, ...(adminOnlyOtherZh ? { adminOnlyOtherZh } : {}), monthlyYears: monthly.monthlyYears,
      ruleTable: state.ruleTable, engineVersion: ENGINE_VERSION, includeAdminOnly: state.includeAdminOnly, usedBy, completedAt: iso(c.d.now()),
      ...(state.marital ? { marital: state.marital } : {}),
    };
    await c.d.createIfAbsent(`${prefix}/result.json`, json(stored), "application/json");
    state.status = "done";
    state.stage = "done";
    state.refund = "none";
    await writeState(c, state);
    await c.d.createIfAbsent(ledgerName("closed", state.userId, state.jobId), json({ at: iso(c.d.now()), status: "done" }), "application/json").catch(() => {});
    c.d.log(`[baziDiagnosis] done job=${state.jobId} user=${state.userId} sections=${stored.sections.length} hops=${Object.entries(usedBy).map(([k, u]) => `${k}:${u.hop}${u.rewritten ? "r" : ""}`).join(",")}`);
  };

  try {
    await Promise.race([work(), aborted]);
  } catch (error) {
    // 前台只给业务句；各跳原因已在 evidence/ 与 hop 证据里，这里只记阶段与错误名。
    c.d.log(`[baziDiagnosis] run_error job=${state.jobId} stage=${state.stage} ${error instanceof Error ? `${error.name}:${error.message.slice(0, 300)}` : "error"}`);
    controller.abort();
    await failJob(c, state, failure);
  } finally {
    clearTimeout(timer);
    clearInterval(heartbeat);
  }
}

/**
 * 象意图：frame 成文后不阻塞地调用；拿到 imageUrl 另存 cover-image.json（结果存档只增不删，读取时合并进 frame.cover），推 cover_image。
 * 失败、超时或返回 null 都不算任务失败，封面照常出。
 */
function startCoverImage(c: Ctx, state: BaziJobState, frame: BaziReportFrame) {
  const prefix = baziJobPrefix(state.userId, state.jobId);
  const p = (async () => {
    try {
      const r = await c.d.coverImage({ jobId: state.jobId, userId: state.userId, frame });
      if (!r?.imageUrl) { c.d.log(`[baziDiagnosis] cover_image_none job=${state.jobId}`); return; }
      await c.d.createIfAbsent(`${prefix}/cover-image.json`, json({ imageUrl: r.imageUrl, at: iso(c.d.now()) }), "application/json");
      const mem = live.get(state.jobId);
      if (mem?.frame) mem.frame = { ...mem.frame, cover: { ...mem.frame.cover, imageUrl: r.imageUrl } };
      notify(state.jobId);
    } catch (error) {
      c.d.log(`[baziDiagnosis] cover_image_failed job=${state.jobId} ${error instanceof Error ? error.name : "error"}`);
    }
  })().finally(() => { coverPending.delete(state.jobId); notify(state.jobId); });
  coverPending.set(state.jobId, p);
}

async function withCoverImage(c: Ctx, prefix: string, frame: BaziReportFrame | undefined): Promise<BaziReportFrame | undefined> {
  if (!frame || frame.cover.imageUrl) return frame;
  const img = await readJson<{ imageUrl?: string }>(c.d, `${prefix}/cover-image.json`);
  if (!img?.imageUrl) return frame;
  // 存下来的是带时效的签名地址：能现签就现签，签不出来再用存档里的。
  const [userIdText, jobId] = prefix.split("/").slice(-2);
  const fresh = c.d.signCoverImage ? await c.d.signCoverImage(Number(userIdText), jobId).catch(() => null) : null;
  return { ...frame, cover: { ...frame.cover, imageUrl: fresh || img.imageUrl } };
}

/** 单任务总时限：基础时限与「10 分钟 + 每轮（并发上限个调用）3 分钟」取大。 */
export function baziJobTimeoutMs(totalCalls: number): number {
  return Math.max(BAZI_JOB_TIMEOUT_MS, 10 * 60_000 + Math.ceil(totalCalls / BAZI_WRITE_CONCURRENCY) * 3 * 60_000);
}

function errorText(state: BaziJobState): string {
  const base = FAILURE_TEXT[state.failureCode ?? "internal"];
  if (state.charged > 0 && state.refund === "done") return `${base}（积分已全额退回）`;
  if (state.charged > 0) return `${base}（积分退回处理中）`;
  return base;
}

/** 中断判定：不在本机任务表、进行中、心跳超过阈值。 */
function isStale(c: Ctx, state: BaziJobState) {
  if (live.has(state.jobId)) return false;
  if (state.status !== "queued" && state.status !== "running") return false;
  const beat = Date.parse(state.heartbeatAt || state.updatedAt || "");
  return !Number.isFinite(beat) || c.d.now() - beat > BAZI_STALE_MS;
}

/** 读本人单的状态；中断单就地结单退款，待退款单重试退款。别人的 jobId 在本人前缀下不存在 → null。 */
async function loadState(c: Ctx, userId: number, jobId: string): Promise<BaziJobState | null> {
  const mem = live.get(jobId);
  if (mem && mem.state.userId === userId) return mem.state;
  const state = await readJson<BaziJobState>(c.d, `${baziJobPrefix(userId, jobId)}/state.json`);
  if (!state || state.userId !== userId || state.jobId !== jobId) return null;
  if (isStale(c, state)) {
    c.d.log(`[baziDiagnosis] interrupted job=${jobId} user=${userId}`);
    await failJob(c, state, "interrupted");
  } else if (state.status === "failed" && state.refund === "pending") {
    await settleRefund(c, state);
  }
  return state;
}

/** 站长专属字段：只有管理员本人、且本单是按站长专属开的，才返回；否则连字段都不出现。 */
function sectionForViewer(section: BaziTopicSection, user: BaziDiagnosisUser, state: BaziJobState): BaziTopicSection {
  const { adminOnlyZh, ...rest } = section;
  return adminOnlyZh?.length && state.includeAdminOnly && isAdminSelf(user) ? { ...rest, adminOnlyZh } : rest;
}

type Snapshot = { state: BaziJobState; view: BaziDiagnosisView; stageLabelZh: string; progress?: { done: number; total: number } };

async function snapshot(c: Ctx, user: BaziDiagnosisUser, jobId: string): Promise<Snapshot> {
  const state = await loadState(c, user.id, jobId);
  if (!state) throw new BaziDiagnosisError("NOT_FOUND", "找不到这次诊断");
  const prefix = baziJobPrefix(user.id, jobId);
  const base: BaziDiagnosisView = { jobId: state.jobId, status: state.status, span: state.span, topics: state.topics, chargedCredits: state.charged, ...(state.marital ? { marital: state.marital } : {}) };
  const stageLabelZh = STAGE_LABEL_ZH[state.stage] ?? STAGE_LABEL_ZH.queued;
  const progress = state.calls ? { done: state.calls.done, total: state.calls.total } : undefined;

  if (state.status === "done") {
    const stored = await readJson<BaziStoredResult>(c.d, `${prefix}/result.json`);
    if (!stored) return { state, stageLabelZh, progress, view: { ...base, status: "failed", errorZh: FAILURE_TEXT.internal } };
    return {
      state, stageLabelZh, progress,
      view: {
        ...base, chart: stored.chart, introZh: stored.introZh,
        ...(stored.frame ? { frame: await withCoverImage(c, prefix, stored.frame) } : {}),
        sections: stored.sections.map((s) => sectionForViewer(s, user, state)),
        // 站长专属附录：只有管理员本人、且本单按站长专属开的，才出现该字段
        ...(stored.adminOnlyOtherZh?.length && state.includeAdminOnly && isAdminSelf(user) ? { adminOnlyOtherZh: stored.adminOnlyOtherZh } : {}),
      },
    };
  }
  if (state.status === "failed") {
    return { state, stageLabelZh, progress, view: { ...base, errorZh: errorText(state), refunded: state.charged > 0 && state.refund === "done" } };
  }
  // 进行中：返回已完成的部分（本机有就读内存，否则读存档，跨机也能续）
  const mem = live.get(jobId);
  let chart = mem?.chart;
  let introZh = mem?.introZh;
  let frame = mem?.frame;
  let sections: BaziTopicSection[] = mem ? state.topics.map((t) => mem.sections.get(t)).filter((s): s is BaziTopicSection => !!s) : [];
  if (!mem) {
    chart = (await readJson<{ summary: BaziChartSummary }>(c.d, `${prefix}/chart.json`))?.summary;
    if (state.written.includes("intro")) introZh = (await readJson<{ introZh: string }>(c.d, `${prefix}/sections/intro.json`))?.introZh;
    if (state.written.includes("frame")) frame = (await readJson<BaziReportFrame>(c.d, `${prefix}/sections/frame.json`)) ?? undefined;
    if (frame && state.written.includes("cross")) {
      const cross = await readJson<BaziReportFrame["cross"]>(c.d, `${prefix}/sections/cross.json`);
      if (cross) frame = { ...frame, cross };
    }
    if (frame && state.written.includes("outlook")) {
      const outlook = await readJson<BaziOutlookBlock>(c.d, `${prefix}/sections/outlook.json`);
      if (outlook) frame = { ...frame, outlook };
    }
    if (frame && state.written.includes("grid")) {
      const monthGrid = await readJson<BaziMonthGrid>(c.d, `${prefix}/sections/grid.json`);
      if (monthGrid) frame = { ...frame, monthGrid };
    }
    const parts = await Promise.all(state.topics.filter((t) => state.written.includes(t)).map((t) => readJson<BaziTopicSection>(c.d, `${prefix}/sections/${t}.json`)));
    sections = parts.filter((s): s is BaziTopicSection => !!s);
  }
  return {
    state, stageLabelZh, progress,
    view: {
      ...base,
      ...(chart ? { chart } : {}),
      ...(introZh ? { introZh } : {}),
      ...(frame ? { frame: await withCoverImage(c, prefix, withNextHints(frame, sections)) } : {}),
      ...(sections.length ? { sections: sections.map((s) => sectionForViewer(s, user, state)) } : {}),
    },
  };
}

export async function getBaziDiagnosis(user: BaziDiagnosisUser, input: z.infer<typeof baziGetInputSchema>, deps: Partial<BaziDiagnosisDeps> = {}): Promise<BaziDiagnosisView> {
  return (await snapshot(ctxOf(deps), user, input.jobId)).view;
}

/**
 * 流式推送（逐节）：chart → stage → frame（报告框架，不含多线合看）→ cover_image（象意图，晚到）→ 开篇整段一次 delta
 * → 每完成一项推一个 section → done（含多线合看的完整 frame）/ error。
 * 断线重连同一 jobId：从存档（或本机内存）补发已完成的 chart / intro / section，再继续等待。
 * 现有三跳调用层按整段 JSON 校验后才算成立（写坏要重写 / 切跳），因此不推逐字增量。
 */
export async function streamBaziDiagnosis(
  user: BaziDiagnosisUser,
  jobId: string,
  emit: (e: BaziDiagnosisStreamEvent) => void,
  opts: { signal: AbortSignal; maxMs?: number; pollMs?: number; coverWaitMs?: number },
  deps: Partial<BaziDiagnosisDeps> = {},
): Promise<void> {
  const c = ctxOf(deps);
  const until = c.d.now() + (opts.maxMs ?? 3 * 3600_000);
  let sentChart = false;
  let sentIntro = false;
  let sentFrame = false;
  let sentCover = false;
  let lastStage = "";
  const sent = new Set<BaziTopic>();
  while (!opts.signal.aborted) {
    const snap = await snapshot(c, user, jobId);
    const v = snap.view;
    if (v.chart && !sentChart) { emit({ event: "chart", data: v.chart }); sentChart = true; }
    const stageKey = `${snap.stageLabelZh}|${snap.progress?.done ?? ""}/${snap.progress?.total ?? ""}`;
    if ((v.status === "queued" || v.status === "running") && stageKey !== lastStage) {
      emit({ event: "stage", data: { labelZh: snap.stageLabelZh, ...(snap.progress ? { done: snap.progress.done, total: snap.progress.total } : {}) } });
      lastStage = stageKey;
    }
    if (v.frame && !sentFrame) { emit({ event: "frame", data: v.frame }); sentFrame = true; }
    if (v.frame?.cover.imageUrl && !sentCover) { emit({ event: "cover_image", data: { imageUrl: v.frame.cover.imageUrl } }); sentCover = true; }
    if (v.introZh && !sentIntro) { emit({ event: "delta", data: { topic: "intro", text: v.introZh } }); sentIntro = true; }
    for (const s of v.sections ?? []) {
      if (!sent.has(s.topic)) { emit({ event: "section", data: s }); sent.add(s.topic); }
    }
    if (v.status === "done") {
      // 象意图还在本机生成中：最多再等一会儿，拿到就先推 cover_image，再推 done
      const pending = coverPending.get(jobId);
      if (!sentCover && pending) {
        await Promise.race([pending, new Promise((r) => { const t = setTimeout(r, opts.coverWaitMs ?? BAZI_COVER_IMAGE_WAIT_MS); t.unref?.(); })]);
        const again = (await snapshot(c, user, jobId)).view;
        if (again.frame?.cover.imageUrl) { emit({ event: "cover_image", data: { imageUrl: again.frame.cover.imageUrl } }); sentCover = true; }
        emit({ event: "done", data: again });
        return;
      }
      emit({ event: "done", data: v });
      return;
    }
    if (v.status === "failed") { emit({ event: "error", data: { messageZh: v.errorZh ?? FAILURE_TEXT.internal, refunded: !!v.refunded } }); return; }
    if (c.d.now() >= until) return;
    await waitForUpdate(jobId, opts.pollMs ?? (live.has(jobId) ? 10_000 : 2_000), opts.signal);
  }
}

function waitForUpdate(jobId: string, ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      bus.off(jobId, finish);
      signal.removeEventListener("abort", finish);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    timer.unref?.();
    bus.on(jobId, finish);
    signal.addEventListener("abort", finish, { once: true });
  });
}

/**
 * 清扫：开单登记里没有结单登记的单逐个核对——中断（心跳超时且不在本机）则结单退款；已终态但退款待办则重试；终态补写结单登记。
 * （查询 / 流式时也会就地处理中断单；本函数供需要时挂到启动或定时任务。）
 */
export async function recoverInterruptedBaziDiagnosisJobs(deps: Partial<BaziDiagnosisDeps> = {}) {
  const c = ctxOf(deps);
  const key = (n: string) => n.replace(/^.*\//, "").replace(/\.json$/, "");
  const [open, closed] = await Promise.all([c.d.list(`${BAZI_DIAGNOSIS_ROOT}/_ledger/open/`), c.d.list(`${BAZI_DIAGNOSIS_ROOT}/_ledger/closed/`)]);
  const finished = new Set(closed.map(key));
  const stats = { checked: 0, closed: 0 };
  for (const name of open) {
    const k = key(name);
    if (finished.has(k)) continue;
    const m = /^(\d+)__(bz_[a-f0-9]{32})$/.exec(k);
    if (!m) continue;
    stats.checked += 1;
    try {
      const state = await loadState(c, Number(m[1]), m[2]!);
      if (state && (state.status === "done" || (state.status === "failed" && state.refund !== "pending"))) {
        await c.d.createIfAbsent(ledgerName("closed", state.userId, state.jobId), json({ at: iso(c.d.now()), status: state.status }), "application/json").catch(() => {});
        stats.closed += 1;
      }
    } catch (error) {
      c.d.log(`[baziDiagnosis] recover_failed job=${m[2]} ${error instanceof Error ? error.name : "error"}`);
    }
  }
  return stats;
}

export { BAZI_TOPIC_LABEL_ZH };
