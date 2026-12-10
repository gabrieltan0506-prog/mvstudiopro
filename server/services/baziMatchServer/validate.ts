/**
 * 合婚成文校验（比照 baziDiagnosis/validate.ts，两级）：
 * - 剔句：句子里出现输入之外的年份、输入之外的干支关系、地支方位合局（BAZI_MATCH_DIRECTIONAL_RE，不论输入有没有）→ 只删这一句；某个字段删空 → 判写坏；
 * - 判写坏：结构不对、禁用词、方法名称、等级词用错或不止一处、已婚写离、技术泄漏、繁体、文风套话 → 抛错，带原因重写一次，仍不过切下一跳，全败退款。
 * 单一结论版式（站长 2026-12-10）：等级词全文只在结论里出现一次，且就是总等级。
 */
import { z } from "zod";
import { BRANCHES, STEMS } from "../../../shared/bazi";
import {
  BAZI_MATCH_CHARTS_TITLE_ZH,
  BAZI_MATCH_GRADE_LABEL_ZH,
  BAZI_MATCH_REPORT_SECTION_TITLE_ZH,
  BAZI_MATCH_TIMING_MARRIED_TITLE_ZH,
  baziMatchOverallGrade,
  type BaziDeepMatchFacts,
  type BaziMatchRelationship,
  type BaziMatchReport,
} from "../../../shared/baziMatch";
import { BAZI_STYLE_BANNED, BAZI_TRADITIONAL_ALWAYS, BAZI_TRADITIONAL_THRESHOLD } from "../baziDiagnosis/constants";
import { LEAK_RE, traditionalChars } from "../baziDiagnosis/validate";
import { BAZI_MATCH_HARSH_PHRASES, BAZI_MATCH_METHOD_NAMES, sideNameZh, type BaziMatchWritePayload } from "./prompts";

// ─── 输出结构 ────────────────────────────────────────

const text = (max: number) => z.string().trim().min(1).max(max);
const point = z.object({ headZh: text(30), textZh: text(600) });
export const baziMatchOutputSchema = z.object({
  conclusionZh: text(1200),
  fits: z.array(point).min(1).max(4),
  complements: z.array(point).max(4).default([]),
  cautions: z.array(point.extend({ doZh: text(400) })).min(1).max(6),
  timingZh: text(1500),
});
export type BaziMatchOutput = z.infer<typeof baziMatchOutputSchema>;

// ─── 结果（给前台）：BaziMatchReport 定义在契约 shared/baziMatch.ts ───

export type { BaziMatchReport } from "../../../shared/baziMatch";

// ─── 禁用词 ──────────────────────────────────────────

/** 等级词：只允许「上等婚」「需要努力经营」 */
export const BAZI_MATCH_BAD_GRADE_RE = /中等婚|中上等|中下等|下等|过不长|长不了|不长久|凶婚|上上婚|好婚|一般婚/;
/** 不论婚姻状况一律禁用 */
export const BAZI_MATCH_BANNED: { labelZh: string; re: RegExp }[] = [
  { labelZh: "「较」", re: /较/ },
  { labelZh: "「必」", re: /必/ },
  { labelZh: "「一定」", re: /一定/ },
  { labelZh: "「背书」", re: /背书/ },
  { labelZh: "「不算」", re: /不算/ },
  { labelZh: "外遇、第三者、出轨、暧昧、婚外情、外面有人这类字眼", re: /外遇|第三者|小三|出轨|暧昧|婚外情|外面有人|偷情|劈腿/ },
  { labelZh: "「桃花」（未婚写「异性缘好」，已婚写「人缘佳」）", re: /桃花/ },
  { labelZh: "课次、老师、课程这类字样", re: /课次|第\s*\d+\s*课|老师|课程|课上|讲义/ },
  { labelZh: "把地支方位合局写成增力、成势（这类合局一律不写）", re: /(?:三会|半会|三會|半會)[^。；！？\n]{0,20}(?:增力|成势|更旺|旺起来|力量大|势大|加力)/ },
  { labelZh: "身强身弱、喜神忌神、调候、某某格这类说法", re: /身强|身弱|身旺|身衰|喜神|忌神|喜用|调候|扶抑|(?:正官|七杀|偏官|正财|偏财|食神|伤官|正印|偏印|建禄|从财|从杀|从儿|从旺|从强|从弱|专旺)格|五行[缺欠少]/ },
];
/** 已婚：不写离、分手一类结论（「距离」「离不开」这类日常词不算） */
export const BAZI_MATCH_MARRIED_SPLIT_RE = /离(?!不开|得开)|分手|散伙|分开过|一拍两散|走不下去|各走各|分居/;
const BAZI_MATCH_MARRIED_SPLIT_SAFE = /距离/g;
/** 已婚不写「异性缘」 */
const MARRIED_ROMANCE_RE = /异性缘/;

