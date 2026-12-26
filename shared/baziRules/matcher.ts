/**
 * 规则匹配器（实现 types.ts 的 MatchBaziRules）、规则表校验，以及应期候选的下钻（collectTimingCandidates）。
 *
 * - natal 规则判一次；luck / annual 规则对传入的每一年各判一次；month 规则对选项给出的每个流月各判一次（不给不判月）。
 * - 条件按三值逻辑（成立 / 不成立 / 无法判定）求值：谓词抛 BaziUndeterminedError 为「无法判定」，
 *   all / any / not 按 Kleene 规则传播。when 不成立 → 不成立；否则先判 unless：unless 成立 → 不成立（即使 when 判不了）；
 *   when 判不了、或 when 成立而 unless 判不了 → 规则进 unevaluable。
 * - counter（反证）在命中后再判：成立则撤销该命中（进 countered），无法判定则命中降级（downgraded = true）：
 *   逐年 / 逐月命中降为线索；原局命中照样列出但不作阶段门的 anchor（挂在它上面的逐年 / 逐月命中一律记线索）。
 * - 用到未登记谓词或参数不合法的规则进 unevaluable（带原因），不算命中也不静默丢弃；
 *   谓词运行时抛出普通错误只影响该规则在该年（月）的判定（进 unevaluable，带错误信息），不影响其他规则。
 * - 规则条件在首次使用时解析并缓存（按规则对象；prepareBaziRuleTable 可在载入时预热），求值时不再重复做参数校验。
 * - 治理状态：status 为 caseOnly / disputed 的规则默认不参与（includeStatuses 可放开，供考题台对比）。
 * - 主体系规则命中时剔除它 overrides 的补充规则命中：主体系 natal 命中剔除目标的全部命中（原局命中在判逐年规则之前剔除，
 *   被剔除的原局命中也不再作 anchor）；主体系逐年命中只剔除目标在同一年的命中；逐月命中只剔除同一年同一月的命中。
 * - 按 topics 过滤；foundation 规则总是参与。规则限定性别而与命主不符的，直接跳过（不算 unevaluable）。
 *   被 anchor 引用的原局规则即使主题不在 topics 内也会判（只用于阶段门与互证，不进 hits）。
 * - 逐月判定时，流年层的关系（大运 / 流年与原局）按当月所行大运重算，与 pillarAt("luck") 同一步大运（交运年交运前的月份）。
 * - 计算层选项 yearBoundary 只支持 lichun（流年交接点主体系未讲，缺省立春）；给 dongzhi / gregorian 直接报错。
 *
 * 阶段门（逐年 / 逐月命中的分级 grade）：
 * - 不带 anchor 的逐年 / 逐月规则一律记 clue（没有原局主题可依附）；
 * - 带 anchor 的：anchor 成立（anchor.ruleId 的原局规则已命中且未降级、未被覆盖；anchor.target 在原局选得出字；两者都给则都须成立），
 *   且当年（当月）所行大运对 anchor 目标字（anchor.target，缺省 trigger.target）有 hard 到位、或与之构成明确关系 → timing；否则 clue。
 *   明确关系（保守取法）：天干五合、天干相冲；地支六合、六冲、刑（含三刑，不含自刑——同字已按到位计）、害（穿）。
 *   天干相克、半合 / 拱合 / 三合 / 三会、破不算；条件待判（pending）的关系按判不了计，不算引动。线索不出年份断语。
 *   大运只看当令的那一半（1.6.0 起，引擎 luckPartsInEffect）：分运时前五年只看运干（到位与天干关系）、后五年只看运支（到位与地支关系），
 *   干转支的那一年两半各管一段、两半都看（无交运时刻时切换点不定，同样两半都看）；统看档两半都看。
 */
import { crossYearTransitionZh } from "../bazi/transitionText";
import {
  BRANCH_CLASHES, BRANCH_SIX_COMBINES, STEM_CLASHES, STEM_COMBINES, annualPillar, detectArrivals, detectExtrasWithExternal,
  detectRelationsWithExternal, detectTimingSignals, findTriggerDays, generates, getDaysOfMonth, getMonthsContext, getYearsContext,
  MONTH_AS_LUCK_STEP, isTaiSuiMinor, luckPartsInEffect, luckTransitionWindow, luckTransitionZh, DEFAULT_LUCK_TRANSITION_YEARS, natalPillarsOf, normalizeExtrasOptions, relationOptionsOf, structureOptionsOf,
  type BaziBasis, type BaziChart, type Branch, type MonthContext, type PositionedPillar, type Stem, type TenGod, type TimingOptions,
  type TimingSignal, type TriggerDayGroup, type YearContext,
} from "../bazi";
import {
  BAZI_PREDICATES, BaziUndeterminedError, NATAL_POSITIONS, RELATIONSHIP_ONLY_PREDICATES, VOID_AS_RULE_BASIS, argsReferenceMonth, argsReferenceYear, charSelectorSchema, currentLuck, luckLayersAt,
  dayLuInfo, natalCharsOf, selMatches, selectNatalChars, type BaziNatalChar, type BaziPredicateDef,
} from "./predicates";
import type {
  BaziCharSelector, BaziCond, BaziFactContext, BaziHitMonth, BaziLuckHalf, BaziMatchOptions, BaziMatchResult, BaziRule, BaziRuleHit, BaziRuleStatus,
  BaziRuleTable, BaziRuleTopic, BaziTimingCandidate, BaziTimingCandidateOptions, BaziTimingLayer, BaziTopicStarSpec, MatchBaziRules,
} from "./types";
import { BAZI_TOPICS } from "../baziDiagnosis";
import { z } from "zod";

const RULE_TOPICS: readonly BaziRuleTopic[] = (BAZI_TOPICS as readonly BaziRuleTopic[]).concat(["foundation", "timing", "education", "other"]);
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

/** 计算层选项检查：yearBoundary 只支持 lichun（流月、流年上下文都按立春为界算，别的交接点会被静默忽略） */
function assertTimingOptions(timing: TimingOptions | undefined): void {
  const yb = timing?.yearBoundary;
  if (yb !== undefined && yb !== "lichun") {
    throw new Error(`计算层选项 yearBoundary = ${String(yb)} 不受支持：规则层的流年、流月上下文按立春为界（流年交接点主体系未讲，缺省立春）`);
  }
}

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
    return xs.reduce<string[]>((acc, x, i) => acc.concat(validateBaziCond(x, `${path}.${k}[${i}]`)), []);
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

function ageRangeIssues(v: unknown): string[] {
  if (!v || typeof v !== "object" || Array.isArray(v)) return ["ageRange 须为对象 { min?, max? }"];
  const o = v as Record<string, unknown>;
  const out: string[] = [];
  const keys = Object.keys(o);
  for (let i = 0; i < keys.length; i++) if (keys[i] !== "min" && keys[i] !== "max") out.push(`ageRange 含未知字段：${keys[i]}`);
  const ok = (x: unknown) => typeof x === "number" && Number.isInteger(x) && x >= 0 && x <= 150;
  if (o.min === undefined && o.max === undefined) out.push("ageRange 至少要有 min 或 max");
  if (o.min !== undefined && !ok(o.min)) out.push(`ageRange.min 须为 0–150 的整数：${String(o.min)}`);
  if (o.max !== undefined && !ok(o.max)) out.push(`ageRange.max 须为 0–150 的整数：${String(o.max)}`);
  if (ok(o.min) && ok(o.max) && (o.min as number) > (o.max as number)) out.push(`ageRange.min（${String(o.min)}）大于 max（${String(o.max)}）`);
  return out;
}

/** 命主在干支年 year 的年龄（周岁近似 = year − 出生公历年；见 BaziRule.ageRange）；盘上没有出生公历年（如只给四柱）时为 null */
export function baziAgeInYear(chart: BaziChart, year: number): number | null {
  const by = chart.input?.gregorian?.year;
  return typeof by === "number" && Number.isFinite(by) ? year - by : null;
}

