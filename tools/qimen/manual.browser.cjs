const A = require("node:assert/strict");
const { launch } = require("puppeteer");
const { pathToFileURL } = require("node:url");

(async () => {
  const browser = await launch({
    headless: "shell",
    args: [
      "--disable-background-networking",
      "--disable-sync",
      "--no-first-run",
    ],
  });
  try {
    const page = await browser.newPage(),
      errors = [];
    page.on("pageerror", err => errors.push(err.message));
    page.on("request", r => {
      if (!["file:", "data:"].includes(new URL(r.url()).protocol))
        errors.push("外部请求");
    });
    const time = t =>
      page.$eval(
        "#time",
        (e, v) => {
          e.value = v;
          e.dispatchEvent(new Event("input", { bubbles: true }));
        },
        t
      );
    const text = sel => page.$eval(sel, e => e.textContent);
    const value = sel => page.$eval(sel, e => e.value);
    const empty = async () => {
      A.equal(await text("#shiftResult"), "");
      A.equal(
        await page.$("#shiftSite:checked,#shiftGood:checked,#shiftRun:enabled"),
        null
      );
    };
    for (const width of [1280, 390, 320]) {
      await page.setViewport({ width, height: 940 });
      await page.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await time("2026-12-26T14:47");
      for (const [id, title] of [
        ["manual", "自选局象征事在人为"],
        ["election", "择吉则是顺天应人之时"],
      ]) {
        const sel = "#" + id + " > summary .inscription";
        A.equal(await text(sel), title);
        A.ok(
          await page.$eval(sel, el => {
            const box = el.getBoundingClientRect();
            return (
              box.width > 0 &&
              box.left >= 0 &&
              box.right <= innerWidth &&
              el.scrollWidth <= el.clientWidth + 1
            );
          })
        );
      }
      await page.click("#manual > summary");
      await page.select("#manualJu", "1");
      A.match(
        await text("#manualResult"),
        /阳遁8局.*值符天任.*值使生门.*阳遁1局.*值符天蓬.*值使休门/s
      );
      const bird = () =>
        page.$$eval("#manualResult .qf-bird", els =>
          els.map(el => el.closest("[data-slot]").dataset.slot)
        );
      A.deepEqual(await bird(), ["2", "4"]);
      A.equal(await page.$("#manual input[type=checkbox]"), null);
      A.ok(
        await page.$$eval("#manualResult .qf-bird", els =>
          els.every(el => el.closest(".qf-god").textContent.includes("值符"))
        )
      );
      A.equal(
        await page.$eval(
          "main aside .qf-bird",
          el => el.closest("[data-slot]").dataset.slot
        ),
        "2"
      );
      await page.click("#manual > summary");
      await time("2027-01-01T18:00");
      const original = await text("main aside .grid");
      await page.click("#manual > summary");
      A.equal(
        await page.$$eval("#manual select", nodes =>
          nodes.map(n => n.id).join()
        ),
        "manualJu"
      );
      A.match(await text("#manualBasis"), /阳遁7局/);
      await page.select("#manualJu", "8");
      A.equal(
        await page.$$eval("#manualResult [data-slot]", nodes => nodes.length),
        18
      );
      A.equal(
        await page.$$eval("#manualResult [data-outer]", nodes => nodes.length),
        16
      );
      const grids = await page.$$eval(".replay-grid", els =>
        els.map(e => e.textContent)
      );
      A.notEqual(grids[0], grids[1]);
      A.match(await text("#manualResult"), /原局　阳遁7局.*自选局　阳遁8局/s);
      A.equal(await text("main aside .grid"), original);
      A.deepEqual(
        await page.$$eval(
          "body,nav button,#manual,.replay-sheet,.replay-grid,[data-slot]",
          nodes =>
            nodes
              .filter(
                el => el.clientWidth && el.scrollWidth > el.clientWidth + 2
              )
              .map(n => n.className)
        ),
        []
      );
      await page.click("#useManual");
      await page.waitForSelector("#shift[open]");
      A.equal(await value("#shiftJu"), "8");
      A.equal(await text("#shiftBoard .replay-grid"), grids[1]);
      await empty();
      await page.click("#shiftSite");
      await page.click("#shiftGood");
      await page.click("#shiftRun");
      A.match(await text("#shiftResult"), /对转四步.*正北/s);
      await page.type(".shift-place textarea", "现场核对");
      await page.select("#shiftJu", "1");
      await empty();
      A.match(await text("#shiftNote"), /自选局.*阳遁1局/);
      await page.click("#election > summary");
      await page.waitForSelector("#shift:not([open])");
      A.equal(await value("#shiftJu"), "");
      await page.click("#electRun");
      A.match(await text("#electCount"), /暂无/);
      await page.click("#election > summary");
      await time("2026-07-05T09:30");
      await page.click("#manual > summary");
      await page.select("#manualJu", "1");
      A.match(await text("#manualResult"), /阴遁.*自选局　阴遁1局/s);
      await page.click("#manualReset");
      A.equal(await text("#manualResult"), "");
      for (const m of ["chaibu", "zhirun"]) {
        await page.click("#" + m);
        await page.select("#manualJu", "9");
        A.match(await text("#manualResult"), /阴遁9局/);
        A.equal(await page.$("#manualResult [data-outer]"), null);
        A.ok(await page.$eval("#useManual", n => n.hidden));
      }
      await page.click("#yinpan");
      A.equal(await text("#manualResult"), "");
      await page.click("#manual > summary");
      await time("2026-01-01T03:00");
      await page.click("#job");
      A.match(await text('main [data-source="周3"]'), /动|消息/);
      await page.click("#lifeMode");
      await page.click("#natalExample");
      A.ok(await page.$('.year-guidance [data-source="马5"]'));
      await page.click("#chaibu");
      A.equal(await page.$("main [data-source]"), null);
      console.log(
        width,
        "锁遁九宫、转现场、重置、择吉隔离、三法和分源切换通过"
      );
    }
    A.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})();
