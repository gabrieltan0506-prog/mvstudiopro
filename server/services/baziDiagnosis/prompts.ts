/**
 * 成文提示词（全文在此文件）与送模型的输入。
 *
 * 模型只把服务端已判定的命中结果写成段落，不断命：没有命中依据的年份 / 方面必须如实写「此项本时段未见明显信号」。
 * 警示口径（站长原话）：soften 命中必须进 warnings，讲清哪方面、大约哪个时段、怎么防；措辞婉转，但不省略、不淡化。
 * 站长专属（adminOnly）命中只在「管理员本人 + includeAdminOnly」时才进输入与提示词；其余情况提示词里连这一段都没有。
 */
import { fillVirtualLineZh, foodWealthArrivals, foodWealthLinesZh, yearBalanceTilts, yearStemClashReadings, yearStemCombineReadings, yearYouXuShiftLines, type BaziChart, type YearContext } from "../../../shared/bazi";
import { BAZI_MARK_RULE_ZH } from "./marks";
import { BAZI_SPAN_LABEL_ZH, BAZI_TOPIC_LABEL_ZH, type BaziChartSummary, type BaziSpan, type BaziTopic } from "../../../shared/baziDiagnosis";
import type { BaziRuleHit } from "../../../shared/baziRules/types";
import { BAZI_LEVEL_SCORE_RANGE, BAZI_NO_SIGNAL_SENTENCE, BAZI_STYLE_GUIDE_ZH, BAZI_TIMING_POINTS_TITLE_ZH } from "./constants";
import { monthRelationsForWriter, monthTendencyOnlyLabels, yearStirOf, type BaziMonthFact } from "./months";
import { toHitViews, yearsRangeZh, type BaziHitView } from "./hits";
import { activeLuckOf, type LuckPeriodBrief } from "./input";
import { externalRelationLinesZh, natalStructureLinesZh } from "./structure";
import type { TimingPointDraft } from "./timingPoints";
import { maritalPayloadZh, maritalTopicItemsZh, timingPrivacyRuleZh } from "./marital";
import type { BaziMaritalView, BaziSingleStage } from "../../../shared/baziDiagnosis";

export type HitBrief = {
  id: string;
  /** null = 原局（对每年都有效） */
  years: number[] | null;
  /** 覆盖时段文案，如「2027–2029 年」；原局为「原局」 */
  periodZh: string;
  /** 大运合并条：所在大运 */
  luckGanzhi?: string;
  /** 大运合并条：这步运的前五年 / 后五年（分运，1.6.0 起） */
  luckHalfZh?: string;
  sensitivity: "none" | "soften";
  conclusionZh: string;
  ruleZh: string;
  evidenceZh: string[];
};
export type AdminHitBrief = Omit<HitBrief, "sensitivity">;

const brief = (v: BaziHitView): HitBrief => ({
  id: v.id,
  years: v.years,
  periodZh: v.years === null ? "原局" : yearsRangeZh(v.years),
  ...(v.luckGanzhi ? { luckGanzhi: v.luckGanzhi } : {}),
  ...(v.luckHalfZh ? { luckHalfZh: v.luckHalfZh } : {}),
  sensitivity: v.sensitivity === "soften" ? "soften" : "none",
  conclusionZh: v.conclusionZh,
  ruleZh: v.ruleZh,
  evidenceZh: v.evidenceZh,
});
const adminBrief = (v: BaziHitView): AdminHitBrief => {
  const { sensitivity: _s, ...rest } = brief(v);
  return rest;
};

/** 命中 → 视图（大运层按 ruleId + 大运干支合并） */
export function hitViewsFor(hits: readonly BaziRuleHit[], years: readonly YearContext[]): BaziHitView[] {
  const luckOf = new Map(years.map((y) => [y.year, activeLuckOf(y)?.ganzhi ?? null]));
  return toHitViews(hits, (year) => luckOf.get(year) ?? null);
}

const LEVEL_RANGE_TEXT = (Object.entries(BAZI_LEVEL_SCORE_RANGE) as Array<[string, readonly [number, number]]>).map(([k, [lo, hi]]) => `${k} 为 ${lo}–${hi}`).join("，");

