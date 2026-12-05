/**
 * 合婚成文校验（比照 baziDiagnosis/validate.ts，两级）：
 * - 剔句：句子里出现输入之外的年份、输入之外的干支关系、未在输入出现的三会 / 半会 → 只删这一句；某个字段删空 → 判写坏；
 * - 判写坏：结构不对、禁用词、等级词用错、已婚写离、技术泄漏、繁体、文风套话 → 抛错，带原因重写一次，仍不过切下一跳，全败退款。
 */
import { z } from "zod";
import { BRANCHES, STEMS } from "../../../shared/bazi";
import {
  BAZI_MATCH_GRADE_LABEL_ZH,
  BAZI_MATCH_TEXT_ZH,
  type BaziDeepMatchFacts,
  type BaziMatchAuraRule,
  type BaziMatchRelationship,
} from "../../../shared/baziMatch";
import { BAZI_STYLE_BANNED, BAZI_TRADITIONAL_ALWAYS, BAZI_TRADITIONAL_THRESHOLD } from "../baziDiagnosis/constants";
import { LEAK_RE, traditionalChars } from "../baziDiagnosis/validate";
import { BAZI_MATCH_AURA_TITLE_ZH, BAZI_MATCH_SECTION_TITLE_ZH, sideNameZh, type BaziMatchWritePayload } from "./prompts";

// ─── 输出结构 ────────────────────────────────────────

const text = (max: number) => z.string().trim().min(1).max(max);
const optionalText = (max: number) => z.string().trim().max(max).default("");
export const baziMatchOutputSchema = z.object({
  aura: z.array(z.object({ rule: z.enum(["useGod", "complement", "hardMatch"]), textZh: text(1200) })).min(1).max(3),
  tenGods: z.object({
    personalityZh: optionalText(1500),
    spendingZh: optionalText(1500),
    expressionZh: optionalText(1500),
    complementZh: optionalText(1500),
    frictionZh: optionalText(1500),
  }),
  timingZh: text(1500),
  adjust: z.array(text(400)).min(2).max(6),
});
export type BaziMatchOutput = z.infer<typeof baziMatchOutputSchema>;

// ─── 结果（给前台） ──────────────────────────────────

export type BaziMatchReport = {
  relationship: BaziMatchRelationship;
  startYear: number;
  charts: { titleZh: string; a: BaziDeepMatchFacts["charts"]["a"]["pillars"]; b: BaziDeepMatchFacts["charts"]["b"]["pillars"]; namesZh: { a: string; b: string } };
  aura: { titleZh: string; items: { rule: BaziMatchAuraRule; titleZh: string; gradeZh: string; holds: boolean; textZh: string }[] };
  tenGods: { titleZh: string; personalityZh: string; spendingZh: string; expressionZh: string; complementZh: string; frictionZh: string };
  timing: { titleZh: string; mode: BaziMatchRelationship; years: number[]; textZh: string };
  adjust: { titleZh: string; itemsZh: string[] };
  folk: { titleZh: string; noteZh: string; items: BaziDeepMatchFacts["folk"]["items"] };
};

// ─── 禁用词 ──────────────────────────────────────────

/** 等级词：只允许「上等婚」「需要努力经营」 */
export const BAZI_MATCH_BAD_GRADE_RE = /中等婚|中上等|中下等|下等|过不长|长不了|不长久|凶婚|上上婚|好婚|一般婚/;
/** 不论婚姻状况一律禁用 */
export const BAZI_MATCH_BANNED: { labelZh: string; re: RegExp }[] = [
  { labelZh: "「较」", re: /较/ },
  { labelZh: "「必」", re: /必/ },
  { labelZh: "「一定」", re: /一定/ },
  { labelZh: "「背书」", re: /背书/ },
  { labelZh: "外遇、第三者、出轨、暧昧、婚外情、外面有人这类字眼", re: /外遇|第三者|小三|出轨|暧昧|婚外情|外面有人|偷情|劈腿/ },
  { labelZh: "「桃花」（未婚写「异性缘好」，已婚写「人缘佳」）", re: /桃花/ },
  { labelZh: "课次、老师、课程这类字样", re: /课次|第\s*\d+\s*课|老师|课程|课上|讲义/ },
  { labelZh: "三会、半会写成增力、成势", re: /(?:三会|半会)[^。；！？\n]{0,20}(?:增力|成势|更旺|旺起来|力量大|势大|加力)/ },
  { labelZh: "身强身弱、喜神忌神、调候、某某格这类说法", re: /身强|身弱|身旺|身衰|喜神|忌神|喜用|调候|扶抑|(?:正官|七杀|偏官|正财|偏财|食神|伤官|正印|偏印|建禄|从财|从杀|从儿|从旺|从强|从弱|专旺)格|五行[缺欠少]/ },
];
/** 已婚：不写离、分手一类结论（「距离」「离不开」这类日常词不算） */
export const BAZI_MATCH_MARRIED_SPLIT_RE = /离(?!不开|得开)|分手|散伙|分开过|一拍两散|走不下去|各走各|分居/;
const BAZI_MATCH_MARRIED_SPLIT_SAFE = /距离/g;
/** 已婚不写「异性缘」 */
const MARRIED_ROMANCE_RE = /异性缘/;

