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
      const panel = "#projectTiming";
      const open = async () => {
        await p.click(panel + " > summary");
        await p.waitForSelector(panel + " .when-pick", { timeout: 3000 });
      };
      const set = t =>
        p.$eval(
          "#time",
          (el, time) => {
            el.value = time;
            el.dispatchEvent(new Event("input", { bubbles: true }));
          },
          t
        );
      await open();
      A.match(await text(panel), /不列换月前/);
      A.deepEqual(await current(), before);
      await set("2027-01-06T02:00:23");
      await open();
      A.match(
        await text(panel),
        /签约候选.*2027-01-06 02:00:23.*2027-02-04 09:46:12/
      );
      await set("2006-03-17T22:00");
      await open();
      A.match(await text(panel), /清明换月前.*卯月冲日干乙/);
      const select = async i =>
        p.click(panel + " > .when-pick button:nth-child(" + i + ")");
      const field = panel + " .project-observation";
      const observed = () => text(field + " [aria-live]");
      const monthPalace = async (pillar, action, n, name) => {
        const row = await p.$eval(
          panel,
          (root, pillar) =>
            [...root.querySelectorAll("details .when-period")].findIndex(el =>
              el.textContent.startsWith(pillar + "月")
            ),
          pillar
        );
        A.ok(row >= 0, pillar + "月须能回看来支");
        const line = (await p.$$(panel + " details .when-period"))[row];
        A.ok(await line.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
        A.ok((await line.evaluate(el => el.textContent)).includes(action));
        const stamps = await line.$$eval("time", els =>
          els.map(el => [
            el.dateTime,
            el.offsetHeight,
            parseFloat(getComputedStyle(el).lineHeight),
          ])
        );
        A.equal(stamps.length, 2);
        for (const [value, height, lineHeight] of stamps) {
          A.match(value, /T\d\d:\d\d:\d\d\.\d{3}\+08:00$/);
          A.ok(height <= lineHeight + 1, value);
        }
        const button = await line.$("button");
        A.equal(
          await button.evaluate(el => el.textContent),
          "回看月支" + pillar[1] + " · " + name + "宫"
        );
        const old = await current();
        const note = await observed();
        await button.click();
        A.equal(await p.$eval(".grid .current", el => el.dataset.palace), n);
        A.equal(
          await p.evaluate(() => document.activeElement.dataset.palace),
          n
        );
        A.deepEqual(await current(), old);
        A.equal(await observed(), note);
        return button;
      };
      const input = (type, value) =>
        p.$eval(
          field + " input[type=" + type + "]",
          (el, v) => {
            el.value = v;
            el.dispatchEvent(new Event("input", { bubbles: true }));
          },
          value
        );
      const repeatActive = async (i, keyboard = false) => {
        const snapshot = () =>
          p.$$eval(field + " input", els => els.map(e => e.value));
        const values = await snapshot();
        const feedback = await observed();
        const active = panel + " > .when-pick button[aria-pressed=true]";
        A.equal(await text(active), ["签约", "开工", "资金到位"][i - 1]);
        if (keyboard) {
          await p.focus(active);
          await p.keyboard.press("Enter");
        } else await select(i);
        A.deepEqual(await snapshot(), values);
        A.equal(await observed(), feedback);
      };
      const fresh = async () => {
        A.equal(await observed(), "");
        A.deepEqual(
          await p.$$eval(field + " input", els =>
            els.map(e => [e.value, e.disabled])
          ),
          [
            ["", false],
            ["", true],
            ["", true],
          ]
        );
      };
      // 原生分钟问时，立夏交节前后都冲资金原宫。只知日期时要区分问前和问后。
      await set("1917-05-06T10:45");
      await open();
      for (const tab of [1, 2, 3]) {
        await select(tab);
        await fresh();
        await input("date", "1917-05-06");
        A.match(await observed(), /跨过本次问时/);
        A.match(
          await observed(),
          [
            /立夏.*仍有时段不重合/,
            /与所列时段不重合/,
            /仅部分时段.*甲辰月冲动、乙巳月冲动.*可核部分全部重合.*跨两个节月/,
          ][tab - 1]
        );
        A.ok(await p.$eval(field, e => e.scrollWidth <= e.clientWidth + 1));
      }
      await input("time", "10:45");
      A.match(await observed(), /跨甲辰月冲动、乙巳月冲动/);
      await input("text", "49");
      A.match(await observed(), /落在甲辰月冲动/);
      await input("text", "50");
      A.match(await observed(), /落在乙巳月冲动/);
      await set("2020-01-17T14:32:35");
      await open();
      for (const tab of [2, 3]) {
        await select(tab);
        await fresh();
        A.match(
          await text(panel),
          /核对范围为 2020-01-17 14:32:35.000 至 2021-01-05 11:23:26.311/
        );
        await input("date", "2021-01-05");
        await input("time", "11:23");
        A.match(await observed(), /只比较范围内/);
        await input("text", "26");
        A.doesNotMatch(await observed(), /只比较范围内|超出/);
        A.match(await observed(), tab === 2 ? /戊子月填实/ : /不重合/);
        await input("text", "27");
        A.match(await observed(), /超出本次/);
      }
      await set("1901-01-03T09:00");
      await open();
      await select(3);
      A.match(await text(panel), /仅可查 11 个节月.*1901-01-06 07:53:28.822/);
      await input("date", "1901-01-05");
      A.match(await observed(), /超出本次/);
      await input("date", "1901-01-06");
      A.match(await observed(), /只比较范围内/);
      await set("2099-11-15T10:10");
      await open();
      await select(3);
      A.match(
        await text(panel),
        /仅可查 1 个节月.*没有该宫的冲填时段.*乙亥月/s
      );
      await set("2099-12-31T22:00");
      await open();
      for (const tab of [2, 3]) {
        await select(tab);
        A.match(await text(panel), /没有完整节月可供核对/);
        A.equal(await p.$(field), null);
      }
      await set("2006-03-17T22:00");
      await open();
      const saved = await current();
      await fresh();
      await input("date", "2006-04-05");
      A.match(await observed(), /仅部分/);
      await input("time", "06:15");
      A.match(await observed(), /仅部分/);
      await input("text", "35");
      A.match(await observed(), /落在清明换月前/);
      await repeatActive(1);
      await input("text", "36");
      A.match(await observed(), /不重合/);
      await input("text", "6");
      A.match(await observed(), /两位秒数/);
      await repeatActive(1, true);
      await input("date", "");
      await fresh();
      await input("date", "2006-03-18");
      A.match(await observed(), /落在清明换月前/);
      await select(2);
      await fresh();
      await input("date", "2006-04-06");
      A.match(await observed(), /^开门定时参看巽四宫，落在壬辰月填实/);
      await repeatActive(2, true);
      A.deepEqual(await current(), saved);
      A.match(await text(panel), /近空参看巽四.*开门转入巽四宫.*辰月.*巳月/);
      await monthPalace("壬辰", "填实", "4", "巽四");
      const stale = await monthPalace("戊戌", "冲动", "6", "乾六");
      await p.click(panel + ' [data-return="4"]');
      A.equal(await p.$eval(".grid .current", el => el.dataset.palace), "4");
      await select(3);
      await fresh();
      await input("date", "2006-07-10");
      A.match(await observed(), /^原位坤二宫，落在乙未月填实。转宫参照巽四宫/);
      await repeatActive(3);
      await monthPalace("乙未", "填实", "2", "坤二");
      await stale.evaluate(el => el.click());
      A.equal(await p.$eval(".grid .current", el => el.dataset.palace), "2");
      A.ok(await p.$eval(field, e => e.scrollWidth <= e.clientWidth + 1));
      A.match(await text(panel), /资金戊原位坤二宫.*未月.*申月/);
      A.doesNotMatch(await text(panel), /定时参看|七八月/);
      await p.select("#target", "son");
      await p.select("#anchor", "female");
      await p.select("#targetHere", "away");
      await open();
      A.match(await text(panel), /儿子不在场.*只限本人普通面测/s);
      A.equal(await p.$(field), null);
      await select(2);
      await fresh();
      A.match(await text(panel), /远空参看坎一/);
      await input("date", "2006-06-09");
      A.match(await observed(), /^开门定时参看坎一宫，落在甲午月冲动/);
      await monthPalace("甲午", "冲动", "9", "离九");
      await p.select("#targetHere", "here");
      await open();
      await select(2);
      await fresh();
      A.match(await text(panel), /儿子在场.*近空参看巽四/s);
      await p.select("#target", "self");
      await open();
      await fresh();
      A.match(await text(panel), /签约候选.*清明换月前/);
      await p.click("input[name=presence][value=away] + span");
      await open();
      A.match(await text(panel), /只限本人普通面测/);
      A.equal(await p.$(field), null);
      await select(2);
      A.match(await text(panel), /远空参看坎一/);
      await fresh();
      await input("date", "2006-06-09");
      A.match(await observed(), /^开门定时参看坎一宫，落在甲午月冲动/);
      await monthPalace("甲午", "冲动", "9", "离九");
      A.equal(
        await p.$eval(panel, n => n.scrollWidth <= n.clientWidth + 1),
        true
      );
      await set("2024-01-01T20:10:30");
      await open();
      await select(3);
      A.match(
        await text(panel),
        /伏吟远转参看兑七宫.*原宫不空.*不以参看宫另定冲实/s
      );
      A.match(await text(panel + " details"), /庚午月 · 冲动/);
      const extra = await text(panel + " details:last-child");
      A.match(await text(panel), /同宫支到仍列填实，对宫只列相冲/);
      A.match(extra, /丁卯月 · 对宫相冲/);
      await monthPalace("丁卯", "对宫相冲", "3", "震三");
      A.match(extra, /酉月 · 填实/);
      A.doesNotMatch(extra, /冲实/);
      await set("2028-10-09T22:13:54");
      for (const [presence, tab, entry] of [
        ["away", 3, "艮八"],
        ["here", 2, "震三"],
      ]) {
        await p.click("input[name=presence][value=" + presence + "] + span");
        await open();
        await select(tab);
        A.ok((await text(panel)).includes(entry + "宫在原图也标空"));
        const parts = await p.$$eval(panel + " details", nodes =>
          nodes.map(n => n.textContent)
        );
        const moved = parts.find(s => s.includes("参看") || s.includes("参照"));
        A.match(
          await text(panel),
          /转入后不再论空.*同宫支到仍列填实，对宫只列相冲/s
        );
        A.match(moved, /对宫相冲/);
        A.match(moved, /填实/);
        A.doesNotMatch(moved, /冲实/);
        A.match(
          parts.find(s => s.includes("原位")),
          /冲实/
        );
        await p.click(panel + ' [data-return="' + (tab === 2 ? 3 : 8) + '"]');
        A.equal(
          await p.$eval(".grid .current", el => el.dataset.palace),
          tab === 2 ? "3" : "8"
        );
      }
      await p.click("input[name=presence][value=away] + span");
      await set("2033-03-27T06:19");
      await open();
      await select(2);
      A.match(await text(panel), /门伏吟.*不在场远看离九/);
      await p.click(panel + ' [data-return="9"]');
      A.equal(await p.$eval(".grid .current", el => el.dataset.palace), "9");
      await select(3);
      A.doesNotMatch(await text(panel), /门象参看|另参门伏吟/);
      await p.emulateMediaType("print");
      A.equal(await p.$eval(panel, e => e.offsetWidth), 0);
      A.equal(await p.$eval("#projectCase", e => e.offsetWidth), 0);
      await p.emulateMediaType("screen");
      await p.select("#moneyMode", "loan");
      A.equal(await p.$("#projectCase,#projectTiming"), null);
      await p.select("#moneyMode", "business");
      A.equal(await p.$eval("#projectCase", e => e.open), false);
      await p.click("#chaibu");
      A.equal(await p.$("#projectCase,#projectTiming"), null);
      await p.click("#yinpan");
      await p.click("#lifeMode");
      A.equal(await p.$("#projectCase,#projectTiming"), null);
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