/** 规则的 ageRange 是否放行该年（原局规则、无 ageRange 一律放行） */
export function ruleAgeAllows(rule: BaziRule, chart: BaziChart, year: number | null): boolean {
  const r = rule.ageRange;
  if (!r || rule.scope === "natal" || year === null) return true;
  const age = baziAgeInYear(chart, year);
  if (age === null) return true;
  if (typeof r.min === "number" && age < r.min) return false;
  if (typeof r.max === "number" && age > r.max) return false;
  return true;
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
  if (r.ageRange !== undefined) out.push(...ageRangeIssues(r.ageRange));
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
  let anchorTarget = false;
  if (r.anchor !== undefined) {
    const a = anchorSchema.safeParse(r.anchor);
    if (!a.success) out.push(...a.error.issues.map((i) => `anchor 不合法 ${i.path.join(".") || "(anchor)"}：${i.message}`));
    else anchorTarget = a.data.target !== undefined;
    if (r.scope === "natal") out.push("natal 规则不用 anchor（anchor 只给逐年 / 逐月规则）");
  }
  if (r.trigger !== undefined) {
    const t = triggerSchema.safeParse(r.trigger);
    if (!t.success) out.push(...t.error.issues.map((i) => `trigger 不合法 ${i.path.join(".") || "(trigger)"}：${i.message}`));
    else if (!t.data.target && !t.data.chars && !t.data.tenGods && !anchorTarget) {
      out.push("trigger 无从触发：没有 target / chars / tenGods，anchor 也没有 target（缺省目标字）");
    }
    if (r.scope === "natal") out.push("natal 规则不用 trigger");
  }
  if (SCOPES.includes(r.scope as "natal")) {
    // 作用层检查：when / unless / counter 都看（各自合法时）
    const conds: Array<{ name: string; c: BaziCond }> = [];
    if (whenIssues.length === 0) conds.push({ name: "when", c: rule.when });
    if (rule.unless !== undefined && unlessIssues.length === 0) conds.push({ name: "unless", c: rule.unless });
    if (rule.counter !== undefined && counterIssues.length === 0) conds.push({ name: "counter", c: rule.counter });
    if (rule.scope === "natal") {
      for (const x of conds) if (condReferences(x.c, argsReferenceYear)) out.push(`scope 为 natal，但 ${x.name} 引用了大运 / 流年 / 流月（原局判定时取不到）`);
    } else {
      for (const x of conds) {
        if (rule.scope !== "month" && condReferences(x.c, (p, a) => argsReferenceMonth(p, a, true))) {
          out.push(`scope 为 ${rule.scope}，但 ${x.name} 引用了流月（只有 month 规则取得到）`);
        }
      }
      if (whenIssues.length === 0) {
        if (!condReferences(rule.when, argsReferenceYear)) out.push(`scope 为 ${rule.scope}，但 when 未涉及大运 / 流年（会逐年重复命中）`);
        if (rule.scope === "month" && !condReferences(rule.when, argsReferenceMonth)) out.push("scope 为 month，但 when 未涉及流月（会逐月重复命中）");
      }
    }
  }
  if (r.overrides !== undefined && !Array.isArray(r.overrides)) out.push("overrides 必须是数组");
  // 暗桃花只供感情类规则（站长 2026-12-04 定案）
  if (whenIssues.length === 0 && r.topic !== "relationship" && r.eventTopic !== "relationship") {
    const cs = [rule.when, rule.unless, rule.counter].filter((c): c is BaziCond => !!c);
    const used = RELATIONSHIP_ONLY_PREDICATES.filter((n) => cs.some((c) => { try { return condReferences(c, (p) => p === n); } catch { return false; } }));
    if (used.length) out.push(`${used.join("、")}（暗桃花）只供感情类规则（topic 或 eventTopic 为 relationship）`);
  }
  return out;
}

/** 单条规则的告警（不影响匹配，规则照常参与；供载入时提示） */
function ruleWarnings(rule: BaziRule): string[] {
  const out: string[] = [];
  const conds = [rule.when, rule.unless, rule.counter].filter((c): c is BaziCond => !!c);
  const usesCandidate = conds.some((c) => condReferences(c, (p, a) => p === "tombState" && Array.isArray((a as { states?: unknown }).states)
    && ((a as { states: unknown[] }).states).indexOf("clashCandidate") >= 0));
  if (usesCandidate) out.push("tombState 用了 clashCandidate（冲墓待定）：引擎已不再产生该状态，这一项永远不会成立（冲即按开库论）");
  if (rule.scope !== "natal" && rule.anchor?.ruleId && !rule.anchor.target && !rule.trigger?.target) {
    out.push("anchor 只给了 ruleId、没有目标字（anchor.target / trigger.target 都没有）：阶段门无从判，这条规则永远只记线索、到不了应期");
  }
  return out;
}

// ---------------- 规则的预解析（缓存） ----------------

type CompiledCond =
  | { kind: "pred"; pred: string; def: BaziPredicateDef; args: unknown; raw: BaziCond }
  | { kind: "all" | "any"; xs: CompiledCond[]; raw: BaziCond }
  | { kind: "not"; x: CompiledCond; raw: BaziCond };

interface CompiledRule {
  issues: string[];
  warnings: string[];
  when?: CompiledCond;
  unless?: CompiledCond;
  counter?: CompiledCond;
}

/** 只对已校验合法的条件调用 */
function compileCond(c: BaziCond): CompiledCond {
  if ("pred" in c) {
    const def = (BAZI_PREDICATES as Record<string, BaziPredicateDef>)[c.pred];
    return { kind: "pred", pred: c.pred, def, args: def.schema.parse(c.args ?? {}), raw: c };
  }
  if ("all" in c) return { kind: "all", xs: c.all.map(compileCond), raw: c };
  if ("any" in c) return { kind: "any", xs: c.any.map(compileCond), raw: c };
  return { kind: "not", x: compileCond(c.not), raw: c };
}

const COMPILED = new WeakMap<object, CompiledRule>();

/** 规则的问题清单与解析后的条件（按规则对象缓存：规则表载入后不应再改动规则对象） */
function compiledRule(rule: BaziRule): CompiledRule {
  const hit = COMPILED.get(rule);
  if (hit) return hit;
  const issues = ruleIssues(rule);
  const out: CompiledRule = { issues, warnings: issues.length ? [] : ruleWarnings(rule) };
  if (!issues.length) {
    out.when = compileCond(rule.when);
    if (rule.unless) out.unless = compileCond(rule.unless);
    if (rule.counter) out.counter = compileCond(rule.counter);
  }
  COMPILED.set(rule, out);
  return out;
}

/** 载入时预热：解析全表规则的条件（之后每次匹配不再做参数校验）。返回告警清单，同 baziRuleTableWarnings。 */
export function prepareBaziRuleTable(table: BaziRuleTable): { ruleId: string; warningsZh: string[] }[] {
  const rules = Array.isArray(table?.rules) ? table.rules : [];
  for (const r of rules) if (r && typeof r === "object") compiledRule(r);
  return baziRuleTableWarnings(table);
}

