/**
 * 一般画布视频任务 · 上游调用永久证据（站长 2026-12-21 裁定补存；倉庫规则第 5 条）。
 *
 * 此前只有 MV 镜头（canvasMusicMvShotEvidence）与代码动画存回执，一般画布视频任务的上游
 * request / 原始 JSON / 解析后 JSON 都没留。这里不逐个改各家供应商模块，而是在任务推进
 * （advanceTask）期间用 AsyncLocalStorage 标记「当前在跑哪个任务」，并给全局 fetch 包一层：
 * 只要在任务上下文里打到上游，就**每次调用**分别永久保存三份 JSON：
 *
 *   canvas-video-evidence/<userId>/<taskId>/<时间>-<随机>-<供应商>-<方法>-request.json
 *   canvas-video-evidence/<userId>/<taskId>/<时间>-<随机>-<供应商>-<方法>-raw.json
 *   canvas-video-evidence/<userId>/<taskId>/<时间>-<随机>-<供应商>-<方法>-parsed.json
 *
 * 纪律（product-guardrails §视频/模型 JSON 永久证据）：
 * - 建单类请求（POST/PUT/PATCH/DELETE）在**发出前**先落 request；原始回包在交给调用方解析**之前**落 raw，
 *   解析件另存 parsed，不覆盖原始对象。
 * - 失败、拒收（4xx/5xx）、重试（每次调用名字都不同）、中止 / 网络断（raw 记错误）都留；
 *   对象用 ifGenerationMatch=0 条件创建，同名不覆盖；本模块没有任何删除路径。
 * - 不截断、不采样：回包全文原样保存。
 * - 不存凭证：请求头一律不落（Authorization 等）；URL 查询参数里像 key / token / signature 的值打码；
 *   请求体里同名字段打码。
 * - 只录上游 API：GET 回来的媒体（mp4 等非 JSON/文本）不录；GCS / 谷歌鉴权 / 元数据服务不录；
 *   证据自身的写入在上下文之外执行，不会递归。
 * - 落盘失败只记日志、不阻断付费任务（与 MV 镜头证据同口径；阻断会把已扣费任务推进未知态）。
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, randomBytes } from "node:crypto";

export type CanvasVideoEvidenceContext = { userId: number | string; taskId: string };

export type CanvasVideoEvidenceObject = { objectName: string; bytes: number; sha256: string };

export type CanvasVideoEvidenceDeps = {
  bucket: () => string;
  upload: (input: { bucket: string; objectName: string; buffer: Buffer; contentType: string }) => Promise<unknown>;
  now: () => Date;
};

const storage = new AsyncLocalStorage<CanvasVideoEvidenceContext>();
const WRAPPED = "__mvstudioproCanvasVideoEvidenceFetch" as const;

let depsOverride: CanvasVideoEvidenceDeps | null = null;

async function realDeps(): Promise<CanvasVideoEvidenceDeps> {
  const { getGcsBucketName, uploadBufferToGcsIfAbsent } = await import("./gcs.js");
  return {
    bucket: getGcsBucketName,
    upload: ({ bucket, objectName, buffer, contentType }) =>
      uploadBufferToGcsIfAbsent({ bucket, objectName, buffer, contentType }),
    now: () => new Date(),
  };
}

/** 测试注入；传 null 恢复真实依赖 */
export function setCanvasVideoEvidenceDepsForTest(deps: CanvasVideoEvidenceDeps | null): void {
  depsOverride = deps;
}

export function canvasVideoEvidencePrefix(userId: number | string, taskId: string): string {
  if (!/^[0-9]+$/.test(String(userId))) throw new Error("账号无法确认，无法保存成片证据");
  const safeTask = String(taskId).replace(/[^A-Za-z0-9_.-]/g, "_").slice(0, 160);
  if (!safeTask) throw new Error("任务编号缺失，无法保存成片证据");
  return `canvas-video-evidence/${userId}/${safeTask}`;
}

export function currentCanvasVideoEvidenceContext(): CanvasVideoEvidenceContext | undefined {
  return storage.getStore();
}

/** 在任务上下文中执行：期间该任务打到上游的每次 fetch 都永久留证 */
export function runWithCanvasVideoEvidence<T>(ctx: CanvasVideoEvidenceContext, work: () => Promise<T>): Promise<T> {
  ensureCanvasVideoEvidenceFetch();
  return storage.run({ userId: ctx.userId, taskId: ctx.taskId }, work);
}

const SKIP_HOST_PATTERNS: RegExp[] = [
  /(^|\.)storage\.googleapis\.com$/i,
  /(^|\.)storage\.cloud\.google\.com$/i,
  /^oauth2\.googleapis\.com$/i,
  /^iamcredentials\.googleapis\.com$/i,
  /^sts\.googleapis\.com$/i,
  /^metadata\.google\.internal$/i,
  /^169\.254\.169\.254$/,
  /^localhost$/i,
  /^127\.0\.0\.1$/,
  /^\[::1\]$/,
];

