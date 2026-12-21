/**
 * Marble 世界缺失产物转存到 GCS（2026-12-21）。
 *
 * 只把稽核判定为「缺」的文件，从 Marble 直链复制到固定的 gs:// 目标名（manhua-world/u<uid>/<taskId>/...）。
 * - 绝不删除任何东西：不删上游世界、不删 GCS 对象、不删 Fly 卷文件、不改任务记录。
 * - 可续跑、幂等：每项先 stat，已存在就跳过；上传前再 stat 一次；目标名固定，重复跑不会产生第二份。
 *   每个世界处理完立刻把进度写进 --report（断点后重跑同命令即可，已完成的项自动跳过）。
 * - 上游只读：只调 GET world 取直链（服务端既有模块 worldlabsMarble.getMarbleWorld，金鑰由 Fly 环境提供），
 *   不发起 export / generate 等会建操作的请求；高品质网格没有直链时报 needs_export，不处理。
 * - 只在 Fly 服务端机器内执行；本机不得配置生产凭证。
 *
 * 用法（fly ssh console 进应用机器后）：
 *   npx tsx scripts/marble-world-archive-transfer.mts --dry-run --report /data/marble-archive-transfer.json
 *   npx tsx scripts/marble-world-archive-transfer.mts --report /data/marble-archive-transfer.json [--task <taskId>] [--items spzFull,pano] [--limit 20]
 */
import fs from "node:fs/promises";
import { Readable } from "node:stream";
import {
  DEFAULT_MANHUA_WORLD_TASK_DIR,
  MARBLE_ARCHIVE_ITEMS,
  assertRunningOnFlyServer,
  listMarbleWorldRecords,
  makeProductionGcsStat,
  transferMarbleWorldRecord,
  type MarbleArchiveItem,
  type MarbleTransferDeps,
  type MarbleTransferRecordResult,
} from "../server/services/marbleWorldArchive.js";

function arg(name: string): string | null {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : null;
}

/** 单文件上限：full_res splat 可到数百 MB。 */
const MAX_COPY_BYTES = 1024 * 1024 * 1024;

async function main(): Promise<void> {
  assertRunningOnFlyServer();
  const dryRun = process.argv.includes("--dry-run");
  const dir = arg("--dir") || process.env.MANHUA_WORLD_TASK_DIR || DEFAULT_MANHUA_WORLD_TASK_DIR;
  const onlyTask = arg("--task");
  const reportPath = arg("--report");
  const limit = Math.max(0, Number(arg("--limit")) || 0);
  const itemsArg = arg("--items");
  const items = itemsArg
    ? (itemsArg.split(",").map(s => s.trim()).filter(Boolean) as MarbleArchiveItem[])
    : [...MARBLE_ARCHIVE_ITEMS];
  for (const item of items) if (!MARBLE_ARCHIVE_ITEMS.includes(item)) throw new Error(`unknown item: ${item}`);

  const gcs = await import("../server/services/gcs.js");
  const marble = await import("../server/services/worldlabsMarble.js");
  if (!marble.isWorldlabsMarbleConfigured()) throw new Error("Marble 服务端金鑰未配置（只在 Fly 环境提供）");
  const bucket = gcs.getGcsBucketName();
  if (!bucket) throw new Error("GCS bucket is not configured");
  const stat = makeProductionGcsStat(gcs.statGcsObjectVersion);

  const deps: MarbleTransferDeps = {
    bucket,
    stat,
    getLinks: async worldId => {
      const assets = await marble.getMarbleWorld(worldId);
      if (!assets) return null;
      return {
        ...(assets.spzUrls.full_res ? { spzFull: assets.spzUrls.full_res } : {}),
        ...(assets.spzUrls["500k"] ? { spz500k: assets.spzUrls["500k"] } : {}),
        ...(assets.colliderMeshUrl ? { collider: assets.colliderMeshUrl } : {}),
        ...(assets.panoUrl ? { pano: assets.panoUrl } : {}),
      };
    },
    copy: async ({ url, gcsUri, objectName, contentType }) => {
      // 上传前再确认一次目标不存在（不覆盖）
      if (await stat(gcsUri)) throw new Error("target_appeared_before_upload");
      const response = await fetch(url, { signal: AbortSignal.timeout(30 * 60_000) });
      if (!response.ok || !response.body) throw new Error(`source_http_${response.status}`);
      const declared = Number(response.headers.get("content-length"));
      if (Number.isFinite(declared) && declared > MAX_COPY_BYTES) throw new Error(`source_too_large:${declared}`);
      if (Number.isFinite(declared) && declared > 0) {
        await gcs.uploadStreamToGcs({ objectName, stream: response.body as ReadableStream<Uint8Array>, contentLength: declared, contentType, bucket });
        return { bytes: declared };
      }
      // 无 content-length：读进内存（有上限），以 ifGenerationMatch=0 上传，目标已存在则失败而不覆盖
      const chunks: Buffer[] = [];
      let total = 0;
      for await (const chunk of Readable.fromWeb(response.body as import("node:stream/web").ReadableStream<Uint8Array>)) {
        total += (chunk as Buffer).length;
        if (total > MAX_COPY_BYTES) throw new Error("source_too_large");
        chunks.push(chunk as Buffer);
      }
      await gcs.uploadBufferToGcs({ objectName, buffer: Buffer.concat(chunks), contentType, bucket, ifGenerationMatch: "0" });
      return { bytes: total };
    },
  };

  const { records, unreadable } = await listMarbleWorldRecords(dir);
  let selected = onlyTask ? records.filter(r => r.taskId === onlyTask) : records;
  if (limit) selected = selected.slice(0, limit);

  const results: MarbleTransferRecordResult[] = [];
  const writeReport = async (done: boolean) => {
    const flat = results.flatMap(r => r.results);
    const count = (a: string) => flat.filter(x => x.action === a).length;
    const report = {
      kind: "marble-world-archive-transfer",
      dryRun,
      done,
      updatedAt: new Date().toISOString(),
      dir,
      bucket,
      items,
      totals: {
        worldsSelected: selected.length,
        worldsProcessed: results.length,
        copied: count("copied"),
        wouldCopy: count("would_copy"),
        alreadyPresent: count("already_present"),
        needsExport: count("needs_export"),
        noUpstreamLink: count("no_upstream_link"),
        failed: count("failed"),
        skippedStatError: count("skipped_stat_error"),
        unreadableFiles: unreadable.length,
      },
      unreadable,
      worlds: results,
    };
    if (reportPath) await fs.writeFile(reportPath, JSON.stringify(report, null, 2));
    return report;
  };

  for (const record of selected) {
    results.push(await transferMarbleWorldRecord(record, deps, { dryRun, items }));
    await writeReport(false);
    const last = results[results.length - 1];
    console.log(`[marble-archive-transfer] ${last.taskId}: ${last.results.map(r => `${r.item}=${r.action}`).join(" ")}`);
  }
  const report = await writeReport(true);
  console.log(JSON.stringify(report.totals));
  if (!reportPath) console.log(JSON.stringify(report, null, 2));
}

main().catch(error => {
  console.error("[marble-archive-transfer] failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});
