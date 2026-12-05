/**
 * 「国学传统 · 合婚」服务端入口（契约 shared/baziMatch.ts）。
 * 计算层在 server/services/baziMatch/（另一人实现），这里只依赖其导出签名，见 ./engine.ts。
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
