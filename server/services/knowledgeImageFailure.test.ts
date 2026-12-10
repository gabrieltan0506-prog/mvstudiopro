import { describe, it, expect, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
const state = vi.hoisted(() => ({ patch: null as any, where: null as any }));
vi.mock("../db", () => ({ getDb: async () => ({ update: () => ({ set: (patch: any) => { state.patch = patch; return { where: async (condition: any) => { state.where = condition; } }; } }) }) }));
import { markKnowledgeImageFailed } from "./knowledgeImageFailure";
import { knowledgeImageMayRetry } from "../../shared/knowledgeImageRetry";
describe("图片失败与结算证据原子保存", () => {
  it("未知失败仍不可重购，写入受owner与非成功状态保护且保留已有output", async () => {
    await markKnowledgeImageFailed("job", "7", "上游待核", "pending");
    const dialect = new PgDialect();
    const output = dialect.sqlToQuery(state.patch.output), condition = dialect.sqlToQuery(state.where);
    expect(state.patch.status).toBe("failed");
    expect(output.sql).toContain("coalesce");
    expect(output.params.some((p: unknown) => typeof p === "string" && p.includes('"reason":"pending"'))).toBe(true);
    expect(condition.sql).toContain("<>"); expect(condition.params).toEqual(["job", "7", "succeeded"]);
    expect(knowledgeImageMayRetry({ status: "failed", output: { knowledgeImageRetry: { version: 1, reason: "pending" } } })).toBe(false);
    expect(knowledgeImageMayRetry({ status: "failed", output: { knowledgeImageRetry: { version: 1, reason: "refunded" } } })).toBe(true);
    expect(knowledgeImageMayRetry({ status: "succeeded", output: { knowledgeImageRetry: { version: 1, reason: "refunded" } } })).toBe(false);
  });
});

describe("管理员强制重出", () => {
  it("只放行本人名下、已失败且仍 pending 的一笔，并记下放行人；改后可补图", async () => {
    const st = { patch: null as any, where: null as any };
    vi.resetModules();
    vi.doMock("../db", () => ({ getDb: async () => ({ update: () => ({ set: (patch: any) => { st.patch = patch; return { where: (condition: any) => { st.where = condition; return { returning: async () => [{ id: "job" }] }; } }; } }) }) }));
    const { forceKnowledgeImageRetry } = await import("./knowledgeImageFailure");
    expect(await forceKnowledgeImageRetry("job", "7", "7")).toBe(true);
    const dialect = new PgDialect();
    const output = dialect.sqlToQuery(st.patch.output), condition = dialect.sqlToQuery(st.where);
    const patch = JSON.parse(output.params.find((p: unknown) => typeof p === "string" && p.includes("knowledgeImageRetry")) as string);
    expect(patch.knowledgeImageRetry).toMatchObject({ version: 1, reason: "not_charged", manualOverride: { by: "7" } });
    expect(knowledgeImageMayRetry({ status: "failed", output: patch })).toBe(true);
    expect(condition.params).toEqual(["job", "7", "failed"]);
    expect(condition.sql).toContain("'pending'");
  });
  it("条件不符（已成功、非本人、已不是 pending）：返回 false", async () => {
    vi.resetModules();
    vi.doMock("../db", () => ({ getDb: async () => ({ update: () => ({ set: () => ({ where: () => ({ returning: async () => [] }) }) }) }) }));
    const { forceKnowledgeImageRetry } = await import("./knowledgeImageFailure");
    expect(await forceKnowledgeImageRetry("job", "7", "7")).toBe(false);
  });
});
