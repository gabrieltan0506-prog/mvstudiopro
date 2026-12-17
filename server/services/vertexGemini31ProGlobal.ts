/**
 * Vertex 文本：**IAM REST `generateContent`**（與 TestLab **`op=geminiScript`**、`vertexTranslate`、{@link ./vertexGemini3FlashText.ts} 同源）。
 * 使用 **`VERTEX_PROJECT_ID`（或 `GOOGLE_CLOUD_PROJECT` / `GCP_PROJECT_ID`）** + **`getVertexAccessToken`**，**不依賴** `@google-cloud/vertexai` SDK（避免 SDK 對非 JSON 回應解析出 `Unexpected token '<'`）。
 *
 * - 區域：預設 **`VERTEX_GEMINI_LOCATION` → `global`**（與 `api/google.ts` geminiScript 一致；可再用 `GCP_LOCATION` 兜底）
 * - 模型：调用方给 modelName 优先；否则领域 vertexProText（`VERTEX_GEMINI_31_PRO_MODEL` → `VERTEX_GEMINI_MODEL` → 领域缺省 **`gemini-4-neon`**；
 *   2026-12-17 前缺省 `gemini-3.1-pro-preview`）。文件名与导出名为历史保留。
 * - 4 代（isGemini4Model）不送 temperature / topP（官方迁移指南），思考档位 HIGH 照送；旧型号（env 明写或调用方指定）维持原参数。
 */
import { baseUrlForVertex, fetchVertexJson, getVertexAuthHeaders } from "./vertexMedia.js";
import { isGemini4Model, resolveGeminiModel } from "../../shared/geminiModelConfig.js";

function sp(v: unknown): string {
  if (v == null) return "";
  if (Array.isArray(v)) return String(v[0] ?? "");
  return String(v);
}

type VertexGenRaw = { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };

function extractTextFromGenerateContent(raw: unknown): string {
  const c0 = (raw as VertexGenRaw)?.candidates?.[0];
  const parts = Array.isArray(c0?.content?.parts) ? c0.content.parts : [];
  return parts.map((p) => sp(p?.text)).join("").trim();
}

/** 與 Flash 文本、`geminiScript` 看齊的 project 解析順序 */
function resolveVertexTextProjectId(): string {
  const p = String(
    process.env.VERTEX_PROJECT_ID ||
      process.env.GOOGLE_CLOUD_PROJECT ||
      process.env.GCP_PROJECT_ID ||
      "",
  ).trim();
  if (!p) {
    throw new Error("missing_VERTEX_PROJECT_ID_or_GOOGLE_CLOUD_PROJECT");
  }
  return p;
}

/** Vertex 文字生成模型：领域 vertexProText（不写死；env 同旧：VERTEX_GEMINI_31_PRO_MODEL → VERTEX_GEMINI_MODEL）。 */
function resolveVertexGemini31ProModelId(): string {
  return resolveGeminiModel("vertexProText");
}

/** 采样参数：4 代按官方口径不送；旧型号维持原缺省。 */
function samplingFor(modelName: string, opts?: CallGemini31ProOptions): Record<string, number> {
  if (isGemini4Model(modelName)) return {};
  return { temperature: opts?.temperature ?? 0.9, topP: opts?.topP ?? 0.95 };
}

/**
 * 4 代思考计入输出上限：调用方给的小上限（如首页智能向导 2048）会被 HIGH 思考吃光而空回，4 代时不低于 8192；旧型号按调用方原值。
 */
const GEMINI_4_PRO_TEXT_MIN_MAX_OUTPUT_TOKENS = 8192;
function maxOutputTokensFor(modelName: string, opts?: CallGemini31ProOptions): number {
  const requested = opts?.maxOutputTokens ?? 65536;
  return isGemini4Model(modelName) ? Math.max(requested, GEMINI_4_PRO_TEXT_MIN_MAX_OUTPUT_TOKENS) : requested;
}

/** 與 `api/google.ts` geminiScript：`VERTEX_GEMINI_LOCATION` 優先，其次 `GCP_LOCATION`，預設 global */
function resolveVertexGemini31Location(): string {
  const loc = String(process.env.VERTEX_GEMINI_LOCATION || process.env.GCP_LOCATION || "global").trim();
  return loc || "global";
}

