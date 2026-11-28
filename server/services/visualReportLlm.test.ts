/**
 * 趋势报表三攻路由回归（0821 改口径:前两攻 GLM-5.3 链、末攻兜底 DeepSeek）：
 * 首攻命中即停/两败后只走 DeepSeek 兜底/状态不串台/硬截止立断/遥测记真实路由/全灭抛错保退款语义。
 */
import { describe, expect, it, vi } from "vitest";
import {
  buildVisualReportFailureTelemetry,
  countGatewayCalls,
  parseVisualReportJson,
  runVisualReportLlmAttempts,
  VisualReportAttemptsError,
} from "./visualReportLlm";
import { DEEPSEEK_ECONOMY_MODEL } from "./platformTopicShortlist";

const GOOD = JSON.stringify({ reportTitle: "周报", insightSummary: [{ role: "判断", title: "t", description: "d" }], trackGrowth: [{ name: "赛道", growth: "+10%" }] });
const asResp = (content: string, extra: Record<string, unknown> = {}) => ({
  choices: [{ message: { content }, finish_reason: "stop" }],
  usage: { prompt_tokens: 10, completion_tokens: 20 },
  ...extra,
});
const noSleep = async () => {};

describe("runVisualReportLlmAttempts（三攻路由）", () => {
  it("首攻 GLM-5.3 成功即停:不打第二攻、不碰 DeepSeek 兜底,遥测记录真实路由", async () => {
    const glm = vi.fn(async () => asResp(GOOD, { model: "glm-5.3", provider: "bailian", gateway: "bailian" }));
    const ds = vi.fn();
    const r = await runVisualReportLlmAttempts({
      systemPrompt: "s", userPrompt: "u", maxTokens: 40_000, primaryModelName: "glm-5.3",
      deepSeekInvoke: ds as any, primaryInvoke: glm as any, sleepMs: noSleep,
    });
    expect(glm).toHaveBeenCalledTimes(1);
    expect(ds).not.toHaveBeenCalled();
    expect(r.engine).toBe("glm_5_3");
    expect(r.attempt).toBe(1);
    expect(r.modelName).toBe("glm-5.3");
    expect(r.upstreamProvider).toBe("bailian");
    expect(r.parsed.reportTitle).toBe("周报");
  });

  it("maxTokens 与 abortSignal 确实传入 DeepSeek 兜底通道（P1-1/P1-2）", async () => {
    const seen: any[] = [];
    const ds = vi.fn(async (args: any) => { seen.push(args); return asResp(GOOD); });
    const glm = vi.fn(async () => { throw new Error("GLM 链失败"); });
    const ac = new AbortController();
    await runVisualReportLlmAttempts({
      systemPrompt: "s", userPrompt: "u", maxTokens: 12_345, primaryModelName: "glm-5.3",
      abortSignal: ac.signal, deepSeekInvoke: ds, primaryInvoke: glm as any, sleepMs: noSleep,
    });
    expect(seen[0].maxTokens).toBe(12_345);
    expect(seen[0].abortSignal).toBe(ac.signal);
  });

  it("前两攻 GLM 链失败后,第三攻只调 DeepSeek 兜底且成功交卷,attempt=3", async () => {
    const glm = vi.fn(async () => { throw new Error("GLM 链挂了"); });
    const ds = vi.fn(async () => asResp(GOOD, { model: "z-ai/glm-5.3" }));
    const r = await runVisualReportLlmAttempts({
      systemPrompt: "s", userPrompt: "u", maxTokens: 40_000, primaryModelName: "glm-5.3",
      deepSeekInvoke: ds, primaryInvoke: glm as any, sleepMs: noSleep,
    });
    expect(glm).toHaveBeenCalledTimes(2);
    expect(glm).toHaveBeenCalledWith("glm-5.3");
    expect(ds).toHaveBeenCalledTimes(1);
    expect(r.engine).toBe("openrouter_deepseek");
    expect(r.modelName).toBe(DEEPSEEK_ECONOMY_MODEL);
    expect(r.attempt).toBe(3);
  });

  it("首攻内容解析失败后,次攻不读旧状态、以新响应交卷", async () => {
    let call = 0;
    const glm = vi.fn(async () => (call++ === 0 ? asResp("前言而已,不是 JSON") : asResp(GOOD)));
    const r = await runVisualReportLlmAttempts({
      systemPrompt: "s", userPrompt: "u", maxTokens: 40_000, primaryModelName: "glm-5.3",
      deepSeekInvoke: vi.fn() as any, primaryInvoke: glm as any, sleepMs: noSleep,
    });
    expect(r.attempt).toBe(2);
    expect(r.engine).toBe("glm_5_3");
    expect(r.parsed.reportTitle).toBe("周报");
  });

  it("硬截止已触发时立即放弃,不再烧后续尝试(P1-1)", async () => {
    const ac = new AbortController();
    const glm = vi.fn(async () => { ac.abort(); throw new Error("aborted"); });
    const ds = vi.fn();
    const err = await runVisualReportLlmAttempts({
      systemPrompt: "s", userPrompt: "u", maxTokens: 40_000, primaryModelName: "glm-5.3",
      abortSignal: ac.signal, deepSeekInvoke: ds as any, primaryInvoke: glm as any, sleepMs: noSleep,
    }).catch((e) => e);
    expect(err).toBeInstanceOf(VisualReportAttemptsError);
    expect(err.message).toContain("实际执行 1/3");
    expect(err.aborted).toBe(true);
    expect(err.attempts).toHaveLength(1);
    expect(glm).toHaveBeenCalledTimes(1);
    expect(ds).not.toHaveBeenCalled();
  });

  it("三攻全灭抛错(退款语义由上层 catch 承接),错误含最后一次失败原因", async () => {
    const glm = vi.fn(async () => { throw new Error("GLM炸"); });
    const ds = vi.fn(async () => { throw new Error("DS也炸"); });
    const err = await runVisualReportLlmAttempts({
      systemPrompt: "s", userPrompt: "u", maxTokens: 40_000, primaryModelName: "glm-5.3",
      deepSeekInvoke: ds, primaryInvoke: glm as any, sleepMs: noSleep,
    }).catch((e) => e);
    expect(err).toBeInstanceOf(VisualReportAttemptsError);
    expect(err.message).toMatch(/趋势报表生成失败（实际执行 3\/3 次）：DS也炸/);
    expect(err.attempts.map((x: any) => x.engine)).toEqual([
      "glm_5_3", "glm_5_3", "openrouter_deepseek",
    ]);
  });
});

