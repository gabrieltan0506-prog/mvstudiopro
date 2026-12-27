const A = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const { launch } = require("puppeteer");

// 常规问时到分。以下带秒值另由程序送入，核对交节时不丢秒。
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
    await p.setOfflineMode(true);
    const at = t =>
      p.$eval(
        "#time",
        (n, t) => {
          n.value = t;
          n.dispatchEvent(new Event("input", { bubbles: true }));
        },
        t
      );
    const text = s => p.$eval(s, el => el.textContent);
    const enter = async s => {
      await p.focus(s);
      await p.keyboard.press("Enter");
    };
    const notice = async () => {
      A.equal(await p.$("#bidNotice figure"), null);
      await enter("#bidNotice summary");
      await p.waitForSelector("#bidNotice figure", { timeout: 2500 });
    };
    const away = "input[name=presence][value=away]";
    const here = "input[name=presence][value=here]";
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 900 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.click("#yinpan");
      await p.click("#study");
      await p.select("#studyMode", "abroad");
      await p.select("#target", "son");
      await p.select("#anchor", "female");
      await p.select("#targetHere", "away");
      // 用原生键盘把问时从芒种所在分钟调到下一分钟，再还原。
      await at("1970-06-06T10:52");
      await p.focus("#time");
      for (let i = 0; i < 4; i++) await p.keyboard.press("ArrowRight");
      await p.keyboard.press("ArrowUp");
      A.equal(await p.$eval("#time", n => n.value), "1970-06-06T10:53");
      A.match(await text("#studyDeparture button"), /1971 年 壬辰月/);
      await p.keyboard.press("ArrowDown");
      A.match(await text("#studyDeparture button"), /1970 年 辛巳月/);
      await at("1957-04-05T09:18:55");
      A.match(await text("#studyDeparture"), /清明至立夏.*09:18:55\.533/s);
      await at("1957-04-05T09:18:56");
      A.match(await text("#studyDeparture"), /从问时起至立夏.*09:18:56\.000/s);
      await at("1970-06-06T10:52:13");
      A.equal(
        await text("#studyDeparture p"),
        "1970-06-06 10:52:13.000 至 1970-06-06 10:52:13.121"
      );
      await enter("#studyDeparture button");
      A.equal(await p.$eval(":focus", e => e.dataset.palace), "4");
      await at("1970-06-06T10:52:14");
      A.match(await text("#studyDeparture"), /1971 年 壬辰月.*1971 年 癸巳月/s);
      A.doesNotMatch(await text("#studyDeparture"), /辛巳月/);
      await p.click(away);
      A.equal(await p.$("#studyDeparture"), null);
      await p.click(here);
      A.equal(await p.$("#studyDeparture"), null);
      await p.select("#anchor", "female");
      A.match(await text(".lead small"), /10:52:14/);
      A.match(await text("#studyDeparture button"), /1971 年 壬辰月/);
      await at("2099-06-27T17:00:01");
      A.equal(await p.$("#studyDeparture"), null);
      A.match(await text(".lead"), /后续辰、巳月超出历法范围/);
      await p.select("#target", "self");
      await p.click("#sport");
      await p.click(away);
      await at("2022-03-20T10:54:59");
      await notice();
      A.match(
        await text("#bidNotice strong"),
        /10:54:59 后至 2022-03-20 22:55 前/
      );
      await p.click(here);
      A.equal(await p.$("#bidNotice"), null);
      await p.click(away);
      await notice();
      A.match(await text("#bidNotice strong"), /10:54:59 后/);
      await at("2022-03-20T10:55:01");
      await notice();
      A.equal(await p.$("#bidNotice strong"), null);
      A.match(await text("#bidNotice"), /10:55:01.*不列获讯日期/s);
      A.deepEqual(errors, []);
      console.log(
        width,
        "留学清明、芒种前后与表尾，问标交时、切换在场和键盘回看通过"
      );
    }
  } finally {
    await b.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
