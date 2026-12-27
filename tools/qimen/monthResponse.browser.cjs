const A = require("node:assert/strict");
const { launch } = require("puppeteer");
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
      if (!/^(file|data):/.test(r.url())) errors.push("外联");
    });
    const set = (id, value) =>
      p.$eval(
        id,
        (e, v) => {
          e.value = v;
          e.dispatchEvent(new Event("input", { bubbles: true }));
        },
        value
      );
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 950 });
      await p.goto(pathToFileURL(process.argv[2]).href);
      await p.click("#lifeMode");
      await p.select("#gender", "male");
      for (const [birth, y, topic, no, expected, sites] of [
        [
          "1975-02-20",
          "2041",
          "work",
          12,
          /偏印.*明印受冲克.*东北.*门迫.*书面授权/s,
          ["8"],
        ],
        ["1975-02-19", "2041", "work", 12, /暂不合断.*不据此布置/s, []],
        [
          "1975-02-23",
          "2029",
          "cash",
          8,
          /正财.*戊击刑.*生门.*空亡/s,
          ["3", "7"],
        ],
        ["1977-02-23", "2040", "cash", 7, /西南.*东北.*出墓复核/s, ["2", "8"]],
      ]) {
        await set("#birthday", birth + "T12:00");
        await set("#since", y);
        const period = await p.$(".period");
        const button = await period.$(
          "[data-" + topic + '-month="' + no + '"] button'
        );
        A.ok(button, birth);
        await button.evaluate(el => (el.closest("details").open = true));
        await button.click();
        const part = await period.$('.monthly-part[aria-current="true"]');
        A.match(
          await part.$eval(".month-response", el => el.textContent),
          expected
        );
        A.deepEqual(
          await part.$$eval("[data-site]", els =>
            els.map(el => el.dataset.site)
          ),
          sites
        );
        A.equal(
          (await part.$$("details[open]")).length,
          Number(!!sites.length)
        );
        A.equal((await period.$$(".monthly-outlook [data-slot]")).length, 9);
        A.deepEqual(
          await period.$$eval(
            ".month-response,.month-response details,.monthly-outlook",
            els =>
              els
                .filter(e => e.scrollWidth > e.clientWidth + 1)
                .map(e => e.className)
          ),
          []
        );
        await (await period.$(".monthly-outlook select")).select("0");
        A.equal(await period.$(".monthly-part[aria-current]"), null);
        A.equal(await period.$(".month-response"), null);
      }
      await set("#birthday", "1975-02-09T23:26");
      A.equal(
        await p.$(
          ".month-response,[data-work-month] button,[data-cash-month] button"
        ),
        null
      );
      A.deepEqual(errors, []);
      console.log(
        width,
        "生时原盘、岗位分歧、收支分宫、交互换月与异柱隔离通过"
      );
    }
  } finally {
    await b.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