const SECRET_KEY_RE = /(api[-_]?key|apikey|token|secret|password|passwd|signature|sig|credential|authorization|auth|x-goog-signature|x-amz-signature|x-goog-credential|x-amz-credential)/i;

export function canvasVideoEvidenceProvider(host: string): string {
  const h = host.toLowerCase();
  if (h.includes("evolink")) return "evolink";
  if (h.includes("wavespeed")) return "wavespeed";
  if (h.includes("openrouter")) return "openrouter";
  if (h.includes("byteplus") || h.includes("volces") || h.includes("ark.")) return "byteplus";
  if (h.includes("dashscope") || h.includes("aliyun") || h.includes("alibabacloud")) return "bailian";
  if (h.includes("minimax")) return "minimax";
  return h.replace(/[^a-z0-9]+/g, "_").slice(0, 40) || "upstream";
}

export function shouldRecordCanvasVideoUpstream(url: URL): boolean {
  if (url.protocol !== "https:" && url.protocol !== "http:") return false;
  return !SKIP_HOST_PATTERNS.some((re) => re.test(url.hostname));
}

/** URL 查询参数里疑似凭证的值打码；其余原样保留（签名素材 URL 的签名也打码） */
export function redactCanvasVideoEvidenceUrl(raw: string): string {
  try {
    const url = new URL(raw);
    for (const key of Array.from(url.searchParams.keys())) {
      if (SECRET_KEY_RE.test(key)) url.searchParams.set(key, "[redacted]");
    }
    url.username = url.username ? "[redacted]" : "";
    url.password = url.password ? "[redacted]" : "";
    return url.toString();
  } catch {
    return String(raw).slice(0, 2048);
  }
}

/** 请求体 JSON 中键名疑似凭证的字段打码（递归）；不动其他内容 */
export function redactCanvasVideoEvidenceValue(value: unknown, depth = 0): unknown {
  if (depth > 40) return value;
  if (Array.isArray(value)) return value.map((v) => redactCanvasVideoEvidenceValue(v, depth + 1));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SECRET_KEY_RE.test(k) && (typeof v === "string" || typeof v === "number")
        ? "[redacted]"
        : redactCanvasVideoEvidenceValue(v, depth + 1);
    }
    return out;
  }
  if (typeof value === "string" && /^https?:\/\//i.test(value)) return redactCanvasVideoEvidenceUrl(value);
  return value;
}

function describeRequestBody(body: unknown): { bodyText?: string; bodyJson?: unknown; bodyKind: string; bodyBytes?: number } {
  if (body == null) return { bodyKind: "none" };
  if (typeof body === "string") {
    try {
      return { bodyKind: "json", bodyJson: redactCanvasVideoEvidenceValue(JSON.parse(body)), bodyBytes: Buffer.byteLength(body) };
    } catch {
      return { bodyKind: "text", bodyText: body, bodyBytes: Buffer.byteLength(body) };
    }
  }
  if (body instanceof URLSearchParams) {
    const entries: Record<string, string> = {};
    body.forEach((v, k) => {
      entries[k] = SECRET_KEY_RE.test(k) ? "[redacted]" : v;
    });
    return { bodyKind: "form-urlencoded", bodyJson: entries };
  }
  if (typeof Buffer !== "undefined" && Buffer.isBuffer(body)) return { bodyKind: "binary", bodyBytes: body.length };
  if (body instanceof ArrayBuffer) return { bodyKind: "binary", bodyBytes: body.byteLength };
  if (ArrayBuffer.isView(body)) return { bodyKind: "binary", bodyBytes: body.byteLength };
  if (typeof FormData !== "undefined" && body instanceof FormData) {
    const fields: Record<string, string> = {};
    body.forEach((v, k) => {
      fields[k] = typeof v === "string" ? (SECRET_KEY_RE.test(k) ? "[redacted]" : v) : `[file ${(v as Blob).size} bytes]`;
    });
    return { bodyKind: "multipart", bodyJson: fields };
  }
  return { bodyKind: typeof body === "object" ? "stream" : typeof body };
}

function isTextualContentType(contentType: string): boolean {
  const ct = contentType.toLowerCase();
  return !ct || ct.includes("json") || ct.startsWith("text/") || ct.includes("xml") || ct.includes("javascript");
}

function stamp(now: Date): string {
  return now.toISOString().replace(/[-:]/g, "").replace(/\.(\d{3})Z$/, "$1Z");
}

async function writeEvidence(name: string, value: unknown): Promise<CanvasVideoEvidenceObject | null> {
  // 证据写入必须跳出任务上下文，否则 GCS 上传自身也会被录（虽有 host 跳过，这里再加一道）
  return storage.exit(async () => {
    try {
      const deps = depsOverride ?? (await realDeps());
      const bucket = deps.bucket();
      const buffer = Buffer.from(JSON.stringify(value));
      await deps.upload({ bucket, objectName: name, buffer, contentType: "application/json" });
      return { objectName: name, bytes: buffer.length, sha256: createHash("sha256").update(buffer).digest("hex") };
    } catch (error) {
      console.error(`[canvasVideoEvidence] 证据落盘失败 · ${name} · ${error instanceof Error ? error.message : String(error)}`);
      return null;
    }
  });
}

