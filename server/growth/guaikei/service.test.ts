import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GuaikeiService } from "./service";
const input = { platform: "douyin", operation: "search", query: "AI漫剧", limit: 20 } as const;
let root: string;
beforeEach(async () => { root = await fs.mkdtemp(path.join(os.tmpdir(), "guaikei-test-")); vi.stubEnv("GROWTH_STORE_DIR", root); });
afterEach(async () => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.useRealTimers(); await fs.rm(root, { recursive: true, force: true }); });
describe("任务持久化、权限与预算（仅虚构响应，无生产调用）", () => {
  it.each(["missing", "negative", "actual", "date", "duplicate"])("台账字段损坏%s时阻止报价、提交与恢复外呼", async kind => {
    const request = vi.fn(async () => ({ errcode: 0 }));
    const service = new GuaikeiService({ root, request, ready: () => true });
    const job = await service.submit(1, input, "original", 20);
    const ledger = JSON.parse(await fs.readFile(path.join(root, "index.json"), "utf8"));
    if (kind === "missing") delete ledger.jobs[0].reservedCents;
    if (kind === "negative") ledger.jobs[0].reservedCents = -20;
    if (kind === "actual") ledger.jobs[0].actualCents = "0";
    if (kind === "date") ledger.jobs[0].createdAt = "broken";
    if (kind === "duplicate") ledger.jobs.push({ ...ledger.jobs[0] });
    const corrupt = JSON.stringify(ledger);
    await fs.writeFile(path.join(root, "index.json"), corrupt);
    request.mockClear();
    await expect(service.quote(input)).rejects.toThrow("台账记录损坏");
    await expect(service.submit(1, { ...input, query: "新关键词" }, "new", 20)).rejects.toThrow("台账记录损坏");
    await expect(service.poll(1, job.id)).rejects.toThrow("台账记录损坏");
    expect(request).not.toHaveBeenCalled();
    expect(await fs.readFile(path.join(root, "index.json"), "utf8")).toBe(corrupt);
  });
  it("18条一批、20条两批；微信未知批量明确保守预占", async () => {
    const service = new GuaikeiService({ root, ready: () => true });
    expect(await service.quote({ ...input, limit: 18 })).toMatchObject({ estimatedCents: 10, reservedCents: 10 });
    expect(await service.quote(input)).toMatchObject({ estimatedCents: 20, reservedCents: 20 });
    expect(await service.quote({ ...input, platform: "wechat", limit: 10 })).toMatchObject({ estimatedCents: null, reservedCents: 150 });
  });
  it("真实账单纠正TikTok20条预占，默认无日上限且公众号禁止新采", async () => {
    const request = vi.fn();
    const service = new GuaikeiService({ root, ready: () => true, request });
    expect(await service.quote({ ...input, platform: "tiktok", limit: 20 })).toMatchObject({ reservedCents: 20, dailyLimitCents: 0 });
    expect(await service.quote({ ...input, platform: "xiaohongshu", limit: 20 })).toMatchObject({ reservedCents: 20 });
    await expect(service.submit(1, { ...input, platform: "wechat", operation: "articles" }, "article", 300)).rejects.toThrow("公众号采集已停用");
    expect(request).not.toHaveBeenCalled();
  });
  it("并发相同提交只POST一次，预算先落盘", async () => {
    const request = vi.fn(async () => { const data = JSON.parse(await fs.readFile(path.join(root, "index.json"), "utf8")); expect(data.jobs[0].status).toBe("submitting"); return { errcode: 0 }; });
    const service = new GuaikeiService({ root, request, ready: () => true });
    const [a, b] = await Promise.all([service.submit(1, input, "same", 20), service.submit(1, input, "same", 20)]);
    expect(a.id).toBe(b.id); expect(request).toHaveBeenCalledTimes(1);
    expect((await service.quote(input)).dailyReservedCents).toBe(20);
  });
  it("POST超时后重启只GET同参数并恢复真实结果", async () => {
    const first = vi.fn(async () => { throw new Error("模拟网络断开"); });
    const a = await new GuaikeiService({ root, request: first, ready: () => true }).submit(1, input, "same", 20);
    expect(a.status).toBe("unknown");
    const second = vi.fn(async () => ({ errcode: 0, data: [{ aweme_id: "123", desc: "真实结构样本", create_time: Math.floor(Date.now() / 1000), digg_count: 0 }] }));
    const service = new GuaikeiService({ root, request: second, ready: () => true });
    expect((await service.submit(1, input, "same", 20)).id).toBe(a.id);
    expect(second).not.toHaveBeenCalled();
    const done = await service.poll(1, a.id);
    expect(second).toHaveBeenCalledWith(input, "GET"); expect(done.status).toBe("completed");
    expect(done.items[0].likes).toBe(0); expect(done.actualCents).toBeNull();
    expect((await service.get(1, a.id)).items).toHaveLength(1);
    await expect(service.get(2, a.id)).rejects.toThrow("无权");
    expect(await service.list(2)).toEqual([]);
    expect((await service.submit(1, input, "new-click", 20)).id).toBe(a.id);
    expect(second).toHaveBeenCalledTimes(1);
  });
  it("预算不足、未配Token、台账损坏时不发请求", async () => {
    const request = vi.fn(async () => ({ errcode: 0 }));
    vi.stubEnv("GUAIKEI_DAILY_BUDGET_CENTS", "10");
    const service = new GuaikeiService({ root, request, ready: () => true });
    await expect(service.submit(1, input, "x", 20)).rejects.toThrow("预算");
    await expect(new GuaikeiService({ root, request, ready: () => false }).submit(1, input, "x", 20)).rejects.toThrow("TOKEN");
    await fs.writeFile(path.join(root, "index.json"), "broken");
    await expect(service.submit(1, input, "x", 20)).rejects.toThrow();
    expect(request).not.toHaveBeenCalled();
  });
  it("错误码不是成功，费用预占不因失败消失", async () => {
    const service = new GuaikeiService({ root, request: async () => ({ errcode: 401 }), ready: () => true });
    expect((await service.submit(1, input, "x", 20)).status).toBe("failed");
    expect((await service.quote(input)).dailyReservedCents).toBe(20);
  });
  it("未知结果形状保存原始回执且明确失败", async () => {
    const request = vi.fn().mockResolvedValueOnce({ errcode: 0 }).mockResolvedValueOnce({ errcode: 0, data: { mystery: true } });
    const service = new GuaikeiService({ root, request, ready: () => true });
    const job = await service.submit(1, input, "x", 20);
    expect((await service.poll(1, job.id)).status).toBe("failed");
    expect(await fs.readFile(path.join(root, `${job.id}.raw.json`), "utf8")).toContain("mystery");
  });
  it("真实传输函数固定域名、秒时间戳、头鉴权且不跟随重定向", async () => {
    vi.stubEnv("FLY_APP_NAME", "test-app"); vi.stubEnv("GUAIKEI_API_TOKEN", "test-key");
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ errcode: 0 }), { status: 200 }));
    vi.stubGlobal("fetch", fetcher);
    const service = new GuaikeiService({ root });
    await service.submit(1, input, "transport", 20);
    const [url, options] = fetcher.mock.calls[0] as unknown as [URL, RequestInit];
    expect(url.origin).toBe("https://www.guaikei.com");
    expect(url.searchParams.get("_")).toMatch(/^\d{10}$/);
    expect(options.redirect).toBe("error");
    expect(options.headers).toMatchObject({ TOKEN: "test-key" });
    expect(options.body).not.toContain("test-key");
    expect(await fs.readFile(path.join(root, "index.json"), "utf8")).not.toContain("test-key");
  });
  it("不同任务并发也共享预算门禁", async () => {
    vi.stubEnv("GUAIKEI_DAILY_BUDGET_CENTS", "20");
    const request = vi.fn(async () => ({ errcode: 0 }));
    const service = new GuaikeiService({ root, request, ready: () => true });
    const results = await Promise.allSettled([service.submit(1, input, "a", 20), service.submit(1, { ...input, query: "另一个关键词" }, "b", 20)]);
    expect(results.filter(x => x.status === "fulfilled")).toHaveLength(1);
    expect(request).toHaveBeenCalledTimes(1);
  });

});

