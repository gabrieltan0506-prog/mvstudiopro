const A = require("node:assert/strict");
const { launch } = require("puppeteer");
const { pathToFileURL } = require("node:url");
(async () => {
  const browser = await launch({
    headless: "shell",
    args: ["--disable-background-networking"],
  });
  try {
    const p = await browser.newPage(),
      errors = [];
    p.on("pageerror", e => errors.push(e.message));
    p.on("request", r => {
      if (!/^(file|data):/.test(r.url())) errors.push("外部请求");
    });
    await p.setOfflineMode(true);
    const set = (sel, t) =>
      p.$eval(
        sel,
        (el, v) => {
          el.value = v;
          el.dispatchEvent(new Event("input", { bubbles: true }));
        },
        t
      );
    const text = sel => p.$eval(sel, e => e.textContent);
    const value = sel => p.$eval(sel, e => e.value);
    const snapshot = () =>
      p.evaluate(() =>
        [
          "#time",
          "#shiftJu",
          "#shiftBoard",
          "#shiftNote",
          "#siteLayout .audit-sheet",
        ].map(s => {
          const node = document.querySelector(s);
          return node?.value ?? node?.textContent;
        })
      );
    const verify = async (end, locked, turn) => {
      const before = await snapshot();
      A.ok(before[3].includes(turn), before[3]);
      A.ok((await text("#layoutLimit")).includes(end + " 22:55 前"));
      const finish = "#layoutFinish";
      await set(finish, end + "T22:54:59");
      A.deepEqual(await snapshot(), before);
      A.ok(
        (await text("#layoutFinishDay")).includes(
          "第 9 天 · 沿用开局时的" + locked
        )
      );
      A.equal(await p.$eval(finish, e => e.validity.valid), true);
      await p.click("#shiftSite");
      A.ok(await p.$("#shiftSite:checked"));
      const note = await p.$("#siteLayout textarea");
      if (note) await note.type("核对用物");
      for (const [time, why] of [
        [end + "T22:55", /超出九天/],
        ["", /完整/],
        ["2025-01-01T11:00", /早于/],
      ]) {
        await set(finish, time);
        A.match(await text("#layoutFinishError"), why);
        A.ok(await p.$("#shiftSite:disabled"));
        A.equal(
          await p.$(
            "#shiftSite:checked,#siteLayout textarea,#shiftGood:checked,#shiftRun:enabled"
          ),
          null
        );
        A.deepEqual(await snapshot(), before);
      }
      await set(finish, end + "T11:30");
      A.equal(await text("#layoutFinishError"), "");
      await p.click("#shiftSite");
      A.ok(await p.$("#shiftSite:checked"));
      if (note) A.equal(await value("#siteLayout textarea"), "");
      A.equal(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1
        ),
        true
      );
      await p.click("#shift > summary");
      await p.waitForFunction(
        () => document.querySelector("#layoutExecution").hidden
      );
      A.equal(await value(finish), "");
    };
    for (const width of [320, 390, 1280]) {
      await p.setViewport({ width, height: 960 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      for (const [start, end, ju, dun, turn] of [
        ["2027-06-18T12:10", "2027-06-26", "8", "阳遁8局", "顺转7宫"],
        ["2026-12-20T10:50", "2026-12-28", "2", "阴遁2局", "顺转3宫"],
      ]) {
        await set("#time", start);
        await p.click("#manual > summary");
        await p.waitForSelector("#layoutNow .direct", { visible: true });
        await p.$eval(
          "#layoutNow",
          (root, d, t) =>
            [...root.querySelectorAll(".direct")]
              .find(
                n =>
                  n.textContent.includes("自选" + d) &&
                  n.textContent.includes(t)
              )
              .querySelector("button")
              .click(),
          dun,
          turn
        );
        A.equal(await value("#shiftJu"), ju);
        A.equal(await value("#time"), start);
        await verify(end, dun, turn);
      }
      await set("#time", "2027-06-19T14:00");
      await p.click("#manual > summary");
      await p.select("#manualJu", "3");
      await p.click("#useManual");
      await verify("2027-06-27", "阳遁3局", "自选局");
      await set("#time", "2026-06-17T04:24");
      await p.click("#manual > summary");
      await p.click('.plan-directions input[value="6"]');
      await p.click("#planRun");
      await p.$eval(".plan-list", root =>
        [...root.children]
          .find(
            b =>
              b.textContent.includes("阳遁1局") &&
              b.textContent.includes("原位")
          )
          .click()
      );
      await p.click("#planBoard button");
      await verify("2026-06-25", "阳遁1局", "逐时预选");
      await p.click("#lifeMode");
      A.ok(await p.$("#shift[hidden] #layoutExecution[hidden]"));
      A.deepEqual(errors, []);
      console.log(
        width,
        "跨夏至、冬至保留原盘，手选与逐时预选、超期拒绝、撤销及恢复通过"
      );
    }
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
