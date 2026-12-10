/**
 * 整册排版回包「外壳」确定性修补（站长 12-10：要自动修补；补不了才判失败）。
 *
 * 12-10 实例（整册排版 22 次拒收里约 16 次是外壳问题）：GLM 5.4 把字段名写成 `"kind:"`（多一个冒号），
 * 有时连 requestId/answer 等全部字段名都多冒号；偶见缺 kind、requestId 不符、多出 note/requestAnswer。
 * 只修字段名、合同标记、回显值与空的附带数组；排版方案内容（章节、模板、展示正文、设计）一个字不改，
 * 修后仍走完整合同与排版校验，内容不合格照旧拒收。每处修补都记入 adjustments。
 */
export const KNOWLEDGE_CONVERSATION_KIND = "knowledge_conversation_v1" as const;
export const KNOWLEDGE_BOOK_LAYOUT_KIND = "knowledge_book_layout_v1" as const;
type Adjustment = { field: string; before?: unknown; after?: unknown; reason: string };

/** 字段名尾随冒号／空白／零宽字符：`"kind:"` → `"kind"`。只改纯字母数字字段名的尾巴，撞名不改。 */
const DIRTY_KEY = /^([A-Za-z_][A-Za-z0-9_]*)[:：\s​-‍﻿]+$/;
export function normalizeKnowledgeKeys(value: unknown, adjustments: unknown[], path = ""): unknown {
  if (Array.isArray(value)) return value.map((v, i) => normalizeKnowledgeKeys(v, adjustments, `${path}[${i}]`));
  if (!value || typeof value !== "object") return value;
  const out: Record<string, unknown> = {};
  const entries = Object.entries(value as Record<string, unknown>);
  for (const [key, v] of entries) {
    const clean = DIRTY_KEY.exec(key)?.[1];
    const target = clean && !entries.some(([k]) => k === clean) && !(clean in out) ? clean : key;
    if (target !== key) adjustments.push({ field: `${path}.${target}`, before: key, after: target, reason: "字段名多出冒号或空白，按合同字段名补正" });
    out[target] = normalizeKnowledgeKeys(v, adjustments, path ? `${path}.${target}` : target);
  }
  return out;
}

/**
 * 整段回包被塞进单个字段的字符串里（`{"kind:": "knowledge_conversation_v1\",\"requestId\":…"}`）：
 * 按原文拼回对象再解析；拼不回就原样返回，不猜。
 */
function unwrapSwallowed(value: Record<string, unknown>, adjustments: Adjustment[]): Record<string, unknown> {
  const keys = Object.keys(value);
  if (keys.length !== 1 || keys[0] !== "kind") return value;
  const inner = value.kind;
  if (inner && typeof inner === "object" && !Array.isArray(inner) && ("layoutPlan" in inner || "answer" in inner)) {
    adjustments.push({ field: "root", reason: "回包整段嵌在 kind 字段里，提升为根对象" });
    return { ...(inner as Record<string, unknown>) };
  }
  if (typeof inner !== "string" || !inner.startsWith(KNOWLEDGE_CONVERSATION_KIND + '"')) return value;
  for (const tail of ["", "}"]) {
    try {
      const parsed = JSON.parse(`{"kind":"${inner}${tail}`);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        adjustments.push({ field: "root", reason: "回包整段被写进 kind 字段的字符串，按原文拼回对象" });
        return normalizeKnowledgeKeys(parsed, adjustments) as Record<string, unknown>;
      }
    } catch { /* 拼不回：不猜 */ }
  }
  return value;
}

const ROOT_KEYS = new Set(["kind", "requestId", "answer", "sources", "layoutPlan", "supplementalImages"]);

export function repairKnowledgeConversationShell(
  parsed: unknown,
  conversation: { requestId: string; action?: string },
  book?: { sourceDigest: string },
): { value: unknown; adjustments: Adjustment[] } {
  const adjustments: Adjustment[] = [];
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { value: parsed, adjustments };
  let value = unwrapSwallowed({ ...(parsed as Record<string, unknown>) }, adjustments);
  // 只在确实是本合同（有排版方案或回答）时修，其它形状原样交给严格校验。
  if (!("layoutPlan" in value) && !("answer" in value)) return { value: parsed, adjustments: [] };
  value = { ...value };
  if (value.kind !== KNOWLEDGE_CONVERSATION_KIND) {
    adjustments.push({ field: "kind", before: value.kind, after: KNOWLEDGE_CONVERSATION_KIND, reason: "合同标记缺失或写错，按本请求合同补正" });
    value.kind = KNOWLEDGE_CONVERSATION_KIND;
  }
  if (value.requestId !== conversation.requestId) {
    adjustments.push({ field: "requestId", before: value.requestId, after: conversation.requestId, reason: "请求编号是回显值，按本请求补正" });
    value.requestId = conversation.requestId;
  }
  if (conversation.action === "layout") {
    // 整册排版不得新增来源与补图：缺失时补空数组；非空仍交给原校验拒收。
    for (const key of ["sources", "supplementalImages"] as const) if (value[key] === undefined || value[key] === null) {
      adjustments.push({ field: key, before: value[key], after: [], reason: "整册排版不带此项，补空数组" });
      value[key] = [];
    }
    // 多出的根字段（note、requestAnswer 等）不属于合同、也不进成品，移除并记录。
    for (const key of Object.keys(value)) if (!ROOT_KEYS.has(key)) {
      adjustments.push({ field: key, reason: "合同外的附带字段，不进成品，移除" });
      delete value[key];
    }
    if (typeof value.answer !== "string" || !value.answer.trim()) {
      adjustments.push({ field: "answer", before: value.answer, after: "已完成本批整册排版。", reason: "排版说明缺失，补固定说明（不影响版面）" });
      value.answer = "已完成本批整册排版。";
    }
    const plan = value.layoutPlan;
    if (plan && typeof plan === "object" && !Array.isArray(plan)) {
      const next = { ...(plan as Record<string, unknown>) };
      if (next.kind !== KNOWLEDGE_BOOK_LAYOUT_KIND) {
        adjustments.push({ field: "layoutPlan.kind", before: next.kind, after: KNOWLEDGE_BOOK_LAYOUT_KIND, reason: "排版方案标记缺失或写错，补正" });
        next.kind = KNOWLEDGE_BOOK_LAYOUT_KIND;
      }
      if (book && next.sourceDigest !== book.sourceDigest) {
        adjustments.push({ field: "layoutPlan.sourceDigest", before: next.sourceDigest, after: book.sourceDigest, reason: "稿件摘要是回显值，按本批原文补正" });
        next.sourceDigest = book.sourceDigest;
      }
      value.layoutPlan = next;
    }
  }
  return { value, adjustments };
}