it("POST与失败GET回执先保存，成功标准化另存且不覆盖原JSON",async()=>{
 const request=vi.fn().mockResolvedValueOnce({errcode:0}).mockResolvedValueOnce({errcode:1}).mockResolvedValueOnce({errcode:0,data:[{aweme_id:"123",desc:"内容",create_time:Math.floor(Date.now()/1000)}]});
 const service=new GuaikeiService({root,request,ready:()=>true});const job=await service.submit(1,input,"raw-audit",20);
 await service.poll(1,job.id);
 const ledger=JSON.parse(await fs.readFile(path.join(root,"index.json"),"utf8"));ledger.jobs[0].lastPolledAt="2020-01-01T00:00:00Z";await fs.writeFile(path.join(root,"index.json"),JSON.stringify(ledger));
 await service.poll(1,job.id);
 const files=await fs.readdir(root);expect(files.filter(n=>n.endsWith(".submit.raw.json"))).toHaveLength(1);
 const raw=await Promise.all(files.filter(n=>n.endsWith(".raw.json")).map(n=>fs.readFile(path.join(root,n),"utf8")));
 expect(raw.some(text=>JSON.parse(text).errcode===1)).toBe(true);
 expect(files.filter(n=>n.endsWith(".normalized.json"))).toHaveLength(1);
 expect(await fs.readFile(path.join(root,`${job.id}.raw.json`),"utf8")).toContain("123");
});

