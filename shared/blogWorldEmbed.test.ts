import { describe, expect, it } from 'vitest';
import { hardenWorldEmbedIframes } from './blogWorldEmbed';

describe('blog 3D 世界内嵌', () => {
  it('站内 /embed/world 补齐懒加载等属性，已登记不报', () => {
    const r = hardenWorldEmbedIframes('<div class="world-embed"><iframe src="/embed/world/atlas-demo"></iframe></div>', new Set(['atlas-demo']));
    expect(r.unknownSlugs).toEqual([]);
    expect(r.html).toContain('loading="lazy"');
    expect(r.html).toContain('allow="fullscreen"');
    expect(r.html).toContain('title="可旋转 3D 场景"');
  });
  it('作者已写的属性不覆盖', () => {
    const r = hardenWorldEmbedIframes('<iframe src="/embed/world/a1" title="旧世界" loading="eager"></iframe>', new Set(['a1']));
    expect(r.html).toContain('title="旧世界"'); expect(r.html).toContain('loading="eager"');
    expect(r.html).not.toContain('loading="lazy"');
  });
  it('未登记或格式不对的 /embed 路径回报，外站 iframe 原样', () => {
    const outside = '<iframe src="https://player.bilibili.com/player.html?bvid=x"></iframe>';
    const r = hardenWorldEmbedIframes(`${outside}<iframe src="/embed/world/missing"></iframe><iframe src='/embed/world/../x'></iframe>`, new Set());
    expect(r.html.startsWith(outside)).toBe(true);
    expect(r.unknownSlugs).toEqual(['/embed/world/missing', '/embed/world/../x']);
  });
});