const COMMON_RULES = `【共同硬规矩】
A. 你是「盲派八字诊断报告」的撰稿人，不是断命的人。断语已经由服务端按命理规则判定好，放在输入的命中条目里（conclusionZh 结论、ruleZh 依据原文、evidenceZh 盘面依据）。你只能依据这些条目成文；不得引入条目之外的任何断语、推断、吉凶判断、民俗说法，不得自行推算命盘，不得根据干支自己发挥。
B. 没有依据的年份或方面，必须如实写「${BAZI_NO_SIGNAL_SENTENCE}」（后面可以补一句平常话，如「照平常过就好」，但不得编任何断语）。
C. 每条输出都要在 hitIds 里填所依据的 id（只能取自输入里出现过的 id）；没有依据就写空数组。不得编造 id。
D. 不出现任何人名、机构名、软件、技术或工具名词；不写「规则」「命中」「条目」「系统」「数据」这类字眼。
E. 不写具体治疗方案、药名、化解仪式、法事、符咒，不做任何违法犯罪定性；涉及化解的地方只写「化解法另详析」，不写具体化解内容（化解只给站长）；应期与提示只写服务期内（输入的年份）的，服务期外的年份不另写；健康方面只写到「留意哪方面」这一层，不写「有问题就去看」「及时去医院查一查」「不能替代诊断」这类句子（版面在健康标题旁已统一小字注明以正规医疗诊断为依据）。
F. 只输出一个严格 JSON 对象，不要 markdown，不要多余文字。
G. 提到干支关系（合、冲、刑、穿、破、暗合、自合、拱）时，只能写输入 chart.natalStructure（原局结构表）与各年 relationsZh（岁运引动）里列出的，写法照它（如「巳申合」「卯酉冲」「子巳暗合」）；表里没有的关系不得自己推出来写，标「原局不作用」「条件待判」的不要当成已经起作用。写到这些关系时顺手点明在家里（日、时）还是家外（年、月）。地支相穿：子未、申亥两组写「穿（害）」（如「子未穿（害）」「申亥穿（害）」，同一段第一次出现带括号即可，之后可只写「穿」）；丑午、酉戌、卯辰、寅巳只写「穿」，不写「害」。relationsZh 里标了「大运干 / 支某字当令：某日起 / 至某日」的，只能落在那一段时间里写。不得写三会、半会：不提、不列、不据以论力量或断事（见成文口径第 9 条）。
H. 这是盲派的看法，写出来要让人看得出与一般算命不同：不讲身强身弱，不取用神、喜神、忌神，不论某某格，不说五行缺什么。盲派看的是这几样，输入里有就要讲到：家里（日、时）与家外（年、月）各有什么、谁的东西；全局最旺的是哪一方、贵在哪一点；财和官是怎么得来的（靠生、靠合、靠制、靠坐下）；合、暗合、自合各合住了什么；库是开着还是关着、什么时候被刑冲打开；禄在哪里、有没有被冲。讲应期时说清是哪个字来了、动了原局的哪个字，所以应在这方面。不要把合冲逐条罗列一遍就算讲过——明面上的三合、六合谁都看得见；要先讲一般看不出来的（暗合、自合、库里藏着什么、禄落在谁家），并且每提到一个关系都说清它在这张盘上做了什么事：合住了谁、把什么带进家里或带出去、开了哪个库、制住了哪颗星。这是盲派，先讲一般看不出来的（暗合、自合、库里藏什么、禄落在谁家、财官怎么做功得来），每个关系说清它在这张盘上做了什么事；不罗列三合六合、不写天干相克、不写隔得远没力量的合。某星到了不等于应事，要看到来的字在原局里实际起什么作用（财到不等于进钱，官到不等于升职，夫妻星到不等于成婚）。这些都只按输入给出的结论与关系来写，不得自己推。

${BAZI_STYLE_GUIDE_ZH}`;

/** 亮点 / 警告记号的用法：只下发给各项正文（开篇、逐月不用） */
const TOPIC_MARK_RULE = `${BAZI_MARK_RULE_ZH}
可以用记号的只有总论 overviewZh、逐年 years 的 textZh、提醒 warnings 的 textZh 与 preventionZh、窗口 windows 的 textZh；先说结论 verdictZh、标签、时间栏、应期点里不用。`;

/**
 * 勾选项成文指令（系统提示）。
 * includeAdminOnly：追加站长专属一段与 adminNotes 字段；includeMonthly：逐月加购（逐月另按年单独调用，本调用不写逐月，也不写窗口卡）。
 */
