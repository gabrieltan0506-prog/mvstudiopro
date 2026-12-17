/**
 * 图文知识手册：Vertex 上的 Gemini 4 Hydrogen 调用（2026-12-09 站长裁定）。
 *
 * - 只走 Vertex（global 端点），凭证只在服务端（见 vertexMedia.getVertexAuthHeaders）。
 * - 两种用法：普通整理（统稿 / 派生 / 审校 / 顾问），以及带 Google 搜索接地的联网检索。
 * - 思考关不到零；档位用 thinkingLevel（LOW / MEDIUM / HIGH）。单次输出上限 65,536（思考计入）。
 * - 打不通时由调用方落到 GLM 5.4（本层只负责如实抛错，不静默换模型）。
 *
 * 2026-12-09 隔离探针 billing-ping-1209a 实测：纯文字与带接地两种请求均 200。
 */
export const KNOWLEDGE_HYDROGEN_VERTEX_MODEL = "gemini-4-hydrogen" as const;
/** Hydrogen 打不通时的同通道后备（站长 2026-12-09）：先 Neon、再 Carbon，都不通才由调用方落 GLM 5.4。 */
export const KNOWLEDGE_NEON_VERTEX_MODEL = "gemini-4-neon" as const;
export const KNOWLEDGE_CARBON_VERTEX_MODEL = "gemini-4-carbon" as const;
export const KNOWLEDGE_VERTEX_GEMINI_CHAIN = [
  KNOWLEDGE_HYDROGEN_VERTEX_MODEL,
  KNOWLEDGE_NEON_VERTEX_MODEL,
  KNOWLEDGE_CARBON_VERTEX_MODEL,
] as const;
export type KnowledgeVertexGeminiModel = (typeof KNOWLEDGE_VERTEX_GEMINI_CHAIN)[number];
export const KNOWLEDGE_HYDROGEN_MAX_OUTPUT_TOKENS = 65_536;
export const KNOWLEDGE_HYDROGEN_CONTEXT_TOKENS = 1_048_576;

export type KnowledgeHydrogenPart =
  | { text: string }
  /** gs:// 或 https 地址；Vertex 可直接读同项目 gs:// */
  | { fileData: { fileUri: string; mimeType: string } };

export type KnowledgeHydrogenRequest = {
  systemInstruction?: string;
  contents: { role: "user" | "model"; parts: KnowledgeHydrogenPart[] }[];
  maxOutputTokens?: number;
  temperature?: number;
  thinkingLevel?: "LOW" | "MEDIUM" | "HIGH";
  /** application/json 时要求只回 JSON */
  responseMimeType?: "application/json" | "text/plain";
  /** 带 Google 搜索接地（联网检索）；与 responseMimeType=application/json 不同时使用 */
  grounded?: boolean;
  signal?: AbortSignal;
  timeoutMs?: number;
  /** 缺省 Hydrogen；链式调用时由 callKnowledgeVertexGeminiChain 逐个填入 */
  model?: KnowledgeVertexGeminiModel;
};

export type KnowledgeHydrogenSource = { url: string; title: string };

export type KnowledgeHydrogenResult = {
  text: string;
  model: string;
  gateway: "vertex";
  finishReason?: string;
  usage: { inputTokens: number; outputTokens: number; thoughtsTokens: number; cachedTokens: number };
  /** 仅 grounded：模型实际发出的检索词与带回的网页来源 */
  searchQueries: string[];
  sources: KnowledgeHydrogenSource[];
  /** 上游原始回包文本（调用方负责与解析结果分别落档） */
  rawText: string;
};

export class KnowledgeHydrogenError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = "KnowledgeHydrogenError";
  }
}

type Deps = {
  fetch: typeof fetch;
  authHeaders: () => Promise<Record<string, string>>;
  projectId: () => string;
};

