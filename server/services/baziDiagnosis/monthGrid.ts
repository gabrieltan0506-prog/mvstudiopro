/**
 * 逐月三栏「财 / 情 / 事业」（加购逐月才有）。
 *
 * 函数部分（不经模型）：按主题星宫把每月的引动关系分到三栏——
 *   财 = 财星；情 = DEFAULT_TOPIC_STARS.relationship（财、官杀）+ 夫妻宫（日支）；
 *   事业 = DEFAULT_TOPIC_STARS.career（官杀、印）+ 食伤 + 事业宫（月柱）。宫位取 DEFAULT_TOPIC_PALACES。
 * 每月关系来自引擎逐月事实（BaziMonthFact.relations：relations / hiddenCombines / fuyin / fanyin / tombMoves）与流月命中；
 * 没有关系的格写「平」。原局暗合、合被本月冲穿刑动的月份另出「暗合提示」。月建干支与起止一律用引擎值。
 *
 * 模型部分：每年一次调用，每格（有引动的）写一句意思、每年一句年总纲；校验见 acceptMonthGridOutput。
 * 调用失败不拖垮整单：只显示引动关系（textZh 为空串）。
 */
import { z } from "zod";
import { DIRECTIONAL_RELATION_TYPES, HIDDEN_STEMS, harmWordZh, tenGod, type BaziChart, type Branch, type BranchRelation, type HiddenCombine, type Stem, type StemRelation, type TenGod, type YearContext } from "../../../shared/bazi";
import {
  BAZI_GRID_COLUMNS,
  BAZI_GRID_COLUMN_LABEL_ZH,
  BAZI_GRID_FLAT_ZH,
  BAZI_TOPIC_LABEL_ZH,
  type BaziGridColumn,
  type BaziMonthGridCell,
  type BaziMonthGridRow,
  type BaziMonthGridYear,
  type BaziTopic,
  type BaziTopicSection,
} from "../../../shared/baziDiagnosis";
import { DEFAULT_TOPIC_PALACES, DEFAULT_TOPIC_STARS } from "../../../shared/baziRules/matcher";
import { selMatches } from "../../../shared/baziRules/predicates";
import type { BaziRuleHit } from "../../../shared/baziRules/types";
import { BAZI_STYLE_GUIDE_ZH, BAZI_TIMING_DISALLOWED_RE } from "./constants";
import { activeLuckOf, type LuckPeriodBrief } from "./input";
import { MONTH_ADVERSE_TYPES, MONTH_ONLY_TENDENCY_ZH, monthAdverseBacked, yearStirOf, type BaziMonthFact, type BaziTombMove } from "./months";
import { hitViewsFor, luckHalfZhOf } from "./prompts";
import {
  addRelationsToIndex,
  branchRelationLabelZh,
  emptyRelationIndex,
  hiddenCombineLabelZh,
  monthRelationsOf,
  natalStructureLinesZh,
  positionZh,
  stemRelationLabelZh,
  type RelationIndex,
} from "./structure";
import type { BaziNatalStructure } from "../../../shared/baziDiagnosis";
import { assertCleanText, cleanRelationText } from "./validate";

// ─── 主题星宫 ───────────────────────────────────────────

/** 本单的三栏：勾了哪几项就出哪几栏（顺序固定 财 / 情 / 事业） */
export function monthGridColumnsFor(topics: readonly BaziTopic[]): BaziGridColumn[] {
  return BAZI_GRID_COLUMNS.filter((c) => topics.indexOf(c) >= 0);
}

/** 事业栏在规则层主题星（官杀、印）之外另看食伤（站长 2026-12-05 任务口径：官杀印食伤） */
const GRID_EXTRA_STARS: Partial<Record<BaziGridColumn, string[]>> = { career: ["食伤"] };
const PALACE_ZH: Partial<Record<BaziGridColumn, string>> = { relationship: "夫妻宫", career: "事业宫" };

