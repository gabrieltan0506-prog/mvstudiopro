import { describe, expect, it } from "vitest";
import { resolveSplatCoordinateSystem, rubToOpenCv, splatToStageTransform } from "./manhuaWorldSplatFrame";
import { defaultActorStageY, worldStageTransform } from "@shared/manhuaWorldSplatFrame";
import { marbleToStageTransform } from "@shared/manhuaWorldStage";
import { buildStageSceneConfig, stageCameraRigs } from "@/components/canvas/ManhuaWorldStagePreview";

type V = [number, number, number];
/** 舞台运行时口径：stage = T + R(q)·(s·p) */
function applyQ(q: [number, number, number, number], v: V): V {
  const [x, y, z, w] = q;
  const [vx, vy, vz] = v;
  const tx = 2 * (y * vz - z * vy), ty = 2 * (z * vx - x * vz), tz = 2 * (x * vy - y * vx);
  return [vx + w * tx + (y * tz - z * ty), vy + w * ty + (z * tx - x * tz), vz + w * tz + (x * ty - y * tx)];
}
function viaQuaternion(t: ReturnType<typeof splatToStageTransform>, p: V): V {
  const r = applyQ(t.quaternionXYZW, [p[0] * t.scale, p[1] * t.scale, p[2] * t.scale]);
  return [r[0] + t.translationStage[0], r[1] + t.translationStage[1], r[2] + t.translationStage[2]];
}
const close = (a: V, b: V) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 9));

describe("manhuaWorldSplatFrame", () => {
  it("resolves coordinate system: explicit > asset field > atlas model > opencv", () => {
    expect(resolveSplatCoordinateSystem({})).toBe("opencv");
    expect(resolveSplatCoordinateSystem({ model: "marble-1.1" })).toBe("opencv");
    expect(resolveSplatCoordinateSystem({ model: "atlas-refined" })).toBe("rub");
    expect(resolveSplatCoordinateSystem({ assets: { splatCoordinateSystem: "rub" } })).toBe("rub");
    expect(resolveSplatCoordinateSystem({ explicit: "opencv", model: "atlas-draft" })).toBe("opencv");
  });

  it("rub → OpenCV negates Y and Z", () => {
    expect(rubToOpenCv([1, 2, 3])).toEqual([1, -2, -3]);
  });

  it("opencv path is unchanged (y-down maps to stage down, quaternion agrees with toStage)", () => {
    const t = splatToStageTransform({ metricScaleFactor: 2, groundPlaneOffset: 0.5 }, "opencv");
    for (const p of [[1, 2, 3], [-1, 0.5, 4], [0, -1, 0]] as V[]) close(viaQuaternion(t, p), t.toStage(p));
    // OpenCV 的 -y 是上 → 舞台 +z
    expect(t.toStage([0, -1, 0])[2]).toBeGreaterThan(t.toStage([0, 0, 0])[2]);
  });

  it("rub path: up (+y) maps to stage up (+z), forward (-z) maps to stage forward; quaternion agrees", () => {
    const t = splatToStageTransform({ metricScaleFactor: 1, groundPlaneOffset: 0 }, "rub");
    const base = splatToStageTransform({ metricScaleFactor: 1, groundPlaneOffset: 0 }, "opencv");
    for (const p of [[1, 2, 3], [-1, 0.5, 4], [0, 1, 0]] as V[]) {
      close(viaQuaternion(t, p), t.toStage(p));
      close(t.toStage(p), base.toStage(rubToOpenCv(p)));
    }
    close(t.toStage([0, 1, 0]), [0, 0, 1]); // 上仍是上，不倒置
    close(t.toStage([0, 0, -1]), base.toStage([0, 0, 1])); // rub 前方 = OpenCV 前方
  });

  it("stage scene config uses the rub transform for new-service worlds only", () => {
    const world = { spz500kUrl: "https://example.test/a.spz", metricScaleFactor: 1, groundPlaneOffset: 0 };
    const cam = { kind: "establish", position: [0, -5, 1.6], target: [0, 0, 1], lens: 28, labelZh: "x" } as never;
    const legacy = buildStageSceneConfig(world, [], cam, "r1");
    const rub = buildStageSceneConfig(world, [], cam, "r1", "rub");
    const half = Math.PI / 4;
    expect(legacy!.transform.quaternionXYZW[0]).toBeCloseTo(-Math.sin(half), 9);
    expect(rub!.transform.quaternionXYZW[0]).toBeCloseTo(Math.sin(half), 9);
    const viaField = buildStageSceneConfig({ ...world, splatCoordinateSystem: "rub" } as never, [], cam, "r1");
    expect(viaField!.transform.quaternionXYZW).toEqual(rub!.transform.quaternionXYZW);
  });

  it("旧世界的变换与 marbleToStageTransform 逐字节一致（服务端渲染改走统一入口后输出不变）", () => {
    const assets = { metricScaleFactor: 1.767553448677063, groundPlaneOffset: 1.0018951892852783 };
    const old = marbleToStageTransform(assets), now = worldStageTransform({ assets, model: "marble-1.1" });
    const pick = (t: { scale: number; quaternionXYZW: readonly number[]; translationStage: readonly number[] }) =>
      JSON.stringify([t.scale, t.quaternionXYZW, t.translationStage]);
    expect(pick(now)).toBe(pick(old));
    expect(worldStageTransform({ assets, model: "atlas-draft" }).coordinateSystem).toBe("rub");
  });

  it("rub 世界：空场景机位在人眼高度、场景内；有人物时全景收进前缘之内；旧世界机位不变", () => {
    const world = { metricScaleFactor: 1, groundPlaneOffset: -0.017442 };
    const rub = { ...world, splatCoordinateSystem: "rub" as const };
    const actor = (y: number) => [{ id: "a", labelZh: "甲", glbUrl: "", stagePoint: [0, y] as [number, number] }];
    expect(stageCameraRigs([], undefined, rub).establish).toMatchObject({ position: [0, 1.2, 1.3], target: [0, 4.2, 1.2] });
    expect(stageCameraRigs([], undefined, world, "rub").establish.position).toEqual([0, 1.2, 1.3]);
    expect(stageCameraRigs([], undefined, world).establish.position).toEqual([0, 0, -0.017442]);
    const placed = stageCameraRigs(actor(defaultActorStageY("rub")), undefined, rub).establish;
    expect(placed.position[1]).toBeGreaterThan(0);
    expect(placed.target[1]).toBeGreaterThan(placed.position[1]);
    // 场景够深：沿用原全景；贴着前缘：没有可退空间，也沿用
    expect(stageCameraRigs(actor(9), undefined, rub)).toEqual(stageCameraRigs(actor(9), undefined, world));
    expect(stageCameraRigs(actor(0), undefined, rub)).toEqual(stageCameraRigs(actor(0), undefined, world));
    expect(defaultActorStageY(undefined)).toBe(0);
  });
});
