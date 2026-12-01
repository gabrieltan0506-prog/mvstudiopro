import type { GuaikeiJob, GuaikeiReportCollection, GuaikeiReportRefs, GuaikeiTrendSnapshot } from "../../shared/guaikei";
import { guaikeiReportCollectionNote, guaikeiReportPublicReason, guaikeiReportRefsSchema } from "../../shared/guaikei";
import type { GuaikeiReportCollectionProgress } from "../growth/guaikei/reportCollection";
import { getShanghaiVisualReportWindows } from "../growth/time";
import { guaikeiAutomation } from "../growth/guaikei/automation";
import { guaikeiService } from "../growth/guaikei/service";

/** 扣费前冻结本人选择的作品；工作机不依赖正式机的本地采集目录。 */
export async function prepareGuaikeiTrendSnapshot(args: {
  owner: number; role: string; refs?: GuaikeiReportRefs; platforms: string[]; windowDays: number; anchorMs?: number;
  /** 管理员生成报告时为本报告发起的采集进展（见 reportCollection.ts）；新作品优先入选，未等到时附说明。 */
  collection?: GuaikeiReportCollectionProgress;
}, getJob: (owner: number, id: string) => Promise<GuaikeiJob> = (owner, id) => guaikeiService.get(owner, id), getPublicJobs: () => Promise<GuaikeiJob[]> = () => guaikeiAutomation.publicJobs()): Promise<GuaikeiTrendSnapshot | undefined> {
  const refs = guaikeiReportRefsSchema.parse(args.refs || []);
  if (refs.length && args.role !== "admin") throw new Error("外部采集资料仅限所属管理员使用");
  const anchorMs = args.anchorMs ?? Date.now();
  const bounds = getShanghaiVisualReportWindows(args.windowDays, anchorMs);
  const items: GuaikeiTrendSnapshot["items"] = [];
  const seen = new Set<string>();
  if (!refs.length) {
    const candidates = (await getPublicJobs()).flatMap(job => job.items.map(item => ({
      ...item, reportPlatform: job.input.platform === "wechat" ? "weixin_channels" : job.input.platform,
      jobId: job.id, query: job.input.query, collectedAt: job.updatedAt,
    }))).filter(item => {
      const published = Date.parse(item.publishedAt || "");
      return args.platforms.includes(item.reportPlatform) && item.author.trim() && item.title.trim()
        && Number.isFinite(published) && published >= bounds.currentStart && published <= anchorMs;
    });
    // 先跨检索词选取，再按真实互动量补充；不把检索词或缺失指标伪装成热点。
    candidates.sort((a,b) => (b.views ?? b.likes ?? 0) - (a.views ?? a.likes ?? 0));
    // 为本报告刚采到的作品（站长 2026-12-01 为报告专门付费采集）排在旧资料之前，同样先跨检索词、再按互动量。
    const freshJobs = new Set((args.collection?.platforms || []).flatMap(row => row.jobIds));
    const fresh = candidates.filter(item => freshJobs.has(item.jobId)), older = candidates.filter(item => !freshJobs.has(item.jobId));
    const queries = new Set<string>();
    const diverse = (list: typeof candidates) => list.filter(item => { const key = `${item.reportPlatform}:${item.query}`; if(queries.has(key)) return false; queries.add(key); return true; });
    const freshDiverse = diverse(fresh), olderDiverse = diverse(older);
    for (const item of [...freshDiverse, ...fresh, ...olderDiverse, ...older]) {
      const key = `${item.reportPlatform}:${item.id}`;
      if (seen.has(key) || items.length >= 20) continue;
      if (JSON.stringify([...items, item]).length > 23000) continue;
      seen.add(key); items.push(item);
    }
    const collection = args.collection ? settleCollection(args.collection, fresh, items) : undefined;
    if (args.platforms.some(p => ["weixin_channels", "tiktok"].includes(p)) && items.length < 2) {
      // 原规则不变：视频号 / TikTok 少于两篇不出报告、不扣费；若本次补充也没等到，把原因一并告诉用户。
      throw new Error(`所选时间范围暂时没有足够的内容生成报告，请稍后再试；未扣费${collection?.note ? `（${collection.note.replace(/\n/g, " ")}）` : ""}`);
    }
    return { owner: args.owner, anchorMs, windowDays: args.windowDays, platforms: [...args.platforms], items, ...(collection ? { collection } : {}) };
  }
  for (const ref of refs) {
    const job = await getJob(args.owner, ref.jobId);
    if (job.owner !== args.owner || job.status !== "completed") throw new Error("外部采集任务不属于当前用户或尚未成功");
    const reportPlatform = job.input.platform === "wechat"
      ? job.input.operation === "articles" ? "wechat_articles" : "weixin_channels"
      : job.input.platform;
    for (const id of ref.itemIds) {
      const item = job.items.find(row => row.id === id);
      if (!item || item.platform !== job.input.platform) throw new Error("选中的外部作品已不可用；未扣费");
      const published = Date.parse(item.publishedAt || "");
      if (!Number.isFinite(published) || published < bounds.currentStart || published >= bounds.currentEndExclusive) {
        throw new Error("外部作品缺少发布时间或不在报告时间范围内，请调整选择；未扣费");
      }
      const key = `${reportPlatform}:${item.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({ ...item, reportPlatform, jobId: job.id, query: job.input.query, collectedAt: job.updatedAt });
    }
  }
  const snapshot = { owner: args.owner, anchorMs, windowDays: args.windowDays, platforms: [...args.platforms], items };
  if (JSON.stringify(snapshot).length > 24_000) throw new Error("外部资料超过报告容量，请减少选择；未扣费，不截断正文");
  return snapshot;
}

/**
 * 等待结局 + 实际入选的新作品 → 每平台最终状态与给用户的说明。
 * 说明按原文归类生成；存进快照的 reason 只留白话分类（快照随任务回到浏览器），原文由 guaikeiReportOutcomeRows 写回轮次。
 */
function settleCollection(progress: GuaikeiReportCollectionProgress, freshUsable: GuaikeiTrendSnapshot["items"], included: GuaikeiTrendSnapshot["items"]): GuaikeiReportCollection {
  const raw = settleCollectionRaw(progress, freshUsable, included);
  return { ...raw, platforms: raw.platforms.map(row => ({ ...row, reason: guaikeiReportPublicReason(row.status, row.reason) })) };
}
/** 每平台的原始结局（含内部原因原文），只在服务端使用。 */
function settleCollectionRaw(progress: GuaikeiReportCollectionProgress, freshUsable: GuaikeiTrendSnapshot["items"], included: GuaikeiTrendSnapshot["items"]): GuaikeiReportCollection {
  const platforms = progress.platforms.map(row => {
    const jobs = new Set(row.jobIds);
    const usable = freshUsable.filter(item => jobs.has(item.jobId) && item.reportPlatform === row.reportPlatform).length;
    const inSnapshot = included.filter(item => jobs.has(item.jobId) && item.reportPlatform === row.reportPlatform).length;
    const status = row.status === "settled" ? (usable > 0 ? "fresh" as const : "empty" as const) : row.status;
    const reason = row.status === "settled" && !usable ? "本轮已结案，但没有时间范围内可用的作品（缺作者、标题或发布时间，或均为旧作品）" : row.reason;
    return { reportPlatform: row.reportPlatform, runId: row.runId, status, reason, jobIds: row.jobIds, freshUsable: usable, freshIncluded: inSnapshot };
  });
  return { waitMs: progress.waitMs, note: guaikeiReportCollectionNote(platforms, progress.waitMs), platforms };
}

/**
 * 写回轮次用的行：状态与入选篇数取快照里的最终结果，原因取等待进展里的原文（快照里只有白话分类）。
 */
export function guaikeiReportOutcomeRows(snapshot: GuaikeiReportCollection, progress: GuaikeiReportCollectionProgress) {
  return snapshot.platforms.map(row => {
    const source = progress.platforms.find(p => p.reportPlatform === row.reportPlatform && p.runId === row.runId);
    const reason = row.status === "empty" ? "本轮已结案，但没有时间范围内可用的作品（缺作者、标题或发布时间，或均为旧作品）" : source?.reason ?? row.reason;
    return { runId: row.runId, status: row.status, reason, freshIncluded: row.freshIncluded };
  });
}

/** 把报告冻结时每轮的结局写回采集轮次（调试面板可见）；失败只记日志，绝不影响报告。 */
export async function recordGuaikeiReportOutcomes(rows: Array<{ runId: string | null; status: string; reason: string | null; freshIncluded?: number }>, override?: string,
  record: (runId: string, outcome: string) => Promise<void> = (runId, outcome) => guaikeiAutomation.recordReportOutcome(runId, outcome)) {
  const label: Record<string, string> = { fresh: "已等到，新作品入选报告", empty: "已结案，无可用新作品", timeout: "等待超时，报告用已有资料", refused: "提交被拒，报告用已有资料", error: "状态读取失败，报告用已有资料",
    disabled: "未发起，报告用已有资料", unconfigured: "未配置，报告用已有资料" };
  for (const row of rows) {
    if (!row.runId) continue;
    const text = override ?? `${label[row.status] || row.status}${row.freshIncluded ? `（入选 ${row.freshIncluded} 篇）` : ""}${row.reason ? `：${row.reason}` : ""}`;
    try { await record(row.runId, text); } catch { console.warn(`[guaikei] 报告采集结局写回失败 ${row.runId}`); }
  }
}

/** 原库与定向采集只合并内容证据，统计对照仍由原库独立计算。 */
export function combineGuaikeiTrendEvidence(snapshot: GuaikeiTrendSnapshot | undefined, native: Array<{ platform: string; items: Array<{ id?: string; url?: string }> }>) {
  if (!snapshot) return [];
  return snapshot.items.filter(item => {
    const base = native.find(row => row.platform === item.reportPlatform)?.items || [];
    const canonicalUrl = (url: string | null | undefined) => {
      try { const u = new URL(url || ""); return `${u.hostname}${u.pathname.replace(/\/$/, "")}`; } catch { return ""; }
    };
    return !base.some(row => String(row.id || "") === item.id
      || (canonicalUrl(item.url) && canonicalUrl(row.url) === canonicalUrl(item.url)));
  });
}

export function assertGuaikeiTrendSnapshot(snapshot: GuaikeiTrendSnapshot, owner: number, platforms: string[], windowDays: number) {
  if (snapshot.owner !== owner || snapshot.windowDays !== windowDays || !Number.isFinite(snapshot.anchorMs)
    || JSON.stringify(snapshot.platforms) !== JSON.stringify(platforms) || !Array.isArray(snapshot.items) || snapshot.items.length > 20) {
    throw new Error("趋势报告外部证据快照与任务不匹配");
  }
}
