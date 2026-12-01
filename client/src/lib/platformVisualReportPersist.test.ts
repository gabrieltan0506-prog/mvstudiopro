import { describe, expect, it } from "vitest";
import {
  clearPlatformVisualReportPersist,
  readPlatformVisualReportPendingJob,
  readPlatformVisualReportPersist,
  resolvePlatformVisualReportPendingJob,
  shouldRestoreLatestVisualReport,
  shouldShowLatestVisualReportFailure,
  slimPlatformDashboardForPersist,
  writePlatformVisualReportPersist,
  writePlatformVisualReportPendingJob,
} from "./platformVisualReportPersist";
import type { VisualReportData } from "@/components/VisualReportTemplate";

function sampleReport(): VisualReportData {
  return {
    reportTitle: "测试趋势报告",
    dateRange: "7月26日 – 8月1日",
    theme: "dark",
    insightSummary: [{ role: "判断", title: "暑期", description: "生活方式升温" }],
    platformDetails: [
      {
        platform: "xiaohongshu",
        displayName: "小红书",
        trafficBoosters: [],
        cashRewards: [],
        hotTopics: ["教程"],
      },
    ],
  };
}

function memoryStorage(seed: Record<string, string> = {}) {
  const map = new Map(Object.entries(seed));
  return {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  };
}

describe("platformVisualReportPersist", () => {
  it("round-trips visual report + dashboard", () => {
    const storage = memoryStorage();
    const report = sampleReport();
    expect(
      writePlatformVisualReportPersist(
        { visualReport: report, platformDashboard: { headline: "ok", huge: "x".repeat(10) }, windowDays: "7" },
        storage,
      ),
    ).toBe(true);
    const loaded = readPlatformVisualReportPersist(storage);
    expect(loaded?.visualReport?.reportTitle).toBe("测试趋势报告");
    expect(loaded?.platformDashboard).toEqual({ headline: "ok" });
    expect(loaded?.windowDays).toBe("7");
  });

  it("merges dashboard-only write without wiping prior report", () => {
    const storage = memoryStorage();
    writePlatformVisualReportPersist({ visualReport: sampleReport() }, storage);
    writePlatformVisualReportPersist({ platformDashboard: { headline: "后到看板" } }, storage);
    const loaded = readPlatformVisualReportPersist(storage);
    expect(loaded?.visualReport?.reportTitle).toBe("测试趋势报告");
    expect((loaded?.platformDashboard as { headline?: string })?.headline).toBe("后到看板");
  });

  it("accepts dashboard-only persist", () => {
    const storage = memoryStorage();
    expect(
      writePlatformVisualReportPersist({ platformDashboard: { topSignals: ["a"] } }, storage),
    ).toBe(true);
    const loaded = readPlatformVisualReportPersist(storage);
    expect(loaded?.visualReport).toBeNull();
    expect(loaded?.platformDashboard).toEqual({ topSignals: ["a"] });
  });

  it("rejects malformed payload with neither report nor dashboard", () => {
    const storage = memoryStorage({
      "mvstudiopro.platform.visualReport.v1": JSON.stringify({ v: 1, visualReport: { foo: 1 } }),
    });
    expect(readPlatformVisualReportPersist(storage)).toBeNull();
  });

  it("slim drops heavy fields", () => {
    expect(
      slimPlatformDashboardForPersist({
        headline: "h",
        contentBlueprints: [{ x: 1 }],
        monetizationLanes: [],
      }),
    ).toEqual({ headline: "h" });
  });

  it("clear removes key", () => {
    const storage = memoryStorage();
    writePlatformVisualReportPersist({ visualReport: sampleReport() }, storage);
    clearPlatformVisualReportPersist(storage);
    expect(readPlatformVisualReportPersist(storage)).toBeNull();
  });

  it("round-trips an unfinished report job for the same user", () => {
    const storage = memoryStorage();
    writePlatformVisualReportPendingJob({
      v: 1,
      jobId: "trend_42_request",
      userId: "42",
      windowDays: "7",
      theme: "dark",
      createdAt: 1_000,
    }, storage);
    expect(readPlatformVisualReportPendingJob("42", storage, 2_000)?.jobId).toBe("trend_42_request");
    expect(readPlatformVisualReportPendingJob("43", storage, 2_000)).toBeNull();
  });

  it("drops expired or malformed pending report jobs", () => {
    const storage = memoryStorage({
      "mvstudiopro.platform.visualReportJob.v1": JSON.stringify({
        v: 1,
        jobId: "trend_42_old",
        userId: "42",
        windowDays: "7",
        theme: "dark",
        createdAt: 1,
      }),
    });
    expect(readPlatformVisualReportPendingJob("42", storage, 25 * 60 * 60_000)).toBeNull();
  });

  it("uses the server latest job instead of a stale local pending job after refresh", () => {
    const saved = {
      v: 1,
      jobId: "trend_42_old",
      userId: "42",
      windowDays: "7",
      theme: "dark",
      createdAt: 1_000,
    } as const;
    const resolved = resolvePlatformVisualReportPendingJob({
      saved,
      latestJobId: "trend_42_new",
      userId: "42",
      windowDays: "15",
      theme: "light",
      createdAt: 2_000,
    });
    expect(resolved).toEqual({
      v: 1,
      jobId: "trend_42_new",
      userId: "42",
      windowDays: "15",
      theme: "light",
      createdAt: 2_000,
    });
  });

  it("never restores an old success while a rerun is pending or has failed", () => {
    const base = {
      currentUserId: "42",
      responseUserId: "42",
      hasCurrentReport: false,
      busy: false,
    };
    expect(shouldRestoreLatestVisualReport({ ...base, hasPendingJob: true, hasCurrentError: false })).toBe(false);
    expect(shouldRestoreLatestVisualReport({ ...base, hasPendingJob: false, hasCurrentError: true })).toBe(false);
    expect(shouldRestoreLatestVisualReport({ ...base, hasPendingJob: false, hasCurrentError: false })).toBe(true);
    expect(shouldRestoreLatestVisualReport({
      ...base,
      responseUserId: "43",
      hasPendingJob: false,
      hasCurrentError: false,
    })).toBe(false);
  });
});

