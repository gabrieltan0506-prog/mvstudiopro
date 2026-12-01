/**
 * 独立黑盒测试（测试工程师，2026-12-01）：管理员生成平台趋势报告时的外部采集。
 * 站长规则：
 *  (2) 管理员每生成一份报告，为报告的每个支持平台发起一轮外部采集，记成带自己原因的自动轮次；普通用户不发起。
 *  (3) 有界等待（GUAIKEI_REPORT_COLLECT_WAIT_MS，默认 180000）；超时 / 失败 / 被拒（预算、台账容量、低余额、未开启 / 未配置）
 *      时报告照常用已有外部资料生成，并附用户可见说明；采集问题绝不让报告失败、也不改变扣费。
 *  (4) 同一报告的重复或重试请求不得发起第二次付费采集。
 * 假供应商 = 真 GuaikeiService + 假 request（数 POST）；临时目录作台账。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { defaultGuaikeiSettings, type GuaikeiJob, type GuaikeiRequest, type GuaikeiSettings } from "../../../shared/guaikei";
import { GuaikeiService } from "./service";
import { GuaikeiAutomation, GUAIKEI_REPORT_RUN_REASON, guaikeiReportRunId, dueGuaikeiRun } from "./automation";
import { advanceGuaikeiReportCollection, guaikeiReportCollectWaitMs, guaikeiCollectionPlatform, GUAIKEI_REPORT_COLLECT_WAIT_DEFAULT_MS } from "./reportCollection";
import { prepareGuaikeiTrendSnapshot, recordGuaikeiReportOutcomes } from "../../services/guaikeiTrendEvidence";

type Platform = GuaikeiRequest["platform"];
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const OWNER = 7;

let root: string;
let posts: GuaikeiRequest[];
let gets: GuaikeiRequest[];
/** 供应商查询结果：默认一直「处理中」（errcode 1）；设为 "items" 则返回一条近期作品。 */
let getMode: "pending" | "items";
let ready: boolean;
let lowBalance: boolean;
let service: GuaikeiService;
let automation: GuaikeiAutomation;

const recentRow = (platform: Platform, id: string) => {
  const t = Math.floor(Date.now() / 1000) - 3600;
  if (platform === "xiaohongshu") return { note: [{ id, title: `新笔记${id}`, liked_count: "9", publish_time: new Date(Date.now() + 8 * 3600_000 - 3600_000).toISOString().slice(0, 19).replace("T", " "), user: { nickname: "作者X", user_id: "u" } }] };
  if (platform === "wechat") return [{ docid: id, title: `新视频${id}`, like_num: 9, pubtime: t, nickname: "作者W", author_name: "作者W" }];
  return [{ aweme_id: id, desc: `新作品${id}`, author_uid: "u", author_nickname: "作者D", digg_count: 9, create_time: t }];
};

function makeService(overrides: Partial<Pick<GuaikeiService, "submit" | "quote">> = {}) {
  const real = new GuaikeiService({ root, ready: () => ready, request: async (input, method) => {
    if (method === "POST") { posts.push(input); return { errcode: 0 }; }
    gets.push(input);
    return getMode === "pending" ? { errcode: 1 } : { errcode: 0, data: recentRow(input.platform, `${input.platform}-${gets.length}`) };
  } });
  return Object.assign(real, overrides);
}
function makeAutomation(svc: GuaikeiService = service) {
  return new GuaikeiAutomation({ root, service: svc as GuaikeiService, balance: async () => ({ lowBalance }) });
}
async function configure(edit: (s: GuaikeiSettings) => void = () => {}) {
  const s = defaultGuaikeiSettings(); s.enabled = true;
  // 快手默认「仅手动」：报告采集跳过仅手动平台（站长规则），这里改成指定时段才能覆盖五个平台。
  s.platforms.kuaishou.enabled = true; s.platforms.kuaishou.mode = "windows";
  edit(s);
  await automation.save(OWNER, s);
}
const advance = (reportId: string, platforms: string[], opts: { now?: number; waitMs?: number; auto?: GuaikeiAutomation } = {}) =>
  advanceGuaikeiReportCollection({ reportId, platforms }, {
    automation: opts.auto ?? automation, loadJobs: (owner, ids) => service.getMany(owner, ids),
    waitMs: opts.waitMs ?? 60_000, now: opts.now ?? Date.now(),
  });
