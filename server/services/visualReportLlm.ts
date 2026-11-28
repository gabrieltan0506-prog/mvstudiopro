import { assembleConcreteTrendReport, type ConcreteSource } from "../../shared/concreteTrendReport";
/**
 * 趋势 PNG 报表三攻路由（2026-08-21 用户拍板改口径）：
 * attempt 1-2 走 GLM-5.3 链(北京百炼→新加坡百炼→OpenRouter→Qwen3.8-Max 末档),
 * attempt 3 兜底 DeepSeek 经济档。遥测同时记录逻辑尝试(llm)与真实外呼(gateway)两层次数。
 * 遥测以本模块返回的真实路由为准（审查 P1-3：禁止把 OpenRouter 记成 Evolink）。
 */
import {
  DEEPSEEK_ECONOMY_MODEL,
  invokeDeepSeekJsonChatRaw,
  type DeepSeekJsonChatResponse,
} from "./platformTopicShortlist";
import { isSseContentSafetyError } from "./sseChatStream";

export type VisualReportEngine = "glm_5_3" | "openrouter_deepseek";

/** 单次尝试的真实路由痕迹（复审 P1-1：失败遥测必须记真账） */
export type VisualReportAttemptTrace = {
  attempt: number;
  engine: VisualReportEngine;
  modelName: string;
  /** GLM 兜底攻的真实网关外呼轨迹(复审三轮 P1-3) */
  gatewayTrace?: Array<{ gateway: string; model: string; outcome: string; detail?: string }>;
};

/** 真实 HTTP 外呼数:GLM 攻=网关轨迹中真实外呼条数(skipped_not_configured 不计);DeepSeek 攻=1(无轨迹按 1 计) */
export function countGatewayCalls(trace: VisualReportAttemptTrace[]): number {
  return trace.reduce((sum, t) => {
    // 复审五轮 P1-1:有轨迹以轨迹为准(skipped=零外呼);无轨迹的攻按 1 次真实 fetch 计
    if (t.gatewayTrace) return sum + t.gatewayTrace.filter((g) => g.outcome !== "skipped_not_configured").length;
    return sum + 1;
  }, 0);
}

/** 全轨迹压成可入指标的字符串(attempt:gateway=outcome|…) */
export function summarizeGatewayTrace(trace: VisualReportAttemptTrace[]): string {
  return trace
    .flatMap((t) => (t.gatewayTrace ?? []).map((g) => `${t.attempt}:${g.gateway}=${g.outcome}`))
    .join("|");
}

/** 三攻失败结构化错误：携带真实尝试轨迹与是否硬截止,供上层遥测/退款文案如实记录 */
export class VisualReportAttemptsError extends Error {
  readonly code = "visual_report_attempts_failed";
  constructor(
    message: string,
    readonly attempts: VisualReportAttemptTrace[],
    readonly aborted: boolean,
  ) {
    super(message);
    this.name = "VisualReportAttemptsError";
  }
}

/** 失败遥测统一口径（routers catch 复用;抽成纯函数以便直接测试——复审 P1-4） */
export function buildVisualReportFailureTelemetry(params: {
  error: unknown;
  llmResult: VisualReportLlmResult | null;
  stage: "before_llm" | "llm" | "post_llm";
}): {
  engineEnv: string;
  provider: string;
  attemptsPerformed: number;
  gatewayAttemptsPerformed: number;
  gatewayTrace: string;
  aborted: boolean;
} {
  const attemptsError = params.error instanceof VisualReportAttemptsError ? params.error : null;
  if (attemptsError) {
    return {
      engineEnv: attemptsError.attempts.map((x) => x.engine).join("+") || "not_started",
      provider: `visual_report_attempts_failed:${attemptsError.attempts
        .map((x) => `${x.attempt}:${x.engine}:${x.modelName}`)
        .join("|")}`,
      attemptsPerformed: attemptsError.attempts.length,
      gatewayAttemptsPerformed: countGatewayCalls(attemptsError.attempts),
      gatewayTrace: summarizeGatewayTrace(attemptsError.attempts),
      aborted: attemptsError.aborted,
    };
  }
  if (params.llmResult) {
    return {
      engineEnv: params.llmResult.engine,
      provider: `visual_report_postprocess_failed:${params.llmResult.engine}:${params.llmResult.modelName}`,
      attemptsPerformed: params.llmResult.attempt,
      // 复审四轮 P1-3:后处理失败也要记真实外呼数与轨迹,不拿逻辑 attempt 充数
      gatewayAttemptsPerformed: params.llmResult.gatewayAttemptsPerformed,
      gatewayTrace: params.llmResult.gatewayTraceSummary,
      aborted: false,
    };
  }
  return {
    engineEnv: "not_started",
    provider: `visual_report_${params.stage}_failed`,
    attemptsPerformed: 0,
    gatewayAttemptsPerformed: 0,
    gatewayTrace: "",
    aborted: false,
  };
}