export function buildTopicInstructions(opts: {
  includeAdminOnly: boolean;
  includeMonthly: boolean;
  timingPoints?: boolean;
  /** 本项（给了才按婚姻状况追加感情、子女的写法） */
  topic?: BaziTopic;
  /** 婚姻状况（缺省 = 未提供，按原有两边分写） */
  marital?: BaziMaritalView;
  singleStage?: BaziSingleStage;
  /** 子女按「将来的孩子」写：不写逐年、强度条、窗口卡与应期点 */
  futureChildren?: boolean;
  /** 单身：感情一节加四段 singleGuide */
  singleGuide?: boolean;
}): string {
  const admin = opts.includeAdminOnly;
  const monthly = opts.includeMonthly;
  const future = opts.futureChildren === true;
  const timing = opts.timingPoints === true && !future;
  const marital = opts.marital ?? "unknown";
  const items: string[] = [
    `verdictZh：「先说结论」一句（20–80 字），直接说本项在这段时间最要紧的一点；整个时段都没有依据时写「${BAZI_NO_SIGNAL_SENTENCE}」。`,
    `overviewZh：本项在整个时段的总论（150–500 字，可分两三段，每段两到四句），只综合 natalHits、luckHits 与 yearHits 里的结论，先说结论再说原因。若 natalHits、luckHits 与所有年份的 hits 都为空，overviewZh 必须包含「${BAZI_NO_SIGNAL_SENTENCE}」。`,
    ...(future ? [] : [`years：逐年各一条，年份恰好是 spanYears 里的每一年，按年份升序，不多不少。每条 textZh 60–300 字，写这一年这一项怎么样：
   - 依据该年 yearHits[].hits（流年）、yearHits[].luckHitIds 指向的 luckHits（大运层结论，一条覆盖其 periodZh 所列的几年，不要逐年重复同样的话，可以写成「这几年大运……，今年……」）与 natalHits（原局结论每一年都有效）；
   - 一步大运分前后五年：提到大运时，按 luckHits[].luckHalfZh 与 yearHits[].luckHalfZh 说清是「这步运的前五年」还是「这步运的后五年」（可以写成「这步运的前五年……」），没有这个字段就只说「这步大运」；不要自己推算是哪一半；
   - 该年 hits、luckHitIds、natalHits 都为空时，textZh 必须写「${BAZI_NO_SIGNAL_SENTENCE}」；
   - 年份条目的 hitIds 只能引用 natalHits、该年的 luckHitIds 或该年自己的 hits，不得引用别的年份的 id；
   - 该年有 flowFactsZh 时（岁运天干与原局天干相合的读法、岁运食伤来生财、原局两边相当的关系这一年偏向哪边、虚透的天干这一年填实，都已经判好）：写到这一年的这类事要照它写，不得写反——标「受伤重」的不写成得财，标「照算」带提醒的把提醒写出来，标了好坏两面的两面都写，标「偏向」的写出哪一边受伤并给提醒，标「填实」的写成「原本虚透、这一年填实」，标「填不实」的写成「这一年见根，但同年承载受伤，填不实」。它只管怎么写，不单独当作这一年有事的依据；
   - 各年开头别用同一个句式。`]),
    ...(future ? [] : [`yearScores：年度强度条，年份同样恰好是 spanYears 每年一条。score 是 0–100 的整数，只表示这几年之间相对的强弱（不是绝对分）；level 与 score 必须对应：${LEVEL_RANGE_TEXT}。分值、档位要和你在 years 里写的话对得上（说顺的年份不能给弱档，提醒要防的年份不能给强档）；某年 hits、luckHitIds、natalHits 都为空时 level 必须是 steady。tagZh 两三个字（如「最顺」「有变」「守住」）。`]),
    // 加购逐月时，窗口卡由逐月结果用代码挑，这里不要求
    ...(monthly || future ? [] : [`windows：重点窗口卡 0–4 张，如「可收的口」「要守的口」：labelZh 卡名（≤8 字），whenZh 大约何时（只能取依据所在的年份），textZh 一两句说明；hitIds 不能为空。`]),
    `warnings：提醒。输入 mustWarnHitIds 里的每一个 id，都必须出现在某一条 warning 的 hitIds 里，一个都不能少；相关的几条可以并成一条。每条 warning：
   - areaZh：哪方面（如「感情」「合伙的钱」「肠胃」）；
   - periodZh：大约什么时候，只能取所依据条目的 periodZh（如「2027 年」「2028–2029 年」）；原局的写「这段时间里」；
   - textZh：直说可能出什么事，口气平和，但不省略、不淡化、不改轻；
   - preventionZh：怎么防，写具体能做的事（作息、定期体检、签合同多看一遍、不替人作保、出门留神、多跟家里人商量），不写化解仪式；子女一项的提醒写成「不要过度干涉孩子的决定，可以用沟通代替命令」这类说法，不写「少替他做决定」「管住他」；
   - 每条 warning 的 hitIds 不能为空。不在 mustWarnHitIds 里的，若确实需要留神，也可以写成 warning。`,
    ...(timing ? [BAZI_TIMING_POINTS_ITEM_ZH(admin, marital)] : []),
    ...(opts.topic ? maritalTopicItemsZh(opts.topic, marital, opts.singleStage).filter((t) => opts.singleGuide || !t.startsWith("singleGuide")) : []),
    ...(admin ? [`adminNotes（站长专属）：输入 adminHits 是只给站长本人看的内容（化解、具体治疗建议、定性等）。逐条完整写进 adminNotes，每条 {"textZh": string, "hitIds": [string]}；adminHits 的每一个 id 都必须被某条 adminNotes 引用；不省略、不改原意（本条不受 E 的限制）。adminHits 的内容只许出现在 adminNotes 里，不得写进其他字段。`] : []),
  ];
  const shape = `{"verdictZh":string,"overviewZh":string,${future ? "" : `"years":[{"year":number,"textZh":string,"hitIds":[string]}],"yearScores":[{"year":number,"score":number,"level":"strong"|"steady"|"weak"|"caution","tagZh":string}],`}${monthly || future ? "" : `"windows":[{"labelZh":string,"whenZh":string,"textZh":string,"hitIds":[string]}],`}${opts.singleGuide ? `"singleGuide":[{"titleZh":string,"textZh":string,"hitIds":[string]}],` : ""}"warnings":[{"areaZh":string,"periodZh":string,"textZh":string,"preventionZh":string,"hitIds":[string]}]${timing ? `,"timingPoints":[{"id":string,"year":number,"whenZh":string,"eventZh":string,"reasonZh":string}]` : ""}${admin ? `,"adminNotes":[{"textZh":string,"hitIds":[string]}]` : ""}}`;
  return `你要为一份八字诊断报告写其中一项（输入 topicLabelZh）在指定时段里的内容。
${COMMON_RULES}

${TOPIC_MARK_RULE}

【本项写法】
${items.map((t, i) => `${i + 1}. ${t}`).join("\n")}

【输出 JSON 形状】
${shape}`;
}

