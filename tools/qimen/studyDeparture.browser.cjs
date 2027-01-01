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
    const date = id + " input[type=date]",
      time = id + " input[type=time]",
      seconds = id + " input[type=text]";
    const status = () => text(id + " [aria-live]");
    const set = (selector, value) =>
      p.$eval(
        selector,
        (e, v) => {
          e.value = v;
          e.dispatchEvent(new Event("input", { bubbles: true }));
        },
        value
      );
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
      await at("2025-06-12T09:08");
      A.equal(await p.$(id), null);
      A.match(await text("[data-route=focus]"), /儿子（乙）.*艮八宫 → 乾六宫/);
      A.match(await text(".route"), /来问者与预测师双方原宫相同/);
      await p.select("#anchor", "male");
      A.equal(await p.$(id), null);
      A.match(await text("[data-route=focus]"), /儿子（甲）乾六宫/);
      await p.select("#anchor", "female");
      await at("2007-07-02T09:08");
      A.equal(await p.$("#examComparison,#timing,#calendarReview"), null);
      A.ok(await p.$eval("#sub", el => el.parentNode.hidden));
      A.match(
        await text(id),
        /丙辰月.*04-04 17:45:53.802.*丁巳月.*06-05 15:11:52.942.*未记实际出发年月/s
      );
      A.match(await text(id + " .review-key"), /儿子甲.*西北.*辰、巳.*东南/);
      const labels = () =>
        p.$$eval("#studyDeparture .review-key button", nodes =>
          nodes.map(e => e.innerText)
        );
      const originalLabels = [
        "母亲日干丁 · 正北",
        "时干乙（换甲前） · 正西",
        "儿子甲随值符 · 西北",
        "辰、巳 · 东南",
      ];
      A.deepEqual(await labels(), originalLabels);
      A.equal((await p.$$(id + " [data-slot]")).length, 9);
      const buttons = await p.$$(id + " button.review-row");
      A.equal(buttons.length, 2);
      for (const btn of buttons) {
        await btn.click();
        A.equal(await p.$eval(".grid .current", e => e.dataset.palace), "4");
      }
      const board = await text(".grid");
      A.equal(await status(), "");
      A.ok(await p.$eval(time, e => e.disabled));
      await p.focus(date);
      await p.keyboard.press("1");
      A.match(await status(), /填完整/);
      await p.keyboard.press("Backspace");
      A.equal(await status(), "");
      await set(date, "2007-07-02");
      A.match(await status(), /跨过本次问时.*候选之外/);
      await set(time, "09:07");
      A.match(await status(), /早于本次问时.*范围之外/);
      await set(time, "09:08");
      A.equal(await status(), "所填动身记录在本次候选之外。");
      await set(date, "2008-04-04");
      A.match(await status(), /部分时段.*丙辰/);
      await p.focus(time);
      await p.keyboard.press("1");
      A.match(await status(), /填完整/);
      await p.keyboard.press("Backspace");
      A.match(await status(), /部分时段/);
      await set(time, "17:45");
      A.match(await status(), /部分时段/);
      await set(seconds, "5");
      A.match(await status(), /两位秒数/);
      await set(seconds, "53");
      A.match(await status(), /之外/);
      await set(seconds, "54");
      A.match(await status(), /丙辰月候选内/);
      await set(time, "17:44");
      A.equal(await p.$eval(seconds, e => e.value), "");
      A.match(await status(), /之外/);
      await set(date, "2008-05-05");
      A.equal(await p.$eval(time, e => e.value), "");
      A.match(await status(), /横跨.*丙辰.*丁巳/);
      await set(date, "2099-06-05");
      A.match(await status(), /尚未到/);
      await set(date, "2008-06-01");
      A.match(await status(), /丁巳月候选内/);
      const keyButtons = await p.$$(id + " .review-key button");
      A.equal(keyButtons.length, 4);
      for (const [i, n] of ["1", "7", "6", "4"].entries()) {
        await keyButtons[i].press("Enter");
        A.equal(await p.$eval(".grid .current", el => el.dataset.palace), n);
        A.ok(
          await p.$eval(".grid .current", el => document.activeElement === el)
        );
        A.equal(await p.$eval(date, el => el.value), "2008-06-01");
        A.match(await status(), /丁巳月候选内/);
      }
      A.equal(await text(".grid"), board);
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
      await keyButtons[1].evaluate(e => e.click());
      A.equal(await p.$eval(".grid .current", n => n.dataset.palace), "6");
      await p.select("#targetHere", "away");
      A.ok(await p.$(id));
      A.equal(await status(), "");
      A.equal(await p.$eval(date, e => e.value), "");
      await set(date, "2008-06-01");
      await at("2007-07-02T09:19");
      A.deepEqual(await labels(), originalLabels);
      A.equal(await status(), "");
      A.equal(await p.$eval(date, e => e.value), "");
      await at("2026-09-30T09:08");
      A.match(await text(id), /2027 年 甲辰月.*2027 年 乙巳月/s);
      await at("2026-05-13T09:08");
      A.match(
        await text(id),
        /巳月.*从问时起.*2026-05-13 09:08:00.*2027 年 甲辰月/s
      );
      A.deepEqual(await labels(), [
        "母亲日干丁 · 西南",
        "时干乙（换甲前） · 东北",
        "儿子甲随值符 · 西北",
        "巳、辰 · 东南",
      ]);
      await at("2026-04-11T17:08");
      A.deepEqual(await labels(), [
        "母亲日干乙、时干乙（换甲前） · 正东",
        "儿子甲随值符 · 西北",
        "辰、巳 · 东南",
      ]);
      A.equal((await p.$$(id + " [data-slot][data-tone]")).length, 3);
      A.equal((await p.$$(id + " .review-key button")).length, 3);
      await p.click(id + ' [data-review-palace="3"]');
      A.equal(await p.$eval(".grid .current", el => el.dataset.palace), "3");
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
