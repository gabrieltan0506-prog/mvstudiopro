/**
 * 世界高斯（SPZ）的原始坐标系 → 舞台（2026-12-21）。
 *
 * - 旧世界（Marble）SPZ 是 OpenCV 坐标（x 右、y 下、z 前），舞台变换沿用 shared/manhuaWorldStage.marbleToStageTransform。
 * - 新世界服务输出的 SPZ 是 rub 坐标（x 右、y 上、z 后）。载入时先翻成 OpenCV（Y、Z 取反，= 绕 X 轴转 180°），
 *   再套 marbleToStageTransform；否则舞台会上下颠倒。
 *   组合：Rx(-90°) · Rx(180°) = Rx(+90°)；缩放与平移不变。
 *
 * 判定顺序：显式传入 > 资产上的 splatCoordinateSystem 字段（服务端若写入）> 模型 id 以 atlas- 开头 > 默认 OpenCV。
 */
import { marbleToStageTransform } from "@shared/manhuaWorldStage";

export type SplatCoordinateSystem = "opencv" | "rub";

type Vec3 = readonly [number, number, number];

export function resolveSplatCoordinateSystem(input: {
  explicit?: SplatCoordinateSystem;
  assets?: unknown;
  model?: string | null;
}): SplatCoordinateSystem {
  if (input.explicit === "rub" || input.explicit === "opencv") return input.explicit;
  const field = input.assets && typeof input.assets === "object"
    ? String((input.assets as { splatCoordinateSystem?: unknown }).splatCoordinateSystem ?? "").toLowerCase()
    : "";
  if (field === "rub" || field === "opencv") return field;
  return /^atlas-/i.test(String(input.model ?? "")) ? "rub" : "opencv";
}

/** rub → OpenCV：Y、Z 取反。 */
export function rubToOpenCv(p: Vec3): [number, number, number] {
  return [p[0], -p[1], -p[2]];
}

export type SplatStageTransform = {
  scale: number;
  quaternionXYZW: [number, number, number, number];
  translationStage: [number, number, number];
  /** 原始 SPZ 坐标（按 coordinateSystem）→ 舞台 */
  toStage: (p: Vec3) => [number, number, number];
  coordinateSystem: SplatCoordinateSystem;
};

export function splatToStageTransform(
  world: { metricScaleFactor?: number; groundPlaneOffset?: number },
  coordinateSystem: SplatCoordinateSystem
): SplatStageTransform {
  const base = marbleToStageTransform({ metricScaleFactor: world.metricScaleFactor, groundPlaneOffset: world.groundPlaneOffset });
  const translationStage = [...base.translationStage] as [number, number, number];
  if (coordinateSystem !== "rub") {
    return {
      scale: base.scale,
      quaternionXYZW: [...base.quaternionXYZW] as [number, number, number, number],
      translationStage,
      toStage: (p) => base.toStage(p),
      coordinateSystem,
    };
  }
  const half = (90 / 2) * (Math.PI / 180); // Rx(+90°)
  return {
    scale: base.scale,
    quaternionXYZW: [Math.sin(half), 0, 0, Math.cos(half)],
    translationStage,
    toStage: (p) => base.toStage(rubToOpenCv(p)),
    coordinateSystem,
  };
}