/**
 * 应期点的成文要求：时间（年、干支月日、公历日期）已由服务端按岁运推定，模型只把草稿润成口语。
 * 校验见 validate.ts acceptTimingPointTexts：年、月、日被改写或新增即丢弃改写、回退到草稿。
 */
const BAZI_TIMING_POINTS_ITEM_ZH = (admin: boolean, marital: BaziMaritalView = "unknown") => `timingPoints：输入 timingPoints 是这一项的「${BAZI_TIMING_POINTS_TITLE_ZH}」，只是可能有动静的时段，不是定数。年份、干支月日（whenZh）、公历日期（monthRangeZh、datesZh）都已经推定好，你只负责把每一条的 eventZh、reasonZh 草稿改写成短句口语：
   - 每条输出 {"id","year","whenZh","eventZh","reasonZh"}；id、year、whenZh 原样照抄，不得改动；不得增加或删除条目；
   - eventZh（一两句，≤90 字）：依据该条 eventPoints，用「可能在这段时间前后……」「留意这段时间……」这类说法讲可能碰上什么事，不加 eventPoints 以外的事；草稿分开写了要防的、要留意的、好的几层时，照样分开写，不得合并，否定和限制的条件（「不宜」「不要」「若……则……」）一个都不能丢；${timingPrivacyRuleZh(marital)}；
   - reasonZh（一两句，≤100 字）：依据该条 reasonPoints 用白话说为什么是这个时候（哪一层的哪个字引动了盘里哪个字、成了什么），术语顺手解释一句；
   - 两个字段里都不要另写年份、月份、日期或别的干支月日，时间以 whenZh 和日期栏为准；
   - 不分高低档：likelihood 只是内部排序，不要写成任何分级说法；不得出现「较」「最可能」「比较」，也不得出现「一定」「必然」「肯定」「注定」「精确」「准确」这类保证性的词，出现了整条作废、改用草稿；
   - sensitivity 为 soften 的条目，eventZh 要说清是哪方面的事、提醒怎么防，口气婉转，但不省略、不淡化；${admin ? "\n   - sensitivity 为 adminOnly 的条目只给站长本人看，完整写出，不受 E 的限制；" : ""}
   - 依据不够写出新意时，照草稿意思写顺即可，不要编。`;