export type VisualReportLlmResult = {
  parsed: Record<string, unknown>;
  rawBody: string;
  engine: VisualReportEngine;
  modelName: string;
  attempt: number;
  finishReason: string | null;
  promptTokens: number | null;
  completionTokens: number | null;
  upstreamModel: string | null;
  upstreamProvider: string | null;
  /** GLM 攻成功时的实际交卷网关(bailian/evolink/openrouter/evolink_qwen);DeepSeek 兜底攻为 "openrouter" */
  gateway: string | null;
  /** 全程真实 HTTP 外呼数(含失败攻;不计未配置跳过) */
  gatewayAttemptsPerformed: number;
  /** 全程网关轨迹摘要(attempt:gateway=outcome|…) */
  gatewayTraceSummary: string;
};

type FallbackResponse = {
  choices?: Array<{ message?: { content?: unknown; [k: string]: unknown }; finish_reason?: string | null }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
  model?: string;
  provider?: string;
  gateway?: string;
  gatewayTrace?: Array<{ gateway: string; model: string; outcome: string; detail?: string }>;
};

const PLATFORM_ALIASES: Record<string, string> = {
  douyin: "douyin", "抖音": "douyin", dy: "douyin",
  kuaishou: "kuaishou", "快手": "kuaishou", ks: "kuaishou",
  tiktok: "tiktok", tk: "tiktok",
  xiaohongshu: "xiaohongshu", "小红书": "xiaohongshu", "小紅書": "xiaohongshu", xhs: "xiaohongshu", rednote: "xiaohongshu", red: "xiaohongshu",
  bilibili: "bilibili", "b站": "bilibili", "哔哩哔哩": "bilibili", "嗶哩嗶哩": "bilibili", bili: "bilibili",
  weixin_channels: "weixin_channels", "视频号": "weixin_channels", "視頻號": "weixin_channels", "微信视频号": "weixin_channels",
  wechat_channels: "weixin_channels", weixin: "weixin_channels", channels: "weixin_channels",
};
const WORD_SPLIT = /[、，,；;/／|\r\n]+/;
const GROUP_PRIMARY_KEYS = ["primary", "name", "title", "keyword", "level1"];
const GROUP_SECONDARY_KEYS = ["secondary", "words", "children", "keywords", "longTail", "level2"];
const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

function canonicalPlatformId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  return PLATFORM_ALIASES[value.trim().toLowerCase()] ?? null;
}

