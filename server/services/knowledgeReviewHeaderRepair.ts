/**
 * 图文整理回包「外壳」的确定性修补（站长 12-10：要自动修补；先用函数补正，补不了才判失败）。
 *
 * 12-10 实例（第 10 章三跳全被拒收、整批报错）：
 * - GLM 5.4 回包缺根字段 kind（contract_schema）；
 * - 回包页 id 与本批原稿不符（page_identity），内容其实是这一章。
 *
 * 只修与内容无关的「身份外壳」：kind、sourceDigest、title，以及页 id／页序。正文、事实、图片审校结论一个字不改；
 * 修补后仍走原有的完整合同校验，内容不合格照旧拒收。每处修补都记入 adjustments 供回执追溯。
 */
export const KNOWLEDGE_PUBLICATION_KIND = "knowledge_publication_v1" as const;

type SourcePage = { id: string; headline?: string };
type Adjustment = { field: string; before?: unknown; after?: unknown; reason: string };

export function repairKnowledgeReviewHeader(
  parsed: unknown,
  source: { title?: string; pages: SourcePage[] },
  sourceDigest: string,
): { value: unknown; adjustments: Adjustment[] } {
  const adjustments: Adjustment[] = [];
  if (!parsed || typeof parsed !== "object") return { value: parsed, adjustments };
  let value: Record<string, unknown>;
  // 模型直接回了页数组：包成合同外壳。
  if (Array.isArray(parsed)) {
    if (!parsed.every(p => p && typeof p === "object" && !Array.isArray(p))) return { value: parsed, adjustments };
    value = { pages: parsed };
    adjustments.push({ field: "root", reason: "回包是页数组，补上合同外壳" });
  } else value = { ...(parsed as Record<string, unknown>) };
  const pages = value.pages;
  // 不是这份合同（没有页数组）：不猜，原样交给严格校验。
  if (!Array.isArray(pages)) return { value: parsed, adjustments: [] };

  // 旧合同把标记写在 type：交给 restoreKnowledgeReviewStructure 原有的改名逻辑，不重复补。
  const legacyType = value.kind === undefined && value.type === KNOWLEDGE_PUBLICATION_KIND;
  if (!legacyType && value.kind !== KNOWLEDGE_PUBLICATION_KIND) {
    adjustments.push({ field: "kind", before: value.kind, after: KNOWLEDGE_PUBLICATION_KIND, reason: "合同标记缺失或写错，按本请求合同补正" });
    value.kind = KNOWLEDGE_PUBLICATION_KIND;
  }
  if (value.sourceDigest !== sourceDigest) {
    adjustments.push({ field: "sourceDigest", before: value.sourceDigest, after: sourceDigest, reason: "原稿摘要是回显值，按本请求补正" });
    value.sourceDigest = sourceDigest;
  }
  if (typeof value.title !== "string" || !value.title.trim()) {
    const title = source.title || "图文知识手册";
    adjustments.push({ field: "title", before: value.title, after: title, reason: "标题缺失，沿用原稿标题" });
    value.title = title;
  }

  // 页身份：页数必须与本批原稿一致才修；页数不对属于内容缺失，不修。
  const expected = source.pages.map(p => p.id);
  if (pages.length === expected.length && pages.every(p => p && typeof p === "object")) {
    const got = pages.map(p => (p as { id?: unknown }).id);
    if (got.some((id, i) => id !== expected[i])) {
      const sameSet = new Set(got).size === expected.length && expected.every(id => got.includes(id));
      if (sameSet) {
        // 只是页序乱了：按原稿顺序重排，不改任何页的内容。
        value.pages = expected.map(id => pages[got.indexOf(id)]);
        adjustments.push({ field: "pages.order", before: got, after: expected, reason: "页序与原稿不同，按原稿顺序重排" });
      } else if (!got.some((id, i) => expected.includes(id as string) && id !== expected[i])) {
        // 编号写错／缺失（且没有把别页的编号挪到这里）：按位置补回原稿编号。
        value.pages = pages.map((p, i) => (got[i] === expected[i] ? p : { ...(p as object), id: expected[i] }));
        adjustments.push({ field: "pages.id", before: got, after: expected, reason: "页编号写错或缺失，按位置补回原稿编号" });
      }
    }
  }
  return { value, adjustments };
}
