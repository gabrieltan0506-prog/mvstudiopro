/**
 * 规则匹配器（实现 types.ts 的 MatchBaziRules）、规则表校验，以及应期候选的下钻（collectTimingCandidates）。
 *
 * - natal 规则判一次；luck / annual 规则对传入的每一年各判一次；month 规则对选项给出的每个流月各判一次（不给不判月）。
 * - 条件按三值逻辑（成立 / 不成立 / 无法判定）求值：谓词抛 BaziUndeterminedError 为「无法判定」，
 *   all / any / not 按 Kleene 规则传播；when 无法判定、或 when 成立而 unless 无法判定，规则进 unevaluable。
 * - unless 成立则规则不成立；counter（反证）在命中后再判：成立则撤销该命中（进 countered），无法判定则命中降为线索。
 * - 用到未登记谓词或参数不合法的规则进 unevaluable（带原因），不算命中也不静默丢弃。
 * - 治理状态：status 为 caseOnly / disputed 的规则默认不参与（includeStatuses 可放开，供考题台对比）。
 * - 主体系规则命中时剔除它 overrides 的补充规则命中：主体系 natal 命中剔除目标的全部命中；
 *   主体系逐年命中只剔除目标在同一年的命中；逐月命中只剔除同一年同一月的命中。
 * - 按 topics 过滤；foundation 规则总是参与。规则限定性别而与命主不符的，直接跳过（不算 unevaluable）。
 *   被 anchor 引用的原局规则即使主题不在 topics 内也会判（只用于阶段门，不进 hits）。
 *
 * 阶段门（逐年 / 逐月命中的分级 grade）：
 * - 不带 anchor 的逐年 / 逐月规则一律记 clue（没有原局主题可依附）；
 * - 带 anchor 的：anchor 成立（anchor.ruleId 的原局规则已命中；anchor.target 在原局选得出字；两者都给则都须成立），
 *   且当年（当月）所行大运对 anchor 目标字（anchor.target，缺省 trigger.target）有 hard 到位、或与之构成干支关系
 *   （天干合冲克、地支合冲刑害破等，跨层不受距离限制）→ timing；否则 clue。线索不出年份断语。
 */
import {
  BRANCH_CLASHES, BRANCH_SIX_COMBINES, STEM_CLASHES, STEM_COMBINES, annualPillar, detectArrivals, detectRelationsWithExternal,
  detectTimingSignals, findTriggerDays, generates, getDaysOfMonth, getMonthsContext, getYearsContext, luckTransitionWindow,
  natalPillarsOf, relationOptionsOf, structureOptionsOf,
  type BaziBasis, type BaziChart, type Branch, type MonthContext, type PositionedPillar, type Stem, type TenGod, type TimingOptions,
  type TimingSignal, type TriggerDayGroup, type YearContext,
} from "../bazi";
import {
  BAZI_PREDICATES, BaziUndeterminedError, NATAL_POSITIONS, argsReferenceMonth, argsReferenceYear, charSelectorSchema, currentLuck,
  dayLuInfo, natalCharsOf, selMatches, selectNatalChars, type BaziNatalChar, type BaziPredicateDef,
} from "./predicates";
import type {
  BaziCharSelector, BaziCond, BaziFactContext, BaziMatchOptions, BaziMatchResult, BaziRule, BaziRuleHit, BaziRuleStatus, BaziRuleTable,
  BaziRuleTopic, BaziTimingCandidate, BaziTimingCandidateOptions, BaziTimingLayer, BaziTopicStarSpec, MatchBaziRules,
} from "./types";
import { BAZI_TOPICS } from "../baziDiagnosis";
import { z } from "zod";

const RULE_TOPICS: readonly BaziRuleTopic[] = [...BAZI_TOPICS, "foundation", "timing", "education", "other"];
const LINEAGES = ["main", "supplementary"] as const;
const SENSITIVITIES = ["none", "soften", "adminOnly"] as const;
const SCOPES = ["natal", "luck", "annual", "month"] as const;
const STATUSES: readonly BaziRuleStatus[] = ["verified", "schoolSpecific", "caseOnly", "disputed"];
/** 缺省参与匹配的治理状态 */
export const DEFAULT_INCLUDED_STATUSES: readonly BaziRuleStatus[] = ["verified", "schoolSpecific"];

const TRIGGER_VIA = ["arrive", "release", "combine", "clash", "generate"] as const;
const ARRIVAL_KINDS = ["sameChar", "lu", "yuanshen", "halfLu", "hiddenReveal", "rootLand"] as const;
const GANZHI_CHARS = "甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥";

const triggerSchema = z.strictObject({
  target: charSelectorSchema.optional(),
  chars: z.array(z.string().refine((c) => c.length === 1 && GANZHI_CHARS.indexOf(c) >= 0, "触发字须为单个天干或地支")).min(1).optional(),
  via: z.array(z.enum(TRIGGER_VIA)).min(1).optional(),
  tenGods: z.array(z.string().min(1)).min(1).optional(),
  arrivalKinds: z.array(z.enum(ARRIVAL_KINDS)).min(1).optional(),
  hardOnly: z.boolean().optional(),
});
const anchorSchema = z.strictObject({ ruleId: z.string().min(1).optional(), target: charSelectorSchema.optional() })
  .refine((a) => a.ruleId !== undefined || a.target !== undefined, "anchor 至少给 ruleId / target 之一");

// ---------------- 条件的静态校验 ----------------

/** 校验一个条件：未登记谓词、参数不合法、空组合、形状错误。返回问题清单（空 = 合法） */
export function validateBaziCond(cond: unknown, path = "when"): string[] {
  if (!cond || typeof cond !== "object" || Array.isArray(cond)) return [`${path}：条件必须是对象`];
  const c = cond as Record<string, unknown>;
  const keys = Object.keys(c);
  if ("pred" in c) {
    const extra = keys.filter((k) => k !== "pred" && k !== "args");
    if (extra.length) return [`${path}：谓词条件含多余字段 ${extra.join("、")}`];
    if (typeof c.pred !== "string") return [`${path}：pred 必须是字符串`];
    const d = (BAZI_PREDICATES as Record<string, BaziPredicateDef>)[c.pred];
    if (!d) return [`${path}：未登记的谓词「${c.pred}」`];
    const r = d.schema.safeParse(c.args ?? {});
    if (!r.success) return r.error.issues.map((i) => `${path}：谓词 ${c.pred} 参数不合法 ${i.path.join(".") || "(args)"}：${i.message}`);
    return [];
  }
  if (keys.length !== 1) return [`${path}：组合条件只能有 all / any / not 之一`];
  if ("all" in c || "any" in c) {
    const k = "all" in c ? "all" : "any";
    const xs = c[k];
    if (!Array.isArray(xs) || xs.length === 0) return [`${path}.${k}：必须是非空数组`];
    return xs.flatMap((x, i) => validateBaziCond(x, `${path}.${k}[${i}]`));
  }
  if ("not" in c) return validateBaziCond(c.not, `${path}.not`);
  return [`${path}：未知的条件形状（应为 pred / all / any / not）`];
}

function condReferences(c: BaziCond, f: (pred: string, args: unknown) => boolean): boolean {
  if ("pred" in c) return f(c.pred, c.args ?? {});
  if ("all" in c) return c.all.some((x) => condReferences(x, f));
  if ("any" in c) return c.any.some((x) => condReferences(x, f));
  return condReferences(c.not, f);
}

