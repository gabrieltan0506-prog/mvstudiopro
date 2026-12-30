import { assertCompleteTopicText, bindTopicEvidence, resolveTopicWindowDays } from "../../shared/platformTopicIntegrity";
import { buildMarketingPrompt, isMarketingContext } from "../../shared/marketingSkills.js";
import { advisorInstructions, validateAdvisorReply, bindVideoIdea, ideaContext, ideaInstructions } from "./videoIdeaRecommendation.js";
import type { IdeaRequest } from "../../shared/videoIdeaRecommendation.js";
import { readShortlistTrendBriefs } from "./platformTopicTrends";
import { assertSpokenPerformance } from "../../shared/spokenPerformance.js";
import { ExpandEvidencePersistenceError, type PlatformExpandEvidence } from "./platformTopicExpandEvidence.js";
import { buildViralRolePrompt, buildViralMethodPlan, selectViralCreationMethods, VIRAL_METHOD_VERSION } from "../../shared/viralCreationMethods.js";
import { XHS_PACKAGE_OUTPUT_PROMPT, auditXhsCreationPackage, connectXhsPackageToBlueprint } from "../../shared/xhsCreationPackage.js";
import { XHS_CONTENT_SKILL_ID, XHS_CONTENT_GUIDANCE, XHS_TEXT_MODEL, XHS_TEXT_HOPS, xhsTopicCount, buildXhsGrowthEvidence, type XhsGrowthEvidence } from "../../shared/xhsContentStrategy.js";
import { MANHUA_ADVISOR_HOPS, manhuaAdvisorReasoningEffort } from "./openrouterDeepSeekV41Flash";
/**
 * 选题初选（20）与勾选扩写（5–6）LLM 服务。
 */
import { nanoid } from "nanoid";
import {
  GLM_54_OPENROUTER_MODEL,
  GLM_53_EVOLINK_MODEL,
  GLM_53_OPENROUTER_MODEL,
  OPENROUTER_GLM_PROVIDER_LOCK,
  glm53ReasoningEffort,
} from "./glmModels.js";
import { assertSseContentSafety, isSseContentSafetyError, isSseIncompleteStreamError, isSseResponse, readGlmSseStream } from "./sseChatStream.js";
import { extractFirstChoicePlainText, invokeLLM, isTransientLlmError } from "../_core/llm.js";
import { getPlatformStage2OpenAiModel } from "../config/platformSwitches.js";
import { TRPCError } from "@trpc/server";
import {
  PLATFORM_TOPIC_EXPAND_MAX,
  PLATFORM_TOPIC_EXPAND_MIN,
  PLATFORM_TOPIC_SHORTLIST_DEFAULT,
  clampTopicShortlistCount,
  buildGraphicNotePagesFromBlueprint,
  dedupeTopicShortlist,
  deriveTopicDedupeKey,
  ensureAuthorityCiteInCopy,
  normalizeCommentHook,
  platformTopicShortlistItemSchema,
  rankTopicShortlistByViralScore,
  normalizePlatformTopicExpandEngine,
  type PlatformTopicExpandEngineId,
  type PlatformTopicShortlistItem,
} from "../../shared/platformTopicShortlist.js";
import { ensureMedicalResourceCiteInCopy } from "../../shared/medicalResourceLibrary.js";
import {
  planDiverseBlueprintSkillRoutes,
  resolveSkillPoolIds,
  routePlatformSkillIdsForLane,
  type PlatformSkillLane,
} from "../../shared/platformSkillRouter.js";
import { listAllPlatformSkillsForUser, composePlatformSkillsPromptBlock } from "./platformSkillsService.js";
import { PLATFORM_HIGH_CTR_TITLE_COVER_GUIDANCE } from "../../shared/platformCreatorInsightFraming.js";
import {
  buildStoryboardCellsFromStepScript,
  normalizePlatformStoryboardCells,
} from "../../shared/platformStoryboardCells.js";
import { platformEngineEffort } from "../../shared/platformEngineTiers.js";
import {
  platformTopicGoalLabel,
  platformTopicGoalPromptLine,
} from "../../shared/platformPersonaPolish.js";

/**
 * 初选的推理档。
 *
 * 用户 2026-08-06：「选题用 medium 就好，吐出来给用户再用 high 来润色即可，这样快一点也省钱」。
 * 当前初选跑在卓越档（GLM FlashX）上，它的三级是 low|high|max，中档即 high——
 * 旧代码一直发 max，是这条链最慢也最贵的一环。
 */
const SHORTLIST_REASONING_EFFORT = platformEngineEffort("shortlist", "superb");

/**
 * 免费试跑的用量键。
 *
 * 单独记一条日志而不是查扣费记录：免费那次扣 0 积分，`deductCreditsAmount`
 * 在 0 的时候直接返回、什么都不写，光靠扣费流水数不出「头 3 次 + 每天 1 次」。
 */
export const PLATFORM_TOPIC_SHORTLIST_FREE_ACTION = "platformTopicShortlistFree";

function startOfTodayLocal(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

/**
 * 成功通道计数。
 *
 * 抽成导出函数是因为测试原先自建了一份一样的 reduce —— 生产实现被删掉或改错，
 * 测试照样全绿。测的是复制品就等于没测。
 */
export function countSuccessfulGateways(
  rows: readonly { gateway: string }[],
): Record<string, number> {
  return rows.reduce<Record<string, number>>((counts, item) => {
    counts[item.gateway] = (counts[item.gateway] || 0) + 1;
    return counts;
  }, {});
}

export async function countPlatformTopicShortlistFreeEver(userId: number): Promise<number> {
  const { getDb } = await import("../db.js");
  const { stripeUsageLogs } = await import("../../drizzle/schema.js");
  const { and, count, eq } = await import("drizzle-orm");
  const db = await getDb();
  if (!db) return 0;
  const [row] = await db
    .select({ c: count() })
    .from(stripeUsageLogs)
    .where(
      and(
        eq(stripeUsageLogs.userId, userId),
        eq(stripeUsageLogs.action, PLATFORM_TOPIC_SHORTLIST_FREE_ACTION),
      ),
    );
  return Number(row?.c || 0);
}

export async function countPlatformTopicShortlistFreeToday(userId: number): Promise<number> {
  const { getDb } = await import("../db.js");
  const { stripeUsageLogs } = await import("../../drizzle/schema.js");
  const { and, count, eq, gte } = await import("drizzle-orm");
  const db = await getDb();
  if (!db) return 0;
  const [row] = await db
    .select({ c: count() })
    .from(stripeUsageLogs)
    .where(
      and(
        eq(stripeUsageLogs.userId, userId),
        eq(stripeUsageLogs.action, PLATFORM_TOPIC_SHORTLIST_FREE_ACTION),
        gte(stripeUsageLogs.createdAt, startOfTodayLocal()),
      ),
    );
  return Number(row?.c || 0);
}

export async function logPlatformTopicShortlistFreeUse(params: {
  userId: number;
  topics: number;
  masked: number;
}): Promise<void> {
  const { getDb } = await import("../db.js");
  const { stripeUsageLogs } = await import("../../drizzle/schema.js");
  const db = await getDb();
  if (!db) return;
  await db.insert(stripeUsageLogs).values({
    userId: params.userId,
    action: PLATFORM_TOPIC_SHORTLIST_FREE_ACTION,
    creditsCost: 0,
    isFreeQuota: 1,
    description: `选题免费试跑 ${params.topics} 条（另有 ${params.masked} 条未生成待解锁）`,
    balanceAfter: null,
  });
}

const EXPANDED_BLUEPRINT_REQUIRED_FIELDS = ["title", "copywriting", "detailedScript"] as const;

/**
 * 扩写结果必须是**能用的** blueprint，不只是「能解析的 JSON」。
 *
 * 只查 typeof === "string" 不够：`title: ""` 也是 string，会一路通过门禁，
 * 到下游变成空标题的空壳，而钱已经计了。所以空串与纯空白同样判失败。
 */
export function assertUsableExpandedBlueprint(raw: string): void {
  const parsed = extractJsonObject(raw) as Record<string, unknown> | null;
  const bp =
    parsed && typeof parsed.blueprint === "object" && parsed.blueprint
      ? (parsed.blueprint as Record<string, unknown>)
      : parsed;

  const missing = EXPANDED_BLUEPRINT_REQUIRED_FIELDS.filter((field) => {
    const value = bp?.[field];
    return typeof value !== "string" || value.trim().length === 0;
  });

  if (!bp || missing.length > 0) {
    throw new Error(`扩写结果缺少可用字段：${missing.join(",") || "blueprint"}`);
  }
}

function extractJsonObject(raw: string): unknown {
  const t = String(raw || "").trim();
  if (!t) return null;
  try {
    return JSON.parse(t);
  } catch {
    /* fallthrough */
  }
  const m = t.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    return JSON.parse(m[0]);
  } catch {
    return null;
  }
}


async function resolvePoolAndPrompt(params: {
  userId: number | string;
  enabledSkillIds?: string[] | null;
  skillIds: string[];
  allowBloggerTitle?: boolean;
}): Promise<string> {
  const all = await listAllPlatformSkillsForUser(params.userId);
  const byId = new Map(all.map((s) => [s.id, s]));
  const orderedIds = params.skillIds.includes(XHS_CONTENT_SKILL_ID)
    ? [XHS_CONTENT_SKILL_ID]
    : params.skillIds;
  const selected = orderedIds.map((id) => byId.get(id)).filter(Boolean) as typeof all;
  const { composeBloggerTitlePolicyPrompt } = await import("../../shared/platformNativeVariants.js");
  const blogger = composeBloggerTitlePolicyPrompt(Boolean(params.allowBloggerTitle));
  return [composePlatformSkillsPromptBlock(selected), blogger].filter(Boolean).join("\n\n");
}

