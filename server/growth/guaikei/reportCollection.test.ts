import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { GuaikeiService } from "./service";
import { GuaikeiAutomation, GUAIKEI_REPORT_RUN_REASON, guaikeiReportRunId, migrateGuaikeiState, GUAIKEI_WINDOWS_4X_MIGRATION, dueGuaikeiRun } from "./automation";
import { advanceGuaikeiReportCollection, guaikeiCollectionPlatform, guaikeiReportCollectWaitMs, GUAIKEI_REPORT_COLLECT_WAIT_DEFAULT_MS } from "./reportCollection";
import { defaultGuaikeiSettings, guaikeiReportCollectionNote, type GuaikeiSettings } from "../../../shared/guaikei";
import { prepareGuaikeiTrendSnapshot } from "../../services/guaikeiTrendEvidence";

let root: string;
beforeEach(async () => { root = await fs.mkdtemp(path.join(os.tmpdir(), "guaikei-report-")); vi.stubEnv("GROWTH_STORE_DIR", root); });
afterEach(async () => { vi.unstubAllEnvs(); vi.restoreAllMocks(); await fs.rm(root, { recursive: true, force: true }); });

const writeState = (settings: GuaikeiSettings, extra: Record<string, unknown> = {}) =>
  fs.writeFile(path.join(root, "automation.json"), JSON.stringify({ version: 1, owner: 7, settings, slots: {}, cursors: {}, lastAt: {}, native: {}, runs: [], ...extra }));
const legacySettings = () => {
  const settings = defaultGuaikeiSettings();
  settings.platforms.douyin.hours = [18, 22]; settings.platforms.xiaohongshu.hours = [18, 22];
  return settings;
};

describe("抖音、小红书每日四窗口（站长 2026-12-01）", () => {
  it("新默认：抖音、小红书指定时段 9/13/20/23 点；TikTok、视频号仍每小时", () => {
    const s = defaultGuaikeiSettings();
    for (const p of ["douyin", "xiaohongshu"] as const) expect(s.platforms[p]).toMatchObject({ mode: "windows", hours: [9, 13, 20, 23] });
    for (const p of ["tiktok", "wechat"] as const) expect(s.platforms[p].mode).toBe("hourly");
  });
  it("旧默认 [18,22] 迁移为四窗口；改过的值不动；重复读取结果相同；迁移随写入落盘", async () => {
    const settings = legacySettings(); settings.platforms.xiaohongshu.hours = [19, 22]; settings.platforms.tiktok.hours = [18, 22];
    await writeState(settings);
    const automation = new GuaikeiAutomation({ root });
    const first = (await automation.settings()).settings;
    expect(first.platforms.douyin.hours).toEqual([9, 13, 20, 23]);
    expect(first.platforms.xiaohongshu.hours).toEqual([19, 22]); // 站长改过：不动
    expect(first.platforms.tiktok.hours).toEqual([18, 22]); // 每小时平台不在迁移范围
    expect((await automation.settings()).settings).toEqual(first); // 幂等
    await automation.save(7, first);
    const saved = JSON.parse(await fs.readFile(path.join(root, "automation.json"), "utf8"));
    expect(saved.migrations).toEqual([GUAIKEI_WINDOWS_4X_MIGRATION]);
    expect(saved.settings.platforms.douyin.hours).toEqual([9, 13, 20, 23]);
  });
  it("迁移只做一次：之后站长手动改回 [18,22] 也保留", async () => {
    await writeState(legacySettings());
    const automation = new GuaikeiAutomation({ root });
    const settings = (await automation.settings()).settings;
    settings.platforms.douyin.hours = [18, 22];
    await automation.save(7, settings);
    expect((await automation.settings()).settings.platforms.douyin.hours).toEqual([18, 22]);
    expect((await automation.settings()).settings.platforms.xiaohongshu.hours).toEqual([9, 13, 20, 23]);
    // 纯函数重复调用也不改变结果
    const state: any = { settings: legacySettings(), migrations: [] };
    const once = JSON.stringify(migrateGuaikeiState(state));
    expect(JSON.stringify(migrateGuaikeiState(state))).toBe(once);
  });
  it.each([[8, 9], [9, 9], [10, null], [12, 13], [19, 20], [21, null], [22, 23], [23, 23]] as const)("北京时间 %s 点 → 中心小时 %s", (hour, centre) => {
    const settings = defaultGuaikeiSettings(); settings.enabled = true;
    const state: any = { settings, slots: {}, cursors: {}, lastAt: {}, native: {}, runs: [] };
    const now = Date.parse(`2026-12-02T${String(hour).padStart(2, "0")}:30:00+08:00`);
    const due = dueGuaikeiRun(state, "douyin", now);
    expect(due?.slot ?? null).toBe(centre === null ? null : `douyin:2026-12-02:${centre}`);
    if (centre !== null) expect(due?.reason).toBe("每日时间窗口补采");
    // 同一窗口已跑过就不再跑；23 点窗口到 24:00 为止，次日 0 点不属于它
    if (centre !== null) expect(dueGuaikeiRun({ ...state, slots: { [`douyin:2026-12-02:${centre}`]: "x" } }, "douyin", now)).toBeNull();
  });
  it("23 点窗口不跨日：次日 0:30 不触发", () => {
    const settings = defaultGuaikeiSettings(); settings.enabled = true;
    expect(dueGuaikeiRun({ settings, slots: {}, cursors: {}, lastAt: {}, native: {}, runs: [] } as any, "douyin", Date.parse("2026-12-03T00:30:00+08:00"))).toBeNull();
  });
  it("设置界面校验接受 9,13,20,23", async () => {
    const { guaikeiSettingsSchema } = await import("../../../shared/guaikei");
    const s = defaultGuaikeiSettings(); s.platforms.douyin.hours = "9,13,20,23".split(",").map(Number);
    expect(guaikeiSettingsSchema.safeParse(s).success).toBe(true);
  });
});

