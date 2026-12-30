import { buildMarketingPrompt, MARKETING_METHODS } from "../../shared/marketingSkills.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fictionalViralBlueprint } from "../../shared/viralCreation.fixture";
import { createPlatformExpandEvidenceJournal } from "./platformTopicExpandEvidence";
import { XHS_CONTENT_SKILL_ID } from "../../shared/xhsContentStrategy";
import { platformTopicShortlistItemSchema } from "../../shared/platformTopicShortlist";
const mock = vi.hoisted(() => ({ llm: vi.fn(), trends: vi.fn(), campaigns: vi.fn(), query: vi.fn() }));
vi.mock("../_core/llm.js", () => ({ invokeLLM: mock.llm, extractFirstChoicePlainText: (v: any) => typeof v === "string" ? v : v.choices?.[0]?.message?.content || "", isTransientLlmError: () => false }));
vi.mock("./platformSkillsService.js", () => ({ listAllPlatformSkillsForUser: async () => [{ id: "xhs-content-growth", defaultEnabled: false }, { id: "sales-copy", defaultEnabled: false }], composePlatformSkillsPromptBlock: () => "用户五份资料的方法" }));
vi.mock("../growth/trendShortlistQuery", () => ({ queryTrendShortlist: async (_root: string, platform: string, context: string, days: number) => { mock.query(platform, context, days); return (await mock.trends([platform]))[platform]; } }));
vi.mock("../growth/trendShortlistIndex", () => ({ readTrendShortlistIndex: async (_root: string, platform: string) => (await mock.trends([platform]))[platform], ensureTrendShortlistIndex: async () => {} }));
vi.mock("./platformOfficialCampaigns", () => ({ ensureOfficialCampaignSeedsLoaded: mock.campaigns, listOfficialCampaigns: async () => [], pickLinkedCampaignsForTopic: async () => [] }));
import { generatePlatformTopicShortlist, expandPlatformTopicPicks } from "./platformTopicShortlist";
const rawTopic = (i: number) => ({ title: `会议沟通练习方案${i}`, hookSketch: "开会时先确认问题。", conveyGoal: "给出具体可执行的沟通练习。", viralReason: "针对会议沟通中的具体困难，提供可操作的表达练习。", evidenceRefs: [{platform:"xiaohongshu",id:"xiaohongshu-sample"},{platform:"douyin",id:"douyin-sample"}], skillsUsed: [XHS_CONTENT_SKILL_ID], primaryLane: "default", formatHint: "图文", dedupeKey: `meeting${i}`, commentHook: "分享", viralScore: 80 });
const pick = platformTopicShortlistItemSchema.parse({ ...rawTopic(1), id: "fiction-topic" });
describe("爆款创作真实服务入口（模型和数据读取隔离）", () => {
 beforeEach(() => { vi.clearAllMocks(); mock.trends.mockImplementation(async ([platform]: string[]) => ({ [platform]: { items: [{ id: `${platform}-sample`, title: "会议沟通表达", url: "https://example.com/fictional-meeting", publishedAt: new Date(Date.now() - 86400000).toISOString(), likes: 20 }] } })); });
 it("2–3题真实调用带五资料方法和双平台Growth，保留出处", async () => {
  mock.llm.mockResolvedValue(JSON.stringify({ topics: [rawTopic(1), rawTopic(2), rawTopic(3)] }));
  const result = await generatePlatformTopicShortlist({ userId: 1, context: "职场沟通", count: 20, enabledSkillIds: [XHS_CONTENT_SKILL_ID], creationPlatforms: ["xiaohongshu", "douyin"] });
  expect(result.topics).toHaveLength(3);
  const request = mock.llm.mock.calls[0][0]; const input = JSON.parse(request.messages[1].content);
  expect(request.modelName).toBe("z-ai/glm-5.3-flashx"); expect(input.methodPlan.structureLibrary.length).toBe(6);
  expect(input.xhsGrowthEvidence.samples[0].id).toBe("xiaohongshu-sample"); expect(input.douyinGrowthEvidence.samples[0].id).toBe("douyin-sample");
  expect(result.topics[0].douyinGrowthEvidence?.samples[0].id).toBe("douyin-sample"); expect(mock.campaigns).not.toHaveBeenCalled();
 });
 it("选题适配依据完整通过模型归一化和共享契约，不在24字截断", async () => {
  const reason = "适配依据：人群（刚入职年轻人）×高频具体场景（会议被问进度），提供结论、事实和下一步三句表达，方便读者收藏后照着练习。";
  mock.llm.mockResolvedValue(JSON.stringify({ topics: [{ ...rawTopic(1), viralReason: reason }, rawTopic(2)] }));
  const result = await generatePlatformTopicShortlist({ userId: 1, context: "会议沟通", count: 2, enabledSkillIds: [XHS_CONTENT_SKILL_ID] });
  expect(result.topics[0].viralReason).toBe(reason);
  expect(platformTopicShortlistItemSchema.parse(result.topics[0]).viralReason).toBe(reason);
 });
 it("选题主说明与切口不在240及200字硬截断，后续共享契约保留结尾", async () => {
  const conveyGoal = "面对明确人群解决具体问题。".repeat(24) + "承接动作：关注看下一期的完整清单。";
  const hookSketch = "从真实生活场景展开一个问题。".repeat(20) + "最后给出可执行的方法。";
  mock.llm.mockResolvedValue(JSON.stringify({ topics: [{ ...rawTopic(1), conveyGoal, hookSketch }, rawTopic(2)] }));
  const result = await generatePlatformTopicShortlist({ userId: 1, context: "会议沟通", count: 2, enabledSkillIds: [XHS_CONTENT_SKILL_ID] });
  expect(result.topics[0].conveyGoal).toBe(conveyGoal);
  expect(platformTopicShortlistItemSchema.parse(result.topics[0]).hookSketch).toBe(hookSketch);
 });
 it("无数据库样本也能返回明确无证据的创意", async () => {
  mock.trends.mockResolvedValue({}); mock.llm.mockResolvedValue(JSON.stringify({ topics: [rawTopic(1), rawTopic(2)] }));
  const result = await generatePlatformTopicShortlist({ userId: 1, context: "会议沟通", count: 2, enabledSkillIds: [XHS_CONTENT_SKILL_ID] });
  expect(result.topics).toHaveLength(2); expect(result.topics[0].xhsGrowthEvidence?.samples).toEqual([]);
 });

 it("真实服务将7天需求贯彻到读取与模型，引用只绑定本题原始样本", async () => {
  mock.llm.mockResolvedValue(JSON.stringify({topics:[rawTopic(1), {...rawTopic(2),evidenceRefs:[{platform:"xiaohongshu",id:"伪造ID"}]}]}));
  const result=await generatePlatformTopicShortlist({userId:1,context:"会议沟通，最近七天",windowDays:30,count:2,enabledSkillIds:[XHS_CONTENT_SKILL_ID]});
  expect(mock.query.mock.calls[0][2]).toBe(7);
  expect(JSON.parse(mock.llm.mock.calls[0][0].messages[1].content).trendWindowDays).toBe(7);
  expect(result.topics[0].evidenceBindingVersion).toBe("topic-v1");
  expect(result.topics[0].xhsGrowthEvidence?.samples[0].likes).toBe(20);
  expect(result.topics[1].xhsGrowthEvidence?.samples).toEqual([]);
 });
 it.each(["hookSketch","conveyGoal","viralReason"])("新选题%s半句不能保存或交付", async field => {
  mock.llm.mockResolvedValue(JSON.stringify({topics:[{...rawTopic(1),[field]:"承接动作：关注看下"},rawTopic(2)]}));
  await expect(generatePlatformTopicShortlist({userId:1,count:2,enabledSkillIds:[XHS_CONTENT_SKILL_ID]})).rejects.toThrow("未完整结束");
  expect(mock.llm).toHaveBeenCalledTimes(1);
 });
 it("上游标记length即使JSON可解析也不接受，不自动再买一轮",async()=>{
  mock.llm.mockResolvedValue({choices:[{finish_reason:"length",message:{content:JSON.stringify({topics:[rawTopic(1),rawTopic(2)]})}}]});
  await expect(generatePlatformTopicShortlist({userId:1,count:2,enabledSkillIds:[XHS_CONTENT_SKILL_ID]})).rejects.toThrow("长度上限");
  expect(mock.llm).toHaveBeenCalledTimes(1);
 });
 it.each(["missing", "deduped", "duplicate-title"])("不足请求数量(%s)不作为成功交付，不自动补买", async mode => {
  mock.llm.mockResolvedValue(JSON.stringify({topics: mode === "missing" ? [rawTopic(1)] : mode === "duplicate-title" ? [rawTopic(1),{...rawTopic(2),title:rawTopic(1).title}] : [rawTopic(1),rawTopic(1)]}));
  await expect(generatePlatformTopicShortlist({userId:1,count:2,enabledSkillIds:[XHS_CONTENT_SKILL_ID]})).rejects.toThrow("数量不足");
  expect(mock.llm).toHaveBeenCalledTimes(1);
 });
 it("模型重复ID不能串选题或沿用旧扩写身份", async () => {
  mock.llm.mockResolvedValue(JSON.stringify({topics:[{...rawTopic(1),id:"duplicate"},{...rawTopic(2),id:"duplicate"}]}));
  const result=await generatePlatformTopicShortlist({userId:1,count:2,enabledSkillIds:[XHS_CONTENT_SKILL_ID]});
  expect(new Set(result.topics.map(t=>t.id)).size).toBe(2);
  expect(result.topics.every(t=>t.id!=="duplicate")).toBe(true);
 });
 it("扩写统一GLM，失败只切同款EvoLink，方案送入最终消费者字段", async () => {
  mock.llm.mockRejectedValueOnce(new Error("渠道不可用")).mockResolvedValueOnce(JSON.stringify({ blueprint: fictionalViralBlueprint() }));
  const result = await expandPlatformTopicPicks({ userId: 1, context: "职场沟通", engine: "qwen3.8-max", enabledSkillIds: [XHS_CONTENT_SKILL_ID], picks: [{ ...pick, targetPlatform: "douyin" }] });
  expect(mock.llm.mock.calls.map(call => call[0].modelName)).toEqual(["z-ai/glm-5.3-flashx", "glm-5.3-flashx"]);
  expect(mock.llm.mock.calls[1][0].openAiGateway).toBe("evolink_flash_only");
  const bp = result.contentBlueprints[0]; expect(bp.viralCreation).toBe(true); expect(bp.targetPlatform).toBe("douyin"); expect(bp.id).toBe(pick.id);
  expect(JSON.stringify(bp.executionDetails)).toContain("封面场景"); expect(bp.commentHooks).toEqual([fictionalViralBlueprint().xhsPackage.conversion.action]);
 });
 it("Qwen 3.8 Max 扩写：EvoLink 同款两次先发，失败才落 OpenRouter（OpenRouter 跳补上推理参数前不改序）", async () => {
  vi.stubEnv("EVOLINK_API_KEY", "test-evo"); vi.stubEnv("WAN_PLAN_API_KEY", ""); vi.stubEnv("WAN_PLAN_BASE", "");
  const fetchMock = vi.fn(async () => new Response("down", { status: 503 }));
  vi.stubGlobal("fetch", fetchMock);
  try {
   mock.llm.mockRejectedValue(new Error("渠道不可用"));
   await expandPlatformTopicPicks({ userId: 1, context: "职场沟通", engine: "qwen3.8-max", enabledSkillIds: [], picks: [{ ...pick, skillsUsed: [] }] }).catch(() => undefined);
   expect(mock.llm.mock.calls[0][0].modelName).toBe("qwen/qwen3.8-max");
   expect(fetchMock).toHaveBeenCalledTimes(2);
   expect((fetchMock.mock.calls as unknown as [string, RequestInit][]).map(([, init]) => JSON.parse(String(init.body)).model)).toEqual(["qwen3.8-max", "qwen3.8-max"]);
   expect(fetchMock.mock.invocationCallOrder[1]!).toBeLessThan(mock.llm.mock.invocationCallOrder[0]!);
  } finally { vi.unstubAllEnvs(); vi.unstubAllGlobals(); }
 });
 it("新图文扩写拒绝八页而不截页，并把4–6页要求反馈备用通道", async () => {
  const bp = fictionalViralBlueprint();
  bp.graphicNotePages = Array.from({length:8}, (_, i) => ({...bp.graphicNotePages[i % 4], pageIndex: i + 1}));
  mock.llm.mockResolvedValueOnce(JSON.stringify({blueprint:bp})).mockResolvedValueOnce(JSON.stringify({blueprint:fictionalViralBlueprint()}));
  const result = await expandPlatformTopicPicks({userId:1,picks:[pick],enabledSkillIds:[XHS_CONTENT_SKILL_ID]});
  expect(mock.llm.mock.calls[1][0].messages[1].content).toContain("4–6页");
  expect(result.contentBlueprints[0].graphicNotePages).toHaveLength(4);
 });
 it("空分页不能成功，也不会用旧骨架冒充正文", async () => {
  const bp = fictionalViralBlueprint(); bp.graphicNotePages = [];
  mock.llm.mockResolvedValue(JSON.stringify({ blueprint: bp }));
  await expect(expandPlatformTopicPicks({ userId: 1, picks: [pick], enabledSkillIds: [XHS_CONTENT_SKILL_ID] })).rejects.toThrow();
  expect(mock.llm).toHaveBeenCalledTimes(2);
 });
 it("图文扩写明确字段类型，已有下一通道收到上一通道具体缺项；原文先存再校验", async () => {
  const incomplete = fictionalViralBlueprint() as Record<string, unknown>; delete incomplete.detailedScript;
  const badRaw = JSON.stringify({ blueprint: incomplete });
  const goodRaw = JSON.stringify({ blueprint: fictionalViralBlueprint() });
  const snapshots: unknown[][] = [];
  const journal = createPlatformExpandEvidenceJournal([], async entries => { snapshots.push(entries); });
  mock.llm.mockResolvedValueOnce(badRaw).mockImplementationOnce(async request => {
   expect(request.messages[1].content).toContain("扩写结果缺少可用字段：detailedScript");
   expect(snapshots.at(-1)).toEqual(expect.arrayContaining([expect.objectContaining({ stage: "raw", value: badRaw }), expect.objectContaining({ stage: "rejected" })]));
   return goodRaw;
  });
  const onItem = vi.fn();
  const result = await expandPlatformTopicPicks({ userId: 1, context: "旧要求60秒视频12镜", picks: [pick], onAttemptEvidence: journal.record, onItem });
  const system = mock.llm.mock.calls[0][0].messages[0].content;
  expect(system).toContain("当前界面已选形式为图文笔记");
  expect(system).toContain("detailedScript均为非空字符串，不是数组或对象");
  expect(system).toContain("不要将该字段放在xhsPackage内");
  expect(mock.llm).toHaveBeenCalledTimes(2);
  expect(result.contentBlueprints[0].detailedScript).toBe(fictionalViralBlueprint().detailedScript);
  expect(result.contentBlueprints[0].graphicNotePages).toEqual(fictionalViralBlueprint().graphicNotePages);
  expect(onItem).toHaveBeenCalledTimes(1);
  expect(journal.entries).toEqual(expect.arrayContaining([expect.objectContaining({ stage: "accepted" })]));
 });
 it("两通道都不合格时原文和失败原因保留，不补造正文或交付空壳", async () => {
  mock.llm.mockResolvedValue(JSON.stringify({ xhsPackage: {} }));
  const journal = createPlatformExpandEvidenceJournal([], async () => {}); const onItem = vi.fn();
  await expect(expandPlatformTopicPicks({ userId: 1, picks: [pick], onAttemptEvidence: journal.record, onItem })).rejects.toThrow("title,copywriting,detailedScript");
  expect(journal.entries.filter(e => (e as {stage:string}).stage === "raw")).toHaveLength(2);
  expect(journal.entries.filter(e => (e as {stage:string}).stage === "rejected")).toHaveLength(2);
  expect(onItem).not.toHaveBeenCalled();
 });
 it("回执持久化失败立即停止，不继续已有备用通道", async () => {
  mock.llm.mockResolvedValue(JSON.stringify({ blueprint: fictionalViralBlueprint() }));
  const journal = createPlatformExpandEvidenceJournal([], async () => { throw new Error("数据库不可用"); });
  await expect(expandPlatformTopicPicks({ userId: 1, picks: [pick], onAttemptEvidence: journal.record })).rejects.toThrow("回执未能保存");
  expect(mock.llm).toHaveBeenCalledTimes(1);
 });

 it("课程操作卡到达真实初选与扩写调用，形式由当前选择决定", async () => {
  mock.llm.mockResolvedValueOnce(JSON.stringify({topics:[rawTopic(1),rawTopic(2)]}));
  await generatePlatformTopicShortlist({userId:1,context:"二胎妈妈兼瑜伽老师，开学系列",count:2,enabledSkillIds:[XHS_CONTENT_SKILL_ID]});
  const shortlistInput=JSON.parse(mock.llm.mock.calls[0][0].messages[1].content);
  expect(shortlistInput.methodPlan.courseRules.map((r:{id:string})=>r.id)).toContain("course-persona");
  mock.llm.mockResolvedValueOnce(JSON.stringify({blueprint:fictionalViralBlueprint()}));
  await expandPlatformTopicPicks({userId:1,context:"之前考虑视频，本轮选图文，咖啡器具测评",picks:[pick],enabledSkillIds:[XHS_CONTENT_SKILL_ID]});
  const expandInput=JSON.parse(mock.llm.mock.calls[1][0].messages[1].content);
  expect(expandInput.methodPlan.courseRules.map((r:{id:string})=>r.id)).toContain("course-title-cover");
  expect(expandInput.methodPlan.courseRules.map((r:{id:string})=>r.id)).not.toContain("course-shot-plan");
  const graphicRules = expandInput.methodPlan.courseRules as Array<{id:string;apply:string;outputs:string[]}>;
  expect(graphicRules.find(r=>r.id==="course-cover-layout")?.outputs).toContain("字体与主副标题层级");
  expect(graphicRules.find(r=>r.id==="course-delivery")?.apply).toContain("交付形式/时效");
  expect(graphicRules.find(r=>r.id==="course-product-proof")?.apply).toContain("同维度且可核算");
  expect(graphicRules.find(r=>r.id==="course-measure")?.apply).toContain("打开后有效咨询弱");

 });

 it("已确认视频要求进真实扩写消息且保留逐镜消费者字段", async () => {
  mock.llm.mockResolvedValueOnce(JSON.stringify({blueprint:fictionalViralBlueprint("短视频")}));
  const result=await expandPlatformTopicPicks({userId:1,context:"吧台拍30秒咖啡演示，9:16",picks:[{...pick,id:"video-001",formatHint:"短视频",targetPlatform:"douyin"}],enabledSkillIds:[XHS_CONTENT_SKILL_ID]});
  const messages=mock.llm.mock.calls[0][0].messages;
  expect(messages[0].content).toContain("不把重音/换气标签当成要念出的台词");
  expect(messages[0].content).toContain("每个有口播的镜头都要有表演安排");
  expect(messages[0].content).toContain("手势：…；视线：…");
  expect(messages[0].content).toContain("字体风格/主副标题层级");
  const rule=JSON.parse(messages[1].content).methodPlan.courseRules.find((r:{id:string})=>r.id==="course-shot-plan");
  expect(rule.outputs).toContain("视线对象与试拍自查");
  expect(result.contentBlueprints[0].storyboardCells).toHaveLength(4);
  expect(result.contentBlueprints[0].storyboardCells).toEqual(fictionalViralBlueprint("短视频").storyboardCells);
  expect(result.contentBlueprints[0].executionDetails).toBeTruthy();
 });

 it("平读式镜表拒收，备用通道收到缺失演法而非成功骨架", async () => {
  const bad = fictionalViralBlueprint("短视频");
  bad.storyboardCells[0].editNoteZh = "对白字幕";
  const good = fictionalViralBlueprint("短视频");
  mock.llm.mockResolvedValueOnce(JSON.stringify({blueprint:bad})).mockResolvedValueOnce(JSON.stringify({blueprint:good}));
  const result = await expandPlatformTopicPicks({userId:1,picks:[{...pick,formatHint:"短视频"}],enabledSkillIds:[XHS_CONTENT_SKILL_ID]});
  expect(mock.llm).toHaveBeenCalledTimes(2);
  expect(mock.llm.mock.calls[1][0].messages[1].content).toContain("第1镜口播表演缺少具体语气、重音、停顿");
  expect(result.contentBlueprints[0].copywriting).toBe(good.copywriting);
  expect(result.contentBlueprints[0].storyboardCells).toEqual(good.storyboardCells);
 });

 it("图文正文混入制作说明时原文拒收，备用通道收到具体页码", async () => {
  const bad=fictionalViralBlueprint();bad.graphicNotePages[2].body+="。画面：俯拍菜单，字体：大号黑体。";
  const evidence:Array<{stage:string;value:unknown}>=[];
  mock.llm.mockResolvedValueOnce(JSON.stringify({blueprint:bad})).mockResolvedValueOnce(JSON.stringify({blueprint:fictionalViralBlueprint()}));
  const result=await expandPlatformTopicPicks({userId:1,context:"只写会议沟通方法",picks:[pick],enabledSkillIds:[XHS_CONTENT_SKILL_ID],onAttemptEvidence:async e=>{evidence.push(e)}});
  expect(mock.llm).toHaveBeenCalledTimes(2);
  expect(mock.llm.mock.calls[1][0].messages[1].content).toContain("第3页把画面或排版制作说明混进读者正文");
  expect(evidence.map(e=>e.stage)).toEqual(["raw","parsed","rejected","raw","parsed","accepted"]);
  expect(result.contentBlueprints[0].graphicNotePages).toEqual(fictionalViralBlueprint().graphicNotePages);
 });

});