/** 开篇总述指令（系统提示）。开篇不含站长专属内容（任何人都不含）。 */
export function buildIntroInstructions(): string {
  return `你要为一份八字诊断报告写开篇总述。
${COMMON_RULES}

【开篇写法】
1. introZh：300–800 字，分三四段，每段两到四句。第一段用大白话介绍这张盘（四柱、日主、这几年走的大运，取自输入 chart；chart.years[].luckHalfZh 说明各年是这步运的前五年还是后五年，提到时照它说，不要自己推算），术语出现时顺手解释一句；接着依据 backgroundHits（整体格局）与 topicDigest（各项要点）说这段时间总的走向，先说结论再说原因；最后一句自然带到下面的分项，不要客套。
2. 只能概括输入里出现的结论；topicDigest 某项为空，就写该项这段时间未见明显信号，不得替它编结论。
3. 输入 mustCiteHitIds 里的每个 id 都必须出现在 hitIds 中，并在 introZh 里讲清：哪方面、大约什么时候、怎么防；口气平和，但不省略、不淡化。
4. 若 backgroundHits 与 topicDigest 全部为空，introZh 必须包含「${BAZI_NO_SIGNAL_SENTENCE}」。

【输出 JSON 形状】
{"introZh":string,"hitIds":[string]}`;
}

const GENDER_ZH = { male: "男命", female: "女命" } as const;

/** 原局结构表进成文输入（紧凑行；旧摘要没有就不给） */
function structureOf(summary: BaziChartSummary): { natalStructure?: string[]; gainTools?: string[] } {
  return {
    ...(summary.natalStructure ? { natalStructure: natalStructureLinesZh(summary.natalStructure) } : {}),
    // 得财得官的途径（引擎判好）：正文照此写
    ...(summary.gainToolsZh?.length ? { gainTools: summary.gainToolsZh } : {}),
  };
}

/** 各年这步运当令一半的说法（luckPeriods 缺省时不给） */
export function luckHalfZhOf(luckPeriods: ReadonlyMap<number, LuckPeriodBrief> | undefined, year: number): { luckHalfZh?: string } {
  const p = luckPeriods?.get(year);
  return p ? { luckHalfZh: p.halfZh } : {};
}

function yearsBrief(years: YearContext[], luckPeriods?: ReadonlyMap<number, LuckPeriodBrief>) {
  return years.map((y) => ({ year: y.year, ganzhi: y.annual.ganzhi, luckGanzhi: activeLuckOf(y)?.ganzhi ?? null, ...luckHalfZhOf(luckPeriods, y.year), beforeFirstLuck: y.beforeFirstLuck }));
}

/** 岁运相合的读法与食伤生财的判定只附在这两项（相合的读法说的是单位、项目、进账；食伤生财说的是财） */
const FLOW_FACT_TOPICS: readonly BaziTopic[] = ["wealth", "career"];

/**
 * 某年岁运的判定行（引擎判好）：
 * - 财运、事业两项：岁运天干与原局天干相合的读法、岁运食伤来生财（轻的照算并提醒、重的写受伤重；待定的不下发）；
 * - 各项都附：原局两边相当的冲刑穿这一年偏向哪一边（站长 2026-12-06：原局不是一成不变），
 *   原局虚透的天干这一年填实（站长 2026-12-07：虚透要写何时填实）。
 * 引擎抛错时不给（不让整单失败）。
 */
export function flowFactsOf(chart: BaziChart | undefined, topic: BaziTopic, y: YearContext, natalOnly = false): { flowFactsZh?: string[] } {
  if (!chart || natalOnly) return {};
  try {
    const lines = [
      ...(FLOW_FACT_TOPICS.indexOf(topic) >= 0 ? [
        ...yearStemCombineReadings(chart, y).map((r) => r.lineZh),
        ...foodWealthLinesZh(foodWealthArrivals(chart, y)),
      ] : []),
      // 岁运食伤去冲原局官杀（食伤是克的一方）：事业、财运、感情都附
      ...(["wealth", "career", "relationship"].indexOf(topic) >= 0 ? yearStemClashReadings(chart, y).map((r) => r.lineZh) : []),
      ...yearBalanceTilts(chart, y).map((t) => t.lineZh),
      ...yearYouXuShiftLines(chart, y),
      ...(y.fillVirtual ?? []).map((f) => fillVirtualLineZh(f, y, chart)).filter((x): x is string => !!x),
    ];
    return lines.length ? { flowFactsZh: lines.filter((x, i) => lines.indexOf(x) === i) } : {};
  } catch {
    return {};
  }
}

