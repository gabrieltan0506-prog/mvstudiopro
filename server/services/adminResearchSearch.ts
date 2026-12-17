/**
 * 站长调研检索（2026-12-17 站长令：联网搜索一律调用 Gemini Hydrogen，用 Vertex 的免费检索额度）。
 *
 * 自由提问 → Hydrogen@Vertex + Google 搜索接地 → 文字结论、模型实际发出的检索词、带回的网页来源。
 * 此前 Hydrogen 的联网检索只绑在图文知识手册的联网核实链里，没有可以自由提问的入口。
 *
 * - 只打 Hydrogen：不走 Neon / Carbon 贵档兜底，也不换通道；失败如实落档并报失败。
 * - 原始回包先落档再解析：request.json → raw.json（上游原文，任何状态码）→ parsed.json 或 error.json。
 *   四类对象互不覆盖，本服务不提供删除。
 * - 后台执行、前台轮询：思考加检索常超过一分钟，不占住请求连接；发起即返回编号。
 * - 进程重启会丢掉在途任务：请求记录在、结果不在且已超过时限的，轮询报 lost，由发起方重新提问。
 */
import { randomUUID } from "node:crypto";
import {
  callKnowledgeVertexHydrogen,
  knowledgeHydrogenConfigured,
  knowledgeHydrogenRealDeps,
  KnowledgeHydrogenError,
  KNOWLEDGE_HYDROGEN_VERTEX_MODEL,
  type KnowledgeHydrogenRequest,
  type KnowledgeHydrogenResult,
  type KnowledgeHydrogenSource,
} from "./knowledgeVertexHydrogen.js";

export const ADMIN_RESEARCH_PREFIX = "admin-research" as const;
/** ars_<UTC 年月日>_<12 位十六进制>：日期只为翻档方便，不参与鉴权。 */
export const ADMIN_RESEARCH_ID_PATTERN = /^ars_\d{8}_[0-9a-f]{12}$/;
/** 同时在途上限：单机双核，另要给正式业务留并发；超过即拒绝，由发起方排队。 */
export const ADMIN_RESEARCH_MAX_IN_FLIGHT = 6;
export const ADMIN_RESEARCH_TIMEOUT_MS = 8 * 60_000;
/** 请求记录在、结果不在，且超过这个时长：判定任务已随进程丢失。 */
export const ADMIN_RESEARCH_STALE_MS = ADMIN_RESEARCH_TIMEOUT_MS + 2 * 60_000;
export const ADMIN_RESEARCH_MAX_OUTPUT_TOKENS = 32_768;
export const ADMIN_RESEARCH_QUESTION_MAX_CHARS = 12_000;
export const ADMIN_RESEARCH_HINT_MAX_CHARS = 4_000;

export const ADMIN_RESEARCH_SYSTEM = `你是站长的调研检索助手。必须先用 Google 搜索取得真实网页资料，再作答；不凭记忆补数字。
要求：
1. 先给结论，再分点列事实。每个数字、价格、日期、政策都写明出处（机构或网站名）和资料日期；查不到就写「未查到」，不估算，不编造链接。
2. 同一问题有互相矛盾的说法时并列写出，并说明各自来源。优先官方定价页、平台公告、监管机构、上市公司文件与有署名的行业报道。
3. 只回答所问范围；用提问所用的语言作答。`;

export type AdminResearchThinkingLevel = "LOW" | "MEDIUM" | "HIGH";
export type AdminResearchInput = { question: string; systemHint?: string; thinkingLevel?: AdminResearchThinkingLevel };
export type AdminResearchObjectKind = "request" | "raw" | "parsed" | "error";

export type AdminResearchRequestRecord = {
  id: string;
  userId: number;
  question: string;
  systemHint?: string;
  thinkingLevel: AdminResearchThinkingLevel;
  model: string;
  startedAt: string;
};
export type AdminResearchParsedRecord = {
  id: string;
  model: string;
  finishReason?: string;
  usage: KnowledgeHydrogenResult["usage"];
  searchQueries: string[];
  sources: KnowledgeHydrogenSource[];
  text: string;
  startedAt: string;
  finishedAt: string;
};
export type AdminResearchErrorRecord = {
  id: string;
  reason: string;
  /** 上游 HTTP 状态码；请求没发出去或不是上游错误时为 0。 */
  httpStatus: number;
  retryable: boolean;
  startedAt: string;
  failedAt: string;
};

export type AdminResearchStatus =
  | { status: "running"; id: string; startedAt: string }
  | ({ status: "done" } & AdminResearchParsedRecord)
  | ({ status: "failed" } & AdminResearchErrorRecord)
  | { status: "lost"; id: string; startedAt: string };

