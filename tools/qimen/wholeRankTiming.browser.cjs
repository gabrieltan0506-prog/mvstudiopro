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
      await set("time", "2007-04-01T11:57");
      for (const home of ["", "wife", "husband", ""]) {
        await p.select("#householder", home);
        await p.select("#timingUnit", "year");
        A.equal(
          (await text("#timingResult .when-analysis")).includes("太阴被冲"),
          !home
        );
        A.match(
          await text("#timingResult [data-hour-clash]"),
          /原问午时，子冲午/
        );
        A.deepEqual(
          await p.$$eval("#timingResult [data-return]", bs =>
            bs.map(b => b.dataset.return)
          ),
          ["9", "9", "9", "9"]
        );
      }
      await set("time", "2007-04-15T15:41");
      const example = ".rank-opportunity";
      const candidates = () =>
        p.$$eval("#timingResult [data-return]", bs =>
          bs.map(b => [b.dataset.return, b.textContent])
        );
      const original = await candidates();
      A.equal(original.length, 4);
      await p.click(example + " summary");
      A.match(
        await text(example),
        /乾六.*艮八.*地盘戊.*坎一.*2008.*月干甲.*改制.*未见.*任命/s
      );
      for (const n of ["6", "8", "1"]) {
        await p.click(example + ' [data-review-palace="' + n + '"]');
        A.equal(
          await p.evaluate(() => document.activeElement.dataset.palace),
          n
        );
        A.deepEqual(await candidates(), original);
      }
      A.equal(
        await p.evaluate(
          () => document.documentElement.scrollWidth > innerWidth
        ),
        false
      );
      const old = await p.$(example + " button");
      await p.select("#timingUnit", "year");
      A.equal(await old.evaluate(n => n.isConnected), false);
      A.ok(await p.$(example));
      A.deepEqual(
        await p.$$eval("#timingResult [data-return]", bs =>
          bs.map(b => b.dataset.return)
        ),
        ["6", "6", "6", "6"]
      );
      A.doesNotMatch(JSON.stringify(await candidates()), /戊子/);
      await p.select("#timingRole", "1");
      A.equal(await p.$(example), null);
      await p.select("#timingRole", "0");
      await p.select("#timingDirection", "past");
      A.equal(await p.$(example), null);
      await p.select("#timingDirection", "future");
      A.ok(await p.$(example));
      await p.select("#householder", "wife");
      A.equal(await p.$(example), null);
      await p.select("#householder", "");
      await p.click('[name="presence"][value="away"] + span');
      A.equal(await p.$(example), null);
      await p.click('[name="presence"][value="here"] + span');
      A.ok(await p.$(example));
      await set("time", "2007-04-15T15:42");
      A.equal(await p.$(example), null);
      await set("time", "2007-04-15T15:41");
      A.deepEqual(await candidates(), original);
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
      const slot = ".rank-schedule section .rank-slot";
      const term = ".rank-schedule .rank-term";
      const mainBefore = await text(".grid");
      await p.click(slot + " summary");
      await p.waitForSelector(slot + " figure");
      A.equal((await p.$$(slot + " [data-slot]")).length, 9);
      A.match(
        await text(slot + ' [data-slot="4"] .qf-note'),
        /辰临.*上级.*填实/
      );
      A.match(await text(slot + ' [data-slot="6"] .qf-note'), /求测人.*冲实/);
      const link = slot + ' [data-review-palace="4"]';
      await p.focus(link);
      await p.keyboard.press("Enter");
      A.equal(
        await p.evaluate(() => document.activeElement.dataset.palace),
        "4"
      );
      A.equal(await p.$eval("#timingRole", n => n.value), "0");
      await p.click(term + " summary");
      await p.waitForSelector(term + " figure");
      A.equal(await p.$(term + " [data-review-palace]"), null);
      A.match(await text(term), /甲午.*13:51:23.*乙未.*主管.*庚辰.*辛巳/s);
      A.match(
        await text(term + ' [data-slot="4"] .qf-note'),
        /原书月干甲随值符/
      );
      A.match(await text(term + ' [data-slot="8"] .qf-note'), /复排月干乙/);
      A.equal(await text(".grid"), mainBefore);
      A.equal(await p.$eval("#time", n => n.value), "2007-04-15T15:41");
      for (const sel of [slot, term]) {
        A.ok(await p.$eval(sel, n => n.scrollWidth <= n.clientWidth + 1));
        if (process.argv[3])
          await (
            await p.$(sel)
          ).screenshot({
            path:
              process.argv[3] +
              "/" +
              (sel === slot ? "slot" : "term") +
              width +
              ".png",
          });
      }
      await p.emulateMediaType("print");
      for (const sel of [slot, term])
        A.equal(await p.$eval(sel, n => n.offsetWidth), 0);
      await p.emulateMediaType("screen");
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
        A.equal(await p.$(term), null);
        // 初次选择本人。只改父亲在场状态时仍查已选岗位，转宫按新状态参看。
        const caption = "#timingResult figcaption";
        if (presence === "away") {
          A.match(await text(caption), /父亲/);
          A.match(await text("#timingRole option:checked"), /父亲.*离九宫/);
        } else {
          A.match(await text(caption), /岗位与平台/);
          A.match(
            await text("#timingRole option:checked"),
            /岗位与平台.*艮八宫/
          );
          A.match(await text("#palaceInfo h3"), /艮八/);
        }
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
        const near = presence === "here";
        const guide = "#timingResult > figure [data-review-palace";
        const at = n => guide + '="' + n + '"]';
        A.match(
          await text(at(near ? 3 : 6)),
          near ? /岗位与平台近空参看/ : /岗位与平台远空参看/
        );
        A.equal(await p.$(at(near ? 6 : 3)), null);
        await p.click(at(near ? 3 : 6));
        A.ok((await text("#palaceInfo h3")).includes(moved));
        A.equal(await p.$eval("#timingRole", el => el.value), role);
        await p.click(at(8));
        A.match(await text("#palaceInfo h3"), /艮八/);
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