describe("营销方法接入既有生产请求", () => {
 beforeEach(() => { vi.clearAllMocks(); mock.trends.mockResolvedValue({}); });
 const context = "产品/服务：亲子关系儿童绘本和动画，目标：营销获客；客户细分、成本、售价与耗时待补。";
 it.each([{ skillIds: [XHS_CONTENT_SKILL_ID] }, { skillIds: ["sales-copy"] }])("初选入口携带同源营销方法，技能池=$skillIds", async ({ skillIds }) => {
  mock.llm.mockResolvedValue(JSON.stringify({ topics: [1, 2].map(i => ({ ...rawTopic(i), skillsUsed: skillIds })) }));
  await generatePlatformTopicShortlist({ userId: 1, context, count: 2, enabledSkillIds: skillIds });
  const input = JSON.parse(mock.llm.mock.calls[0][0].messages[1].content);
  expect(input.personaContext).toBe(context);
  expect(input.marketingGuidance).toBe(buildMarketingPrompt({ stage: "shortlist", context }));
  expect(input.marketingGuidance.length).toBeGreaterThan(0);
 });
 it("扩写主备通道使用同源方法，营销引用经过原审核，经营建议保留在原字段", async () => {
  const bp = fictionalViralBlueprint();
  bp.methodApplications[0].methodId = MARKETING_METHODS[0].id;
  const advice = "引流候选：亲子共读体验；利润候选：主题绘本；高价候选：定制动画。成本、售价、交付耗时待补，尚未验证。";
  const response = { ...bp, publishingAdvice: advice };
  mock.llm.mockRejectedValueOnce(new Error("测试通道不可用")).mockResolvedValueOnce(JSON.stringify({ blueprint: response }));
  const result = await expandPlatformTopicPicks({ userId: 1, context, picks: [pick], enabledSkillIds: [XHS_CONTENT_SKILL_ID] });
  expect(mock.llm).toHaveBeenCalledTimes(2);
  for (const [request] of mock.llm.mock.calls) {
   const input = JSON.parse(request.messages[1].content.split("\n【上一通道未交付的原因】")[0]);
   expect(input.marketingGuidance).toContain(buildMarketingPrompt({ stage: "expand", context }));
   expect(input.marketingGuidance).toContain("publishingAdvice");
   expect(input.methodLibrary.map((m: {id: string}) => m.id)).toContain(MARKETING_METHODS[0].id);
  }
  expect(result.contentBlueprints[0].publishingAdvice).toBe(advice);
  expect(result.contentBlueprints[0].methodApplications).toEqual(bp.methodApplications);
  expect(result.contentBlueprints[0].graphicNotePages).toEqual(bp.graphicNotePages);
 });
});

