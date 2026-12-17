import { TRPCError } from "@trpc/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "../_core/context";
import { adminResearchRouter } from "./adminResearch";
import { AdminResearchError } from "../services/adminResearchSearch";

const serviceMock = vi.hoisted(() => ({ start: vi.fn(), get: vi.fn() }));
vi.mock("../services/adminResearchSearch", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../services/adminResearchSearch")>();
  return { ...actual, adminResearchService: () => serviceMock };
});

const caller = (user: { id: number; role: string } | null) => adminResearchRouter.createCaller({ user } as unknown as TrpcContext);
const ID = "ars_20261217_0a1b2c3d4e5f";

beforeEach(() => { serviceMock.start.mockReset(); serviceMock.get.mockReset(); });

describe("adminResearch 路由", () => {
  it("只限管理员：未登录、普通用户、监管角色都拒绝，且不触达服务", async () => {
    for (const user of [null, { id: 7, role: "user" }, { id: 8, role: "supervisor" }]) {
      await expect(caller(user).start({ question: "AI 漫剧 2026 市场规模" })).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(caller(user).get({ id: ID })).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    expect(serviceMock.start).not.toHaveBeenCalled();
    expect(serviceMock.get).not.toHaveBeenCalled();
  });

  it("发起：入参去空白后交给服务，返回编号", async () => {
    serviceMock.start.mockResolvedValue({ id: ID, startedAt: "2026-12-17T02:00:00.000Z" });
    await expect(caller({ id: 1, role: "admin" }).start({ question: "  AI 漫剧 2026 市场规模  ", thinkingLevel: "MEDIUM" })).resolves.toEqual({ id: ID, startedAt: "2026-12-17T02:00:00.000Z" });
    expect(serviceMock.start).toHaveBeenCalledWith({ id: 1 }, { question: "AI 漫剧 2026 市场规模", thinkingLevel: "MEDIUM" });
  });

  it("入参校验：提问过短、编号格式不对", async () => {
    await expect(caller({ id: 1, role: "admin" }).start({ question: "短" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(caller({ id: 1, role: "admin" }).get({ id: "../etc" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(serviceMock.start).not.toHaveBeenCalled();
    expect(serviceMock.get).not.toHaveBeenCalled();
  });

  it("业务错误按类别映射；其他错误只给通用句，不带存储或上游细节", async () => {
    serviceMock.start.mockRejectedValueOnce(new AdminResearchError("BUSY", "同时进行的调研检索已达 6 个，请等其中一个完成再发"));
    await expect(caller({ id: 1, role: "admin" }).start({ question: "AI 漫剧 2026 市场规模" })).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS", message: "同时进行的调研检索已达 6 个，请等其中一个完成再发" });
    serviceMock.start.mockRejectedValueOnce(new AdminResearchError("NOT_CONFIGURED", "联网检索通道未配置"));
    await expect(caller({ id: 1, role: "admin" }).start({ question: "AI 漫剧 2026 市场规模" })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    serviceMock.start.mockRejectedValueOnce(new Error("gcs_upload_failed:500 bucket=secret-bucket"));
    const error = await caller({ id: 1, role: "admin" }).start({ question: "AI 漫剧 2026 市场规模" }).catch(e => e);
    expect(error).toBeInstanceOf(TRPCError);
    expect(error).toMatchObject({ code: "INTERNAL_SERVER_ERROR", message: "调研检索暂时不可用，请稍后重试" });
  });

  it("查询：有结果原样返回；没有这次调研报 NOT_FOUND", async () => {
    const done = { status: "done", id: ID, text: "结论", model: "gemini-4-hydrogen", searchQueries: ["q"], sources: [], usage: { inputTokens: 1, outputTokens: 2, thoughtsTokens: 3, cachedTokens: 0 }, startedAt: "a", finishedAt: "b" };
    serviceMock.get.mockResolvedValueOnce(done);
    await expect(caller({ id: 1, role: "admin" }).get({ id: ID })).resolves.toEqual(done);
    serviceMock.get.mockResolvedValueOnce(null);
    await expect(caller({ id: 1, role: "admin" }).get({ id: ID })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
