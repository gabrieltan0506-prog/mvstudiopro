const A = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const { launch } = require("puppeteer");

(async () => {
  const b = await launch({
    headless: "shell",
    args: ["--disable-background-networking", "--disable-sync"],
  });
  try {
    const p = await b.newPage();
    const errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.setOfflineMode(true);
    p.setDefaultTimeout(3500);
    const value = s => p.$eval(s, e => e.value);
    const text = s => p.$eval(s, e => e.textContent);
    const set = (s, v) =>
      p.$eval(
        s,
        (e, v) => {
          e.value = v;
          e.dispatchEvent(new Event("input", { bubbles: true }));
        },
        v
      );
    const run = async (topic, month) => {
      await p.click("#election > summary");
      await p.select("#electRange", "month");
      await p.select("#electTopic", topic);
      await set("#electMonth", month);
      await p.click("#electRun");
    };
    const bridge = "#electProject",
      panel = "#projectTiming";
    const sources = "#electProjectSources";
    const funds = "#electFunds";
    const checkSources = async () => {
      A.match(
        await text("#electScope"),
        /签约和项目启动.*普通通则.*实际到账只查应期/
      );
      A.match(await text(funds), /查项目到账应期/);
      await p.click(sources + " summary");
      A.match(
        await text(sources),
        /主动上门签约.*高俊波.*16–17 页.*仅保留出处，奇门催运纳吉不采用.*日家奇门.*不参与筛选/s
      );
      A.equal(
        await p.$eval(sources, e => e.scrollWidth <= e.clientWidth + 1),
        true
      );
      A.doesNotMatch(
        await text(sources),
        /五阳干|甲、?乙、?丙、?丁、?戊|自己为客/
      );
      await p.emulateMediaType("print");
      A.equal(await p.$eval(sources, e => e.offsetWidth), 0);
      A.equal(await p.$eval(funds, e => e.offsetWidth), 0);
      await p.emulateMediaType("screen");
    };
    async function openingFromLaunch() {
      const original = "2026-12-27T12:31:24";
      const link = "#electOpening";
      await p.click("#money");
      await p.select("#moneyMode", "loan");
      await p.click("#job");
      await set("#time", original);
      await run("launch", "2027-02");
      A.match(await text(link), /2027-02.*本人开业.*切换.*重置/);
      A.equal((await p.$$("#electMatches button")).length, 2);
      A.ok(
        await p.$eval(link, n => n.getBoundingClientRect().right <= innerWidth)
      );
      const old = await p.$(link);
      await p.click(link);
      A.equal(await value("#moneyMode"), "business");
      A.equal(await value("#time"), original);
      A.equal(await value("#openingMonth"), "2027-02");
      A.equal(await value("#openingTime"), "");
      A.equal(await value("#openingYear"), "");
      A.equal(await p.evaluate(() => document.activeElement.id), "openingYear");
      A.equal(await p.$("#electMatches"), null);
      await p.select("#openingYear", "丙寅");
      await p.click("#openingBatch button");
      A.match(
        await text("#openingPick"),
        /2027-02-04 00:55–02:55.*东北.*年命/s
      );
      await p.click("#openingPick");
      await run("launch", "2027-02");
      await p.select("#sheetStyle", "red");
      A.doesNotMatch(await text(link), /重置/);
      await p.click(link);
      A.equal(await value("#openingTime"), "2027-02-04T00:55");
      A.equal(await value("#sheetStyle"), "red");
      A.equal(
        await p.$eval("#openingPick", n => n.getAttribute("aria-pressed")),
        "true"
      );
      await run("launch", "2027-06");
      A.equal(await text("#electMatches"), "");
      await p.click(link);
      A.equal(await value("#openingMonth"), "2027-06");
      A.equal(await value("#openingYear"), "丙寅");
      A.equal(await value("#openingTime"), "");
      A.equal(await text("#openingRows"), "");
      await p.click("#openingBatch button");
      A.match(await text("#openingRows"), /没有普通开店候选/);
      await run("launch", "2026-11");
      A.ok(await p.$eval(link, n => n.hidden));
      await old.evaluate(n => n.click());
      A.equal(await value("#openingMonth"), "2027-06");
      A.equal(await p.$eval("#election", n => n.open), true);

      await set("#time", "2027-01-25T00:00:01");
      await p.select("#electRange", "days");
      await set("#electDays", "13");
      await p.click("#electRun");
      A.match(await text(link), /2027-01/);
      await p.click("#electMatches button:nth-child(2)");
      A.match(await text(link), /2027-02/);
      await p.click(link);
      A.equal(await value("#openingMonth"), "2027-02");
      A.equal(await value("#time"), "2027-01-25T00:00:01");
      A.equal(await value("#openingTime"), "");
      await run("projectStart", "2027-02");
      A.equal(await p.$(link), null);
      await p.click("#job");
    }
    const at = "2006-03-17T22:00:17";
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 900 });
      await p.goto(pathToFileURL(process.argv[2]).href);
      await p.click("#yinpan");
      await openingFromLaunch();
      await p.click("#money");
      await p.select("#moneyMode", "investment");
      await p.click("#job");
      // 同一轮按日查询也要验证有备选的正例，保留惊蛰分段。
      await set("#time", "2006-03-01T22:00:17");
      await p.click("#election > summary");
      await p.select("#electRange", "days");
      await set("#electDays", "31");
      for (const [topic, name] of [
        ["signing", "签约"],
        ["projectStart", "项目启动"],
      ]) {
        await p.select("#electTopic", topic);
        await p.click("#electRun");
        A.ok((await text("#electMatches")).includes(name + "备选（普通通则）"));
        A.match(await text("#electMatches"), /00:55–01:28:39.*01:29–02:55/s);
      }
      await set("#time", at);
      if (!(await p.$eval("#election", el => el.open)))
        await p.click("#election > summary");
      A.equal(await p.$('#electTopic option[value="funds"]'), null);
      for (const [topic, title] of [
        ["signing", "签约"],
        ["projectStart", "项目启动"],
      ]) {
        await p.select("#electTopic", topic);
        A.equal(await value("#electTopic"), topic);
        A.equal(await p.$("#electMatches"), null);
        await p.select("#electRange", "month");
        await set("#electMonth", "2027-01");
        await p.click("#electRun");
        A.equal(await text("#electError"), "");
        await checkSources();
        const label = title + "备选（普通通则）";
        const cards = await p.$$eval("#electMatches button", ns =>
          ns.map(n => n.textContent)
        );
        A.ok(
          cards.length > 1 &&
            cards.every(c => c.includes(label) && !c.includes("到账"))
        );
        A.equal(await p.$eval("html", e => e.scrollWidth), width);
        await p.click("#electGods summary");
        await p.waitForSelector("#electGods div", { timeout: 3500 });
        A.match(await text("#electGods"), /天盘查蛇剔除|实选取/);
        await p.click("#electGods summary");
        for (const style of ["landscape", "red", "fan"]) {
          await p.select("#electStyle", style);
          const printed = await p.evaluate(() => {
            const sheets = [];
            window.print = () =>
              sheets.push(
                [
                  ...document.querySelectorAll("#print-scroll [data-purpose]"),
                ].map(n => n.textContent)
              );
            document.querySelector("[data-print-scroll]").click();
            document.querySelector("#electPrint").click();
            return sheets;
          });
          A.deepEqual(printed, [[label], cards.map(() => label)]);
        }
        await p.select("#electRange", "days");
        A.equal(await p.$("#electMatches"), null);
        await set("#electDays", "31");
        await p.click("#electRun");
        // 3 月 17 日问起的 31 日内，四个主格入选，4 月 15 日丁加庚仍排除。
        A.equal(await text("#electError"), "");
        A.deepEqual((await text("#electMatches")).match(/2006-\d\d-\d\d/g), [
          "2006-03-23",
          "2006-04-02",
          "2006-04-08",
          "2006-04-12",
        ]);
        A.ok(await p.$("[data-print-scroll]"));
        A.equal(await value("#time"), at);
      }
      await p.click(bridge);
      await p.waitForSelector(panel + " .project-observation");
      A.equal(await value("#time"), at);
      const current = panel + " > .when-pick [aria-pressed=true]";
      A.equal(await text(current), "开工");
      A.match(await text(panel), /开工看开门.*22:00:17/s);
      const monthButton = panel + " details .when-period button";
      A.equal(await text(monthButton), "回看月支辰 · 巽四宫");
      await p.focus(monthButton);
      await p.keyboard.press("Enter");
      A.equal(await p.$eval(".grid .current", el => el.dataset.palace), "4");
      A.equal(await value("#time"), at);
      A.equal(await text(current), "开工");
      await p.click(panel + " > .when-pick button:last-child");
      A.equal(await text(current), "资金到位");
      await run("signing", "2042-12");
      A.doesNotMatch(await text("#electMatches"), /2042-12-22/);
      A.match(await text("#electMatches"), /2042-12-24.*18:55–20:55/s);
      await p.click(bridge);
      A.equal(await text(current), "签约");
      A.match(await text(panel), /签约候选.*22:00:17/s);
      await set(panel + " input[type=date]", "2006-03-21");
      await p.click("#election > summary");
      A.match(await text(bridge), /查签约应期/);
      await p.click(bridge);
      A.equal(await value(panel + " input[type=date]"), "2006-03-21");
      await run("projectStart", "2006-03");
      A.match(await text(bridge), /查实际开工应期/);
      A.match(await text("#electMatches"), /00:55–01:28:39.*01:29–02:55/s);
      await p.click(bridge);
      A.equal(await text(current), "开工");
      A.equal(await value(panel + " input[type=date]"), "");
      A.equal(await value("#time"), at);
      await p.click("#job");
      await run("launch", "2034-03");
      A.equal(await text("#electMatches"), "");
      A.ok(await p.$(bridge), "空月也能从原问时查项目，不能虚构吉时");
      await checkSources();
      A.match(await text(bridge), /切换.*重置/);
      await p.click(bridge);
      await p.waitForSelector(panel + " .project-observation");
      A.equal(await value("#moneyMode"), "business");
      A.equal(await value("#time"), at);
      A.match(await text(panel), /签约候选.*22:00:17/s);
      await set(panel + " input[type=date]", "2006-03-21");
      A.match(await text(panel + " [aria-live=polite]"), /落在清明换月前/);
      await run("business", "2006-04");
      A.match(await text("#electMatches"), /东北/);
      A.doesNotMatch(await text("#electMatches"), /签约|项目启动|到账/);
      await checkSources();
      await p.select("#electStyle", "fan");
      const pages = await p.evaluate(() => {
        const printed = [];
        window.print = () =>
          printed.push(document.querySelector("#print-scroll").textContent);
        document.querySelector("[data-print-scroll]").click();
        document.querySelector("#electPrint").click();
        return printed;
      });
      A.equal(pages.length, 2);
      A.match(pages[0], /正西.*青龙耀明/s);
      A.match(pages[1], /东北/);
      for (const page of pages) {
        A.doesNotMatch(
          page,
          /高俊波|日家奇门|甲、乙、丙、丁、戊|签约|启动|到账/
        );
      }
      A.doesNotMatch(await text(bridge), /重置/);
      await p.click(bridge);
      A.equal(await value(panel + " input[type=date]"), "2006-03-21");
      A.equal(await value("#electStyle"), "fan");
      A.equal(
        await p.$eval(panel + " summary", e => document.activeElement === e),
        true
      );
      await p.click("#election > summary");
      // 同一问盘从签约记录改查到账，不能沿用签约日期或另起择吉盘。
      const field = panel + " .project-observation";
      const day = field + " input[type=date]";
      await p.focus(funds);
      await p.keyboard.press("Enter");
      A.equal(await text(current), "资金到位");
      A.equal(await value(day), "");
      A.equal(await value("#time"), at);
      await set(day, "2006-07-10");
      A.match(
        await text(field + " [aria-live]"),
        /原位坤二宫，落在乙未月填实。转宫参照巽四宫/
      );
      await p.click("#election > summary");
      A.equal(await value("#electStyle"), "fan");
      await p.click(funds);
      A.equal(await value(day), "2006-07-10");
      await p.click("#election > summary");
      const oldFunds = await p.$(funds);
      await p.evaluate(
        () => (window.oldEntry = document.querySelector("#electProject"))
      );
      await p.select("#electTopic", "work");
      await p.click("#electRun");
      A.equal(await p.$(bridge), null);
      A.equal(await p.$(sources), null);
      A.equal(await p.$(funds), null);
      await oldFunds.evaluate(el => el.click());
      await p.evaluate(() => window.oldEntry.click());
      A.equal(await p.$eval("#election", e => e.open), true);
      await p.click("#election > summary");
      await p.click("#job");
      await p.select("#relation", "solo");
      await run("business", "2006-04");
      await p.click(bridge);
      await p.waitForSelector(panel + " .when-pick");
      A.equal(await value("#relation"), "solo");
      A.match(await text(panel), /签约取期只限本人普通面测/);
      A.equal(await p.$(field), null);
      // 跨题初次展开也要直接落在资金页，空月不给到账编排吉时。
      await p.click("#job");
      await run("launch", "2034-03");
      A.match(await text(funds), /切换.*重置/);
      A.equal(await text("#electMatches"), "");
      await p.click(funds);
      await p.waitForSelector(field);
      A.equal(await text(current), "资金到位");
      A.equal(await value(day), "");
      A.equal(await value("#relation"), "solo");
      A.equal(await value("#time"), at);
      A.equal(await p.$("#electMatches"), null);
      A.equal(await p.$eval("html", e => e.scrollWidth), width);
      A.deepEqual(errors, []);
      console.log(
        width,
        "开店转年命、按日跨月、空月、跨题、原问秒、本人复点、自占、旧入口隔离通过"
      );
    }
  } finally {
    await b.close();
  }
})();
