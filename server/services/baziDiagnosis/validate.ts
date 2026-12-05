/**
 * 模型输出校验（不过即「写坏」：带原因重写一次，仍不过切下一跳）。
 * 代码兜底三件事：年份集合必须与时段一致；soften 命中必须被 warnings 引用；无命中依据的年份 / 方面必须如实写「未见明显信号」。
 */
import { z } from "zod";
import { BRANCHES, STEMS, harmAlsoHai } from "../../../shared/bazi";
import type { BaziMonthRow, BaziTimingPoint, BaziTopic, BaziTopicSection } from "../../../shared/baziDiagnosis";
import type { BaziLevel, BaziSpan } from "../../../shared/baziDiagnosis";
import { BAZI_LEVEL_SCORE_RANGE, BAZI_NO_SIGNAL_PHRASE, BAZI_STYLE_BANNED, BAZI_TIMING_DISALLOWED_RE, BAZI_TRADITIONAL_ALWAYS, BAZI_TRADITIONAL_CHARS, BAZI_TRADITIONAL_THRESHOLD } from "./constants";
import type { BaziMonthFact } from "./months";
import type { IntroPayload, MonthPayload, TimingPointBrief, TopicPayload } from "./prompts";
import { softenTimingText } from "./timingPoints";
import type { RelationFamily, RelationIndex } from "./structure";

import { normalizeWording, prepareText, settleText, stripMarks } from "./marks";
import { sanhuiBoostMentions, sanhuiWordMentions, stripWorkingSentences, workingMentions } from "./workingChecks";
import { maritalSideViolation, privacyViolation } from "./marital";
import { BAZI_SINGLE_GUIDE_TITLES_ZH, type BaziMaritalView } from "../../../shared/baziDiagnosis";

/** 各项正文里可以带亮点 / 警告记号的字段 */
export const TOPIC_MARK_FIELDS: readonly string[] = ["overviewZh", "textZh", "preventionZh"];

const text = (max: number) => z.string().trim().min(1).max(max);
const hitIds = z.array(z.string().trim().min(1).max(200)).max(200).default([]);

const level = z.enum(["strong", "steady", "weak", "caution"]);
export const baziTopicOutputSchema = z.object({
  verdictZh: text(160),
  overviewZh: text(3000),
  yearScores: z.array(z.object({ year: z.number().int(), score: z.number().int().min(0).max(100), level, tagZh: z.string().trim().max(6).optional() })).min(1).max(12),
  /** 主调用不再产出逐月（逐月按年单独调用）；写了即判写坏 */
  months: z.array(z.unknown()).max(0, "主调用不写 months（逐月另行单独撰写）").optional(),
  windows: z.array(z.object({ labelZh: text(16), whenZh: text(40), textZh: text(600), hitIds })).max(6).default([]),
  years: z.array(z.object({ year: z.number().int(), textZh: text(1200), hitIds })).min(1).max(12),
  warnings: z.array(z.object({ areaZh: text(60), periodZh: text(60), textZh: text(1200), preventionZh: text(800), hitIds })).max(40).default([]),
  adminNotes: z.array(z.object({ textZh: text(3000), hitIds })).max(60).optional(),
  /** 应期点的口语改写；逐条另验（acceptTimingPointTexts），不合格的条目回退到服务端草稿，不判整段写坏 */
  timingPoints: z.array(z.unknown()).max(30).optional(),
  /** 单身命主感情一节的四段（只在要求时采用） */
  singleGuide: z.array(z.object({ titleZh: z.string().trim().max(30).default(""), textZh: text(1500), hitIds })).max(8).optional(),
});
/** 子女按「将来的孩子」写：不要逐年与强度条（写了也丢弃） */
const baziFutureChildrenOutputSchema = baziTopicOutputSchema.extend({
  yearScores: z.array(z.unknown()).max(40).optional(),
  years: z.array(z.unknown()).max(40).optional(),
});
export const baziIntroOutputSchema = z.object({ introZh: text(4000), hitIds });

/** 前台零技术泄漏：成文里不得出现模型名、供应商名或内部字段名。 */
export const LEAK_RE = /gemini|glm|deepseek|openrouter|evolink|vertex|openai|anthropic|gpt|claude|qwen|kimi|大模型|人工智能|hitIds?|ruleId|sensitivity|conclusionZh|evidenceZh/i;
/** 文风禁用表命中项（无命中返回空数组） */
export function styleViolations(value: string): string[] {
  const paragraphs = value.split(/\n+/).map((p) => p.trim()).filter(Boolean);
  return BAZI_STYLE_BANNED.filter((r) => paragraphs.some((p) => r.test(p))).map((r) => r.labelZh);
}
const TRADITIONAL = new Set(BAZI_TRADITIONAL_CHARS);
/** 字段里出现的繁体特征字（去重前计数用 count，展示用 chars） */
export function traditionalChars(value: string): { count: number; chars: string[] } {
  const found = Array.from(value).filter((ch) => TRADITIONAL.has(ch));
  return { count: found.length, chars: Array.from(new Set(found)) };
}
/** 用户可见文字统一兜底：零技术泄漏 + 简体中文 + 文风禁用表 + 不写三会、半会。 */
export function assertCleanText(label: string, value: string) {
  if (LEAK_RE.test(value)) throw new Error(`${label} 出现了技术名词或内部字段名，请改为报告口吻`);
  // 报告不写三会、半会（1.10.2 起口径调整）
  const hui = sanhuiWordMentions(value);
  if (hui.length) throw new Error(`${label} 写了「${hui.join("、")}」：报告不写三会、半会，合的一类只写结构表与各年关系里列出的`);
  const trad = traditionalChars(value);
  if (trad.count >= BAZI_TRADITIONAL_THRESHOLD || trad.chars.some((ch) => BAZI_TRADITIONAL_ALWAYS.indexOf(ch) >= 0)) throw new Error(`${label} 出现繁体字（${trad.chars.slice(0, 8).join("、")}），全文须用简体中文`);
  const bad = styleViolations(value);
  if (bad.length) throw new Error(`${label} 文风不合要求（${bad.join("；")}），请改成口语、平实的说法`);
}
const assertNoLeak = assertCleanText;

