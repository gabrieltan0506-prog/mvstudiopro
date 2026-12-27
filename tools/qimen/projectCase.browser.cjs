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
      await p.click("#projectCase summary");
      await p.waitForSelector("#projectCase figure", { timeout: 3500 });
      A.equal((await p.$$("#projectCase [data-slot]")).length, 9);
      for (const [slot, label] of [
        [7, "本人乙"],
        [3, "文书丁"],
        [2, "开门、资金戊"],
        [4, "开门近转"],
      ]) {
        A.ok(
          (
            await text('#projectCase [data-slot="' + slot + '"] .qf-note')
          ).includes(label)
        );
      }
      const stages = await p.$$eval("#projectCase section", ns =>
        ns.map(n => n.textContent)
      );
      A.equal(stages.length, 3);
      A.match(
        stages[0],
        /签约.*辰月前.*清明 2006-04-05 06:15:36.*未记签字日时/
      );
      A.match(
        stages[1],
        /开工.*坤二.*巽四.*6月5日前.*芒种 2006-06-06 03:37:03.*未记实际开工/
      );
      A.match(stages[2], /资金到位.*戊.*六月前和七八月.*未记实际到账/);
      const buttons = await p.$$("#projectCase .when-pick button");
      for (const [i, slots, labels] of [
        [1, [3, 7], /文书丁、月令卯/],
        [2, [2, 4], /近转定时/],
        [3, [2], /资金戊/],
        [0, [2, 3, 4, 7], /开门、资金戊/],
      ]) {
        await buttons[i].click();
        A.deepEqual(
          await p.$$eval("#projectCase [data-slot][data-tone]", ns =>
            ns.map(n => Number(n.dataset.slot)).sort()
          ),
          slots
        );
        A.match(await text("#projectCase figure"), labels);
        A.deepEqual(
          await p.$$eval("#projectCase section:not([hidden])", ns =>
            ns.map(n => n.textContent)
          ),
          i ? [stages[i - 1]] : stages
        );
      }
      A.deepEqual(await current(), before);
      A.equal(
        await p.$eval("#projectCase", n => n.scrollWidth <= n.clientWidth + 1),
        true
      );
      await p.emulateMediaType("print");
      A.equal(await p.$eval("#projectCase", e => e.offsetWidth), 0);
      await p.emulateMediaType("screen");
      await p.select("#moneyMode", "loan");
      A.equal(await p.$("#projectCase"), null);
      await p.select("#moneyMode", "business");
      A.equal(await p.$eval("#projectCase", e => e.open), false);
      await p.click("#chaibu");
      A.equal(await p.$("#projectCase"), null);
      await p.click("#yinpan");
      await p.click("#lifeMode");
      A.equal(await p.$("#projectCase"), null);
      A.deepEqual(errors, []);
      console.log(
        width,
        "三项分列、四宫、首整秒、实收与问盘不变、换题换法、生时和打印隔离通过"
      );
    }
  } finally {
    await b.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
