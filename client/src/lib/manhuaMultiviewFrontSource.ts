import {
  evaluateManhuaPlainWhiteBorder,
  type ManhuaPlainBackgroundVerdict,
} from "@shared/manhuaMultiview";

/** 取样前把原图缩到长边 256 像素：边框判定不需要原分辨率，省内存省时间 */
const SAMPLE_MAX_SIDE = 256;
const LOAD_TIMEOUT_MS = 15_000;

/**
 * 2026-12-21：在浏览器里读原定妆图边框，判断是否干净白底。
 * 跨域读不了像素（CORS 污染画布）、加载失败、超时 → 返回 null，调用方照旧付费改图重出正面。
 */
export async function detectManhuaPlainWhiteBackground(url: string): Promise<ManhuaPlainBackgroundVerdict | null> {
  if (typeof document === "undefined" || !/^https:\/\//i.test(String(url || ""))) return null;
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      const timer = window.setTimeout(() => reject(new Error("timeout")), LOAD_TIMEOUT_MS);
      img.crossOrigin = "anonymous";
      img.decoding = "async";
      img.onload = () => {
        window.clearTimeout(timer);
        resolve(img);
      };
      img.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error("load_failed"));
      };
      img.src = url;
    });
    const naturalWidth = image.naturalWidth, naturalHeight = image.naturalHeight;
    if (!naturalWidth || !naturalHeight) return null;
    const scale = Math.min(1, SAMPLE_MAX_SIDE / Math.max(naturalWidth, naturalHeight));
    const width = Math.max(8, Math.round(naturalWidth * scale));
    const height = Math.max(8, Math.round(naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return null;
    context.drawImage(image, 0, 0, width, height);
    // 画布被跨域图片污染时这里抛 SecurityError → 落到 catch 返回 null
    const { data } = context.getImageData(0, 0, width, height);
    return evaluateManhuaPlainWhiteBorder(data, width, height);
  } catch {
    return null;
  }
}
