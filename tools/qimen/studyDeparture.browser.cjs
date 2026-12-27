const { launch } = require("puppeteer");
const A = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
(async () => {
  const b = await launch({
    headless: "shell",
    args: [
      "--disable-background-networking",
      "--disable-sync",
      "--no-first-run",
    ],
  });
  try {
    const p = await b.newPage(),
      errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.setOfflineMode(true);
    const at = time =>
      p.$eval(
        "#time",
        (el, t) => {
          el.value = t;
          el.dispatchEvent(new Event("input", { bubbles: true }));
        },
        time
      );
    const text = s => p.$eval(s, e => e.textContent);
    const id = "#studyDeparture";
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 910 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.click("#yinpan");
      await p.click("#study");
      await p.select("#studyMode", "abroad");
      await at("2007-07-02T09:08");
      A.equal(await p.$(id), null);
      await p.select("#target", "son");
      await p.select("#anchor", "female");
      await p.select("#targetHere", "away");
      A.equal(await p.$("#examComparison,#timing,#calendarReview"), null);
      A.ok(await p.$eval("#sub", el => el.parentNode.hidden));
      A.match(
        await text(id),
        /丙辰月.*04-04 17:45:53.802.*丁巳月.*06-05 15:11:52.942.*未记实际出发年月/s
      );
      A.match(await text(id + " .review-key"), /儿子甲.*西北.*辰、巳.*东南/);
      A.equal((await p.$$(id + " [data-slot]")).length, 9);
      const buttons = await p.$$(id + " button");
      A.equal(buttons.length, 2);
      for (const btn of buttons) {
        await btn.click();
        A.equal(await p.$eval(".grid .current", e => e.dataset.palace), "4");
      }
      A.deepEqual(
        await p.$$eval(
          "body,#studyDeparture,#studyDeparture button,#studyDeparture figure",
          ns =>
            ns
              .filter(n => n.scrollWidth > n.clientWidth + 1)
              .map(n => n.tagName)
        ),
        []
      );
      await p.emulateMediaType("print");
      A.equal(await p.$eval(id, n => getComputedStyle(n).display), "none");
      await p.emulateMediaType("screen");
      await p.select("#targetHere", "here");
      A.equal(await p.$(id), null);
      await buttons[0].evaluate(e => e.click());
      A.equal(await p.$eval(".grid .current", n => n.dataset.palace), "6");
      await p.select("#targetHere", "away");
      A.ok(await p.$(id));
      await at("2026-09-30T09:08");
      A.match(await text(id), /2027 年 甲辰月.*2027 年 乙巳月/s);
      await at("2026-05-13T09:08");
      A.match(
        await text(id),
        /巳月.*从问时起.*2026-05-13 09:08:00.*2027 年 甲辰月/s
      );
      await at("2026-11-01T01:08");
      A.equal(await p.$(id), null);
      await at("2007-07-02T09:08");
      await p.select("#studyMode", "exam");
      A.equal(await p.$(id), null);
      A.ok(await p.$("#examComparison"));
      await p.select("#studyMode", "abroad");
      await p.click("#health");
      A.equal(await p.$(id), null);
      console.log(width, "留学动身原盘、节月、换人换题和打印隔离通过");
    }
    A.deepEqual(errors, []);
  } finally {
    await b.close();
  }
})();