export function gridStarsOf(column: BaziGridColumn, gender: "male" | "female"): string[] {
  const spec = DEFAULT_TOPIC_STARS[column];
  const base = spec ? (gender === "female" ? spec.female : spec.male) : [];
  const plain = base.filter((x): x is string => typeof x === "string" && x !== "禄" && x !== "日主");
  return plain.concat(GRID_EXTRA_STARS[column] ?? []);
}

export function gridPalacesOf(column: BaziGridColumn): string[] {
  return (DEFAULT_TOPIC_PALACES[column] ?? []).slice();
}

/** 星的说法：财星、官杀、印星、食伤；感情栏男命的财叫妻星、女命的官杀叫夫星 */
function starLabel(column: BaziGridColumn, star: string, gender: "male" | "female"): string {
  if (column === "relationship" && star === "财" && gender === "male") return "妻星";
  if (column === "relationship" && star === "官杀" && gender === "female") return "夫星";
  return star === "财" ? "财星" : star === "印" ? "印星" : star;
}

type Member = { position: string; char: string; kind: "stem" | "branch" };

/** 某字的十神（天干直取；地支取本气）；日干为日主 */
function godOf(chart: BaziChart, m: Member): TenGod | "日主" {
  const dm = chart.dayMaster.stem;
  if (m.kind === "stem") return m.position === "day" ? "日主" : tenGod(dm, m.char as Stem);
  const main = HIDDEN_STEMS[m.char as Branch]?.[0];
  return main ? tenGod(dm, main) : "比肩";
}

/** 一组成员动到了这一栏的哪些星、宫（空 = 不属这一栏） */
export function columnReasons(chart: BaziChart, column: BaziGridColumn, members: readonly Member[], extraStems: readonly { stem: string; tagZh?: string }[] = []): string[] {
  const gender = chart.input.gender;
  const stars = gridStarsOf(column, gender);
  const palaces = gridPalacesOf(column);
  const out: string[] = [];
  const push = (s: string) => { if (out.indexOf(s) < 0) out.push(s); };
  for (const m of members) {
    const god = godOf(chart, m);
    for (const st of stars) if (god !== "日主" && selMatches([st], god)) push(`${starLabel(column, st, gender)}${m.char}`);
    if (m.kind === "branch" && palaces.indexOf(m.position) >= 0 && PALACE_ZH[column]) push(PALACE_ZH[column]!);
  }
  for (const x of extraStems) {
    const god = tenGod(chart.dayMaster.stem, x.stem as Stem);
    for (const st of stars) if (selMatches([st], god)) push(`${starLabel(column, st, gender)}${x.stem}${x.tagZh ?? ""}`);
  }
  return out;
}

// ─── 每月引动 → 三栏 ────────────────────────────────────

/** 一条引动：说法 + 成员（分栏用）+ 藏干（暗合、库用） */
export type MonthTrigger = {
  labelZh: string; members: Member[]; stems?: { stem: string; tagZh?: string }[]; topic?: BaziTopic;
  /** 冲 / 穿 / 刑 / 破 / 反吟这类不好方向的引动：要看大运流年是否同向（流月不单断，站长 2026-12-04 定案） */
  adverse?: { type: string };
  /** 大运流年没有同向引动：只记倾向，不单独断事 */
  tendencyOnly?: boolean;
};

const sep = (ms: readonly Member[]) => ms.map((m) => `${positionZh(m.position, m.kind)}${m.char}`).join("—");
const flowFirst = (ms: Member[]) => ms.slice().sort((a, b) => Number(b.position === "monthFlow") - Number(a.position === "monthFlow"));