function formatZod(error: z.ZodError): string {
  return `结构不合要求：${error.issues.slice(0, 8).map((i) => `${i.path.join(".") || "(根)"} ${i.message}`).join("；")}`;
}

/**
 * 勾选项输出校验 → BaziTopicSection。
 * ganzhi 由服务端按引擎补，不信模型；hitIds 只用于核对，不进结果。
 * adminNotes 只在输入带 adminHits 时采用（否则丢弃，结果里不出现 adminOnlyZh 字段）。
 */
/** level 与 score 的档位区间是否一致 */
export function levelMatchesScore(lv: BaziLevel, score: number): boolean {
  const [lo, hi] = BAZI_LEVEL_SCORE_RANGE[lv];
  return score >= lo && score <= hi;
}

export function acceptTopicOutput(
  raw: unknown,
  payload: TopicPayload,
  topic: BaziTopic,
  ctx: {
    span: BaziSpan;
    includeMonthly: boolean;
    relationIndex?: RelationIndex;
    /** 婚姻状况（缺省 = 未提供，原有写法） */
    marital?: BaziMaritalView;
    /** 子女按「将来的孩子」写：只讲底子，不列年份 */
    futureChildren?: boolean;
    /** 单身：感情一节必须带四段 singleGuide */
    singleGuide?: boolean;
  },
): BaziTopicSection {
  if (ctx.futureChildren) return acceptFutureChildrenOutput(raw, payload, topic, ctx);
  const parsed = baziTopicOutputSchema.safeParse(raw);
  if (!parsed.success) throw new Error(formatZod(parsed.error));
  const ri = ctx.relationIndex;
  // 干支关系须有出处：无出处的句子剔除（剔完为空判写坏）
  // 统一用词；亮点 / 警告记号只留在总论、逐年、提醒正文里（先说结论、标签、时间、站长专属里的剥掉；应期点另验）
  const data = prepareText(parsed.data, TOPIC_MARK_FIELDS, ["hitIds", "timingPoints", "adminNotes"]);
  if (data.adminNotes) data.adminNotes = data.adminNotes.map((n) => ({ ...n, textZh: stripMarks(n.textZh) }));
  const out = {
    ...data,
    overviewZh: cleanRelationText("overviewZh", data.overviewZh, ri),
    years: data.years.map((y) => ({ ...y, textZh: cleanRelationText(`${y.year} 年 textZh`, y.textZh, ri) })),
    warnings: data.warnings.map((w, i) => ({ ...w, textZh: cleanRelationText(`第 ${i + 1} 条 warning`, w.textZh, ri) })),
  };
  assertKnownRelations("verdictZh", out.verdictZh, ri);
  const spanYears = payload.spanYears;

  // 年份集合必须与时段一致（逐年各一条、不多不少、不重复）
  const got = out.years.map((y) => y.year);
  const dup = got.filter((y, i) => got.indexOf(y) !== i);
  const missing = spanYears.filter((y) => !got.includes(y));
  const extra = got.filter((y) => !spanYears.includes(y));
  if (dup.length || missing.length || extra.length) {
    throw new Error(`years 年份必须恰好是 ${spanYears.join("、")} 各一条${missing.length ? `；缺 ${missing.join("、")}` : ""}${extra.length ? `；多出 ${Array.from(new Set(extra)).join("、")}` : ""}${dup.length ? `；重复 ${Array.from(new Set(dup)).join("、")}` : ""}`);
  }

  const natalIds = new Set(payload.natalHits.map((h) => h.id));
  // 每年可引用：该年流年命中 + 覆盖该年的大运合并条（原局另算）
  const yearIds = new Map(payload.yearHits.map((y) => [y.year, new Set([...y.hits.map((h) => h.id), ...y.luckHitIds])]));
  const visibleIds = new Set([...Array.from(natalIds), ...payload.luckHits.map((h) => h.id), ...payload.yearHits.flatMap((y) => y.hits.map((h) => h.id))]);
  const adminIds = new Set((payload.adminHits ?? []).map((h) => h.id));
  const anyHit = visibleIds.size > 0;

  if (!anyHit && !out.overviewZh.includes(BAZI_NO_SIGNAL_PHRASE)) throw new Error(`本项整个时段没有任何依据，overviewZh 必须如实写「${BAZI_NO_SIGNAL_PHRASE}」`);
  assertNoLeak("overviewZh", out.overviewZh);

  for (const y of out.years) {
    const own = yearIds.get(y.year) ?? new Set<string>();
    const bad = y.hitIds.filter((id) => !natalIds.has(id) && !own.has(id));
    if (bad.length) throw new Error(`${y.year} 年引用了不属于该年或不存在的依据 id：${bad.slice(0, 5).join("、")}`);
    if (!own.size && !natalIds.size && !y.textZh.includes(BAZI_NO_SIGNAL_PHRASE)) {
      throw new Error(`${y.year} 年没有任何依据，textZh 必须如实写「${BAZI_NO_SIGNAL_PHRASE}」，不得自行编写断语`);
    }
    assertNoLeak(`${y.year} 年 textZh`, y.textZh);
  }

  if (!anyHit && !out.verdictZh.includes(BAZI_NO_SIGNAL_PHRASE)) throw new Error(`本项整个时段没有任何依据，verdictZh 必须如实写「${BAZI_NO_SIGNAL_PHRASE}」`);
  assertNoLeak("verdictZh", out.verdictZh);

  // 年度强度条：年份集合与时段一致；score 落在 level 档位区间；无依据之年只能 steady
  const sy = out.yearScores.map((y) => y.year);
  const syDup = sy.filter((y, i) => sy.indexOf(y) !== i);
  const syMissing = spanYears.filter((y) => !sy.includes(y));
  const syExtra = sy.filter((y) => !spanYears.includes(y));
  if (syDup.length || syMissing.length || syExtra.length) throw new Error(`yearScores 年份必须恰好是 ${spanYears.join("、")} 各一条`);
  for (const y of out.yearScores) {
    if (!levelMatchesScore(y.level, y.score)) {
      const [lo, hi] = BAZI_LEVEL_SCORE_RANGE[y.level];
      throw new Error(`yearScores ${y.year} 年 score=${y.score} 与 level=${y.level} 不一致（${y.level} 应为 ${lo}–${hi}）`);
    }
    if (!(yearIds.get(y.year)?.size) && !natalIds.size && y.level !== "steady") throw new Error(`${y.year} 年没有任何依据，yearScores 的 level 只能是 steady`);
    if (y.tagZh) assertNoLeak(`yearScores ${y.year}`, y.tagZh);
  }

  // 加购逐月时 windows 由逐月结果用代码挑，主调用写的丢弃（提示词里也不要求）
  const windows = ctx.includeMonthly ? [] : out.windows;
  for (const [i, w] of Array.from(windows.entries())) {
    if (!w.hitIds.length) throw new Error(`第 ${i + 1} 张窗口卡没有依据 id（窗口卡必须有依据）`);
    const bad = w.hitIds.filter((id) => !visibleIds.has(id));
    if (bad.length) throw new Error(`第 ${i + 1} 张窗口卡引用了不存在的依据 id：${bad.slice(0, 5).join("、")}`);
    for (const v of [w.labelZh, w.whenZh, w.textZh]) assertNoLeak(`第 ${i + 1} 张窗口卡`, v);
  }

  const cited = new Set<string>();
  for (const [i, w] of Array.from(out.warnings.entries())) {
    if (!w.hitIds.length) throw new Error(`第 ${i + 1} 条 warning 没有依据 id（提醒必须有依据）`);
    const bad = w.hitIds.filter((id) => !visibleIds.has(id));
    if (bad.length) throw new Error(`第 ${i + 1} 条 warning 引用了不存在的依据 id：${bad.slice(0, 5).join("、")}`);
    w.hitIds.forEach((id) => cited.add(id));
    for (const v of [w.areaZh, w.periodZh, w.textZh, w.preventionZh]) assertNoLeak(`第 ${i + 1} 条 warning`, v);
  }
  const uncovered = payload.mustWarnHitIds.filter((id) => !cited.has(id));
  if (uncovered.length) throw new Error(`以下需要提醒的依据没有写进 warnings（必须讲清哪方面、大约何时、怎么防）：${uncovered.join("、")}`);

  let adminOnlyZh: string[] | undefined;
  if (adminIds.size) {
    const notes = out.adminNotes ?? [];
    const adminCited = new Set(notes.flatMap((n) => n.hitIds));
    const bad = notes.flatMap((n) => n.hitIds).filter((id) => !adminIds.has(id));
    if (bad.length) throw new Error(`adminNotes 引用了不属于 adminHits 的 id：${bad.slice(0, 5).join("、")}`);
    const lost = Array.from(adminIds).filter((id) => !adminCited.has(id));
    if (lost.length) throw new Error(`adminHits 未完整写进 adminNotes：${lost.join("、")}`);
    adminOnlyZh = notes.map((n) => n.textZh);
  }

  const marital = ctx.marital ?? "unknown";
  const guide = ctx.singleGuide ? acceptSingleGuide(parsed.data.singleGuide, visibleIds, ri) : undefined;
  // 感情隐私：任何状况都不得出现外遇、第三者这类字眼；感情一节按婚姻状况只写一边
  const userTexts = [out.verdictZh, out.overviewZh, ...out.years.map((y) => y.textZh), ...windows.flatMap((w) => [w.labelZh, w.textZh]), ...out.warnings.flatMap((w) => [w.areaZh, w.textZh, w.preventionZh]), ...(guide ?? []).map((g) => g.textZh)];
  assertMaritalTexts(userTexts, topic === "relationship" ? marital : "unknown");
  const timingCheck = (t: string) => privacyViolation(t) ?? (topic === "relationship" ? maritalSideViolation(t, marital) : null);
  const timing = payload.timingPoints?.length ? acceptTimingPointTexts(payload.timingPoints, out.timingPoints, timingCheck).points : [];
  const ganzhiOf = new Map(payload.yearHits.map((y) => [y.year, y.ganzhi]));
  // 记号收尾：剔句后不成对、嵌套的整段剥掉
  return settleText<BaziTopicSection>({
    topic,
    verdictZh: out.verdictZh,
    overviewZh: out.overviewZh,
    years: [...out.years].sort((a, b) => a.year - b.year).map((y) => ({ year: y.year, ganzhi: ganzhiOf.get(y.year) ?? "", textZh: y.textZh })),
    yearScores: [...out.yearScores].sort((a, b) => a.year - b.year).map((y) => ({ year: y.year, ganzhi: ganzhiOf.get(y.year) ?? "", score: y.score, level: y.level, ...(y.tagZh ? { tagZh: y.tagZh } : {}) })),
    ...(windows.length ? { windows: windows.map((w) => ({ labelZh: w.labelZh, whenZh: w.whenZh, textZh: w.textZh })) } : {}),
    warnings: out.warnings.map((w) => ({ topic, areaZh: w.areaZh, periodZh: w.periodZh, textZh: w.textZh, preventionZh: w.preventionZh })),
    ...(timing.length ? { timingPoints: timing } : {}),
    ...(adminOnlyZh && adminOnlyZh.length ? { adminOnlyZh } : {}),
    ...(guide ? { singleGuide: guide } : {}),
  }, ["timingPoints", "adminOnlyZh", "yearScores"]);
}