/** 单条规则的问题清单（不含跨规则检查） */
function ruleIssues(rule: BaziRule): string[] {
  const out: string[] = [];
  const r = rule as unknown as Record<string, unknown>;
  if (typeof r.id !== "string" || !r.id.trim()) out.push("id 缺失");
  if (!RULE_TOPICS.includes(r.topic as BaziRuleTopic)) out.push(`topic 无效：${String(r.topic)}`);
  if (!LINEAGES.includes(r.lineage as "main")) out.push(`lineage 无效：${String(r.lineage)}`);
  if (!SENSITIVITIES.includes(r.sensitivity as "none")) out.push(`sensitivity 无效：${String(r.sensitivity)}`);
  if (!SCOPES.includes(r.scope as "natal")) out.push(`scope 无效：${String(r.scope)}`);
  if (r.gender !== undefined && r.gender !== "male" && r.gender !== "female") out.push(`gender 无效：${String(r.gender)}`);
  if (typeof r.conclusionZh !== "string" || !r.conclusionZh.trim()) out.push("conclusionZh 为空");
  if (typeof r.ruleZh !== "string" || !r.ruleZh.trim()) out.push("ruleZh 为空");
  if (!Array.isArray(r.sourceIds) || r.sourceIds.length === 0) out.push("sourceIds 为空（无法追溯）");
  if (r.status !== undefined && !STATUSES.includes(r.status as BaziRuleStatus)) out.push(`status 无效：${String(r.status)}`);
  if (r.eventZh !== undefined && (typeof r.eventZh !== "string" || !r.eventZh.trim())) out.push("eventZh 须为非空字符串");
  if (r.eventTopic !== undefined && !(BAZI_TOPICS as readonly string[]).includes(r.eventTopic as string)) out.push(`eventTopic 无效：${String(r.eventTopic)}`);
  const whenIssues = validateBaziCond(r.when, "when");
  out.push(...whenIssues);
  const unlessIssues = r.unless === undefined ? [] : validateBaziCond(r.unless, "unless");
  out.push(...unlessIssues);
  const counterIssues = r.counter === undefined ? [] : validateBaziCond(r.counter, "counter");
  out.push(...counterIssues);
  if (r.anchor !== undefined) {
    const a = anchorSchema.safeParse(r.anchor);
    if (!a.success) out.push(...a.error.issues.map((i) => `anchor 不合法 ${i.path.join(".") || "(anchor)"}：${i.message}`));
    if (r.scope === "natal") out.push("natal 规则不用 anchor（anchor 只给逐年 / 逐月规则）");
  }
  if (r.trigger !== undefined) {
    const t = triggerSchema.safeParse(r.trigger);
    if (!t.success) out.push(...t.error.issues.map((i) => `trigger 不合法 ${i.path.join(".") || "(trigger)"}：${i.message}`));
    if (r.scope === "natal") out.push("natal 规则不用 trigger");
  }
  if (whenIssues.length === 0 && SCOPES.includes(r.scope as "natal")) {
    const usesYear = condReferences(rule.when, argsReferenceYear)
      || (rule.unless !== undefined && unlessIssues.length === 0 && condReferences(rule.unless, argsReferenceYear));
    if (rule.scope === "natal" && usesYear) out.push("scope 为 natal，但条件引用了大运 / 流年 / 流月（原局判定时取不到）");
    if (rule.scope !== "natal" && !condReferences(rule.when, argsReferenceYear)) out.push(`scope 为 ${rule.scope}，但 when 未涉及大运 / 流年（会逐年重复命中）`);
    if (rule.scope === "month" && !condReferences(rule.when, argsReferenceMonth)) out.push("scope 为 month，但 when 未涉及流月（会逐月重复命中）");
    if (rule.scope !== "month" && condReferences(rule.when, (p, a) => argsReferenceMonth(p, a, true))) {
      out.push(`scope 为 ${rule.scope}，但 when 引用了流月（只有 month 规则取得到）`);
    }
  }
  if (r.overrides !== undefined && !Array.isArray(r.overrides)) out.push("overrides 必须是数组");
  return out;
}

/** 规则表校验：返回有问题的规则及其问题清单（空数组 = 全表合法）。供载入时使用。 */
export function validateBaziRuleTable(table: BaziRuleTable): { ruleId: string; issuesZh: string[] }[] {
  const rules = Array.isArray(table?.rules) ? table.rules : [];
  const byId = new Map<string, BaziRule[]>();
  for (const r of rules) byId.set(r?.id, (byId.get(r?.id) ?? []).concat([r]));
  const out: { ruleId: string; issuesZh: string[] }[] = [];
  if (!Array.isArray(table?.rules)) out.push({ ruleId: "(table)", issuesZh: ["rules 必须是数组"] });
  if (typeof table?.version !== "string" || !table.version) out.push({ ruleId: "(table)", issuesZh: ["version 缺失"] });
  rules.forEach((rule, i) => {
    const issues = rule && typeof rule === "object" ? ruleIssues(rule) : ["规则必须是对象"];
    const id = typeof rule?.id === "string" ? rule.id : `(第 ${i + 1} 条)`;
    if ((byId.get(rule?.id)?.length ?? 0) > 1) issues.push("id 重复");
    for (const t of Array.isArray(rule?.overrides) ? rule.overrides : []) {
      const target = byId.get(t)?.[0];
      if (!target) issues.push(`overrides 指向不存在的规则 ${t}`);
      else if (target.lineage !== "supplementary") issues.push(`overrides 只能指向补充体系规则（${t} 为 ${target.lineage}）`);
      if (t === rule.id) issues.push("overrides 指向自己");
    }
    if (rule?.overrides?.length && rule.lineage !== "main") issues.push("只有主体系规则可以 overrides");
    const aid = rule?.anchor?.ruleId;
    if (typeof aid === "string") {
      const target = byId.get(aid)?.[0];
      if (!target) issues.push(`anchor.ruleId 指向不存在的规则 ${aid}`);
      else if (target.scope !== "natal") issues.push(`anchor.ruleId 须指向原局（natal）规则（${aid} 为 ${target.scope}）`);
    }
    if (issues.length) out.push({ ruleId: id, issuesZh: issues });
  });
  return out;
}

// ---------------- 求值 ----------------

type Tri = boolean | "unknown";

interface EvalOut {
  v: Tri;
  evidence: string[];
  unknownReasons: string[];
}

function evalCond(c: BaziCond, ctx: BaziFactContext): EvalOut {
  if ("pred" in c) {
    const d = (BAZI_PREDICATES as Record<string, BaziPredicateDef>)[c.pred];
    try {
      const args = d.schema.parse(c.args ?? {});
      const r = d.evaluate(ctx, args);
      return { v: r.ok, evidence: r.ok ? r.evidenceZh : [], unknownReasons: [] };
    } catch (e) {
      if (e instanceof BaziUndeterminedError) return { v: "unknown", evidence: [], unknownReasons: [`${c.pred}：${e.reasonZh}`] };
      throw e;
    }
  }
  if ("all" in c) {
    const rs = c.all.map((x) => evalCond(x, ctx));
    const v: Tri = rs.some((r) => r.v === false) ? false : rs.some((r) => r.v === "unknown") ? "unknown" : true;
    return { v, evidence: v === true ? rs.flatMap((r) => r.evidence) : [], unknownReasons: v === "unknown" ? rs.flatMap((r) => r.unknownReasons) : [] };
  }
  if ("any" in c) {
    const rs = c.any.map((x) => evalCond(x, ctx));
    const v: Tri = rs.some((r) => r.v === true) ? true : rs.some((r) => r.v === "unknown") ? "unknown" : false;
    return { v, evidence: v === true ? rs.filter((r) => r.v === true).flatMap((r) => r.evidence) : [], unknownReasons: v === "unknown" ? rs.flatMap((r) => r.unknownReasons) : [] };
  }
  const r = evalCond(c.not, ctx);
  const v: Tri = r.v === "unknown" ? "unknown" : !r.v;
  return { v, evidence: v === true ? [`不存在：${describeCond(c.not)}`] : [], unknownReasons: r.unknownReasons };
}

