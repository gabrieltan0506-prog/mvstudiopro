/**
 * 规则匹配器（实现 types.ts 的 MatchBaziRules）与规则表校验。
 *
 * - natal 规则判一次；luck / annual 规则对传入的每一年各判一次。
 * - 条件按三值逻辑（成立 / 不成立 / 无法判定）求值：谓词抛 BaziUndeterminedError 为「无法判定」，
 *   all / any / not 按 Kleene 规则传播；when 无法判定、或 when 成立而 unless 无法判定，规则进 unevaluable。
 * - unless 成立则规则不成立。
 * - 用到未登记谓词或参数不合法的规则进 unevaluable（带原因），不算命中也不静默丢弃。
 * - 主体系规则命中时剔除它 overrides 的补充规则命中：主体系 natal 命中剔除目标的全部命中；
 *   主体系逐年命中只剔除目标在同一年的命中。
 * - 按 topics 过滤；foundation 规则总是参与。规则限定性别而与命主不符的，直接跳过（不算 unevaluable）。
 */
import type { BaziChart, YearContext } from "../bazi";
import { BAZI_PREDICATES, BaziUndeterminedError, argsReferenceYear, type BaziPredicateDef } from "./predicates";
import type {
  BaziCond, BaziFactContext, BaziMatchResult, BaziRule, BaziRuleHit, BaziRuleTable, BaziRuleTopic, MatchBaziRules,
} from "./types";
import { BAZI_TOPICS } from "../baziDiagnosis";

const RULE_TOPICS: readonly BaziRuleTopic[] = [...BAZI_TOPICS, "foundation", "timing", "education", "other"];
const LINEAGES = ["main", "supplementary"] as const;
const SENSITIVITIES = ["none", "soften", "adminOnly"] as const;
const SCOPES = ["natal", "luck", "annual"] as const;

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

function condReferencesYear(c: BaziCond): boolean {
  if ("pred" in c) return argsReferenceYear(c.pred, c.args ?? {});
  if ("all" in c) return c.all.some(condReferencesYear);
  if ("any" in c) return c.any.some(condReferencesYear);
  return condReferencesYear(c.not);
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
  const whenIssues = validateBaziCond(r.when, "when");
  out.push(...whenIssues);
  const unlessIssues = r.unless === undefined ? [] : validateBaziCond(r.unless, "unless");
  out.push(...unlessIssues);
  if (whenIssues.length === 0 && SCOPES.includes(r.scope as "natal")) {
    const usesYear = condReferencesYear(rule.when) || (rule.unless !== undefined && unlessIssues.length === 0 && condReferencesYear(rule.unless));
    if (rule.scope === "natal" && usesYear) out.push("scope 为 natal，但条件引用了大运 / 流年（原局判定时取不到）");
    if (rule.scope !== "natal" && !condReferencesYear(rule.when)) out.push(`scope 为 ${rule.scope}，但 when 未涉及大运 / 流年（会逐年重复命中）`);
  }
  if (r.overrides !== undefined && !Array.isArray(r.overrides)) out.push("overrides 必须是数组");
  return out;
}

/** 规则表校验：返回有问题的规则及其问题清单（空数组 = 全表合法）。供载入时使用。 */
export function validateBaziRuleTable(table: BaziRuleTable): { ruleId: string; issuesZh: string[] }[] {
  const rules = Array.isArray(table?.rules) ? table.rules : [];
  const byId = new Map<string, BaziRule[]>();
  for (const r of rules) byId.set(r?.id, [...(byId.get(r?.id) ?? []), r]);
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

/** 某条规则在某个上下文中的判定结果 */
function judge(rule: BaziRule, ctx: BaziFactContext): { hit: boolean; evidence: string[]; unknown?: string } {
  const w = evalCond(rule.when, ctx);
  if (w.v === false) return { hit: false, evidence: [] };
  if (w.v === "unknown") return { hit: false, evidence: [], unknown: `条件无法判定：${Array.from(new Set(w.unknownReasons)).join("；")}` };
  if (rule.unless) {
    const u = evalCond(rule.unless, ctx);
    if (u.v === true) return { hit: false, evidence: [] };
    if (u.v === "unknown") return { hit: false, evidence: [], unknown: `例外条件无法判定：${Array.from(new Set(u.unknownReasons)).join("；")}` };
  }
  return { hit: true, evidence: w.evidence };
}

export const matchBaziRules: MatchBaziRules = (table: BaziRuleTable, chart: BaziChart, years: YearContext[], topics: readonly BaziRuleTopic[]): BaziMatchResult => {
  const hits: BaziRuleHit[] = [];
  const unevaluable: BaziMatchResult["unevaluable"] = [];
  const wanted = new Set(topics);
  for (const rule of table.rules) {
    if (rule.topic !== "foundation" && !wanted.has(rule.topic)) continue;
    const issues = ruleIssues(rule);
    if (issues.length) {
      unevaluable.push({ ruleId: rule.id, reasonZh: issues.join("；") });
      continue;
    }
    if (rule.gender && rule.gender !== chart.input.gender) continue;
    const mk = (year: number | null, evidence: string[]): BaziRuleHit => ({
      ruleId: rule.id, topic: rule.topic, lineage: rule.lineage, sensitivity: rule.sensitivity, scope: rule.scope,
      year, conclusionZh: rule.conclusionZh, ruleZh: rule.ruleZh, evidenceZh: evidence,
    });
    const unknowns = new Set<string>();
    if (rule.scope === "natal") {
      const j = judge(rule, { chart });
      if (j.hit) hits.push(mk(null, j.evidence));
      if (j.unknown) unknowns.add(j.unknown);
    } else {
      for (const y of years) {
        const j = judge(rule, { chart, year: y });
        if (j.hit) hits.push(mk(y.year, j.evidence));
        if (j.unknown) unknowns.add(`${y.year} 年${j.unknown}`);
      }
    }
    if (unknowns.size) unevaluable.push({ ruleId: rule.id, reasonZh: Array.from(unknowns).join("；") });
  }
  // 主体系覆盖补充体系
  const byId = new Map(table.rules.map((r) => [r.id, r]));
  const drop = new Set<BaziRuleHit>();
  for (const h of hits) {
    if (h.lineage !== "main") continue;
    for (const t of byId.get(h.ruleId)?.overrides ?? []) {
      if (byId.get(t)?.lineage !== "supplementary") continue;
      for (const x of hits) if (x.ruleId === t && (h.year === null || x.year === h.year)) drop.add(x);
    }
  }
  return { tableVersion: table.version, hits: hits.filter((h) => !drop.has(h)), unevaluable };
};
