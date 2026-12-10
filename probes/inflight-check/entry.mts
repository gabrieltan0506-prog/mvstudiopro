/**
 * 隔离探针（只读）：合并 / 部署前核对正式库的在途任务（queued / running）。
 * 不改任何数据，不调用模型；只输出按类型与动作聚合的计数与最久等待时长。
 */
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
if (process.env.FLY_PROCESS_GROUP !== "rig") throw Error("只能在工作机执行");
const configPath = process.argv[2];
const dir = dirname(configPath);
const live = async (value: Record<string, unknown>) => writeFile(join(dir, "live.json"), JSON.stringify({ at: new Date().toISOString(), ...value }));
const clean = (e: unknown) => String((e as Error)?.message || e).replace(/(https?|gs|postgres(ql)?):\/\/\S+/g, "[地址]").slice(0, 400);
try {
  const { sql } = await import("drizzle-orm");
  const { getDb } = await import("../../server/db");
  const { assertWorkerProbeLease } = await import("../../server/services/workerProbeLease");
  await assertWorkerProbeLease();
  const config = JSON.parse(await readFile(configPath, "utf8")) as { runId: string };
  if (!/^[a-z0-9-]{6,60}$/.test(config.runId)) throw Error("探针配置无效");
  await live({ stage: "running" });
  const db = await getDb();
  if (!db) throw Error("数据库状态不可确认");
  const result: any = await db.execute(sql`
    select type, status, coalesce(input::jsonb->>'action', '') as action, count(*)::int as n,
           round(extract(epoch from (now() - min("createdAt"))) / 60)::int as oldest_min,
           round(extract(epoch from (now() - max("updatedAt"))) / 60)::int as last_update_min
    from jobs where status in ('queued', 'running')
    group by 1, 2, 3 order by n desc limit 100`);
  const rows = Array.isArray(result) ? result : (result?.rows ?? []);
  const total = rows.reduce((sum: number, row: any) => sum + Number(row.n || 0), 0);
  // 八字诊断 / 合婚深度档不进 jobs 表：按 GCS 台账判在途（open 有、closed 无，state 为 queued/running 且心跳 ≤ 5 分钟）。
  const { listGcsObjectNamesByPrefix, downloadGcsObject, getGcsBucketName } = await import("../../server/services/gcs");
  const bucket = getGcsBucketName();
  const gcsInflight: Record<string, unknown> = {};
  for (const root of ["bazi-diagnosis", "bazi-match"]) {
    const base = (n: string) => n.split("/").pop()!;
    const open = await listGcsObjectNamesByPrefix({ prefix: `${root}/_ledger/open/`, allPages: true });
    const closed = new Set((await listGcsObjectNamesByPrefix({ prefix: `${root}/_ledger/closed/`, allPages: true })).map(base));
    const pending = open.map(base).filter((n) => !closed.has(n));
    const live: { ageMin: number; status: string; beatMin: number }[] = [];
    for (const name of pending.slice(-60)) {
      const m = name.replace(/\.json$/, "").match(/^(\d+)__(.+)$/);
      if (!m) continue;
      try {
        const { buffer } = await downloadGcsObject({ gcsUri: `gs://${bucket}/${root}/${m[1]}/${m[2]}/state.json` });
        const st = JSON.parse(buffer.toString("utf8"));
        const beatMin = Math.round((Date.now() - Date.parse(st.heartbeatAt || st.updatedAt || "")) / 60000);
        const ageMin = Math.round((Date.now() - Date.parse(st.createdAt || "")) / 60000);
        live.push({ ageMin, status: String(st.status), beatMin });
      } catch { live.push({ ageMin: -1, status: "state_unreadable", beatMin: -1 }); }
    }
    gcsInflight[root] = {
      openNotClosed: pending.length,
      activeNow: live.filter((x) => (x.status === "queued" || x.status === "running") && x.beatMin >= 0 && x.beatMin <= 5).length,
      sample: live.slice(-10),
    };
  }
  await writeFile(join(dir, "result.json"), JSON.stringify({ runId: config.runId, at: new Date().toISOString(), total, rows, gcsInflight }));
  await live({ stage: "diagnosed", total });
  console.log(JSON.stringify({ status: "succeeded", total }));
} catch (error) {
  await live({ stage: "failed", error: clean(error) });
  await writeFile(join(dir, "result.json"), JSON.stringify({ error: clean(error) }));
  console.log(JSON.stringify({ status: "failed", error: clean(error) }));
  process.exitCode = 1;
}
