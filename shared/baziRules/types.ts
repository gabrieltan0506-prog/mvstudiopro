/**
 * 八字规则表的形状（规则代码化的落点）。
 *
 * 规则 = 机器可判定的条件（Cond，落在 shared/bazi 的计算结果上）+ 结论。函数先命中规则，命中结果再交给成文环节。
 * 本目录只放「形状、谓词、匹配器」，不放任何规则正文；规则数据由服务端在运行时载入，不进前端包。
 */
import type { BaziChart, MonthContext, TimingOptions, YearContext } from "../bazi";
import type { BaziTopic } from "../baziDiagnosis";

/** 规则主题：六个勾选项 + 底层主题（底层规则为断事规则提供中间结论） */
export type BaziRuleTopic = BaziTopic | "foundation" | "timing" | "education" | "other";

/** 体系：主体系优先，补充体系可被主体系覆盖 */
export type BaziRuleLineage = "main" | "supplementary";

/**
 * 敏感分级：
 * - none：正常输出
 * - soften：必须警示（哪方面、大约何时、怎么防），措辞婉转但不省略不淡化
 * - adminOnly：化解仪式、具体治疗建议、罪名定性——完整保留，只有管理员可见
 */
export type BaziRuleSensitivity = "none" | "soften" | "adminOnly";

/** 规则生效层：原局 / 大运 / 流年 / 流月。luck、annual 规则逐年判定；month 规则对调用方给出的年份逐月判定。 */
export type BaziRuleScope = "natal" | "luck" | "annual" | "month";

/**
 * 规则治理状态（缺省按 verified）：
 * - verified：主体系明确讲过并确认；
 * - schoolSpecific：流派特有口径（可用，但与通行说法不同，成文时须注明）；
 * - caseOnly：只在一个命例里出现过，未上升为通则；
 * - disputed：有争议 / 与其他规则冲突、待裁定。
 * caseOnly 与 disputed 默认不参与匹配（考题台可用 includeStatuses 放开对比）。
 */
export type BaziRuleStatus = "verified" | "schoolSpecific" | "caseOnly" | "disputed";

/**
 * 原局字选择器：选出原局中的若干字（天干或地支）。各项同时满足；全部缺省 = 原局全部八字。
 * - positions：原局柱位；kind：只取天干 / 只取地支；chars：干支字；
 * - tenGods：十神（组）名，天干按天干十神（日干为「日主」），地支按本气十神；
 * - role：yinYangLone = 实际阴阳下独阴 / 独阳命局中的那个孤字（见 yinYang 谓词；非独阴独阳则选不出）；
 *   dayLu = 原局地支中的日主之禄（原局无禄时含作半个禄的刃）。
 */
export interface BaziCharSelector {
  positions?: Array<"year" | "month" | "day" | "hour">;
  kind?: "stem" | "branch";
  chars?: string[];
  tenGods?: string[];
  role?: "yinYangLone" | "dayLu";
}

/** 逐年 / 逐月规则依附的原局主题：原局规则 id、或原局目标字（两者都给时两者都须成立） */
export interface BaziRuleAnchor {
  /** 依附的原局（scope natal）规则 id：该规则在本盘命中，anchor 才成立 */
  ruleId?: string;
  /** 原局目标字：选得出至少一个字，anchor 才成立；也是阶段门里「大运对它有到位或关系」的对象 */
  target?: BaziCharSelector;
}

/**
 * 应期下钻（到月、到日）的触发声明。
 * - target：原局里被触发的字（缺省取 anchor.target）；chars：直接给触发字（流月干或支为其一即触发）；
 * - via：流月对 target 的哪种作用算触发（缺省 arrive + release；给了 chars / tenGods 而没给 via 时只认 chars / tenGods）：
 *   arrive = 到位（同字 / 禄 / 原身等，见 detectArrivals）；release = 解除原局「待」状态；
 *   combine = 五合 / 六合；clash = 天干冲 / 六冲；generate = 流月干或支五行生它（只到月，不下钻到日）；
 * - arrivalKinds：arrive 认哪些到位类型（缺省 sameChar、lu、yuanshen）；hardOnly：只认 hard 到位（缺省 true）；
 * - tenGods：流月天干或地支本气的十神为其一即触发（如「比劫到」），下钻到日时取日干十神为其一的日子。
 */
