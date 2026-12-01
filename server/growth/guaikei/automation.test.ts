import { afterEach, beforeEach, expect, it, vi } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { GuaikeiService } from "./service";
import { GuaikeiAutomation } from "./automation";
let root: string;
beforeEach(async () => { root = await fs.mkdtemp(path.join(os.tmpdir(), "guaikei-recovery-")); vi.stubEnv("GROWTH_STORE_DIR", root); });
afterEach(async () => { vi.unstubAllEnvs(); await fs.rm(root, { recursive: true, force: true }); });
it("恢复不丢最近50条之外的任务；跨管理员、关闭调度仍公平轮询", async () => {
  const jobs = Array.from({length: 60}, (_, i) => ({ id: randomUUID(), owner: i % 2 + 1, requestId: `r${i}`, fingerprint: `f${i}`,
    input: {platform:"douyin",operation:"search",query:`q${i}`,limit:1}, status:"pending", items:[], reservedCents:10, actualCents:null,
    createdAt: new Date(Date.now() - 120_000 + i).toISOString(), updatedAt:new Date().toISOString(),
  }));
  await fs.writeFile(path.join(root,"index.json"),JSON.stringify({version:1,jobs}));
  const request = vi.fn(async () => ({errcode:1}));
  const service = new GuaikeiService({root,request,ready:()=>true});
  const automation = new GuaikeiAutomation({root,service});
  // 没有配置调度owner也必须收尾手动已付费任务；不能依赖开关才能GET。
  for(let i=0;i<6;i++) await automation.tick();
  expect(request).toHaveBeenCalledTimes(60);
  expect(new Set(request.mock.calls.map(call => (call as unknown as [any])[0].query)).size).toBe(60);
  expect(request.mock.calls.every(call => (call as unknown as [any,string])[1]==="GET")).toBe(true);
});
it("单项读取失败不阻断其他已提交任务",async()=>{
  const poll=vi.fn().mockRejectedValueOnce(Error("读失败")).mockResolvedValue({});
  const service={pending:vi.fn(async()=>[{id:"a",owner:1},{id:"b",owner:2}]),poll,quote:vi.fn(),submit:vi.fn()};
  await new GuaikeiAutomation({root,service}).tick();
  expect(poll.mock.calls).toEqual([[1,"a"],[2,"b"]]);expect(service.submit).not.toHaveBeenCalled();
});

it("公共池只公开自动轮次原始任务，不暴露管理员手动缓存",async()=>{
 const {defaultGuaikeiSettings}=await import("../../../shared/guaikei");
 const request={platform:"wechat",operation:"search",query:"美食",limit:20};
 await fs.writeFile(path.join(root,"automation.json"),JSON.stringify({version:1,owner:7,settings:defaultGuaikeiSettings(),slots:{},cursors:{},lastAt:{},native:{},runs:[{id:"auto",owner:7,platform:"wechat",reason:"每小时",at:new Date().toISOString(),requests:[request],jobIds:["private","public"],status:"submitted"}]}));
 const jobs=await new GuaikeiAutomation({root}).publicJobs(async(owner,ids)=>ids.map(id=>({id,owner,status:"completed",input:request,requestId:id==="public"?createHash("sha256").update("auto:0").digest("hex"):"manual"} as any)));
 expect(jobs.map(j=>j.id)).toEqual(["public"]);
});
it("新自动最热排序与旧任务GET合同各自保持",async()=>{
 const {requestContract}=await import("./provider");
 for(const [platform,value]of [["wechat",2],["xiaohongshu",2],["douyin",1]] as const){
 const input={platform,operation:"search" as const,query:"生活",limit:20};
 const key=platform==="douyin"?"sort_type":"sort";
 expect(requestContract(input).params[key]).toBe(0);
 expect(requestContract({...input,searchOrder:"hot"}).params[key]).toBe(value);
 }
});

