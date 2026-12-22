/**
 * 隔离探针（2026-12-22）：首页 Seedance 2.6 示范片换 2K 超分版（站长要求；超分任务 cv_mxy9km82_6070e83d5384）。
 * 读超分成品（gs://）→ 转成网页版（H.264、保留原尺寸与原声、faststart）→ 登记到 site-static-videos/sha256/<sha>/<file>（条件创建、temporaryHold、回读核对）
 * → 截开头一格当封面。只新增对象，不覆盖、不删除；网页版与封面加密取回入仓。
 */
import { createHash } from "node:crypto";
import { readFile, stat, writeFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { dirname, join } from "node:path";
import { assertWorkerProbeLease } from "../server/services/workerProbeLease";
import { downloadGcsObject, getGcsBucketName, statGcsObjectVersion, uploadBufferToGcs } from "../server/services/gcs";
import { getVertexAccessToken } from "../server/utils/vertex";
const run = promisify(execFile);
if (process.env.FLY_PROCESS_GROUP !== "rig") throw Error("只能在工作机执行");
const configPath = process.argv[2];
if (!configPath) throw Error("缺少配置文件路径");
const dir = dirname(configPath);
const live = (stage: string, summary: Record<string, unknown> = {}) => writeFile(join(dir, "live.json"), JSON.stringify({ at: new Date().toISOString(), stage, summary }));
const clean = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/(https?|gs):\/\/\S+/g, "[地址]").slice(-400);
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
await assertWorkerProbeLease();
const c = JSON.parse(await readFile(configPath, "utf8")) as { src: string; file: string; poster: string; posterSec: number; crf: number; maxBytes: number };
const bucket = getGcsBucketName();
if (bucket !== "mv-studio-pro-vertex-video-temp" || !c.src.startsWith(`gs://${bucket}/post-prod/1/`)) throw Error("来源不符");
if (!/^[a-z0-9._-]+\.mp4$/.test(c.file) || !/^[a-z0-9._-]+\.jpg$/.test(c.poster)) throw Error("文件名须为 ASCII");
try {
  const raw = join(dir, "raw.mp4"), out = join(dir, c.file), poster = join(dir, c.poster);
  const src = (await downloadGcsObject({ gcsUri: c.src })).buffer;
  await writeFile(raw, src);
  const probe = async (f: string) => JSON.parse((await run("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,codec_name,width,height,r_frame_rate,pix_fmt:format=duration,size", "-of", "json", f])).stdout);
  await live("running", { step: "encode", srcBytes: src.byteLength });
  let crf = c.crf;
  for (;;) {
    await run("ffmpeg", ["-y", "-v", "error", "-i", raw, "-map", "0:v:0", "-map", "0:a:0?", "-c:v", "libx264", "-preset", "medium", "-crf", String(crf), "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", out], { maxBuffer: 1 << 26 });
    if ((await stat(out)).size <= c.maxBytes || crf >= 26) break;
    crf += 2;
  }
  await run("ffmpeg", ["-y", "-v", "error", "-ss", String(c.posterSec), "-i", raw, "-frames:v", "1", "-q:v", "2", poster]);
  const buffer = await readFile(out), digest = sha(buffer);
  const objectName = `site-static-videos/sha256/${digest}/${c.file}`;
  try { await uploadBufferToGcs({ objectName, buffer, contentType: "video/mp4", bucket, ifGenerationMatch: "0" }); } catch (e) { if (!/412|precondition/i.test(String(e))) throw e; }
  const { generation } = await statGcsObjectVersion({ gcsUri: `gs://${bucket}/${objectName}` });
  const url = new URL(`https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(objectName)}`);
  url.searchParams.set("ifGenerationMatch", generation);
  const res = await fetch(url, { method: "PATCH", headers: { Authorization: `Bearer ${await getVertexAccessToken()}`, "Content-Type": "application/json" }, body: JSON.stringify({ temporaryHold: true }) });
  if (!res.ok || ((await res.json()) as { temporaryHold?: boolean }).temporaryHold !== true) throw Error(`temporary_hold_failed:${res.status}`);
  const back = (await downloadGcsObject({ gcsUri: `gs://${bucket}/${objectName}` })).buffer;
  if (sha(back) !== digest) throw Error("回读核对不符");
  await writeFile(join(dir, "entries.json"), JSON.stringify({ path: `/home-assets/${c.file}`, bytes: buffer.byteLength, sha256: digest, contentType: "video/mp4", objectName, generation, temporaryHold: true, verifiedAt: new Date().toISOString(), crf, source: { bytes: src.byteLength, sha256: sha(src), probe: await probe(raw) }, probe: await probe(out) }, null, 2));
  await live("diagnosed", { bytes: buffer.byteLength, crf });
} catch (e) {
  await writeFile(join(dir, "entries.json"), JSON.stringify({ error: clean(e) }));
  await live("failed", { reason: clean(e) });
  process.exit(1);
}