/** 条件的简短文字（给 not 的依据与调试用） */
export function describeCond(c: BaziCond): string {
  if ("pred" in c) return `${c.pred}(${JSON.stringify(c.args ?? {})})`;
  if ("all" in c) return `全部[${c.all.map(describeCond).join("；")}]`;
  if ("any" in c) return `任一[${c.any.map(describeCond).join("；")}]`;
  return `非[${describeCond(c.not)}]`;
}

function uniq(xs: string[]): string[] {
  return xs.filter((x, i) => xs.indexOf(x) === i);
}

/** 某条规则在某个上下文中的判定结果 */
function judge(rule: BaziRule, ctx: BaziFactContext): { hit: boolean; evidence: string[]; unknown?: string } {
  const w = evalCond(rule.when, ctx);
  if (w.v === false) return { hit: false, evidence: [] };
  if (w.v === "unknown") return { hit: false, evidence: [], unknown: `条件无法判定：${uniq(w.unknownReasons).join("；")}` };
  if (rule.unless) {
    const u = evalCond(rule.unless, ctx);
    if (u.v === true) return { hit: false, evidence: [] };
    if (u.v === "unknown") return { hit: false, evidence: [], unknown: `例外条件无法判定：${uniq(u.unknownReasons).join("；")}` };
  }
  return { hit: true, evidence: w.evidence };
}

// ---------------- 阶段门 ----------------

const POS_ZH: Record<string, string> = { year: "年", month: "月", day: "日", hour: "时", luck: "大运", annual: "流年", monthFlow: "流月" };

function natalPositioned(chart: BaziChart): PositionedPillar[] {
  return NATAL_POSITIONS.map((n) => ({ position: n, stem: chart.pillars[n].stem, branch: chart.pillars[n].branch }));
}

function charZh(c: { position: string; kind: "stem" | "branch"; char: string }): string {
  return `${POS_ZH[c.position] ?? c.position}${c.kind === "stem" ? "干" : "支"}${c.char}`;
}

/** 选原局字；判不了返回 null 与原因 */
function trySelect(chart: BaziChart, sel: BaziCharSelector | undefined): { chars: BaziNatalChar[] | null; whyZh?: string } {
  try {
    return { chars: selectNatalChars(chart, sel) };
  } catch (e) {
    if (e instanceof BaziUndeterminedError) return { chars: null, whyZh: e.reasonZh };
    throw e;
  }
}

/** 大运柱对一组原局字的到位与关系（同一步大运缓存） */
function luckTouches(chart: BaziChart, luck: { stem: Stem; branch: Branch; ganzhi: string }, targets: BaziNatalChar[], timing: TimingOptions | undefined): string[] {
  const layer: PositionedPillar = { position: "luck", stem: luck.stem, branch: luck.branch };
  const isT = (pos: string, kind: "stem" | "branch") => targets.some((t) => t.position === pos && t.kind === kind);
  const out: string[] = [];
  for (const a of detectArrivals(chart, layer, timing)) {
    if (a.grade === "hard" && isT(a.target.position, a.target.kind)) out.push(`大运${luck.ganzhi}${a.by.kind === "stem" ? "干" : "支"}${a.by.char}对${charZh(a.target)}到位（${a.kind}）`);
  }
  const rels = detectRelationsWithExternal(natalPositioned(chart), [layer], relationOptionsOf(structureOptionsOf(chart)));
  for (const r of rels.stems) {
    const other = r.members.find((m) => m.position !== "luck");
    if (other && r.members.some((m) => m.position === "luck") && isT(other.position, "stem")) out.push(`大运干${luck.stem}与${charZh({ position: other.position, kind: "stem", char: other.char })}${r.name}`);
  }
  for (const r of rels.branches) {
    if (!r.members.some((m) => m.position === "luck") || r.conditionStatus === "notMet") continue;
    const others = r.members.filter((m) => m.position !== "luck" && isT(m.position, "branch"));
    if (others.length) out.push(`大运支${luck.branch}与${others.map((m) => charZh({ position: m.position, kind: "branch", char: m.char })).join("、")}${r.name}${r.conditionStatus === "pending" ? "（条件待判）" : ""}`);
  }
  return uniq(out);
}

interface GradeOut {
  grade: "timing" | "clue";
  notes: string[];
  triggerChars?: string[];
}

function triggerTargetSel(rule: BaziRule): BaziCharSelector | undefined {
  return rule.trigger?.target ?? rule.anchor?.target;
}

function gradeOf(rule: BaziRule, ctx: BaziFactContext, natalHitIds: Set<string>, cache: Map<string, string[]>): GradeOut {
  const chart = ctx.chart;
  const notes: string[] = [];
  let triggerChars: string[] | undefined;
  const tsel = triggerTargetSel(rule);
  if (tsel || rule.trigger?.chars) {
    const sel = tsel ? trySelect(chart, tsel).chars ?? [] : [];
    triggerChars = sel.map((c) => charZh(c)).concat(rule.trigger?.chars ?? []);
  }
  if (!rule.anchor) return { grade: "clue", notes: ["无 anchor（不依附原局主题）"], triggerChars };
  const a = rule.anchor;
  if (a.ruleId !== undefined && !natalHitIds.has(a.ruleId)) return { grade: "clue", notes: [`anchor 原局规则 ${a.ruleId} 未命中`], triggerChars };
  const gateSel = a.target ?? rule.trigger?.target;
  let targets: BaziNatalChar[] | null = null;
  if (gateSel) {
    const s = trySelect(chart, gateSel);
    if (s.chars === null) return { grade: "clue", notes: [`anchor 目标字判不了：${s.whyZh}`], triggerChars };
    targets = s.chars;
    if (a.target && !targets.length) return { grade: "clue", notes: ["anchor 目标字在原局不存在"], triggerChars };
  }
  if (!targets || !targets.length) return { grade: "clue", notes: ["anchor 无目标字，阶段门无从判"], triggerChars };
  const lc = ctx.month ?? ctx.year;
  const luck = lc ? currentLuck(lc) : null;
  if (!luck) return { grade: "clue", notes: ["未起运（无大运）"], triggerChars };
  const key = `${luck.ganzhi}|${targets.map((t) => `${t.position}.${t.kind}`).join(",")}`;
  let touches = cache.get(key);
  if (!touches) {
    touches = luckTouches(chart, luck, targets, ctx.timing);
    cache.set(key, touches);
  }
  if (!touches.length) return { grade: "clue", notes: [`大运${luck.ganzhi}对 anchor 目标字（${targets.map(charZh).join("、")}）无到位、无关系`], triggerChars };
  notes.push(...touches);
  if (a.ruleId) notes.push(`anchor 原局规则 ${a.ruleId} 已命中`);
  return { grade: "timing", notes, triggerChars };
}

// ---------------- 匹配 ----------------