const realDeps = (): Deps => ({
  fetch: (...args) => fetch(...args),
  authHeaders: async () => {
    const { getVertexAuthHeaders } = await import("./vertexMedia");
    return (await getVertexAuthHeaders()) as Record<string, string>;
  },
  projectId: () => {
    const projectId = String(process.env.VERTEX_PROJECT_ID || "").trim();
    if (!projectId) throw new KnowledgeHydrogenError("missing_env_VERTEX_PROJECT_ID", 0, false);
    return projectId;
  },
});

/** 调用依赖对外可注入：需要在解析前先落档原始回包的调用方（站长调研检索）包一层 fetch 即可，不改调用函数。 */
export type KnowledgeHydrogenDeps = Deps;
export const knowledgeHydrogenRealDeps = realDeps;

export function knowledgeHydrogenConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(String(env.VERTEX_PROJECT_ID || "").trim());
}

export function buildKnowledgeHydrogenBody(request: KnowledgeHydrogenRequest) {
  const maxOutputTokens = Math.min(
    Math.max(Math.floor(request.maxOutputTokens ?? KNOWLEDGE_HYDROGEN_MAX_OUTPUT_TOKENS), 256),
    KNOWLEDGE_HYDROGEN_MAX_OUTPUT_TOKENS,
  );
  return {
    ...(request.systemInstruction ? { systemInstruction: { parts: [{ text: request.systemInstruction }] } } : {}),
    contents: request.contents,
    generationConfig: {
      maxOutputTokens,
      ...(request.temperature === undefined ? {} : { temperature: request.temperature }),
      thinkingConfig: { thinkingLevel: request.thinkingLevel ?? "HIGH" },
      // 接地与强制 JSON 不同时发：带接地时由提示词约束输出格式。
      ...(request.responseMimeType && !request.grounded ? { responseMimeType: request.responseMimeType } : {}),
    },
    ...(request.grounded ? { tools: [{ googleSearch: {} }] } : {}),
  };
}

