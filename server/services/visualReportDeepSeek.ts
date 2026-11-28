import { randomUUID, createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { backupManhuaGlmEvidence } from "./manhuaGlmEvidenceBackup";
import { uploadBufferToGcs } from "./gcs";
import { OPENROUTER_DEEPSEEK_V41_FLASH_1017_MODEL } from "./openrouterDeepSeekV41Flash";
import {
  countGatewayCalls,
  parseVisualReportJson,
  summarizeGatewayTrace,
  VisualReportAttemptsError,
  type VisualReportLlmResult,
  type VisualReportAttemptTrace,
} from "./visualReportLlm";

export const VISUAL_REPORT_MODEL = OPENROUTER_DEEPSEEK_V41_FLASH_1017_MODEL;
const MAX_ATTEMPTS = 3;
/** 首次尝试开始后超过该时长不再发起新尝试（任务墙钟 15 分钟，见 jobs/runner.ts） */
const RETRY_BUDGET_MS = 8 * 60_000;
const RETRYABLE_PARSE_PREFIXES = ["报表内容不完整", "报表空壳", "上游返回空内容", "解析结果不是 JSON 对象", "上游网关非 JSON"];

/** 标记可重试的瞬时失败或写坏的稿件 */
function retryable(error: unknown): Error {
  const err = error instanceof Error ? error : new Error(String(error));
  (err as Error & { visualReportRetryable?: boolean }).visualReportRetryable = true;
  return err;
}
const isRetryable = (error: unknown) => Boolean((error as { visualReportRetryable?: boolean } | null)?.visualReportRetryable);

/**
 * 趋势图固定1017同一模型、同一路由，最多三次尝试；解析时先做确定性修补，再按原合同校验。
 * 只对网络/429/5xx/输出截断或未完整结束/JSON 损坏/合同空壳重试；缺配置、取消、其他4xx、内容安全拒绝、型号不符、留证失败不重试。
 * 不跨模型兜底；每次尝试的请求、原始响应与解析结果分别永久留证。最终失败交回原任务退款。
 */
export async function runVisualReportDeepSeek(params: {
  evidenceIdentity?: { userId: number; requestId: string };
  reportContract: Parameters<typeof parseVisualReportJson>[1];
  systemPrompt: string; userPrompt: string; maxTokens: number; abortSignal?: AbortSignal;
  /** 测试注入：时钟与退避等待 */
  now?: () => number;
  sleepMs?: (ms: number) => Promise<void>;
}): Promise<VisualReportLlmResult> {
  const attempts: VisualReportAttemptTrace[] = [];
  const key = String(process.env.OPENROUTER_API_KEY || "").trim();
  const redact = (message: string) => (key ? message.split(key).join("[REDACTED]") : message);
  const fail = (error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    return new VisualReportAttemptsError(redact(message), attempts, Boolean(params.abortSignal?.aborted));
  };
  if (!key) throw fail(new Error("趋势分析通道暂不可用"));
  const now = params.now ?? Date.now;
  const sleep = params.sleepMs ?? ((ms: number) => new Promise<void>((resolve) => {
    const onAbort = () => { clearTimeout(t); resolve(); };
    const t = setTimeout(() => { params.abortSignal?.removeEventListener("abort", onAbort); resolve(); }, ms);
    params.abortSignal?.addEventListener("abort", onAbort, { once: true });
  }));
  const evidenceId = randomUUID();
  const prefix = `platform-trend-evidence/${params.evidenceIdentity?.userId ?? "internal"}/${evidenceId}`;
  const persist = async (attempt: number, name: string, value: unknown) => {
    const buffer = Buffer.from(JSON.stringify(value).split(key).join("[REDACTED]"));
    // 第1次沿用原对象名；第N次写入 attempt-N/ 子目录，绝不覆盖前次证据。
    const objectName = attempt === 1 ? `${prefix}/${name}.json` : `${prefix}/attempt-${attempt}/${name}.json`;
    const digest = { objectName, bytes: buffer.length, sha256: createHash("sha256").update(buffer).digest("hex") };
    try {
      const saved = await uploadBufferToGcs({ objectName, buffer, contentType: "application/json", signal: AbortSignal.timeout(120_000) });
      return { ...digest, gcsUri: saved.gcsUri };
    } catch {
      // 只允许真实持久卷兜底；rig的临时/data目录不能冒充永久证据。
      const mounts = await readFile("/proc/self/mountinfo", "utf8");
      if (!mounts.split("\n").some(row => row.split(" ")[4] === "/data")) throw Error("趋势分析证据保存失败");
      await backupManhuaGlmEvidence(objectName, buffer, "/data/growth/platform-trend-evidence");
      return { ...digest, storage: "website_data" };
    }
  };
  const request = { model: VISUAL_REPORT_MODEL, messages: [{ role: "system", content: params.systemPrompt }, { role: "user", content: params.userPrompt }],
    temperature: 0.8, reasoning: { effort: "high" }, max_tokens: Math.min(65536, Math.max(32768, params.maxTokens)), response_format: { type: "json_object" } };

  const runOnce = async (attempt: number): Promise<VisualReportLlmResult> => {
    params.abortSignal?.throwIfAborted();
    await persist(attempt, "request", { identity: params.evidenceIdentity, evidenceId, attempt, request });
    params.abortSignal?.throwIfAborted();
    const trace = { attempt, engine: "openrouter_deepseek" as const, modelName: VISUAL_REPORT_MODEL,
      gatewayTrace: [{ gateway: "openrouter", model: VISUAL_REPORT_MODEL, outcome: "started" }] };
    attempts.push(trace);
    const signal = params.abortSignal ? AbortSignal.any([params.abortSignal, AbortSignal.timeout(240_000)]) : AbortSignal.timeout(240_000);
    let status: number;
    let ok: boolean;
    let responseText: string;
    try {
      const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, signal,
        body: JSON.stringify(request),
      });
      status = response.status;
      ok = response.ok;
      // 上游错误正文可能包含内部信息，不返回给界面或打印凭证。
      responseText = await response.text();
    } catch (error) {
      throw retryable(error);
    }
    const rawReceipt = await persist(attempt, "response.raw", { status, body: responseText });
    if (!ok) {
      const err = new Error(`趋势分析通道 HTTP ${status}`);
      throw status === 429 || status >= 500 ? retryable(err) : err;
    }
    let body: any;
    try { body = JSON.parse(responseText); } catch (error) { throw retryable(error); }
    const choice = body?.choices?.[0];
    if (choice?.finish_reason !== "stop") {
      const unfinished = new Error(choice?.finish_reason === "length" ? "趋势分析输出被截断" : "趋势分析未完整结束");
      // 内容安全拒绝重打也不会通过：不重试，直接交回原任务退款。
      throw choice?.finish_reason === "content_filter" ? unfinished : retryable(unfinished);
    }
    if (body.model !== VISUAL_REPORT_MODEL) throw new Error("趋势分析模型版本与请求不一致");
    let parsedResult: ReturnType<typeof parseVisualReportJson>;
    try {
      parsedResult = parseVisualReportJson(choice?.message?.content, params.reportContract);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (error instanceof SyntaxError || RETRYABLE_PARSE_PREFIXES.some((p) => message.startsWith(p))) throw retryable(error);
      throw error;
    }
    const { parsed, rawBody, repairs } = parsedResult;
    await persist(attempt, "response.parsed", { rawReceipt, repairs, parsed });
    trace.gatewayTrace[0].outcome = "ok";
    return { parsed, rawBody, engine: "openrouter_deepseek", modelName: VISUAL_REPORT_MODEL, attempt,
      finishReason: "stop", promptTokens: body.usage?.prompt_tokens ?? null, completionTokens: body.usage?.completion_tokens ?? null,
      upstreamModel: body.model, upstreamProvider: body.provider ?? null, gateway: "openrouter",
      gatewayAttemptsPerformed: countGatewayCalls(attempts), gatewayTraceSummary: summarizeGatewayTrace(attempts) };
  };

  const startedAt = now();
  const budgetLeft = () => !params.abortSignal?.aborted && now() - startedAt <= RETRY_BUDGET_MS;
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await runOnce(attempt);
    } catch (error) {
      const current = attempts[attempts.length - 1];
      if (current?.attempt === attempt && current.gatewayTrace?.[0]?.outcome === "started") current.gatewayTrace[0].outcome = "failed";
      if (!isRetryable(error) || attempt >= MAX_ATTEMPTS || !budgetLeft()) throw fail(error);
      console.warn(`[generateVisualReport] 第 ${attempt}/${MAX_ATTEMPTS} 次失败，同模型重试: ${redact(error instanceof Error ? error.message : String(error)).slice(0, 240)}`);
      await sleep(400 * attempt);
      if (!budgetLeft()) throw fail(error);
    }
  }
}
