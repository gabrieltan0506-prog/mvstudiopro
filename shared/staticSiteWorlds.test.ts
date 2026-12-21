import { describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import {
  findStaticWorldBySlug, staticWorldEmbedPath, staticWorldEndpoint, staticWorldReceipt, validateStaticWorldReceipt,
  type StaticSiteWorld,
} from './staticSiteWorlds';

const sha = 'a'.repeat(64);
const world: StaticSiteWorld = {
  slug: 'atlas-demo-1221', sha256: sha, bytes: 1234, objectName: `site-static-worlds/sha256/${sha}/world.spz`,
  generation: '1793855351412235', temporaryHold: true, splatCoordinateSystem: 'rub', metricScaleFactor: 1.2,
  groundPlaneOffset: 0.4, verifiedAt: '2026-12-21T08:00:00.000Z',
};
const receipt = (worlds: unknown[]) => ({ schemaVersion: 1, bucket: 'mv-studio-pro-vertex-video-temp', worlds });

describe('公开 3D 世界白名单', () => {
  it('仓库清单可通过校验（空清单合法）', () => {
    expect(Array.isArray(staticWorldReceipt.worlds)).toBe(true);
    expect(validateStaticWorldReceipt(receipt([]))).toBeTruthy();
  });
  it('合规项通过，端点与嵌入路径只由清单决定', () => {
    const r = validateStaticWorldReceipt(receipt([world, { ...world, slug: 'marble-old', sha256: 'b'.repeat(64),
      objectName: `site-static-worlds/sha256/${'b'.repeat(64)}/marble.spz`, splatCoordinateSystem: 'opencv', poster: '/blog-assets/world/poster.jpg' }]));
    expect(staticWorldEndpoint(r.worlds[0])).toBe(`/api/static-site-world/${sha}`);
    expect(staticWorldEmbedPath(r.worlds[1])).toBe('/embed/world/marble-old');
    expect(findStaticWorldBySlug('marble-old', r.worlds)?.splatCoordinateSystem).toBe('opencv');
    expect(findStaticWorldBySlug('../x', r.worlds)).toBeUndefined();
  });
  it.each([
    ['桶不对', { bucket: 'other' }],
    ['schema 不对', { schemaVersion: 2 }],
  ])('整份拒收：%s', (_n, patch) => {
    expect(() => validateStaticWorldReceipt({ ...receipt([world]), ...patch })).toThrow('invalid_world_receipt');
  });
  it.each([
    ['slug 非法', { slug: 'Atlas_Demo' }],
    ['sha 非法', { sha256: 'xyz' }],
    ['物件名与 sha 不符', { objectName: `site-static-worlds/sha256/${'c'.repeat(64)}/world.spz` }],
    ['物件不是 spz', { objectName: `site-static-worlds/sha256/${sha}/world.ply` }],
    ['物件名含中文', { objectName: `site-static-worlds/sha256/${sha}/世界.spz` }],
    ['未加临时保留', { temporaryHold: false }],
    ['坐标系未知', { splatCoordinateSystem: 'rdf' }],
    ['尺度非正', { metricScaleFactor: 0 }],
    ['地面偏移非数', { groundPlaneOffset: Number.NaN }],
    ['字节数为 0', { bytes: 0 }],
    ['generation 非数字', { generation: 'abc' }],
    ['时间无效', { verifiedAt: 'yesterday' }],
    ['海报越权路径', { poster: '/blog-assets/../secret.jpg' }],
    ['海报外链', { poster: 'https://evil.example/x.jpg' }],
  ])('单项拒收：%s', (_n, patch) => {
    expect(() => validateStaticWorldReceipt(receipt([{ ...world, ...patch }]))).toThrow(/invalid_world_asset/);
  });
  it('slug 或 sha 重复拒收', () => {
    expect(() => validateStaticWorldReceipt(receipt([world, { ...world, sha256: 'd'.repeat(64), objectName: `site-static-worlds/sha256/${'d'.repeat(64)}/w.spz` }]))).toThrow();
    expect(() => validateStaticWorldReceipt(receipt([world, { ...world, slug: 'other' }]))).toThrow();
  });
  it('前台把 /embed/world/:slug 交给独立入口，且排在 SPA 兜底之前', async () => {
    const vercel = JSON.parse(await fs.readFile('vercel.json', 'utf8')) as { rewrites: { source: string; destination: string }[] };
    const i = vercel.rewrites.findIndex(r => r.source === '/embed/world/:slug');
    const spa = vercel.rewrites.findIndex(r => r.destination === '/index.html');
    expect(i).toBeGreaterThanOrEqual(0);
    expect(vercel.rewrites[i].destination).toBe('/embed-world.html');
    expect(spa).toBeGreaterThan(i);
    expect(await fs.readFile('client/embed-world.html', 'utf8')).toContain('/src/embed/worldEmbed.ts');
  });
});