it("调度后仍保留十天前公共来源索引以支持十五天报告", async()=>{
 const {defaultGuaikeiSettings}=await import("../../../shared/guaikei");
 const settings=defaultGuaikeiSettings();settings.enabled=true;
 for(const cfg of Object.values(settings.platforms))cfg.enabled=false;
 const request={platform:"wechat",operation:"search",query:"美食",limit:20};
 const run={id:"old",owner:7,platform:"wechat",reason:"定时",at:new Date(Date.now()-10*86400_000).toISOString(),requests:[request],jobIds:["public"],status:"submitted"};
 await fs.writeFile(path.join(root,"automation.json"),JSON.stringify({version:1,owner:7,settings,slots:{},cursors:{},lastAt:{},native:{},runs:[run]}));
 const service={pending:vi.fn(async()=>[]),poll:vi.fn(),quote:vi.fn(),submit:vi.fn()};
 const automation=new GuaikeiAutomation({root,service});await automation.tick();
 const jobs=await automation.publicJobs(async(owner,ids)=>ids.map(id=>({id,owner,status:"completed",input:request,requestId:createHash("sha256").update("old:0").digest("hex")} as any)));
 expect(jobs.map(j=>j.id)).toEqual(["public"]);expect(service.submit).not.toHaveBeenCalled();
});

it("离线还原包禁止自动或手动提交和轮询，保留原台账", async () => {
  const index = JSON.stringify({version:1,jobs:[]});
  await fs.writeFile(path.join(root,"index.json"), index);
  await fs.writeFile(path.join(root,".growth-offline-restore"), "offline-audit-only");
  const request = vi.fn(async () => ({errcode:1}));
  const service = new GuaikeiService({root,request,ready:()=>true});
  const pending = vi.fn(async () => []);
  const automation = new GuaikeiAutomation({root,service:{...service,
    quote: service.quote.bind(service), submit:service.submit.bind(service),
    poll:service.poll.bind(service),pending}});
  await expect(automation.tick()).rejects.toThrow("离线还原");
  await expect(service.submit(1,{platform:"tiktok",operation:"search",query:"test",limit:1},"test",100)).rejects.toThrow("离线还原");
  await expect(service.poll(1,"test")).rejects.toThrow("离线还原");
  expect(request).not.toHaveBeenCalled();expect(pending).not.toHaveBeenCalled();
  expect(await fs.readFile(path.join(root,"index.json"),"utf8")).toBe(index);
});

it("供应商余额低于低余额线时自动采集暂停、不占时间窗口；充值后自动恢复（2026-11-29 余额见底仍每小时照发）", async () => {
  const request = vi.fn(async () => ({ errcode: 0 }));
  const service = new GuaikeiService({ root, request, ready: () => true });
  const balance = vi.fn(async () => ({ lowBalance: true as boolean | null }));
  const automation = new GuaikeiAutomation({ root, service, balance });
  const settings = (await automation.settings()).settings;
  settings.enabled = true;
  for (const platform of Object.keys(settings.platforms) as (keyof typeof settings.platforms)[]) settings.platforms[platform].enabled = false;
  Object.assign(settings.platforms.tiktok, { enabled: true, mode: "hourly" });
  await automation.save(7, settings);
  const now = Date.parse("2026-11-28T16:00:30Z");
  await automation.tick(now);
  await automation.tick(now + 60_000);
  expect(request).not.toHaveBeenCalled();
  expect(balance).toHaveBeenCalledTimes(1); // 10 分钟内只查一次余额
  expect((await automation.settings()).runs).toHaveLength(0); // 没有占用时间窗口，也没有留下失败任务
  // 充值后：缓存过期重新查到余额充足，同一小时的窗口照常发出。
  balance.mockResolvedValue({ lowBalance: false });
  await automation.tick(now + 11 * 60_000);
  expect(request).toHaveBeenCalled();
  expect((await automation.settings()).runs[0]).toMatchObject({ platform: "tiktok", status: "submitted" });
});
it("余额查不到时不拦截自动采集", async () => {
  const request = vi.fn(async () => ({ errcode: 0 }));
  const service = new GuaikeiService({ root, request, ready: () => true });
  const automation = new GuaikeiAutomation({ root, service, balance: async () => { throw new Error("查询故障"); } });
  const settings = (await automation.settings()).settings;
  settings.enabled = true;
  for (const platform of Object.keys(settings.platforms) as (keyof typeof settings.platforms)[]) settings.platforms[platform].enabled = false;
  Object.assign(settings.platforms.tiktok, { enabled: true, mode: "hourly" });
  await automation.save(7, settings);
  await automation.tick(Date.parse("2026-11-28T16:00:30Z"));
  expect(request).toHaveBeenCalled();
});

