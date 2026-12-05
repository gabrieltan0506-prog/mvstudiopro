/**
 * 「国学传统 · 合婚」服务端入口（契约 shared/baziMatch.ts）。
 * 计算层在 server/services/baziMatch/，经 ./engine.ts 接入（测试可注入假实现）。
 */
export {
  BAZI_MATCH_JOB_ID_RE,
  BaziMatchError,
  baziMatchGetInputSchema,
  getBaziMatchDeep,
  getBaziMatchFreeQuota,
  quoteBaziMatchDeep,
  recoverInterruptedBaziMatchJobs,
  runBaziMatchFree,
  startBaziMatchDeep,
  streamBaziMatchDeep,
  type BaziMatchDeepView,
  type BaziMatchDeps,
  type BaziMatchFreeQuotaView,
  type BaziMatchFreeResponse,
  type BaziMatchStreamEvent,
  type BaziMatchUser,
} from "./service";
export type { BaziMatchReport } from "./validate";
