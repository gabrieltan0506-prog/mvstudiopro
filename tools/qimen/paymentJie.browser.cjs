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
        await enter("text", "23");
        A.match(await text(), /13:51:23.*与问时同秒.*甲午/s);
        A.doesNotMatch(await text(), /乙未月|月支 乙未/);
        await enter("text", "24");
        A.match(await text(), /13:51:24.*问后.*月支 乙未/s);
        A.doesNotMatch(await text(), /月支 甲午/);
        await enter("text", "");
        A.match(await text(), marker);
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
      // 同一笔记录分开填入实收与资金应期，换秒只更新本栏，不从另一栏借值。
      await p.select("#moneyMode", "business");
      await set("#time", "1917-05-06T10:45");
      await p.click("#paymentRecord summary");
      await p.click("#projectTiming summary");
      const tab = "#projectTiming > .when-pick button:nth-child(3)";
      await p.waitForSelector(tab, { visible: true });
      await p.click(tab);
      const funds = "#projectTiming .project-observation";
      const paid = (await p.$$("#paymentRecord .when-pick")).at(-1);
      for (const [type, value] of [
        ["date", "1917-05-06"],
        ["time", "10:45"],
      ]) {
        await set("input[type=" + type + "]", value, paid);
        await set(funds + " input[type=" + type + "]", value);
      }
      const observed = () => text(funds + " [aria-live]");
      A.match(await text(), /月支 甲辰.*月支 乙巳/s);
      // 立夏交节前后一毫秒。停留在页面上仍须能看出两栏各自核到了何时。
      for (const tick of ["49.082", "49.083"]) {
        await p.evaluate(t => {
          const real = Date.now;
          try {
            Date.now = () => Date.parse("1917-05-06T10:45:" + t + "+08:00");
            for (const scope of ["#paymentRecord", "#projectTiming"]) {
              const node = [
                ...document.querySelectorAll(scope + " input[type=time]"),
              ].at(-1);
              node.dispatchEvent(new Event("input", { bubbles: true }));
            }
          } finally {
            Date.now = real;
          }
        }, tick);
        for (const s of [await text(), await observed()]) {
          A.ok(s.includes("核至录入时 10:45:" + tick));
          A.equal(s.includes("乙巳"), tick === "49.083");
        }
      }
      for (const [second, month, other] of [
        ["49", "甲辰", "乙巳"],
        ["50", "乙巳", "甲辰"],
      ]) {
        const previous = await observed();
        const field = await paid.$("input[type=text]");
        await field.click({ clickCount: 3 });
        await field.type(second);
        A.match(await text(), new RegExp("月支 " + month));
        A.doesNotMatch(await text(), new RegExp("月支 " + other));
        A.equal(await observed(), previous);
        const saved = await text();
        await set(funds + " input[type=text]", second);
        A.match(await observed(), new RegExp("落在" + month + "月冲动"));
        A.equal(await text(), saved);
        A.doesNotMatch(saved + (await observed()), /核至录入时/);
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