it("扩写重新核实客户端证据，覆盖伪造指标并丢弃模型自报依据", async () => {
 vi.clearAllMocks();mock.trends.mockImplementation(async ([platform]: string[]) => ({[platform]:{items:[{id:`${platform}-sample`,title:"会议沟通表达",url:"https://example.com/meeting",publishedAt:new Date(Date.now()-86400000).toISOString(),likes:20}]}}));
 const fake={platform:"xiaohongshu",windowStart:new Date(Date.now()-7*86400000).toISOString(),windowEnd:new Date().toISOString(),samples:[{id:"xiaohongshu-sample",likes:999999},{id:"forged"}]} as any;
 const bp={...fictionalViralBlueprint(),xhsGrowthEvidence:{samples:[{id:"model-forged"}]}};
 mock.llm.mockResolvedValue(JSON.stringify({blueprint:bp}));
 const result=await expandPlatformTopicPicks({userId:1,context:"会议沟通",picks:[{...pick,xhsGrowthEvidence:fake}],enabledSkillIds:[XHS_CONTENT_SKILL_ID]});
 const submitted=JSON.parse(mock.llm.mock.calls[0][0].messages[1].content).pick;
 expect(submitted.xhsGrowthEvidence.samples.map((s:any)=>s.id)).toEqual(["xiaohongshu-sample"]);
 expect(submitted.xhsGrowthEvidence.samples[0].likes).toBe(20);
 expect((result.contentBlueprints[0].xhsGrowthEvidence as any).samples[0].likes).toBe(20);
});

