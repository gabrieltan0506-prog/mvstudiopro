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
    await p.setOfflineMode(true);
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 880 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.click("#yinpan");
      await p.click("#rank");
      await set("time", "2007-04-15T15:41");
      const schedule = ".rank-schedule";
      const openTable = async () => {
        await p.click(schedule + " summary");
        await p.waitForSelector(schedule + " section");
      };
      await openTable();
      A.equal((await p.$$(schedule + " section")).length, 12);
      A.match(
        await text(schedule + " section"),
        /甲辰月.*当期.*乾六宫冲实.*巽四宫填实/s
      );
      await p.click(".rank-variant summary");
      A.match(await text(".rank-variant"), /第十讲不取戊墓/);
      A.doesNotMatch(await text("#timingResult .when-analysis"), /入墓/);
      A.equal(
        await p.evaluate(
          () => document.documentElement.scrollWidth > innerWidth
        ),
        false
      );
      await p.click(schedule + ' [data-rank-role="boss"]');
      A.equal(
        await p.evaluate(() => document.activeElement.dataset.palace),
        "4"
      );
      A.match(await text("#timingResult figcaption"), /上级/);
      A.equal(await p.$(".rank-variant"), null);
      A.doesNotMatch(
        await text("#timingResult .when-analysis"),
        /第十讲不取戊墓/
      );
      await p.select("#timingDirection", "past");
      await openTable();
      A.match(await text(schedule + " section"), /甲辰月.*当期/s);
      await set("time", "2036-12-12T16:39");
      await p.select("#target", "father");
      await p.select("#anchor", "male");
      for (const [presence, moved] of [
        ["away", "乾六"],
        ["here", "震三"],
      ]) {
        await p.select("#targetHere", presence);
        await openTable();
        A.equal(
          await p.$('[data-rank-role="boss"],[data-rank-role="peer"]'),
          null
        );
        // 换在场状态后先回父亲原宫，不能沿用上一次岗位的图。
        const caption = "#timingResult figcaption";
        A.match(await text(caption), /父亲/);
        A.match(await text("#timingRole option:checked"), /父亲.*离九宫/);
        const role = await p.$eval(
          "#timingRole",
          s => [...s.options].find(o => o.text.includes("岗位与平台")).value
        );
        await p.select("#timingRole", role);
        A.match(await text(caption), /岗位与平台/);
        const cell = n =>
          '#timingResult [data-slot="' + n + '"][data-tone] .qf-note';
        A.match(await text(cell(8)), /填实 丑、寅/);
        A.match(await text(cell(2)), /对宫冲实 未、申/);
        const periods = "#timingResult [data-return]";
        A.deepEqual(
          await p.$$eval(periods, bs =>
            bs.map(b => [
              b.dataset.return,
              b.querySelector("strong").textContent.slice(0, 2),
            ])
          ),
          ["辛丑", "壬寅", "丁未", "戊申"].map(v => ["8", v])
        );
        const analysis = await text("#timingResult .when-analysis");
        A.match(analysis, /空亡、庚击刑/);
        A.match(analysis, /马星.*全反吟.*快慢并见.*不代表事情能办成/s);
        // 从对宫冲实的月份点回主盘，仍定位岗位原宫。
        await p.click("#timingResult .when-group:last-of-type [data-return]");
        A.equal(
          await p.evaluate(() => document.activeElement.dataset.palace),
          "8"
        );
        A.match(await text("#palaceInfo"), /艮八宫/);
        A.ok(
          await p.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth
          )
        );
        const lead = await text(".lead");
        A.match(lead, /星门全反吟.*白忙一场/s);
        A.ok(lead.includes("岗位由艮八宫转到" + moved + "宫"), lead);
        A.match(lead, /艮八宫空亡、庚击刑/);
      }
      A.deepEqual(errors, []);
      console.log("wholeRankTiming OK", width);
    }
  } finally {
    await b.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
