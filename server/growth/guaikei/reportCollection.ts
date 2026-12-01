import { guaikeiPlatforms, type GuaikeiJob, type GuaikeiRequest, type GuaikeiReportCollectionStatus } from "../../../shared/guaikei";
import { guaikeiAutomation, guaikeiFailureReason, guaikeiReportCollectWaitMs, reportRunStart, type GuaikeiAutomation } from "./automation";
import { guaikeiService } from "./service";

/**
 * 趋势报告生成时采集的等待协调（站长 2026-12-01）。
 *
 * 等待不放在单个 HTTP 请求里：入队接口经 www 反代到 Fly，反代约 120 秒就回 502（docs/1004 实测），
 * 而默认要等 180 秒；工作机又读不到正式机的采集目录。所以由正式机上的入队接口分多次推进：
 * 第一次只领取轮次并在后台提交，立刻回「采集中」；前台用同一 billingRequestId 每几秒再调一次，
 * 每次只读本地台账（后台顺手直接查询原任务，不等 60 秒调度），直到全部结案或超过等待上限，才冻结外部资料、扣费、建单。
 * 截止时间以轮次领取时刻为准落盘在调度台账里，进程重启、页面刷新都不会把等待延长或缩短。
 */

// 等待时长与上限定义在 automation.ts（领取时的同平台去重也要用同一个值），这里转出给原调用方。
export { guaikeiReportCollectWaitMs, GUAIKEI_REPORT_COLLECT_WAIT_DEFAULT_MS, GUAIKEI_REPORT_COLLECT_WAIT_MAX_MS } from "./automation";

type Platform = GuaikeiRequest["platform"];
/** 报告平台 → 采集平台：视频号报告叫 weixin_channels，采集侧叫 wechat；B 站等没有外部采集。 */
export function guaikeiCollectionPlatform(reportPlatform: string): Platform | null {
  if (reportPlatform === "weixin_channels") return "wechat";
  if (reportPlatform === "wechat") return null; // 采集侧的 wechat 不是报告平台名
  return (guaikeiPlatforms as readonly string[]).includes(reportPlatform) ? reportPlatform as Platform : null;
}

/** 每个报告平台的进展；ready 后交给 prepareGuaikeiTrendSnapshot 算新作品与说明。 */
export type GuaikeiReportCollectionProgress = {
  waitMs: number;
  platforms: Array<{ reportPlatform: string; runId: string | null; status: Exclude<GuaikeiReportCollectionStatus, "fresh" | "empty"> | "settled";
    reason: string | null; jobIds: string[] }>;
};

type Deps = {
  automation: Pick<GuaikeiAutomation, "claimReportRun" | "startReportRun" | "pollReportRun" | "reportRun">;
  loadJobs: (owner: number, ids: string[]) => Promise<Pick<GuaikeiJob, "id" | "status" | "message">[]>;
  waitMs: number;
  now: number;
};
const settledJob = (job: Pick<GuaikeiJob, "status">) => !["submitting", "pending", "unknown"].includes(job.status);

/**
 * 推进一次。返回 waiting（前台稍后用同一请求再调）或 ready（可以冻结外部资料）。
 * 永不抛错：读坏台账等任何问题都记成 error 状态，报告照常出。
 */
export async function advanceGuaikeiReportCollection(
  args: { reportId: string; platforms: string[] },
  deps: Partial<Deps> = {},
): Promise<{ phase: "waiting"; remainingMs: number } | { phase: "ready"; progress: GuaikeiReportCollectionProgress | undefined }> {
  const automation = deps.automation ?? guaikeiAutomation;
  const loadJobs = deps.loadJobs ?? ((owner, ids) => guaikeiService.getMany(owner, ids));
  const waitMs = deps.waitMs ?? guaikeiReportCollectWaitMs();
  const now = deps.now ?? Date.now();
  const rows: GuaikeiReportCollectionProgress["platforms"] = [];
  let remainingMs = 0;
  for (const reportPlatform of args.platforms) {
    const platform = guaikeiCollectionPlatform(reportPlatform);
    if (!platform) continue; // 不支持外部采集的平台（如 B 站）：与今天一样，不采集、不加说明
    try {
      // run 是本报告自己的记录（结局写回它，调试面板逐份可见）；round 是实际等待的那一轮（同平台共用时是先发起的那一轮）。
      const { run, round } = await automation.claimReportRun(args.reportId, platform, now);
      if (round.status === "skipped") { rows.push({ reportPlatform, runId: run.id, status: round.refusal ?? "disabled", reason: round.failureReason ?? "原因未记录", jobIds: [] }); continue; }
      if (round.status === "claimed") void automation.startReportRun(round.id, now).catch(error => console.warn(`[guaikei] 报告采集提交异常 ${round.id}：${guaikeiFailureReason(error)}`));
      if (round.status === "failed") { rows.push({ reportPlatform, runId: run.id, status: "refused", reason: round.failureReason ?? "原因未记录", jobIds: [...round.jobIds] }); continue; }
      const jobs = round.jobIds.length ? await loadJobs(round.owner, round.jobIds) : [];
      const settled = round.status === "submitted" && jobs.length === round.jobIds.length && jobs.every(settledJob);
      // 供应商在提交或查询时拒绝（任务 failed，如供应商侧余额不足、参数被拒）：全部任务都失败就按「被拒」说明，不说成「已等到、无新作品」。
      if (settled && jobs.length && jobs.every(job => job.status === "failed")) {
        rows.push({ reportPlatform, runId: run.id, status: "refused", reason: jobs.map(job => job.message || "供应商拒绝").join("；"), jobIds: [...round.jobIds] });
        continue;
      }
      if (settled) { rows.push({ reportPlatform, runId: run.id, status: "settled", reason: null, jobIds: [...round.jobIds] }); continue; }
      // 截止时间 = 起算时刻 + 等待时长。起算取本报告与所等那一轮中更早的一个（共用时不晚于那一轮的截止时间）；
      // 领取时刻落在未来（时钟回拨）按现在算，所以剩余时间永远不超过等待时长（审查可选-1）。
      const left = Math.min(reportRunStart(run, now), reportRunStart(round, now)) + waitMs - now;
      if (left <= 0) {
        rows.push({ reportPlatform, runId: run.id, status: "timeout", reason: `等待 ${Math.round(waitMs / 1000)} 秒仍未完成（轮次${round.status === "claimed" ? "尚未提交完" : "已提交、结果未回"}${round.id !== run.id ? `；共用轮次 ${round.id}` : ""}）`, jobIds: [...round.jobIds] });
        continue;
      }
      if (round.status === "submitted") void automation.pollReportRun(round.id).catch(() => {});
      remainingMs = Math.max(remainingMs, left);
    } catch (error) {
      rows.push({ reportPlatform, runId: null, status: "error", reason: guaikeiFailureReason(error), jobIds: [] });
    }
  }
  if (remainingMs > 0) return { phase: "waiting", remainingMs };
  return { phase: "ready", progress: rows.length ? { waitMs, platforms: rows } : undefined };
}