describe("parseVisualReportJson(两路共用同一把尺)", () => {
  it("围栏 JSON 与「前言+JSON」都能解析", () => {
    expect(parseVisualReportJson("```json\n" + GOOD + "\n```").parsed.reportTitle).toBe("周报");
    expect(parseVisualReportJson("以下是报表:" + GOOD).parsed.reportTitle).toBe("周报");
  });
  it("空壳(缺三主键)必拒", () => {
    expect(() => parseVisualReportJson(JSON.stringify({ hello: 1 }))).toThrow("reportTitle");
  });
  it("只有标题的空壳必拒(复审五轮 P1-2)", () => {
    expect(() => parseVisualReportJson(JSON.stringify({ reportTitle: "周报" }))).toThrow("insightSummary");
  });
  it("洞察与赛道为空数组的空壳必拒(复审五轮 P1-2)", () => {
    expect(() => parseVisualReportJson(JSON.stringify({ reportTitle: "周报", insightSummary: [], trackGrowth: [] }))).toThrow("为空");
  });
  it("HTML/错误页必拒", () => {
    expect(() => parseVisualReportJson("<html>bad gateway</html>")).toThrow("非 JSON");
  });
});

describe("兜底引擎标签与失败遥测(复审 P1-1/P1-4)", () => {
  it("默认兜底标签为 DeepSeek 经济档(openrouter_deepseek)", async () => {
    const glm = vi.fn(async () => { throw new Error("GLM炸"); });
    const ds = vi.fn(async () => asResp(GOOD, { model: "z-ai/glm-5.3" }));
    const r = await runVisualReportLlmAttempts({
      systemPrompt: "s", userPrompt: "u", maxTokens: 40_000, primaryModelName: "glm-5.3",
      deepSeekInvoke: ds, primaryInvoke: glm as any, sleepMs: noSleep,
    });
    expect(r.engine).toBe("openrouter_deepseek");
    expect(r.modelName).toBe(DEEPSEEK_ECONOMY_MODEL);
  });

  it("首攻截止:attemptsPerformed=1,provider 不含兜底引擎", () => {
    const err = new VisualReportAttemptsError("msg", [
      { attempt: 1, engine: "glm_5_3", modelName: "glm-5.3" },
    ], true);
    const t = buildVisualReportFailureTelemetry({ error: err, llmResult: null, stage: "llm" });
    expect(t.attemptsPerformed).toBe(1);
    expect(t.aborted).toBe(true);
    expect(t.provider).not.toContain("deepseek");
    expect(t.engineEnv).toBe("glm_5_3");
  });

  it("三攻全灭:轨迹含三个真实模型", () => {
    const err = new VisualReportAttemptsError("msg", [
      { attempt: 1, engine: "glm_5_3", modelName: "glm-5.3" },
      { attempt: 2, engine: "glm_5_3", modelName: "glm-5.3" },
      { attempt: 3, engine: "openrouter_deepseek", modelName: "z-ai/glm-5.3" },
    ], false);
    const t = buildVisualReportFailureTelemetry({ error: err, llmResult: null, stage: "llm" });
    expect(t.attemptsPerformed).toBe(3);
    expect(t.provider).toContain("1:glm_5_3:glm-5.3");
    expect(t.provider).toContain("3:openrouter_deepseek");
    expect(t.engineEnv).toBe("glm_5_3+glm_5_3+openrouter_deepseek");
  });

  it("LLM 成功但后处理失败:记 postprocess_failed,不得写 attempts_failed", () => {
    const t = buildVisualReportFailureTelemetry({
      error: new Error("转换崩了"),
      llmResult: {
        parsed: {}, rawBody: "", engine: "openrouter_deepseek",
        modelName: "z-ai/glm-5.3", attempt: 1,
        finishReason: "stop", promptTokens: 1, completionTokens: 2,
        upstreamModel: null, upstreamProvider: null,
        gateway: "openrouter", gatewayAttemptsPerformed: 4,
        gatewayTraceSummary: "3:bailian=http_error|3:evolink=ok",
      },
      stage: "post_llm",
    });
    expect(t.provider).toContain("visual_report_postprocess_failed:openrouter_deepseek");
    expect(t.provider).not.toContain("attempts_failed");
    // 复审四轮 P1-3:后处理失败沿用真实外呼数与轨迹,不拿逻辑 attempt 充数
    expect(t.gatewayAttemptsPerformed).toBe(4);
    expect(t.gatewayTrace).toBe("3:bailian=http_error|3:evolink=ok");
  });

  it("LLM 前置准备失败:记 before_llm/not_started", () => {
    const t = buildVisualReportFailureTelemetry({ error: new Error("扣费炸了"), llmResult: null, stage: "before_llm" });
    expect(t.engineEnv).toBe("not_started");
    expect(t.provider).toBe("visual_report_before_llm_failed");
    expect(t.attemptsPerformed).toBe(0);
  });
});

