import { readingDeniedMessage } from "../../../shared/fullReportOrder";

// 僅服務端使用。以 generation 做條件寫入，下載版本消失不能解讀為空帳。
export type Stored = { bytes: Buffer; generation: string };
export interface Vault {
  read(key: string): Promise<Stored | null>;
  put(key: string, bytes: Buffer, generation: string): Promise<void>;
}
export const privateVault: Vault = {
  async read(key) {
    const gcs = await import("../gcs");
    try {
      const res = await gcs.downloadGcsObjectVersioned({
        gcsUri: "gs://" + gcs.getGcsBucketName() + "/" + key,
      });
      return { bytes: res.buffer, generation: res.generation };
    } catch (e) {
      if (e instanceof Error && e.message === "gcs_stat_failed:404")
        return null;
      throw e;
    }
  },
  async put(key, bytes, generation) {
    if (!/^\d+$/.test(generation)) throw Error("无效的存档版本");
    const { uploadBufferToGcs } = await import("../gcs");
    await uploadBufferToGcs({
      objectName: key,
      buffer: bytes,
      contentType: key.endsWith(".pdf")
        ? "application/pdf"
        : "application/json",
      ifGenerationMatch: generation,
    });
  },
};
export class ReadingError extends Error {}
export function denied(): never {
  throw new ReadingError(readingDeniedMessage);
}
export function root(userId: number) {
  if (!Number.isSafeInteger(userId) || userId < 1) denied();
  return "bazi-diagnosis/" + userId + "/full-report-v1/";
}
export const encode = (value: unknown) => Buffer.from(JSON.stringify(value));
export function decode<T>(input: Stored): T {
  return JSON.parse(input.bytes.toString("utf-8")) as T;
}
