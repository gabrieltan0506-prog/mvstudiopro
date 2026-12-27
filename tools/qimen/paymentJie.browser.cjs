const A = require("node:assert/strict");
const { launch } = require("puppeteer");
const { pathToFileURL } = require("node:url");

(async () => {
  const b = await launch({
    headless: "shell",
    args: ["--disable-background-networking"],
  });
  try {
    const p = await b.newPage(),
      errors = [];
    await p.setOfflineMode(true);
    p.on("pageerror", e => errors.push(e.message));
    const set = (selector, value, root = p) =>
      root.$eval(
        selector,
        (e, v) => {
          e.value = v;
          e.dispatchEvent(new Event("input", { bubbles: true }));
        },
        value
      );
    const receipt = "#paymentRecord [aria-live]";
    const text = (selector = receipt) => p.$eval(selector, e => e.textContent);
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 900 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.click("#yinpan");
      await p.click("#money");
      await set("#time", "2006-07-07T13:51:23");
      for (const mode of ["business", "investment"]) {
        await p.select("#moneyMode", mode);
        await p.click("#paymentRecord summary");
        A.equal(await text(), "");
        const fields = await p.$$("#paymentRecord .when-pick");
        const actual = fields.at(-1);
        const enter = (type, v) => set("input[type=" + type + "]", v, actual);
        const marker =
          /小暑 13:51:23\.048 前 · 月支 甲午.*小暑 13:51:23\.048 起 · 月支 乙未/s;
        await enter("date", "2006-07-07");
        A.match(await text(), marker);
        await enter("time", "13:51");
        A.match(await text(), marker);
        A.match(
          await text(receipt + " section b"),
          /2006-07-07 13:51 · 与问时同分钟/
        );
        A.equal((await p.$$(receipt + " figure")).length, 1);
        await enter("time", "13:52");
        A.doesNotMatch(await text(), /小暑|甲午/);
        await enter("date", "2024-02-04");
        await enter("time", "16:27");
        A.match(
          await text(),
          /立春 16:27:04\.535 前 · 年支 癸卯.*立春 16:27:04\.535 起 · 年支 甲辰.*04\.535 起 · 月支 丙寅/s
        );
        A.ok(await p.$eval(receipt, e => e.scrollWidth <= e.clientWidth + 1));
      }
      await p.select("#moneyMode", "loan");
      A.equal(await text(), "");
      console.log(
        width,
        "经营、投资交节时刻分列，保留日期或分钟精度，借入不沿用"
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