/** 方法名称与原「硬配」一路的说法：用户看得到的文字一律不出现 */
const METHOD_NAME_RE = new RegExp([...BAZI_MATCH_METHOD_NAMES, ...BAZI_MATCH_HARSH_PHRASES].join("|"));
export function baziMatchMethodNamesIn(value: string): string[] {
  return [...BAZI_MATCH_METHOD_NAMES, ...BAZI_MATCH_HARSH_PHRASES].filter((w) => value.includes(w));
}

/** 文风禁用表：沿用八字诊断那张（含通行说法一条） */
const STYLE_RULES = BAZI_STYLE_BANNED;

function assertCleanMatchText(label: string, value: string, relationship: BaziMatchRelationship) {
  if (LEAK_RE.test(value)) throw new Error(`${label} 出现了技术名词或内部字段名，请改为报告口吻`);
  const trad = traditionalChars(value);
  if (trad.count >= BAZI_TRADITIONAL_THRESHOLD || trad.chars.some((ch) => BAZI_TRADITIONAL_ALWAYS.indexOf(ch) >= 0)) throw new Error(`${label} 出现繁体字（${trad.chars.slice(0, 8).join("、")}），全文须用简体中文`);
  const paragraphs = value.split(/\n+/).map((p) => p.trim()).filter(Boolean);
  const style = STYLE_RULES.filter((r) => paragraphs.some((p) => r.test(p))).map((r) => r.labelZh);
  if (style.length) throw new Error(`${label} 文风不合要求（${style.join("；")}），请改成口语、平实的说法`);
  if (METHOD_NAME_RE.test(value)) throw new Error(`${label} 出现了方法名称或说法（${baziMatchMethodNamesIn(value).join("、")}），请直接用白话讲两人的事`);
  if (BAZI_MATCH_BAD_GRADE_RE.test(value)) throw new Error(`${label} 用了不允许的等级说法，等级只能写「上等婚」或「需要努力经营」`);
  const banned = BAZI_MATCH_BANNED.filter((b) => b.re.test(value)).map((b) => b.labelZh);
  if (banned.length) throw new Error(`${label} 出现了禁用的说法：${banned.join("；")}`);
  if (relationship === "married") {
    if (BAZI_MATCH_MARRIED_SPLIT_RE.test(value.replace(BAZI_MATCH_MARRIED_SPLIT_SAFE, ""))) throw new Error(`${label} 是已婚的报告，只写怎么调、注意哪几年，不得出现「离」「分手」一类的说法`);
    if (MARRIED_ROMANCE_RE.test(value)) throw new Error(`${label} 是已婚的报告，这方面只写「人缘佳」`);
  }
}

// ─── 剔句：年份、干支关系须有出处；地支方位合局一律不写 ─────────

/** 地支方位合局的字眼（简繁）：用户看到的报告里一律不出现，出现即剔句 */
export const BAZI_MATCH_DIRECTIONAL_RE = /三会|半会|三會|半會/;

const GANZHI = `[${STEMS.join("")}${BRANCHES.join("")}]`;
/** 干支关系：两三个干支字（中间可夹「与 / 和 / 跟 / 、」）后接关系词 */
const RELATION_RE = new RegExp(`(${GANZHI})(?:[与和跟、]?)(${GANZHI})(?:[与和跟、]?(${GANZHI}))?\\s*(?:相|六|三|半|暗|五)?(合|冲|穿|刑|害|破|会)`, "g");
const YEAR_RE = /(?<!\d)(1[89]\d{2}|2[01]\d{2})(?!\d)/g;

