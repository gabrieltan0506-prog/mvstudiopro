/**
 * 「国学传统 · 盲派八字诊断」服务端入口。
 * 成文提示词全文：./prompts.ts（开篇、勾选项）与 ./frame.ts（报告框架、多线合看）。
 */
export {
  BaziDiagnosisError,
  baziDiagnosisCapability,
  baziGetInputSchema,
  baziQuoteInputSchema,
  getBaziDiagnosis,
  quoteBaziDiagnosis,
  recoverInterruptedBaziDiagnosisJobs,
  startBaziDiagnosis,
  streamBaziDiagnosis,
  type BaziDiagnosisDeps,
  type BaziDiagnosisUser,
} from "./service";
export { loadBaziRuleTable, BaziRuleTableUnavailableError } from "./ruleTable";
export { BAZI_JOB_ID_RE } from "./constants";
