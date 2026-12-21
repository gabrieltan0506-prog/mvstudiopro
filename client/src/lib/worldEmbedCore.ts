/**
 * Blog 内嵌 3D 世界页的纯逻辑（可测）：网址 → 白名单世界、初始机位、带进度整档读取。
 * 舞台坐标为 Z 轴朝上（与漫剧舞台一致）；Marble=OpenCV、Atlas=rub，经 splatToStageTransform 统一到舞台。
 */
import { marbleToStageTransform } from "@shared/manhuaWorldStage";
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
  minDistance: number;
  maxDistance: number;
};

/** 机位：站在拍摄原点略后方，看向前方 2 米处；绕该点旋转（米制，已含 metricScaleFactor）。 */
export function embedViewFor(world: Pick<StaticSiteWorld, "metricScaleFactor" | "groundPlaneOffset" | "splatCoordinateSystem">): EmbedView {
  const transform = splatToStageTransform(world, world.splatCoordinateSystem);
  // 两种坐标系在 transform 内都已先统一到 OpenCV，因此方向以 OpenCV（z 前、y 下）计算。
  const cv = marbleToStageTransform(world);
  const origin = cv.toStage([0, 0, 0]);
  const ahead = cv.toStage([0, 0, 1]);
  const len = Math.hypot(ahead[0] - origin[0], ahead[1] - origin[1], ahead[2] - origin[2]) || 1;
  const fwd: Vec3 = [(ahead[0] - origin[0]) / len, (ahead[1] - origin[1]) / len, (ahead[2] - origin[2]) / len];
  const at = (d: number): Vec3 => [origin[0] + fwd[0] * d, origin[1] + fwd[1] * d, origin[2] + fwd[2] * d];
  return { transform, camera: at(-0.4), target: at(2), minDistance: 0.2, maxDistance: 10 };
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
