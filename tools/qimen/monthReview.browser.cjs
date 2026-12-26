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
          "body,#monthReview,.month-basis,.month-entry,.month-bazi,.month-qimen,.month-entry details,.month-tools,.month-summary",
          nodes =>
            nodes
              .filter(n => n.clientWidth && n.scrollWidth > n.clientWidth + 1)
              .map(n => n.id || n.className || n.tagName)
        ),
        []
      );
    const yearly = ".month-tools select",
      trigger = ".month-tools button",
      first = ".month-entry select",
      report = ".month-summary";
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 950 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.click("#lifeMode");
      await p.click("#natalExample");
      await set("#since", "2018");
      await p.click("#monthReview summary");
      await p.waitForSelector(first);
      await p.select(yearly, "2020");
      A.equal((await p.$$(".month-entry")).length, 12);
      A.equal(await text(report), "");
      A.equal(await p.$(".month-entry details,.month-bazi,.month-qimen"), null);
      await p.click(".year-facts summary");
      await p.select(".year-facts select", "没有赚到钱");
      await p.select(".year-facts label:nth-of-type(3) select", "均未办成");
      A.match(await text(".year-facts p"), /没有赚到钱.*均未办成/);
      A.equal(await p.$eval(first, n => n.value), "unknown");
      const savings = '.year-facts select[aria-label="年度积蓄"]';
      await p.select(savings, "没存下钱");
      A.equal(await text(report), "");
      await p.click(trigger);
      A.match(await text(report), /已核实 0 \/ 12.*暂无相合比例/s);
      A.match(
        await text(".year-savings"),
        /2020 年没有存下钱.*不计入任何一个月/
      );
      A.equal(await p.$eval(first, n => n.value), "unknown");
      await p.click(trigger);
      await p.select(first, "loss");
      await p.click(trigger);
      A.match(await text(report), /已核实 1 \/ 12.*净减 1.*已核实 1 \/ 60/s);
      A.match(await text(".month-source"), /运年|综合方向取自/);
      A.match(await text(report), /月内|月层/);
      A.match(
        await text(report),
        /实绩只与原命书综合财项对照.*不能独立判定净收支/
      );
      const readRows = () =>
        p.$$eval(".month-entry", rows => rows.map(r => r.innerText));
      const visible = await readRows();
      A.equal(await p.$(".month-entry details[open]"), null);
      for (const line of visible) {
        A.match(
          line,
          /八字月层财项 · (正负并见|无直接财项|偏正|偏负|中性).*原命书综合/
        );
        A.match(
          line,
          /奇门月支.落.+宫 · 与资金宫(同宫|对宫|非同宫也非对宫) · 与生门(同宫|对宫|非同宫也非对宫)/
        );
      }
      A.match(visible[0], /实绩与原命书综合/);
      A.doesNotMatch(visible[1], /实绩与原命书综合/);
      const pairs = () =>
        p.$$eval(".month-bazi,.month-qimen", els =>
          els.map(el => el.innerText)
        );
      const initial = await pairs();
      A.equal(initial.length, 24);
      const warnings = await p.$$eval(".month-qimen", rows =>
        rows.map(r => r.querySelector("strong")?.textContent ?? "")
      );
      A.deepEqual(warnings, [
        " · 丁入墓，不以吉论",
        "",
        " · 空亡、门迫，不以吉论",
        " · 空亡、门迫，不以吉论",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        " · 丁入墓，不以吉论",
      ]);
      A.doesNotMatch(initial.join(""), /[子丑寅卯辰巳午未申酉戌亥](入墓|击刑)/);
      A.doesNotMatch(await text(".month-bazi"), /不以吉论/);
      await p.click(trigger);
      A.equal(await p.$(".month-bazi,.month-qimen"), null);
      await p.click(trigger);
      A.deepEqual(await pairs(), initial);
      await p.click(".month-basis summary");
      A.match(await text(".month-basis"), /原局做功.*大运.*流年.*合计/s);
      const originalBasis = await text(".month-basis");
      await p.select(".year-facts select", "赚到钱");
      A.equal(await p.$(".month-discrepancy"), null);
      A.match(await text(".year-savings"), /财项偏正不能说明积蓄增加/);
      for (const value of ["存下了钱", "记不清", "未记录"]) {
        await p.select(savings, value);
        A.equal(await p.$(".year-savings"), null);
        A.match(await text(report), /已核实 1 \/ 12.*净减 1/s);
      }
      await p.select(savings, "没存下钱");
      A.equal(await text(".month-basis"), originalBasis);
      A.ok(await p.$(".month-basis[open]"));
      await p.select(".year-facts select", "没有赚到钱");
      A.match(await text(report), /已核实 1 \/ 12.*净减 1/s);
      await fit();
      const original = await text(".month-entry details");
      await p.select(first, "gain");
      A.equal(await text(".month-entry details"), original);
      A.deepEqual(await pairs(), initial);
      A.match(await text(report), /净增 1，净减 0/);
      await p.click(".month-entry details summary");
      A.equal(
        (await p.$$(".month-entry:first-child .review-board [data-slot]"))
          .length,
        9
      );
      A.match(
        await text(".month-entry:first-child .review-key"),
        /月支.*资金戊.*生门|月支.*生门.*资金戊/
      );
      await p.click(".month-entry details button");
      A.ok(
        (await text("#palaceInfo")).includes(
          (await text(".month-entry details button")).split(" · ")[1]
        )
      );
      await fit();
      if (process.argv[3])
        await (
          await p.$(".month-entry")
        ).screenshot({ path: process.argv[3] + "/month-" + width + ".png" });
      await p.select(yearly, "2019");
      A.equal(await text(".year-facts p"), "");
      A.equal(await p.$eval(savings, n => n.value), "未记录");
      A.equal(await p.$(".month-basis,.month-discrepancy"), null);
      A.equal(await p.$(".month-entry details,.month-bazi,.month-qimen"), null);
      await p.click(trigger);
      A.match(await text(report), /已核实 0 \/ 12.*已核实 1 \/ 60/s);
      await p.select(yearly, "2020");
      A.match(await text(".year-facts p"), /均未办成.*年度积蓄 没存下钱/);
      A.equal(await p.$eval(first, n => n.value), "gain");
      await p.select(first, "unknown");
      await p.click(trigger);
      A.match(await text(report), /暂无相合比例/);
      await p.select(first, "even");
      await p.click("#cashReview summary");
      A.equal(await text("#ledgerRows"), "");
      await p.click("#zhirun");
      A.equal(await p.$("#monthReview"), null);
      await p.click("#yinpan");
      await p.click("#monthReview summary");
      await p.waitForSelector(first);
      await p.click(trigger);
      A.match(await text(report), /已核实 0 \/ 60/);
      A.equal(await p.$eval(savings, n => n.value), "未记录");
      await p.click("#askMode");
      A.equal(await p.$("#monthReview"), null);
      A.deepEqual(errors, []);
      console.log(width, "整月录入、盲填、跨年、复查宫位、清除、未外联通过");
    }
  } finally {
    await b.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
