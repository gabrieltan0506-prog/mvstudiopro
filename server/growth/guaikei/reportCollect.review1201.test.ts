/**
 * 2026-12-01 独立审查修复（应修-2 / 应修-4 / 可选-1 / 可选-2 / 可选-3 / 可选-4 / 可选-6）。
 * 真 GuaikeiService + 真 GuaikeiAutomation + 假供应商 request（只数 POST），临时目录作台账；不访问任何真实供应商。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { defaultGuaikeiSettings, guaikeiReportCollectionNote, type GuaikeiRequest, type GuaikeiSettings } from "../../../shared/guaikei";
import { GuaikeiService } from "./service";
import { GuaikeiAutomation, guaikeiReportRunId } from "./automation";
import { advanceGuaikeiReportCollection, guaikeiReportCollectWaitMs } from "./reportCollection";
import { withGrowthStoreMutationLock } from "../growthStoreMutationLock";
import { prepareGuaikeiTrendSnapshot, guaikeiReportOutcomeRows, recordGuaikeiReportOutcomes } from "../../services/guaikeiTrendEvidence";

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const OWNER = 7;
let root: string;
let posts: GuaikeiRequest[];
let getMode: "pending" | "items";
let ready: boolean;
let service: GuaikeiService;
let automation: GuaikeiAutomation;

function makeService() {
  return new GuaikeiService({ root, ready: () => ready, request: async (input, method) => {
    if (method === "POST") { posts.push(input); return { errcode: 0 }; }
    if (getMode === "pending") return { errcode: 1 };
    const t = Math.floor(Date.now() / 1000) - 3600;
    return { errcode: 0, data: [{ aweme_id: `new-${posts.length}`, desc: "新作品", author_uid: "u", author_nickname: "作者D", digg_count: 9, create_time: t }] };
  } });
}
const makeAutomation = () => new GuaikeiAutomation({ root, service, balance: async () => ({ lowBalance: false }) });
async function configure(edit: (s: GuaikeiSettings) => void = () => {}) {
  const s = defaultGuaikeiSettings(); s.enabled = true;
  for (const p of ["xiaohongshu", "kuaishou", "tiktok", "wechat"] as const) s.platforms[p].enabled = false;
  edit(s);
  await automation.save(OWNER, s);
  return s;
}
const deps = (now: number, waitMs = 180_000, auto = automation) => ({ automation: auto, loadJobs: (o: number, ids: string[]) => service.getMany(o, ids), waitMs, now });
const record = (runId: string, outcome: string) => automation.recordReportOutcome(runId, outcome);
const rawState = async () => JSON.parse(await fs.readFile(path.join(root, "automation.json"), "utf8"));
async function notClaimed(runId: string) {
  for (let i = 0; i < 400; i++) { const run = (await rawState()).runs.find((r: { id: string }) => r.id === runId); if (run && run.status !== "claimed") return run; await sleep(5); }
  throw new Error(`${runId} 没有离开 claimed`);
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), "guaikei-review1201-"));
  vi.stubEnv("GROWTH_STORE_DIR", root);
  vi.stubEnv("GUAIKEI_DAILY_BUDGET_CENTS", "0"); vi.stubEnv("GUAIKEI_MONTHLY_BUDGET_CENTS", "0");
  vi.stubEnv("GUAIKEI_REPORT_COLLECT_WAIT_MS", "180000");
  vi.spyOn(console, "warn").mockImplementation(() => {}); vi.spyOn(console, "log").mockImplementation(() => {});
  posts = []; getMode = "pending"; ready = true;
  service = makeService(); automation = makeAutomation();
});
afterEach(async () => {
  await sleep(30);
  vi.unstubAllEnvs(); vi.restoreAllMocks();
  await fs.rm(root, { recursive: true, force: true });
});

describe("应修-2：同平台在等待时长内的第二份报告共用进行中的那一轮", () => {
  it("两份报告 → 只付一轮（一次 POST、关键词只轮转一次）；两份都看同一批任务、都能出报告；调试面板看得到第二份共用", async () => {
    await configure();
    const t0 = Date.now();
    expect((await advanceGuaikeiReportCollection({ reportId: "A", platforms: ["douyin"] }, deps(t0))).phase).toBe("waiting");
    const runA = guaikeiReportRunId("A", "douyin"), runB = guaikeiReportRunId("B", "douyin");
    await notClaimed(runA);
    getMode = "items"; // 第二份报告的推进顺手直接查询那一轮的原任务，结果在这次查询里回来
    expect((await advanceGuaikeiReportCollection({ reportId: "B", platforms: ["douyin"] }, deps(t0 + 60_000))).phase).toBe("waiting");
    await sleep(30);
    expect(posts).toHaveLength(1);
    const state = await rawState();
    expect(state.cursors.douyin).toBe(1);
    const b = state.runs.find((r: { id: string }) => r.id === runB);
    expect(b).toMatchObject({ sharedRunId: runA, requests: [], jobIds: [], status: "submitted", reportId: "B" });
    // 供应商结果回来：两份报告都 ready，看到的是同一批任务
    // 供应商结果回来
    await vi.waitFor(async () => expect((await service.getMany(OWNER, (await automation.reportRun(runA))!.jobIds))[0]?.status).toBe("completed"));
    const readyA = await advanceGuaikeiReportCollection({ reportId: "A", platforms: ["douyin"] }, deps(t0 + 61_000));
    const readyB = await advanceGuaikeiReportCollection({ reportId: "B", platforms: ["douyin"] }, deps(t0 + 61_000));
    expect(readyA).toMatchObject({ phase: "ready", progress: { platforms: [{ runId: runA, status: "settled" }] } });
    expect(readyB).toMatchObject({ phase: "ready", progress: { platforms: [{ runId: runB, status: "settled" }] } });
    const jobsA = readyA.phase === "ready" ? readyA.progress!.platforms[0].jobIds : [];
    const jobsB = readyB.phase === "ready" ? readyB.progress!.platforms[0].jobIds : [];
    expect(jobsB).toEqual(jobsA); expect(jobsA).toHaveLength(1);
    // 两份报告都用得上新作品（公共池只算一次）
    for (const progress of [readyA, readyB].map(r => r.phase === "ready" ? r.progress : undefined)) {
      const snap = await prepareGuaikeiTrendSnapshot({ owner: OWNER, role: "admin", platforms: ["douyin"], windowDays: 7, collection: progress },
        async () => { throw Error("不读私有任务"); }, () => automation.publicJobs((o, ids) => service.getMany(o, ids)));
      expect(snap?.collection?.platforms[0]).toMatchObject({ status: "fresh", freshIncluded: 1 });
    }
    expect((await automation.publicJobs((o, ids) => service.getMany(o, ids))).map(j => j.id)).toEqual(jobsA);
    // 供应商请求 id 仍是「轮次 id:序号」派生，共用记录不派生新的请求 id
    const job = (await service.getMany(OWNER, jobsA))[0];
    expect(job.requestId).toBe(createHash("sha256").update(`${runA}:0`).digest("hex"));
    // 调试面板：第二份报告一行，状态 / 任务数跟随被共用的那一轮，写明共用、未另付费；结局各写各的
    await recordGuaikeiReportOutcomes([{ runId: runB, status: "fresh", reason: null, freshIncluded: 1 }], undefined, record);
    const st = await automation.status();
    const rowB = st.runs.find(r => r.id === runB)!;
    expect(rowB).toMatchObject({ status: "submitted", jobs: 1, note: expect.stringContaining("已等到") });
    expect(rowB.trigger).toContain(`共用同平台进行中的一轮 ${runA}，未另付费`);
  });
  it("第二份报告的截止时间不晚于被共用那一轮：那一轮到点，第二份也到点（即使它自己才等了 100 秒）", async () => {
    await configure();
    const t0 = Date.now();
    await advanceGuaikeiReportCollection({ reportId: "A", platforms: ["douyin"] }, deps(t0));
    await notClaimed(guaikeiReportRunId("A", "douyin"));
    const b1 = await advanceGuaikeiReportCollection({ reportId: "B", platforms: ["douyin"] }, deps(t0 + 80_000));
    expect(b1).toMatchObject({ phase: "waiting" });
    expect(b1.phase === "waiting" && b1.remainingMs).toBe(100_000);
    const b2 = await advanceGuaikeiReportCollection({ reportId: "B", platforms: ["douyin"] }, deps(t0 + 180_001));
    expect(b2).toMatchObject({ phase: "ready", progress: { platforms: [{ runId: guaikeiReportRunId("B", "douyin"), status: "timeout" }] } });
    expect(posts).toHaveLength(1);
  });
  it("超过等待时长后再生成：另起一轮、另付一次（关键词轮转）", async () => {
    await configure();
    const t0 = Date.now();
    await advanceGuaikeiReportCollection({ reportId: "A", platforms: ["douyin"] }, deps(t0));
    await notClaimed(guaikeiReportRunId("A", "douyin"));
    await advanceGuaikeiReportCollection({ reportId: "C", platforms: ["douyin"] }, deps(t0 + 180_000));
    const c = await notClaimed(guaikeiReportRunId("C", "douyin"));
    expect(c.sharedRunId).toBeUndefined();
    expect(posts).toHaveLength(2); expect(posts[0].query).not.toBe(posts[1].query);
  });
  it("并发：三份不同报告同时领取同一平台 → 只有一轮付费，另外两份共用", async () => {
    await configure();
    const t0 = Date.now();
    await Promise.all(["X", "Y", "Z"].map(id => advanceGuaikeiReportCollection({ reportId: id, platforms: ["douyin"] }, deps(t0))));
    await sleep(60);
    expect(posts).toHaveLength(1);
    const runs = (await rawState()).runs;
    expect(runs.filter((r: { sharedRunId?: string }) => r.sharedRunId)).toHaveLength(2);
    expect((await rawState()).cursors.douyin).toBe(1);
  });
  it("不同平台不共用；被拒 / 未发起的轮次不被共用；定时轮次不被报告共用", async () => {
    await configure(s => { s.platforms.xiaohongshu.enabled = true; s.platforms.douyin.hours = [9]; });
    const t0 = Date.UTC(2026, 11, 2, 0, 30); // 北京 08:30，抖音 9 点窗口内
    await automation.tick(t0); // 定时轮次
    await advanceGuaikeiReportCollection({ reportId: "A", platforms: ["douyin", "xiaohongshu"] }, deps(t0 + 1_000));
    await notClaimed(guaikeiReportRunId("A", "douyin")); await notClaimed(guaikeiReportRunId("A", "xiaohongshu"));
    const runs = (await rawState()).runs;
    expect(runs.filter((r: { sharedRunId?: string }) => r.sharedRunId)).toHaveLength(0);
    // 定时轮次（两平台）+ 报告两平台各一轮，各自付费、互不共用
    expect(runs.filter((r: { reportId?: string }) => r.reportId)).toHaveLength(2);
    expect(posts).toHaveLength(runs.length);
  });
  it("领取时传入的共用窗口为 0：不共用（等待时长设为 0 时每份报告各自发起）", async () => {
    await configure();
    const t0 = Date.now();
    await automation.claimReportRun("A", "douyin", t0, 0);
    const second = await automation.claimReportRun("B", "douyin", t0, 0);
    expect(second.round.id).toBe(guaikeiReportRunId("B", "douyin"));
  });
});

describe("应修-4：领取后关掉开关，提交前复查，不再付费", () => {
  it("轮询路径：领取后关总开关 → startReportRun 不提交，记「未发起」，说明写未开启", async () => {
    const s = await configure();
    const runId = guaikeiReportRunId("K1", "douyin");
    await automation.claimReportRun("K1", "douyin");
    s.enabled = false; await automation.save(OWNER, s);
    const r = await advanceGuaikeiReportCollection({ reportId: "K1", platforms: ["douyin"] }, deps(Date.now()));
    const run = await notClaimed(runId);
    expect(posts).toHaveLength(0);
    expect(run).toMatchObject({ status: "skipped", refusal: "disabled", failureReason: expect.stringContaining("领取后条件已变") });
    const again = r.phase === "ready" ? r : await advanceGuaikeiReportCollection({ reportId: "K1", platforms: ["douyin"] }, deps(Date.now()));
    expect(again).toMatchObject({ phase: "ready", progress: { platforms: [{ status: "disabled" }] } });
    expect(guaikeiReportCollectionNote([{ reportPlatform: "douyin", runId, status: "disabled", reason: null, jobIds: [], freshUsable: 0, freshIncluded: 0 }], 180_000)).toContain("未开启");
  });
  it.each([
    ["平台开关关闭", (s: GuaikeiSettings) => { s.platforms.douyin.enabled = false; }],
    ["改成仅手动", (s: GuaikeiSettings) => { s.platforms.douyin.mode = "manual"; }],
  ] as const)("60 秒调度路径：领取后%s → tick 不提交该报告轮次", async (_name, edit) => {
    const s = await configure(x => { x.platforms.douyin.hours = [3]; });
    await automation.claimReportRun("K2", "douyin");
    edit(s); await automation.save(OWNER, s);
    await automation.tick(Date.UTC(2026, 11, 2, 6, 30));
    const run = await notClaimed(guaikeiReportRunId("K2", "douyin"));
    expect(posts).toHaveLength(0);
    expect(run).toMatchObject({ status: "skipped", refusal: "disabled" });
  });
  it("60 秒调度路径：领取后关总开关 → tick 不执行任何报告轮次（停在 claimed，之后轮询也不提交）", async () => {
    const s = await configure(x => { x.platforms.douyin.hours = [3]; });
    await automation.claimReportRun("K3", "douyin");
    s.enabled = false; await automation.save(OWNER, s);
    await automation.tick(Date.UTC(2026, 11, 2, 6, 30));
    await automation.startReportRun(guaikeiReportRunId("K3", "douyin"));
    expect(posts).toHaveLength(0);
    expect((await automation.reportRun(guaikeiReportRunId("K3", "douyin")))?.status).toBe("skipped");
  });
  it("已提交一部分时关掉总开关：其余请求不再提交，记失败并写明已提交几笔", async () => {
    const s = await configure(x => { x.platforms.douyin.rounds = 3; });
    const realSubmit = service.submit.bind(service);
    service.submit = (async (...args: Parameters<GuaikeiService["submit"]>) => {
      const job = await realSubmit(...args);
      s.enabled = false; await automation.save(OWNER, s);
      return job;
    }) as GuaikeiService["submit"];
    await automation.claimReportRun("K4", "douyin");
    await automation.startReportRun(guaikeiReportRunId("K4", "douyin"));
    expect(posts).toHaveLength(1);
    expect(await automation.reportRun(guaikeiReportRunId("K4", "douyin"))).toMatchObject({ status: "failed", failureReason: expect.stringContaining("已提交 1 笔，其余未提交") });
  });
  it("定时轮次不受影响：开关都开着时 tick 照常提交", async () => {
    await configure(x => { x.platforms.douyin.hours = [9]; });
    await automation.tick(Date.UTC(2026, 11, 2, 0, 30));
    expect(posts).toHaveLength(1);
  });
});

describe("可选-1 / 可选-2：等待时长边界", () => {
  it("领取时刻在未来（时钟回拨）：按现在算，剩余等待不超过等待时长", async () => {
    await configure();
    const t0 = Date.now();
    await automation.claimReportRun("F1", "douyin", t0 + 3600_000);
    const r = await advanceGuaikeiReportCollection({ reportId: "F1", platforms: ["douyin"] }, deps(t0, 180_000));
    expect(r.phase).toBe("waiting");
    expect(r.phase === "waiting" && r.remainingMs).toBeLessThanOrEqual(180_000);
    const r15 = await advanceGuaikeiReportCollection({ reportId: "F1", platforms: ["douyin"] }, deps(t0, 15 * 60_000));
    expect(r15.phase === "waiting" && r15.remainingMs).toBeLessThanOrEqual(15 * 60_000);
  });
  it("环境变量：0 不等；Infinity / 1e400 封顶 15 分钟；-Infinity、非数字取默认", () => {
    expect(guaikeiReportCollectWaitMs({ GUAIKEI_REPORT_COLLECT_WAIT_MS: "0" })).toBe(0);
    expect(guaikeiReportCollectWaitMs({ GUAIKEI_REPORT_COLLECT_WAIT_MS: "Infinity" })).toBe(900_000);
    expect(guaikeiReportCollectWaitMs({ GUAIKEI_REPORT_COLLECT_WAIT_MS: "1e400" })).toBe(900_000);
    expect(guaikeiReportCollectWaitMs({ GUAIKEI_REPORT_COLLECT_WAIT_MS: "-Infinity" })).toBe(180_000);
    expect(guaikeiReportCollectWaitMs({ GUAIKEI_REPORT_COLLECT_WAIT_MS: "abc" })).toBe(180_000);
  });
  it("等待 0：说明不写「约 1 分钟」", async () => {
    await configure();
    const r = await advanceGuaikeiReportCollection({ reportId: "Z0", platforms: ["douyin"] }, deps(Date.now(), 0));
    expect(r).toMatchObject({ phase: "ready", progress: { waitMs: 0, platforms: [{ status: "timeout" }] } });
    const snap = await prepareGuaikeiTrendSnapshot({ owner: OWNER, role: "admin", platforms: ["douyin"], windowDays: 7, collection: r.phase === "ready" ? r.progress : undefined },
      async () => { throw Error("x"); }, async () => []);
    expect(snap?.collection?.note).toContain("按当前设置不等待");
    expect(snap?.collection?.note).not.toContain("约 1 分钟");
  });
});

describe("可选-3：已领取的报告轮询不进全站锁", () => {
  it("全站 growth 锁被长时间占用时，已有轮次的推进照样立即返回（不会变成 error 提前放行）", async () => {
    await configure();
    const t0 = Date.now();
    await advanceGuaikeiReportCollection({ reportId: "L1", platforms: ["douyin"] }, deps(t0));
    await notClaimed(guaikeiReportRunId("L1", "douyin"));
    let release!: () => void;
    const held = withGrowthStoreMutationLock("test-hold", () => new Promise<void>(resolve => { release = resolve; }));
    await sleep(20);
    const started = Date.now();
    const r = await advanceGuaikeiReportCollection({ reportId: "L1", platforms: ["douyin"] }, deps(t0 + 1_000));
    expect(Date.now() - started).toBeLessThan(1_000);
    expect(r.phase).toBe("waiting");
    release(); await held;
  });
});

describe("可选-4 / 可选-6：结局记录与对外快照", () => {
  it("同一报告先失败（内容不足）后重试成功：轮次结局改成成功的那次", async () => {
    await configure();
    const runId = guaikeiReportRunId("O1", "douyin");
    await automation.claimReportRun("O1", "douyin");
    await recordGuaikeiReportOutcomes([{ runId, status: "timeout", reason: "x" }], "报告未生成（未扣费）：内容不足", record);
    expect((await automation.reportRun(runId))?.reportOutcome).toMatch(/^报告未生成/);
    await recordGuaikeiReportOutcomes([{ runId, status: "fresh", reason: null, freshIncluded: 2 }], undefined, record);
    expect((await automation.status()).runs[0].note).toBe("已等到，新作品入选报告（入选 2 篇）");
  });
  it("凭证未配置导致提交失败：快照（会回到浏览器）不含变量名、托管平台名、供应商字样；原文只在轮次与调试状态", async () => {
    await configure(); ready = false;
    const runId = guaikeiReportRunId("S1", "douyin");
    await advanceGuaikeiReportCollection({ reportId: "S1", platforms: ["douyin"] }, deps(Date.now()));
    await notClaimed(runId);
    const r = await advanceGuaikeiReportCollection({ reportId: "S1", platforms: ["douyin"] }, deps(Date.now()));
    expect(r).toMatchObject({ phase: "ready", progress: { platforms: [{ status: "refused" }] } });
    const progress = r.phase === "ready" ? r.progress! : undefined!;
    const snap = await prepareGuaikeiTrendSnapshot({ owner: OWNER, role: "admin", platforms: ["douyin"], windowDays: 7, collection: progress },
      async () => { throw Error("x"); }, async () => []);
    const text = JSON.stringify(snap);
    expect(text).not.toMatch(/GUAIKEI|Fly|Token|供应商|错误码/i);
    expect(snap?.collection?.platforms[0].reason).toBe("外部采集尚未配置");
    expect(snap?.collection?.note).toContain("外部采集尚未配置");
    // 原文写回轮次（管理员调试面板读）
    const rows = guaikeiReportOutcomeRows(snap!.collection!, progress);
    await recordGuaikeiReportOutcomes(rows, undefined, record);
    const st = (await automation.status()).runs.find(x => x.id === runId)!;
    expect(`${st.reason} ${st.note}`).toMatch(/GUAIKEI_API_TOKEN/);
  });
});
