/**
 * Marble 世界 gs:// 副本稽核（只读，2026-12-21）。
 *
 * 列出任务记录里所有 Marble 世界，逐项检查 full_res splat / 500k splat / 碰撞网格 / 全景 / 高品质网格
 * 是否已有 gs:// 副本，并标出记录里仍引用 cdn.marble 直链的字段（02-28 后失效）。输出 JSON 报表。
 *
 * 只读：只读任务记录文件 + GCS 元数据 stat；不发任何上游请求，不写 GCS，不改记录。
 * 只在 Fly 服务端机器内执行（GCS 凭证在服务端环境）；本机不得配置生产凭证。
 *
 * 用法（fly ssh console 进应用机器后）：
 *   npx tsx scripts/marble-world-archive-audit.mts [--dir /data/growth/manhua-world] [--report /data/marble-archive-audit.json] [--task <taskId>]
 * 未给 --report 时报表打印到 stdout。
 */
import fs from "node:fs/promises";
import {
  DEFAULT_MANHUA_WORLD_TASK_DIR,
  MARBLE_ARCHIVE_ITEMS,
  assertRunningOnFlyServer,
  auditMarbleWorldRecord,
  listMarbleWorldRecords,
  makeProductionGcsStat,
  type MarbleArchiveRecordAudit,
} from "../server/services/marbleWorldArchive.js";

function arg(name: string): string | null {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : null;
}

async function main(): Promise<void> {
  assertRunningOnFlyServer();
  const { getGcsBucketName, statGcsObjectVersion } = await import("../server/services/gcs.js");
  const dir = arg("--dir") || process.env.MANHUA_WORLD_TASK_DIR || DEFAULT_MANHUA_WORLD_TASK_DIR;
  const onlyTask = arg("--task");
  const reportPath = arg("--report");
  const bucket = getGcsBucketName();
  if (!bucket) throw new Error("GCS bucket is not configured");
  const stat = makeProductionGcsStat(statGcsObjectVersion);

  const { records, unreadable } = await listMarbleWorldRecords(dir);
  const selected = onlyTask ? records.filter(r => r.taskId === onlyTask) : records;
  const worlds: MarbleArchiveRecordAudit[] = [];
  for (const record of selected) worlds.push(await auditMarbleWorldRecord(bucket, record, stat));

  const missingByItem = Object.fromEntries(
    MARBLE_ARCHIVE_ITEMS.map(item => [item, worlds.filter(w => w.missing.includes(item)).length])
  );
  const report = {
    kind: "marble-world-archive-audit",
    generatedAt: new Date().toISOString(),
    dir,
    bucket,
    totals: {
      marbleWorlds: worlds.length,
      fullyArchived: worlds.filter(w => w.missing.length === 0).length,
      withMissing: worlds.filter(w => w.missing.length > 0).length,
      withCdnRefs: worlds.filter(w => w.cdnRefs.length > 0).length,
      withStatErrors: worlds.filter(w => w.items.some(i => i.statErrors?.length)).length,
      unreadableFiles: unreadable.length,
      missingByItem,
    },
    unreadable,
    worlds,
  };
  const text = JSON.stringify(report, null, 2);
  if (reportPath) {
    await fs.writeFile(reportPath, text);
    console.log(`[marble-archive-audit] ${worlds.length} worlds, report → ${reportPath}`);
    console.log(JSON.stringify(report.totals));
  } else {
    console.log(text);
  }
}

main().catch(error => {
  console.error("[marble-archive-audit] failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});
