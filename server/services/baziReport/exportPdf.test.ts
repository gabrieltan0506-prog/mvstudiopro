import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BaziDiagnosisView } from "../../../shared/baziDiagnosis";
import type { BaziCoverRecord } from "./coverImage";
import { DEMO_BAZI_JOB_ID, demoBaziView } from "./demoFixture";
import {
  BaziReportExportError,
  baziPdfContentDisposition,
  baziPdfFileName,
  exportBaziReportPdf,
  resetBaziReportExportRuntimeForTest,
  viewForAudience,
  type BaziReportExportDeps,
} from "./exportPdf";

const OWNER = { id: 7, role: "user" };
const ADMIN = { id: 1, role: "admin" };
const PDF = Buffer.from("%PDF-1.7\n...fake...");

class FakeDiagnosisError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = "BaziDiagnosisError";
  }
}

/** 假诊断链路：按 (用户, jobId) 存单；别人的单与查询函数一致地报 NOT_FOUND */
function fakeDeps(jobs: Map<string, BaziDiagnosisView>, overrides: Partial<BaziReportExportDeps> = {}) {
  const objects = new Map<string, Buffer>();
  const htmls: string[] = [];
  const deps: BaziReportExportDeps = {
    getDiagnosis: vi.fn(async (user, input) => {
      const v = jobs.get(`${user.id}/${input.jobId}`);
      if (!v) throw new FakeDiagnosisError("NOT_FOUND", "找不到这次诊断");
      return structuredClone(v);
    }),
    coverRecord: async () => null,
    signCover: async () => null,
    exists: async (name) => objects.has(name),
    readStaticAsset: async () => null,
    htmlToPdf: vi.fn(async (html: string) => {
      htmls.push(html);
      return PDF;
    }),
    upload: vi.fn(async (name: string, buf: Buffer) => {
      objects.set(name, buf);
    }),
    signDownload: async (name, fileName) => `https://dl.example.test/${name}?fn=${encodeURIComponent(fileName)}`,
    log: () => {},
    ...overrides,
  };
  return { deps, objects, htmls };
}

beforeEach(() => resetBaziReportExportRuntimeForTest());