export const matchBaziRules: MatchBaziRules = (table, chart, years, topics, opts: BaziMatchOptions = {}): BaziMatchResult => {
  const hits: BaziRuleHit[] = [];
  const unevaluable: BaziMatchResult["unevaluable"] = [];
  const countered: NonNullable<BaziMatchResult["countered"]> = [];
  const wanted = new Set(topics);
  const statuses = opts.includeStatuses ?? DEFAULT_INCLUDED_STATUSES;
  const anchorIds = new Set<string>();
  for (const r of table.rules) if (r?.anchor?.ruleId) anchorIds.add(r.anchor.ruleId);
  const natalHitIds = new Set<string>();
  const gateCache = new Map<string, string[]>();

  const months: MonthContext[] = opts.months ?? (opts.monthYears ?? []).reduce<MonthContext[]>((acc, y) => acc.concat(getMonthsContext(chart, y)), []);
  const yearByNum = new Map<number, YearContext>();
  for (const y of years) yearByNum.set(y.year, y);
  const yearFor = (n: number): YearContext | undefined => {
    if (!yearByNum.has(n)) {
      try {
        yearByNum.set(n, getYearsContext(chart, { year: n })[0]);
      } catch {
        return undefined;
      }
    }
    return yearByNum.get(n);
  };

  const active = (rule: BaziRule) => statuses.includes(rule.status ?? "verified");
  const relevant = (rule: BaziRule) => rule.topic === "foundation" || wanted.has(rule.topic);
  // 原局规则先判（阶段门要用 anchor 规则的命中）；被 anchor 引用的原局规则即使不在 topics 内也判
  const ordered = table.rules.filter((r) => r?.scope === "natal").concat(table.rules.filter((r) => r?.scope !== "natal"));
  for (const rule of ordered) {
    const isAnchor = anchorIds.has(rule?.id);
    if (!relevant(rule) && !(isAnchor && rule.scope === "natal")) continue;
    if (!active(rule)) continue;
    const emit = relevant(rule);
    const issues = ruleIssues(rule);
    if (issues.length) {
      if (emit) unevaluable.push({ ruleId: rule.id, reasonZh: issues.join("；") });
      continue;
    }
    if (rule.gender && rule.gender !== chart.input.gender) continue;
    const unknowns = new Set<string>();
    const base = (year: number | null, evidence: string[]): BaziRuleHit => ({
      ruleId: rule.id, topic: rule.topic, lineage: rule.lineage, sensitivity: rule.sensitivity, scope: rule.scope,
      year, conclusionZh: rule.conclusionZh, ruleZh: rule.ruleZh, evidenceZh: evidence,
    });
    const settle = (ctx: BaziFactContext, hit: BaziRuleHit) => {
      let downgrade: string | null = null;
      if (rule.counter) {
        const c = evalCond(rule.counter, ctx);
        if (c.v === true) {
          countered.push({ ruleId: rule.id, year: hit.year, ...(hit.month ? { monthNo: hit.month.monthNo } : {}), evidenceZh: c.evidence });
          return;
        }
        if (c.v === "unknown") downgrade = `反证条件无法判定：${uniq(c.unknownReasons).join("；")}`;
      }
      if (rule.scope === "natal") {
        natalHitIds.add(rule.id);
        if (emit) hits.push(hit);
        return;
      }
      const g = gradeOf(rule, ctx, natalHitIds, gateCache);
      const lc = ctx.month ?? ctx.year;
      const luck = lc ? currentLuck(lc) : null;
      hit.grade = downgrade ? "clue" : g.grade;
      hit.gradeNoteZh = downgrade ? g.notes.concat([downgrade]) : g.notes;
      if (luck) hit.luckGanzhi = luck.ganzhi;
      if (g.triggerChars?.length) hit.triggerChars = g.triggerChars;
      hits.push(hit);
    };
    if (rule.scope === "natal") {
      const ctx: BaziFactContext = { chart, timing: opts.timing };
      const j = judge(rule, ctx);
      if (j.hit) settle(ctx, base(null, j.evidence));
      if (j.unknown) unknowns.add(j.unknown);
    } else if (rule.scope === "month") {
      for (const m of months) {
        const ctx: BaziFactContext = { chart, year: yearFor(m.ganzhiYear), month: m, timing: opts.timing };
        const j = judge(rule, ctx);
        if (j.hit) {
          const h = base(m.ganzhiYear, j.evidence);
          h.month = { monthNo: m.monthNo, ganzhi: m.monthFlow.ganzhi, rangeZh: m.rangeLabel };
          settle(ctx, h);
        }
        if (j.unknown) unknowns.add(`${m.ganzhiYear} 年第 ${m.monthNo} 月（${m.monthFlow.ganzhi}）${j.unknown}`);
      }
    } else {
      for (const y of years) {
        const ctx: BaziFactContext = { chart, year: y, timing: opts.timing };
        const j = judge(rule, ctx);
        if (j.hit) settle(ctx, base(y.year, j.evidence));
        if (j.unknown) unknowns.add(`${y.year} 年${j.unknown}`);
      }
    }
    if (unknowns.size && emit) unevaluable.push({ ruleId: rule.id, reasonZh: Array.from(unknowns).join("；") });
  }
  // 主体系覆盖补充体系
  const byId = new Map(table.rules.map((r) => [r.id, r] as const));
  const drop = new Set<BaziRuleHit>();
  for (const h of hits) {
    if (h.lineage !== "main") continue;
    for (const t of byId.get(h.ruleId)?.overrides ?? []) {
      if (byId.get(t)?.lineage !== "supplementary") continue;
      for (const x of hits) {
        if (x.ruleId !== t) continue;
        if (h.year === null || (x.year === h.year && (!h.month || x.month?.monthNo === h.month.monthNo))) drop.add(x);
      }
    }
  }
  const result: BaziMatchResult = { tableVersion: table.version, hits: hits.filter((h) => !drop.has(h)), unevaluable };
  if (countered.length) result.countered = countered;
  if (opts.candidates !== false) {
    const co = typeof opts.candidates === "object" ? opts.candidates : {};
    result.timingCandidates = collectTimingCandidates(table, result, chart, { ...co, years: Array.from(yearByNum.values()), months, timing: opts.timing });
  }
  return result;
};

// ---------------- 应期候选 ----------------

/**
 * 互证用的主题星（1.5.0 起按课程视频改表）。每项可为十神（组）名 / 「日主」/ 「禄」，或带位置限定的 { star, positions }：
 * 只认原局该几柱上的字（如父母只取年、月柱上的财、印）。「禄」= 原局地支中的日主之禄（含作半禄的刃，见 luBranchesInChart）。
 * 流年（流月）天干十神「星透」只认不带位置限定的星（带位置限定的星指原局那几柱上的字，岁运之字不算）。
 * 来源见 {@link TOPIC_STAR_BASIS}。
 */
export const DEFAULT_TOPIC_STARS: Partial<Record<BaziRuleTopic, { male: BaziTopicStarSpec[]; female: BaziTopicStarSpec[] }>> = {
  relationship: { male: ["财", "官杀"], female: ["财", "官杀"] },
  wealth: { male: ["财"], female: ["财"] },
  career: { male: ["官杀", "印"], female: ["官杀", "印"] },
  health: {
    male: ["日主", "禄", { star: "比劫", positions: ["day", "hour"] }, { star: "印", positions: ["day", "hour"] }],
    female: ["日主", "禄", { star: "比劫", positions: ["day", "hour"] }, { star: "印", positions: ["day", "hour"] }],
  },
  elders: {
    male: [{ star: "财", positions: ["year", "month"] }, { star: "印", positions: ["year", "month"] }],
    female: [{ star: "财", positions: ["year", "month"] }, { star: "印", positions: ["year", "month"] }],
  },
  children: { male: ["官杀"], female: ["食伤"] },
  education: { male: ["印"], female: ["印"] },
};

