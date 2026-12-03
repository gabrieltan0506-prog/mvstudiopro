/**
 * 「命理细断」整份报告导出 PDF。
 *
 * 链路（复用现成，不新造）：读结果（诊断链路的 getBaziDiagnosis，只能读到本人的单）→ 服务端模板渲成自包含 HTML
 * （reportHtml.ts）→ 现有 Cloud Run pdf-worker（pdfWorkerClient.fetchPdfBufferFromWorker：A4、尊重 @page、
 * printBackground、中文字体）→ 校验 %PDF 魔数 → 落 PDF 导出桶（与审片报告 / 知识卡导出同桶口径）→ 带下载文件名的 V4 签名链接。
 *
 * 规矩：
 *   · 只能导出本人的、已完成的单；
 *   · 站长专属内容只在「请求者是管理员本人 且 该单本来就含站长专属内容」时进 PDF，其余一律剔除；
 *   · 同一单、同一内容重复导出复用已生成的文件（缓存键 = 模板版本 + 剔除后的结果 + 封面图指纹）；
 *   · 导出不扣积分；PDF 与文件名里不出现模型名、供应商名；文件名「命理细断-<题名>.pdf」。
 *
 * 存档：<PDF 导出桶>/bazi-diagnosis/<uid>/<jobId>/export/<受众>-<键>.pdf（只增不删）。
 */
import { createHash } from "node:crypto";
import { BAZI_CUSTOM_SERVICE } from "../../../shared/baziDiagnosis";
import { z } from "zod";
import type { BaziDiagnosisView, BaziTopicSection } from "../../../shared/baziDiagnosis";
import { BAZI_DIAGNOSIS_ROOT, BAZI_JOB_ID_RE } from "../baziDiagnosis/constants";
import { isAdminSelf } from "../baziDiagnosis/hits";
import type { BaziCoverRecord } from "./coverImage";
import { BAZI_REPORT_TEMPLATE_VERSION, renderBaziReportHtml } from "./reportHtml";

export const baziReportExportInputSchema = z.object({ jobId: z.string().regex(BAZI_JOB_ID_RE) });
export type BaziReportExportInput = z.infer<typeof baziReportExportInputSchema>;
export type BaziReportUser = { id: number; role?: string | null };

/** 业务错误：路由层映射为 TRPCError（message 即前台可见文案） */
export class BaziReportExportError extends Error {
  constructor(readonly code: "BAD_REQUEST" | "NOT_FOUND" | "SERVICE_UNAVAILABLE" | "INTERNAL_SERVER_ERROR", message: string) {
    super(message);
    this.name = "BaziReportExportError";
  }
}

export const BAZI_PDF_MAGIC = "%PDF";
/** 下载链接有效期（每次导出现签；文件本身长期保留，重复导出复用） */
export const BAZI_PDF_SIGN_TTL_SECONDS = 3600;

export type BaziReportExportDeps = {
  /** 诊断链路的查询函数（只读本人前缀；别人的单读不到） */
  getDiagnosis: (user: BaziReportUser, input: { jobId: string }) => Promise<BaziDiagnosisView>;
  /** 封面图登记（用于缓存键与现签地址） */
  coverRecord: (userId: number, jobId: string) => Promise<BaziCoverRecord | null>;
  signCover: (userId: number, jobId: string) => Promise<string | null>;
  exists: (objectName: string) => Promise<boolean>;
  htmlToPdf: (html: string) => Promise<Buffer>;
  /** 读站内静态文件（如 /guoxue/wechat-qr.png）；读不到返回 null */
  readStaticAsset: (urlPath: string) => Promise<Buffer | null>;
  upload: (objectName: string, buffer: Buffer) => Promise<void>;
  signDownload: (objectName: string, fileName: string) => Promise<string>;
  log: (line: string) => void;
};

let gcsModule: typeof import("../gcs") | undefined;
async function gcs() {
  gcsModule ??= await import("../gcs");
  return gcsModule;
}