function relationTrigger(r: StemRelation | BranchRelation, kind: "stem" | "branch"): MonthTrigger | null {
  const br = r as BranchRelation;
  if (br.conditionStatus === "notMet" || r.effective === false) return null;
  const members = flowFirst(r.members.map((m) => ({ position: String(m.position), char: m.char, kind })));
  const raw = kind === "stem" ? stemRelationLabelZh(r as StemRelation) : branchRelationLabelZh(br);
  // 简称里的字按「流月在前」重排，如「丑酉合」
  const label = members.map((m) => m.char).join("") + raw.slice(members.length);
  const pending = br.conditionStatus === "pending" ? "，条件待判" : "";
  return { labelZh: `${label}（${sep(members)}${pending}）`, members, ...(MONTH_ADVERSE_TYPES.indexOf(r.type) >= 0 ? { adverse: { type: r.type } } : {}) };
}

/** 库的引动如实写关系：六合（闭库）、半合 / 三合 / 拱（只是引动），不把半合、三合笼统写成「合」 */
const TOMB_REL_ZH: Record<string, string> = { sixClash: "冲", punishment: "刑", selfPunishment: "自刑", sixCombine: "六合", tripleCombine: "三合", halfCombine: "半合", archCombine: "拱" };
/** 逐月只列地支冲刑合引起的库开闭动（出字、天干冲、入库者相冲太细，不进表） */
const TOMB_REL_KEEP = Object.keys(TOMB_REL_ZH);
const isStemChar = (c: string) => "甲乙丙丁戊己庚辛壬癸".indexOf(c) >= 0;
const TOMB_EFFECT_ZH: Record<string, string> = { open: "开", close: "闭", stir: "动" };

function tombTrigger(t: BaziTombMove): MonthTrigger {
  const by = t.by.map((b): Member => ({ position: b.position, char: b.char, kind: isStemChar(b.char) ? "stem" : "branch" }));
  const tomb: Member = { position: t.position, char: t.branch, kind: "branch" };
  return {
    labelZh: `${by.map((b) => `${positionZh(b.position, b.kind)}${b.char}`).join("、")}${TOMB_REL_ZH[t.relation] ?? ""}${positionZh(t.position, "branch")}${t.branch}库→${TOMB_EFFECT_ZH[t.effect]}（库藏${t.hiddenStems.map((h) => h.stem).join("")}）`,
    members: [tomb, ...by],
    stems: t.hiddenStems.map((h) => ({ stem: h.stem, tagZh: "（库中）" })),
  };
}

function hiddenTrigger(h: HiddenCombine): MonthTrigger {
  const members = flowFirst(h.members.map((m) => ({ position: String(m.position), char: m.char, kind: "branch" as const })));
  return {
    labelZh: `${hiddenCombineLabelZh(h)}（${sep(members)}）`,
    members,
    stems: h.stemPairs.flatMap((p) => [{ stem: p.a.stem, tagZh: "（藏）" }, { stem: p.b.stem, tagZh: "（藏）" }]),
  };
}

const NATAL_POS = ["year", "month", "day", "hour"];
const PAIR_TYPES = ["halfCombine", "archCombine", "halfDirectional"];

/** 半合 / 拱 / 半会被同月的三合、三会（成员同位同字）包住，或半会与六合同成员时，只留大的那条 */
function supersededPairs(branches: readonly BranchRelation[]): Set<BranchRelation> {
  const key = (m: { position: string; char: string }) => `${m.position}:${m.char}`;
  const drop = new Set<BranchRelation>();
  for (const r of branches) {
    if (PAIR_TYPES.indexOf(r.type) < 0) continue;
    const mine = r.members.map(key);
    const covered = branches.some((o) => {
      if (o === r) return false;
      const theirs = o.members.map(key);
      if (o.type === "tripleCombine" || o.type === "directionalCombine") return mine.every((k) => theirs.indexOf(k) >= 0);
      if (o.type === "sixCombine" && r.type === "halfDirectional") return mine.length === theirs.length && mine.every((k) => theirs.indexOf(k) >= 0);
      return false;
    });
    if (covered) drop.add(r);
  }
  return drop;
}