it("线上调度实例自动核对并释放被拒任务的预占：启动后第一轮就做，之后 6 小时内不重复访问供应商；余额不足暂停时也照做", async () => {
  const service = new GuaikeiService({ root, request: vi.fn(async () => ({ errcode: 77 })), ready: () => true });
  const rejected = await service.submit(7, { platform: "wechat", operation: "search", query: "AI", limit: 20 }, "auto-r", 300);
  expect(rejected.status).toBe("failed");
  const ledger = vi.fn(async () => ({ rows: [], complete: true }));
  const automation = new GuaikeiAutomation({ root, service, ledger, autoRelease: true, balance: async () => ({ lowBalance: true }) });
  const settings = (await automation.settings()).settings;
  settings.enabled = true;
  await automation.save(7, settings);
  const now = Date.now();
  await automation.tick(now);
  expect(ledger).toHaveBeenCalledTimes(1);
  expect((await service.get(7, rejected.id)).actualCents).toBe(0);
  await automation.tick(now + 60_000);
  await automation.tick(now + 5 * 3600_000);
  expect(ledger).toHaveBeenCalledTimes(1); // 已无候选，且在 6 小时间隔内
});
it("非线上实例（默认）不自动动台账", async () => {
  const service = new GuaikeiService({ root, request: vi.fn(async () => ({ errcode: 77 })), ready: () => true });
  const rejected = await service.submit(7, { platform: "wechat", operation: "search", query: "AI", limit: 20 }, "auto-r2", 300);
  const ledger = vi.fn(async () => ({ rows: [], complete: true }));
  const automation = new GuaikeiAutomation({ root, service, ledger });
  const settings = (await automation.settings()).settings; settings.enabled = true; await automation.save(7, settings);
  await automation.tick();
  expect(ledger).not.toHaveBeenCalled();
  expect((await service.get(7, rejected.id)).actualCents).toBeNull();
});

