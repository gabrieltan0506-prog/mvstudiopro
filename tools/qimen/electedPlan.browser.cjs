const A = require("node:assert/strict");
const { launch } = require("puppeteer");
const { pathToFileURL } = require("node:url");
(async () => {
  const b = await launch({ headless: "shell" });
  try {
    const p = await b.newPage(),
      errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.setOfflineMode(true);
    await p.goto(
      pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
    );
    const set = (s, v) =>
      p.$eval(
        s,
        (e, v) => {
          e.value = v;
          e.dispatchEvent(new Event("input", { bubbles: true }));
        },
        v
      );
    const text = s => p.$eval(s, e => e.textContent);
    await p.click("#yinpan");
    await p.click("#job");
    await set("#time", "2026-12-26T14:47");
    const original = await text("main aside .grid");
    await p.click("#election > summary");
    await p.select("#electRange", "month");
    await p.evaluate(() => {
      window.print = () => {
        const sheet = document.querySelector("#print-scroll");
        window.preview = {
          count: sheet.querySelectorAll("svg").length,
          text: sheet.textContent,
        };
      };
    });
    for (const [topic, date, start, ju] of [
      ["business", "2026-12-28", "12:55", 1],
      ["business", "2027-01-17", "12:55", 1],
      ["work", "2027-02-04", "00:55", 4],
      ["work", "2027-02-01", "18:55", 1],
      ["launch", "2027-01-25", "00:55", 3],
    ]) {
      await set("#electMonth", date.slice(0, 7));
      await p.select("#electTopic", topic);
      await p.click("#electRun");
      const hit = await p.$$("#electMatches button");
      if (date === "2027-01-17") {
        // 28 日不合经营规划的地盘九地条件。原时布局由 manual.browser 独立核对。
        A.doesNotMatch(await text("#electMatches"), /2027-01-28/);
      }
      let found = false;
      for (const button of hit) {
        const label = await button.evaluate(e => e.textContent);
        if (label.includes(date) && label.includes(start)) {
          await button.click();
          found = true;
          break;
        }
      }
      A.ok(found, date);
      const before = await text("#electOutput");
      await p.click("#electLayout summary");
      for (const n of [3, 4, 6, 7])
        await p.click('#electLayout input[value="' + n + '"]');
      await p.click("#electLayout button[data-run]");
      A.equal(await p.$("#electLayout .trial-site"), null);
      A.ok(
        (await text("#electLayout .pair-detail")).includes(date + " " + start)
      );
      A.ok(
        (await text("#electLayout .pair-detail")).includes("阳遁" + ju + "局")
      );
      A.equal((await p.$$("#electLayout [data-slot]")).length, 9);
      await p.click("#electLayout .pair-tabs button:nth-child(7)");
      if (date === "2026-12-28") {
        const root = "#electLayout .pair-detail";
        A.equal(await p.$("#electLayout .hour-index"), null);
        A.match(
          await text(root + ' [data-bridge="8"]'),
          /火生土、土生金.*东北景门.*对宫西南.*不取/s
        );
        A.match(
          await text(root + ' [data-bridge="2"]'),
          /火生土、土生金.*西南休门.*休门受制.*对宫东北.*不取/s
        );
        await p.click(root + " .compare-pair");
        A.equal((await p.$$(root + " .pair-compare [data-slot]")).length, 18);
        A.match(
          await text(root + " .pair-compare"),
          /原局.*自选.*日干.*正南开门.*时干.*正西生门/s
        );
        A.equal(await text("#electOutput"), before);
        await p.click(root + " .compare-pair");
        A.equal((await p.$$(root + " [data-role-palace]")).length, 2);
        A.match(
          await text(root),
          /日干 · 用神.*正南开门.*时干 · 事情.*正西生门.*乙加戊.*暗干辛.*无四害.*木入金乡.*日宫克时宫.*火生土、土生金.*西南休门.*戊加壬.*青龙入天牢.*寄干戊加丙.*坤土克休门水，休门受制，力量难以发挥，不取.*花费较大.*西南不在所选方位.*两宫相克/s
        );
        await p.click("#electLayout .layout-hits summary");
        await p.click('#electLayout [data-layout-hit="1/1"]');
        A.match(await text(root), /阳遁1局.*顺转1宫.*奇游禄位.*空亡/s);
        A.equal(await text("#electOutput"), before);
        await p.click('#electLayout [data-ju="7"]');
        await p.click('#electLayout [data-delta="1"]');
        const compare = root + " .turn-compare";
        await p.click(compare + " summary");
        A.match(
          await text(compare),
          /日干.*主格壬加庚（太白擒蛇）.*天寄丙加庚（荧入太白）.*暗干戊.*正南离九.*西南坤二.*悖格.*时干.*主格乙加戊.*正西兑七.*西北乾六.*木入金乡/s
        );
        A.match(await text(root), /西北生门.*木入金乡.*转后星伏吟/s);
      }
      if (date === "2027-02-04") {
        await p.click('#electLayout input[value="1"]');
        A.equal(await p.$("#electLayout .pair-detail"), null);
        await p.click("#electLayout button[data-run]");
        await p.click("#electLayout .pair-tabs button:nth-child(7)");
        await p.click('#electLayout [data-ju="7"]');
        A.match(await text("#electLayout .pair-detail"), /阳遁7局/);
        A.equal(await text("#electOutput"), before);
      }
      for (const width of [1280, 390, 320]) {
        await p.setViewport({ width, height: 950 });
        A.ok(
          await p.$eval("#electLayout", e => e.scrollWidth <= e.clientWidth + 1)
        );
      }
      await p.click("#electLayout .pair-tabs + .pair-tabs button:nth-child(2)");
      A.equal(await text("#electOutput"), before);
      A.equal(await text("main aside .grid"), original);
      A.equal(await p.$eval("#time", e => e.value), "2026-12-26T14:47");
      for (const [button, count] of [
        ["#electDetail [data-print-scroll]", 1],
        ["#electPrint", hit.length],
      ]) {
        await p.evaluate(() => {
          window.preview = null;
        });
        await p.click(button);
        const preview = await p.evaluate(() => window.preview);
        A.equal(preview.count, count);
        A.doesNotMatch(
          preview.text,
          /求学看开门|以表演谋生|时干宫单看|三奇受制|原位|时宫未生|双宫复核|试排九局|可摆放/
        );
      }
      await p.emulateMediaType("print");
      A.equal(
        await p.$eval("#electLayout", e => getComputedStyle(e).display),
        "none"
      );
      await p.emulateMediaType("screen");
      const old = await p.$("#electLayout [data-run]");
      await p.select("#electTopic", "guide");
      await p.click("#electRun");
      await old.evaluate(e => e.click());
      A.equal(await text("#electLayout"), "");
      A.doesNotMatch(await text("#electOutput"), /自选|入墓|布局|转宫|天辅/);
      console.log(date, start, "独立试排、三宽、原问盘和吉时表隔离通过");
    }
    // 同一时刻在自选页可带入阳八顺七，普通签约页只允许试排。
    await set("#electMonth", "2027-03");
    await p.select("#electTopic", "signing");
    await p.click("#electRun");
    const card = await p.evaluateHandle(() =>
      [...document.querySelectorAll("#electMatches button")].find(el =>
        /2027-03-06.*00:55/s.test(el.textContent)
      )
    );
    await card.asElement().click();
    await p.click("#electLayout summary");
    await p.click("#electLayout button[data-run]");
    await p.click('#electLayout [data-ju="8"]');
    await p.click('#electLayout [data-delta="-1"]');
    A.match(await text("#electLayout .pair-detail"), /阳遁8局.*顺转7宫/);
    A.equal(await p.$("#electLayout .trial-site"), null);
    A.equal(await text("main aside .grid"), original);
    await p.select("#electRange", "days");
    // 惊蛰在时辰内交节。同一八局顺七的全格预览、单印、选印与转宫对照均止于交节首秒。
    await set("#time", "2006-03-06T00:55");
    await p.select("#electTopic", "work");
    await p.click("#electRun");
    await p.click("#electLayout summary");
    await p.click("#electLayout button[data-run]");
    const full = "#electLayout .layout-audit";
    await p.click(full + " > summary");
    const choice = full + ' select[aria-label="查看自选局"]';
    await p.select(full + " .audit-filters label:nth-child(4) select", "");
    await p.waitForSelector(choice + " option");
    const id = await p.$eval(
      choice,
      el => [...el.options].find(o => /阳遁8局.*顺转7宫/.test(o.text))?.value
    );
    A.ok(id);
    await p.select(choice, id);
    const cutoff = "2006-03-06 00:55–01:28:39";
    A.ok((await text(full + " .audit-sheet > strong")).includes(cutoff));
    for (const name of [
      "加入选印",
      "打印本盘",
      "打印自选",
      "选印吉格",
      "打印转宫对照",
    ]) {
      const printed = await p.$eval(
        full,
        (el, label) => {
          window.preview = null;
          [...el.querySelectorAll("button")]
            .find(b => b.textContent.startsWith(label))
            .click();
          return window.preview?.text;
        },
        name
      );
      if (name === "选印吉格" || name === "打印转宫对照") {
        // 这张分段盘没有双吉门吉格，不能借单宫试排印成合格盘。
        A.equal(printed, undefined);
        A.ok(
          await p.$eval(
            full,
            (el, label) => {
              const b = [...el.querySelectorAll("button")].find(b =>
                b.textContent.startsWith(label)
              );
              return b.disabled || b.hidden;
            },
            name
          )
        );
      } else if (name !== "加入选印") A.ok(printed?.includes(cutoff), name);
    }
    await set("#time", "2027-02-01T19:17");
    await p.select("#electTopic", "work");
    await p.click("#electRun");
    await p.click("#electLayout summary");
    await p.click("#electLayout button[data-run]");
    A.match(await text("#electLayout .pair-detail"), /2027-02-01 19:17/);
    // 全格栏自己仍展开，外层收起时旧点击不能打印或改掉已选盘。
    await p.click("#electLayout .layout-audit > summary");
    const audit = "#electLayout .layout-audit";
    await p.select(audit + " .audit-filters label:nth-child(4) select", "");
    await p.waitForSelector(audit + " .layout-sheet");
    const actions = await p.$$(audit + " button");
    const byLabel = async label => {
      for (const b of actions)
        if (await b.evaluate((e, s) => e.textContent.startsWith(s), label))
          return b;
      throw Error(label);
    };
    const keep = await byLabel("加入选印");
    await keep.click();
    const chosen = await byLabel("打印自选");
    const next = await byLabel("下一盘");
    await p.click('#electLayout [data-ju="4"]');
    await p.click('#electLayout [data-delta="3"]');
    const trial = "#electLayout .pair-detail";
    const beforeTrial = await text(trial);
    const beforeSheet = await text(audit + " .layout-sheet");
    const prints = [
      await p.$("#electLayout .print-trial"),
      await byLabel("打印本盘"),
      chosen,
    ];
    await p.evaluate(() => {
      window.jobs = [];
      window.print = () =>
        window.jobs.push([
          document.title,
          document.querySelector("#print-scroll").children.length,
        ]);
    });
    for (const parent of ["#electLayout", "#election"]) {
      await p.click(parent + " > summary");
      await keep.evaluate(b => b.click());
      await next.evaluate(b => b.click());
      for (const selector of [
        '[data-delta="1"]',
        '[data-ju="9"]',
        "[data-run]",
      ])
        await p.$eval("#electLayout " + selector, b => b.click());
      for (const b of prints) await b.evaluate(el => el.click());
      A.deepEqual(await p.evaluate(() => window.jobs), []);
      await p.click(parent + " > summary");
      A.equal(await text(trial), beforeTrial);
      A.equal(await text(audit + " .layout-sheet"), beforeSheet);
      A.equal(await chosen.evaluate(b => b.textContent), "打印自选 · 1 盘");
      for (const b of prints) await b.click();
      const jobs = await p.evaluate(() => window.jobs.splice(0));
      A.deepEqual(
        jobs.map(([, count]) => count),
        [1, 1, 1]
      );
      A.equal(jobs[0][0], "自选局-单盘对照-2027-02-01_1917-阳遁4局顺转3宫");
      A.match(
        jobs[1][0],
        /^自选局-全格复核-2027-02-01_1917-阳遁[1-9]局(原位|顺转[1-7]宫)$/
      );
      A.equal(jobs[2][0], jobs[1][0]);
    }
    await p.click("#health");
    for (const b of prints) await b.evaluate(el => el.click());
    A.deepEqual(await p.evaluate(() => window.jobs), []);
    A.equal(await text("#electLayout"), "");
    A.deepEqual(errors, []);
  } finally {
    await b.close();
  }
})();