export interface BaziRuleTrigger {
  target?: BaziCharSelector;
  chars?: string[];
  tenGods?: string[];
  via?: Array<"arrive" | "release" | "combine" | "clash" | "generate">;
  arrivalKinds?: string[];
  hardOnly?: boolean;
}

/** 条件：谓词调用或布尔组合。谓词名与参数见 predicates.ts 的登记表。 */
export type BaziCond =
  | { pred: string; args?: Record<string, unknown> }
  | { all: BaziCond[] }
  | { any: BaziCond[] }
  | { not: BaziCond };

/** 规则适用年龄区间（周岁近似，见 BaziRule.ageRange） */
export interface BaziRuleAgeRange {
  min?: number;
  max?: number;
}

export interface BaziRule {
  /** 永久 id（冻结后不变） */
  id: string;
  topic: BaziRuleTopic;
  lineage: BaziRuleLineage;
  sensitivity: BaziRuleSensitivity;
  scope: BaziRuleScope;
  /** 仅对某一性别生效；缺省不限 */
  gender?: "male" | "female";
  /**
   * 仅在命主当年年龄落在此区间（含两端）时生效；缺省不限。
   * 年龄取法：周岁近似 = 该命中所在干支年 − 出生公历年（chart.input.gregorian.year），即命主在该年内满的岁数，不看生日前后。
   * 只过滤流年 / 流月 / 大运层（scope ≠ natal）的逐年、逐月命中；原局（natal）规则不受此字段影响。
   * min、max 至少给一个，须为非负整数且 min ≤ max。
   */
  ageRange?: BaziRuleAgeRange;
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
  /** 逐年 / 逐月规则依附的原局规则或原局目标字（阶段门用；natal 规则不用） */
  anchor?: BaziRuleAnchor;
  /** 治理状态（缺省 verified） */
  status?: BaziRuleStatus;
  /** 反证：命中后再判，成立则撤销该命中（无法判定则命中降为线索） */
  counter?: BaziCond;
  /** 这条规则应的是什么事（给成文环节；应期候选带上） */
  eventZh?: string;
  /** 应事所属的勾选主题（topic 为 timing 等底层主题时，供应期候选归类与互证用） */
  eventTopic?: BaziTopic;
  /** 应期由哪个字的到位 / 冲合解除触发（下钻到月、日用） */
  trigger?: BaziRuleTrigger;
}

export interface BaziRuleTable {
  /** 规则表版本（进结果存档，便于回溯） */
  version: string;
  builtAt: string;
  rules: BaziRule[];
}

/** 谓词判定时可见的事实：原局 + （逐年判定时）当年上下文 + （逐月判定时）当月上下文 */
export interface BaziFactContext {
  chart: BaziChart;
  /** scope 为 luck / annual / month 的规则判定时提供（month 规则为所在年） */
  year?: YearContext;
  /** scope 为 month 的规则逐月判定时提供；此时「大运」取当月所行大运 */
  month?: MonthContext;
  /** 计算层应期选项（大运分运、禄表、大限表等；缺省按引擎默认） */
  timing?: TimingOptions;
}