/** 规则表校验：返回有问题的规则及其问题清单（空数组 = 全表合法）。供载入时使用。告警另见 baziRuleTableWarnings。 */
export function validateBaziRuleTable(table: BaziRuleTable): { ruleId: string; issuesZh: string[] }[] {
  const rules = Array.isArray(table?.rules) ? table.rules : [];
  const byId = new Map<string, BaziRule[]>();
  for (const r of rules) byId.set(r?.id, (byId.get(r?.id) ?? []).concat([r]));
  const out: { ruleId: string; issuesZh: string[] }[] = [];
  if (!Array.isArray(table?.rules)) out.push({ ruleId: "(table)", issuesZh: ["rules 必须是数组"] });
  if (typeof table?.version !== "string" || !table.version) out.push({ ruleId: "(table)", issuesZh: ["version 缺失"] });
  rules.forEach((rule, i) => {
    const issues = rule && typeof rule === "object" ? compiledRule(rule).issues.slice() : ["规则必须是对象"];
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

/**
 * 规则表告警：规则合法、照常参与匹配，但写法会让它悄悄失效（用了引擎已不再产生的墓库状态 clashCandidate、
 * anchor 只给 ruleId 而无目标字以致永远到不了应期等）。空数组 = 无告警。
 */
export function baziRuleTableWarnings(table: BaziRuleTable): { ruleId: string; warningsZh: string[] }[] {
  const rules = Array.isArray(table?.rules) ? table.rules : [];
  const out: { ruleId: string; warningsZh: string[] }[] = [];
  for (const rule of rules) {
    if (!rule || typeof rule !== "object") continue;
    const w = compiledRule(rule).warnings;
    if (w.length) out.push({ ruleId: String(rule.id), warningsZh: w.slice() });
  }
  return out;
}

// ---------------- 求值 ----------------

type Tri = boolean | "unknown";

interface EvalOut {
  v: Tri;
  evidence: string[];
  unknownReasons: string[];
}

/** 谓词运行时的普通错误（非「判不了」）：只影响所在规则的这一次判定 */
class BaziRuleRuntimeError extends Error {
  constructor(readonly pred: string, readonly causeMessage: string) {
    super(`谓词 ${pred} 运行出错：${causeMessage}`);
    this.name = "BaziRuleRuntimeError";
  }
}

function errMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function evalCond(c: CompiledCond, ctx: BaziFactContext): EvalOut {
  if (c.kind === "pred") {
    try {
      const r = c.def.evaluate(ctx, c.args);
      return { v: r.ok, evidence: r.ok ? r.evidenceZh : [], unknownReasons: [] };
    } catch (e) {
      if (e instanceof BaziUndeterminedError) return { v: "unknown", evidence: [], unknownReasons: [`${c.pred}：${e.reasonZh}`] };
      if (e instanceof BaziRuleRuntimeError) throw e;
      throw new BaziRuleRuntimeError(c.pred, errMessage(e));
    }
  }
  if (c.kind === "all") {
    const rs = c.xs.map((x) => evalCond(x, ctx));
    const v: Tri = rs.some((r) => r.v === false) ? false : rs.some((r) => r.v === "unknown") ? "unknown" : true;
    return {
      v,
      evidence: v === true ? rs.reduce<string[]>((acc, r) => acc.concat(r.evidence), []) : [],
      unknownReasons: v === "unknown" ? rs.reduce<string[]>((acc, r) => acc.concat(r.unknownReasons), []) : [],
    };
  }
  if (c.kind === "any") {
    const rs = c.xs.map((x) => evalCond(x, ctx));
    const v: Tri = rs.some((r) => r.v === true) ? true : rs.some((r) => r.v === "unknown") ? "unknown" : false;
    return {
      v,
      evidence: v === true ? rs.filter((r) => r.v === true).reduce<string[]>((acc, r) => acc.concat(r.evidence), []) : [],
      unknownReasons: v === "unknown" ? rs.reduce<string[]>((acc, r) => acc.concat(r.unknownReasons), []) : [],
    };
  }
  const nc = c as Extract<CompiledCond, { kind: "not" }>;
  const r = evalCond(nc.x, ctx);
  const v: Tri = r.v === "unknown" ? "unknown" : !r.v;
  return { v, evidence: v === true ? [`不存在：${describeCond(nc.x.raw)}`] : [], unknownReasons: r.unknownReasons };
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

/** 某条规则在某个上下文中的判定结果：先 when；when 不是「不成立」就判 unless（unless 成立则不成立，哪怕 when 判不了） */
function judge(cr: CompiledRule, ctx: BaziFactContext): { hit: boolean; evidence: string[]; unknown?: string } {
  const w = evalCond(cr.when!, ctx);
  if (w.v === false) return { hit: false, evidence: [] };
  if (cr.unless) {
    const u = evalCond(cr.unless, ctx);
    if (u.v === true) return { hit: false, evidence: [] };
    if (w.v === "unknown") return { hit: false, evidence: [], unknown: `条件无法判定：${uniq(w.unknownReasons).join("；")}` };
    if (u.v === "unknown") return { hit: false, evidence: [], unknown: `例外条件无法判定：${uniq(u.unknownReasons).join("；")}` };
  } else if (w.v === "unknown") {
    return { hit: false, evidence: [], unknown: `条件无法判定：${uniq(w.unknownReasons).join("；")}` };
  }
  return { hit: true, evidence: w.evidence };
}

// ---------------- 阶段门 ----------------

const POS_ZH: Record<string, string> = { year: "年", month: "月", day: "日", hour: "时", luck: "大运", annual: "流年", monthFlow: "流月" };

function charZh(c: { position: string; kind: "stem" | "branch"; char: string }): string {
  return `${POS_ZH[c.position] ?? c.position}${c.kind === "stem" ? "干" : "支"}${c.char}`;
}

/** 选原局字；判不了返回 null 与原因 */
function trySelect(chart: BaziChart, sel: BaziCharSelector | undefined, timing: TimingOptions | undefined): { chars: BaziNatalChar[] | null; whyZh?: string } {
  try {
    return { chars: selectNatalChars(chart, sel, timing) };
  } catch (e) {
    if (e instanceof BaziUndeterminedError) return { chars: null, whyZh: e.reasonZh };
    throw e;
  }
}

/** 阶段门认的「大运碰到 anchor 目标字」关系（保守取法） */
const GATE_STEM_RELATIONS = ["stemCombine", "stemClash"];
const GATE_BRANCH_RELATIONS = ["sixCombine", "sixClash", "punishment", "triplePunishment", "harm"];

/** 当令部分 → 命中上的 luckHalf */
function luckHalfTag(p: { parts: Array<"stem" | "branch">; mode: "halves" | "whole" | "wholeView" }): BaziLuckHalf | undefined {
  if (!p.parts.length) return undefined;
  if (p.mode !== "halves") return "whole";
  return p.parts.length === 2 ? "switch" : p.parts[0];
}

type CtxLuckParts = { parts: Array<"stem" | "branch">; mode: "halves" | "whole" | "wholeView"; uncertain: boolean };
const luckPartsCache = new WeakMap<object, Map<string, CtxLuckParts>>();

/** 当年（当月）上下文所行大运当令的部分；未起运为 null（按盘与选项缓存） */
function luckPartsOfCtx(ctx: BaziFactContext): CtxLuckParts | null {
  const lc = ctx.month ?? ctx.year;
  const luck = lc ? currentLuck(lc) : null;
  if (!lc || !luck) return null;
  const at = ctx.month ? { ganzhiYear: ctx.month.ganzhiYear, monthNo: ctx.month.monthNo } : { ganzhiYear: ctx.year!.year };
  const key = `${at.ganzhiYear}|${"monthNo" in at ? at.monthNo : 0}|${luck.step}|${JSON.stringify(ctx.timing ?? {})}`;
  let m = luckPartsCache.get(ctx.chart);
  if (!m) {
    m = new Map<string, CtxLuckParts>();
    luckPartsCache.set(ctx.chart, m);
  }
  const hit = m.get(key);
  if (hit) return hit;
  if (luck.step === MONTH_AS_LUCK_STEP) {
    // 起运之前以月柱当大运：干支两半都看
    const v0: CtxLuckParts = { parts: ["stem", "branch"], mode: "whole", uncertain: false };
    m.set(key, v0);
    return v0;
  }
  const r = luckPartsInEffect(ctx.chart, at, luck.step, ctx.timing);
  const v: CtxLuckParts = { parts: r.parts, mode: r.mode, uncertain: r.uncertain };
  m.set(key, v);
  return v;
}

const PART_ZH = { stem: "前五年，运干当令", branch: "后五年，运支当令" } as const;

/**
 * 大运柱对一组原局字的到位与明确关系；pending 关系另列（按判不了计，不算引动）。
 * 只看当令部分（parts）：分运时前五年只看运干、后五年只看运支，干转支的那一年两半都看（1.6.0 起）。
 */
function luckTouches(
  chart: BaziChart, luck: { stem: Stem; branch: Branch; ganzhi: string; step?: number }, targets: BaziNatalChar[], timing: TimingOptions | undefined,
  parts: ReadonlyArray<"stem" | "branch"> = ["stem", "branch"],
): { touches: string[]; pending: string[] } {
  const layer: PositionedPillar = { position: "luck", stem: luck.stem, branch: luck.branch };
  // 起运之前以月柱当大运：月柱不对自己到位、不与自己作用
  const monthAsLuck = (luck as { step?: number }).step === MONTH_AS_LUCK_STEP;
  const isT = (pos: string, kind: "stem" | "branch") => !(monthAsLuck && pos === "month") && targets.some((t) => t.position === pos && t.kind === kind);
  const stemOn = parts.indexOf("stem") >= 0;
  const branchOn = parts.indexOf("branch") >= 0;
  const out: string[] = [];
  const pending: string[] = [];
  for (const a of detectArrivals(chart, layer, timing)) {
    if (parts.indexOf(a.by.kind) < 0) continue;
    if (a.grade === "hard" && isT(a.target.position, a.target.kind)) out.push(`大运${luck.ganzhi}${a.by.kind === "stem" ? "干" : "支"}${a.by.char}对${charZh(a.target)}到位（${a.kind}）`);
  }
  const rels = detectRelationsWithExternal(natalPillarsOf(chart), [layer], relationOptionsOf(structureOptionsOf(chart)));
  for (const r of rels.stems) {
    if (!stemOn) break;
    if (GATE_STEM_RELATIONS.indexOf(r.type) < 0) continue;
    const other = r.members.find((m) => m.position !== "luck");
    if (other && r.members.some((m) => m.position === "luck") && isT(other.position, "stem")) out.push(`大运干${luck.stem}与${charZh({ position: other.position, kind: "stem", char: other.char })}${r.name}`);
  }
  for (const r of rels.branches) {
    if (!branchOn) break;
    if (GATE_BRANCH_RELATIONS.indexOf(r.type) < 0) continue;
    if (!r.members.some((m) => m.position === "luck") || r.conditionStatus === "notMet") continue;
    const others = r.members.filter((m) => m.position !== "luck" && isT(m.position, "branch"));
    if (!others.length) continue;
    const zh = `大运支${luck.branch}与${others.map((m) => charZh({ position: m.position, kind: "branch", char: m.char })).join("、")}${r.name}`;
    if (r.conditionStatus === "pending") pending.push(`${zh}（条件待判，按判不了计）`);
    else out.push(zh);
  }
  return { touches: uniq(out), pending: uniq(pending) };
}

interface GradeOut {
  grade: "timing" | "clue";
  notes: string[];
  triggerChars?: string[];
}

function triggerTargetSel(rule: BaziRule): BaziCharSelector | undefined {
  return rule.trigger?.target ?? rule.anchor?.target;
}

/** 原局 anchor 的状态：已命中（且未降级、未被覆盖）的 id，与降级的 id → 原因 */
interface NatalAnchorState {
  hitIds: Set<string>;
  downgraded: Map<string, string>;
}

function gradeOf(rule: BaziRule, ctx: BaziFactContext, natal: NatalAnchorState, cache: Map<string, { touches: string[]; pending: string[] }>): GradeOut {
  const chart = ctx.chart;
  const notes: string[] = [];
  let triggerChars: string[] | undefined;
  const tsel = triggerTargetSel(rule);
  if (tsel || rule.trigger?.chars) {
    const sel = tsel ? trySelect(chart, tsel, ctx.timing).chars ?? [] : [];
    triggerChars = sel.map((c) => charZh(c)).concat(rule.trigger?.chars ?? []);
  }
  if (!rule.anchor) return { grade: "clue", notes: ["无 anchor（不依附原局主题）"], triggerChars };
  const a = rule.anchor;
  if (a.ruleId !== undefined) {
    const why = natal.downgraded.get(a.ruleId);
    if (why !== undefined) return { grade: "clue", notes: [`anchor 原局规则已降级（${why}），不出应期`], triggerChars };
    if (!natal.hitIds.has(a.ruleId)) return { grade: "clue", notes: ["anchor 原局规则未命中"], triggerChars };
  }
  const gateSel = a.target ?? rule.trigger?.target;
  let targets: BaziNatalChar[] | null = null;
  if (gateSel) {
    const s = trySelect(chart, gateSel, ctx.timing);
    if (s.chars === null) return { grade: "clue", notes: [`anchor 目标字判不了：${s.whyZh}`], triggerChars };
    targets = s.chars;
    if (a.target && !targets.length) return { grade: "clue", notes: ["anchor 目标字在原局不存在"], triggerChars };
  }
  if (!targets || !targets.length) return { grade: "clue", notes: ["anchor 无目标字，阶段门无从判"], triggerChars };
  const lc = ctx.month ?? ctx.year;
  const luck = lc ? currentLuck(lc) : null;
  if (!luck) return { grade: "clue", notes: ["未起运（无大运）"], triggerChars };
  const lp = luckPartsOfCtx(ctx);
  const parts = lp ? lp.parts : (["stem", "branch"] as Array<"stem" | "branch">);
  const key = `${luck.ganzhi}|${parts.join("+")}|${targets.map((t) => `${t.position}.${t.kind}`).join(",")}|${ctx.timing?.luMode ?? ""}|${ctx.timing?.includeHalfLu ? 1 : 0}`;
  let got = cache.get(key);
  if (!got) {
    got = luckTouches(chart, luck, targets, ctx.timing, parts);
    cache.set(key, got);
  }
  const tz = targets.map(charZh).join("、");
  const halfZh = lp && lp.mode === "halves"
    ? parts.length === 1 ? `（${PART_ZH[parts[0]]}）` : `（干转支之年，两半各管一段${lp.uncertain ? "，切换点不定" : ""}）`
    : "";
  if (!got.touches.length) {
    return { grade: "clue", notes: [`大运${luck.ganzhi}${halfZh}对 anchor 目标字（${tz}）无到位、无明确关系`].concat(got.pending), triggerChars };
  }
  if (halfZh) notes.push(`大运${luck.ganzhi}${halfZh}`);
  notes.push(...got.touches);
  if (a.ruleId) notes.push("anchor 原局规则已命中");
  return { grade: "timing", notes, triggerChars };
}

// ---------------- 匹配 ----------------

/** 北京日期 → YYYY-MM-DD */
function isoOf(y: number, m: number, d: number): string {
  return `${y}-${m < 10 ? "0" : ""}${m}-${d < 10 ? "0" : ""}${d}`;
}

/** 流月的公历起止（北京日期；止 = 下一节前一天，与 getDaysOfMonth 的归属一致） */
function monthGregorianOf(m: MonthContext): NonNullable<BaziTimingCandidate["monthGregorian"]> {
  const s = m.start;
  const e = new Date(Date.UTC(m.end.beijingYear, m.end.beijingMonth - 1, m.end.beijingDay) - 86_400_000);
  const ey = e.getUTCFullYear();
  const em = e.getUTCMonth() + 1;
  const ed = e.getUTCDate();
  return {
    startIso: isoOf(s.beijingYear, s.beijingMonth, s.beijingDay), endIso: isoOf(ey, em, ed),
    startYear: s.beijingYear, endYear: ey,
    rangeZh: `${s.beijingYear}/${s.beijingMonth}/${s.beijingDay}–${ey}/${em}/${ed}`,
  };
}

/**
 * 逐月判定用的流年上下文：当月所行大运与流年上下文所用大运（交运年取新运）不同时（交运年交运前的月份、跨公历年的丑月等），
 * 按当月大运重算流年层的关系、暗合、自合、伏吟反吟，使 relation 与 arrive 等谓词看到同一步大运。
 */
function yearCtxForMonth(chart: BaziChart, y: YearContext | undefined, m: MonthContext): YearContext | undefined {
  if (!y) return y;
  // 1.8.1 起按当月实际当令的大运柱（luckLayers，只带当令那一半）比较；不同（交运 / 干转支所在年）就按当月重算
  const sig = (ls: readonly PositionedPillar[]) => ls.map((l) => `${l.stem}${l.branch}:${l.only ?? "whole"}`).sort().join("|");
  const mLayers = luckLayersAt({ month: m });
  if (sig(mLayers) === sig(luckLayersAt({ year: y }))) return y;
  const natal = natalPillarsOf(chart);
  const external: PositionedPillar[] = mLayers.slice();
  external.push({ position: "annual", stem: y.annual.stem, branch: y.annual.branch });
  const ex = detectExtrasWithExternal(natal, external, {
    ...normalizeExtrasOptions(chart.input?.extras), yinRenMode: chart.input.yinRenMode, earthTomb: chart.input?.earthTomb ?? "辰",
    luckAnnualInteraction: structureOptionsOf(chart).luckAnnualInteraction,
  });
  return {
    ...y,
    relations: detectRelationsWithExternal(natal, external, relationOptionsOf(structureOptionsOf(chart))),
    luckLayers: mLayers,
    hiddenCombines: ex.hiddenCombines, selfCombines: ex.selfCombines, fuyin: ex.fuyin, fanyin: ex.fanyin,
  };
}

export const matchBaziRules: MatchBaziRules = (table, chart, years, topics, opts: BaziMatchOptions = {}): BaziMatchResult => {
  assertTimingOptions(opts.timing);
  const hits: BaziRuleHit[] = [];
  const unevaluable: BaziMatchResult["unevaluable"] = [];
  const countered: NonNullable<BaziMatchResult["countered"]> = [];
  const wanted = new Set<string>(topics);
  const statuses = opts.includeStatuses ?? DEFAULT_INCLUDED_STATUSES;
  const anchorIds = new Set<string>();
  for (const r of table.rules) if (r?.anchor?.ruleId) anchorIds.add(r.anchor.ruleId);
  const natal: NatalAnchorState = { hitIds: new Set<string>(), downgraded: new Map<string, string>() };
  const gateCache = new Map<string, { touches: string[]; pending: string[] }>();

  const months: MonthContext[] = opts.months ?? (opts.monthYears ?? []).reduce<MonthContext[]>((acc, y) => acc.concat(getMonthsContext(chart, y, opts.timing)), []);
  const yearByNum = new Map<number, YearContext>();
  for (const y of years) yearByNum.set(y.year, y);
  const yearFor = (n: number): YearContext | undefined => {
    if (!yearByNum.has(n)) {
      try {
        yearByNum.set(n, getYearsContext(chart, { year: n }, opts.timing)[0]);
      } catch {
        return undefined;
      }
    }
    return yearByNum.get(n);
  };
  const monthYearCache = new Map<string, YearContext | undefined>();
  const yearForMonth = (m: MonthContext): YearContext | undefined => {
    const k = `${m.ganzhiYear}|${m.monthNo}`;
    if (!monthYearCache.has(k)) monthYearCache.set(k, yearCtxForMonth(chart, yearFor(m.ganzhiYear), m));
    return monthYearCache.get(k);
  };

  const active = (rule: BaziRule) => statuses.includes(rule.status ?? "verified");
  const relevant = (rule: BaziRule) => rule.topic === "foundation" || wanted.has(rule.topic);
  const byId = new Map<string, BaziRule>();
  for (const r of table.rules) if (r && !byId.has(r.id)) byId.set(r.id, r);

  /** 原局命中（含只为 anchor 判的）：先收集，覆盖之后再定 hits 与 anchor 状态 */
  const natalRecs: Array<{ rule: BaziRule; hit: BaziRuleHit; emit: boolean; downgrade: string | null }> = [];

  const evalRule = (rule: BaziRule, phase: "natal" | "timed") => {
    if (!rule || typeof rule !== "object") return;
    const isAnchor = anchorIds.has(rule?.id);
    if (!relevant(rule) && !(isAnchor && rule.scope === "natal")) return;
    if (!active(rule)) return;
    const emit = relevant(rule);
    const cr = compiledRule(rule);
    if (cr.issues.length) {
      if (emit) unevaluable.push({ ruleId: rule.id, reasonZh: cr.issues.join("；") });
      return;
    }
    if (rule.gender && rule.gender !== chart.input.gender) return;
    const unknowns: string[] = [];
    const addUnknown = (x: string) => { if (unknowns.indexOf(x) < 0) unknowns.push(x); };
    const base = (year: number | null, evidence: string[]): BaziRuleHit => ({
      ruleId: rule.id, topic: rule.topic, lineage: rule.lineage, sensitivity: rule.sensitivity, scope: rule.scope,
      year, conclusionZh: rule.conclusionZh, ruleZh: rule.ruleZh, evidenceZh: evidence,
    });
    const settle = (ctx: BaziFactContext, hit: BaziRuleHit) => {
      let downgrade: string | null = null;
      if (cr.counter) {
        const c = evalCond(cr.counter, ctx);
        if (c.v === true) {
          countered.push({ ruleId: rule.id, year: hit.year, ...(hit.month ? { monthNo: hit.month.monthNo } : {}), evidenceZh: c.evidence });
          return;
        }
        if (c.v === "unknown") downgrade = `反证条件无法判定：${uniq(c.unknownReasons).join("；")}`;
      }
      if (rule.scope === "natal") {
        if (downgrade) {
          hit.downgraded = true;
          hit.gradeNoteZh = [downgrade];
        }
        natalRecs.push({ rule, hit, emit, downgrade });
        return;
      }
      const g = gradeOf(rule, ctx, natal, gateCache);
      const lc = ctx.month ?? ctx.year;
      const luck = lc ? currentLuck(lc) : null;
      hit.grade = downgrade ? "clue" : g.grade;
      hit.gradeNoteZh = downgrade ? g.notes.concat([downgrade]) : g.notes;
      if (downgrade) hit.downgraded = true;
      if (luck) {
        hit.luckGanzhi = luck.ganzhi;
        const lp = luckPartsOfCtx(ctx);
        const tag = lp ? luckHalfTag(lp) : undefined;
        if (tag) hit.luckHalf = tag;
      }
      if (g.triggerChars?.length) hit.triggerChars = g.triggerChars;
      hits.push(hit);
    };
    /** 一个上下文的判定；谓词运行出错只记进本规则的 unevaluable */
    const run = (label: string, ctx: BaziFactContext, mk: (evidence: string[]) => BaziRuleHit) => {
      try {
        const j = judge(cr, ctx);
        if (j.hit) settle(ctx, mk(j.evidence));
        if (j.unknown) addUnknown(`${label}${j.unknown}`);
      } catch (e) {
        addUnknown(`${label}${errMessage(e)}`);
      }
    };
    if (phase === "natal") {
      run("", { chart, timing: opts.timing }, (ev) => base(null, ev));
    } else if (rule.scope === "month") {
      for (const m of months) {
        if (!ruleAgeAllows(rule, chart, m.ganzhiYear)) continue;
        const ctx: BaziFactContext = { chart, year: yearForMonth(m), month: m, timing: opts.timing };
        run(`${m.ganzhiYear} 年第 ${m.monthNo} 月（${m.monthFlow.ganzhi}）`, ctx, (ev) => {
          const h = base(m.ganzhiYear, ev);
          const g = monthGregorianOf(m);
          const month: BaziHitMonth = { monthNo: m.monthNo, ganzhi: m.monthFlow.ganzhi, rangeZh: m.rangeLabel, startIso: g.startIso, endIso: g.endIso };
          h.month = month;
          return h;
        });
      }
    } else {
      for (const y of years) if (ruleAgeAllows(rule, chart, y.year)) run(`${y.year} 年`, { chart, year: y, timing: opts.timing }, (ev) => base(y.year, ev));
    }
    if (unknowns.length && emit) unevaluable.push({ ruleId: rule.id, reasonZh: unknowns.join("；") });
  };

  // 1. 原局规则先判（阶段门要用 anchor 规则的命中）；被 anchor 引用的原局规则即使不在 topics 内也判
  for (const rule of table.rules) if (rule?.scope === "natal") evalRule(rule, "natal");
  // 2. 原局层的主体系覆盖（在判逐年规则之前，被剔除的原局命中不再作 anchor）
  const natalDropped = new Set<string>();
  for (const rec of natalRecs) {
    if (rec.rule.lineage !== "main") continue;
    for (const t of rec.rule.overrides ?? []) if (byId.get(t)?.lineage === "supplementary") natalDropped.add(t);
  }
  for (const rec of natalRecs) {
    if (natalDropped.has(rec.rule.id)) continue;
    if (rec.downgrade) natal.downgraded.set(rec.rule.id, rec.downgrade);
    else natal.hitIds.add(rec.rule.id);
    if (rec.emit) hits.push(rec.hit);
  }
  // 3. 逐年 / 逐月规则
  for (const rule of table.rules) if (rule?.scope !== "natal") evalRule(rule, "timed");
  // 4. 主体系覆盖补充体系（逐年 / 逐月；原局命中对补充规则逐年命中的覆盖也在这里）
  const drop = new Set<BaziRuleHit>();
  const mains = hits.concat(natalRecs.filter((r) => !r.emit && !natalDropped.has(r.rule.id)).map((r) => r.hit));
  for (const h of mains) {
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
    result.timingCandidates = collectTimingCandidates(table, result, chart, {
      ...co, years: Array.from(yearByNum.values()), months, timing: opts.timing, natalHitIds: Array.from(natal.hitIds),
    });
  }
  return result;
};

// ---------------- 应期候选 ----------------

/**
 * 互证用的主题星。每项可为十神（组）名 / 「日主」/ 「禄」，或带位置限定的 { star, positions }：
 * 只认原局该几柱上的字（如父母只取年、月柱上的财、印）。「禄」= 原局地支中的日主之禄（含作半禄的刃，见 luBranchesInChart）。
 * 流年（流月）天干十神「星透」只认不带位置限定的星（带位置限定的星指原局那几柱上的字，岁运之字不算）。
 * 来源性质见 {@link TOPIC_STAR_BASIS}。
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

/** 互证用的主题宫位（原局柱位，看其地支）；来源性质见 {@link TOPIC_STAR_BASIS} */
export const DEFAULT_TOPIC_PALACES: Partial<Record<BaziRuleTopic, Array<"year" | "month" | "day" | "hour">>> = {
  relationship: ["day"],
  children: ["hour"],
  elders: ["year", "month"],
  career: ["month"],
  education: ["month"],
  health: ["day", "hour"],
};

const EXT_PENDING = "外部来源，待确认";
/** 主题星宫各项的来源性质（refs 为稳定的中性代码；external-B 不写来源名） */
export const TOPIC_STAR_BASIS: Partial<Record<BaziRuleTopic, { stars: BaziBasis; palaces: BaziBasis }>> = {
  relationship: {
    stars: { source: "video", refs: ["V03"], pendingVideo: false, noteZh: "财星不论男女都代表感情；官杀既代表工作也代表感情" },
    palaces: { source: "video", refs: ["V01", "V04"], pendingVideo: false, noteZh: "夫妻宫为日支" },
  },
  wealth: {
    stars: { source: "video", refs: ["V01", "V05"], pendingVideo: false, noteZh: "财为用、做功得财" },
    palaces: { source: "video", refs: [], pendingVideo: false, noteZh: "财不设宫位" },
  },
  career: {
    stars: { source: "video", refs: ["V03", "V05", "V11"], pendingVideo: false, noteZh: "印代表工作、单位；官杀代表工作" },
    palaces: { source: "external-B", refs: [], pendingVideo: true, noteZh: `事业宫取月柱：${EXT_PENDING}` },
  },
  elders: {
    stars: { source: "video", refs: ["V11"], pendingVideo: false, noteZh: "年柱、月柱上的财代表父亲、印代表母亲，不分男女" },
    palaces: { source: "video", refs: ["V11"], pendingVideo: false, noteZh: "年月是父母的地方" },
  },
  health: {
    stars: { source: "video", refs: ["V04", "V02"], pendingVideo: false, noteZh: "禄代表自身、身体、寿元；家里（日时）的体代表自己的身体" },
    palaces: { source: "video", refs: ["V02"], pendingVideo: false, noteZh: "家里（日、时）" },
  },
  children: {
    stars: { source: "external-B", refs: [], pendingVideo: true, noteZh: `男命官杀、女命食伤为子女：${EXT_PENDING}（主体系只讲了子女排序）` },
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
  /**
   * 已命中（未降级、未被覆盖）的原局规则 id，含只因被 anchor 引用而判、不进 hits 的原局规则——
   * 与阶段门同一口径（matchBaziRules 会传）。不给时退回 result.hits 中 year 为 null 且未降级的命中。
   */
  natalHitIds?: readonly string[] | ReadonlySet<string>;
}

function pairIn<T>(a: T, b: T, list: ReadonlyArray<readonly [T, T, ...unknown[]]>): boolean {
  return list.some((x) => (x[0] === a && x[1] === b) || (x[0] === b && x[1] === a));
}

/**
 * 应期候选：对每个 grade = timing 的逐年 / 逐月命中下钻到月、日，并按结构层互证定 likelihood。纯函数。
 *
 * 1. 取月：逐年命中若规则声明了 trigger（目标字缺省取 anchor.target），取该年流月中对目标字有触发（到位 / 解除 / 合 / 冲 / 生，
 *    或流月干支为 trigger.chars 之一）的月；没有触发月则只出到年的候选。逐月命中直接取所在月。
 * 2. 取日：对每个取出的月，用 findTriggerDays 找触发日（到位类按 trigger.arrivalKinds / hardOnly 取 同字 / 禄 / 原身，
 *    与取月同口径；合取合，冲取冲，解除取冲与合；「生」与其他到位类型只到月），每个目标字只取最直接的一类，
 *    拼出 dayWhenZh（如「甲辰月庚日」）与 datesZh（月/日）、datesIso（带公历年）。
 * 3. 互证（同一主题同一年；到月的再加上该月）：
 *    星动 = 流年（流月）天干的十神属主题星，或流年（流月）对属主题星的原局字 hard 到位；
 *    宫动 = 流年（流月）地支与主题宫位（原局地支）冲 / 合 / 刑 / 害（条件不成立的不算，条件待判的不计）；
 *    岁运引动 = 流年（流月）解除相关原局字的「待」、填实相关虚透之干、或使相关墓库较上一层改变状态；
 *    原局结构响应 = 本组的 anchor.ruleId 原局规则命中（与阶段门同一口径）；
 *    库动（tomb）= 流年（流月）冲刑开原局墓库，且库中所藏属主题星或库字为相关原局字（力量不占优 / 判不了只降权）；
 *    岁运互动（luckShift）= 交运当年或次年。
 *    「相关原局字」= anchor / trigger 目标字 + 属主题星的原局字。
 *    原局结构响应若只来自本候选自己的 anchor.ruleId（即阶段门的前提），不另算一层（independentLayerCount 不计它）。
 *    独立层数 ≥ 2 → most，否则 possible。
 * 4. 上限：每个主题「最可能」的年份最多 maxMostYearsPerTopic（缺省 3）个，按 最大独立层数、不同规则数、年份先后 取前几个；
 *    「最可能」的月份最多 maxMostMonthsPerTopic（缺省 3）个，按 本月自身的层数、独立层数、不同规则数、时间先后 取前几个；
 *    其余降为 possible（与输入顺序无关）。
 * 结果按 年、月、likelihood（most 在前）、规则 id 排序；同一规则同一步大运的重复年带 luckGanzhi 供下游合并，
 * 并带 luckHalf（这步运的前五年 / 后五年 / 干转支之年 / 统看；1.6.0 起），下游按同一半合并。
 */
export function collectTimingCandidates(table: BaziRuleTable, result: BaziMatchResult, chart: BaziChart, opts: CollectTimingOptions = {}): BaziTimingCandidate[] {
  assertTimingOptions(opts.timing);
  const rules = new Map<string, BaziRule>();
  for (const r of table.rules) if (r && !rules.has(r.id)) rules.set(r.id, r);
  const gender = chart.input.gender;
  const stars = { ...DEFAULT_TOPIC_STARS, ...(opts.topicStars ?? {}) };
  const palaces = { ...DEFAULT_TOPIC_PALACES, ...(opts.topicPalaces ?? {}) };
  const natalHit = new Set<string>();
  if (opts.natalHitIds) {
    const xs = Array.isArray(opts.natalHitIds) ? (opts.natalHitIds as readonly string[]) : Array.from(opts.natalHitIds as ReadonlySet<string>);
    for (const x of xs) natalHit.add(x);
  } else {
    for (const h of result.hits) if (h.year === null && !h.downgraded) natalHit.add(h.ruleId);
  }
  const allNatal = natalCharsOf(chart);
  const dm = chart.dayMaster.stem;

  const yearMap = new Map<number, YearContext>();
  for (const y of opts.years ?? []) yearMap.set(y.year, y);
  const yearCtx = (n: number): YearContext | null => {
    if (!yearMap.has(n)) {
      try {
        yearMap.set(n, getYearsContext(chart, { year: n }, opts.timing)[0]);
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
      const ms = getMonthsContext(chart, n, opts.timing);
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
  const selCache = new Map<string, BaziNatalChar[]>();
  const select = (sel: BaziCharSelector | undefined): BaziNatalChar[] => {
    if (!sel) return [];
    const k = JSON.stringify(sel);
    let v = selCache.get(k);
    if (!v) {
      v = trySelect(chart, sel, opts.timing).chars ?? [];
      selCache.set(k, v);
    }
    return v;
  };
  const starCharsCache = new Map<string, BaziNatalChar[]>();
  const starCharsOf = (topic: BaziRuleTopic): BaziNatalChar[] => {
    let v = starCharsCache.get(topic);
    if (!v) {
      const st = starsOf(topic);
      v = allNatal.filter((c) => natalCharIsTopicStar(chart, st, c, opts.timing));
      starCharsCache.set(topic, v);
    }
    return v;
  };
  const sameChar = (a: { position: string; kind: string }, b: { position: string; kind: string }) => a.position === b.position && a.kind === b.kind;
  const targetsKey = (ts: BaziNatalChar[]) => ts.map((t) => `${t.position}.${t.kind}`).join(",");

  // 取月、取日的缓存：按（年、月、目标字集合、触发口径）
  const trigMonthCache = new Map<string, string[]>();
  const trigDayCache = new Map<string, { groups: TriggerDayGroup[]; dates: string[]; datesIso: string[] }>();
  const trigKeyOf = (trig: NonNullable<BaziRule["trigger"]>) => JSON.stringify([viaOf(trig), trig.chars ?? null, trig.tenGods ?? null, trig.arrivalKinds ?? null, trig.hardOnly ?? null]);
  const monthTriggerCached = (m: MonthContext, trig: NonNullable<BaziRule["trigger"]>, targets: BaziNatalChar[]) => {
    const k = `${m.ganzhiYear}|${m.monthNo}|${targetsKey(targets)}|${trigKeyOf(trig)}`;
    let v = trigMonthCache.get(k);
    if (!v) {
      v = monthTrigger(chart, m, trig, targets, opts.timing);
      trigMonthCache.set(k, v);
    }
    return v;
  };
  const triggerDaysCached = (m: MonthContext, trig: NonNullable<BaziRule["trigger"]>, targets: BaziNatalChar[]) => {
    const k = `${m.ganzhiYear}|${m.monthNo}|${targetsKey(targets)}|${trigKeyOf(trig)}`;
    let v = trigDayCache.get(k);
    if (!v) {
      v = triggerDays(chart, m, trig, targets, opts.timing);
      trigDayCache.set(k, v);
    }
    return v;
  };

  interface Draft {
    hit: BaziRuleHit;
    rule: BaziRule;
    topic: BaziRuleTopic;
    month: MonthContext | null;
    monthEvidence: string[];
    dayWhenZh?: string;
    datesZh?: string[];
    datesIso?: string[];
    /** 本候选自己的 anchor.ruleId（命中时；阶段门前提） */
    ownNatal: string | null;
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
    const relevant = targets.concat(select(rule.anchor?.target)).concat(starCharsOf(topic)).filter((c, i, xs) => xs.findIndex((x) => sameChar(x, c)) === i);
    const ownNatal = rule.anchor?.ruleId && natalHit.has(rule.anchor.ruleId) ? rule.anchor.ruleId : null;
    const mk = (month: MonthContext | null, monthEvidence: string[]): Draft => ({ hit, rule, topic, month, monthEvidence, ownNatal, relevant });
    const drill = (d: Draft) => {
      if (!d.month || !trig) return d;
      const days = triggerDaysCached(d.month, trig, targets);
      if (days.groups.length) {
        d.dayWhenZh = uniq(days.groups.map((g) => g.whenZh)).join("、");
        d.datesZh = days.dates;
        d.datesIso = days.datesIso;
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
      const ev = monthTriggerCached(m, trig, targets);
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
    const ann = month ? month.annual : y ? y.annual : annualPillar(year, dm);
    const out = detectTimingSignals({
      natal: natalPillars,
      luck: luckLayersAt({ month: month ?? undefined, year: y ?? undefined }), // 只放当令的一半（1.8.1 起）
      annual: { position: "annual", stem: ann.stem, branch: ann.branch },
      monthFlow: month ? { position: "monthFlow", stem: month.monthFlow.stem, branch: month.monthFlow.branch } : null,
      dayMaster: dm, tomb: tombOpts,
    }, { openRequiresForce: opts.tombOpenForce });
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
        if (a.grade === "hard" && natalCharIsTopicStar(chart, st, a.target as Pick<BaziNatalChar, "position" | "kind" | "char" | "tenGod">, opts.timing)) starEv.push(`${label}对${charZh(a.target)}（${a.target.tenGod}）到位（${a.kind}）`);
      }
    }
    if (starEv.length) { layers.push("star"); ev.push(...uniq(starEv)); }
    // 宫动：条件不成立（notMet）的不算，条件待判（pending）的不计
    const pal = palaces[topic] ?? [];
    const palEv: string[] = [];
    if (lc && pal.length) {
      for (const r of lc.relations.branches) {
        if (!PALACE_RELATIONS.includes(r.type) || !r.members.some((m) => m.position === pos)) continue;
        if (r.conditionStatus === "notMet" || r.conditionStatus === "pending") continue;
        // 冲 / 穿太岁（流年冲或穿年支）力量小、不作重大应事，不计宫动；年支是本规则相关的字（做功 / 触发之字）时照常（站长 2026-12-04 定案）
        if (isTaiSuiMinor(r) && !isRel({ position: "year", kind: "branch" })) continue;
        // 穿得轻（被穿一方所属五行在盘中很弱）：只算小波动，不计宫动（站长 2026-12-04 定案）
        if (r.type === "harm" && r.harmWeight === "light") continue;
        const hitPal = r.members.filter((m) => (pal as string[]).includes(m.position));
        if (hitPal.length) palEv.push(`${label}支${pillar.branch}与${hitPal.map((m) => charZh({ position: m.position, kind: "branch", char: m.char })).join("、")}（宫）${r.name}`);
      }
    }
    if (palEv.length) { layers.push("palace"); ev.push(...uniq(palEv)); }
    // 库动：本层冲刑开原局墓库（或墓因运岁之字出来变库），库中所藏属主题星或库字为相关原局字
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
    // 岁运互动：交运前后——交运前一年（下一步运将到，1.8.0 起）、交运当年、交运次年（只看年）
    if (useLuckShift && !month) {
      const w = luckTransitionWindow(chart, year, DEFAULT_LUCK_TRANSITION_YEARS, { timing: opts.timing });
      if (w.state === true) {
        const c = w.checks.find((x) => x.state === true)!;
        layers.push("luckShift");
        ev.push(crossYearTransitionZh(chart, c, opts.timing) ?? luckTransitionZh(c));
      }
    }
    // 岁运引动
    const stirEv: string[] = [];
    if (lc) {
      // 空亡不进断语：「空逢填实 / 冲空」不算岁运引动
      for (const r of lc.pendingRelease) if ((VOID_AS_RULE_BASIS || r.kind !== "void") && r.by.position === pos && isRel(r.target)) stirEv.push(`${label}解除${charZh(r.target)}（${r.kind} → ${r.relation}）`);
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

  /** 每组（主题、年）命中的原局 anchor 规则 id */
  const groupNatal = new Map<string, string[]>();
  for (const d of drafts) {
    if (!d.ownNatal) continue;
    const k = `${d.topic}|${d.hit.year}`;
    const cur = groupNatal.get(k) ?? [];
    if (cur.indexOf(d.ownNatal) < 0) groupNatal.set(k, cur.concat([d.ownNatal]));
  }
  const ORDER: BaziTimingLayer[] = ["star", "palace", "tomb", "luckShift", "stir", "natal"];
  /** 排序与上限用的内部信息（不进结果） */
  const meta = new Map<BaziTimingCandidate, { monthLayers: number }>();
  const cands: BaziTimingCandidate[] = drafts.map((d) => {
    const year = d.hit.year!;
    const y = yearCtx(year);
    const ys = structLayers(d.topic, year, null);
    const ms = d.month ? structLayers(d.topic, year, d.month) : { layers: [] as BaziTimingLayer[], ev: [] as string[] };
    const set = ys.layers.concat(ms.layers);
    const natalIds = groupNatal.get(`${d.topic}|${year}`) ?? [];
    if (natalIds.length) set.push("natal");
    const layers = ORDER.filter((l) => set.includes(l));
    // 原局结构响应只来自本候选自己的 anchor.ruleId（阶段门前提）时不另计
    const natalIndependent = natalIds.some((x) => x !== d.ownNatal);
    const independentLayerCount = layers.filter((l) => l !== "natal" || natalIndependent).length;
    const natalEv: string[] = [];
    if (natalIds.length) {
      natalEv.push(`原局结构响应：anchor 原局规则命中（${natalIds.length} 条）`);
      if (!natalIndependent) natalEv.push("原局结构响应与阶段门前提为同一条原局规则，不另计一层");
    }
    const evidenceZh = d.hit.evidenceZh.concat(d.monthEvidence, ys.ev, ms.ev, natalEv);
    const c: BaziTimingCandidate = {
      ruleId: d.rule.id, topic: d.topic, year,
      yearGanzhi: (y ? y.annual : annualPillar(year, dm)).ganzhi,
      likelihood: independentLayerCount >= 2 ? "most" : "possible",
      layers, independentLayerCount, evidenceZh: uniq(evidenceZh), sensitivity: d.rule.sensitivity,
    };
    if (d.hit.luckGanzhi) c.luckGanzhi = d.hit.luckGanzhi;
    if (d.hit.luckHalf) c.luckHalf = d.hit.luckHalf;
    if (d.month) {
      c.monthNo = d.month.monthNo;
      c.monthGanzhi = d.month.monthFlow.ganzhi;
      c.monthRangeZh = d.month.rangeLabel;
      c.monthGregorian = monthGregorianOf(d.month);
    }
    if (d.dayWhenZh) c.dayWhenZh = d.dayWhenZh;
    if (d.datesZh) c.datesZh = d.datesZh;
    if (d.datesIso) c.datesIso = d.datesIso;
    if (d.rule.eventZh) c.eventZh = d.rule.eventZh;
    meta.set(c, { monthLayers: ms.layers.length });
    return c;
  });

  // 4：每主题「最可能」的年份、月份上限（排序键都由候选内容决定，与输入顺序无关）
  const demote = (cs: BaziTimingCandidate[], noteZh: string) => {
    for (const c of cs) {
      if (c.likelihood !== "most") continue;
      c.likelihood = "possible";
      c.evidenceZh.push(noteZh);
    }
  };
  const distinctRules = (cs: BaziTimingCandidate[]) => uniq(cs.map((c) => c.ruleId)).length;
  const maxOf = (cs: BaziTimingCandidate[], f: (c: BaziTimingCandidate) => number) => cs.reduce((m, c) => Math.max(m, f(c)), 0);
  const groupMost = (keyOf: (c: BaziTimingCandidate) => string | null) => {
    const byTopic = new Map<string, Map<string, BaziTimingCandidate[]>>();
    for (const c of cands) {
      if (c.likelihood !== "most") continue;
      const k = keyOf(c);
      if (k === null) continue;
      const t = byTopic.get(c.topic) ?? new Map<string, BaziTimingCandidate[]>();
      t.set(k, (t.get(k) ?? []).concat([c]));
      byTopic.set(c.topic, t);
    }
    return byTopic;
  };
  const yearCap = opts.maxMostYearsPerTopic ?? 3;
  groupMost((c) => String(c.year)).forEach((ys) => {
    const ranked = Array.from(ys.keys()).sort((a, b) => {
      const A = ys.get(a)!;
      const B = ys.get(b)!;
      return maxOf(B, (c) => c.independentLayerCount ?? 0) - maxOf(A, (c) => c.independentLayerCount ?? 0)
        || distinctRules(B) - distinctRules(A) || Number(a) - Number(b);
    });
    ranked.slice(yearCap).forEach((k) => demote(ys.get(k)!, `超出每主题「最可能」年份上限（${yearCap}），降为 possible`));
  });
  const monthCap = opts.maxMostMonthsPerTopic ?? 3;
  groupMost((c) => (c.monthNo === undefined ? null : `${c.year}|${c.monthNo}`)).forEach((ms) => {
    const keyNum = (k: string) => { const [yy, mm] = k.split("|"); return Number(yy) * 100 + Number(mm); };
    const ranked = Array.from(ms.keys()).sort((a, b) => {
      const A = ms.get(a)!;
      const B = ms.get(b)!;
      return maxOf(B, (c) => meta.get(c)!.monthLayers) - maxOf(A, (c) => meta.get(c)!.monthLayers)
        || maxOf(B, (c) => c.independentLayerCount ?? 0) - maxOf(A, (c) => c.independentLayerCount ?? 0)
        || distinctRules(B) - distinctRules(A) || keyNum(a) - keyNum(b);
    });
    ranked.slice(monthCap).forEach((k) => demote(ms.get(k)!, `超出每主题「最可能」月份上限（${monthCap}），降为 possible`));
  });
  const rank = (c: BaziTimingCandidate) => (c.likelihood === "most" ? 0 : 1);
  return cands.sort((a, b) => a.year - b.year || (a.monthNo ?? 0) - (b.monthNo ?? 0) || rank(a) - rank(b)
    || (a.ruleId < b.ruleId ? -1 : a.ruleId > b.ruleId ? 1 : 0) || a.topic.localeCompare(b.topic));
}

/** trigger.via 缺省：给了 chars / tenGods 时只认它们（不另加到位 / 解除），否则 arrive + release */
function viaOf(trig: NonNullable<BaziRule["trigger"]>): string[] {
  return trig.via ?? (trig.chars || trig.tenGods ? [] : ["arrive", "release"]);
}

const DEFAULT_ARRIVAL_KINDS = ["sameChar", "lu", "yuanshen"];

/** 流月对触发目标的作用（非空 = 本月触发） */
function monthTrigger(chart: BaziChart, m: MonthContext, trig: NonNullable<BaziRule["trigger"]>, targets: BaziNatalChar[], timing: TimingOptions | undefined): string[] {
  const via = viaOf(trig);
  const f = m.monthFlow;
  const label = `流月${f.ganzhi}`;
  const isT = (r: { position: string; kind: string }) => targets.some((t) => t.position === r.position && t.kind === r.kind);
  const out: string[] = [];
  if (via.includes("arrive")) {
    const kinds = trig.arrivalKinds ?? DEFAULT_ARRIVAL_KINDS;
    for (const a of detectArrivals(chart, { position: "monthFlow", stem: f.stem, branch: f.branch }, timing)) {
      if (kinds.includes(a.kind) && (trig.hardOnly === false || a.grade === "hard") && isT(a.target)) out.push(`${label}对${charZh(a.target)}到位（${a.kind}）`);
    }
  }
  if (via.includes("release")) {
    for (const r of m.pendingRelease) if ((VOID_AS_RULE_BASIS || r.kind !== "void") && r.by.position === "monthFlow" && isT(r.target)) out.push(`${label}解除${charZh(r.target)}的${r.kind}（${r.relation}）`);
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

/**
 * 某月的触发日：每个目标字只取最直接的一类（同字 > 禄 > 原身 > 冲 > 合）。
 * 到位类与取月同口径：只取 trigger.arrivalKinds（缺省 同字 / 禄 / 原身）里日上能落到的类型；
 * 作半禄的刃（luExtension，soft）只在 hardOnly = false 时取；半禄 / 藏干透出 / 根落地只到月。
 */
function triggerDays(
  chart: BaziChart, m: MonthContext, trig: NonNullable<BaziRule["trigger"]>, targets: BaziNatalChar[], timing: TimingOptions | undefined,
): { groups: TriggerDayGroup[]; dates: string[]; datesIso: string[] } {
  const via = viaOf(trig);
  const kinds: string[] = [];
  if (via.includes("arrive")) {
    const ak = trig.arrivalKinds ?? DEFAULT_ARRIVAL_KINDS;
    for (const k of ["sameChar", "lu", "yuanshen"]) if (ak.indexOf(k) >= 0) kinds.push(k);
  }
  if (via.includes("clash") || via.includes("release")) kinds.push("clash");
  if (via.includes("combine") || via.includes("release")) kinds.push("combine");
  const softLuOk = trig.hardOnly === false;
  const groups: TriggerDayGroup[] = [];
  const pickBest = (gs: TriggerDayGroup[]) => {
    const ok = gs.filter((g) => kinds.includes(g.kind) && (g.kind !== "lu" || !g.luExtension || softLuOk));
    if (!ok.length) return;
    const best = Math.min(...ok.map((g) => DAY_KIND_ORDER.indexOf(g.kind)));
    for (const g of ok) if (DAY_KIND_ORDER.indexOf(g.kind) === best) groups.push(g);
  };
  if (kinds.length) for (const t of targets) pickBest(findTriggerDays(chart, m.ganzhiYear, m.monthNo, { position: t.position, kind: t.kind }, timing));
  if (trig.chars?.length) {
    for (const g of findTriggerDays(chart, m.ganzhiYear, m.monthNo, { chars: trig.chars }, timing)) if (g.kind === "sameChar") groups.push(g);
  }
  if (trig.tenGods) {
    // 日干十神触发单独成组（不并进 chars 那一组，免得同一字两头都算）
    const gz = m.monthFlow.ganzhi;
    const tg: TriggerDayGroup[] = [];
    for (const d of getDaysOfMonth(chart, m.ganzhiYear, m.monthNo)) {
      if (!selMatches(trig.tenGods, d.stemTenGod)) continue;
      let g = tg.find((x) => x.by.char === d.stem);
      if (!g) {
        g = { target: { char: d.stem, kind: "stem", position: null }, kind: "sameChar", by: { kind: "stem", char: d.stem }, whenZh: `${gz}月${d.stem}日`, datesZh: [], dates: [], boundaryDatesZh: [], basis: { source: "external", noteZh: "日干十神触发（规则层）" } };
        tg.push(g);
      }
      g.datesZh.push(d.label);
      g.dates.push(d.date);
    }
    for (const g of tg) groups.push(g);
  }
  const all: Array<{ y: number; m: number; d: number; zh: string }> = [];
  for (const g of groups) g.dates.forEach((d, i) => { if (!all.some((x) => x.y === d.year && x.m === d.month && x.d === d.day)) all.push({ y: d.year, m: d.month, d: d.day, zh: g.datesZh[i] }); });
  all.sort((a, b) => a.y - b.y || a.m - b.m || a.d - b.d);
  return { groups, dates: all.map((x) => x.zh), datesIso: all.map((x) => isoOf(x.y, x.m, x.d)) };
}
