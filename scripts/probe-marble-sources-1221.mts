/**
 * 隔离探针（2026-12-21，app 机）：列出旧 Marble 世界的原图，供站长挑 blog 比较用的场景。只读。
 * 读 /data/growth/manhua-world 任务记录 → 下载每个成功世界的原图 → 缩成 384px 拼一张总览图 sources.jpg（每格左上角编号）。
 * index.json 写每格编号、taskId、建立时间、提示词类型与文字（截 80 字）、原图 gs:// 地址。不上传、不写 GCS、不改记录。
 */
import { readFile, readdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import sharp from "sharp";
import { assertWorkerProbeLease } from "../server/services/workerProbeLease";
import { downloadGcsObject } from "../server/services/gcs";

if (!["rig", "app"].includes(String(process.env.FLY_PROCESS_GROUP))) throw Error("只能在 Fly 机器执行");
const configPath = process.argv[2];
if (!configPath) throw Error("缺少配置文件路径");
const dir = dirname(configPath);
const live = (stage: string, summary: Record<string, unknown> = {}) =>
  writeFile(join(dir, "live.json"), JSON.stringify({ at: new Date().toISOString(), stage, summary }));
const clean = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/(https?|gs):\/\/\S+/g, "[地址]").slice(0, 200);

await assertWorkerProbeLease();
const taskDir = process.env.MANHUA_WORLD_TASK_DIR || "/data/growth/manhua-world";
const index: Array<Record<string, unknown>> = [];
const tiles: Buffer[] = [];
try {
  const files = (await readdir(taskDir)).filter(f => f.endsWith(".json")).sort();
  for (const f of files) {
    let rec: Record<string, any>;
    try { rec = JSON.parse(await readFile(join(taskDir, f), "utf8")); } catch { continue; }
    if (!String(rec.model || "").startsWith("marble") || rec.status !== "succeeded") continue;
    const n = index.length + 1;
    const entry: Record<string, unknown> = {
      n, taskId: rec.taskId, createdAt: rec.createdAt, promptType: rec.prompt?.type,
      textPrompt: String(rec.prompt?.textPrompt || "").slice(0, 80), sourceImageGcsUri: rec.sourceImageGcsUri || null,
    };
    try {
      if (!rec.sourceImageGcsUri) throw Error("无原图 gs 地址");
      const { buffer } = await downloadGcsObject({ gcsUri: rec.sourceImageGcsUri });
      const meta = await sharp(buffer).metadata();
      entry.width = meta.width; entry.height = meta.height;
      const label = Buffer.from(`<svg width="384" height="216"><rect x="0" y="0" width="56" height="40" fill="black" opacity="0.7"/><text x="10" y="30" font-size="28" font-family="sans-serif" fill="white">${n}</text></svg>`);
      tiles.push(await sharp(buffer).resize(384, 216, { fit: "cover" }).composite([{ input: label, top: 0, left: 0 }]).jpeg({ quality: 80 }).toBuffer());
    } catch (e) {
      entry.error = clean(e);
      tiles.push(await sharp({ create: { width: 384, height: 216, channels: 3, background: "#333" } }).jpeg().toBuffer());
    }
    index.push(entry);
    await live("running", { found: index.length });
  }
  const cols = 4, rows = Math.max(1, Math.ceil(tiles.length / cols));
  const sheet = await sharp({ create: { width: cols * 384, height: rows * 216, channels: 3, background: "#111" } })
    .composite(tiles.map((t, i) => ({ input: t, left: (i % cols) * 384, top: Math.floor(i / cols) * 216 })))
    .jpeg({ quality: 82 }).toBuffer();
  await writeFile(join(dir, "sources.jpg"), sheet);
  await writeFile(join(dir, "index.json"), JSON.stringify(index, null, 2));
  await live("diagnosed", { worlds: index.length, errors: index.filter(e => e.error).length });
} catch (e) {
  await live("failed", { reason: clean(e), found: index.length });
  process.exit(1);
}