/** 等后台提交跑完（轮次不再是 claimed）。 */
async function settled(reportId: string, count: number) {
  for (let i = 0; i < 400; i++) {
    const runs = JSON.parse(await fs.readFile(path.join(root, "automation.json"), "utf8")).runs.filter((r: { reportId?: string }) => r.reportId === reportId);
    if (runs.length === count && runs.every((r: { status: string }) => r.status !== "claimed")) return runs as Array<Record<string, any>>;
    await sleep(5);
  }
  throw new Error(`报告 ${reportId} 的采集轮次没有在时限内离开 claimed`);
}
/** 反复推进直到 ready（真实时间，每次间隔 10ms）。 */
async function untilReady(reportId: string, platforms: string[], waitMs = 60_000) {
  for (let i = 0; i < 400; i++) {
    const r = await advance(reportId, platforms, { waitMs });
    if (r.phase === "ready") return r;
    await sleep(10);
  }
  throw new Error("没有在时限内 ready");
}
/** 一份旧的、此前已收集的公共作品（报告时间范围内）。 */
function oldPublicJob(platform: Platform, n = 3): GuaikeiJob {
  const items = Array.from({ length: n }, (_, i) => ({ id: `old-${platform}-${i}`, platform, title: `旧作品${i}`, description: "", author: "旧作者", authorId: "o",
    url: null, publishedAt: new Date(Date.now() - 86400_000).toISOString(), likes: 100 - i, comments: null, shares: null, views: null }));
  return { id: `00000000-0000-4000-8000-00000000000${platform.length}`, owner: OWNER, requestId: "old", fingerprint: "f", status: "completed",
    input: { platform, operation: "search", query: "旧词", limit: 20 }, items, createdAt: new Date(Date.now() - 86400_000).toISOString(),
    updatedAt: new Date(Date.now() - 86400_000).toISOString(), message: "" } as unknown as GuaikeiJob;
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), "guaikei-reportflow-"));
  vi.stubEnv("GROWTH_STORE_DIR", root);
  vi.stubEnv("GUAIKEI_DAILY_BUDGET_CENTS", "0"); vi.stubEnv("GUAIKEI_MONTHLY_BUDGET_CENTS", "0");
  vi.spyOn(console, "warn").mockImplementation(() => {}); vi.spyOn(console, "log").mockImplementation(() => {});
  posts = []; gets = []; getMode = "pending"; ready = true; lowBalance = false;
  service = makeService(); automation = makeAutomation();
});
afterEach(async () => {
  await sleep(30); // 让后台提交 / 查询收尾，再删目录
  vi.unstubAllEnvs(); vi.restoreAllMocks();
  await fs.rm(root, { recursive: true, force: true });
});

