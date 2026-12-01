import { describe, expect, it, vi } from "vitest";
import { guaikeiCollectionAnomalies, readGuaikeiCollectionStatus } from "./collectionStatus";

const ledger = { activeJobs: 1200, archivedJobs: 830, capacity: 10_000, retentionDays: 20, archivedAt: "2026-12-01T02:00:00.000Z" };
const run = (id: string, platform: string, at: string, status: "claimed" | "submitted" | "failed" | "skipped", reason: string | null = null) =>
  ({ id, platform, at, status, jobs: status === "failed" ? 0 : 2, reason, trigger: "每小时补采", note: null as string | null });

describe("外部采集状态", () => {
  it("组合调度与台账，补平台中文名", async () => {
    const s = await readGuaikeiCollectionStatus({
      automationStatus: async () => ({ enabled: true, owner: true, runs: [run("a", "wechat", "2026-12-01T01:00:00Z", "failed", "采集台账已达容量上限"), run("b", "tiktok", "2026-12-01T00:00:00Z", "submitted")] }),
      ledgerStatus: async () => ledger,
    });
    expect(s).toEqual({ enabled: true, owner: true, ledger, runs: [
      { id: "a", platform: "wechat", platformLabel: "视频号", at: "2026-12-01T01:00:00Z", status: "failed", jobs: 0, reason: "采集台账已达容量上限", trigger: "每小时补采", note: null },
      { id: "b", platform: "tiktok", platformLabel: "TikTok", at: "2026-12-01T00:00:00Z", status: "submitted", jobs: 2, reason: null, trigger: "每小时补采", note: null }] });
  });
  it("报告采集轮次带排程原因与报告结局；旧调度数据没有这两个字段也可读", async () => {
    const s = await readGuaikeiCollectionStatus({
      automationStatus: async () => ({ enabled: true, owner: true, runs: [
        { ...run("report:trend_7_x:xiaohongshu", "xiaohongshu", "2026-12-01T02:00:00Z", "submitted"), trigger: "趋势报告生成时采集", note: "等待超时，报告用已有资料" },
        { id: "old", platform: "tiktok", at: "2026-12-01T00:00:00Z", status: "submitted" as const, jobs: 1, reason: null }] }),
      ledgerStatus: async () => ledger,
    });
    expect(s?.runs[0]).toMatchObject({ platformLabel: "小红书补采", trigger: "趋势报告生成时采集", note: "等待超时，报告用已有资料" });
    expect(s?.runs[1]).toMatchObject({ trigger: null, note: null });
  });
  it("任一读取失败返回 null，不抛错", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(readGuaikeiCollectionStatus({ automationStatus: async () => ({ enabled: true, owner: true, runs: [] }), ledgerStatus: async () => { throw Error("采集台账格式无效"); } })).resolves.toBeNull();
    await expect(readGuaikeiCollectionStatus({ automationStatus: async () => { throw Error("bad"); }, ledgerStatus: async () => ledger })).resolves.toBeNull();
    warn.mockRestore();
  });
  it("每个平台只报最近一轮失败；关闭自动采集不报；台账 ≥90% 报接近上限", () => {
    const base = { enabled: true, owner: true, ledger, runs: [
      run("w2", "wechat", "2026-12-01T01:00:00Z", "failed", "采集台账已达容量上限"),
      run("t2", "tiktok", "2026-12-01T00:30:00Z", "submitted"),
      run("w1", "wechat", "2026-11-30T13:00:00Z", "failed", "更早的失败"),
      run("t1", "tiktok", "2026-11-30T12:00:00Z", "failed"),
      run("k1", "kuaishou", "2026-11-30T11:00:00Z", "failed"),
    ].map(r => ({ ...r, platformLabel: ({ wechat: "视频号", tiktok: "TikTok", kuaishou: "快手" } as Record<string, string>)[r.platform] })) };
    expect(guaikeiCollectionAnomalies(base)).toEqual([
      { level: "warning", title: "外部采集最近一轮失败", message: "视频号 2026-12-01-09:00:00：采集台账已达容量上限" },
      { level: "warning", title: "外部采集最近一轮失败", message: "快手 2026-11-30-19:00:00：原因未记录" },
    ]);
    expect(guaikeiCollectionAnomalies({ ...base, enabled: false })).toEqual([]);
    const full = guaikeiCollectionAnomalies({ ...base, enabled: false, ledger: { ...ledger, activeJobs: 9000 } });
    expect(full).toHaveLength(1);
    expect(full[0]).toMatchObject({ level: "warning", title: "外部采集台账接近上限" });
    expect(guaikeiCollectionAnomalies({ ...base, enabled: false, ledger: { ...ledger, activeJobs: 8999 } })).toEqual([]);
    expect(guaikeiCollectionAnomalies(null)).toEqual([]);
  });
  it("报告采集「未发起」（skipped）不算失败、不进异常栏，也不遮住同平台之前的真正失败", () => {
    const label = { platformLabel: "抖音" };
    const status = { enabled: true, owner: true, ledger, runs: [
      { ...run("report:r:douyin", "douyin", "2026-12-01T02:00:00Z", "skipped", "该平台设为仅手动采集，本次未发起"), ...label, trigger: "趋势报告生成时采集" },
      { ...run("douyin:2026-12-01:9", "douyin", "2026-12-01T01:00:00Z", "failed", "达到采集预算，禁止新增请求"), ...label },
    ] };
    expect(guaikeiCollectionAnomalies(status)).toEqual([{ level: "warning", title: "外部采集最近一轮失败", message: "抖音 2026-12-01-09:00:00：达到采集预算，禁止新增请求" }]);
    expect(guaikeiCollectionAnomalies({ ...status, runs: [status.runs[0]] })).toEqual([]);
  });
});
