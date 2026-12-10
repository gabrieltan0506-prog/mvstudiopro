import { describe, expect, it } from "vitest";
import type { EditableLayout, LayoutLibrary } from "@shared/editableLayout";
import { isLayoutConflictError, rebaseLayoutLibrary } from "./editableLayoutRebase";

const owner = "7";
const doc = (id: string, title: string): EditableLayout =>
  ({ id, title, updatedAt: "2026-12-10T00:00:00.000Z", pages: [] }) as unknown as EditableLayout;
const lib = (...documents: EditableLayout[]): LayoutLibrary => ({ version: 1, owner, documents }) as LayoutLibrary;
const ids = (r: ReturnType<typeof rebaseLayoutLibrary>) => (r.ok ? r.library.documents.map(d => `${d.id}:${d.title}`) : r.conflicts);

describe("rebaseLayoutLibrary", () => {
  const A = doc("a", "A"), B = doc("b", "B");

  it("本页只新增一份稿、另一分页改了别的稿：两边都保留（出图前保存的常见情形）", () => {
    const N = doc("n", "新稿");
    const r = rebaseLayoutLibrary({ baseline: lib(A, B), local: lib(A, B, N), cloud: lib(A, doc("b", "B2")), owner });
    expect(ids(r)).toEqual(["a:A", "b:B2", "n:新稿"]);
  });

  it("另一分页新增的稿保留，顺序先云端再本机新增", () => {
    const r = rebaseLayoutLibrary({ baseline: lib(A), local: lib(A, doc("n", "N")), cloud: lib(A, doc("x", "X")), owner });
    expect(ids(r)).toEqual(["a:A", "x:X", "n:N"]);
  });

  it("本页改的稿云端没动：用本页；云端删的稿本页没动：照删", () => {
    const r = rebaseLayoutLibrary({ baseline: lib(A, B), local: lib(doc("a", "A改"), B), cloud: lib(A), owner });
    expect(ids(r)).toEqual(["a:A改"]);
  });

  it("本页删的稿云端没动：照删", () => {
    const r = rebaseLayoutLibrary({ baseline: lib(A, B), local: lib(A), cloud: lib(A, B, doc("x", "X")), owner });
    expect(ids(r)).toEqual(["a:A", "x:X"]);
  });

  it("同一份稿两边改成不同内容：真冲突，不合并", () => {
    const r = rebaseLayoutLibrary({ baseline: lib(A), local: lib(doc("a", "本页")), cloud: lib(doc("a", "别页")), owner });
    expect(r).toEqual({ ok: false, conflicts: ["本页"] });
  });

  it("同一份稿两边改成相同内容（例如上次保存其实已写入）：不算冲突", () => {
    const r = rebaseLayoutLibrary({ baseline: lib(A), local: lib(doc("a", "同")), cloud: lib(doc("a", "同")), owner });
    expect(ids(r)).toEqual(["a:同"]);
  });

  it("本页删、别页改：冲突", () => {
    const r = rebaseLayoutLibrary({ baseline: lib(A), local: lib(), cloud: lib(doc("a", "别页")), owner });
    expect(r.ok).toBe(false);
  });

  it("云端尚无库：本页内容即全部", () => {
    const r = rebaseLayoutLibrary({ baseline: null, local: lib(A), cloud: null, owner });
    expect(ids(r)).toEqual(["a:A"]);
  });

  it("账号不符：拒绝合并", () => {
    const r = rebaseLayoutLibrary({ baseline: lib(A), local: lib(A), cloud: { ...lib(A), owner: "8" } as LayoutLibrary, owner });
    expect(r.ok).toBe(false);
  });
});

describe("isLayoutConflictError", () => {
  it("认得 tRPC 的 CONFLICT", () => {
    expect(isLayoutConflictError({ data: { code: "CONFLICT" } })).toBe(true);
    expect(isLayoutConflictError({ shape: { data: { code: "CONFLICT" } } })).toBe(true);
    expect(isLayoutConflictError({ data: { code: "BAD_REQUEST" } })).toBe(false);
    expect(isLayoutConflictError(null)).toBe(false);
  });
});

describe("saveLayoutWithRebase", () => {
  const A = doc("a", "A"), B = doc("b", "B"), N = doc("n", "新稿");
  const conflict = Object.assign(new Error("云端排版稿已变化，未覆盖；请导出本机备份后读取云端稿件"), { data: { code: "CONFLICT" } });

  it("别页先存过：读最新云稿合并后用新 generation 重存一次，返回实际写入的库", async () => {
    const calls: { gen: string; titles: string[] }[] = [];
    let baseline = lib(A, B);
    const out = await import("./editableLayoutRebase").then(m => m.saveLayoutWithRebase({
      input: { library: lib(A, B, N), expectedGeneration: "5" }, owner,
      baseline: () => baseline,
      save: async input => {
        calls.push({ gen: input.expectedGeneration, titles: input.library.documents.map(d => d.title) });
        if (input.expectedGeneration === "5") throw conflict;
        return { generation: "7" };
      },
      fetchLatest: async () => ({ generation: "6", library: lib(A, doc("b", "B别页改")) }),
      onRebased: latest => { baseline = latest.library!; },
    }));
    expect(calls).toEqual([{ gen: "5", titles: ["A", "B", "新稿"] }, { gen: "6", titles: ["A", "B别页改", "新稿"] }]);
    expect(out.saved).toEqual({ generation: "7" });
    expect(out.library.documents.map(d => d.title)).toEqual(["A", "B别页改", "新稿"]);
  });

  it("同一份稿两边都改：原样抛出冲突，只读不重存", async () => {
    let saves = 0;
    await expect(import("./editableLayoutRebase").then(m => m.saveLayoutWithRebase({
      input: { library: lib(doc("a", "本页")), expectedGeneration: "5" }, owner,
      baseline: () => lib(A),
      save: async () => { saves++; throw conflict; },
      fetchLatest: async () => ({ generation: "6", library: lib(doc("a", "别页")) }),
      onRebased: () => { throw new Error("不应调用"); },
    }))).rejects.toBe(conflict);
    expect(saves).toBe(1);
  });

  it("非冲突错误不重试；连续冲突最多重试两次", async () => {
    let saves = 0;
    const other = Object.assign(new Error("x"), { data: { code: "BAD_REQUEST" } });
    await expect(import("./editableLayoutRebase").then(m => m.saveLayoutWithRebase({
      input: { library: lib(A), expectedGeneration: "5" }, owner, baseline: () => lib(A),
      save: async () => { saves++; throw other; }, fetchLatest: async () => ({ generation: "6", library: lib(A) }), onRebased: () => {},
    }))).rejects.toBe(other);
    expect(saves).toBe(1);
    saves = 0;
    await expect(import("./editableLayoutRebase").then(m => m.saveLayoutWithRebase({
      input: { library: lib(A, N), expectedGeneration: "5" }, owner, baseline: () => lib(A),
      save: async () => { saves++; throw conflict; }, fetchLatest: async () => ({ generation: String(5 + saves), library: lib(A) }), onRebased: () => {},
    }))).rejects.toBe(conflict);
    expect(saves).toBe(3);
  });
});
