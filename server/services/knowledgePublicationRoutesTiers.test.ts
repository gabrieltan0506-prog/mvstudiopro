import { describe, it, expect, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { invokeKnowledgePublicationRoutes, knowledgePlannedRoutes, assertKnowledgePaidModel, type KnowledgeModelRequest } from './knowledgePublicationRoutes';
import { KnowledgeHydrogenError } from './knowledgeVertexHydrogen';

/** 12-09 档位路由：依赖替身，不发真实请求。 */
function setup(family: KnowledgeModelRequest['executionFamily'], options: { fail?: (model: string) => boolean; vertex?: 'ok-neon' | 'all-fail' | 'unknown' } = {}) {
  const id = randomUUID(), sourceDigest = 'c'.repeat(64), storage = new Map<string, any>();
  const source = { title: '测试', pages: [{ id, headline: '一页', body: '原文内容。', imageUrl: '' }] };
  const request: KnowledgeModelRequest = {
    executionFamily: family,
    systemInstruction: { parts: [{ text: '测试指令' }] }, contents: [{ role: 'user', parts: [{ text: JSON.stringify({ sourceDigest, source }) }] }],
    generationConfig: { temperature: 0.7, maxOutputTokens: 32768, responseMimeType: 'application/json' },
  };
  const answer = { kind: 'knowledge_publication_v1', sourceDigest, title: '主题', pages: [{ id, headline: '主题', body: '一句话主题。', imageDescription: '', imageStatus: 'absent',
    facts: [{ term: '要点', statement: '一条。' }], cautions: [], reading: { version: 1, subtitle: '', accent: 'jade', blocks: [{ type: 'prose', title: '小节', note: '', text: '正文。' }] } }] };
  const models: string[] = [];
  const fetch = vi.fn(async (_url: string, init: any) => {
    const body = JSON.parse(init.body); models.push(body.model);
    if (options.fail?.(body.model)) return new Response(JSON.stringify({ error: { message: 'bad request' } }), { status: 400, headers: { 'Content-Type': 'application/json' } });
    return new Response(JSON.stringify({ model: body.model, choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(answer) } }] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  });
  const hydrogen = vi.fn(async () => {
    if (options.vertex === 'ok-neon') return { text: JSON.stringify(answer), model: 'gemini-4-neon', gateway: 'vertex' as const, finishReason: 'STOP',
      usage: { inputTokens: 10, outputTokens: 5, thoughtsTokens: 1, cachedTokens: 0 }, searchQueries: [], sources: [], rawText: '{"raw":true}',
      attempts: [{ model: 'gemini-4-hydrogen' as const, ok: false, status: 503 }, { model: 'gemini-4-neon' as const, ok: true, status: 200 }] };
    const error = new KnowledgeHydrogenError(options.vertex === 'unknown' ? 'Vertex 请求失败：timeout' : 'Vertex HTTP 400', options.vertex === 'unknown' ? 0 : 400, false);
    (error as any).attempts = (['gemini-4-hydrogen', 'gemini-4-neon', 'gemini-4-carbon'] as const).map(model => ({ model, ok: false, status: options.vertex === 'unknown' ? 0 : 400, error: error.message }));
    throw error;
  });
  const evidence = { prefix: 'tier/0', read: async (k: string) => storage.get(k) ?? null, save: async (k: string, v: unknown) => { storage.set(k, structuredClone(v)); } };
  const deps = { key: () => 'test-key', sign: () => 'https://example.invalid/x.png', thumbnail: async () => null, sleep: async () => {}, now: () => Date.now(), lateReceiptWaitMs: 0,
    fetch: fetch as any, log: () => {}, hydrogen: hydrogen as any, hydrogenConfigured: () => true };
  return { request, evidence, deps, storage, fetch, hydrogen, models };
}

describe('12-09 档位路由', () => {
  it('hydrogen 族：Vertex 链成功（实际 Neon）——回执与回包如实记 Neon，原始回包另存，不调 GLM', async () => {
    const f = setup('hydrogen', { vertex: 'ok-neon' });
    const out = JSON.parse((await invokeKnowledgePublicationRoutes(f.request, f.evidence, f.deps as any)).text);
    expect(out.gateway).toBe('hydrogen-vertex');
    expect(out.modelVersion).toBe('gemini-4-neon');
    expect(f.fetch).not.toHaveBeenCalled();
    const receipt = f.storage.get('tier/0/route-hydrogen-vertex.json');
    expect(receipt.model).toBe('gemini-4-neon');
    expect(receipt.vertexAttempts.map((a: any) => a.ok)).toEqual([false, true]);
    expect(f.storage.get('tier/0/hydrogen-vertex-raw-response.json').text).toBe('{"raw":true}');
    expect(f.storage.get('tier/0/route-neon-vertex.json').mirrorOf).toBe('hydrogen-vertex');
    // 回放：零调用。
    f.hydrogen.mockClear();
    await invokeKnowledgePublicationRoutes(f.request, f.evidence, f.deps as any);
    expect(f.hydrogen).not.toHaveBeenCalled();
  });
  it('hydrogen 族：Vertex 链全部明确失败 → 落 GLM 5.4@EvoLink', async () => {
    const f = setup('hydrogen', { vertex: 'all-fail' });
    const out = JSON.parse((await invokeKnowledgePublicationRoutes(f.request, f.evidence, f.deps as any)).text);
    expect(out.gateway).toBe('glm54-evolink');
    expect(f.models).toEqual(['glm-5.4']);
    expect(f.storage.get('tier/0/route-hydrogen-vertex.json').response.status).toBe(400);
  });
  it('hydrogen 族：Vertex 结果未知（超时）→ 存 unknown、不切 GLM、不重购', async () => {
    const f = setup('hydrogen', { vertex: 'unknown' });
    await expect(invokeKnowledgePublicationRoutes(f.request, f.evidence, f.deps as any)).rejects.toThrow(/结果未知/);
    expect(f.fetch).not.toHaveBeenCalled();
    expect(f.storage.get('tier/0/route-hydrogen-vertex.json').state).toBe('unknown');
  });
  it('glm54 族：GLM 5.4 EvoLink 先，失败再 OpenRouter', async () => {
    expect(knowledgePlannedRoutes({ executionFamily: 'glm54' }).map(r => r.id).slice(0, 5)).toEqual(['glm54-evolink', 'glm54-evolink-retry-1', 'glm54-evolink-retry-2', 'glm54-evolink-retry-3', 'glm54-openrouter']);
    const f = setup('glm54', { fail: model => model === 'glm-5.4' });
    const out = JSON.parse((await invokeKnowledgePublicationRoutes(f.request, f.evidence, f.deps as any)).text);
    expect(out.gateway).toBe('glm54-openrouter');
    expect(f.models).toEqual(['glm-5.4', 'z-ai/glm-5.4']);
  });
  it('glm 族：FlashX@EvoLink → FlashX@OR → GLM 5.4@EvoLink → @OR，不接 DeepSeek', async () => {
    expect(knowledgePlannedRoutes({ executionFamily: 'glm' })[0].id).toBe('glm-evolink');
    const ids = knowledgePlannedRoutes({ executionFamily: 'glm', executionChannel: 'openrouter' }).map(r => r.id);
    expect(ids[0]).toBe('glm-openrouter'); // 旧档位保留按批分流
    expect(ids.some(id => !/^glm(54)?-/.test(id))).toBe(false);
    const f = setup('glm', { fail: model => model.includes('flashx') });
    const out = JSON.parse((await invokeKnowledgePublicationRoutes(f.request, f.evidence, f.deps as any)).text);
    expect(out.gateway).toBe('glm54-evolink');
    expect(f.models).toEqual(['glm-5.3-flashx', 'z-ai/glm-5.3-flashx', 'glm-5.4']);
    expect(f.models.some(m => m.includes('deepseek'))).toBe(false);
  });
  it('deepseek 族旧稿保持原序；白名单含 GLM 5.4 与 Vertex Gemini 三型号', () => {
    expect(knowledgePlannedRoutes({ executionFamily: 'deepseek' })[0].id).toBe('openrouter');
    for (const [channel, model] of [['evolink', 'glm-5.4'], ['openrouter', 'z-ai/glm-5.4'], ['vertex', 'gemini-4-hydrogen'], ['vertex', 'gemini-4-neon'], ['vertex', 'gemini-4-carbon']] as const)
      expect(() => assertKnowledgePaidModel(channel, model, false)).not.toThrow();
    expect(() => assertKnowledgePaidModel('openrouter', 'gemini-4-hydrogen', false)).toThrow();
  });
});