export async function generatePlatformTopicShortlist(params: {
  userId: number | string;
  context?: string;
  creationPlatforms?: Array<"xiaohongshu" | "douyin">;
  enabledSkillIds?: string[] | null;
  allowBloggerTitle?: boolean;
  existingTitles?: string[];
  stage1Seeds?: Array<{ title?: string; hook?: string }>;
  ideaRequest?: IdeaRequest;
  /** 生成条数，默认 6，最大见 PLATFORM_TOPIC_SHORTLIST_MAX */
  count?: number | null;
  /** 用户在页面上选的时间窗口：热门样本按它裁，出题才贴当下（用户 2026-08-06） */
  windowDays?: number | null;
  /** 蓝海词（扁平）：初选优先往这些词上靠，别只跟着红海热榜写 */
  blueOceanWords?: string[] | null;
  /** 蓝海词分级：一级是大方向，二级是具体切口——标题落点优先用二级词 */
  blueOceanGroups?: Array<{ primary?: string; secondary?: string[] }> | null;
  /** 这轮想获客/转化/涨粉：决定钩子与结尾动作往哪落（用户 2026-08-06） */
  topicGoal?: string | null;
}): Promise<{ advisorReply?: string; topics: PlatformTopicShortlistItem[]; diagnostics: Record<string, unknown> }> {
  params = { ...params, windowDays: resolveTopicWindowDays(params.context, params.windowDays) };
  let targetCount = clampTopicShortlistCount(params.count ?? PLATFORM_TOPIC_SHORTLIST_DEFAULT);
  const all = await listAllPlatformSkillsForUser(params.userId);
  const fallbackPoolIds =
    params.enabledSkillIds == null ? all.filter((s) => s.defaultEnabled).map((s) => s.id) : [];
  const poolIds = resolveSkillPoolIds({
    enabledSkillIds: params.enabledSkillIds,
    fallbackPoolIds,
  });

  const xhsMode = poolIds.includes(XHS_CONTENT_SKILL_ID);
  if (xhsMode) targetCount = Number(params.count) === 1 ? 1 : xhsTopicCount(params.count);
  const promptPoolIds = xhsMode ? [XHS_CONTENT_SKILL_ID] : poolIds;

  const dims = Array.from({ length: 6 }, (_, i) => ({
    dimIndex: i,
    dimName: `seed-${i + 1}`,
    seedText: [params.stage1Seeds?.[i]?.title, params.stage1Seeds?.[i]?.hook].filter(Boolean).join(" "),
  }));
  const lanePlan = planDiverseBlueprintSkillRoutes({
    poolIds,
    baseContext: params.context || "",
    dimensions: dims,
  });
  const laneSkillHints = lanePlan.map((p) => ({
    lane: p.lane,
    skills: p.selectedIds,
  }));

  const skillsBlock = await resolvePoolAndPrompt({
    userId: params.userId,
    enabledSkillIds: params.enabledSkillIds,
    skillIds: promptPoolIds.slice(0, 14),
    allowBloggerTitle: params.allowBloggerTitle,
  });

  const { listOfficialCampaigns, pickLinkedCampaignsForTopic, ensureOfficialCampaignSeedsLoaded } = await import(
    "./platformOfficialCampaigns"
  );
  if (!xhsMode) await ensureOfficialCampaignSeedsLoaded();
  const featuredCampaigns = xhsMode ? [] : await listOfficialCampaigns({
    platform: "xiaohongshu",
    featuredOnly: true,
  });
  const { briefs: trendBriefs, status: trendStatus, xhsGrowthEvidence, douyinGrowthEvidence, readDiagnostics } = await readShortlistTrendBriefs(
    params.windowDays, xhsMode, params.context || "", params.creationPlatforms,
  );
  const blueOceanGroups = (params.blueOceanGroups || [])
    .map((g) => ({
      primary: String(g?.primary || "").trim(),
      secondary: Array.from(
        new Set(
          (Array.isArray(g?.secondary) ? g!.secondary! : [])
            .map((s) => String(s || "").trim())
            .filter((s) => s.length > 0 && s.length <= 24),
        ),
      ).slice(0, 8),
    }))
    .filter((g) => g.primary.length > 0)
    .slice(0, 12);
  const blueOceanWords = Array.from(
    new Set(
      [
        ...(params.blueOceanWords || []),
        ...blueOceanGroups.flatMap((g) => [g.primary, ...g.secondary]),
      ]
        .map((w) => String(w || "").trim())
        .filter((w) => w.length > 0 && w.length <= 24),
    ),
  ).slice(0, 28);
  const goalPromptLine = platformTopicGoalPromptLine(params.topicGoal);
  const campaignBrief = featuredCampaigns.slice(0, 10).map((c) => ({
    name: c.name,
    category: c.category,
    personaFit: c.personaFit,
    topicHooks: c.topicHooks.slice(0, 2),
  }));

  const baseSystem = xhsMode ? `${buildViralRolePrompt("shortlist", undefined, undefined, "database")}
只输出json对象 {"topics":[...]}，恰好${targetCount}条互不重复选题。本次平台由user.targetPlatforms指定；参考其各自证据，不强制小红书为主。
每条包含title(4–120字)、hookSketch(完整说明切口，建议200字内，不要截断)、conveyGoal(用完整句子说明方向与承接动作，建议240字内，不要截断)、skillsUsed(只用池内真实ID)、primaryLane(default或适合赛道)、formatHint(图文或短视频)、dedupeKey(≤80字)、commentHook(≤3字)、viralScore(0–100主观创意分)、viralReason(用完整句子说明适配依据，不是概率，不要写到一半)、commentHeat(主观讨论潜力)。linkedCampaigns仅在真实活动与需求相关时选，否则空数组。
资料方法库methodLibrary须实际用于人群场景、标题承诺、可制作画面和承接动作。Growth摘要按词召回，只是候选，不保证语义相关；逐条核对实际标题与本轮具体需求。词面相同但用途不同（教学与服饰、健康与娱乐剧情、家庭分工与技术分工等）必须舍弃，不能据此编写适配理由。引用只能证明已读到的标题、日期、来源和采集时互动，不把标题里的宣称当事实。无相关Growth样本就给待验证创意，不能补假引用。样本为空时，不要在title、hookSketch、conveyGoal或viralReason中写平台零条、无样本、读取状态或Growth诊断；内部证据字段保留真实空结果，面向用户的说明专注内容本身，不冒称数据验证。蓝海词只是候选搜索词，不自动证明低竞争。用户要求页数/时长后续照办，本阶段不写完整稿或生成图片。
${XHS_CONTENT_GUIDANCE}
${goalPromptLine}` : `你是平台选题初选编辑。只输出 JSON，不要 Markdown。
任务：基于人设与 Skill 池，生成恰好 ${targetCount} 条**互不重复**的选题初选（不是完整长文）。
${PLATFORM_HIGH_CTR_TITLE_COVER_GUIDANCE}
硬约束：
1. 每条必须含：title, hookSketch, conveyGoal, skillsUsed(数组,从池内真实 id 选), primaryLane(fmcg|forensic|crossover|contrast|default), formatHint(图文|短视频), dedupeKey, commentHook(≤3个汉字生活词), linkedCampaigns(1–2个官方活动名，必须从下方 officialCampaigns.name 选)。
2. 同人物/同母题只能出现一次（如王安石、苏轼、深夜高压各最多一条）。
3. skillsUsed 必须能解释这条要传达什么；conveyGoal 写清「要传达的核心」1–2 句。
4. 至少一半 formatHint=图文；赛道尽量拉开（参考 laneHints）。
5. hookSketch 把反差钉再拧紧一句（可比 title 更拧）。**选题结构对齐雪糕公式**：一眼懂生活局 → 痛点1（猫腻/反常识）→ 痛点2（后果）→ 以后会选。conveyGoal 写成能力感（如「以后懂怎么选雪糕」），不要写成「理解添加糖代谢机制」。禁止空壳「博主」自称（除非政策允许）。
6. 对外解法话术用「在这里我先分享一些」，禁止写「半成本/半成品解法」刺耳词。
7. 图文向选题对标高赞合集笔记（m1）：封面「城市+时段+大数字场次+价值钉」；总览墙+细卡；**笔记要丰富（规划 8–12 页）**。短视频向对标 m2：只推3个；字幕一句一钉；**成片约 1.5–2 分钟，硬上限 ≤2 分半**，不要规划成长片。
8. 要有生活画面与烟火气，不是方法论课；优先把官方活动话题与人设方向结合（暑假生活/城市漫步/好物测评/运动日常/读书笔记等）；标题可用 [关键词]｜双拍、自嘲幽默、季节钉子。
9. 同批至少 **60%** 选题 primaryLane=contrast 或标题明显含数字拧巴/结果颠倒/身份错位；禁止整批评「××的正确打开方式」「××注意事项」这类正确无聊题。
10. 钩子气质优先对齐小红书信息流网感，并兼顾 B站/抖音节奏（trend 以小红书为主、B站抖音为辅）。
11. **先读 trendHot 再动笔（硬）**：user JSON 的 \`trendHot\` 是各平台当前热门标题与高频标签（小红书主、B站/抖音辅）。必须先从中找出**正在被讨论的生活话题与情绪**，再改写成本人设能讲的选题。
   - 方向一律取**生活化、趣味化、幽默风趣、容易引起共鸣**：日常场景里的小尴尬、小执念、明知不对还是会做的事、朋友之间会互相转发的那种。
   - **禁止照抄** trendHot 的标题字面；只借话题与情绪。
   - **改不动就别硬套**：某条热门与本人设八竿子打不着时直接放弃，不要强行嫁接成四不像。
12. **反论文腔（硬）**：title 与 hookSketch 要像人说话——口语、有画面、有情绪。禁止「浅析／探究／指南／全解析／方法论／正确打开方式／注意事项／深度解读」这类腔调；禁止把名词堆成学术标题。写完自检一句：这条出现在信息流里，用户是会停下来还是直接划走？会划走就重写。
13. **本轮只出选题，不写文案（硬）**：不要输出正文、脚本、分镜或封面提示词。用户先挑，挑中哪条再单独去写文案与封面。
14. **每条必须给创意评分（不是爆款概率）**：\`viralScore\`（0–100 整数）与 \`viralReason\`（用完整句子说清选题适配依据，不要写到一半）。打分只看三件事——① 是否踩中 \`trendHot\` 里正在被讨论的话题或情绪（命中越准分越高）；② 反差/好奇缺口是否够拧；③ 是否容易引起共鸣、让人想转发给朋友。**分数要拉开**，不要全给 70–80；明显平庸的就给低分。
15. **每条还要给评论区热度**：\`commentHeat\`（0–100 整数）——这条发出去，**评论区会不会有人抢着说话**。参考 \`trendHot[].commentHotTitles\`（按评论数排的样本，\`commentPerThousandLikes\` 是每千赞带来的评论数，这个值高说明是「大家真的想留言」而不只是点赞收藏）。
   高分特征：能站队但不撕裂、有争议但安全；有具体问题可回答；能让人晒自己的经历/家里/同款；求链接求教程求配方；有明确可对号入座的身份（久坐党/带娃的/租房的）。
   低分特征：只能「学到了」然后划走的科普；说完就没下文的结论帖；没有让人接话的口子。
   \`commentHeat\` 与 \`viralScore\` **要分开判断**——有的题很容易转发但没人留言，有的题不见得爆但评论区会炸；两个分数不必一致。
${
  blueOceanWords.length
    ? `16. **蓝海词优先（硬）**：user JSON 的 \`blueOceanWords\` 是本人设算出来的低竞争高潜力词${
        blueOceanGroups.length
          ? `；\`blueOceanGroups\` 给了分级——\`primary\` 是一级大方向，\`secondary\` 是二级具体切口。**标题落点优先用二级词**，一级词只用来定方向，别把一级大词直接当标题写`
          : ""
      }。**至少三分之一**选题要落在这些词覆盖的话题上，命中的在 \`blueOceanHit\` 里写上用到的词（没命中就给空数组）。这些词是用来抢没人写的位置的——不要为了蹭热榜把它们全丢掉，也不要生硬堆词，要把词还原成生活场景再出题。`
    : ""
}
${goalPromptLine ? `17. **本轮目标（硬）**：${goalPromptLine}` : ""}
输出：{ "topics": [ ...恰好${targetCount}条，每条含 viralScore / viralReason / commentHeat${
    blueOceanWords.length ? " / blueOceanHit" : ""
  } ] }