function pickText(item: unknown, keys: string[]): string {
  if (typeof item === "string") return item.trim();
  if (!isRecord(item)) return "";
  for (const k of keys) {
    const v = item[k];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return "";
}

function uniqueTexts(values: string[]): string[] {
  return values.filter((v, i) => v && values.indexOf(v) === i);
}

function normalizeWordList(value: unknown): string[] {
  if (typeof value === "string") return uniqueTexts(value.split(WORD_SPLIT).map((w) => w.trim()));
  if (!Array.isArray(value)) return [];
  return uniqueTexts(value.map((item) => pickText(item, ["text", "name", "title", "keyword"])));
}

/** 单个分级关键词组归一为 {primary, secondary:string[]}；无主词或无二级词返回 null */
function normalizeKeywordGroup(group: unknown): Record<string, unknown> | null {
  if (typeof group === "string") {
    const idx = group.search(/[：:]/);
    if (idx < 0) return null;
    const primary = group.slice(0, idx).trim();
    const secondary = normalizeWordList(group.slice(idx + 1));
    return primary && secondary.length ? { primary, secondary } : null;
  }
  if (!isRecord(group)) return null;
  const primary = pickText(group, GROUP_PRIMARY_KEYS);
  let secondary: string[] = [];
  for (const k of GROUP_SECONDARY_KEYS) {
    secondary = normalizeWordList(group[k]);
    if (secondary.length) break;
  }
  return primary && secondary.length ? { ...group, primary, secondary } : null;
}

/** 返回归一后的组；若无需改动则 changed=false（不可数组时原样不动） */
function normalizeKeywordGroups(value: unknown): { groups: Record<string, unknown>[]; changed: boolean } | null {
  if (!Array.isArray(value)) return null;
  const groups = value.map(normalizeKeywordGroup).filter((g): g is Record<string, unknown> => g !== null);
  return { groups, changed: JSON.stringify(groups) !== JSON.stringify(value) };
}

function normalizeHotTopics(value: unknown): { topics: unknown[]; changed: boolean } | null {
  if (!Array.isArray(value)) return null;
  const seen: string[] = [];
  const topics: unknown[] = [];
  for (const item of value) {
    const text = pickText(item, ["title", "text", "name", "topic", "content", "desc", "label", "value"]);
    if (text) {
      if (!seen.includes(text)) { seen.push(text); topics.push(text); }
      continue;
    }
    // 取不到文字的对象原样保留，交给下游既有取值逻辑；修补不能把原本可用的条目丢掉。
    if (isRecord(item)) topics.push(item);
  }
  return { topics, changed: JSON.stringify(topics) !== JSON.stringify(value) };
}

const countValidGroups = (value: unknown) => (Array.isArray(value) ? value : []).filter((row) =>
  isRecord(row) && typeof row.primary === "string" && row.primary.trim()
  && Array.isArray(row.secondary) && row.secondary.some((w: unknown) => typeof w === "string" && w.trim())).length;

/**
 * 合同校验前的确定性修补：只搬运/复制模型自己写出的字符串，不新造文本，不放宽合同。
 * 原地修改 obj，返回应用过的修补代码。
 */
export function repairVisualReportPlatformBlocks(obj: Record<string, unknown>, platforms: string[]): string[] {
  const codes: string[] = [];
  const mark = (code: string) => { if (!codes.includes(code)) codes.push(code); };
  // a. 对象映射 → 数组
  if (isRecord(obj.platformDetails)) {
    const map = obj.platformDetails;
    obj.platformDetails = Object.keys(map).filter((k) => isRecord(map[k]))
      .map((k) => ({ ...(map[k] as Record<string, unknown>), platform: k }));
    mark("details_map");
  }
  const details: unknown[] = Array.isArray(obj.platformDetails) ? obj.platformDetails : [];
  // b. 平台别名 → 规范ID
  for (const row of details) {
    if (!isRecord(row)) continue;
    const canonical = canonicalPlatformId(row.platform);
    if (canonical && canonical !== row.platform) { row.platform = canonical; mark("platform_alias"); }
  }
  if (platforms.length === 1 && !details.some((row) => isRecord(row) && row.platform === platforms[0])) {
    const unknownRows = details.filter((row) => isRecord(row) && !canonicalPlatformId(row.platform));
    if (unknownRows.length === 1) { (unknownRows[0] as Record<string, unknown>).platform = platforms[0]; mark("platform_assigned"); }
  }
  // c/d. 关键词组与热点话题形态
  for (const row of details) {
    if (!isRecord(row)) continue;
    const groups = normalizeKeywordGroups(row.blueOceanWords);
    if (groups?.changed) { row.blueOceanWords = groups.groups; mark("keyword_groups"); }
    const topics = normalizeHotTopics(row.hotTopics);
    if (topics?.changed) { row.hotTopics = topics.topics; mark("hot_topics"); }
  }
  const globalGroups = normalizeKeywordGroups(obj.globalBlueOceanWords);
  if (globalGroups?.changed) { obj.globalBlueOceanWords = globalGroups.groups; mark("global_keyword_groups"); }
  // e. 单平台报表：缺口用本报表自己的全局内容补齐（多平台不做，交给合同判定）
  if (platforms.length === 1) {
    const validGlobal = (globalGroups?.groups ?? []).filter((g) => countValidGroups([g]) === 1);
    let row = details.find((r) => isRecord(r) && r.platform === platforms[0]) as Record<string, unknown> | undefined;
    // 可用热点：非空字符串，或下游能取值的对象（原样保留）
    const topicsOf = (r: Record<string, unknown> | undefined) => (Array.isArray(r?.hotTopics) ? r!.hotTopics as unknown[] : [])
      .filter((t) => (typeof t === "string" && Boolean(t.trim())) || isRecord(t));
    const needsFill = !row || topicsOf(row).length < 2 || countValidGroups(row.blueOceanWords) < 2;
    if (needsFill && validGlobal.length) {
      if (!row) {
        row = { platform: platforms[0], hotTopics: [], blueOceanWords: [], trafficBoosters: [], cashRewards: [] };
        details.push(row);
        obj.platformDetails = details;
        mark("platform_row_created");
      }
      if (countValidGroups(row.blueOceanWords) < 2) {
        row.blueOceanWords = validGlobal.map((g) => ({ ...g, secondary: [...(g.secondary as string[])] }));
        mark("keywords_from_global");
      }
      const topics = topicsOf(row);
      if (topics.length < 2) {
        const next: unknown[] = [...topics];
        for (const g of validGlobal) {
          if (next.length >= 8) break;
          const p = String(g.primary).trim();
          if (!next.includes(p)) next.push(p);
        }
        for (const g of validGlobal) {
          for (const w of g.secondary as string[]) {
            if (next.length >= 2) break;
            if (!next.includes(w)) next.push(w);
          }
        }
        row.hotTopics = next;
        mark("topics_from_global");
      }
    }
  }
  return codes;
}

/** 报表 JSON 解析与空壳校验(GLM 主攻与 DeepSeek 兜底共用同一把尺) */
export function parseVisualReportJson(rawText: string, contract?: { platforms: string[]; allowNoGrowth?: boolean; concreteSources?: ConcreteSource[] }): { parsed: Record<string, unknown>; rawBody: string; repairs: string[] } {
  const text = String(rawText || "").trim();
  if (!text) throw new Error("上游返回空内容");
  if (/^An error\b/i.test(text) || text.startsWith("<!DOCTYPE") || text.startsWith("<html")) {
    throw new Error(`上游网关非 JSON：${text.slice(0, 80)}`);
  }
  const fenceMatch = text.match(/```(?:json)?\s*([\s\S]+?)```/);
  const stripped = fenceMatch
    ? fenceMatch[1].trim()
    : text.replace(/^```(?:json)?[\r\n]*/i, "").replace(/[\r\n]*```\s*$/i, "").trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripped);
  } catch {
    // 兼容「前言 + JSON」形态（审查建议4）：截取首个 { 到末个 } 再试一次
    const first = text.indexOf("{");
    const last = text.lastIndexOf("}");
    if (first >= 0 && last > first) {
      parsed = JSON.parse(text.slice(first, last + 1));
    } else {
      parsed = JSON.parse(text);
    }
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("解析结果不是 JSON 对象");
  }
  const obj = parsed as Record<string, unknown>;
  // 案例版只校验实际消费者合同；旧活动/奖励字段由已验证正文确定性派生，避免双合同打架。
  if (contract?.concreteSources?.length) {
    const data = assembleConcreteTrendReport(obj.concreteReport, contract.concreteSources, {
      reportTitle: "内容分析", dateRange: "来源核验", platformLabel: contract.platforms[0], metricKind: "auto",
    });
    return { parsed: { ...obj,
      reportTitle: typeof obj.reportTitle === "string" && obj.reportTitle.trim() ? obj.reportTitle : "内容分析",
      insightSummary: data.insights!.map((row,i) => ({ role: ["判断","热点","结构","建议"][i], title: row.title, description: row.detail })),
      trackGrowth: [], globalBlueOceanWords: data.themes,
      platformDetails: [{ platform: contract.platforms[0], hotTopics: data.themes.map(t=>t.primary), blueOceanWords: data.themes, trafficBoosters: [], cashRewards: [] }],
    }, rawBody: text, repairs: [] };
  }
  // 复审五轮 P1-2:三主键必须同时实质非空,只带标题或空数组的空壳一律拒绝并继续降级
  if (typeof obj.reportTitle !== "string" || !obj.reportTitle.trim()) {
    throw new Error("报表空壳:reportTitle 缺失或为空");
  }
  if (!Array.isArray(obj.insightSummary) || obj.insightSummary.length === 0) {
    throw new Error("报表空壳:insightSummary 为空");
  }
  if (!contract?.allowNoGrowth && (!Array.isArray(obj.trackGrowth) || obj.trackGrowth.length === 0)) {
    throw new Error("报表空壳:trackGrowth 为空");
  }
  let repairs: string[] = [];
  if (contract) {
    repairs = repairVisualReportPlatformBlocks(obj, contract.platforms);
    if (repairs.length) console.warn("[generateVisualReport] 报表结构已确定性修补: " + repairs.join(","));
    const groupsValid = (value: unknown, min: number) => Array.isArray(value) && value.length >= min
      && value.every(row => typeof row?.primary === "string" && row.primary.trim()
        && Array.isArray(row.secondary) && row.secondary.some((word: unknown) => typeof word === "string" && word.trim()));
    const details = Array.isArray(obj.platformDetails) ? obj.platformDetails : [];
    for (const platform of contract.platforms) {
      const row = details.find(row => row?.platform === platform);
      if (!row || !Array.isArray(row.hotTopics) || row.hotTopics.length < 2 || !groupsValid(row.blueOceanWords, 2)) {
        throw new Error(`报表内容不完整:${platform}详情或分级关键词缺失`);
      }
    }
    if (!groupsValid(obj.globalBlueOceanWords, 4)) throw new Error("报表内容不完整:全局分级关键词缺失");
  }
  return { parsed: obj, rawBody: text, repairs };
}

