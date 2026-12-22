import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { analyzeWorldScaleFromGlb, inferWorldScaleFromMesh } from "./atlasWorldScale";
import { vfxEnvironmentSourceSchema } from "./manhuaVfxEnvironment";

type V = [number, number, number];
type Mesh = { verts: V[]; tris: number[] };

function quad(m: Mesh, a: V, b: V, c: V, d: V) {
  const i = m.verts.length;
  m.verts.push(a, b, c, d);
  m.tris.push(i, i + 1, i + 2, i, i + 2, i + 3);
}
/** 房间（Y 向上，世界单位 = u）：地面 y=-1.5u、桌面 y=-0.75u、天花板 y=1.2u、四面墙、地下飞点 */
function room(u = 1): Mesh {
  const m: Mesh = { verts: [], tris: [] };
  const s = (v: V): V => [v[0] * u, v[1] * u, v[2] * u];
  const floor = -1.5, ceil = 1.2;
  quad(m, s([-4, floor, -6]), s([4, floor, -6]), s([4, floor, 2]), s([-4, floor, 2])); // 64 m²
  quad(m, s([-1, -0.75, -3]), s([1, -0.75, -3]), s([1, -0.75, -2]), s([-1, -0.75, -2])); // 桌面 2 m²
  quad(m, s([-4, ceil, -6]), s([4, ceil, -6]), s([4, ceil, 2]), s([-4, ceil, 2])); // 天花板
  quad(m, s([-4, floor, -6]), s([4, floor, -6]), s([4, ceil, -6]), s([-4, ceil, -6]));
  quad(m, s([-4, floor, 2]), s([4, floor, 2]), s([4, ceil, 2]), s([-4, ceil, 2]));
  quad(m, s([-4, floor, -6]), s([-4, floor, 2]), s([-4, ceil, 2]), s([-4, ceil, -6]));
  quad(m, s([4, floor, -6]), s([4, floor, 2]), s([4, ceil, 2]), s([4, ceil, -6]));
  quad(m, s([0, -3, 0]), s([0.05, -3, 0]), s([0.05, -3, 0.05]), s([0, -3, 0.05])); // 飞点小片
  return m;
}

function encodeGlb(doc: Record<string, unknown>, bin: Uint8Array): Uint8Array {
  let text = new TextEncoder().encode(JSON.stringify(doc));
  const pad = (-text.length % 4 + 4) % 4;
  if (pad) { const t = new Uint8Array(text.length + pad).fill(0x20); t.set(text); text = t; }
  const binPad = (-bin.length % 4 + 4) % 4;
  const binPadded = new Uint8Array(bin.length + binPad); binPadded.set(bin);
  const total = 12 + 8 + text.length + 8 + binPadded.length;
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
  dv.setUint32(12, text.length, true); dv.setUint32(16, 0x4e4f534a, true); out.set(text, 20);
  const at = 20 + text.length;
  dv.setUint32(at, binPadded.length, true); dv.setUint32(at + 4, 0x004e4942, true); out.set(binPadded, at + 8);
  return out;
}

function floatGlb(m: Mesh, extra: Record<string, unknown> = {}): Uint8Array {
  const pos = new Float32Array(m.verts.flat());
  const idx = new Uint32Array(m.tris);
  const bin = new Uint8Array(pos.byteLength + idx.byteLength);
  bin.set(new Uint8Array(pos.buffer), 0); bin.set(new Uint8Array(idx.buffer), pos.byteLength);
  return encodeGlb({
    asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    buffers: [{ byteLength: bin.length }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: pos.byteLength }, { buffer: 0, byteOffset: pos.byteLength, byteLength: idx.byteLength }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: m.verts.length, type: "VEC3" },
      { bufferView: 1, componentType: 5125, count: m.tris.length, type: "SCALAR" },
    ],
    ...extra,
  }, bin);
}