/** 文风禁用表：沿用八字诊断那张，去掉「通行说法」一条（含「用神」，与本功能的「用神合婚」冲突），本功能另有上面一条 */
const STYLE_RULES = BAZI_STYLE_BANNED.filter((r) => !/通行/.test(r.labelZh));

function assertCleanMatchText(label: string, value: string, relationship: BaziMatchRelationship) {
  if (LEAK_RE.test(value)) throw new Error(`${label} 出现了技术名词或内部字段名，请改为报告口吻`);
  const trad = traditionalChars(value);
  if (trad.count >= BAZI_TRADITIONAL_THRESHOLD || trad.chars.some((ch) => BAZI_TRADITIONAL_ALWAYS.indexOf(ch) >= 0)) throw new Error(`${label} 出现繁体字（${trad.chars.slice(0, 8).join("、")}），全文须用简体中文`);
  const paragraphs = value.split(/\n+/).map((p) => p.trim()).filter(Boolean);
  const style = STYLE_RULES.filter((r) => paragraphs.some((p) => r.test(p))).map((r) => r.labelZh);
  if (style.length) throw new Error(`${label} 文风不合要求（${style.join("；")}），请改成口语、平实的说法`);
  if (BAZI_MATCH_BAD_GRADE_RE.test(value)) throw new Error(`${label} 用了不允许的等级说法，等级只能写「上等婚」或「需要努力经营」`);
  const banned = BAZI_MATCH_BANNED.filter((b) => b.re.test(value)).map((b) => b.labelZh);
  if (banned.length) throw new Error(`${label} 出现了禁用的说法：${banned.join("；")}`);
  if (relationship === "married") {
    if (BAZI_MATCH_MARRIED_SPLIT_RE.test(value.replace(BAZI_MATCH_MARRIED_SPLIT_SAFE, ""))) throw new Error(`${label} 是已婚的报告，只写怎么调、注意哪几年，不得出现「离」「分手」一类的说法`);
    if (MARRIED_ROMANCE_RE.test(value)) throw new Error(`${label} 是已婚的报告，这方面只写「人缘佳」`);
  }
}

// ─── 剔句：年份、干支关系、三会半会须有出处 ─────────

const GANZHI = `[${STEMS.join("")}${BRANCHES.join("")}]`;
/** 干支关系：两三个干支字（中间可夹「与 / 和 / 跟 / 、」）后接关系词 */
const RELATION_RE = new RegExp(`(${GANZHI})(?:[与和跟、]?)(${GANZHI})(?:[与和跟、]?(${GANZHI}))?\\s*(?:相|六|三|半|暗|五)?(合|冲|穿|刑|害|破|会)`, "g");
const YEAR_RE = /(?<!\d)(1[89]\d{2}|2[01]\d{2})(?!\d)/g;

