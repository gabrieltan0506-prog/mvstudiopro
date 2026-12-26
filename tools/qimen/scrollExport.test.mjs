import A from "node:assert/strict";
import { readFileSync } from "node:fs";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { launch } from "puppeteer";
import { electionCalendar } from "./election.mjs";
import { electionView } from "./electionView.mjs";

const bundle = await build({
  entryPoints: [fileURLToPath(new URL("./scrollExport.mjs", import.meta.url))],
  bundle: true,
  format: "esm",
  write: false,
});
const moduleUrl =
  "data:text/javascript;charset=utf-8," +
  encodeURIComponent(bundle.outputFiles[0].text);
const style = readFileSync(
  new URL("./shell.html", import.meta.url),
  "utf8"
).match(/<style>[\s\S]*?<\/style>/)[0];
const browser = await launch({
  headless: "shell",
  args: ["--disable-background-networking"],
});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(String(e)));
  page.on("request", r => {
    if (/^https?:/.test(r.url())) errors.push(r.url());
  });
  await page.setOfflineMode(true);
  await page.setContent("<!doctype html><title>奇门研习</title><main></main>");
  const entries = [];
  for (const [time, title] of [
    ["2026-12-28T12:55", "奇门开泰-万象呈祥"],
    ["2026-04-09T08:55", "玉柱凝辉-碧空如洗"],
    ["2026-02-13T14:55", "山川毓秀-万物丰成"],
  ]) {
    const row = electionCalendar(time, 1).rows[0],
      period = row.periods[0];
    const item = period.check[0] ?? period.reviewed[0],
      cell = period.board.cells[item.n];
    entries.push({ row, index: period.check.indexOf(item), title });
    const suffix = [
      row.date,
      period.hour + "时",
      item.direction + cell.door + "门",
    ].join("-");
    const result = await page.evaluate(
      async (url, html, name) => {
        const { bindScrollExport } = await import(url);
        const root = document.querySelector("main");
        root.innerHTML = html;
        bindScrollExport(root, name);
        const svg = root.querySelector(".scroll-sheet svg"),
          save = root.querySelector("[data-save-scroll]"),
          print = root.querySelector("[data-print-scroll]");
        const result = { label: svg.getAttribute("aria-label"), downloads: 0 };
        // 只截住浏览器的落盘和打印对话框，SVG 解码、画布及 PNG 编码走实际导出。
        HTMLAnchorElement.prototype.click = function () {
          result.downloads++;
          result.filename = this.download;
          result.href = this.href;
        };
        window.print = () => {
          result.printed = document.title;
          result.same = document
            .querySelector("#print-scroll svg")
            .isEqualNode(svg);
        };
        print.click();
        result.clean = !document.querySelector("#print-scroll");
        result.restored = document.title;
        await save.onclick();
        result.error = root.querySelector(".scroll-status").textContent;
        if (result.href) {
          const blob = await (await fetch(result.href)).blob();
          const bitmap = await createImageBitmap(blob);
          result.picture = [blob.type, bitmap.width, bitmap.height];
          bitmap.close();
        }
        const pending = save.onclick();
        root.replaceChildren();
        await pending;
        result.disabled = save.disabled;
        return result;
      },
      moduleUrl,
      electionView(row, period, item),
      suffix
    );
    A.equal(
      result.label,
      title.replace("-", " · ") + "　" + item.direction + cell.door + "门"
    );
    A.equal(result.error, "");
    A.deepEqual(result.picture, ["image/png", 3564, 2520]);
    A.equal(result.filename, title + "-" + suffix + ".png");
    A.equal(result.printed, title + "-" + suffix);
    A.equal(result.downloads, 1);
    A.equal(result.disabled, false);
    A.ok(result.same && result.clean);
    A.equal(result.restored, "奇门研习");
  }
  await page.setContent(
    "<!doctype html><title>奇门研习</title>" + style + "<main>不应入册</main>"
  );
  const book = await page.evaluate(
    async (url, rows) => {
      const { printScrollBook } = await import(url);
      const items = rows.map(({ row, index }) => {
        const period = row.periods[0];
        return {
          row,
          period,
          item: index < 0 ? period.reviewed[0] : period.check[index],
        };
      });
      const name = "三门时方分册";
      let calls = 0,
        sheet,
        title;
      window.print = () => {
        calls++;
        sheet = document.querySelector("#print-scroll");
        title = document.title;
        printScrollBook(items, name);
      };
      printScrollBook([], name);
      let rejected = false;
      try {
        printScrollBook([items[0], { ...items[1], item: items[2].item }], name);
      } catch {
        rejected = true;
      }
      printScrollBook(items, name);
      const restored = () =>
        document.title === "奇门研习" &&
        !document.querySelector("#print-scroll");
      const clean = restored();
      window.print = () => {
        throw Error("模拟打印失败");
      };
      let recovered = false;
      try {
        printScrollBook(items, name);
      } catch (e) {
        recovered = e.message === "模拟打印失败" && restored();
      }
      // 复用实际打印时截取的矢量节点，在无头浏览器里交给 PDF 打印后端。
      document.body.append(sheet);
      return {
        rejected,
        recovered,
        calls,
        title,
        clean,
        ids: sheet.querySelectorAll("[id]").length,
        titles: [...sheet.children].map(svg => svg.dataset.scrollTitle),
      };
    },
    moduleUrl,
    entries
  );
  A.deepEqual(book, {
    rejected: true,
    recovered: true,
    calls: 1,
    title: "三门时方分册",
    clean: true,
    ids: 0,
    titles: entries.map(e => e.title),
  });
  const pdf = await getDocument({
    data: await page.pdf({ preferCSSPageSize: true, printBackground: true }),
    useSystemFonts: true,
  }).promise;
  try {
    A.equal(pdf.numPages, entries.length);
    for (const [i, { row, title }] of entries.entries()) {
      const printed = await pdf.getPage(i + 1);
      A.ok(
        Math.abs(printed.view[2] - 842) < 2 &&
          Math.abs(printed.view[3] - 595) < 2
      );
      const text = (await printed.getTextContent()).items
        .map(t => t.str)
        .join("")
        .replace(/\s/g, "");
      for (const word of [
        ...title.split("-"),
        row.periods[0].hour + "时",
        row.periods[0].start,
      ])
        A.ok(text.includes(word), word + " " + text);
      A.ok(!text.includes("不应入册"));
    }
  } finally {
    await pdf.destroy();
  }
  A.deepEqual(errors, []);
  console.log("三页分册 A4 横向、顺序、矢量题名、失效与异常清理通过");
  console.log("三门横卷 PNG 3564×2520、题名、打印副本与过期拦截通过");
} finally {
  await browser.close();
}
