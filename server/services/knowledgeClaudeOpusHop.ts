/**
 * 图文手册卓越档（站长 2026-12-20）：统稿 / 派生精华版里 Opus 5.5 那一跳的共用薄层。
 *
 * - 只包 claudeOpusCall（官方 Messages API），不改它；失败如实抛错，由调用方链落 GLM 5.4 → Vertex Hydrogen。
 * - 这两条链没有自带证据目录，request / raw / parsed 落 GCS：`knowledge-opus55/<area>/<日期>/<uuid>/<name>.json`，
 *   只增不覆盖；raw 由 claudeOpusCall 在解析之前交来。签名图片地址的查询串（签名）不进证据。
 * - stop_reason = max_tokens 判截断失败，不当成功；空回同样失败。
 */
import { createHash, randomUUID } from "node:crypto";
import type { Message } from "../_core/llm";
import { callClaudeOpus, type ClaudeOpusRequest, type ClaudeOpusResult } from "./claudeOpusCall";
import { KNOWLEDGE_OPUS55_MODEL } from "./knowledgeModelCapabilities";

export type KnowledgeOpusEvidenceSave = NonNullable<ClaudeOpusRequest["saveEvidence"]>;

/** 证据里去掉 URL 查询串（GCS / 其他签名地址的签名都在查询串里）。 */
export function redactKnowledgeOpusUrls(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value ?? null).replace(/(https?:\/\/[^"\s?]+)\?[^"\s]*/g, "$1?[签名已略]"));
}

export function knowledgeOpusEvidencePrefix(area: string, now = new Date()): string {
  return `knowledge-opus55/${area.replace(/[^a-zA-Z0-9._/-]+/g, "_")}/${now.toISOString().slice(0, 10)}/${randomUUID()}`;
}

/** GCS 永久证据（同名已存在即报错，不覆盖已付费回包）。 */
export function createKnowledgeOpusGcsEvidence(prefix: string): KnowledgeOpusEvidenceSave {
  const clean = prefix.replace(/\/+$/, "");
  return async (name, value) => {
    const { uploadBufferToGcsIfAbsent } = await import("./gcs");
    const buffer = Buffer.from(JSON.stringify({ ...(name === "request" ? { body: redactKnowledgeOpusUrls(value) } : { value }), savedAt: new Date().toISOString() }));
    const objectName = `${clean}/${name}.json`;
    const saved = await uploadBufferToGcsIfAbsent({ objectName, buffer, contentType: "application/json; charset=utf-8" });
    if (!saved.created) throw new Error("Opus 证据已存在，未覆盖原记录");
    return { objectName, bytes: buffer.length, sha256: createHash("sha256").update(buffer).digest("hex") };
  };
}

export type KnowledgeOpusHopRequest = {
  /** 日志与证据目录分区，如 distill-refine / level-derive */
  area: string;
  system: string;
  /** OpenAI 形 user 内容（文字块 / image_url 块，https 地址） */
  user: string | Exclude<Message["content"], string>;
  maxTokens: number;
  effort?: ClaudeOpusRequest["effort"];
  signal?: AbortSignal;
  timeoutMs?: number;
  /** 要 JSON 时靠提示词约束（Opus 没有 response_format） */
  jsonOnly?: boolean;
};

export type KnowledgeOpusHopResult = Pick<ClaudeOpusResult, "text" | "model" | "stopReason" | "usage"> & { evidencePrefix: string };

type Deps = { call: (request: ClaudeOpusRequest) => Promise<ClaudeOpusResult>; evidence: (prefix: string) => KnowledgeOpusEvidenceSave };
const realDeps: Deps = { call: request => callClaudeOpus(request), evidence: createKnowledgeOpusGcsEvidence };
let deps: Deps = realDeps;
/** 测试替换上游与证据落点（不调用真实上游 / GCS）。 */
export function __setKnowledgeOpusHopDepsForTest(next: Partial<Deps> | null): void {
  deps = next ? { ...realDeps, ...next } : realDeps;
}

export class KnowledgeOpusTruncatedError extends Error {
  constructor(readonly evidencePrefix: string) {
    super("Opus 输出被截断（stop_reason=max_tokens），未采用半截稿");
    this.name = "KnowledgeOpusTruncatedError";
  }
}

export async function callKnowledgeOpusHop(request: KnowledgeOpusHopRequest): Promise<KnowledgeOpusHopResult> {
  const evidencePrefix = knowledgeOpusEvidencePrefix(request.area);
  const saveEvidence = deps.evidence(evidencePrefix);
  const messages: Message[] = [
    { role: "system", content: request.system + (request.jsonOnly ? "\n只输出一个 JSON 对象本身：不要代码块围栏、不要任何前后说明文字。" : "") },
    { role: "user", content: request.user },
  ];
  const result = await deps.call({
    model: KNOWLEDGE_OPUS55_MODEL,
    messages,
    maxTokens: request.maxTokens,
    effort: request.effort ?? "high",
    signal: request.signal,
    timeoutMs: request.timeoutMs,
    saveEvidence,
  });
  if (result.stopReason === "max_tokens") throw new KnowledgeOpusTruncatedError(evidencePrefix);
  // 如实记录上游实际返回的型号（官方拒答回退可能换型号）。
  console.info(`[knowledgeOpus] ${request.area} 实际型号 ${result.model} stop=${result.stopReason} in=${result.usage.inputTokens} out=${result.usage.outputTokens} 证据 ${evidencePrefix}`);
  return { text: result.text, model: result.model, stopReason: result.stopReason, usage: result.usage, evidencePrefix };
}
