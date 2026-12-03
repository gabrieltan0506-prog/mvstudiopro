/**
 * 八字规则表的形状（规则代码化的落点）。
 *
 * 规则 = 机器可判定的条件（Cond，落在 shared/bazi 的计算结果上）+ 结论。函数先命中规则，命中结果再交给成文环节。
 * 本目录只放「形状、谓词、匹配器」，不放任何课程规则正文；规则数据由服务端在运行时载入，不进前端包。
 */
import type { BaziChart, YearContext } from "../bazi";
import type { BaziTopic } from "../baziDiagnosis";

/** 规则主题：六个勾选项 + 底层主题（底层规则为断事规则提供中间结论） */
export type BaziRuleTopic = BaziTopic | "foundation" | "timing" | "education" | "other";

/** 体系：主体系（44 课）优先，补充体系可被主体系覆盖 */
export type BaziRuleLineage = "main" | "supplementary";

/**
 * 敏感分级：
 * - none：正常输出
 * - soften：必须警示（哪方面、大约何时、怎么防），措辞婉转但不省略不淡化
 * - adminOnly：化解仪式、具体治疗建议、罪名定性——完整保留，只有站长本人可见
 */
export type BaziRuleSensitivity = "none" | "soften" | "adminOnly";

/** 规则生效层：原局 / 大运 / 流年。luck、annual 规则逐年判定。 */
export type BaziRuleScope = "natal" | "luck" | "annual";

/** 条件：谓词调用或布尔组合。谓词名与参数见 predicates.ts 的登记表。 */
export type BaziCond =
  | { pred: string; args?: Record<string, unknown> }
  | { all: BaziCond[] }
  | { any: BaziCond[] }
  | { not: BaziCond };

export interface BaziRule {
  /** 永久 id（冻结后不变） */
  id: string;
  topic: BaziRuleTopic;
  lineage: BaziRuleLineage;
  sensitivity: BaziRuleSensitivity;
  scope: BaziRuleScope;
  /** 仅对某一性别生效；缺省不限 */
  gender?: "male" | "female";
  when: BaziCond;
  /** 例外：命中则本规则不成立 */
  unless?: BaziCond;
  /** 结论（给成文环节的事实，不直接给用户） */
  conclusionZh: string;
  /** 规则原文（给成文环节参考） */
  ruleZh: string;
  /** 被本规则覆盖的补充体系规则 id（主体系覆盖补充体系） */
  overrides?: string[];
  /** 追溯：来源规则 id */
  sourceIds: string[];
}

export interface BaziRuleTable {
  /** 规则表版本（进结果存档，便于回溯） */
  version: string;
  builtAt: string;
  rules: BaziRule[];
}

/** 谓词判定时可见的事实：原局 + （逐年判定时）当年上下文 */
export interface BaziFactContext {
  chart: BaziChart;
  /** scope 为 luck / annual 的规则逐年判定时提供 */
  year?: YearContext;
}

export interface BaziRuleHit {
  ruleId: string;
  topic: BaziRuleTopic;
  lineage: BaziRuleLineage;
  sensitivity: BaziRuleSensitivity;
  scope: BaziRuleScope;
  /** 命中的年份；natal 规则为 null */
  year: number | null;
  conclusionZh: string;
  ruleZh: string;
  /** 命中依据（哪几个字、哪种关系），给成文环节与站长调试看 */
  evidenceZh: string[];
}

export interface BaziMatchResult {
  tableVersion: string;
  hits: BaziRuleHit[];
  /** 条件里用到了未登记谓词的规则（不算命中，也不静默丢弃） */
  unevaluable: { ruleId: string; reasonZh: string }[];
}

/** 匹配器签名（实现见 matcher.ts）：主体系命中时，被它 overrides 的补充规则命中要剔除。 */
export type MatchBaziRules = (table: BaziRuleTable, chart: BaziChart, years: YearContext[], topics: readonly BaziRuleTopic[]) => BaziMatchResult;
