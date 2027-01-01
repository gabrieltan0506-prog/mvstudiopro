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
    const text = (selector = "#pastResult") =>
      p.$eval(selector, e => e.textContent);
    const set = (selector, value) =>
      p.$eval(
        selector,
        (e, v) => {
          e.value = v;
          e.dispatchEvent(new Event("input", { bubbles: true }));
        },
        value
      );
    async function record(year) {
      A.equal(await text("#error"), "");
      A.equal(await text(), "");
      A.equal(await p.$eval("#pastYear", e => e.value), "");
      await p.click("#pastCalendar > summary");
      await set("#pastYear", year);
      const result = await text();
      A.match(result, /原宫在/);
      A.doesNotMatch(result, /病情|病期|诊断|应期|用药/);
      return result;
    }
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 960 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.click("#yinpan");
      await p.click("#health");
      await set("#time", "2007-07-07T16:14");
      const before = await text(".grid");
      A.match(
        await record("2002"),
        /时干戊在震三宫.*近空参看离九宫.*年支午落正南，在别宫/s
      );
      A.equal(await text(".grid"), before);
      A.match(await text('#pastResult [data-slot="3"] .qf-note'), /时干戊/);
      A.doesNotMatch(
        await text('#pastResult [data-slot="9"] .qf-note'),
        /时干/
      );
      await set("#pastYear", "2007");
      A.match(await text(), /只核对/);
      A.doesNotMatch(await text(), /转|参看/);
      await p.click("[name=presence][value=away]+span");
      A.match(
        await record("1997"),
        /不在场.*震三宫按远空参看艮八宫.*到此为止.*年支丑落东北，在别宫/s
      );
      await p.select("#pastUnit", "month");
      await set("#pastMonth", "2004-02");
      A.equal(((await text()).match(/远空参看/g) || []).length, 1);
      A.equal((await p.$$("#pastResult figure")).length, 2);
      A.ok(
        await p.$eval("#pastResult", e => e.scrollWidth <= e.clientWidth + 1)
      );
      await p.emulateMediaType("print");
      A.equal(await p.$eval("#pastResult", e => e.offsetHeight), 0);
      await p.emulateMediaType("screen");
      // 遥测当事人在场，面测当事人不在场。按当事人，不按来问者。
      await p.select("#anchor", "female");
      await p.select("#target", "mother");
      await p.select("#targetHere", "here");
      A.match(await record("1997"), /母亲.*在场.*近空参看离九宫/);
      await p.click("[name=presence][value=here]+span");
      await p.select("#anchor", "female");
      await p.select("#targetHere", "away");
      A.match(await record("1997"), /母亲.*不在场.*远空参看艮八宫/);
      await set("#time", "2006-01-09T15:10");
      await p.select("#target", "father");
      for (const [value, move] of [
        ["here", "近空参看震三宫"],
        ["away", "远空参看乾六宫"],
      ]) {
        await p.select("#targetHere", value);
        const result = await record("2004");
        A.ok(result.includes("艮八宫按" + move));
        A.doesNotMatch(result, /时干从/);
        A.match(result, /父亲.*仍按所问人原宫艮八宫.*年支申落西南，对宫相冲/s);
      }
      await p.select("#target", "self");
      await set("#time", "2026-02-07T08:26");
      A.match(
        await record("2004"),
        /与时干甲异干同宫.*坤二宫按伏吟近转参看巽四宫/s
      );
      A.equal(((await text()).match(/参看/g) ?? []).length, 1);
      A.doesNotMatch(await text(), /时干从/);
      for (const h of ["02", "06"]) {
        await set("#time", "2026-02-07T" + h + ":26");
        A.doesNotMatch(await record("2004"), /时干从/);
      }
      await p.click("[name=presence][value=away]+span");
      await set("#time", "2026-02-08T04:26");
      A.match(
        await record("2004"),
        /时干甲随值符.*伏吟远转参看坎一宫.*原宫不空.*只转一次/s
      );
      A.match(
        await text(),
        /求测人不在场，艮八宫按远空参看乾六宫.*时干从坤二宫按伏吟远转参看坎一宫/s
      );
      await set("#time", "2026-02-08T00:26");
      A.match(await record("2004"), /远空参看乾六宫.*与所问人原宫相同/);
      await set("#time", "2026-02-10T06:26");
      A.doesNotMatch(await record("2004"), /时干从/);
      console.log(
        width,
        "原时干近远、再空止、单星门与全伏、同宫、换人回填、打印通过"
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
