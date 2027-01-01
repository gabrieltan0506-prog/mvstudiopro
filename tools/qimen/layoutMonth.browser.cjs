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
      // 展开后的 toggle 晚于 open。首个输入和已启动的筛选不能被迟到的初始化覆盖。
      await set("time", "2025-01-09T10:55");
      await p.evaluate(() => {
        const root = document.querySelector("#manual");
        const opened = new Promise(resolve =>
          root.addEventListener("toggle", () => resolve(true), { once: true })
        );
        root.querySelector("summary").click();
        const month = document.querySelector("#layoutMonth");
        month.value = "2027-01";
        month.dispatchEvent(new Event("input", { bubbles: true }));
        for (const n of [3, 4, 6, 7])
          document
            .querySelector('.plan-directions input[value="' + n + '"]')
            .click();
        document.querySelector("#layoutMonthRun").click();
        return opened;
      });
      A.equal(await p.$eval("#layoutMonth", e => e.value), "2027-01");
      const run = () => p.click("#layoutMonthRun");
      await p.waitForFunction(
        () => !document.querySelector("#layoutMonthRun").disabled
      );
      const text = sel => p.$eval(sel, n => n.textContent);
      A.match(
        await text("#layoutMonthStatus"),
        /374.*6 个时段共 6 盘.*6 盘四害待解/
      );
      const panel = "#layoutMonthResult";
      A.equal((await p.$$(panel + " details")).length, 12);
      A.equal((await p.$$(panel + " input")).length, 6);
      const summary = panel + ">div:nth-of-type(4) summary";
      A.match(await text(summary), /开局 .*（不含结束时刻）/);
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
      A.match(await text("#layoutMonthPrint"), /5 盘/);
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
          window.headings = [...sheet.children].map(e =>
            [...e.querySelector("strong").childNodes]
              .map(n => (n.nodeName === "BR" ? "\n" : n.textContent))
              .join("")
          );
          window.deadlines = [...sheet.children].map(
            e =>
              e.textContent.match(
                /九天内布完 · (\d{4}-\d\d-\d\d) 22:55 前/
              )?.[1]
          );
          window.proof = sheet.outerHTML;
          window.job = document.title;
        };
      });
      await p.click("#layoutMonthPrint");
      A.deepEqual(await p.evaluate(() => window.book), [5, 90, false, false]);
      for (const heading of await p.evaluate(() => window.headings)) {
        A.match(
          heading,
          /^开局 .*（不含结束时刻）　九天内布完 .*22:55 前\n[阴阳]遁[1-9]局　(?:原位|顺转[1-7]宫)/
        );
        A.equal(heading.match(/不含结束时刻/g)?.length, 1);
      }
      const deadlines = await p.evaluate(() => window.deadlines);
      A.equal(deadlines.length, 5);
      A.ok(deadlines.every(Boolean));
      const name = await p.evaluate(() => window.job);
      A.match(name, /^2027-01-自选局布局-5盘-/);
      // 只换中间两项之一，首末盘、张数相同也要能辨认。
      const picks = await p.$$(panel + " input");
      await picks[0].click();
      await picks[2].click();
      await p.click("#layoutMonthPrint");
      const middle = await p.evaluate(() => window.job);
      await picks[2].click();
      await picks[3].click();
      await p.click("#layoutMonthPrint");
      A.notEqual(await p.evaluate(() => window.job), middle);
      await picks[3].click();
      await picks[0].click();
      await p.click("#layoutMonthPrint");
      A.equal(await p.evaluate(() => window.job), name);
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
      A.match(await text(panel), /正东.*空亡只标不解.*东南.*先解壬击刑/s);
      await p.click(panel + ">div:nth-of-type(2) summary");
      await p.waitForSelector(panel + ">div:nth-of-type(2) .layout-sheet");
      A.equal(await p.$(panel + ">div:nth-of-type(2) .layout-use"), null);
      const minute = clock =>
        p.$eval(
          "#layoutMonthResult input[type=time]",
          (node, clock) => {
            node.value = clock;
            node.dispatchEvent(new Event("input", { bubbles: true }));
          },
          clock
        );
      await minute("12:55");
      A.deepEqual(
        await p.$eval(panel + " input[type=time]", e => [
          e.max,
          e.validity.rangeOverflow,
        ]),
        ["12:54:59", true]
      );
      await p.click(".layout-use");
      A.match(await text(panel), /请填入所选时段内的北京时间，不含结束时刻/);
      const repeat = async check => {
        for (const id of ["#yinpan", "#job", "#askMode"]) {
          await p.click(id);
          await check();
        }
      };
      await repeat(async () => {
        A.match(await text(panel), /请填入所选时段内的北京时间，不含结束时刻/);
        A.match(await text("#layoutMonthPrint"), /5 盘/);
        A.equal(
          await p.$eval(panel + " input[type=time]", e => e.value),
          "12:55"
        );
        A.equal(await p.$eval(panel + " input", e => e.checked), false);
      });
      await minute("11:25:43");
      A.equal(
        await p.$eval(
          "#layoutMonthResult input[type=time]",
          e => e.validity.valid
        ),
        true
      );
      await p.click(".layout-use");
      await p.waitForSelector("#shift[open]");
      A.match(
        await text("#shiftNote"),
        /整月预选.*10:55–12:55.*选定开局.*11:25:43.*顺转7宫/
      );
      const header = "#siteLayout .layout-sheet > strong";
      const opening = await text(header);
      A.match(opening, /^开局 2027-01-09 11:25:43　.*阳遁8局.*顺转7宫/);
      A.match(await text("#layoutLimit"), /2027-01-17 22:55 前/);
      await set("layoutFinish", "2027-01-17T22:54:59");
      A.match(await text("#layoutFinishDay"), /第 9 天.*阳遁8局/);
      A.equal(await text(header), opening);
      A.equal(await p.$eval("#time", e => e.value), "2027-01-09T11:25:43");
      A.equal(await p.$eval("#shiftJu", e => e.value), "8");
      A.equal(await p.$("#shiftSite:checked,#siteLayout textarea"), null);
      await p.click("#shiftSite");
      A.match(await text("#siteLayout"), /正西生门.*正东.*无四害/s);
      A.equal((await p.$$("#siteLayout textarea")).length, 1);
      await p.type("#siteLayout textarea", "核实");
      await repeat(async () => {
        A.match(await text("#shiftNote"), /11:25:43.*顺转7宫/);
        A.equal(await p.$eval("#shiftJu", e => e.value), "8");
        A.equal(await p.$eval("#shiftSite", e => e.checked), true);
        A.equal(await p.$eval("#siteLayout textarea", e => e.value), "核实");
      });
      await p.click("#shiftSite");
      A.equal(await p.$("#siteLayout textarea"), null);
      await p.select("#shiftJu", "4");
      A.equal(await p.$("#siteLayout .layout-sheet"), null);
      // 展开即填好上方候选，避免先露出整月按钮再把它挤出视口。
      const drawn = await p.$eval("#manual > summary", async tab => {
        tab.click();
        await Promise.resolve();
        return !!document.querySelector("#layoutNow article");
      });
      A.ok(drawn);
      await p.waitForSelector("#layoutMonthRun", { visible: true });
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
      await set("time", "2032-01-01T16:17");
      await p.click("#manual > summary");
      await p.select("#manualJu", "7");
      await p.click("#useManual");
      await p.click("#shiftSite");
      await p.click('#siteLayout fieldset input[value="7"]');
      A.match(await text("#siteLayout .layout-remedy"), /正东.*戊/s);
      A.match(await text("#siteLayout .opposite-check"), /正东.*先解戊击刑/);
      A.equal(await p.$("#siteLayout textarea"), null);
      await p.click("#siteLayout .opposite-check + label input");
      await p.type("#siteLayout textarea", "物件");
      await repeat(async () => {
        A.ok(await p.$("#siteLayout .opposite-check + label input:checked"));
        A.equal(await p.$eval("#siteLayout textarea", e => e.value), "物件");
      });
      await p.click("#siteLayout .opposite-check + label input");
      A.equal(await p.$("#siteLayout textarea"), null);
      await p.click("#love");
      A.equal(await p.$("#shiftSite:checked,#siteLayout textarea"), null);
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