function resolveRequestParts(input: RequestInfo | URL, init?: RequestInit): { url: string; method: string; body: unknown } {
  if (typeof input === "string" || input instanceof URL) {
    return { url: String(input), method: String(init?.method || "GET").toUpperCase(), body: init?.body };
  }
  const req = input as Request;
  return { url: req.url, method: String(init?.method || req.method || "GET").toUpperCase(), body: init?.body };
}

/** 给全局 fetch 包一层（幂等；测试 stub 了 fetch 时也会把 stub 包进来） */
export function ensureCanvasVideoEvidenceFetch(): void {
  const current = globalThis.fetch as (typeof fetch & { [WRAPPED]?: boolean }) | undefined;
  if (typeof current !== "function" || current[WRAPPED]) return;
  const original = current;
  const wrapped = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const ctx = storage.getStore();
    if (!ctx) return original(input, init);
    let parts: { url: string; method: string; body: unknown };
    let parsedUrl: URL;
    try {
      parts = resolveRequestParts(input, init);
      parsedUrl = new URL(parts.url);
    } catch {
      return original(input, init);
    }
    if (!shouldRecordCanvasVideoUpstream(parsedUrl)) return original(input, init);

    let prefix: string;
    try {
      prefix = canvasVideoEvidencePrefix(ctx.userId, ctx.taskId);
    } catch (error) {
      console.error(`[canvasVideoEvidence] ${error instanceof Error ? error.message : String(error)}`);
      return original(input, init);
    }
    const deps = depsOverride;
    const startedAt = deps ? deps.now() : new Date();
    const provider = canvasVideoEvidenceProvider(parsedUrl.hostname);
    const callId = `${stamp(startedAt)}-${randomBytes(4).toString("hex")}-${provider}-${parts.method.toLowerCase()}`;
    const base = `${prefix}/${callId}`;
    const requestRecord = {
      taskId: ctx.taskId,
      userId: Number(ctx.userId),
      callId,
      provider,
      method: parts.method,
      url: redactCanvasVideoEvidenceUrl(parts.url),
      ...describeRequestBody(parts.body),
      startedAt: startedAt.toISOString(),
    };
    const isCreate = parts.method !== "GET" && parts.method !== "HEAD";
    let requestWritten = false;
    if (isCreate) {
      // 建单类：发出前先落 request（发出后崩溃 / 中止也有据可查）
      await writeEvidence(`${base}-request.json`, requestRecord);
      requestWritten = true;
    }

    let response: Response;
    try {
      response = await original(input, init);
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      const aborted = err.name === "AbortError" || err.name === "TimeoutError";
      if (!requestWritten) await writeEvidence(`${base}-request.json`, requestRecord);
      const failure = {
        taskId: ctx.taskId,
        callId,
        provider,
        outcome: aborted ? "aborted" : "network_error",
        errorName: err.name,
        errorMessage: err.message.slice(0, 2000),
        finishedAt: new Date().toISOString(),
      };
      await writeEvidence(`${base}-raw.json`, failure);
      await writeEvidence(`${base}-parsed.json`, { ...failure, response: null });
      throw error;
    }

    const contentType = String(response.headers.get("content-type") || "");
    if (!isTextualContentType(contentType)) {
      // 媒体下载（mp4 等）不是 JSON 证据：GET 不录；建单类只记元数据，不读二进制
      if (isCreate) {
        const meta = {
          taskId: ctx.taskId, callId, provider, status: response.status, contentType,
          contentLength: response.headers.get("content-length"), bodySkipped: "non_textual_content_type",
          finishedAt: new Date().toISOString(),
        };
        await writeEvidence(`${base}-raw.json`, meta);
        await writeEvidence(`${base}-parsed.json`, { ...meta, response: null });
      }
      return response;
    }

    let rawBody = "";
    let readError: string | undefined;
    try {
      rawBody = await response.clone().text();
    } catch (error) {
      readError = error instanceof Error ? error.message : String(error);
    }
    if (!requestWritten) await writeEvidence(`${base}-request.json`, requestRecord);
    const finishedAt = new Date().toISOString();
    // 原始回包先落（不解析、不截断），再另存解析件
    await writeEvidence(`${base}-raw.json`, {
      taskId: ctx.taskId,
      callId,
      provider,
      status: response.status,
      contentType,
      body: rawBody,
      ...(readError ? { readError } : {}),
      finishedAt,
    });
    let parsed: unknown;
    try {
      parsed = rawBody ? JSON.parse(rawBody) : null;
    } catch {
      parsed = { invalidJson: true };
    }
    await writeEvidence(`${base}-parsed.json`, {
      taskId: ctx.taskId,
      callId,
      provider,
      status: response.status,
      response: parsed,
      finishedAt,
    });
    return response;
  }) as typeof fetch & { [WRAPPED]?: boolean };
  wrapped[WRAPPED] = true;
  globalThis.fetch = wrapped;
}