/** 供应商假桩：POST 受理；GET 返回一条近一小时发布的作品。 */
function fakeProvider(platform: "douyin" | "xiaohongshu" | "wechat" = "douyin") {
  const createdSec = Math.floor((Date.now() - 3600_000) / 1000);
  const rows = platform === "wechat"
    ? [{ docid: "wx-fresh", title: "新采视频号作品", nickname: "作者W", like_num: 9, create_time: createdSec }]
    : [{ aweme_id: "900001", desc: "报告前新采作品", author_uid: "a1", author_nickname: "新作者", digg_count: 50, create_time: createdSec }];
  return vi.fn(async (_input: unknown, method: "POST" | "GET") => method === "POST" ? { errcode: 0 } : { errcode: 0, data: rows });
}
async function enabledAutomation(request = fakeProvider(), balance = async () => ({ lowBalance: false as boolean | null })) {
  const service = new GuaikeiService({ root, request, ready: () => true });
  const automation = new GuaikeiAutomation({ root, service, balance });
  const settings = defaultGuaikeiSettings(); settings.enabled = true;
  await automation.save(7, settings);
  return { service, automation, request };
}
const deps = (automation: GuaikeiAutomation, service: GuaikeiService, waitMs = 180_000, now = Date.now()) =>
  ({ automation, loadJobs: (owner: number, ids: string[]) => service.getMany(owner, ids), waitMs, now });

