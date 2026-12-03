/**
 * 规则表载入：规则数据是课程内容，不在仓库里，运行时从默认桶对象读（对象名 env BAZI_RULE_TABLE_OBJECT，
 * 缺省 bazi-rules/current/rules.json）。载入后跑 validateBaziRuleTable；进程内缓存并带版本（规则表 version + 对象 generation）。
 *
 * 口径：
 * - 首次读不到 / 解析失败 / 全表不可用（表级问题或有效规则数为 0）→ 抛 BaziRuleTableUnavailableError（调用方以业务句失败、不扣费）；
 * - 个别规则校验不过 → 剔除、记日志，并随每单存进 match.json，其余照用；
 * - 缓存过期回源：generation 未变 → 沿用缓存；变了 → 重新校验，新版不过即作废缓存并失败（不静默沿用旧版）；
 * - 回源时存储读失败（瞬时故障）而缓存里有已校验版本 → 沿用缓存并记日志。
 */
import type { BaziRuleTable } from "../../../shared/baziRules/types";
import { BAZI_RULE_TABLE_CACHE_MS, baziRuleTableObjectName } from "./constants";

export class BaziRuleTableUnavailableError extends Error {
  constructor(readonly reason: "missing" | "unreadable" | "invalid", detail: string) {
    super(`bazi_rule_table_${reason}: ${detail}`);
    this.name = "BaziRuleTableUnavailableError";
  }
}

export type BaziRuleTableProblem = { ruleId: string; issuesZh: string[] };
/** 校验结果：过 = 可用表（已剔除有问题的规则，dropped 记下剔除了哪些及原因）；不过 = 全表不可用。 */
export type BaziRuleTableValidation = { ok: true; table: BaziRuleTable; dropped: BaziRuleTableProblem[] } | { ok: false; issues: string[] };

const MAX_SANITIZE_ROUNDS = 5;

/**
 * 用 validateBaziRuleTable（返回 {ruleId, issuesZh}[]，空 = 全表合法）清洗规则表：
 * - 表级问题（ruleId 为「(table)」：rules 不是数组、缺 version）或无法解析 → 全表不可用；
 * - 规则级问题 → 剔除这些规则、其余照用；剔除后再校验（被剔规则可能被别的规则 overrides 引用），直到干净；
 * - 有效规则数为 0 → 不可用。
 */
export function sanitizeBaziRuleTable(validateFn: (table: BaziRuleTable) => unknown, raw: unknown): BaziRuleTableValidation {
  if (!raw || typeof raw !== "object" || !Array.isArray((raw as BaziRuleTable).rules)) return { ok: false, issues: ["规则表不可解析：rules 必须是数组"] };
  const base = raw as BaziRuleTable;
  if (typeof base.version !== "string" || !base.version.trim()) return { ok: false, issues: ["规则表缺少 version"] };
  let rules = [...base.rules];
  const dropped: BaziRuleTableProblem[] = [];
  for (let round = 0; round < MAX_SANITIZE_ROUNDS; round += 1) {
    let problems: unknown;
    try {
      problems = validateFn({ ...base, rules });
    } catch (error) {
      return { ok: false, issues: [`校验异常：${error instanceof Error ? error.message : String(error)}`] };
    }
    if (!Array.isArray(problems)) return { ok: false, issues: ["校验返回无法识别"] };
    const list = problems.map((p) => ({
      ruleId: String((p as BaziRuleTableProblem)?.ruleId ?? ""),
      issuesZh: Array.isArray((p as BaziRuleTableProblem)?.issuesZh) ? (p as BaziRuleTableProblem).issuesZh.map(String) : [],
    }));
    const tableLevel = list.filter((p) => p.ruleId === "(table)" || !p.ruleId);
    if (tableLevel.length) return { ok: false, issues: tableLevel.flatMap((p) => p.issuesZh) };
    if (!list.length) {
      if (!rules.length) return { ok: false, issues: ["有效规则数为 0"] };
      return { ok: true, table: { ...base, rules }, dropped };
    }
    const bad = new Set(list.map((p) => p.ruleId));
    const next = rules.filter((r, i) => !bad.has(typeof r?.id === "string" ? r.id : `(第 ${i + 1} 条)`));
    if (next.length === rules.length) return { ok: false, issues: ["校验问题无法定位到具体规则"] };
    dropped.push(...list);
    rules = next;
  }
  return { ok: false, issues: ["剔除问题规则后仍不干净"] };
}

