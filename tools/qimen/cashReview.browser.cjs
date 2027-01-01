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
        errors.push("外部请求");
    });
    const set = (s, v) =>
      p.$eval(
        s,
        (el, value) => {
          el.value = value;
          el.dispatchEvent(new Event("input", { bubbles: true }));
        },
        v
      );
    const text = s => p.$eval(s, n => n.textContent);
    const fit = async () =>
      A.deepEqual(
        await p.$$eval(
          "body,#cashReview,#cashReview .when-pick,#cashReview .when-period,#ledgerResult,#ledgerRows",
          nodes =>
            nodes
              .filter(n => n.clientWidth && n.scrollWidth > n.clientWidth + 1)
              .map(n => n.id || n.className || n.tagName)
        ),
        []
      );
    const date = "#ledgerDate",
      clock = "#ledgerClock",
      actual = "#ledgerOutcome",
      result = "#ledgerResult",
      add = "#ledgerResult>button",
      all = "#ledgerRows";
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 950 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.click("#lifeMode");
      await p.click("#natalExample");
      await set("#since", "2018");
      await p.click("#cashReview summary");
      // 惊蛰当天上午未到交节。缺时记录的参照不会随回看时钟前移。
      const asOf = stamp =>
        p.evaluate(s => {
          window.originalNow ??= Date.now;
          Date.now = () => Date.parse(s + "+08:00");
        }, stamp);
      await asOf("2020-03-05T08:00:00.900");
      await set(date, "2020-03-05");
      await set(clock, "08:00:01");
      A.match(await text(result), /请选择已发生/);
      await set(clock, "08:00:00");
      A.match(await text(result), /流月.*戊寅/);
      await set(clock, "");
      await p.select(actual, "gain");
      A.match(await text(result), /08:00:00 参照.*流月.*戊寅/s);
      await p.click(add);
      await asOf("2020-03-06T00:01:00");
      await set(date, "2020-03-06");
      A.equal(await p.$eval(date, el => el.validity.rangeOverflow), false);
      await set(date, "2020-03-05");
      A.match(await text(result), /正午参照.*流月.*己卯/s);
      await p.click(all + " .when-period button");
      A.equal(await p.$eval(clock, el => el.value), "");
      A.match(await text(result), /08:00:00 参照.*流月.*戊寅/s);
      A.equal(await p.$eval(add, el => el.disabled), true);
      await p.click(all + " .when-period button:last-child");
      await p.evaluate(() => {
        Date.now = window.originalNow;
      });
      await set(date, "2020-01-09");
      A.match(await text(result), /不按穿论/);
      await p.click(".cash-trace summary");
      A.match(await text(".cash-trace"), /第4课.*申穿亥/s);
      await fit();
      await set(date, "2020-06-21");
      A.match(await text(result), /夏至当天.*为中气，当天不换月柱/s);
      await set(date, "2020-07-11");
      A.equal(
        (await p.$$("#ledgerResult .review-board [data-slot]")).length,
        9
      );
      A.match(await text("#ledgerResult .review-key"), /资金戊|生门/);
      await p.select(actual, "gain");
      A.match(await text(result), /流日.*偏正.*实际盈利。流日财项方向相合/s);
      await p.click(add);
      await set(date, "2020-07-01");
      A.equal(await p.$eval(actual, n => n.value), "unknown");
      await p.select(actual, "liquidation");
      A.match(await text(result), /实际爆仓。流日财项没有明确方向/);
      await p.click(add);
      A.match(await text(all), /共2笔.*方向相合 1 笔.*没有明确方向 1 笔/s);
      A.match(await text(all), /07-01 周三.*07-11 周六/s);
      A.equal(await p.$eval(add, n => n.disabled), true);
      await p.select(actual, "loss");
      A.equal(await text(add), "更新这条记录");
      await p.click(add);
      A.doesNotMatch(await text(all), /爆仓/);
      A.match(await text(all), /实际亏损/);
      A.equal((await p.$$(all + " .when-period")).length, 2);
      A.match(await text(all), /07-01.*07-11/s);
      await p.click(all + " .when-period:last-child button");
      A.equal(await p.$eval(date, n => n.value), "2020-07-11");
      A.equal(await p.$eval(actual, n => n.value), "gain");
      await p.click(all + " .when-period button:last-child");
      A.doesNotMatch(await text(all), /爆仓/);
      A.match(await text(all), /共1笔。方向相合 1 笔/);
      const unchanged = () =>
        p.$$eval("#ledgerResult .cash-layer,#ledgerResult .review-board", ns =>
          ns.map(n => n.textContent)
        );
      const original = await unchanged();
      for (const event of [
        "family",
        "loan",
        "rent",
        "promise",
        "principal",
        "receipt",
      ]) {
        await p.select(actual, event);
        A.match(await text(result), /资金事项 · /);
        A.deepEqual(await unchanged(), original);
        await p.click(add);
        A.equal(await p.$eval(add, n => n.disabled), true);
      }
      A.match(
        await text(all),
        /共1笔。方向相合 1 笔。另记资金事项 6 笔.*家人支援.*借款到账.*支付房租.*承诺未到账.*收回本金.*经营回款/s
      );
      await fit();
      const ledgerAction = (label, selector) =>
        p.$$eval(
          all + " .when-period",
          (rows, label, selector) => {
            const row = rows.find(n =>
              n.querySelector("strong").textContent.startsWith(label)
            );
            row.querySelector(selector).click();
          },
          label,
          selector
        );
      await ledgerAction("家人支援", "button");
      A.equal(await p.$eval(actual, n => n.value), "family");
      for (const label of [
        "借款到账",
        "家人支援",
        "经营回款",
        "承诺未到账",
        "收回本金",
        "支付房租",
      ])
        await ledgerAction(label, "button:last-child");
      A.doesNotMatch(await text(all), /另记资金事项/);
      A.match(await text(all), /共1笔。方向相合 1 笔.*实际盈利/s);
      await set(clock, "22:55");
      A.match(await text(result), /流日只看八字/);
      A.doesNotMatch(await text(result), /取次日/);
      A.deepEqual(await unchanged(), original);
      await p.select(actual, "loss");
      await p.click(add);
      A.match(await text(all), /共2笔.*方向不符 1 笔/s);
      A.doesNotMatch(await text(all), /阴盘取次日|生时盘|宫位/);
      await p.click(result + ">details summary");
      await fit();
      const btn = result + " .when-period button";
      const name = await text(btn);
      await p.click(btn);
      A.ok((await text("#palaceInfo")).includes(name.split(" · ").at(-1)));
      await set(clock, "");
      await set(date, "2020-02-04");
      A.match(await text(result), /立春.*交界前后/s);
      await p.select(actual, "even");
      await p.click(add);
      A.match(await text(all), /立春.*交界前后/s);
      await set(clock, "17:03:18");
      A.match(await text(result), /流年.*己亥/);
      await set(clock, "17:03:20");
      A.match(await text(result), /流年.*庚子/);
      // 同一分钟跨立春。后发生的先录入，回看仍须按秒排列，缺时另计。
      await p.select(actual, "gain");
      await p.click(add);
      await set(clock, "17:03");
      await p.select(actual, "loss");
      await p.click(add);
      await set(clock, "17:03:00");
      await p.select(actual, "loss");
      A.equal(await p.$eval(add, n => n.disabled), true);
      const rows = all + " .when-period";
      const stamps = await p.$$eval(rows + " button:first-child", ns =>
        ns
          .filter(n => n.textContent.includes("02-04"))
          .map(n => n.textContent.split(" ").at(-1))
      );
      A.deepEqual(stamps, ["17:03", "17:03:20", "正午参照"]);
      await p.click(rows + " button:first-child");
      A.match(await text(result), /流年.*己亥/);
      await p.click(rows + " + .when-period button:first-child");
      A.match(await text(result), /流年.*庚子/);
      await set(date, "2017-01-01");
      A.match(await text(result), /调整起始年/);
      A.equal(await p.$(add), null);
      await set(date, "");
      A.equal(await text(result), "");
      await set("#birthday", "1981-12-24T23:26");
      A.equal(await text(all), "");
      await p.click("#cashReview summary");
      await set(date, "2020-08-09");
      await p.select(actual, "loss");
      A.match(await text(result), /流日财项正负并见/);
      await p.click(add);
      await fit();
      if (process.argv[3])
        await (
          await p.$("#cashReview")
        ).screenshot({ path: process.argv[3] + "/cash-" + width + ".png" });
      await p.click("#zhirun");
      A.equal(await p.$("#cashReview"), null);
      await p.click("#chaibu");
      A.equal(await p.$("#cashReview"), null);
      await p.click("#yinpan");
      A.equal(await text(all), "");
      await set("#birthday", "2004-11-12T10:17");
      await set("#since", "2023");
      await p.click("#cashReview summary");
      await set(date, "2023-02-04");
      A.match(
        await text(result),
        /00:17:00 起换运段。立春 10:42:33 起按新月柱/
      );
      await set(clock, "10:42:32");
      A.match(await text(result), /调整起始年/);
      await set(clock, "10:42:33");
      A.match(
        await text(result),
        /00:17:00 起换运段。立春 10:42:33 起按新月柱/
      );
      await fit();
      // 首运在正午之后。缺时不能补录，也不能把当天下午的正式运段藏掉。
      await set("#birthday", "1970-05-19T10:00");
      await p.select("#gender", "female");
      await set("#since", "1974");
      await p.click("#monthReview summary");
      await p.waitForSelector(".month-entry");
      await p.select(".month-tools select", "1974");
      A.match(await text("#monthReview"), /仅核交运后 1974-10-06 14:00:00 起/);
      await p.click("#cashReview summary");
      await set(date, "1974-10-06");
      await p.select(actual, "gain");
      A.match(await text(result), /12:00 参照.*14:00:00 起换运段.*补填/);
      A.equal(await p.$(add), null);
      await set(clock, "13:59:59");
      A.match(await text(result), /13:59:59。14:00:00 起换运段.*暂不核对/);
      A.equal(await p.$(add), null);
      await set(clock, "14:00:00");
      await p.select(actual, "gain");
      A.match(await text(result), /14:00:00 起换运段.*大运.*看庚/s);
      await p.click(add);
      await set(clock, "");
      A.equal(await p.$(add), null);
      await p.click(all + " .when-period button");
      A.equal(await p.$eval(clock, el => el.value), "14:00:00");
      A.equal(await p.$eval(add, el => el.disabled), true);
      await fit();
      await p.click("#askMode");
      A.equal(await p.$("#cashReview"), null);
      A.deepEqual(errors, []);
      console.log(
        width,
        "录入、时刻、对照、回查、去重、移除、宫位、切人切法与无外联通过"
      );
    }
  } finally {
    await b.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
