import { PDF_IMPORT_ASSETS } from "@shared/documentImportAssets";

// 仅读取本地文本层。文件、原文和指标均不进入订单、日志、问答或存储。
export async function readCheckup(file: File, signal: AbortSignal) {
  if (!file.size || file.size > 8 * 1024 * 1024)
    throw Error("请选择不超过 8 MB 的报告。");
  if (/\.(txt|csv)$/i.test(file.name)) return file.text();
  if (!/\.pdf$/i.test(file.name)) throw Error("请选择 PDF、TXT 或 CSV 文件。");
  const pdf = await import("pdfjs-dist");
  pdf.GlobalWorkerOptions.workerSrc = PDF_IMPORT_ASSETS + "pdf.worker.mjs";
  const data = new Uint8Array(await file.arrayBuffer());
  signal.throwIfAborted();
  const task = pdf.getDocument({
    data,
    isEvalSupported: false,
    cMapUrl: PDF_IMPORT_ASSETS + "cmaps/",
    cMapPacked: true,
    standardFontDataUrl: PDF_IMPORT_ASSETS + "standard_fonts/",
    disableFontFace: true,
  });
  const cancel = () => void task.destroy().catch(() => {});
  signal.addEventListener("abort", cancel, { once: true });
  try {
    const doc = await task.promise;
    if (doc.numPages > 32) throw Error("请选取报告中的检验页，最多 32 页。");
    const lines: string[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      signal.throwIfAborted();
      const page = await doc.getPage(i);
      const data = await page.getTextContent();
      const rows = new Map<number, string[]>();
      for (const part of data.items)
        if ("str" in part) {
          const y = Math.round(part.transform[5] / 3);
          const row = rows.get(y) ?? [];
          row.push(part.str);
          rows.set(y, row);
        }
      lines.push(...Array.from(rows.values(), v => v.join(" ")));
      page.cleanup();
    }
    return lines.join("\n");
  } finally {
    signal.removeEventListener("abort", cancel);
    await task.destroy().catch(() => {});
  }
}
export function labRows(raw: string) {
  return raw
    .split(/[\n；;]/)
    .filter(l => l.length <= 180)
    .map(s => s.normalize("NFKC").trim())
    .filter(
      s =>
        /血糖|血脂|糖化|胆固醇|膽固醇|甘油三[酯脂]|血压|血壓|肌酐|尿酸|蛋白|转氨酶|轉氨酶|ALT\b|AST\b|LDL|HDL|HbA1c|eGFR|GLU\b/i.test(
          s
        ) && /\d/.test(s)
    )
    .slice(0, 60);
}
export function comparison(value: string, low: string, high: string) {
  if (
    ![value, low, high].every(
      t => /^-?\d+(?:\.\d+)?$/.test(t.trim()) && Number.isFinite(Number(t))
    )
  )
    return "";
  if (+low >= +high) return "请核对参考区间上下限。";
  return +value < +low
    ? "低于本单下限"
    : +value > +high
      ? "高于本单上限"
      : "在填写的参考区间内";
}