it("台账写满导致提交失败：轮次记下真正原因（令牌隐藏）、原文案不变、日志可见", async () => {
  vi.stubEnv("GUAIKEI_API_TOKEN", "tok-secret-123");
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const service = { pending: vi.fn(async () => []), poll: vi.fn(), quote: vi.fn(async () => ({ reservedCents: 10 })),
    submit: vi.fn(async () => { throw Error("采集台账已达容量上限（10000/10000 笔，均为进行中或 20 天内的任务），暂停新增采集\n令牌 tok-secret-123"); }) };
  const automation = new GuaikeiAutomation({ root, service: service as any, balance: async () => ({ lowBalance: false }) });
  const settings = (await automation.settings()).settings;
  settings.enabled = true;
  for (const platform of Object.keys(settings.platforms) as (keyof typeof settings.platforms)[]) settings.platforms[platform].enabled = false;
  Object.assign(settings.platforms.tiktok, { enabled: true, mode: "hourly" });
  await automation.save(7, settings);
  await automation.tick(Date.parse("2026-11-28T16:00:30Z"));
  const run = (await automation.settings()).runs[0];
  expect(run).toMatchObject({ platform: "tiktok", status: "failed", error: "采集未能继续；保留原任务，不自动重投", reason: "每小时补采" });
  expect(run.failureReason).toContain("采集台账已达容量上限");
  expect(run.failureReason).toContain("[已隐藏]");
  expect(run.failureReason).not.toContain("tok-secret-123");
  expect(run.failureReason).not.toContain("\n");
  const status = await automation.status();
  expect(status.runs[0]).toMatchObject({ status: "failed", reason: run.failureReason });
  expect(warn.mock.calls.some(c => String(c[0]).startsWith(`[guaikei] 自动采集轮次失败 ${run.id}：采集台账已达容量上限`))).toBe(true);
  expect(warn.mock.calls.some(c => String(c[0]).includes("tok-secret-123"))).toBe(false);
  warn.mockRestore();
});
it("公共池忽略 16 天前的轮次，每个 owner 只批量加载一次，顺序不变，缺失任务略过", async () => {
  const { defaultGuaikeiSettings } = await import("../../../shared/guaikei");
  const request = { platform: "wechat", operation: "search", query: "美食", limit: 20 };
  const now = Date.parse("2026-12-01T00:00:00Z"), at = (d: number) => new Date(now - d * 86400_000).toISOString();
  const runs = [
    { id: "ancient", owner: 7, platform: "wechat", reason: "定时", at: at(17), requests: [request], jobIds: ["a0"], status: "submitted" },
    { id: "r1", owner: 7, platform: "wechat", reason: "定时", at: at(10), requests: [request, request], jobIds: ["a1", "a2", "gone"], status: "submitted" },
    { id: "r2", owner: 8, platform: "wechat", reason: "定时", at: at(5), requests: [request], jobIds: ["b1"], status: "submitted" },
    { id: "r3", owner: 7, platform: "wechat", reason: "定时", at: at(1), requests: [request], jobIds: ["a3"], status: "submitted" },
  ];
  await fs.writeFile(path.join(root, "automation.json"), JSON.stringify({ version: 1, owner: 7, settings: defaultGuaikeiSettings(), slots: {}, cursors: {}, lastAt: {}, native: {}, runs }));
  const runOf: Record<string, [string, number]> = { a0: ["ancient", 0], a1: ["r1", 0], a2: ["r1", 1], b1: ["r2", 0], a3: ["r3", 0] };
  const load = vi.fn(async (owner: number, ids: string[]) => ids.filter(id => runOf[id]).map(id => ({ id, owner, status: "completed", input: request,
    requestId: createHash("sha256").update(`${runOf[id][0]}:${runOf[id][1]}`).digest("hex") } as any)));
  const jobs = await new GuaikeiAutomation({ root }).publicJobs(load, now);
  expect(jobs.map(j => j.id)).toEqual(["a3", "b1", "a1", "a2"]);
  expect(load).toHaveBeenCalledTimes(2);
  expect(load.mock.calls.map(c => c[0]).sort()).toEqual([7, 8]);
  expect(load.mock.calls.flatMap(c => c[1])).not.toContain("a0");
});
it("status() 返回最近 10 轮（报告轮次与「未发起」记录不挤掉定时轮次）、新的在前，只有失败轮次带原因；旧记录没有原因字段也可读", async () => {
  const { defaultGuaikeiSettings } = await import("../../../shared/guaikei");
  const settings = defaultGuaikeiSettings(); settings.enabled = true;
  const runs = Array.from({ length: 12 }, (_, i) => ({ id: `run${i}`, owner: 7, platform: i % 2 ? "tiktok" : "wechat", reason: "定时",
    at: new Date(Date.parse("2026-11-30T00:00:00Z") + i * 3600_000).toISOString(), requests: [], jobIds: Array(i).fill("x"),
    status: i === 11 ? "failed" : i === 10 ? "failed" : "submitted", ...(i === 11 ? { error: "采集未能继续；保留原任务，不自动重投", failureReason: "台账满" } : {}) }));
  await fs.writeFile(path.join(root, "automation.json"), JSON.stringify({ version: 1, owner: 7, settings, slots: {}, cursors: {}, lastAt: {}, native: {}, runs }));
  const status = await new GuaikeiAutomation({ root }).status();
  expect(status.enabled).toBe(true); expect(status.owner).toBe(true);
  expect(status.runs.map(r => r.id)).toEqual(["run11", "run10", "run9", "run8", "run7", "run6", "run5", "run4", "run3", "run2"]);
  expect(status.runs[0]).toEqual({ id: "run11", platform: "tiktok", at: runs[11].at, status: "failed", jobs: 11, reason: "台账满", trigger: "定时", note: null });
  expect(status.runs[1].reason).toBeNull(); expect(status.runs[2].reason).toBeNull();
  expect((await new GuaikeiAutomation({ root: path.join(root, "empty") }).status())).toEqual({ enabled: false, owner: false, runs: [] });
});
