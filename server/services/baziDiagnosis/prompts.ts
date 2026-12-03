/**
 * 成文提示词（全文在此文件）与送模型的输入。
 *
 * 模型只把服务端已判定的命中结果写成段落，不断命：没有命中依据的年份 / 方面必须如实写「此项本时段未见明显信号」。
 * 警示口径（站长原话）：soften 命中必须进 warnings，讲清哪方面、大约哪个时段、怎么防；措辞婉转，但不省略、不淡化。
 * 站长专属（adminOnly）命中只在「管理员本人 + includeAdminOnly」时才进输入与提示词；其余情况提示词里连这一段都没有。
 */
import type { YearContext } from "../../../shared/bazi";
import { BAZI_SPAN_LABEL_ZH, BAZI_TOPIC_LABEL_ZH, type BaziChartSummary, type BaziSpan, type BaziTopic } from "../../../shared/baziDiagnosis";
import type { BaziRuleHit } from "../../../shared/baziRules/types";
import { BAZI_LEVEL_SCORE_RANGE, BAZI_NO_SIGNAL_SENTENCE } from "./constants";
import type { BaziMonthFact } from "./months";
import { toHitViews, yearsRangeZh, type BaziHitView } from "./hits";
import { activeLuckOf } from "./input";

export type HitBrief = {
  id: string;
  /** null = 原局（对每年都有效） */
  years: number[] | null;
  /** 覆盖时段文案，如「2027–2029 年」；原局为「原局」 */
  periodZh: string;
  /** 大运合并条：所在大运 */
  luckGanzhi?: string;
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
A. 你是「盲派八字诊断报告」的撰稿人，不是断命的人。断语已经由服务端按命理规则判定好，放在输入的命中条目里（conclusionZh 结论、ruleZh 依据原文、evidenceZh 盘面依据）。你只能依据这些命中条目成文；不得引入命中条目之外的任何断语、推断、吉凶判断、民俗说法，不得自行推算命盘，不得根据干支自己发挥。
B. 没有命中依据的年份或方面，必须如实写「${BAZI_NO_SIGNAL_SENTENCE}」（可以在其后补一句平实的话，如「保持平常节奏即可」，但不得编任何断语）。
C. 每条输出都要在 hitIds 里填写所依据的命中 id（只能取自输入里出现过的 id）；没有依据就写空数组。不得编造 id。
D. 不出现任何人名、机构名、软件、技术或工具名词；不写「规则」「命中」「条目」「系统」「数据」这类字眼，直接用报告口吻写结论（如「这一年在感情上容易……」）。
E. 语气平和、婉转、具体；不要恐吓，也不要空泛的「仅供参考」「顺其自然」一笔带过。
F. 不写具体治疗方案、药名、化解仪式、法事、符咒，不做任何违法犯罪定性；健康方面只写到「留意哪方面、及时就医检查」这一层。
G. 只输出一个严格 JSON 对象，不要 markdown，不要多余文字。`;

/** 勾选项成文指令（系统提示）。adminOnly=true 时追加站长专属一段与 adminNotes 字段。 */
export function buildTopicInstructions(opts: { includeAdminOnly: boolean }): string {
  const admin = opts.includeAdminOnly;
  return `你要为一份八字诊断报告撰写其中一项（输入 topicLabelZh）在指定时段内的段落。
${COMMON_RULES}

【本项写法】
1. verdictZh：「先说结论」一句（20–80 字），概括本项在本时段最要紧的一点；本项整个时段没有任何依据时写「${BAZI_NO_SIGNAL_SENTENCE}」。
2. overviewZh：本项在整个时段的总论（150–500 字），只综合 natalHits、luckHits 与 yearHits 里的结论。若 natalHits、luckHits 与所有年份的 hits 都为空，overviewZh 必须包含「${BAZI_NO_SIGNAL_SENTENCE}」。
3. years：逐年各一条，年份恰好是 spanYears 里的每一年，按年份升序，不多不少。每条 textZh 60–300 字，写该年这一项的看法：
   - 依据该年 yearHits[].hits（流年）、yearHits[].luckHitIds 指向的 luckHits（大运层结论，一条覆盖其 periodZh 所列的几年，不要逐年重复同样的话，可写成「这几年大运……，今年……」）与 natalHits（原局结论对每一年都有效）；
   - 该年 hits 为空、luckHitIds 为空、且 natalHits 也为空时，textZh 必须写「${BAZI_NO_SIGNAL_SENTENCE}」；
   - 年份条目的 hitIds 只能引用 natalHits、该年的 luckHitIds 或该年自己的 hits，不得引用别的年份的 id。
4. yearScores：年度强度条，年份同样恰好是 spanYears 每年一条。score 是 0–100 的整数，只表示本报告这几年之间的相对强弱（不是绝对分）；level 与 score 必须对应：${LEVEL_RANGE_TEXT}。分值与档位必须与你在 years 里写的文字一致（文字说顺的年份不能给弱档，文字提醒要防的年份不能给强档）；某年 hits、luckHitIds 与 natalHits 都为空时 level 必须是 steady。tagZh 两三个字（如「最好」「主变」「守成」）。
5. months：逐月，只写 monthlyYears 里的年份，每年恰好 12 条，monthIndex 1–12 各一条（与 yearHits[].months 的 monthIndex 对应，1 为寅月）。每条依据该月 months[].relations（月建与原局、大运、流年的关系）和该年的 hits 写 textZh（20–120 字），给 level（strong / steady / weak / caution）；值得特别留意或特别好用的月份 highlight 为 true。不要写干支与日期（服务端按历法回填）。没有相关关系与依据的月份如实写「平稳，未见明显信号」，level 为 steady。
6. windows：重点窗口卡 0–4 张，如「可收的口」「必守的口」：labelZh 卡名（≤8 字），whenZh 大约何时（只能取依据所在年份或月份），textZh 说明；hitIds 不能为空。
7. warnings：提醒。输入 mustWarnHitIds 里的每一个 id，都必须出现在某一条 warning 的 hitIds 中，一个都不能少；可以几条相关的合并成一条 warning。每条 warning：
   - areaZh：哪方面（如「感情」「合作钱财」「肠胃」）；
   - periodZh：大约哪个时段，只能取所依据命中的 periodZh（如「2027 年」「2028–2029 年」）；原局命中写「本时段内」；
   - textZh：提醒正文，措辞婉转，但要把可能出现的情况说清楚，不省略、不淡化、不改轻；
   - preventionZh：怎么防，写具体可执行的日常防范（如作息、定期体检、合同与担保审慎、出行留意、多与家人沟通），不写化解仪式。
   - 每条 warning 的 hitIds 不能为空。不是 mustWarnHitIds 的命中，若内容属于需要留意的事，也可以写成 warning。${admin ? `
8. adminNotes（站长专属）：输入 adminHits 是只给站长本人看的内容（化解、具体治疗建议、定性等）。逐条完整写进 adminNotes，每条 {"textZh": string, "hitIds": [string]}；adminHits 的每一个 id 都必须被某条 adminNotes 引用；不省略、不改写原意（本条不受 F 的限制）。adminHits 的内容只许出现在 adminNotes 里，不得写进其他字段。` : ""}

【输出 JSON 形状】
{"verdictZh":string,"overviewZh":string,"years":[{"year":number,"textZh":string,"hitIds":[string]}],"yearScores":[{"year":number,"score":number,"level":"strong"|"steady"|"weak"|"caution","tagZh":string}],"months":[{"year":number,"monthIndex":number,"level":"strong"|"steady"|"weak"|"caution","textZh":string,"highlight":boolean,"hitIds":[string]}],"windows":[{"labelZh":string,"whenZh":string,"textZh":string,"hitIds":[string]}],"warnings":[{"areaZh":string,"periodZh":string,"textZh":string,"preventionZh":string,"hitIds":[string]}]${admin ? `,"adminNotes":[{"textZh":string,"hitIds":[string]}]` : ""}}`;
}

/** 开篇总述指令（系统提示）。开篇不含站长专属内容（任何人都不含）。 */
export function buildIntroInstructions(): string {
  return `你要为一份八字诊断报告撰写开篇总述。
${COMMON_RULES}

【开篇写法】
1. introZh：300–800 字。先用平实的话介绍盘面（四柱、日主、本时段所行大运，取自输入 chart），再依据 backgroundHits（整体格局类结论）与 topicDigest（各项要点）概括本时段的总体走势，最后一句引导读者往下看分项。
2. 只能概括输入里出现的结论；topicDigest 某项为空，就写该项本时段未见明显信号，不得替它编结论。
3. 输入 mustCiteHitIds 里的每个 id 都必须出现在 hitIds 中，并在 introZh 里讲清：哪方面、大约哪个时段、怎么防；措辞婉转，但不省略、不淡化。
4. 若 backgroundHits 与 topicDigest 全部为空，introZh 必须包含「${BAZI_NO_SIGNAL_SENTENCE}」。

【输出 JSON 形状】
{"introZh":string,"hitIds":[string]}`;
}

const GENDER_ZH = { male: "男命", female: "女命" } as const;

function yearsBrief(years: YearContext[]) {
  return years.map((y) => ({ year: y.year, ganzhi: y.annual.ganzhi, luckGanzhi: activeLuckOf(y)?.ganzhi ?? null, beforeFirstLuck: y.beforeFirstLuck }));
}

export type TopicPayload = ReturnType<typeof buildTopicPayload>;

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
  /** 出逐月的年份（baziMonthlyYears）及其引擎逐月事实 */
  monthlyYears: readonly number[];
  monthFacts: ReadonlyMap<number, readonly BaziMonthFact[]>;
}) {
  const spanYears = args.years.map((y) => y.year);
  const views = hitViewsFor(args.hits, args.years);
  const visible = views.filter((h) => h.sensitivity !== "adminOnly");
  const admin = args.includeAdminOnly ? views.filter((h) => h.sensitivity === "adminOnly") : [];
  const natalHits = visible.filter((h) => h.years === null).map(brief);
  const luckHits = visible.filter((h) => h.luckGanzhi !== undefined && h.years!.some((y) => spanYears.includes(y))).map(brief);
  const yearHits = args.years.map((y) => ({
    year: y.year,
    ganzhi: y.annual.ganzhi,
    luckGanzhi: activeLuckOf(y)?.ganzhi ?? null,
    hits: visible.filter((h) => h.luckGanzhi === undefined && h.years !== null && h.years.includes(y.year)).map(brief),
    luckHitIds: luckHits.filter((h) => h.years!.includes(y.year)).map((h) => h.id),
    ...(args.monthlyYears.includes(y.year) ? { months: (args.monthFacts.get(y.year) ?? []).map((m) => ({ monthIndex: m.monthIndex, ganzhi: m.ganzhi, rangeZh: m.rangeZh, relations: m.relations })) } : {}),
  }));
  return {
    task: `撰写「${BAZI_TOPIC_LABEL_ZH[args.topic]}」一项的诊断段落，只输出 JSON`,
    topic: args.topic,
    topicLabelZh: BAZI_TOPIC_LABEL_ZH[args.topic],
    gender: GENDER_ZH[args.gender],
    spanLabelZh: BAZI_SPAN_LABEL_ZH[args.span],
    spanYears,
    monthlyYears: [...args.monthlyYears],
    chart: { pillars: args.summary.pillars, dayMaster: args.summary.dayMaster, luckGanzhi: args.summary.luckGanzhi, years: yearsBrief(args.years) },
    natalHits,
    luckHits,
    yearHits,
    mustWarnHitIds: [...natalHits, ...luckHits, ...yearHits.flatMap((y) => y.hits)].filter((h) => h.sensitivity === "soften").map((h) => h.id),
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
}) {
  const visible = (hs: readonly BaziRuleHit[]) => hitViewsFor(hs, args.years).filter((h) => h.sensitivity !== "adminOnly");
  const backgroundHits = visible(args.background).map(brief);
  return {
    task: "撰写诊断报告的开篇总述，只输出 JSON",
    gender: GENDER_ZH[args.gender],
    spanLabelZh: BAZI_SPAN_LABEL_ZH[args.span],
    spanYears: args.years.map((y) => y.year),
    chart: { pillars: args.summary.pillars, dayMaster: args.summary.dayMaster, luckGanzhi: args.summary.luckGanzhi, years: yearsBrief(args.years) },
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
