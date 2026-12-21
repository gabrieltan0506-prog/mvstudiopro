/**
 * Marble 世界收尾转存（2026-12-21）：Marble 2027-01-08 停服、cdn 直链 2027-02-28 失效前，
 * 确认每个 Marble 世界的关键产物都有 gs:// 副本，缺的从 Marble 直链补到 GCS。
 *
 * 两个 CLI 共用本模块（scripts/marble-world-archive-audit.mts、scripts/marble-world-archive-transfer.mts）：
 * - 稽核：只读任务记录 + GCS stat，不发上游请求，不写任何东西（报表只写到 --report 指定的本地路径或 stdout）。
 * - 转存：只补缺的文件；目标对象名固定（可续跑、幂等：先 stat，已存在就跳过；上传带 ifGenerationMatch=0 不覆盖）；
 *   绝不删除任何东西，不改任务记录。
 * - 凭证：只在 Fly 服务端进程里运行，由服务端既有模块（worldlabsMarble / gcs）读 Fly secrets；本机不需要也不得配置生产凭证。
 *
 * 产物与固定目标对象名（与 manhuaWorldTask 的归档目录同一前缀 manhua-world/u<uid>/<taskId>/）：
 * - spzFull   → scene-full.spz（full_res，旧流程没存）
 * - spz500k   → scene-500k.spz（旧流程已存，记录字段 spz500kGcsUri）
 * - collider  → collider.glb（记录字段 colliderGlbGcsUri）
 * - pano      → pano.jpg（记录字段 panoGcsUri）
 * - hqMesh    → hq-mesh.glb（高品质网格须上游 export 操作才有链接；本模块不发起 export，只报告缺失）
 */
import fs from "node:fs/promises";
import path from "node:path";

export const MARBLE_ARCHIVE_ITEMS = ["spzFull", "spz500k", "collider", "pano", "hqMesh"] as const;
export type MarbleArchiveItem = (typeof MARBLE_ARCHIVE_ITEMS)[number];

const ITEM_FILE: Record<MarbleArchiveItem, string> = {
  spzFull: "scene-full.spz",
  spz500k: "scene-500k.spz",
  collider: "collider.glb",
  pano: "pano.jpg",
  hqMesh: "hq-mesh.glb",
};
const ITEM_RECORD_GCS_FIELD: Partial<Record<MarbleArchiveItem, string>> = {
  spzFull: "spzFullGcsUri",
  spz500k: "spz500kGcsUri",
  collider: "colliderGlbGcsUri",
  pano: "panoGcsUri",
};
const ITEM_CONTENT_TYPE: Record<MarbleArchiveItem, string> = {
  spzFull: "application/octet-stream",
  spz500k: "application/octet-stream",
  collider: "model/gltf-binary",
  pano: "image/jpeg",
  hqMesh: "model/gltf-binary",
};

export const DEFAULT_MANHUA_WORLD_TASK_DIR = "/data/growth/manhua-world";

export type MarbleWorldRecordLite = {
  taskId: string;
  userId: number;
  worldId?: string;
  model?: string;
  status?: string;
  assets?: Record<string, unknown>;
  /** 记录里仍引用 cdn.marble 直链的字段路径（02-28 后失效） */
  cdnRefs: string[];
  file: string;
};

function collectCdnRefs(value: unknown, at: string, out: string[]): void {
  if (typeof value === "string") {
    if (/^https?:\/\/[^/]*marble\.worldlabs\.ai\//i.test(value) || /cdn\.marble/i.test(value)) out.push(at);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((v, i) => collectCdnRefs(v, `${at}[${i}]`, out));
    return;
  }
  if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) collectCdnRefs(v, at ? `${at}.${k}` : k, out);
  }
}

/** 记录是不是 Marble 世界：模型名 marble-*，或没写模型但有 worldId（早期记录）。 */
export function isMarbleWorldRecord(raw: unknown): boolean {
  if (!raw || typeof raw !== "object") return false;
  const o = raw as { model?: unknown; worldId?: unknown; taskId?: unknown };
  if (!o.taskId) return false;
  const model = String(o.model ?? "");
  return model ? /^marble-/i.test(model) : Boolean(o.worldId);
}

export function toMarbleWorldRecordLite(raw: unknown, file: string): MarbleWorldRecordLite | null {
  if (!isMarbleWorldRecord(raw)) return null;
  const o = raw as Record<string, unknown>;
  const cdnRefs: string[] = [];
  collectCdnRefs(o, "", cdnRefs);
  return {
    taskId: String(o.taskId),
    userId: Number(o.userId) || 0,
    ...(o.worldId ? { worldId: String(o.worldId) } : {}),
    ...(o.model ? { model: String(o.model) } : {}),
    ...(o.status ? { status: String(o.status) } : {}),
    ...(o.assets && typeof o.assets === "object" ? { assets: o.assets as Record<string, unknown> } : {}),
    cdnRefs,
    file,
  };
}

