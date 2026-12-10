/**
 * 隔离探针：把本探针此前写进 GCS 的封面成品取回到工作目录（只读，不调用模型），
 * 由工作流以密文经 probe-transfer 取回。只允许 probes/bazi-cover/ 前缀下的对象。
 */
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
if (process.env.FLY_PROCESS_GROUP !== "rig") throw Error("只能在工作机执行");
const configPath = process.argv[2];
const dir = dirname(configPath);
try {
  const { downloadGcsObject } = await import("../../server/services/gcs");
  const config = JSON.parse(await readFile(configPath, "utf8")) as { objects: { gcsUri: string; name: string }[] };
  if (!Array.isArray(config.objects) || config.objects.length < 1 || config.objects.length > 4) throw Error("对象数无效");
  const out: Record<string, unknown>[] = [];
  for (const o of config.objects) {
    if (!/^gs:\/\/mv-studio-pro-vertex-video-temp\/probes\/bazi-cover\/[a-z0-9._/-]+$/.test(o.gcsUri)) throw Error("对象不在允许前缀");
    if (!/^[a-z0-9._-]{3,80}$/.test(o.name)) throw Error("文件名无效");
    const { buffer } = await downloadGcsObject({ gcsUri: o.gcsUri });
    await writeFile(join(dir, o.name), buffer);
    out.push({ name: o.name, bytes: buffer.length });
  }
  await writeFile(join(dir, "result.json"), JSON.stringify({ ok: true, out }));
  await writeFile(join(dir, "live.json"), JSON.stringify({ at: new Date().toISOString(), stage: "diagnosed", done: out.length, total: out.length }));
  console.log(JSON.stringify({ status: "succeeded", n: out.length }));
} catch (error) {
  await writeFile(join(dir, "result.json"), JSON.stringify({ ok: false, error: String((error as Error)?.message || error).slice(0, 300) }));
  await writeFile(join(dir, "live.json"), JSON.stringify({ at: new Date().toISOString(), stage: "failed" }));
  console.log(JSON.stringify({ status: "failed" }));
  process.exitCode = 1;
}
