/**
 * 排版云稿自动合并（2026-12-10 站长：出图前「保存云端稿件并报价」常报「云端排版稿已变化」，要导出备份再读取云端才能继续，很烦）。
 *
 * 云稿是「每个账号一整库」：同一账号开着的其他分页（或其他设备）只要存过一次，本页手上的 generation 就过期，
 * 下一次保存一律被服务端以 CONFLICT 拒收——哪怕两边改的是不同稿件。
 *
 * 这里按「稿件」做三方合并：基线 = 本页最近一次读到或存成的云端库，本机 = 这次要存的库，云端 = 刚读到的最新库。
 * - 本机没改的稿 → 用云端（云端新增、改动、删除都照收）。
 * - 只有本机改的稿 → 用本机（含本机新增、本机删除）。
 * - 两边都改且结果不同 → 真冲突，整次不合并，原样报冲突，由用户导出备份后处理（与旧行为相同，不覆盖任何一边）。
 * 只做稿件粒度的取舍，不拼接同一份稿内部的字段。
 */
import type { EditableLayout, LayoutLibrary } from "@shared/editableLayout";

export type LayoutRebaseResult =
  | { ok: true; library: LayoutLibrary }
  | { ok: false; conflicts: string[] };

const same = (a: EditableLayout | undefined, b: EditableLayout | undefined) =>
  a === b || (a !== undefined && b !== undefined && JSON.stringify(a) === JSON.stringify(b));

export function rebaseLayoutLibrary(params: {
  baseline: LayoutLibrary | null | undefined;
  local: LayoutLibrary;
  cloud: LayoutLibrary | null | undefined;
  owner: string;
}): LayoutRebaseResult {
  const { local, owner } = params;
  const cloud = params.cloud || { version: 1 as const, owner, documents: [] };
  if (cloud.owner !== owner || local.owner !== owner) return { ok: false, conflicts: ["云端稿件账号不匹配"] };
  const byId = (lib: LayoutLibrary | null | undefined) => new Map((lib?.documents || []).map(d => [d.id, d] as const));
  const base = byId(params.baseline), mine = byId(local), theirs = byId(cloud);
  const conflicts: string[] = [];
  const pick = (id: string): EditableLayout | undefined => {
    const b = base.get(id), l = mine.get(id), c = theirs.get(id);
    const localChanged = !same(l, b), cloudChanged = !same(c, b);
    if (!localChanged) return c;
    if (!cloudChanged) return l;
    if (same(l, c)) return c;
    conflicts.push(l?.title || c?.title || b?.title || id);
    return undefined;
  };
  const documents: EditableLayout[] = [];
  const seen = new Set<string>();
  // 顺序：先按云端顺序，再接本机新增的稿（保持本机顺序）。
  for (const doc of [...cloud.documents, ...local.documents]) {
    if (seen.has(doc.id)) continue;
    seen.add(doc.id);
    const chosen = pick(doc.id);
    if (chosen) documents.push(chosen);
  }
  // 基线里有、两边都已删除的稿不在上面的循环里，自然丢弃；只在一边删除的由 pick 决定（另一边没改则删除生效）。
  if (conflicts.length) return { ok: false, conflicts };
  return { ok: true, library: { ...cloud, documents } };
}

/** tRPC / 服务端的冲突错误（LayoutConflict → CONFLICT）。 */
export function isLayoutConflictError(error: unknown) {
  const e = error as { data?: { code?: string }; shape?: { data?: { code?: string } } } | null;
  return e?.data?.code === "CONFLICT" || e?.shape?.data?.code === "CONFLICT";
}

/**
 * 带自动合并的保存：被 CONFLICT 拒收时读最新云稿，按稿件三方合并后用最新 generation 再存（最多 maxRetries 次）。
 * 合并不了（同一份稿两边都改了、账号不符）或其他错误：原样抛出首个错误，不覆盖任何一边。
 * 返回实际写入的库，调用方必须安装它。
 */
export async function saveLayoutWithRebase<T>(params: {
  input: { library: LayoutLibrary; expectedGeneration: string };
  owner: string;
  /** 当前基线（本页最近一次读到或存成的云端库）；每次重试前重新取。 */
  baseline: () => LayoutLibrary | null | undefined;
  save: (input: { library: LayoutLibrary; expectedGeneration: string }) => Promise<T>;
  fetchLatest: () => Promise<{ generation: string; library: LayoutLibrary | null }>;
  /** 合并成功、准备重存前调用：调用方据此把基线换成刚读到的最新云稿。 */
  onRebased: (latest: { generation: string; library: LayoutLibrary | null }) => void;
  maxRetries?: number;
}): Promise<{ saved: T; library: LayoutLibrary }> {
  const maxRetries = params.maxRetries ?? 2;
  let target = params.input;
  for (let attempt = 0; ; attempt++) {
    try {
      return { saved: await params.save(target), library: target.library };
    } catch (error) {
      if (!isLayoutConflictError(error) || attempt >= maxRetries) throw error;
      const latest = await params.fetchLatest();
      if (latest.library && latest.library.owner !== params.owner) throw error;
      const merged = rebaseLayoutLibrary({ baseline: params.baseline(), local: target.library, cloud: latest.library, owner: params.owner });
      if (!merged.ok) throw error;
      params.onRebased(latest);
      target = { library: merged.library, expectedGeneration: latest.generation };
    }
  }
}
