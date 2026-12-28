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
    const trace = async (expected, health = false) => {
      const button = await p.$("#palaceTrace > summary");
      await button.click();
      const text = await button.evaluate(n => n.parentElement.innerText);
      A.doesNotMatch(text, /W21 ¶356|2081这里/);
      if (health) {
        A.match(text, /仅核对既往记录.*天. → 地./s);
        A.doesNotMatch(await txt("#palaceTrace"), /后续|地. → 天./);
      } else {
        A.match(
          await txt("#palaceTrace .trace-notes"),
          /W21 ¶356 的原例以日干看本人/
        );
        A.match(text, /^翻宫 · 从.看后续/);
        A.match(text, /地. → 天./);
        A.doesNotMatch(text, /天. → 地./);
        A.equal(
          await p.$eval("#palaceTrace .trace-past", el => el.open),
          false
        );
      }
      A.match(text, expected);
    };
    const reviewPast = () => p.click("#palaceTrace .trace-past > summary");
    const moves = "#palaceTrace [data-trace]";
    const verifyPath = async numbers => {
      const buttons = await p.$$(moves);
      A.deepEqual(
        await p.$$eval(moves, list => list.map(el => Number(el.dataset.trace))),
        numbers
      );
      for (const [i, button] of buttons.entries()) {
        await button.click();
        A.equal(
          await p.$eval(".grid .current", n => Number(n.dataset.palace)),
          numbers[i]
        );
        A.equal(
          await p.$eval(".grid .current", n => n === document.activeElement),
          true
        );
      }
      A.ok(
        await p.$eval(
          "#palaceTrace",
          el => el.scrollWidth <= el.clientWidth + 1
        )
      );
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
      // W24 ¶1951、W32 ¶1837 的乙未日。W09 ¶2082 写作十七日，翻向以 ¶2111 为准。
      await set("#time", "2005-05-11T09:35");
      await trace(/地丙 → 天丙，到艮八宫/);
      await reviewPast();
      A.match(
        await txt("#palaceTrace"),
        /地丙 → 天丙，到艮八宫.*天乙 → 地乙，到坤二宫/s
      );
      await verifyPath([4, 8, 6, 2, 2, 6, 8]);
      const oldMove = await p.$(moves);
      await set("#time", "2006-08-21T07:17");
      await trace(
        /在场，按王氏深挖。伏吟近转参看巽四宫.*地壬 → 天壬，仍在坤二宫.*地己 → 天己，仍在坤二宫/s
      );
      await reviewPast();
      await verifyPath([2, 4, 2, 2, 2]);
      await oldMove.evaluate(el => el.click());
      A.equal(await p.$eval(".grid .current", n => n.dataset.palace), "2");
      A.match(
        await txt("#palaceTrace"),
        /星门全伏吟。前因和后续每条路的第一步都回到坤二宫/
      );
      await set("#time", "2024-01-05T04:10:30");
      await trace(/伏吟近转参看艮八宫.*原宫不空，参看宫在原图标空，只转一次/);
      A.match(await txt(".lead"), /艮八宫庚击刑/);
      A.doesNotMatch(await txt(".lead"), /艮八宫空亡/);
      await set("#time", "2021-01-01T08:08");
      await trace(/只有星伏吟。前因和后续每条路的第一步都回到离九宫/);
      await set("#time", "2021-01-01T18:08");
      await trace(/只有门伏吟。同干能翻到别宫.*地辛 → 天辛，到乾六宫/s);
      A.doesNotMatch(await txt("#palaceTrace"), /每条路的第一步都回到/);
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
        await trace(
          /本次追溯儿子，原宫为坤二宫。.*从丁原宫出发/s,
          topic === "health"
        );
        A.match(
          await txt("#palaceTrace"),
          /儿子在场，按王氏深挖。近空参看巽四宫.*不据此分过去和未来。翻宫仍从原宫起/
        );
        if (["rank", "job", "love"].includes(topic)) {
          await p.click("#timingResult .when-period");
          A.equal(await p.$eval(".grid .current", e => e.dataset.palace), "2");
        }
      }
      await p.select("#targetHere", "away");
      A.match(
        await txt("#palaceTrace"),
        /儿子不在场，按王氏飘移。远空参看坎一宫.*翻宫仍从原宫起/
      );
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
      A.equal(await p.$eval("#auxVal", e => e.value), "8");
      A.match(await txt("#auxResult"), /儿子在场.*不按名单编号/);
      A.doesNotMatch(await txt("#auxResult"), /第8位|艮八宫/);
      await p.select("#targetHere", "away");
      A.match(await txt("#auxResult"), /第8位.*艮八宫/);
      await p.select("#target", "self");
      await cleared();
      await set("#auxVal", "7");
      await p.select("#relation", "peer");
      await cleared();
      await set("#auxVal", "6");
      await p.select("#kind", "number");
      await cleared();
      await p.click("#money");
      await p.select("#relation", "ordinary");
      await p.select("#moneyMode", "loan");
      A.match(await txt("#palaceTrace"), /借贷另查值符、值使原宫/);
      await p.click("#lifeMode");
      A.equal(await p.$("#palaceTrace"), null);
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
