import { and, eq, ne, sql } from "drizzle-orm";
import { jobs } from "../../drizzle/schema";
import { getDb } from "../db";
import type { KnowledgeImageRetryReason } from "../../shared/knowledgeImageRetry";

/** 终态与可重试证据同一次落盘；已成功图片不因后续结算报错降为失败。 */
export async function markKnowledgeImageFailed(id: string, owner: string, error: string, reason: KnowledgeImageRetryReason) {
  const db = await getDb();
  if (!db) throw new Error("无法保存配图失败与结算状态，请保留原请求等待核对");
  const receipt = { version: 1, reason, checkedAt: new Date().toISOString() };
  await db.update(jobs).set({
    status: "failed", error, updatedAt: new Date(),
    output: sql`coalesce(${jobs.output}::jsonb, '{}'::jsonb) || ${JSON.stringify({ knowledgeImageRetry: receipt })}::jsonb`,
  }).where(and(eq(jobs.id, id), eq(jobs.userId, owner), ne(jobs.status, "succeeded")));
}

/**
 * 管理员强制重出（2026-12-10 站长令 B）：原配图任务以「结果未知」失败（knowledgeImageRetry.reason=pending，
 * 例如官方通道提交后 5xx/断线）时，前台按规矩不许重买。管理员确认「最坏多付一次上游费用」后，
 * 把这一笔改成可补图（not_charged），并记下是谁、何时人工放行。
 * 只改：本人名下、已失败、且仍为 pending 的那一笔；其他状态一律不动，返回 false。
 */
export async function forceKnowledgeImageRetry(id: string, owner: string, adminId: string): Promise<boolean> {
  const db = await getDb();
  if (!db) throw new Error("无法连接任务库，未放行补图");
  const at = new Date().toISOString();
  const receipt = { version: 1, reason: "not_charged" as const, checkedAt: at, manualOverride: { by: adminId, at, note: "管理员确认强制重出：原配图结果未知" } };
  const rows = await db.update(jobs).set({
    updatedAt: new Date(),
    output: sql`coalesce(${jobs.output}::jsonb, '{}'::jsonb) || ${JSON.stringify({ knowledgeImageRetry: receipt })}::jsonb`,
  }).where(and(
    eq(jobs.id, id), eq(jobs.userId, owner), eq(jobs.status, "failed"),
    sql`${jobs.output}::jsonb -> 'knowledgeImageRetry' ->> 'reason' = 'pending'`,
  )).returning({ id: jobs.id });
  return rows.length === 1;
}