export type CallGemini31ProOptions = {
  maxOutputTokens?: number;
  temperature?: number;
  topP?: number;
  /** 调用方按领域解析好的模型（shared/geminiModelConfig）；未给时沿用本文件旧解析。 */
  modelName?: string;
};

/** 人類可讀：**模型 ID · 區域**（供日誌 / 異常前缀）。 */
export function describeVertexGemini31ProRouting(): string {
  return `${resolveVertexGemini31ProModelId()} · ${resolveVertexGemini31Location()}`;
}

async function vertexGemini31ProRestGenerateContent(body: Record<string, unknown>, modelOverride?: string): Promise<string> {
  const projectId = resolveVertexTextProjectId();
  const modelName = String(modelOverride || "").trim() || resolveVertexGemini31ProModelId();
  const location = resolveVertexGemini31Location();
  const base = baseUrlForVertex(location);
  const url = `${base}/v1/projects/${projectId}/locations/${location}/publishers/google/models/${modelName}:generateContent`;
  const headers = await getVertexAuthHeaders();
  const r = await fetchVertexJson(url, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(120_000),
  });

  if (!r.ok) {
    const errSnippet =
      r.json != null ? JSON.stringify(r.json).slice(0, 1600) : (r.rawText || "").slice(0, 1600);
    console.error(`[Vertex AI ${modelName} HTTP ${r.status}]:`, errSnippet);
    throw new Error(`[Vertex 翻译失败] 原因: ${modelName} (${location}) HTTP ${r.status}: ${errSnippet}`);
  }

  const text = extractTextFromGenerateContent(r.json);
  if (!text) {
    const hint =
      typeof r.json === "object" && r.json !== null
        ? JSON.stringify(r.json).slice(0, 800)
        : (r.rawText || "").slice(0, 800);
    throw new Error(`[Vertex 翻译失败] 原因: ${modelName} (${location}) 无文本产出: ${hint}`);
  }

  return text
    .replace(/```[a-z]*\n?/gi, "")
    .replace(/```/g, "")
    .trim();
}

/**
 * 平台生圖英文化兜底：**system + user** 分離（與 {@link ./geminiPlatformCompositeTranslation.ts} Flash 契约一致：JSON **`prompt`**）。
 * 依賴 **Vertex IAM**（與 **`op=geminiScript`** 相同閘道），**不經** `GEMINI_API_KEY`。
 */
export async function callGemini31ProSystemUserForImagePrompt(
  systemInstruction: string,
  userText: string,
  opts?: CallGemini31ProOptions,
): Promise<string> {
  const modelName = String(opts?.modelName || "").trim() || resolveVertexGemini31ProModelId();
  try {
    return await vertexGemini31ProRestGenerateContent({
      systemInstruction: {
        parts: [{ text: systemInstruction }],
      },
      contents: [{ role: "user", parts: [{ text: userText }] }],
      generationConfig: {
        maxOutputTokens: maxOutputTokensFor(modelName, opts),
        ...samplingFor(modelName, opts),
        thinkingConfig: { includeThoughts: false, thinkingLevel: "HIGH" },
      },
    }, modelName);
  } catch (error: unknown) {
    const errorDetail = error instanceof Error ? error.message : String(error);
    console.error(`[Vertex AI ${modelName} system/user 調用]:`, errorDetail);
    throw error instanceof Error ? error : new Error(errorDetail);
  }
}

/** Vertex 高档文本（缺省领域 vertexProText → gemini-4-neon，或调用方指定 / 環境覆寫）純 user 文本；與 **`op=geminiScript`** 同 REST 路徑。 */
export async function callGemini3_1_Pro(prompt: string, opts?: CallGemini31ProOptions): Promise<string> {
  const modelName = String(opts?.modelName || "").trim() || resolveVertexGemini31ProModelId();
  try {
    return await vertexGemini31ProRestGenerateContent({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        maxOutputTokens: maxOutputTokensFor(modelName, opts),
        ...samplingFor(modelName, opts),
        thinkingConfig: { includeThoughts: false, thinkingLevel: "HIGH" },
      },
    }, modelName);
  } catch (error: unknown) {
    const errorDetail = error instanceof Error ? error.message : String(error);
    console.error(`[Vertex AI ${modelName} 崩潰]:`, errorDetail);
    throw error instanceof Error ? error : new Error(errorDetail);
  }
}
