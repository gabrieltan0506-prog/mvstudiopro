/**
 * 合婚服务端：免费档（民间四法，按用户累计计次，不调模型）与深度档（2000 积分：facts → 成文 → 校验 → 存档）。
 *
 * 契约：shared/baziMatch.ts。样板：server/services/baziDiagnosis/service.ts（同一套开单幂等、扣退款、状态落盘、清扫）。
 *
 * 深度档存档（默认桶，按用户前缀；只增不删，state.json 可覆写）：
 *   bazi-match/<uid>/<jobId>/request.json      —— 条件创建原子占号（同 requestId 不重复开、不重复扣、不重复成文）
 *   bazi-match/<uid>/<jobId>/state.json        —— 状态（含资料档版本、扣费与退款）
 *   bazi-match/<uid>/<jobId>/facts.json        —— 计算层 facts（扣费前落盘）
 *   bazi-match/<uid>/<jobId>/evidence/report/* —— 每跳 request / raw / decoded / rejected / parsed（永久）
 *   bazi-match/<uid>/<jobId>/result.json       —— 最终报告
 *   bazi-match/_ledger/{open,closed}/<uid>__<jobId>.json
 *
 * 计费：金额 BAZI_MATCH_DEEP_CREDITS；action = BAZI_MATCH_CHARGE_ACTION；chargeKey = baziMatchDeep/<uid>/<requestId>；
 * 管理员 / supervisor 0 扣；资料档不可用、排盘失败在扣费之前拦下（不扣）；成文全部备援失败、中断、校验判写坏 → 按 chargeKey 原路全额退（refundKey 幂等）。
 * 前台只见业务句；原始错误、模型名、通道名只进服务端日志与证据。
 */