/**
 * 一个月的引动（函数值）。为了一格读得完，只列：
 * - 流月与原局字之间的天干合 / 冲、地支合 / 冲 / 刑 / 穿 / 破 / 拱（与岁运之间的不列；天干相克不列，原局结构表里有）；
 * - 三合成局时不再重复列其中的半合、拱；
 * - 三会、半会不列（站长 2026-12-06 取法裁定：三会不增力——只在原局结构表里列示，不算这个月的引动；只有它的格写「平」）；
 * - 流月与原局字的暗合、对原局柱的伏吟反吟；
 * - 地支冲刑合引起的库开 / 闭 / 动（库在原局或岁运上）。
 */
export function monthTriggersOf(fact: BaziMonthFact): MonthTrigger[] {
  const rel = monthRelationsOf(fact);
  const out: MonthTrigger[] = [];
  const relevant = (ms: readonly { position: string }[]) => ms.some((m) => String(m.position) === "monthFlow") && ms.some((m) => NATAL_POS.indexOf(String(m.position)) >= 0);
  for (const r of rel.relations?.stems ?? []) {
    if (r.type === "stemControl" || !relevant(r.members)) continue;
    const t = relationTrigger(r, "stem");
    if (t) out.push(t);
  }
  const branches = rel.relations?.branches ?? [];
  const drop = supersededPairs(branches);
  for (const r of branches) {
    if (drop.has(r) || !relevant(r.members) || (DIRECTIONAL_RELATION_TYPES as readonly string[]).indexOf(r.type) >= 0) continue;
    const t = relationTrigger(r, "branch");
    if (t) out.push(t);
  }
  for (const h of rel.hiddenCombines ?? []) if (relevant(h.members)) out.push(hiddenTrigger(h));
  for (const f of [...(rel.fuyin ?? []), ...(rel.fanyin ?? [])]) {
    if (!relevant(f.members)) continue;
    const members: Member[] = [];
    for (const m of f.members) {
      const pos = String(m.position);
      if (f.scope !== "branch") members.push({ position: pos, char: m.char.charAt(0), kind: "stem" });
      if (f.scope !== "stem") members.push({ position: pos, char: m.char.charAt(m.char.length - 1), kind: "branch" });
    }
    const other = f.members.find((m) => String(m.position) !== "monthFlow");
    out.push({
      labelZh: `流月${f.name}${other ? positionZh(String(other.position), "pillar") : ""}（${f.pillars.join("、")}，${f.scopeName}）`, members,
      ...(f.type === "fanyin" ? { adverse: { type: "fanyin" } } : {}),
    });
  }
  const moves = ((fact.relations ?? {}) as { tombMoves?: BaziTombMove[] }).tombMoves ?? [];
  for (const t of moves) {
    if (t.position === "monthFlow" || TOMB_REL_KEEP.indexOf(t.relation) < 0) continue;
    out.push(tombTrigger(t));
  }
  return out;
}

/** 分栏：一条引动动到哪一栏的星宫就进哪一栏（可同时进几栏）；每格写成「关系 · 动到的星宫」 */
export function splitTriggersToColumns(chart: BaziChart, triggers: readonly MonthTrigger[], columns: readonly BaziGridColumn[]): Partial<Record<BaziGridColumn, string[]>> {
  const out: Partial<Record<BaziGridColumn, string[]>> = {};
  for (const c of columns) out[c] = [];
  for (const t of triggers) {
    for (const c of columns) {
      if (t.topic) {
        if (t.topic === c) out[c]!.push(t.labelZh);
        continue;
      }
      const why = columnReasons(chart, c, t.members, t.stems ?? []);
      if (why.length) out[c]!.push(`${t.labelZh} · ${why.join("、")}`);
    }
  }
  return out;
}

// ─── 暗合提示 ───────────────────────────────────────────