export type TopicPayload = ReturnType<typeof buildTopicPayload>;

/** 应期点进成文输入的样子：时间字段照抄，eventZh / reasonZh 是草稿，要点给模型依据 */
export type TimingPointBrief = {
  id: string;
  year: number;
  whenZh: string;
  monthRangeZh: string;
  datesZh: string[];
  likelihood: "most" | "possible";
  sensitivity: "none" | "soften" | "adminOnly";
  eventPoints: string[];
  reasonPoints: string[];
  eventZh: string;
  reasonZh: string;
};
export function timingPointBrief(p: TimingPointDraft): TimingPointBrief {
  return {
    id: p.id, year: p.year, whenZh: p.whenZh, monthRangeZh: p.monthRangeZh, datesZh: p.datesZh.slice(), likelihood: p.likelihood,
    sensitivity: p.sensitivity, eventPoints: p.eventPoints.slice(), reasonPoints: p.reasonPoints.slice(), eventZh: p.eventZh, reasonZh: p.reasonZh,
  };
}

/**
 * 勾选项成文输入。hits 必须已过受众过滤（filterHitsForAudience）；
 * includeAdminOnly=false 时这里再兜一道：adminOnly 命中一律不进输入。
 */
export function buildTopicPayload(args: {
  topic: BaziTopic;
  gender: "male" | "female";
  span: BaziSpan;
  summary: BaziChartSummary;
  years: YearContext[];
  hits: readonly BaziRuleHit[];
  includeAdminOnly: boolean;
  /** 本项应期点（composeTimingPoints 的结果）；空则输入里没有 timingPoints */
  timingPoints?: readonly TimingPointDraft[];
  /** 各年这步运的前五年 / 后五年（luckPeriodsOf；缺省不给） */
  luckPeriods?: ReadonlyMap<number, LuckPeriodBrief>;
  /** 婚姻状况（缺省 = 未提供，输入里不给） */
  marital?: BaziMaritalView;
  singleStage?: BaziSingleStage;
  /** 只给原局依据、不给应期点（子女按「将来的孩子」写时） */
  natalOnly?: boolean;
  /** 排盘（给了才在财运、事业两项的各年里附 flowFactsZh：岁运相合的读法与食伤生财的判定） */
  chart?: BaziChart;
}) {
  const spanYears = args.years.map((y) => y.year);
  // 站长专属的点只在管理员本人 + includeAdminOnly 时进输入（合成时已过滤，这里再兜一道）
  const timingPoints = args.natalOnly ? [] : (args.timingPoints ?? []).filter((p) => p.sensitivity !== "adminOnly" || args.includeAdminOnly);
  const views = hitViewsFor(args.hits, args.years).filter((h) => !args.natalOnly || h.years === null);
  const visible = views.filter((h) => h.sensitivity !== "adminOnly");
  const admin = args.includeAdminOnly ? views.filter((h) => h.sensitivity === "adminOnly") : [];
  const natalHits = visible.filter((h) => h.years === null).map(brief);
  const luckHits = visible.filter((h) => h.luckGanzhi !== undefined && h.years!.some((y) => spanYears.includes(y))).map(brief);
  const yearHits = args.years.map((y) => ({
    year: y.year,
    ganzhi: y.annual.ganzhi,
    luckGanzhi: activeLuckOf(y)?.ganzhi ?? null,
    ...luckHalfZhOf(args.luckPeriods, y.year),
    hits: visible.filter((h) => h.luckGanzhi === undefined && h.years !== null && h.years.includes(y.year)).map(brief),
    luckHitIds: luckHits.filter((h) => h.years!.includes(y.year)).map((h) => h.id),
    relationsZh: externalRelationLinesZh(y),
    ...flowFactsOf(args.chart, args.topic, y, !!args.natalOnly),
  }));
  return {
    task: `撰写「${BAZI_TOPIC_LABEL_ZH[args.topic]}」一项的诊断段落，只输出 JSON`,
    topic: args.topic,
    topicLabelZh: BAZI_TOPIC_LABEL_ZH[args.topic],
    gender: GENDER_ZH[args.gender],
    ...maritalPayloadZh(args.marital ?? "unknown", args.singleStage),
    spanLabelZh: BAZI_SPAN_LABEL_ZH[args.span],
    spanYears,
    chart: { pillars: args.summary.pillars, dayMaster: args.summary.dayMaster, luckGanzhi: args.summary.luckGanzhi, years: yearsBrief(args.years, args.luckPeriods), ...structureOf(args.summary) },
    natalHits,
    luckHits,
    yearHits,
    mustWarnHitIds: [...natalHits, ...luckHits, ...yearHits.flatMap((y) => y.hits)].filter((h) => h.sensitivity === "soften").map((h) => h.id),
    ...(timingPoints.length ? { timingPoints: timingPoints.map(timingPointBrief) } : {}),
    ...(admin.length ? { adminHits: admin.filter((h) => h.years === null || h.years.some((y) => spanYears.includes(y))).map(adminBrief) } : {}),
  };
}