describe("管理员生成趋势报告时采集（站长 2026-12-01）", () => {
  it("等待上限读 GUAIKEI_REPORT_COLLECT_WAIT_MS，默认 180 秒；报告平台名映射到采集平台", () => {
    expect(guaikeiReportCollectWaitMs({})).toBe(GUAIKEI_REPORT_COLLECT_WAIT_DEFAULT_MS);
    expect(guaikeiReportCollectWaitMs({ GUAIKEI_REPORT_COLLECT_WAIT_MS: "60000" })).toBe(60_000);
    expect(guaikeiReportCollectWaitMs({ GUAIKEI_REPORT_COLLECT_WAIT_MS: "abc" })).toBe(180_000);
    expect(guaikeiReportCollectWaitMs({ GUAIKEI_REPORT_COLLECT_WAIT_MS: "99999999" })).toBe(15 * 60_000);
    expect(guaikeiCollectionPlatform("weixin_channels")).toBe("wechat");
    expect(guaikeiCollectionPlatform("douyin")).toBe("douyin");
    expect(guaikeiCollectionPlatform("bilibili")).toBeNull();
    expect(guaikeiCollectionPlatform("wechat")).toBeNull();
  });

  it("全流程：一份报告只发起一轮、只提交一次；直接查询结果；等到后新作品入选快照；进调试面板与公共池", async () => {
    const { service, automation, request } = await enabledAutomation();
    const reportId = "trend_7_abc";
    const first = await advanceGuaikeiReportCollection({ reportId, platforms: ["douyin"] }, deps(automation, service));
    expect(first.phase).toBe("waiting");
    const runId = guaikeiReportRunId(reportId, "douyin");
    await vi.waitFor(async () => expect((await automation.reportRun(runId))?.status).toBe("submitted"));
    // 重复请求（重试 / 双击 / 刷新）：同一轮、不再 POST
    for (let i = 0; i < 3; i++) await advanceGuaikeiReportCollection({ reportId, platforms: ["douyin"] }, deps(automation, service));
    await vi.waitFor(async () => expect((await service.getMany(7, (await automation.reportRun(runId))!.jobIds))[0]?.status).toBe("completed"));
    expect(request.mock.calls.filter(c => c[1] === "POST")).toHaveLength(1);
    const run = (await automation.reportRun(runId))!;
    expect(run).toMatchObject({ reason: GUAIKEI_REPORT_RUN_REASON, reportId, platform: "douyin", owner: 7, jobIds: [expect.any(String)] });
    expect(run.requests[0]).toMatchObject({ platform: "douyin", operation: "search", query: defaultGuaikeiSettings().platforms.douyin.keywords[0], limit: 20, searchOrder: "hot" });
    // 供应商请求 id 由轮次 id 派生
    const job = (await service.getMany(7, run.jobIds))[0];
    expect(job.requestId).toBe(createHash("sha256").update(`${runId}:0`).digest("hex"));

    const ready = await advanceGuaikeiReportCollection({ reportId, platforms: ["douyin"] }, deps(automation, service));
    expect(ready).toMatchObject({ phase: "ready", progress: { platforms: [{ reportPlatform: "douyin", runId, status: "settled" }] } });
    const progress = ready.phase === "ready" ? ready.progress : undefined;
    const load = (owner: number, ids: string[]) => service.getMany(owner, ids);
    const oldJob = { ...job, id: "old-job", items: [{ ...job.items[0], id: "old-1", title: "旧资料", views: 9_999_999 }] };
    const snapshot = await prepareGuaikeiTrendSnapshot({ owner: 7, role: "admin", platforms: ["douyin"], windowDays: 7, collection: progress },
      async () => { throw Error("不读私有任务"); }, async () => [oldJob, ...(await automation.publicJobs(load))]);
    expect(snapshot?.items[0]).toMatchObject({ id: "900001", jobId: job.id }); // 新作品排在高播放旧资料之前
    expect(snapshot?.collection).toMatchObject({ note: null, platforms: [{ status: "fresh", freshUsable: 1, freshIncluded: 1 }] });

    const status = await automation.status();
    expect(status.runs[0]).toMatchObject({ id: runId, platform: "douyin", status: "submitted", jobs: 1, trigger: GUAIKEI_REPORT_RUN_REASON });
    expect((await automation.publicJobs(load)).map(j => j.id)).toContain(job.id);
    // 报告采集不占时间窗口、不改 lastAt，但关键词照常轮转
    const saved = JSON.parse(await fs.readFile(path.join(root, "automation.json"), "utf8"));
    expect(saved.slots).toEqual({}); expect(saved.lastAt).toEqual({}); expect(saved.cursors.douyin).toBe(1);
    await automation.recordReportOutcome(runId, "已等到，新作品入选报告（入选 1 篇）");
    await automation.recordReportOutcome(runId, "已等到，新作品入选报告（入选 1 篇）");
    expect((await automation.status()).runs[0].note).toBe("已等到，新作品入选报告（入选 1 篇）");
  });

  it("等待超时：照常出 ready，快照用已有资料并附白话说明；任务继续由调度收尾", async () => {
    const request = vi.fn(async (_i: unknown, method: "POST" | "GET") => method === "POST" ? { errcode: 0 } : { errcode: 1 }); // 结果一直没好
    const { service, automation } = await enabledAutomation(request);
    const t0 = Date.now();
    expect((await advanceGuaikeiReportCollection({ reportId: "r-timeout", platforms: ["xiaohongshu"] }, deps(automation, service, 180_000, t0))).phase).toBe("waiting");
    const runId = guaikeiReportRunId("r-timeout", "xiaohongshu");
    await vi.waitFor(async () => expect((await automation.reportRun(runId))?.status).toBe("submitted"));
    const late = await advanceGuaikeiReportCollection({ reportId: "r-timeout", platforms: ["xiaohongshu"] }, deps(automation, service, 180_000, t0 + 180_001));
    expect(late).toMatchObject({ phase: "ready", progress: { platforms: [{ status: "timeout", runId }] } });
    const old = { id: "old", owner: 7, status: "completed", input: { platform: "xiaohongshu", operation: "search", query: "旧", limit: 20 }, updatedAt: new Date().toISOString(),
      items: [{ id: "o1", platform: "xiaohongshu", title: "已有资料", description: "", author: "旧作者", authorId: "o", url: null, publishedAt: new Date(Date.now() - 86400_000).toISOString(), likes: 1, comments: null, shares: null, views: null }] } as any;
    const snapshot = await prepareGuaikeiTrendSnapshot({ owner: 7, role: "admin", platforms: ["xiaohongshu"], windowDays: 7, collection: late.phase === "ready" ? late.progress : undefined },
      async () => { throw Error("x"); }, async () => [old]);
    expect(snapshot?.items.map(i => i.id)).toEqual(["o1"]);
    expect(snapshot?.collection?.note).toContain("小红书：生成前发起的最新外部内容补充在约 3 分钟内未完成，本报告使用此前已收集的外部内容生成");
    // 快照随任务回到浏览器：只留白话分类，原文（等待秒数、轮次状态）只写回轮次。
    expect(snapshot?.collection?.platforms[0].reason).toBe("等待时限内未完成");
  });

  it.each([
    ["预算", "GUAIKEI_DAILY_BUDGET_CENTS", "1", "外部采集额度已用完", "达到采集预算"],
    ["未配置 Token", "", "", "外部采集尚未配置", "Fly尚未配置GUAIKEI_API_TOKEN"],
  ])("提交被拒（%s）：轮次失败并记原因，不 POST，报告照常 ready 并附说明", async (_name, envKey, envValue, category, reason) => {
    if (envKey) vi.stubEnv(envKey, envValue);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const request = fakeProvider();
    const service = new GuaikeiService({ root, request, ready: () => !reason.includes("TOKEN") });
    const automation = new GuaikeiAutomation({ root, service, balance: async () => ({ lowBalance: false }) });
    const settings = defaultGuaikeiSettings(); settings.enabled = true; await automation.save(7, settings);
    await advanceGuaikeiReportCollection({ reportId: "r-refused", platforms: ["douyin"] }, deps(automation, service));
    const runId = guaikeiReportRunId("r-refused", "douyin");
    await vi.waitFor(async () => expect((await automation.reportRun(runId))?.status).toBe("failed"));
    const ready = await advanceGuaikeiReportCollection({ reportId: "r-refused", platforms: ["douyin"] }, deps(automation, service));
    expect(ready).toMatchObject({ phase: "ready", progress: { platforms: [{ status: "refused", reason: expect.stringContaining(reason) }] } });
    expect(request).not.toHaveBeenCalled();
    const progress = ready.phase === "ready" ? ready.progress! : undefined!;
    expect(guaikeiReportCollectionNote(progress.platforms.map(p => ({ ...p, status: "refused" as const, freshUsable: 0, freshIncluded: 0 })), 180_000)).toContain(category);
    expect((await automation.status()).runs[0]).toMatchObject({ status: "failed", trigger: GUAIKEI_REPORT_RUN_REASON, reason: expect.stringContaining(reason) });
  });

  it("台账写满：轮次失败记容量原因，报告附「外部采集记录已满」", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const service = { pending: vi.fn(async () => []), poll: vi.fn(), quote: vi.fn(async () => ({ reservedCents: 10 })),
      submit: vi.fn(async () => { throw Error("采集台账已达容量上限（10000/10000 笔，均为进行中或 20 天内的任务），暂停新增采集"); }) };
    const automation = new GuaikeiAutomation({ root, service: service as any, balance: async () => ({ lowBalance: false }) });
    const settings = defaultGuaikeiSettings(); settings.enabled = true; await automation.save(7, settings);
    const loadJobs = async () => [];
    await advanceGuaikeiReportCollection({ reportId: "r-full", platforms: ["weixin_channels"] }, { automation, loadJobs, waitMs: 180_000 });
    const runId = guaikeiReportRunId("r-full", "wechat");
    await vi.waitFor(async () => expect((await automation.reportRun(runId))?.status).toBe("failed"));
    const ready = await advanceGuaikeiReportCollection({ reportId: "r-full", platforms: ["weixin_channels"] }, { automation, loadJobs, waitMs: 180_000 });
    const rows = ready.phase === "ready" ? ready.progress!.platforms : [];
    expect(rows).toMatchObject([{ reportPlatform: "weixin_channels", status: "refused", reason: expect.stringContaining("容量上限") }]);
    expect(guaikeiReportCollectionNote(rows.map(r => ({ ...r, status: "refused" as const, freshUsable: 0, freshIncluded: 0 })), 180_000)).toBe("视频号：本次未能补充最新外部内容（外部采集记录已满），本报告使用此前已收集的外部内容生成。");
  });

  it("供应商余额低于低余额线：不提交，轮次记失败原因", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { service, automation, request } = await enabledAutomation(fakeProvider(), async () => ({ lowBalance: true }));
    await advanceGuaikeiReportCollection({ reportId: "r-low", platforms: ["douyin"] }, deps(automation, service));
    const runId = guaikeiReportRunId("r-low", "douyin");
    await vi.waitFor(async () => expect((await automation.reportRun(runId))?.status).toBe("failed"));
    expect((await automation.reportRun(runId))?.failureReason).toContain("余额低于低余额线");
    expect(request).not.toHaveBeenCalled();
    const ready = await advanceGuaikeiReportCollection({ reportId: "r-low", platforms: ["douyin"] }, deps(automation, service));
    expect(ready).toMatchObject({ phase: "ready", progress: { platforms: [{ status: "refused" }] } });
  });

  it("采集关闭 / 平台未开启 / 仅手动 / 未配置：不花钱，直接 ready 并给原因；每份报告留一条「未发起」记录，重复请求不新增", async () => {
    const service = new GuaikeiService({ root, request: fakeProvider(), ready: () => true });
    const automation = new GuaikeiAutomation({ root, service });
    let r = await advanceGuaikeiReportCollection({ reportId: "r-none", platforms: ["douyin"] }, deps(automation, service));
    expect(r).toMatchObject({ phase: "ready", progress: { platforms: [{ status: "unconfigured", runId: guaikeiReportRunId("r-none", "douyin") }] } });
    const settings = defaultGuaikeiSettings(); await automation.save(7, settings); // 总开关默认关闭
    // 同一报告重试：找回原记录（仍是未配置），不因配置变化另起一轮
    r = await advanceGuaikeiReportCollection({ reportId: "r-none", platforms: ["douyin"] }, deps(automation, service));
    expect(r).toMatchObject({ phase: "ready", progress: { platforms: [{ status: "unconfigured" }] } });
    r = await advanceGuaikeiReportCollection({ reportId: "r-off", platforms: ["douyin"] }, deps(automation, service));
    expect(r).toMatchObject({ phase: "ready", progress: { platforms: [{ status: "disabled", reason: "自动付费采集总开关未开启，本次未发起" }] } });
    settings.enabled = true; settings.platforms.douyin.enabled = false; await automation.save(7, settings);
    r = await advanceGuaikeiReportCollection({ reportId: "r-pf", platforms: ["douyin"] }, deps(automation, service));
    expect(r).toMatchObject({ phase: "ready", progress: { platforms: [{ status: "disabled", reason: "该平台外部采集未开启，本次未发起" }] } });
    settings.platforms.douyin.enabled = true; settings.platforms.douyin.mode = "manual"; await automation.save(7, settings);
    r = await advanceGuaikeiReportCollection({ reportId: "r-manual", platforms: ["douyin"] }, deps(automation, service));
    expect(r).toMatchObject({ phase: "ready", progress: { platforms: [{ status: "disabled", reason: "该平台设为仅手动采集，本次未发起" }] } });
    const runs = (await automation.settings()).runs;
    expect(runs.map(run => run.status)).toEqual(["skipped", "skipped", "skipped", "skipped"]);
    expect(runs.every(run => run.jobIds.length === 0 && run.requests.length === 0)).toBe(true);
    // 「未发起」不进异常栏
    const status = await automation.status();
    expect(status.runs.map(run => run.status)).toEqual(["skipped", "skipped", "skipped", "skipped"]);
    // B 站没有外部采集：与今天一样，没有进展也没有说明
    expect(await advanceGuaikeiReportCollection({ reportId: "r-b", platforms: ["bilibili"] }, deps(automation, service))).toEqual({ phase: "ready", progress: undefined });
  });

  it("调度台账读坏：记 error 照常 ready，不抛错", async () => {
    await fs.writeFile(path.join(root, "automation.json"), "{坏");
    const service = new GuaikeiService({ root, request: fakeProvider(), ready: () => true });
    const r = await advanceGuaikeiReportCollection({ reportId: "r-bad", platforms: ["douyin"] }, deps(new GuaikeiAutomation({ root, service }), service));
    expect(r).toMatchObject({ phase: "ready", progress: { platforms: [{ status: "error" }] } });
  });

  it("同一报告并发三次领取：只有一轮、只 POST 一次（调度 tick 也碰不到重复提交）", async () => {
    const { service, automation, request } = await enabledAutomation();
    const settings = (await automation.settings()).settings;
    for (const cfg of Object.values(settings.platforms)) cfg.enabled = false;
    Object.assign(settings.platforms.douyin, { enabled: true, mode: "windows", hours: [3] });
    await automation.save(7, settings);
    await Promise.all([1, 2, 3].map(() => advanceGuaikeiReportCollection({ reportId: "r-race", platforms: ["douyin"] }, deps(automation, service))));
    const runId = guaikeiReportRunId("r-race", "douyin");
    await vi.waitFor(async () => expect((await automation.reportRun(runId))?.status).toBe("submitted"));
    await automation.tick(Date.UTC(2026, 11, 2, 6, 30)); // 调度也碰不到重复提交（北京 14:30，不在抖音窗口内）
    expect((await automation.settings()).runs.filter(r => r.id === runId)).toHaveLength(1);
    expect(request.mock.calls.filter(c => c[1] === "POST")).toHaveLength(1);
  });

  it("视频号：补充没等到且已有资料不足两篇 → 仍按原规则不出报告、不扣费，并说明原因", async () => {
    const progress = { waitMs: 180_000, platforms: [{ reportPlatform: "weixin_channels", runId: "x", status: "timeout" as const, reason: "等待超时", jobIds: [] }] };
    await expect(prepareGuaikeiTrendSnapshot({ owner: 7, role: "admin", platforms: ["weixin_channels"], windowDays: 7, collection: progress }, async () => { throw Error("x"); }, async () => []))
      .rejects.toThrow(/未扣费（视频号：生成前发起的最新外部内容补充在约 3 分钟内未完成/);
  });

  it("等到了但新作品都不在时间范围内 → empty，附说明", async () => {
    const progress = { waitMs: 180_000, platforms: [{ reportPlatform: "douyin", runId: "x", status: "settled" as const, reason: null, jobIds: ["j-new"] }] };
    const job = { id: "j-new", owner: 7, status: "completed", input: { platform: "douyin", operation: "search", query: "q", limit: 20 }, updatedAt: new Date().toISOString(),
      items: [{ id: "n1", platform: "douyin", title: "旧作品", description: "", author: "作者", authorId: "a", url: null, publishedAt: "2020-01-01T00:00:00Z", likes: 1, comments: null, shares: null, views: null }] } as any;
    const snap = await prepareGuaikeiTrendSnapshot({ owner: 7, role: "admin", platforms: ["douyin"], windowDays: 7, collection: progress }, async () => job, async () => [job]);
    expect(snap?.items).toEqual([]);
    expect(snap?.collection?.platforms[0]).toMatchObject({ status: "empty", freshUsable: 0 });
    expect(snap?.collection?.note).toBe("抖音：生成前发起的最新外部内容补充没有拿到时间范围内可用的作品，本报告使用此前已收集的外部内容生成。");
  });
});
