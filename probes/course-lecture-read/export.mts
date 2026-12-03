/**
 * 课程直读结果导出探针（只读）：把已落 GCS 的 parsed.json 打成一个 gzip JSONL 放进探针目录，
 * 由探针工作流的 collect 步骤加密后带回。不调用任何模型，不写、不删 GCS 对象。
 *
 * config：{ "course": "bazi44", "lessons": "L01-L05" }（可选）或 { "course": "bazi44", "segments": ["bazi44-L01-s001"] }（可选）；
 *         都不给则导出该课程全部已读分片。"includeProgress": true 时附带各次运行的 progress.json。
 *         命盘细读结果：{ "course": "bazi44", "chartsRunId": "<runId>" } 只导出该次运行的命例结论与汇总（runs/<runId>/charts/*.json、charts-summary.json）；
 *         再加 "includeChartItems": true 附带 chart-reread/ 下全部 item.json（逐帧读数）。
 */
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { assertWorkerProbeLease } from "../../server/services/workerProbeLease";
import { downloadGcsObject, getGcsBucketName, listGcsObjectNamesByPrefix } from "../../server/services/gcs";

if (process.env.FLY_PROCESS_GROUP !== "rig") throw Error("只能在工作机执行");
await assertWorkerProbeLease();

const [configPath, launchMode = "run"] = process.argv.slice(2);
if (!configPath) throw Error("缺少配置文件路径");
const probeDir = dirname(resolve(configPath));
const config = JSON.parse(await readFile(configPath, "utf8")) as { course?: string; lessons?: string; segments?: string[]; includeProgress?: boolean; chartsRunId?: string; includeChartItems?: boolean };
const course = String(config.course || "");
if (!/^[a-z0-9][a-z0-9-]{1,39}$/.test(course)) throw Error("课程标识无效");
const live = (stage: string, summary: Record<string, unknown> = {}) =>
  writeFile(join(probeDir, "live.json"), JSON.stringify({ at: new Date().toISOString(), runId: `export-${course}`, stage, summary }));

let range: [number, number] | null = null;
if (config.lessons) {
  const m = /^L(\d{1,3})(?:-L(\d{1,3}))?$/.exec(config.lessons);
  if (!m) throw Error("lessons 格式应为 L01 或 L01-L05");
  range = [Number(m[1]), Number(m[2] ?? m[1])];
}
const wanted = config.segments?.length ? new Set(config.segments.map((s) => s.toLowerCase())) : null;

try {
  await live("running", {});
  const bucket = getGcsBucketName();
  const root = `course-lecture-read/${course}/segments/`;
  let names: string[];
  let picked: string[];
  if (config.chartsRunId !== undefined) {
    if (!/^[a-zA-Z0-9._-]{1,80}$/.test(config.chartsRunId)) throw Error("chartsRunId 无效");
    const runRoot = `course-lecture-read/${course}/runs/${config.chartsRunId}/`;
    names = (await listGcsObjectNamesByPrefix({ prefix: runRoot, allPages: true }))
      .filter((n) => n.startsWith(`${runRoot}charts/`) || n === `${runRoot}charts-summary.json` || n === `${runRoot}progress.json`).sort();
    if (config.includeChartItems) {
      names = names.concat((await listGcsObjectNamesByPrefix({ prefix: `course-lecture-read/${course}/chart-reread/`, allPages: true })).filter((n) => n.endsWith("/item.json")).sort());
    }
    picked = names;
  } else {
    names = (await listGcsObjectNamesByPrefix({ prefix: root, allPages: true })).filter((n) => n.endsWith("/parsed.json")).sort();
    picked = names.filter((name) => {
      const stem = name.slice(root.length).split("/")[0] || "";
      if (wanted && !wanted.has(stem.toLowerCase())) return false;
      if (range) {
        const lesson = Number(/-L(\d{1,3})-s\d+$/i.exec(stem)?.[1] ?? NaN);
        if (!(lesson >= range[0] && lesson <= range[1])) return false;
      }
      return true;
    });
  }
  if (launchMode === "prepare") { await live("prepared", { available: names.length, picked: picked.length }); process.exit(0); }
  const lines: string[] = [];
  let failed = 0;
  for (let i = 0; i < picked.length; i += 8) {
    const batch = await Promise.all(picked.slice(i, i + 8).map(async (objectName) => {
      try {
        const { buffer } = await downloadGcsObject({ gcsUri: `gs://${bucket}/${objectName}` });
        return JSON.stringify({ objectName, bytes: buffer.length, sha256: createHash("sha256").update(buffer).digest("hex"), parsed: JSON.parse(buffer.toString("utf8")) });
      } catch (error) { failed += 1; return JSON.stringify({ objectName, error: String((error as Error)?.message || error).slice(0, 200) }); }
    }));
    lines.push(...batch);
  }
  if (config.includeProgress) {
    const runs = (await listGcsObjectNamesByPrefix({ prefix: `course-lecture-read/${course}/runs/`, allPages: true })).filter((n) => n.endsWith("/progress.json"));
    for (const objectName of runs) {
      try { lines.push(JSON.stringify({ objectName, progress: JSON.parse((await downloadGcsObject({ gcsUri: `gs://${bucket}/${objectName}` })).buffer.toString("utf8")) })); }
      catch { failed += 1; }
    }
  }
  const gz = gzipSync(Buffer.from(lines.join("\n") + "\n"));
  await writeFile(join(probeDir, "lecture-export.jsonl.gz"), gz);
  console.log(`[courseLectureExport] 已导出 ${picked.length} 段（失败 ${failed}），${gz.length} bytes`);
  await live("diagnosed", { available: names.length, exported: picked.length, failed, bytes: gz.length });
  process.exitCode = failed ? 2 : 0;
} catch (error) {
  const message = String((error as Error)?.message || error).slice(0, 300);
  console.log(`[courseLectureExport] 失败：${message}`);
  await live("failed", { error: message }).catch(() => {});
  process.exitCode = 1;
}
