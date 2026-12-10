/**
 * 「往后大势」一页（站长 2026-12-06）：按大运前后五年讲感情、前途、钱、子女的大势，只到大运层级。
 * 范围从下单起算年所在的大运算起：
 *   - 五年（half）：当前大运里从起算年起当令的那一半（天干管前五年、地支管后五年）；这一半剩不到一年就取下一个半步；
 *   - N 步（step1–3）：当前这步大运起连续 N 步，每步分前后五年两段。
 * 断语只取大运层的命中（与原局命中作底）；模型不写任何具体年份、干支年月，服务期外的逐年逐月一律「续期后详析」（页尾固定说明）。
 */
import { foodWealthArrivals, foodWealthLinesZh, yearBalanceTilts, yearStemClashReadings, yearStemCombineReadings, yearYouXuShiftLines, type BaziChart, type YearContext } from "../../../shared/bazi";
import {
  BAZI_OUTLOOK_SPAN_LABEL_ZH,
  BAZI_OUTLOOK_TITLE_ZH,
  baziOutlookSteps,
  type BaziMaritalView,
  type BaziOutlookBlock,
  type BaziOutlookHalf,
  type BaziOutlookSpan,
  type BaziSingleStage,
  type BaziTopic,
} from "../../../shared/baziDiagnosis";
import type { BaziRuleHit } from "../../../shared/baziRules/types";
import { z } from "zod";
import { BAZI_NO_SIGNAL_PHRASE, BAZI_STYLE_GUIDE_ZH } from "./constants";
import { sectionTopicOf, toHitViews, type BaziHitView } from "./hits";
import { activeLuckOf } from "./input";
import { futureChildrenFor, maritalPayloadZh, maritalSideViolation, privacyViolation } from "./marital";
import { prepareText, stripMarks } from "./marks";
import type { RelationIndex } from "./structure";
import { assertCleanText, cleanRelationText } from "./validate";

/** 往后大势固定讲的四项（与勾选项无关） */
export const BAZI_OUTLOOK_TOPICS: readonly BaziTopic[] = ["relationship", "career", "wealth", "children"];

export type OutlookHalfRange = {
  key: string;
  luckStep: number;
  luckGanzhi: string;
  half: "stem" | "branch";
  /** 当令的那个字 */
  char: string;
  fromYear: number;
  toYear: number;
};

type LuckStepLite = { step: number; ganzhi: string; stem: string; branch: string; startYear: number; endYear: number };

/**
 * 往后大势的分段（纯函数，按公历年近似；交运时刻不细到月）。
 * 起算年在首步大运之前时，从首步大运算起。大运表不够长时截到表尾。
 */
export function outlookRanges(chart: Pick<BaziChart, "luck">, startYear: number, span: BaziOutlookSpan): OutlookHalfRange[] {
  const steps = (chart.luck?.steps ?? []) as unknown as LuckStepLite[];
  if (!steps.length) return [];
  let idx = steps.findIndex((s) => s.startYear <= startYear && startYear <= s.endYear);
  if (idx < 0) idx = startYear < steps[0]!.startYear ? 0 : -1;
  if (idx < 0) return [];
  const halvesOf = (s: LuckStepLite): OutlookHalfRange[] => [
    { key: `${s.ganzhi}-stem`, luckStep: s.step, luckGanzhi: s.ganzhi, half: "stem", char: s.stem, fromYear: s.startYear, toYear: s.startYear + 4 },
    { key: `${s.ganzhi}-branch`, luckStep: s.step, luckGanzhi: s.ganzhi, half: "branch", char: s.branch, fromYear: s.startYear + 5, toYear: s.endYear },
  ];
  if (span === "half") {
    const all = steps.slice(idx).flatMap(halvesOf);
    // 起算年所在的那一半；剩不到一年（起算年已是这一半的最后一年）就取下一个半步
    const k = all.findIndex((h) => startYear <= h.toYear && h.toYear - Math.max(startYear, h.fromYear) >= 1);
    return k >= 0 ? [all[k]!] : [];
  }
  return steps.slice(idx, idx + baziOutlookSteps(span)).flatMap(halvesOf);
}

