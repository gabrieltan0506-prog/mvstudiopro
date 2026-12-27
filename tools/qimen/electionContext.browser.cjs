const { launch } = require("puppeteer");
const { pathToFileURL } = require("node:url");
const A = require("node:assert/strict");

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
    const p = await browser.newPage();
    const errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.setOfflineMode(true);
    const text = s => p.$eval(s, el => el.textContent);
    const hidden = s => p.$eval(s, el => el.hidden);
    const set = (s, v) =>
      p.$eval(
        s,
        (el, v) => {
          el.value = v;
          el.dispatchEvent(new Event("input", { bubbles: true }));
        },
        v
      );
    const open = async s => {
      if (!(await p.$eval(s, el => el.open))) await p.click(s + " > summary");
    };
    await p.goto(
      pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
    );
    await p.evaluate(() => {
      window.printCount = 0;
      window.print = () => {
        window.printCount++;
      };
    });
    const current = async () => {
      A.equal(await text("#error"), "");
      A.equal((await p.$$("main .grid [data-slot]")).length, 9);
      A.equal(await hidden("#election"), false);
      A.equal(await hidden("#shift"), false);
    };
    const invalid = async () => {
      A.ok(await text("#error"));
      A.equal(await p.$("main .grid"), null);
      for (const selector of [
        "#election",
        "#shift",
        "#useManual",
        "#layoutPlan",
      ])
        A.ok(await hidden(selector), selector);
      await p.$eval("#electRun", e => e.click());
      for (const selector of [
        "#electOutput",
        "#shiftBoard",
        "#siteLayout",
        "#shiftResult",
        "#manualResult",
      ])
        A.equal(await text(selector), "", selector);
    };
    await current();
    await set("#time", "2007-02-07T04:16");
    await open("#manual");
    await p.select("#manualJu", "1");
    await p.click("#useManual");
    await p.click("#shiftSite");
    await p.click('.site-directions input[value="7"]');
    A.ok(await text("#siteLayout"));
    await set("#time", "");
    await invalid();
    A.ok(await p.$eval("#manualJu", e => e.disabled));
    await set("#time", "2027-08-19T23:28");
    await current();
    await open("#election");
    await p.select("#electRange", "month");
    await set("#electMonth", "2027-08");
    for (const [topic, time] of [
      ["guide", "2100-01-01T00:00"],
      ["work", "1900-12-31T23:59"],
    ]) {
      await p.select("#electTopic", topic);
      await p.click("#electRun");
      const old = await p.$$("#guidePrint,#electPrint,[data-print-scroll]");
      A.equal(old.length, topic === "guide" ? 1 : 2);
      await set("#time", time);
      await invalid();
      for (const button of old) await button.evaluate(e => e.click());
      A.equal(await text("#electError"), "");
      await set("#time", "2027-08-19T23:28");
      await current();
      await open("#election");
    }
    // 只收起普通择吉时保留选印，切入独立布局后旧图、旧打印都失效。
    for (const target of ["shift", "manual", "lifeMode"]) {
      await open("#election");
      await p.select("#electTopic", "work");
      await p.click("#electRun");
      await p.select("#electStyle", "fan");
      const single = await p.$("[data-print-scroll]");
      const batch = await p.$("#electPrint");
      await p.click("#election > summary");
      await single.evaluate(b => b.click());
      await batch.evaluate(b => b.click());
      await open("#election");
      A.equal(await p.$eval("#electStyle", e => e.value), "fan");
      await p.evaluate(async () => {
        window.images = [];
        HTMLAnchorElement.prototype.click = function () {
          window.images.push(this.download);
        };
        const encode = HTMLCanvasElement.prototype.toBlob;
        const waiting = new Promise(resolve => {
          HTMLCanvasElement.prototype.toBlob = function (done, type) {
            encode.call(this, blob => resolve(() => done(blob)), type);
          };
        });
        window.pending = document.querySelector("[data-save-scroll]").onclick();
        window.finish = await waiting;
        HTMLCanvasElement.prototype.toBlob = encode;
      });
      if (target === "shift") await p.click("#election > summary");
      await p.click(
        target === "lifeMode" ? "#lifeMode" : "#" + target + " > summary"
      );
      if (target !== "lifeMode") await p.select("#" + target + "Ju", "8");
      await single.evaluate(b => b.click());
      await batch.evaluate(b => b.click());
      await p.evaluate(async () => {
        window.finish();
        await window.pending;
      });
      await p.waitForSelector("#electOutput:empty", { timeout: 2000 });
      A.deepEqual(await p.evaluate(() => window.images), []);
      A.equal(await p.evaluate(() => window.printCount), 0);
      if (target === "lifeMode") await p.click("#askMode");
      else await p.click("#" + target + " > summary");
    }
    await open("#election");
    await p.select("#electTopic", "guide");
    await p.click("#electRun");
    const oldGuide = await p.$("#guidePrint");
    await open("#manual");
    await oldGuide.evaluate(b => b.click());
    await p.click("#manual > summary");
    await p.select("#target", "mother");
    await invalid();
    await p.select("#target", "self");
    await p.click("#money");
    await p.select("#moneyMode", "business");
    await current();
    A.ok(await p.$("#openingCase"));
    A.equal(await p.evaluate(() => window.printCount), 0);
    A.deepEqual(errors, []);
    console.log("初始问盘、无效问时与角色、整月旧选项和开业入口恢复通过");
  } finally {
    await browser.close();
  }
})();