/** 感情、子女正文的隐私与分写检查（不过即写坏，带原因重写） */
function assertMaritalTexts(texts: readonly string[], status: BaziMaritalView) {
  for (const t of texts) {
    const why = privacyViolation(t) ?? maritalSideViolation(t, status);
    if (why) throw new Error(`${why}，请按命主的婚姻状况改写`);
  }
}

/** 单身四段：恰好四段，标题按固定顺序回填；正文过关系出处、零泄漏与文风；依据 id 只能取输入里有的 */
function acceptSingleGuide(raw: Array<{ titleZh: string; textZh: string; hitIds: string[] }> | undefined, visibleIds: ReadonlySet<string>, ri: RelationIndex | undefined): { titleZh: string; textZh: string }[] {
  const list = raw ?? [];
  if (list.length !== BAZI_SINGLE_GUIDE_TITLES_ZH.length) throw new Error(`singleGuide 必须恰好四段，标题依次为「${BAZI_SINGLE_GUIDE_TITLES_ZH.join("」「")}」`);
  return list.map((g, i) => {
    const bad = g.hitIds.filter((id) => !visibleIds.has(id));
    if (bad.length) throw new Error(`singleGuide 第 ${i + 1} 段引用了不存在的依据 id：${bad.slice(0, 5).join("、")}`);
    const textZh = stripMarks(normalizeWording(cleanRelationText(`singleGuide 第 ${i + 1} 段`, g.textZh, ri)));
    assertNoLeak(`singleGuide 第 ${i + 1} 段`, textZh);
    return { titleZh: BAZI_SINGLE_GUIDE_TITLES_ZH[i]!, textZh };
  });
}

