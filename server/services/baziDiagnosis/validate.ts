/**
 * 模型输出校验（不过即「写坏」：带原因重写一次，仍不过切下一跳）。
 * 代码兜底三件事：年份集合必须与时段一致；soften 命中必须被 warnings 引用；无命中依据的年份 / 方面必须如实写「未见明显信号」。
 */
import { z } from "zod";
import type { BaziTopic, BaziTopicSection } from "../../../shared/baziDiagnosis";
import { baziMonthlyYears, type BaziLevel, type BaziSpan } from "../../../shared/baziDiagnosis";
import { BAZI_LEVEL_SCORE_RANGE, BAZI_NO_SIGNAL_PHRASE } from "./constants";
import type { BaziMonthFact } from "./months";
import type { IntroPayload, TopicPayload } from "./prompts";

const text = (max: number) => z.string().trim().min(1).max(max);
const hitIds = z.array(z.string().trim().min(1).max(200)).max(200).default([]);

const level = z.enum(["strong", "steady", "weak", "caution"]);
export const baziTopicOutputSchema = z.object({
  verdictZh: text(160),
  overviewZh: text(3000),
  yearScores: z.array(z.object({ year: z.number().int(), score: z.number().int().min(0).max(100), level, tagZh: z.string().trim().max(6).optional() })).min(1).max(12),
  months: z.array(z.object({ year: z.number().int(), monthIndex: z.number().int().min(1).max(12), level, textZh: text(400), highlight: z.boolean().optional(), hitIds })).max(36).default([]),
  windows: z.array(z.object({ labelZh: text(16), whenZh: text(40), textZh: text(600), hitIds })).max(6).default([]),
  years: z.array(z.object({ year: z.number().int(), textZh: text(1200), hitIds })).min(1).max(12),
  warnings: z.array(z.object({ areaZh: text(60), periodZh: text(60), textZh: text(1200), preventionZh: text(800), hitIds })).max(40).default([]),
  adminNotes: z.array(z.object({ textZh: text(3000), hitIds })).max(60).optional(),
});
export const baziIntroOutputSchema = z.object({ introZh: text(4000), hitIds });

/** 前台零技术泄漏：成文里不得出现模型名、供应商名或内部字段名。 */
export const LEAK_RE = /gemini|glm|deepseek|openrouter|evolink|vertex|openai|anthropic|gpt|claude|qwen|kimi|大模型|人工智能|hitIds?|ruleId|sensitivity|conclusionZh|evidenceZh/i;
function assertNoLeak(label: string, value: string) {
  if (LEAK_RE.test(value)) throw new Error(`${label} 出现了技术名词或内部字段名，请改为报告口吻`);
}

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
  ctx: { span: BaziSpan; monthFacts: ReadonlyMap<number, readonly BaziMonthFact[]> },
): BaziTopicSection {
  const parsed = baziTopicOutputSchema.safeParse(raw);
  if (!parsed.success) throw new Error(formatZod(parsed.error));
  const out = parsed.data;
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

  // 逐月：年份集合 = baziMonthlyYears；每年 monthIndex 1–12 各一条；干支与起止用引擎值回填
  const monthlyYears = baziMonthlyYears(ctx.span, spanYears);
  const byYear = new Map<number, number[]>();
  for (const m of out.months) {
    if (!monthlyYears.includes(m.year)) throw new Error(`months 只能写 ${monthlyYears.join("、")} 年，不能写 ${m.year} 年`);
    byYear.set(m.year, [...(byYear.get(m.year) ?? []), m.monthIndex]);
    const bad = m.hitIds.filter((id) => !natalIds.has(id) && !(yearIds.get(m.year)?.has(id)));
    if (bad.length) throw new Error(`months ${m.year} 年第 ${m.monthIndex} 月引用了不属于该年的依据 id：${bad.slice(0, 5).join("、")}`);
    assertNoLeak(`months ${m.year}-${m.monthIndex}`, m.textZh);
  }
  for (const y of monthlyYears) {
    const list = byYear.get(y) ?? [];
    const uniq = new Set(list);
    if (list.length !== 12 || uniq.size !== 12) throw new Error(`months ${y} 年必须恰好 12 条、monthIndex 1–12 各一条（现有 ${list.length} 条、不同月份 ${uniq.size} 个）`);
    if ((ctx.monthFacts.get(y) ?? []).length !== 12) throw new Error(`内部：${y} 年逐月事实不全`);
  }

  for (const [i, w] of Array.from(out.windows.entries())) {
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

  const ganzhiOf = new Map(payload.yearHits.map((y) => [y.year, y.ganzhi]));
  const factOf = (year: number, idx: number) => ctx.monthFacts.get(year)!.find((f) => f.monthIndex === idx)!;
  return {
    topic,
    verdictZh: out.verdictZh,
    overviewZh: out.overviewZh,
    years: [...out.years].sort((a, b) => a.year - b.year).map((y) => ({ year: y.year, ganzhi: ganzhiOf.get(y.year) ?? "", textZh: y.textZh })),
    yearScores: [...out.yearScores].sort((a, b) => a.year - b.year).map((y) => ({ year: y.year, ganzhi: ganzhiOf.get(y.year) ?? "", score: y.score, level: y.level, ...(y.tagZh ? { tagZh: y.tagZh } : {}) })),
    ...(out.months.length ? {
      months: [...out.months].sort((a, b) => a.year - b.year || a.monthIndex - b.monthIndex).map((m) => {
        const f = factOf(m.year, m.monthIndex);
        return { year: m.year, ganzhi: f.ganzhi, rangeZh: f.rangeZh, level: m.level, textZh: m.textZh, ...(m.highlight ? { highlight: true } : {}) };
      }),
    } : {}),
    ...(out.windows.length ? { windows: out.windows.map((w) => ({ labelZh: w.labelZh, whenZh: w.whenZh, textZh: w.textZh })) } : {}),
    warnings: out.warnings.map((w) => ({ topic, areaZh: w.areaZh, periodZh: w.periodZh, textZh: w.textZh, preventionZh: w.preventionZh })),
    ...(adminOnlyZh && adminOnlyZh.length ? { adminOnlyZh } : {}),
  };
}

/** 开篇输出校验：引用 id 只能来自输入；背景里的 soften 命中必须被引用；全无依据时必须如实写。 */
export function acceptIntroOutput(raw: unknown, payload: IntroPayload): string {
  const parsed = baziIntroOutputSchema.safeParse(raw);
  if (!parsed.success) throw new Error(formatZod(parsed.error));
  const out = parsed.data;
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