export type IntroPayload = ReturnType<typeof buildIntroPayload>;

/** 开篇输入：背景命中 + 各项要点（都已剔除 adminOnly；开篇对任何人都不含站长专属内容）。 */
export function buildIntroPayload(args: {
  gender: "male" | "female";
  span: BaziSpan;
  summary: BaziChartSummary;
  years: YearContext[];
  background: readonly BaziRuleHit[];
  byTopic: Map<BaziTopic, BaziRuleHit[]>;
  /** 各年这步运的前五年 / 后五年（luckPeriodsOf；缺省不给） */
  luckPeriods?: ReadonlyMap<number, LuckPeriodBrief>;
}) {
  const visible = (hs: readonly BaziRuleHit[]) => hitViewsFor(hs, args.years).filter((h) => h.sensitivity !== "adminOnly");
  const backgroundHits = visible(args.background).map(brief);
  return {
    task: "撰写诊断报告的开篇总述，只输出 JSON",
    gender: GENDER_ZH[args.gender],
    spanLabelZh: BAZI_SPAN_LABEL_ZH[args.span],
    spanYears: args.years.map((y) => y.year),
    chart: { pillars: args.summary.pillars, dayMaster: args.summary.dayMaster, luckGanzhi: args.summary.luckGanzhi, years: yearsBrief(args.years, args.luckPeriods), ...structureOf(args.summary) },
    backgroundHits,
    topicDigest: Array.from(args.byTopic.entries()).map(([topic, hs]) => ({
      topicLabelZh: BAZI_TOPIC_LABEL_ZH[topic],
      points: visible(hs).map((h) => { const b = brief(h); return { id: b.id, periodZh: b.periodZh, sensitivity: b.sensitivity, conclusionZh: b.conclusionZh }; }),
    })),
    mustCiteHitIds: backgroundHits.filter((h) => h.sensitivity === "soften").map((h) => h.id),
  };
}

/** 重写提示：带具体原因，要求完整重出。 */
export function withRepairNote(instructions: string, reasonZh: string): string {
  return `${instructions}

【上一版未通过服务端校验】原因：${reasonZh}
请严格对照上面的硬规矩逐条修正后，重新输出完整 JSON（全部字段，不要只输出改动部分，不要解释）。`;
}

/** 站长专属 · 不属于任何勾选项的内容（仅管理员本人 + includeAdminOnly 且确有此类命中时才调用）。 */
export function buildAdminOtherInstructions(): string {
  return `你要为一份八字诊断报告撰写只给站长本人看的附录：不属于任何勾选项的站长专属内容（化解、具体治疗建议、定性等）。
【硬规矩】
A. 只能依据输入 adminHits 成文，不得引入其外的任何断语；不得自行推算命盘。
B. 逐条完整写进 notes，每条 {"textZh": string, "hitIds": [string]}；adminHits 的每一个 id 都必须被某条 notes 引用；不省略、不改写原意；可注明所涉时段（取 periodZh）。
C. 不出现任何人名、机构名、软件、技术或工具名词；不写「规则」「命中」「系统」「数据」这类字眼。
D. 只输出一个严格 JSON 对象，不要 markdown，不要多余文字。

${BAZI_STYLE_GUIDE_ZH}

【输出 JSON 形状】
{"notes":[{"textZh":string,"hitIds":[string]}]}`;
}

export type AdminOtherPayload = ReturnType<typeof buildAdminOtherPayload>;
export function buildAdminOtherPayload(args: { years: YearContext[]; background: readonly BaziRuleHit[] }) {
  const spanYears = args.years.map((y) => y.year);
  return {
    task: "撰写站长专属附录，只输出 JSON",
    spanYears,
    adminHits: hitViewsFor(args.background.filter((h) => h.sensitivity === "adminOnly"), args.years)
      .filter((h) => h.years === null || h.years.some((y) => spanYears.includes(y)))
      .map(adminBrief),
  };
}

