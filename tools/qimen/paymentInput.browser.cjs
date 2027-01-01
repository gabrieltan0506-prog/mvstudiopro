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
        const [date, time, second] = (await p.$$(panel + " input")).slice(-3);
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
        await set(second, "00");
        A.match(await result(), /与问时同秒.*丙午/s);
        await set(second, "01");
        A.match(await result(), /问后.*丙午/s);
        await set(second, "6");
        A.match(await result(), /两位秒数/);
        A.equal(await p.$(panel + " figure"), null);
        await set(time, "22:54");
        A.equal(await second.evaluate(el => el.value), "");
        await set(second, "59");
        A.match(await result(), /问前.*乙巳/s);
        await set(date, "2023-04-18");
        A.equal(await time.evaluate(el => el.value), "");
        A.ok(await second.evaluate(el => el.disabled && !el.value));
        A.match(await result(), /22:55 前.*丙午.*22:55 起.*丁未/s);
        // 清空末栏不能留下孤立时分，遮掉仍有效的首栏或阻止改记日期不详。
        const [firstDate, firstTime, firstSecond] = await p.$$(
          panel + " input"
        );
        await set(firstDate, "2023-04-17");
        await set(firstTime, "22:55");
        await set(firstSecond, "01");
        await set(time, "16:27");
        await set(second, "06");
        await set(date, "");
        A.equal(await time.evaluate(el => el.value), "");
        A.match(await result(), /2023-04-17 22:55:01 · 问后/);
        A.equal((await p.$$(panel + " section")).length, 1);
        if (mode === "repayment") {
          await p.select(panel + " select", "unknown");
          A.match(await result(), /实际收回 · 日期不详/);
          await p.select(panel + " select", "");
        }
        await set(date, "2024-02-04");
        const actual = await p.$eval(
          panel + " section:last-child",
          el => el.textContent
        );
        A.match(actual, /22:55 前.*22:55 起/s);
        A.doesNotMatch(actual, /时支|2024-02-04 16:27/);
        if (["business", "investment"].includes(mode))
          A.match(actual, /立春.*年支 癸卯.*立春.*年支 甲辰/s);
        await p.click(panel + " button");
        // 首次录入仍允许先填时分。整表清空后不能继承前次的日期状态。
        await set(time, "22:55");
        await set(date, "2023-04-17");
        A.match(await result(), /与问时同分钟.*丙午/s);
        await p.click(panel + " button");
        A.ok(await second.evaluate(el => el.disabled && !el.value));
        A.equal(await result(), "");
        // 以北京时间模拟当日回填。不能把尚未到来的子初显示成已核范围。
        const at = t =>
          date.evaluate((el, t) => {
            const now = Date.now;
            try {
              Date.now = () => Date.parse("2024-02-04T" + t + "+08:00");
              el.value = "2024-02-04";
              el.dispatchEvent(new Event("input", { bubbles: true }));
            } finally {
              Date.now = now;
            }
          }, t);
        await at("16:26:59.999");
        A.match(await result(), /时刻不详，核至录入时 16:26:59.*戊戌/s);
        A.doesNotMatch(await result(), /22:55|己亥|甲辰年|丙寅月/);
        await at("22:55:00");
        A.match(
          await result(),
          /核至录入时 22:55:00.*22:55 前.*戊戌.*22:55 起.*己亥/s
        );
        await set(time, "22:55");
        A.doesNotMatch(await result(), /核至录入时/);
        await p.click(panel + " button");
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