describe("(2) 管理员报告为每个支持平台发起一轮采集", () => {
  it("报告平台 → 采集平台映射：视频号报告名 weixin_channels → wechat；B 站等不支持的平台不采集", () => {
    expect(guaikeiCollectionPlatform("douyin")).toBe("douyin");
    expect(guaikeiCollectionPlatform("xiaohongshu")).toBe("xiaohongshu");
    expect(guaikeiCollectionPlatform("tiktok")).toBe("tiktok");
    expect(guaikeiCollectionPlatform("kuaishou")).toBe("kuaishou");
    expect(guaikeiCollectionPlatform("weixin_channels")).toBe("wechat");
    expect(guaikeiCollectionPlatform("bilibili")).toBeNull();
    expect(guaikeiCollectionPlatform("wechat")).toBeNull();
  });
  it("五个支持平台 + B 站：恰好五轮、每轮一次 POST、原因是报告专属原因、轮次挂在本报告上", async () => {
    await configure();
    const platforms = ["douyin", "xiaohongshu", "kuaishou", "tiktok", "weixin_channels", "bilibili"];
    const first = await advance("R1", platforms);
    expect(first.phase).toBe("waiting");
    const runs = await settled("R1", 5);
    expect(runs.map(r => r.platform).sort()).toEqual(["douyin", "kuaishou", "tiktok", "wechat", "xiaohongshu"]);
    for (const run of runs) {
      expect(run).toMatchObject({ id: guaikeiReportRunId("R1", run.platform), reportId: "R1", reason: GUAIKEI_REPORT_RUN_REASON, owner: OWNER, status: "submitted" });
      expect(run.jobIds).toHaveLength(1);
    }
    expect(new Set(runs.map(r => r.reason)).size).toBe(1);
    expect(GUAIKEI_REPORT_RUN_REASON).not.toMatch(/每日时间窗口|每小时/);
    expect(posts.map(p => p.platform).sort()).toEqual(["douyin", "kuaishou", "tiktok", "wechat", "xiaohongshu"]);
    expect(posts.every(p => p.operation === "search")).toBe(true);
  });
  it("只有不支持的平台：不建轮次、不付费，直接 ready 且无说明", async () => {
    await configure();
    expect(await advance("R2", ["bilibili"])).toEqual({ phase: "ready", progress: undefined });
    expect(posts).toHaveLength(0);
    expect((await automation.settings()).runs).toHaveLength(0);
  });
  it("报告轮次出现在调试状态里，带自己的触发原因", async () => {
    await configure();
    await advance("R3", ["douyin"]); await settled("R3", 1);
    const status = await automation.status();
    expect(status.runs[0]).toMatchObject({ id: guaikeiReportRunId("R3", "douyin"), platform: "douyin", status: "submitted", trigger: GUAIKEI_REPORT_RUN_REASON });
  });
  it("报告轮次不占当天的定时窗口：之后的定时轮次照常", async () => {
    await configure();
    await advance("R4", ["douyin"]); await settled("R4", 1);
    const raw = JSON.parse(await fs.readFile(path.join(root, "automation.json"), "utf8"));
    expect(raw.lastAt.douyin).toBeUndefined();
    expect(Object.keys(raw.slots)).toEqual([]);
    expect(dueGuaikeiRun(raw, "douyin", Date.UTC(2026, 11, 2, 1, 0))).not.toBeNull(); // 北京 09:00
  });
  it("两份不同的管理员报告（不同报告 id）：等待时长内同平台共用一轮（审查应修-2）；超过等待时长再生成才另起一轮", async () => {
    await configure();
    const t0 = Date.now();
    await advanceGuaikeiReportCollection({ reportId: "R5a", platforms: ["douyin"] }, { automation, loadJobs: (o, ids) => service.getMany(o, ids), waitMs: 60_000, now: t0 });
    await settled("R5a", 1);
    // 第三份报告在默认等待时长（180 秒）之后：另起一轮、关键词照常轮转
    await automation.claimReportRun("R5b", "douyin", t0 + 181_000);
    await automation.startReportRun(guaikeiReportRunId("R5b", "douyin"), t0 + 181_000);
    await settled("R5b", 1);
    expect(posts).toHaveLength(2);
    expect(posts[0].query).not.toBe(posts[1].query); // 关键词轮转，不会被 24 小时缓存吞掉
  });
  it("报告采到的作品进入公共作品池（报告可用）", async () => {
    await configure(); getMode = "items";
    const ready = await untilReady("R6", ["douyin"]);
    expect(ready.phase).toBe("ready");
    const pool = await automation.publicJobs((owner, ids) => service.getMany(owner, ids));
    const run = (await settled("R6", 1))[0];
    expect(pool.map(j => j.id)).toEqual(run.jobIds);
    expect(pool[0].requestId).toBe(createHash("sha256").update(`${run.id}:0`).digest("hex"));
  });
  it("入队接口：只对管理员发起（静态核对 routers.ts 的守卫）", async () => {
    const src = await fs.readFile(path.join(process.cwd(), "server/routers.ts"), "utf8");
    const calls = src.split("advanceGuaikeiReportCollection(").length - 1;
    expect(calls).toBe(1);
    const at = src.indexOf("advanceGuaikeiReportCollection({");
    const guard = src.slice(src.lastIndexOf("if (", at), at);
    expect(guard).toMatch(/ctx\.user\.role === "admin"/);
  });
  it("入队接口：管理员每份报告都发起，不因其他条件跳过（选了外部作品时也发起，只是不等待）", async () => {
    const src = await fs.readFile(path.join(process.cwd(), "server/routers.ts"), "utf8");
    const at = src.indexOf("advanceGuaikeiReportCollection({");
    const guard = src.slice(src.lastIndexOf("if (", at), src.indexOf("{", src.lastIndexOf("if (", at)));
    expect(guard.replace(/\s+/g, " ").trim()).toBe('if (ctx.user.role === "admin")');
  });
});