describe("按人设匹配视频创意", () => {
 const request = {
   userId: 1, context: "我是沟通教练，帮职场新人开好会。\n【视频创意 83 · 已加入】咖啡店",
   count: 2, enabledSkillIds: [XHS_CONTENT_SKILL_ID],
   topicGoal: "follow", ideaRequest: { positioning: "办公室轻喜剧" },
 };
 const personal = (i: number) => ({
   ...rawTopic(i), videoIdeaId: i === 1 ? 3 : 15, personaAnchor: i === 1 ? "职场新人" : "轻喜剧",
   hookSketch: i === 1 ? "让猫穿西装迟到，拍出新人如何解释。":"让纸箱复述同事们在会议上的客套话。",
   viralReason: i === 1 ? "职场新人可以借猫的反应练习发言顺序。":"轻喜剧用会说话的纸箱带出会议潜台词。",
 });
 beforeEach(() => { vi.clearAllMocks(); mock.trends.mockResolvedValue({}); });
 it("一次初选提交全库、定位与目标，保留真实编号和个性化拍法", async () => {
   mock.llm.mockResolvedValue(JSON.stringify({topics:[personal(1),personal(2)]}));
   const result=await generatePlatformTopicShortlist(request);
   expect(mock.llm).toHaveBeenCalledTimes(1);
   expect(mock.llm.mock.calls[0][0]).toMatchObject({modelName:"z-ai/glm-5.4",reasoningEffort:"high",singleAttempt:true});
   const [sys, user]=mock.llm.mock.calls[0][0].messages;
   const input=JSON.parse(user.content);
   expect(sys.content).toContain("videoIdeaId");
   expect(input.creatorBackground).toBe("我是沟通教练，帮职场新人开好会。");
   expect(input.accountPositioning).toBe("办公室轻喜剧");
   expect(input.topicGoal).toBe("涨粉");
   expect(input.videoIdeas.map((r:{id:number})=>r.id)).toEqual(Array.from({length:100},(_,i)=>i+1));
   expect(result.topics.map(x=>x.videoIdeaId).sort((a,b)=>Number(a)-Number(b))).toEqual([3,15]);
   expect(result.topics.find(x=>x.videoIdeaId===3)?.hookSketch).toBe(personal(1).hookSketch);
 });
 it.each([
   [{videoIdeaId:101},"编号"], [{videoIdeaId:3},"重复"], [{videoIdeaId:null},"编号"],
   [{personaAnchor:"咖啡店",viralReason:"咖啡店最适合表达工作中的冲突。"},"定位"],
   [{viralReason:"非常适合你的账号，有强烈代入感。"},"定位"],
 ] as const)("拒绝不完整的匹配 %j",async (invalid, msg)=>{
   mock.llm.mockResolvedValue(JSON.stringify({topics:[personal(1),{...personal(2),...invalid}]}));
   await expect(generatePlatformTopicShortlist(request)).rejects.toThrow(msg);
   expect(mock.llm).toHaveBeenCalledTimes(1);
 });
 it("无正文不重复请求也不降档",async()=>{
   mock.llm.mockResolvedValue("");
   await expect(generatePlatformTopicShortlist(request)).rejects.toThrow("完整的创意推荐");
   expect(mock.llm).toHaveBeenCalledTimes(1);
 });
 const prior = {
   message:"建立专业信任，别太商业化。", reply:"可以用轻喜剧演出会议里的尴尬。哪次会议最难忘？",
   topics:[21,83,3].map(videoIdeaId=>({videoIdeaId,title:"上轮选题"+videoIdeaId,hookPreview:"我刚开口，会议就结束了。"})),
 };
 const ask = (message:string) => ({...request,ideaRequest:{...request.ideaRequest,chat:{message,history:[prior]}}});
 const advisorReply = "保留猫迟到的冲突，改成三十秒会议故事。你还记得第一句话吗？";
 it("追问按上一轮展示顺序绑定第三个，身份与对话分开，同一请求返回回复和拍法",async()=>{
   mock.llm.mockResolvedValue(JSON.stringify({advisorReply,topics:[personal(1),personal(2)]}));
   const query="保留第三个，改成30秒的故事";
   const out=await generatePlatformTopicShortlist(ask(query));
   expect(mock.llm).toHaveBeenCalledTimes(1);
   const call=mock.llm.mock.calls[0][0];
   expect(call).toMatchObject({modelName:"z-ai/glm-5.4",singleAttempt:true,reasoningEffort:"high"});
   expect(call.messages).toHaveLength(2);
   expect(call.messages[0].content).toContain("advisorReply");
   expect(JSON.parse(call.messages[1].content)).toMatchObject({
     creatorBackground:"我是沟通教练，帮职场新人开好会。",accountPositioning:"办公室轻喜剧",
     conversation:{message:query,history:[prior],keepTopic:prior.topics[2],excludeIds:[]}
   });
   expect(out.advisorReply).toBe(advisorReply);
   expect(out.topics.find(t=>t.videoIdeaId===3)?.hookSketch).toBe(personal(1).hookSketch);
 });
 it.each([
   ["沿用第一条",advisorReply,"指定的方向"],
   ["换一批，更有争议性",advisorReply,"重复创意"],
   ["我想讲会议",undefined,"答复不完整"],
   ["我想讲会议","这次想先拍一个没有结尾的","答复不完整"],
 ])("对话交付校验失败只请求一次：%s",async(message,reply,reason)=>{
   mock.llm.mockResolvedValue(JSON.stringify({advisorReply:reply,topics:[personal(1),personal(2)]}));
   await expect(generatePlatformTopicShortlist(ask(message!))).rejects.toThrow(reason);
   expect(mock.llm).toHaveBeenCalledTimes(1);
 });
 it("常规选题不携带目录也不接收伪造的关联",async()=>{
   mock.llm.mockResolvedValue(JSON.stringify({topics:[personal(1),personal(2)]}));
   const result=await generatePlatformTopicShortlist({...request,ideaRequest:undefined});
   expect(JSON.parse(mock.llm.mock.calls[0][0].messages[1].content)).not.toHaveProperty("videoIdeas");
   expect(result.topics.every(x=>x.videoIdeaId===undefined)).toBe(true);
 });
});
