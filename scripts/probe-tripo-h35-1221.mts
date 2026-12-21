/**
 * 隔离探针（合并前，2026-12-21）：漫剧 3D 建模换 Tripo H3.5 后，用本分支源码在工作机上真实各打一发：
 *   A) standard 几何 + standard 贴图（单图建模默认档，约 $0.48）
 *   B) detailed 几何 + detailed 贴图（多视角 / 代码动画空间演员用的档，约 $0.78）
 * 两发都走产品同一份请求构造（默认 face_limit 250k、不带 quad）。源图取一条已成功的旧 H3.1 回执里的定妆图，
 * 便于和旧模型的字节数对照。成品 GLB 下载后：
 *   - 解析 GLB：字节、顶点、三角面、扩展（是否带 Draco 等压缩）、贴图张数与尺寸；
 *   - 过绑骨入口同一道校验（previs_rigged_model.inspect_glb，unrigged，SOURCE_MAX_VERTICES）
 *     以及白模预演入口的默认顶点上限校验；
 *   - 用 Blender 4.5 实际导入一次（与生产同一个 _import_gltf_asset），数网格与包围盒高度。
 * 请求体、上游原始响应、解析结果、成品 GLB 全部永久落 GCS（probe-evidence/tripo-h35/<runId>/，只增不删）。
 * 只在工作机运行，凭证不出 Fly。live.json 只写状态与数字，不写地址与密钥。
 */
import { readFile, writeFile, mkdtemp } from "node:fs/promises";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID, createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { assertWorkerProbeLease } from "../server/services/workerProbeLease";
import {
  uploadBufferToGcsIfAbsent,
  listGcsObjectNamesByPrefix,
  downloadGcsObject,
  getGcsBucketName,
  signGsUriV4ReadUrl,
} from "../server/services/gcs";
import {
  submitWavespeedTripo3d,
  pollWavespeedTripo3dOnce,
  estimateTripoH35UsdPerRequest,
  type WavespeedTripo3dInput,
} from "../server/services/wavespeedTripo3d";
import { gsUriFromSignedGcsUrl } from "../shared/manhuaMultiview";
import { PREVIS_RIGGED_MODEL_PY } from "./probe-assets/previsRiggedModelPy1221";

if (process.env.FLY_PROCESS_GROUP !== "rig") throw Error("只能在工作机执行");
const configPath = process.argv[2];
if (!configPath) throw Error("缺少配置文件路径");
const dir = dirname(configPath);
const clean = (error: unknown) =>
  (error instanceof Error ? error.message : String(error))
    .replace(/(https?|gs):\/\/\S+/g, "[地址]")
    .replace(/(key|token|signature|sig)=[^&\s]+/gi, "$1=[…]")
    .slice(0, 300);
const live = (stage: string, summary: Record<string, unknown> = {}) =>
  writeFile(join(dir, "live.json"), JSON.stringify({ at: new Date().toISOString(), stage, summary }));
const failAndExit = async (error: unknown) => {
  console.error(`错误：${clean(error)}`);
  await live("failed", { reason: clean(error) }).catch(() => undefined);
  process.exit(1);
};
process.on("uncaughtException", error => { void failAndExit(error); });
process.on("unhandledRejection", error => { void failAndExit(error); });

await assertWorkerProbeLease();
await readFile(configPath, "utf8");
const runId = `${new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 14)}-${randomUUID().slice(0, 8)}`;
const prefix = `probe-evidence/tripo-h35-final/${runId}`;
const results: Record<string, Record<string, unknown>> = {};
const meta: Record<string, unknown> = { runId };
await live("running", { ...meta, results });

const save = async (name: string, value: unknown, contentType = "application/json") => {
  const buffer = Buffer.isBuffer(value) ? value : Buffer.from(typeof value === "string" ? value : JSON.stringify(value, null, 2));
  const saved = await uploadBufferToGcsIfAbsent({ objectName: `${prefix}/${name}`, buffer, contentType });
  if (!saved.created) throw new Error("探针证据已存在，未覆盖原记录");
};

// ---- 1. 找一条已成功的旧 H3.1 单图回执当源图 ----
const recordNames = await listGcsObjectNamesByPrefix({ prefix: "manhua-3d/task-records/", maxResults: 400, allPages: true });
let source: { gsUri: string; oldGlbBytes?: number; oldTaskId: string } | null = null;
const candidates: Array<{ name: string; finishedAt: string }> = [];
for (const name of recordNames.slice(-400)) {
  try {
    const { buffer } = await downloadGcsObject({ gcsUri: `gs://${getGcsBucketName()}/${name}` });
    const r = JSON.parse(buffer.toString("utf8"));
    if (r.status !== "succeeded" || r.engine || r.multiviewImageUrls?.length || !r.glbBytes) continue;
    const gs = gsUriFromSignedGcsUrl(r.sourceImageUrl) || (String(r.sourceVersion).startsWith("gs://") ? r.sourceVersion : "");
    if (!gs) continue;
    candidates.push({ name, finishedAt: String(r.finishedAt || r.updatedAt || "") });
    if (!source || String(r.finishedAt || "") > String((source as any).finishedAt || "")) {
      source = { gsUri: gs, oldGlbBytes: r.glbBytes, oldTaskId: r.taskId, ...( { finishedAt: r.finishedAt } as any) };
    }
  } catch { /* 坏回执跳过 */ }
}
if (!source) throw new Error(`没有可用的旧单图成功回执（扫描 ${recordNames.length} 条）`);
meta.sourceRecordsScanned = recordNames.length;
meta.sourceCandidates = candidates.length;
meta.oldH31GlbBytes = source.oldGlbBytes;
await save("source.json", { oldTaskId: source.oldTaskId, sourceGsUri: source.gsUri, oldGlbBytes: source.oldGlbBytes });
const imageUrl = signGsUriV4ReadUrl(source.gsUri, 3 * 3600);

