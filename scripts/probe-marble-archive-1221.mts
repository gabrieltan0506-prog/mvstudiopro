/**
 * 隔离探针（2026-12-21）：Marble 2027-01-08 停用前，把旧 Marble 世界缺的档转存到 GCS（站长已同意转存）。
 * 依次执行正式脚本：唯读稽核 → 转存（只复制、不覆盖、不删除）→ 再稽核。
 * 报表写在本探针目录（audit-before.json / transfer.json / audit-after.json），live.json 只写计数。
 * request.json 的 config（可省略）：{ "dryRun": true } 只预演不复制；{ "limit": 5 } 只处理前 N 个世界。
 * 终态 stage = diagnosed | failed。
 */
import { readFile, writeFile, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { assertWorkerProbeLease } from "../server/services/workerProbeLease";
import {
  DEFAULT_MANHUA_WORLD_TASK_DIR, MARBLE_ARCHIVE_ITEMS, assertRunningOnFlyServer, auditMarbleWorldRecord,
  listMarbleWorldRecords, makeProductionGcsStat,
} from "../server/services/marbleWorldArchive";
import { getGcsBucketName, statGcsObjectVersion } from "../server/services/gcs";

if (!["rig", "app"].includes(String(process.env.FLY_PROCESS_GROUP))) throw Error("只能在 Fly 机器执行");
// 世界任务记录在 app 机持久卷 /data（rig 不挂 /data），本探针须指定 app 机运行。
const configPath = process.argv[2];
if (!configPath) throw Error("缺少配置文件路径");
const dir = dirname(configPath);
const live = (stage: string, summary: Record<string, unknown> = {}) =>
  writeFile(join(dir, "live.json"), JSON.stringify({ at: new Date().toISOString(), stage, summary }));
const clean = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/(https?|gs):\/\/\S+/g, "[地址]").slice(0, 240);

await assertWorkerProbeLease();
const config = JSON.parse(await readFile(configPath, "utf8")) as { dryRun?: boolean; limit?: number };
const summary: Record<string, unknown> = { dryRun: Boolean(config.dryRun) };
await live("running", summary);

const exists = (p: string) => stat(p).then(() => true, () => false);
const readJson = async (p: string) => JSON.parse(await readFile(p, "utf8"));
/** 正式脚本自己调用 main()，失败时 process.exit(1)；这里拦下 exit，轮询报表文件判断完成。 */
let exitCode: number | null = null;
const realExit = process.exit.bind(process);
(process as unknown as { exit: (c?: number) => void }).exit = (c?: number) => { exitCode = c ?? 0; };
const runScript = async (label: string, args: string[], importer: () => Promise<unknown>, done: () => Promise<boolean>, timeoutMs: number) => {
  exitCode = null;
  process.argv = [process.argv[0], label, ...args];
  await importer();
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (exitCode !== null) throw Error(`${label} 失败退出（${exitCode}）`);
    if (await done()) return;
    await new Promise(r => setTimeout(r, 3000));
  }
  throw Error(`${label} 超时`);
};


/** 与 scripts/marble-world-archive-audit.mts 同一套函数：只读任务记录 + GCS 元数据。 */
const runAudit = async (reportPath: string) => {
  assertRunningOnFlyServer();
  const taskDir = process.env.MANHUA_WORLD_TASK_DIR || DEFAULT_MANHUA_WORLD_TASK_DIR;
  const bucket = getGcsBucketName();
  if (!bucket) throw Error("GCS bucket 未配置");
  const gstat = makeProductionGcsStat(statGcsObjectVersion);
  const { records, unreadable } = await listMarbleWorldRecords(taskDir);
  const worlds = [];
  for (const record of records) worlds.push(await auditMarbleWorldRecord(bucket, record, gstat));
  const totals = {
    marbleWorlds: worlds.length,
    fullyArchived: worlds.filter(w => w.missing.length === 0).length,
    withMissing: worlds.filter(w => w.missing.length > 0).length,
    withCdnRefs: worlds.filter(w => w.cdnRefs.length > 0).length,
    unreadableFiles: unreadable.length,
    missingByItem: Object.fromEntries(MARBLE_ARCHIVE_ITEMS.map(item => [item, worlds.filter(w => w.missing.includes(item)).length])),
  };
  await writeFile(reportPath, JSON.stringify({ generatedAt: new Date().toISOString(), taskDir, totals, unreadable, worlds }, null, 2));
  return totals;
};

try {
  const auditBefore = join(dir, "audit-before.json");
  summary.before = await runAudit(auditBefore);
  await live("running", summary);

  const transfer = join(dir, "transfer.json");
  const targs = ["--report", transfer, ...(config.dryRun ? ["--dry-run"] : []), ...(config.limit ? ["--limit", String(config.limit)] : [])];
  await runScript("transfer", targs, () => import("./marble-world-archive-transfer.mts"),
    async () => (await exists(transfer)) && (await readJson(transfer)).done === true, 150 * 60_000);
  summary.transfer = (await readJson(transfer)).totals;
  await live("running", summary);

  const auditAfter = join(dir, "audit-after.json");
  summary.after = await runAudit(auditAfter);
  await live("diagnosed", summary);
  realExit(0);
} catch (error) {
  summary.error = clean(error);
  await live("failed", summary);
  realExit(1);
}
