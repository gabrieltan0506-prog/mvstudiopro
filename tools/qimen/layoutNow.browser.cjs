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
    p.on("request", r => {
      if (!/^(file|data):/.test(r.url())) errors.push("外部请求");
    });
    const text = sel => p.$eval(sel, e => e.textContent);
    const value = sel => p.$eval(sel, e => e.value);
    const time = t =>
      p.$eval(
        "#time",
        (e, s) => {
          e.value = s;
          e.dispatchEvent(new Event("input", { bubbles: true }));
        },
        t
      );
    const open = async () => {
      await p.click("#manual > summary");
      await p.waitForSelector("#layoutNow article", { visible: true });
    };
    const enter = async (sel, ju, t) => {
      await p.click(sel);
      await p.waitForSelector("#shift[open] #shiftSite", { visible: true });
      A.equal(await value("#time"), t);
      A.equal(await value("#shiftJu"), ju);
      A.equal(await p.$("#siteLayout textarea,#shiftSite:checked"), null);
    };
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 960 });
      await p.goto(pathToFileURL(process.argv[2]).href);
      const t = "2026-12-30T10:55:31",
        chosen = "#layoutNow .direct button:first-of-type";
      await time(t);
      A.match(
        await text("#layoutHint"),
        /自选.*阳遁8局.*顺转7宫.*正西生门.*1 盘/
      );
      await open();
      A.match(
        await text("#layoutNow"),
        /原局阳遁2局.*正南死门.*辛击刑.*自选阳遁8局.*正西生门.*青龙回首.*西北生门丙入墓.*癸击刑/s
      );
      A.ok(
        await p.$$eval("#layoutNow,#layoutHint", els =>
          els.every(e => e.scrollWidth <= e.clientWidth + 1)
        )
      );
      const stale = await p.$(chosen),
        east = '.plan-directions input[value="3"]';
      await p.click(east);
      await stale.evaluate(e => e.click());
      A.equal(await p.$("#shift[open],#layoutNow .direct"), null);
      await p.click(east);
      await p.click("#layoutNow .direct button:last-of-type");
      A.match(await text("#pairDetail"), /顺转7宫.*正西生门/s);
      await p.click("#pairResult .layout-audit > summary");
      const scope =
        '#pairResult .layout-audit select:has(option[value="direct"])';
      await p.select(scope, "direct");
      A.match(
        await text('#pairResult .layout-audit [role="status"]'),
        /当前显示 1 盘/
      );
      await enter(chosen, "8", t);
      A.match(await text("#shiftNote"), /自选局布局.*10:55:31.*顺转7宫/);
      A.match(
        await text("#siteLayout .audit-sheet"),
        /自选阳遁8局.*顺转7宫.*青龙回首/s
      );
      await p.click("#shiftSite");
      await p.type("#siteLayout textarea", "临时记录");
      await time("2026-12-30T10:55:32");
      A.equal(
        await p.$(
          "#siteLayout textarea,#siteLayout .audit-sheet,#shiftSite:checked"
        ),
        null
      );
      const original = "2027-01-28T12:55";
      await time(original);
      await open();
      await enter(chosen, "", original);
      A.match(await text("#shiftNote"), /按时原局布局.*顺转4宫/);
      await p.click("#shiftSite");
      A.match(await text("#siteLayout .shift-place"), /正西休门/);
      await p.click("#siteLayout > button");
      A.equal(await p.$("#shiftSite:checked,#siteLayout textarea"), null);
      for (const [day, ju] of [
        ["13", ""],
        ["03", "1"],
      ]) {
        const clock = "2027-01-" + day + "T02:55";
        await time(clock);
        await open();
        A.match(
          await text("#layoutHint"),
          ju ? /自选.*原位.*西北休门单布/ : /原局.*原位.*西北休门单布/
        );
        A.equal(await p.$("#layoutNow .direct"), null);
        await enter("#layoutNow .rest button:first-of-type", ju, clock);
        await p.click("#shiftSite");
        A.equal(
          await p.$("#siteLayout textarea,#siteLayout input:checked"),
          null
        );
        await p.click('#siteLayout .site-directions input[value="6"]');
        A.match(await text("#siteLayout .shift-place"), /西北休门/);
      }
      await time("2027-01-01T00:55");
      await open();
      A.match(await text("#layoutNow"), /没有可直接复核/);
      A.equal(await p.$("#layoutNow .direct,#layoutNow .rest"), null);
      await p.click("#layoutMonthRun");
      await p.waitForSelector("#layoutAudit .layout-audit > summary");
      await p.click("#layoutAudit .layout-audit > summary");
      const filter = v => "#layoutAudit select:has(option[value='" + v + "'])";
      await p.select(filter("direct"), "direct");
      await p.select(filter("turn"), "turn");
      await p.select(filter("2027-01-28"), "2027-01-28");
      A.match(await text("#layoutAudit .audit-sheet"), /原局阳遁3局.*顺转4宫/s);
      await enter("#layoutAudit .audit-use", "", original);
      A.match(await text("#shiftNote"), /整月预选.*顺转4宫/);
      await p.click("#shiftSite");
      A.match(await text("#siteLayout .shift-place"), /正西休门/);
      await p.click("#lifeMode");
      A.equal(await text("#layoutHint"), "");
      A.equal(await text("#layoutNow"), "");
      A.equal(await p.$("#manual:not([hidden]),#siteLayout textarea"), null);
      console.log(
        width,
        "原局及自选原位、顺转、方位撤回、九宫对照、现场记录、换秒与生时隔离通过"
      );
    }
    A.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})();
