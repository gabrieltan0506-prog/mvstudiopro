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
    const siblings = "details[data-family=siblings]",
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
      A.deepEqual(await panels(), ["siblings"]);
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
      await setTime("2029-02-06T06:28");
      A.deepEqual(await panels(), ["partner", "siblings"]);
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
      console.log(width, "同辈与婚恋连续回查、原宫定位、撤回及隔离通过");
    }
    A.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})();