// ---- 2. 两发真实建模 ----
// 第三次：校验脚本用本分支新版（放行 KHR_mesh_quantization），写入临时目录
const scriptsDir = await mkdtemp(join(tmpdir(), "tripo35-py-"));
await writeFile(join(scriptsDir, "previs_rigged_model.py"), PREVIS_RIGGED_MODEL_PY);
meta.scriptsDir = "branch";
void existsSync; void fileURLToPath;
const run = (cmd: string, args: string[], timeoutMs: number) =>
  new Promise<{ code: number | null; out: string; err: string }>(resolve => {
    const child = spawn(cmd, args, { env: { ...process.env, PYTHONPATH: scriptsDir } });
    let out = "", err = "";
    child.stdout.on("data", d => { out += d; if (out.length > 200_000) out = out.slice(-200_000); });
    child.stderr.on("data", d => { err += d; if (err.length > 200_000) err = err.slice(-200_000); });
    const t = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
    child.on("close", code => { clearTimeout(t); resolve({ code, out, err }); });
  });

function parseGlb(buf: Buffer) {
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error("不是 GLB");
  const jsonLen = buf.readUInt32LE(12);
  const doc = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8"));
  let vertices = 0, triangles = 0, primitives = 0;
  for (const mesh of doc.meshes || []) for (const p of mesh.primitives || []) {
    primitives++;
    const pos = doc.accessors?.[p.attributes?.POSITION];
    vertices += pos?.count || 0;
    const idx = p.indices != null ? doc.accessors?.[p.indices] : null;
    triangles += idx ? Math.floor(idx.count / 3) : Math.floor((pos?.count || 0) / 3);
  }
  const images = (doc.images || []).map((im: any) => {
    const bv = doc.bufferViews?.[im.bufferView];
    let w = 0, h = 0;
    if (bv) {
      const start = 20 + jsonLen + 8 + (bv.byteOffset || 0);
      const data = buf.subarray(start, start + bv.byteLength);
      if (data[0] === 0x89 && data[1] === 0x50) { w = data.readUInt32BE(16); h = data.readUInt32BE(20); }
      else if (data[0] === 0xff && data[1] === 0xd8) {
        for (let i = 2; i < data.length - 9;) {
          if (data[i] !== 0xff) { i++; continue; }
          const m = data[i + 1]; const len = data.readUInt16BE(i + 2);
          if (m >= 0xc0 && m <= 0xc3) { h = data.readUInt16BE(i + 5); w = data.readUInt16BE(i + 7); break; }
          i += 2 + len;
        }
      }
    }
    return { mime: im.mimeType, bytes: bv?.byteLength || 0, w, h };
  });
  return {
    bytes: buf.length,
    vertices, triangles, primitives,
    meshes: (doc.meshes || []).length,
    materials: (doc.materials || []).length,
    extensionsUsed: doc.extensionsUsed || [],
    extensionsRequired: doc.extensionsRequired || [],
    skins: (doc.skins || []).length,
    images,
  };
}

