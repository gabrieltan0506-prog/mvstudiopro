const A = require("node:assert/strict");
const { launch } = require("puppeteer");
const { pathToFileURL } = require("node:url");

(async () => {
  const b = await launch({
    headless: "shell",
    args: ["--disable-background-networking"],
  });
  try {
    const p = await b.newPage(),
      errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.setOfflineMode(true);
    const time = "2006-03-17T20:45";
    const setTime = value =>
      p.$eval(
        "#time",
        (e, v) => {
          e.value = v;
          e.dispatchEvent(new Event("input", { bubbles: true }));
        },
        value
      );
    const text = selector => p.$eval(selector, e => e.textContent);
    const note = ".rank-slot > small";
    async function open(month, expected = false) {
      A.equal(await text("#error"), "");
      await p.click(".rank-schedule > summary");
      await p.waitForSelector(".rank-slot");
      const summary = await p.evaluateHandle(
        m =>
          [...document.querySelectorAll(".rank-schedule section")]
            .find(n => n.querySelector("b").textContent.startsWith(m))
            ?.querySelector(".rank-slot summary"),
        month
      );
      A.ok(summary.asElement(), month);
      await summary.asElement().click();
      await p.waitForSelector(".rank-slot figure");
      A.equal(!!(await p.$(note)), expected, month);
    }
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 915 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.click("#yinpan");
      await p.click("#rank");
      await setTime(time);
      await p.select("#timingRole", "1");
      const board = await text(".grid");
      await open("乙未月", true);
      A.match(
        await text(note),
        /W09.*坤空近转巽.*未明说.*地盘是癸乙.*隐干是壬.*未、申节月.*没有后续任命记录/
      );
      A.equal(await text(".grid"), board);
      A.equal(await p.$eval("#time", n => n.value), time);
      A.ok(
        await p.$eval(
          note,
          n => n.scrollWidth <= n.clientWidth + 1 && n.offsetHeight > 0
        )
      );
      await p.emulateMediaType("print");
      A.equal(await p.$eval(note, n => n.offsetHeight), 0);
      await p.emulateMediaType("screen");
      await p.select("#timingRole", "0");
      await open("壬辰月", true);
      A.match(await text(note), /乾宫隐干见丁.*巽冲乾.*辰、巳节月/);
      await p.click("[name=presence][value=away]+span");
      A.equal(await p.$(note), null);
      await open("乙未月");
      await p.click("[name=presence][value=here]+span");
      await p.select("#relation", "solo");
      await open("乙未月");
      await p.select("#relation", "ordinary");
      await p.select("#target", "mother");
      await p.select("#anchor", "male");
      A.equal(await p.$(note), null);
      await p.select("#targetHere", "away");
      A.equal(await text("#error"), "");
      A.equal(await p.$(".rank-schedule"), null);
      A.match(await text("#timingResult"), /坤二宫/);
      await p.select("#target", "father");
      await p.select("#anchor", "male");
      await p.select("#targetHere", "away");
      await open("乙未月");
      await p.select("#target", "self");
      await setTime(time + ":01");
      await open("乙未月");
      await setTime("2006-03-17T19:46");
      await open("乙未月", true);
      A.match(await text(note), /W09.*20:45.*W24.*19:46.*同一问.*没有后续任命/);
      await setTime("2006-03-17T19:46:01");
      A.equal(await p.$(note), null);
      await open("乙未月");
      await setTime(time);
      await open("丙申月", true);
      for (const selector of ["#chaibu", "#zhirun"]) {
        await p.click(selector);
        A.equal(await p.$(note), null);
      }
      console.log(width, "面问原例分层、换人换时、打印隔离通过");
    }
    A.deepEqual(errors, []);
  } finally {
    await b.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