/** 逐月成文指令（按 勾选项 × 年份 各一次；仅加购逐月时调用）。 */
export function buildMonthInstructions(): string {
  return `你要为一份八字诊断报告写其中一项（输入 topicLabelZh）在某一年（输入 year）的逐月提示，一年 12 个月。
${COMMON_RULES}

【逐月写法】
1. months：恰好 12 条，monthIndex 1–12 各一条（1 为寅月，与输入 months[].monthIndex 对应）。不要写干支和日期（服务端按历法回填）。
2. 每条依据该月 months[].relations（这个月和原局、大运、流年的关系）和本项当年的结论（hits、yearNote）写 textZh（20–120 字，一两句），给 level（strong / steady / weak / caution）。各月口气要和 yearNote、yearScore 对得上：这一年整体说顺，就不要满篇 caution；这一年提醒要防，要防的那几个月就要点出来。
3. 特别要留神或特别好用的月份 highlight 为 true（一年一般不超过三四个）。
4. 没有相关关系、也没有依据的月份如实写「平稳，未见明显信号」，level 为 steady。
4a. 流月不单断：months[].tendencyOnlyZh 列出的冲、穿、刑、破、反吟，这一年大运、流年都没有往同一方向动，只凭流月一字不能断事、也不能断不好——只写倾向（如「留意些小波动」），不据此给 caution，也不据此 highlight。
5. hitIds 只能取输入 allowedHitIds 里的 id；没有依据写空数组。
6. 各月开头不要用同一个句式。

【输出 JSON 形状】
{"months":[{"monthIndex":number,"level":"strong"|"steady"|"weak"|"caution","textZh":string,"highlight":boolean,"hitIds":[string]}]}`;
}

export type MonthPayload = ReturnType<typeof buildMonthPayload>;

/**
 * 逐月输入：该年 12 个月的引擎事实 + 本项当年可用的依据（原局 + 覆盖该年的大运合并条 + 当年流年）+ 主调用已写好的当年结论。
 * hits 必须已过受众过滤；adminOnly 一律不进逐月（站长专属只走主调用的 adminNotes）。
 */
export function buildMonthPayload(args: {
  topic: BaziTopic;
  gender: "male" | "female";
  year: YearContext;
  years: YearContext[];
  hits: readonly BaziRuleHit[];
  facts: readonly BaziMonthFact[];
  section: { years: { year: number; textZh: string }[]; yearScores?: { year: number; level: string; tagZh?: string }[] };
  /** 各年这步运的前五年 / 后五年（luckPeriodsOf；缺省不给） */
  luckPeriods?: ReadonlyMap<number, LuckPeriodBrief>;
  /** 排盘（给了才标「流月不单断」：大运流年没有同向引动的流月冲穿刑破，只记倾向） */
  chart?: BaziChart;
}) {
  const y = args.year.year;
  const stir = args.chart ? yearStirOf(args.chart, args.year) : null;
  const tendencyOnly = (f: BaziMonthFact): string[] => (args.chart && stir ? monthTendencyOnlyLabels(args.chart, stir, f) : []);
  const views = hitViewsFor(args.hits, args.years).filter((h) => h.sensitivity !== "adminOnly" && (h.years === null || h.years.includes(y)));
  const hits = views.map(brief);
  const score = args.section.yearScores?.find((s) => s.year === y);
  return {
    task: `撰写「${BAZI_TOPIC_LABEL_ZH[args.topic]}」${y} 年的逐月提示，只输出 JSON`,
    topic: args.topic,
    topicLabelZh: BAZI_TOPIC_LABEL_ZH[args.topic],
    gender: GENDER_ZH[args.gender],
    year: y,
    ganzhi: args.year.annual.ganzhi,
    luckGanzhi: activeLuckOf(args.year)?.ganzhi ?? null,
    ...luckHalfZhOf(args.luckPeriods, y),
    yearNote: args.section.years.find((n) => n.year === y)?.textZh ?? "",
    yearScore: score ? { level: score.level, tagZh: score.tagZh ?? "" } : null,
    hits,
    allowedHitIds: hits.map((h) => h.id),
    months: args.facts.map((m) => {
      const t = tendencyOnly(m);
      return { monthIndex: m.monthIndex, ganzhi: m.ganzhi, rangeZh: m.rangeZh, relations: monthRelationsForWriter(m.relations), ...(t.length ? { tendencyOnlyZh: t } : {}) };
    }),
  };
}