export type BaziMatchSourceIndex = {
  years: Set<number>;
  /** 两张盘出现过的干支字 */
  chars: Set<string>;
  /** 输入全部文字（结构关系、提示语、民间四法）拼起来，用来核对关系词 */
  corpus: string;
};

export function buildBaziMatchSourceIndex(facts: BaziDeepMatchFacts, payload: BaziMatchWritePayload): BaziMatchSourceIndex {
  const years = new Set<number>([facts.startYear]);
  const t = facts.timing;
  if (t.mode === "dating") {
    t.aYears.forEach((y) => years.add(y));
    t.bYears.forEach((y) => years.add(y));
    t.synced.forEach((s) => { years.add(s.aYear); years.add(s.bYear); });
  } else {
    t.watchYears.forEach((w) => years.add(w.year));
  }
  const chars = new Set<string>();
  for (const side of ["a", "b"] as const) {
    const p = facts.charts[side].pillars;
    for (const v of [p.year, p.month, p.day, p.hour]) Array.from(v).forEach((ch) => chars.add(ch));
  }
  return { years, chars, corpus: JSON.stringify(payload) + JSON.stringify(facts.folk.items) };
}

/** 单句是否有出处；无出处返回原因 */
export function unsourcedReason(sentence: string, idx: BaziMatchSourceIndex): string | null {
  for (const m of Array.from(sentence.matchAll(YEAR_RE))) {
    const y = Number(m[1]);
    if (!idx.years.has(y)) return `年份 ${y} 不在输入里`;
  }
  for (const m of Array.from(sentence.matchAll(RELATION_RE))) {
    const chars = [m[1], m[2], m[3]].filter((c): c is string => !!c);
    if (chars.some((c) => !idx.chars.has(c))) return `「${m[0]}」里的字不在两张盘上`;
    const rel = m[4]!;
    if (!idx.corpus.includes(rel)) return `「${m[0]}」这类关系输入里没有`;
  }
  if (BAZI_MATCH_DIRECTIONAL_RE.test(sentence)) return "地支方位合局一律不写";
  return null;
}

/** 按句剔除无出处的句子；返回剔后的文字与剔掉的原因 */
export function dropUnsourcedSentences(value: string, idx: BaziMatchSourceIndex): { text: string; dropped: string[] } {
  const dropped: string[] = [];
  const paragraphs = value.split(/\n+/).map((para) => {
    const parts = para.match(/[^。！？；]+[。！？；]?/g) ?? [para];
    return parts.filter((s) => {
      const reason = unsourcedReason(s, idx);
      if (reason) dropped.push(reason);
      return !reason;
    }).join("").trim();
  });
  return { text: paragraphs.filter(Boolean).join("\n"), dropped };
}

// ─── 总校验 ──────────────────────────────────────────

export type BaziMatchAccepted = { output: BaziMatchOutput; droppedSentences: string[] };

const GRADE_LABELS = Object.values(BAZI_MATCH_GRADE_LABEL_ZH);
const countOf = (value: string, word: string) => value.split(word).length - 1;

