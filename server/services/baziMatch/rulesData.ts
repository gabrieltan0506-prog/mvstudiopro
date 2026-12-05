/**
 * 合婚深度档的私有资料档载入与校验（比照八字诊断 ruleTable.ts）。
 *
 * 资料档不在仓库：运行时从默认桶对象读，对象名 env BAZI_MATCH_RULES_OBJECT，缺省 BAZI_MATCH_RULES_OBJECT_DEFAULT。
 * 资料档只放给客户看的说明文字（十神四栏、气场提示语、十神对照、婚期提示语），计算层只用它的鍵。
 *
 * 口径：
 * - 读不到 / 解析失败 / 校验不过 → 抛 BaziMatchRulesUnavailableError；调用方回「深度档不可用」，不扣费；
 * - 进程内缓存：BAZI_MATCH_RULES_CACHE_MS 内不回源；回源时 generation 未变沿用缓存；变了重新校验，新版不过即作废缓存并失败；
 * - 回源时存储读失败而缓存里有已校验版本 → 沿用缓存并记日志。
 */
import { BAZI_MATCH_RULES_OBJECT_DEFAULT, baziMatchRulesDataSchema, type BaziMatchRulesData } from "../../../shared/baziMatch";

export const BAZI_MATCH_RULES_CACHE_MS = 5 * 60_000;

export class BaziMatchRulesUnavailableError extends Error {
  constructor(readonly reason: "missing" | "unreadable" | "invalid", detail: string) {
    super(`bazi_match_rules_${reason}: ${detail}`);
    this.name = "BaziMatchRulesUnavailableError";
  }
}

export function baziMatchRulesObjectName(env: Record<string, string | undefined> = process.env): string {
  const v = (env.BAZI_MATCH_RULES_OBJECT ?? "").trim();
  return v || BAZI_MATCH_RULES_OBJECT_DEFAULT;
}

export type BaziMatchRulesValidation = { ok: true; data: BaziMatchRulesData } | { ok: false; issues: string[] };

/** 校验资料档（结构不对整份不可用；不做逐条剔除——文字缺了由成文跳过，鍵名错了整份拒收） */
export function validateBaziMatchRulesData(raw: unknown): BaziMatchRulesValidation {
  const r = baziMatchRulesDataSchema.safeParse(raw);
  if (!r.success) return { ok: false, issues: r.error.issues.slice(0, 20).map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`) };
  const bad = [...Object.keys(r.data.contrast.complement), ...Object.keys(r.data.contrast.clash)].filter((k) => !CONTRAST_KEY_RE.test(k));
  if (bad.length) return { ok: false, issues: bad.slice(0, 20).map((k) => `contrast 鍵不合格式：${k}`) };
  return { ok: true, data: r.data };
}

const TG = "(?:比肩|劫财|食神|伤官|偏财|正财|七杀|正官|偏印|正印)";
const CONTRAST_KEY_RE = new RegExp(`^(?:${TG}\\|${TG}|female:${TG}\\|male:${TG}|sameHeaviest)$`);

export type BaziMatchRulesDeps = {
  fetch: (objectName: string) => Promise<{ buffer: Buffer; generation: string } | null>;
  now: () => number;
  log: (line: string) => void;
  env?: Record<string, string | undefined>;
};

export type LoadedBaziMatchRules = { data: BaziMatchRulesData; version: string; objectName: string; generation: string; loadedAt: number };
type CacheEntry = LoadedBaziMatchRules & { checkedAt: number };
const cache = new Map<string, CacheEntry>();

/** 仅测试用 */
export function resetBaziMatchRulesCacheForTest() {
  cache.clear();
}

export async function loadBaziMatchRules(deps: BaziMatchRulesDeps): Promise<LoadedBaziMatchRules> {
  const objectName = baziMatchRulesObjectName(deps.env);
  const now = deps.now();
  const cached = cache.get(objectName);
  if (cached && now - cached.checkedAt < BAZI_MATCH_RULES_CACHE_MS) return strip(cached);
  let fetched: { buffer: Buffer; generation: string } | null;
  try {
    fetched = await deps.fetch(objectName);
  } catch (error) {
    if (cached) {
      deps.log(`[baziMatch] rules_fetch_failed_use_cache version=${cached.version} ${error instanceof Error ? error.name : "error"}`);
      cached.checkedAt = now;
      return strip(cached);
    }
    throw new BaziMatchRulesUnavailableError("unreadable", error instanceof Error ? error.message : String(error));
  }
  if (!fetched) {
    cache.delete(objectName);
    throw new BaziMatchRulesUnavailableError("missing", objectName);
  }
  if (cached && cached.generation === fetched.generation) {
    cached.checkedAt = now;
    return strip(cached);
  }
  let raw: unknown;
  try {
    raw = JSON.parse(fetched.buffer.toString("utf8"));
  } catch (error) {
    cache.delete(objectName);
    throw new BaziMatchRulesUnavailableError("unreadable", `json: ${error instanceof Error ? error.message : String(error)}`);
  }
  const v = validateBaziMatchRulesData(raw);
  if (!v.ok) {
    cache.delete(objectName);
    deps.log(`[baziMatch] rules_invalid object=${objectName} generation=${fetched.generation} issues=${v.issues.length}`);
    throw new BaziMatchRulesUnavailableError("invalid", v.issues.slice(0, 5).join("; "));
  }
  const entry: CacheEntry = { data: v.data, version: v.data.version, objectName, generation: fetched.generation, loadedAt: now, checkedAt: now };
  cache.set(objectName, entry);
  deps.log(`[baziMatch] rules_loaded version=${entry.version} generation=${fetched.generation}`);
  return strip(entry);
}

/** 载入；不可用时返回 null 与原因（给 computeDeepMatchFacts 用：null → 深度档不可用、不扣费） */
export async function tryLoadBaziMatchRules(deps: BaziMatchRulesDeps): Promise<{ data: BaziMatchRulesData | null; reason?: "rulesMissing" | "rulesInvalid" }> {
  try {
    return { data: (await loadBaziMatchRules(deps)).data };
  } catch (error) {
    const reason = error instanceof BaziMatchRulesUnavailableError && error.reason === "invalid" ? "rulesInvalid" : "rulesMissing";
    deps.log(`[baziMatch] rules_unavailable ${error instanceof Error ? error.message : String(error)}`);
    return { data: null, reason };
  }
}

function strip(e: CacheEntry): LoadedBaziMatchRules {
  return { data: e.data, version: e.version, objectName: e.objectName, generation: e.generation, loadedAt: e.loadedAt };
}
