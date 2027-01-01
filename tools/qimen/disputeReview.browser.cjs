const A = require("node:assert/strict"),
  { launch } = require("puppeteer"),
  { pathToFileURL } = require("node:url");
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
        errors.push(r.url().slice(0, 45));
    });
    const date = t =>
      p.$eval(
        "#time",
        (el, v) => {
          el.value = v;
          el.dispatchEvent(new Event("input", { bubbles: true }));
        },
        t
      );
    const txt = sel => p.$eval(sel, n => n.textContent);
    const visible = sel =>
      p.evaluate(
        s => !!document.querySelector(s)?.getClientRects().length,
        sel
      );
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 920 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.click("#dispute");
      await date("2011-10-17T00:00");
      A.match(await txt("#error"), /确认/);
      await p.select("#otherHere", "away");
      A.equal(await txt("#error"), "");
      A.match(await txt("#disputeReading"), /正西。空亡，按近空转看正北/);
      A.match(await txt("main"), /原告与值符同宫/);
      A.equal((await p.$$("#disputeBoard [data-slot]")).length, 9);
      for (const s of [
        "#roles",
        "#manual",
        "#shift",
        "#election",
        "#settings",
        "#auxBox",
      ])
        A.equal(await visible(s), false, s);
      await p.click("#disputeMovements > summary");
      const list = '#disputeMovements [data-unit="month"]';
      await p.click(list + " summary");
      A.match(await txt(list), /原告 · 正西冲实/);
      A.doesNotMatch(await txt(list), /原告 · 正北/);
      await p.select("#partyRole", "被告");
      A.match(await txt(list), /被告 · 正西冲实/);
      A.match(await txt("main"), /被告与值符同宫/);
      await date("2011-01-01T04:00");
      A.match(await txt("#disputeReading"), /双方互动/);
      A.match(await txt("#kunPeriods"), /开门取象.*W11.*实务观察.*未年或未月/s);
      A.match(await txt("#disputeBoard"), /待填 · 西南/);
      A.match(await txt("main"), /W04 另取时干看旁听者/);
      await date("2011-07-08T20:00");
      A.doesNotMatch(await txt("#kunPeriods"), /实务观察|未年或未月|开门取象/);
      A.match(await txt("#kunPeriods"), /临死门.*开门在别宫/s);
      A.match(await txt("#kunPeriods"), /时旬空申酉/);
      A.match(await txt("#kunPeriods"), /乙未月（当前）/);
      await p.click("#kunPeriods summary");
      A.ok(await visible('[data-branch="申"] p'));
      A.deepEqual(
        await p.evaluate(() =>
          [
            ...document.querySelectorAll(
              "body,main,#disputeOptions,#disputeBoard,.review-board,.review-key,[data-slot],#kunPeriods"
            ),
          ]
            .filter(n => n.clientWidth && n.scrollWidth > n.clientWidth + 2)
            .map(n => [n.id, n.className])
        ),
        []
      );
      await date("2011-01-03T00:00");
      A.equal(await visible("#kunPeriods"), false);
      A.match(await txt("#disputeReading"), /远空转看西北/);
      await p.select("#otherHere", "here");
      A.match(await txt("#disputeReading"), /双方同宫/);
      await date("");
      A.equal(await txt("main"), "");
      await date("2011-10-17T00:00");
      for (const id of ["zhirun", "chaibu"]) {
        await p.click("#" + id);
        A.equal(await txt("main"), "");
        A.match(await txt("#error"), /只核道家阴盘/);
      }
      await p.click("#yinpan");
      A.ok(await visible("#disputeReading"));
      await p.click("#lifeMode");
      A.equal(await visible("#disputeBoard"), false);
      await p.click("#askMode");
      await p.click("#job");
      A.ok(await visible("#settings"));
      A.ok(await visible("#roles"));
      A.ok(await visible("#manual"));
      A.equal(await visible("#disputeOptions"), false);
      await p.click("#dispute");
      A.equal(await txt("main"), "");
      A.deepEqual(errors, []);
      console.log(width, "问事复盘、近远空、换时换人和三法隔离通过");
    }
  } finally {
    await b.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