it("旧小红书台账按原始publish_time恢复，缺原始回执不以旧timestamp冒充近期",async()=>{
 const service=new GuaikeiService({root,request:async()=>({errcode:0}),ready:()=>true});
 const wx={...input,platform:"xiaohongshu" as const};
 const job=await service.submit(1,wx,"legacy",20);
 const ledger=JSON.parse(await fs.readFile(path.join(root,"index.json"),"utf8"));
 ledger.jobs[0].status="completed";ledger.jobs[0].items=[{id:"old",title:"旧文",publishedAt:new Date().toISOString()}];
 await fs.writeFile(path.join(root,"index.json"),JSON.stringify(ledger));
 expect((await service.get(1,job.id)).items).toEqual([]);
 await fs.writeFile(path.join(root,`${job.id}.raw.json`),JSON.stringify({data:[{id:"old",title:"旧文",timestamp:Date.now(),publish_time:"2025-03-16 01:14:19"}]}));
 expect((await service.get(1,job.id)).items).toEqual([]);
});

describe("释放提交时被拒任务的预占（2026-11-29：50 个被拒任务占着 71.60 元预占）", () => {
  const rejectedAt = "2026-11-27T02:00:00.000Z";
  const seed = async (service: GuaikeiService) => {
    // 供应商在提交时拒绝（错误码 77）：任务失败，预占按规矩保留。
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(rejectedAt));
    const a = await service.submit(1, { platform: "tiktok", operation: "search", query: "AI", limit: 20 }, "r-a", 20);
    const b = await service.submit(1, { platform: "wechat", operation: "search", query: "AI", limit: 20 }, "r-b", 300);
    return { a, b };
  };
  it("资金记录确认无扣费：实际费用记 0，预占不再占预算；任务记录保留", async () => {
    const service = new GuaikeiService({ root, request: vi.fn(async () => ({ errcode: 77 })), ready: () => true });
    const { a, b } = await seed(service);
    expect(a.status).toBe("failed"); expect(a.message).toBe("供应商错误码77；费用未核实，预占保留");
    const before = await service.quote({ platform: "tiktok", operation: "search", query: "新词", limit: 20 });
    expect(before.dailyReservedCents).toBe(320);
    const result = await service.releaseUnchargedRejections(1, async () => ({ rows: [], complete: true }));
    expect(result).toEqual({ candidates: 2, released: 2, releasedCents: 320, kept: 0, ledgerComplete: true, releasedByLedger: 2, releasedByReceipt: 0 });
    const after = await service.quote({ platform: "tiktok", operation: "search", query: "新词", limit: 20 });
    expect(after.dailyReservedCents).toBe(0); expect(after.monthlyReservedCents).toBe(0);
    const saved = await service.get(1, a.id);
    expect(saved).toMatchObject({ status: "failed", actualCents: 0, reservedCents: 20, message: "供应商错误码77；已核对供应商资金记录无扣费，预占已释放" });
    expect((await service.get(1, b.id)).actualCents).toBe(0);
    // 再跑一次不重复处理。
    expect((await service.releaseUnchargedRejections(1, async () => ({ rows: [], complete: true }))).candidates).toBe(0);
  });
  it("资金记录读不全或读不出：改看提交时落盘的供应商原始回执，回执明确是拒绝的照样释放", async () => {
    const service = new GuaikeiService({ root, request: vi.fn(async () => ({ errcode: 77 })), ready: () => true });
    const { a } = await seed(service);
    const since: number[] = [];
    const result = await service.releaseUnchargedRejections(1, async sinceMs => { since.push(sinceMs); return { rows: [], complete: false }; });
    expect(since[0]).toBe(Date.parse(rejectedAt) - 24 * 3600_000); // 向前多读 24 小时
    expect(result).toEqual({ candidates: 2, released: 2, releasedCents: 320, kept: 0, ledgerComplete: false, releasedByLedger: 0, releasedByReceipt: 2 });
    expect((await service.get(1, a.id)).message).toBe("供应商错误码77；提交回执确认供应商未受理（资金记录未能读全），预占已释放");
    expect((await service.quote({ platform: "tiktok", operation: "search", query: "新词", limit: 20 })).dailyReservedCents).toBe(0);
  });
  it("资金记录接口报错：同样改用回执核对；回执缺失或不是拒绝的任务不动；已读到的扣款仍然算数", async () => {
    const service = new GuaikeiService({ root, request: vi.fn(async () => ({ errcode: 77 })), ready: () => true });
    const { a, b } = await seed(service);
    const names = await fs.readdir(root);
    // a 的回执丢失；b 的回执完好。
    for (const name of names.filter(n => n.startsWith(`${a.id}.`) && n.endsWith(".submit.raw.json"))) await fs.rm(path.join(root, name));
    const thrown = await service.releaseUnchargedRejections(1, async () => { throw new Error("供应商余额查询失败"); });
    expect(thrown).toMatchObject({ candidates: 2, released: 1, releasedCents: 300, kept: 1, ledgerComplete: false, releasedByReceipt: 1 });
    expect((await service.get(1, a.id)).actualCents).toBeNull();
    expect((await service.get(1, b.id)).actualCents).toBe(0);
    // 回执被改成「已受理」（错误码 0）：不是拒绝，不释放。
    const service2 = new GuaikeiService({ root: await fs.mkdtemp(path.join(root, "second-")), request: vi.fn(async () => ({ errcode: 77 })), ready: () => true });
    const c = await service2.submit(1, { platform: "tiktok", operation: "search", query: "AI", limit: 20 }, "r-d", 20);
    const root2 = (service2 as unknown as { root: string }).root;
    for (const name of (await fs.readdir(root2)).filter(n => n.startsWith(`${c.id}.`) && n.endsWith(".submit.raw.json")))
      await fs.writeFile(path.join(root2, name), JSON.stringify({ errcode: 0 }));
    expect(await service2.releaseUnchargedRejections(1, async () => ({ rows: [], complete: false }))).toMatchObject({ candidates: 1, released: 0, kept: 1 });
    // 资金记录没读全，但已读到的部分里有对得上的扣款：保留。
    const service3 = new GuaikeiService({ root: await fs.mkdtemp(path.join(root, "third-")), request: vi.fn(async () => ({ errcode: 77 })), ready: () => true });
    await service3.submit(1, { platform: "tiktok", operation: "search", query: "AI", limit: 20 }, "r-e", 20);
    const partial = await service3.releaseUnchargedRejections(1, async () => ({ complete: false, rows: [{ platform: "tiktok", cents: 10, atMs: Date.parse(rejectedAt) + 3600_000 }] }));
    expect(partial).toMatchObject({ candidates: 1, released: 0, kept: 1 });
  });
  it("任务前后 12 小时内有同平台或平台不明的扣款：可能已扣费，保留预占；别的平台的扣款不影响", async () => {
    const service = new GuaikeiService({ root, request: vi.fn(async () => ({ errcode: 77 })), ready: () => true });
    const { a, b } = await seed(service);
    const at = Date.parse(rejectedAt);
    const result = await service.releaseUnchargedRejections(1, async () => ({ complete: true, rows: [
      { platform: "tiktok", cents: 10, atMs: at + 3 * 3600_000 },      // 同平台、窗口内 → 保留 tiktok
      { platform: "douyin", cents: 10, atMs: at + 3600_000 },           // 别的平台 → 不影响 wechat
      { platform: "wechat", cents: 15, atMs: at + 13 * 3600_000 },      // 同平台但在窗口外 → 不影响
      { platform: "tiktok", cents: 0, atMs: at },                        // 0 元记录不算扣款
    ] }));
    expect(result).toMatchObject({ candidates: 2, released: 1, releasedCents: 300, kept: 1 });
    expect((await service.get(1, a.id)).actualCents).toBeNull();
    expect((await service.get(1, b.id)).actualCents).toBe(0);
    const unknown = await service.releaseUnchargedRejections(1, async () => ({ complete: true, rows: [{ platform: "wechat_articles", cents: 5, atMs: at }] }));
    expect(unknown).toMatchObject({ candidates: 1, released: 0, kept: 1 }); // 平台不明的扣款按最保守处理
  });
  it("只处理提交时被拒的任务：已受理、查询失败、别人的任务都不动", async () => {
    const request = vi.fn(async (_input: unknown, method: string) => ({ errcode: method === "POST" ? 0 : 20 }));
    const service = new GuaikeiService({ root, request: request as never, ready: () => true });
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(rejectedAt));
    const accepted = await service.submit(1, { platform: "tiktok", operation: "search", query: "AI", limit: 20 }, "r-c", 20);
    vi.setSystemTime(new Date(Date.parse(rejectedAt) + 60_000));
    const polled = await service.poll(1, accepted.id); // 已受理后查询失败：费用可能已发生
    expect(polled.status).toBe("failed");
    expect((await service.releaseUnchargedRejections(1, async () => ({ rows: [], complete: true }))).candidates).toBe(0);
    expect((await service.releaseUnchargedRejections(2, async () => ({ rows: [], complete: true }))).candidates).toBe(0);
    expect((await service.get(1, accepted.id)).actualCents).toBeNull();
  });
});

