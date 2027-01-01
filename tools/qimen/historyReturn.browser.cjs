const A = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const { launch } = require("puppeteer");

(async () => {
  const browser = await launch({
    headless: "shell",
    args: [
      "--disable-background-networking",
      "--disable-sync",
      "--disable-back-forward-cache",
    ],
  });
  try {
    const p = await browser.newPage();
    await p.setOfflineMode(true);
    const errors = [];
    p.on("pageerror", e => errors.push(e.message));
    const value = s => p.$eval(s, e => e.value);
    const text = s => p.$eval(s, e => e.textContent);
    const url = pathToFileURL(process.argv[2] || "dist/qimen/index.html").href;
    // 真实键盘输入才会触发浏览器的表单历史恢复。
    async function edit(s) {
      const before = await value(s);
      await p.focus(s);
      await p.keyboard.press("ArrowDown");
      await p.keyboard.press("Tab");
      A.notEqual(await value(s), before);
    }
    async function back() {
      await p.goto("about:blank");
      await p.goBack();
      const time = await value("#time");
      A.ok((await text("#manualBasis")).startsWith(time.replace("T", " ")));
      A.equal(await value("#layoutMonth"), time.slice(0, 7));
      A.equal(await value("#manualJu"), "");
      A.equal(await value("#shiftJu"), "");
      A.equal(await p.$("#shiftSite:checked,#shiftGood:checked"), null);
      A.equal(await value("#target"), "self");
      for (const id of ["anchor", "targetHere", "auxVal"])
        A.equal(await value("#" + id), "");
      A.equal(await value("[name=presence]:checked"), "here");
      A.equal(await value("#birthday"), "");
      A.equal(await value("#gender"), "");
      A.equal(await value("#electTopic"), "guide");
      A.equal(await value("#electRange"), "days");
      A.equal(await value("#electMonth"), "");
      A.equal(await text("#electOutput"), "");
      A.equal(await text("#siteLayout"), "");
      A.equal(await text("#error"), "");
    }
    await p.goto(url);
    for (const method of ["yinpan", "zhirun", "chaibu"]) {
      await p.click("#example");
      await p.click("#" + method);
      await edit("#time");
      if (method === "yinpan") {
        await p.click("#election > summary");
        await p.select("#electTopic", "business");
        await p.select("#electRange", "month");
        await p.click("#electRun");
        A.ok(await text("#electOutput"));
        await p.click("#election > summary");
        await p.click("#shift > summary");
        await p.select("#shiftJu", "7");
        await p.click("#shiftSite");
        A.ok(await p.$("#shiftSite:checked"));
      } else {
        await p.click("#manual > summary");
        await p.select("#manualJu", "8");
        A.ok(await text("#manualResult"));
      }
      await back();
      await p.click("#election > summary");
      await p.select("#electTopic", "work");
      await p.click("#electRun");
      A.ok(await text("#electCount"));
    }
    await p.click("#example");
    await edit("#time");
    await p.select("#target", "mother");
    await p.click("[name=presence][value=away] + span");
    await p.select("#anchor", "female");
    await p.select("#targetHere", "away");
    await p.click("#auxBox > summary");
    await p.type("#auxVal", "甲子");
    A.equal(await text("#error"), "");
    A.ok(await text("main"));
    await back();
    await p.click("#lifeMode");
    await p.click("#lifeCompare");
    await edit("#birthday");
    await back();
    A.deepEqual(errors, []);
    console.log("浏览器返回重建页面，三法问时、身份、现场确认、择吉和生时一致");
  } finally {
    await browser.close();
  }
})();
