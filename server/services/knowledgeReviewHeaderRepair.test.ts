import { describe, expect, it } from "vitest";
import { repairKnowledgeReviewHeader, KNOWLEDGE_PUBLICATION_KIND } from "./knowledgeReviewHeaderRepair";

const src = { title: "手册", pages: [{ id: "p1" }, { id: "p2" }] };
const page = (id: unknown, body = "正文") => ({ id, headline: "h", body });

describe("图文整理回包外壳修补", () => {
  it("缺 kind（12-10 第 10 章实例）：补上，内容不动", () => {
    const r = repairKnowledgeReviewHeader({ sourceDigest: "d", title: "手册", pages: [page("p1"), page("p2")] }, src, "d");
    expect((r.value as any).kind).toBe(KNOWLEDGE_PUBLICATION_KIND);
    expect((r.value as any).pages).toEqual([page("p1"), page("p2")]);
    expect(r.adjustments.map(a => a.field)).toEqual(["kind"]);
  });
  it("页编号写错（12-10 第 10 章实例）：按位置补回原稿编号", () => {
    const r = repairKnowledgeReviewHeader({ kind: KNOWLEDGE_PUBLICATION_KIND, sourceDigest: "d", title: "t", pages: [page("p1"), page("chapter-10")] }, src, "d");
    expect((r.value as any).pages.map((p: any) => p.id)).toEqual(["p1", "p2"]);
    expect((r.value as any).pages[1].body).toBe("正文");
  });
  it("页序乱了：按原稿顺序重排", () => {
    const r = repairKnowledgeReviewHeader({ kind: KNOWLEDGE_PUBLICATION_KIND, sourceDigest: "d", title: "t", pages: [page("p2", "二"), page("p1", "一")] }, src, "d");
    expect((r.value as any).pages.map((p: any) => p.body)).toEqual(["一", "二"]);
  });
  it("别页编号挪到这里（重复）：不猜，原样交给严格校验", () => {
    const r = repairKnowledgeReviewHeader({ kind: KNOWLEDGE_PUBLICATION_KIND, sourceDigest: "d", title: "t", pages: [page("p2"), page("p2")] }, src, "d");
    expect((r.value as any).pages.map((p: any) => p.id)).toEqual(["p2", "p2"]);
  });
  it("页数不对：不修页身份", () => {
    const r = repairKnowledgeReviewHeader({ kind: KNOWLEDGE_PUBLICATION_KIND, sourceDigest: "d", title: "t", pages: [page("x")] }, src, "d");
    expect((r.value as any).pages[0].id).toBe("x");
  });
  it("摘要写错、标题缺失：补正；直接回页数组：包外壳", () => {
    const r = repairKnowledgeReviewHeader([page("p1"), page("p2")], src, "d");
    expect(r.value).toMatchObject({ kind: KNOWLEDGE_PUBLICATION_KIND, sourceDigest: "d", title: "手册" });
  });
  it("旧合同 type 标记：不另补 kind，交给原有改名逻辑", () => {
    const r = repairKnowledgeReviewHeader({ type: KNOWLEDGE_PUBLICATION_KIND, sourceDigest: "d", title: "t", pages: [page("p1"), page("p2")] }, src, "d");
    expect((r.value as any).kind).toBeUndefined();
    expect(r.adjustments).toEqual([]);
  });
  it("不是这份合同（没有 pages）：原样返回、不记修补", () => {
    const input = { answer: "x" };
    expect(repairKnowledgeReviewHeader(input, src, "d")).toEqual({ value: input, adjustments: [] });
  });
});