const COMBINE_TYPES = ["sixCombine", "halfCombine", "tripleCombine", "archCombine", "directionalCombine", "halfDirectional"];
const BREAK_VERB: Record<string, string> = { sixClash: "冲", harm: "穿", punishment: "刑", triplePunishment: "刑", stemClash: "冲" };

/** 原局暗合 / 合（含天干五合）被本月流月冲、穿、刑动的提示 */
export function hiddenCombineNotesOf(chart: BaziChart, fact: BaziMonthFact): string[] {
  const n = chart.natal;
  const isNatal = (p: string) => p === "year" || p === "month" || p === "day" || p === "hour";
  type Combo = { labelZh: string; hidden: boolean; members: Member[] };
  const combos: Combo[] = [];
  for (const h of n.hiddenCombines ?? []) {
    if (h.members.every((m) => isNatal(String(m.position))) && h.conditionStatus !== "pending") combos.push({ labelZh: hiddenCombineLabelZh(h), hidden: true, members: h.members.map((m) => ({ position: String(m.position), char: m.char, kind: "branch" as const })) });
  }
  for (const r of n.relations.branches) {
    if (COMBINE_TYPES.indexOf(r.type) >= 0 && r.effective !== false && r.conditionStatus !== "notMet") combos.push({ labelZh: branchRelationLabelZh(r), hidden: false, members: r.members.map((m) => ({ position: String(m.position), char: m.char, kind: "branch" as const })) });
  }
  for (const r of n.relations.stems) {
    if (r.type === "stemCombine" && r.effective !== false) combos.push({ labelZh: stemRelationLabelZh(r), hidden: false, members: r.members.map((m) => ({ position: String(m.position), char: m.char, kind: "stem" as const })) });
  }
  if (!combos.length) return [];
  const rel = monthRelationsOf(fact);
  const out: string[] = [];
  const breakers: Array<{ r: StemRelation | BranchRelation; kind: "stem" | "branch"; verb: string }> = [];
  for (const r of rel.relations?.branches ?? []) if (BREAK_VERB[r.type] && r.conditionStatus !== "notMet" && r.effective !== false) breakers.push({ r, kind: "branch", verb: BREAK_VERB[r.type]! });
  for (const r of rel.relations?.stems ?? []) if ((r.type === "stemClash" || (r.type === "stemControl" && r.isAlsoClash)) && r.effective !== false) breakers.push({ r, kind: "stem", verb: "冲" });
  for (const b of breakers) {
    const flow = b.r.members.find((m) => String(m.position) === "monthFlow");
    if (!flow) continue;
    for (const target of b.r.members) {
      const pos = String(target.position);
      if (!isNatal(pos)) continue;
      for (const c of combos) {
        if (!c.members.some((m) => m.kind === b.kind && m.position === pos && m.char === target.char)) continue;
        const pending = (b.r as BranchRelation).conditionStatus === "pending" ? "（相穿的条件待判）" : "";
        // 子未、申亥写「穿（害）」，同一句第二次出现不再带括号
        const verb = b.r.type === "harm" ? harmWordZh(flow.char, target.char) : b.verb;
        const note = `原局${c.labelZh}，本月流月${flow.char}${verb}${positionZh(pos, b.kind)}${target.char}${pending}，${c.hidden ? "暗合" : "合"}被${b.verb}动`;
        if (out.indexOf(note) < 0) out.push(note);
      }
    }
  }
  return out;
}

// ─── 一年的函数表 ───────────────────────────────────────

/** 一个月的关系索引：原局 + 当年岁运 + 本月（校验这一月的意思句） */
export function monthRelationIndex(chart: BaziChart, year: YearContext | undefined, fact: BaziMonthFact): RelationIndex {
  const idx = emptyRelationIndex();
  addRelationsToIndex(idx, chart.natal);
  if (year) addRelationsToIndex(idx, year);
  return addRelationsToIndex(idx, monthRelationsOf(fact));
}

