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