describe("countGatewayCalls(真实外呼计数,复审四轮 P1-1)", () => {
  it("skipped_not_configured 不计入;DeepSeek 每攻计 1", () => {
    const n = countGatewayCalls([
      { attempt: 1, engine: "openrouter_deepseek", modelName: "ds" },
      { attempt: 2, engine: "openrouter_deepseek", modelName: "ds" },
      {
        attempt: 3, engine: "glm_5_3", modelName: "glm-5.3",
        gatewayTrace: [
          { gateway: "bailian", model: "glm-5.3", outcome: "skipped_not_configured" },
          { gateway: "evolink", model: "glm-5.3", outcome: "ok" },
        ],
      },
    ]);
    expect(n).toBe(3);
  });

  it("GLM 攻多网关降级全部计入", () => {
    const n = countGatewayCalls([
      {
        attempt: 3, engine: "glm_5_3", modelName: "glm-5.3",
        gatewayTrace: [
          { gateway: "bailian", model: "glm-5.3", outcome: "http_error" },
          { gateway: "evolink", model: "glm-5.3", outcome: "content_invalid" },
          { gateway: "openrouter", model: "z-ai/glm-5.3", outcome: "ok" },
        ],
      },
    ]);
    expect(n).toBe(3);
  });

  it("三攻全灭的失败遥测带真实外呼数与轨迹", () => {
    const err = new VisualReportAttemptsError("msg", [
      { attempt: 1, engine: "openrouter_deepseek", modelName: "ds" },
      { attempt: 2, engine: "openrouter_deepseek", modelName: "ds" },
      {
        attempt: 3, engine: "glm_5_3", modelName: "glm-5.3",
        gatewayTrace: [
          { gateway: "bailian", model: "glm-5.3", outcome: "skipped_not_configured" },
          { gateway: "evolink", model: "glm-5.3", outcome: "http_error" },
          { gateway: "openrouter", model: "z-ai/glm-5.3", outcome: "http_error" },
        ],
      },
    ], false);
    const t = buildVisualReportFailureTelemetry({ error: err, llmResult: null, stage: "llm" });
    expect(t.gatewayAttemptsPerformed).toBe(4);
    expect(t.gatewayTrace).toBe("3:bailian=skipped_not_configured|3:evolink=http_error|3:openrouter=http_error");
  });
});