const visibleMonthHit = (h: BaziRuleHit) => h.sensitivity !== "adminOnly";

/**
 * 一年 12 个月的三栏（只填函数部分：引动关系与暗合提示；textZh 先放「平」或空串，等成文回填）。
 * hits：本单已过受众过滤的命中（流月命中按 topic 归栏，只用 evidenceZh 做「另见」）。
 */
export function buildMonthGridYear(args: {
  chart: BaziChart;
  year: YearContext;
  facts: readonly BaziMonthFact[];
  columns: readonly BaziGridColumn[];
  hits?: readonly BaziRuleHit[];
}): BaziMonthGridYear {
  const stir = yearStirOf(args.chart, args.year);
  const rows: BaziMonthGridRow[] = args.facts
    .slice()
    .sort((a, b) => a.monthIndex - b.monthIndex)
    .map((f) => {
      // 流月不单断（站长 2026-12-04 定案）：冲 / 穿 / 刑 / 破 / 反吟要大运、流年也在引动同一字、同一关系或同一十神方向，否则只记倾向
      const triggers = monthTriggersOf(f).map((t) => {
        if (!t.adverse) return t;
        const backed = t.adverse.type === "fanyin"
          ? t.members.some((m) => monthAdverseBacked(args.chart, stir, { type: "fanyin", members: [m] }))
          : monthAdverseBacked(args.chart, stir, { type: t.adverse.type, members: t.members });
        return backed ? t : { ...t, labelZh: `${t.labelZh}${MONTH_ONLY_TENDENCY_ZH}`, tendencyOnly: true };
      });
      for (const h of args.hits ?? []) {
        if (!visibleMonthHit(h) || h.year !== args.year.year || h.month?.monthNo !== f.monthIndex) continue;
        if ((args.columns as readonly string[]).indexOf(h.topic) < 0 || !h.evidenceZh.length) continue;
        triggers.push({ labelZh: `另见：${h.evidenceZh.slice(0, 2).join("；")}`, members: [], topic: h.topic as BaziTopic });
      }
      const split = splitTriggersToColumns(args.chart, triggers, args.columns);
      const cells: Partial<Record<BaziGridColumn, BaziMonthGridCell>> = {};
      for (const c of args.columns) {
        const list = split[c] ?? [];
        cells[c] = { triggersZh: list, textZh: list.length ? "" : BAZI_GRID_FLAT_ZH };
      }
      const notes = hiddenCombineNotesOf(args.chart, f);
      return { year: args.year.year, monthIndex: f.monthIndex, ganzhi: f.ganzhi, rangeZh: f.rangeZh, cells, ...(notes.length ? { hiddenNotesZh: notes } : {}) };
    });
  return { year: args.year.year, ganzhi: args.year.annual.ganzhi, headlineZh: "", rows };
}

// ─── 成文 ───────────────────────────────────────────────

