/**
 * Blog 正文里的 3D 世界内嵌：只认站内 /embed/world/<slug>，编译期补齐懒加载、标题等属性，
 * 并回报清单里不存在的 slug（不阻断建置）。外站 iframe（视频平台）原样保留。
 *
 * 写法（Markdown 内直接写 HTML）：
 *   <div class="world-embed"><iframe src="/embed/world/<slug>" title="可旋转 3D 场景"></iframe></div>
 */
import { STATIC_WORLD_SLUG_RE } from './staticSiteWorlds';

export const WORLD_EMBED_SRC_RE = /^\/embed\/world\/([a-z0-9-]+)\/?$/;

export function hardenWorldEmbedIframes(html: string, knownSlugs: ReadonlySet<string>): { html: string; unknownSlugs: string[] } {
  const unknown: string[] = [];
  const out = html.replace(/<iframe\b([^>]*)>/gi, (whole, attrs: string) => {
    const src = /\bsrc\s*=\s*(["'])(.*?)\1/i.exec(attrs)?.[2]?.trim() ?? '';
    if (!src.startsWith('/embed/')) return whole;
    const m = WORLD_EMBED_SRC_RE.exec(src);
    if (!m || !STATIC_WORLD_SLUG_RE.test(m[1]) || !knownSlugs.has(m[1])) unknown.push(src);
    let a = String(attrs || '');
    if (!/\bloading\s*=/i.test(a)) a += ' loading="lazy"';
    if (!/\btitle\s*=/i.test(a)) a += ' title="可旋转 3D 场景"';
    if (!/\ballow\s*=/i.test(a)) a += ' allow="fullscreen"';
    if (!/\breferrerpolicy\s*=/i.test(a)) a += ' referrerpolicy="strict-origin-when-cross-origin"';
    return `<iframe${a}>`;
  });
  return { html: out, unknownSlugs: unknown };
}

export const WORLD_EMBED_CSS = `
  /* 可旋转 3D 世界：桌面 16:9；手机加高，手指拖动更好操作 */
  .world-embed { position: relative; width: 100%; aspect-ratio: 16 / 9; margin: 24px 0 8px;
                 border-radius: 12px; overflow: hidden; border: 1px solid var(--line); background: #0b1018; }
  .world-embed iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; display: block; }
  @media (max-width: 640px) { .world-embed { aspect-ratio: 4 / 5; max-height: 78vh; } }
  .world-embed + figcaption, figure .world-embed + figcaption { margin-top: 4px; }
`;