export type AdminResearchErrorCode = "NOT_CONFIGURED" | "BUSY" | "BAD_INPUT";
export class AdminResearchError extends Error {
  constructor(
    readonly code: AdminResearchErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "AdminResearchError";
  }
}

export type AdminResearchDeps = {
  configured(): boolean;
  save(name: string, value: unknown): Promise<void>;
  /** 对象不存在返回 null；其他读取错误原样抛出。 */
  read(name: string): Promise<unknown | null>;
  /** onRaw：拿到上游回包原文（任何状态码）之后、解析之前调用；它抛错即视为本次调用失败。 */
  call(
    request: KnowledgeHydrogenRequest,
    onRaw: (raw: { status: number; text: string }) => Promise<void>,
  ): Promise<KnowledgeHydrogenResult>;
  now(): Date;
  newId(): string;
  log(message: string): void;
};

export function adminResearchObjectName(id: string, kind: AdminResearchObjectKind): string {
  if (!ADMIN_RESEARCH_ID_PATTERN.test(id)) throw new AdminResearchError("BAD_INPUT", "调研编号格式不对");
  return `${ADMIN_RESEARCH_PREFIX}/${id}/${kind}.json`;
}

export function newAdminResearchId(now: Date, random: string = randomUUID()): string {
  const day = now.toISOString().slice(0, 10).replace(/-/g, "");
  return `ars_${day}_${random.replace(/[^0-9a-f]/gi, "").toLowerCase().slice(0, 12).padEnd(12, "0")}`;
}

