import puppeteer from "puppeteer";
import { attachWorkbook, tableau } from "./tableau";
import { prepareBook } from "./index";

// 只能從本地已驗證的資料產生，不接受傳入網頁、腳本或任意網址。
export async function exportBook(...args: Parameters<typeof prepareBook>) {
  const book = prepareBook(...args);
  const browser = await puppeteer.launch({
    headless: "shell",
    args: [
      "--disable-background-networking",
      "--disable-extensions",
      "--disable-sync",
      "--no-first-run",
      "--disable-component-update",
    ],
  });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 794, height: 1123, deviceScaleFactor: 1 });
    await page.setRequestInterception(true);
    page.on("request", r =>
      r.url().startsWith("data:image/") ? r.continue() : r.abort()
    );
    await page.emulateMediaType("print");
    await page.setContent(book.html, { waitUntil: "load" });
    const report = await page.evaluate(async () => {
      await document.fonts.ready;
      const missing = Array.from(
        document.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')
      )
        .filter(a => !document.getElementById(a.hash.slice(1)))
        .map(a => a.hash);
      const pages = Array.from(
        document.querySelectorAll<HTMLElement>("section.page")
      ).map((s, i) => {
        const b = s.querySelector<HTMLElement>(".body"),
          z = s.querySelector<HTMLElement>(".zz");
        let lo = 0.88,
          hi = 1.22,
          gap = 0;
        if (b && z) {
          const height = b.getBoundingClientRect().height;
          // 兩張圖表只收緊密集內容的空隙，保留字級及原有過版樣式。
          if (s.id === "guard-map" || s.id === "working-map") {
            lo = 1;
            if (z.getBoundingClientRect().height > height - 3)
              z.classList.add("map-tight");
          }
          for (let n = 0; n < 14; n++) {
            const mid = (lo + hi) / 2;
            z.style.zoom = String(mid);
            if (z.getBoundingClientRect().height <= height - 3) lo = mid;
            else hi = mid;
          }
          z.style.zoom = String(lo);
          gap = Math.round(height - z.getBoundingClientRect().height);
        }
        const over = Array.from(
          s.querySelectorAll<HTMLElement>("p,div,td,h1,h2,header,footer")
        )
          .filter(k => k.clientWidth && k.scrollWidth > k.clientWidth + 3)
          .map(k => k.className || k.tagName);
        return { page: i + 1, id: s.id, k: +lo.toFixed(3), gap, over };
      });
      return {
        pages,
        missing: Array.from(new Set(missing)),
        imgs: Array.from(document.images).map(i => i.naturalWidth),
      };
    });
    if (
      report.missing.length ||
      report.imgs.some(w => !w) ||
      report.pages.length !== book.order.length
    )
      throw Error("命書頁面、圖像或書內連結缺漏");
    const invalid = report.pages.filter(
      (p, i) => p.gap < 0 || p.over.length || p.id !== book.order[i]
    );
    if (invalid.length)
      throw Error(
        "命書排版須覆核，第 " + invalid.map(p => p.page).join("、") + " 頁"
      );
    const pdf = await page.pdf({
      format: "A4",
      printBackground: true,
      preferCSSPageSize: true,
      tagged: true,
      outline: true,
      timeout: 120000,
      waitForFonts: true,
    });
    if (Buffer.from(pdf.subarray(0, 5)).toString() !== "%PDF-")
      throw Error("命書匯出格式不符");
    return {
      pdf: await attachWorkbook(
        pdf,
        await tableau(book.report, args[3]?.edition?.cover?.working)
      ),
      report,
      order: book.order,
      version: book.version,
      languages: book.languages,
      cacheKey: book.cacheKey,
    };
  } finally {
    await browser.close();
  }
}
