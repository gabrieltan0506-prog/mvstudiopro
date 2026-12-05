/**
 * 合婚免费档次数：每个用户累计 BAZI_MATCH_FREE_QUOTA 次（不按日重置）。
 *
 * 存法照 manhuaAdvisorDailyQuota / codeMotionConsultQuota：jobs 表一行账本（type=platform、status=succeeded，不进 worker 队列），
 * id = bmq_<sha(userId)>，output = { claims: { <requestId>: <输入指纹> } }。不新增数据表、不需要迁移。
 * 单行原子 UPSERT：并发请求不能超领；同一 requestId 只记一次。
 */
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { BAZI_MATCH_FREE_QUOTA } from "../../../shared/baziMatch";

export type BaziMatchQuotaDb = { execute(query: ReturnType<typeof sql>): Promise<unknown> };
type Ledger = { claims: Record<string, string> };

export const BAZI_MATCH_QUOTA_PROVIDER = "bazi-match-quota";

export function baziMatchQuotaId(userId: number): string {
  return `bmq_${createHash("sha256").update(`bazi-match-free:${userId}`).digest("hex").slice(0, 40)}`;
}

/** 输入指纹：同一 requestId 换了出生信息不能白用 */
export function baziMatchInputDigest(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 32);
}

const rows = <T>(result: unknown): T[] => (result as { rows?: T[] }).rows || [];

function parseLedger(value: unknown): Ledger {
  const raw = typeof value === "string" ? JSON.parse(value) : value;
  const claims = (raw as Ledger | null)?.claims;
  if (!claims || typeof claims !== "object" || Array.isArray(claims) || Object.values(claims).some((v) => typeof v !== "string")) {
    throw new Error("合婚免费次数记录异常，已停止计算");
  }
  return { claims };
}

let dbModule: typeof import("../../db") | undefined;
async function database(provided?: BaziMatchQuotaDb): Promise<BaziMatchQuotaDb> {
  if (provided) return provided;
  dbModule ??= await import("../../db");
  const db = await dbModule.getDb();
  if (!db) throw new Error("bazi_match_quota_db_unavailable");
  return db as unknown as BaziMatchQuotaDb;
}

export type BaziMatchQuotaView = { used: number; remaining: number; limit: number };
const view = (used: number, limit = BAZI_MATCH_FREE_QUOTA): BaziMatchQuotaView => ({ used, remaining: Math.max(0, limit - used), limit });

/** 读：已用次数与本 requestId 的既有登记（没有则 null） */
export async function readBaziMatchFreeQuota(userId: number, requestId?: string, provided?: BaziMatchQuotaDb): Promise<BaziMatchQuotaView & { claimedDigest: string | null }> {
  const db = await database(provided);
  const [row] = rows<{ output: unknown }>(await db.execute(sql`SELECT output FROM jobs WHERE id = ${baziMatchQuotaId(userId)} AND "userId" = ${String(userId)}`));
  if (!row) return { ...view(0), claimedDigest: null };
  const ledger = parseLedger(row.output);
  return { ...view(Object.keys(ledger.claims).length), claimedDigest: requestId ? ledger.claims[requestId] ?? null : null };
}

/**
 * 占一次：已登记同一 requestId → 不再加（reserved=true, already=true）；未满 → 加一条；已满 → reserved=false。
 * 一条 SQL 完成判断与写入，跨实例并发也不会超领。
 */
export async function reserveBaziMatchFreeQuota(
  userId: number,
  requestId: string,
  digest: string,
  provided?: BaziMatchQuotaDb,
): Promise<BaziMatchQuotaView & { reserved: boolean; already: boolean; claimedDigest: string | null }> {
  const db = await database(provided);
  const limit = BAZI_MATCH_FREE_QUOTA;
  const id = baziMatchQuotaId(userId);
  const claim = JSON.stringify({ [requestId]: digest });
  const before = await readBaziMatchFreeQuota(userId, requestId, db);
  if (before.claimedDigest) return { ...view(before.used), reserved: true, already: true, claimedDigest: before.claimedDigest };
  const first = JSON.stringify({ claims: { [requestId]: digest } });
  const input = JSON.stringify({ action: "bazi_match_free_quota" });
  const [row] = rows<{ output: unknown }>(await db.execute(sql`
    INSERT INTO jobs (id, "userId", type, provider, status, input, output, attempts)
    VALUES (${id}, ${String(userId)}, 'platform', ${BAZI_MATCH_QUOTA_PROVIDER}, 'succeeded', ${input}::json, ${first}::json, 0)
    ON CONFLICT (id) DO UPDATE SET
      output = CASE
        WHEN (jobs.output::jsonb -> 'claims') ? ${requestId} THEN jobs.output
        WHEN (SELECT count(*) FROM jsonb_object_keys((jobs.output::jsonb -> 'claims'))) < ${limit}
          THEN jsonb_set(jobs.output::jsonb, '{claims}', (jobs.output::jsonb -> 'claims') || ${claim}::jsonb)::json
        ELSE jobs.output END,
      "updatedAt" = now()
    RETURNING output`));
  if (!row) throw new Error("合婚免费次数回执异常，未计算");
  const ledger = parseLedger(row.output);
  const claimedDigest = ledger.claims[requestId] ?? null;
  return { ...view(Object.keys(ledger.claims).length), reserved: claimedDigest !== null, already: false, claimedDigest };
}
