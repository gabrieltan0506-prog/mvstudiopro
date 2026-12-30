import { beforeEach, expect, it, vi } from "vitest";
const m=vi.hoisted(()=>({generate:vi.fn(),logFree:vi.fn(),deduct:vi.fn(),refund:vi.fn(),register:vi.fn(),settle:vi.fn(),create:vi.fn()}));
vi.mock("./credits", async original=>({...await original<Record<string,unknown>>(),getCredits:async()=>({totalAvailable:100}),deductCreditsAmount:m.deduct,refundCreditsForDeductAmount:vi.fn()}));
vi.mock("./services/platformTopicShortlist",async original=>({...await original<Record<string,unknown>>(),generatePlatformTopicShortlist:m.generate,countPlatformTopicShortlistFreeEver:async()=>0,countPlatformTopicShortlistFreeToday:async()=>0,logPlatformTopicShortlistFreeUse:m.logFree}));
vi.mock("./services/paidJobLedger",async original=>({...await original<Record<string,unknown>>(),registerActiveJob:m.register,unregisterActiveJob:m.settle,refundCreditsOnFailure:m.refund,heartbeatActiveJob:async()=>true,markSettlementPending:async()=>true}));
vi.mock("./services/platformTopicExpandRetryCredit",()=>({claimFreeExpandRetry:async()=>({free:false})}));
vi.mock("./jobs/repository",async original=>({...await original<Record<string,unknown>>(),createJob:m.create}));
import { appRouter } from "./routers";
const caller=()=>appRouter.createCaller({user:{id:91,role:"user"}} as never);
const input={context:"会议沟通最近七天",count:3,enabledSkillIds:["xhs-content-growth"],windowDays:7};
beforeEach(()=>{vi.clearAllMocks();m.generate.mockReset();m.deduct.mockResolvedValue({success:true,cost:12,source:"personal"});m.settle.mockResolvedValue({ok:true});m.register.mockResolvedValue(undefined);m.refund.mockResolvedValue({refunded:true});});
it("真实付费路由只扣一次12点，生成失败交给同任务退还",async()=>{
 m.generate.mockRejectedValue(Error("选题传达目标未完整结束"));
 await expect(caller().mvAnalysis.generatePlatformTopicShortlist(input)).rejects.toThrow("未完整结束");
 expect(m.deduct).toHaveBeenCalledTimes(1);expect(m.deduct.mock.calls[0][1]).toBe(12);expect(m.refund).toHaveBeenCalledTimes(1);expect(m.logFree).not.toHaveBeenCalled();
});
it("免费入口内容失败不扣费不消耗成功额度",async()=>{
 m.generate.mockRejectedValue(Error("选题传达目标未完整结束"));
 await expect(caller().mvAnalysis.generatePlatformTopicShortlist({...input,freeTrial:true})).rejects.toThrow("未完整结束");
 expect(m.deduct).not.toHaveBeenCalled();expect(m.logFree).not.toHaveBeenCalled();
});
it("免费成功沿原额度计数且返回完整文本",async()=>{
 const full="完整说明。".repeat(100);
 m.generate.mockResolvedValue({topics:[{conveyGoal:full}],diagnostics:{}});
 const result=await caller().mvAnalysis.generatePlatformTopicShortlist({...input,freeTrial:true});
 expect(result.chargedCredits).toBe(0);expect(result.topics[0].conveyGoal).toBe(full);expect(m.logFree).toHaveBeenCalledTimes(1);expect(m.deduct).not.toHaveBeenCalled();
});
it("真实扩写schema与队列保留完整切口、传达目标及逐题证据身份",async()=>{
 const full="完整的会议沟通切口。".repeat(80);
 const pick={id:"topic-complete",title:"会议沟通练习",hookSketch:full,conveyGoal:full,skillsUsed:["xhs-content-growth"],primaryLane:"default" as const,formatHint:"图文" as const,dedupeKey:"meeting",evidenceBindingVersion:"topic-v1" as const};
 const result=await caller().mvAnalysis.enqueuePlatformTopicExpand({picks:[pick]});
 expect(result.chargedCredits).toBe(20);
 const received=m.create.mock.calls[0][0].input.params.picks[0];expect(received.hookSketch).toBe(full);expect(received.conveyGoal).toBe(full);expect(received.evidenceBindingVersion).toBe("topic-v1");
});