export function buildAdminResearchRequest(record: Pick<AdminResearchRequestRecord, "question" | "systemHint" | "thinkingLevel">): KnowledgeHydrogenRequest {
  return {
    systemInstruction: [ADMIN_RESEARCH_SYSTEM, record.systemHint].filter(Boolean).join("\n\n"),
    contents: [{ role: "user", parts: [{ text: record.question }] }],
    grounded: true,
    thinkingLevel: record.thinkingLevel,
    maxOutputTokens: ADMIN_RESEARCH_MAX_OUTPUT_TOKENS,
    timeoutMs: ADMIN_RESEARCH_TIMEOUT_MS,
    // 明确指定：不随 Gemini 链的型号顺序变化，也不落到更贵的型号。
    model: KNOWLEDGE_HYDROGEN_VERTEX_MODEL,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function createAdminResearchService(deps: AdminResearchDeps) {
  /** 本进程在途任务：既是并发计数，也让轮询在任务未落档前不必读存储。 */
  const pending = new Map<string, { startedAt: string; settled: Promise<void> }>();

  async function run(record: AdminResearchRequestRecord): Promise<void> {
    const { id, startedAt } = record;
    try {
      const result = await deps.call(buildAdminResearchRequest(record), async raw => {
        await deps.save(adminResearchObjectName(id, "raw"), {
          id,
          model: record.model,
          httpStatus: raw.status,
          receivedAt: deps.now().toISOString(),
          text: raw.text,
        });
      });
      const parsed: AdminResearchParsedRecord = {
        id,
        model: result.model,
        ...(result.finishReason ? { finishReason: result.finishReason } : {}),
        usage: result.usage,
        searchQueries: result.searchQueries,
        sources: result.sources,
        text: result.text,
        startedAt,
        finishedAt: deps.now().toISOString(),
      };
      await deps.save(adminResearchObjectName(id, "parsed"), parsed);
    } catch (error) {
      const failure: AdminResearchErrorRecord = {
        id,
        reason: String((error as Error)?.message || error).slice(0, 500),
        httpStatus: error instanceof KnowledgeHydrogenError ? error.status : 0,
        retryable: error instanceof KnowledgeHydrogenError ? error.retryable : false,
        startedAt,
        failedAt: deps.now().toISOString(),
      };
      try {
        await deps.save(adminResearchObjectName(id, "error"), failure);
      } catch (saveError) {
        // 连失败记录都写不进：轮询会在时限后报 lost，这里只留日志。
        deps.log(`[adminResearch] ${id} 失败记录落档失败：${String((saveError as Error)?.message || saveError).slice(0, 200)}；原失败：${failure.reason}`);
      }
    }
  }

  async function start(user: { id: number }, input: AdminResearchInput): Promise<{ id: string; startedAt: string }> {
    const question = String(input.question ?? "").trim();
    const systemHint = String(input.systemHint ?? "").trim();
    if (question.length < 4 || question.length > ADMIN_RESEARCH_QUESTION_MAX_CHARS) {
      throw new AdminResearchError("BAD_INPUT", `提问须在 4 到 ${ADMIN_RESEARCH_QUESTION_MAX_CHARS} 字之间`);
    }
    if (systemHint.length > ADMIN_RESEARCH_HINT_MAX_CHARS) {
      throw new AdminResearchError("BAD_INPUT", `补充要求不超过 ${ADMIN_RESEARCH_HINT_MAX_CHARS} 字`);
    }
    if (!deps.configured()) throw new AdminResearchError("NOT_CONFIGURED", "联网检索通道未配置");
    if (pending.size >= ADMIN_RESEARCH_MAX_IN_FLIGHT) {
      throw new AdminResearchError("BUSY", `同时进行的调研检索已达 ${ADMIN_RESEARCH_MAX_IN_FLIGHT} 个，请等其中一个完成再发`);
    }
    const id = deps.newId();
    const startedAt = deps.now().toISOString();
    const record: AdminResearchRequestRecord = {
      id,
      userId: user.id,
      question,
      ...(systemHint ? { systemHint } : {}),
      thinkingLevel: input.thinkingLevel ?? "HIGH",
      model: KNOWLEDGE_HYDROGEN_VERTEX_MODEL,
      startedAt,
    };
    // 先占位再落档：两步之间有 await，后占位会让并发请求越过上限。
    let release!: () => void;
    const settled = new Promise<void>(resolve => { release = resolve; });
    pending.set(id, { startedAt, settled });
    try {
      await deps.save(adminResearchObjectName(id, "request"), record);
    } catch (error) {
      pending.delete(id);
      release();
      throw error;
    }
    // 后台执行，不等待：run 内部已落档所有失败，不会留下未处理的拒绝。
    void run(record).finally(() => {
      pending.delete(id);
      release();
    });
    return { id, startedAt };
  }

  async function get(id: string): Promise<AdminResearchStatus | null> {
    const inFlight = pending.get(id);
    if (inFlight) return { status: "running", id, startedAt: inFlight.startedAt };
    const parsed = await deps.read(adminResearchObjectName(id, "parsed"));
    if (isRecord(parsed)) return { status: "done", ...(parsed as AdminResearchParsedRecord) };
    const failure = await deps.read(adminResearchObjectName(id, "error"));
    if (isRecord(failure)) return { status: "failed", ...(failure as AdminResearchErrorRecord) };
    const request = await deps.read(adminResearchObjectName(id, "request"));
    if (!isRecord(request)) return null;
    const startedAt = String(request.startedAt || "");
    const age = deps.now().getTime() - Date.parse(startedAt);
    // 请求在、结果不在：本进程又没有这个任务。时限内可能是另一次部署刚接手前的空档，过了时限即判丢失。
    return Number.isFinite(age) && age <= ADMIN_RESEARCH_STALE_MS ? { status: "running", id, startedAt } : { status: "lost", id, startedAt };
  }

  return {
    start,
    get,
    inFlight: () => pending.size,
    /** 等某个在途任务落档完成（测试与收尾用）；不在途时立即返回。 */
    settled: (id: string) => pending.get(id)?.settled ?? Promise.resolve(),
  };
}

const realDeps = (): AdminResearchDeps => ({
  configured: () => knowledgeHydrogenConfigured(),
  save: async (name, value) => {
    const { uploadBufferToGcs } = await import("./gcs");
    await uploadBufferToGcs({ objectName: name, buffer: Buffer.from(JSON.stringify(value)), contentType: "application/json" });
  },
  read: async name => {
    const { downloadGcsObjectVersioned, getGcsBucketName } = await import("./gcs");
    try {
      return JSON.parse((await downloadGcsObjectVersioned({ gcsUri: `gs://${getGcsBucketName()}/${name}` })).buffer.toString("utf8"));
    } catch (error) {
      if (error instanceof Error && error.message === "gcs_stat_failed:404") return null;
      throw error;
    }
  },
  call: (request, onRaw) => {
    const base = knowledgeHydrogenRealDeps();
    return callKnowledgeVertexHydrogen(request, {
      ...base,
      fetch: async (...args) => {
        const response = await base.fetch(...args);
        // 解析之前先把上游原文交出去落档；clone 后原响应仍可被调用函数读取。
        await onRaw({ status: response.status, text: await response.clone().text() });
        return response;
      },
    });
  },
  now: () => new Date(),
  newId: () => newAdminResearchId(new Date()),
  log: message => console.warn(message),
});

let service: ReturnType<typeof createAdminResearchService> | undefined;
/** 进程内单例：并发上限与在途表都挂在它上面。 */
export function adminResearchService(): ReturnType<typeof createAdminResearchService> {
  service ??= createAdminResearchService(realDeps());
  return service;
}
