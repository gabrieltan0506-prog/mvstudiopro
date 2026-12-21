/**
 * 隔离探针（2026-12-21 第二次，不付费）：取第一次探针（runId 20261221082539-1c56f2cc）永久存档的两个真实 H3.5 GLB，
 * 用施工分支新版 previs_rigged_model.py（放行 KHR_mesh_quantization）重新过：
 *   - 绑骨入口校验 inspect_glb(unrigged=True, max_vertices=SOURCE_MAX_VERTICES)
 *   - 白模预演入口校验 inspect_glb(unrigged=True)
 *   - 回传的 worldBounds（反量化后的世界尺寸）
 *   - Blender 4.5 用同一份新模块 _import_gltf_asset 实际导入
 * 结果永久落 GCS（probe-evidence/tripo-h35-gate/<runId>/，只增不删）。
 */
import { readFile, writeFile, mkdtemp } from "node:fs/promises";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { assertWorkerProbeLease } from "../server/services/workerProbeLease";
import { uploadBufferToGcsIfAbsent, downloadGcsObject, getGcsBucketName } from "../server/services/gcs";
import { PREVIS_RIGGED_MODEL_PY } from "./probe-assets/previsRiggedModelPy1221";

if (process.env.FLY_PROCESS_GROUP !== "rig") throw Error("只能在工作机执行");
const configPath = process.argv[2];
if (!configPath) throw Error("缺少配置文件路径");
const dir = dirname(configPath);
const clean = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/(https?|gs):\/\/\S+/g, "[地址]").slice(0, 400);
const live = (stage: string, summary: Record<string, unknown> = {}) =>
  writeFile(join(dir, "live.json"), JSON.stringify({ at: new Date().toISOString(), stage, summary }));
process.on("uncaughtException", e => { void live("failed", { reason: clean(e) }).finally(() => process.exit(1)); });
process.on("unhandledRejection", e => { void live("failed", { reason: clean(e) }).finally(() => process.exit(1)); });

await assertWorkerProbeLease();
await readFile(configPath, "utf8");
const runId = `${new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 14)}-${randomUUID().slice(0, 8)}`;
const prefix = `probe-evidence/tripo-h35-gate/${runId}`;
const save = (name: string, v: unknown) =>
  uploadBufferToGcsIfAbsent({ objectName: `${prefix}/${name}`, buffer: Buffer.from(JSON.stringify(v, null, 2)), contentType: "application/json" });
const tmp = await mkdtemp(join(tmpdir(), "gate1221-"));
await writeFile(join(tmp, "previs_rigged_model.py"), PREVIS_RIGGED_MODEL_PY);
const run = (cmd: string, args: string[], ms: number) =>
  new Promise<{ code: number | null; out: string; err: string }>(res => {
    const c = spawn(cmd, args, { env: { ...process.env, PYTHONPATH: tmp } });
    let out = "", err = "";
    c.stdout.on("data", d => { out = (out + d).slice(-200_000); });
    c.stderr.on("data", d => { err = (err + d).slice(-200_000); });
    const t = setTimeout(() => c.kill("SIGKILL"), ms);
    c.on("close", code => { clearTimeout(t); res({ code, out, err }); });
  });

const results: Record<string, Record<string, unknown>> = {};
await live("running", { runId });
for (const name of ["standard", "detailed"]) {
  const r: Record<string, unknown> = {};
  results[name] = r;
  try {
    const { buffer } = await downloadGcsObject({
      gcsUri: `gs://${getGcsBucketName()}/probe-evidence/tripo-h35/20261221082539-1c56f2cc/${name}/model.glb`,
    });
    const file = join(tmp, `${name}.glb`);
    await writeFile(file, buffer);
    r.bytes = buffer.length;
    const py = [
      "import json,previs_rigged_model as m",
      "out={}",
      'for k,kw in (("autoRigGate",dict(unrigged=True,max_vertices=m.SOURCE_MAX_VERTICES)),("previsGate",dict(unrigged=True))):',
      "  try:",
      `    d=m.inspect_glb(${JSON.stringify(file)},**kw); out[k]={"pass":True,"vertices":d.get("vertices"),"meshQuantized":d.get("meshQuantized"),"worldBounds":d.get("worldBounds")}`,
      "  except Exception as e:",
      '    out[k]={"pass":False,"error":str(e)[:300]}',
      'print("RESULT"+json.dumps(out,ensure_ascii=False))',
    ].join("\n");
    const g = await run("python3", ["-c", py], 120_000);
    const line = g.out.split("\n").find(l => l.startsWith("RESULT"));
    r.gates = line ? JSON.parse(line.slice(6)) : { error: clean(g.err.slice(-400)) };
    const bpy = [
      `import sys;sys.path.insert(0,${JSON.stringify(tmp)})`,
      "import json,bpy,previs_rigged_model as m",
      'bpy.ops.object.select_all(action="SELECT")',
      "bpy.ops.object.delete(use_global=False)",
      `m._import_gltf_asset(bpy,${JSON.stringify(file)})`,
      'ms=[o for o in bpy.context.scene.objects if o.type=="MESH"]',
      "zs=[(o.matrix_world @ v.co).z for o in ms for v in o.data.vertices]",
      'print("RESULT"+json.dumps({"meshObjects":len(ms),"heightM":(max(zs)-min(zs)) if zs else 0}))',
    ].join("\n");
    const t0 = Date.now();
    const b = await run("blender", ["--background", "--factory-startup", "--python-exit-code", "1", "--python-expr", bpy], 175_000);
    const bl = b.out.split("\n").find(l => l.startsWith("RESULT"));
    r.blenderImport = bl
      ? { pass: true, ms: Date.now() - t0, ...JSON.parse(bl.slice(6)) }
      : { pass: false, code: b.code, error: clean((b.err || b.out).slice(-400)) };
  } catch (e) {
    r.reason = clean(e);
  }
  await save(`${name}.json`, r).catch(() => undefined);
  await live("running", { runId, results });
}
await save("summary.json", { runId, results }).catch(() => undefined);
await live("diagnosed", { runId, results });
process.exit(0);