export function buildMonthGridInstructions(): string {
  return `你要为一份八字「命理细断」报告写某一年（输入 year）的逐月三栏表：每月一行，栏目是输入 columns（财 / 情 / 事业 中本单有的几栏）。
【硬规矩】
A. 每一格的引动关系已经由服务端按盘面算好（months[].cells.<栏>），你只写这一格的意思：一句白话（8–40 字），说这个月这方面可能有什么动静、该怎么应对。只能依据这一格列出的关系、该栏当年的结论（yearNotes）与命中结论（hits）写，不得新增关系，不得自己推算；提到干支关系时只能照这一格或 natalStructure 里写的。
B. 某一格引动为空的，不要写（服务端写「平」）；有引动的格必须写，不要写成「平」。
C. headlineZh：这一年一句年总纲（15–50 字），扣住这一年三栏里最要紧的一两件事，口气平实。
D. 不说死：不用「一定」「必然」「必定」「注定」「肯定」「精确」「较」「最可能」这类词；只说「可能」「留意」「宜」「不宜」。涉及感情取向、私事的，只写倾向，不下定论，措辞尊重。
E. 不写治疗方案、药名、化解仪式、法事、符咒，不做违法犯罪定性；不出现任何人名、机构名、软件、技术或工具名词；不写「规则」「命中」「系统」「数据」这类字眼。
F. 暗合提示（months[].hiddenNotesZh）是服务端写好的，不用复述，但相关的格可以顺着它说。
H. 流月不单断：引动后面标了「只看倾向：大运流年未同向引动」的冲、穿、刑、破、反吟，是这一年大运、流年都没有往同一方向动的，只凭流月一字不能断事、也不能断不好——这类只写倾向（如「这方面留意些小波动」），一格里只有这类引动时可只写一句倾向；没有标这句的，才可以按引动说可能的事。
G. 只输出一个严格 JSON 对象，不要 markdown，不要多余文字。

${BAZI_STYLE_GUIDE_ZH}

【输出 JSON 形状】
{"headlineZh":string,"months":[{"monthIndex":number,"cells":{"wealth"?:string,"relationship"?:string,"career"?:string}}]}
months 恰好 12 条，monthIndex 1–12 各一条（1 为寅月）；cells 只写有引动的栏，键名用 wealth（财）/ relationship（情）/ career（事业）。`;
}

export type MonthGridPayload = ReturnType<typeof buildMonthGridPayload>;

export function buildMonthGridPayload(args: {
  gender: "male" | "female";
  year: YearContext;
  years: YearContext[];
  grid: BaziMonthGridYear;
  columns: readonly BaziGridColumn[];
  hits: readonly BaziRuleHit[];
  sections: readonly BaziTopicSection[];
  natalStructure?: BaziNatalStructure;
  luckPeriods?: ReadonlyMap<number, LuckPeriodBrief>;
}) {
  const y = args.year.year;
  const views = hitViewsFor(args.hits.filter((h) => (args.columns as readonly string[]).indexOf(h.topic) >= 0), args.years)
    .filter((h) => h.sensitivity !== "adminOnly" && (h.years === null || h.years.indexOf(y) >= 0));
  return {
    task: `撰写 ${y} 年逐月三栏表的意思句与年总纲，只输出 JSON`,
    gender: args.gender === "male" ? "男命" : "女命",
    year: y,
    ganzhi: args.year.annual.ganzhi,
    luckGanzhi: activeLuckOf(args.year)?.ganzhi ?? null,
    ...luckHalfZhOf(args.luckPeriods, y),
    columns: args.columns.map((c) => ({ key: c, labelZh: BAZI_GRID_COLUMN_LABEL_ZH[c] })),
    ...(args.natalStructure ? { natalStructure: natalStructureLinesZh(args.natalStructure) } : {}),
    yearNotes: args.columns.map((c) => {
      const s = args.sections.find((x) => x.topic === c);
      const sc = s?.yearScores?.find((x) => x.year === y);
      return { column: c, topicLabelZh: BAZI_TOPIC_LABEL_ZH[c], yearNoteZh: s?.years.find((x) => x.year === y)?.textZh ?? "", level: sc?.level ?? null, tagZh: sc?.tagZh ?? "" };
    }),
    hits: views.map((h) => ({ topicLabelZh: BAZI_TOPIC_LABEL_ZH[h.topic as BaziTopic] ?? "", sensitivity: h.sensitivity === "soften" ? "soften" : "none", conclusionZh: h.conclusionZh, evidenceZh: h.evidenceZh })),
    months: args.grid.rows.map((r) => ({
      monthIndex: r.monthIndex,
      ganzhi: r.ganzhi,
      rangeZh: r.rangeZh,
      cells: Object.fromEntries(args.columns.map((c) => [c, r.cells[c]?.triggersZh ?? []])),
      ...(r.hiddenNotesZh?.length ? { hiddenNotesZh: r.hiddenNotesZh } : {}),
    })),
  };
}