describe("(3) 有界等待；超时 / 失败 / 被拒时报告照常出并带说明", () => {
  it("等待时长：环境变量缺省、空、非数字、负数都用 180000；合法值照用", () => {
    expect(GUAIKEI_REPORT_COLLECT_WAIT_DEFAULT_MS).toBe(180_000);
    expect(guaikeiReportCollectWaitMs({})).toBe(180_000);
    expect(guaikeiReportCollectWaitMs({ GUAIKEI_REPORT_COLLECT_WAIT_MS: "" })).toBe(180_000);
    expect(guaikeiReportCollectWaitMs({ GUAIKEI_REPORT_COLLECT_WAIT_MS: "abc" })).toBe(180_000);
    expect(guaikeiReportCollectWaitMs({ GUAIKEI_REPORT_COLLECT_WAIT_MS: "-5" })).toBe(180_000);
    expect(guaikeiReportCollectWaitMs({ GUAIKEI_REPORT_COLLECT_WAIT_MS: "5000" })).toBe(5000);
    expect(guaikeiReportCollectWaitMs({ GUAIKEI_REPORT_COLLECT_WAIT_MS: "0" })).toBe(0);
    expect(guaikeiReportCollectWaitMs({ GUAIKEI_REPORT_COLLECT_WAIT_MS: "60000.7" })).toBe(60000);
  });
  it("等待以领取时刻为准：时限内一直 waiting、剩余时间递减；到点即 ready(timeout)，不再延长", async () => {
    await configure();
    const t0 = Date.now();
    const a = await advance("T1", ["douyin", "xiaohongshu"], { now: t0, waitMs: 5000 });
    expect(a).toEqual({ phase: "waiting", remainingMs: 5000 });
    await settled("T1", 2);
    const b = await advance("T1", ["douyin", "xiaohongshu"], { now: t0 + 4999, waitMs: 5000 });
    expect(b).toEqual({ phase: "waiting", remainingMs: 1 });
    const c = await advance("T1", ["douyin", "xiaohongshu"], { now: t0 + 5000, waitMs: 5000 });
    expect(c.phase).toBe("ready");
    if (c.phase !== "ready") return;
    expect(c.progress!.platforms.map(p => [p.reportPlatform, p.status])).toEqual([["douyin", "timeout"], ["xiaohongshu", "timeout"]]);
    // 新实例（模拟进程重启）也不会把等待重新计时
    const d = await advance("T1", ["douyin", "xiaohongshu"], { now: t0 + 6000, waitMs: 5000, auto: makeAutomation() });
    expect(d.phase).toBe("ready");
  });
  it("超时：报告用已有资料生成，附用户可见说明（不含供应商名 / 内部字段）", async () => {
    await configure();
    const t0 = Date.now();
    await advance("T2", ["douyin"], { now: t0, waitMs: 1000 }); await settled("T2", 1);
    const r = await advance("T2", ["douyin"], { now: t0 + 1000, waitMs: 1000 });
    expect(r.phase).toBe("ready"); if (r.phase !== "ready") return;
    const snap = await prepareGuaikeiTrendSnapshot({ owner: OWNER, role: "admin", platforms: ["douyin"], windowDays: 7, collection: r.progress },
      async () => { throw new Error("不应读私有任务"); }, async () => [oldPublicJob("douyin")]);
    expect(snap!.items.map(i => i.id)).toEqual(["old-douyin-0", "old-douyin-1", "old-douyin-2"]);
    expect(snap!.collection!.platforms[0]).toMatchObject({ status: "timeout", freshIncluded: 0 });
    const note = snap!.collection!.note!;
    expect(note).toContain("抖音"); expect(note).toContain("此前已收集");
    expect(note).not.toMatch(/guaikei|GUAIKEI|Token|runId|report:/i);
  });
  it("等到了：新作品优先入选，状态 fresh、无说明", async () => {
    await configure(); getMode = "items";
    const r = await untilReady("T3", ["douyin"]);
    if (r.phase !== "ready") throw new Error("未 ready");
    expect(r.progress!.platforms[0].status).toBe("settled");
    const fresh = await service.getMany(OWNER, r.progress!.platforms[0].jobIds);
    const snap = await prepareGuaikeiTrendSnapshot({ owner: OWNER, role: "admin", platforms: ["douyin"], windowDays: 7, collection: r.progress },
      async () => { throw new Error("x"); }, async () => [oldPublicJob("douyin"), ...(fresh as unknown as GuaikeiJob[])]);
    expect(snap!.items[0].jobId).toBe(fresh[0].id);
    expect(snap!.collection).toMatchObject({ note: null, platforms: [{ status: "fresh", freshIncluded: 1 }] });
  });

  const refusalCases: Array<[string, () => Promise<void> | void, RegExp]> = [
    ["日预算已满", () => { vi.stubEnv("GUAIKEI_DAILY_BUDGET_CENTS", "1"); }, /额度已用完/],
    ["供应商余额低于低余额线", () => { lowBalance = true; }, /余额不足/],
    ["服务端未配置供应商 Token", () => { ready = false; }, /尚未配置/],
    ["台账已达容量上限", () => {
      service = makeService({ submit: async () => { throw new Error("采集台账已达容量上限（10000/10000 笔，均为进行中或 20 天内的任务），暂停新增采集"); } });
      automation = makeAutomation();
    }, /记录已满/],
  ];
  it.each(refusalCases)("被拒（%s）：不付费、轮次记失败原因、报告用已有资料并附说明", async (_label, arrange, notePattern) => {
    await configure();
    await arrange();
    const first = await advance("X1", ["douyin"]);
    expect(first.phase).toBe("waiting");
    const [run] = await settled("X1", 1);
    expect(run.status).toBe("failed"); expect(run.failureReason).toBeTruthy();
    const r = await advance("X1", ["douyin"]);
    expect(r.phase).toBe("ready"); if (r.phase !== "ready") return;
    expect(r.progress!.platforms[0]).toMatchObject({ status: "refused", runId: run.id });
    expect(posts).toHaveLength(0);
    const snap = await prepareGuaikeiTrendSnapshot({ owner: OWNER, role: "admin", platforms: ["douyin"], windowDays: 7, collection: r.progress },
      async () => { throw new Error("x"); }, async () => [oldPublicJob("douyin")]);
    expect(snap!.items).toHaveLength(3);
    expect(snap!.collection!.note).toMatch(notePattern);
    expect(snap!.collection!.note).toContain("此前已收集");
  });
  it.each([
    ["总开关关闭", (s: GuaikeiSettings) => { s.enabled = false; }, "disabled", /未开启/],
    ["平台关闭", (s: GuaikeiSettings) => { s.platforms.douyin.enabled = false; }, "disabled", /未开启/],
    ["平台仅手动", (s: GuaikeiSettings) => { s.platforms.douyin.mode = "manual"; }, "disabled", /未开启/],
  ] as const)("未开启（%s）：不付费、立即 ready 并附说明；留一条「未发起」轮次记录（原因可见）", async (_l, edit, status, pattern) => {
    await configure(edit);
    const r = await advance("D1", ["douyin"]);
    expect(r.phase).toBe("ready"); if (r.phase !== "ready") return;
    expect(r.progress!.platforms[0]).toMatchObject({ status, runId: guaikeiReportRunId("D1", "douyin") });
    expect(posts).toHaveLength(0);
    const runs = (await automation.settings()).runs;
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ status: "skipped", reason: GUAIKEI_REPORT_RUN_REASON, jobIds: [], requests: [] });
    expect(runs[0].failureReason).toMatch(/未发起/);
    const st = await automation.status();
    expect(st.runs[0]).toMatchObject({ status: "skipped", trigger: GUAIKEI_REPORT_RUN_REASON });
    expect(st.runs[0].reason).toMatch(/未发起/);
    // 重复请求找回同一条记录，不新增
    await advance("D1", ["douyin"]);
    expect((await automation.settings()).runs).toHaveLength(1);
    const snap = await prepareGuaikeiTrendSnapshot({ owner: OWNER, role: "admin", platforms: ["douyin"], windowDays: 7, collection: r.progress },
      async () => { throw new Error("x"); }, async () => [oldPublicJob("douyin")]);
    expect(snap!.collection!.note).toMatch(pattern);
  });
  it("从未保存过采集配置（无所属管理员）：unconfigured，不付费，报告照出", async () => {
    const r = await advance("U1", ["douyin", "xiaohongshu"]);
    expect(r.phase).toBe("ready"); if (r.phase !== "ready") return;
    expect(r.progress!.platforms.map(p => p.status)).toEqual(["unconfigured", "unconfigured"]);
    expect(posts).toHaveLength(0);
    const snap = await prepareGuaikeiTrendSnapshot({ owner: OWNER, role: "admin", platforms: ["douyin", "xiaohongshu"], windowDays: 7, collection: r.progress },
      async () => { throw new Error("x"); }, async () => []);
    expect(snap!.collection!.note).toMatch(/尚未配置/);
  });
  it("调度台账读坏：advance 不抛错、记 error，报告照出并附说明", async () => {
    await fs.writeFile(path.join(root, "automation.json"), "{坏的");
    const r = await advance("E1", ["douyin"]);
    expect(r.phase).toBe("ready"); if (r.phase !== "ready") return;
    expect(r.progress!.platforms[0]).toMatchObject({ status: "error", runId: null });
    const snap = await prepareGuaikeiTrendSnapshot({ owner: OWNER, role: "admin", platforms: ["douyin"], windowDays: 7, collection: r.progress },
      async () => { throw new Error("x"); }, async () => [oldPublicJob("douyin")]);
    expect(snap!.items).toHaveLength(3);
    expect(snap!.collection!.note).toMatch(/未能确认/);
  });
  it("读任务状态失败：该平台记 error，不影响其他平台", async () => {
    await configure();
    await advance("E2", ["douyin", "xiaohongshu"]); await settled("E2", 2);
    let call = 0;
    const r = await advanceGuaikeiReportCollection({ reportId: "E2", platforms: ["douyin", "xiaohongshu"] }, {
      automation, waitMs: 0, now: Date.now(),
      loadJobs: async (owner, ids) => { if (call++ === 0) throw new Error("读失败"); return service.getMany(owner, ids); } });
    expect(r.phase).toBe("ready"); if (r.phase !== "ready") return;
    expect(r.progress!.platforms.map(p => p.status)).toEqual(["error", "timeout"]);
  });
  it("供应商在提交时拒绝（提交回执错误码 ≥10）：报告照出、附说明（不得说成「等到了」）", async () => {
    await configure();
    service = new GuaikeiService({ root, ready: () => true, request: async (input, method) => { if (method === "POST") { posts.push(input); return { errcode: 77 }; } return { errcode: 1 }; } });
    automation = makeAutomation();
    const r = await untilReady("V1", ["douyin"]);
    if (r.phase !== "ready") return;
    const snap = await prepareGuaikeiTrendSnapshot({ owner: OWNER, role: "admin", platforms: ["douyin"], windowDays: 7, collection: r.progress },
      async () => { throw new Error("x"); }, async () => [oldPublicJob("douyin")]);
    expect(snap!.items).toHaveLength(3);
    expect(snap!.collection!.platforms[0].status).not.toBe("fresh");
    expect(snap!.collection!.note).toBeTruthy();
    // 供应商在提交时就拒绝 = 被拒，应按 refused 归类；现实现记成 empty「没有拿到时间范围内可用的作品」（见 findings F3）
    expect(snap!.collection!.platforms[0].status).toBe("refused");
  });
  it("采集说明写回轮次以最近一次为准（同号重试成功后改成成功结局）；写回失败不抛错", async () => {
    await configure();
    await advance("O1", ["douyin"]); await settled("O1", 1);
    const runId = guaikeiReportRunId("O1", "douyin");
    const record = (id: string, text: string) => automation.recordReportOutcome(id, text);
    await recordGuaikeiReportOutcomes([{ runId, status: "timeout", reason: "等待超时" }], undefined, record);
    await recordGuaikeiReportOutcomes([{ runId, status: "fresh", reason: null, freshIncluded: 3 }], undefined, record);
    expect((await automation.reportRun(runId))!.reportOutcome).toMatch(/^已等到，新作品入选报告（入选 3 篇）/);
    await expect(recordGuaikeiReportOutcomes([{ runId, status: "fresh", reason: null }], undefined, async () => { throw new Error("坏"); })).resolves.toBeUndefined();
  });
});