/** 只读列出任务目录里的 Marble 世界记录（跳过临时文件与坏 JSON，坏文件记进 unreadable）。 */
export async function listMarbleWorldRecords(dir: string): Promise<{ records: MarbleWorldRecordLite[]; unreadable: string[] }> {
  const names = (await fs.readdir(dir).catch(() => [] as string[])).filter(n => n.endsWith(".json") && !n.includes(".tmp.")).sort();
  const records: MarbleWorldRecordLite[] = [];
  const unreadable: string[] = [];
  for (const name of names) {
    const file = path.join(dir, name);
    try {
      const lite = toMarbleWorldRecordLite(JSON.parse(await fs.readFile(file, "utf8")), file);
      if (lite) records.push(lite);
    } catch {
      unreadable.push(file);
    }
  }
  return { records, unreadable };
}

export function marbleArchiveObjectName(record: Pick<MarbleWorldRecordLite, "userId" | "taskId">, item: MarbleArchiveItem): string {
  const safeTask = String(record.taskId).replace(/[^a-zA-Z0-9_.-]+/g, "_");
  return `manhua-world/u${record.userId}/${safeTask}/${ITEM_FILE[item]}`;
}

export function marbleArchiveTargetUri(bucket: string, record: Pick<MarbleWorldRecordLite, "userId" | "taskId">, item: MarbleArchiveItem): string {
  return `gs://${bucket}/${marbleArchiveObjectName(record, item)}`;
}

/** 每项的候选 gs:// 位置：记录里登记的 + 固定目标名（去重）。 */
export function marbleArchiveCandidates(bucket: string, record: MarbleWorldRecordLite, item: MarbleArchiveItem): string[] {
  const field = ITEM_RECORD_GCS_FIELD[item];
  const recorded = field ? String(record.assets?.[field] ?? "").trim() : "";
  const out = [recorded, marbleArchiveTargetUri(bucket, record, item)].filter(u => /^gs:\/\/[^/]+\/.+/.test(u));
  return Array.from(new Set(out));
}

export type GcsStat = (gcsUri: string) => Promise<{ byteLength?: number } | null>;

export type MarbleArchiveItemAudit = {
  item: MarbleArchiveItem;
  present: boolean;
  gcsUri?: string;
  bytes?: number;
  checked: string[];
  statErrors?: string[];
};

export type MarbleArchiveRecordAudit = {
  taskId: string;
  userId: number;
  worldId?: string;
  model?: string;
  status?: string;
  items: MarbleArchiveItemAudit[];
  missing: MarbleArchiveItem[];
  cdnRefs: string[];
};

/** stat 函数约定：对象不存在回 null；其他错误抛出（记进 statErrors，不当成「不存在」）。 */
export async function auditMarbleWorldRecord(bucket: string, record: MarbleWorldRecordLite, stat: GcsStat): Promise<MarbleArchiveRecordAudit> {
  const items: MarbleArchiveItemAudit[] = [];
  for (const item of MARBLE_ARCHIVE_ITEMS) {
    const checked = marbleArchiveCandidates(bucket, record, item);
    const statErrors: string[] = [];
    let hit: MarbleArchiveItemAudit | null = null;
    for (const uri of checked) {
      try {
        const s = await stat(uri);
        if (s) {
          hit = { item, present: true, gcsUri: uri, ...(typeof s.byteLength === "number" ? { bytes: s.byteLength } : {}), checked };
          break;
        }
      } catch (error) {
        statErrors.push(`${uri}: ${error instanceof Error ? error.message : String(error)}`.slice(0, 300));
      }
    }
    items.push(hit ?? { item, present: false, checked, ...(statErrors.length ? { statErrors } : {}) });
  }
  return {
    taskId: record.taskId,
    userId: record.userId,
    ...(record.worldId ? { worldId: record.worldId } : {}),
    ...(record.model ? { model: record.model } : {}),
    ...(record.status ? { status: record.status } : {}),
    items,
    missing: items.filter(i => !i.present).map(i => i.item),
    cdnRefs: record.cdnRefs,
  };
}

export type MarbleUpstreamLinks = Partial<Record<MarbleArchiveItem, string>>;

export type MarbleTransferDeps = {
  bucket: string;
  stat: GcsStat;
  /** 上游世界直链（GET world，只读）；世界已删 / 读不到回 null */
  getLinks: (worldId: string) => Promise<MarbleUpstreamLinks | null>;
  /** 把直链内容复制到 gs://（不得覆盖已有对象）；返回写入字节数 */
  copy: (input: { url: string; gcsUri: string; objectName: string; contentType: string }) => Promise<{ bytes: number }>;
};