/**
 * 子女按「将来的孩子」写（单身、离异）：只有总论、先说结论、提醒；不列年份（years 为空、没有强度条与应期点）。
 * 输入只有原局依据（buildTopicPayload natalOnly）；原局 soften 依据仍须进 warnings。
 */
function acceptFutureChildrenOutput(raw: unknown, payload: TopicPayload, topic: BaziTopic, ctx: { relationIndex?: RelationIndex }): BaziTopicSection {
  const parsed = baziFutureChildrenOutputSchema.safeParse(raw);
  if (!parsed.success) throw new Error(formatZod(parsed.error));
  const ri = ctx.relationIndex;
  const data = prepareText(parsed.data, TOPIC_MARK_FIELDS, ["hitIds", "timingPoints", "adminNotes", "years", "yearScores", "singleGuide"]);
  const overviewZh = cleanRelationText("overviewZh", data.overviewZh, ri);
  const warnings = data.warnings.map((w, i) => ({ ...w, textZh: cleanRelationText(`第 ${i + 1} 条 warning`, w.textZh, ri) }));
  assertKnownRelations("verdictZh", data.verdictZh, ri);
  const natalIds = new Set(payload.natalHits.map((h) => h.id));
  if (!natalIds.size) {
    if (!overviewZh.includes(BAZI_NO_SIGNAL_PHRASE)) throw new Error(`本项没有任何原局依据，overviewZh 必须如实写「${BAZI_NO_SIGNAL_PHRASE}」`);
    if (!data.verdictZh.includes(BAZI_NO_SIGNAL_PHRASE)) throw new Error(`本项没有任何原局依据，verdictZh 必须如实写「${BAZI_NO_SIGNAL_PHRASE}」`);
  }
  const YEAR = /(?:19|20|21)\d{2}\s*年?/;
  for (const [label, v] of [["verdictZh", data.verdictZh], ["overviewZh", overviewZh]] as const) {
    assertNoLeak(label, v);
    if (YEAR.test(v)) throw new Error(`${label} 写了年份：将来的孩子只讲底子，不列年份`);
  }
  const cited = new Set<string>();
  for (const [i, w] of Array.from(warnings.entries())) {
    if (!w.hitIds.length) throw new Error(`第 ${i + 1} 条 warning 没有依据 id（提醒必须有依据）`);
    const bad = w.hitIds.filter((id) => !natalIds.has(id));
    if (bad.length) throw new Error(`第 ${i + 1} 条 warning 引用了不存在的依据 id：${bad.slice(0, 5).join("、")}`);
    w.hitIds.forEach((id) => cited.add(id));
    for (const v of [w.areaZh, w.periodZh, w.textZh, w.preventionZh]) assertNoLeak(`第 ${i + 1} 条 warning`, v);
    if (YEAR.test(w.textZh) || YEAR.test(w.periodZh)) throw new Error(`第 ${i + 1} 条 warning 写了年份：将来的孩子只讲底子，不列年份`);
  }
  const uncovered = payload.mustWarnHitIds.filter((id) => !cited.has(id));
  if (uncovered.length) throw new Error(`以下需要提醒的依据没有写进 warnings：${uncovered.join("、")}`);
  assertMaritalTexts([data.verdictZh, overviewZh, ...warnings.flatMap((w) => [w.textZh, w.preventionZh])], "unknown");
  return settleText<BaziTopicSection>({
    topic,
    verdictZh: data.verdictZh,
    overviewZh,
    years: [],
    warnings: warnings.map((w) => ({ topic, areaZh: w.areaZh, periodZh: w.periodZh, textZh: w.textZh, preventionZh: w.preventionZh })),
    futureChildren: true,
  }, []);
}

