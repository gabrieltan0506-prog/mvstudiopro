const { launch } = require("puppeteer");
const { pathToFileURL } = require("node:url");
const A = require("node:assert/strict");

// 合成盘，生时与问事输入相同。初选日干宫、切换宫位和重排都需按当前盘的用途说明。
(async () => {
  const browser = await launch({
    headless: "shell",
    args: ["--disable-background-networking", "--disable-sync"],
  });
  try {
    const p = await browser.newPage(),
      errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.setOfflineMode(true);
    const set = (id, value) =>
      p.$eval(
        id,
        (el, value) => {
          el.value = value;
          el.dispatchEvent(new Event("input", { bubbles: true }));
        },
        value
      );
    const info = () => p.$eval("#palaceInfo", el => el.textContent);
    const fixed = async re => {
      const text = await info();
      A.doesNotMatch(text, /参看转宫|择吉与试转|近空|远空/);
      A.match(text, re);
      A.equal(await p.$(".grid .arrival"), null);
      A.ok(
        await p.$eval("#palaceInfo", el => el.scrollWidth <= el.clientWidth + 1)
      );
    };
    const full = "2034-09-03T08:17";
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 920 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.click("#yinpan");
      await p.click("#lifeMode");
      await p.select("#zone", "fixed");
      await p.select("#gender", "male");
      await set("#birthday", "2004-11-12T10:11");
      await set("#since", "2023");
      for (const method of ["chaibu", "zhirun", "yinpan"]) {
        await p.click("#" + method);
        const labels = await p.$$eval(".period", years =>
          years.map(y =>
            Array.from(y.querySelectorAll(":scope > .segment > b"), title => [
              title.textContent,
              title.nextElementSibling.textContent,
            ])
          )
        );
        A.deepEqual(
          labels[0].map(h => h[0]),
          ["丙子大运", "丁丑大运 · 正式交运"]
        );
        A.match(labels[0][1][1], /^2023-02-04 12:11:00 至/);
        A.deepEqual(
          labels[4].map(h => h[0]),
          ["丁丑大运", "丁丑大运 · 换令（运干丁转运支丑）"]
        );
        A.equal(
          labels.flat().filter(h => /正式交运|换令/.test(h[0])).length,
          2
        );
      }
      await set("#birthday", "2004-11-12T10:12");
      await set("#since", "2022");
      A.deepEqual(
        await p.$eval(".period", y =>
          Array.from(
            y.querySelectorAll(":scope > .segment > b"),
            b => b.textContent
          )
        ),
        ["丁丑大运 · 提前进气", "丁丑大运 · 正式交运"]
      );
      await set("#birthday", "1987-08-09T22:43");
      await set("#since", "1993");
      await p.select("#zone", "china");
      for (const method of ["chaibu", "zhirun", "yinpan"]) {
        await p.click("#" + method);
        const note = await p.$eval(
          ".period",
          y => y.querySelector(":scope > .segment:last-of-type").textContent
        );
        A.match(
          note,
          /换令（运干丁转运支未）.*1993-02-10 23:43:00 至 .*北京时间.*1993-02-11 00:43 换令/s
        );
      }
      await p.select("#zone", "fixed");
      await set("#offset", "480");
      A.doesNotMatch(
        await p.$eval(".period", y => y.textContent),
        /按出生时差/
      );
      await p.select("#gender", "female");
      await set("#since", "2034");
      await set("#birthday", "1991-08-19T10:00");
      await fixed(/^离九宫.*午在离九宫.*生时原盘固定/s);
      await set("#birthday", full);
      await fixed(/^坤二宫.*星伏吟.*门伏吟.*生时原盘固定.*悖格/s);
      await p.click('.grid [data-palace="3"]');
      await fixed(/^震三宫.*卯在震三宫.*星伏吟.*门伏吟/s);
      await p.click("#askMode");
      await set("#time", full);
      await p.click('.grid [data-palace="3"]');
      A.match(await info(), /在场参看转宫.*也可参看转宫/s);
      await p.click("#lifeMode");
      await fixed(/^坤二宫.*生时原盘固定/s);
      for (const method of ["zhirun", "chaibu"]) {
        await p.click("#" + method);
        A.match(await info(), /本盘按时家方法起局/);
      }
      await p.click("#yinpan");
      await fixed(/^坤二宫.*生时原盘固定/s);
      await p.click("#clear");
      A.equal(await p.$("#palaceInfo"), null);
      A.deepEqual(errors, []);
      console.log(width, "生时原宫空亡与全伏、同刻问事、三法切换和清空均通过");
    }
  } finally {
    await browser.close();
  }
})();