export async function runVisualReportLlmAttempts(params: {
  reportContract?: { platforms: string[]; allowNoGrowth?: boolean; concreteSources?: ConcreteSource[] };
  systemPrompt: string;
  userPrompt: string;
  maxTokens: number;
  /** 主攻模型名(GLM-5.3 链) */
  primaryModelName: string;
  abortSignal?: AbortSignal;
  maxAttempts?: number;
  /** 正式趋势报告只运行一次同款Flash X网关链，不落旗舰模型或重复整链。 */
  flashOnly?: boolean;
  /** 兜底注入点（测试用）；生产默认真实 DeepSeek 通道 */
  deepSeekInvoke?: (args: {
    system: string;
    user: string;
    maxTokens?: number;
    abortSignal?: AbortSignal;
  }) => Promise<DeepSeekJsonChatResponse>;
  /** 主攻通道(GLM 链;含网关轨迹) */
  primaryInvoke: (modelName: string) => Promise<FallbackResponse>;
  sleepMs?: (ms: number) => Promise<void>;
}): Promise<VisualReportLlmResult> {
  const maxAttempts = params.flashOnly ? 1 : Math.max(2, params.maxAttempts ?? 3);
  const deepSeekInvoke = params.deepSeekInvoke ?? invokeDeepSeekJsonChatRaw;
  const sleep =
    params.sleepMs ??
    ((ms: number) =>
      new Promise<void>((resolve) => {
        const onAbort = () => {
          clearTimeout(t);
          resolve();
        };
        const t = setTimeout(() => {
          params.abortSignal?.removeEventListener("abort", onAbort);
          resolve();
        }, ms);
        params.abortSignal?.addEventListener("abort", onAbort, { once: true });
      }));
  let lastErr = "";
  const attempts: VisualReportAttemptTrace[] = [];
  const buildErr = (aborted: boolean) =>
    new VisualReportAttemptsError(
      aborted
        ? `趋势报表任务已截止（实际执行 ${attempts.length}/${maxAttempts} 次）${lastErr ? `：${lastErr.slice(0, 200)}` : ""}`
        : `趋势报表生成失败（实际执行 ${attempts.length}/${maxAttempts} 次）${lastErr ? `：${lastErr.slice(0, 200)}` : ""}`,
      attempts,
      aborted,
    );
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    // 复审 P1-3：每轮顶部先查硬截止,截止后一个通道都不许再碰
    if (params.abortSignal?.aborted) throw buildErr(true);
    // 前两攻 GLM-5.3 链(主力),末攻兜底 DeepSeek 经济档
    const useFallback = !params.flashOnly && attempt >= maxAttempts;
    const engine: VisualReportEngine = useFallback ? "openrouter_deepseek" : "glm_5_3";
    const modelName = useFallback ? DEEPSEEK_ECONOMY_MODEL : params.primaryModelName;
    attempts.push({ attempt, engine, modelName });
    try {
      const response: FallbackResponse = useFallback
        ? await deepSeekInvoke({
            system: params.systemPrompt,
            user: params.userPrompt,
            maxTokens: params.maxTokens,
            abortSignal: params.abortSignal,
          })
        : await params.primaryInvoke(modelName);
      const choice0 = response.choices?.[0];
      const content = choice0?.message?.content;
      const { parsed, rawBody } = parseVisualReportJson(typeof content === "string" ? content : "", params.reportContract);
      if (response.gatewayTrace) attempts[attempts.length - 1].gatewayTrace = response.gatewayTrace;
      return {
        parsed,
        rawBody,
        engine,
        modelName,
        attempt,
        finishReason: choice0?.finish_reason ?? null,
        promptTokens: response.usage?.prompt_tokens ?? null,
        completionTokens: response.usage?.completion_tokens ?? null,
        upstreamModel: String(response.model ?? "").trim() || null,
        upstreamProvider: String(response.provider ?? "").trim() || null,
        gateway: String(response.gateway ?? response.provider ?? (useFallback ? "openrouter" : "")).trim() || null,
        gatewayAttemptsPerformed: countGatewayCalls(attempts),
        gatewayTraceSummary: summarizeGatewayTrace(attempts),
      };
    } catch (attemptErr) {
      lastErr = attemptErr instanceof Error ? attemptErr.message : String(attemptErr);
      const gwTrace = (attemptErr as { gatewayTrace?: VisualReportAttemptTrace["gatewayTrace"] })?.gatewayTrace;
      if (gwTrace) attempts[attempts.length - 1].gatewayTrace = gwTrace;
      // 内容安全拒绝不能被报表外层重试吞掉；仍由既有错误包装承接退款和遥测。
      if (isSseContentSafetyError(attemptErr)) throw buildErr(false);
      console.warn(`[generateVisualReport] LLM 第 ${attempt}/${maxAttempts} 次失败: ${lastErr.slice(0, 240)}`);
      // 硬截止已触发时立即放弃（复审 P1-2/P1-3）：真实次数入错误,退避可被截止打断
      if (params.abortSignal?.aborted) throw buildErr(true);
      if (attempt < maxAttempts) {
        await sleep(400 * attempt);
        if (params.abortSignal?.aborted) throw buildErr(true);
      }
    }
  }
  throw buildErr(false);
}