describe("DeepSeek 未配置零外呼(复审五轮 P1-1)", () => {
  it("两攻 DeepSeek 均 skipped + GLM 首网关成功 → gatewayAttemptsPerformed=1", async () => {
    const ds = vi.fn(async () => {
      const err = new Error("经济档通道未配置") as Error & { gatewayTrace?: unknown };
      err.gatewayTrace = [{ gateway: "openrouter", model: "z-ai/glm-5.3", outcome: "skipped_not_configured" }];
      throw err;
    });
    const glm = vi.fn(async () => ({
      choices: [{ message: { content: GOOD }, finish_reason: "stop" }],
      usage: { prompt_tokens: 1, completion_tokens: 2 },
      model: "glm-5.3",
      gateway: "bailian",
      gatewayTrace: [{ gateway: "bailian", model: "glm-5.3", outcome: "ok" }],
    }));
    const r = await runVisualReportLlmAttempts({
      systemPrompt: "s", userPrompt: "u", maxTokens: 40_000, primaryModelName: "glm-5.3",
      deepSeekInvoke: ds as any, primaryInvoke: glm as any, sleepMs: async () => {},
    });
    expect(r.gatewayAttemptsPerformed).toBe(1);
    expect(r.gateway).toBe("bailian");
  });
});

describe("具体作品合同覆盖主备通道", () => {
  it("主攻伪造来源ID必须拒收，末档合法来源与空增长能通过", async () => {
    const sources = ["a","b"].map(id=>({id,platform:"wechat" as const,title:"原文",description:"原文",author:`作者${id}`,authorId:id,url:null,publishedAt:"2026-11-03T08:00:00Z",likes:null,comments:null,shares:null,views:null}));
    const concreteReport={insights:[{title:"观察一",detail:"真实文案一"},{title:"观察二",detail:"真实文案二"}],themes:[{primary:"价格",secondary:["到手价"]},{primary:"规则",secondary:["付款条件"]}],examples:sources.map(s=>({id:s.id,title:"中文摘要",description:"原文摘要",angle:"内容切口",structure:"结构建议",adaptation:"执行建议"})),audiences:[{name:"购物者",need:"比价格",direction:"比同款"},{name:"家庭",need:"看规则",direction:"核条款"}],suggestions:[{title:"同款比较",detail:"记录真实价格"},{title:"条款比较",detail:"记录真实条件"}],assignments:sources.map(s=>({id:s.id,topic:"价格"}))};
    concreteReport.suggestions = Array.from({length:8}, (_,i)=>({title:`测试选题${i+1}`,detail:`测试执行说明${i+1}`}));
    const good={reportTitle:"专题观察",insightSummary:[{title:"观察",description:"内容"}],trackGrowth:[],globalBlueOceanWords:[1,2,3,4].map(n=>({primary:`具体词${n}`,secondary:["真实子词"]})),platformDetails:[{platform:"weixin_channels",hotTopics:["真实问题一","真实问题二"],blueOceanWords:[{primary:"价格",secondary:["到手价"]},{primary:"规则",secondary:["付款"]}]}],concreteReport};
    const bad=structuredClone(good);bad.concreteReport.examples[0].id="不存在的来源";
    const primary=vi.fn(async()=>asResp(JSON.stringify(bad)));
    const fallback=vi.fn(async()=>asResp(JSON.stringify(good)));
    const result=await runVisualReportLlmAttempts({systemPrompt:"s",userPrompt:"u",maxTokens:40000,primaryModelName:"test",primaryInvoke:primary as any,deepSeekInvoke:fallback as any,sleepMs:noSleep,reportContract:{platforms:["weixin_channels"],allowNoGrowth:true,concreteSources:sources}});
    expect(primary).toHaveBeenCalledTimes(2);expect(fallback).toHaveBeenCalledTimes(1);expect(result.parsed.concreteReport).toEqual(concreteReport);
    expect(()=>parseVisualReportJson(JSON.stringify(bad),{platforms:["weixin_channels"],allowNoGrowth:true,concreteSources:sources})).toThrow("来源");
  });
});

