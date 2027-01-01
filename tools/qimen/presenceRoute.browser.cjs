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
    const jump = async (role, n, label) => {
      const selector = role + ' button[data-route-palace="' + n + '"]';
      A.match(
        await p.$eval(selector, e => e.getAttribute("aria-label")),
        label
      );
      await p.focus(selector);
      await p.keyboard.press("Enter");
      A.equal(
        await p.$eval(".grid .current", e => e.dataset.palace),
        String(n)
      );
      A.equal(
        await p.$eval(".grid .current", e => document.activeElement === e),
        true
      );
    };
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
      await jump(client, 6, /来问者.*近空.*乾六宫/);
      await jump(focus, 1, /儿子.*远空.*坎一宫/);
      const old = await p.$(focus + ' button[data-route-palace="1"]');
      await p.select("#targetHere", "here");
      A.match(await txt(focus), /近空.*坤二宫 → 巽四宫/);
      A.equal(await txt(client), original);
      await jump(focus, 4, /儿子.*近空.*巽四宫/);
      await old.evaluate(e => e.click());
      A.equal(await p.$eval(".grid .current", e => e.dataset.palace), "4");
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
      await jump(focus, 8, /儿子.*近空/);
      await jump(client, 9, /来问者.*远空/);
      await p.select("#target", "self");
      A.equal(await p.$(client), null);
      A.match(await txt(focus), /远空.*乾六宫 → 离九宫/);
      await p.click("#job");
      await ask("2026-01-03T13:00");
      await p.select("#target", "son");
      await p.select("#anchor", "female");
      await p.select("#targetHere", "here");
      A.match(await txt(client), /震三宫 → 艮八宫.*转入宫也空.*到此为止/);
      A.equal((await p.$$(client + " button")).length, 2);
      A.equal((await p.$$(focus + " button")).length, 1);
      const timing = await txt("#timingResult");
      await jump(client, 8, /来问者.*远空/);
      await jump(client, 3, /来问者.*原宫/);
      A.equal(await txt("#timingResult"), timing);
      await p.click('#timingResult [data-return="9"]');
      A.equal(await p.$eval(".grid .current", e => e.dataset.palace), "9");
      await ask("2026-01-04T23:00");
      A.match(
        await txt(client),
        /伏吟远转.*原宫不空.*只转一次.*原宫仍按不空看/
      );
      await jump(client, 6, /来问者.*伏吟远转/);
      await jump(focus, 8, /儿子.*原宫/);
      await fit();
      const last = await p.$(client + ' button[data-route-palace="6"]');
      await p.click("#lifeMode");
      const birth = await txt("main");
      await last.evaluate(e => e.click());
      A.equal(await txt("main"), birth);
      A.equal(await p.$(focus), null);
      A.deepEqual(errors, []);
      console.log(width, "面测母子异宫、遥测同宫近远分读、切人及生时清空通过");
    }
  } finally {
    await browser.close();
  }
})();