export type BaziRuleTableDeps = {
  /** 读对象；不存在返回 null。 */
  fetch: (objectName: string) => Promise<{ buffer: Buffer; generation: string } | null>;
  validate: (raw: unknown) => BaziRuleTableValidation | Promise<BaziRuleTableValidation>;
  now: () => number;
  log: (line: string) => void;
  env?: Record<string, string | undefined>;
};

export type LoadedBaziRuleTable = {
  table: BaziRuleTable;
  /** 规则表自带版本 */
  version: string;
  objectName: string;
  /** 存储对象 generation（同名对象被覆写即变） */
  generation: string;
  loadedAt: number;
  /** 载入时因校验问题剔除的规则（id 与原因） */
  dropped: BaziRuleTableProblem[];
};

type CacheEntry = LoadedBaziRuleTable & { checkedAt: number };
const cache = new Map<string, CacheEntry>();

/** 仅测试用 */
export function resetBaziRuleTableCacheForTest() {
  cache.clear();
}

export async function loadBaziRuleTable(deps: BaziRuleTableDeps): Promise<LoadedBaziRuleTable> {
  const objectName = baziRuleTableObjectName(deps.env);
  const now = deps.now();
  const cached = cache.get(objectName);
  if (cached && now - cached.checkedAt < BAZI_RULE_TABLE_CACHE_MS) return strip(cached);

  let fetched: { buffer: Buffer; generation: string } | null;
  try {
    fetched = await deps.fetch(objectName);
  } catch (error) {
    if (cached) {
      deps.log(`[baziDiagnosis] rule_table_fetch_failed_use_cache version=${cached.version} ${error instanceof Error ? error.name : "error"}`);
      cached.checkedAt = now;
      return strip(cached);
    }
    throw new BaziRuleTableUnavailableError("unreadable", error instanceof Error ? error.message : String(error));
  }
  if (!fetched) {
    cache.delete(objectName);
    throw new BaziRuleTableUnavailableError("missing", objectName);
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
    throw new BaziRuleTableUnavailableError("unreadable", `json: ${error instanceof Error ? error.message : String(error)}`);
  }
  const v = await deps.validate(raw);
  if (!v.ok) {
    cache.delete(objectName);
    deps.log(`[baziDiagnosis] rule_table_invalid object=${objectName} generation=${fetched.generation} issues=${v.issues.length}`);
    throw new BaziRuleTableUnavailableError("invalid", v.issues.slice(0, 5).join("; "));
  }
  const version = String(v.table.version || "").trim();
  if (!version) {
    cache.delete(objectName);
    throw new BaziRuleTableUnavailableError("invalid", "缺少 version");
  }
  const entry: CacheEntry = { table: v.table, version, objectName, generation: fetched.generation, loadedAt: now, checkedAt: now, dropped: v.dropped };
  cache.set(objectName, entry);
  deps.log(`[baziDiagnosis] rule_table_loaded version=${version} generation=${fetched.generation} rules=${v.table.rules.length} dropped=${v.dropped.length}${v.dropped.length ? ` ids=${v.dropped.map((d) => d.ruleId).slice(0, 30).join(",")}` : ""}`);
  return strip(entry);
}

function strip(e: CacheEntry): LoadedBaziRuleTable {
  return { table: e.table, version: e.version, objectName: e.objectName, generation: e.generation, loadedAt: e.loadedAt, dropped: e.dropped };
}