/** 「2026–2030 年 · 约 20 到 24 岁」 */
export function outlookYearsZh(r: Pick<OutlookHalfRange, "fromYear" | "toYear">, birthYear: number | null): string {
  const years = `${r.fromYear}–${r.toYear} 年`;
  return birthYear ? `${years} · 约 ${r.fromYear - birthYear} 到 ${r.toYear - birthYear} 岁` : years;
}

export function outlookHalfLabelZh(r: Pick<OutlookHalfRange, "half" | "char">): string {
  return `${r.half === "stem" ? "前五年" : "后五年"} · 看「${r.char}」`;
}

/** 某段可用的大运层命中：同一步运、覆盖的一半对得上、年份落在这一段 */
function luckViewsFor(views: readonly BaziHitView[], r: OutlookHalfRange): BaziHitView[] {
  return views.filter((v) =>
    v.luckGanzhi === r.luckGanzhi
    && (!v.luckHalf || v.luckHalf === "both" || v.luckHalf === r.half)
    && (v.years ?? []).some((y) => y >= r.fromYear && y <= r.toYear));
}

export type OutlookPayload = ReturnType<typeof buildOutlookPayload>;

/**
 * 一段大运的判定行（引擎判好，只到大运层，不带年份）：大运天干与原局天干相合的读法、大运的食伤来生财、
 * 原局两边相当的关系这一段偏向哪一边。取这一段里第一年的岁运上下文，只留大运那一层。引擎抛错时不给。
 */
export function luckFactsOf(chart: BaziChart | undefined, years: readonly YearContext[], r: Pick<OutlookHalfRange, "fromYear" | "toYear" | "luckGanzhi">): { luckFactsZh?: string[] } {
  if (!chart) return {};
  const y = years.find((x) => x.year >= r.fromYear && x.year <= r.toYear && activeLuckOf(x)?.ganzhi === r.luckGanzhi);
  if (!y) return {};
  try {
    const lines = [
      ...yearStemCombineReadings(chart, y).filter((x) => x.comer.position === "luck").map((x) => x.lineZh),
      ...foodWealthLinesZh(foodWealthArrivals(chart, y).filter((x) => x.layer === "luck")),
      ...yearBalanceTilts(chart, y, undefined, { luckOnly: true }).map((t) => t.lineZh),
      ...yearStemClashReadings(chart, y).filter((x) => x.comer.position === "luck").map((x) => x.lineZh),
      ...yearYouXuShiftLines(chart, y, { luckOnly: true }),
    ];
    return lines.length ? { luckFactsZh: lines.filter((x, i) => lines.indexOf(x) === i) } : {};
  } catch {
    return {};
  }
}

/**
 * 成文输入：每段只给大运层命中（按四项分组）；原局命中作底（每段都有效）。
 * hits 须已过受众过滤；adminOnly 一律不进。
 */
export function buildOutlookPayload(args: {
  gender: "male" | "female";
  ranges: readonly OutlookHalfRange[];
  years: readonly YearContext[];
  hits: readonly BaziRuleHit[];
  marital: BaziMaritalView;
  singleStage?: BaziSingleStage;
  birthYear: number | null;
  span: BaziOutlookSpan;
  /** 排盘（给了才在各段附 luckFactsZh：这一段大运的字对原局的判定，只到大运层） */
  chart?: BaziChart;
}) {
  const luckOf = new Map(args.years.map((y) => [y.year, activeLuckOf(y)?.ganzhi ?? null]));
  const topicOf = (h: BaziHitView) => sectionTopicOf(h.topic, BAZI_OUTLOOK_TOPICS);
  const views = toHitViews(args.hits, (y) => luckOf.get(y) ?? null).filter((v) => v.sensitivity !== "adminOnly" && topicOf(v));
  const brief = (v: BaziHitView) => ({ id: v.id, topic: topicOf(v)!, sensitivity: v.sensitivity === "soften" ? "soften" : "none", conclusionZh: v.conclusionZh, evidenceZh: v.evidenceZh.slice(0, 4) });
  const natalHits = views.filter((v) => v.years === null).map(brief);
  return {
    task: `撰写「${BAZI_OUTLOOK_TITLE_ZH}」一页，只输出 JSON`,
    gender: args.gender === "male" ? "男命" : "女命",
    ...maritalPayloadZh(args.marital, args.singleStage),
    futureChildren: futureChildrenFor(args.marital),
    spanLabelZh: BAZI_OUTLOOK_SPAN_LABEL_ZH[args.span],
    natalHits,
    halves: args.ranges.map((r) => ({
      key: r.key,
      luckGanzhi: r.luckGanzhi,
      labelZh: outlookHalfLabelZh(r),
      luckHits: luckViewsFor(views, r).map(brief),
      ...luckFactsOf(args.chart, args.years, r),
    })),
  };
}

