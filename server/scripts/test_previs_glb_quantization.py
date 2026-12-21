"""KHR_mesh_quantization 门禁（2026-12-21 H3.5 探针）：纯 Python 合成 GLB，不需要 Blender。
跑法：python3 -m pytest server/scripts/test_previs_glb_quantization.py  或  python3 server/scripts/test_previs_glb_quantization.py
"""
import importlib.util
import json
from pathlib import Path
import struct
import tempfile

loader = importlib.util.spec_from_file_location("quantization_previs", Path(__file__).with_name("previs_rigged_model.py"))
module = importlib.util.module_from_spec(loader)
loader.loader.exec_module(module)

# 单位立方体 8 角，SHORT normalized：±32767 → ±1.0
CORNERS = [(x, y, z) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
TRIANGLES = [0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3]


def add_view(doc, binary, data):
    binary.extend(b"\0" * (-len(binary) % 4))
    index = len(doc["bufferViews"])
    doc["bufferViews"].append({"buffer": 0, "byteOffset": len(binary), "byteLength": len(data)})
    binary.extend(data)
    doc["buffers"][0]["byteLength"] = len(binary)
    return index


def quantized_cube(scale=(0.3, 0.85, 0.2), translation=(0, 0.85, 0)):
    """H3.5 同构：顶层声明量化扩展、POSITION 为 SHORT normalized（每顶点补 2 字节对齐到 8 字节步长）、
    NORMAL 为 BYTE normalized、TEXCOORD 为 USHORT 非归一化，网格节点挂在带 scale 的父节点下。"""
    doc = {"asset": {"version": "2.0"}, "extensionsUsed": ["KHR_mesh_quantization"],
           "extensionsRequired": ["KHR_mesh_quantization"], "buffers": [{"byteLength": 0}],
           "bufferViews": [], "accessors": [], "scenes": [{"nodes": [0]}], "scene": 0,
           "nodes": [{"name": "root", "scale": list(scale), "translation": list(translation), "children": [1]},
                     {"name": "body", "mesh": 0}],
           "meshes": [{"primitives": [{"attributes": {"POSITION": 0, "NORMAL": 1, "TEXCOORD_0": 2}, "indices": 3}]}]}
    binary = bytearray()
    position = b"".join(struct.pack("<4h", 32767 * x, 32767 * y, 32767 * z, 0) for x, y, z in CORNERS)
    view = add_view(doc, binary, position)
    doc["bufferViews"][view]["byteStride"] = 8
    doc["accessors"].append({"bufferView": view, "componentType": 5122, "normalized": True, "count": 8, "type": "VEC3",
                             "min": [-32767] * 3, "max": [32767] * 3})
    normals = b"".join(struct.pack("<4b", 127 * x, 0, 0, 0) for x, _, _ in CORNERS)
    view = add_view(doc, binary, normals)
    doc["bufferViews"][view]["byteStride"] = 4
    doc["accessors"].append({"bufferView": view, "componentType": 5120, "normalized": True, "count": 8, "type": "VEC3"})
    view = add_view(doc, binary, b"".join(struct.pack("<2H", 1000 * i, 2000) for i in range(8)))
    doc["accessors"].append({"bufferView": view, "componentType": 5123, "count": 8, "type": "VEC2"})
    view = add_view(doc, binary, struct.pack("<%dH" % len(TRIANGLES), *TRIANGLES))
    doc["accessors"].append({"bufferView": view, "componentType": 5123, "count": len(TRIANGLES), "type": "SCALAR"})
    return doc, binary


def encode(doc, binary):
    text = json.dumps(doc, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    binary = bytes(binary) + b"\0" * (-len(binary) % 4)
    body = struct.pack("<II", len(text), 0x4E4F534A) + text + struct.pack("<II", len(binary), 0x004E4942) + binary
    return struct.pack("<4sII", b"glTF", 2, len(body) + 12) + body


def inspect(doc, binary, **kwargs):
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "TEST_ONLY-quantized.glb"
        path.write_bytes(encode(doc, binary))
        return module.inspect_glb(path, **kwargs)


def rejects(doc, binary, expected, **kwargs):
    try:
        inspect(doc, binary, **kwargs)
    except ValueError as error:
        assert expected in str(error), (expected, str(error))
        return
    raise AssertionError("应被门禁拒绝：" + expected)


def close(a, b, eps=1e-6):
    return all(abs(x - y) <= eps for x, y in zip(a, b))


def test_quantized_unrigged_source_passes_with_world_dimensions():
    doc, binary = quantized_cube()
    report = inspect(doc, binary, unrigged=True, max_vertices=module.SOURCE_MAX_VERTICES)
    assert report["vertices"] == 8 and report["meshQuantized"] is True
    bounds = report["worldBounds"]
    # 局部 ±1 × scale(0.3, 0.85, 0.2) + translation(0, 0.85, 0) → 0.6 × 1.7 × 0.4 米，脚底在 y=0
    assert close(bounds["size"], [0.6, 1.7, 0.4]), bounds
    assert close(bounds["min"], [-0.3, 0.0, -0.2]) and close(bounds["max"], [0.3, 1.7, 0.2]), bounds


def test_unnormalized_quantized_position_relies_on_node_scale():
    doc, binary = quantized_cube(scale=(0.3 / 32767, 0.85 / 32767, 0.2 / 32767))
    doc["accessors"][0].pop("normalized")
    report = inspect(doc, binary, unrigged=True)
    assert close(report["worldBounds"]["size"], [0.6, 1.7, 0.4]), report["worldBounds"]


def test_signed_normalized_clamps_to_minus_one():
    assert module._dequantize(-128, 5120, True) == -1.0 and module._dequantize(-32768, 5122, True) == -1.0
    assert module._dequantize(255, 5121, True) == 1.0 and module._dequantize(65535, 5123, True) == 1.0
    assert module._dequantize(127, 5120, True) == 1.0 and module._dequantize(1234, 5122, False) == 1234.0


def test_float_glb_without_extension_still_passes():
    doc, binary = quantized_cube(scale=(1, 1, 1), translation=(0, 0, 0))
    for key in ("extensionsUsed", "extensionsRequired"):
        doc.pop(key)
    data = struct.pack("<24f", *[c * 0.5 for corner in CORNERS for c in corner])
    doc["accessors"][0] = {"bufferView": add_view(doc, binary, data), "componentType": 5126, "count": 8, "type": "VEC3"}
    doc["meshes"][0]["primitives"][0]["attributes"] = {"POSITION": 0}
    report = inspect(doc, binary, unrigged=True)
    assert report["meshQuantized"] is False and close(report["worldBounds"]["size"], [1, 1, 1])


def test_quantized_types_rejected_without_extension_declaration():
    doc, binary = quantized_cube()
    for key in ("extensionsUsed", "extensionsRequired"):
        doc.pop(key)
    rejects(doc, binary, "语义类型", unrigged=True)


def test_other_extensions_still_rejected():
    for name in ("KHR_draco_mesh_compression", "EXT_meshopt_compression", "TEST_unknown"):
        doc, binary = quantized_cube()
        doc["extensionsUsed"] = ["KHR_mesh_quantization", name]
        rejects(doc, binary, "扩展当前全部关闭", unrigged=True)
        doc, binary = quantized_cube()
        doc["extensionsRequired"] = [name]
        rejects(doc, binary, "扩展当前全部关闭", unrigged=True)


def test_required_must_be_declared_used():
    doc, binary = quantized_cube()
    doc.pop("extensionsUsed")
    rejects(doc, binary, "未在 extensionsUsed 声明", unrigged=True)


def test_nested_extensions_still_rejected():
    mutations = (
        lambda d: d.update(extensions={"KHR_mesh_quantization": {}}),
        lambda d: d["bufferViews"][0].update(extensions={"EXT_meshopt_compression": {}}),
        lambda d: d["meshes"][0]["primitives"][0].update(extensions={"KHR_draco_mesh_compression": {}}),
        lambda d: d["nodes"][1].update(extensions={"KHR_mesh_quantization": {}}),
        lambda d: d["meshes"][0].update(extensionsUsed=["KHR_mesh_quantization"]),
    )
    for mutate in mutations:
        doc, binary = quantized_cube()
        mutate(doc)
        rejects(doc, binary, "扩展当前全部关闭", unrigged=True)


def test_quantization_on_rigged_gate_rejected():
    doc, binary = quantized_cube()
    rejects(doc, binary, "扩展当前全部关闭")


def test_normal_must_be_normalized_and_types_follow_spec():
    doc, binary = quantized_cube()
    doc["accessors"][1].pop("normalized")
    rejects(doc, binary, "归一化契约", unrigged=True)
    doc, binary = quantized_cube()
    doc["accessors"][1].update(componentType=5121)  # NORMAL 不允许 UNSIGNED_BYTE
    rejects(doc, binary, "语义类型", unrigged=True)


def test_integer_min_max_must_fit_component_range():
    doc, binary = quantized_cube()
    doc["accessors"][0]["max"] = [40000] * 3
    rejects(doc, binary, "值域", unrigged=True)


if __name__ == "__main__":
    tests = [value for name, value in sorted(globals().items()) if name.startswith("test_")]
    for test in tests:
        test()
    print("PASS %d" % len(tests))
