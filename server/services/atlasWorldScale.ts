/**
 * 2026-12-21：Atlas 世界不给 Marble 的 metric_scale_factor / ground_plane_offset，这里从 splats2Mesh 网格 GLB 推算，
 * 输出与 Marble 同口径，下游（代码动画空间 adopt、VFX 舞台、shared/manhuaWorldStage 的 marbleToStageTransform）不用改。
 *
 * 口径（对照 shared/manhuaWorldStage.ts）：
 *   - Marble：raw 是 OpenCV（Y 向下），先乘 metric_scale_factor 变米，再减 ground_plane_offset，地面到 0：y' = s·y_cv − g。
 *     所以 g = s · y_cv(地面)；相机在原点、地面在脚下时 g ≈ +相机高度（例：1.6）。
 *   - Atlas 坐标系 `rub`（右、上、后），网格是 glTF（Y 向上）：y_cv = −y_up，于是 g = −s · y_up(地面)。
 *   - 前端载入 Atlas SPZ 时要先把 rub 翻成 OpenCV（Y、Z 取反）再走 marbleToStageTransform，这一步不在本文件。
 *
 * 推算方法：
 *   1. 读 GLB 二进制顶点（支持 KHR_mesh_quantization：BYTE/UBYTE/SHORT/USHORT，可 normalized；byteStride；
 *      节点 TRS/matrix 沿场景树累乘），三角形按 mode 4/5/6 展开；Draco、meshopt 压缩不解码，直接报错不猜。
 *   2. 地面：取法线接近竖直（与 Y 轴夹角 ≤ 15°）的三角形，按面积做 Y 高度直方图（3 格平滑）；在高度范围下半段里
 *      取面积最大的峰，再用峰附近 ±1.5 格三角形的面积加权平均 Y 精修。水平面积太少（< 1%）时退回
 *      面积加权的第 2 百分位顶点高度。
 *   3. 尺度：Atlas 深度是「世界单位」，按约等于米处理，基准 s = 1；拿「首帧相机在原点」量相机离地高度 h 做合理性检查：
 *      h 在 [0.2, 30] 世界单位就保持 1；超出时按 1.6 m 典型机位高度换算 s = 1.6 / h；相机不在地面上方
 *      （原点不在场景水平范围内或 h ≤ 0）时退回用场景对角线检查（[1, 1000] 保持 1，否则缩到 30 m）。最后夹到 [0.01, 20]。
 *   4. boundsM：按顶点所属三角形面积加权的 0.5%–99.5% 分位包围盒（去掉飞点碎片）乘 s，按 glTF 轴（x 右、y 上、z 后）。
 */
import { readFile, stat } from "node:fs/promises";

export type AtlasWorldScale = { scale: number; groundOffsetM: number; boundsM: { x: number; y: number; z: number } };

export type AtlasWorldScaleAnalysis = AtlasWorldScale & {
  /** 网格坐标（Y 向上，世界单位）里的地面高度 */
  groundYWorld: number;
  groundMethod: "horizontal_histogram" | "vertex_percentile";
  scaleMethod: "unit" | "camera_height" | "extent";
  /** 首帧相机（原点）离地高度，世界单位；原点不在场景上方时为 null */
  cameraHeightWorld: number | null;
  vertexCount: number;
  triangleCount: number;
};

export const ATLAS_WORLD_SCALE_LIMITS = {
  minScale: 0.01,
  maxScale: 20,
  maxGroundOffsetM: 100,
  typicalCameraHeightM: 1.6,
  cameraHeightRange: [0.2, 30] as const,
  extentRange: [1, 1000] as const,
  fallbackExtentM: 30,
  maxGlbBytes: 512 * 1024 * 1024,
  maxVertices: 4_000_000,
  maxTriangles: 4_000_000,
  horizontalCos: Math.cos((15 * Math.PI) / 180),
  minHorizontalAreaRatio: 0.01,
} as const;

