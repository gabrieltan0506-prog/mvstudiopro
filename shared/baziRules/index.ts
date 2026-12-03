/**
 * 八字规则：谓词登记表 + 匹配器 + 规则表形状。
 * 本目录不含任何课程规则正文；规则数据由服务端运行时载入。
 */
export * from "./types";
export {
  BAZI_PREDICATES, BaziUndeterminedError, TEN_GODS, TEN_GOD_GROUPS, NATAL_POSITIONS, ALL_POSITIONS,
  STEM_RELATION_TYPES, BRANCH_RELATION_TYPES, ECHO_RELATION_TYPES,
  type BaziPredicateDef, type BaziPredicateName, type BaziPredicateResult, type BaziPos, type BaziLayer,
  type BaziRelType, type TenGodGroup, type TenGodSel,
} from "./predicates";
export { matchBaziRules, validateBaziRuleTable, validateBaziCond, describeCond } from "./matcher";
