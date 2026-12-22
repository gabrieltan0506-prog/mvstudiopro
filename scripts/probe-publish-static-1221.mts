/**
 * 隔离探针（2026-12-21）：把公开展示素材登记到固定公开路径（站长要求：blog 可旋转 3D 世界、首页 HappyWan 样片）。
 *   world：从 gs:// 来源（本站已归档的世界点云）复制到 site-static-worlds/sha256/<sha>/<file>.spz
 *   video：从加密输入（本目录文件）上传到 site-static-videos/sha256/<sha>/<file>.mp4
 * 每项：算 sha256 → 条件创建（ifGenerationMatch=0，已存在则沿用）→ 加 temporaryHold → 重新下载核对 sha 与字节数。
 * 只新增对象，不覆盖、不删除。输出 entries.json（清单字段），live.json 只写计数。
 * config：{ "items": [ { "kind": "world", "slug", "src": "gs://...", "file": "x.spz" } | { "kind": "video", "input": "x.mp4", "path": "/home-assets/x.mp4" } ] }
 */
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { assertWorkerProbeLease } from "../server/services/workerProbeLease";
import { downloadGcsObject, getGcsBucketName, statGcsObjectVersion, uploadBufferToGcs } from "../server/services/gcs";
import { getVertexAccessToken } from "../server/utils/vertex";
import { getMarbleWorld } from "../server/services/worldlabsMarble";
import sharp from "sharp";

if (process.env.FLY_PROCESS_GROUP !== "rig") throw Error("只能在工作机执行");
const configPath = process.argv[2];
if (!configPath) throw Error("缺少配置文件路径");
const dir = dirname(configPath);
const live = (stage: string, summary: Record<string, unknown> = {}) =>
  writeFile(join(dir, "live.json"), JSON.stringify({ at: new Date().toISOString(), stage, summary }));
const clean = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/(https?|gs):\/\/\S+/g, "[地址]").slice(0, 240);

type Item = { kind: "world"; slug: string; src: string; file: string } | { kind: "video"; input?: string; url?: string; sha256?: string; path: string };
await assertWorkerProbeLease();
const config = JSON.parse(await readFile(configPath, "utf8")) as { items: Item[]; fetchOnly?: Array<{ src: string; name: string; jpegWidth?: number }>; marbleWorldId?: string };
const bucket = getGcsBucketName();
if (bucket !== "mv-studio-pro-vertex-video-temp") throw Error("桶与清单约定不符");
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");

async function setTemporaryHold(objectName: string, generation: string) {
  const url = new URL(`https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(objectName)}`);
  url.searchParams.set("ifGenerationMatch", generation);
  const token = await getVertexAccessToken();
  const res = await fetch(url, { method: "PATCH", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ temporaryHold: true }) });
  const body = (await res.json().catch(() => ({}))) as { temporaryHold?: boolean };
  if (!res.ok || body.temporaryHold !== true) throw Error(`temporary_hold_failed:${res.status}`);
}

const entries: Array<Record<string, unknown>> = [];
try {
  for (const item of config.items) {
    let buffer: Buffer;
    if (item.kind === "world") buffer = (await downloadGcsObject({ gcsUri: item.src })).buffer;
    else if (item.url) {
      if (!/^https:\/\/raw\.githubusercontent\.com\/gabrieltan0506-prog\/mvstudiopro\//.test(item.url)) throw Error("样片来源只收本仓库公开分支");
      const res = await fetch(item.url, { signal: AbortSignal.timeout(10 * 60_000) });
      if (!res.ok) throw Error(`样片下载失败 ${res.status}`);
      buffer = Buffer.from(await res.arrayBuffer());
    } else buffer = await readFile(join(dir, String(item.input)));
    const digest = sha(buffer);
    if (item.kind === "video" && item.sha256 && item.sha256 !== digest) throw Error(`样片 sha 不符 ${item.path}`);
    const file = item.kind === "world" ? item.file : item.path.split("/").at(-1)!;
    if (!/^[a-z0-9._-]+\.(spz|mp4)$/.test(file)) throw Error("文件名须为 ASCII");
    const objectName = `${item.kind === "world" ? "site-static-worlds" : "site-static-videos"}/sha256/${digest}/${file}`;
    const contentType = item.kind === "world" ? "application/octet-stream" : "video/mp4";
    let generation: string;
    try {
      generation = String((await uploadBufferToGcs({ objectName, buffer, contentType, bucket, ifGenerationMatch: "0" })).generation || "");
    } catch (e) {
      if (!/412|precondition/i.test(String(e))) throw e;
      generation = "";
    }
    const stat = await statGcsObjectVersion({ gcsUri: `gs://${bucket}/${objectName}` });
    generation = stat.generation;
    await setTemporaryHold(objectName, generation);
    const back = (await downloadGcsObject({ gcsUri: `gs://${bucket}/${objectName}` })).buffer;
    if (sha(back) !== digest || back.byteLength !== buffer.byteLength) throw Error(`回读核对不符 ${file}`);
    if (item.kind === "world") await writeFile(join(dir, item.file), buffer); // 供本地截图比较（加密取回）
    entries.push({
      kind: item.kind, ...(item.kind === "world" ? { slug: item.slug } : { path: item.path }),
      sha256: digest, bytes: buffer.byteLength, objectName, generation, temporaryHold: true, contentType, verifiedAt: new Date().toISOString(),
    });
    await live("running", { done: entries.length, total: config.items.length });
  }
  // 只取回（加密），不登记公开路径
  for (const f of config.fetchOnly || []) {
    const raw = (await downloadGcsObject({ gcsUri: f.src })).buffer;
    await writeFile(join(dir, f.name), f.jpegWidth ? await sharp(raw).resize({ width: f.jpegWidth, withoutEnlargement: true }).jpeg({ quality: 90 }).toBuffer() : raw);
  }
  if (config.marbleWorldId) {
    const w = await getMarbleWorld(config.marbleWorldId); // 只读 GET，不计费
    await writeFile(join(dir, "marble-meta.json"), JSON.stringify({ metricScaleFactor: w?.metricScaleFactor ?? null, groundPlaneOffset: w?.groundPlaneOffset ?? null }));
  }
  await writeFile(join(dir, "entries.json"), JSON.stringify(entries, null, 2));
  await live("diagnosed", { done: entries.length, total: config.items.length });
} catch (e) {
  await writeFile(join(dir, "entries.json"), JSON.stringify(entries, null, 2));
  await live("failed", { reason: clean(e), done: entries.length });
  process.exit(1);
}
