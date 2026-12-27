const { launch } = require("puppeteer");
const { pathToFileURL } = require("node:url");
const A = require("node:assert/strict");

(async () => {
  const b = await launch({
    headless: "shell",
    args: ["--disable-background-networking"],
  });
  try {
    const p = await b.newPage(),
      errors = [];
    p.on("pageerror", e => errors.push(e.message));
    p.on("request", r => {
      if (!["data:", "file:"].includes(new URL(r.url()).protocol))
        errors.push(r.url());
    });
    await p.setOfflineMode(true);
    const text = s => p.$eval(s, n => n.textContent);
    const selection = () =>
      p.evaluate(() =>
        ["#electCount", "#electMatches", "#electDetail"].map(
          k => document.querySelector(k).innerHTML
        )
      );
    const set = (selector, value) =>
      p.$eval(
        selector,
        (node, val) => {
          node.value = val;
          node.dispatchEvent(new Event("input", { bubbles: true }));
        },
        value
      );
    const box = "#electGods";
    const open = async () => {
      const original = await selection();
      await p.click(box + " > summary");
      await p.waitForSelector(box + " div", { timeout: 3000 });
      A.deepEqual(await selection(), original);
      A.equal(await p.$(box + " :is(button,input,select,a,svg)"), null);
      A.ok(await p.$eval(box, n => n.scrollWidth <= n.clientWidth + 1));
      return text(box);
    };
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 910 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.click("#yinpan");
      await p.click("#money");
      await p.select("#moneyMode", "business");
      await p.click("#election > summary");
      await p.select("#electRange", "month");
      for (const [month, topic, expected, day, inTable] of [
        [
          "2027-01",
          "work",
          /2027-01-10 08:55–10:55 · 正西 · 向上级汇报天盘腾蛇 · 不取.*?地盘九地 · 合筛选条件（重诈）.*?取舍不同/,
          "2027-01-10",
          false,
        ],
        [
          "2027-01",
          "business",
          /2027-01-28 20:55–22:55 · 正西 · 细定经营方案、安排长期分工天盘九地 · 合筛选条件（重诈）地盘腾蛇 · 不取/,
          "2027-01-28",
          false,
        ],
        [
          "2027-02",
          "launch",
          /2027-02-04 00:55–02:55 · 东北.*?天盘九天.*?地盘九地.*?同取异格/,
          "2027-02-04",
          true,
        ],
        [
          "2026-12",
          "business",
          /2026-12-28 12:55–14:55 · 东北.*?天盘玄武 · 合筛选条件（青龙回首） · 开门临玄武，只核出资条件，另查资料真伪地盘九地 · 合筛选条件（青龙回首） · 开门戊加丙，只核出资条件旬首辛 · 同取同格 · 实选取青龙回首/,
          "2026-12-28",
          true,
        ],
        [
          "2065-06",
          "business",
          /2065-06-21 02:33–.*?天盘九地 · 合筛选条件（青龙回首） · 开门戊加丙，只核出资条件地盘九天 · 合筛选条件（青龙回首） · 开门戊加丙，只核出资条件旬首庚 · 同取同格 · 实选取青龙回首/,
          "2065-06-21",
          true,
        ],
        [
          "2027-04",
          "work",
          /2027-04-04 10:55.*?地盘腾蛇.*?旬首癸入中寄坤（推算）.*?双盘查蛇剔除/,
          "2027-04-04",
          false,
        ],
      ]) {
        await p.select("#electTopic", topic);
        await set("#electMonth", month);
        A.equal(await p.$(box), null);
        await p.click("#electRun");
        const detail = await open();
        A.match(detail, expected);
        if (topic === "business") {
          A.match(detail, /阳七局乙卯时天盘临腾蛇.*阴一局庚寅时星伏吟、门反吟/);
          if (month === "2027-01")
            A.match(
              detail,
              /2027-01-17 12:55–14:55 · 东北.*?天盘玄武 · 合筛选条件（青龙回首） · 开门临玄武，只核出资条件，另查资料真伪地盘九地/
            );
          A.doesNotMatch(
            await text("#electMatches"),
            /细定经营|长期分工|另查资料真伪/
          );
        } else A.doesNotMatch(detail, /经营规划只供复核/);
        A.equal((await text("#electMatches")).includes(day), inTable, day);
        A.doesNotMatch(
          await text("#electDetail"),
          /八神分源|W22|W27|另查资料真伪/
        );
      }
      await p.emulateMediaType("print");
      A.equal(await p.$eval(box, e => e.getClientRects().length), 0);
      await p.emulateMediaType("screen");
      for (const topic of ["guide", "renovation"]) {
        await p.select("#electTopic", topic);
        await p.click("#electRun");
        A.equal(await p.$(box), null);
        A.equal(await text("#electError"), "");
      }
      console.log(
        width,
        "普通三题、双向异判、异格、审定和入中寄坤推算通过，导出及装修隔离"
      );
    }
    A.deepEqual(errors, []);
  } finally {
    await b.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
