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
    const text = sel => p.$eval(sel, e => e.textContent);
    const value = sel => p.$eval(sel, e => e.value);
    const time = t =>
      p.$eval(
        "#time",
        (e, s) => {
          e.value = s;
          e.dispatchEvent(new Event("input", { bubbles: true }));
        },
        t
      );
    const open = async () => {
      await p.click("#manual > summary");
      await p.waitForSelector("#layoutNow article", { visible: true });
    };
    const enter = async (sel, ju, t) => {
      await p.click(sel);
      await p.waitForSelector("#shift[open] #shiftSite", { visible: true });
      A.equal(await value("#time"), t);
      A.equal(await value("#shiftJu"), ju);
      A.equal(await p.$("#siteLayout textarea,#shiftSite:checked"), null);
    };
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 960 });
      await p.goto(pathToFileURL(process.argv[2]).href);
      const t = "2026-12-30T10:55:31",
        chosen = "#layoutNow .direct button:first-of-type";
      await time(t);
      A.match(
        await text("#layoutHint"),
        /自选.*阳遁8局.*顺转7宫.*正西生门.*1 盘/
      );
      await open();
      A.match(
        await text("#layoutNow"),
        /原局阳遁2局.*正南死门.*辛击刑.*自选阳遁8局.*正西生门.*青龙回首.*西北生门丙入墓.*癸击刑/s
      );
      A.ok(
        await p.$$eval("#layoutNow,#layoutHint", els =>
          els.every(e => e.scrollWidth <= e.clientWidth + 1)
        )
      );
      const stale = await p.$(chosen),
        east = '.plan-directions input[value="3"]';
      await p.click(east);
      await stale.evaluate(e => e.click());
      A.equal(await p.$("#shift[open],#layoutNow .direct"), null);
      await p.click(east);
      await p.click("#layoutNow .direct button:last-of-type");
      A.match(await text("#pairDetail"), /顺转7宫.*正西生门/s);
      await p.click("#pairResult .layout-audit > summary");
      const scope =
        '#pairResult .layout-audit select:has(option[value="direct"])';
      await p.select(scope, "direct");
      A.match(
        await text('#pairResult .layout-audit [role="status"]'),
        /当前显示 1 盘/
      );
      const use = "#pairDetail .trial-site";
      const old = await p.$(use);
      A.ok(old, "已选中可复核的顺转盘，应可直接带入现场");
      await p.click('#pairResult [data-delta="0"]');
      A.equal(await p.$(use), null);
      await old.evaluate(e => e.click());
      A.equal(await p.$("#shift[open]"), null);
      await p.click('#pairResult [data-delta="-1"]');
      await enter(use, "8", t);
      A.match(await text("#shiftNote"), /自选局布局.*10:55:31.*顺转7宫/);
      A.match(
        await text("#siteLayout .audit-sheet"),
        /自选阳遁8局.*顺转7宫.*青龙回首/s
      );
      await p.click("#shiftSite");
      await p.type("#siteLayout textarea", "临时记录");
      await time("2026-12-30T10:55:32");
      A.equal(
        await p.$(
          "#siteLayout textarea,#siteLayout .audit-sheet,#shiftSite:checked"
        ),
        null
      );
      const original = "2027-01-28T12:55";
      await time(original);
      await open();
      await enter(chosen, "", original);
      A.match(await text("#shiftNote"), /按时原局布局.*顺转4宫/);
      await p.click("#shiftSite");
      A.match(await text("#siteLayout .shift-place"), /正西休门/);
      await p.click("#siteLayout > button");
      A.equal(await p.$("#shiftSite:checked,#siteLayout textarea"), null);
      for (const [day, ju] of [
        ["13", ""],
        ["03", "1"],
      ]) {
        const clock = "2027-01-" + day + "T02:55";
        await time(clock);
        await open();
        A.match(
          await text("#layoutHint"),
          ju ? /自选.*原位.*西北休门单布/ : /原局.*原位.*西北休门单布/
        );
        A.equal(await p.$("#layoutNow .direct"), null);
        await enter("#layoutNow .rest button:first-of-type", ju, clock);
        await p.click("#shiftSite");
        A.equal(
          await p.$("#siteLayout textarea,#siteLayout input:checked"),
          null
        );
        await p.click('#siteLayout .site-directions input[value="6"]');
        A.match(await text("#siteLayout .shift-place"), /西北休门/);
      }
      // 预览不改问时，明确带入后才按所选时间复排。布完跨夏至仍用阳八顺七。
      const start = "2027-06-17T12:10:31",
        picked = "2027-06-18T12:10:31";
      await time(start);
      await open();
      await p.select("#planSpan", "36");
      await p.click("#pairRun");
      A.match(
        await text('[data-trial-time="' + picked + '"]'),
        /1 盘可到场复核/
      );
      await p.click('[data-trial-time="' + picked + '"]');
      A.match(await text('[data-trial-choice="8/-1"]'), /主格可到场复核/);
      A.equal(await p.$eval("html", e => e.scrollWidth), width);
      await p.click('[data-trial-choice="8/-1"]');
      A.equal(await value("#time"), start);
      A.match(await text(use), /更新问时.*12:10:31/);
      await enter(use, "8", picked);
      A.match(await text("#shiftNote"), /自选局布局.*12:10:31.*顺转7宫/);
      const finishTrial = clock =>
        p.$eval(
          "#layoutFinish",
          (e, v) => {
            e.value = "2027-06-26T" + v;
            e.dispatchEvent(new Event("input", { bubbles: true }));
          },
          clock
        );
      await finishTrial("22:54:59");
      A.match(await text("#layoutFinishDay"), /第 9 天.*阳遁8局/);
      await p.click("#shiftSite");
      await p.type("#siteLayout textarea", "试放");
      await finishTrial("22:55");
      A.equal(await p.$("#siteLayout textarea,#shiftSite:checked"), null);
      A.ok(await p.$("#shiftSite:disabled"));
      await time("2027-03-30T10:55");
      await open();
      await p.select("#planSpan", "1");
      await p.click("#pairRun");
      await p.click('#pairResult [data-ju="8"]');
      await p.click('#pairResult [data-delta="-1"]');
      A.match(await text(use), /主格/);
      const former = await p.$(use);
      await p.click(east);
      await former.evaluate(e => e.click());
      A.equal(await p.$("#shift[open],#pairDetail"), null);
      await p.click(east);
      await p.click("#pairRun");
      await p.click('#pairResult [data-ju="8"]');
      await p.click('#pairResult [data-delta="-1"]');
      // 打开择吉与旧方案点击同一轮到达，不能抢回现场或覆盖问时。
      await p.$eval(use, e => {
        document.querySelector("#election > summary").click();
        e.click();
      });
      await p.waitForSelector("#manual:not([open])");
      A.ok(await p.$("#election[open]"));
      A.equal(await p.$("#shift[open]"), null);
      A.equal(await value("#time"), "2027-03-30T10:55");
      await time("2027-01-02T22:55:47");
      await open();
      await p.select("#planSpan", "12");
      await p.click("#pairRun");
      A.ok(await p.$("#pairDetail .trial-site"));
      await p.click('[data-trial-time="2027-01-03T02:55:47"]');
      A.match(await text('[data-trial-choice="1/0"]'), /休门单布可到场复核/);
      await p.click('[data-trial-choice="1/0"]');
      A.match(await text(use), /休门单布/);
      await enter(use, "1", "2027-01-03T02:55:47");
      await p.click("#shiftSite");
      A.equal(
        await p.$("#siteLayout textarea,#siteLayout input:checked"),
        null
      );
      await p.click('#siteLayout .site-directions input[value="6"]');
      A.match(await text("#siteLayout .shift-place"), /西北休门/);
      await time("2027-01-01T00:55");
      await open();
      A.match(await text("#layoutNow"), /没有可直接复核/);
      A.equal(await p.$("#layoutNow .direct,#layoutNow .rest"), null);
      await p.click("#layoutMonthRun");
      await p.waitForSelector("#layoutAudit .layout-audit > summary");
      await p.click("#layoutAudit .layout-audit > summary");
      const filter = v => "#layoutAudit select:has(option[value='" + v + "'])";
      await p.select(filter("direct"), "direct");
      await p.select(filter("turn"), "turn");
      await p.select(filter("2027-01-28"), "2027-01-28");
      A.match(await text("#layoutAudit .audit-sheet"), /原局阳遁3局.*顺转4宫/s);
      await enter("#layoutAudit .audit-use", "", original);
      A.match(await text("#shiftNote"), /整月预选.*顺转4宫/);
      const siteTitle = "#siteLayout .audit-sheet > strong";
      A.ok(
        (await text(siteTitle)).startsWith(
          "开局 " + original.replace("T", " ") + "　原局"
        )
      );
      await p.$eval("#layoutFinish", e => {
        e.value = "2027-02-05T21:00";
        e.dispatchEvent(new Event("input", { bubbles: true }));
      });
      A.match(await text("#layoutFinishDay"), /第 9 天.*阳遁3局/);
      A.equal(await value("#time"), original);
      await p.click("#shiftSite");
      A.match(await text("#siteLayout .shift-place"), /正西休门/);
      const quick = "#layoutMonthNow";
      const month = async day => {
        await time("2027-01-01T00:55");
        await open();
        await p.click("#layoutMonthRun");
        await p.waitForSelector(quick + " h4");
        A.match(await text(quick + " h4"), /主格 6 盘.*休门单布 3 盘/);
        A.equal(await p.$(quick + " input[type=checkbox]"), null);
        await p.$$eval(
          quick + " summary",
          (els, d) =>
            els.find(e => e.textContent.includes("01-" + d + " ")).click(),
          day
        );
        const row = quick + " details[open]";
        A.ok(await p.$eval(quick, e => e.scrollWidth <= e.clientWidth + 1));
        return row;
      };
      const day = width === 1280 ? "13" : width === 390 ? "03" : "09";
      const row = await month(day),
        single = day !== "09";
      const button = row + " .month-now-use";
      const setClock = v =>
        p.$eval(
          row + " input",
          (e, v) => {
            e.value = v;
            e.dispatchEvent(new Event("input", { bubbles: true }));
          },
          v
        );
      await setClock(single ? "04:55" : "12:55");
      await p.click(button);
      A.match(await text(row + " [role=alert]"), /不含结束/);
      A.equal(await value("#time"), "2027-01-01T00:55");
      const opening = single ? "03:15:22" : "11:24:43";
      await setClock(opening);
      await enter(
        button,
        day === "13" ? "" : single ? "1" : "8",
        "2027-01-" + day + "T" + opening
      );
      A.match(
        await text("#shiftNote"),
        single ? /整月预选.*原位.*西北休门单布/ : /整月预选.*顺转7宫/
      );
      A.equal(await text(quick), "");
      if (single) {
        A.match(
          await text("#shiftNote"),
          /整月预选.*02:55–04:55.*选定开局.*03:15:22/
        );
      } else {
        A.match(await text("#shiftNote"), /10:55–12:55.*选定开局.*11:24:43/);
        A.match(
          await text(siteTitle),
          /^开局 2027-01-09 11:24:43　自选阳遁8局/
        );
      }
      await p.click("#shiftSite");
      if (single) {
        A.equal(
          await p.$("#siteLayout textarea,#siteLayout input:checked"),
          null
        );
        await p.click('#siteLayout .site-directions input[value="6"]');
      }
      A.match(
        await text("#siteLayout .shift-place"),
        single ? /西北休门/ : /正西生门/
      );
      if (single) {
        const note = await text("#shiftNote");
        const last = day === "03" ? "2027-01-11" : "2027-01-21";
        const finish = t =>
          p.$eval(
            "#layoutFinish",
            (e, v) => {
              e.value = v;
              e.dispatchEvent(new Event("input", { bubbles: true }));
            },
            last + "T" + t
          );
        await p.type("#siteLayout textarea", "本次用物");
        await finish("22:54:59");
        A.match(await text("#layoutFinishDay"), /第 9 天.*阳遁1局/);
        A.equal(await text("#shiftNote"), note);
        A.equal(await p.$("#shiftSite:checked,#siteLayout textarea"), null);
        await finish("22:55");
        A.ok(await p.$("#shiftSite:disabled"));
        A.match(await text("#layoutFinishError"), /超出九天/);
        A.equal(await value("#time"), "2027-01-" + day + "T" + opening);
        await finish("22:54:59");
        await p.click("#shiftSite");
        await p.click('#siteLayout .site-directions input[value="6"]');
      }
      // 快速收起再展开时浏览器会合并 toggle。现场确认和用物不能跟着回来。
      await p.type("#siteLayout textarea", "本次用物");
      await p.$eval("#shift", el => {
        const done = new Promise(resolve =>
          el.addEventListener("toggle", () => resolve(true), { once: true })
        );
        const tab = el.querySelector("summary");
        tab.click();
        tab.click();
        return done;
      });
      A.equal(await value("#time"), "2027-01-" + day + "T" + opening);
      A.equal(await value("#shiftJu"), "");
      A.equal(await value("#layoutFinish"), "");
      A.equal(await p.$("#shiftSite:checked,#siteLayout textarea"), null);
      A.doesNotMatch(await text("#shiftNote"), /整月预选/);
      if (width === 1280) {
        await month("03");
        const expired = await p.$(button);
        await p.click(east);
        A.equal(await text(quick), "");
        await expired.evaluate(e => e.click());
        A.equal(await value("#time"), "2027-01-01T00:55");
        await p.click("#layoutMonthRun");
        await p.waitForFunction(
          () => !document.querySelector("#layoutMonthRun").disabled
        );
        A.match(await text(quick), /没有符合开局条件/);
      }
      await p.click("#lifeMode");
      A.equal(await text(quick), "");
      A.equal(await text("#layoutHint"), "");
      A.equal(await text("#layoutNow"), "");
      A.equal(await p.$("#manual:not([hidden]),#siteLayout textarea"), null);
      console.log(
        width,
        "原局及自选原位、顺转、方位撤回、九宫对照、现场记录、换秒与生时隔离通过"
      );
    }
    A.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})();