/** 命中的流月 */
export interface BaziHitMonth {
  /** 干支年内序号：1 = 寅月 … 12 = 丑月 */
  monthNo: number;
  /** 月建干支，如「甲辰」 */
  ganzhi: string;
  /** 公历起止，如「4/5–5/4」（只有月 / 日；带年的见 startIso / endIso） */
  rangeZh: string;
  /** 起：交本月之节的北京日期 YYYY-MM-DD（1.5.1 起；子月、丑月可能已在下一公历年） */
  startIso?: string;
  /** 止：下一节前一天的北京日期 YYYY-MM-DD（含，1.5.1 起） */
  endIso?: string;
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
  /** 命中依据（哪几个字、哪种关系），给成文环节与调试看 */
  evidenceZh: string[];
  /**
   * 逐年 / 逐月命中的分级：timing = 应期（anchor 成立且当前大运对 anchor 目标有到位或关系）；
   * clue = 线索（不带 anchor、anchor 不成立、或大运未引动）——线索不出年份断语。natal 命中无此字段。
   */
  grade?: "timing" | "clue";
  /** 当年（当月）所行大运干支（逐年 / 逐月命中；供下游合并同一步大运的重复年） */
  luckGanzhi?: string;
  /**
   * 当年（当月）这步运当令的是哪一半（1.6.0 起，与 luckGanzhi 同时给出）：stem = 前五年（运干）、branch = 后五年（运支）、
   * switch = 干转支的那一年（两半各管一段）、whole = 十年统看（luckSplitMode = whole 或统看条件）。
   */
  luckHalf?: BaziLuckHalf;
  /** 流月命中（scope month） */
  month?: BaziHitMonth;
  /** 解析出的触发字（原局目标字 + trigger.chars），如「日干丁」「酉」 */
  triggerChars?: string[];
  /** 分级的说明（anchor / 阶段门 / 反证），给调试看；原局命中降级时为降级原因 */
  gradeNoteZh?: string[];
  /**
   * 反证（counter）判不了而降级（1.5.1 起）：逐年 / 逐月命中此时 grade 必为 clue；
   * 原局命中照样列出，但只作线索——不作阶段门的 anchor，挂在它上面的逐年 / 逐月命中一律记线索。
   */
  downgraded?: boolean;
}

/**
 * 互证用的结构层：星动 / 宫动 / 岁运引动 / 原局结构响应；
 * 1.5.0 起加 库动（tomb：流年 / 流月冲刑开原局墓库）、岁运互动（luckShift：交运当年或次年）。
 */
export type BaziTimingLayer = "star" | "palace" | "tomb" | "luckShift" | "stir" | "natal";

/**
 * 主题星的一项：十神（组）名 / 「日主」/ 「禄」（日主之禄支，含作半禄的刃），
 * 或带位置限定的 { star, positions }（只认原局那几柱上的字）。
 */
export type BaziTopicStarSpec = string | { star: string; positions?: Array<"year" | "month" | "day" | "hour"> };

/** 应期候选：一条应期命中落到的年（及月、日） */
export interface BaziTimingCandidate {
  ruleId: string;
  /** 应事主题（规则的 eventTopic，缺省为规则 topic） */
  topic: BaziRuleTopic;
  /** 干支年（与 YearContext.year 同号） */
  year: number;
  /** 当年流年干支 */
  yearGanzhi: string;
  /** 当年所行大运干支（未起运为空） */
  luckGanzhi?: string;
  /** 这步运当令的一半（见 BaziRuleHit.luckHalf；1.6.0 起） */
  luckHalf?: BaziLuckHalf;
  monthNo?: number;
  monthGanzhi?: string;
  /** 月的公历起止，如「4/5–5/4」（只有月 / 日；带年的见 monthGregorian） */
  monthRangeZh?: string;
  /**
   * 月的公历起止（北京日期，带年；1.5.1 起）。子月、丑月常跨到下一公历年：startYear / endYear 可能与 year 不同。
   * endIso 为下一节前一天（含），与 datesZh 的归属一致；rangeZh 如「2025/12/7–2026/1/4」。
   */
  monthGregorian?: { startIso: string; endIso: string; startYear: number; endYear: number; rangeZh: string };
  /** 触发日的干支表述，如「甲辰月庚日」（多组以「、」分隔） */
  dayWhenZh?: string;
  /** 触发日的公历日期（月/日） */
  datesZh?: string[];
  /** 触发日的公历日期 YYYY-MM-DD（带年，与 datesZh 一一对应；1.5.1 起） */
  datesIso?: string[];
  /** most = 同一主题同一年（月）有 ≥2 类独立结构层互证（且在每主题年 / 月上限内）；possible = 其余 */
  likelihood: "most" | "possible";
  /** 互证用到的结构层（含义见 BaziTimingLayer） */
  layers: BaziTimingLayer[];
  /**
   * 独立结构层数（1.5.1 起）：layers 中除去与阶段门前提重复的 natal 层（原局结构响应只来自本候选自己的 anchor.ruleId 时不计）。
   * likelihood 按它定。
   */
  independentLayerCount?: number;
  /** 依据：规则命中依据 + 月 / 日触发 + 各结构层的证据 */
  evidenceZh: string[];
  eventZh?: string;
  sensitivity: BaziRuleSensitivity;
}

