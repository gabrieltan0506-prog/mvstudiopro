const { launch } = require("puppeteer");
const { pathToFileURL } = require("node:url");
const A = require("node:assert/strict");

// 原生日期和时间框有三种状态。填写一部分时，value 与完全留空相同。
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
    const panel = "#paymentRecord";
    const result = () => p.$eval(panel + " [aria-live]", e => e.textContent);
    const set = (el, v) =>
      el.evaluate((e, v) => {
        e.value = v;
        e.dispatchEvent(new Event("input", { bubbles: true }));
      }, v);
    const partial = async (el, label) => {
      A.deepEqual(await el.evaluate(e => [e.value, e.validity.badInput]), [
        "",
        true,
      ]);
      A.match(await result(), new RegExp("请补全" + label));
      A.doesNotMatch(await result(), /已登记|22:55|日支/);
      A.equal(await p.$(panel + " figure"), null);
    };
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 920 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.click("#yinpan");
      await p.click("#money");
      await set(await p.$("#time"), "2023-04-17T22:55");
      for (const [mode, label] of [
        ["loan", "实际到账"],
        ["repayment", "实际收回"],
        ["business", "实际收款"],
        ["investment", "实际收回"],
      ]) {
        await p.select("#moneyMode", mode);
        await p.click(panel + " summary");
        const [date, time] = (await p.$$(panel + " input")).slice(-2);
        if (mode === "repayment") {
          const blocked = () => p.$eval(panel + " select", e => e.disabled);
          await date.focus();
          await p.keyboard.press("1");
          await partial(date, label + "日期");
          A.equal(await blocked(), true);
          await p.keyboard.press("Backspace");
          A.equal(await blocked(), false);
          await p.select(panel + " select", "unknown");
          A.match(await result(), /实际收回 · 日期不详/);
          await p.click(panel + " button");
        }
        await set(date, "2023-04-17");
        await time.focus();
        await p.keyboard.press("1");
        await partial(time, label + "时间");
        await p.keyboard.press("Backspace");
        A.match(await result(), /22:55 前.*乙巳.*22:55 起.*丙午/s);
        await set(time, "22:54");
        A.match(await result(), /问前.*乙巳/s);
        await time.focus();
        await p.keyboard.press("ArrowLeft");
        await p.keyboard.press("Backspace");
        await partial(time, label + "时间");
        await set(time, "22:55");
        A.match(await result(), /与问时同分钟.*丙午/s);
        await p.click(panel + " button");
        A.equal(await result(), "");
      }
      A.deepEqual(errors, []);
      console.log(
        width,
        "借入、借出、经营、投资的半填拦截、日期不详、真留空与子初恢复通过"
      );
    }
  } finally {
    await b.close();
  }
})();