export function buildOutlookInstructions(marital: BaziMaritalView): string {
  const rel = marital === "married"
    ? "命主已婚：感情只写要点（夫妻宫稳不稳、要留心什么），桃花写「人缘佳」，不写「单身的」「未婚的」。"
    : marital === "single"
      ? "命主单身：感情只按单身写（认识人、成家的窗口落在哪一段），不分两边写，不写「已有伴侣的」「已婚的」；桃花写「异性缘好」。"
      : marital === "divorced"
        ? "命主离异：感情按再婚的缘分写，不分两边写，不写「已有伴侣的」「已婚的」；桃花写「异性缘好」。"
        : "";
  return `你要为一份八字诊断报告写「${BAZI_OUTLOOK_TITLE_ZH}」一页：按大运的前五年（看天干）、后五年（看地支）分段，讲感情、前途、钱、子女各自的大势。
【硬规矩】
A. 你是撰稿人，不是断命的人。只能依据输入 halves[].luckHits（这一段的大运层结论）与 natalHits（原局结论，每段都有效）成文，不得引入其外的断语，不得自行推算命盘。某段有 luckFactsZh 时（这步大运的字对原局的判定：天干相合的读法、食伤生财、原局两边相当的关系偏向哪边，已经判好），写到这类事要照它写，不得写反——标「受伤重」的不写成得财，标「照算」带提醒的把提醒写出来，标了好坏两面的两面都写；它只管怎么写，不单独当作这一段有事的依据。
B. 只到大运这一层：不写任何具体年份（如 2027 年）、不写流年流月干支（如「丁未年」「甲辰月」），不写哪一年哪一月会怎样；要提到具体年月就只写「续期后详析」。
C. 某段某项没有依据的，如实写「${BAZI_NO_SIGNAL_PHRASE}，照平常过就好」，不得编。
D. 每段 hitIds 只能取 natalHits 与这一段 luckHits 里的 id；没有依据写空数组。
E. ${rel}任何地方都不写外遇、第三者、出轨、暧昧、婚外情、外面有人这类字眼。输入 futureChildren 为 true 时，子女一项写「将来的孩子」的大势（缘分落在哪一段、先成家再谈孩子），不写生育年份。
F. 不出现任何人名、机构名、软件、技术或工具名词；不写「规则」「命中」「条目」「系统」「数据」。只输出一个严格 JSON 对象。
G. sensitivity 为 soften 的依据要写进相应那一项，口气婉转，但不省略：写清哪方面、怎么防。

${BAZI_STYLE_GUIDE_ZH}

【写法】
halves：与输入 halves 一一对应（key 原样照抄，不多不少）。每段四项各 60–260 字：relationshipZh 感情、careerZh 前途（事业、读书）、wealthZh 钱、childrenZh 子女。

【输出 JSON 形状】
{"halves":[{"key":string,"relationshipZh":string,"careerZh":string,"wealthZh":string,"childrenZh":string,"hitIds":[string]}]}`;
}