describe("台账容量与按月归档（站长 2026-12-01：上限 10,000 笔，结案 20 天后归档）", () => {
  const now = "2026-11-30T12:00:00.000Z"; // 上海 11-30 20:00，月底
  const daysAgo = (n: number) => new Date(Date.parse(now) - n * 86400_000).toISOString();
  let seq = 0;
  const job = (createdAt: string, extra: Record<string, unknown> = {}) => {
    const id = `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`;
    return { id, owner: 1, requestId: `seed-${seq}`, fingerprint: `fp-${seq}`, input: { ...input, query: `词${seq}` }, status: "completed", createdAt, updatedAt: createdAt,
      message: "结果已保存", reservedCents: 20, estimatedCents: 20, actualCents: null, items: [{ id: `item-${seq}`, title: "作品", publishedAt: createdAt }],
      rawCount: 1, duplicateCount: 0, rejectedCount: 0, ...extra };
  };
  const seedIndex = async (jobs: unknown[], extra: Record<string, unknown> = {}) => {
    const text = JSON.stringify({ version: 1, jobs, ...extra });
    await fs.writeFile(path.join(root, "index.json"), text); return text;
  };
  const readJson = async (name: string) => JSON.parse(await fs.readFile(path.join(root, name), "utf8"));
  beforeEach(() => { seq = 0; vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(now)); });

  it("台账 1,000 笔：早于 20 天的结案任务进月归档档，新提交成功且只 POST 一次，回执不动", async () => {
    const octOld = Array.from({ length: 300 }, (_, i) => job(daysAgo(40 + (i % 5)), { actualCents: i % 2 ? 10 : null }));  // 10 月中下旬（上海）
    const novOld = Array.from({ length: 300 }, () => job(daysAgo(25)));
    const recent = Array.from({ length: 390 }, () => job(daysAgo(3)));
    const running = Array.from({ length: 10 }, () => job(daysAgo(30), { status: "pending", items: [] }));
    await seedIndex([...octOld, ...novOld, ...recent, ...running]);
    const receipt = path.join(root, `${octOld[0].id}.abc.raw.json`), submitReceipt = path.join(root, `${novOld[0].id}.abc.submit.raw.json`);
    await fs.writeFile(receipt, '{"errcode":0,"data":[]}'); await fs.writeFile(submitReceipt, '{"errcode":0}');
    const before = await Promise.all([receipt, submitReceipt].map(f => fs.stat(f)));
    const request = vi.fn(async () => ({ errcode: 0 }));
    const service = new GuaikeiService({ root, request, ready: () => true });
    const created = await service.submit(1, input, "after-full", 20);
    expect(created.status).toBe("pending"); expect(request).toHaveBeenCalledTimes(1);
    const index = await readJson("index.json");
    expect(index.jobs).toHaveLength(401);
    expect(new Set(index.jobs.map((j: { id: string }) => j.id))).toEqual(new Set([...recent, ...running, created].map(j => j.id)));
    const oct = await readJson("ledger-archive.2026-10.json"), nov = await readJson("ledger-archive.2026-11.json");
    expect(oct).toMatchObject({ version: 1, month: "2026-10" }); expect(oct.jobs).toEqual(octOld);
    expect(nov.jobs).toEqual(novOld);
    expect(index.archived).toEqual({ "2026-10": { jobs: 300, cents: 150 * 10 + 150 * 20 }, "2026-11": { jobs: 300, cents: 6000 } });
    expect(index.archivedAt).toBe(now);
    expect(await service.ledgerStatus()).toEqual({ activeJobs: 401, archivedJobs: 600, capacity: 10_000, retentionDays: 20, archivedAt: now });
    const archivedJob = await service.get(1, octOld[0].id);
    expect(archivedJob).toMatchObject({ id: octOld[0].id, status: "completed", excludedByWindow: 1 });
    await expect(service.get(2, octOld[0].id)).rejects.toThrow("任务不存在或无权访问");
    const after = await Promise.all([receipt, submitReceipt].map(f => fs.stat(f)));
    expect(after.map(s => [s.ino, s.mtimeMs])).toEqual(before.map(s => [s.ino, s.mtimeMs]));
    expect(await fs.readFile(receipt, "utf8")).toBe('{"errcode":0,"data":[]}');
  });

  it("可归档不足 50 笔：不产生归档档、index 不记 archived", async () => {
    await seedIndex(Array.from({ length: 49 }, () => job(daysAgo(30))));
    const service = new GuaikeiService({ root, request: vi.fn(async () => ({ errcode: 0 })), ready: () => true });
    await service.submit(1, input, "few", 20);
    expect((await fs.readdir(root)).filter(n => n.startsWith("ledger-archive."))).toEqual([]);
    const index = await readJson("index.json");
    expect(index.jobs).toHaveLength(50); expect(index.archived).toBeUndefined();
  });

  it("当月较早任务归档后月预算口径不变，超预算仍被拦下", async () => {
    await seedIndex(Array.from({ length: 60 }, (_, i) => job(daysAgo(21 + (i % 8)), { actualCents: 10 })));
    vi.stubEnv("GUAIKEI_MONTHLY_BUDGET_CENTS", "610");
    const request = vi.fn(async () => ({ errcode: 0 }));
    const service = new GuaikeiService({ root, request, ready: () => true });
    expect((await service.quote(input)).monthlyReservedCents).toBe(600);
    await expect(service.submit(1, input, "over", 20)).rejects.toThrow("预算");
    expect(request).not.toHaveBeenCalled();
    const index = await readJson("index.json");
    expect(index.jobs).toHaveLength(0); expect(index.archived).toEqual({ "2026-11": { jobs: 60, cents: 600 } });
    expect((await service.quote(input)).monthlyReservedCents).toBe(600);
    await expect(service.submit(1, input, "over-again", 20)).rejects.toThrow("预算");
    expect(request).not.toHaveBeenCalled();
  });

  it("10,000 笔均为进行中或 20 天内：拒绝新增、不 POST、index.json 字节不变", async () => {
    const text = await seedIndex(Array.from({ length: 10_000 }, (_, i) => job(daysAgo(i % 2 ? 2 : 40), i % 2 ? {} : { status: "unknown", items: [] })));
    const request = vi.fn(async () => ({ errcode: 0 }));
    const service = new GuaikeiService({ root, request, ready: () => true });
    await expect(service.submit(1, input, "full", 20)).rejects.toThrow("采集台账已达容量上限（10000/10000 笔，均为进行中或 20 天内的任务），暂停新增采集");
    expect(request).not.toHaveBeenCalled();
    expect(await fs.readFile(path.join(root, "index.json"), "utf8")).toBe(text);
    expect((await fs.readdir(root)).filter(n => n.startsWith("ledger-archive."))).toEqual([]);
  }, 30_000);

  it("上次归档中断（归档档已有几笔、台账未移除）：重做后无重复、每笔只计一次", async () => {
    const earlier = job(daysAgo(29)); // 早先已正常归档并计入
    const old = Array.from({ length: 60 }, () => job(daysAgo(22)));
    await fs.writeFile(path.join(root, "ledger-archive.2026-11.json"), JSON.stringify({ version: 1, month: "2026-11",
      jobs: [earlier, { ...old[0], message: "中断前的旧版本" }, old[1], old[2]] }));
    await seedIndex(old, { archived: { "2026-11": { jobs: 1, cents: 20 } }, archivedAt: daysAgo(9) });
    const service = new GuaikeiService({ root, request: vi.fn(async () => ({ errcode: 0 })), ready: () => true });
    await service.submit(1, input, "resume", 20);
    const archive = await readJson("ledger-archive.2026-11.json");
    expect(archive.jobs.map((j: { id: string }) => j.id)).toEqual([earlier.id, ...old.map(j => j.id)]);
    expect(archive.jobs[1].message).toBe("结果已保存");
    expect((await readJson("index.json")).archived).toEqual({ "2026-11": { jobs: 61, cents: 61 * 20 } });
  });

  it("归档档损坏：提交被拒、不 POST、index.json 不变", async () => {
    const text = await seedIndex(Array.from({ length: 60 }, () => job(daysAgo(22))));
    const request = vi.fn(async () => ({ errcode: 0 }));
    const service = new GuaikeiService({ root, request, ready: () => true });
    for (const broken of ["broken", JSON.stringify({ version: 1, month: "2026-10", jobs: [] }), JSON.stringify({ version: 1, month: "2026-11", jobs: [{ id: "x" }] })]) {
      await fs.writeFile(path.join(root, "ledger-archive.2026-11.json"), broken);
      await expect(service.submit(1, input, "corrupt", 20)).rejects.toThrow("采集归档档损坏，禁止继续扣费");
      expect(await fs.readFile(path.join(root, "ledger-archive.2026-11.json"), "utf8")).toBe(broken);
    }
    expect(request).not.toHaveBeenCalled();
    expect(await fs.readFile(path.join(root, "index.json"), "utf8")).toBe(text);
  });

  it("archived / archivedAt 不合规时拒绝报价与提交", async () => {
    const service = new GuaikeiService({ root, request: vi.fn(), ready: () => true });
    for (const extra of [{ archived: [] }, { archived: { "2026-1": { jobs: 1, cents: 1 } } }, { archived: { "2026-11": { jobs: -1, cents: 1 } } },
      { archived: { "2026-11": { jobs: 1, cents: 1.5 } } }, { archivedAt: "broken" }]) {
      await seedIndex([], extra);
      await expect(service.quote(input)).rejects.toThrow("采集台账格式无效，禁止继续扣费");
    }
  });

  it("getMany 一次读回多笔：未知 id、别人的任务、已归档的都略过", async () => {
    const mine = [job(daysAgo(1)), job(daysAgo(2))], other = job(daysAgo(1), { owner: 2 });
    await seedIndex([...mine, other]);
    const service = new GuaikeiService({ root, ready: () => true });
    const got = await service.getMany(1, [mine[0].id, mine[1].id, other.id, "00000000-0000-4000-8000-999999999999"]);
    expect(got.map(j => j.id).sort()).toEqual(mine.map(j => j.id).sort());
    expect(got[0]).toEqual(await service.get(1, got[0].id));
  });

  it("归档档文件名正则与备份覆盖脚本一致", async () => {
    const { GUAIKEI_LEDGER_ARCHIVE_FILE } = await import("./service");
    const coverage = await import("../../../scripts/growth-backup-coverage.mjs");
    expect(coverage.PAID_LEDGER_ARCHIVE_FILE?.source).toBe(GUAIKEI_LEDGER_ARCHIVE_FILE.source);
  });
});