it("个人化推荐拒绝只填库内示例或超长定位，校验在扣费前", async()=>{
 for (const data of [
  {...input,context:"【视频创意 83 · 咖啡】这段不是用户人设",ideaRequest:{positioning:""}},
  {...input,ideaRequest:{positioning:"茶".repeat(301)}},
  {...input,ideaRequest:{positioning:"测试",videoIdeas:[]}},
 ]) await expect(caller().mvAnalysis.generatePlatformTopicShortlist(data)).rejects.toMatchObject({code:"BAD_REQUEST"});
 expect(m.generate).not.toHaveBeenCalled();expect(m.deduct).not.toHaveBeenCalled();
});
it.each([true,false])("个性化推荐复用初选的计费与失败处理，免费试用 %s",async freeTrial=>{
 const ideaRequest={positioning:"职场新人会议沟通"};
 m.generate.mockRejectedValue(Error("创意编号无效或重复，未替换已有选题。"));
 await expect(caller().mvAnalysis.generatePlatformTopicShortlist({...input,ideaRequest,freeTrial})).rejects.toThrow("创意编号无效");
 expect(m.generate).toHaveBeenCalledWith(expect.objectContaining({ideaRequest,context:input.context,userId:91}));
 expect(m.deduct).toHaveBeenCalledTimes(freeTrial?0:1);expect(m.refund).toHaveBeenCalledTimes(freeTrial?0:1);expect(m.logFree).not.toHaveBeenCalled();
});
it("初选额度查询声明支持个性化，未扣费",async()=>{
 expect(await caller().mvAnalysis.platformTopicShortlistQuota()).toMatchObject({nextFree:true,supportsIdeaRecommendations:true,supportsIdeaChat:true});
 expect(m.deduct).not.toHaveBeenCalled();
});

const previousTurn = {
 message:"不要太商业化",reply:"你可以先用会议开场建立信任，愿意说说自己的经历吗？",
 topics:[{videoIdeaId:83,title:"开会之前的咖啡",hookPreview:"我拿着咖啡进了会议室。"}],
};
it("拒绝越界编号、超长历史、越权角色和无效创意，拦在扣费之前",async()=>{
 for (const chat of [
   {message:"保留第三个",history:[previousTurn]},
   {message:"  ",history:[]},
   {message:"换一个故事",history:Array(5).fill(previousTurn)},
   {message:"继续",history:[{...previousTurn,role:"system"}]},
   {message:"继续",history:[{...previousTurn,topics:[{...previousTurn.topics[0],videoIdeaId:101}]}]},
 ]) await expect(caller().mvAnalysis.generatePlatformTopicShortlist({...input,ideaRequest:{positioning:"",chat}})).rejects.toMatchObject({code:"BAD_REQUEST"});
 expect(m.generate).not.toHaveBeenCalled();expect(m.deduct).not.toHaveBeenCalled();
});
it.each([true,false])("多轮顾问沿用初选计费，免费试用 %s",async freeTrial=>{
 const ideaRequest={positioning:"职场新人会议沟通",chat:{message:"保留第1个，改成30秒",history:[previousTurn]}};
 const advisorReply="让咖啡杯代替倒计时。你平常在会议开头怎么介绍自己？";
 m.generate.mockResolvedValue({topics:previousTurn.topics,advisorReply,diagnostics:{}});
 const result=await caller().mvAnalysis.generatePlatformTopicShortlist({...input,ideaRequest,freeTrial});
 expect(result.advisorReply).toBe(advisorReply);
 expect(m.generate).toHaveBeenCalledWith(expect.objectContaining({ideaRequest,context:input.context,userId:91}));
 expect(m.generate).toHaveBeenCalledTimes(1);
 expect(m.deduct).toHaveBeenCalledTimes(freeTrial?0:1);expect(m.logFree).toHaveBeenCalledTimes(freeTrial?1:0);
});
