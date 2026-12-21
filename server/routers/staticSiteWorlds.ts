import type { Express, RequestHandler } from 'express';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import {
  STATIC_WORLD_CONTENT_TYPE, staticWorldReceipt, type StaticSiteWorld,
} from '../../shared/staticSiteWorlds';
import { signGcsObjectPathV4ReadUrl } from '../services/gcs';

/** 只按清单打开固定物件（桶、物件名、generation 全由清单决定，请求不能指定）。 */
export type OpenWorld = (world: StaticSiteWorld, method: 'GET' | 'HEAD', headers: Headers, signal: AbortSignal) => Promise<Response>;
const openWorld: OpenWorld = (world, method, headers, signal) => fetch(
  signGcsObjectPathV4ReadUrl(staticWorldReceipt.bucket, world.objectName, 3600, { method, generation: world.generation }),
  { method, headers, signal, redirect: 'error' },
);

const STRIP_ON_ERROR = ['Content-Length', 'Content-Type', 'ETag', 'Last-Modified', 'X-Static-World-Sha256', 'X-Static-World-Generation'];

export function createStaticSiteWorldHandler(
  open: OpenWorld = openWorld,
  worlds: readonly StaticSiteWorld[] = staticWorldReceipt.worlds,
): RequestHandler {
  const bySha = new Map(worlds.map(w => [w.sha256, w]));
  return async (req, res) => {
    const sha = String(req.params.sha256 ?? '');
    const world = /^[a-f0-9]{64}$/.test(sha) ? bySha.get(sha) : undefined;
    if (!world) { res.setHeader('Cache-Control', 'no-store'); res.status(404).end(); return; }
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Length, ETag, X-Static-World-Sha256');
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'If-None-Match, If-Modified-Since');
      res.status(204).end(); return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.setHeader('Allow', 'GET, HEAD, OPTIONS'); res.status(405).end(); return; }
    // 整档下发（载入器一次读全档）；不透传 Range，避免拼接不完整的点云。
    const headers = new Headers({ 'Accept-Encoding': 'identity' });
    for (const name of ['If-None-Match', 'If-Modified-Since']) {
      const value = req.get(name); if (value && value.length <= 512) headers.set(name, value);
    }
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const resetTimeout = () => { clearTimeout(timer); timer = setTimeout(() => controller.abort(), 120_000); timer.unref(); };
    const abort = () => controller.abort();
    req.once('aborted', abort); res.once('close', abort); resetTimeout();
    try {
      const upstream = await open(world, req.method, headers, controller.signal);
      if (upstream.status !== 200 && upstream.status !== 304) { await upstream.body?.cancel(); throw Error('world_unavailable'); }
      const length = Number(upstream.headers.get('content-length'));
      if (upstream.status === 200 && length !== world.bytes) { await upstream.body?.cancel(); throw Error('world_metadata_mismatch'); }
      res.status(upstream.status);
      for (const name of ['etag', 'last-modified']) {
        const value = upstream.headers.get(name); if (value) res.setHeader(name, value);
      }
      res.setHeader('Content-Type', STATIC_WORLD_CONTENT_TYPE);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Disposition', 'inline');
      res.setHeader('X-Static-World-Sha256', world.sha256);
      res.setHeader('X-Static-World-Generation', world.generation);
      // 物件按 sha256 寻址、内容不变，可长缓存。
      res.setHeader('Cache-Control', 'public, max-age=86400, immutable');
      if (upstream.status === 200) res.setHeader('Content-Length', String(world.bytes));
      if (req.method === 'HEAD' || upstream.status === 304) { await upstream.body?.cancel(); res.end(); return; }
      if (!upstream.body) throw Error('world_empty');
      let received = 0;
      const guard = new Transform({
        transform(chunk, _encoding, done) {
          resetTimeout(); received += chunk.length;
          done(received > world.bytes ? Error('world_oversize') : null, chunk);
        },
        flush(done) { done(received !== world.bytes ? Error('world_truncated') : null); },
      });
      await pipeline(Readable.fromWeb(upstream.body as never), guard, res, { signal: controller.signal });
    } catch {
      // 不回传签名网址、凭证或上游异常正文；失败不落入 SPA fallback。
      controller.abort();
      if (!res.headersSent && !res.destroyed) {
        for (const name of STRIP_ON_ERROR) res.removeHeader(name);
        res.setHeader('Cache-Control', 'no-store'); res.status(502).end();
      } else if (!res.destroyed) res.destroy();
    } finally {
      clearTimeout(timer!); req.off('aborted', abort); res.off('close', abort);
    }
  };
}

export function registerStaticSiteWorlds(app: Express) {
  app.all('/api/static-site-world/:sha256', createStaticSiteWorldHandler());
}