/** 互证用的主题宫位（原局柱位，看其地支）；来源见 {@link TOPIC_STAR_BASIS} */
export const DEFAULT_TOPIC_PALACES: Partial<Record<BaziRuleTopic, Array<"year" | "month" | "day" | "hour">>> = {
  relationship: ["day"],
  children: ["hour"],
  elders: ["year", "month"],
  career: ["month"],
  education: ["month"],
  health: ["day", "hour"],
};

const EXT_PENDING = "外部来源，待视频确认";
/** 主题星宫各项的来源性质（video 写课号 / 规则 id；external-B 不写来源名） */
export const TOPIC_STAR_BASIS: Partial<Record<BaziRuleTopic, { stars: BaziBasis; palaces: BaziBasis }>> = {
  relationship: {
    stars: { source: "video", refs: ["L03", "v44-L03-r023", "v44-L03-r026"], pendingVideo: false, noteZh: "财星不论男女都代表感情；官杀既代表工作也代表感情（第 3 课）" },
    palaces: { source: "video", refs: ["L01", "L04"], pendingVideo: false, noteZh: "夫妻宫为日支（第 1、4 课）" },
  },
  wealth: {
    stars: { source: "video", refs: ["L01", "L05"], pendingVideo: false, noteZh: "财为用、做功得财（第 1、5 课）" },
    palaces: { source: "video", refs: [], pendingVideo: false, noteZh: "财不设宫位" },
  },
  career: {
    stars: { source: "video", refs: ["L03", "v44-L03-r097", "v44-L03-r026", "v44-L05-r042", "v44-L11-r070"], pendingVideo: false, noteZh: "印代表工作、单位；官杀代表工作（第 3、5、11 课）" },
    palaces: { source: "external-B", refs: [], pendingVideo: true, noteZh: `事业宫取月柱：${EXT_PENDING}` },
  },
  elders: {
    stars: { source: "video", refs: ["L11", "v44-L11-r001"], pendingVideo: false, noteZh: "年柱、月柱上的财代表父亲、印代表母亲（第 11 课），不分男女" },
    palaces: { source: "video", refs: ["L11"], pendingVideo: false, noteZh: "年月是父母的地方（第 11 课）" },
  },
  health: {
    stars: { source: "video", refs: ["L04", "v44-L04-r062", "L02"], pendingVideo: false, noteZh: "禄代表自身、身体、寿元（第 4 课）；家里（日时）的体代表自己的身体（第 2 课）" },
    palaces: { source: "video", refs: ["L02"], pendingVideo: false, noteZh: "家里（日、时）（第 2 课）" },
  },
  children: {
    stars: { source: "external-B", refs: [], pendingVideo: true, noteZh: `男命官杀、女命食伤为子女：${EXT_PENDING}（视频只讲了子女排序）` },
    palaces: { source: "external-B", refs: [], pendingVideo: true, noteZh: `子女宫取时柱：${EXT_PENDING}` },
  },
  education: {
    stars: { source: "external-B", refs: [], pendingVideo: true, noteZh: `学业看印：${EXT_PENDING}` },
    palaces: { source: "external-B", refs: [], pendingVideo: true, noteZh: `学业取月柱：${EXT_PENDING}` },
  },
};

function specOf(x: BaziTopicStarSpec): { star: string; positions?: readonly string[] } {
  return typeof x === "string" ? { star: x } : x;
}

/** 原局某字是否属主题星（按位置限定；「禄」看日主之禄支） */
export function natalCharIsTopicStar(chart: BaziChart, specs: readonly BaziTopicStarSpec[], c: Pick<BaziNatalChar, "position" | "kind" | "char" | "tenGod">, timing?: TimingOptions): boolean {
  return specs.some((x) => {
    const sp = specOf(x);
    if (sp.positions && sp.positions.indexOf(c.position) < 0) return false;
    if (sp.star === "禄") return c.kind === "branch" && dayLuInfo({ chart, timing }).some((l) => l.branch === c.char);
    return selMatches([sp.star], c.tenGod);
  });
}

/** 某主题在本盘的主题星（原局字）；缺省用 DEFAULT_TOPIC_STARS 与盘上性别 */
export function topicStarCharsOf(
  chart: BaziChart, topic: BaziRuleTopic,
  opts: { topicStars?: BaziTimingCandidateOptions["topicStars"]; timing?: TimingOptions } = {},
): BaziNatalChar[] {
  const s = { ...DEFAULT_TOPIC_STARS, ...(opts.topicStars ?? {}) }[topic];
  if (!s) return [];
  const specs = chart.input.gender === "female" ? s.female : s.male;
  return natalCharsOf(chart).filter((c) => natalCharIsTopicStar(chart, specs, c, opts.timing));
}

/** 十神（相对日主）是否属不带位置限定的主题星（用于流年 / 流月天干「星透」与库中所藏） */
function freeStarMatches(specs: readonly BaziTopicStarSpec[], god: TenGod | "日主"): boolean {
  return specs.some((x) => typeof x === "string" && x !== "禄" && selMatches([x], god));
}

/** 库中所藏十神是否属主题星：带位置限定的星须库在那几柱 */
function tombHoldsStar(specs: readonly BaziTopicStarSpec[], tombPos: string, god: TenGod): boolean {
  return specs.some((x) => {
    const sp = specOf(x);
    if (sp.star === "禄" || sp.star === "日主") return false;
    if (sp.positions && sp.positions.indexOf(tombPos) < 0) return false;
    return selMatches([sp.star], god);
  });
}

const PALACE_RELATIONS = ["sixClash", "sixCombine", "punishment", "triplePunishment", "harm"];
const DAY_KIND_ORDER = ["sameChar", "lu", "yuanshen", "clash", "combine"];

/** collectTimingCandidates 的选项 */
export interface CollectTimingOptions extends BaziTimingCandidateOptions {
  /** 已算好的流年上下文（缺省按需调 getYearsContext） */
  years?: YearContext[];
  /** 已算好的流月上下文（缺省按需调 getMonthsContext） */
  months?: MonthContext[];
  timing?: TimingOptions;
}

function pairIn<T>(a: T, b: T, list: ReadonlyArray<readonly [T, T, ...unknown[]]>): boolean {
  return list.some((x) => (x[0] === a && x[1] === b) || (x[0] === b && x[1] === a));
}

