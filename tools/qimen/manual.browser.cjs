const A = require("node:assert/strict");
const { launch } = require("puppeteer");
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
    const page = await browser.newPage(),
      errors = [];
    page.on("pageerror", err => errors.push(err.message));
    page.on("request", r => {
      if (!["file:", "data:"].includes(new URL(r.url()).protocol))
        errors.push("外部请求");
    });
    const time = t =>
      page.$eval(
        "#time",
        (e, v) => {
          e.value = v;
          e.dispatchEvent(new Event("input", { bubbles: true }));
        },
        t
      );
    const text = sel => page.$eval(sel, e => e.textContent);
    const value = sel => page.$eval(sel, e => e.value);
    const empty = async () => {
      A.equal(await text("#shiftResult"), "");
      A.equal(
        await page.$("#shiftSite:checked,#shiftGood:checked,#shiftRun:enabled"),
        null
      );
    };
    // 按坎、艮、震、巽、离、坤、兑、乾读外沿。暗干连同寄干转动，空亡和马星守原方。
    const checkRim = async (selector, delta) => {
      const ring = [1, 8, 3, 4, 9, 2, 7, 6];
      const stems = ["丙", "庚", "戊丁", "壬", "癸", "己", "辛", "乙"];
      const state = await page.$eval(
        selector,
        (el, order) => ({
          rim: order.map(
            n => el.querySelector('[data-outer="' + n + '"]').textContent
          ),
          voids: [...el.querySelectorAll(".qf-void")]
            .map(v => Number(v.closest("[data-slot]").dataset.slot))
            .sort(),
          horse: [...el.querySelectorAll("[data-horse]")].map(v =>
            Number(v.dataset.horse)
          ),
        }),
        ring
      );
      A.deepEqual(state, {
        rim: ring.map((_, i) => stems[(i - delta + 8) % 8]),
        voids: [1, 8],
        horse: [6],
      });
    };
    for (const width of [1280, 390, 320]) {
      await page.setViewport({ width, height: 940 });
      await page.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      // 同一时刻两局的符使可以同宫、分宫或在寄坤后才同宫。
      await time("2006-03-04T09:34");
      await page.click("#manual > summary");
      await page.select("#manualJu", "1");
      const initialSheet = "#manualResult .replay-sheet:first-child";
      const chosenSheet = "#manualResult .replay-sheet:last-child";
      A.match(await text(initialSheet), /暗干伏吟.*寄后才同宫.*坤二宫暗干己/);
      A.doesNotMatch(await text(chosenSheet), /暗干伏吟/);
      await time("2006-01-09T15:10");
      await page.select("#manualJu", "1");
      A.match(await text(initialSheet), /暗干伏吟.*旬首癸入中.*兑七宫暗干丙/);
      A.equal(await text(initialSheet + ' [data-outer="7"]'), "丙");
      A.match(await text(chosenSheet), /暗干伏吟.*旬首癸入中.*震三宫暗干辛/);
      A.equal(await text(chosenSheet + ' [data-outer="3"]'), "辛");
      A.doesNotMatch(await text("#manualResult"), /星伏吟|门伏吟/);
      await page.click("#useManual");
      await page.waitForSelector("#shift[open]");
      A.match(await text("#shiftBoard"), /暗干伏吟.*震三宫暗干辛/);
      await page.select("#shiftJu", "9");
      A.match(
        await text("#shiftBoard"),
        /星伏吟、门伏吟.*暗干伏吟.*坤二宫暗干庚/s
      );
      await page.click("#shift > summary");
      await time("2026-10-01T09:48");
      await page.click("#manual > summary");
      await page.select("#manualJu", "2");
      await page.click("#useManual");
      await page.waitForSelector("#shift[open]");
      const panel = "#siteLayout",
        pick = n => page.click(panel + ' fieldset input[value="' + n + '"]');
      const buttons = () =>
        page.$$eval(panel + " button", els => els.map(e => e.textContent));
      A.equal(await page.$(panel + " input"), null);
      await page.click("#shiftSite");
      await pick(4);
      A.deepEqual(await buttons(), ["原位 · 东南休门"]);
      await checkRim(panel + " .elec-board", 0);
      await page.click(panel + " .with-life");
      A.deepEqual(await buttons(), []);
      await pick(9);
      A.deepEqual(await buttons(), ["原位 · 东南休门 · 正南生门"]);
      await pick(4);
      await pick(9);
      await pick(7);
      await pick(6);
      A.deepEqual(await buttons(), ["顺转3宫 · 正西休门 · 西北生门"]);
      await checkRim(panel + " .elec-board", 3);
      const notes = panel + " .shift-place label",
        secondNote = notes + ":last-child textarea";
      A.doesNotMatch(await text(notes), /玉如意|金刚经/);
      A.match(
        await text(notes + ":last-child"),
        /西北生门.*玉如意.*腾蛇.*金刚经.*庚/
      );
      A.match(await text(panel + " strong"), /生门临腾蛇，通常不取/);
      A.equal(await value(secondNote), "");
      await page.type(secondNote, "test<em>");
      await page.emulateMediaType("print");
      A.equal(await page.$eval(".shift-place", e => e.offsetWidth), 0);
      A.ok(await page.$eval(panel + " strong", e => e.offsetWidth));
      await page.emulateMediaType("screen");
      A.equal(await page.$eval(secondNote, e => e.value), "test<em>");
      await page.click(panel + " button");
      A.equal(await value(secondNote), "test<em>");
      A.equal(await page.$(panel + " em"), null);
      await pick(6);
      A.equal(await page.$(secondNote), null);
      await pick(6);
      A.equal(await value(secondNote), "");
      A.match(await text(panel + " .site-life"), /腾蛇.*天柱.*壬.*生门.*庚/s);
      A.equal(await text(panel + ' [data-outer="7"]'), "壬");
      A.equal(
        await page.$eval(
          panel + " .qf-bird",
          n => n.closest("[data-slot]").dataset.slot
        ),
        "1"
      );
      A.equal(
        await page.$eval(panel, n => n.scrollWidth <= n.clientWidth + 1),
        true
      );
      await page.click("#shiftSite");
      A.equal(await page.$(panel + " input"), null);
      await page.click("#shiftSite");
      await pick(4);
      await page.select("#shiftJu", "6");
      A.equal(await page.$(panel + " input"), null);
      await page.select("#shiftJu", "2");
      await page.click("#shiftSite");
      await pick(7);
      await time("2026-10-01T09:28");
      A.equal(await page.$(panel + " input"), null);
      await page.select("#shiftJu", "2");
      await page.click("#shiftSite");
      await pick(4);
      await page.click("#election > summary");
      await page.waitForSelector("#shift:not([open])");
      A.equal(await page.$(panel + " input"), null);
      await page.click("#election > summary");
      console.log(width, "原位单布、两门同转、换时换局和切择吉清空通过");
      await time("2026-12-26T14:47");
      for (const [id, title] of [
        ["manual", "自选局象征事在人为"],
        ["election", "择吉则是顺天应人之时"],
      ]) {
        const sel = "#" + id + " > summary .inscription";
        A.equal(await text(sel), title);
        A.ok(
          await page.$eval(sel, el => {
            const box = el.getBoundingClientRect();
            return (
              box.width > 0 &&
              box.left >= 0 &&
              box.right <= innerWidth &&
              el.scrollWidth <= el.clientWidth + 1
            );
          })
        );
      }
      await page.click("#manual > summary");
      await page.select("#manualJu", "1");
      A.match(
        await text("#manualResult"),
        /阳遁8局.*值符天任.*值使生门.*阳遁1局.*值符天蓬.*值使休门/s
      );
      const bird = () =>
        page.$$eval("#manualResult .qf-bird", els =>
          els.map(el => el.closest("[data-slot]").dataset.slot)
        );
      A.deepEqual(await bird(), ["2", "4"]);
      A.equal(
        await page.$("#manual input[type=checkbox]:not(#layoutPlan *)"),
        null
      );
      A.ok(
        await page.$$eval("#manualResult .qf-bird", els =>
          els.every(el => el.closest(".qf-god").textContent.includes("值符"))
        )
      );
      A.equal(
        await page.$eval(
          "main aside .qf-bird",
          el => el.closest("[data-slot]").dataset.slot
        ),
        "2"
      );
      await page.click("#manual > summary");
      await time("2026-12-28T12:55");
      await page.click("#manual > summary");
      for (const n of [3, 4, 6, 7])
        await page.click('.plan-directions input[value="' + n + '"]');
      await page.select("#manualJu", "7");
      A.match(
        await text("#manualResult"),
        /日干丙（主干）震三宫 · 休门.*日干丙（寄干）离九宫 · 开门/s
      );
      await page.select("#planSpan", "36");
      await page.click("#pairRun");
      A.equal((await page.$$("[data-trial-time]")).length, 36);
      await page.click('[data-trial-time="2026-12-28T12:55"]');
      A.equal(await page.$("[data-trial-choice]"), null);
      await page.click(".trial-breakdown > summary");
      A.match(await text(".trial-breakdown > summary"), /16 → 3 → 1 → 0 → 0/);
      const removed = await page.$$eval("[data-excluded]", els =>
        els.map(el => el.dataset.excluded)
      );
      A.equal(new Set(removed).size, 72);
      await page.click(".trial-breakdown details:nth-of-type(4) summary");
      await page.click('[data-excluded="5/2"]');
      A.match(
        await text("#pairDetail"),
        /阳遁5局.*顺转2宫.*转后星反吟.*日宫腾蛇.*时宫伤门不取/s
      );
      await page.click('#pairResult [data-ju="7"]');
      A.match(
        await text("#pairDetail"),
        /用神.*日宫克时宫.*西南休门.*青龙入天牢.*两宫相克/s
      );
      A.match(
        await text("#pairDetail .role-positions"),
        /原局 1震三宫 · 休门丙 · 主干.*自选 7离九宫 · 开门丙 · 寄干兑七宫 · 生门乙 · 主干/s
      );
      await page.click('[data-trial-time="2026-12-30T10:55"]');
      await page.click(".layout-hits summary");
      const pending = '[data-layout-hit="8/0"]';
      A.match(await text(pending), /四害待解.*西北生门.*青龙回首.*丙入墓/);
      await page.click(pending);
      A.match(await text("#pairDetail"), /阳遁8局.*原位.*西北生门.*丙入墓/s);
      A.ok(
        await page.$eval("#pairResult", e => e.scrollWidth <= e.clientWidth + 1)
      );
      A.match(
        await text("#pairDetail .layout-remedy"),
        /东南.*癸击刑.*西北.*丙入墓/s
      );
      A.equal(await page.$("#pairDetail .print-turn"), null);
      const compareButton = "#pairDetail .compare-pair";
      const grid = "#pairDetail .pair-compare";
      await page.click(compareButton);
      A.equal((await page.$$(grid + " [data-slot]")).length, 18);
      A.match(
        await text(grid),
        /原局.*阳遁二局.*正南死门.*辛击刑.*自选.*阳遁八局.*西北生门.*丙入墓.*对宫东南.*癸击刑/s
      );
      A.equal(await page.$("#pairDetail .print-turn"), null);
      await page.click('[data-trial-choice="8/-1"]');
      A.equal(await page.$(grid), null);
      await page.click(compareButton);
      A.equal((await page.$$(grid + " [data-slot]")).length, 27);
      for (const selected of [
        '#pairResult [data-delta="-1"]',
        '#pairResult [data-ju="8"]',
        '[data-trial-time="2026-12-30T10:55"]',
      ]) {
        await page.click(selected);
        A.equal((await page.$$(grid + " [data-slot]")).length, 27);
      }
      A.match(
        await text(grid),
        /正南死门.*西北生门.*顺转7宫.*正西生门.*青龙回首.*无四害.*对宫正东.*无四害/s
      );
      A.deepEqual(
        await page.$$eval(grid + " .is-target", nodes =>
          nodes.map(n => n.dataset.slot)
        ),
        ["9", "6", "7"]
      );
      A.ok(
        await page.$$eval(
          grid + " .elec-board," + grid + " [data-slot]",
          nodes =>
            nodes.every(
              n =>
                n.scrollWidth <= n.clientWidth + 1 &&
                n.scrollHeight <= n.clientHeight + 1
            )
        )
      );
      if (process.argv[3])
        await (
          await page.$(grid)
        ).screenshot({ path: process.argv[3] + "/compare" + width + ".png" });
      await page.click(compareButton);
      A.equal(await page.$(grid), null);
      A.ok(await page.$("#pairDetail .print-turn"));
      A.equal(await page.$("#pairDetail .layout-remedy"), null);
      A.match(
        await text("#pairDetail"),
        /阳遁8局.*顺转7宫.*日时同宫.*正西生门.*天任.*戊加丙/s
      );
      A.match(
        await text("#pairDetail .role-positions"),
        /原局 2.*自选 8乾六宫 · 生门.*顺转7宫兑七宫 · 生门/s
      );
      await page.click("#pairDetail .turn-compare summary");
      A.match(
        await text("#pairDetail .turn-compare"),
        /日时同宫.*主格戊加丙.*西北乾六.*丙入墓.*正西兑七.*无四害/s
      );
      A.equal((await page.$$("#pairDetail [data-role-palace]")).length, 1);
      A.equal(await page.$eval("#time", e => e.value), "2026-12-28T12:55");
      A.ok(
        await page.$eval("#pairResult", e => e.scrollWidth <= e.clientWidth + 1)
      );
      await page.click('#pairResult [data-ju="2"]');
      A.equal(await page.$(compareButton), null);
      await page.click('#pairResult [data-delta="1"]');
      await page.click(compareButton);
      A.equal((await page.$$(grid + " [data-slot]")).length, 18);
      A.match(await text(grid), /原局.*阳遁二局.*顺转1宫.*阳遁二局/s);
      A.doesNotMatch(await text(grid), /自选/);
      await page.select("#planSpan", "1");
      A.equal(await text("#pairResult"), "");
      for (const n of [3, 4, 6, 7])
        await page.click('.plan-directions input[value="' + n + '"]');
      await page.click("#manual > summary");
      await time("2027-01-01T00:00");
      await page.click("#manual > summary");
      await page.click("#pairRun");
      await page.click('#pairResult [data-ju="3"]');
      await page.click('#pairResult [data-delta="3"]');
      A.match(
        await text('#pairDetail [data-bridge="7"]'),
        /土生金、金生水.*正东.*戊击刑.*先解再核/s
      );
      A.match(
        await text('#pairDetail [data-bridge="6"]'),
        /土生金、金生水.*东南.*无四害.*通关待审/s
      );
      A.match(
        await text("#pairDetail"),
        /通关备选 · 正西.*对宫 · 正东.*戊击刑/s
      );
      A.equal(await page.$("#pairDetail .print-turn"), null);
      await page.click("#manual > summary");
      await time("2027-01-28T20:55");
      await page.click("#manual > summary");
      for (const n of [3, 4, 6, 7])
        await page.click('.plan-directions input[value="' + n + '"]');
      await page.click("#pairRun");
      A.match(await text("#pairResult"), /两宫均可摆放 20 个，其中无四害 6 个/);
      await page.click("#pairResult .pair-tabs button:nth-child(7)");
      A.match(
        await text("#pairDetail"),
        /丁加戊.*青龙转光.*辛加丁.*狱神得奇.*日宫克时宫.*金生水.*两宫相克/s
      );
      A.match(
        await text("#pairDetail"),
        /开休备选.*天英仅限演艺行业取财.*正西开门.*天辅.*西北休门.*天英.*休门庚居首.*求学看开门天辅.*以表演谋生看休门天英.*曲折.*日时原宫/s
      );
      const north = '#pairDetail details[data-pressure="1"]';
      A.equal(await page.$(north + " select"), null);
      A.match(await text(north), /门窗关不严.*红小豆.*不作通关/s);
      A.match(
        await text("#pairDetail"),
        /壬加辛.*腾蛇相缠.*丙加辛.*奇仪相合.*此方不可用.*不作通关.*门窗关不严.*红小豆.*未计入双宫通过数.*两宫相克/s
      );
      await page.click('.plan-directions input[value="1"]');
      await page.click("#pairRun");
      await page.click("#pairResult .pair-tabs button:nth-child(7)");
      await page.click(north + " summary");
      await page.select(north + " select", "没有对应物");
      A.match(await text(north), /不另找替代品.*保留门迫/);
      await page.select(north + " select", "固定设施");
      A.match(await text(north), /保留原状.*合支复核.*门迫仍在/);
      A.equal((await page.$$("#pairDetail [data-slot]")).length, 9);
      A.ok(
        await page.$eval("#pairResult", e => e.scrollWidth <= e.clientWidth + 1)
      );
      await page.click(
        "#pairResult .pair-tabs + .pair-tabs button:nth-child(6)"
      );
      A.match(await text("#pairDetail"), /顺转5宫.*日宫门迫/s);
      await page.click('.plan-directions input[value="1"]');
      await page.click("#manual > summary");
      await time("2026-10-01T07:48");
      await page.click("#manual > summary");
      await page.select("#planSpan", "12");
      for (const n of [3, 4])
        await page.click('.plan-directions input[value="' + n + '"]');
      await page.click("#planLife");
      await page.click("#planRun");
      A.match(
        await text("#planBoard"),
        /09:48.*阴遁2局.*顺转3宫.*正西休门.*西北生门.*腾蛇/s
      );
      A.ok(
        await page.$eval("#layoutPlan", e => e.scrollWidth <= e.clientWidth + 1)
      );
      A.match(await text("#planBoard"), /戊加丙.*青龙回首.*壬加庚.*太白擒蛇/s);
      await page.click("#planBoard button");
      await page.waitForSelector("#shift[open]");
      A.equal(await value("#time"), "2026-10-01T09:48");
      A.equal(await value("#shiftJu"), "2");
      A.equal(await page.$eval("#shiftSite", e => e.checked), false);
      A.match(
        await text("#shiftNote"),
        /逐时预选.*顺转3宫.*正西休门.*西北生门/s
      );
      await page.click("#shiftSite");
      A.ok(await page.$(panel + " .with-life:checked"));
      A.equal(await page.$(panel + " fieldset input:checked"), null);
      A.equal(await page.$(panel + " textarea"), null);
      for (const n of [4, 9, 7, 6]) await pick(n);
      const selected = panel + ' button[aria-pressed="true"]';
      A.match(await text(selected), /顺转3宫/);
      A.match(await text(panel + " [role=status]"), /与预选一致/);
      const oldChoice = await page.$(
        panel + ' .shift-list button[aria-pressed="false"]'
      );
      await page.type(secondNote, "现场记录");
      await pick(7);
      A.equal(await page.$(selected), null);
      A.equal(await page.$(panel + " textarea"), null);
      A.match(await text(panel + " [role=status]"), /与预选不同/);
      // 已取消西方，原列表的迟发操作不能改变新列表的状态说明。
      const mismatch = await text(panel + " [role=status]");
      await oldChoice.evaluate(e => e.click());
      A.equal(await text(panel + " [role=status]"), mismatch);
      await page.click(panel + " .shift-list button");
      A.match(await text(selected), /原位/);
      await pick(7);
      A.equal(await value(secondNote), "");
      await page.select("#shiftJu", "3");
      A.doesNotMatch(await text("#shiftNote"), /逐时预选/);
      await page.click("#shift > summary");
      await time("2037-10-23T09:49:37");
      await page.click("#manual > summary");
      await page.select("#planSpan", "1");
      for (const n of [4, 9, 7, 6]) {
        const sel = '.plan-directions input[value="' + n + '"]';
        if (!(await page.$(sel + ":checked"))) await page.click(sel);
      }
      await page.click("#planRun");
      const trial = await page.$$(".plan-list button");
      const turn = await page.$$eval(".plan-list button", ns =>
        ns.findIndex(e => /阴遁2局.*顺转3宫/.test(e.textContent))
      );
      A.ok(turn >= 0);
      await trial[turn].click();
      const opening = async v =>
        page.$eval(
          "#planOpening",
          (e, value) => {
            e.value = value;
            e.dispatchEvent(new Event("input", { bubbles: true }));
          },
          v
        );
      for (const [v, expected] of [
        ["", /完整/],
        ["2037-10-23T09:49:38", /交节/],
        ["2037-10-23T10:55", /时辰/],
      ]) {
        await opening(v);
        await page.click("#planBoard button");
        A.match(await text("#planBoard [role=alert]"), expected);
        await trial[turn].click();
        A.equal(await value("#planOpening"), v);
        A.match(await text("#planBoard [role=alert]"), expected);
        await page.click("#planBoard button");
        A.equal(await value("#time"), "2037-10-23T09:49:37");
        A.equal(await page.$("#shift[open]"), null);
      }
      A.match(
        await text("#planBoard"),
        /试排 2037-10-23 09:49:37.*同段复核 2037-10-23 08:55–09:49:38（不含结束时刻）/
      );
      await opening("2037-10-23T09:49:36");
      await trial[turn].press("Enter");
      A.equal(await value("#planOpening"), "2037-10-23T09:49:36");
      const oldUse = await page.$("#planBoard button");
      await trial[0].click();
      await oldUse.evaluate(e => e.click());
      A.equal(await page.$("#shift[open]"), null);
      await trial[turn].click();
      A.equal(await value("#planOpening"), "2037-10-23T09:49:37");
      await opening("2037-10-23T09:49:36");
      await page.click("#planBoard button");
      await page.waitForSelector("#shift[open]");
      A.equal(await value("#time"), "2037-10-23T09:49:36");
      A.match(
        await text("#shiftNote"),
        /选定开局 2037-10-23 09:49:36.*逐时预选.*试排 2037-10-23 09:49:37.*08:55–09:49:38.*顺转3宫/s
      );
      A.equal(await page.$("#shiftSite:checked"), null);
      await page.click("#shift > summary");
      // 同局两个转向，仅预选的西北休门须先解对宫壬刑。
      await time("2027-06-28T11:43:21");
      await page.click("#manual > summary");
      await page.click("#planLife");
      await page.click("#planRun");
      const turns = await page.$$(".plan-list button");
      const west = await page.$$eval(".plan-list button", ns =>
        ns.findIndex(e => /阴遁1局.*顺转4宫.*西北休门/.test(e.textContent))
      );
      A.ok(west >= 0);
      await turns[west].click();
      const squares = sel =>
        page.$$eval(sel + " [data-slot]", ns => ns.map(n => n.textContent));
      const originalSquares = await squares("#planBoard");
      A.equal(originalSquares.length, 9);
      await page.click("#planBoard button");
      await page.click("#shiftSite");
      await pick(7);
      A.equal(await page.$(selected), null);
      A.equal(await page.$(panel + " textarea"), null);
      await pick(6);
      A.match(await text(selected), /顺转4宫.*西北休门/);
      A.deepEqual(await squares(panel), originalSquares);
      A.match(await text(panel + " .opposite-check"), /东南.*先解壬击刑/);
      A.equal(await page.$(panel + " textarea"), null);
      await page.click(panel + " .opposite-check + label input");
      A.ok(await page.$(panel + " textarea"));
      await pick(6);
      A.equal(await page.$(panel + " textarea"), null);
      await pick(6);
      A.equal(await page.$(panel + " textarea"), null);
      await page.click("#shift > summary");
      await time("2027-01-01T18:00");
      const original = await text("main aside .grid");
      await page.click("#manual > summary");
      A.equal(
        await page.$$eval("#manual select", nodes =>
          nodes.map(n => n.id).join()
        ),
        "manualJu,planSpan"
      );
      A.match(await text("#manualBasis"), /阳遁7局/);
      await page.select("#manualJu", "8");
      A.equal(
        await page.$$eval("#manualResult [data-slot]", nodes => nodes.length),
        18
      );
      A.equal(
        await page.$$eval("#manualResult [data-outer]", nodes => nodes.length),
        16
      );
      const grids = await page.$$eval(".replay-grid", els =>
        els.map(e => e.textContent)
      );
      A.notEqual(grids[0], grids[1]);
      A.match(await text("#manualResult"), /原局　阳遁7局.*自选局　阳遁8局/s);
      A.equal(await text("main aside .grid"), original);
      A.deepEqual(
        await page.$$eval(
          "body,nav button,#manual,.replay-sheet,.replay-grid,[data-slot]",
          nodes =>
            nodes
              .filter(
                el => el.clientWidth && el.scrollWidth > el.clientWidth + 2
              )
              .map(n => n.className)
        ),
        []
      );
      await page.click("#useManual");
      await page.waitForSelector("#shift[open]");
      A.equal(await value("#shiftJu"), "8");
      A.equal(await text("#shiftBoard .replay-grid"), grids[1]);
      await empty();
      await page.click("#shiftSite");
      await page.click("#shiftGood");
      await page.click("#shiftRun");
      A.match(await text("#shiftResult"), /顺转4宫.*正北/s);
      await page.type(".shift-place textarea", "现场核对");
      await page.select("#shiftJu", "1");
      await empty();
      A.match(await text("#shiftNote"), /自选局.*阳遁1局/);
      await page.click("#election > summary");
      await page.waitForSelector("#shift:not([open])");
      A.equal(await value("#shiftJu"), "");
      A.equal(await value("#electTopic"), "guide");
      await page.click("#electRun");
      // 一月重筛后，前十一天无合格时段，不能沿用旧表和打印入口。
      const guide = "#electOutput .guide-times";
      A.equal(await text("#electOutput"), "这段时间暂无可列的吉日吉时");
      A.equal(await page.$("#guidePrint"), null);
      await page.$eval("#electDays", el => {
        el.value = "19";
        el.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await page.click("#electRun");
      A.ok(await page.$("#guidePrint"));
      A.deepEqual(
        await page.$$eval(guide + " tbody tr", rows =>
          rows.map(row => [...row.cells].map(c => c.textContent))
        ),
        [
          ["2027 年 1 月 13 日", "20:55–22:55 六吉·玉堂 修造慎用"],
          ["2027 年 1 月 17 日", "12:55–14:55 六吉·玉堂"],
        ]
      );
      A.equal(
        await page.$("#electOutput svg,#electDetail,#electOutput [data-n]"),
        null
      );
      A.ok(
        await page.$eval(
          "#electOutput",
          el => el.scrollWidth <= el.clientWidth + 1
        )
      );
      await page.select("#electTopic", "work");
      A.equal(await page.$("#guidePrint"), null);
      await page.click("#electRun");
      // 两段仅适用于经营，不能借给工作。十三日午后辛击刑仍须排除。
      A.equal(await text("#electCount"), "按本次取法，暂无可推荐的吉时");
      A.doesNotMatch(await text("#electMatches"), /2027-01-/);
      await page.select("#electTopic", "business");
      await page.click("#electRun");
      A.equal(await text("#electCount"), "吉时与吉方 · 2 项");
      A.match(
        await text("#electMatches"),
        /2027-01-13.*20:55.*正西.*2027-01-17.*12:55.*东北/s
      );
      await page.click("#election > summary");
      await time("2026-07-05T09:30");
      await page.click("#manual > summary");
      await page.select("#manualJu", "1");
      A.match(await text("#manualResult"), /阴遁.*自选局　阴遁1局/s);
      await page.click("#manualReset");
      A.equal(await text("#manualResult"), "");
      for (const m of ["chaibu", "zhirun"]) {
        await page.click("#" + m);
        await page.select("#manualJu", "9");
        A.match(await text("#manualResult"), /阴遁9局/);
        A.equal(await page.$("#manualResult [data-outer]"), null);
        A.doesNotMatch(await text("#manualResult"), /暗干伏吟/);
        A.ok(await page.$eval("#useManual", n => n.hidden));
      }
      await page.click("#yinpan");
      A.equal(await text("#manualResult"), "");
      await page.click("#manual > summary");
      await time("2026-01-01T03:00");
      await page.click("#job");
      A.match(await text('main [data-source="周3"]'), /动|消息/);
      await page.click("#lifeMode");
      await page.click("#natalExample");
      A.ok(await page.$('.year-guidance [data-source="马5"]'));
      for (const method of ["yinpan", "zhirun", "chaibu"]) {
        await page.click("#" + method);
        A.match(await text("main"), /生时原盘固定，不转宫、不自选局/);
        A.equal(
          await page.$("#manual:not([hidden]),#shift:not([hidden])"),
          null
        );
        A.equal(await text("#manualResult"), "");
      }
      await page.click("#chaibu");
      A.equal(await page.$("main [data-source]"), null);
      console.log(
        width,
        "锁遁九宫、转现场、重置、择吉隔离、三法和分源切换通过"
      );
    }
    A.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})();
