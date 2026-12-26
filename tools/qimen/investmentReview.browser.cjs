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
      A.equal(await p.$("#investmentReview"), null);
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
      await p.select("#moneyMode", "investment");
      for (const [date, fund, door, pair, flag] of [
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
          /资本看天盘戊|投资提醒取自实务口授/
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