import { createHash, randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import os from "node:os";
import { z } from "zod";
import {
  BAZI_MATCH_CHARGE_ACTION,
  BAZI_MATCH_CHARGE_KEY_PREFIX,
  BAZI_MATCH_DEEP_CREDITS,
  BAZI_MATCH_FREE_QUOTA,
  BAZI_MATCH_RELATIONSHIP_LABEL_ZH,
  BAZI_MATCH_TEXT_ZH,
  type BaziDeepMatchFacts,
  type BaziDeepMatchOutcome,
  type BaziFreeMatchResult,
  type BaziMatchDeepInput,
  type BaziMatchFreeInput,
  type BaziMatchPillarsBrief,
  type BaziMatchRelationship,
} from "../../../shared/baziMatch";
import { BAZI_HEARTBEAT_MS, BAZI_STALE_MS } from "../baziDiagnosis/constants";
import { isPrivilegedUser } from "../baziDiagnosis/hits";
import { beijingYearAt } from "../baziDiagnosis/input";
import { realBaziWriterDeps, writeWithFallback, type BaziWriteUsed, type BaziWriterDeps } from "../baziDiagnosis/writer";
import { realBaziMatchEngine, type BaziMatchEngine, type LoadedBaziMatchRules } from "./engine";
import { baziMatchInputDigest, readBaziMatchFreeQuota, reserveBaziMatchFreeQuota, type BaziMatchQuotaDb, type BaziMatchQuotaView } from "./freeQuota";
import { buildBaziMatchInstructions, buildBaziMatchPayload, sideNameZh } from "./prompts";
import { acceptBaziMatchOutput, assembleBaziMatchReport, type BaziMatchReport } from "./validate";

// ─── 常量、键与路径 ───────────────────────────────────

export const BAZI_MATCH_ROOT = "bazi-match";
export const BAZI_MATCH_JOB_ID_RE = /^bm_[a-f0-9]{32}$/;
/** 单任务总时限：一次成文，最多三跳 × （首写 + 重写）× 每跳 3 分钟，留余量 */
export const BAZI_MATCH_JOB_TIMEOUT_MS = 25 * 60_000;

export function baziMatchChargeKey(userId: number, requestId: string) {
  return `${BAZI_MATCH_CHARGE_KEY_PREFIX}/${userId}/${requestId}`;
}
export function baziMatchRefundKey(userId: number, requestId: string) {
  return `${BAZI_MATCH_CHARGE_KEY_PREFIX}-refund/${userId}/${requestId}`;
}
export function deriveBaziMatchJobId(userId: number, requestId: string) {
  return `bm_${createHash("sha256").update(`bazi-match:${userId}:${requestId}`).digest("hex").slice(0, 32)}`;
}
export function baziMatchJobPrefix(userId: number, jobId: string) {
  return `${BAZI_MATCH_ROOT}/${userId}/${jobId}`;
}
function ledgerName(kind: "open" | "closed", userId: number, jobId: string) {
  return `${BAZI_MATCH_ROOT}/_ledger/${kind}/${userId}__${jobId}.json`;
}

// ─── 状态 ─────────────────────────────────────────────

export type BaziMatchStatus = "queued" | "running" | "done" | "failed";
export type BaziMatchStage = "queued" | "writing" | "assembling" | "done" | "failed";
const STAGE_LABEL_ZH: Record<BaziMatchStage, string> = {
  queued: "排队中",
  writing: "正在撰写合婚报告",
  assembling: "正在整理结果",
  done: "已完成",
  failed: "未完成",
};

export type BaziMatchFailureCode = "model_failed" | "insufficient_credits" | "interrupted" | "internal";
const FAILURE_TEXT: Record<BaziMatchFailureCode, string> = {
  model_failed: "合婚报告生成暂不可用，请稍后重新发起",
  insufficient_credits: "积分不足，请充值后重新发起",
  interrupted: "任务因服务重启中断，请重新发起",
  internal: "合婚分析失败，请稍后重新发起",
};

export type BaziMatchJobState = {
  jobId: string;
  userId: number;
  requestId: string;
  status: BaziMatchStatus;
  stage: BaziMatchStage;
  relationship: BaziMatchRelationship;
  startYear: number;
  createdAt: string;
  updatedAt: string;
  heartbeatAt: string;
  instanceId: string;
  /** 标价（特权账号仍记标价，便于对账） */
  listPrice: number;
  /** 实际扣费（特权账号 0；扣费请求发出前先记标价，异常时按 chargeKey 查账退） */
  charged: number;
  privileged: boolean;
  refund: "none" | "pending" | "done";
  failureCode?: BaziMatchFailureCode;
  rules: { version: string; objectName?: string; generation?: string };
  engineVersion: string;
};

export type BaziMatchStoredResult = {
  jobId: string;
  report: BaziMatchReport;
  rules: BaziMatchJobState["rules"];
  engineVersion: string;
  usedBy: BaziWriteUsed;
  droppedSentences: string[];
  completedAt: string;
};

/** 给前台的视图 */
export type BaziMatchDeepView = {
  jobId: string;
  status: BaziMatchStatus;
  stageLabelZh: string;
  relationship: BaziMatchRelationship;
  relationshipLabelZh: string;
  chargedCredits: number;
  /** facts 算好后即有（两张盘并列） */
  charts?: { a: BaziMatchPillarsBrief; b: BaziMatchPillarsBrief; namesZh: { a: string; b: string } };
  report?: BaziMatchReport;
  errorZh?: string;
  refunded?: boolean;
};

/** 流式事件（POST /api/bazi-match/stream） */
export type BaziMatchStreamEvent =
  | { event: "stage"; data: { labelZh: string } }
  | { event: "charts"; data: NonNullable<BaziMatchDeepView["charts"]> }
  | { event: "done"; data: BaziMatchDeepView }
  | { event: "error"; data: { messageZh: string; refunded: boolean } };

// ─── 依赖（测试全部注入） ─────────────────────────────

export type BaziMatchDeps = {
  createIfAbsent: (objectName: string, buffer: Buffer, contentType: string) => Promise<{ created: boolean }>;
  put: (objectName: string, buffer: Buffer, contentType: string) => Promise<void>;
  read: (objectName: string) => Promise<Buffer | null>;
  list: (prefix: string) => Promise<string[]>;
  engine: BaziMatchEngine;
  /** 免费次数账本所在库（缺省 = 主库 jobs 表） */
  quotaDb?: BaziMatchQuotaDb;
  writer: BaziWriterDeps;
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

const realDeps: BaziMatchDeps = {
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
  engine: realBaziMatchEngine,
  writer: realBaziWriterDeps,
  balance: async (userId) => (await import("../../credits")).getCredits(userId),
  charge: async (userId, amount, action, description, opts) => (await import("../../credits")).deductCreditsAmount(userId, amount, action, description, opts),
  refund: async (input) => (await import("../../credits")).refundChargeByKey(input),
  now: () => Date.now(),
  log: (line) => console.log(line),
};

type Ctx = { d: BaziMatchDeps };
const ctxOf = (deps: Partial<BaziMatchDeps>): Ctx => ({ d: { ...realDeps, ...deps } });
const json = (v: unknown) => Buffer.from(JSON.stringify(v));
const iso = (ms: number) => new Date(ms).toISOString();
async function readJson<T>(d: BaziMatchDeps, objectName: string): Promise<T | null> {
  const buf = await d.read(objectName);
  if (!buf) return null;
  try {
    return JSON.parse(buf.toString("utf8")) as T;
  } catch {
    return null;
  }
}

/** 业务错误：路由层映射为 TRPCError（message 即前台可见文案）。 */
export class BaziMatchError extends Error {
  constructor(readonly code: "BAD_REQUEST" | "NOT_FOUND" | "PAYMENT_REQUIRED" | "SERVICE_UNAVAILABLE" | "INTERNAL_SERVER_ERROR", message: string) {
    super(message);
    this.name = "BaziMatchError";
  }
}

export type BaziMatchUser = { id: number; role?: string | null };

const CHART_FAILED_TEXT = "出生信息无法排盘，请核对出生日期与时间后重试";
const FREE_UNAVAILABLE_TEXT = "免费合婚暂时不可用，请稍后再试";
const isEngineMissing = (error: unknown) => error instanceof Error && error.message === "bazi_match_engine_missing";

// ─── 免费档 ───────────────────────────────────────────

export type BaziMatchFreeQuotaView = BaziMatchQuotaView & { unlimited: boolean };
export type BaziMatchFreeResponse =
  | { ok: true; result: BaziFreeMatchResult; quota: BaziMatchFreeQuotaView }
  /** 业务码：免费次数用完（前台据此引导到深度档）；不计算 */
  | { ok: false; code: "freeQuotaExhausted"; messageZh: string; quota: BaziMatchFreeQuotaView };

const unlimitedQuota = (): BaziMatchFreeQuotaView => ({ used: 0, remaining: BAZI_MATCH_FREE_QUOTA, limit: BAZI_MATCH_FREE_QUOTA, unlimited: true });
const exhausted = (q: BaziMatchQuotaView): BaziMatchFreeResponse => ({ ok: false, code: "freeQuotaExhausted", messageZh: BAZI_MATCH_TEXT_ZH.freeQuotaExhausted, quota: { used: q.used, remaining: q.remaining, limit: q.limit, unlimited: false } });

async function computeFree(c: Ctx, user: BaziMatchUser, input: BaziMatchFreeInput): Promise<BaziFreeMatchResult> {
  try {
    return await c.d.engine.computeFree(input);
  } catch (error) {
    c.d.log(`[baziMatch] free_compute_failed user=${user.id} ${error instanceof Error ? error.message.slice(0, 80) : "error"}`);
    if (isEngineMissing(error)) throw new BaziMatchError("SERVICE_UNAVAILABLE", FREE_UNAVAILABLE_TEXT);
    throw new BaziMatchError("BAD_REQUEST", CHART_FAILED_TEXT);
  }
}

async function quotaCall<T>(c: Ctx, user: BaziMatchUser, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    c.d.log(`[baziMatch] free_quota_unavailable user=${user.id} ${error instanceof Error ? error.message.slice(0, 80) : "error"}`);
    throw new BaziMatchError("SERVICE_UNAVAILABLE", FREE_UNAVAILABLE_TEXT);
  }
}

/**
 * 免费档：管理员 / supervisor 不计次；同一 requestId 只记一次（重送直接重算返回，不再计次）；
 * 次数用完返回业务码 freeQuotaExhausted、不计算；排盘失败不计次。纯函数出结果，不调模型。
 */
export async function runBaziMatchFree(user: BaziMatchUser, input: BaziMatchFreeInput, deps: Partial<BaziMatchDeps> = {}): Promise<BaziMatchFreeResponse> {
  const c = ctxOf(deps);
  if (isPrivilegedUser(user)) return { ok: true, result: await computeFree(c, user, input), quota: unlimitedQuota() };

  const digest = baziMatchInputDigest({ a: input.a, b: input.b });
  const before = await quotaCall(c, user, () => readBaziMatchFreeQuota(user.id, input.requestId, c.d.quotaDb));
  const mismatch = () => new BaziMatchError("BAD_REQUEST", "这次请求的编号已用于另一组出生信息，请重新发起");
  if (before.claimedDigest) {
    if (before.claimedDigest !== digest) throw mismatch();
    return { ok: true, result: await computeFree(c, user, input), quota: { used: before.used, remaining: before.remaining, limit: before.limit, unlimited: false } };
  }
  if (before.remaining <= 0) return exhausted(before);

  const result = await computeFree(c, user, input);
  const r = await quotaCall(c, user, () => reserveBaziMatchFreeQuota(user.id, input.requestId, digest, c.d.quotaDb));
  const quota = { used: r.used, remaining: r.remaining, limit: r.limit };
  if (!r.reserved) return exhausted(quota);
  if (r.claimedDigest !== digest) throw mismatch();
  c.d.log(`[baziMatch] free user=${user.id} used=${r.used}/${r.limit}${r.already ? " replay" : ""}`);
  return { ok: true, result, quota: { ...quota, unlimited: false } };
}

/** 免费剩余次数 */
export async function getBaziMatchFreeQuota(user: BaziMatchUser, deps: Partial<BaziMatchDeps> = {}): Promise<BaziMatchFreeQuotaView> {
  const c = ctxOf(deps);
  if (isPrivilegedUser(user)) return unlimitedQuota();
  const q = await quotaCall(c, user, () => readBaziMatchFreeQuota(user.id, undefined, c.d.quotaDb));
  return { used: q.used, remaining: q.remaining, limit: q.limit, unlimited: false };
}

// ─── 深度档：进程内任务表与事件 ───────────────────────

type LiveJob = { state: BaziMatchJobState; facts: BaziDeepMatchFacts; rules: LoadedBaziMatchRules; controller: AbortController };
const live = new Map<string, LiveJob>();
const bus = new EventEmitter();
bus.setMaxListeners(0);
const notify = (jobId: string) => bus.emit(jobId);

/** 仅测试用：清进程内任务表。 */
export function resetBaziMatchRuntimeForTest() {
  live.clear();
  bus.removeAllListeners();
}

async function writeState(c: Ctx, state: BaziMatchJobState) {
  state.updatedAt = iso(c.d.now());
  await c.d.put(`${baziMatchJobPrefix(state.userId, state.jobId)}/state.json`, json(state), "application/json");
  notify(state.jobId);
}

/** 失败结单：写失败状态 → 按 chargeKey 原路全额退（refundKey 幂等）→ 退成才写结单登记；退款失败保留 pending，下次查询 / 清扫重试。 */
async function failJob(c: Ctx, state: BaziMatchJobState, code: BaziMatchFailureCode) {
  if (state.status === "done") return;
  state.status = "failed";
  state.stage = "failed";
  state.failureCode = code;
  state.refund = state.charged > 0 ? "pending" : "none";
  await writeState(c, state).catch((error) => c.d.log(`[baziMatch] state_write_failed job=${state.jobId} ${error instanceof Error ? error.name : "error"}`));
  await settleRefund(c, state);
  c.d.log(`[baziMatch] failed job=${state.jobId} user=${state.userId} code=${code} refund=${state.refund}`);
}

async function settleRefund(c: Ctx, state: BaziMatchJobState) {
  if (state.refund === "pending") {
    try {
      const r = await c.d.refund({
        userId: state.userId,
        chargeKey: baziMatchChargeKey(state.userId, state.requestId),
        refundKey: baziMatchRefundKey(state.userId, state.requestId),
        reason: "合婚深度分析失败退回",
        actionForLog: BAZI_MATCH_CHARGE_ACTION,
      });
      // 账上查不到这笔扣费（扣费请求异常、实际未落账）：按未扣处理，前台不说「已退回」。
      if (!(r.refunded > 0)) state.charged = 0;
      state.refund = state.charged > 0 ? "done" : "none";
      await writeState(c, state);
    } catch (error) {
      c.d.log(`[baziMatch] refund_pending job=${state.jobId} user=${state.userId} ${error instanceof Error ? error.name : "error"}`);
      return;
    }
  }
  await c.d.createIfAbsent(ledgerName("closed", state.userId, state.jobId), json({ at: iso(c.d.now()), status: state.status }), "application/json").catch(() => {});
}

// ─── 深度档：报价 / 开单 / 查询 / 流式 ────────────────

export const baziMatchGetInputSchema = z.object({ jobId: z.string().regex(BAZI_MATCH_JOB_ID_RE) });

export function quoteBaziMatchDeep(user: BaziMatchUser): { credits: number; privileged: boolean } {
  return { credits: BAZI_MATCH_DEEP_CREDITS, privileged: isPrivilegedUser(user) };
}

function engineVersionOf(facts: BaziDeepMatchFacts) {
  return String(facts.engineVersion || "");
}

/**
 * 开单（幂等）：jobId = f(userId, requestId)；已登记直接返回同一 jobId（不重复扣、不重复成文）。
 * 顺序：资料档载入 → 计算 facts（资料档不可用 / 排盘失败 → 业务句，不扣）→ 余额预检
 * → request.json 条件创建占号 → facts 落盘 → 先记待扣 → 扣费（不足 → 结单、不扣）→ 后台成文。
 */
export async function startBaziMatchDeep(
  user: BaziMatchUser,
  input: BaziMatchDeepInput,
  deps: Partial<BaziMatchDeps> = {},
): Promise<{ jobId: string; promise?: Promise<void> }> {
  const c = ctxOf(deps);
  const jobId = deriveBaziMatchJobId(user.id, input.requestId);
  const prefix = baziMatchJobPrefix(user.id, jobId);
  if (live.has(jobId) || (await c.d.read(`${prefix}/request.json`))) return { jobId };

  const nowMs = c.d.now();
  const startYear = input.startYear ?? beijingYearAt(nowMs);
  const computeInput = { ...input, startYear };

  let rules: LoadedBaziMatchRules | null = null;
  try {
    rules = await c.d.engine.loadRules();
  } catch (error) {
    c.d.log(`[baziMatch] rules_load_failed user=${user.id} ${error instanceof Error ? error.name : "error"}`);
    rules = null;
  }
  let outcome: BaziDeepMatchOutcome;
  try {
    outcome = await c.d.engine.computeDeep(computeInput, rules?.data ?? null);
  } catch (error) {
    c.d.log(`[baziMatch] deep_compute_failed user=${user.id} ${error instanceof Error ? error.message.slice(0, 80) : "error"}`);
    if (isEngineMissing(error)) throw new BaziMatchError("SERVICE_UNAVAILABLE", BAZI_MATCH_TEXT_ZH.deepUnavailable);
    throw new BaziMatchError("BAD_REQUEST", CHART_FAILED_TEXT);
  }
  if (!outcome.available || !rules) {
    c.d.log(`[baziMatch] deep_unavailable user=${user.id} reason=${outcome.available ? "rulesMissing" : outcome.reason}`);
    throw new BaziMatchError("SERVICE_UNAVAILABLE", BAZI_MATCH_TEXT_ZH.deepUnavailable);
  }
  const facts = outcome.facts;

  const privileged = isPrivilegedUser(user);
  const listPrice = BAZI_MATCH_DEEP_CREDITS;
  const price = privileged ? 0 : listPrice;
  if (price > 0 && (await c.d.balance(user.id)).totalAvailable < price) {
    throw new BaziMatchError("PAYMENT_REQUIRED", `积分不足：本次需要 ${price} 积分，请充值后再试`);
  }
  const now = iso(nowMs);
  const rulesInfo = { version: rules.version, ...(rules.objectName ? { objectName: rules.objectName } : {}), ...(rules.generation ? { generation: rules.generation } : {}) };
  const claim = await c.d.createIfAbsent(`${prefix}/request.json`, json({
    jobId, userId: user.id, requestId: input.requestId, input: computeInput, privileged, listPrice, price, rules: rulesInfo, engineVersion: engineVersionOf(facts), createdAt: now,
  }), "application/json");
  if (!claim.created) return { jobId };

  const state: BaziMatchJobState = {
    jobId, userId: user.id, requestId: input.requestId, status: "queued", stage: "queued", relationship: input.relationship, startYear,
    createdAt: now, updatedAt: now, heartbeatAt: now, instanceId: INSTANCE_ID, listPrice, charged: 0, privileged, refund: "none",
    rules: rulesInfo, engineVersion: engineVersionOf(facts),
  };
  const controller = new AbortController();
  const job: LiveJob = { state, facts, rules, controller };
  live.set(jobId, job);
  try {
    await c.d.createIfAbsent(`${prefix}/facts.json`, json(facts), "application/json");
    await writeState(c, state);
    await c.d.createIfAbsent(ledgerName("open", user.id, jobId), json({ at: now }), "application/json");
  } catch {
    live.delete(jobId);
    await failJob(c, state, "internal");
    throw new BaziMatchError("INTERNAL_SERVER_ERROR", "合婚分析暂不可用，请稍后重新发起");
  }

  if (price > 0) {
    // 先记待扣并落盘：扣费请求异常（可能已落账）或扣费后进程中断时，失败结单按 chargeKey 查账原路退。
    state.charged = price;
    try {
      await writeState(c, state);
    } catch {
      state.charged = 0;
      live.delete(jobId);
      await failJob(c, state, "internal");
      throw new BaziMatchError("INTERNAL_SERVER_ERROR", "合婚分析暂不可用，本次未扣积分，请稍后重新发起");
    }
    let deduction: { success: boolean; cost: number };
    try {
      deduction = await c.d.charge(user.id, price, BAZI_MATCH_CHARGE_ACTION, `国学传统 · 合婚深度分析（${BAZI_MATCH_RELATIONSHIP_LABEL_ZH[input.relationship]}）`, { chargeKey: baziMatchChargeKey(user.id, input.requestId) });
    } catch (error) {
      c.d.log(`[baziMatch] charge_error job=${jobId} user=${user.id} ${error instanceof Error ? error.name : "error"}`);
      live.delete(jobId);
      await failJob(c, state, "internal");
      throw new BaziMatchError("INTERNAL_SERVER_ERROR", "扣费暂不可用，请稍后重新发起");
    }
    if (!deduction.success) {
      state.charged = 0;
      live.delete(jobId);
      await failJob(c, state, "insufficient_credits");
      throw new BaziMatchError("PAYMENT_REQUIRED", `积分不足：本次需要 ${price} 积分，请充值后再试`);
    }
    state.charged = deduction.cost;
    await writeState(c, state).catch(() => {});
    c.d.log(`[baziMatch] charged job=${jobId} user=${user.id} credits=${deduction.cost}`);
  }

  c.d.log(`[baziMatch] start job=${jobId} user=${user.id} rel=${input.relationship} rules=${rules.version} privileged=${privileged ? 1 : 0}`);
  const promise = runBaziMatchJob(c, job).finally(() => live.delete(jobId));
  void promise.catch(() => {});
  return { jobId, promise };
}

async function runBaziMatchJob(c: Ctx, job: LiveJob): Promise<void> {
  const { state, facts, rules, controller } = job;
  const prefix = baziMatchJobPrefix(state.userId, state.jobId);
  const timer = setTimeout(() => controller.abort(new Error("job_timeout")), BAZI_MATCH_JOB_TIMEOUT_MS);
  timer.unref?.();
  const heartbeat = setInterval(() => {
    state.heartbeatAt = iso(c.d.now());
    void writeState(c, state).catch(() => {});
  }, BAZI_HEARTBEAT_MS);
  heartbeat.unref?.();
  let failure: BaziMatchFailureCode = "internal";
  const stage = async (next: BaziMatchStage) => {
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

  const work = async () => {
    await stage("writing");
    failure = "model_failed";
    // 资料档文字只在服务端拼进输入（不进仓库）；用开单时算 facts 的同一份 rulesData
    const payload = buildBaziMatchPayload(facts, rules.data);
    const save = (name: string, value: unknown) => c.d.createIfAbsent(`${prefix}/evidence/report/${name}.json`, json(value), "application/json");
    const written = await writeWithFallback(c.d.writer, save, buildBaziMatchInstructions(facts.relationship), payload, (raw) => acceptBaziMatchOutput(raw, facts, payload));
    controller.signal.throwIfAborted();

    await stage("assembling");
    failure = "internal";
    const report = assembleBaziMatchReport(facts, written.value.output);
    const stored: BaziMatchStoredResult = {
      jobId: state.jobId, report, rules: state.rules, engineVersion: state.engineVersion, usedBy: written.used,
      droppedSentences: written.value.droppedSentences, completedAt: iso(c.d.now()),
    };
    await c.d.createIfAbsent(`${prefix}/result.json`, json(stored), "application/json");
    state.status = "done";
    state.stage = "done";
    state.refund = "none";
    await writeState(c, state);
    await c.d.createIfAbsent(ledgerName("closed", state.userId, state.jobId), json({ at: iso(c.d.now()), status: "done" }), "application/json").catch(() => {});
    c.d.log(`[baziMatch] done job=${state.jobId} user=${state.userId} hop=${written.used.hop}${written.used.rewritten ? "r" : ""} dropped=${written.value.droppedSentences.length}`);
  };

  try {
    await Promise.race([work(), aborted]);
  } catch (error) {
    c.d.log(`[baziMatch] run_error job=${state.jobId} stage=${state.stage} ${error instanceof Error ? `${error.name}:${error.message.slice(0, 300)}` : "error"}`);
    controller.abort();
    await failJob(c, state, failure);
  } finally {
    clearTimeout(timer);
    clearInterval(heartbeat);
  }
}

function errorText(state: BaziMatchJobState): string {
  const base = FAILURE_TEXT[state.failureCode ?? "internal"];
  if (state.charged > 0 && state.refund === "done") return `${base}（积分已全额退回）`;
  if (state.charged > 0) return `${base}（积分退回处理中）`;
  return base;
}

function isStale(c: Ctx, state: BaziMatchJobState) {
  if (live.has(state.jobId)) return false;
  if (state.status !== "queued" && state.status !== "running") return false;
  const beat = Date.parse(state.heartbeatAt || state.updatedAt || "");
  return !Number.isFinite(beat) || c.d.now() - beat > BAZI_STALE_MS;
}

/** 读本人单的状态；中断单就地结单退款，待退款单重试退款。别人的 jobId 在本人前缀下不存在 → null。 */
async function loadState(c: Ctx, userId: number, jobId: string): Promise<BaziMatchJobState | null> {
  const mem = live.get(jobId);
  if (mem && mem.state.userId === userId) return mem.state;
  const state = await readJson<BaziMatchJobState>(c.d, `${baziMatchJobPrefix(userId, jobId)}/state.json`);
  if (!state || state.userId !== userId || state.jobId !== jobId) return null;
  if (isStale(c, state)) {
    c.d.log(`[baziMatch] interrupted job=${jobId} user=${userId}`);
    await failJob(c, state, "interrupted");
  } else if (state.status === "failed" && state.refund === "pending") {
    await settleRefund(c, state);
  }
  return state;
}

function chartsOf(facts: BaziDeepMatchFacts): NonNullable<BaziMatchDeepView["charts"]> {
  return { a: facts.charts.a.pillars, b: facts.charts.b.pillars, namesZh: { a: sideNameZh(facts, "a"), b: sideNameZh(facts, "b") } };
}

async function snapshot(c: Ctx, user: BaziMatchUser, jobId: string): Promise<BaziMatchDeepView> {
  const state = await loadState(c, user.id, jobId);
  if (!state) throw new BaziMatchError("NOT_FOUND", "找不到这次合婚分析");
  const prefix = baziMatchJobPrefix(user.id, jobId);
  const base: BaziMatchDeepView = {
    jobId: state.jobId, status: state.status, stageLabelZh: STAGE_LABEL_ZH[state.stage] ?? STAGE_LABEL_ZH.queued,
    relationship: state.relationship, relationshipLabelZh: BAZI_MATCH_RELATIONSHIP_LABEL_ZH[state.relationship], chargedCredits: state.charged,
  };
  if (state.status === "done") {
    const stored = await readJson<BaziMatchStoredResult>(c.d, `${prefix}/result.json`);
    if (!stored) return { ...base, status: "failed", errorZh: FAILURE_TEXT.internal };
    return { ...base, charts: { a: stored.report.charts.a, b: stored.report.charts.b, namesZh: stored.report.charts.namesZh }, report: stored.report };
  }
  if (state.status === "failed") return { ...base, errorZh: errorText(state), refunded: state.charged > 0 && state.refund === "done" };
  const facts = live.get(jobId)?.facts ?? (await readJson<BaziDeepMatchFacts>(c.d, `${prefix}/facts.json`));
  return { ...base, ...(facts ? { charts: chartsOf(facts) } : {}) };
}

export async function getBaziMatchDeep(user: BaziMatchUser, input: z.infer<typeof baziMatchGetInputSchema>, deps: Partial<BaziMatchDeps> = {}): Promise<BaziMatchDeepView> {
  return snapshot(ctxOf(deps), user, input.jobId);
}

/**
 * 流式推送：charts（两张盘，facts 算好即有）→ stage → done（完整报告）/ error。
 * 断线重连同一 jobId 从存档补发；成文按整段 JSON 校验后才成立，不推逐字增量。
 */
export async function streamBaziMatchDeep(
  user: BaziMatchUser,
  jobId: string,
  emit: (e: BaziMatchStreamEvent) => void,
  opts: { signal: AbortSignal; maxMs?: number; pollMs?: number },
  deps: Partial<BaziMatchDeps> = {},
): Promise<void> {
  const c = ctxOf(deps);
  const until = c.d.now() + (opts.maxMs ?? 3600_000);
  let sentCharts = false;
  let lastStage = "";
  while (!opts.signal.aborted) {
    const v = await snapshot(c, user, jobId);
    if (v.charts && !sentCharts) { emit({ event: "charts", data: v.charts }); sentCharts = true; }
    if ((v.status === "queued" || v.status === "running") && v.stageLabelZh !== lastStage) {
      emit({ event: "stage", data: { labelZh: v.stageLabelZh } });
      lastStage = v.stageLabelZh;
    }
    if (v.status === "done") { emit({ event: "done", data: v }); return; }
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

/** 清扫：开单登记里没有结单登记的单逐个核对——中断则结单退款；退款待办则重试；终态补写结单登记。 */
export async function recoverInterruptedBaziMatchJobs(deps: Partial<BaziMatchDeps> = {}) {
  const c = ctxOf(deps);
  const key = (n: string) => n.replace(/^.*\//, "").replace(/\.json$/, "");
  const [open, closed] = await Promise.all([c.d.list(`${BAZI_MATCH_ROOT}/_ledger/open/`), c.d.list(`${BAZI_MATCH_ROOT}/_ledger/closed/`)]);
  const finished = new Set(closed.map(key));
  const stats = { checked: 0, closed: 0 };
  for (const name of open) {
    const k = key(name);
    if (finished.has(k)) continue;
    const m = /^(\d+)__(bm_[a-f0-9]{32})$/.exec(k);
    if (!m) continue;
    stats.checked += 1;
    try {
      const state = await loadState(c, Number(m[1]), m[2]!);
      if (state && (state.status === "done" || (state.status === "failed" && state.refund !== "pending"))) {
        await c.d.createIfAbsent(ledgerName("closed", state.userId, state.jobId), json({ at: iso(c.d.now()), status: state.status }), "application/json").catch(() => {});
        stats.closed += 1;
      }
    } catch (error) {
      c.d.log(`[baziMatch] recover_failed job=${m[2]} ${error instanceof Error ? error.name : "error"}`);
    }
  }
  return stats;
}
