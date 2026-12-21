/**
 * 3D 世界（Atlas）上游调用永久证据（倉庫规则第 5 条 + product-guardrails §视频/模型 JSON 永久证据）。
 *
 * 每次上游调用（建资产、四步建任务、每次轮询、换读链）分别永久保存三份 JSON：
 *   manhua-world-evidence/<userId>/<taskId>/<step>/<时间>-<随机>-<kind>-request.json   发出前落（不含任何请求头 / 钥匙）
 *   manhua-world-evidence/<userId>/<taskId>/<step>/<时间>-<随机>-<kind>-raw.json       回包全文，解析前落（网络断记错误）
 *   manhua-world-evidence/<userId>/<taskId>/<step>/<时间>-<随机>-<kind>-parsed.json    我们解析后的结果，另存不覆盖
 * 对象以 ifGenerationMatch=0 条件创建（同名不覆盖）；本模块没有任何删除路径；不截断、不采样。
 * 签名读链里的 X-Goog-Signature 等查询参数打码后再落（请求体里的 url 字段）。
 * 落盘失败只记日志、不阻断付费任务（阻断会把已付费任务推进未知态）。
 */
import { createHash, randomBytes } from "node:crypto";
import type { AtlasCallEvidence } from "./worldlabsAtlas.js";

export type ManhuaWorldEvidenceWrite = (objectName: string, value: unknown) => Promise<void>;

export const MANHUA_WORLD_EVIDENCE_ROOT = "manhua-world-evidence";

export function manhuaWorldEvidencePrefix(userId: number | string, taskId: string): string {
  if (!/^[0-9]+$/.test(String(userId))) throw new Error("manhua_world_evidence_bad_user");
  const safeTask = String(taskId).replace(/[^A-Za-z0-9_.-]/g, "_").slice(0, 120);
  if (!safeTask) throw new Error("manhua_world_evidence_bad_task");
  return `${MANHUA_WORLD_EVIDENCE_ROOT}/${userId}/${safeTask}`;
}

const SECRET_QUERY = /^(x-goog-signature|x-goog-credential|signature|sig|token|key|api[_-]?key|access[_-]?token)$/i;

/** 把签名链的敏感查询参数打码（只用于证据，不改真实请求） */
export function redactEvidenceUrl(url: string): string {
  try {
    const u = new URL(url);
    for (const k of Array.from(u.searchParams.keys())) if (SECRET_QUERY.test(k)) u.searchParams.set(k, "REDACTED");
    return u.toString();
  } catch {
    return url;
  }
}

function redactDeep(value: unknown, depth = 0): unknown {
  if (depth > 12) return value;
  if (typeof value === "string") return /^https?:\/\//i.test(value) ? redactEvidenceUrl(value) : value;
  if (Array.isArray(value)) return value.map((v) => redactDeep(v, depth + 1));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = /api[_-]?key|authorization|secret/i.test(k) ? "REDACTED" : redactDeep(v, depth + 1);
    return out;
  }
  return value;
}

export type ManhuaWorldCallEvidence = {
  call: AtlasCallEvidence;
  parsed: (value: unknown) => Promise<void>;
  baseName: string;
};

/** 一次上游调用一组三件，同一前缀配对 */
export function createManhuaWorldCallEvidence(
  ctx: { userId: number; taskId: string; step: string; kind: string },
  write: ManhuaWorldEvidenceWrite,
  now: () => Date = () => new Date(),
): ManhuaWorldCallEvidence {
  const prefix = manhuaWorldEvidencePrefix(ctx.userId, ctx.taskId);
  const step = String(ctx.step).replace(/[^A-Za-z0-9_-]/g, "_") || "step";
  const kind = String(ctx.kind).replace(/[^A-Za-z0-9_-]/g, "_") || "call";
  const stamp = now().toISOString().replace(/[:.]/g, "-");
  const baseName = `${prefix}/${step}/${stamp}-${randomBytes(4).toString("hex")}-${kind}`;
  const meta = { userId: ctx.userId, taskId: ctx.taskId, step: ctx.step, kind: ctx.kind };
  const safe = async (name: string, value: unknown) => {
    try {
      await write(name, value);
    } catch (error) {
      console.warn("[manhuaWorldEvidence] write failed", name, error instanceof Error ? error.message : String(error));
    }
  };
  return {
    baseName,
    call: {
      request: (r) => safe(`${baseName}-request.json`, { ...meta, provider: "atlas", ...r, body: redactDeep(r.body), recordedAt: now().toISOString() }),
      raw: (r) => safe(`${baseName}-raw.json`, { ...meta, provider: "atlas", ...r, recordedAt: now().toISOString() }),
    },
    parsed: (value) => safe(`${baseName}-parsed.json`, { ...meta, provider: "atlas", parsed: redactDeep(value), recordedAt: now().toISOString() }),
  };
}

/** 生产写入：GCS 条件创建（同名不覆盖） */
export async function writeManhuaWorldEvidenceToGcs(objectName: string, value: unknown): Promise<void> {
  const { getGcsBucketName, uploadBufferToGcsIfAbsent } = await import("./gcs.js");
  const buffer = Buffer.from(JSON.stringify(value));
  await uploadBufferToGcsIfAbsent({ bucket: getGcsBucketName(), objectName, buffer, contentType: "application/json" });
  console.info("[manhuaWorldEvidence] saved", objectName, buffer.length, createHash("sha256").update(buffer).digest("hex"));
}