export function parseKnowledgeHydrogenResponse(rawText: string): Omit<KnowledgeHydrogenResult, "gateway" | "rawText"> {
  let payload: any;
  try {
    payload = JSON.parse(rawText);
  } catch {
    throw new KnowledgeHydrogenError("Vertex 回包不是 JSON", 200, true);
  }
  const candidate = payload?.candidates?.[0];
  const text = (Array.isArray(candidate?.content?.parts) ? candidate.content.parts : [])
    .filter((part: any) => typeof part?.text === "string" && part.thought !== true)
    .map((part: any) => part.text)
    .join("");
  const usage = payload?.usageMetadata ?? {};
  const grounding = candidate?.groundingMetadata ?? {};
  const seen = new Set<string>();
  const sources: KnowledgeHydrogenSource[] = [];
  for (const chunk of Array.isArray(grounding.groundingChunks) ? grounding.groundingChunks : []) {
    const url = String(chunk?.web?.uri || "").trim();
    if (!/^https?:\/\//.test(url) || seen.has(url)) continue;
    seen.add(url);
    sources.push({ url, title: String(chunk?.web?.title || url).trim().slice(0, 500) || url });
  }
  return {
    text,
    model: String(payload?.modelVersion || KNOWLEDGE_HYDROGEN_VERTEX_MODEL),
    finishReason: candidate?.finishReason ? String(candidate.finishReason) : undefined,
    usage: {
      inputTokens: Number(usage.promptTokenCount) || 0,
      outputTokens: Number(usage.candidatesTokenCount) || 0,
      thoughtsTokens: Number(usage.thoughtsTokenCount) || 0,
      cachedTokens: Number(usage.cachedContentTokenCount) || 0,
    },
    searchQueries: (Array.isArray(grounding.webSearchQueries) ? grounding.webSearchQueries : []).map((q: unknown) => String(q)),
    sources,
  };
}

/** 一次调用；不做重试与换模型（由调用链决定）。429 / 5xx / 网络错误标记 retryable。 */
export async function callKnowledgeVertexHydrogen(
  request: KnowledgeHydrogenRequest,
  deps: Deps = realDeps(),
): Promise<KnowledgeHydrogenResult> {
  const url =
    `https://aiplatform.googleapis.com/v1/projects/${encodeURIComponent(deps.projectId())}` +
    `/locations/global/publishers/google/models/${request.model ?? KNOWLEDGE_HYDROGEN_VERTEX_MODEL}:generateContent`;
  const timeout = AbortSignal.timeout(request.timeoutMs ?? 15 * 60_000);
  const signal = request.signal ? AbortSignal.any([request.signal, timeout]) : timeout;
  let response: Response;
  let rawText: string;
  try {
    response = await deps.fetch(url, {
      method: "POST",
      headers: { ...(await deps.authHeaders()), "Content-Type": "application/json" },
      body: JSON.stringify(buildKnowledgeHydrogenBody(request)),
      signal,
    });
    rawText = await response.text();
  } catch (error) {
    if (request.signal?.aborted) throw error;
    if (error instanceof KnowledgeHydrogenError) throw error;
    throw new KnowledgeHydrogenError(`Vertex 请求失败：${String((error as Error)?.message || error).slice(0, 200)}`, 0, true);
  }
  if (!response.ok) {
    let message = rawText.slice(0, 300);
    try {
      message = String(JSON.parse(rawText)?.error?.message || message).slice(0, 300);
    } catch {
      /* 原文照用 */
    }
    throw new KnowledgeHydrogenError(`Vertex HTTP ${response.status}：${message}`, response.status, response.status === 429 || response.status >= 500);
  }
  const parsed = parseKnowledgeHydrogenResponse(rawText);
  if (parsed.finishReason === "MAX_TOKENS") throw new KnowledgeHydrogenError("Vertex 输出触及上限被截断", 200, false);
  if (!parsed.text.trim()) throw new KnowledgeHydrogenError(`Vertex 空回（${parsed.finishReason || "无结束原因"}）`, 200, true);
  return { ...parsed, gateway: "vertex", rawText };
}

export type KnowledgeVertexGeminiAttempt = { model: KnowledgeVertexGeminiModel; ok: boolean; status?: number; error?: string };

/**
 * Hydrogen → Neon → Carbon 逐个尝试（同一请求体，只换型号）；只有拿到明确失败回包才换下一个型号，
 * 超时 / 断线（结果未知）立即停止。全部失败抛最后一个错误，
 * 错误对象上带 attempts，调用方据此落 GLM 5.4 并把每跳结果写进回执。
 * 用户中止立即抛出，不继续换型号。
 */
export async function callKnowledgeVertexGeminiChain(
  request: Omit<KnowledgeHydrogenRequest, "model">,
  deps: Deps = realDeps(),
  models: readonly KnowledgeVertexGeminiModel[] = KNOWLEDGE_VERTEX_GEMINI_CHAIN,
): Promise<KnowledgeHydrogenResult & { attempts: KnowledgeVertexGeminiAttempt[] }> {
  const attempts: KnowledgeVertexGeminiAttempt[] = [];
  let last: unknown;
  for (const model of models) {
    try {
      const result = await callKnowledgeVertexHydrogen({ ...request, model }, deps);
      attempts.push({ model, ok: true, status: 200 });
      return { ...result, attempts };
    } catch (error) {
      if (request.signal?.aborted) throw error;
      last = error;
      attempts.push({
        model,
        ok: false,
        status: error instanceof KnowledgeHydrogenError ? error.status : undefined,
        error: String((error as Error)?.message || error).slice(0, 300),
      });
      // 超时 / 断线＝结果未知（上游可能已计费）：立即停止，不再换下一个型号，避免同一请求重复付费。
      // 未配置项目（请求根本没发出）不算未知，可继续由调用方落 GLM 5.4。
      const unknown = error instanceof KnowledgeHydrogenError && error.status === 0 && !/missing_env/.test(error.message);
      if (unknown || !(error instanceof KnowledgeHydrogenError)) break;
    }
  }
  const failure = last instanceof Error ? last : new KnowledgeHydrogenError("Vertex Gemini 全部失败", 0, true);
  (failure as Error & { attempts?: KnowledgeVertexGeminiAttempt[] }).attempts = attempts;
  throw failure;
}