// ─── 应期点（时间由服务端定，模型只润色） ─────────────────

const timingPointTextSchema = z.object({
  id: z.string().trim().min(1).max(120),
  year: z.number().int(),
  whenZh: z.string().trim().min(1).max(40),
  monthRangeZh: z.string().trim().max(40).optional(),
  datesZh: z.array(z.string().trim().max(10)).max(40).optional(),
  eventZh: z.string().trim().min(1).max(200),
  reasonZh: z.string().trim().min(1).max(300),
});
const GZ_MONTH_RE = new RegExp(`[${STEMS.join("")}][${BRANCHES.join("")}]月`, "g");
const GZ_DAY_RE = new RegExp(`[${STEMS.join("")}${BRANCHES.join("")}]日`, "g");
const SLASH_DATE_RE = /\d{1,2}\/\d{1,2}/g;
const CN_DATE_RE = /(\d{1,2})月(\d{1,2})[日号]/g;
const YEAR_RE = /(?:19|20|21)\d{2}/g;

/** 改写文字里出现的时间（年份、干支月、干支日、公历日期）是否都落在该点已定的时间之内；返回不符的原因 */
function timingTextMismatch(p: TimingPointBrief, textZh: string): string | null {
  const years = textZh.match(YEAR_RE) ?? [];
  if (years.some((y) => Number(y) !== p.year)) return "改写了年份";
  const months = textZh.match(GZ_MONTH_RE) ?? [];
  if (months.some((m) => p.whenZh.indexOf(m) < 0)) return "改写了干支月";
  // 「自己日子」之类的日常说法不算干支日
  const days = textZh.replace(/自己/g, "").match(GZ_DAY_RE) ?? [];
  if (days.some((d) => p.whenZh.indexOf(d) < 0)) return "改写了干支日";
  const ends = p.monthRangeZh.split("–").map((x) => x.trim());
  const known = p.datesZh.concat(ends);
  const slash = textZh.match(SLASH_DATE_RE) ?? [];
  if (slash.some((d) => known.indexOf(d) < 0)) return "新增了日期";
  const cn: string[] = [];
  const re = new RegExp(CN_DATE_RE.source, "g");
  for (let m = re.exec(textZh); m; m = re.exec(textZh)) cn.push(`${Number(m[1])}/${Number(m[2])}`);
  if (cn.some((d) => known.indexOf(d) < 0)) return "新增了日期";
  return null;
}

/**
 * 应期点：模型的改写必须是服务端候选的子集——id 只能取输入里的、年与 whenZh 原样、给了日期就必须与原日期一致；
 * 文字里提到的年份、干支月日、公历日期不得越出该点已定的时间；不得出现保证性或分级说法（BAZI_TIMING_DISALLOWED_RE：
 * 一定 / 必然 / 精确 / 较 / 最可能 等）；还要过文风、简体与零技术泄漏。
 * 任一不符就丢弃这一条改写、回退到服务端草稿（不判整段写坏）；模型新增的条目一律丢弃。
 * 返回按输入顺序的 BaziTimingPoint，以及被丢弃的改写与原因（给调试用）。
 */
