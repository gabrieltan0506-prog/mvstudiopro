import { afterEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import type { Server } from 'node:http';
import { createStaticSiteWorldHandler, type OpenWorld } from './staticSiteWorlds';
import type { StaticSiteWorld } from '../../shared/staticSiteWorlds';

const sha = 'f'.repeat(64);
const world: StaticSiteWorld = {
  slug: 'atlas-demo', sha256: sha, bytes: 6, objectName: `site-static-worlds/sha256/${sha}/world.spz`, generation: '123',
  temporaryHold: true, splatCoordinateSystem: 'rub', metricScaleFactor: 1, groundPlaneOffset: 0, verifiedAt: '2026-12-21T00:00:00Z',
};
const servers: Server[] = [];
async function serve(open: OpenWorld) {
  const app = express(); app.all('/api/static-site-world/:sha256', createStaticSiteWorldHandler(open, [world]));
  app.use((_req, res) => { res.status(200).send('<html>spa</html>'); });
  const server = await new Promise<Server>(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  servers.push(server); const { port } = server.address() as { port: number };
  return `http://127.0.0.1:${port}/api/static-site-world/${sha}`;
}
afterEach(async () => { await Promise.all(servers.splice(0).map(s => new Promise<void>(r => { s.closeAllConnections(); s.close(() => r()); }))); });
const ok = () => new Response('abcdef', { headers: { 'content-length': '6', 'content-type': 'text/html', etag: '"g1"' } });

describe('公开 3D 世界 HTTP 契约', () => {
  it('GET 整档串流，固定 Content-Type 与长缓存；上游只按清单物件打开', async () => {
    const open = vi.fn<OpenWorld>(async () => ok());
    const url = await serve(open);
    const r = await fetch(url, { headers: { Range: 'bytes=0-1' } });
    expect(r.status).toBe(200); expect(await r.text()).toBe('abcdef');
    expect(r.headers.get('content-type')).toBe('application/octet-stream');
    expect(r.headers.get('x-content-type-options')).toBe('nosniff');
    expect(r.headers.get('cache-control')).toContain('immutable');
    expect(r.headers.get('x-static-world-sha256')).toBe(sha);
    expect(r.headers.get('access-control-allow-origin')).toBe('*');
    expect(open.mock.calls[0][0]).toBe(world);
    expect(open.mock.calls[0][2].get('range')).toBeNull();
  });
  it('未知 sha、非法 sha、写操作不访问上游；OPTIONS/HEAD 无正文', async () => {
    const open = vi.fn<OpenWorld>(async () => new Response(null, { headers: { 'content-length': '6' } }));
    const url = await serve(open);
    expect((await fetch(url.replace(sha, '0'.repeat(64)))).status).toBe(404);
    expect((await fetch(url.replace(sha, 'not-a-sha'))).status).toBe(404);
    expect((await fetch(url, { method: 'POST' })).status).toBe(405);
    expect((await fetch(url, { method: 'OPTIONS' })).status).toBe(204);
    expect(open).not.toHaveBeenCalled();
    const head = await fetch(url, { method: 'HEAD' });
    expect(head.status).toBe(200); expect(head.headers.get('content-length')).toBe('6'); expect(await head.text()).toBe('');
  });
  it('If-None-Match 透传，304 无正文', async () => {
    const open = vi.fn<OpenWorld>(async () => new Response(null, { status: 304, headers: { etag: '"g1"' } }));
    const url = await serve(open);
    const r = await fetch(url, { headers: { 'If-None-Match': '"g1"' } });
    expect(r.status).toBe(304); expect(open.mock.calls[0][2].get('if-none-match')).toBe('"g1"');
  });
  it('上游错误、长度不符、截断都失败关闭，不泄露上游正文、不落入 SPA', async () => {
    const open = vi.fn<OpenWorld>(async () => new Response('signed-url-secret', { status: 403 }));
    const url = await serve(open);
    let r = await fetch(url); expect(r.status).toBe(502); expect(await r.text()).toBe('');
    expect(r.headers.get('cache-control')).toBe('no-store');
    open.mockImplementation(async () => new Response('abc', { headers: { 'content-length': '3' } }));
    r = await fetch(url); expect(r.status).toBe(502);
    open.mockImplementation(async () => new Response('abc', { headers: { 'content-length': '6' } }));
    await expect(fetch(url).then(x => x.text())).rejects.toThrow();
  });
});
