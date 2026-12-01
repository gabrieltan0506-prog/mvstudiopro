/**
 * /platform 趋势图文报表本机键（已停用「刷新不丢」）。
 * PlatformPage 进页/重跑会 clear；保留 read/write 仅供测试与一次性清旧数据。
 */

import type { VisualReportData } from "@/components/VisualReportTemplate";

export const PLATFORM_VISUAL_REPORT_LS_KEY = "mvstudiopro.platform.visualReport.v1";
export const PLATFORM_VISUAL_REPORT_JOB_LS_KEY = "mvstudiopro.platform.visualReportJob.v1";
const PLATFORM_VISUAL_REPORT_JOB_MAX_AGE_MS = 24 * 60 * 60_000;

export type PlatformVisualReportPendingJobV1 = {
  v: 1;
  jobId: string;
  userId: string;
  windowDays: "3" | "7" | "15" | "30";
  theme: "dark" | "light";
  createdAt: number;
};

export function readPlatformVisualReportPendingJob(
  expectedUserId: string,
  storage: Pick<Storage, "getItem" | "removeItem"> = localStorage,
  nowMs = Date.now(),
): PlatformVisualReportPendingJobV1 | null {
  try {
    const raw = storage.getItem(PLATFORM_VISUAL_REPORT_JOB_LS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PlatformVisualReportPendingJobV1>;
    const valid =
      parsed?.v === 1 &&
      typeof parsed.jobId === "string" &&
      parsed.jobId.startsWith("trend_") &&
      String(parsed.userId || "") === expectedUserId &&
      ["3", "7", "15", "30"].includes(String(parsed.windowDays || "")) &&
      (parsed.theme === "dark" || parsed.theme === "light") &&
      Number.isFinite(parsed.createdAt) &&
      nowMs - Number(parsed.createdAt) <= PLATFORM_VISUAL_REPORT_JOB_MAX_AGE_MS;
    if (!valid) {
      storage.removeItem(PLATFORM_VISUAL_REPORT_JOB_LS_KEY);
      return null;
    }
    return parsed as PlatformVisualReportPendingJobV1;
  } catch {
    try {
      storage.removeItem(PLATFORM_VISUAL_REPORT_JOB_LS_KEY);
    } catch {
      /* ignore */
    }
    return null;
  }
}

export function writePlatformVisualReportPendingJob(
  job: PlatformVisualReportPendingJobV1 | null,
  storage: Pick<Storage, "setItem" | "removeItem"> = localStorage,
): void {
  try {
    if (job) storage.setItem(PLATFORM_VISUAL_REPORT_JOB_LS_KEY, JSON.stringify(job));
    else storage.removeItem(PLATFORM_VISUAL_REPORT_JOB_LS_KEY);
  } catch {
    /* 本机存储不可用时，当前页面轮询仍继续。 */
  }
}

/** 服务端 jobId 优先；本机记录只允许补回同一个任务，不能把旧任务覆盖到新任务上。 */
export function resolvePlatformVisualReportPendingJob(input: {
  saved: PlatformVisualReportPendingJobV1 | null;
  latestJobId: string;
  userId: string;
  windowDays: PlatformVisualReportPendingJobV1["windowDays"];
  theme: PlatformVisualReportPendingJobV1["theme"];
  createdAt: number;
}): PlatformVisualReportPendingJobV1 {
  if (input.saved?.jobId === input.latestJobId && input.saved.userId === input.userId) {
    return input.saved;
  }
  return {
    v: 1,
    jobId: input.latestJobId,
    userId: input.userId,
    windowDays: input.windowDays,
    theme: input.theme,
    createdAt: input.createdAt,
  };
}

/** 防止重跑期间或失败后，把上一份成功报表误显示成这次的新结果。 */
export function shouldRestoreLatestVisualReport(input: {
  currentUserId: string;
  responseUserId: string;
  hasPendingJob: boolean;
  hasCurrentReport: boolean;
  hasCurrentError: boolean;
  busy: boolean;
}): boolean {
  return Boolean(
    input.currentUserId &&
    input.responseUserId === input.currentUserId &&
    !input.hasPendingJob &&
    !input.hasCurrentReport &&
    !input.hasCurrentError &&
    !input.busy,
  );
}

export type PlatformVisualReportPersistV1 = {
  v: 1;
  savedAt: string;
  /** PNG 长图数据；可与看板不同步到达 */
  visualReport: VisualReportData | null;
  /** 同一次趋势分析的看板（有则一起恢复） */
  platformDashboard?: unknown | null;
  windowDays?: string;
};

function isVisualReportShape(raw: unknown): raw is VisualReportData {
  if (!raw || typeof raw !== "object") return false;
  const o = raw as Record<string, unknown>;
  return (
    typeof o.reportTitle === "string" &&
    typeof o.dateRange === "string" &&
    Array.isArray(o.insightSummary) &&
    Array.isArray(o.platformDetails)
  );
}

/** 看板体积可能很大；持久化只留趋势页恢复所需字段，降低配额写失败 */
export function slimPlatformDashboardForPersist(raw: unknown): unknown | null {
  if (!raw || typeof raw !== "object") return null;
  const d = raw as Record<string, unknown>;
  const keep: Record<string, unknown> = {};
  for (const key of [
    "headline",
    "subheadline",
    "topSignals",
    "platformMenu",
    "personaSummary",
    "conversationStarters",
    "aiManhuaRising",
    "aiManhuaRisingByPlatform",
    "hotTopics",
    "trackGrowth",
  ]) {
    if (key in d) keep[key] = d[key];
  }
  return Object.keys(keep).length ? keep : null;
}

export function readPlatformVisualReportPersist(
  storage: Pick<Storage, "getItem"> = localStorage,
): PlatformVisualReportPersistV1 | null {
  try {
    const raw = storage.getItem(PLATFORM_VISUAL_REPORT_LS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PlatformVisualReportPersistV1;
    if (!parsed || parsed.v !== 1) return null;
    const report =
      parsed.visualReport != null && isVisualReportShape(parsed.visualReport)
        ? parsed.visualReport
        : null;
    const dash = parsed.platformDashboard ?? null;
    if (!report && dash == null) return null;
    return {
      v: 1,
      savedAt: String(parsed.savedAt || ""),
      visualReport: report,
      platformDashboard: dash,
      windowDays: parsed.windowDays != null ? String(parsed.windowDays) : undefined,
    };
  } catch {
    return null;
  }
}

export function writePlatformVisualReportPersist(
  input: {
    visualReport?: VisualReportData | null;
    platformDashboard?: unknown | null;
    windowDays?: string;
  },
  storage: Pick<Storage, "setItem" | "removeItem" | "getItem"> = localStorage,
): boolean {
  // 合并写入：只更新本次传入的字段，避免看板先到时把已存报表冲掉
  const prev = readPlatformVisualReportPersist(storage);
  const nextReport =
    input.visualReport !== undefined
      ? input.visualReport && isVisualReportShape(input.visualReport)
        ? input.visualReport
        : null
      : prev?.visualReport ?? null;
  const nextDash =
    input.platformDashboard !== undefined
      ? slimPlatformDashboardForPersist(input.platformDashboard)
      : prev?.platformDashboard ?? null;
  const nextWindow =
    input.windowDays !== undefined ? input.windowDays : prev?.windowDays;

  if (!nextReport && nextDash == null) {
    try {
      storage.removeItem(PLATFORM_VISUAL_REPORT_LS_KEY);
    } catch {
      /* ignore */
    }
    return false;
  }

  const payload: PlatformVisualReportPersistV1 = {
    v: 1,
    savedAt: new Date().toISOString(),
    visualReport: nextReport,
    platformDashboard: nextDash,
    windowDays: nextWindow,
  };

  const tryWrite = (body: PlatformVisualReportPersistV1) => {
    storage.setItem(PLATFORM_VISUAL_REPORT_LS_KEY, JSON.stringify(body));
  };

  try {
    tryWrite(payload);
    return true;
  } catch {
    // 配额满：先丢掉看板只保报表
    if (payload.visualReport) {
      try {
        tryWrite({
          v: 1,
          savedAt: payload.savedAt,
          visualReport: payload.visualReport,
          windowDays: payload.windowDays,
        });
        return true;
      } catch {
        /* fall through */
      }
    }
    // 再试：只保瘦身后的看板
    if (payload.platformDashboard != null) {
      try {
        tryWrite({
          v: 1,
          savedAt: payload.savedAt,
          visualReport: null,
          platformDashboard: payload.platformDashboard,
          windowDays: payload.windowDays,
        });
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }
}

export function clearPlatformVisualReportPersist(
  storage: Pick<Storage, "removeItem"> = localStorage,
): void {
  try {
    storage.removeItem(PLATFORM_VISUAL_REPORT_LS_KEY);
  } catch {
    /* ignore */
  }
}

/**
 * 是否把「最近一次任务失败」的原因显示到本区（站长 2026-11-29：B站报表已成功，页面却仍挂着上一次小红书失败的提示）。
 * 起因：重跑时先清空旧报表与旧提示，恢复逻辑随即拿缓存里的上一条失败任务把提示又写回去；新任务成功后没人清它。
 * 只有本区既没有报表、没有提示、也没有进行中的任务时（即刚打开页面），才显示上一条失败原因。
 */
export function shouldShowLatestVisualReportFailure(input: {
  hasCurrentReport: boolean;
  hasCurrentError: boolean;
  busy: boolean;
}): boolean {
  return !input.hasCurrentReport && !input.hasCurrentError && !input.busy;
}

/**
 * 管理员生成报告时，服务端先为报告补充一轮外部内容并有界等待（2026-12-01）。等待期间入队接口回「collecting」，
 * 前台用同一个 billingRequestId 反复调用直到入队；这个请求号存在本机，刷新或再点一次都接着等同一轮，不会再发起一次付费补充。
 */
export const PLATFORM_VISUAL_REPORT_COLLECT_LS_KEY = "mvstudiopro.platform.visualReportCollect.v1";
/** 服务端最多等 15 分钟；本机记录多留一点余量，过期就当作新请求。 */
const PLATFORM_VISUAL_REPORT_COLLECT_MAX_AGE_MS = 30 * 60_000;

export type PlatformVisualReportCollectRequestV1 = {
  v: 1;
  userId: string;
  billingRequestId: string;
  windowDays: PlatformVisualReportPendingJobV1["windowDays"];
  theme: PlatformVisualReportPendingJobV1["theme"];
  platforms: string[];
  createdAt: number;
  /**
   * 服务端明确拒绝（如内容不足、积分不足，均未扣费、未建单）后置 true：刷新页面不再自动续跑（续跑可能直接扣费），
   * 但站长再点一次同参数报告时仍沿用这个请求号——同一轮补充早已发起，重试不会再付费补充一次。
   */
  stopped?: boolean;
};

export function readPlatformVisualReportCollectRequest(
  expectedUserId: string,
  storage: Pick<Storage, "getItem" | "removeItem"> = localStorage,
  nowMs = Date.now(),
): PlatformVisualReportCollectRequestV1 | null {
  try {
    const raw = storage.getItem(PLATFORM_VISUAL_REPORT_COLLECT_LS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PlatformVisualReportCollectRequestV1>;
    const valid =
      parsed?.v === 1 &&
      typeof parsed.billingRequestId === "string" &&
      parsed.billingRequestId.length >= 12 &&
      String(parsed.userId || "") === expectedUserId &&
      ["3", "7", "15", "30"].includes(String(parsed.windowDays || "")) &&
      (parsed.theme === "dark" || parsed.theme === "light") &&
      Array.isArray(parsed.platforms) && parsed.platforms.every((p) => typeof p === "string") &&
      Number.isFinite(parsed.createdAt) &&
      (parsed.stopped === undefined || typeof parsed.stopped === "boolean") &&
      nowMs - Number(parsed.createdAt) <= PLATFORM_VISUAL_REPORT_COLLECT_MAX_AGE_MS;
    if (!valid) {
      if (String(parsed?.userId || "") === expectedUserId) storage.removeItem(PLATFORM_VISUAL_REPORT_COLLECT_LS_KEY);
      return null;
    }
    return parsed as PlatformVisualReportCollectRequestV1;
  } catch {
    try { storage.removeItem(PLATFORM_VISUAL_REPORT_COLLECT_LS_KEY); } catch { /* ignore */ }
    return null;
  }
}

export function writePlatformVisualReportCollectRequest(
  request: PlatformVisualReportCollectRequestV1 | null,
  storage: Pick<Storage, "setItem" | "removeItem"> = localStorage,
): void {
  try {
    if (request) storage.setItem(PLATFORM_VISUAL_REPORT_COLLECT_LS_KEY, JSON.stringify(request));
    else storage.removeItem(PLATFORM_VISUAL_REPORT_COLLECT_LS_KEY);
  } catch {
    /* 本机存储不可用时，当前页面仍继续等待。 */
  }
}

/**
 * 同一用户、同样的平台 / 天数才沿用未完成的请求号；平台或天数变了就是新报告。
 * 浅色 / 深色主题只影响出图样式，不影响采集与内容，换主题不算新报告（审查应修-2），沿用时用最新主题。
 */
export function sameVisualReportCollectRequest(
  saved: PlatformVisualReportCollectRequestV1 | null,
  params: { windowDays: string; theme?: string; platforms: string[] },
): boolean {
  return Boolean(
    saved &&
    saved.windowDays === params.windowDays &&
    saved.platforms.join(",") === params.platforms.join(","),
  );
}

/**
 * 点「生成」时决定本次用哪个请求号（2026-12-01 审查应修-1 / 应修-3）。
 * 管理员：同参数的未完成记录在就沿用它的请求号；并且在第一次调用之前就把记录写进本机——
 * 第一次调用期间刷新、关页或连续断网，再点或刷新都还是同一个号，不会再付费补充一轮。
 * 普通用户：与这项功能上线前完全一样，每次点击都用新请求号、不写本机记录（普通用户不触发采集）。
 */
export function beginVisualReportCollectRequest(args: {
  userId: string;
  isAdmin: boolean;
  params: { windowDays: PlatformVisualReportCollectRequestV1["windowDays"]; theme: PlatformVisualReportCollectRequestV1["theme"]; platforms: string[] };
  newId: () => string;
  storage?: Pick<Storage, "getItem" | "setItem" | "removeItem">;
  nowMs?: number;
}): PlatformVisualReportCollectRequestV1 {
  const storage = args.storage ?? localStorage;
  const nowMs = args.nowMs ?? Date.now();
  const saved = args.isAdmin ? readPlatformVisualReportCollectRequest(args.userId, storage, nowMs) : null;
  const reuse = sameVisualReportCollectRequest(saved, args.params);
  const request: PlatformVisualReportCollectRequestV1 = {
    v: 1,
    userId: args.userId,
    billingRequestId: reuse ? saved!.billingRequestId : args.newId(),
    windowDays: args.params.windowDays,
    theme: args.params.theme,
    platforms: [...args.params.platforms],
    createdAt: reuse ? saved!.createdAt : nowMs,
    stopped: false,
  };
  if (args.isAdmin) writePlatformVisualReportCollectRequest(request, storage);
  return request;
}

/**
 * 入队出错后本机记录怎么处理（审查应修-3）。
 * 只有本次请求确实进过「采集中」，或者是管理员，才保留请求号：服务端明确拒绝（带错误码）就标「停止」——刷新不自动续跑、
 * 再点同参数沿用同一号；网络类失败原样保留，刷新或再点接着等同一轮。
 * 普通用户没进过「采集中」：清掉记录，下一次点击用新请求号。否则建单失败退回积分后，同号重试会命中旧扣费记录而免费出报告。
 */
export function settleVisualReportCollectRequestAfterError(args: {
  request: PlatformVisualReportCollectRequestV1;
  isAdmin: boolean;
  sawCollecting: boolean;
  error: unknown;
  storage?: Pick<Storage, "setItem" | "removeItem">;
}): "stopped" | "kept" | "cleared" {
  const storage = args.storage ?? localStorage;
  if (!args.isAdmin && !args.sawCollecting) {
    writePlatformVisualReportCollectRequest(null, storage);
    return "cleared";
  }
  if ((args.error as { data?: { code?: unknown } } | null)?.data?.code) {
    writePlatformVisualReportCollectRequest({ ...args.request, stopped: true }, storage);
    return "stopped";
  }
  return "kept";
}

/**
 * 反复调用入队接口直到不再是「collecting」。网络偶发失败用同一请求号重试（服务端幂等），连续 3 次失败才放弃；
 * 服务端最多等 15 分钟，前台给 20 分钟兜底，防止无限轮询。
 */
export async function enqueueVisualReportUntilQueued<T extends { status: string; waitRemainingMs?: number }>(
  call: () => Promise<T>,
  opts: {
    onCollecting?: (result: T) => void;
    /** 网络类失败最多重试几次（同一请求号）；默认 2 次（共 3 次）。普通用户传 0，与功能上线前一样只调一次。 */
    networkRetries?: number;
    sleep?: (ms: number) => Promise<void>;
    intervalMs?: number;
    maxWaitMs?: number;
    now?: () => number;
  } = {},
): Promise<T> {
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const now = opts.now ?? Date.now;
  const intervalMs = opts.intervalMs ?? 5_000;
  const deadline = now() + (opts.maxWaitMs ?? 20 * 60_000);
  let failures = 0;
  for (;;) {
    let result: T;
    try {
      result = await call();
      failures = 0;
    } catch (error) {
      // 服务端明确回了错误（带错误码）就直接报给用户；只有网络类失败才用同一请求号重试。
      if ((error as { data?: { code?: unknown } } | null)?.data?.code) throw error;
      failures += 1;
      if (failures > (opts.networkRetries ?? 2) || now() >= deadline) throw error;
      await sleep(intervalMs);
      continue;
    }
    if (result.status !== "collecting") return result;
    opts.onCollecting?.(result);
    if (now() >= deadline) throw new Error("补充外部内容等待过久，请稍后重试；尚未扣费");
    await sleep(intervalMs);
  }
}
