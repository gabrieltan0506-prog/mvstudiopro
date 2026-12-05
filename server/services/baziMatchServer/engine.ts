/**
 * 合婚计算层的接口（服务端只依赖这里的签名，测试注入假实现）。
 *
 * 计算层 server/services/baziMatch/ 导出：
 *   computeFreeMatch(input): BaziFreeMatchResult
 *   computeDeepMatchFacts(input, rulesData | null): BaziDeepMatchOutcome
 *   loadBaziMatchRules(deps): Promise<{ data, version, objectName, generation, loadedAt }>（读不到 / 校验不过抛 BaziMatchRulesUnavailableError）
 * 资料档从默认桶读（对象名 env BAZI_MATCH_RULES_OBJECT，缺省 BAZI_MATCH_RULES_OBJECT_DEFAULT），载入不到即视为不可用（深度档不扣费）。
 */
import {
  type BaziDeepMatchOutcome,
  type BaziFreeMatchResult,
  type BaziMatchDeepInput,
  type BaziMatchFreeInput,
  type BaziMatchRulesData,
} from "../../../shared/baziMatch";
import { computeDeepMatchFacts, computeFreeMatch } from "../baziMatch";
import { loadBaziMatchRules } from "../baziMatch/rulesData";

/** 深度档计算输入：startYear 已由服务端定好（重启续跑、幂等重放都按同一起算年） */
export type BaziMatchDeepComputeInput = BaziMatchDeepInput & { startYear: number };

/** 私有资料档载入结果：载入不到返回 null（调用方不扣费） */
export type LoadedBaziMatchRules = { data: BaziMatchRulesData; version: string; objectName?: string; generation?: string };

export type BaziMatchEngine = {
  computeFree: (input: BaziMatchFreeInput) => BaziFreeMatchResult | Promise<BaziFreeMatchResult>;
  computeDeep: (input: BaziMatchDeepComputeInput, rules: BaziMatchRulesData | null) => BaziDeepMatchOutcome | Promise<BaziDeepMatchOutcome>;
  loadRules: () => Promise<LoadedBaziMatchRules | null>;
};

let gcsModule: typeof import("../gcs") | undefined;
async function gcs() {
  gcsModule ??= await import("../gcs");
  return gcsModule;
}
const gcsNotFound = (error: unknown) => error instanceof Error && /^gcs_(?:stat|download)_failed:404(?:$|:)/.test(error.message);

/** 从默认桶读资料档（带 generation，供计算层缓存比对）；对象不存在返回 null */
async function fetchRulesObject(objectName: string): Promise<{ buffer: Buffer; generation: string } | null> {
  const g = await gcs();
  try {
    const r = await g.downloadGcsObjectVersioned({ gcsUri: `gs://${g.getGcsBucketName()}/${objectName}` });
    return { buffer: r.buffer, generation: r.generation };
  } catch (error) {
    if (gcsNotFound(error)) return null;
    throw error;
  }
}

export const realBaziMatchEngine: BaziMatchEngine = {
  computeFree: (input) => computeFreeMatch(input),
  computeDeep: (input, rules) => computeDeepMatchFacts(input, rules),
  loadRules: async () => {
    try {
      const loaded = await loadBaziMatchRules({ fetch: fetchRulesObject, now: () => Date.now(), log: (line) => console.log(line) });
      return { data: loaded.data, version: loaded.version, objectName: loaded.objectName, generation: loaded.generation };
    } catch (error) {
      console.log(`[baziMatch] rules_unavailable ${error instanceof Error ? error.name : "error"}`);
      return null;
    }
  },
};
