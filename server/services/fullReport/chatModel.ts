import {
  callKnowledgeVertexHydrogen,
  KnowledgeHydrogenError,
  KNOWLEDGE_HYDROGEN_VERTEX_MODEL,
} from "../knowledgeVertexHydrogen";
import { GLM_54_EVOLINK_MODEL, isGlm54Model } from "../glmModels";

export type ChatPrompt = { system: string; payload: string };
export type ChatModels = {
  hydrogen: (p: ChatPrompt) => Promise<string>;
  glm: (p: ChatPrompt) => Promise<string>;
};
export class RefusedResponse extends Error {}

const timeoutMs = 45000;
const blocked =
  /safety|content[_ -]?filter|prohibited|sensitive|block(?:ed|list)|recitation|refus|harmful|policy|moderation|违规|风控|拒绝|安全策略/i;

// 只在服務端環境執行。禁用公開檢索，不記錄問題、模型原文或上游錯誤內容。
export const reportChatModels: ChatModels = {
  async hydrogen({ system, payload }) {
    if (!process.env.FLY_APP_NAME) throw Error("问答仅在服务端开放");
    const answer = await callKnowledgeVertexHydrogen({
      model: KNOWLEDGE_HYDROGEN_VERTEX_MODEL,
      grounded: false,
      thinkingLevel: "LOW",
      temperature: 0.2,
      maxOutputTokens: 2048,
      responseMimeType: "application/json",
      systemInstruction: system,
      contents: [{ role: "user", parts: [{ text: payload }] }],
      timeoutMs,
    });
    const feedback = JSON.parse(answer.rawText).promptFeedback;
    if (feedback?.blockReason || blocked.test(answer.finishReason ?? ""))
      throw new RefusedResponse();
    if (
      answer.finishReason !== "STOP" ||
      !/^gemini-4-hydrogen(?:-\d+)?$/.test(answer.model)
    )
      throw Error("模型或结束状态不符");
    return answer.text;
  },
  async glm({ system, payload }) {
    if (!process.env.FLY_APP_NAME) throw Error("问答仅在服务端开放");
    const { getEvolinkApiKey } = await import("../gpt56CopywritingGateway");
    const key = getEvolinkApiKey();
    if (!key) throw Error("备用服务暂不可用");
    const response = await fetch("https://api.evolink.ai/v1/chat/completions", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: GLM_54_EVOLINK_MODEL,
        reasoning_effort: "low",
        max_tokens: 2048,
        stream: false,
        messages: [
          { role: "system", content: system },
          { role: "user", content: payload },
        ],
      }),
    });
    if (!response.ok) throw Error("备用服务暂不可用");
    const result = await response.json();
    const choice = result.choices?.[0];
    if (choice?.message?.refusal || blocked.test(choice?.finish_reason ?? ""))
      throw new RefusedResponse();
    if (
      result.error ||
      !isGlm54Model(result.model) ||
      choice?.finish_reason !== "stop" ||
      typeof choice.message?.content !== "string"
    )
      throw Error("备用模型或结束状态不符");
    return choice.message.content;
  },
};

export async function runChatModel(prompt: ChatPrompt, models: ChatModels) {
  try {
    return {
      provider: "hydrogen" as const,
      text: await models.hydrogen(prompt),
    };
  } catch (error) {
    if (!(error instanceof KnowledgeHydrogenError)) throw error;
    if (blocked.test(error.message)) throw new RefusedResponse();
    // 僅明確限流或伺服器失敗換一次。斷線、超時、空回、安全拒答及授權錯誤均不重購。
    if (
      !error.retryable ||
      !(error.status === 429 || (error.status >= 500 && error.status < 600))
    )
      throw error;
    return { provider: "glm-5.4" as const, text: await models.glm(prompt) };
  }
}