it("正式Flash X链失败后不调用旗舰末档，也不重复整链",async()=>{
 const primary=vi.fn(async()=>{throw Error("两个Flash X通道均失败")});const bannedFallback=vi.fn();
 const error=await runVisualReportLlmAttempts({systemPrompt:"s",userPrompt:"u",maxTokens:8192,primaryModelName:"z-ai/glm-5.3-flashx",flashOnly:true,primaryInvoke:primary,deepSeekInvoke:bannedFallback as any}).catch(e=>e);
 expect(error).toBeInstanceOf(VisualReportAttemptsError);expect(error.attempts).toHaveLength(1);expect(primary).toHaveBeenCalledTimes(1);expect(bannedFallback).not.toHaveBeenCalled();
});

describe("repairVisualReportPlatformBlocks(合同前确定性修补)", () => {
  const g = (n: number, tag = "主词") => Array.from({ length: n }, (_, i) => ({ primary: `${tag}${i + 1}`, secondary: [`${tag}${i + 1}子词`] }));
  const baseReport = (extra: Record<string, unknown> = {}) => ({
    reportTitle: "周报", insightSummary: [{ role: "判断", title: "t", description: "d" }], trackGrowth: [{ name: "赛道", growth: "+1%" }],
    globalBlueOceanWords: g(4, "全局"), ...extra,
  });
  const xhs = { platforms: ["xiaohongshu"] };
  const row = (platform: unknown, extra: Record<string, unknown> = {}) => ({ platform, hotTopics: ["话题一", "话题二"], blueOceanWords: g(2), ...extra });

  it("平台别名归一为规范ID", () => {
    const report = baseReport({ platformDetails: [row(" 小红书 "), row("DY"), row("B站")] });
    const r = parseVisualReportJson(JSON.stringify(report), { platforms: ["xiaohongshu", "douyin", "bilibili"] });
    expect((r.parsed.platformDetails as any[]).map((x) => x.platform)).toEqual(["xiaohongshu", "douyin", "bilibili"]);
    expect(r.repairs).toContain("platform_alias");
  });

  it("单平台且唯一一行平台缺失时指派为请求平台", () => {
    const r = parseVisualReportJson(JSON.stringify(baseReport({ platformDetails: [row(undefined)] })), xhs);
    expect((r.parsed.platformDetails as any[])[0].platform).toBe("xiaohongshu");
    expect(r.repairs).toContain("platform_assigned");
  });

  it("对象映射 platformDetails 转数组，平台取键名", () => {
    const report = baseReport({ platformDetails: { xhs: { hotTopics: ["话题一", "话题二"], blueOceanWords: g(2) } } });
    const r = parseVisualReportJson(JSON.stringify(report), xhs);
    expect(r.parsed.platformDetails).toEqual([{ platform: "xiaohongshu", hotTopics: ["话题一", "话题二"], blueOceanWords: g(2) }]);
    expect(r.repairs).toEqual(expect.arrayContaining(["details_map", "platform_alias"]));
  });

  it("secondary 为单个字符串时按分隔符拆分、去空去重", () => {
    const report = baseReport({ platformDetails: [row("xiaohongshu", { blueOceanWords: [{ primary: "穿搭", secondary: "通勤、通勤，约会;  /小个子" }, { name: "护肤", words: [{ text: "早C晚A" }, "敏感肌"] }] })] });
    const r = parseVisualReportJson(JSON.stringify(report), xhs);
    const words = (r.parsed.platformDetails as any[])[0].blueOceanWords;
    expect(words[0]).toEqual({ primary: "穿搭", secondary: ["通勤", "约会", "小个子"] });
    expect(words[1]).toMatchObject({ primary: "护肤", secondary: ["早C晚A", "敏感肌"] });
    expect(r.repairs).toContain("keyword_groups");
  });

  it("整组为字符串「主词：a、b」时解析为标准形状", () => {
    const report = baseReport({ globalBlueOceanWords: ["露营：装备、营地", "咖啡: 手冲, 豆子", "健身：减脂", "读书：书单", "无冒号的废组"], platformDetails: [row("xiaohongshu")] });
    const r = parseVisualReportJson(JSON.stringify(report), xhs);
    expect(r.parsed.globalBlueOceanWords).toEqual([
      { primary: "露营", secondary: ["装备", "营地"] }, { primary: "咖啡", secondary: ["手冲", "豆子"] },
      { primary: "健身", secondary: ["减脂"] }, { primary: "读书", secondary: ["书单"] },
    ]);
    expect(r.repairs).toContain("global_keyword_groups");
  });

  it("单平台缺详情行：由本报表全局内容派生并通过合同", () => {
    const r = parseVisualReportJson(JSON.stringify(baseReport({ platformDetails: [] })), xhs);
    expect(r.parsed.platformDetails).toEqual([{
      platform: "xiaohongshu", hotTopics: ["全局1", "全局2", "全局3", "全局4"], blueOceanWords: g(4, "全局"), trafficBoosters: [], cashRewards: [],
    }]);
    expect(r.repairs).toEqual(expect.arrayContaining(["platform_row_created", "keywords_from_global", "topics_from_global"]));
  });

  it("单平台热点只有1条：用全局主词补齐，保留原有字段", () => {
    const report = baseReport({ platformDetails: [row("xiaohongshu", { hotTopics: [{ title: "原话题" }], trafficBoosters: ["原加热"] })] });
    const r = parseVisualReportJson(JSON.stringify(report), xhs);
    const d = (r.parsed.platformDetails as any[])[0];
    expect(d.hotTopics).toEqual(["原话题", "全局1", "全局2", "全局3", "全局4"]);
    expect(d.blueOceanWords).toEqual(g(2));
    expect(d.trafficBoosters).toEqual(["原加热"]);
  });

  it("多平台缺一行：不跨平台补齐，仍按原文案拒收", () => {
    const report = baseReport({ platformDetails: [row("xiaohongshu")] });
    expect(() => parseVisualReportJson(JSON.stringify(report), { platforms: ["xiaohongshu", "douyin"] })).toThrow("报表内容不完整:douyin详情或分级关键词缺失");
  });

  it("全局有效组不足4组仍拒收", () => {
    const report = baseReport({ globalBlueOceanWords: [...g(3, "全局"), { primary: "空组", secondary: [] }], platformDetails: [row("xiaohongshu")] });
    expect(() => parseVisualReportJson(JSON.stringify(report), xhs)).toThrow("报表内容不完整:全局分级关键词缺失");
  });

  it("已合法报表原样返回且无修补记录", () => {
    const report = baseReport({ platformDetails: [row("xiaohongshu", { trafficBoosters: [], cashRewards: [] }), row("douyin")] });
    const r = parseVisualReportJson(JSON.stringify(report), { platforms: ["xiaohongshu", "douyin"] });
    expect(r.parsed).toEqual(report);
    expect(r.repairs).toEqual([]);
  });
  it("热点为取不到文字的对象时原样保留，多平台报表不因修补而被拒", () => {
    const odd = [{ heat: 9 }, { heat: 7 }];
    const report = baseReport({ platformDetails: [row("xiaohongshu", { hotTopics: odd }), row("douyin")] });
    const r = parseVisualReportJson(JSON.stringify(report), { platforms: ["xiaohongshu", "douyin"] });
    expect((r.parsed.platformDetails as Array<{ hotTopics: unknown[] }>)[0].hotTopics).toEqual(odd);
    expect(r.repairs).toEqual([]);
  });

  it("热点对象带标题时转成文字并去重", () => {
    const report = baseReport({ platformDetails: [row("xiaohongshu", { hotTopics: [{ title: "入冬热食" }, { content: "懒人菜" }, "入冬热食"] })] });
    const r = parseVisualReportJson(JSON.stringify(report), xhs);
    expect((r.parsed.platformDetails as Array<{ hotTopics: unknown[] }>)[0].hotTopics).toEqual(["入冬热食", "懒人菜"]);
    expect(r.repairs).toContain("hot_topics");
  });
});