export interface BaziMatchResult {
  tableVersion: string;
  hits: BaziRuleHit[];
  /** 条件里用到了未登记谓词的规则（不算命中，也不静默丢弃） */
  unevaluable: { ruleId: string; reasonZh: string }[];
  /** 应期候选（由 grade = timing 的命中下钻而来；见 collectTimingCandidates） */
  timingCandidates?: BaziTimingCandidate[];
  /** 被反证撤销的命中（给调试看） */
  countered?: { ruleId: string; year: number | null; monthNo?: number; evidenceZh: string[] }[];
}

/** 互证的主题星与宫位（缺省见 matcher 的 DEFAULT_TOPIC_STARS / DEFAULT_TOPIC_PALACES） */
export interface BaziTimingCandidateOptions {
  /** 每个主题最多几个「最可能」年份（缺省 3；超出的按独立层数、不同规则数降为 possible） */
  maxMostYearsPerTopic?: number;
  /** 每个主题最多几个「最可能」月份（缺省 3，跨年合计；超出的按本月自身层数、独立层数、不同规则数降为 possible；1.5.1 起） */
  maxMostMonthsPerTopic?: number;
  /** 主题 → 相关十神（星）；按性别给 */
  topicStars?: Partial<Record<BaziRuleTopic, { male: BaziTopicStarSpec[]; female: BaziTopicStarSpec[] }>>;
  /** 主题 → 宫位（原局柱位，看其地支） */
  topicPalaces?: Partial<Record<BaziRuleTopic, Array<"year" | "month" | "day" | "hour">>>;
  /** 1.5.0 新增的两类互证（缺省都开）：tomb = 库动；luckShift = 交运前后（1.8.0 起含交运前一年） */
  signalLayers?: { tomb?: boolean; luckShift?: boolean };
  /**
   * 库动的力量口径：byPosition（1.8.0 起缺省，站长 2026-12-04 定案：家里的库刑冲即开不看力量，外面的库力量不够不开、比不出来降权，
   * 原局已成三合全局的库岁运冲刑开不了）；downgrade（1.5.0–1.7.0 缺省：不占优只降权）；strict：开库方力量明显弱的不计
   */
  tombOpenForce?: "byPosition" | "downgrade" | "strict";
}

/** 一步大运当令的一半（见 BaziRuleHit.luckHalf） */
export type BaziLuckHalf = "stem" | "branch" | "switch" | "whole";

/** 匹配器选项（全部可选；不给时行为与旧版一致，只多出 grade / luckGanzhi 与应期候选） */
export interface BaziMatchOptions {
  /** 逐月判定用的流月上下文（getMonthsContext 的结果，可多年）；给了就不看 monthYears */
  months?: MonthContext[];
  /** 要逐月判定的干支年（如 baziMonthlyYears 的结果）；匹配器自己调 getMonthsContext。不给则不判月 */
  monthYears?: number[];
  /** 参与匹配的治理状态（缺省 verified、schoolSpecific；规则未写 status 按 verified） */
  includeStatuses?: BaziRuleStatus[];
  /** 计算层应期选项（传给 luckHalfOf / detectArrivals / daxianOf 等）；yearBoundary 只支持 lichun，给别的值直接报错 */
  timing?: TimingOptions;
  /** 是否产出应期候选（缺省 true）；可给候选选项 */
  candidates?: boolean | BaziTimingCandidateOptions;
}

/** 匹配器签名（实现见 matcher.ts）：主体系命中时，被它 overrides 的补充规则命中要剔除。第 5 个参数可选。 */
export type MatchBaziRules = (
  table: BaziRuleTable, chart: BaziChart, years: YearContext[], topics: readonly BaziRuleTopic[], opts?: BaziMatchOptions,
) => BaziMatchResult;
