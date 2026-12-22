import receipt from './staticSiteWorldManifest.json';

/**
 * 公开展示用 3D 高斯世界白名单（blog 内嵌可旋转场景）。
 * 只发清单内、已验读并加临时保留的 GCS 物件；不接受请求指定桶、物件名或远端网址。
 * 物件路径：site-static-worlds/sha256/<sha256>/<file>.spz（文件名一律 ASCII）。
 */
export type StaticSiteWorldCoordinateSystem = 'opencv' | 'rub';
export type StaticSiteWorld = {
  /** 嵌入页网址 /embed/world/<slug> 用的公开代号 */
  slug: string;
  sha256: string;
  bytes: number;
  objectName: string;
  generation: string;
  temporaryHold: true;
  /** 旧世界（Marble）= opencv；新世界（Atlas）= rub */
  splatCoordinateSystem: StaticSiteWorldCoordinateSystem;
  metricScaleFactor: number;
  groundPlaneOffset: number;
  verifiedAt: string;
  /** 可选首屏占位图：站内 ASCII 路径 */
  poster?: string;
};
export type StaticSiteWorldReceipt = {
  schemaVersion: 1;
  bucket: string;
  worlds: StaticSiteWorld[];
};

export const STATIC_WORLD_MAX_BYTES = 512 * 1024 ** 2;
export const STATIC_WORLD_BUCKET = 'mv-studio-pro-vertex-video-temp';
export const STATIC_WORLD_CONTENT_TYPE = 'application/octet-stream';
export const STATIC_WORLD_SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;
export const staticWorldEndpoint = (world: Pick<StaticSiteWorld, 'sha256'>) => `/api/static-site-world/${world.sha256}`;
export const staticWorldEmbedPath = (world: Pick<StaticSiteWorld, 'slug'>) => `/embed/world/${world.slug}`;

/** 清单是已完整验读的固定公开素材；空清单合法（尚未上传时）。任何一项不合规整份拒收。 */
export function validateStaticWorldReceipt(value: unknown): StaticSiteWorldReceipt {
  const v = value as Partial<StaticSiteWorldReceipt> | null;
  if (!v || typeof v !== 'object' || v.schemaVersion !== 1 || v.bucket !== STATIC_WORLD_BUCKET || !Array.isArray(v.worlds)) {
    throw Error('invalid_world_receipt');
  }
  const slugs = new Set<string>();
  const shas = new Set<string>();
  for (const w of v.worlds as Partial<StaticSiteWorld>[]) {
    const file = typeof w?.objectName === 'string' ? w.objectName.split('/').at(-1) ?? '' : '';
    if (!w || typeof w !== 'object'
      || typeof w.slug !== 'string' || !STATIC_WORLD_SLUG_RE.test(w.slug) || slugs.has(w.slug)
      || typeof w.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(w.sha256) || shas.has(w.sha256)
      || !Number.isSafeInteger(w.bytes) || (w.bytes as number) <= 0 || (w.bytes as number) > STATIC_WORLD_MAX_BYTES
      || !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,120}\.spz$/.test(file) || file.includes('..')
      || w.objectName !== `site-static-worlds/sha256/${w.sha256}/${file}`
      || typeof w.generation !== 'string' || !/^\d{1,20}$/.test(w.generation)
      || w.temporaryHold !== true
      || (w.splatCoordinateSystem !== 'opencv' && w.splatCoordinateSystem !== 'rub')
      || typeof w.metricScaleFactor !== 'number' || !Number.isFinite(w.metricScaleFactor) || w.metricScaleFactor <= 0 || w.metricScaleFactor > 1000
      || typeof w.groundPlaneOffset !== 'number' || !Number.isFinite(w.groundPlaneOffset) || Math.abs(w.groundPlaneOffset) > 1000
      || typeof w.verifiedAt !== 'string' || !Number.isFinite(Date.parse(w.verifiedAt))
      || (w.poster !== undefined && (typeof w.poster !== 'string'
        || !/^\/(?:blog-assets|home-assets)\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_.-]+\.(?:png|jpe?g|webp)$/.test(w.poster)
        || w.poster.includes('..')))) {
      throw Error(`invalid_world_asset:${typeof w?.slug === 'string' ? w.slug.slice(0, 64) : '?'}`);
    }
    slugs.add(w.slug); shas.add(w.sha256);
  }
  return v as StaticSiteWorldReceipt;
}

export const staticWorldReceipt = validateStaticWorldReceipt(receipt);
export function findStaticWorldBySlug(slug: string, list: readonly StaticSiteWorld[] = staticWorldReceipt.worlds) {
  return STATIC_WORLD_SLUG_RE.test(slug) ? list.find(w => w.slug === slug) : undefined;
}