const realDeps: BaziReportExportDeps = {
  // 诊断链路的查询函数（server/services/baziDiagnosis/service.ts 导出）；运行时才载入
  getDiagnosis: async (user, input) => (await import("../baziDiagnosis/service")).getBaziDiagnosis(user, input),
  coverRecord: async (userId, jobId) => (await import("./coverImage")).readBaziCoverRecord(userId, jobId),
  signCover: async (userId, jobId) => (await import("./coverImage")).signBaziCoverImageUrl(userId, jobId),
  exists: async (objectName) => {
    const g = await gcs();
    try {
      await g.statGcsObjectVersion({ gcsUri: `gs://${g.resolvePdfExportBucketName()}/${objectName}` });
      return true;
    } catch (error) {
      if (error instanceof Error && /^gcs_stat_failed:404(?:$|:)/.test(error.message)) return false;
      throw error;
    }
  },
  htmlToPdf: async (html) => (await import("../pdfWorkerClient")).fetchPdfBufferFromWorker(html),
  // 站内静态文件：源码里的 client/public（容器内整仓拷贝），其次是构建产物 server/_core/public
  readStaticAsset: async (urlPath) => {
    const rel = String(urlPath || "").replace(/^\/+/, "");
    if (!/^[a-z0-9_\-/]+\.(png|jpe?g)$/i.test(rel) || rel.includes("..")) return null;
    const { readFile } = await import("node:fs/promises");
    const path = await import("node:path");
    for (const root of ["client/public", "server/_core/public"]) {
      try {
        return await readFile(path.resolve(process.cwd(), root, rel));
      } catch {
        // 换下一个目录
      }
    }
    return null;
  },
  upload: async (objectName, buffer) => {
    const g = await gcs();
    // 条件创建：同名已存在即视为已生成（内容按键唯一），不覆盖
    await g.uploadBufferToGcsIfAbsent({ bucket: g.resolvePdfExportBucketName(), objectName, buffer, contentType: "application/pdf" });
  },
  // 照审片报告导出的做法：带 attachment 文件名的 V4 签名（中文文件名走 RFC 5987）
  signDownload: async (objectName, fileName) => {
    const { Storage } = await import("@google-cloud/storage");
    const g = await gcs();
    const creds = JSON.parse(String(process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON || "{}")) as { client_email?: string; private_key?: string; project_id?: string };
    const storage = new Storage({ credentials: { client_email: creds.client_email, private_key: creds.private_key }, projectId: creds.project_id });
    const [url] = await storage.bucket(g.resolvePdfExportBucketName()).file(objectName).getSignedUrl({
      version: "v4",
      action: "read",
      expires: Date.now() + BAZI_PDF_SIGN_TTL_SECONDS * 1000,
      responseDisposition: baziPdfContentDisposition(fileName),
    });
    return url;
  },
  log: (line) => console.log(line),
};

/** 「命理细断-<题名>.pdf」：去掉文件名非法字符，题名过长截断 */
export function baziPdfFileName(view: BaziDiagnosisView): string {
  const title = String(view.frame?.cover?.titleZh || "")
    .replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40);
  return `命理细断-${title || "报告"}.pdf`;
}