const GLB_MAGIC = 0x46546c67;
const CHUNK_JSON = 0x4e4f534a;
const CHUNK_BIN = 0x004e4942;
const UNSUPPORTED_EXTENSIONS = ["KHR_draco_mesh_compression", "EXT_meshopt_compression", "KHR_meshopt_compression"];

type Mat4 = number[]; // 列主序
type Accessor = {
  bufferView?: number; byteOffset?: number; componentType?: number; normalized?: boolean; count?: number; type?: string;
  sparse?: unknown;
};
type GltfNode = { mesh?: number; children?: number[]; matrix?: number[]; translation?: number[]; rotation?: number[]; scale?: number[] };
type Gltf = {
  scene?: number;
  scenes?: Array<{ nodes?: number[] }>;
  nodes?: GltfNode[];
  meshes?: Array<{ primitives?: Array<{ attributes?: Record<string, number>; indices?: number; mode?: number }> }>;
  accessors?: Accessor[];
  bufferViews?: Array<{ buffer?: number; byteOffset?: number; byteLength?: number; byteStride?: number }>;
  buffers?: Array<{ byteLength?: number; uri?: string }>;
  extensionsRequired?: string[];
};

function parseGlb(bytes: Uint8Array): { json: Gltf; bin: Uint8Array | null } {
  if (bytes.byteLength < 20) throw new Error("atlas_mesh_invalid_glb");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, true) !== GLB_MAGIC || view.getUint32(4, true) !== 2) throw new Error("atlas_mesh_invalid_glb");
  const total = Math.min(view.getUint32(8, true), bytes.byteLength);
  let offset = 12;
  let json: Gltf | null = null;
  let bin: Uint8Array | null = null;
  while (offset + 8 <= total) {
    const length = view.getUint32(offset, true);
    const type = view.getUint32(offset + 4, true);
    const start = offset + 8;
    if (start + length > total) throw new Error("atlas_mesh_invalid_glb");
    const chunk = bytes.subarray(start, start + length);
    if (type === CHUNK_JSON && !json) json = JSON.parse(new TextDecoder().decode(chunk)) as Gltf;
    else if (type === CHUNK_BIN && !bin) bin = chunk;
    offset = start + length + ((4 - (length % 4)) % 4);
  }
  if (!json) throw new Error("atlas_mesh_invalid_glb");
  return { json, bin };
}

function finiteVec(value: unknown, length: number): number[] | null {
  if (!Array.isArray(value) || value.length < length) return null;
  const out = value.slice(0, length).map(Number);
  return out.every(Number.isFinite) ? out : null;
}

const IDENTITY: Mat4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

function multiply(a: Mat4, b: Mat4): Mat4 {
  const out = new Array<number>(16).fill(0);
  for (let col = 0; col < 4; col += 1) {
    for (let row = 0; row < 4; row += 1) {
      let sum = 0;
      for (let k = 0; k < 4; k += 1) sum += a[k * 4 + row]! * b[col * 4 + k]!;
      out[col * 4 + row] = sum;
    }
  }
  return out;
}

function localMatrix(node: GltfNode): Mat4 {
  const matrix = finiteVec(node.matrix, 16);
  if (matrix) return matrix;
  const [tx, ty, tz] = finiteVec(node.translation, 3) ?? [0, 0, 0];
  const [qx, qy, qz, qw] = finiteVec(node.rotation, 4) ?? [0, 0, 0, 1];
  const [sx, sy, sz] = finiteVec(node.scale, 3) ?? [1, 1, 1];
  const xx = qx * qx, yy = qy * qy, zz = qz * qz;
  const xy = qx * qy, xz = qx * qz, yz = qy * qz;
  const wx = qw * qx, wy = qw * qy, wz = qw * qz;
  return [
    (1 - 2 * (yy + zz)) * sx, 2 * (xy + wz) * sx, 2 * (xz - wy) * sx, 0,
    2 * (xy - wz) * sy, (1 - 2 * (xx + zz)) * sy, 2 * (yz + wx) * sy, 0,
    2 * (xz + wy) * sz, 2 * (yz - wx) * sz, (1 - 2 * (xx + yy)) * sz, 0,
    tx, ty, tz, 1,
  ];
}

