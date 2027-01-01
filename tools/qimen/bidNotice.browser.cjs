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
    const p = await b.newPage(),
      errors = [];
    p.on("pageerror", e => errors.push(e.message));
    p.on("request", r => {
      if (!["file:", "data:"].includes(new URL(r.url()).protocol))
        errors.push(r.url().slice(0, 60));
    });
    const set = (id, v) =>
      p.$eval(
        "#" + id,
        (n, v) => {
          n.value = v;
          n.dispatchEvent(new Event("input"));
        },
        v
      );
    const text = s => p.$eval(s, n => n.textContent);
    const box = "#bidNotice";
    const open = async time => {
      await set("time", time);
      A.equal(await p.$eval(box, e => e.open), false);
      A.equal(await p.$(box + " figure"), null);
      A.equal(
        await p.$("#bidReview,#contestRound,#contestClock,#timingForm"),
        null
      );
      const roles = await text("#roles");
      await p.click(box + " summary");
      await p.waitForSelector(box + " figure", { timeout: 2500 });
      A.equal(await text("#roles"), roles);
      A.equal((await p.$$(box + " [data-slot]")).length, 9);
      A.equal(
        await p.$eval(box, n => n.scrollWidth <= n.clientWidth + 1),
        true
      );
      const heading = await text(box + " figcaption");
      A.match(
        heading,
        /^\d{4}-\d\d-\d\d \d\d:\d\d(:\d\d)?\n(\S{2} ){4}· [阴阳]\d局$/
      );
      const content = await text(box);
      A.equal(!!(await p.$("#bidReceipt")), content.includes("获讯候选"));
      A.match(content, /W06.*414.*W14.*原图阳七局.*复排阳六局/s);
      A.doesNotMatch(content, /undefined|NaN|必然|对手获讯|必定中标/);
      return content;
    };
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 880 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.click("#yinpan");
      await p.click("#sport");
      A.equal(await p.$(box), null);
      await p.click("input[name=presence][value=away]");
      for (const date of [
        "1916-06-04",
        "1933-01-06",
        "1998-01-25",
        "2008-02-02",
        "2011-05-17",
        "2013-01-06",
        "2022-03-20",
      ]) {
        const content = await open(date + "T09:08");
        A.match(
          content,
          /我方取月干癸在乾六宫.*对手取日干壬在坎一宫.*标事取时干乙在艮八宫.*远空转乾六宫.*正是我方原宫.*日支申在坤二宫.*申日冲艮/s
        );
        A.equal(
          await text(box + " strong"),
          "获讯候选 · 北京时间 " + date + " 09:08 后至 " + date + " 22:55 前"
        );
        A.match(await text(box + ' [data-slot="6"] .qf-note'), /我方、转入/);
        A.match(await text(box + ' [data-slot="1"] .qf-note'), /对手/);
        A.match(await text(box + ' [data-slot="8"] .qf-note'), /标事/);
        A.match(await text(box + ' [data-slot="2"] .qf-note'), /申日/);
      }
      await p.emulateMediaType("print");
      A.equal(await p.$eval(box, n => n.offsetWidth), 0);
      await p.emulateMediaType("screen");
      for (const [at, expected] of [
        ["2026-02-27T09:08", /月干庚在兑七宫.*日干壬在乾六宫.*正是对手原宫/s],
        ["2030-04-07T09:08", /正是对手原宫/],
        ["2027-04-23T09:08", /双方原宫相同.*正是双方原宫/s],
        // 只比双方原宫。本人和标事即使转到同一宫，也不能据此取获讯候选。
        ["2019-01-08T17:00", /双方原宫相同.*远空转坎一宫，与双方原宫均不同/s],
        ["2019-01-03T09:00", /时干辛在坎一宫，留在原宫，与双方原宫均不同/],
        ["2019-01-16T21:00", /伏吟远转到离九宫，正是我方原宫/],
        ["2019-01-20T09:00", /远空转艮八宫，正是对手原宫/],
        ["2019-03-21T09:00", /远空转艮八宫，正是双方原宫/],
        ["2006-02-12T10:00", /时干乙在震三宫.*未直接冲填/s],
        ["2022-03-20T10:55", /不列获讯日期/],
      ]) {
        const content = await open(at);
        A.match(content, expected);
        A.doesNotMatch(content, /获讯候选|22:55 前/);
      }
      // 乙卯时的申日，核对入时、出时和日界，区分原例回访与本盘。
      const start = await open("1991-02-07T04:55");
      A.match(start, /远空转乾六宫.*获讯候选.*04:55 后至 1991-02-07 22:55 前/s);
      A.match(start, /原例对读 · 2006 年 2 月 12 日巳时.*只记当晚获讯/s);
      for (const [clock, line] of [
        ["04:54", /伏吟远转到坎一宫.*日支申/],
        ["06:55", /留在原宫.*日支申/],
        ["22:54", /伏吟远转到坎一宫.*日支申/],
        ["22:55", /伏吟远转到乾六宫.*日支酉/],
      ]) {
        const content = await open("1991-02-07T" + clock);
        A.match(content, line);
        A.doesNotMatch(content, /转转|获讯候选/);
      }
      // 同一时辰换秒，双方宫位不变，起点仍要换到新问时。
      await open("2022-03-20T09:08");
      await open("2022-03-20T09:08:01");
      A.equal(
        await text(box + " strong"),
        "获讯候选 · 北京时间 2022-03-20 09:08:01 后至 2022-03-20 22:55 前"
      );
      const status = () => text(box + " [aria-live]");
      const before = await text(".grid");
      A.equal(await status(), "");
      await set("bidReceipt", "2022-03-20T09:08");
      A.match(await status(), /无法确认先后/);
      await set("bidReceiptSecond", "00");
      A.match(await status(), /早于提问/);
      await set("bidReceiptSecond", "01");
      A.match(await status(), /同秒/);
      await set("bidReceiptSecond", "02");
      A.match(await status(), /候选内/);
      const keys = await p.$$(box + " .review-key button");
      A.equal(keys.length, 4);
      for (const [i, n] of ["6", "1", "8", "2"].entries()) {
        await keys[i].press("Space");
        A.equal(await p.$eval(".grid .current", el => el.dataset.palace), n);
        A.ok(
          await p.$eval(".grid .current", el => document.activeElement === el)
        );
        A.equal(await p.$eval("#bidReceiptSecond", el => el.value), "02");
        A.match(await status(), /候选内/);
      }
      await set("bidReceiptSecond", "0");
      A.match(await status(), /两位秒数/);
      await set("bidReceipt", "2022-03-20T22:54");
      A.equal(await p.$eval("#bidReceiptSecond", e => e.value), "");
      await set("bidReceiptSecond", "59");
      A.match(await status(), /候选内/);
      await set("bidReceipt", "2022-03-20T22:55");
      A.match(await status(), /候选之外/);
      await set("bidReceipt", "2099-01-01T12:00");
      A.match(await status(), /尚未到/);
      await set("bidReceipt", "");
      A.equal(await status(), "");
      await p.focus("#bidReceipt");
      await p.keyboard.press("1");
      A.match(await status(), /填完整/);
      await p.keyboard.press("Backspace");
      A.equal(await status(), "");
      await set("bidReceipt", "2022-03-20T10:00");
      A.equal(await text(".grid"), before);
      A.ok(await p.$eval(box, n => n.scrollWidth <= n.clientWidth + 1));
      await p.emulateMediaType("print");
      A.equal(await p.$eval("#bidReceipt", e => e.offsetWidth), 0);
      await p.emulateMediaType("screen");
      await p.click(box + " summary");
      await p.waitForFunction(() => !document.querySelector("#bidReceipt"), {
        timeout: 2500,
      });
      await p.click(box + " summary");
      await p.waitForSelector("#bidReceipt", { visible: true, timeout: 2500 });
      await keys[2].evaluate(e => e.click());
      A.equal(await p.$eval(".grid .current", el => el.dataset.palace), "2");
      A.equal(await p.$eval("#bidReceipt", e => e.value), "");
      A.equal(await status(), "");
      await set("bidReceipt", "2022-03-20T12:00");
      await open("2022-03-20T09:08:02");
      A.equal(await status(), "");
      await set("bidReceipt", "2022-03-20T12:00");
      // 盘面相同，换问秒后仍须清空旧记录并重算获讯先后。
      for (const [sec, expected] of [
        ["59", /早于提问/],
        ["58", /早于提问/],
        ["01", /候选内/],
      ]) {
        await open("2022-03-20T09:08:" + sec);
        A.equal(await status(), "");
        A.equal(await p.$eval("#bidReceiptSecond", e => e.value), "");
        await set("bidReceipt", "2022-03-20T09:08");
        A.match(
          await status(),
          sec === "59" ? /最迟与提问同秒.*不计入问后/ : /无法确认先后/
        );
        await set("bidReceiptSecond", "30");
        A.match(await status(), expected);
      }
      await p.select("#target", "spouse");
      A.equal(await p.$(box), null);
      await p.select("#target", "self");
      await p.click("input[name=presence][value=here]");
      A.equal(await p.$(box), null);
      A.ok(await p.$("#bidReview"));
      await p.click("input[name=presence][value=away]");
      A.equal(await p.$eval(box, e => e.open), false);
      for (const id of ["chaibu", "zhirun"]) {
        await p.click("#" + id);
        A.equal(await p.$(box), null);
      }
      await p.click("#yinpan");
      await p.click("#money");
      A.equal(await p.$(box), null);
      A.deepEqual(errors, []);
      console.log("bidNotice OK", width);
    }
  } finally {
    await b.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