describe("exportBaziReportPdf 权限", () => {
  it("非本人的单：拒绝（读不到即 NOT_FOUND），不出 PDF", async () => {
    const jobs = new Map([[`7/${DEMO_BAZI_JOB_ID}`, demoBaziView()]]);
    const { deps } = fakeDeps(jobs);
    await expect(exportBaziReportPdf({ id: 8, role: "user" }, { jobId: DEMO_BAZI_JOB_ID }, deps)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(deps.htmlToPdf).not.toHaveBeenCalled();
  });

  it("查询结果的单号与请求不一致：按找不到处理", async () => {
    const other = `bz_${"f".repeat(32)}`;
    const jobs = new Map([[`7/${DEMO_BAZI_JOB_ID}`, demoBaziView({ jobId: other })]]);
    const { deps } = fakeDeps(jobs);
    await expect(exportBaziReportPdf(OWNER, { jobId: DEMO_BAZI_JOB_ID }, deps)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("未完成的单：拒绝", async () => {
    for (const status of ["queued", "running", "failed"] as const) {
      const jobs = new Map([[`7/${DEMO_BAZI_JOB_ID}`, demoBaziView({ status })]]);
      const { deps } = fakeDeps(jobs);
      await expect(exportBaziReportPdf(OWNER, { jobId: DEMO_BAZI_JOB_ID }, deps)).rejects.toMatchObject({ code: "BAD_REQUEST", message: "报告完成后才能导出" });
      expect(deps.htmlToPdf).not.toHaveBeenCalled();
    }
  });

  it("非法单号：拒绝，不查询", async () => {
    const { deps } = fakeDeps(new Map());
    await expect(exportBaziReportPdf(OWNER, { jobId: "../x" }, deps)).rejects.toBeInstanceOf(BaziReportExportError);
    expect(deps.getDiagnosis).not.toHaveBeenCalled();
  });

  it("读单出错（非找不到）：业务句，不泄漏原始错误", async () => {
    const { deps } = fakeDeps(new Map(), { getDiagnosis: async () => { throw new Error("gcs_download_failed:500:internal-bucket-name"); } });
    await expect(exportBaziReportPdf(OWNER, { jobId: DEMO_BAZI_JOB_ID }, deps)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE", message: "报告暂时读不到，请稍后再试" });
  });
});

describe("站长专属剔除", () => {
  it("普通用户：即使结果里带了站长专属也剔除", async () => {
    const jobs = new Map([[`7/${DEMO_BAZI_JOB_ID}`, demoBaziView()]]);
    const { deps, htmls, objects } = fakeDeps(jobs);
    await exportBaziReportPdf(OWNER, { jobId: DEMO_BAZI_JOB_ID }, deps);
    expect(htmls[0]).not.toContain("站长专属演示");
    expect(Array.from(objects.keys())[0]).toMatch(new RegExp(`^bazi-diagnosis/7/${DEMO_BAZI_JOB_ID}/export/user-[0-9a-f]{24}\\.pdf$`));
  });

  it("supervisor 不是管理员本人：剔除", () => {
    const { view, admin } = viewForAudience(demoBaziView(), { id: 2, role: "supervisor" });
    expect(admin).toBe(false);
    expect(view.sections!.some((s) => s.adminOnlyZh)).toBe(false);
  });

  it("管理员本人且单里本来就有：保留，并与普通版分开存", async () => {
    const jobs = new Map([[`1/${DEMO_BAZI_JOB_ID}`, demoBaziView()]]);
    const { deps, htmls, objects } = fakeDeps(jobs);
    await exportBaziReportPdf(ADMIN, { jobId: DEMO_BAZI_JOB_ID }, deps);
    expect(htmls[0]).toContain("站长专属演示");
    expect(Array.from(objects.keys())[0]).toContain("/export/admin-");
  });

  it("管理员本人但单里本来没有：不凭空出现", async () => {
    const plain = demoBaziView();
    plain.sections = plain.sections!.map(({ adminOnlyZh: _x, ...s }) => s);
    delete plain.adminOnlyOtherZh;
    const jobs = new Map([[`1/${DEMO_BAZI_JOB_ID}`, plain]]);
    const { deps, htmls, objects } = fakeDeps(jobs);
    await exportBaziReportPdf(ADMIN, { jobId: DEMO_BAZI_JOB_ID }, deps);
    expect(htmls[0]).not.toContain("站长专属");
    expect(Array.from(objects.keys())[0]).toContain("/export/user-");
  });
});

describe("站长专属 · 其他", () => {
  it("普通用户剔除 adminOnlyOtherZh；管理员本人保留并单独出一页", async () => {
    const jobs = new Map([[`7/${DEMO_BAZI_JOB_ID}`, demoBaziView()], [`1/${DEMO_BAZI_JOB_ID}`, demoBaziView()]]);
    const { deps, htmls } = fakeDeps(jobs);
    await exportBaziReportPdf(OWNER, { jobId: DEMO_BAZI_JOB_ID }, deps);
    expect(htmls[0]).not.toContain("站长专属其他演示");
    expect(htmls[0]).not.toContain('data-bz-kind="admin-other"');
    await exportBaziReportPdf(ADMIN, { jobId: DEMO_BAZI_JOB_ID }, deps);
    expect(htmls[1]).toContain('data-bz-kind="admin-other"');
    expect(htmls[1]).toContain("站长专属其他演示");
  });

  it("管理员本人：只有 adminOnlyOtherZh 时也按管理员版另存", () => {
    const v = demoBaziView();
    v.sections = v.sections!.map(({ adminOnlyZh: _x, ...s }) => s);
    expect(viewForAudience(v, ADMIN).admin).toBe(true);
    expect(viewForAudience(v, OWNER).view.adminOnlyOtherZh).toBeUndefined();
  });
});

describe("联系卡二维码", () => {
  const QR = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32, 1)]);

  it("读站内静态文件内嵌为 data URI", async () => {
    const jobs = new Map([[`7/${DEMO_BAZI_JOB_ID}`, demoBaziView()]]);
    const readStaticAsset = vi.fn(async () => QR);
    const { deps, htmls } = fakeDeps(jobs, { readStaticAsset });
    await exportBaziReportPdf(OWNER, { jobId: DEMO_BAZI_JOB_ID }, deps);
    expect(readStaticAsset).toHaveBeenCalledWith("/guoxue/wechat-qr.png");
    expect(htmls[0]).toContain(`src="data:image/png;base64,${QR.toString("base64")}"`);
    expect(htmls[0]).toContain("微信扫码");
    expect(htmls[0]).not.toContain('src="/guoxue/wechat-qr.png"');
  });

  it("读不到或读出错：只显示邮箱，照常导出", async () => {
    for (const readStaticAsset of [async () => null, async () => { throw new Error("EACCES"); }, async () => Buffer.from("not an image")]) {
      resetBaziReportExportRuntimeForTest();
      const jobs = new Map([[`7/${DEMO_BAZI_JOB_ID}`, demoBaziView()]]);
      const { deps, htmls } = fakeDeps(jobs, { readStaticAsset });
      await expect(exportBaziReportPdf(OWNER, { jobId: DEMO_BAZI_JOB_ID }, deps)).resolves.toBeTruthy();
      expect(htmls[0]).toContain("benjamintan0506@163.com");
      expect(htmls[0]).not.toContain("微信扫码");
    }
  });
});

describe("重复导出复用", () => {
  it("同一单第二次导出复用已生成文件，不再调排版服务；并发也只出一次", async () => {
    const jobs = new Map([[`7/${DEMO_BAZI_JOB_ID}`, demoBaziView()]]);
    const { deps } = fakeDeps(jobs);
    const [a, b] = await Promise.all([
      exportBaziReportPdf(OWNER, { jobId: DEMO_BAZI_JOB_ID }, deps),
      exportBaziReportPdf(OWNER, { jobId: DEMO_BAZI_JOB_ID }, deps),
    ]);
    expect(a.url).toBe(b.url);
    const c = await exportBaziReportPdf(OWNER, { jobId: DEMO_BAZI_JOB_ID }, deps);
    expect(c.reused).toBe(true);
    expect(c.url).toBe(a.url);
    expect(deps.htmlToPdf).toHaveBeenCalledTimes(1);
    expect(deps.upload).toHaveBeenCalledTimes(1);
  });

  it("封面签名地址每次都变也复用（按图片指纹）；封面图换了才重出", async () => {
    const jobs = new Map([[`7/${DEMO_BAZI_JOB_ID}`, demoBaziView()]]);
    let sha = "a".repeat(64);
    let n = 0;
    const { deps, htmls } = fakeDeps(jobs, {
      coverRecord: async () => ({ objectName: `bazi-diagnosis/7/${DEMO_BAZI_JOB_ID}/cover.png`, sha256: sha } as BaziCoverRecord),
      signCover: async () => `https://signed.example.test/cover.png?sig=${++n}`,
    });
    await exportBaziReportPdf(OWNER, { jobId: DEMO_BAZI_JOB_ID }, deps);
    expect(htmls[0]).toContain("https://signed.example.test/cover.png?sig=1");
    expect((await exportBaziReportPdf(OWNER, { jobId: DEMO_BAZI_JOB_ID }, deps)).reused).toBe(true);
    sha = "b".repeat(64);
    expect((await exportBaziReportPdf(OWNER, { jobId: DEMO_BAZI_JOB_ID }, deps)).reused).toBe(false);
    expect(deps.htmlToPdf).toHaveBeenCalledTimes(2);
  });

  it("排版服务回的不是 PDF：不交付、不落库", async () => {
    const jobs = new Map([[`7/${DEMO_BAZI_JOB_ID}`, demoBaziView()]]);
    const { deps, objects } = fakeDeps(jobs, { htmlToPdf: async () => Buffer.from("<html>error</html>") });
    await expect(exportBaziReportPdf(OWNER, { jobId: DEMO_BAZI_JOB_ID }, deps)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(objects.size).toBe(0);
  });
});

describe("文件名", () => {
  it("命理细断-<题名>.pdf，去非法字符；下载头用 RFC 5987", () => {
    expect(baziPdfFileName(demoBaziView())).toBe("命理细断-庚金坐库守成财.pdf");
    const v = demoBaziView();
    v.frame!.cover.titleZh = 'a/b:c*?"<>|d';
    expect(baziPdfFileName(v)).toBe("命理细断-abcd.pdf");
    expect(baziPdfFileName(demoBaziView({ frame: undefined }))).toBe("命理细断-报告.pdf");
    expect(baziPdfContentDisposition("命理细断-庚金坐库守成财.pdf")).toBe(
      `attachment; filename="bazi-report.pdf"; filename*=UTF-8''${encodeURIComponent("命理细断-庚金坐库守成财.pdf")}`,
    );
  });

  it("导出返回带文件名的链接", async () => {
    const jobs = new Map([[`7/${DEMO_BAZI_JOB_ID}`, demoBaziView()]]);
    const { deps } = fakeDeps(jobs);
    const r = await exportBaziReportPdf(OWNER, { jobId: DEMO_BAZI_JOB_ID }, deps);
    expect(r.fileName).toBe("命理细断-庚金坐库守成财.pdf");
    expect(r.url).toContain(encodeURIComponent("命理细断-庚金坐库守成财.pdf"));
  });
});
