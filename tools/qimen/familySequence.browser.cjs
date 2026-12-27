const { launch } = require("puppeteer");
const A = require("node:assert/strict");
const { pathToFileURL } = require("node:url");

(async () => {
  const browser = await launch({
    headless: "shell",
    args: [
      "--disable-background-networking",
      "--disable-sync",
      "--no-first-run",
    ],
  });
  try {
    const p = await browser.newPage();
    const errors = [];
    p.on("pageerror", e => errors.push(e.message));
    p.on("request", r => {
      if (!["file:", "data:"].includes(new URL(r.url()).protocol))
        errors.push(r.url().slice(0, 60));
    });
    const setTime = t =>
      p.$eval(
        "#time",
        (e, v) => {
          e.value = v;
          e.dispatchEvent(new Event("input", { bubbles: true }));
        },
        t
      );
    const father = "details[data-family=father]",
      siblings = "details[data-family=siblings]",
      partner = "details[data-family=partner]";
    const panels = () =>
      p.$$eval("details[data-family]", ns =>
        ns.map(n => n.dataset.family).sort()
      );
    const open = async s => {
      if (!(await p.$eval(s, e => e.open))) await p.click(s + ">summary");
    };
    const next = s => p.click(s + " button[data-family-next]");
    const undo = s => p.click(s + " button[data-family-undo]");
    const ids = s =>
      p.$$eval(s + " button[data-family-palace]", ns =>
        ns.map(n => +n.dataset.familyPalace)
      );
    const stopped = s =>
      p.$eval(s + " button[data-family-next]", b => b.disabled);
    const snapshot = () =>
      p.evaluate(() =>
        ["#roles", "#timingResult", "main .lead"].map(
          s => document.querySelector(s).textContent
        )
      );
    async function jump(s, n, key) {
      const time = await p.$eval("#time", e => e.value);
      await p.click('.grid [data-palace="' + (10 - n) + '"]');
      await p.focus(s + ' button[data-family-palace="' + n + '"]');
      await p.keyboard.press(key);
      A.equal(
        await p.$eval(
          ".grid .current",
          e => document.activeElement === e && +e.dataset.palace
        ),
        n
      );
      A.equal(await p.$eval("#time", e => e.value), time);
    }
    async function printable(s) {
      A.ok(
        await p.$eval(
          s,
          e => e.offsetWidth && e.scrollWidth <= e.clientWidth + 1
        )
      );
      await p.emulateMediaType("print");
      A.equal(await p.$eval(s, e => e.offsetWidth), 0);
      A.ok(await p.$eval(".grid", e => e.offsetWidth));
      await p.emulateMediaType("screen");
    }
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 930 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.click("#yinpan");
      await p.click("#rank");
      await setTime("2029-01-07T04:28");
      A.deepEqual(await panels(), ["father", "siblings"]);
      const before = await snapshot();
      await open(siblings);
      for (const list of [[7], [7, 1], [7, 1, 3], [7, 1, 3, 9]]) {
        if (list.length > 1) await next(siblings);
        A.deepEqual(await ids(siblings), list);
      }
      await printable(siblings);
      await jump(siblings, 9, "Enter");
      await undo(siblings);
      A.deepEqual(await ids(siblings), [7, 1, 3]);
      A.deepEqual(await snapshot(), before);
      for (const who of ["brother", "sister"]) {
        await p.select("#target", who);
        await p.select("#anchor", "male");
        await p.select("#targetHere", "here");
        A.deepEqual(await panels(), ["siblings"]);
        await open(siblings);
        A.deepEqual(await ids(siblings), [7]);
        await next(siblings);
        A.deepEqual(await ids(siblings), [7, 1]);
      }
      await p.select("#target", "self");
      await setTime("2029-01-01T00:28");
      await open(siblings);
      await next(siblings);
      A.deepEqual(await ids(siblings), [2, 6]);
      const text = s => p.$eval(s, e => e.textContent);
      A.match(await text(siblings), /甲.*空/s);
      A.match(await text(siblings), /戊.*辛/s);
      await jump(siblings, 2, "Space");
      await setTime("2029-01-02T10:28");
      await open(siblings);
      await next(siblings);
      if (!(await stopped(siblings))) await next(siblings);
      A.deepEqual(await ids(siblings), [7, 3]);
      A.ok(await stopped(siblings));
      await undo(siblings);
      await p.click("#love");
      for (const [time, expected] of [
        ["2005-12-05T10:54", [9, 6]],
        ["2005-12-05T10:55", [2, 3]],
        ["2005-12-05T10:59", [2, 3]],
      ]) {
        await setTime(time);
        const prior = await snapshot();
        await open(father);
        A.deepEqual(await ids(father), expected);
        A.match(await text(father), /父亲年干乙.*母亲合干庚/s);
        await jump(father, expected[0], "Enter");
        A.deepEqual(await snapshot(), prior);
      }
      await printable(father);
      for (const [time, origin, near, far] of [
        ["2024-05-01T04:00", 7, 1, 4],
        ["2024-05-01T16:00", 6, 8, 9],
      ]) {
        await setTime(time);
        await open(father);
        const prior = await snapshot();
        A.match(await text(father), /父亲年干甲随值符/);
        A.deepEqual((await ids(father)).slice(0, 2), [origin, near]);
        await p.select(father + " select", "away");
        A.deepEqual((await ids(father)).slice(0, 2), [origin, far]);
        await jump(father, far, "Space");
        A.deepEqual(await snapshot(), prior);
      }
      // W21 第 477 段。正式代问按日干分人，不承接先问法和在场选项。
      await setTime("2005-07-30T09:09");
      await open(father);
      A.match(await text(father), /父亲年干乙.*母亲合干庚/s);
      await p.select("#target", "father");
      await p.select("#anchor", "female");
      await p.select("#targetHere", "here");
      A.equal(await p.$(father), null);
      A.match(await text("#roles"), /父亲（庚）.*坤二宫 → 巽四宫/s);
      await p.select("#targetHere", "away");
      A.match(await text("#roles"), /父亲（庚）.*坤二宫 → 坎一宫/s);
      await p.select("#target", "self");
      A.equal(await p.$eval(father, el => el.open), false);
      await setTime("2029-02-06T06:28");
      A.deepEqual(await panels(), ["father", "partner", "siblings"]);
      const original = await snapshot();
      await open(partner);
      await next(partner);
      await next(partner);
      A.deepEqual(await ids(partner), [1, 3, 9]);
      await printable(partner);
      await jump(partner, 3, "Space");
      A.deepEqual(await snapshot(), original);
      await undo(partner);
      A.deepEqual(await ids(partner), [1, 3]);
      await setTime("2029-01-01T20:28");
      await open(partner);
      A.deepEqual(await ids(partner), [4]);
      await next(partner);
      A.deepEqual(await ids(partner), [4, 7]);
      await p.click("[name=presence][value=away] + span");
      await open(partner);
      A.deepEqual(await ids(partner), [7]);
      await next(partner);
      A.deepEqual(await ids(partner), [7, 8]);
      await p.select("#target", "spouse");
      await p.select("#targetHere", "away");
      A.deepEqual(await panels(), ["partner"]);
      await open(partner);
      A.deepEqual(await ids(partner), [7]);
      await p.select("#target", "self");
      for (const relation of ["junior", "senior", "peer", "solo"]) {
        await p.select("#relation", relation);
        A.deepEqual(await panels(), []);
      }
      await p.select("#relation", "ordinary");
      await p.click("#health");
      A.deepEqual(await panels(), []);
      await p.click("#love");
      for (const method of ["chaibu", "zhirun"]) {
        await p.click("#" + method);
        A.deepEqual(await panels(), []);
      }
      await p.click("#yinpan");
      await p.click("#lifeMode");
      await p.click("#natalExample");
      A.deepEqual(await panels(), []);
      await p.click("#askMode");
      await open(partner);
      A.deepEqual(await ids(partner), [7]);
      // 例盘另起一问。未填完的代问不挡例盘，普通改时与换法仍保留现场位置。
      for (const btn of ["#compare", "#example"]) {
        await p.click("#love");
        await p.select("#target", "son");
        A.match(await text("#error"), /性别/);
        await p.click("#zhirun");
        await p.click(btn);
        A.equal(await text("#error"), "");
        A.equal(await p.$eval("#target", e => e.value), "self");
        A.equal(
          await p.$eval("#methods [aria-pressed=true]", e => e.id),
          btn === "#example" ? "yinpan" : "zhirun"
        );
        await p.click("#yinpan");
        await p.click("#space");
        await p.select("#seat", "右后");
        await setTime("2028-03-01T17:14");
        await p.click("#chaibu");
        A.equal(await p.$eval("#seat", e => e.value), "右后");
        await p.click("#yinpan");
        A.ok(await p.$("#timingResult"));
        await p.click(btn);
        A.equal(await p.$eval("#seat", e => e.value), "");
        A.equal(await p.$("#timingResult"), null);
        A.ok(await p.$("main .grid"));
      }
      await setTime("2005-12-08T16:00");
      await p.click("#job");
      await p.select("#target", "spouse");
      const setYear = async () => {
        await p.select("#kind", "year");
        await p.$eval("#auxVal", el => {
          el.value = "戊午";
          el.dispatchEvent(new Event("input", { bubbles: true }));
        });
        A.match(await text("#auxResult"), /戊午/);
      };
      const clearHome = async () => {
        A.equal(await p.$eval("#auxVal", el => el.value), "");
        A.doesNotMatch(await text("#auxResult"), /戊午/);
        A.equal(await p.$eval("#householder", el => el.value), "");
        A.doesNotMatch(await text("#roles"), /姐姐代开口/);
        A.match(await text("#targetLabel"), /来问者/);
      };
      await p.select("#targetHere", "here");
      await p.select("#householder", "wife");
      await setYear();
      A.match(
        await text("#roles"),
        /妻子主事.*日干.*丙.*坤二.*姐姐代开口，妻子主事，问丈夫.*近空.*巽四宫.*兑七宫/s
      );
      A.match(await text("#auxWho"), /丈夫/);
      A.match(await text("#targetLabel"), /主事者/);
      await p.click("#love");
      A.match(await text("#auxResult"), /戊午/);
      A.match(await text("main .lead"), /以丈夫为当事人.*妻子/);
      A.match(await text("#timingResult"), /丈夫/);
      A.equal((await p.$$("main .grid [data-slot]")).length, 9);
      A.ok(await p.$eval("#roles", el => el.scrollWidth <= el.clientWidth + 1));
      if (process.argv[3])
        await (
          await p.$("#roles")
        ).screenshot({ path: process.argv[3] + "/roles" + width + ".png" });
      await p.select("#householder", "husband");
      A.match(await text("#roles"), /丈夫主事.*问妻子/s);
      A.match(await text("#auxWho"), /妻子/);
      await setYear();
      await p.select("#targetHere", "away");
      await clearHome();
      A.match(await text("#roles"), /远空.*巽四宫.*坤二宫/s);
      await p.select("#targetHere", "here");
      await p.select("#householder", "wife");
      await setYear();
      await p.click("[name=presence][value=away] + span");
      await clearHome();
      A.match(await text("#clientRole"), /月干/);
      await p.click("[name=presence][value=here] + span");
      await p.select("#householder", "wife");
      await setYear();
      await p.click("#chaibu");
      await clearHome();
      await p.click("#yinpan");
      await p.select("#householder", "wife");
      await setYear();
      await p.click("#lifeMode");
      await p.click("#askMode");
      await clearHome();
      await p.select("#householder", "wife");
      await setYear();
      await p.click("#dispute");
      await p.click("#job");
      await clearHome();
      await p.select("#householder", "wife");
      await setYear();
      await p.select("#target", "self");
      await p.click("#love");
      await clearHome();
      await p.click("[name=partner][value=here] + span");
      await p.select("#householder", "husband");
      A.match(await text("#roles"), /丈夫主事，问丈夫/);
      await p.click("#example");
      await clearHome();
      console.log(width, "上门姐姐代开口、主事者互换、配偶离场与样盘复位通过");
      console.log(width, "同辈与婚恋连续回查、原宫定位、撤回及隔离通过");
    }
    A.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})();
