import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ get: vi.fn(), publicJobs: vi.fn(), create: vi.fn(), existing: vi.fn(), deduct: vi.fn(), refund: vi.fn(), refundDeduct: vi.fn(), ledger: vi.fn(), llm: vi.fn(), store: vi.fn(),
  claim: vi.fn(), start: vi.fn(), pollRun: vi.fn(), record: vi.fn(), getMany: vi.fn() }));
// 领取的真实返回是 { run, round, created }（round = 实际等待的那一轮，同平台共用时是先发起的那一轮）；用例只给 run 时 round 就是它自己。
vi.mock("./growth/guaikei/automation", async original => ({ ...await original<Record<string, unknown>>(),
  guaikeiAutomation:{publicJobs:m.publicJobs, claimReportRun:async (...args:any[]) => { const r:any = await m.claim(...args); return r?.run && !r.round ? { ...r, round: r.run } : r; },
    startReportRun:m.start, pollReportRun:m.pollRun, reportRun:vi.fn(), recordReportOutcome:m.record},
  guaikeiFailureReason:(e:any)=>String(e?.message ?? e)}));
vi.mock("./growth/guaikei/service", () => ({ guaikeiService: { get: m.get, getMany: m.getMany } }));
vi.mock("./credits", async original => ({ ...await original<Record<string, unknown>>(), deductCreditsAmount: m.deduct, refundCreditsForDeductAmount: m.refundDeduct }));
vi.mock("./jobs/repository", async original => ({ ...await original<Record<string, unknown>>(), createJob: m.create, getJobById: m.existing }));
vi.mock("./services/paidJobLedger", async original => ({ ...await original<Record<string, unknown>>(), registerActiveJob: m.ledger, refundCreditsOnFailure: m.refund }));
vi.mock("./growth/trendStore", async original => ({ ...await original<Record<string, unknown>>(), readTrendStoreForPlatforms: m.store }));
vi.mock("./services/visualReportDeepSeek",()=>({runVisualReportDeepSeek:m.llm}));
vi.mock("./services/platformOfficialCampaigns", async original => ({ ...await original<Record<string, unknown>>(), ensureOfficialCampaignSeedsLoaded: vi.fn(), listOfficialCampaignLinesForReport: async () => ({ globalTrafficSupport: [], topicExamples: [], byPlatform: {} }) }));
import { appRouter } from "./routers";
const jobId = "11111111-1111-4111-8111-111111111111";
const input = { windowDays: "7" as const, theme: "light" as const, platforms: ["xiaohongshu" as const], billingRequestId: "guaikei-trend-integration", externalEvidenceRefs: [{ jobId, itemIds: ["paid-a"] }] };
const externalJob = { id: jobId, owner: 7, status: "completed", input: { platform: "xiaohongshu", operation: "search", query: "AI", limit: 20 }, updatedAt: "2026-11-04T13:00:00Z", items: [{ id: "paid-a", platform: "xiaohongshu", title: "外部AI工作流案例", description: "完整的外部资料", publishedAt: "2026-11-03T08:00:00Z", url: "https://example.com/a", author: "测试作者", authorId: "a", likes: 9, comments: null, shares: null, views: null }] };
const editorialFor=(sources:any[])=>({
 insights:[{title:"一",detail:"具体内容"},{title:"二",detail:"另一个内容"}],
 themes:[{primary:"一",secondary:["子"]},{primary:"二",secondary:["子"]}],
 examples:sources.slice(0,8).map(s=>({id:s.id,title:s.title,description:"事实",angle:"切口",structure:"建议",adaptation:"建议应用"})),
 audiences:[{name:"一",need:"一",direction:"一"},{name:"二",need:"二",direction:"二"}],
 suggestions:Array.from({length:8},(_,i)=>({title:`选题${i}`,detail:"具体执行方向"})),assignments:sources.map(s=>({id:s.id,topic:"主题"})),
});
const caller = (extra = {}) => appRouter.createCaller({ user: { id: 7, role: "admin" }, clientDisconnected: new AbortController().signal, ...extra } as any);
beforeEach(() => {
  vi.clearAllMocks(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-11-04T13:00:00Z"));
  m.publicJobs.mockResolvedValue([]);
  // 默认：采集未开启（与今天行为一致）；报告采集相关用例各自覆盖。
  m.claim.mockResolvedValue({ run: { id: "report:default:xiaohongshu", owner: 7, platform: "xiaohongshu", reason: "趋势报告生成时采集", at: new Date().toISOString(), requests: [], jobIds: [],
    status: "skipped", reportId: "default", failureReason: "自动付费采集总开关未开启，本次未发起", refusal: "disabled" }, created: true });
  m.start.mockResolvedValue(undefined); m.pollRun.mockResolvedValue(undefined); m.record.mockResolvedValue(undefined); m.getMany.mockResolvedValue([]);
  m.existing.mockResolvedValue(null); m.create.mockResolvedValue(undefined);
  m.deduct.mockImplementation(async (_user, cost) => ({ cost, source: "personal", alreadyCharged: false }));
  m.refundDeduct.mockResolvedValue({ refunded: true });
  m.refund.mockResolvedValue({ refunded: true });
  m.get.mockResolvedValue(structuredClone(externalJob));
  m.store.mockResolvedValue({ collections: { xiaohongshu: { items: [
    { id: "native-a", author:"原库作者",title: "原库内容", publishedAt: "2026-11-03T08:00:00Z", industryLabels: ["知识观点"] },
    { id: "native-b", title: "原库旧窗", publishedAt: "2026-10-23T08:00:00Z", industryLabels: ["知识观点"] },
  ] } } });
  m.llm.mockImplementation(async (args:any)=>({engine:"openrouter_deepseek",modelName:"deepseek/deepseek-v4.1-flash-1017",attempt:1,parsed:{insightSummary:[],trackGrowth:[],platformDetails:[],concreteReport:editorialFor(args.reportContract.concreteSources)}}));
});
afterEach(() => vi.useRealTimers());
it("真实入队入口先校验归属，再扣费并持久化快照和引用", async () => {
  await caller().mvAnalysis.enqueueVisualReport(input);
  expect(m.get).toHaveBeenCalledWith(7, jobId);
  expect(m.get.mock.invocationCallOrder[0]).toBeLessThan(m.deduct.mock.invocationCallOrder[0]);
  const saved = m.create.mock.calls[0][0].input;
  expect(saved.params.externalEvidenceRefs).toEqual(input.externalEvidenceRefs);
  expect(saved.externalEvidenceSnapshot.items[0].description).toBe("完整的外部资料");
  expect(m.deduct).toHaveBeenCalledTimes(1); expect(m.llm).not.toHaveBeenCalled();
});
it("作品过期不扣费不建单", async () => {
  const old = structuredClone(externalJob); old.items[0].publishedAt = "2025-01-01T00:00:00Z"; m.get.mockResolvedValue(old);
  await expect(caller().mvAnalysis.enqueueVisualReport(input)).rejects.toThrow("时间范围");
  expect(m.deduct).not.toHaveBeenCalled(); expect(m.create).not.toHaveBeenCalled();
});
it("工作机使用冻结证据，原库与外部内容同进模型，增长不计补采", async () => {
  await caller().mvAnalysis.enqueueVisualReport(input);
  const snapshot = JSON.parse(JSON.stringify(m.create.mock.calls[0][0].input.externalEvidenceSnapshot));
  m.get.mockRejectedValue(new Error("工作机没有正式机采集卷")); m.get.mockClear(); m.deduct.mockClear();
  const result = await caller({ prepaidPlatformTrendJobId: "test-job", platformTrendExternalEvidence: snapshot }).mvAnalysis.generateVisualReport(input);
  const payload = JSON.parse(m.llm.mock.calls[0][0].userPrompt.split("\n\n")[0]);
  expect(payload.sources.map((s:any)=>s.title)).toEqual(["外部AI工作流案例", "原库内容"]);
  expect(payload.sources[0].description).toBe("完整的外部资料");
  expect(payload.growthHints).toEqual({});
  expect(result.report?.externalEvidenceAudit?.usedItems).toEqual([{ jobId, id: "paid-a" }]);
  expect(m.get).not.toHaveBeenCalled(); expect(m.deduct).not.toHaveBeenCalled();
});
it("同任务恢复直接复用，不重新读取外部任务或扣费", async () => {
  m.existing.mockResolvedValue({ id: "saved", userId: "7", status: "succeeded" });
  await caller().mvAnalysis.enqueueVisualReport(input);
  expect(m.get).not.toHaveBeenCalled(); expect(m.deduct).not.toHaveBeenCalled();
});
it("建单失败沿原账本退回报告积分，不重新采集", async () => {
  m.create.mockRejectedValue(new Error("模拟写入失败"));
  await expect(caller().mvAnalysis.enqueueVisualReport(input)).rejects.toThrow("模拟写入失败");
  expect(m.refund).toHaveBeenCalledTimes(1); expect(m.llm).not.toHaveBeenCalled();
});

it("抖音真实作品参与内容分析，旧漫剧分类不再传给模型或报告", async () => {
  m.store.mockResolvedValue({ collections: { douyin: { items: [{id:"d2",title:"另一抖音作品",author:"另一作者",publishedAt:"2026-11-03T08:00:00Z"},{ id: "d1",author:"抖音作者", title: "抖音真实作品", publishedAt: "2026-11-03T08:00:00Z", isDrama: true, dramaKind: "ai_manhua", dramaInfo: { mixName: "不准的旧分类" } }] } } });
  const result = await caller().mvAnalysis.generateVisualReport({ ...input, platforms: ["douyin"], externalEvidenceRefs: [] });
  const payload = JSON.parse(m.llm.mock.calls[0][0].userPrompt.split("\n\n")[0]);
  expect(payload.sources.map((s:any)=>s.title)).toContain("抖音真实作品");
  expect(JSON.stringify(payload)).not.toContain("不准的旧分类");
  expect(payload.sources[0]).not.toHaveProperty("dramaRising");
  expect(result.report?.aiManhuaRising).toBeNull();
});

it("具体报告从冻结双作品经真实assembler回填作者和比例；坏来源不能作为成功结果",async()=>{
 m.store.mockResolvedValue({collections:{}});
 const second={...externalJob.items[0],id:"paid-b",author:"第二作者",likes:27};
 const snapshot={owner:7,anchorMs:Date.now(),windowDays:7,platforms:["xiaohongshu"],items:[externalJob.items[0],second].map(item=>({...item,reportPlatform:"xiaohongshu",jobId,query:"生活",collectedAt:externalJob.updatedAt}))};
 const editorial={insights:[{title:"一",detail:"一"},{title:"二",detail:"二"}],themes:[{primary:"一",secondary:["子"]},{primary:"二",secondary:["子"]}],examples:snapshot.items.map(s=>({id:s.id,title:"概述",description:"文案",angle:"角度",structure:"建议",adaptation:"应用"})),audiences:[{name:"一",need:"一",direction:"一"},{name:"二",need:"二",direction:"二"}],suggestions:Array.from({length:8},(_,i)=>({title:`选题${i}`,detail:"具体执行"})),assignments:snapshot.items.map(s=>({id:s.id,topic:"生活"}))};
 m.llm.mockResolvedValue({engine:"test",modelName:"test",attempt:1,parsed:{insightSummary:[],trackGrowth:[],platformDetails:[],concreteReport:editorial}});
 const result=await caller({prepaidPlatformTrendJobId:"test-job",platformTrendExternalEvidence:snapshot}).mvAnalysis.generateVisualReport(input);
 expect(result.success).toBe(true);expect(result.report?.concreteReport?.examples.map((e:any)=>e.author)).toEqual(["测试作者","第二作者"]);
 expect(result.report?.concreteReport?.metrics?.map((e:any)=>e.rate)).toEqual([]);
 expect(m.llm.mock.calls[0][0].reportContract.concreteSources).toHaveLength(2);
 const prompts=m.llm.mock.calls[0][0];
 const payload=JSON.parse(prompts.userPrompt);
 expect(payload.sources.map((s:any)=>s.id)).toEqual(["paid-b","paid-a"]);
 expect(payload.outputShape.concreteReport.assignments.map((s:any)=>s.id)).toEqual(["paid-b","paid-a"]);
 expect(prompts.systemPrompt).toContain("insights和suggestions每条必须同时有title与detail");
 expect(prompts.systemPrompt).not.toContain("现金奖励任务，每个平台至少");

 editorial.examples[0].id="unknown";
 const bad=await caller({prepaidPlatformTrendJobId:"test-job",platformTrendExternalEvidence:snapshot}).mvAnalysis.generateVisualReport(input);
 expect(bad.success).toBe(false);expect(bad.report).toBeNull();if (!bad.success) expect(bad.error).toContain("来源");
});


it.each([["3",50],["7",80],["15",120]] as const)("近%s天入队扣%s积分并登记原额",async(windowDays,cost)=>{
 await caller().mvAnalysis.enqueueVisualReport({...input,windowDays});
 expect(m.deduct).toHaveBeenCalledWith(7,cost,"platformTrend",expect.any(String),expect.any(Object));
 expect(m.ledger).toHaveBeenCalledWith(expect.objectContaining({creditsBilled:cost,deduct:expect.objectContaining({cost})}));
});
it("已有已付任务恢复不会按新价再次扣费",async()=>{
 m.existing.mockResolvedValue({userId:"7",status:"running"});
 await caller().mvAnalysis.enqueueVisualReport({...input,windowDays:"15"});
 expect(m.deduct).not.toHaveBeenCalled(); expect(m.create).not.toHaveBeenCalled();
});
it.each([["3",50],["7",80],["15",120]] as const)("近%s天直接生成失败按实扣%s退款",async(windowDays,cost)=>{
 m.llm.mockRejectedValue(new Error("测试模型失败"));
 await caller().mvAnalysis.generateVisualReport({...input,windowDays});
 expect(m.deduct).toHaveBeenCalledWith(7,cost,"platformTrend",expect.any(String),expect.any(Object));
 expect(m.refundDeduct.mock.calls[0][2]).toEqual(expect.objectContaining({cost}));
});
it("已预付旧任务由worker执行不再次按新价扣费",async()=>{
 await caller({prepaidPlatformTrendJobId:"old-paid-job"}).mvAnalysis.generateVisualReport({...input,windowDays:"15"});
 expect(m.deduct).not.toHaveBeenCalled();
});

it("B站原库真实案例进入模型输入并由assembler回填作者与话题占比",async()=>{
 const native=[{id:"BV-one",title:"真实硬件测试",author:"硬件作者",publishedAt:"2026-11-02T08:00:00Z",views:200000},{id:"BV-two",title:"真实美食实验",author:"美食作者",publishedAt:"2026-11-01T08:00:00Z",views:100000}];
 m.store.mockResolvedValue({collections:{bilibili:{items:native}}});
 const editorial={insights:[{title:"一",detail:"一"},{title:"二",detail:"二"}],themes:[{primary:"一",secondary:["子"]},{primary:"二",secondary:["子"]}],examples:native.map(s=>({id:s.id,title:s.title,description:"采集标题",angle:"切口",structure:"编辑建议",adaptation:"应用"})),audiences:[{name:"一",need:"一",direction:"一"},{name:"二",need:"二",direction:"二"}],suggestions:Array.from({length:8},(_,i)=>({title:`选题${i}`,detail:"具体执行"})),assignments:native.map(s=>({id:s.id,topic:s.id}))};
 m.llm.mockResolvedValue({engine:"test",modelName:"test",attempt:1,parsed:{insightSummary:[],trackGrowth:[],platformDetails:[],concreteReport:editorial}});
 const result=await caller().mvAnalysis.generateVisualReport({...input,platforms:["bilibili"],externalEvidenceRefs:[]});
 expect(result.success).toBe(true);expect(result.report?.concreteReport?.examples.map(e=>e.author)).toEqual(["硬件作者","美食作者"]);
 expect(result.report?.concreteReport?.metricKind).toBe("none");expect(result.report?.concreteReport?.metrics?.map(m=>m.rate)).toEqual([]);
 const payload=JSON.parse(m.llm.mock.calls[0][0].userPrompt.split("\n")[0]);
 expect(m.llm.mock.calls[0][0].systemPrompt).toContain("examples的id也只选sources中的id");
 expect(payload.sources).toHaveLength(2);expect(payload.sources[0].author).toBe("硬件作者");
 expect(m.llm.mock.calls[0][0].reportContract.concreteSources).toHaveLength(2);

});
// 站长 2026-11-29：可核对作品不足时不再整单失败（小红书近 7 天报告因此每次失败），改出一般趋势报告；缺字段的作品仍不会被包装成案例。
it("缺真实作者或发布时间时不出案例报告，改出一般趋势报告",async()=>{
 m.store.mockResolvedValue({collections:{bilibili:{items:[{id:"BV-one",title:"旧作品",author:"作者",observedAt:"2026-11-03T08:00:00Z"}]}}});
 m.llm.mockImplementation(async()=>({engine:"openrouter_deepseek",modelName:"deepseek/deepseek-v4.1-flash-1017",attempt:1,parsed:{insightSummary:[],trackGrowth:[],platformDetails:[]}}));
 const result:any=await caller().mvAnalysis.generateVisualReport({...input,platforms:["bilibili"],externalEvidenceRefs:[]});
 expect(m.llm).toHaveBeenCalledTimes(1);
 expect(m.llm.mock.calls[0][0].reportContract.concreteSources).toBeUndefined();
 expect(JSON.stringify(result)).not.toContain('"concreteReport":{');
});
it("窗口内完全没有样本时仍然失败，不发起模型、不出空报告",async()=>{
 m.store.mockResolvedValue({collections:{bilibili:{items:[]}}});
 await expect(caller().mvAnalysis.generateVisualReport({...input,platforms:["bilibili"],externalEvidenceRefs:[]})).rejects.toThrow("没有可用的平台样本");
 expect(m.llm).not.toHaveBeenCalled();
});

it("普通用户入队前冻结公共作品，私有任务不读取；空视频号公共池不扣费",async()=>{
 m.publicJobs.mockResolvedValue([externalJob]);
 await caller({user:{id:99,role:"user"}}).mvAnalysis.enqueueVisualReport({...input,externalEvidenceRefs:[]});
 const saved=m.create.mock.calls[0][0].input.externalEvidenceSnapshot;
 expect(saved.owner).toBe(99);expect(saved.items[0].id).toBe("paid-a");expect(m.get).not.toHaveBeenCalled();
 expect(m.publicJobs.mock.invocationCallOrder[0]).toBeLessThan(m.deduct.mock.invocationCallOrder[0]);
 m.deduct.mockClear();m.create.mockClear();m.publicJobs.mockResolvedValue([]);
 await expect(caller({user:{id:99,role:"user"}}).mvAnalysis.enqueueVisualReport({...input,platforms:["weixin_channels"],externalEvidenceRefs:[]})).rejects.toThrow("未扣费");
 expect(m.deduct).not.toHaveBeenCalled();expect(m.create).not.toHaveBeenCalled();
});

// ── 站长 2026-12-01：管理员生成报告时为报告采集一轮，并有界等待 ──────────────────────────────
describe("管理员生成趋势报告时采集", () => {
 const freshJobId = "22222222-2222-4222-8222-222222222222";
 const reportInput = { ...input, externalEvidenceRefs: [] as typeof input.externalEvidenceRefs };
 const runFor = (status: "claimed" | "submitted" | "failed" | "skipped", extra: Record<string, unknown> = {}) => ({ id: "report:x:xiaohongshu", owner: 7, platform: "xiaohongshu", reason: "趋势报告生成时采集",
   at: new Date().toISOString(), requests: [], jobIds: status === "claimed" ? [] : [freshJobId], status, reportId: "x", ...extra });
 const freshJob = { ...externalJob, id: freshJobId, items: [{ ...externalJob.items[0], id: "fresh-1", title: "报告前新采作品" }] };
 const oldJob = { ...externalJob, id: "33333333-3333-4333-8333-333333333333", items: [{ ...externalJob.items[0], id: "old-1", title: "已有资料", likes: 999999 }] };

 it("管理员第一次请求：发起采集并回「采集中」，不冻结、不扣费、不建单；每个支持的平台恰好领取一轮", async () => {
  m.claim.mockResolvedValue({ run: runFor("claimed"), created: true });
  const r = await caller().mvAnalysis.enqueueVisualReport(reportInput);
  expect(r).toMatchObject({ status: "collecting", jobId: expect.stringMatching(/^trend_7_/) });
  expect((r as any).waitRemainingMs).toBeGreaterThan(0);
  expect(m.claim).toHaveBeenCalledTimes(1); expect(m.claim).toHaveBeenCalledWith(r.jobId, "xiaohongshu", expect.any(Number));
  expect(m.start).toHaveBeenCalledTimes(1);
  expect(m.publicJobs).not.toHaveBeenCalled(); expect(m.deduct).not.toHaveBeenCalled(); expect(m.create).not.toHaveBeenCalled();
 });
 it("视频号报告映射到采集侧 wechat；B 站不采集、行为同今天", async () => {
  m.claim.mockResolvedValue({ run: runFor("claimed"), created: true });
  await caller().mvAnalysis.enqueueVisualReport({ ...reportInput, platforms: ["weixin_channels"] });
  expect(m.claim.mock.calls[0][1]).toBe("wechat");
  m.claim.mockClear(); m.store.mockResolvedValue({ collections: {} });
  await caller().mvAnalysis.enqueueVisualReport({ ...reportInput, platforms: ["bilibili"], billingRequestId: "bilibili-request-1" });
  expect(m.claim).not.toHaveBeenCalled(); expect(m.deduct).toHaveBeenCalledTimes(1);
  expect(m.create.mock.calls[0][0].input.externalEvidenceSnapshot.collection).toBeUndefined();
 });
 it("非管理员从不发起采集，照今天冻结、扣费、建单", async () => {
  m.publicJobs.mockResolvedValue([oldJob]);
  const r = await caller({ user: { id: 99, role: "user" } }).mvAnalysis.enqueueVisualReport(reportInput);
  expect(r.status).toBe("queued"); expect(m.claim).not.toHaveBeenCalled(); expect(m.start).not.toHaveBeenCalled();
  expect(m.deduct).toHaveBeenCalledTimes(1); expect(m.create.mock.calls[0][0].input.externalEvidenceSnapshot.collection).toBeUndefined();
 });
 it("等到了：新作品进冻结快照并排在前面，扣费一次、金额不变；结局写回轮次", async () => {
  m.claim.mockResolvedValue({ run: runFor("submitted"), created: false });
  m.getMany.mockResolvedValue([{ id: freshJobId, status: "completed" }]);
  m.publicJobs.mockResolvedValue([oldJob, freshJob]);
  const r = await caller().mvAnalysis.enqueueVisualReport(reportInput);
  expect(r.status).toBe("queued");
  const snap = m.create.mock.calls[0][0].input.externalEvidenceSnapshot;
  expect(snap.items.map((i: any) => i.id)).toEqual(["fresh-1", "old-1"]);
  expect(snap.collection).toMatchObject({ note: null, platforms: [{ reportPlatform: "xiaohongshu", status: "fresh", freshIncluded: 1 }] });
  expect(m.deduct).toHaveBeenCalledTimes(1); expect(m.deduct).toHaveBeenCalledWith(7, 80, "platformTrend", expect.any(String), expect.any(Object));
  await vi.waitFor(() => expect(m.record).toHaveBeenCalledWith("report:x:xiaohongshu", expect.stringContaining("已等到")));
  // 工作机生成：报告里没有补充说明
  const result: any = await caller({ prepaidPlatformTrendJobId: "t", platformTrendExternalEvidence: JSON.parse(JSON.stringify(snap)) }).mvAnalysis.generateVisualReport(reportInput);
  expect(result.report.externalCollectionNote).toBeNull();
 });
 it("等待中：任务未结案且未到时限 → 仍回「采集中」，并直接查询原任务", async () => {
  m.claim.mockResolvedValue({ run: runFor("submitted"), created: false });
  m.getMany.mockResolvedValue([{ id: freshJobId, status: "pending" }]);
  const r = await caller().mvAnalysis.enqueueVisualReport(reportInput);
  expect(r.status).toBe("collecting"); expect(m.pollRun).toHaveBeenCalledWith("report:x:xiaohongshu"); expect(m.deduct).not.toHaveBeenCalled();
 });
 it("超时：用已有资料出报告，报告里有白话说明，扣费与不采集时完全相同", async () => {
  vi.stubEnv("GUAIKEI_REPORT_COLLECT_WAIT_MS", "180000");
  m.claim.mockResolvedValue({ run: runFor("submitted", { at: new Date(Date.now() - 181_000).toISOString() }), created: false });
  m.getMany.mockResolvedValue([{ id: freshJobId, status: "pending" }]);
  m.publicJobs.mockResolvedValue([oldJob]);
  const r = await caller().mvAnalysis.enqueueVisualReport(reportInput);
  expect(r.status).toBe("queued");
  const snap = m.create.mock.calls[0][0].input.externalEvidenceSnapshot;
  expect(snap.items.map((i: any) => i.id)).toEqual(["old-1"]);
  // 快照随任务回到浏览器：只留白话分类；原文写回轮次（管理员在调试面板看）。
  expect(snap.collection.platforms[0]).toMatchObject({ status: "timeout", reason: "等待时限内未完成" });
  await vi.waitFor(() => expect(m.record).toHaveBeenCalledWith("report:x:xiaohongshu", expect.stringContaining("等待 180 秒仍未完成")));
  expect(snap.collection.note).toContain("约 3 分钟内未完成");
  expect(m.deduct).toHaveBeenCalledWith(7, 80, "platformTrend", expect.any(String), expect.any(Object));
  const result: any = await caller({ prepaidPlatformTrendJobId: "t", platformTrendExternalEvidence: JSON.parse(JSON.stringify(snap)) }).mvAnalysis.generateVisualReport(reportInput);
  expect(result.report.externalCollectionNote).toBe(snap.collection.note);
  expect(result.report.externalCollectionNote).not.toMatch(/GUAIKEI|供应商|Token|GLM|DeepSeek/i);
  vi.unstubAllEnvs();
 });
 it.each([
  ["预算", { run: runFor("failed", { failureReason: "达到采集预算，禁止新增请求" }), created: false }, "外部采集额度已用完"],
  ["台账容量", { run: runFor("failed", { failureReason: "采集台账已达容量上限（10000/10000 笔）" }), created: false }, "外部采集记录已满"],
  ["余额", { run: runFor("failed", { failureReason: "供应商余额低于低余额线，本轮未提交" }), created: false }, "外部采集账户余额不足"],
  ["未配置", { run: runFor("failed", { failureReason: "Fly尚未配置GUAIKEI_API_TOKEN" }), created: false }, "外部采集尚未配置"],
  ["总开关关闭", { run: runFor("skipped", { jobIds: [], failureReason: "自动付费采集总开关未开启，本次未发起", refusal: "disabled" }), created: true }, "外部内容补充当前未开启"],
  ["平台仅手动", { run: runFor("skipped", { jobIds: [], failureReason: "该平台设为仅手动采集，本次未发起", refusal: "disabled" }), created: true }, "外部内容补充当前未开启"],
  ["未配置所属管理员", { run: runFor("skipped", { owner: 0, jobIds: [], failureReason: "外部采集尚未保存配置（没有所属管理员账号），本次未发起", refusal: "unconfigured" }), created: true }, "外部内容补充尚未配置"],
 ] as const)("被拒（%s）：报告照常入队、说明与原因入快照、扣费不变", async (_name, claim, phrase) => {
  m.claim.mockResolvedValue(claim);
  m.publicJobs.mockResolvedValue([oldJob]);
  const r = await caller().mvAnalysis.enqueueVisualReport(reportInput);
  expect(r.status).toBe("queued");
  const snap = m.create.mock.calls[0][0].input.externalEvidenceSnapshot;
  expect(snap.items.map((i: any) => i.id)).toEqual(["old-1"]);
  expect(snap.collection.note).toContain(phrase);
  expect(snap.collection.platforms[0].reason).toBeTruthy();
  expect(m.deduct).toHaveBeenCalledTimes(1); expect(m.deduct).toHaveBeenCalledWith(7, 80, "platformTrend", expect.any(String), expect.any(Object));
  expect(m.ledger).toHaveBeenCalledWith(expect.objectContaining({ creditsBilled: 80 }));
 });
 it("重复提交同一报告：已建单直接复用，不再领取采集、不再扣费", async () => {
  m.existing.mockResolvedValue({ id: "saved", userId: "7", status: "running" });
  await caller().mvAnalysis.enqueueVisualReport(reportInput);
  await caller().mvAnalysis.enqueueVisualReport(reportInput);
  expect(m.claim).not.toHaveBeenCalled(); expect(m.deduct).not.toHaveBeenCalled();
 });
 it("同一请求号的多次「采集中」调用都落在同一报告 id 上（领取幂等由调度台账保证）", async () => {
  m.claim.mockResolvedValueOnce({ run: runFor("claimed"), created: true }).mockResolvedValue({ run: runFor("claimed"), created: false });
  const a = await caller().mvAnalysis.enqueueVisualReport(reportInput);
  const b = await caller().mvAnalysis.enqueueVisualReport(reportInput);
  expect(a.jobId).toBe(b.jobId); expect(m.claim.mock.calls.map(c => c[0])).toEqual([a.jobId, a.jobId]);
  expect(m.deduct).not.toHaveBeenCalled();
 });
 it("视频号：补充没等到且已有资料不足两篇 → 原规则不变，不扣费、不建单，错误里说明原因", async () => {
  m.claim.mockResolvedValue({ run: runFor("failed", { failureReason: "达到采集预算，禁止新增请求" }), created: false });
  m.publicJobs.mockResolvedValue([]);
  await expect(caller().mvAnalysis.enqueueVisualReport({ ...reportInput, platforms: ["weixin_channels"] })).rejects.toThrow(/未扣费（视频号：本次未能补充最新外部内容（外部采集额度已用完）/);
  expect(m.deduct).not.toHaveBeenCalled(); expect(m.create).not.toHaveBeenCalled();
 });
 it("调度台账读坏也不影响报告：按已有资料出报告并说明", async () => {
  m.claim.mockRejectedValue(new Error("调度台账损坏，已停止新增采集"));
  m.publicJobs.mockResolvedValue([oldJob]);
  const r = await caller().mvAnalysis.enqueueVisualReport(reportInput);
  expect(r.status).toBe("queued");
  expect(m.create.mock.calls[0][0].input.externalEvidenceSnapshot.collection.platforms[0]).toMatchObject({ status: "error", reason: "未能确认补充状态" });
  expect(m.deduct).toHaveBeenCalledTimes(1);
 });
 it("明确选了外部作品：照样为报告发起一轮（站长「每份报告都发起」），但不等待、快照只用所选作品、不附说明", async () => {
  m.claim.mockResolvedValue({ run: runFor("claimed"), created: true });
  const r = await caller().mvAnalysis.enqueueVisualReport(input);
  expect(r.status).toBe("queued");
  expect(m.claim).toHaveBeenCalledTimes(1); expect(m.start).toHaveBeenCalledTimes(1);
  expect(m.deduct).toHaveBeenCalledTimes(1);
  expect(m.create.mock.calls[0][0].input.externalEvidenceSnapshot.collection).toBeUndefined();
  await vi.waitFor(() => expect(m.record).toHaveBeenCalledWith("report:x:xiaohongshu", expect.stringContaining("所选外部作品")));
 });
 it("供应商在提交时拒绝（任务 failed）：按「被拒」说明，不说成「已等到」", async () => {
  m.claim.mockResolvedValue({ run: runFor("submitted"), created: false });
  m.getMany.mockResolvedValue([{ id: freshJobId, status: "failed", message: "供应商错误码77；费用未核实，预占保留" }]);
  m.publicJobs.mockResolvedValue([oldJob]);
  const r = await caller().mvAnalysis.enqueueVisualReport(reportInput);
  expect(r.status).toBe("queued");
  const snap = m.create.mock.calls[0][0].input.externalEvidenceSnapshot;
  expect(snap.collection.platforms[0]).toMatchObject({ status: "refused", reason: "外部采集提交未成功" });
  expect(JSON.stringify(snap)).not.toMatch(/错误码|供应商/);
  await vi.waitFor(() => expect(m.record).toHaveBeenCalledWith("report:x:xiaohongshu", expect.stringContaining("错误码77")));
  expect(snap.collection.note).toContain("外部采集提交未成功");
  expect(snap.collection.note).not.toMatch(/供应商|错误码/);
  expect(m.deduct).toHaveBeenCalledTimes(1);
 });
});

// 2026-12-01 审查应修-3：普通用户建单失败退分后，前台下一次点击用新请求号（见 platformVisualReportPersist.test.ts），服务端照常按新扣费键扣费。
it("普通用户：建单失败已退分 → 用新请求号重试，按新扣费键正常扣费、建单，不会命中旧扣费记录", async () => {
  const user = { id: 99, role: "user" };
  m.publicJobs.mockResolvedValue([externalJob]);
  m.create.mockRejectedValueOnce(new Error("模拟写入失败"));
  const first = { ...input, externalEvidenceRefs: [], billingRequestId: "user-request-first-0001" };
  await expect(caller({ user }).mvAnalysis.enqueueVisualReport(first)).rejects.toThrow("模拟写入失败");
  expect(m.refund).toHaveBeenCalledTimes(1);
  const second = { ...first, billingRequestId: "user-request-second-002" };
  const r = await caller({ user }).mvAnalysis.enqueueVisualReport(second);
  expect(r.status).toBe("queued");
  expect(m.claim).not.toHaveBeenCalled();
  expect(m.deduct.mock.calls.map(c => c[4].chargeKey)).toEqual(["platform-trend-job:99:user-request-first-0001", "platform-trend-job:99:user-request-second-002"]);
  expect(m.deduct.mock.calls[1][1]).toBe(m.deduct.mock.calls[0][1]);
  expect(m.create).toHaveBeenCalledTimes(2);
});