/**
 * 应期候选：对每个 grade = timing 的逐年 / 逐月命中下钻到月、日，并按结构层互证定 likelihood。纯函数。
 *
 * 1. 取月：逐年命中若规则声明了 trigger（目标字缺省取 anchor.target），取该年流月中对目标字有触发（到位 / 解除 / 合 / 冲 / 生，
 *    或流月干支为 trigger.chars 之一）的月；没有触发月则只出到年的候选。逐月命中直接取所在月。
 * 2. 取日：对每个取出的月，用 findTriggerDays 找触发日（到位类取 同字 / 禄 / 原身，合取合，冲取冲，解除取冲与合；
 *    「生」只到月），每个目标字只取最直接的一类，拼出 dayWhenZh（如「甲辰月庚日」）与 datesZh。
 * 3. 互证（同一主题同一年；到月的再加上该月）：四类结构层——
 *    星动 = 流年（流月）天干的十神属主题星，或流年（流月）对属主题星的原局字 hard 到位；
 *    宫动 = 流年（流月）地支与主题宫位（原局地支）冲 / 合 / 刑 / 害；
 *    岁运引动 = 流年（流月）解除相关原局字的「待」、填实相关虚透之干、或使相关墓库较上一层改变状态；
 *    原局结构响应 = 规则的 anchor.ruleId 原局规则命中。
 *    1.5.0 起另加两类（signalLayers 可关）：
 *    库动（tomb）= 流年（流月）冲刑开原局墓库（墓→库、闭→开、库被再开；或运岁之字出来使墓变库），且库中所藏属主题星
 *      或库字为相关原局字；这类变化不再重复记进岁运引动。力量不占优 / 判不了只降权（证据里注明），strict 模式下力量明显弱的不计；
 *    岁运互动（luckShift）= 交运当年或次年（起运年可能差一年而结论随之变时不计）。
 *    「相关原局字」= anchor / trigger 目标字 + 属主题星的原局字。≥ 2 类 → most，否则 possible。
 * 4. 每个主题「最可能」的年份最多 maxMostYearsPerTopic（缺省 3）个：按层数、候选数、年份先后取前几个，其余降为 possible。
 * 结果按 年、月、likelihood（most 在前）、规则 id 排序；同一规则同一步大运的重复年带 luckGanzhi 供下游合并。
 */
