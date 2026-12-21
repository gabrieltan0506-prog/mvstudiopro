/**
 * 2026-12-21：从 GLB 的 JSON 块量出场景包围盒（不读二进制顶点，不需要 Blender）。
 *
 * 依据：glTF 2.0 规范要求 POSITION accessor 必须带 min/max；把每个 mesh primitive 的局部 AABB 的 8 个角
 * 乘上节点世界矩阵（TRS 或 matrix，沿场景树累乘）后取并集，得到场景的保守 AABB。
 * glTF 约定 Y 轴向上、单位米，所以高度 = max.y − min.y。
 *
 * 注意：只有上游按真实尺寸输出（H3.5 auto_size）时这个高度才是“米”；旧模型是归一化单位，量出来的数不能当身高用。
 */

const GLB_JSON_CHUNK_TYPE = 0x4e4f534a;

type Vec3 = [number, number, number];
type Mat4 = number[]; // 列主序，与 glTF 一致

export type GlbBounds = { min: Vec3; max: Vec3; heightM: number };

type GltfJson = {
  scene?: number;
  scenes?: Array<{ nodes?: number[] }>;
  nodes?: Array<{
    mesh?: number;
    children?: number[];
    matrix?: number[];
    translation?: number[];
    rotation?: number[];
    scale?: number[];
  }>;
  meshes?: Array<{ primitives?: Array<{ attributes?: Record<string, number> }> }>;
  accessors?: Array<{ min?: number[]; max?: number[]; componentType?: number; normalized?: boolean }>;
};

/**
 * KHR_mesh_quantization（H3.5 每个 GLB 都声明，2026-12-21 探针）：POSITION 可为 BYTE/SHORT（可 normalized）。
 * glTF 规范：accessor.min/max 恒为缓冲区里的原始存储值，normalized 不作用于它们——所以要按类型手动反量化；
 * 量化偏移/缩放由节点 TRS 承担，下面沿场景树乘世界矩阵后取并集，得到的就是世界空间（米）包围盒。
 */
function dequantize(value: number, componentType: number | undefined, normalized: boolean | undefined): number {
  if (!normalized) return value;
  switch (componentType) {
    case 5120: return Math.max(value / 127, -1); // BYTE
    case 5121: return value / 255; // UNSIGNED_BYTE
    case 5122: return Math.max(value / 32767, -1); // SHORT
    case 5123: return value / 65535; // UNSIGNED_SHORT
    default: return value;
  }
}

const IDENTITY: Mat4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

function finiteVec(value: unknown, length: number): number[] | null {
  if (!Array.isArray(value) || value.length < length) return null;
  const out = value.slice(0, length).map(Number);
  return out.every(Number.isFinite) ? out : null;
}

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

function localMatrix(node: NonNullable<GltfJson["nodes"]>[number]): Mat4 {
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

function transformPoint(m: Mat4, p: Vec3): Vec3 {
  return [
    m[0]! * p[0] + m[4]! * p[1] + m[8]! * p[2] + m[12]!,
    m[1]! * p[0] + m[5]! * p[1] + m[9]! * p[2] + m[13]!,
    m[2]! * p[0] + m[6]! * p[1] + m[10]! * p[2] + m[14]!,
  ];
}

/** 读 GLB 的 JSON 块（只看头 + 第一块，不解析二进制） */
export function readGlbJson(buffer: Uint8Array): GltfJson {
  if (buffer.byteLength < 20) throw new Error("invalid_glb_header");
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  if (view.getUint32(0, true) !== 0x46546c67 || view.getUint32(4, true) !== 2) throw new Error("invalid_glb_magic");
  const chunkLength = view.getUint32(12, true);
  if (view.getUint32(16, true) !== GLB_JSON_CHUNK_TYPE || 20 + chunkLength > buffer.byteLength) {
    throw new Error("invalid_glb_json");
  }
  const text = new TextDecoder().decode(buffer.subarray(20, 20 + chunkLength));
  return JSON.parse(text) as GltfJson;
}

/** 场景包围盒；没有任何带 min/max 的 POSITION 时返回 null（量不出来就不量，不猜） */
export function measureGltfBounds(json: GltfJson): GlbBounds | null {
  const nodes = json.nodes ?? [];
  const sceneIndex = Number.isInteger(json.scene) ? json.scene! : 0;
  const roots = json.scenes?.[sceneIndex]?.nodes ?? nodes.map((_, index) => index);
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  let found = false;
  const visiting = new Set<number>();
  const visit = (index: number, parent: Mat4) => {
    const node = nodes[index];
    if (!node || visiting.has(index) || visiting.size > 10_000) return; // 防环、防病态深度
    visiting.add(index);
    const world = multiply(parent, localMatrix(node));
    const mesh = Number.isInteger(node.mesh) ? json.meshes?.[node.mesh!] : undefined;
    for (const primitive of mesh?.primitives ?? []) {
      const accessor = json.accessors?.[primitive.attributes?.POSITION ?? -1];
      const loRaw = finiteVec(accessor?.min, 3);
      const hiRaw = finiteVec(accessor?.max, 3);
      if (!loRaw || !hiRaw) continue;
      const lo = loRaw.map(v => dequantize(v, accessor?.componentType, accessor?.normalized));
      const hi = hiRaw.map(v => dequantize(v, accessor?.componentType, accessor?.normalized));
      for (let corner = 0; corner < 8; corner += 1) {
        const p = transformPoint(world, [
          corner & 1 ? hi[0]! : lo[0]!,
          corner & 2 ? hi[1]! : lo[1]!,
          corner & 4 ? hi[2]! : lo[2]!,
        ]);
        for (let axis = 0; axis < 3; axis += 1) {
          min[axis] = Math.min(min[axis]!, p[axis]!);
          max[axis] = Math.max(max[axis]!, p[axis]!);
        }
        found = true;
      }
    }
    for (const child of node.children ?? []) visit(child, world);
    visiting.delete(index);
  };
  for (const root of roots) visit(root, IDENTITY);
  if (!found) return null;
  const heightM = max[1] - min[1];
  if (!Number.isFinite(heightM) || heightM <= 0) return null;
  return { min, max, heightM };
}

export function measureGlbBounds(buffer: Uint8Array): GlbBounds | null {
  return measureGltfBounds(readGlbJson(buffer));
}
