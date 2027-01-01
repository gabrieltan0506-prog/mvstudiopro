const { launch } = require("puppeteer");
const { pathToFileURL } = require("node:url");
const A = require("node:assert/strict");

(async () => {
  const b = await launch({
    headless: "shell",
    args: ["--disable-background-networking", "--disable-sync"],
  });
  try {
    const page = await b.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("request", r => {
      if (!/^(file|data):/.test(r.url())) errors.push("意外外部请求");
    });
    const text = sel => page.$eval(sel, e => e.textContent);
    const form = "#bidReview input:not([type=text])",
      seconds = "#bidReview input[type=text]",
      status = "#bidReview [aria-live]";
    const values = () => page.$$eval(form, els => els.map(e => e.value));
    const fill = (i, value, selector = form) =>
      page.$$eval(
        selector,
        (els, i, value) => {
          els[i].value = value;
          els[i].dispatchEvent(new Event("input", { bubbles: true }));
        },
        i,
        value
      );
    const empty = async () => {
      A.deepEqual(await values(), ["", "", "", ""]);
      A.deepEqual(
        await page.$$eval(seconds, els => els.map(e => [e.value, e.disabled])),
        [
          ["", true],
          ["", true],
        ]
      );
      A.equal(await text(status), "");
    };
    for (const width of [1280, 390, 320]) {
      await page.setViewport({ width, height: 880 });
      await page.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await page.click("#yinpan");
      await page.click("#sport");
      await fill(0, "2006-02-12T10:00", "#time");
      await page.click("#bidReview summary");
      await empty();
      const main = await text("#contestRound");
      await fill(0, "2006-02-12T11:00", "#contestStart");
      await fill(0, "2006-02-12T14:00", "#contestEnd");
      const game = await text("#contestPhase");
      A.match(game, /赛前提问/);
      await fill(2, "2006-02-12");
      A.match(
        await text(status),
        /获知结果.*22:55 前.*壬申日，坤二宫.*22:55 起.*癸酉日，兑七宫.*原问时干乙在震三宫/s
      );
      A.doesNotMatch(await text(status), /实际开标|远转|艮宫填实/);
      await page.click("#bidCases summary");
      await page.select("#bidCases select", "3");
      A.match(await text("#bidCases"), /当晚获讯/);
      await fill(0, "2006-02-12");
      await fill(1, "22:54");
      await fill(3, "22:55");
      A.match(
        await text(status),
        /实际开标.*22:54.*壬申日.*获知结果.*22:55.*癸酉日/s
      );
      A.equal((await page.$$("#bidReview [data-slot]")).length, 9);
      A.equal((await page.$$("#bidReview [data-outer]")).length, 8);
      const stable = await text(status);
      await page.select("#bidCases select", "1");
      A.equal(await text(status), stable);
      A.equal(await text("#contestRound"), main);
      A.equal(await text("#contestPhase"), game);
      A.deepEqual(
        await page.$$eval(
          "#bidReview,#bidReview .when-pick,#bidReview figure",
          els =>
            els
              .filter(el => el.scrollWidth > el.clientWidth + 1)
              .map(e => e.id || e.className)
        ),
        []
      );
      await page.emulateMediaType("print");
      A.equal(
        await page.$eval("#bidReview", el => getComputedStyle(el).display),
        "none"
      );
      await page.emulateMediaType("screen");
      await fill(3, "");
      await fill(1, "23:00");
      A.doesNotMatch(await text(status), /壬申日/);
      A.match(
        await text(status),
        /获知结果.*时刻不详.*23:00 起至次日 00:00 前.*癸酉日/s
      );
      A.doesNotMatch(await text(status), /22:55 起/);
      await fill(1, "22:54");
      await fill(3, "22:53");
      A.match(await text(status), /获讯早于开标/);
      A.equal(await page.$("#bidReview figure"), null);
      await fill(3, "22:55");
      A.equal(await text(status), stable);
      await fill(2, "");
      A.match(await text(status), /核对获知结果日期/);
      await fill(3, "");
      A.doesNotMatch(await text(status), /获知结果/);
      await fill(0, "2006-02-12T10:01", "#time");
      await empty();
      await page.select("#sportRole", "spectator");
      A.equal(await page.$("#bidReview"), null);
      await page.select("#relation", "solo");
      await empty();
      await page.select("#relation", "ordinary");
      await page.select("#target", "spouse");
      A.equal(await page.$("#bidReview"), null);
      await page.select("#target", "self");
      await page.click("input[name=presence][value=away]");
      A.equal(await page.$("#bidReview"), null);
      await page.click("input[name=presence][value=here]");
      await page.click("#chaibu");
      A.equal(await page.$("#bidReview"), null);
      await page.click("#yinpan");
      await empty();
      await page.click("#money");
      A.equal(await page.$("#bidReview"), null);
      await page.click("#sport");
      await fill(0, "2025-12-31T23:10:30", "#time");
      await page.click("#bidReview summary");
      await empty();
      await fill(0, "2025-12-31");
      await fill(1, "23:20");
      await fill(2, "2025-12-31");
      A.match(
        await text(status),
        /获知结果.*问后。时刻不详.*23:20 起至次日 00:00 前/s
      );
      await fill(2, "2026-01-01");
      A.match(await text(status), /获知结果.*2026-01-01.*22:55 前.*22:55 起/s);
      await fill(0, "2025-12-31T09:08:30", "#time");
      await page.click("#bidReview summary");
      await empty();
      await fill(0, "2025-12-31");
      await fill(2, "2025-12-31");
      await fill(3, "09:07");
      A.match(
        await text(status),
        /实际开标.*问前。时刻不详.*00:00 起至09:08 前/s
      );
      A.doesNotMatch(await text(status), /22:55/);
      await fill(1, "09:08");
      await fill(3, "09:08");
      A.match(
        await text(status),
        /实际开标.*与问时同分钟.*获知结果.*与问时同分钟/s
      );
      await page.type(seconds, "29");
      await fill(1, "31", seconds);
      A.match(
        await text(status),
        /实际开标.*问前。09:08:29.*获知结果.*问后。09:08:31/s
      );
      await fill(0, "32", seconds);
      A.match(await text(status), /获讯早于开标/);
      A.equal(await page.$("#bidReview figure"), null);
      for (const invalid of ["3", "60", "000", "-1"]) {
        await fill(0, invalid, seconds);
        A.match(await text(status), /两位秒数/);
        A.equal(await page.$("#bidReview figure"), null);
      }
      await fill(0, "30", seconds);
      await fill(1, "30", seconds);
      A.equal((await text(status)).match(/与问时同秒/g)?.length, 2);
      await fill(3, "09:09");
      A.deepEqual(await page.$$eval(seconds, els => els.map(e => e.value)), [
        "30",
        "",
      ]);
      await fill(1, "00", seconds);
      await fill(0, "2025-12-30");
      A.deepEqual(await page.$$eval(seconds, els => els.map(e => e.value)), [
        "",
        "00",
      ]);
      await fill(0, "2025-12-31");
      await fill(3, "09:08");
      await fill(1, "29", seconds);
      A.match(await text(status), /问前。09:08（仅核 09:08:00 至 09:08:29）/);
      await fill(1, "");
      A.ok(await page.$eval(seconds, e => e.disabled));
      A.match(await text(status), /00:00 起至09:08:30 前/);
      A.equal(
        await page.$eval("#bidReview", n => n.scrollWidth <= n.clientWidth + 1),
        true
      );
      await page.select("#relation", "solo");
      await empty();
      A.deepEqual(errors, []);
      console.log("bidReview OK", width);
    }
  } finally {
    await b.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
