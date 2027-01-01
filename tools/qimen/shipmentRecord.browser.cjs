const { launch } = require("puppeteer");
const A = require("node:assert/strict");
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
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("request", r => {
      if (!["file:", "data:"].includes(new URL(r.url()).protocol))
        errors.push(r.url().slice(0, 60));
    });
    const input = (selector, value) =>
      page.$eval(
        selector,
        (el, v) => {
          el.value = v;
          el.dispatchEvent(new Event("input", { bubbles: true }));
          el.dispatchEvent(new Event("change", { bubbles: true }));
        },
        value
      );
    const row = i => '#shipment [data-dispatch="' + i + '"]';
    const read = i => page.$eval(row(i) + " [aria-live]", el => el.textContent);
    const date = (i, d) => input(row(i) + " input[type=date]", d);
    const open = async t => {
      await input("#time", t);
      await page.click("#shipment > summary");
      await page.waitForSelector("#shipment .when-pick button");
    };
    for (const width of [1280, 390, 320]) {
      await page.setViewport({ width, height: 930 });
      await page.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await page.click("#yinpan");
      await page.click("#goods");
      await page.select("#trade", "single");
      for (const [clock, source] of [
        ["09:17", "W21"],
        ["10:14", "W24"],
        ["09:51", "W09"],
      ]) {
        await open("2005-11-17T" + clock);
        const original = "#shipment details";
        await page.click(original + " > summary");
        const content = await page.$eval(original, e => e.innerText);
        A.ok(content.includes("本次对照 " + clock + "（" + source));
        A.match(content, /09:17.*09:51.*10:14.*W12.*上午.*同一案/s);
        A.match(
          content,
          /22:55 前为丁亥月癸亥日.*22:55 起为丁亥月甲子日.*后三批未见回报/s
        );
        A.equal((await page.$$("#shipment [data-batch]")).length, 4);
        A.equal(await read(1), "");
        await date(1, "2005-12-05");
        await open("2005-11-17T" + clock + ":01");
        A.equal(await page.$(original), null);
        A.equal(await read(1), "");
      }
      await open("2005-11-17T09:51");
      A.equal((await page.$$("#shipment [data-batch]")).length, 4);
      A.equal((await page.$$("#shipment [data-dispatch]")).length, 4);
      for (const id of [1, 2, 3, 4]) A.equal(await read(id), "");
      await date(1, "2005-12-05");
      const current = () => page.$eval(".grid .current", e => e.dataset.palace);
      const jump = async (root, n) => {
        const selector = root + ' [data-review-palace="' + n + '"]';
        await page.focus(selector);
        await page.keyboard.press("Enter");
        A.equal(await current(), String(n));
        A.ok(
          await page.$eval(".grid .current", e => document.activeElement === e)
        );
      };
      for (const n of [6, 9, 8, 7]) await jump("#shipment", n);
      A.match(await read(1), /第1批.*丁亥月填实.*问时之后/);
      for (const id of [2, 3, 4]) A.equal(await read(id), "");
      await date(2, "2005-12-05");
      A.match(await read(2), /第2批.*丁亥月.*未落入/);
      await date(2, "2005-12-07");
      A.match(await read(2), /丁亥月.*戊子月冲动.*跨交节/);
      await input(row(2) + " input[type=time]", "08:32");
      A.match(await read(2), /跨交节/);
      await input(row(2) + " input[type=text]", "39");
      A.match(await read(2), /未落入/);
      await input(row(2) + " input[type=text]", "40");
      A.match(await read(2), /戊子月冲动/);
      await input(row(2) + " input[type=text]", "60");
      A.match(await read(2), /两位秒数/);
      await date(3, "2005-11-10");
      A.match(await read(3), /早于问时/);
      await date(3, "2005-11-17");
      A.match(await read(3), /包含问时/);
      await date(4, "2007-01-01");
      A.match(await read(4), /超出/);
      await date(4, "2099-12-30");
      A.match(await read(4), /尚未到/);
      await page.click('#shipment [data-batch="1"]');
      A.match(await read(1), /丁亥月填实/);
      A.ok(
        await page.$eval("#shipment", e => e.scrollWidth <= e.clientWidth + 1)
      );
      await page.emulateMediaType("print");
      A.equal(
        await page.$eval(row(1), e => getComputedStyle(e).display),
        "none"
      );
      await page.emulateMediaType("screen");
      await open("2026-01-01T18:00");
      A.equal(await page.$(row(1)), null);
      const forks = await page.$$("#shipment .when-pick button");
      await forks[0].click();
      await date(2, "2026-01-02");
      const before = await read(2);
      A.ok(before);
      await forks[0].click();
      A.equal(await read(2), before);
      const oldBatch = await page.$("#shipment [data-review-palace]");
      await forks[1].click();
      A.equal(await read(2), "");
      A.ok(!(await oldBatch.evaluate(e => e.isConnected)));

      // 母亲、儿子、产品各看自己的宫。产品的参看方不进入冲填和下一批翻宫。
      await input("#time", "2025-01-13T20:17");
      await page.select("#target", "son");
      await page.select("#anchor", "female");
      A.equal(await page.$eval("#targetHere", el => el.value), "here");
      A.match(
        await page.$eval("[data-goods-route]", el => el.textContent),
        /近空参看离九宫/
      );
      A.equal(await page.$eval("#shift", el => el.hidden), true);
      A.equal(await page.$eval("#election", el => el.hidden), true);
      let expected, oldGuide;
      for (const [here, n, label] of [
        ["here", 9, "近空参看离九宫"],
        ["away", 8, "远空参看艮八宫。转入宫也空，到此为止"],
      ]) {
        await page.select("#targetHere", here);
        const route = await page.$eval(
          "[data-goods-route]",
          e => e.textContent
        );
        A.ok(route.includes(label), route);
        A.match(route, /产品取时干庚，原在震三宫.*第一批货都从震三宫/);
        const periods = await page.$$eval("#timingResult .when-period", els =>
          els.map(e => [e.dataset.return, e.textContent])
        );
        A.ok(periods.length && periods.every(([origin]) => origin === "3"));
        expected ??= periods;
        A.deepEqual(periods, expected);
        if (oldGuide) {
          await oldGuide.evaluate(e => e.click());
          A.equal(await current(), "3");
        }
        await page.click("#shipment > summary");
        await page.waitForSelector("#shipment [data-batch]");
        A.match(
          await page.$eval("#shipment .review-key", e => e.textContent),
          /第1批 · 正东.*第2批 · 东南/
        );
        await date(1, "2025-01-14");
        const record = await read(1);
        A.ok(record);
        for (const palace of [3, 7, 2, n]) await jump("#timingResult", palace);
        oldGuide = await page.$(
          '#timingResult [data-review-palace="' + n + '"]'
        );
        await jump("#shipment", 4);
        A.equal(await read(1), record);
        await page.click("#timingResult .when-period");
        A.equal(await current(), "3");
      }
      // 电话问在场的女儿，经营者与时干同甲合标。全伏近转不改候选原宫。
      await page.click("input[name=presence][value=away]");
      await page.select("#target", "daughter");
      await page.select("#anchor", "female");
      await page.select("#targetHere", "here");
      await input("#time", "2034-09-03T08:17");
      A.match(
        await page.$eval("[data-goods-route]", e => e.textContent),
        /遥测.*女儿.*在场.*时干甲随值符.*坤二宫.*伏吟近转参看巽四宫/
      );
      const same = '#timingResult [data-review-palace="2"]';
      A.equal((await page.$$(same)).length, 1);
      A.match(
        await page.$eval(same, e => e.textContent),
        /时干甲.*经营者甲原宫/
      );
      await page.click("#shipment > summary");
      await page.waitForSelector("#shipment [data-batch]");
      await page.click("#shipment > summary");
      await jump("#timingResult", 4);
      await page.$eval("#shipment [data-batch]", e => e.click());
      A.equal(await current(), "4");
      await page.click("#timingResult .when-period");
      A.equal(await current(), "2");
      await page.select("#target", "self");
      await page.click("#rank");
      A.equal(await page.$("#shipment"), null);
      A.deepEqual(errors, []);
      console.log(width, "四批独立、跨交节、问时、回宫、换路、打印、换题通过");
    }
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