export type MarbleTransferItemResult = {
  item: MarbleArchiveItem;
  action: "already_present" | "copied" | "would_copy" | "no_upstream_link" | "needs_export" | "failed" | "skipped_stat_error";
  gcsUri?: string;
  bytes?: number;
  error?: string;
};

export type MarbleTransferRecordResult = {
  taskId: string;
  userId: number;
  worldId?: string;
  results: MarbleTransferItemResult[];
  upstream: "ok" | "unavailable" | "no_world_id" | "not_needed";
};

/**
 * 只补缺：先审计，缺的项才读上游直链并复制到固定目标名。
 * stat 出错的项不复制（不确定是否已有，宁可下轮再来）；hqMesh 无直链时报 needs_export。
 */
export async function transferMarbleWorldRecord(
  record: MarbleWorldRecordLite,
  deps: MarbleTransferDeps,
  opts: { dryRun: boolean; items?: readonly MarbleArchiveItem[] }
): Promise<MarbleTransferRecordResult> {
  const wanted = new Set(opts.items ?? MARBLE_ARCHIVE_ITEMS);
  const audit = await auditMarbleWorldRecord(deps.bucket, record, deps.stat);
  const results: MarbleTransferItemResult[] = [];
  const toCopy: MarbleArchiveItem[] = [];
  for (const a of audit.items) {
    if (!wanted.has(a.item)) continue;
    if (a.present) results.push({ item: a.item, action: "already_present", gcsUri: a.gcsUri, ...(a.bytes != null ? { bytes: a.bytes } : {}) });
    else if (a.statErrors?.length) results.push({ item: a.item, action: "skipped_stat_error", error: a.statErrors.join("; ").slice(0, 300) });
    else toCopy.push(a.item);
  }
  const base = { taskId: record.taskId, userId: record.userId, ...(record.worldId ? { worldId: record.worldId } : {}) };
  if (!toCopy.length) return { ...base, results, upstream: "not_needed" };
  if (!record.worldId) {
    for (const item of toCopy) results.push({ item, action: "no_upstream_link", error: "record_has_no_world_id" });
    return { ...base, results, upstream: "no_world_id" };
  }
  let links: MarbleUpstreamLinks | null = null;
  try {
    links = await deps.getLinks(record.worldId);
  } catch (error) {
    links = null;
    for (const item of toCopy) results.push({ item, action: "failed", error: `get_world:${error instanceof Error ? error.message : String(error)}`.slice(0, 300) });
    return { ...base, results, upstream: "unavailable" };
  }
  if (!links) {
    for (const item of toCopy) results.push({ item, action: "no_upstream_link", error: "world_unavailable" });
    return { ...base, results, upstream: "unavailable" };
  }
  for (const item of toCopy) {
    const url = links[item];
    const gcsUri = marbleArchiveTargetUri(deps.bucket, record, item);
    if (!url) {
      results.push({ item, action: item === "hqMesh" ? "needs_export" : "no_upstream_link" });
      continue;
    }
    if (opts.dryRun) {
      results.push({ item, action: "would_copy", gcsUri });
      continue;
    }
    try {
      const { bytes } = await deps.copy({ url, gcsUri, objectName: marbleArchiveObjectName(record, item), contentType: ITEM_CONTENT_TYPE[item] });
      results.push({ item, action: "copied", gcsUri, bytes });
    } catch (error) {
      results.push({ item, action: "failed", gcsUri, error: (error instanceof Error ? error.message : String(error)).slice(0, 300) });
    }
  }
  return { ...base, results, upstream: "ok" };
}

/** 生产 stat：不存在（404）回 null，其余错误照抛。 */
export function makeProductionGcsStat(statImpl: (p: { gcsUri: string }) => Promise<{ byteLength?: number }>): GcsStat {
  return async (gcsUri) => {
    try {
      return await statImpl({ gcsUri });
    } catch (error) {
      if (/gcs_stat_failed:404\b/.test(error instanceof Error ? error.message : String(error))) return null;
      throw error;
    }
  };
}

/** 运行环境闸门：只在 Fly 服务端机器上跑（凭证只在那里）。 */
export function assertRunningOnFlyServer(env: NodeJS.ProcessEnv = process.env): void {
  if (!String(env.FLY_APP_NAME || "").trim() || !String(env.FLY_MACHINE_ID || "").trim()) {
    throw new Error(
      "此脚本只在 Fly 服务端机器内执行（例如 fly ssh console 后在应用目录运行）；本机不得配置或读取生产凭证。"
    );
  }
}
