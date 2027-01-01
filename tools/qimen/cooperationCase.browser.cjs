const { launch } = require("puppeteer");
const { pathToFileURL } = require("node:url");
const A = require("node:assert/strict");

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
    const p = await b.newPage();
    const errors = [];
    p.on("pageerror", e => errors.push(e.message));
    p.on("request", r => {
      if (!["file:", "data:"].includes(new URL(r.url()).protocol))
        errors.push("外联");
    });
    const text = s => p.$eval(s, e => e.textContent);
    const current = () =>
      p.evaluate(() => [
        document.querySelector("#time").value,
        [...document.querySelectorAll("#paymentRecord input")].map(
          i => i.value
        ),
        document.querySelector("#paymentRecord [aria-live]").textContent,
        document.querySelector("#timingForm")?.textContent,
      ]);
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 900 });
      await p.goto(pathToFileURL(process.argv[2]).href);
      await p.click("#yinpan");
      await p.click("#money");
      await p.select("#moneyMode", "business");
      await p.$eval("#time", el => {
        el.value = "2020-02-04T15:00";
        el.dispatchEvent(new Event("input"));
      });
      await p.click("#paymentRecord summary");
      await p.$eval("#paymentRecord input", el => {
        el.value = "2020-02-05";
        el.dispatchEvent(new Event("input", { bubbles: true }));
      });
      const before = await current();
      A.equal(before[1][0], "2020-02-05");
      const box = "#cooperationCase";
      await p.click(box + " summary");
      await p.waitForSelector(box + " figure", { timeout: 3500 });
      A.equal((await p.$$(box + " [data-slot]")).length, 9);
      A.match(
        await text(box + ' [data-slot="2"] .qf-note'),
        /本人庚、时甲随值符/
      );
      A.match(await text(box + ' [data-slot="8"] .qf-note'), /对宫/);
      const content = await text(box);
      A.match(
        content,
        /2007-05-16 15:16.*丁亥 乙巳 庚戌 甲申.*阳9局.*纸本中格写庚.*癸入墓.*复排中格为癸.*甲入墓/s
      );
      A.match(
        content,
        /未申月填实坤宫.*9 月 8 日前.*丁未月.*戊申月.*白露 2007-09-08 08:29:28.484/s
      );
      A.match(
        content,
        /丑寅月从艮宫冲坤宫.*癸丑月.*立春 2008-02-04 19:00:26.142.*甲寅月.*惊蛰.*2009 己丑年、2010 庚寅年.*未记实际到账/s
      );
      A.doesNotMatch(content, /NaN|undefined|必定到账|无法复排/);
      A.equal(
        await p.$eval(box, e => e.scrollWidth <= e.clientWidth + 1),
        true
      );
      await p.click("#projectCase summary");
      await p.waitForSelector("#projectCase figure", { timeout: 3500 });
      A.equal(await text(box), content);
      A.deepEqual(await current(), before);
      await p.emulateMediaType("print");
      A.equal(await p.$eval(box, e => e.offsetWidth), 0);
      await p.emulateMediaType("screen");
      for (const other of ["loan", "repayment", "transfer", "investment"]) {
        await p.select("#moneyMode", other);
        A.equal(await p.$(box), null);
      }
      await p.select("#moneyMode", "business");
      A.equal(await p.$eval(box, e => e.open), false);
      for (const id of ["chaibu", "zhirun"]) {
        await p.click("#" + id);
        A.equal(await p.$(box), null);
      }
      await p.click("#yinpan");
      await p.click("#lifeMode");
      A.equal(await p.$(box), null);
      A.deepEqual(errors, []);
      console.log("cooperationCase OK", width);
    }
  } finally {
    await b.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