export type BaziMatchSourceIndex = {
  years: Set<number>;
  /** 两张盘出现过的干支字 */
  chars: Set<string>;
  /** 输入全部文字（结构关系、提示语、民间四法）拼起来，用来核对关系词与三会 / 半会 */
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
  if (/三会|半会/.test(sentence) && !/三会|半会/.test(idx.corpus)) return "输入里没有三会、半会";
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

export function acceptBaziMatchOutput(raw: unknown, facts: BaziDeepMatchFacts, payload: BaziMatchWritePayload): BaziMatchAccepted {
  const parsed = baziMatchOutputSchema.safeParse(raw);
  if (!parsed.success) throw new Error(`结构不合要求：${parsed.error.issues.slice(0, 8).map((i) => `${i.path.join(".") || "(根)"} ${i.message}`).join("；")}`);
  const out = parsed.data;
  const rel = facts.relationship;

  // 气场三条与输入一一对应、顺序相同
  const want = facts.aura.map((a) => a.rule);
  const got = out.aura.map((a) => a.rule);
  if (want.length !== got.length || want.some((r, i) => got[i] !== r)) throw new Error(`aura 必须与输入一一对应、顺序相同：${want.join("、")}`);

  const idx = buildBaziMatchSourceIndex(facts, payload);
  const droppedSentences: string[] = [];
  const clean = (label: string, value: string, required: boolean): string => {
    if (!value.trim()) {
      if (required) throw new Error(`${label} 不能为空`);
      return "";
    }
    assertCleanMatchText(label, value, rel);
    const r = dropUnsourcedSentences(value, idx);
    droppedSentences.push(...r.dropped.map((d) => `${label}：${d}`));
    if (!r.text.trim()) throw new Error(`${label} 的内容没有依据（${r.dropped.slice(0, 3).join("；")}），只能依据输入写`);
    return r.text;
  };

  const aura = out.aura.map((a, i) => {
    const fact = facts.aura[i]!;
    const label = `aura 第 ${i + 1} 条（${BAZI_MATCH_AURA_TITLE_ZH[a.rule]}）`;
    const textZh = clean(label, a.textZh, true);
    const grade = BAZI_MATCH_GRADE_LABEL_ZH[fact.grade];
    const other = BAZI_MATCH_GRADE_LABEL_ZH[fact.grade === "top" ? "effort" : "top"];
    if (textZh.includes(other)) throw new Error(`${label} 的等级是「${grade}」，不得写成「${other}」`);
    if (!textZh.includes(grade)) throw new Error(`${label} 必须照输入写出等级「${grade}」`);
    return { rule: a.rule, textZh };
  });
  const tg = out.tenGods;
  const tenGods = {
    personalityZh: clean("tenGods.personalityZh", tg.personalityZh, false),
    spendingZh: clean("tenGods.spendingZh", tg.spendingZh, false),
    expressionZh: clean("tenGods.expressionZh", tg.expressionZh, false),
    complementZh: clean("tenGods.complementZh", tg.complementZh, false),
    frictionZh: clean("tenGods.frictionZh", tg.frictionZh, false),
  };
  if (!Object.values(tenGods).some((v) => v.trim())) throw new Error("tenGods 五栏全空，至少要依据输入写出性格或两人对照");
  const timingZh = clean("timingZh", out.timingZh, true);
  const adjust = out.adjust.map((a, i) => clean(`adjust 第 ${i + 1} 条`, a, true));

  return { output: { aura, tenGods, timingZh, adjust }, droppedSentences };
}

/** 组装最终报告：两张盘与民间说法由代码排，等级词取自 facts（不取模型） */
export function assembleBaziMatchReport(facts: BaziDeepMatchFacts, output: BaziMatchOutput): BaziMatchReport {
  const t = facts.timing;
  const timingYears = t.mode === "dating"
    ? Array.from(new Set([...t.aYears, ...t.bYears])).sort((x, y) => x - y)
    : t.watchYears.map((w) => w.year).sort((x, y) => x - y);
  return {
    relationship: facts.relationship,
    startYear: facts.startYear,
    charts: { titleZh: BAZI_MATCH_SECTION_TITLE_ZH.charts, a: facts.charts.a.pillars, b: facts.charts.b.pillars, namesZh: { a: sideNameZh(facts, "a"), b: sideNameZh(facts, "b") } },
    aura: {
      titleZh: BAZI_MATCH_SECTION_TITLE_ZH.aura,
      items: facts.aura.map((a, i) => ({ rule: a.rule, titleZh: BAZI_MATCH_AURA_TITLE_ZH[a.rule], gradeZh: BAZI_MATCH_GRADE_LABEL_ZH[a.grade], holds: a.holds, textZh: output.aura[i]!.textZh })),
    },
    tenGods: { titleZh: BAZI_MATCH_SECTION_TITLE_ZH.tenGods, ...output.tenGods },
    timing: { titleZh: t.mode === "dating" ? BAZI_MATCH_SECTION_TITLE_ZH.timingDating : BAZI_MATCH_SECTION_TITLE_ZH.timingMarried, mode: t.mode, years: timingYears, textZh: output.timingZh },
    adjust: { titleZh: BAZI_MATCH_SECTION_TITLE_ZH.adjust, itemsZh: output.adjust },
    folk: { titleZh: BAZI_MATCH_SECTION_TITLE_ZH.folk, noteZh: BAZI_MATCH_TEXT_ZH.folkAppendixNote, items: facts.folk.items },
  };
}
