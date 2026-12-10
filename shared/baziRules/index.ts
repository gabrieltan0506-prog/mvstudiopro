/**
 * 八字规则：谓词登记表 + 匹配器 + 规则表形状。
 * 本目录不含任何规则正文；规则数据由服务端运行时载入。
 */
export * from "./types";
export {
  BAZI_PREDICATES, BaziUndeterminedError, TEN_GODS, TEN_GOD_GROUPS, NATAL_POSITIONS, ALL_POSITIONS, EXTERNAL_POSITIONS,
  STEM_RELATION_TYPES, BRANCH_RELATION_TYPES, ECHO_RELATION_TYPES,
  analyzeYinYang, charSelectorSchema, dayLuInfo, natalCharsOf, selectNatalChars, yinYangPlainZh,
  type BaziExtPos, type BaziNatalChar, type YinYangAnalysis, type BaziPredicateDef, type BaziPredicateName, type BaziPredicateResult, type BaziPos, type BaziLayer,
  type BaziRelType, type TenGodGroup, type TenGodSel,
} from "./predicates";
export {
  matchBaziRules, validateBaziRuleTable, validateBaziCond, describeCond, collectTimingCandidates, baziRuleTableWarnings, prepareBaziRuleTable,
  DEFAULT_INCLUDED_STATUSES, DEFAULT_TOPIC_STARS, DEFAULT_TOPIC_PALACES, TOPIC_STAR_BASIS, natalCharIsTopicStar, topicStarCharsOf, baziAgeInYear, ruleAgeAllows,
  type CollectTimingOptions,
} from "./matcher";