const text = z.string().trim().min(1).max(1200);
const outlookOutputSchema = z.object({
  halves: z.array(z.object({ key: z.string().trim().min(1).max(40), relationshipZh: text, careerZh: text, wealthZh: text, childrenZh: text, hitIds: z.array(z.string().trim().min(1).max(200)).max(200).default([]) })).min(1).max(8),
});

const YEAR_RE = /(?:19|20|21)\d{2}/;
const GZ_YEAR_MONTH_RE = /[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥][年月]/;

/** 往后大势的输出校验 → BaziOutlookBlock（不过即写坏，带原因重写） */
export function acceptOutlookOutput(
  raw: unknown,
  payload: OutlookPayload,
  ctx: { ranges: readonly OutlookHalfRange[]; birthYear: number | null; marital: BaziMaritalView; span: BaziOutlookSpan; relationIndex?: RelationIndex },
): BaziOutlookBlock {
  const parsed = outlookOutputSchema.safeParse(raw);
  if (!parsed.success) throw new Error(`结构不合要求：${parsed.error.issues.slice(0, 6).map((i) => `${i.path.join(".")} ${i.message}`).join("；")}`);
  const data = prepareText(parsed.data, [], ["hitIds", "key"]);
  const keys = ctx.ranges.map((r) => r.key);
  const got = data.halves.map((h) => h.key);
  if (got.length !== keys.length || keys.some((k) => got.filter((g) => g === k).length !== 1)) throw new Error(`halves 必须恰好是 ${keys.join("、")} 各一段`);
  const natalIds = new Set(payload.natalHits.map((h) => h.id));
  const halves: BaziOutlookHalf[] = ctx.ranges.map((r) => {
    const h = data.halves.find((x) => x.key === r.key)!;
    const own = payload.halves.find((x) => x.key === r.key)?.luckHits ?? [];
    const allowed = new Set([...Array.from(natalIds), ...own.map((x) => x.id)]);
    const bad = h.hitIds.filter((id) => !allowed.has(id));
    if (bad.length) throw new Error(`${r.key} 引用了不属于这一段的依据 id：${bad.slice(0, 5).join("、")}`);
    const fields = { relationshipZh: h.relationshipZh, careerZh: h.careerZh, wealthZh: h.wealthZh, childrenZh: h.childrenZh };
    const out = {} as typeof fields;
    for (const [k, v0] of Object.entries(fields) as Array<[keyof typeof fields, string]>) {
      const label = `${r.key} ${k}`;
      const v = stripMarks(cleanRelationText(label, v0, ctx.relationIndex));
      if (YEAR_RE.test(v) || GZ_YEAR_MONTH_RE.test(v)) throw new Error(`${label} 写了具体年份或流年流月：这一页只到大运层级，具体年月只写「续期后详析」`);
      if (!allowed.size && !v.includes(BAZI_NO_SIGNAL_PHRASE)) throw new Error(`${label} 这一段没有任何依据，必须如实写「${BAZI_NO_SIGNAL_PHRASE}」`);
      const why = privacyViolation(v) ?? (k === "relationshipZh" ? maritalSideViolation(v, ctx.marital) : null);
      if (why) throw new Error(`${label} ${why}`);
      assertCleanText(label, v);
      out[k] = v;
    }
    return { key: r.key, luckGanzhi: r.luckGanzhi, half: r.half, labelZh: outlookHalfLabelZh(r), yearsZh: outlookYearsZh(r, ctx.birthYear), ...out };
  });
  const lucks = Array.from(new Set(ctx.ranges.map((r) => r.luckGanzhi)));
  const childWord = futureChildrenFor(ctx.marital) ? "将来的孩子" : "子女";
  return {
    span: ctx.span,
    leadZh: `这一页把${lucks.join("、")}${lucks.length > 1 ? "这几步运" : "这步运"}分成${halves.length === 1 ? "一段" : `${halves.length} 段`}（天干管前五年、地支管后五年），讲感情、前途、钱、${childWord}各自的大势。只讲到大运这一层。`,
    halves,
    noteZh: "大运只定基调，事情落在哪一年、哪一月，要看流年流月把哪个字引出来。服务期以外的逐年、逐月：续期后详析。",
  };
}