const COMPONENT_BYTES: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };

function readComponent(view: DataView, offset: number, componentType: number, normalized: boolean): number {
  switch (componentType) {
    case 5126: return view.getFloat32(offset, true);
    case 5120: { const v = view.getInt8(offset); return normalized ? Math.max(v / 127, -1) : v; }
    case 5121: { const v = view.getUint8(offset); return normalized ? v / 255 : v; }
    case 5122: { const v = view.getInt16(offset, true); return normalized ? Math.max(v / 32767, -1) : v; }
    case 5123: { const v = view.getUint16(offset, true); return normalized ? v / 65535 : v; }
    case 5125: return view.getUint32(offset, true);
    default: throw new Error("atlas_mesh_unsupported_component");
  }
}

/** 读 accessor 成 Float64Array（含 KHR_mesh_quantization 反量化）。sparse 不支持（网格导出不会用）。 */
function readAccessor(json: Gltf, bin: Uint8Array, index: number, components: number): Float64Array {
  const accessor = json.accessors?.[index];
  if (!accessor) throw new Error("atlas_mesh_missing_accessor");
  if (accessor.sparse) throw new Error("atlas_mesh_sparse_unsupported");
  const componentType = Number(accessor.componentType);
  const size = COMPONENT_BYTES[componentType];
  const count = Number(accessor.count);
  if (!size || !Number.isInteger(count) || count < 0) throw new Error("atlas_mesh_invalid_accessor");
  if (!Number.isInteger(accessor.bufferView)) return new Float64Array(count * components); // 规范：无 bufferView 即全 0
  const bufferView = json.bufferViews?.[accessor.bufferView!];
  if (!bufferView || (bufferView.buffer ?? 0) !== 0) throw new Error("atlas_mesh_external_buffer_unsupported");
  const elementBytes = size * components;
  const stride = bufferView.byteStride && bufferView.byteStride > 0 ? bufferView.byteStride : elementBytes;
  const base = (bufferView.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  const viewEnd = (bufferView.byteOffset ?? 0) + (bufferView.byteLength ?? 0);
  if (count > 0 && (base + stride * (count - 1) + elementBytes > Math.min(viewEnd, bin.byteLength))) {
    throw new Error("atlas_mesh_accessor_out_of_range");
  }
  const dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  const out = new Float64Array(count * components);
  const normalized = Boolean(accessor.normalized);
  for (let i = 0; i < count; i += 1) {
    const at = base + i * stride;
    for (let c = 0; c < components; c += 1) out[i * components + c] = readComponent(dv, at + c * size, componentType, normalized);
  }
  return out;
}

type Geometry = { positions: Float64Array; vertexCount: number; triangles: Uint32Array; triangleCount: number };

function collectGeometry(json: Gltf, bin: Uint8Array | null): Geometry {
  const required = json.extensionsRequired ?? [];
  const blocked = required.find(name => UNSUPPORTED_EXTENSIONS.includes(name));
  if (blocked) throw new Error(`atlas_mesh_compressed_unsupported:${blocked}`);
  if (!bin) throw new Error("atlas_mesh_missing_bin");
  const nodes = json.nodes ?? [];
  const sceneIndex = Number.isInteger(json.scene) ? json.scene! : 0;
  const roots = json.scenes?.[sceneIndex]?.nodes ?? nodes.map((_, index) => index);
  const positionChunks: Float64Array[] = [];
  const triangleChunks: Uint32Array[] = [];
  let vertexCount = 0;
  let triangleCount = 0;
  const visiting = new Set<number>();
  const visit = (index: number, parent: Mat4) => {
    const node = nodes[index];
    if (!node || visiting.has(index) || visiting.size > 10_000) return;
    visiting.add(index);
    const world = multiply(parent, localMatrix(node));
    const mesh = Number.isInteger(node.mesh) ? json.meshes?.[node.mesh!] : undefined;
    for (const primitive of mesh?.primitives ?? []) {
      const positionIndex = primitive.attributes?.POSITION;
      if (!Number.isInteger(positionIndex)) continue;
      const local = readAccessor(json, bin, positionIndex!, 3);
      const n = local.length / 3;
      if (vertexCount + n > ATLAS_WORLD_SCALE_LIMITS.maxVertices) throw new Error("atlas_mesh_too_many_vertices");
      const transformed = new Float64Array(local.length);
      for (let i = 0; i < n; i += 1) {
        const x = local[i * 3]!, y = local[i * 3 + 1]!, z = local[i * 3 + 2]!;
        transformed[i * 3] = world[0]! * x + world[4]! * y + world[8]! * z + world[12]!;
        transformed[i * 3 + 1] = world[1]! * x + world[5]! * y + world[9]! * z + world[13]!;
        transformed[i * 3 + 2] = world[2]! * x + world[6]! * y + world[10]! * z + world[14]!;
      }
      const mode = primitive.mode ?? 4;
      let idx: ArrayLike<number>;
      if (Number.isInteger(primitive.indices)) idx = readAccessor(json, bin, primitive.indices!, 1);
      else idx = Uint32Array.from({ length: n }, (_, i) => i);
      const tris: number[] = [];
      const push = (a: number, b: number, c: number) => {
        if (a < n && b < n && c < n && a !== b && b !== c && a !== c) tris.push(a + vertexCount, b + vertexCount, c + vertexCount);
      };
      if (mode === 4) for (let i = 0; i + 2 < idx.length; i += 3) push(idx[i]!, idx[i + 1]!, idx[i + 2]!);
      else if (mode === 5) for (let i = 0; i + 2 < idx.length; i += 1) i % 2 ? push(idx[i + 1]!, idx[i]!, idx[i + 2]!) : push(idx[i]!, idx[i + 1]!, idx[i + 2]!);
      else if (mode === 6) for (let i = 1; i + 1 < idx.length; i += 1) push(idx[0]!, idx[i]!, idx[i + 1]!);
      // 点、线：只计入顶点（地面走百分位退路）
      if (triangleCount + tris.length / 3 > ATLAS_WORLD_SCALE_LIMITS.maxTriangles) throw new Error("atlas_mesh_too_many_triangles");
      positionChunks.push(transformed);
      triangleChunks.push(Uint32Array.from(tris));
      vertexCount += n;
      triangleCount += tris.length / 3;
    }
    for (const child of node.children ?? []) visit(child, world);
    visiting.delete(index);
  };
  for (const root of roots) visit(root, IDENTITY);
  const positions = new Float64Array(vertexCount * 3);
  let at = 0;
  for (const chunk of positionChunks) { positions.set(chunk, at); at += chunk.length; }
  const triangles = new Uint32Array(triangleCount * 3);
  at = 0;
  for (const chunk of triangleChunks) { triangles.set(chunk, at); at += chunk.length; }
  for (let i = 0; i < positions.length; i += 1) if (!Number.isFinite(positions[i]!)) throw new Error("atlas_mesh_non_finite_vertex");
  return { positions, vertexCount, triangles, triangleCount };
}

/** 加权分位数（values 与 weights 等长；weights 为 null 时等权） */
function weightedQuantile(values: Float64Array, weights: Float64Array | null, q: number): number {
  const order = Array.from({ length: values.length }, (_, i) => i).sort((a, b) => values[a]! - values[b]! || a - b);
  let total = 0;
  for (const i of order) total += weights ? weights[i]! : 1;
  if (!(total > 0)) return values[order[Math.floor(q * (order.length - 1))]!]!;
  const target = q * total;
  let acc = 0;
  for (const i of order) {
    acc += weights ? weights[i]! : 1;
    if (acc >= target) return values[i]!;
  }
  return values[order[order.length - 1]!]!;
}

function axisValues(positions: Float64Array, axis: number): Float64Array {
  const out = new Float64Array(positions.length / 3);
  for (let i = 0; i < out.length; i += 1) out[i] = positions[i * 3 + axis]!;
  return out;
}

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}

