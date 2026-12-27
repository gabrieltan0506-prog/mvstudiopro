const { launch } = require("puppeteer");
const A = require("node:assert/strict");
const { pathToFileURL } = require("node:url");

(async () => {
  const browser = await launch({
    headless: "shell",
    args: ["--disable-background-networking"],
  });
  try {
    const p = await browser.newPage(),
      errors = [];
    await p.setOfflineMode(true);
    p.on("pageerror", error => errors.push(error.message));
    p.on("request", req => {
      if (!["file:", "data:"].includes(new URL(req.url()).protocol))
        errors.push("外部请求");
    });
    const set = (selector, value) =>
      p.$eval(
        selector,
        (node, val) => {
          node.value = val;
          node.dispatchEvent(new Event("input", { bubbles: true }));
        },
        value
      );
    const text = selector => p.$eval(selector, node => node.textContent);
    const panel = "#patternLocate .hidden-class";
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 940 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.click("#yinpan");
      await set("#time", "2007-12-27T20:36");
      const base = await text(".grid");
      await p.click("#patternBook summary");
      await p.waitForSelector("#patternItems .pattern-item");
      await set("#patternQuery", "暗干伏吟");
      const open = () => p.click(panel + " > summary");
      A.equal(await p.$(panel + " [data-flight]"), null);
      await open();
      await p.waitForSelector(panel + " [data-flight]");
      const note = await text(panel);
      A.match(
        note,
        /W29 第 429.*阴6局相符.*阴1局有别.*阴2局有别.*甲遁己.*中格写壬/s
      );
      A.match(
        note,
        /W20 第 384.*同一课例.*阴5局相符.*阴4局有别.*阴4局有别.*中格留白/s
      );
      for (const [n, values] of [
        [5, ["己·壬·己", "戊·—·癸"]],
        [2, ["壬·丙·壬", "辛·乙癸·乙"]],
      ]) {
        A.deepEqual(
          await p.$$eval(panel + ' [data-flight="' + n + '"]', nodes =>
            nodes.map(x => x.lastChild.textContent)
          ),
          values
        );
      }
      A.ok(
        await p.$$eval(
          panel + " [data-flight]",
          nodes =>
            nodes.length === 18 &&
            nodes.every(x => x.scrollWidth <= x.clientWidth + 1)
        )
      );
      await open();
      await open();
      A.equal(await text(panel), note);
      A.equal(await text(".grid"), base);
      await p.emulateMediaType("print");
      A.equal(await p.$eval(panel, n => getComputedStyle(n).display), "none");
      await p.emulateMediaType("screen");
      await set("#time", "2007-12-06T19:04");
      A.equal(await p.$(panel + " [data-flight]"), null);
      await p.click("#manual > summary");
      await p.waitForSelector(panel, { hidden: true });
      await p.select("#manualJu", "6");
      A.equal(await p.$(panel), null);
      await p.click("#manual > summary");
      await p.waitForSelector(panel);
      await p.click("#zhirun");
      A.equal(await p.$(panel), null);
      await p.click("#yinpan");
      await p.click("#lifeMode");
      await p.select("#gender", "male");
      await set("#birthday", "2007-12-06T19:04");
      await set("#patternQuery", "暗干伏吟");
      A.match(await text("#patternLocate"), /生时原盘.*暗干伏吟/s);
      A.equal(await p.$(panel), null);
      A.deepEqual(errors, []);
      console.log(
        width,
        "两图分列、重复展开、原盘保留、打印和手选局切换、生时隔离通过"
      );
    }
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
