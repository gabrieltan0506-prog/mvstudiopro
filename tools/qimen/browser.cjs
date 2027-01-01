const pw = require("puppeteer"),
  A = require("node:assert/strict"),
  { pathToFileURL } = require("url");
(async () => {
  const b = await pw.launch({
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
    const text = sel => p.$eval(sel, n => n.textContent);
    const mark = sel =>
      p.$eval(sel, n => n.closest("[data-palace]").dataset.palace);
    const select = (v, name = "presence") =>
      p.click("input[name=" + name + "][value=" + v + "]");
    const setDate = val =>
      p.$eval(
        "#time",
        (e, v) => {
          e.value = v;
          e.dispatchEvent(new Event("input"));
        },
        val
      );
    const fit = async () =>
      A.deepEqual(
        await p.evaluate(() =>
          [...document.querySelectorAll("body,.cell,#roles,.choice,.route")]
            .filter(el => el.offsetWidth && el.scrollWidth > el.clientWidth + 1)
            .map(el => el.className || el.id || el.tagName)
        ),
        []
      );
    p.on("pageerror", e => errors.push(e.message));
    p.on("request", r => {
      if (!["file:", "data:"].includes(new URL(r.url()).protocol))
        errors.push(r.url().slice(0, 60));
    });
    await p.goto(
      pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
    );
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 960 });
      await p.click("#example");
      for (const k of [
        "job",
        "rank",
        "love",
        "money",
        "goods",
        "study",
        "health",
      ]) {
        await p.click("#" + k);
        if (k === "study") await p.select("#sub", "物理");
        A.equal(await p.$eval("#partner", n => n.hidden), k !== "love");
        const t = await text("main");
        A(t.includes("阳遁7局") && t.includes("下一步"), k + t);
        if (k === "study") A(t.includes("物理取庚"));
        A.match(await text("#clientRole"), /求测人.*日干壬.*离九宫/);
        A.match(await text("#readerRole"), /预测师.*月干癸.*艮八宫/);
        A.equal(await mark(".reader"), "8");
        A.equal(await mark(".main em"), "9");
        A.equal(await p.$(".arrival"), null);
        if (k === "love") {
          A.match(t, /按远空转到艮八宫/);
          await select("here", "partner");
          A.match(await text("main"), /按近空转到离九宫/);
          await select("away", "partner");
        }
        await fit();
        await select("away");
        A.match(await text("#clientRole"), /求测人.*月干癸.*艮八宫/);
        A.match(await text("#readerRole"), /预测师.*日干壬.*离九宫/);
        A.match(await text(".route"), /远空.*艮八宫 → 乾六宫/);
        A.equal(await mark(".reader"), "9");
        A.equal(await mark(".main em"), "8");
        A.equal(await mark(".arrival"), "6");
        if (k === "rank")
          A.match(
            await text("main"),
            /月干已用于确定当事人.*不能套用.*竞争关系/
          );
        if (k === "love") A.match(await text("main"), /取戊，落坤二宫/);
        await fit();
        if (process.env.QIMEN_PREVIEW && k === "love" && width !== 320) {
          await p.evaluate(() => window.scrollTo(0, 0));
          await p.screenshot({
            path: process.env.QIMEN_PREVIEW + "/presence-" + width + ".png",
            fullPage: true,
          });
        }
        await select("here");
        A.equal(await text("main"), t);
      }
      await setDate("2026-01-04T02:24");
      A.match(await text("#roles"), /双方原宫相同/);
      A.equal(await mark(".reader"), "3");
      A.equal(await mark(".arrival"), "9");
      await select("away");
      A.equal(await mark(".arrival"), "8");
      await fit();
      await setDate("");
      A.equal(await text("#roles"), "");
      A.equal(await text("main"), "");
      A(await text("#error"));
      await p.click("#now");
      A(await p.$("aside"));
      A.match(await text(".route"), /遥测/);
      await select("here");
      console.log(
        width,
        "七类问事、角色与九宫双向切换、伴侣、同宫、清空恢复及宽度通过"
      );
    }
    A.deepEqual(errors, []);
    console.log("零外联、无页面异常");
  } finally {
    await b.close();
  }
})();