`;

  const ideaSource = params.ideaRequest ? ideaContext(params.context || "", params.ideaRequest) : undefined;
  const system = `${baseSystem}${ideaSource ? ideaInstructions : ""}${ideaSource?.conversation ? advisorInstructions : ""}
【本轮交付合同】所有title、hookSketch、conveyGoal、viralReason必须完整，不为字数建议截断，不输出内部指令名称、变量名或“人设空壳禁令”等规则措辞。后三项使用完整句子并以句号、问号或叹号结束。
每条额外输出evidenceRefs数组，每项{platform:"xiaohongshu"或"douyin",id:"已提供样本的真实id"}。只引用与该题具体场景相关、窗口内发布、有来源与互动记录的样本；找不到就空数组，理由仅谈创意适配，不能说近期热门、数据验证或保证爆款。不得自造ID、链接、日期或互动量。viralScore只是创意优先级，不是概率。`;

  const user = JSON.stringify({
    ...ideaSource,
    personaContext: String(params.context || "").slice(0, xhsMode ? 8000 : 6000),
    marketingGuidance: buildMarketingPrompt({ stage: "shortlist", context: params.context || "" }),
    skillPoolIds: poolIds,
    laneHints: laneSkillHints,
    stage1Seeds: (params.stage1Seeds || []).slice(0, 6),
    ...(xhsMode ? { methodLibrary: selectViralCreationMethods(params.context || ""), methodVersion: VIRAL_METHOD_VERSION, methodPlan: buildViralMethodPlan(params.context || "", params.topicGoal) } : {}),
    targetPlatforms: xhsMode ? (params.creationPlatforms || ["xiaohongshu"]) : undefined,
    avoidTitles: (params.existingTitles || []).slice(0, 40),
    skillsBrief: skillsBlock.slice(0, 8000),
    officialCampaigns: campaignBrief,
    trendHot: trendBriefs,
    ...(xhsGrowthEvidence ? { xhsGrowthEvidence } : {}),
      ...(douyinGrowthEvidence ? { douyinGrowthEvidence } : {}),
    ...(blueOceanWords.length ? { blueOceanWords } : {}),
    ...(blueOceanGroups.length ? { blueOceanGroups } : {}),
    ...(goalPromptLine ? { topicGoal: platformTopicGoalLabel(params.topicGoal) } : {}),
    ...(Number(params.windowDays) > 0
      ? { trendWindowDays: Number(params.windowDays), trendWindowNote: xhsMode ? "小红书与抖音分别使用所属平台证据摘要及严格时间窗口" : "trendHot 已按该窗口裁过" }
      : {}),
  });

  const maxTokens = Math.min(24000, 12000 + Math.max(0, targetCount - 12) * 600);
  // 个性化推荐与初选在同一次请求完成。仅此入口固定版本，其他模式沿用原设置。
  const shortlistModel = ideaSource ? GLM_54_OPENROUTER_MODEL : xhsMode ? XHS_TEXT_MODEL : getPlatformStage2OpenAiModel();
  const shortlistEffort = ideaSource ? "high" : SHORTLIST_REASONING_EFFORT;
  const invokeShortlist = () =>
    invokeLLM({
      provider: "openai",
      modelName: shortlistModel,
      ...(ideaSource ? { singleAttempt: true } : {}),
      // 20–30 条时输出会明显变长，按条数抬上限，避免 JSON 被截断解析失败
      max_tokens: Math.max(maxTokens, 24_000),
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      // 用户 2026-08-06：选题用中档就好，快且省；出完再用高档去润色背景
      reasoningEffort: shortlistEffort,
    });

  let emptyRetried = false;
  console.info(
    `[generatePlatformTopicShortlist] 开始 LLM count=${targetCount} reasoning=${shortlistEffort} model=${shortlistModel} trendStatus=${trendStatus} trendPlatforms=${trendBriefs.length}`,
  );
  /**
   * 三次机会：空回与上游抖动（空 200 / 心跳残包）都重试。
   * 2026-08-06 实测 OpenRouter 以 200 返回空 body，旧代码直接抛死，用户面上是「初选失败」。
   */
  let res: Awaited<ReturnType<typeof invokeShortlist>> | null = null;
  let llmText = "";
  let lastErr: unknown = null;
  const maxAttempts = ideaSource ? 1 : 3;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      res = await invokeShortlist();
      llmText = extractFirstChoicePlainText(res).trim();
      if (["length", "max_tokens"].includes(String(res.choices?.[0]?.finish_reason || ""))) {
        throw new Error("选题输出达到长度上限，未接收残缺结果，请减少本次选题数量");
      }
      if (llmText) break;
      if (ideaSource) throw new Error("本次未收到完整的创意推荐，原选题已保留。");
      emptyRetried = true;
      console.warn(`[generatePlatformTopicShortlist] 空回（max）第 ${attempt} 次`);
    } catch (e) {
      lastErr = e;
      if (attempt === maxAttempts || !isTransientLlmError(e)) throw e;
      emptyRetried = true;
      console.warn(
        `[generatePlatformTopicShortlist] 上游抖动重试 ${attempt}/3 · ${
          e instanceof Error ? e.message.slice(0, 160) : e
        }`,
      );
      await new Promise((r) => setTimeout(r, attempt * 4000));
    }
  }
  if (!llmText && lastErr) throw lastErr;
  if (!llmText) {
    console.error(
      "[generatePlatformTopicShortlist] 两次空回 · finish_reason=",
      (res as { choices?: Array<{ finish_reason?: string }> })?.choices?.[0]?.finish_reason,
      "· trendStatus=",
      trendStatus,
    );
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "选题初选模型返回空内容（已自动重试），请稍后重试",
    });
  }
  const parsed = extractJsonObject(llmText) as { topics?: unknown; advisorReply?: unknown } | null;
  const rawList = Array.isArray(parsed?.topics) ? parsed!.topics : [];
  if (!rawList.length) {
    console.error(
      "[generatePlatformTopicShortlist] JSON 无 topics · preview:",
      ideaSource ? "个性化内容已隐藏" : llmText.slice(0, 400),
    );
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "选题初选解析失败（模型未返回 topics 数组），请重试",
    });
  }
  const seenIdeas = new Set<number>();
  const normalized: PlatformTopicShortlistItem[] = [];
  for (const row of rawList) {
    if (!row || typeof row !== "object") throw new Error("选题条目不完整，未替换已有结果");
    const r = row as Record<string, unknown>;
    const title = String(r.title || "").trim();
    assertCompleteTopicText(r);
    const lane = (["fmcg", "forensic", "crossover", "contrast", "virtual", "default"].includes(String(r.primaryLane))
      ? String(r.primaryLane)
      : "default") as PlatformSkillLane;
    const routed = routePlatformSkillIdsForLane({
      poolIds,
      lane,
      sheetKind: String(r.formatHint || "").includes("图文") ? "graphic" : "video",
    });
    const skillsUsedRaw = Array.isArray(r.skillsUsed)
      ? r.skillsUsed.map(String).filter(Boolean)
      : routed.selectedIds;
    const skillsUsed = Array.from(
      new Set([...(xhsMode ? [XHS_CONTENT_SKILL_ID] : []), ...skillsUsedRaw.filter((id) => poolIds.includes(id)), ...routed.selectedIds]),
    ).slice(0, 12);
    const item = {
      ...(ideaSource ? { videoIdeaId: bindVideoIdea(r, ideaSource, seenIdeas) } : {}),
      evidenceBindingVersion: "topic-v1" as const,
      xhsGrowthEvidence: bindTopicEvidence(r.evidenceRefs, `${title} ${r.hookSketch}`, xhsGrowthEvidence),
      douyinGrowthEvidence: bindTopicEvidence(r.evidenceRefs, `${title} ${r.hookSketch}`, douyinGrowthEvidence),
      ...(xhsMode ? { creationPlatforms: params.creationPlatforms || ["xiaohongshu"] } : {}),
      // 身份由服务端创建，避免模型重复ID串选题、恢复或免费重试记录。
      id: nanoid(16),
      title,
      hookSketch: String(r.hookSketch || r.hook || title).trim(),
      conveyGoal: String(r.conveyGoal).trim(),
      skillsUsed: skillsUsed.length ? skillsUsed : routed.selectedIds.slice(0, 8),
      primaryLane: lane,
      formatHint: String(r.formatHint || "").includes("短视频") ? ("短视频" as const) : ("图文" as const),
      dedupeKey: String(r.dedupeKey || deriveTopicDedupeKey(title, String(r.hookSketch || ""))).slice(0, 80),
      commentHook: normalizeCommentHook(r.commentHook),
      linkedCampaigns: Array.isArray(r.linkedCampaigns)
        ? r.linkedCampaigns
            .map((x) => {
              if (typeof x === "string") return x.trim();
              if (x && typeof x === "object") {
                const o = x as Record<string, unknown>;
                for (const k of ["name", "title", "label", "text", "campaign"]) {
                  if (typeof o[k] === "string" && String(o[k]).trim()) return String(o[k]).trim();
                }
              }
              return "";
            })
            .filter((s) => s && s !== "[object Object]")
            .slice(0, 4)
        : undefined,
      viralScore: (() => {
        const n = Math.round(Number(r.viralScore));
        return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : undefined;
      })(),
      viralReason: String(r.viralReason).trim(),
      commentHeat: (() => {
        const n = Math.round(Number(r.commentHeat));
        return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : undefined;
      })(),
    };
    const checked = platformTopicShortlistItemSchema.safeParse(item);
    if (checked.success) {
      const linked = xhsMode ? [] :
        checked.data.linkedCampaigns && checked.data.linkedCampaigns.length
          ? checked.data.linkedCampaigns
          : await pickLinkedCampaignsForTopic({
              lane: checked.data.primaryLane,
              title: checked.data.title,
              formatHint: checked.data.formatHint,
              limit: 2,
            });
      normalized.push({ ...checked.data, linkedCampaigns: linked });
    } else {
      throw new Error("选题字段未通过完整性检查，未截断或替换已有结果");
    }
  }

  const topics = rankTopicShortlistByViralScore(
    dedupeTopicShortlist(normalized, {
      existingTitles: params.existingTitles,
      max: targetCount,
    }),
  );

  if (!topics.length) {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: `选题初选过滤后为空（原始 ${rawList.length} 条 / 校验通过 ${normalized.length} 条），请调整人设或减少已有标题后重试`,
    });
  }

  if (topics.length < targetCount) {
    throw new Error(`选题去重后数量不足：需要 ${targetCount} 条，实际 ${topics.length} 条；本次不交付残缺批次`);
  }

  return {
    ...(ideaSource?.conversation ? { advisorReply: validateAdvisorReply(ideaSource, parsed?.advisorReply, topics) } : {}),
    topics,
    diagnostics: {
      poolCount: poolIds.length,
      rawCount: rawList.length,
      afterDedupe: topics.length,
      targetCount,
      lanes: topics.map((t) => t.primaryLane),
      trendStatus,
      trendRead: readDiagnostics,
      trendPlatforms: trendBriefs.map((b) => `${b.platform}:${b.hotTitles.length}`),
      trendWindowDays: Number(params.windowDays) > 0 ? Number(params.windowDays) : null,
      blueOceanWordCount: blueOceanWords.length,
      reasoningUsed: shortlistEffort,
      emptyRetried,
      viralScores: topics.map((t) => t.viralScore ?? null),
      commentHeats: topics.map((t) => t.commentHeat ?? null),
    },
  };
}

/**
 * 扩写可选引擎：GLM FlashX 主用并以 DeepSeek 兜底；qwen3.8-max 套餐后 Evolink 首发、OpenRouter 兜底（暂不改序，见下方说明）；
 * deepseek-v4 经济档（2026-08-15 用户拍板）走 OpenRouter，两抖后兜底轻快档。
 * 真源在 shared/platformTopicShortlist（前端/路由/worker 共用归一化，防各自回落下架模型）。
 */
export type PlatformTopicExpandEngine = PlatformTopicExpandEngineId;

const EXPAND_EVOLINK_DIRECT_CHAT_URL = String(
  process.env.EVOLINK_DIRECT_CHAT_COMPLETIONS_URL || "https://direct.evolink.ai/v1/chat/completions",
).trim();

/** 长稿输出预算上限；实际模型和推理由统一文本策略控制。 */
const EXPAND_MAX_COMPLETION_TOKENS = 32_000;
/** Qwen 3.8 Max 输出上限（2026-08-12 用户拍板 65k）：单价低（$5.295/M），给足思考与长稿余量 */
const EXPAND_QWEN_MAX_COMPLETION_TOKENS = 65_536;

/**
 * 经济档唯一模型常量（审查 2026-08-18 建议2：请求与遥测必须同源，禁止双份定义）。
 * 0911 用户令：原来的 `deepseek/deepseek-v4-pro-0813` 三天后下架，换 GLM 5.3（长文本旗舰，
 * 不是读图的 GLM 5.3 Flash）；OpenRouter 主路锁 Z.AI 自营，换不动落 EvoLink 同款 `glm-5.3`。
 */
export const ECONOMY_MODEL = GLM_53_OPENROUTER_MODEL;
/** EvoLink 兜底同款（OpenRouter 打不通时走这家） */
export const ECONOMY_MODEL_EVOLINK = GLM_53_EVOLINK_MODEL;
/** @deprecated 旧名（曾是 DeepSeek 档）；遥测与测试统一读 ECONOMY_MODEL */
export const DEEPSEEK_ECONOMY_MODEL = ECONOMY_MODEL;

/**
 * 经济档直连 OpenRouter。口径修正（2026-08-15 用户复核）：推理要开（high，与稳定/轻快档
 * 对等公平，实测质量更强、推理 token 也便宜），教训在「预算」——max_tokens 给 65K
 * （用户实战口径：平时 65K、大批量 200K 也照样便宜），小预算才会被推理吃光正文零字。
 */
/** 请求体独立成函数供测试断言（审查返工 7：65K/推理档/require_parameters 全链可验证） */
export function buildDeepSeekExpandRequestBody(params: {
  system: string;
  user: string;
  /** 可选输出预算；缺省 65_536 维持扩写既有口径（审查 P1-2：报表须传自己的运维配置值） */
  maxTokens?: number;
  /** 走哪家：默认 OpenRouter 主路，`evolink` 是 0911 新增的同款兜底 */
  gateway?: "openrouter" | "evolink";
}): Record<string, unknown> {
  const maxTokens = Math.max(8_192, Math.min(65_536, Math.floor(Number(params.maxTokens) || 65_536)));
  const messages = [
    { role: "system", content: params.system },
    { role: "user", content: params.user },
  ];
  if (params.gateway === "evolink") {
    // EvoLink GLM：恒开思考关不掉，档位走顶层 reasoning_effort（只有 low/high/max 真正生效）
    return {
      model: ECONOMY_MODEL_EVOLINK,
      messages,
      temperature: 0.55,
      max_tokens: maxTokens,
      response_format: { type: "json_object" },
      reasoning_effort: glm53ReasoningEffort("high"),
      // 0911 用户令：全链流式
      stream: true,
      stream_options: { include_usage: true },
    };
  }
  return {
    model: ECONOMY_MODEL,
    messages,
    temperature: 0.55,
    max_tokens: maxTokens,
    response_format: { type: "json_object" },
    reasoning: { effort: "high" },
    // 0911 用户令：全链流式
    stream: true,
    stream_options: { include_usage: true },
    // 审查返工 6：不带 require_parameters 时 OpenRouter 会把请求路由给不支持 reasoning/
    // response_format 的供应商并静默忽略参数；0911 再加 Z.AI 自营锁，不落转售方
    provider: { ...OPENROUTER_GLM_PROVIDER_LOCK },
  };
}

/** 经济档一次真实外呼的痕迹（终审 P2：跨网关回退要记真账） */
export type EconomyGatewayTrace = {
  gateway: "openrouter" | "evolink";
  model: string;
  outcome: "ok" | "failed" | "skipped_not_configured";
  detail?: string;
};

/** 经济档 OpenRouter 响应（choices/usage/model 供上层遥测与解析复用） */
export type DeepSeekJsonChatResponse = {
  choices?: Array<{ message?: { content?: unknown }; finish_reason?: string }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
  model?: string;
  provider?: string;
  /** 我方实际成功的网关（不等于上游 provider） */
  gateway?: "openrouter" | "evolink";
  /** 本次调用累计的真实外呼轨迹 */
  gatewayTrace?: EconomyGatewayTrace[];
};

/**
 * 通用 经济档 JSON 对话（扩写与趋势报表共用；2026-08-18 用户拍板报表切经济档）。
 * 返回完整响应对象，content 已通过业务 JSON 验真（截断/过短/非对象一律抛错，不流空壳给下游）。
 */
export async function invokeDeepSeekJsonChatRaw(params: {
  system: string;
  user: string;
  maxTokens?: number;
  /** 上游硬截止（审查 P1-1：报表 job 的 14 分钟 AbortController 必须能掐断本请求） */
  abortSignal?: AbortSignal;
}): Promise<DeepSeekJsonChatResponse> {
  const key = String(process.env.OPENROUTER_API_KEY || "").trim();
  const evolinkKey = String(process.env.EVOLINK_API_KEY || "").trim();
  if (!key && !evolinkKey) {
    const err = new Error("经济档通道未配置") as Error & { gatewayTrace?: EconomyGatewayTrace[] };
    // 复审五轮 P1-1:fetch 未发生,标记 skipped 供外呼计数排除（两家口径一致）
    err.gatewayTrace = [
      { gateway: "openrouter", model: ECONOMY_MODEL, outcome: "skipped_not_configured" },
      { gateway: "evolink", model: ECONOMY_MODEL_EVOLINK, outcome: "skipped_not_configured" },
    ];
    throw err;
  }
  /**
   * 0911 用户令：OpenRouter 主路（锁 Z.AI）打不通，落 EvoLink 同款 GLM 5.3。
   * 终审 P2：跨网关回退必须记真账——实际打了几家、最后是谁成功的，
   * 都要随响应/错误带回去，否则下游把两次外呼记成一次、还可能把 EvoLink 记成 OpenRouter。
   */
  const trace: EconomyGatewayTrace[] = [];
  const plan: Array<"openrouter" | "evolink"> = [];
  if (key) plan.push("openrouter");
  if (evolinkKey) plan.push("evolink");
  // 未配置的通道只记 skipped，不算真实外呼
  if (!key) trace.push({ gateway: "openrouter", model: ECONOMY_MODEL, outcome: "skipped_not_configured" });
  if (!evolinkKey) trace.push({ gateway: "evolink", model: ECONOMY_MODEL_EVOLINK, outcome: "skipped_not_configured" });

  let lastErr: unknown;
  for (let i = 0; i < plan.length; i++) {
    const gateway = plan[i]!;
    const model = gateway === "openrouter" ? ECONOMY_MODEL : ECONOMY_MODEL_EVOLINK;
    // 调用前已取消：一次都不发，也不虚增次数
    if (params.abortSignal?.aborted) {
      const err = Object.assign(new Error("经济档调用已取消"), { gatewayTrace: trace });
      throw err;
    }
    try {
      const json = await callEconomyGateway(gateway, params);
      trace.push({ gateway, model, outcome: "ok" });
      // 保留上游 model/provider/usage 原样，只补「我方实际是哪家网关」与累计轨迹
      return { ...json, gateway, gatewayTrace: trace };
    } catch (err) {
      lastErr = err;
      trace.push({
        gateway,
        model,
        outcome: "failed",
        detail: String((err as Error)?.message || err).slice(0, 200),
      });
      const canFallback = i < plan.length - 1 && isEconomyFallbackWorthy(err, params.abortSignal);
      if (!canFallback) break;
      console.warn(`[economy] ${gateway} GLM 5.3 失败 → 改走 ${plan[i + 1]}：${String((err as Error)?.message || err).slice(0, 160)}`);
    }
  }
  const failure = lastErr instanceof Error ? lastErr : new Error(String(lastErr));
  throw Object.assign(failure, { gatewayTrace: trace });
}

/**
 * 回落判定（0911 复审 P2 修正）：两跳是**两家厂商、两把钥匙、两个账户**，
 * OpenRouter 的 401/402/403 对 EvoLink 没有预测力，而且这类请求本来就不计费——
 * 拿它当「省钱」理由不成立，反而比旧代码更容易交白卷。以下情况不打第二家：
 * · 调用方已取消（再打也没人要结果）；
 * · 输出被截断（预算耗尽，换家一样截断）。
 * · 内容安全拒绝（必须保留拒绝语义，不跨供应商重试）。
 * 流没跑完（SSE 断流）恒可恢复：按类型短路，绝不按上游原文猜（复审 P1）。
 */
function isEconomyFallbackWorthy(err: unknown, abortSignal?: AbortSignal): boolean {
  if (abortSignal?.aborted) return false;
  if (isSseContentSafetyError(err)) return false;
  const e = err as { name?: string; message?: string } | null;
  if (e?.name === "AbortError") return false;
  if (isSseIncompleteStreamError(err)) return true;
  if (/截断/.test(String(e?.message || ""))) return false;
  return true;
}

async function callEconomyGateway(
  gateway: "openrouter" | "evolink",
  params: { system: string; user: string; maxTokens?: number; abortSignal?: AbortSignal },
): Promise<DeepSeekJsonChatResponse> {
  const key = String(
    (gateway === "openrouter" ? process.env.OPENROUTER_API_KEY : process.env.EVOLINK_API_KEY) || "",
  ).trim();
  const timeoutSignal = AbortSignal.timeout(240_000);
  const signal = params.abortSignal ? AbortSignal.any([params.abortSignal, timeoutSignal]) : timeoutSignal;
  const res = await fetch(
    gateway === "openrouter" ? "https://openrouter.ai/api/v1/chat/completions" : EXPAND_EVOLINK_DIRECT_CHAT_URL,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        ...(gateway === "openrouter"
          ? { "HTTP-Referer": "https://www.mvstudiopro.com", "X-OpenRouter-Title": "MVStudioPro" }
          : {}),
      },
      signal,
      body: JSON.stringify(buildDeepSeekExpandRequestBody({ ...params, gateway })),
    },
  );
  // 非 200 一律按文本读：HTTP 错误文案要留给上层判定，别被 strict 先抛掉（复审 P2）
  const raw = res.ok && isSseResponse(res) && res.body
    ? await readGlmSseStream(res.body, undefined, { strictCompletion: true })
    : await res.text();
  if (!res.ok) throw new Error(`经济档 HTTP ${res.status}: ${raw.slice(0, 160)}`);
  let json: DeepSeekJsonChatResponse;
  try {
    json = JSON.parse(raw) as DeepSeekJsonChatResponse;
  } catch {
    throw new Error(`经济档非 JSON 响应：${raw.slice(0, 120)}`);
  }
  assertSseContentSafety(json.choices?.[0]?.finish_reason);
  if (["length", "max_tokens"].includes(String(json.choices?.[0]?.finish_reason || ""))) {
    throw new Error("经济档输出被截断（65K 预算耗尽，异常长输出）");
  }
  const content = json.choices?.[0]?.message?.content;
  const text = typeof content === "string" ? content.trim() : "";
  if (text.length < 20) throw new Error(`经济档内容过短（${text.length} 字符）`);
  // 审查返工 4：外层 200 不代表业务 JSON 合法——content 解析不出对象就抛错换通道，
  // 不许让非 JSON 文本流到下游被拼成骨架空壳还照常收费
  if (!extractJsonObject(text)) {
    throw new Error(`经济档业务 JSON 解析失败：${text.slice(0, 120)}`);
  }
  return json;
}

async function invokeExpandViaDeepSeek(params: { system: string; user: string }): Promise<string> {
  const json = await invokeDeepSeekJsonChatRaw(params);
  const content = json.choices?.[0]?.message?.content;
  return typeof content === "string" ? content.trim() : "";
}

/**
 * 百炼 Token Plan 套餐扩写（0824 接线）。
 *
 * 为什么排在 EvoLink 之前：套餐额度是**已付费且不用即归零**的，
 * 而 EvoLink / OpenRouter 每一次都扣充值余额——
 * 「EvoLink 比 OpenRouter 便宜 12%」在「套餐零新增支出」面前不成立。
 *
 * ⚠️ 仅 qwen3.8-max 可走：套餐白名单 11 个模型里有它，没有 GLM FlashX。
 */
async function invokeExpandViaBailianPlan(params: {
  model: PlatformTopicExpandEngine;
  system: string;
  user: string;
}): Promise<string> {
  const key = String(process.env.WAN_PLAN_API_KEY || "").trim();
  const base = String(process.env.WAN_PLAN_BASE || "").trim().replace(/\/$/, "");
  if (!key || !base) throw new Error("百炼套餐通道未配置");
  const res = await fetch(`${base}/compatible-mode/v1/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: params.model,
      messages: [
        { role: "system", content: params.system },
        { role: "user", content: params.user },
      ],
      enable_thinking: true,
      max_tokens: EXPAND_QWEN_MAX_COMPLETION_TOKENS,
    }),
    // 没有时限，上游卡住会把整批扩写拖死
    signal: AbortSignal.timeout(240_000),
  });
  if (!res.ok) {
    const errText = (await res.text().catch(() => "")).slice(0, 300);
    throw new Error(`百炼套餐扩写失败 HTTP ${res.status}：${errText}`);
  }
  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: unknown }; finish_reason?: string }>;
  };
  const choice = json.choices?.[0];
  // 截断的半截 JSON 会被下游当成功收下，然后落成空壳还照样计费
  if (choice?.finish_reason === "length") {
    throw new Error("套餐扩写输出被截断");
  }
  const content = choice?.message?.content;
  return typeof content === "string" ? content.trim() : "";
}