export function acceptBaziMatchOutput(raw: unknown, facts: BaziDeepMatchFacts, payload: BaziMatchWritePayload): BaziMatchAccepted {
  const parsed = baziMatchOutputSchema.safeParse(raw);
  if (!parsed.success) throw new Error(`结构不合要求：${parsed.error.issues.slice(0, 8).map((i) => `${i.path.join(".") || "(根)"} ${i.message}`).join("；")}`);
  const out = parsed.data;
  const rel = facts.relationship;

  const idx = buildBaziMatchSourceIndex(facts, payload);
  const droppedSentences: string[] = [];
  const clean = (label: string, value: string): string => {
    if (!value.trim()) throw new Error(`${label} 不能为空`);
    assertCleanMatchText(label, value, rel);
    const r = dropUnsourcedSentences(value, idx);
    droppedSentences.push(...r.dropped.map((d) => `${label}：${d}`));
    if (!r.text.trim()) throw new Error(`${label} 的内容没有依据（${r.dropped.slice(0, 3).join("；")}），只能依据输入写`);
    return r.text;
  };
  /** 结论之外的地方不得出现任何等级词 */
  const noGrade = (label: string, value: string): string => {
    const used = GRADE_LABELS.filter((g) => value.includes(g));
    if (used.length) throw new Error(`${label} 不得写等级（「${used.join("」「")}」只在结论里写一次）`);
    return value;
  };

  // 结论：全篇唯一的等级，照总等级写、只写一次
  const grade = BAZI_MATCH_GRADE_LABEL_ZH[baziMatchOverallGrade(facts.aura)];
  const other = GRADE_LABELS.filter((g) => g !== grade);
  const conclusionZh = clean("conclusionZh", out.conclusionZh);
  if (other.some((g) => conclusionZh.includes(g))) throw new Error(`conclusionZh 的结论是「${grade}」，不得写成「${other.join("」「")}」`);
  const n = countOf(conclusionZh, grade);
  if (n === 0) throw new Error(`conclusionZh 必须照输入写出结论「${grade}」`);
  if (n > 1) throw new Error(`conclusionZh 里「${grade}」只写一次，全篇只出一个结论`);

  const pointOf = (label: string) => (p: { headZh: string; textZh: string }, i: number) => ({
    headZh: noGrade(`${label} 第 ${i + 1} 条标题`, clean(`${label} 第 ${i + 1} 条标题`, p.headZh)),
    textZh: noGrade(`${label} 第 ${i + 1} 条`, clean(`${label} 第 ${i + 1} 条`, p.textZh)),
  });
  const fits = out.fits.map(pointOf("fits"));
  const complements = out.complements.map(pointOf("complements"));
  const cautions = out.cautions.map((c, i) => ({
    ...pointOf("cautions")(c, i),
    doZh: noGrade(`cautions 第 ${i + 1} 条的怎么做`, clean(`cautions 第 ${i + 1} 条的怎么做`, c.doZh)),
  }));
  const timingZh = noGrade("timingZh", clean("timingZh", out.timingZh));

  return { output: { conclusionZh, fits, complements, cautions, timingZh }, droppedSentences };
}

function timingYearsOf(t: BaziDeepMatchFacts["timing"]): number[] {
  return t.mode === "dating"
    ? Array.from(new Set([...t.aYears, ...t.bYears])).sort((x, y) => x - y)
    : Array.from(new Set(t.watchYears.map((w) => w.year))).sort((x, y) => x - y);
}

export function baziMatchTimingTitleZh(mode: BaziMatchRelationship): string {
  return mode === "married" ? BAZI_MATCH_TIMING_MARRIED_TITLE_ZH : BAZI_MATCH_REPORT_SECTION_TITLE_ZH.timing;
}

/** 组装最终报告：两张盘、总等级、年份由代码排（等级取自 facts，不取模型）；付费报告不附民间四法 */
export function assembleBaziMatchReport(facts: BaziDeepMatchFacts, output: BaziMatchOutput): BaziMatchReport {
  const t = facts.timing;
  const grade = baziMatchOverallGrade(facts.aura);
  const T = BAZI_MATCH_REPORT_SECTION_TITLE_ZH;
  return {
    layout: "single",
    relationship: facts.relationship,
    startYear: facts.startYear,
    grade,
    gradeZh: BAZI_MATCH_GRADE_LABEL_ZH[grade],
    conclusion: { titleZh: T.conclusion, textZh: output.conclusionZh },
    charts: { titleZh: BAZI_MATCH_CHARTS_TITLE_ZH, a: facts.charts.a.pillars, b: facts.charts.b.pillars, namesZh: { a: sideNameZh(facts, "a"), b: sideNameZh(facts, "b") } },
    fits: { titleZh: T.fits, points: output.fits },
    complements: { titleZh: T.complements, points: output.complements },
    cautions: { titleZh: T.cautions, points: output.cautions },
    timing: { titleZh: baziMatchTimingTitleZh(t.mode), mode: t.mode, years: timingYearsOf(t), detail: t, textZh: output.timingZh },
  };
}

// ─── 旧版存档（逐条评等级 + 民间说法）读出时转成单一结论版式 ─────────

