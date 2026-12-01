import { guaikeiAutomation } from "./automation";
import { guaikeiService } from "./service";

// 调试面板「外部采集」块与状态异常的数据源；只读，不访问供应商。
export type GuaikeiCollectionStatus = { enabled: boolean; owner: boolean;
  ledger: { activeJobs: number; archivedJobs: number; capacity: number; retentionDays: number; archivedAt: string | null };
  runs: Array<{ id: string; platform: string; platformLabel: string; at: string; status: "claimed" | "submitted" | "failed"; jobs: number; reason: string | null }> };

type Deps = {
  automationStatus: () => Promise<{ enabled: boolean; owner: boolean; runs: Array<{ id: string; platform: string; at: string; status: "claimed" | "submitted" | "failed"; jobs: number; reason: string | null }> }>;
  ledgerStatus: () => Promise<GuaikeiCollectionStatus["ledger"]>;
};

const PLATFORM_LABELS: Record<string, string> = { wechat: "视频号", tiktok: "TikTok", douyin: "抖音补采", xiaohongshu: "小红书补采", kuaishou: "快手" };
export const guaikeiPlatformLabel = (platform: string) => PLATFORM_LABELS[platform] || platform;

export async function readGuaikeiCollectionStatus(deps: Partial<Deps> = {}): Promise<GuaikeiCollectionStatus | null> {
  try {
    const automationStatus = deps.automationStatus || (() => guaikeiAutomation.status());
    const ledgerStatus = deps.ledgerStatus || (() => guaikeiService.ledgerStatus());
    const [auto, ledger] = await Promise.all([automationStatus(), ledgerStatus()]);
    return { enabled: auto.enabled, owner: auto.owner,
      ledger: { activeJobs: ledger.activeJobs, archivedJobs: ledger.archivedJobs, capacity: ledger.capacity, retentionDays: ledger.retentionDays, archivedAt: ledger.archivedAt ?? null },
      runs: auto.runs.map(run => ({ id: run.id, platform: run.platform, platformLabel: guaikeiPlatformLabel(run.platform), at: run.at,
        status: run.status, jobs: run.jobs, reason: run.reason ?? null })) };
  } catch (error) {
    // 台账/调度文件读坏只影响这一块；状态接口本身绝不能因此失败。
    console.warn("[guaikei] 外部采集状态读取失败", error instanceof Error ? error.message : error);
    return null;
  }
}

function shanghaiTime(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value || "-";
  const map = Object.fromEntries(new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).formatToParts(date).map(part => [part.type, part.value]));
  return `${map.year}-${map.month}-${map.day}-${map.hour}:${map.minute}:${map.second}`;
}

export function guaikeiCollectionAnomalies(status: GuaikeiCollectionStatus | null): Array<{ level: "warning" | "critical"; title: string; message: string }> {
  if (!status) return [];
  const out: Array<{ level: "warning" | "critical"; title: string; message: string }> = [];
  if (status.enabled) {
    // 每个平台只看最近一轮：之后成功过就不再报旧失败。
    const latest = new Map<string, GuaikeiCollectionStatus["runs"][number]>();
    for (const run of [...status.runs].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))) if (!latest.has(run.platform)) latest.set(run.platform, run);
    for (const run of Array.from(latest.values())) if (run.status === "failed")
      out.push({ level: "warning", title: "外部采集最近一轮失败", message: `${run.platformLabel} ${shanghaiTime(run.at)}：${run.reason || "原因未记录"}` });
  }
  const { activeJobs, capacity } = status.ledger;
  if (capacity > 0 && activeJobs >= capacity * 0.9)
    out.push({ level: "warning", title: "外部采集台账接近上限", message: `活动台账 ${activeJobs.toLocaleString("en-US")} / ${capacity.toLocaleString("en-US")} 笔；结案 ${status.ledger.retentionDays} 天后自动归档，仍接近上限说明进行中或近期任务过多。` });
  return out;
}