export function collectTimingCandidates(table: BaziRuleTable, result: BaziMatchResult, chart: BaziChart, opts: CollectTimingOptions = {}): BaziTimingCandidate[] {
  const rules = new Map(table.rules.map((r) => [r.id, r] as const));
  const gender = chart.input.gender;
  const stars = { ...DEFAULT_TOPIC_STARS, ...(opts.topicStars ?? {}) };
  const palaces = { ...DEFAULT_TOPIC_PALACES, ...(opts.topicPalaces ?? {}) };
  const natalHit = new Set(result.hits.filter((h) => h.year === null).map((h) => h.ruleId));
  const allNatal = natalCharsOf(chart);
  const dm = chart.dayMaster.stem;

  const yearMap = new Map<number, YearContext>();
  for (const y of opts.years ?? []) yearMap.set(y.year, y);
  const yearCtx = (n: number): YearContext | null => {
    if (!yearMap.has(n)) {
      try {
        yearMap.set(n, getYearsContext(chart, { year: n })[0]);
      } catch {
        return null;
      }
    }
    return yearMap.get(n) ?? null;
  };
  const monthMap = new Map<number, MonthContext[]>();
  for (const m of opts.months ?? []) monthMap.set(m.ganzhiYear, (monthMap.get(m.ganzhiYear) ?? []).concat([m]));
  const monthsOfYear = (n: number): MonthContext[] => {
    const have = monthMap.get(n);
    if (have && have.length === 12) return have;
    try {
      const ms = getMonthsContext(chart, n);
      monthMap.set(n, ms);
      return ms;
    } catch {
      return have ?? [];
    }
  };

  const starsOf = (topic: BaziRuleTopic): BaziTopicStarSpec[] => {
    const s = stars[topic];
    return s ? (gender === "female" ? s.female : s.male) : [];
  };
  const select = (sel: BaziCharSelector | undefined): BaziNatalChar[] => (sel ? trySelect(chart, sel).chars ?? [] : []);
  const sameChar = (a: { position: string; kind: string }, b: { position: string; kind: string }) => a.position === b.position && a.kind === b.kind;

  interface Draft {
    hit: BaziRuleHit;
    rule: BaziRule;
    topic: BaziRuleTopic;
    month: MonthContext | null;
    monthEvidence: string[];
    dayWhenZh?: string;
    datesZh?: string[];
    natalLayer: boolean;
    relevant: BaziNatalChar[];
  }
  const drafts: Draft[] = [];

  // 1–2：取月、取日
  for (const hit of result.hits) {
    if (hit.grade !== "timing" || hit.year === null) continue;
    const rule = rules.get(hit.ruleId);
    if (!rule) continue;
    const topic: BaziRuleTopic = rule.eventTopic ?? rule.topic;
    const trig = rule.trigger;
    const tsel = triggerTargetSel(rule);
    const targets = select(tsel);
    const starChars = allNatal.filter((c) => natalCharIsTopicStar(chart, starsOf(topic), c, opts.timing));
    const relevant = targets.concat(select(rule.anchor?.target)).concat(starChars).filter((c, i, xs) => xs.findIndex((x) => sameChar(x, c)) === i);
    const natalLayer = !!rule.anchor?.ruleId && natalHit.has(rule.anchor.ruleId);
    const mk = (month: MonthContext | null, monthEvidence: string[]): Draft => ({ hit, rule, topic, month, monthEvidence, natalLayer, relevant });
    const drill = (d: Draft) => {
      if (!d.month || !trig) return d;
      const days = triggerDays(chart, d.month, trig, targets, opts.timing);
      if (days.groups.length) {
        d.dayWhenZh = uniq(days.groups.map((g) => g.whenZh)).join("、");
        d.datesZh = days.dates;
      }
      return d;
    };
    if (hit.month) {
      const m = monthsOfYear(hit.year).find((x) => x.monthNo === hit.month!.monthNo) ?? null;
      drafts.push(drill(mk(m, [])));
      continue;
    }
    if (!trig) {
      drafts.push(mk(null, []));
      continue;
    }
    const picked: Draft[] = [];
    for (const m of monthsOfYear(hit.year)) {
      const ev = monthTrigger(chart, m, trig, targets, opts.timing);
      if (ev.length) picked.push(drill(mk(m, ev)));
    }
    if (picked.length) for (const d of picked) drafts.push(d);
    else drafts.push(mk(null, ["本年流月未见触发字到位或解除"]));
  }

  // 3：结构层
  const useTomb = opts.signalLayers?.tomb !== false;
  const useLuckShift = opts.signalLayers?.luckShift !== false;
  const natalPillars = natalPillarsOf(chart);
  const tombOpts = structureOptionsOf(chart).tomb;
  const signalCache = new Map<string, TimingSignal[]>();
  const flowSignals = (year: number, month: MonthContext | null): TimingSignal[] => {
    const key = `${year}|${month ? month.monthNo : 0}`;
    const hitS = signalCache.get(key);
    if (hitS) return hitS;
    const y = yearCtx(year);
    const luckP = month ? currentLuck(month) : y ? currentLuck(y) : null;
    const ann = month ? month.annual : y ? y.annual : annualPillar(year, dm);
    const out = detectTimingSignals({
      natal: natalPillars,
      luck: luckP ? { position: "luck", stem: luckP.stem, branch: luckP.branch } : null,
      annual: { position: "annual", stem: ann.stem, branch: ann.branch },
      monthFlow: month ? { position: "monthFlow", stem: month.monthFlow.stem, branch: month.monthFlow.branch } : null,
      dayMaster: dm, tomb: tombOpts,
    }, { openRequiresForce: opts.tombOpenForce ?? "downgrade" });
    signalCache.set(key, out);
    return out;
  };
  const layerCache = new Map<string, { layers: BaziTimingLayer[]; ev: string[] }>();
  const relevantByGroup = new Map<string, BaziNatalChar[]>();
  for (const d of drafts) {
    const k = `${d.topic}|${d.hit.year}`;
    const cur = relevantByGroup.get(k) ?? [];
    relevantByGroup.set(k, cur.concat(d.relevant.filter((c) => !cur.some((x) => sameChar(x, c)))));
  }
  const structLayers = (topic: BaziRuleTopic, year: number, month: MonthContext | null): { layers: BaziTimingLayer[]; ev: string[] } => {
    const key = `${topic}|${year}|${month ? month.monthNo : 0}`;
    const hitCache = layerCache.get(key);
    if (hitCache) return hitCache;
    const rel = relevantByGroup.get(`${topic}|${year}`) ?? [];
    const isRel = (r: { position: string; kind: string }) => rel.some((c) => sameChar(c, r));
    const st = starsOf(topic);
    const layers: BaziTimingLayer[] = [];
    const ev: string[] = [];
    const y = yearCtx(year);
    const pos = month ? "monthFlow" : "annual";
    const pillar = month ? month.monthFlow : y ? y.annual : annualPillar(year, dm);
    const lc: { relations: YearContext["relations"]; pendingRelease: YearContext["pendingRelease"]; fillVirtual: YearContext["fillVirtual"]; tombStates: YearContext["tombStates"] } | null = month ?? y;
    const label = month ? `流月${pillar.ganzhi}` : `流年${pillar.ganzhi}`;
    // 星动
    const starEv: string[] = [];
    if (st.length) {
      const g = pillar.stemTenGod;
      if (g !== "日主" && freeStarMatches(st, g)) starEv.push(`${label}天干${pillar.stem}为${g}（星透）`);
      for (const a of detectArrivals(chart, { position: pos, stem: pillar.stem, branch: pillar.branch }, opts.timing)) {
        if (a.grade === "hard" && natalCharIsTopicStar(chart, st, a.target, opts.timing)) starEv.push(`${label}对${charZh(a.target)}（${a.target.tenGod}）到位（${a.kind}）`);
      }
    }
    if (starEv.length) { layers.push("star"); ev.push(...uniq(starEv)); }
    // 宫动
    const pal = palaces[topic] ?? [];
    const palEv: string[] = [];
    if (lc && pal.length) {
      for (const r of lc.relations.branches) {
        if (!PALACE_RELATIONS.includes(r.type) || !r.members.some((m) => m.position === pos)) continue;
        const hitPal = r.members.filter((m) => (pal as string[]).includes(m.position));
        if (hitPal.length) palEv.push(`${label}支${pillar.branch}与${hitPal.map((m) => charZh({ position: m.position, kind: "branch", char: m.char })).join("、")}（宫）${r.name}`);
      }
    }
    if (palEv.length) { layers.push("palace"); ev.push(...uniq(palEv)); }
    // 库动（1.5.0）：本层冲刑开原局墓库（或墓因运岁之字出来变库），库中所藏属主题星或库字为相关原局字
    const tombEv: string[] = [];
    const openedHere = new Set<string>();
    if (useTomb && lc) {
      for (const sg of flowSignals(year, month)) {
        const o = sg.tombOpening;
        if (sg.id !== "tombOpen" || !o) continue;
        const holds = o.contents.some((h) => tombHoldsStar(st, o.tomb.position, h.tenGod)) || isRel({ position: o.tomb.position, kind: "branch" });
        if (!holds) continue;
        openedHere.add(`${o.tomb.position}|${o.tomb.branch}`);
        tombEv.push(sg.evidenceZh + (o.downgraded ? "（力量不占优或判不了，降权）" : ""));
      }
    }
    if (tombEv.length) { layers.push("tomb"); ev.push(...uniq(tombEv)); }
    // 岁运互动（1.5.0）：交运当年或次年（只看年）
    if (useLuckShift && !month) {
      const w = luckTransitionWindow(chart, year, ["current", "next"], { timing: opts.timing });
      if (w.state === true) {
        const c = w.checks.find((x) => x.state === true)!;
        layers.push("luckShift");
        ev.push(`${c.which === "current" ? "交运当年" : "交运次年"}（${c.year} 年交入${c.ganzhi ?? ""}运${c.basis === "precise" ? "" : "，按公历年近似"}）`);
      }
    }
    // 岁运引动
    const stirEv: string[] = [];
    if (lc) {
      for (const r of lc.pendingRelease) if (r.by.position === pos && isRel(r.target)) stirEv.push(`${label}解除${charZh(r.target)}（${r.kind} → ${r.relation}）`);
      for (const f of lc.fillVirtual) if (f.type === "fill" && f.by.position === pos && isRel({ position: f.stemPosition, kind: "stem" })) stirEv.push(`${label}填实${POS_ZH[f.stemPosition] ?? f.stemPosition}干${f.stem}`);
      const snaps = lc.tombStates;
      const li = snaps.findIndex((s) => s.layer === pos);
      if (li > 0) {
        for (const t of snaps[li].tombs) {
          const prev = snaps[li - 1].tombs.find((x) => x.position === t.position && x.branch === t.branch);
          if ((prev?.state ?? "idle") === t.state) continue;
          if (openedHere.has(`${String(t.position)}|${t.branch}`)) continue;
          const holds = t.hiddenStems.some((h) => h.tenGod && tombHoldsStar(st, String(t.position), h.tenGod))
            || t.entrants.some((e) => e.effective && isRel(e))
            || isRel({ position: String(t.position), kind: "branch" });
          if (holds) stirEv.push(`${POS_ZH[String(t.position)] ?? t.position}支${t.branch}库：${prev?.state ?? "idle"} → ${t.state}`);
        }
      }
    }
    if (stirEv.length) { layers.push("stir"); ev.push(...uniq(stirEv)); }
    const out = { layers, ev };
    layerCache.set(key, out);
    return out;
  };

  const groupNatal = new Map<string, boolean>();
  for (const d of drafts) {
    const k = `${d.topic}|${d.hit.year}`;
    groupNatal.set(k, (groupNatal.get(k) ?? false) || d.natalLayer);
  }
  const ORDER: BaziTimingLayer[] = ["star", "palace", "tomb", "luckShift", "stir", "natal"];
  const cands: BaziTimingCandidate[] = drafts.map((d) => {
    const year = d.hit.year!;
    const y = yearCtx(year);
    const ys = structLayers(d.topic, year, null);
    const ms = d.month ? structLayers(d.topic, year, d.month) : { layers: [] as BaziTimingLayer[], ev: [] as string[] };
    const set = ys.layers.concat(ms.layers);
    if (groupNatal.get(`${d.topic}|${year}`)) set.push("natal");
    const layers = ORDER.filter((l) => set.includes(l));
    const evidenceZh = d.hit.evidenceZh.concat(d.monthEvidence, ys.ev, ms.ev, d.natalLayer ? [`原局规则 ${d.rule.anchor!.ruleId} 命中`] : []);
    const c: BaziTimingCandidate = {
      ruleId: d.rule.id, topic: d.topic, year,
      yearGanzhi: (y ? y.annual : annualPillar(year, dm)).ganzhi,
      likelihood: layers.length >= 2 ? "most" : "possible",
      layers, evidenceZh: uniq(evidenceZh), sensitivity: d.rule.sensitivity,
    };
    if (d.hit.luckGanzhi) c.luckGanzhi = d.hit.luckGanzhi;
    if (d.month) {
      c.monthNo = d.month.monthNo;
      c.monthGanzhi = d.month.monthFlow.ganzhi;
      c.monthRangeZh = d.month.rangeLabel;
    }
    if (d.dayWhenZh) c.dayWhenZh = d.dayWhenZh;
    if (d.datesZh) c.datesZh = d.datesZh;
    if (d.rule.eventZh) c.eventZh = d.rule.eventZh;
    return c;
  });

  // 4：每主题最可能年份上限
  const cap = opts.maxMostYearsPerTopic ?? 3;
  const byTopic = new Map<string, Map<number, BaziTimingCandidate[]>>();
  for (const c of cands) {
    if (c.likelihood !== "most") continue;
    const t = byTopic.get(c.topic) ?? new Map<number, BaziTimingCandidate[]>();
    t.set(c.year, (t.get(c.year) ?? []).concat([c]));
    byTopic.set(c.topic, t);
  }
  byTopic.forEach((ys) => {
    const ranked = Array.from(ys.keys()).sort((a, b) => {
      const la = Math.max(...ys.get(a)!.map((c) => c.layers.length));
      const lb = Math.max(...ys.get(b)!.map((c) => c.layers.length));
      return lb - la || ys.get(b)!.length - ys.get(a)!.length || a - b;
    });
    ranked.slice(cap).forEach((yr) => {
      for (const c of ys.get(yr)!) {
        c.likelihood = "possible";
        c.evidenceZh.push(`超出每主题「最可能」年份上限（${cap}），降为 possible`);
      }
    });
  });
  const rank = (c: BaziTimingCandidate) => (c.likelihood === "most" ? 0 : 1);
  return cands.sort((a, b) => a.year - b.year || (a.monthNo ?? 0) - (b.monthNo ?? 0) || rank(a) - rank(b) || (a.ruleId < b.ruleId ? -1 : a.ruleId > b.ruleId ? 1 : 0));
}