describe("上一条失败任务的提示什么时候显示（2026-11-29：B站报表成功后仍挂着小红书的失败提示）", () => {
  it("刚打开页面：没有报表、没有提示、没有进行中的任务 → 显示上一条失败原因", () => {
    expect(shouldShowLatestVisualReportFailure({ hasCurrentReport: false, hasCurrentError: false, busy: false })).toBe(true);
  });
  it("重跑进行中（旧报表与旧提示刚被清空）→ 不把缓存里的上一条失败写回来", () => {
    expect(shouldShowLatestVisualReportFailure({ hasCurrentReport: false, hasCurrentError: false, busy: true })).toBe(false);
  });
  it("本次已成功拿到报表 → 不显示上一条失败", () => {
    expect(shouldShowLatestVisualReportFailure({ hasCurrentReport: true, hasCurrentError: false, busy: false })).toBe(false);
  });
  it("本次已有自己的失败提示（如入队失败）→ 不被上一条失败的文案覆盖", () => {
    expect(shouldShowLatestVisualReportFailure({ hasCurrentReport: false, hasCurrentError: true, busy: false })).toBe(false);
  });
});

// 2026-12-01：管理员报告生成前补充外部内容的等待，前台用同一请求号反复调用直到入队。
import {
  enqueueVisualReportUntilQueued,
  readPlatformVisualReportCollectRequest,
  sameVisualReportCollectRequest,
  writePlatformVisualReportCollectRequest,
  type PlatformVisualReportCollectRequestV1,
} from "./platformVisualReportPersist";