function round(value: number, digits = 6): number {
  const f = 10 ** digits;
  const r = Math.round(value * f) / f;
  return Object.is(r, -0) ? 0 : r;
}

/** 每个顶点分到所在三角形面积的 1/3；没有三角形（点云）时返回 null = 等权 */
function vertexAreaWeights(geometry: Geometry): Float64Array | null {
  const { positions, triangles, triangleCount } = geometry;
  if (triangleCount === 0) return null;
  const weights = new Float64Array(geometry.vertexCount);
  let total = 0;
  for (let t = 0; t < triangleCount; t += 1) {
    const a = triangles[t * 3]!, b = triangles[t * 3 + 1]!, c = triangles[t * 3 + 2]!;
    const ux = positions[b * 3]! - positions[a * 3]!, uy = positions[b * 3 + 1]! - positions[a * 3 + 1]!, uz = positions[b * 3 + 2]! - positions[a * 3 + 2]!;
    const vx = positions[c * 3]! - positions[a * 3]!, vy = positions[c * 3 + 1]! - positions[a * 3 + 1]!, vz = positions[c * 3 + 2]! - positions[a * 3 + 2]!;
    const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 6;
    weights[a] += area; weights[b] += area; weights[c] += area; total += 3 * area;
  }
  return total > 0 ? weights : null;
}

