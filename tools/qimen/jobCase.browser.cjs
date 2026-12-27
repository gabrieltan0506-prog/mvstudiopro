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
    const caseBox = "#timingResult .job-variant";
    const absent = async () => A.equal(await p.$(caseBox), null);
    const text = selector => p.$eval(selector, e => e.textContent);
    const time = "2007-01-08T11:52";
    const set = value =>
      p.$eval(
        "#time",
        (e, v) => {
          e.value = v;
          e.dispatchEvent(new Event("input", { bubbles: true }));
        },
        value
      );
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 910 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.click("#yinpan");
      await p.click("#job");
      await set(time);
      const board = await text(".grid");
      A.match(await text(caseBox + " summary"), /离职、求职与原定期限/);
      await p.click(caseBox + " summary");
      A.match(
        await text(caseBox),
        /往后看.*2007 年未、申月.*3月6日之前.*惊蛰.*07:17:59.506.*未记实际录用结果.*保留异文/
      );
      const notes = await p.$$eval(".when-analysis p", els =>
        els.map(e => e.textContent)
      );
      const geography = notes.filter(s => s.startsWith("求职地利 ·"));
      A.equal(geography.length, 1);
      A.match(geography[0], /坤二宫对应西南.*己击刑、甲入墓.*未见四害的方位/);
      A.doesNotMatch(geography[0], /壬击刑|壬入墓|未记实际录用|录用年份/);
      A.doesNotMatch(
        notes.filter(s => s !== geography[0]).join(""),
        /入墓|未记实际录用|录用年份/
      );
      A.equal(await p.$(".rank-variant"), null);
      A.equal(await text(".grid"), board);
      A.ok(
        await p.$eval(
          caseBox,
          n => n.offsetHeight && n.scrollWidth <= n.clientWidth + 1
        )
      );
      await p.emulateMediaType("print");
      A.equal(await p.$eval(caseBox, n => n.offsetHeight), 0);
      await p.emulateMediaType("screen");
      await p.select("#timingDirection", "past");
      A.match(await text(caseBox), /往前查 2006 年未、申月/);
      A.doesNotMatch(await text(caseBox), /往后看/);
      await p.click("[name=presence][value=away]+span");
      await absent();
      A.match(await text("#timingResult"), /震三宫.*遥测/s);
      await p.click("[name=presence][value=here]+span");
      await p.select("#relation", "solo");
      await absent();
      A.match(await text("#timingResult"), /坤二宫.*自占/s);
      await p.select("#relation", "ordinary");
      await set(time + ":01");
      await absent();
      await set(time);
      A.ok(await p.$(caseBox));
      await p.click("#chaibu");
      await absent();
      await p.click("#zhirun");
      await absent();
      await p.click("#yinpan");
      await p.click("#rank");
      await set("2007-04-15T15:41");
      await absent();
      A.match(await text(".rank-variant summary"), /原书异文.*乾宫己加戊/);
      A.equal(await text("#error"), "");
      console.log(
        width,
        "离职回查、求职期限、遥测、自占、换秒、三法和升迁异文隔离通过"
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