type LegacyBaziMatchReport = {
  relationship: BaziMatchRelationship;
  startYear: number;
  charts: BaziMatchReport["charts"];
  aura?: { items?: { rule?: string; gradeZh?: string | null; textZh?: string }[] };
  tenGods?: { personalityZh?: string; spendingZh?: string; expressionZh?: string; complementZh?: string; frictionZh?: string };
  timing: Omit<BaziMatchReport["timing"], "titleZh"> & { titleZh?: string };
  adjust?: { itemsZh?: string[] };
};

/** 去掉含方法名称、等级词的句子（旧存档的文字是逐条评等级写的） */
function scrubLegacy(value: string | undefined | null): string {
  if (!value) return "";
  return value.split(/\n+/).map((para) => (para.match(/[^。！？；]+[。！？；]?/g) ?? [para])
    .filter((s) => !METHOD_NAME_RE.test(s) && !GRADE_LABELS.some((g) => s.includes(g)) && !BAZI_MATCH_BAD_GRADE_RE.test(s))
    .join("").trim()).filter(Boolean).join("\n");
}

/**
 * 读存档时用：新版原样返回；旧版转成单一结论版式——总等级照旧版三条等级取（任一条需要努力经营 → 需要努力经营），
 * 结论由代码写一句，文字里含方法名称、等级词的句子去掉，民间说法一栏不再显示。
 */
export function normalizeStoredBaziMatchReport(report: BaziMatchReport | LegacyBaziMatchReport): BaziMatchReport {
  if ((report as BaziMatchReport).layout === "single") return report as BaziMatchReport;
  const old = report as LegacyBaziMatchReport;
  const effort = BAZI_MATCH_GRADE_LABEL_ZH.effort;
  const grade = (old.aura?.items ?? []).some((i) => i.gradeZh === effort) ? "effort" : "top";
  const gradeZh = BAZI_MATCH_GRADE_LABEL_ZH[grade];
  const T = BAZI_MATCH_REPORT_SECTION_TITLE_ZH;
  const items = old.aura?.items ?? [];
  const pt = (headZh: string, textZh: string) => ({ headZh, textZh });
  const tg = old.tenGods ?? {};
  const fits = [
    ...items.filter((i) => i.rule === "useGod").map((i) => pt("两人需要的东西", scrubLegacy(i.textZh))),
    pt("性子", scrubLegacy(tg.personalityZh)),
  ].filter((p) => p.textZh);
  const complements = [
    ...items.filter((i) => i.rule === "complement").map((i) => pt("你有的正是我要的", scrubLegacy(i.textZh))),
    pt("互相补位", scrubLegacy(tg.complementZh)),
  ].filter((p) => p.textZh);
  const adjust = (old.adjust?.itemsZh ?? []).map(scrubLegacy).filter(Boolean);
  const cautions = [
    ...items.filter((i) => i.rule === "hardMatch").map((i) => ({ ...pt("需要两人一起经营的地方", scrubLegacy(i.textZh)), doZh: "" })),
    { ...pt("花钱", scrubLegacy(tg.spendingZh)), doZh: "" },
    { ...pt("说话方式", scrubLegacy(tg.expressionZh)), doZh: "" },
    { ...pt("容易起摩擦的地方", scrubLegacy(tg.frictionZh)), doZh: adjust.join("\n") },
  ].filter((p) => p.textZh || p.doZh);
  return {
    layout: "single",
    relationship: old.relationship,
    startYear: old.startYear,
    grade,
    gradeZh,
    conclusion: { titleZh: T.conclusion, textZh: `这一段的结论是${gradeZh}。合适的地方、要注意的地方和怎么做，分列在下面几节。` },
    charts: { ...old.charts, titleZh: BAZI_MATCH_CHARTS_TITLE_ZH },
    fits: { titleZh: T.fits, points: fits },
    complements: { titleZh: T.complements, points: complements },
    cautions: { titleZh: T.cautions, points: cautions },
    timing: { ...old.timing, titleZh: baziMatchTimingTitleZh(old.timing.mode), textZh: scrubLegacy(old.timing.textZh) },
  };
}
