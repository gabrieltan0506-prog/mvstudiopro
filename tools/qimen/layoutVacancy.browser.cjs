const A = require("node:assert/strict");
const { launch } = require("puppeteer");
const { pathToFileURL } = require("node:url");

(async () => {
  const browser = await launch({
    headless: "shell",
    args: ["--disable-background-networking"],
  });
  try {
    const p = await browser.newPage(),
      errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.setOfflineMode(true);
    const set = (s, v) =>
      p.$eval(
        s,
        (n, value) => {
          n.value = value;
          n.dispatchEvent(new Event("input", { bubbles: true }));
        },
        v
      );
    const audit = "#layoutAudit .layout-audit ",
      picker = audit + "select[aria-label]";
    const site = "#siteLayout ",
      confirm = site + ".opposite-check + label input";
    const warning = ".layout-remedy:not([open]) > summary strong";
    const visible = s =>
      p.$$eval(s + warning, els =>
        els.filter(e => e.getClientRects().length).map(e => e.innerText)
      );
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 920 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.click("#yinpan");
      await p.click("#money");
      await p.select("#moneyMode", "business");
      await set("#time", "2032-02-09T00:55:15");
      await p.click("#manual > summary");
      await p.select("#manualJu", "4");
      await p.click("#pairRun");
      await p.click('#pairResult [data-ju="4"]');
      await p.click('#pairResult [data-delta="0"]');
      A.match(
        (await visible("#pairDetail ")).join(""),
        /西南.*空亡.*先化解己击刑/
      );
      await set("#layoutMonth", "2032-02");
      await p.click("#layoutMonthRun");
      await p.waitForSelector(audit + "summary");
      await p.click(audit + "summary");
      await p.select(
        audit + ".audit-filters:first-of-type label:nth-child(3) select",
        "2032-02-01"
      );
      const choose = async step => {
        const id = await p.$eval(
          picker,
          (sel, step) =>
            [...sel.options].find(
              o =>
                o.text.includes("12:55") &&
                o.text.includes("3局") &&
                o.text.includes(step)
            )?.value,
          step
        );
        A.notEqual(id, undefined);
        await p.select(picker, id);
      };
      await choose("原位");
      const messages = await visible(audit);
      A.equal(messages.length, 1);
      A.match(messages[0], /正东.*空亡.*先化解戊击刑/);
      await choose("顺转1宫");
      A.deepEqual(await visible(audit), []);
      await choose("原位");
      await set(audit + "input[type=time]", "13:04:11");
      await p.click(audit + ".audit-use");
      await p.waitForSelector("#shift[open]");
      await p.click("#shiftSite");
      A.deepEqual(await visible(site), messages);
      A.equal(await p.$(site + "textarea"), null);
      await p.click(confirm);
      A.deepEqual(await visible(site), messages);
      A.equal(await p.$(site + ".shift-place input"), null);
      await set(site + "textarea", "现场记录");
      A.doesNotMatch(
        await p.$eval(site + ".shift-place", n => n.innerText),
        /另取同类|摆虎/
      );
      A.ok(
        await p.$eval(
          site + ".layout-remedy",
          n => n.scrollWidth <= n.clientWidth + 1
        )
      );
      await p.emulateMediaType("print");
      A.deepEqual(await visible(site), []);
      await p.emulateMediaType("screen");
      await p.click(confirm);
      A.equal(await p.$(site + "textarea"), null);
      await p.click(confirm);
      A.equal(await p.$eval(site + "textarea", n => n.value), "");
      A.deepEqual(errors, []);
      console.log(
        width,
        "分宫寄干、同宫原位、顺转清理、现场对宫撤回与打印隔离通过"
      );
    }
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
