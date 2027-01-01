const { launch } = require("puppeteer");
const { pathToFileURL } = require("node:url");
const A = require("node:assert/strict");

(async () => {
  const browser = await launch({
    headless: "shell",
    args: ["--disable-background-networking", "--disable-sync"],
  });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("request", r => {
      if (!/^(file|data):/.test(r.url())) errors.push("意外外部请求");
    });
    const pick = "#bidCases select";
    const text = sel => page.$eval(sel, el => el.textContent);
    for (const width of [1280, 390, 320]) {
      await page.setViewport({ width, height: 880 });
      await page.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await page.click("#yinpan");
      await page.click("#sport");
      const main = await text("#contestRound");
      const ask = await page.$eval("#time", el => el.value);
      await page.click("#bidCases summary");
      await page.select(pick, "shift");
      const line = await text("#bidShift");
      A.match(line, /2006 年 8 月 29 日 11:48.*丙戌 丙申 庚寅 壬午.*阴4局/s);
      A.match(
        line,
        /我方主事者庚从乾六到坤二.*对手丙从艮八到乾六.*预测师丙从艮八到乾六.*上级丙从艮八到乾六.*标事壬从兑七到离九/s
      );
      A.match(
        line,
        /顺转六宫.*按代问判断，我方转宫无碍.*寄干乙入墓.*丙移乾六入墓.*星伏吟.*戌亥日时指办理/s
      );
      A.doesNotMatch(line, /undefined|NaN|确定中标|自选局可用/);
      const views = await page.$$eval("#bidShift figure", figures =>
        figures.map(fig => {
          const all = selector => [...fig.querySelectorAll(selector)];
          return {
            count: all("[data-slot]").length,
            flagged: all("[data-slot][data-tone]").map(e => [
              e.dataset.slot,
              e.querySelector(".qf-note").textContent.split(" · ")[0],
            ]),
            horse: fig.querySelector("[data-horse]").dataset.horse,
            empty: all(".qf-void").map(
              el => el.closest("[data-slot]").dataset.slot
            ),
            sky: all("[data-slot] [data-plane=sky]").map(e => [
              e.closest("[data-slot]").dataset.slot,
              e.textContent,
            ]),
            overflow: fig.scrollWidth > fig.clientWidth + 1,
          };
        })
      );
      A.equal(views.length, 2);
      for (const view of views) {
        A.equal(view.count, 9);
        A.deepEqual(view.empty, ["2", "7"]);
        A.equal(view.horse, "2");
        A.equal(view.overflow, false);
      }
      A.deepEqual(views[0].flagged, [
        ["7", "标事"],
        ["8", "对手、预测师、上级"],
        ["6", "我方主事者"],
      ]);
      A.deepEqual(views[1].flagged, [
        ["9", "标事"],
        ["2", "我方主事者"],
        ["6", "对手、预测师、上级"],
      ]);
      const sky = Object.fromEntries(views[1].sky);
      A.match(sky["2"], /乙墓.*庚$/);
      A.match(sky["6"], /丙墓$/);
      A.equal(await text("#contestRound"), main);
      A.equal(await page.$eval("#time", el => el.value), ask);
      await page.emulateMediaType("print");
      A.equal(
        await page.$eval("#bidCases", el => getComputedStyle(el).display),
        "none"
      );
      await page.emulateMediaType("screen");
      await page.select(pick, "3");
      A.equal(await page.$("#bidShift"), null);
      A.equal((await page.$$("#bidCases figure")).length, 3);
      await page.select(pick, "shift");
      await page.click("#chaibu");
      A.equal(await page.$("#bidCases"), null);
      await page.click("#zhirun");
      A.equal(await page.$("#bidCases"), null);
      await page.click("#yinpan");
      A.equal(await page.$eval(pick, el => el.value), "0");
      await page.click("#lifeMode");
      A.equal(await page.$("#bidCases"), null);
      A.deepEqual(errors, []);
      console.log("bidShift OK", width);
    }
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
