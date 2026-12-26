const { launch } = require("puppeteer");
const A = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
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
    const set = (s, v) =>
      p.$eval(
        s,
        (e, v) => {
          e.value = v;
          e.dispatchEvent(new Event("input", { bubbles: true }));
        },
        v
      );
    const text = s => p.$eval(s, n => n.textContent);
    const fit = async () =>
      A.deepEqual(
        await p.$$eval(
          "body,#patternBook,#patternItems,.pattern-item,.palace-names",
          ns =>
            ns
              .filter(n => n.clientWidth && n.scrollWidth > n.clientWidth + 1)
              .map(n => [n.className, n.scrollWidth, n.clientWidth])
        ),
        []
      );
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 920 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.click("#yinpan");
      await set("#time", "2026-01-01T00:00");
      await p.click('[data-palace="2"]');
      await p.click(".palace-names summary");
      A.deepEqual(
        await p.$$eval(".palace-names .pattern-item", ns =>
          ns.map(n => n.dataset.pair)
        ),
        ["丙丙", "丙己", "己丙", "己己"]
      );
      A.match(await text('[data-review="本宫"]'), /天寄己、地寄己.*悖格/s);
      A.match(await text('[data-review="全盘"]'), /星伏吟/);
      await p.click("#patternBook summary");
      await p.waitForSelector("#patternItems .pattern-item");
      A.equal((await p.$$("#patternItems .pattern-item")).length, 131);
      await fit();
      for (const [term, exp] of [
        ["辛＋戊", /困龙被伤/],
        ["庚加丁", /亭亭之格.*破格.*W36 ¶773/s],
        ["青龍回首", /戊加丙.*青龙返首/s],
      ]) {
        await set("#patternQuery", term);
        A.match(await text("#patternItems"), exp);
        A.equal((await p.$$("#patternItems .pattern-item")).length, 1);
        A.equal(await p.$eval(".palace-names", n => n.open), true);
      }
      await set("#patternQuery", "");
      await p.select("#patternBook select", "extra");
      A.equal((await p.$$("#patternItems .pattern-item")).length, 50);
      await set("#patternQuery", "五不遇時");
      A.match(await text("#patternItems"), /五不遇时/);
      await set("#patternQuery", "无此名称");
      A.equal(await text("#patternItems"), "");
      await p.click("#patternBook summary");
      await set("#time", "2026-01-02T22:00");
      await p.click('[data-palace="1"]');
      await p.click(".palace-names summary");
      A.match(await text(".palace-names"), /云遁.*青龙逃走/s);
      await fit();
      for (const [when, room, scope, expected] of [
        ["2026-01-01T04:00", 3, "本宫", /庚加丁，本宫为破格/],
        ["2026-01-01T10:00", 1, "全盘", /五不遇时.*辛克日干乙/s],
        ["2026-01-07T02:00", 8, "异文待核", /时干入墓.*盘面不加墓/s],
        ["2026-01-05T04:00", 3, "本宫", /三奇得使.*值使休门同宫/s],
      ]) {
        await set("#time", when);
        await p.click('[data-palace="' + room + '"]');
        await p.click(".palace-names summary");
        A.match(await text('[data-review="' + scope + '"]'), expected);
        await fit();
      }
      await p.click("#zhirun");
      A.equal(await p.$(".palace-names"), null);
      await p.click("#lifeMode");
      await p.click("#natalExample");
      await p.click('[data-palace="3"]');
      A.ok((await text(".palace-names")).includes("天盘"));
      A.ok((await p.$$(".palace-names [data-review]")).length);
      await p.click("#chaibu");
      A.equal(await p.$(".palace-names"), null);
      A.deepEqual(errors, []);
      console.log(
        width,
        "131 条查名，主寄四组、本宫全盘与异文、同宫两说、生时问事切换和三法隔离通过"
      );
    }
  } finally {
    await b.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