function estimateGround(geometry: Geometry, yLo: number, yHi: number): { groundY: number; method: AtlasWorldScaleAnalysis["groundMethod"] } {
  const { positions, triangles, triangleCount } = geometry;
  const L = ATLAS_WORLD_SCALE_LIMITS;
  const range = Math.max(yHi - yLo, 1e-6);
  const binSize = range / 200;
  const bins = new Float64Array(201);
  const horizY: number[] = [];
  const horizA: number[] = [];
  let totalArea = 0;
  let horizontalArea = 0;
  for (let t = 0; t < triangleCount; t += 1) {
    const a = triangles[t * 3]! * 3, b = triangles[t * 3 + 1]! * 3, c = triangles[t * 3 + 2]! * 3;
    const ux = positions[b]! - positions[a]!, uy = positions[b + 1]! - positions[a + 1]!, uz = positions[b + 2]! - positions[a + 2]!;
    const vx = positions[c]! - positions[a]!, vy = positions[c + 1]! - positions[a + 1]!, vz = positions[c + 2]! - positions[a + 2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (!(len > 0)) continue;
    const area = len / 2;
    totalArea += area;
    if (Math.abs(ny) / len < L.horizontalCos) continue;
    const cy = (positions[a + 1]! + positions[b + 1]! + positions[c + 1]!) / 3;
    if (cy < yLo || cy > yHi) continue; // 分位范围外的飞点不参与
    horizontalArea += area;
    bins[clamp(Math.floor((cy - yLo) / binSize), 0, 200)] += area;
    horizY.push(cy);
    horizA.push(area);
  }
  if (totalArea > 0 && horizontalArea / totalArea >= L.minHorizontalAreaRatio) {
    const smooth = new Float64Array(bins.length);
    for (let i = 0; i < bins.length; i += 1) smooth[i] = (bins[i - 1] ?? 0) + bins[i]! + (bins[i + 1] ?? 0);
    let best = -1;
    for (let i = 0; i <= 100; i += 1) if (best < 0 || smooth[i]! > smooth[best]!) best = i; // 下半段，平手取较低
    if (best >= 0 && smooth[best]! > 0) {
      const center = yLo + (best + 0.5) * binSize;
      let sum = 0, weight = 0;
      for (let i = 0; i < horizY.length; i += 1) {
        if (Math.abs(horizY[i]! - center) <= 1.5 * binSize) { sum += horizY[i]! * horizA[i]!; weight += horizA[i]!; }
      }
      if (weight > 0) return { groundY: sum / weight, method: "horizontal_histogram" };
    }
  }
  // 退路：面积加权（无三角形时等权）的第 2 百分位顶点高度
  const ys = axisValues(positions, 1);
  const weights = vertexAreaWeights(geometry);
  return { groundY: weightedQuantile(ys, weights, 0.02), method: "vertex_percentile" };
}

/** 从 GLB 字节推算（纯函数，单元测试与调用方共用） */
export function analyzeWorldScaleFromGlb(bytes: Uint8Array): AtlasWorldScaleAnalysis {
  const L = ATLAS_WORLD_SCALE_LIMITS;
  if (bytes.byteLength > L.maxGlbBytes) throw new Error("atlas_mesh_too_large");
  const { json, bin } = parseGlb(bytes);
  const geometry = collectGeometry(json, bin);
  if (geometry.vertexCount < 3) throw new Error("atlas_mesh_empty");
  const weights = vertexAreaWeights(geometry);
  const lo = [0, 1, 2].map(axis => weightedQuantile(axisValues(geometry.positions, axis), weights, 0.005));
  const hi = [0, 1, 2].map(axis => weightedQuantile(axisValues(geometry.positions, axis), weights, 0.995));
  const { groundY, method: groundMethod } = estimateGround(geometry, lo[1]!, hi[1]!);

  // 首帧相机在原点（images2PosedRGBD canonicalizeToFirstFrame）；原点要在场景水平范围内才拿来量机位高度
  const originAbove = lo[0]! <= 0 && hi[0]! >= 0 && lo[2]! <= 0 && hi[2]! >= 0;
  const cameraHeightWorld = originAbove && -groundY > 0 ? -groundY : null;
  let scale = 1;
  let scaleMethod: AtlasWorldScaleAnalysis["scaleMethod"] = "unit";
  if (cameraHeightWorld !== null) {
    if (cameraHeightWorld < L.cameraHeightRange[0] || cameraHeightWorld > L.cameraHeightRange[1]) {
      scale = L.typicalCameraHeightM / cameraHeightWorld;
      scaleMethod = "camera_height";
    }
  } else {
    const diagonal = Math.hypot(hi[0]! - lo[0]!, hi[1]! - lo[1]!, hi[2]! - lo[2]!);
    if (diagonal > 0 && (diagonal < L.extentRange[0] || diagonal > L.extentRange[1])) {
      scale = L.fallbackExtentM / diagonal;
      scaleMethod = "extent";
    }
  }
  scale = round(clamp(scale, L.minScale, L.maxScale), 6);
  const groundOffsetM = round(clamp(-scale * groundY, -L.maxGroundOffsetM, L.maxGroundOffsetM), 6);
  if (!Number.isFinite(scale) || !(scale > 0) || !Number.isFinite(groundOffsetM)) throw new Error("atlas_mesh_scale_invalid");
  return {
    scale,
    groundOffsetM,
    boundsM: {
      x: round(scale * (hi[0]! - lo[0]!), 4),
      y: round(scale * (hi[1]! - lo[1]!), 4),
      z: round(scale * (hi[2]! - lo[2]!), 4),
    },
    groundYWorld: round(groundY, 6),
    groundMethod,
    scaleMethod,
    cameraHeightWorld: cameraHeightWorld === null ? null : round(cameraHeightWorld, 6),
    vertexCount: geometry.vertexCount,
    triangleCount: geometry.triangleCount,
  };
}

/**
 * Atlas splats2Mesh 网格 → 与 Marble 同口径的比例与地面偏移：
 *   scale → 写入 metricScaleFactor；groundOffsetM → 写入 groundPlaneOffset（OpenCV Y 向下、已乘 scale）。
 * 网格读不出来时抛错（atlas_mesh_*），调用方不得拿默认值冒充。
 */
export async function inferWorldScaleFromMesh(
  meshGlbPath: string
): Promise<{ scale: number; groundOffsetM: number; boundsM: { x: number; y: number; z: number } }> {
  const info = await stat(meshGlbPath);
  if (info.size > ATLAS_WORLD_SCALE_LIMITS.maxGlbBytes) throw new Error("atlas_mesh_too_large");
  const { scale, groundOffsetM, boundsM } = analyzeWorldScaleFromGlb(new Uint8Array(await readFile(meshGlbPath)));
  return { scale, groundOffsetM, boundsM };
}
