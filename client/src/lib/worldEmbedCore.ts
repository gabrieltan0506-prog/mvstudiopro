/**
 * Blog 内嵌 3D 世界页的纯逻辑（可测）：网址 → 白名单世界、初始机位、带进度整档读取。
 * 舞台坐标为 Z 轴朝上（与漫剧舞台一致）；Marble=OpenCV、Atlas=rub，经 splatToStageTransform 统一到舞台。
 */
import {
  STATIC_WORLD_SLUG_RE, findStaticWorldBySlug, staticWorldReceipt, type StaticSiteWorld,
} from "@shared/staticSiteWorlds";
import { splatToStageTransform, type SplatStageTransform } from "@/lib/manhuaWorldSplatFrame";

export function slugFromEmbedPath(pathname: string): string | null {
  const m = /^\/embed\/world\/([^/?#]+)\/?$/.exec(pathname);
  if (!m) return null;
  let slug: string;
  try { slug = decodeURIComponent(m[1]); } catch { return null; }
  return STATIC_WORLD_SLUG_RE.test(slug) ? slug : null;
}

export function resolveEmbedWorld(pathname: string, worlds: readonly StaticSiteWorld[] = staticWorldReceipt.worlds) {
  const slug = slugFromEmbedPath(pathname);
  return slug ? findStaticWorldBySlug(slug, worlds) ?? null : null;
}

type Vec3 = [number, number, number];
export type EmbedView = {
  transform: SplatStageTransform;
  camera: Vec3;
  target: Vec3;
};

/**
 * 开场机位（米，舞台坐标 Z 朝上、+Y 朝场景内）：站在场景里、人眼高度，原地环顾。
 * - 不用「拍摄原点高度」：Atlas 的原点落在地板、贴着场景最前缘，照原点摆会贴地并撞进背面残影。
 * - 不绕远处的点公转：室内场景一转就会穿进墙里。目标点放在眼前几厘米，等于原地转头；走动另由 walkStep 处理。
 */
export function embedViewFor(world: Pick<StaticSiteWorld, "metricScaleFactor" | "groundPlaneOffset" | "splatCoordinateSystem">): EmbedView {
  const camera: Vec3 = [0, 1.8, 1.35];
  return { transform: splatToStageTransform(world, world.splatCoordinateSystem), camera, target: [0, 1.8 + LOOK_RADIUS_M, 1.345] };
}

export const LOOK_RADIUS_M = 0.05;
/** 走动范围（米）：限制在房间中段，避免走进墙或模型没补出来的地方 */
export const WALK_BOUNDS = { x: [-2, 2], y: [1, 5.5] } as const;

/** 沿水平视线走 distance 米（负数后退），高度不变，出界就停在边上。返回相机要加的位移。 */
export function walkStep(camera: Vec3, target: Vec3, distance: number): Vec3 {
  const dx = target[0] - camera[0], dy = target[1] - camera[1];
  const len = Math.hypot(dx, dy);
  if (!(len > 1e-9) || !Number.isFinite(distance)) return [0, 0, 0];
  const to = (v: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, v));
  return [
    to(camera[0] + (dx / len) * distance, WALK_BOUNDS.x) - camera[0],
    to(camera[1] + (dy / len) * distance, WALK_BOUNDS.y) - camera[1],
    0,
  ];
}

/** 整档读取并回报进度；字节数必须与清单一致，否则视为失败（不渲染残档）。 */
export async function readAllWithProgress(
  response: Response,
  expectedBytes: number,
  onProgress: (received: number, total: number) => void,
): Promise<Uint8Array> {
  if (!response.ok || !response.body) throw Error(`http_${response.status}`);
  const out = new Uint8Array(expectedBytes);
  const reader = response.body.getReader();
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (received + value.byteLength > expectedBytes) { await reader.cancel(); throw Error("oversize"); }
    out.set(value, received);
    received += value.byteLength;
    onProgress(received, expectedBytes);
  }
  if (received !== expectedBytes) throw Error("truncated");
  return out;
}

export function progressLabel(received: number, total: number): string {
  const pct = total > 0 ? Math.min(100, Math.floor((received / total) * 100)) : 0;
  return `正在载入 3D 场景… ${pct}%`;
}

export function megabytes(bytes: number): string {
  return `${Math.max(1, Math.round(bytes / 1024 ** 2))} MB`;
}
