const { launch } = require("puppeteer");
const { pathToFileURL } = require("node:url");
const A = require("node:assert/strict");
(async () => {
  const browser = await launch({
    headless: "shell",
    args: ["--disable-background-networking", "--disable-sync"],
  });
  try {
    const p = await browser.newPage(),
      errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.setOfflineMode(true);
    const ask = v =>
      p.$eval(
        "#time",
        (el, v) => {
          el.value = v;
          el.dispatchEvent(new Event("input", { bubbles: true }));
        },
        v
      );
    const txt = s => p.$eval(s, e => e.textContent);
    const focus = '#roles [data-route="focus"]',
      client = '#roles [data-route="client"]';
    const fit = async () =>
      A.ok(await p.$eval("#roles", e => e.scrollWidth <= e.clientWidth + 1));
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 920 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.click("#yinpan");
      await p.click("#study");
      await ask("2026-02-11T09:00");
      await p.select("#target", "son");
      await p.select("#anchor", "female");
      await p.select("#targetHere", "away");
      A.match(await txt("#roles"), /日干.*丙.*月干.*庚.*面测 · 儿子不在场/s);
      A.match(await txt(focus), /儿子（癸）.*远空.*坤二宫 → 坎一宫/);
      A.match(await txt(client), /来问者在场（丙）.*近空.*离九宫 → 乾六宫/);
      await fit();
      const original = await txt(client);
      await p.select("#targetHere", "here");
      A.match(await txt(focus), /近空.*坤二宫 → 巽四宫/);
      A.equal(await txt(client), original);
      await ask("2026-01-20T09:00");
      await p.click("input[name=presence][value=away]");
      A.equal(await p.$(client), null);
      await p.select("#anchor", "female");
      A.match(
        await txt("#roles"),
        /月干.*己.*日干.*甲随值符.*遥测 · 儿子在场/s
      );
      A.match(await txt(focus), /近空.*乾六宫 → 艮八宫/);
      A.match(await txt(client), /来问者不在场（己）.*远空.*乾六宫 → 离九宫/);
      await fit();
      await p.select("#target", "self");
      A.equal(await p.$(client), null);
      A.match(await txt(focus), /远空.*乾六宫 → 离九宫/);
      await p.click("#lifeMode");
      A.equal(await p.$(focus), null);
      A.deepEqual(errors, []);
      console.log(width, "面测母子异宫、遥测同宫近远分读、切人及生时清空通过");
    }
  } finally {
    await browser.close();
  }
})();