async function invokeExpandViaEvolink(params: {
  model: PlatformTopicExpandEngine;
  system: string;
  user: string;
}): Promise<string> {
  const { getEvolinkApiKey } = await import("./gpt56CopywritingGateway.js");
  const key = getEvolinkApiKey();
  if (!key) throw new Error("扩写备用通道未配置");
  const body: Record<string, unknown> = {
    model: params.model,
    messages: [
      { role: "system", content: params.system },
      { role: "user", content: params.user },
    ],
    max_completion_tokens: EXPAND_MAX_COMPLETION_TOKENS,
  };
  if (params.model === "qwen3.8-max") {
    // Evolink Qwen：档位 low|medium|xhigh（无 max）；2026-08-12 用户拍板开到顶档，
    // 本档保持既定推理强度，勿与 thinking_budget 同传
    body.enable_thinking = true;
    body.reasoning_effort = "xhigh";
    body.max_completion_tokens = EXPAND_QWEN_MAX_COMPLETION_TOKENS;
  } else {
    // 非 Qwen 走 max_tokens（对齐 knowledgeCardDistill 先例，防封顶字段不被识别而静默失效）
    body.reasoning_effort = "max";
    body.max_tokens = EXPAND_MAX_COMPLETION_TOKENS;
    delete body.max_completion_tokens;
  }
  const res = await fetch(EXPAND_EVOLINK_DIRECT_CHAT_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(240_000),
    body: JSON.stringify(body),
  });
  const raw = await res.text();
  if (!res.ok) {
    throw new Error(`Evolink ${params.model} HTTP ${res.status}: ${raw.slice(0, 160)}`);
  }
  // 反空壳：Cloudflare 假 200 / HTML 页 / 空 content 一律抛错换通道，不许静默返回空串
  let json: { choices?: Array<{ message?: { content?: unknown } }> };
  try {
    json = JSON.parse(raw) as typeof json;
  } catch {
    throw new Error(`Evolink ${params.model} 非 JSON 响应：${raw.slice(0, 120)}`);
  }
  const content = json.choices?.[0]?.message?.content;
  const text = typeof content === "string" ? content.trim() : "";
  if (text.length < 20) {
    throw new Error(`Evolink ${params.model} 内容过短（${text.length} 字符）`);
  }
  return text;
}

