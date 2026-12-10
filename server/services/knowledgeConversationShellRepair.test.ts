import { describe, expect, it } from "vitest";
import { normalizeKnowledgeKeys, repairKnowledgeConversationShell, KNOWLEDGE_CONVERSATION_KIND, KNOWLEDGE_BOOK_LAYOUT_KIND } from "./knowledgeConversationShellRepair";

const RID = "11111111-1111-4111-8111-111111111111";
const DIG = "a".repeat(64);
const plan = { kind: KNOWLEDGE_BOOK_LAYOUT_KIND, sourceDigest: DIG, chapters: [{ pageId: "p", presentation: { reading: { x: 1 }, imageEvidencePageIds: [], reason: "理由" } }] };
const conv = { requestId: RID, action: "layout" };

describe("字段名补正", () => {
  it("\"kind:\" 等多冒号字段名（12-10 GLM 5.4 实例）补正，内容不动", () => {
    const adj: any[] = [];
    const v = normalizeKnowledgeKeys({ "kind:": "k", "requestId:": "r", "layoutPlan:": { "chapters :": [1] } }, adj) as any;
    expect(v).toEqual({ kind: "k", requestId: "r", layoutPlan: { chapters: [1] } });
    expect(adj).toHaveLength(4);
  });
  it("撞名不改；正常字段名与正文里的冒号不动", () => {
    const v = normalizeKnowledgeKeys({ kind: "a", "kind:": "b", text: "注意：x" }, []) as any;
    expect(v).toEqual({ kind: "a", "kind:": "b", text: "注意：x" });
  });
});

describe("整册排版回包外壳修补", () => {
  it("缺 kind、多 note/requestAnswer、方案缺 kind：补正并移除附带字段，章节内容不动", () => {
    const r = repairKnowledgeConversationShell({ requestId: RID, answer: "说明", sources: [], supplementalImages: [], note: "x", requestAnswer: null, layoutPlan: { ...plan, kind: undefined } }, conv, { sourceDigest: DIG });
    const v = r.value as any;
    expect(v.kind).toBe(KNOWLEDGE_CONVERSATION_KIND);
    expect(v.note).toBeUndefined(); expect("requestAnswer" in v).toBe(false);
    expect(v.layoutPlan.kind).toBe(KNOWLEDGE_BOOK_LAYOUT_KIND);
    expect(v.layoutPlan.chapters).toEqual(plan.chapters);
  });
  it("缺 sources/supplementalImages/answer、requestId 与摘要回显错：补正", () => {
    const v = repairKnowledgeConversationShell({ kind: KNOWLEDGE_CONVERSATION_KIND, requestId: "bad", layoutPlan: { ...plan, sourceDigest: "b".repeat(64) } }, conv, { sourceDigest: DIG }).value as any;
    expect(v).toMatchObject({ requestId: RID, sources: [], supplementalImages: [], answer: "已完成本批整册排版。" });
    expect(v.layoutPlan.sourceDigest).toBe(DIG);
  });
  it("非空 sources 不清空（仍交原校验拒收）", () => {
    const v = repairKnowledgeConversationShell({ kind: KNOWLEDGE_CONVERSATION_KIND, requestId: RID, answer: "a", sources: [{ url: "x" }], supplementalImages: [], layoutPlan: plan }, conv, { sourceDigest: DIG }).value as any;
    expect(v.sources).toEqual([{ url: "x" }]);
  });
  it("整段被写进 kind 字符串：按原文拼回", () => {
    const whole = JSON.stringify({ requestId: RID, answer: "说明", sources: [], supplementalImages: [], layoutPlan: plan });
    const inner = KNOWLEDGE_CONVERSATION_KIND + '",' + whole.slice(1, -1);
    const v = repairKnowledgeConversationShell({ kind: inner }, conv, { sourceDigest: DIG }).value as any;
    expect(v.layoutPlan.chapters).toEqual(plan.chapters);
    expect(v.kind).toBe(KNOWLEDGE_CONVERSATION_KIND);
  });
  it("整段嵌在 kind 对象里：提升为根", () => {
    const v = repairKnowledgeConversationShell({ kind: { requestId: RID, answer: "a", sources: [], supplementalImages: [], layoutPlan: plan } }, conv, { sourceDigest: DIG }).value as any;
    expect(v.layoutPlan.chapters).toEqual(plan.chapters);
  });
  it("kind 为 null 的单字段：没有内容可救，原样交给校验", () => {
    expect(repairKnowledgeConversationShell({ kind: null }, conv, { sourceDigest: DIG }).value).toEqual({ kind: null });
  });
  it("普通交流（非排版）不删附带字段、不补数组", () => {
    const v = repairKnowledgeConversationShell({ answer: "a", note: "x" }, { requestId: RID, action: "ask" }).value as any;
    expect(v.note).toBe("x"); expect(v.sources).toBeUndefined(); expect(v.kind).toBe(KNOWLEDGE_CONVERSATION_KIND);
  });
});
