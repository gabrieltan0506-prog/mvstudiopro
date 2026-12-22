/**
 * 世界高斯（SPZ）的原始坐标系 → 舞台（2026-12-21）。
 *
 * - 旧世界（Marble）SPZ 是 OpenCV 坐标（x 右、y 下、z 前），舞台变换沿用 shared/manhuaWorldStage.marbleToStageTransform。
 * - 新世界服务输出的 SPZ 是 rub 坐标（x 右、y 上、z 后）。载入时先翻成 OpenCV（Y、Z 取反，= 绕 X 轴转 180°），
 *   再套 marbleToStageTransform；否则舞台会上下颠倒。
 *   组合：Rx(-90°) · Rx(180°) = Rx(+90°)；缩放与平移不变。
 *
 * 碰撞网格（collider.glb）与同一世界的 SPZ 同坐标系：旧世界两者都是 OpenCV；新世界网格是 glTF（y 上、z 后）= rub。
 *   所以网格套同一个变换即可，不要另算。
 * 所有载入 SPZ 的路径（浏览器预览、服务端舞台动画、特效舞台、公开内嵌页）统一走本文件，不要直接用 marbleToStageTransform。
 *
 * 判定顺序：显式传入 > 资产上的 splatCoordinateSystem 字段（服务端若写入）> 模型 id 以 atlas- 开头 > 默认 OpenCV。
 */
import { marbleToStageTransform, type StageCameraRig } from "./manhuaWorldStage";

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

/** 世界任务 / 资产 → 舞台变换：坐标系按资产字段与档位名判定 */
export function worldStageTransform(world: {
  assets: { metricScaleFactor?: number; groundPlaneOffset?: number; splatCoordinateSystem?: string };
  model?: string | null;
}): SplatStageTransform {
  return splatToStageTransform(world.assets, resolveSplatCoordinateSystem({ assets: world.assets, model: world.model }));
}

/**
 * rub 世界的原点在「地板高度、场景最前缘」（2026-12-22 真档实测），场景整体在舞台 +Y 侧；
 * 旧世界原点是采集机位，四周都有内容。所以默认落点与机位要往场景里推，不能放 (0,0)。
 */
export const RUB_STAGE_DEFAULTS = {
  /** 默认人物落点离前缘（米） */
  actorY: 3.5,
  /** 机位离前缘至少这么远（米），避免贴着或穿到背墙外 */
  cameraMinY: 0.6,
  /** 推进后机位与主体至少留这么远才采用（米） */
  minSubjectDistance: 1.5,
} as const;

/** 新摆人物的默认前后位置（舞台 Y，米）：旧世界维持 0 */
export function defaultActorStageY(coordinateSystem: SplatCoordinateSystem | undefined): number {
  return coordinateSystem === "rub" ? RUB_STAGE_DEFAULTS.actorY : 0;
}

/** 无人物时的建立机位：rub 世界用人眼高度、从前缘往里站（舞台米制，地面 = 0，不随 scale 变） */
export function rubEmptySceneCamera(): StageCameraRig {
  return { kind: "establish", position: [0, 1.2, 1.3], target: [0, 4.2, 1.2], lens: 28, labelZh: "建立·场景内" };
}

/** 有人物时：默认全景会退到主体后方 7 米、落在 rub 世界的背墙外，改收进场景内。人物本来就贴着前缘时没有可退空间，沿用原机位。 */
export function keepRubEstablishInside(rig: StageCameraRig, subjectY: number): StageCameraRig {
  const { cameraMinY, minSubjectDistance } = RUB_STAGE_DEFAULTS;
  if (rig.position[1] >= cameraMinY || subjectY - cameraMinY < minSubjectDistance) return rig;
  return { ...rig, position: [rig.position[0], cameraMinY, 1.6], target: [rig.target[0], rig.target[1], 1.1], lens: 24, labelZh: "建立·场景内" };
}
