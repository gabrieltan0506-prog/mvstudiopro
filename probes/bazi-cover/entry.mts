/**
 * 隔离探针：封面图走站内正式代码。
 * mode=mirror   把已有成品地址（仅限上游成品域）镜像进 GCS；不调用任何模型。
 * mode=generate 用正式生图通道出图（可带参考图改图），成品落 GCS。
 * 具体条目放在加密输入 items.json（公开仓库不出现地址、提示词与人物信息）。
 * 日志与 live.json 只输出阶段与计数；地址只写进加密回传的 result.json。
 */
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
if (process.env.FLY_PROCESS_GROUP !== "rig") throw Error("只能在工作机执行");
const configPath = process.argv[2];
const dir = dirname(configPath);
const live = async (value: Record<string, unknown>) => writeFile(join(dir, "live.json"), JSON.stringify({ at: new Date().toISOString(), ...value }));
const clean = (e: unknown) => String((e as Error)?.stack || (e as Error)?.message || e).replace(/(https?|gs):\/\/\S+/g, "[地址]").slice(0, 600);
try {
const { uploadBufferToGcs, signGsUriV4ReadUrl } = await import("../../server/services/gcs");
const { postEvolinkGptImage2AndUpload } = await import("../../server/services/evolinkGptImage2");
const { assertWorkerProbeLease } = await import("../../server/services/workerProbeLease");
await assertWorkerProbeLease();
const config = JSON.parse(await readFile(configPath, "utf8")) as { mode: "mirror" | "generate"; runId: string };
if (!/^[a-z0-9-]{6,60}$/.test(config.runId) || !["mirror", "generate"].includes(config.mode)) throw Error("探针配置无效");
type Item = { name: string; url?: string; prompt?: string; size?: string; quality?: string; imageUrls?: string[]; refFiles?: string[] };
const items = JSON.parse(await readFile(join(dir, "items.json"), "utf8")) as Item[];
if (!Array.isArray(items) || items.length < 1 || items.length > 8) throw Error("条目数无效");
const prefix = `probes/bazi-cover/${config.runId}`;
const ALLOWED = /^https:\/\/(files\.evolink\.ai|storage\.googleapis\.com)\//;
const mimeOf = (b: Buffer) => (b.subarray(1, 4).toString() === "PNG" ? "image/png" : b[0] === 0xff && b[1] === 0xd8 ? "image/jpeg" : b.subarray(8, 12).toString() === "WEBP" ? "image/webp" : "");

const startedAt = Date.now();
const results: Record<string, unknown>[] = [];
let done = 0, failed = 0;
await live({ stage: "running", done, total: items.length });
// 请求与结果各存一份到 GCS 检查点（原始与解析后分别保存，不覆盖）。
await uploadBufferToGcs({ objectName: `${prefix}/checkpoints/request-${startedAt}.json`, buffer: Buffer.from(JSON.stringify({ config, items })), contentType: "application/json" });
for (const item of items) {
  try {
    if (!/^[a-z0-9._-]{3,80}$/.test(item.name)) throw Error("条目名无效");
    let sourceUrl = item.url || "";
    const flowLog: string[] = [];
    if (config.mode === "generate") {
      if (!item.prompt) throw Error("缺少提示词");
      const captureError: { message?: string } = {};
      // 参考图走加密输入：先存进 GCS，再以签名地址交给出图通道。
      const refUrls: string[] = [];
      for (const ref of item.refFiles || []) {
        if (!/^[a-z0-9._-]{3,80}$/.test(ref)) throw Error("参考图名无效");
        const refBuffer = await readFile(join(dir, ref));
        const refMime = mimeOf(refBuffer);
        if (!refMime) throw Error("参考图不是图片");
        const uploaded = await uploadBufferToGcs({ objectName: `${prefix}/refs/${ref}`, buffer: refBuffer, contentType: refMime });
        refUrls.push(signGsUriV4ReadUrl(uploaded.gcsUri, 24 * 3600));
      }
      const url = await postEvolinkGptImage2AndUpload(item.prompt, `bazi-cover/${config.runId}`, {
        model: "gpt-image-2.6-sunburst", quality: item.quality || "high", size: item.size || "2400x3392",
        imageUrls: [...(item.imageUrls || []), ...refUrls].length ? [...(item.imageUrls || []), ...refUrls] : undefined, strictRequest: true, flowLog, captureError,
      });
      if (!url) throw Error(`出图未成功：${String(captureError.message || "").slice(0, 200)}`);
      sourceUrl = url;
    } else if (!ALLOWED.test(sourceUrl)) throw Error("来源地址不在允许范围");
    const response = await fetch(sourceUrl);
    if (!response.ok) throw Error(`取图 HTTP ${response.status}`);
    const buffer = Buffer.from(await response.arrayBuffer());
    const mime = mimeOf(buffer);
    if (!mime) throw Error("不是图片");
    const objectName = `${prefix}/${item.name}`;
    const { gcsUri } = await uploadBufferToGcs({ objectName, buffer, contentType: mime });
    results.push({ name: item.name, ok: true, gcsUri, bytes: buffer.length, sha256: createHash("sha256").update(buffer).digest("hex"), mime, signedUrl: signGsUriV4ReadUrl(gcsUri, 7 * 24 * 3600), flowLog });
    done++;
  } catch (error) {
    failed++;
    results.push({ name: item.name, ok: false, error: String((error as Error)?.message || error).slice(0, 300) });
  }
  await live({ stage: "running", done, failed, total: items.length });
}
const body = Buffer.from(JSON.stringify({ runId: config.runId, mode: config.mode, at: new Date().toISOString(), results }));
await writeFile(join(dir, "result.json"), body);
await uploadBufferToGcs({ objectName: `${prefix}/checkpoints/result-${startedAt}.json`, buffer: body, contentType: "application/json" });
await live({ stage: failed ? "failed" : "diagnosed", done, failed, total: items.length, ms: Date.now() - startedAt });
console.log(JSON.stringify({ status: failed ? "failed" : "succeeded", done, failed, total: items.length }));
if (failed) process.exitCode = 1;
} catch (error) {
  await live({ stage: "failed", error: clean(error) });
  console.log(JSON.stringify({ status: "failed", error: clean(error) }));
  process.exitCode = 1;
}
