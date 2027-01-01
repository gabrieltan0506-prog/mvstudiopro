const { launch } = require("puppeteer");
const { pathToFileURL } = require("node:url");
const A = require("node:assert/strict");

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
        errors.push(r.url().slice(0, 60));
    });
    const set = (id, v) =>
      p.$eval(
        "#" + id,
        (n, v) => {
          n.value = v;
          n.dispatchEvent(new Event("input"));
        },
        v
      );
    const text = s => p.$eval(s, n => n.textContent);
    const risk = /破财风险偏高/;
    const absent = async () => {
      A.equal(
        await p.$("#investmentReview, #repaymentReview, #repaymentPillars"),
        null
      );
      A.doesNotMatch(await text("main"), risk);
    };
    const check = async (fund, door, pair, flag) => {
      A.equal(await text("#error"), "");
      A.equal(await p.$("#openingCase,#loanReview,#timing"), null);
      A.equal(await p.$eval("#election", n => n.hidden), true);
      const lead = await text(".lead");
      A.ok(lead.includes(pair), lead);
      A.equal(risk.test(lead), flag, lead);
      if (!flag) A.match(lead, /不能据此推定盈利/);
      A.equal((await p.$$(".lead .review-board [data-slot]")).length, 9);
      const buttons = await p.$$("#investmentReview button");
      A.equal(buttons.length, 2);
      for (const [i, n] of [fund, door].entries()) {
        const label = await buttons[i].evaluate(el => el.textContent);
        A.ok(label.startsWith(["资金", "生门"][i] + " · "));
        await buttons[i].click();
        A.equal(
          await p.$eval(
            ".grid [data-palace][aria-current=true]",
            el => +el.dataset.palace
          ),
          n
        );
        A.ok((await text("#palaceInfo")).includes(label.split(" · ")[1]));
      }
      A.deepEqual(
        await p.$$eval(
          "body,.lead,#investmentReview,#investmentReview button",
          els =>
            els
              .filter(n => n.scrollWidth > n.clientWidth + 1)
              .map(n => n.id || n.tagName)
        ),
        []
      );
    };
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 920 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.click("#yinpan");
      await p.click("#money");
      const panel = "#paymentRecord.trade-record";
      const inputs = panel + " input:is([type=date],[type=time])";
      const record = async (i, v) =>
        p.$$eval(
          inputs,
          (els, i, v) => {
            els[i].value = v;
            els[i].dispatchEvent(new Event("input", { bubbles: true }));
          },
          i,
          v
        );
      await p.select("#moneyMode", "business");
      await set("time", "2022-02-01T16:02");
      await p.click(panel + " summary");
      A.match(await text(panel), /资金与生门相对/);
      const fixed = await text(".grid");
      await record(0, "2024-02-04");
      A.match(
        await text(panel),
        /没有实收记录.*立春.*前.*癸卯.*甲辰.*乙丑.*丙寅.*22:55 前.*22:55 起/s
      );
      A.match(await text(panel), /资金对宫、生门同宫/);
      A.doesNotMatch(await text(panel), /时支/);
      await record(1, "16:27");
      A.match(await text(panel), /癸卯.*甲辰.*时支 庚申/s);
      await record(4, "2024-02-05");
      A.match(await text(panel), /收入不等于利润/);
      A.equal((await p.$$(panel + " [data-slot]")).length, 18);
      A.equal(await text(".grid"), fixed);
      A.deepEqual(
        await p.$$eval(
          "body,.trade-record,.trade-record .review-board,.trade-record input,.trade-record [data-slot]",
          els =>
            els
              .filter(e => e.scrollWidth > e.clientWidth + 1)
              .map(e => e.tagName)
        ),
        []
      );
      if (width === 320 && process.argv[3])
        await (
          await p.$(panel + " section")
        ).screenshot({ path: process.argv[3] + "/receipt320.png" });
      await p.emulateMediaType("print");
      A.equal(await p.$eval(panel, e => getComputedStyle(e).display), "none");
      await p.emulateMediaType("screen");
      await record(4, "2099-12-31");
      A.match(await text(panel), /尚未发生/);
      A.equal(await p.$(panel + " [data-slot]"), null);
      await p.select("#moneyMode", "investment");
      A.ok(
        await p.$$eval(
          inputs,
          els => els.length === 6 && els.every(e => !e.value)
        )
      );
      await set("time", "2022-02-01T08:02");
      await p.click(panel + " summary");
      await record(2, "2024-02-04");
      A.match(await text(panel), /共用一宫.*不能把结算计作本金收回/s);
      await record(4, "2024-02-05");
      A.match(await text(panel), /本金与收益另核/);
      await p.click(panel + " button");
      A.equal(await p.$(panel + " section"), null);
      await record(0, "2024-02-04");
      await set("time", "2022-02-01T04:02");
      A.ok(
        await p.$$eval(
          inputs,
          els => els.length === 6 && els.every(e => !e.value)
        )
      );
      await p.click("#chaibu");
      A.equal(await p.$(panel), null);
      await p.click("#yinpan");
      await p.select("#moneyMode", "transfer");
      A.equal(await p.$("#paymentRecord"), null);
      await set("time", "2031-05-03T14:00");
      A.equal((await p.$$("#transferReview [data-slot]")).length, 9);
      A.match(
        await text("main"),
        /酒店转让另从正财宫.*一盘多测不按提问次数翻宫.*多批货物先编号/s
      );
      A.match(await text("#transferReview"), /第2步.*四害.*不以吉论/);
      A.equal(await p.$("#timing,#openingCase,#loanReview"), null);
      const turns = await p.$$("#transferReview button");
      A.equal(turns.length, 4);
      for (const [i, n] of [9, 1, 8, 3].entries()) {
        await turns[i].click();
        A.equal(
          await p.$eval(".grid [aria-current=true]", el => +el.dataset.palace),
          n
        );
      }
      await set("time", "2031-05-02T04:00");
      A.match(await text("#transferReview"), /第1路.*第2路/s);
      A.ok(
        await p.$eval(
          "#transferReview",
          el => el.scrollWidth <= el.clientWidth + 1
        )
      );
      await p.click("input[name=presence][value=away]");
      A.equal(await p.$("#transferReview"), null);
      await p.click("input[name=presence][value=here]");
      await p.select("#moneyMode", "investment");
      A.equal(await p.$("#transferReview"), null);
      for (const [date, fund, door, pair, flag] of [
        ["07-01T08:17", 6, 6, "值符飞宫", true],
        ["02-24T02:17", 4, 9, "天乙伏宫", true],
        ["01-01T00:17", 1, 1, "青龙折足", true],
        ["06-29T08:17", 8, 4, "丙加庚", true],
        ["01-04T18:17", 6, 8, "庚加丙", false],
        ["01-05T10:17", 2, 6, "辛加乙", false],
        ["03-09T22:17", 7, 9, "癸加辛", false],
        ["01-02T16:17", 6, 4, "癸加丁", false],
        ["09-25T02:17", 6, 6, "辛加乙", false],
        ["02-06T10:17", 6, 4, "乙加辛", true],
      ]) {
        await set("time", "2032-" + date);
        await check(fund, door, pair, flag);
        if (date === "09-25T02:17") {
          const name = await p.$eval(".grid button:focus", el =>
            el.getAttribute("aria-label")
          );
          A.match(
            name,
            /乾六宫，西北，值符，天禽，空亡，天芮，天盘主干辛，寄干戊，生门，地盘主干乙/
          );
        }
      }
      A.match(await text(".lead"), /兼见云遁/);
      await p.click("input[name=presence][value=away]");
      await check(6, 4, "乙加辛", true);
      await p.select("#target", "spouse");
      await check(6, 4, "乙加辛", true);
      await p.select("#targetHere", "");
      await absent();
      A.match(await text("#error"), /是否在场/);
      for (const v of ["away", "here"]) {
        await p.select("#targetHere", v);
        await check(6, 4, "乙加辛", true);
      }
      await p.select("#target", "self");
      await p.click("input[name=presence][value=here]");
      for (const m of ["zhirun", "chaibu"]) {
        await p.click("#" + m);
        await absent();
        A.doesNotMatch(
          await text("main article"),
          /资本看天盘戊|按实务口授|两宫主干/
        );
        A.match(await text(".lead"), /不套用阴盘投资取法/);
      }
      await p.click("#yinpan");
      await check(6, 4, "乙加辛", true);
      await p.click("#goods");
      await absent();
      await p.click("#money");
      for (const [m, selector] of [
        ["loan", "#loanReview"],
        ["business", "#openingCase"],
      ]) {
        await p.select("#moneyMode", m);
        await absent();
        A.ok(await p.$(selector));
        await p.select("#moneyMode", "investment");
        await check(6, 4, "乙加辛", true);
      }
      await p.select("#moneyMode", "repayment");
      await set("time", "2026-10-01T20:23:46");
      A.match(await text(".lead"), /天乙生值符.*天乙临腾蛇.*催收可能受阻/);
      A.doesNotMatch(await text("#repaymentPillars"), /催收可能受阻/);
      await set("time", "2026-10-07T06:23:46");
      A.match(await text(".lead"), /天乙克值符/);
      A.doesNotMatch(await text("main"), /催收可能受阻/);
      await set("time", "2026-11-03T20:23:46");
      A.match(await text(".lead"), /天乙生值符.*天乙临玄武.*催收可能受阻/);
      A.ok(await p.$eval(".lead", n => n.scrollWidth <= n.clientWidth + 1));
      await p.click("#chaibu");
      await absent();
      A.doesNotMatch(await text("main"), /催收可能受阻/);
      await p.click("#yinpan");
      A.match(await text(".lead"), /天乙临玄武.*催收可能受阻/);
      await p.select("#moneyMode", "loan");
      await absent();
      A.doesNotMatch(await text("main"), /催收可能受阻/);
      await p.select("#moneyMode", "repayment");
      for (const [date, lender, debtor, description] of [
        ["09-02T00:17", 1, 6, /债主在坎一宫.*天乙伏宫.*本金可能被占住/],
        ["01-04T12:17", 9, 3, /债主在离九宫.*值符飞宫.*周转可能受阻/],
        ["07-23T04:17", 9, 6, /欠款人在乾六宫.*青龙折足/],
        ["01-02T02:17", 3, 3, /债主、欠款人在震三宫/],
      ]) {
        await set("time", "2032-" + date);
        A.match(await text(".lead"), description);
        A.equal(
          await p.$("#loanReview,#investmentReview,#openingCase,#timing"),
          null
        );
        A.equal(await p.$eval("#election", el => el.hidden), true);
        const buttons = await p.$$("#repaymentReview button");
        A.equal(buttons.length, 2);
        for (const [i, n] of [lender, debtor].entries()) {
          await buttons[i].click();
          A.equal(
            await p.$eval(".grid button:focus", b => +b.dataset.palace),
            n
          );
        }
      }
      await set("time", "2032-02-08T10:17");
      await p.click("#repaymentPillars summary");
      A.match(
        await text("#repaymentPillars"),
        /月干落空.*月干宫克日干宫且临白虎.*实际到账/
      );
      A.equal((await p.$$("#repaymentPillars [data-slot]")).length, 9);
      await set("time", "2032-01-05T08:17");
      await p.click("#repaymentPillars summary");
      A.match(await text("#repaymentPillars .review-key"), /日干、月干、时干/);
      A.ok(
        await p.$eval(
          "#repaymentPillars",
          n => n.scrollWidth <= n.clientWidth + 1
        )
      );
      await p.click("input[name=presence][value=away]");
      A.equal(await p.$("#repaymentPillars"), null);
      await p.click("input[name=presence][value=here]");
      await p.select("#target", "spouse");
      A.equal(await p.$("#repaymentPillars"), null);
      await p.select("#target", "self");
      A.ok(await p.$("#repaymentPillars"));
      for (const m of ["zhirun", "chaibu"]) {
        await p.click("#" + m);
        await absent();
        A.doesNotMatch(await text("main article"), /两宫主干|欠款人取天乙/);
      }
      await p.click("#yinpan");
      await p.select("#moneyMode", "loan");
      await absent();
      A.match(await text(".lead"), /借款复盘/);
      await p.click("#job");
      await set("time", "2027-04-17T17:31");
      A.match(await text(".lead"), /全反吟.*白忙一场/);
      await set("time", "2027-04-01T01:31");
      A.doesNotMatch(await text(".lead"), /白忙一场/);
      await set("time", "2026-01-01T16:00");
      A.match(await text(".lead"), /全伏吟.*白忙一场.*天显时/);
      await p.click("#money");
      await set("time", "2032-02-06T10:17");
      await set("moneyMode", "legacy");
      await absent();
      A.match(await text("#error"), /核对问事选项/);
      await p.select("#moneyMode", "investment");
      await check(6, 4, "乙加辛", true);
      A.deepEqual(errors, []);
      console.log("investment OK", width);
    }
  } finally {
    await b.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