describe("(4) 重复 / 重试请求不发起第二次付费采集", () => {
  it("同一报告并发三次推进：每平台只 POST 一次", async () => {
    await configure();
    await Promise.all([advance("P1", ["douyin", "xiaohongshu"]), advance("P1", ["douyin", "xiaohongshu"]), advance("P1", ["douyin", "xiaohongshu"])]);
    await settled("P1", 2);
    await sleep(30);
    expect(posts.map(p => p.platform).sort()).toEqual(["douyin", "xiaohongshu"]);
  });
  it("同一报告推进完成后再次重试（含 ready 之后）：不新增轮次、不再 POST", async () => {
    await configure();
    const t0 = Date.now();
    await advance("P2", ["douyin"], { now: t0, waitMs: 100 }); await settled("P2", 1);
    await advance("P2", ["douyin"], { now: t0 + 200, waitMs: 100 });
    await advance("P2", ["douyin"], { now: t0 + 86400_000, waitMs: 100 });
    await sleep(30);
    expect(posts).toHaveLength(1);
    expect((await automation.settings()).runs).toHaveLength(1);
  });
  it("被拒后重试（条件已恢复）：同一报告不再补提交", async () => {
    await configure(); lowBalance = true;
    await advance("P3", ["douyin"]); await settled("P3", 1);
    lowBalance = false;
    await advance("P3", ["douyin"]); await advance("P3", ["douyin"]);
    await sleep(30);
    expect(posts).toHaveLength(0);
  });
  it("进程重启（轮次停在 claimed）：两个新实例同时推进，加上 60 秒调度 tick，也只 POST 一次", async () => {
    // 抖音 08–09 点窗口外（默认窗口 9/13/20/23），tick 不会另起定时轮次，只可能执行这条报告轮次。
    await configure(s => { for (const p of ["douyin", "xiaohongshu", "kuaishou", "tiktok", "wechat"] as const) s.platforms[p].enabled = p === "douyin"; s.platforms.douyin.hours = [3]; });
    // 先只领取、不提交（模拟领取后进程崩溃）
    const claim = await automation.claimReportRun("P4", "douyin");
    expect("run" in claim && claim.created).toBe(true);
    const a = makeAutomation(), b = makeAutomation();
    await Promise.all([advance("P4", ["douyin"], { auto: a }), advance("P4", ["douyin"], { auto: b }), a.tick(Date.UTC(2026, 11, 2, 6, 30)), b.tick(Date.UTC(2026, 11, 2, 6, 30))]);
    await settled("P4", 1);
    await sleep(50);
    expect(posts).toHaveLength(1);
    const [run] = await settled("P4", 1);
    expect(run.jobIds).toHaveLength(1);
  });
  it("报告轮次与定时轮次同时进行时，各自 POST，报告轮次不被当成定时轮次重复执行", async () => {
    await configure(s => { for (const p of ["xiaohongshu", "kuaishou", "tiktok", "wechat"] as const) s.platforms[p].enabled = false; });
    const beijing0830 = Date.UTC(2026, 11, 2, 0, 30);
    await Promise.all([advance("P5", ["douyin"]), automation.tick(beijing0830)]);
    await settled("P5", 1);
    await sleep(50);
    const runs = JSON.parse(await fs.readFile(path.join(root, "automation.json"), "utf8")).runs as Array<{ id: string; jobIds: string[] }>;
    const jobIds = runs.flatMap(r => r.jobIds);
    expect(new Set(jobIds).size).toBe(jobIds.length);
    // 每个轮次恰好一次 POST（定时轮次若因报告轮次 pending 被推迟也可以，但不得重复提交）
    expect(posts.length).toBe(runs.filter(r => r.jobIds.length).length);
  });
  it("报告轮次停在 claimed 时，定时窗口照常领取并提交（不被顶掉）；两轮各 POST 一次", async () => {
    await configure(s => { for (const p of ["xiaohongshu", "kuaishou", "tiktok", "wechat"] as const) s.platforms[p].enabled = false; });
    // 只领取报告轮次、不提交（模拟崩溃或后台提交尚未开始）
    await automation.claimReportRun("Y1", "douyin");
    const beijing0830 = Date.UTC(2026, 11, 2, 0, 30);
    await automation.tick(beijing0830);
    const raw = JSON.parse(await fs.readFile(path.join(root, "automation.json"), "utf8"));
    const scheduled = raw.runs.find((r: { id: string }) => r.id === "douyin:2026-12-02:9");
    expect(scheduled).toMatchObject({ status: "submitted", reason: "每日时间窗口补采" });
    expect(raw.slots["douyin:2026-12-02:9"]).toBeTruthy();
    // 同一 tick 顺带把停在 claimed 的报告轮次提交（恢复），且只一次
    const report = raw.runs.find((r: { id: string }) => r.id === guaikeiReportRunId("Y1", "douyin"));
    expect(report.status).toBe("submitted");
    expect(posts).toHaveLength(2);
    expect(posts[0].query).not.toBe(posts[1].query);
  });
  it("复用进行中的同输入任务：报告轮次拿到的是定时轮次那笔任务，结案后在公共作品池里可见（只算一次），报告也用得上", async () => {
    // 只有一个关键词：报告轮次与定时轮次必然同输入
    await configure(s => { for (const p of ["xiaohongshu", "kuaishou", "tiktok", "wechat"] as const) s.platforms[p].enabled = false; s.platforms.douyin.keywords = ["唯一词"]; });
    const beijing0830 = Date.UTC(2026, 11, 2, 0, 30);
    await automation.tick(beijing0830); // 定时轮次提交，任务进行中
    expect(posts).toHaveLength(1);
    const first = await advance("Y2", ["douyin"]);
    expect(first.phase).toBe("waiting");
    const [run] = await settled("Y2", 1);
    expect(posts).toHaveLength(1); // 没有第二次付费 POST
    const raw = JSON.parse(await fs.readFile(path.join(root, "automation.json"), "utf8"));
    const scheduled = raw.runs.find((r: { id: string }) => r.id === "douyin:2026-12-02:9");
    expect(run.jobIds).toEqual(scheduled.jobIds);
    const job = (await service.getMany(OWNER, run.jobIds))[0];
    expect(job.requestId).not.toBe(createHash("sha256").update(`${run.id}:0`).digest("hex")); // 请求 id 属于定时轮次
    getMode = "items";
    const ready = await untilReady("Y2", ["douyin"]);
    expect(ready.phase).toBe("ready"); if (ready.phase !== "ready") return;
    expect(ready.progress!.platforms[0]).toMatchObject({ status: "settled", jobIds: run.jobIds });
    const pool = await automation.publicJobs((owner, ids) => service.getMany(owner, ids));
    expect(pool.map(j => j.id)).toEqual(run.jobIds);
    const snap = await prepareGuaikeiTrendSnapshot({ owner: OWNER, role: "admin", platforms: ["douyin"], windowDays: 7, collection: ready.progress },
      async () => { throw new Error("x"); }, () => automation.publicJobs((owner, ids) => service.getMany(owner, ids)));
    expect(snap!.collection!.platforms[0]).toMatchObject({ status: "fresh", freshIncluded: 1 });
    expect(snap!.collection!.note).toBeNull();
  });
  it("手动任务被报告轮次复用时不因此公开（公共池只收自动轮次发出的任务）", async () => {
    await configure(s => { for (const p of ["xiaohongshu", "kuaishou", "tiktok", "wechat"] as const) s.platforms[p].enabled = false; s.platforms.douyin.keywords = ["唯一词"]; });
    const input = { platform: "douyin" as const, operation: "search" as const, query: "唯一词", limit: 20, searchOrder: "hot" as const };
    const quote = await service.quote(input);
    await service.submit(OWNER, input, "manual-request-1", quote.reservedCents, true);
    await advance("Y3", ["douyin"]); await settled("Y3", 1);
    expect(posts).toHaveLength(1);
    getMode = "items";
    await untilReady("Y3", ["douyin"]);
    expect(await automation.publicJobs((owner, ids) => service.getMany(owner, ids))).toEqual([]);
  });
});