function collectStorage() {
  const map = new Map<string, string>();
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k), map };
}
const collectRequest = (over: Partial<PlatformVisualReportCollectRequestV1> = {}): PlatformVisualReportCollectRequestV1 => ({
  v: 1, userId: "7", billingRequestId: "req-123456789012", windowDays: "7", theme: "dark", platforms: ["xiaohongshu"], createdAt: 1_000, ...over,
});

describe("报告前补充外部内容：本机请求号", () => {
  it("同用户、30 分钟内可读回；过期或换用户读不到", () => {
    const storage = collectStorage();
    writePlatformVisualReportCollectRequest(collectRequest(), storage);
    expect(readPlatformVisualReportCollectRequest("7", storage, 2_000)?.billingRequestId).toBe("req-123456789012");
    expect(readPlatformVisualReportCollectRequest("8", storage, 2_000)).toBeNull();
    expect(readPlatformVisualReportCollectRequest("7", storage, 1_000 + 31 * 60_000)).toBeNull();
    writePlatformVisualReportCollectRequest(null, storage);
    expect(storage.map.size).toBe(0);
  });
  it("服务端拒绝后标记 stopped：仍可读回（同参数重试沿用请求号、不再付费补充），stopped 非布尔视为损坏", () => {
    const storage = collectStorage();
    writePlatformVisualReportCollectRequest(collectRequest({ stopped: true }), storage);
    const saved = readPlatformVisualReportCollectRequest("7", storage, 2_000);
    expect(saved).toMatchObject({ billingRequestId: "req-123456789012", stopped: true });
    expect(sameVisualReportCollectRequest(saved, { windowDays: "7", theme: "dark", platforms: ["xiaohongshu"] })).toBe(true);
    storage.setItem("mvstudiopro.platform.visualReportCollect.v1", JSON.stringify({ ...collectRequest(), stopped: "yes" }));
    expect(readPlatformVisualReportCollectRequest("7", storage, 2_000)).toBeNull();
  });
  it("平台、天数相同就沿用原请求号；只换浅色 / 深色主题不算新报告（审查应修-2）", () => {
    const saved = collectRequest();
    expect(sameVisualReportCollectRequest(saved, { windowDays: "7", theme: "dark", platforms: ["xiaohongshu"] })).toBe(true);
    expect(sameVisualReportCollectRequest(saved, { windowDays: "7", theme: "light", platforms: ["xiaohongshu"] })).toBe(true);
    expect(sameVisualReportCollectRequest(saved, { windowDays: "15", theme: "dark", platforms: ["xiaohongshu"] })).toBe(false);
    expect(sameVisualReportCollectRequest(saved, { windowDays: "7", theme: "dark", platforms: ["douyin"] })).toBe(false);
    expect(sameVisualReportCollectRequest(null, { windowDays: "7", theme: "dark", platforms: ["xiaohongshu"] })).toBe(false);
  });
});

describe("enqueueVisualReportUntilQueued", () => {
  it("采集中就隔几秒用同一调用再试，直到入队", async () => {
    const results = [{ status: "collecting", jobId: "j", waitRemainingMs: 170_000 }, { status: "collecting", jobId: "j", waitRemainingMs: 160_000 }, { status: "queued", jobId: "j" }];
    const call = async () => results.shift()!;
    const seen: number[] = []; const sleeps: number[] = [];
    const out = await enqueueVisualReportUntilQueued(call, { onCollecting: r => seen.push(r.waitRemainingMs!), sleep: async ms => void sleeps.push(ms), intervalMs: 5_000 });
    expect(out.status).toBe("queued"); expect(seen).toEqual([170_000, 160_000]); expect(sleeps).toEqual([5_000, 5_000]);
  });
  it("网络失败重试，连续 3 次才放弃；服务端明确错误立即抛出", async () => {
    let n = 0;
    const flaky = async () => { n++; if (n < 3) throw new Error("Failed to fetch"); return { status: "queued" }; };
    await expect(enqueueVisualReportUntilQueued(flaky, { sleep: async () => {} })).resolves.toEqual({ status: "queued" });
    const down = async () => { throw new Error("Failed to fetch"); };
    await expect(enqueueVisualReportUntilQueued(down, { sleep: async () => {} })).rejects.toThrow("Failed to fetch");
    let calls = 0;
    const refused = async () => { calls++; throw Object.assign(new Error("内容不足；未扣费"), { data: { code: "INTERNAL_SERVER_ERROR" } }); };
    await expect(enqueueVisualReportUntilQueued(refused, { sleep: async () => {} })).rejects.toThrow("未扣费"); expect(calls).toBe(1);
  });
  it("前台兜底：超过上限仍在采集中就报错（尚未扣费）", async () => {
    let t = 0;
    await expect(enqueueVisualReportUntilQueued(async () => ({ status: "collecting" }), { sleep: async ms => { t += ms; }, now: () => t, maxWaitMs: 20_000, intervalMs: 5_000 }))
      .rejects.toThrow("尚未扣费");
  });
});

