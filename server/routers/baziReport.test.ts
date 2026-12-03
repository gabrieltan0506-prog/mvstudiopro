import { TRPCError } from "@trpc/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { router } from "../_core/trpc";
import type { TrpcContext } from "../_core/context";
import { BaziReportExportError } from "../services/baziReport/exportPdf";
import { baziReportProcedures } from "./baziReport";

const exportMock = vi.hoisted(() => vi.fn());
vi.mock("../services/baziReport/exportPdf", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../services/baziReport/exportPdf")>();
  return { ...actual, exportBaziReportPdf: exportMock };
});

const testRouter = router({ ...baziReportProcedures });
const caller = (user: { id: number; role: string } | null) => testRouter.createCaller({ user } as unknown as TrpcContext);
const JOB = `bz_${"a".repeat(32)}`;

beforeEach(() => exportMock.mockReset());

describe("baziReportProcedures.exportPdf", () => {
  it("未登录拒绝", async () => {
    await expect(caller(null).exportPdf({ jobId: JOB })).rejects.toBeInstanceOf(TRPCError);
    expect(exportMock).not.toHaveBeenCalled();
  });

  it("单号格式不对在入参校验就拒绝", async () => {
    await expect(caller({ id: 7, role: "user" }).exportPdf({ jobId: "x" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(exportMock).not.toHaveBeenCalled();
  });

  it("只回 { url }；把请求者身份原样交给服务", async () => {
    exportMock.mockResolvedValue({ url: "https://dl.example.test/a.pdf", fileName: "命理细断-x.pdf", reused: false });
    await expect(caller({ id: 7, role: "user" }).exportPdf({ jobId: JOB })).resolves.toEqual({ url: "https://dl.example.test/a.pdf" });
    expect(exportMock).toHaveBeenCalledWith({ id: 7, role: "user" }, { jobId: JOB });
  });

  it("业务错误原样给前台；其他错误只给通用句", async () => {
    exportMock.mockRejectedValueOnce(new BaziReportExportError("NOT_FOUND", "没有找到这份报告"));
    await expect(caller({ id: 7, role: "user" }).exportPdf({ jobId: JOB })).rejects.toMatchObject({ code: "NOT_FOUND", message: "没有找到这份报告" });
    exportMock.mockRejectedValueOnce(new Error("pdf-worker returned 500: secret detail"));
    await expect(caller({ id: 7, role: "user" }).exportPdf({ jobId: JOB })).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR", message: "导出暂时不可用，请稍后再试" });
  });
});