export function acceptTimingPointTexts(
  drafts: readonly TimingPointBrief[],
  raw: readonly unknown[] | undefined,
  /** 额外检查（如感情隐私、按婚姻状况只写一边）：返回原因即退回草稿 */
  extraCheck?: (text: string) => string | null,
): { points: BaziTimingPoint[]; rejected: Array<{ id: string; reasonZh: string }> } {
  const rejected: Array<{ id: string; reasonZh: string }> = [];
  const byId = new Map<string, z.infer<typeof timingPointTextSchema>>();
  const list = raw ?? [];
  for (let i = 0; i < list.length; i++) {
    const r = timingPointTextSchema.safeParse(list[i]);
    const id = r.success ? r.data.id : String((list[i] as { id?: unknown } | null)?.id ?? `#${i}`);
    if (!r.success) { rejected.push({ id, reasonZh: "结构不合要求" }); continue; }
    if (!drafts.some((d) => d.id === id)) { rejected.push({ id, reasonZh: "新增了不存在的时间点" }); continue; }
    if (byId.has(id)) { rejected.push({ id, reasonZh: "重复" }); continue; }
    byId.set(id, r.data);
  }
  const points = drafts.map((d): BaziTimingPoint => {
    // 函数原文兜底再过一道口径（正常已由 composeTimingPoints 换过）
    const draft: BaziTimingPoint = { year: d.year, whenZh: d.whenZh, monthRangeZh: d.monthRangeZh, datesZh: d.datesZh.slice(), eventZh: softenTimingText(d.eventZh), reasonZh: softenTimingText(d.reasonZh), likelihood: d.likelihood };
    const m = byId.get(d.id);
    if (!m) return draft;
    let why: string | null = null;
    if (m.year !== d.year) why = "改写了年份";
    else if (m.whenZh !== d.whenZh) why = "改写了干支月日";
    else if (m.monthRangeZh !== undefined && m.monthRangeZh !== d.monthRangeZh) why = "改写了月份起止";
    else if (m.datesZh !== undefined && (m.datesZh.length !== d.datesZh.length || m.datesZh.some((x, k) => x !== d.datesZh[k]))) why = "改写了日期";
    else why = timingTextMismatch(d, m.eventZh) ?? timingTextMismatch(d, m.reasonZh);
    // 「较 / 比较」只剔含它的那一句，不整条拒收；剔完为空才退回草稿
    const ev = dropComparativeSentences(m.eventZh);
    const rs = dropComparativeSentences(m.reasonZh);
    if (!why && (!ev || !rs)) why = "用了不该有的说法「较」，剔掉后没剩内容";
    if (!why) {
      m.eventZh = ev;
      m.reasonZh = rs;
      const bad = m.eventZh.match(BAZI_TIMING_DISALLOWED_RE) ?? m.reasonZh.match(BAZI_TIMING_DISALLOWED_RE);
      if (bad) why = `用了不该有的说法「${bad[0]}」`;
    }
    if (!why && extraCheck) why = extraCheck(m.eventZh) ?? extraCheck(m.reasonZh);
    if (!why) {
      // 报告不写三会、半会（1.10.2 起口径调整）：写到的整条退回草稿
      const both = `${m.eventZh}。${m.reasonZh}`;
      const hui = [...sanhuiWordMentions(both), ...sanhuiBoostMentions(both)];
      if (hui.length) why = `写了三会、半会（${hui.slice(0, 2).join("、")}），报告不写这一类`;
    }
    if (!why) {
      try {
        assertCleanText("时间点", m.eventZh);
        assertCleanText("时间点", m.reasonZh);
      } catch (error) {
        why = error instanceof Error ? error.message : "文字不合要求";
      }
    }
    if (why) {
      rejected.push({ id: d.id, reasonZh: why });
      return draft;
    }
    return { ...draft, eventZh: stripMarks(normalizeWording(m.eventZh)), reasonZh: stripMarks(normalizeWording(m.reasonZh)) };
  });
  return { points, rejected };
}

/** 剔掉含「较」（含「比较」）的句子（按 。；！？与换行切句）；其余句子原样保留。 */
export function dropComparativeSentences(text: string): string {
  if (text.indexOf("较") < 0) return text;
  const parts: string[] = [];
  let cur = "";
  for (let i = 0; i < text.length; i++) {
    const ch = text.charAt(i);
    cur += ch;
    if ("。；！？!?\n".indexOf(ch) >= 0) { parts.push(cur); cur = ""; }
  }
  if (cur) parts.push(cur);
  return parts.filter((x) => x.indexOf("较") < 0).join("").trim();
}

/** 开篇输出校验：引用 id 只能来自输入；背景里的 soften 命中必须被引用；全无依据时必须如实写。 */
export function acceptIntroOutput(raw: unknown, payload: IntroPayload, relationIndex?: RelationIndex): string {
  const parsed = baziIntroOutputSchema.safeParse(raw);
  if (!parsed.success) throw new Error(formatZod(parsed.error));
  const out = { ...parsed.data, introZh: cleanRelationText("introZh", stripMarks(normalizeWording(parsed.data.introZh)), relationIndex) };
  const known = new Set([...payload.backgroundHits.map((h) => h.id), ...payload.topicDigest.flatMap((t) => t.points.map((p) => p.id))]);
  const bad = out.hitIds.filter((id) => !known.has(id));
  if (bad.length) throw new Error(`introZh 引用了不存在的依据 id：${bad.slice(0, 5).join("、")}`);
  const lost = payload.mustCiteHitIds.filter((id) => !out.hitIds.includes(id));
  if (lost.length) throw new Error(`以下需要提醒的整体依据没有写进开篇（必须讲清哪方面、大约何时、怎么防）：${lost.join("、")}`);
  if (!known.size && !out.introZh.includes(BAZI_NO_SIGNAL_PHRASE)) throw new Error(`本时段没有任何依据，introZh 必须如实写「${BAZI_NO_SIGNAL_PHRASE}」`);
  assertNoLeak("introZh", out.introZh);
  return out.introZh;
}

export const baziAdminOtherOutputSchema = z.object({ notes: z.array(z.object({ textZh: text(3000), hitIds })).min(1).max(60) });

/** 站长专属附录校验：每条 adminHits 都必须被引用，引用 id 只能来自 adminHits。 */
export function acceptAdminOtherOutput(raw: unknown, payload: { adminHits: { id: string }[] }): string[] {
  const parsed = baziAdminOtherOutputSchema.safeParse(raw);
  if (!parsed.success) throw new Error(formatZod(parsed.error));
  const known = new Set(payload.adminHits.map((h) => h.id));
  const cited = new Set(parsed.data.notes.flatMap((n) => n.hitIds));
  const bad = Array.from(cited).filter((id) => !known.has(id));
  if (bad.length) throw new Error(`notes 引用了不存在的 id：${bad.slice(0, 5).join("、")}`);
  const lost = Array.from(known).filter((id) => !cited.has(id));
  if (lost.length) throw new Error(`adminHits 未完整写进 notes：${lost.join("、")}`);
  for (const n of parsed.data.notes) assertNoLeak("notes", n.textZh);
  return parsed.data.notes.map((n) => n.textZh);
}