export function baziPdfContentDisposition(fileName: string): string {
  return `attachment; filename="bazi-report.pdf"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

/** 剔除站长专属（各节 adminOnlyZh 与 adminOnlyOtherZh）：非管理员本人一律去掉；管理员本人只保留结果里本来就有的 */
export function viewForAudience(view: BaziDiagnosisView, user: BaziReportUser): { view: BaziDiagnosisView; admin: boolean } {
  const adminSelf = isAdminSelf(user);
  const adminOther = adminSelf && view.adminOnlyOtherZh?.length ? view.adminOnlyOtherZh : undefined;
  const sections = view.sections?.map((s): BaziTopicSection => {
    if (adminSelf && s.adminOnlyZh?.length) return s;
    const { adminOnlyZh: _drop, ...rest } = s;
    return rest;
  });
  const admin = adminSelf && (!!sections?.some((s) => s.adminOnlyZh?.length) || !!adminOther);
  // 导出只要正文：去掉与版面无关、可能随查询变化的字段
  const { errorZh: _e, refunded: _r, chargedCredits: _c, adminOnlyOtherZh: _o, ...rest } = view;
  return { view: { ...rest, chargedCredits: 0, ...(sections ? { sections } : {}), ...(adminOther ? { adminOnlyOtherZh: adminOther } : {}) } as BaziDiagnosisView, admin };
}

function stripQuery(url: string): string {
  try {
    const u = new URL(url);
    return `${u.host}${u.pathname}`;
  } catch {
    return url.slice(0, 200);
  }
}

/** 缓存键：模板版本 + 剔除后的结果（封面地址换成图片指纹，签名每次都变不能进键） */
export function baziPdfCacheKey(view: BaziDiagnosisView, coverFingerprint: string, qrFingerprint = "none"): string {
  const normalized = view.frame ? { ...view, frame: { ...view.frame, cover: { ...view.frame.cover, imageUrl: coverFingerprint } } } : view;
  return createHash("sha256")
    .update(JSON.stringify({ v: BAZI_REPORT_TEMPLATE_VERSION, view: normalized, qr: qrFingerprint, svc: { email: BAZI_CUSTOM_SERVICE.email, text: BAZI_CUSTOM_SERVICE.textZh } }))
    .digest("hex")
    .slice(0, 24);
}

export function baziPdfObjectName(userId: number, jobId: string, admin: boolean, key: string): string {
  return `${BAZI_DIAGNOSIS_ROOT}/${userId}/${jobId}/export/${admin ? "admin" : "user"}-${key}.pdf`;
}

function isDiagnosisNotFound(error: unknown): boolean {
  const err = error as { name?: string; code?: string };
  return err?.name === "BaziDiagnosisError" && (err.code === "NOT_FOUND" || err.code === "BAD_REQUEST");
}

const inflight = new Map<string, Promise<{ url: string; fileName: string; reused: boolean }>>();

/** 仅测试用 */
export function resetBaziReportExportRuntimeForTest() {
  inflight.clear();
}

export async function exportBaziReportPdf(
  user: BaziReportUser,
  input: BaziReportExportInput,
  deps: Partial<BaziReportExportDeps> = {},
): Promise<{ url: string; fileName: string; reused: boolean }> {
  const d = { ...realDeps, ...deps };
  const parsed = baziReportExportInputSchema.safeParse(input);
  if (!parsed.success) throw new BaziReportExportError("BAD_REQUEST", "报告编号无效");
  const { jobId } = parsed.data;

  let raw: BaziDiagnosisView;
  try {
    raw = await d.getDiagnosis(user, { jobId });
  } catch (error) {
    if (isDiagnosisNotFound(error)) throw new BaziReportExportError("NOT_FOUND", "没有找到这份报告");
    d.log(`[baziReportPdf] read_failed job=${jobId} user=${user.id} ${error instanceof Error ? error.name : "error"}`);
    throw new BaziReportExportError("SERVICE_UNAVAILABLE", "报告暂时读不到，请稍后再试");
  }
  // 双保险：查询函数只读本人前缀；这里再核一次单号一致
  if (!raw || raw.jobId !== jobId) throw new BaziReportExportError("NOT_FOUND", "没有找到这份报告");
  if (raw.status !== "done" || !raw.sections?.length) throw new BaziReportExportError("BAD_REQUEST", "报告完成后才能导出");

  const { view, admin } = viewForAudience(raw, user);

  // 封面图：优先按登记现签（不沿用可能过期的旧链接）；指纹用图片 SHA
  let coverUrl: string | null = null;
  let coverFingerprint = "none";
  try {
    const record = await d.coverRecord(user.id, jobId);
    if (record?.objectName) {
      coverUrl = await d.signCover(user.id, jobId);
      coverFingerprint = `sha256:${record.sha256}`;
    }
  } catch (error) {
    d.log(`[baziReportPdf] cover_lookup_failed job=${jobId} ${error instanceof Error ? error.name : "error"}`);
  }
  if (!coverUrl && view.frame?.cover?.imageUrl) {
    coverUrl = view.frame.cover.imageUrl;
    coverFingerprint = `url:${stripQuery(coverUrl)}`;
  }

  // 联系卡二维码：读站内静态文件内嵌（读不到只显示邮箱，不报错）
  let qrDataUri: string | null = null;
  let qrFingerprint = "none";
  if (BAZI_CUSTOM_SERVICE.wechatQrUrl) {
    try {
      const buf = await d.readStaticAsset(BAZI_CUSTOM_SERVICE.wechatQrUrl);
      const mime = buf && buf.length > 8 ? (buf[0] === 0x89 && buf[1] === 0x50 ? "image/png" : buf[0] === 0xff && buf[1] === 0xd8 ? "image/jpeg" : null) : null;
      if (buf && mime) {
        qrDataUri = `data:${mime};base64,${buf.toString("base64")}`;
        qrFingerprint = createHash("sha256").update(buf).digest("hex");
      } else {
        d.log(`[baziReportPdf] qr_missing job=${jobId}`);
      }
    } catch (error) {
      d.log(`[baziReportPdf] qr_read_failed job=${jobId} ${error instanceof Error ? error.name : "error"}`);
    }
  }

  const key = baziPdfCacheKey(view, coverFingerprint, qrFingerprint);
  const objectName = baziPdfObjectName(user.id, jobId, admin, key);
  const fileName = baziPdfFileName(view);

  const running = inflight.get(objectName);
  if (running) return running;
  const task = (async () => {
    if (await d.exists(objectName)) {
      d.log(`[baziReportPdf] reuse job=${jobId} user=${user.id} key=${key}`);
      return { url: await d.signDownload(objectName, fileName), fileName, reused: true };
    }
    const html = renderBaziReportHtml(view, { coverImageUrl: coverUrl, wechatQrDataUri: qrDataUri });
    let pdf: Buffer;
    try {
      pdf = await d.htmlToPdf(html);
    } catch (error) {
      d.log(`[baziReportPdf] worker_failed job=${jobId} ${error instanceof Error ? error.message.slice(0, 200) : "error"}`);
      throw new BaziReportExportError("SERVICE_UNAVAILABLE", "导出暂时不可用，请稍后再试");
    }
    // 排版服务出错时可能回 HTML 错误页：不校验就会把错误页当 PDF 交付
    if (!pdf?.length || pdf.subarray(0, 4).toString("latin1") !== BAZI_PDF_MAGIC) {
      d.log(`[baziReportPdf] not_a_pdf job=${jobId} bytes=${pdf?.length ?? 0}`);
      throw new BaziReportExportError("SERVICE_UNAVAILABLE", "导出暂时不可用，请稍后再试");
    }
    try {
      await d.upload(objectName, pdf);
      const url = await d.signDownload(objectName, fileName);
      d.log(`[baziReportPdf] done job=${jobId} user=${user.id} key=${key} bytes=${pdf.length} admin=${admin}`);
      return { url, fileName, reused: false };
    } catch (error) {
      d.log(`[baziReportPdf] store_failed job=${jobId} ${error instanceof Error ? error.message.slice(0, 200) : "error"}`);
      throw new BaziReportExportError("SERVICE_UNAVAILABLE", "导出暂时不可用，请稍后再试");
    }
  })();
  inflight.set(objectName, task);
  try {
    return await task;
  } finally {
    inflight.delete(objectName);
  }
}
