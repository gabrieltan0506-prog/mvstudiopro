const { launch } = require("puppeteer"),
  A = require("node:assert/strict");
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
        errors.push(r.url());
    });
    await p.setOfflineMode(true);
    const set = (s, v) =>
      p.$eval(
        s,
        (e, v) => {
          e.value = v;
          e.dispatchEvent(new Event("input", { bubbles: true }));
        },
        v
      );
    const text = s => p.$eval(s, e => e.textContent),
      value = s => p.$eval(s, e => e.value);
    const year = "#openingYear",
      warning = "#openingYearWarning",
      aux = "#auxVal",
      result = "#openingResult";
    const check = async (given, chosen, field) => {
      A.equal(await value(aux), given);
      A.equal(await value(year), chosen);
      const note = await text(warning);
      A.equal(await p.$eval(warning, e => e.hidden), !field);
      if (field) {
        A.ok(note.includes("出生" + field + "不一致"));
        A.ok((await text("#auxResult")).includes(note));
      } else {
        A.equal(note, "");
        A.doesNotMatch(await text("#auxResult"), /本人开业/);
      }
    };
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 940 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.click("#yinpan");
      await p.click("#money");
      await p.select("#moneyMode", "business");
      await set("#time", "2025-02-03T04:08");
      await p.click("#openingCase > summary");
      await p.click("#auxBox > summary");
      await p.select(year, "庚午");
      await set("#openingTime", "2025-02-04T00:08");
      const original = await text(result);
      A.match(original, /出生年庚午，庚落离九宫/);
      A.match(original, /拟时.子 对 年命庚午[^对]*子与午相冲/);
      await set(aux, "己巳");
      await check("己巳", "庚午", "年干");
      A.match(await text("#auxResult"), /己巳.*落艮八宫/);
      A.deepEqual(
        await p.$$eval("#openingCase,#openingYearWarning,#auxResult", nodes =>
          nodes
            .filter(n => !n.clientWidth || n.scrollWidth > n.clientWidth + 1)
            .map(n => n.id)
        ),
        []
      );
      for (const [given, field] of [
        ["庚"],
        ["己", "年干"],
        ["庚巳"],
        ["庚戌", "年支"],
      ]) {
        await set(aux, given);
        await check(given, "庚午", field);
        if (given === "庚巳") A.match(await text("#auxResult"), /正确干支/);
        A.equal(await text(result), original);
      }
      await p.select(year, "庚戌");
      await check("庚戌", "庚戌");
      A.match(await text(result), /拟时.子 对 年命庚戌/);
      A.doesNotMatch(await text(result), /子与午相冲/);
      await p.select(year, "甲寅");
      await check("庚戌", "甲寅", "年干");
      await p.select(year, "");
      await check("庚戌", "");
      A.equal(await text(result), "");
      await p.select(year, "甲寅");
      await set(aux, "");
      await check("", "甲寅");
      await set(aux, "庚戌");
      await p.select("#kind", "number");
      await set(aux, "3");
      await check("3", "甲寅");
      await p.select("#kind", "year");
      await set(aux, "庚戌");
      await check("庚戌", "甲寅", "年干");
      const old = await p.$(year);
      await p.select("#target", "son");
      await p.select("#anchor", "female");
      await p.select("#targetHere", "away");
      A.equal(await value(aux), "");
      await set(aux, "己巳");
      A.equal(await p.$("#openingCase"), null);
      A.match(await text("#auxWho"), /儿子/);
      A.match(await text("#auxResult"), /己巳/);
      A.doesNotMatch(await text("#auxResult"), /本人开业/);
      await p.select("#target", "self");
      await p.select("#relation", "solo");
      await check("", "");
      await set(aux, "戊午");
      await p.select(year, "甲寅");
      await check("戊午", "甲寅", "年干");
      await old.evaluate(n =>
        n.dispatchEvent(new Event("input", { bubbles: true }))
      );
      await check("戊午", "甲寅", "年干");
      await p.select("#moneyMode", "loan");
      A.equal(await p.$(warning), null);
      A.doesNotMatch(await text("#auxResult"), /本人开业/);
      await p.select("#relation", "ordinary");
      await p.select("#moneyMode", "business");
      await p.click("input[name=presence][value=away]");
      A.equal(await p.$("#openingCase"), null);
      A.deepEqual(errors, []);
      console.log(
        width,
        "本人年干、年支冲突与拟时分列，双向清空、代问、自占、借款及遥测通过"
      );
    }
  } finally {
    await b.close();
  }
})();
