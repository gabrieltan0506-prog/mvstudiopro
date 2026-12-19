import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "../_core/context";

const mocks = vi.hoisted(() => ({ query: vi.fn(), census: vi.fn() }));
vi.mock("../growth/lowFanHighLikeQuery", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../growth/lowFanHighLikeQuery")>();
  return { ...actual, queryLowFanHighLike: mocks.query };
});
vi.mock("../growth/lowFanFieldCensus", () => ({ runLowFanFieldCensus: mocks.census }));
import { growthLowFanRouter } from "./growthLowFan";
import { LowFanQueryError } from "../growth/lowFanHighLikeQuery";

const caller = (user: { id: number; role: string } | null) => growthLowFanRouter.createCaller({ user } as unknown as TrpcContext);
beforeEach(() => { mocks.query.mockReset(); mocks.census.mockReset(); });

describe("growthLowFan 路由", () => {
  it("只限管理员：未登录、普通用户、监管角色都拒绝，且不触达查询", async () => {
    for (const user of [null, { id: 7, role: "user" }, { id: 8, role: "supervisor" }]) {
      await expect(caller(user).list({ platform: "douyin" })).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(caller(user).fieldCensus()).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    expect(mocks.query).not.toHaveBeenCalled();
    expect(mocks.census).not.toHaveBeenCalled();
  });

  it("管理员可查；入参校验；错误映射不带内部细节", async () => {
    mocks.query.mockResolvedValue({ items: [], truncated: false });
    await expect(caller({ id: 1, role: "admin" }).list({ platform: "douyin", keyword: " AI " })).resolves.toMatchObject({ items: [] });
    expect(mocks.query).toHaveBeenCalledWith({ platform: "douyin", keyword: "AI" });
    await expect(caller({ id: 1, role: "admin" }).list({ platform: "kuaishou" as "douyin" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    mocks.query.mockRejectedValueOnce(new LowFanQueryError("BUSY", "名单查询繁忙，请稍后再试"));
    await expect(caller({ id: 1, role: "admin" }).list({ platform: "douyin" })).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
    mocks.query.mockRejectedValueOnce(new Error("ENOENT /data/growth/secret-path"));
    await expect(caller({ id: 1, role: "admin" }).list({ platform: "douyin" })).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR", message: "名单暂时无法读取，请稍后重试" });
    mocks.census.mockResolvedValue({ samples: 0, paths: [] });
    await expect(caller({ id: 1, role: "admin" }).fieldCensus()).resolves.toEqual({ samples: 0, paths: [] });
  });
});
