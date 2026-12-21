import { createHash, randomUUID } from "node:crypto";
import { callNovelStage, type NovelStageCall, type NovelRouteEvent } from "./manhuaNovelAdaptationRun";
import { uploadBufferToGcs } from "./gcs";
import { manhuaWriterModelLabel, migrateManhuaWriterModel, type ManhuaWriterModelInput } from "../../shared/manhuaWriterModels";

/**
 * 复用小说调用层（2026-12-20 换线路：线路一 GLM 5.4 / 线路二 Hydrogen / 线路三 Opus 5.5，按裁定的跳序降档）。
 * 旧线路值（glm / deepseek / carbon）先迁移。返回值带 tier（实际成功的线路），扩写按它结算。
 */
export function createManhuaWriterModelCall(userId: number, requestId: string, selected: ManhuaWriterModelInput): NovelStageCall {
  const model = migrateManhuaWriterModel(selected);
  return async (prompt, json, stageId, trace) => {
    const stageHash = createHash("sha256").update(stageId).digest("hex").slice(0, 20);
    const prefix = `manhua-writer-evidence/user-${userId}/${requestId}/${stageHash}/${randomUUID()}`;
    const write = async (name: string, text: string) => {
      await uploadBufferToGcs({ objectName: `${prefix}/${name}.json`, buffer: Buffer.from(text), contentType: "application/json; charset=utf-8" });
      return { objectName: `${prefix}/${name}.json`, bytes: Buffer.byteLength(text), sha256: createHash("sha256").update(text).digest("hex") };
    };
    const input = await write("input", JSON.stringify({ userId, requestId, stageId, model, prompt, json, createdAt: new Date().toISOString() }));
    let raw: Awaited<ReturnType<typeof write>> | undefined;
    // 换跳时每跳各有一份原始回包：第一份沿用 raw.json，其后 raw-2.json…（只增不覆盖）。
    const raws: Array<Awaited<ReturnType<typeof write>>> = [];
    const routeEvents: Array<{ phase: NovelRouteEvent["phase"]; route: NovelRouteEvent["route"]; evidence: Awaited<ReturnType<typeof write>> }> = [];
    try {
      const result = await callNovelStage(prompt, json, stageId, {
        modelPreference: model,
        onBytes: trace?.onBytes,
        onRaw: async response => { raw = await write(raws.length ? `raw-${raws.length + 1}` : "raw", response); raws.push(raw); },
        // Opus / Hydrogen 每跳 request / raw / parsed 证据写进同一请求目录（tier-*.json，永久保存；raw 在解析之前写）。
        saveEvidence: async (name, value) => write(`tier-${name.replace(/\//g, "-")}`, JSON.stringify(value)),
        validate: trace?.validate,
        onRouteEvent: async event => {
          const evidence = await write(`route-${event.route.attempt}-${event.phase}`, JSON.stringify({ requestId, stageId, ...event }));
          routeEvents.push({ phase: event.phase, route: event.route, evidence });
          await trace?.onRouteEvent?.(event);
        },
      });
      const parsed = await write("parsed", JSON.stringify(result));
      await write("manifest", JSON.stringify({ input, raw, raws, parsed, routeEvents, selectedRoute: result.route, tier: result.tier }));
      return result;
    } catch (error) {
      // 记录不含密钥或上游响应正文的状态；已保存的原始模型结果不删除。
      const message = error instanceof Error ? error.message : "模型未返回完整结果";
      await write("failure", JSON.stringify({ input, raw, raws, model, routeEvents, message, at: new Date().toISOString() }));
      throw Object.assign(new Error(`${manhuaWriterModelLabel(model)}：${message}`), { code: (error as { code?: string }).code });
    }
  };
}