// 2026-12-01 审查修复：请求号何时写进本机、出错后怎么处理（真实函数 + 内存存储，调用链与页面相同）。
import { beginVisualReportCollectRequest, settleVisualReportCollectRequestAfterError } from "./platformVisualReportPersist";

describe("审查修复：管理员在第一次调用前保存请求号；普通用户与上线前一致", () => {
  const params = { windowDays: "7" as const, theme: "dark" as const, platforms: ["xiaohongshu"] };
  let seq = 0;
  const newId = () => `uuid-${String(++seq).padStart(12, "0")}`;
  const networkError = () => new Error("Failed to fetch");
  const codedError = () => Object.assign(new Error("趋势报告入队失败"), { data: { code: "INTERNAL_SERVER_ERROR" } });

  it("应修-1：第一次响应回来之前刷新（本机记录已在），再点或刷新恢复都用同一个请求号", async () => {
    const storage = collectStorage();
    const first = beginVisualReportCollectRequest({ userId: "7", isAdmin: true, params, newId, storage, nowMs: 1_000 });
    // 第一次调用还没回来（挂起），页面就刷新了：本机已经有记录、未停止，刷新恢复会接着用它
    const pending = enqueueVisualReportUntilQueued(() => new Promise<{ status: string }>(() => {}), { sleep: async () => {} });
    void pending;
    const afterRefresh = readPlatformVisualReportCollectRequest("7", storage, 2_000);
    expect(afterRefresh).toMatchObject({ billingRequestId: first.billingRequestId, stopped: false });
    const again = beginVisualReportCollectRequest({ userId: "7", isAdmin: true, params, newId, storage, nowMs: 3_000 });
    expect(again.billingRequestId).toBe(first.billingRequestId);
    expect(again.createdAt).toBe(1_000); // 30 分钟有效期从第一次算，不因再点延长
  });
  it("应修-1：第一次调用连续断网放弃后，记录原样保留（未停止），再点同参数仍是同一个请求号", async () => {
    const storage = collectStorage();
    const request = beginVisualReportCollectRequest({ userId: "7", isAdmin: true, params, newId, storage, nowMs: 1_000 });
    const seenIds: string[] = [];
    const call = async () => { seenIds.push(request.billingRequestId); throw networkError(); };
    const error = await enqueueVisualReportUntilQueued(call, { sleep: async () => {}, networkRetries: 2 }).catch(e => e);
    expect(seenIds).toHaveLength(3);
    expect(settleVisualReportCollectRequestAfterError({ request, isAdmin: true, sawCollecting: false, error, storage })).toBe("kept");
    expect(readPlatformVisualReportCollectRequest("7", storage, 2_000)).toMatchObject({ billingRequestId: request.billingRequestId, stopped: false });
    expect(beginVisualReportCollectRequest({ userId: "7", isAdmin: true, params, newId, storage, nowMs: 5_000 }).billingRequestId).toBe(request.billingRequestId);
  });
  it("应修-2：只换主题再点，沿用同一个请求号，记录改成新主题", () => {
    const storage = collectStorage();
    const dark = beginVisualReportCollectRequest({ userId: "7", isAdmin: true, params, newId, storage, nowMs: 1_000 });
    const light = beginVisualReportCollectRequest({ userId: "7", isAdmin: true, params: { ...params, theme: "light" }, newId, storage, nowMs: 2_000 });
    expect(light.billingRequestId).toBe(dark.billingRequestId);
    expect(readPlatformVisualReportCollectRequest("7", storage, 3_000)?.theme).toBe("light");
    // 换平台或天数才是新报告
    expect(beginVisualReportCollectRequest({ userId: "7", isAdmin: true, params: { ...params, windowDays: "15" }, newId, storage, nowMs: 4_000 }).billingRequestId).not.toBe(dark.billingRequestId);
  });
  it("应修-3：普通用户建单失败（服务端已退分、带错误码）后，下一次点击是新请求号；不写本机、只调一次", async () => {
    const storage = collectStorage();
    const first = beginVisualReportCollectRequest({ userId: "99", isAdmin: false, params, newId, storage, nowMs: 1_000 });
    expect(storage.map.size).toBe(0);
    let calls = 0;
    const error = await enqueueVisualReportUntilQueued(async () => { calls++; throw codedError(); }, { sleep: async () => {}, networkRetries: 0 }).catch(e => e);
    expect(calls).toBe(1);
    expect(settleVisualReportCollectRequestAfterError({ request: first, isAdmin: false, sawCollecting: false, error, storage })).toBe("cleared");
    expect(storage.map.size).toBe(0);
    const second = beginVisualReportCollectRequest({ userId: "99", isAdmin: false, params, newId, storage, nowMs: 2_000 });
    expect(second.billingRequestId).not.toBe(first.billingRequestId);
  });
  it("应修-3：普通用户网络失败也不重试、不留号（与上线前一致：每次点击一个新号）", async () => {
    const storage = collectStorage();
    const request = beginVisualReportCollectRequest({ userId: "99", isAdmin: false, params, newId, storage, nowMs: 1_000 });
    let calls = 0;
    const error = await enqueueVisualReportUntilQueued(async () => { calls++; throw networkError(); }, { sleep: async () => {}, networkRetries: 0 }).catch(e => e);
    expect(calls).toBe(1);
    expect(settleVisualReportCollectRequestAfterError({ request, isAdmin: false, sawCollecting: false, error, storage })).toBe("cleared");
    // 即使本机残留了一条同参数记录，普通用户也不沿用
    writePlatformVisualReportCollectRequest({ ...request, stopped: true }, storage);
    expect(beginVisualReportCollectRequest({ userId: "99", isAdmin: false, params, newId, storage, nowMs: 2_000 }).billingRequestId).not.toBe(request.billingRequestId);
  });
  it("管理员或进过「采集中」：服务端明确拒绝 → 保留并停止自动续跑；网络失败 → 原样保留", () => {
    const storage = collectStorage();
    const request = beginVisualReportCollectRequest({ userId: "7", isAdmin: true, params, newId, storage, nowMs: 1_000 });
    expect(settleVisualReportCollectRequestAfterError({ request, isAdmin: true, sawCollecting: true, error: codedError(), storage })).toBe("stopped");
    expect(readPlatformVisualReportCollectRequest("7", storage, 2_000)).toMatchObject({ billingRequestId: request.billingRequestId, stopped: true });
    expect(settleVisualReportCollectRequestAfterError({ request, isAdmin: false, sawCollecting: true, error: codedError(), storage })).toBe("stopped");
    expect(settleVisualReportCollectRequestAfterError({ request, isAdmin: true, sawCollecting: false, error: networkError(), storage })).toBe("kept");
  });
});
