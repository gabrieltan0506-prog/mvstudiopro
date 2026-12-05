/**
 * 合婚计算层的接口（服务端只依赖这里的签名，测试注入假实现）。
 *
 * 计算层（server/services/baziMatch/，另一人实现中）导出：
 *   computeFreeMatch(input): BaziFreeMatchResult
 *   computeDeepMatchFacts(input, rulesData | null): BaziDeepMatchOutcome
 * 以及 rulesData.ts 的私有资料档载入。
 *
 * 【整合时】计算层合进同一分支后，把下面 realBaziMatchEngine 里的动态载入换成静态 import：
 *   import { computeFreeMatch, computeDeepMatchFacts } from "../baziMatch";
 *   import { loadBaziMatchRulesData } from "../baziMatch/rulesData";
 * 计算层尚未合入时，这里按约定的名字运行时载入；载入不到即视为不可用（免费档报错、深度档不扣费）。
 */
import {
  baziMatchRulesDataSchema,
  type BaziDeepMatchOutcome,
  type BaziFreeMatchResult,
  type BaziMatchDeepInput,
  type BaziMatchFreeInput,
  type BaziMatchRulesData,
} from "../../../shared/baziMatch";

/** 深度档计算输入：startYear 已由服务端定好（重启续跑、幂等重放都按同一起算年） */
export type BaziMatchDeepComputeInput = BaziMatchDeepInput & { startYear: number };

/** 私有资料档载入结果：载入不到返回 null（调用方不扣费） */
export type LoadedBaziMatchRules = { data: BaziMatchRulesData; version: string; objectName?: string; generation?: string };

export type BaziMatchEngine = {
  computeFree: (input: BaziMatchFreeInput) => BaziFreeMatchResult | Promise<BaziFreeMatchResult>;
  computeDeep: (input: BaziMatchDeepComputeInput, rules: BaziMatchRulesData | null) => BaziDeepMatchOutcome | Promise<BaziDeepMatchOutcome>;
  loadRules: () => Promise<LoadedBaziMatchRules | null>;
};

type EngineModule = {
  computeFreeMatch?: (input: BaziMatchFreeInput) => BaziFreeMatchResult;
  computeDeepMatchFacts?: (input: BaziMatchDeepComputeInput, rules: BaziMatchRulesData | null) => BaziDeepMatchOutcome;
};
type RulesModule = { loadBaziMatchRulesData?: () => Promise<unknown> };

// 计算层未合入前，模块路径用变量，避免本分支类型检查找不到模块；整合时改静态 import（见文件头）。
const ENGINE_SPECIFIER = "../baziMatch/index";
const RULES_SPECIFIER = "../baziMatch/rulesData";

async function engineModule(): Promise<EngineModule> {
  return (await import(/* @vite-ignore */ ENGINE_SPECIFIER)) as EngineModule;
}

/**
 * 资料档的返回形状兼容两种：直接返回 BaziMatchRulesData，或 { data, version?, objectName?, generation? }。
 * 一律再用契约 schema 校验一次；不过即视为不可用。
 */
export function normalizeLoadedRules(raw: unknown): LoadedBaziMatchRules | null {
  if (!raw || typeof raw !== "object") return null;
  const wrapped = raw as { data?: unknown; objectName?: unknown; generation?: unknown };
  const candidate = "data" in wrapped && wrapped.data && typeof wrapped.data === "object" ? wrapped.data : raw;
  const parsed = baziMatchRulesDataSchema.safeParse(candidate);
  if (!parsed.success) return null;
  return {
    data: parsed.data,
    version: parsed.data.version,
    ...(typeof wrapped.objectName === "string" ? { objectName: wrapped.objectName } : {}),
    ...(typeof wrapped.generation === "string" ? { generation: wrapped.generation } : {}),
  };
}

export const realBaziMatchEngine: BaziMatchEngine = {
  computeFree: async (input) => {
    const m = await engineModule();
    if (typeof m.computeFreeMatch !== "function") throw new Error("bazi_match_engine_missing");
    return m.computeFreeMatch(input);
  },
  computeDeep: async (input, rules) => {
    const m = await engineModule();
    if (typeof m.computeDeepMatchFacts !== "function") throw new Error("bazi_match_engine_missing");
    return m.computeDeepMatchFacts(input, rules);
  },
  loadRules: async () => {
    try {
      const m = (await import(/* @vite-ignore */ RULES_SPECIFIER)) as RulesModule;
      if (typeof m.loadBaziMatchRulesData !== "function") return null;
      return normalizeLoadedRules(await m.loadBaziMatchRulesData());
    } catch (error) {
      console.log(`[baziMatch] rules_unavailable ${error instanceof Error ? error.name : "error"}`);
      return null;
    }
  },
};
