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
    const p = await browser.newPage(),
      errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.setOfflineMode(true);
    const set = (s, v) =>
      p.$eval(
        s,
        (n, v) => {
          n.value = v;
          n.dispatchEvent(new Event("input", { bubbles: true }));
        },
        v
      );
    const txt = s => p.$eval(s, n => n.textContent);
    const trace = async expected => {
      const list = await p.$$("article > details > summary");
      const summary = await Promise.all(
        list.map(n => n.evaluate(el => el.textContent))
      );
      const button = list[summary.findIndex(v => v.includes("看前因与后续"))];
      await button.click();
      const text = await button.evaluate(n => n.parentElement.innerText);
      A.match(text, /W21 ¶356 的原例以日干看本人/);
      A.match(text, expected);
    };
    const cleared = async () => {
      A.equal(await p.$eval("#auxVal", e => e.value), "");
      A.equal(await txt("#auxResult"), "");
    };
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 930 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.click("#yinpan");
      await p.click("#rank");
      await set("#time", "2021-01-13T04:08");
      await p.select("#target", "spouse");
      await p.select("#targetHere", "away");
      A.match(await txt(".lead"), /配偶由日干辛取合干丙，原在乾六宫/);
      await trace(/本次追溯配偶，原宫为乾六宫。.*从丙原宫出发/s);
      await p.click("input[name=presence][value=away]");
      await p.select("#targetHere", "here");
      A.match(await txt(".lead"), /配偶由月干己取合干甲随值符，原在坎一宫/);
      await trace(/本次追溯配偶，原宫为坎一宫。.*从甲原宫出发/s);
      await set("#time", "2023-01-02T20:08");
      await p.select("#target", "son");
      await p.select("#anchor", "female");
      await p.select("#targetHere", "here");
      A.match(
        await txt("#roles"),
        /儿子在场.*近空.*坤二宫 → 巽四宫.*来问者不在场.*远空.*离九宫 → 震三宫/s
      );
      A.match(await txt(".lead"), /儿子由时干丙换取丁，原在坤二宫/);
      for (const topic of [
        "rank",
        "job",
        "love",
        "money",
        "goods",
        "study",
        "sport",
        "health",
        "space",
      ]) {
        if (topic !== "rank") await p.click("#" + topic);
        await trace(/本次追溯儿子，原宫为坤二宫。.*从丁原宫出发/s);
        if (["rank", "job", "love"].includes(topic)) {
          await p.click("#timingResult .when-period");
          A.equal(await p.$eval(".grid .current", e => e.dataset.palace), "2");
        }
      }
      await p.select("#targetHere", "away");
      await p.click("#auxBox > summary");
      await p.select("#kind", "index");
      A.match(await txt("#auxValueLabel"), /名单编号/);
      A.match(await txt("#auxWho"), /儿子.*多人不在场.*名单/);
      await set("#auxVal", "10");
      A.match(await txt("#auxResult"), /超出九宫不按报数取余/);
      A.doesNotMatch(await txt("#auxResult"), /座位|坎一/);
      await set("#auxVal", "8");
      A.match(await txt("#auxResult"), /第8位.*艮八宫/);
      await p.select("#targetHere", "here");
      A.match(await txt("#auxResult"), /第8位.*艮八宫/);
      await p.select("#target", "self");
      await cleared();
      await set("#auxVal", "7");
      await p.select("#relation", "peer");
      await cleared();
      await set("#auxVal", "6");
      await p.select("#kind", "number");
      await cleared();
      A.deepEqual(errors, []);
      console.log(
        width,
        "九题角色追溯、面遥合干与换干、原宫回跳及名单编号通过"
      );
    }
  } finally {
    await browser.close();
  }
})();