const cellText = z.string().trim().max(80);
export const baziMonthGridOutputSchema = z.object({
  headlineZh: z.string().trim().min(1).max(100),
  months: z.array(z.object({
    monthIndex: z.number().int().min(1).max(12),
    cells: z.object({ wealth: cellText.optional(), relationship: cellText.optional(), career: cellText.optional() }).partial().default({}),
  })).length(12),
});

/**
 * 不说死：含「一定」「较」「最可能」这类词的句子剔掉，只处理这一格（或年总纲）本身，不连坐整年；剔空返回空串。
 */
export function dropAbsoluteSentences(text: string): string {
  const parts = text.match(/[^。！？；!?;]+[。！？；!?;]?/g) ?? [];
  return parts.filter((p) => !BAZI_TIMING_DISALLOWED_RE.test(p)).join("").trim();
}

/**
 * 校验并回填：月建干支与起止沿用函数表（引擎值）；只回填有引动的格；
 * 文字过文风、简体、零技术泄漏与不说死；提到的干支关系须在这一月的关系索引里（无出处的句子剔除，剔空则该格只留引动）。
 */
export function acceptMonthGridOutput(
  raw: unknown,
  grid: BaziMonthGridYear,
  indexOfMonth: (monthIndex: number) => RelationIndex,
): BaziMonthGridYear {
  const parsed = baziMonthGridOutputSchema.safeParse(raw);
  if (!parsed.success) throw new Error(`结构不合要求：${parsed.error.issues.slice(0, 6).map((i) => `${i.path.join(".") || "(根)"} ${i.message}`).join("；")}`);
  const idx = parsed.data.months.map((m) => m.monthIndex);
  const missing = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].filter((i) => idx.indexOf(i) < 0);
  if (missing.length) throw new Error(`months 必须 monthIndex 1–12 各一条；缺 ${missing.join("、")}`);
  assertCleanText("headlineZh", parsed.data.headlineZh);
  const yearIndex = emptyRelationIndex();
  for (const r of grid.rows) { const i = indexOfMonth(r.monthIndex); yearIndex.entries.push(...i.entries); yearIndex.selfCombines.push(...i.selfCombines); }
  const headlineRaw = dropAbsoluteSentences(parsed.data.headlineZh);
  const headline = (() => { try { return headlineRaw ? cleanRelationText("headlineZh", headlineRaw, yearIndex) : ""; } catch { return ""; } })();
  const rows = grid.rows.map((r) => {
    const m = parsed.data.months.find((x) => x.monthIndex === r.monthIndex)!;
    const cells: Partial<Record<BaziGridColumn, BaziMonthGridCell>> = {};
    for (const [c, cell] of Object.entries(r.cells) as Array<[BaziGridColumn, BaziMonthGridCell]>) {
      if (!cell.triggersZh.length) { cells[c] = { triggersZh: [], textZh: BAZI_GRID_FLAT_ZH }; continue; }
      const t = (m.cells[c] ?? "").trim();
      if (!t || t === BAZI_GRID_FLAT_ZH) throw new Error(`第 ${r.monthIndex} 月「${BAZI_GRID_COLUMN_LABEL_ZH[c]}」有引动，必须写一句意思`);
      const label = `第 ${r.monthIndex} 月「${BAZI_GRID_COLUMN_LABEL_ZH[c]}」`;
      assertCleanText(label, t);
      const plain = dropAbsoluteSentences(t);
      let text = "";
      try { text = plain ? cleanRelationText(label, plain, indexOfMonth(r.monthIndex)) : ""; } catch { text = ""; }
      cells[c] = { triggersZh: cell.triggersZh.slice(), textZh: text };
    }
    return { ...r, cells };
  });
  return { ...grid, headlineZh: headline, rows };
}