// ─── 逐月（按 勾选项 × 年份 单独调用） ───────────────────

export const baziMonthOutputSchema = z.object({
  months: z.array(z.object({ monthIndex: z.number().int().min(1).max(12), level, textZh: text(400), highlight: z.boolean().optional(), hitIds })).length(12),
});

/**
 * 一年 12 个月的校验 → BaziMonthRow[]：monthIndex 1–12 各一条、不缺不重；依据 id 只能取该项当年可用的；
 * 月建干支与起止一律用引擎事实回填（不采信模型）；文风与简体兜底。
 */
export function acceptMonthOutput(raw: unknown, payload: MonthPayload, facts: readonly BaziMonthFact[], relationIndex?: RelationIndex): BaziMonthRow[] {
  const parsed = baziMonthOutputSchema.safeParse(raw);
  if (!parsed.success) throw new Error(formatZod(parsed.error));
  if (facts.length !== 12) throw new Error(`内部：${payload.year} 年逐月事实不全`);
  const idx = parsed.data.months.map((m) => m.monthIndex);
  const missing = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].filter((i) => !idx.includes(i));
  if (missing.length) throw new Error(`months 必须 monthIndex 1–12 各一条；缺 ${missing.join("、")}（有月份重复或缺失）`);
  const allowed = new Set(payload.allowedHitIds);
  for (const m of parsed.data.months) {
    const bad = m.hitIds.filter((id) => !allowed.has(id));
    if (bad.length) throw new Error(`第 ${m.monthIndex} 月引用了不属于该年的依据 id：${bad.slice(0, 5).join("、")}`);
    m.textZh = stripMarks(normalizeWording(m.textZh));
    // 先按句剔（无出处的关系、三会半会等），再对剩下的文字兜底
    m.textZh = cleanRelationText(`第 ${m.monthIndex} 月`, m.textZh, relationIndex);
    assertCleanText(`第 ${m.monthIndex} 月`, m.textZh);
  }
  return parsed.data.months
    .slice()
    .sort((a, b) => a.monthIndex - b.monthIndex)
    .map((m) => {
      const f = facts.find((x) => x.monthIndex === m.monthIndex)!;
      return { year: payload.year, ganzhi: f.ganzhi, rangeZh: f.rangeZh, level: m.level, textZh: m.textZh, ...(m.highlight ? { highlight: true } : {}) };
    });
}

/**
 * 加购逐月时的重点窗口卡：从该项全部月份里用代码挑（不再交给模型另写，保证与逐月表一致）。
 * 最需防（caution，重点月优先）与最强（strong，重点月优先）交替各取，最多 3 张；都没有就不出窗口卡。
 */
export function pickWindowsFromMonths(months: readonly BaziMonthRow[], max = 3): NonNullable<BaziTopicSection["windows"]> {
  const rank = (lv: BaziLevel) => months
    .filter((m) => m.level === lv)
    .slice()
    .sort((a, b) => Number(!!b.highlight) - Number(!!a.highlight) || a.year - b.year || 0);
  const guard = rank("caution");
  const take = rank("strong");
  const out: NonNullable<BaziTopicSection["windows"]> = [];
  for (let i = 0; out.length < max && (i < guard.length || i < take.length); i += 1) {
    if (guard[i] && out.length < max) out.push({ labelZh: "要守的口", whenZh: `${guard[i]!.year} 年 ${guard[i]!.rangeZh}`, textZh: guard[i]!.textZh });
    if (take[i] && out.length < max) out.push({ labelZh: "可收的口", whenZh: `${take[i]!.year} 年 ${take[i]!.rangeZh}`, textZh: take[i]!.textZh });
  }
  return out;
}

// ─── 干支关系须有出处（2026-12-05：模型只能依据盘面事实写，不得自造关系） ─────────────

const STEM_CLASS = "甲乙丙丁戊己庚辛壬癸";
const BRANCH_CLASS = "子丑寅卯辰巳午未申酉戌亥";
const KIND_SRC = "(?:相)?(暗合|三合|半合|六合|五合|三会|半会|三刑|自刑|合|冲|克|刑|穿|害|破|拱|会)";
/** 「巳申合」「卯酉相冲」「申子辰三合」「子巳暗合」 */
const MENTION_RUN_RE = new RegExp(`([${STEM_CLASS}]{2,3}|[${BRANCH_CLASS}]{2,3})${KIND_SRC}`, "g");
/** 「卯冲酉」「丁合壬」 */
const MENTION_XY_RE = new RegExp(`([${STEM_CLASS}])(冲|克|合|刑|穿|害|破)([${STEM_CLASS}])|([${BRANCH_CLASS}])(冲|克|合|刑|穿|害|破)([${BRANCH_CLASS}])`, "g");
/** 「壬午自合」 */
const MENTION_SELF_RE = new RegExp(`([${STEM_CLASS}][${BRANCH_CLASS}])自合`, "g");