const runCase = async (name: string, input: Omit<WavespeedTripo3dInput, "image">) => {
  const started = Date.now();
  const r: Record<string, unknown> = { pass: false, estimatedUsd: estimateTripoH35UsdPerRequest(input as any) };
  results[name] = r;
  try {
    const submitted = await submitWavespeedTripo3d({ ...input, image: imageUrl });
    r.engine = submitted.engine;
    r.requestFaceLimit = submitted.requestBody.face_limit;
    r.requestHasQuad = "quad" in submitted.requestBody;
    r.requestDelight = submitted.requestBody.delight;
    r.requestAutoSize = submitted.requestBody.auto_size;
    r.requestTextureQuality = submitted.requestBody.texture_quality;
    await save(`${name}/submit.request.json`, { ...submitted.requestBody, image: "[签名地址已省略]" });
    await save(`${name}/submit.raw.json`, submitted.raw ?? null);
    await save(`${name}/submit.parsed.json`, { predictionId: submitted.predictionId, engine: submitted.engine });
    await live("running", { ...meta, results });
    let snap: any; const seen = new Set<string>();
    while (Date.now() - started < 30 * 60_000) {
      snap = await pollWavespeedTripo3dOnce(submitted.predictionId);
      const key = snap.state === "running" ? `running-${snap.status}` : snap.state;
      if (!seen.has(key)) {
        seen.add(key);
        await save(`${name}/poll-${key.replace(/[^a-z0-9-]/gi, "_")}.raw.json`, (snap as any).raw ?? null).catch(() => undefined);
        const { raw: _raw, ...parsed } = snap;
        await save(`${name}/poll-${key.replace(/[^a-z0-9-]/gi, "_")}.parsed.json`, { ...parsed, sourceGlbUrl: parsed.sourceGlbUrl ? "[地址]" : undefined }).catch(() => undefined);
      }
      if (snap.state !== "running") break;
      await new Promise(res => setTimeout(res, 10_000));
    }
    r.upstreamState = snap?.state;
    r.generateMs = Date.now() - started;
    if (snap?.state !== "completed") { r.reason = clean(snap?.error || "超时未完成"); return; }
    const res = await fetch(snap.sourceGlbUrl);
    if (!res.ok) { r.reason = `GLB 下载失败 ${res.status}`; return; }
    const glb = Buffer.from(await res.arrayBuffer());
    r.sha256 = createHash("sha256").update(glb).digest("hex");
    await save(`${name}/model.glb`, glb, "model/gltf-binary");
    const parsed = parseGlb(glb);
    Object.assign(r, { glb: parsed });
    const tmp = await mkdtemp(join(tmpdir(), "tripo35-"));
    const file = join(tmp, "model.glb");
    await writeFile(file, glb);
    // 绑骨入口与白模预演入口的同一道校验
    const py = `import json,previs_rigged_model as m\nout={}\nfor k,kw in (("autoRigGate",dict(unrigged=True,max_vertices=m.SOURCE_MAX_VERTICES)),("previsGate",dict(unrigged=True))):\n  try:\n    d=m.inspect_glb(${JSON.stringify(file)},**kw); out[k]={"pass":True,"vertices":d.get("vertices"),"worldBounds":d.get("worldBounds")}\n  except Exception as e:\n    out[k]={"pass":False,"error":str(e)[:200]}\nprint("RESULT"+json.dumps(out,ensure_ascii=False))`;
    const gate = await run("python3", ["-c", py], 120_000);
    const gateLine = gate.out.split("\n").find(l => l.startsWith("RESULT"));
    r.gates = gateLine ? JSON.parse(gateLine.slice(6)) : { error: clean(gate.err.slice(-300)) };
    // Blender 4.5 实际导入
    const bpyCode = `import json,bpy,previs_rigged_model as m\nbpy.ops.object.select_all(action="SELECT")\nbpy.ops.object.delete(use_global=False)\nm._import_gltf_asset(bpy,${JSON.stringify(file)})\nms=[o for o in bpy.context.scene.objects if o.type=="MESH"]\nzs=[ (o.matrix_world @ v.co).z for o in ms for v in o.data.vertices]\nprint("RESULT"+json.dumps({"meshObjects":len(ms),"objects":len(bpy.context.scene.objects),"heightM":(max(zs)-min(zs)) if zs else 0,"verts":sum(len(o.data.vertices) for o in ms),"polys":sum(len(o.data.polygons) for o in ms)}))`;
    const t0 = Date.now();
    const bl = await run("blender", ["--background", "--factory-startup", "--python-exit-code", "1", "--python-expr", `import sys;sys.path.insert(0,${JSON.stringify(scriptsDir)})\n${bpyCode}`], 175_000);
    const blLine = bl.out.split("\n").find(l => l.startsWith("RESULT"));
    r.blenderImport = blLine ? { pass: true, ms: Date.now() - t0, ...JSON.parse(blLine.slice(6)) } : { pass: false, code: bl.code, error: clean((bl.err || bl.out).slice(-400)) };
    await save(`${name}/inspection.json`, r);
    const g = r.gates as any;
    r.pass = Boolean(g?.autoRigGate?.pass && g?.previsGate?.pass && (r.blenderImport as any)?.pass && parsed.bytes <= 64 * 1024 * 1024 && !parsed.extensionsRequired.length);
  } catch (error) {
    r.reason = clean(error);
  } finally {
    r.ms = Date.now() - started;
    await live("running", { ...meta, results });
  }
};

// 第三次：产品默认（不传 delight / autoSize，交给构造函数默认开）；精细几何配标准贴图
await Promise.all([
  runCase("standard", { texture: true, pbr: true, textureQuality: "standard", geometryQuality: "standard", textureAlignment: "original_image", orientation: "align_image" }),
  runCase("detailedGeoStdTex", { texture: true, pbr: true, textureQuality: "standard", geometryQuality: "detailed", textureAlignment: "original_image", orientation: "align_image" }),
]);
await save("summary.json", { ...meta, results }).catch(() => undefined);
await live("diagnosed", { ...meta, results });
process.exit(0);