export async function expandPlatformTopicPicks(params: {
  userId: number | string;
  context?: string;
  picks: PlatformTopicShortlistItem[];
  enabledSkillIds?: string[] | null;
  allowBloggerTitle?: boolean;
  /** 缺省 GLM FlashX（GLM/DeepSeek 四跳）；qwen3.8-max 直走 Evolink */
  engine?: PlatformTopicExpandEngine | null;
  /**
   * 每条写完立刻回调（后台任务据此写进度，前端一条一条冒出来）。
   *
   * 七条串行 × 单条约 3 分钟 = 二十多分钟；等全部跑完才给结果的话，用户前二十分钟
   * 面对的是一个不动的转圈（用户 2026-08-06：这样的体验开发者自己都不爽）。
   */
  onAttemptEvidence?: (event: PlatformExpandEvidence) => Promise<void>;
  onItem?: (item: {
    blueprint: Record<string, unknown>;
    index: number;
    total: number;
    elapsedMs: number;
  }) => Promise<void> | void;
}): Promise<{
  contentBlueprints: Array<Record<string, unknown>>;
  diagnostics: Record<string, unknown>;
}> {
  const picks = params.picks.slice(0, PLATFORM_TOPIC_EXPAND_MAX);
  if (picks.length < PLATFORM_TOPIC_EXPAND_MIN) {
    throw new Error(`请至少勾选 ${PLATFORM_TOPIC_EXPAND_MIN} 条初选再扩写（最多 ${PLATFORM_TOPIC_EXPAND_MAX}）`);
  }

  const usedKeys = new Set<string>();
  const uniquePicks: PlatformTopicShortlistItem[] = [];
  for (const p of picks) {
    const key = p.dedupeKey || deriveTopicDedupeKey(p.title, p.hookSketch);
    if (usedKeys.has(key)) continue;
    usedKeys.add(key);
    uniquePicks.push({ ...p, dedupeKey: key });
  }

  // 串行扩写：并行 + reasoning high 会把 Fly 单机堵死（health 红 + empty content）
  const results: Array<Record<string, unknown>> = [];
  /** 逐条失败清单：整批不再一起完蛋，失败的交给前端提示可重跑 */
  const failed: Array<{ id: string; title: string; reason: string }> = [];
  /** 每条实际成功的通道：日志会被轮转冲掉，对账要看结构化 diagnostics */
  const successfulGateways: Array<{ id: string; title: string; gateway: string }> = [];
  const startedAt = Date.now();
  // 浏览器恢复/扩写输入不是证据真源；每个平台/窗口只重新读取一次本地采集库。
  const evidenceReads = new Map<string, ReturnType<typeof readShortlistTrendBriefs>>();
  for (let i = 0; i < uniquePicks.length; i++) {
    const pick = uniquePicks[i]!;
    const skillsPrompt = await resolvePoolAndPrompt({
      userId: params.userId,
      enabledSkillIds: params.enabledSkillIds,
      skillIds: pick.skillsUsed,
      allowBloggerTitle: params.allowBloggerTitle,
    });
    const xhsMode = pick.skillsUsed.includes(XHS_CONTENT_SKILL_ID);
    const platform = pick.targetPlatform === "douyin" ? "douyin" : "xiaohongshu";
    const submittedEvidence = platform === "douyin" ? pick.douyinGrowthEvidence : pick.xhsGrowthEvidence;
    let selectedEvidence: typeof submittedEvidence;
    if (submittedEvidence?.samples.length) {
      const span = Date.parse(submittedEvidence.windowEnd) - Date.parse(submittedEvidence.windowStart);
      const days = resolveTopicWindowDays(params.context, span > 0 && span <= 7 * 86400000 ? 7 : 15);
      const key = `${platform}:${days}`;
      if (!evidenceReads.has(key)) evidenceReads.set(key, readShortlistTrendBriefs(days, true, params.context || "", [platform]));
      const current = await evidenceReads.get(key)!;
      const evidence = platform === "douyin" ? current.douyinGrowthEvidence : current.xhsGrowthEvidence;
      selectedEvidence = bindTopicEvidence(submittedEvidence.samples.map(sample => ({ platform, id: sample.id })),
        `${pick.title} ${pick.hookSketch}`, evidence);
    }
    const isVideo = pick.formatHint === "短视频";
    // 系统/用户消息必须含小写 json（Responses API json_object 硬门槛）
    const system = xhsMode ? `${buildViralRolePrompt("expand", pick.targetPlatform || "xiaohongshu", isVideo ? "短视频" : "图文", "database")}
只输出json对象 {"blueprint":{...}}。生成当前已选题目的完整${isVideo ? "视频文案与分镜导演表" : "图文笔记正文与分页"}。
blueprint必须含title、hook、format=${isVideo ? "短视频" : "图文"}、copywriting(完整可发布正文或口播)、detailedScript(完整分页或时间轴)、suitablePlatforms、actionableSteps、publishingAdvice、executionDetails{environmentAndWardrobe,lightingAndCamera,stepByStepScript}、platformVariants(只需本条目标平台)、commentHooks(1个自然主动作，不要求强制互动)。
${isVideo ? "storyboardCells必须为真实逐镜表1–12镜，字段cellIndex(从1连续)、dialogueZh(≤200字)、sceneZh(≤60字)、shotSize(≤12字)、actionZh(≤160字)、cameraMoveZh(≤24字)、editNoteZh(≤80字)；每镜都要有可拍动作、场景、景别与运镜，不用空行或重复句凑数。台词要与完整口播一致，不把重音/换气标签当成要念出的台词；每个有口播的镜头按逐句口播表演合同填写语气、重音、停顿、手势与视线，完整演法写入detailedScript，镜表中保留可执行要点，拍摄场景/服装、视线对象、试拍自查与成片比例写入executionDetails既有字段。先定所选比例再排字幕/叠加元素，比例改变复查裁切、遮挡和动画关键位置；未试读/试拍只能称建议。时长服从用户。graphicNotePages可以为空。" : "graphicNotePages.body仅放实际印给读者的正文，不附画面、字体、色调、拍摄等制作说明；这些移入detailedScript、executionDetails或xhsPackage.cover。graphicNotePages必须为完整可读分页，每页含pageIndex(从1连续)、role(cover/audience_pain/scene/inventory_index/detail_card/share_tips/evidence/checklist/save_reason/cta)、headline(2–48字)、body(4–400字)；封面/正文/结尾层次清楚。本次整篇4–6页，包含第1页唯一cover及最后一页cta；本次独立图文图片入口固定9:16，每页画面和字体布局按9:16设计，不沿用通用3:4起点；每页是一张独立2K中画质竖图，不要拼成八格或切图，按信息量选4、5或6页，不凑页、不截正文。storyboardCells为空数组。"}
参考资料需真实可追溯，未给出处不自动补权威；不要把运营说明、内部字段、审稿过程写成读者正文。图文不套视频篇幅，视频不套图文密度。
${XHS_CONTENT_GUIDANCE}
${XHS_PACKAGE_OUTPUT_PROMPT}
【本次交付与JSON合同，适用于全部通道】
本次选题已经确认，现在必须直接写稿，不再返回topics或要求确认。当前界面已选形式为${isVideo ? "短视频" : "图文笔记"}；personaContext和选题中提到的其他形式只提供主题素材，不能覆盖这次形式选择。
只输出一个JSON对象，唯一根字段为blueprint。title、hook、format、copywriting、detailedScript均为非空字符串，不是数组或对象。copywriting是可独立发布的完整正文；detailedScript是${isVideo ? "完整逐镜时间轴字符串" : "完整逐页图文方案字符串，按页写清正文、人物场景、可见动作、构图与连续性"}，段落用JSON转义换行，不可因已有${isVideo ? "storyboardCells" : "graphicNotePages"}而省略。
blueprint.methodApplications必须是数组，每项恰含methodId、quote、application；methodId使用methodLibrary实际id，quote逐字复制本次正文/分页/分镜中至少8字，application至少8字。不要将该字段放在xhsPackage内。
xhsPackage必须放在blueprint.xhsPackage内，不能单独输出该方案对象替代正文。先写正文与分页/分镜，再从已写内容逐字复制结构/承诺/方法引用；不要编造引用或使用说明占位。
输出前核对：blueprint.title/copywriting/detailedScript三个字符串非空，methodApplications和xhsPackage位于同一blueprint，${isVideo ? "storyboardCells" : "graphicNotePages"}完整连续，不省略、不截断。` : `你是平台执行文案编辑。只输出一个 json 对象：{ "blueprint": { ... } }。
必须遵守挂载 Skill。本条赛道 primaryLane=${pick.primaryLane}。
${PLATFORM_HIGH_CTR_TITLE_COVER_GUIDANCE}
硬约束：
- title/hook/copywriting/detailedScript/format/suitablePlatforms/actionableSteps/publishingAdvice/highlightKeywords/commentHooks/graphicNotePages/platformVariants/storyboardCells
- storyboardCells：逐镜拆片表（短视频必给；图文笔记可省略），6–8 镜数组，每镜 { cellIndex, dialogueZh(这一镜台词，一字不差，无则空串), sceneZh(场景，如"浴室镜前"), shotSize(景别，全景/远景/中景/近景/特写/大特写 六选一), actionZh(画面里谁在做什么，一句说清), cameraMoveZh(运镜：推/拉/摇/移/跟/固定), editNoteZh(转场/特效/BGM/字幕节点) }；台词合计须与 detailedScript 口径一致，不得另编
- platformVariants 必须覆盖 xiaohongshu/bilibili/weixin_channels，各含最多 13 字 coverHeadline（高点击短钩，超则精简，互不雷同）
- 保留初选 title 的反差杀伤力，可微调拧得更紧；禁止改回正确无聊题
- format 优先用「${pick.formatHint}」
- commentHooks：1–3 个，每个≤3个汉字生活词（想要/求带/慢生活…），禁止「预约诊断通话」整句
- 对外写法用「在这里我先分享一些」，禁止「半成本/半成品解法」刺耳词
- **体裁分工（重要）**：短视频口播要短；图文笔记要丰富。不要用短视频篇幅去砍笔记，也不要用笔记密度去拉长视频。
${
  isVideo
    ? `- 【短视频时长】成片目标 **1分半～2分钟**，**硬上限 ≤2分半（≤02:30）**（时间轴建议落在 00:00–01:30～00:00–02:00，最长勿超 00:00–02:30）。detailedScript 用时间轴；口播合计约 220–380 字口语；字幕钉子 8–12 句封顶。按 m2：开场杀伤句→稀缺/量感→低成本收束。禁止说明书墙、禁止为凑时长注水或写成超过 2 分半。
- graphicNotePages：可给 6–8 页精简提纲（细节留给图文选题）；仍须含 cover + cta`
    : `- 【图文笔记】copywriting ≥200 字可发正文；detailedScript 用 [封面]/[图N] 大纲且信息密（对标 m1），**不要**写成口播时间轴。
- graphicNotePages：**必须 8–12 页**，每页含 pageIndex,role,headline,body；role 可用 cover/audience_pain/scene/inventory_index/detail_card/share_tips/evidence/checklist/save_reason/cta
- 合集/清单/看展/市集向：必须含 inventory_index + 至少 2 张 detail_card（总览墙+细卡）`
}
- 若赛道为 fmcg 或正文做畅销品/标签科普：正文必须出现一句可追溯权威（如按《中国居民膳食指南（2022）》…）
- 去临床恐吓；强监管赛道用优化表达
conveyGoal（须兑现）：${pick.conveyGoal}
`;

    const user = JSON.stringify({
      personaContext: String(params.context || "").slice(0, 8000),
      marketingGuidance: [
        buildMarketingPrompt({ stage: "expand", context: params.context || "" }),
        isMarketingContext(params.context || "") ? "【营销方案的输出位置】引流/利润/高价三档仅作为候选，用简短自然段写入既有publishingAdvice，并说明价格依据与待补成本/售价/交付耗时；未给事实不得虚构。xhsPackage.conversion.offer和delivery仅写当前选题的一个主承接商品及交付边界，各不超过300字；尚未提供商品时明确未设商品，候选不冒充已售。正文、graphicNotePages.body及口播不得混入内部三档规划、成本测算或待补清单。methodApplications仅选择确实用于正文的方法，引用正文原句，不为凑方法引用把经营方案印给读者。" : "",
      ].filter(Boolean).join("\n"),
      ...(xhsMode ? { methodLibrary: selectViralCreationMethods(params.context || ""), methodVersion: VIRAL_METHOD_VERSION, methodPlan: buildViralMethodPlan([params.context || "", pick.title, pick.conveyGoal].join("\n"), undefined, { stage: "expand", format: isVideo ? "短视频" : "图文", marketingContext: params.context || "" }) } : {}),
      pick: { ...pick, xhsGrowthEvidence: selectedEvidence, douyinGrowthEvidence: undefined },
      skillsPrompt: skillsPrompt.slice(0, 14000),
      outputFormat: "json",
    });

    let contractFeedback = "";
    const expandUser = () => contractFeedback ? `${user}\n【上一通道未交付的原因】${contractFeedback}\n请按系统中的完整JSON合同交付当前稿件，保留正文与逐页方案，不以解释文字替代。` : user;
    const invokeExpandOpenRouter = (openRouterModel: string) => async () => {
      const res = await invokeLLM({
        provider: "openai",
        modelName: openRouterModel,
        // 2026-08-12 用户拍板：medium 写得不够好 → high + 32k 上限（质量优先，接受毛利下探）
        max_tokens: 32_000,
        temperature: 0.55,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        reasoningEffort: "high",
      });
      return extractFirstChoicePlainText(res).trim();
    };
    const invokeExpandEvolink = (model: PlatformTopicExpandEngine) => () =>
      invokeExpandViaEvolink({ model, system, user });
    /** 套餐首跳：额度不用即归零，优先于任何按量通道 */
    const invokeExpandPlan = (model: PlatformTopicExpandEngine) => () =>
      invokeExpandViaBailianPlan({ model, system, user });
    /** 带网关名，便于诊断核对套餐是否真的替下了按量调用 */
    const named = (gateway: string, run: () => Promise<string>) => ({ gateway, run });
    const planReady = Boolean(
      String(process.env.WAN_PLAN_API_KEY || "").trim() &&
        String(process.env.WAN_PLAN_BASE || "").trim(),
    );

    // 双通道编排（2026-08-12 用户拍板：哪家便宜哪家先，另一家兜底）——
    // GLM FlashX 走共用流式入口，失败按既有四跳落 DeepSeek；
    // Qwen 3.8 Max：这一处暂时保持 EvoLink 首发、OpenRouter 兜底——OpenRouter 这一跳目前不带推理档位
    //（共用入口只给 GLM / DeepSeek / GPT 系转换推理参数），放到第一跳会让付费扩写悄悄降质。
    // 待 OpenRouter 跳补上推理参数与输出上限并有请求体断言后，再按「OpenRouter 优先、EvoLink 备援」改序。
    const engine: PlatformTopicExpandEngine = xhsMode ? "glm-5.3-flashx" : normalizePlatformTopicExpandEngine(params.engine);
    const attempts: Array<{ gateway: string; run: () => Promise<string> }> =
      engine === "deepseek-v4"
        ? [
            named("deepseek", () => invokeExpandViaDeepSeek({ system, user })),
            named("deepseek#2", () => invokeExpandViaDeepSeek({ system, user })),
            // 兜底档同样先走套餐，再落按量
            ...(planReady ? [named("bailian_plan", invokeExpandPlan("qwen3.8-max"))] : []),
            named("evolink", invokeExpandEvolink("qwen3.8-max")),
          ]
        : engine === "qwen3.8-max"
          ? [
              // 套餐额度优先（零新增支出），未配则自然跳过走原有按量链
              ...(planReady ? [named("bailian_plan", invokeExpandPlan("qwen3.8-max"))] : []),
              named("evolink", invokeExpandEvolink("qwen3.8-max")),
              named("evolink#2", invokeExpandEvolink("qwen3.8-max")),
              named("openrouter", invokeExpandOpenRouter("qwen/qwen3.8-max")),
            ]
          : [
              ...(xhsMode ? XHS_TEXT_HOPS : MANHUA_ADVISOR_HOPS).map(hop => named(hop.label, async () => extractFirstChoicePlainText(await invokeLLM({ provider: "openai", modelName: hop.modelName, openAiGateway: hop.gateway, reasoningEffort: manhuaAdvisorReasoningEffort(hop.modelName), max_tokens: 32_000, response_format: { type: "json_object" }, messages: [{ role: "system", content: system }, { role: "user", content: xhsMode ? expandUser() : user }] })).trim())),
            ];

    console.info(
      `[expandPlatformTopicPicks] ${i + 1}/${uniquePicks.length} engine=${engine} title=${pick.title.slice(0, 40)}`,
    );
    /**
     * 上游抖动（空 200 / 心跳残包）不该毁掉这一条，更不该毁掉整批：
     * 2026-08-06 实测 OpenRouter 空体 200 让七条扩写全灭。最多三次，
     * GLM链最多四跳，不追加其他模型。
     */
    let llmText = "";
    let lastErr: unknown = null;
    let successfulGateway = "";
    /**
     * 逐通道按顺序试，每次都验完整 blueprint 才算成功。
     * 原来有条「非瞬时错直切最后通道」的旁路，会跳过中间通道；
     * 套餐排在首位后，那条旁路等于让套餐一失败就直奔按量家，顺序形同虚设。
     */
    for (let attempt = 1; attempt <= attempts.length; attempt++) {
      const step = attempts[attempt - 1]!;
      try {
        const candidate = await step.run();
        const evidence = { pickId: pick.id, gateway: step.gateway, attempt };
        await params.onAttemptEvidence?.({ ...evidence, stage: "raw", value: candidate });
        const parsedCandidate = extractJsonObject(candidate);
        await params.onAttemptEvidence?.({ ...evidence, stage: "parsed", value: parsedCandidate });
        if (!candidate) {
          console.warn(
            `[expandPlatformTopicPicks] 空回 ${step.gateway}（${attempt}/${attempts.length}）· ${i + 1}/${uniquePicks.length}`,
          );
          continue;
        }
        // 能解析 ≠ 能用：缺字段的会在下游退回骨架，那时钱已经计了
        assertUsableExpandedBlueprint(candidate);
        if (xhsMode) {
          const data = extractJsonObject(candidate) as Record<string, unknown>;
          const candidateBlueprint = data.blueprint && typeof data.blueprint === "object" ? data.blueprint as Record<string, unknown> : data;
          const audit = auditXhsCreationPackage(candidateBlueprint, selectedEvidence, isVideo ? "短视频" : "图文", isVideo ? undefined : "9:16", params.context || "");
          if (!audit.passed) throw new Error(`小红书创作包未通过检查：${audit.findings.map(f => f.message).join("；")}`);
          if (isVideo) assertSpokenPerformance(candidateBlueprint.storyboardCells);
          if (!isVideo) {
            const pages = candidateBlueprint.graphicNotePages as Array<{ role: string }>;
            if (pages.length < 4 || pages.length > 6 || pages[0]?.role !== "cover" || pages.filter(page => page.role === "cover").length !== 1 || pages.at(-1)?.role !== "cta") {
              throw new Error("图文笔记须为4–6页，第1页为唯一封面，最后一页为结尾承接；每页独立出图，不得切成八格");
            }
          }
        }
        await params.onAttemptEvidence?.({ ...evidence, stage: "accepted", value: { passed: true } });
        llmText = candidate;
        successfulGateway = step.gateway;
        break;
      } catch (e) {
        if (e instanceof ExpandEvidencePersistenceError) throw e;
        lastErr = e;
        const reason = e instanceof Error ? e.message : String(e);
        await params.onAttemptEvidence?.({ pickId: pick.id, gateway: step.gateway, attempt, stage: "rejected", value: { reason } });
        if (xhsMode) contractFeedback = reason;
        // 内层拒绝必须穿透外层重试，保留本条失败清单与既有退款路径。
        if (isSseContentSafetyError(e)) break;
        console.warn(
          `[expandPlatformTopicPicks] ${step.gateway} 失败（${attempt}/${attempts.length}）· ${i + 1}/${uniquePicks.length} · ${
            e instanceof Error ? e.message.slice(0, 160) : e
          }`,
        );
        if (attempt < attempts.length && isTransientLlmError(e)) {
          await new Promise((r) => setTimeout(r, attempt * 4000));
        }
      }
    }
    if (successfulGateway) {
      console.info(
        `[expandPlatformTopicPicks] 成功通道=${successfulGateway} · ${i + 1}/${uniquePicks.length}`,
      );
    }
    if (!llmText && !lastErr) {
      // 三通道全空回但没抛错：也算失败进清单（可退款/免重跑），不许落骨架空壳照收费
      failed.push({
        id: pick.id,
        title: pick.title,
        reason: "上游多次空回（未抛错）",
      });
      continue;
    }
    if (!llmText && lastErr) {
      // 这一条放弃，继续跑后面的；失败清单随 diagnostics 回给前端
      console.warn(
        `[expandPlatformTopicPicks] 放弃本条 · ${pick.title.slice(0, 40)} · ${
          lastErr instanceof Error ? lastErr.message.slice(0, 200) : lastErr
        }`,
      );
      failed.push({
        id: pick.id,
        title: pick.title,
        reason: lastErr instanceof Error ? lastErr.message.slice(0, 200) : String(lastErr),
      });
      continue;
    }

    const parsed = extractJsonObject(llmText) as Record<string, unknown> | null;
    let bp =
      parsed && typeof parsed.blueprint === "object" && parsed.blueprint
        ? (parsed.blueprint as Record<string, unknown>)
        : parsed && (parsed.title || parsed.copywriting)
          ? parsed
          : null;
    if (!bp) {
      // 门禁已经验过一次，走到这里还解析不出说明流程本身有问题。
      // 绝不能落骨架继续走：那等于收了钱交空壳，且失败条不会进对账清单。
      throw new Error("扩写结果通过门禁后仍无法解析，已停止写入");
    }

    bp.title = String(bp.title || pick.title);
    bp.format = String(bp.format || pick.formatHint);
    bp.hook = String(bp.hook || pick.hookSketch);
    bp.skillsUsed = pick.skillsUsed;
    if (xhsMode) { bp.viralCreation = true; bp.targetPlatform = pick.targetPlatform || "xiaohongshu"; bp.suitablePlatforms = [bp.targetPlatform]; }
    // 模型自报证据也不能成为产物来源，统一写入本轮服务端核实的样本。
    bp.xhsGrowthEvidence = selectedEvidence;
    delete bp.douyinGrowthEvidence;
    bp.primaryLane = pick.primaryLane;
    bp.conveyGoal = pick.conveyGoal;
    bp.dedupeKey = pick.dedupeKey;
    bp.shortlistId = pick.id;
    // 与旧 Stage2 六条文案同字段：执行卡 / 封面 / 分镜认 id·sceneId
    bp.id = xhsMode ? pick.id : String(bp.id || bp.sceneId || pick.id);
    bp.sceneId = xhsMode ? pick.id : String(bp.sceneId || bp.id || pick.id);
    const linkedCampaigns = Array.isArray(pick.linkedCampaigns)
      ? pick.linkedCampaigns
          .map((x) => {
            if (typeof x === "string") return x.trim();
            if (x && typeof x === "object") {
              const o = x as Record<string, unknown>;
              for (const k of ["name", "title", "label", "text", "campaign"]) {
                if (typeof o[k] === "string" && String(o[k]).trim()) return String(o[k]).trim();
              }
            }
            return "";
          })
          .filter((s) => s && s !== "[object Object]")
          .slice(0, 4)
      : [];
    bp.linkedCampaigns = linkedCampaigns;
    if (linkedCampaigns.length) {
      const tag = linkedCampaigns.join(" · ");
      const prevAdvice = typeof bp.publishingAdvice === "string" ? bp.publishingAdvice.trim() : "";
      bp.publishingAdvice = `${prevAdvice}\n官方活动：${tag}（发布时挂同名话题/参与创作者中心活动）`.trim();
    }
    bp.commentHooks = xhsMode ? [String((bp.xhsPackage as { conversion?: { action?: string } })?.conversion?.action || "")] : Array.isArray(bp.commentHooks)
      ? (bp.commentHooks as unknown[]).map((x) => normalizeCommentHook(x)).slice(0, 4)
      : [normalizeCommentHook(pick.commentHook)];

    if (!xhsMode) {
    const cite = ensureAuthorityCiteInCopy({
      copywriting: String(bp.copywriting || ""),
      lane: pick.primaryLane,
      force: pick.skillsUsed.includes("authority-cite-endorsement") || pick.primaryLane === "fmcg",
    });
    bp.copywriting = cite.copywriting;
    bp.authorityCitePatched = cite.patched;

    const med = ensureMedicalResourceCiteInCopy({
      copywriting: String(bp.copywriting || ""),
      topic: `${bp.title || ""} ${bp.hook || ""}`,
      force:
        pick.skillsUsed.includes("medical-resource-library") ||
        pick.primaryLane === "crossover",
    });
    bp.copywriting = med.copywriting;
    if (med.patched) bp.authorityCitePatched = true;
    }

    // 逐镜拆片表：LLM 输出优先，坏行归一丢弃；短视频缺表时从口播时间轴降级拆装，
    // 保证结果卡表格与出图 scriptContext 两处消费者有内容。图文笔记无镜头概念，不硬造。
    const normalizedCells = normalizePlatformStoryboardCells(bp.storyboardCells);
    if (normalizedCells.length) {
      bp.storyboardCells = normalizedCells;
    } else if (isVideo && !xhsMode) {
      const exec =
        bp.executionDetails && typeof bp.executionDetails === "object"
          ? (bp.executionDetails as Record<string, unknown>)
          : null;
      const steps = Array.isArray(exec?.stepByStepScript)
        ? (exec!.stepByStepScript as string[])
        : typeof bp.detailedScript === "string"
          ? String(bp.detailedScript)
              .split("\n")
              .map((s) => s.trim())
              .filter(Boolean)
          : [];
      bp.storyboardCells = buildStoryboardCellsFromStepScript(steps);
    } else {
      bp.storyboardCells = [];
    }

    const hooks = bp.commentHooks as string[];
    if (!xhsMode && (!Array.isArray(bp.graphicNotePages) || (bp.graphicNotePages as unknown[]).length < 6)) {
      bp.graphicNotePages = buildGraphicNotePagesFromBlueprint({
        title: String(bp.title),
        hook: String(bp.hook),
        copywriting: String(bp.copywriting),
        commentHook: hooks[0],
      });
    }

    if (xhsMode) {
      const audit = auditXhsCreationPackage(bp, selectedEvidence, isVideo ? "短视频" : "图文", isVideo ? undefined : "9:16", params.context || "");
      if (!audit.passed || !audit.package) {
        failed.push({ id: pick.id, title: pick.title, reason: "小红书方案转换后检查未通过，已保留失败回执" });
        continue;
      }
      connectXhsPackageToBlueprint(bp, audit.package);
      bp.viralMethodVersion = VIRAL_METHOD_VERSION;
      bp.xhsAudit = { passed: true, checks: ["完整字段", "主标题一致", "承诺原文引用", "来源ID", "夸大词检查"], semanticReview: "待人工确认事实、画面质量与实际试读时长" };
    }
    results.push(bp);
    successfulGateways.push({ id: pick.id, title: pick.title, gateway: successfulGateway });
    if (params.onItem) {
      try {
        await params.onItem({
          blueprint: bp,
          index: i + 1,
          total: uniquePicks.length,
          elapsedMs: Date.now() - startedAt,
        });
      } catch (e) {
        // 写进度失败不该毁掉已经跑出来的文案
        console.warn("[expandPlatformTopicPicks] onItem 失败（忽略）:", e);
      }
    }
  }

  if (!results.length && failed.length) {
    throw new Error(
      `扩写失败（${failed.length} 条全部未出）：${failed[0]?.reason || "上游算力紧张"}`,
    );
  }

  return {
    contentBlueprints: results,
    diagnostics: {
      expanded: results.length,
      lanes: uniquePicks.map((p) => p.primaryLane),
      authorityPatched: results.filter((r) => r.authorityCitePatched).length,
      failedCount: failed.length,
      failedPicks: failed,
      // 套餐到底替下了多少按量调用，只能从这里核对
      successfulGateways,
      successfulGatewayCounts: countSuccessfulGateways(successfulGateways),
    },
  };
}