/**
 * 关系字归类。「害」只当子未、申亥两组「穿」的同义说法（这两组「穿」「害」「穿（害）」都认，站长 2026-12-04 定案）；
 * 别的字写「害」（如「丑午害」）不归入穿，按出处查不到处理。
 */
function normFamily(kind: string, chars: readonly string[]): RelationFamily | "害" {
  if (kind === "三刑" || kind === "自刑") return "刑";
  if (kind === "害") return chars.length === 2 && harmAlsoHai(chars[0]!, chars[1]!) ? "穿" : "害";
  return kind as RelationFamily;
}

export type RelationMention = { textZh: string; family: RelationFamily | "自合" | "害"; chars: string[] };

/** 正文里提到的干支关系（只认同为天干或同为地支的两到三个字 + 关系字） */
export function relationMentions(text: string): RelationMention[] {
  const out: RelationMention[] = [];
  const run = new RegExp(MENTION_RUN_RE.source, "g");
  for (let m = run.exec(text); m; m = run.exec(text)) out.push({ textZh: m[0], family: normFamily(m[2]!, Array.from(m[1]!)), chars: Array.from(m[1]!) });
  const xy = new RegExp(MENTION_XY_RE.source, "g");
  for (let m = xy.exec(text); m; m = xy.exec(text)) {
    const a = m[1] ?? m[4]!;
    const k = m[2] ?? m[5]!;
    const b = m[3] ?? m[6]!;
    out.push({ textZh: m[0], family: normFamily(k, [a, b]), chars: [a, b] });
  }
  const self = new RegExp(MENTION_SELF_RE.source, "g");
  for (let m = self.exec(text); m; m = self.exec(text)) out.push({ textZh: m[0], family: "自合", chars: [m[1]!] });
  return out;
}

/** 某个说法能否在关系索引里找到：同一关系类、且所提的字都在那条关系的成员里（两字可指三合 / 三会之半） */
export function relationMentionKnown(m: RelationMention, index: RelationIndex): boolean {
  if (m.family === "自合") return index.selfCombines.indexOf(m.chars[0]!) >= 0;
  if (m.chars.length < 2) return true;
  return index.entries.some((e) => {
    if (e.families.indexOf(m.family as RelationFamily) < 0) return false;
    const pool = e.chars.slice();
    for (const c of m.chars) {
      const i = pool.indexOf(c);
      if (i < 0) return false;
      pool.splice(i, 1);
    }
    return true;
  });
}

/** 正文里找不到出处的干支关系说法（去重） */
export function unknownRelationMentions(text: string, index: RelationIndex): string[] {
  const bad = relationMentions(text).filter((m) => !relationMentionKnown(m, index)).map((m) => m.textZh);
  return Array.from(new Set(bad));
}

/**
 * 剔除提到「找不到出处的干支关系」的句子（按 。；！？与换行切句）。返回剔除后的文字与被剔除的句子。
 * 最小可行版：只认「两三个同类字 + 关系字」与「X 关系字 Y」两种写法；「卯冲妻宫」这类只提一个字的不判。
 */
export function stripUnknownRelationSentences(text: string, index: RelationIndex): { textZh: string; removed: string[] } {
  if (!unknownRelationMentions(text, index).length) return { textZh: text, removed: [] };
  const parts = text.split(/(?<=[。；！？\n])/);
  const removed: string[] = [];
  const kept = parts.filter((p) => {
    if (unknownRelationMentions(p, index).length) {
      removed.push(p.trim());
      return false;
    }
    return true;
  });
  return { textZh: kept.join("").trim(), removed };
}

/**
 * 成文字段过关系校验：剔除无出处的句子；剔完为空则判写坏（带原因重写）。
 * index 缺省时原样返回（旧调用方不受影响）。
 */
export function cleanRelationText(label: string, text: string, index: RelationIndex | undefined): string {
  if (!index) return text;
  const r = stripUnknownRelationSentences(text, index);
  if (!r.textZh) throw new Error(`${label} 提到了盘面上没有的干支关系（${unknownRelationMentions(text, index).slice(0, 4).join("、")}），只能写原局结构与岁运里列出的关系`);
  // 跳柱的天干生克、把不成立的途径写成能得（站长 2026-12-05）、写了三会半会（1.10.2 起口径调整）：同样按句剔掉，剔空判写坏、带原因重写
  const w = stripWorkingSentences(r.textZh, index);
  if (w.removed.length) console.log(`[baziDiagnosis] ${label} 剔除 ${w.removed.length} 句（${workingMentions(r.textZh, index).slice(0, 4).join("、")}）`);
  if (!w.textZh) throw new Error(`${label} 写了不成立的做功（${workingMentions(r.textZh, index).slice(0, 4).join("、")}）：天干只在相连的两柱之间论生克，隔柱的只论象；得财得官的途径照 gainTools 写；报告不写三会、半会`);
  return w.textZh;
}

/** 依据栏（basisZh / comboZh）里出现无出处的关系：判写坏 */
export function assertKnownRelations(label: string, text: string, index: RelationIndex | undefined) {
  if (!index) return;
  const bad = unknownRelationMentions(text, index);
  if (bad.length) throw new Error(`${label} 写了盘面上没有的干支关系（${bad.slice(0, 4).join("、")}），只能写原局结构与岁运里列出的关系`);
  const hop = workingMentions(text, index);
  if (hop.length) throw new Error(`${label} 写了不成立的做功（${hop.slice(0, 4).join("、")}）：天干只在相连的两柱之间论生克，隔柱的只论象；得财得官的途径照 gainTools 写；报告不写三会、半会`);
}
