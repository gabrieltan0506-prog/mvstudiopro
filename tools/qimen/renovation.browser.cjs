const { launch } = require("puppeteer");
const { pathToFileURL } = require("node:url");
const A = require("node:assert/strict");
(async () => {
  const b = await launch({
    headless: "shell",
    args: ["--disable-background-networking", "--disable-sync"],
  });
  try {
    const p = await b.newPage(),
      errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.setOfflineMode(true);
    const set = (id, v) =>
      p.$eval(
        id,
        (el, v) => {
          el.value = v;
          el.dispatchEvent(new Event("input", { bubbles: true }));
        },
        v
      );
    const t = id => p.$eval(id, x => x.textContent);
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 950 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.click("#yinpan");
      await p.click("#money");
      await p.select("#moneyMode", "business");
      await set("#time", "2025-06-29T09:00");
      await p.click("#election > summary");
      await p.select("#electRange", "month");
      // 自动带入的月份跟随问时。主动填写、删空或改到一半都不能被换题覆盖。
      const month = () => p.$eval("#electMonth", el => el.value);
      A.equal(await month(), "2025-06");
      await p.click("#electRun");
      const old = await p.$("#guidePrint");
      await set("#time", "2026-12-28T10:00");
      A.equal(await t("#electOutput"), "");
      A.equal(await old.evaluate(el => el.isConnected), false);
      A.equal(await month(), "2026-12");
      await p.click("#electRun");
      A.match(await t("#electOutput"), /2026 年 12 月 28 日/);
      A.doesNotMatch(await t("#electOutput"), /2025 年/);
      await set("#electMonth", "");
      await p.select("#electTopic", "work");
      await p.click("#electRun");
      A.equal(await month(), "");
      A.match(await t("#electError"), /有效月份/);
      A.equal(await t("#electOutput"), "");
      await set("#electMonth", "2026-12");
      await set("#time", "2025-06-29T09:00");
      A.equal(await month(), "2026-12");
      await set("#electMonth", "2027-01");
      await p.select("#electTopic", "renovation");
      A.ok(await p.$eval("#electRange", e => !e.offsetWidth));
      A.ok(await p.$eval("#electMonth", e => !e.offsetWidth));
      await p.click("#electRun");
      A.equal(await t("#electError"), "");
      A.ok(
        await p.$eval("#electLayout", el => el.hidden && !el.childElementCount)
      );
      A.match(
        await t("#electScope"),
        /2025-06-29 09:00.*2025-07-07.*正西（月干）.*重新起问/
      );
      A.match(
        await t("#electMatches"),
        /2025-07-03.*16:55–18:55.*正西.*玉堂.*第 5 天.*宜装修开工/s
      );
      for (const style of ["landscape", "red", "fan"]) {
        await p.select("#electStyle", style);
        const data = await p.evaluate(() => {
          const q = s => document.querySelector(s),
            pages = [];
          const titles = [];
          window.print = () => {
            titles.push(document.title);
            pages.push(
              [...document.querySelectorAll("#print-scroll > svg")].map(
                e => e.textContent
              )
            );
          };
          const svg = q("#electDetail .scroll-sheet svg");
          q("[data-print-scroll]").click();
          q("#electPrint").click();
          return [
            pages,
            svg.textContent,
            q("#electOutput").scrollWidth <= q("#electOutput").clientWidth + 1,
            titles[0],
          ];
        });
        A.match(
          data[1],
          /北京时间.*宜装修开工（仅限本处，超期重问）.*问局第 5 天 · 七天内优先/s
        );
        A.doesNotMatch(data[1], /投资项目|开店营业/);
        A.deepEqual(data[0], [[data[1]], [data[1]]]);
        A.ok(data[2]);
        // 此例为开门临休诈，文件名取实际门，不能按格名猜门。
        A.match(
          data[3],
          /装修开工-2025-07-03-辛酉时-1655-1855-正西开门-问局第 5 天/
        );
        A.doesNotMatch(data[3], /2025-06-29|仅限本处|超期重问|宜装修开工/);
      }
      for (const [time, day] of [
        ["2027-01-26T22:55", 9],
        ["2027-01-26T11:03", 0],
        ["2007-12-04T13:00", 0],
        ["2025-11-15T22:55", 0],
      ]) {
        await set("#time", time);
        A.equal(await t("#electOutput"), "");
        if (!(await p.$eval("#election", e => e.open)))
          await p.click("#election > summary");
        await p.click("#electRun");
        A.equal(await t("#electError"), "");
        A.ok(
          await p.$eval(
            "#electLayout",
            el => el.hidden && !el.childElementCount
          )
        );
        if (day) {
          const note =
            "问局第 " +
            day +
            " 天 · " +
            (day <= 7 ? "七天内优先，限九天" : "九天内");
          for (const selector of [
            "#electMatches",
            "#electDetail .elec-heading",
            "#electDetail [data-purpose]",
          ])
            A.ok((await t(selector)).includes(note), selector);
        } else {
          A.ok(await p.$eval("#electPrint", e => e.hidden));
          A.equal(await p.$("#electDetail svg"), null);
          A.match(await t("#electCount"), /暂无/);
        }
      }
      await p.select("#electTopic", "guide");
      A.equal(await p.$eval("#electMonth", e => e.value), "2027-01");
      A.ok(await p.$eval("#electMonth", e => e.offsetWidth > 0));
      await p.click("#electRun");
      A.doesNotMatch(await t("#electOutput"), /装修|开工/);
      // 换用途时不能把半填的查询月换成问事月，装修则始终只按问时。
      await p.select("#electTopic", "business");
      await p.click("#electRun");
      const previous = await p.$$("[data-print-scroll], #electPrint");
      A.equal(previous.length, 2);
      await p.focus("#electMonth");
      await p.keyboard.press("Backspace");
      A.equal(await t("#electOutput"), "");
      const calls = await p.evaluate(
        (...buttons) => {
          let prints = 0;
          window.print = () => prints++;
          for (const button of buttons) button.click();
          return prints;
        },
        ...previous
      );
      A.equal(calls, 0);
      for (const topic of ["launch", "business", "renovation", "work"]) {
        await p.select("#electTopic", topic);
        A.ok(await p.$eval("#electMonth", e => e.validity.badInput));
        await p.click("#electRun");
        if (topic === "renovation") {
          A.match(await t("#electScope"), /2025-11-15 22:55/);
          A.equal(await t("#electError"), "");
        } else {
          A.match(await t("#electError"), /有效月份/);
          A.equal(await t("#electOutput"), "");
        }
      }
      await set("#electMonth", "2027-03");
      await p.click("#electRun");
      A.match(await t("#electMatches"), /2027-03/);
      A.equal(await t("#electError"), "");
      A.deepEqual(errors, []);
      console.log(width, "装修独立九日、问时换日、三版单批及切回整月通过");
    }
  } finally {
    await b.close();
  }
})();
