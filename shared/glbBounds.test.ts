import { describe, expect, it } from "vitest";
import { measureGlbBounds, measureGltfBounds } from "./glbBounds";

function glbFromJson(json: unknown): Uint8Array {
  const text = Buffer.from(JSON.stringify(json));
  const padded = Math.ceil(text.byteLength / 4) * 4;
  const chunkHeader = Buffer.alloc(8);
  chunkHeader.writeUInt32LE(padded, 0);
  chunkHeader.writeUInt32LE(0x4e4f534a, 4);
  const header = Buffer.alloc(12);
  header.write("glTF", 0, "ascii");
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + padded, 8);
  return Buffer.concat([header, chunkHeader, text, Buffer.alloc(padded - text.byteLength, 0x20)]);
}

describe("glbBounds", () => {
  it("float POSITION + 节点平移/缩放：按世界空间量高度（米）", () => {
    const b = measureGlbBounds(glbFromJson({
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ children: [1], scale: [2, 2, 2] }, { mesh: 0, translation: [0, 0.1, 0] }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
      accessors: [{ componentType: 5126, min: [-0.2, 0, -0.1], max: [0.2, 0.9, 0.1] }],
    }));
    expect(b?.heightM).toBeCloseTo(1.8, 6);
    expect(b?.min[1]).toBeCloseTo(0.2, 6);
  });

  it("KHR_mesh_quantization：SHORT normalized 的 min/max 先反量化，再乘节点 TRS（H3.5 实际形态）", () => {
    const b = measureGlbBounds(glbFromJson({
      extensionsUsed: ["KHR_mesh_quantization"],
      extensionsRequired: ["KHR_mesh_quantization"],
      scenes: [{ nodes: [0] }],
      nodes: [{ mesh: 0, scale: [0.9, 0.9, 0.9], translation: [0, 0.9, 0] }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
      accessors: [{ componentType: 5122, normalized: true, min: [-32767, -32767, -16000], max: [32767, 32767, 16000] }],
    }));
    expect(b?.heightM).toBeCloseTo(1.8, 4);
    expect(b?.min[1]).toBeCloseTo(0, 4);
  });

  it("非 normalized 的整型 POSITION 原值即坐标；旋转 90° 后高度取自原 Z 轴", () => {
    const s = Math.SQRT1_2;
    const b = measureGltfBounds({
      scenes: [{ nodes: [0] }],
      nodes: [{ mesh: 0, rotation: [s, 0, 0, s] }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
      accessors: [{ componentType: 5122, min: [0, 0, 0], max: [1, 1, 3] }],
    });
    expect(b?.heightM).toBeCloseTo(3, 6);
  });

  it("量不出来（无 min/max、无网格）返回 null，不猜", () => {
    expect(measureGltfBounds({ nodes: [{}], scenes: [{ nodes: [0] }] })).toBeNull();
    expect(measureGltfBounds({
      scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }], accessors: [{}],
    })).toBeNull();
    expect(() => measureGlbBounds(new Uint8Array(4))).toThrow();
  });
});
