const { launch } = require("puppeteer");
const { pathToFileURL } = require("node:url");
const A = require("node:assert/strict");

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
    await p.setOfflineMode(true);
    const text = s => p.$eval(s, el => el.textContent);
    const hidden = s => p.$eval(s, el => el.hidden);
    const set = (s, v) =>
      p.$eval(
        s,
        (el, v) => {
          el.value = v;
          el.dispatchEvent(new Event("input", { bubbles: true }));
        },
        v
      );
    const open = async s => {
      if (!(await p.$eval(s, el => el.open))) await p.click(s + " > summary");
    };
    async function health(mode) {
      A.equal(await text("#error"), "");
      const trace = await text("#palaceTrace");
      A.match(trace, /仅核对既往记录.*天盘找地盘同干/s);
      A.doesNotMatch(trace, /后续|地. → 天.|地盘有..两干|前因/);
      A.match(await text("#roles .route"), mode);
      A.match(await text(".lead"), /不能用来诊断或排除疾病.*不要等待排盘结果/s);
      A.doesNotMatch(await text(".lead"), /白忙一场|借出款回收|投资复盘/);
      A.equal((await p.$$("main .grid [data-slot]")).length, 9);
      A.equal(
        await p.$("#timing, #timingResult, #electMatches, #guidePrint"),
        null
      );
      for (const s of ["#shift", "#election", "#useManual", "#layoutPlan"])
        A.equal(await hidden(s), true, s);
      for (const s of [
        "#shiftBoard",
        "#siteLayout",
        "#shiftResult",
        "#electOutput",
      ])
        A.equal(await text(s), "", s);
    }
    await p.goto(
      pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
    );
    await p.click("#yinpan");
    await p.click("#job");
    await set("#time", "2027-08-19T23:10");
    await open("#election");
    await p.select("#electTopic", "work");
    await set("#electDays", "2");
    await p.click("#electRun");
    // 次日零时为天刑。旧的西北候选剔除，再用同方同事项进入健康题。
    A.equal(await p.$("#electMatches button[data-n='6']"), null);
    await set("#time", "2027-03-28T14:55");
    await p.click("#electRun");
    A.equal(await p.$("#electMatches button[data-n='6']"), null);
    await set("#time", "2027-03-30T10:55");
    await p.click("#electRun");
    await p.click("#electMatches button[data-n='6']");
    A.match(await text("#electDetail"), /向上级汇报/);
    await p.click("#health");
    await health(/面测/);
    // 已打开过的控件不能借用上次的问事状态。
    await p.$eval("#electRun", el => el.click());
    A.equal(await text("#electOutput"), "");
    await p.click("#job");
    A.equal(await hidden("#election"), false);
    await open("#election");
    await p.click("#electRun");
    A.match(await text("#electDetail"), /向上级汇报/);

    // 自选局可对照原盘。现场核物、试转和上一次的勾选都不能带进健康题。
    await set("#time", "2007-02-07T04:16");
    const choose = async () => {
      await open("#manual");
      await p.select("#manualJu", "1");
      A.equal((await p.$$("#manualResult .replay-sheet")).length, 2);
    };
    await choose();
    await p.click("#useManual");
    await p.click("#shiftSite");
    await p.click('.site-directions input[value="7"]');
    A.ok(await p.$("#siteLayout .site-options button"));
    await p.click("#health");
    await health(/面测/);
    await choose();
    await p.$eval("#useManual", el => el.click());
    await health(/面测/);
    await p.click("#job");
    await choose();
    A.equal(await hidden("#useManual"), false);
    await p.click("#useManual");
    A.equal(await p.$eval("#shiftSite", el => el.checked), false);
    await p.click("#shiftSite");
    A.equal(await p.$("#siteLayout input:checked"), null);

    await p.click("#health");
    await set("#time", "2007-02-26T18:16");
    for (const method of ["yinpan", "zhirun", "chaibu"]) {
      await p.click("#" + method);
      await p.select("#relation", "ordinary");
      await p.click("input[name=presence][value=here]");
      await health(/面测/);
      await p.click("input[name=presence][value=away]");
      await health(/遥测/);
      await p.select("#target", "mother");
      await p.select("#anchor", "female");
      await p.select("#targetHere", "away");
      await health(/遥测.*母亲/);
      A.match(await text(".lead"), /经同意/);
      await p.select("#target", "self");
      await p.select("#relation", "solo");
      await health(/自占/);
    }
    A.deepEqual(errors, []);
    console.log(
      "健康问事三法、本人面测遥测自占、亲属代问、择吉及自选布局切换通过"
    );
  } finally {
    await browser.close();
  }
})();
