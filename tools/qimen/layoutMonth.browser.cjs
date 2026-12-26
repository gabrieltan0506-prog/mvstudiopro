const A = require("node:assert/strict"),
  { launch } = require("puppeteer"),
  { pathToFileURL } = require("node:url");
(async () => {
  const b = await launch({
    headless: "shell",
    args: ["--disable-background-networking"],
  });
  try {
    const p = await b.newPage(),
      errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.setOfflineMode(true);
    const set = (id, value) =>
      p.$eval(
        "#" + id,
        (el, v) => {
          el.value = v;
          el.dispatchEvent(new Event("input", { bubbles: true }));
        },
        value
      );
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 940 });
      await p.goto(pathToFileURL(process.argv[2]).href);
      await set("time", "2027-01-09T10:55");
      await p.click("#manual > summary");
      await p.waitForSelector("#layoutMonthRun", { visible: true });
      for (const n of [3, 4, 6, 7])
        await p.click('.plan-directions input[value="' + n + '"]');
      const run = () => p.click("#layoutMonthRun");
      await run();
      await p.waitForFunction(
        () => !document.querySelector("#layoutMonthRun").disabled
      );
      const text = sel => p.$eval(sel, n => n.textContent);
      A.match(
        await text("#layoutMonthStatus"),
        /374.*6 个时段共 9 盘.*3 盘四害待解/
      );
      const panel = "#layoutMonthResult";
      A.equal((await p.$$(panel + " details")).length, 12);
      A.equal((await p.$$(panel + " input")).length, 9);
      const summary = panel + ">div:nth-of-type(4) summary";
      await p.click(summary);
      await p.waitForSelector(".layout-sheet");
      A.match(
        await text(".layout-sheet"),
        /顺转7宫.*正西生门.*青龙回首.*丙入墓.*正西生门.*无四害/s
      );
      A.equal((await p.$$(".layout-sheet [data-slot]")).length, 18);
      A.ok(
        await p.$eval(panel, n => n.scrollWidth <= n.clientWidth + 1),
        "width " + width
      );
      await p.click(panel + " input");
      A.match(await text("#layoutMonthPrint"), /8 盘/);
      const title = await p.title();
      await p.evaluate(() => {
        window.print = () => {
          const sheet = document.querySelector("#print-scroll");
          window.book = [
            sheet.children.length,
            sheet.querySelectorAll("[data-slot]").length,
            sheet.textContent.includes("四害待解"),
            sheet.textContent.includes("逆转"),
          ];
          window.proof = sheet.outerHTML;
        };
      });
      await p.click("#layoutMonthPrint");
      A.deepEqual(await p.evaluate(() => window.book), [8, 144, false, false]);
      A.equal(await p.$("#print-scroll"), null);
      A.equal(await p.title(), title);
      if (width === 1280 && process.argv[3]) {
        await p.evaluate(() =>
          document.body.insertAdjacentHTML("beforeend", window.proof)
        );
        await p.pdf({
          path: process.argv[3],
          preferCSSPageSize: true,
          printBackground: true,
        });
        await p.evaluate(() =>
          document.querySelector("#print-scroll").remove()
        );
      }
      await set("layoutMonth", "2027-02");
      A.equal(await text(panel), "");
      await run();
      await p.waitForFunction(() =>
        document
          .querySelector("#layoutMonthStatus")
          .textContent.includes("已核至")
      );
      await p.click('.plan-directions input[value="3"]');
      A.equal(await text(panel), "");
      A.equal(await text("#layoutMonthStatus"), "");
      await p.click("#manual > summary");
      await p.click("#chaibu");
      A.equal(await p.$("#layoutMonthPrint"), null);
      A.deepEqual(errors, []);
      console.log("整月布局和选印通过", width);
    }
  } finally {
    await b.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