/** KHR_mesh_quantization 同构：SHORT normalized、步长 8，量化偏移／缩放挂在父节点 TRS 上 */
function quantizedGlb(m: Mesh): Uint8Array {
  const lo = [0, 1, 2].map(a => Math.min(...m.verts.map(v => v[a]!)));
  const hi = [0, 1, 2].map(a => Math.max(...m.verts.map(v => v[a]!)));
  const center = lo.map((l, a) => (l + hi[a]!) / 2);
  const half = lo.map((l, a) => Math.max((hi[a]! - l) / 2, 1e-6));
  const pos = new Int16Array(m.verts.length * 4);
  m.verts.forEach((v, i) => { for (let a = 0; a < 3; a++) pos[i * 4 + a] = Math.round(((v[a]! - center[a]!) / half[a]!) * 32767); });
  const idx = new Uint16Array(m.tris);
  const bin = new Uint8Array(pos.byteLength + idx.byteLength);
  bin.set(new Uint8Array(pos.buffer), 0); bin.set(new Uint8Array(idx.buffer), pos.byteLength);
  return encodeGlb({
    asset: { version: "2.0" }, extensionsUsed: ["KHR_mesh_quantization"], extensionsRequired: ["KHR_mesh_quantization"],
    scene: 0, scenes: [{ nodes: [0] }],
    nodes: [{ translation: center, scale: half, children: [1] }, { mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    buffers: [{ byteLength: bin.length }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: pos.byteLength, byteStride: 8 }, { buffer: 0, byteOffset: pos.byteLength, byteLength: idx.byteLength }],
    accessors: [
      { bufferView: 0, componentType: 5122, normalized: true, count: m.verts.length, type: "VEC3", min: [-32767, -32767, -32767], max: [32767, 32767, 32767] },
      { bufferView: 1, componentType: 5123, count: m.tris.length, type: "SCALAR" },
    ],
  }, bin);
}

describe("atlasWorldScale", () => {
  it("房间网格：地面取最大水平面而非桌面、天花板、飞点；比例 1、偏移与 Marble 同口径", () => {
    const r = analyzeWorldScaleFromGlb(floatGlb(room()));
    expect(r.groundMethod).toBe("horizontal_histogram");
    expect(r.scaleMethod).toBe("unit");
    expect(r.scale).toBe(1);
    expect(r.groundOffsetM).toBeCloseTo(1.5, 3);
    expect(r.originHeightWorld).toBeCloseTo(1.5, 3);
    expect(r.boundsM.x).toBeCloseTo(8, 1);
    expect(r.boundsM.y).toBeCloseTo(2.7, 1);
    expect(r.boundsM.z).toBeCloseTo(8, 1);
  });

  it("KHR_mesh_quantization（SHORT normalized + 父节点 TRS）反量化后结果与浮点版一致", () => {
    const f = analyzeWorldScaleFromGlb(floatGlb(room()));
    const q = analyzeWorldScaleFromGlb(quantizedGlb(room()));
    expect(q.scale).toBe(f.scale);
    expect(q.groundOffsetM).toBeCloseTo(f.groundOffsetM, 3);
    expect(q.boundsM.y).toBeCloseTo(f.boundsM.y, 2);
  });

  it("原点贴着地板（Atlas 实况）：地面在 −0.02 / 0 / +0.02 都保持 1 倍，不按机位高度放大", () => {
    for (const groundY of [-0.02, 0, 0.02]) {
      const m = room();
      for (const v of m.verts) v[1] += 1.5 + groundY; // 地面从 −1.5 移到 groundY
      const r = analyzeWorldScaleFromGlb(floatGlb(m));
      expect(r.scale).toBe(1);
      expect(r.scaleMethod).toBe("unit");
      expect(r.originHeightWorld).toBeCloseTo(-groundY, 4);
      expect(r.groundOffsetM).toBeCloseTo(-groundY, 4);
      expect(r.boundsM.x).toBeCloseTo(8, 1);
    }
  });

  it("尺度只看场景范围：对角线在 [1, 1000] 保持 1，超出缩到 30 m，并受上下限保护", () => {
    const large = analyzeWorldScaleFromGlb(floatGlb(room(40))); // 对角线约 465：大场景也不改
    expect(large.scaleMethod).toBe("unit");
    expect(large.scale).toBe(1);
    const huge = analyzeWorldScaleFromGlb(floatGlb(room(200)));
    expect(huge.scaleMethod).toBe("extent");
    expect(Math.hypot(huge.boundsM.x, huge.boundsM.y, huge.boundsM.z)).toBeCloseTo(30, 1);
    const tiny = analyzeWorldScaleFromGlb(floatGlb(room(0.001))); // 30/0.0116 → 夹到 20
    expect(tiny.scaleMethod).toBe("extent");
    expect(tiny.scale).toBe(20);
    expect(tiny.groundOffsetM).toBeCloseTo(20 * 0.0015, 4);
  });

  it("结果是确定的（同一输入两次完全相同），且能通过下游比例校验", () => {
    const a = analyzeWorldScaleFromGlb(floatGlb(room())), b = analyzeWorldScaleFromGlb(floatGlb(room()));
    expect(a).toEqual(b);
    expect(a.scale > 0 && a.scale <= 10000 && Number.isFinite(a.groundOffsetM)).toBe(true);
    // VFX 舞台的场景回执校验（与代码动画空间帧的 metricScaleFactor ≤ 10000、groundPlaneOffset 有限 同口径）
    expect(() => vfxEnvironmentSourceSchema.parse({
      taskId: "mw_0", sceneRef: "s", sourceVersion: "v", status: "succeeded",
      assets: { spz500kGcsUri: "gs://b/a.spz", colliderGlbGcsUri: "gs://b/c.glb", metricScaleFactor: a.scale, groundPlaneOffset: a.groundOffsetM },
    })).not.toThrow();
  });

  it("没有水平面时退回顶点百分位", () => {
    const m: Mesh = { verts: [], tris: [] };
    quad(m, [-2, -1, -3], [2, -1, -3], [2, 2, -3], [-2, 2, -3]);
    quad(m, [-2, -1, -3], [-2, -1, 1], [-2, 2, 1], [-2, 2, -3]);
    const r = analyzeWorldScaleFromGlb(floatGlb(m));
    expect(r.groundMethod).toBe("vertex_percentile");
    expect(r.groundOffsetM).toBeCloseTo(1, 3);
  });

  it("压缩网格、坏头、空网格一律报错，不给默认值", () => {
    expect(() => analyzeWorldScaleFromGlb(floatGlb(room(), { extensionsRequired: ["KHR_draco_mesh_compression"] })))
      .toThrow("atlas_mesh_compressed_unsupported");
    expect(() => analyzeWorldScaleFromGlb(new Uint8Array(40))).toThrow("atlas_mesh_invalid_glb");
    expect(() => analyzeWorldScaleFromGlb(floatGlb({ verts: [], tris: [] }))).toThrow("atlas_mesh_empty");
  });

  it("inferWorldScaleFromMesh 读文件，只回三个字段", async () => {
    const dir = await mkdtemp(join(tmpdir(), "atlas-scale-"));
    try {
      const file = join(dir, "mesh.glb");
      await writeFile(file, quantizedGlb(room()));
      const r = await inferWorldScaleFromMesh(file);
      expect(Object.keys(r).sort()).toEqual(["boundsM", "groundOffsetM", "scale"]);
      expect(r.scale).toBe(1);
      expect(r.groundOffsetM).toBeCloseTo(1.5, 3);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