/** 流月对触发目标的作用（非空 = 本月触发） */
/** trigger.via 缺省：给了 chars / tenGods 时只认它们（不另加到位 / 解除），否则 arrive + release */
function viaOf(trig: NonNullable<BaziRule["trigger"]>): string[] {
  return trig.via ?? (trig.chars || trig.tenGods ? [] : ["arrive", "release"]);
}

function monthTrigger(chart: BaziChart, m: MonthContext, trig: NonNullable<BaziRule["trigger"]>, targets: BaziNatalChar[], timing: TimingOptions | undefined): string[] {
  const via = viaOf(trig);
  const f = m.monthFlow;
  const label = `流月${f.ganzhi}`;
  const isT = (r: { position: string; kind: string }) => targets.some((t) => t.position === r.position && t.kind === r.kind);
  const out: string[] = [];
  if (via.includes("arrive")) {
    const kinds = trig.arrivalKinds ?? ["sameChar", "lu", "yuanshen"];
    for (const a of detectArrivals(chart, { position: "monthFlow", stem: f.stem, branch: f.branch }, timing)) {
      if (kinds.includes(a.kind) && (trig.hardOnly === false || a.grade === "hard") && isT(a.target)) out.push(`${label}对${charZh(a.target)}到位（${a.kind}）`);
    }
  }
  if (via.includes("release")) {
    for (const r of m.pendingRelease) if (r.by.position === "monthFlow" && isT(r.target)) out.push(`${label}解除${charZh(r.target)}的${r.kind}（${r.relation}）`);
  }
  for (const t of targets) {
    if (via.includes("combine")) {
      if (t.kind === "stem" && pairIn(t.char as Stem, f.stem, STEM_COMBINES)) out.push(`${label}干${f.stem}合${charZh(t)}`);
      if (t.kind === "branch" && pairIn(t.char as Branch, f.branch, BRANCH_SIX_COMBINES)) out.push(`${label}支${f.branch}合${charZh(t)}`);
    }
    if (via.includes("clash")) {
      if (t.kind === "stem" && pairIn(t.char as Stem, f.stem, STEM_CLASHES)) out.push(`${label}干${f.stem}冲${charZh(t)}`);
      if (t.kind === "branch" && pairIn(t.char as Branch, f.branch, BRANCH_CLASHES)) out.push(`${label}支${f.branch}冲${charZh(t)}`);
    }
    if (via.includes("generate")) {
      if (generates(f.stemElement, t.element)) out.push(`${label}干${f.stem}（${f.stemElement}）生${charZh(t)}`);
      if (generates(f.branchElement, t.element)) out.push(`${label}支${f.branch}（${f.branchElement}）生${charZh(t)}`);
    }
  }
  for (const c of trig.chars ?? []) if (c === f.stem || c === f.branch) out.push(`${label}见触发字${c}`);
  if (trig.tenGods) {
    const bg = f.hiddenStems[0].tenGod;
    if (f.stemTenGod !== "日主" && selMatches(trig.tenGods, f.stemTenGod)) out.push(`${label}天干${f.stem}为${f.stemTenGod}`);
    if (selMatches(trig.tenGods, bg)) out.push(`${label}地支${f.branch}本气为${bg}`);
  }
  return uniq(out);
}

/** 某月的触发日：每个目标字只取最直接的一类（同字 > 禄 > 原身 > 冲 > 合） */
function triggerDays(chart: BaziChart, m: MonthContext, trig: NonNullable<BaziRule["trigger"]>, targets: BaziNatalChar[], timing: TimingOptions | undefined): { groups: TriggerDayGroup[]; dates: string[] } {
  const via = viaOf(trig);
  const kinds: string[] = [];
  if (via.includes("arrive")) kinds.push("sameChar", "lu", "yuanshen");
  if (via.includes("clash") || via.includes("release")) kinds.push("clash");
  if (via.includes("combine") || via.includes("release")) kinds.push("combine");
  const groups: TriggerDayGroup[] = [];
  const pickBest = (gs: TriggerDayGroup[]) => {
    const ok = gs.filter((g) => kinds.includes(g.kind));
    if (!ok.length) return;
    const best = Math.min(...ok.map((g) => DAY_KIND_ORDER.indexOf(g.kind)));
    for (const g of ok) if (DAY_KIND_ORDER.indexOf(g.kind) === best) groups.push(g);
  };
  if (kinds.length) for (const t of targets) pickBest(findTriggerDays(chart, m.ganzhiYear, m.monthNo, { position: t.position, kind: t.kind }, timing));
  if (trig.chars?.length) {
    for (const g of findTriggerDays(chart, m.ganzhiYear, m.monthNo, { chars: trig.chars }, timing)) if (g.kind === "sameChar") groups.push(g);
  }
  if (trig.tenGods) {
    const gz = m.monthFlow.ganzhi;
    for (const d of getDaysOfMonth(chart, m.ganzhiYear, m.monthNo)) {
      if (!selMatches(trig.tenGods, d.stemTenGod)) continue;
      let g = groups.find((x) => x.by.char === d.stem && x.kind === "sameChar" && x.target.position === null);
      if (!g) {
        g = { target: { char: d.stem, kind: "stem", position: null }, kind: "sameChar", by: { kind: "stem", char: d.stem }, whenZh: `${gz}月${d.stem}日`, datesZh: [], dates: [], boundaryDatesZh: [], basis: { source: "external", noteZh: "日干十神触发（规则层）" } };
        groups.push(g);
      }
      g.datesZh.push(d.label);
      g.dates.push(d.date);
    }
  }
  const all: Array<{ y: number; m: number; d: number; zh: string }> = [];
  for (const g of groups) g.dates.forEach((d, i) => { if (!all.some((x) => x.zh === g.datesZh[i])) all.push({ y: d.year, m: d.month, d: d.day, zh: g.datesZh[i] }); });
  all.sort((a, b) => a.y - b.y || a.m - b.m || a.d - b.d);
  return { groups, dates: all.map((x) => x.zh) };
}
