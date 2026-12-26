const { launch } = require("puppeteer"),
  { pathToFileURL } = require("node:url"),
  A = require("node:assert/strict");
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
    const t = sel => p.$eval(sel, n => n.textContent);
    const set = (id, value) =>
      p.$eval(
        id,
        (e, v) => {
          e.value = v;
          e.dispatchEvent(new Event("input"));
        },
        value
      );
    async function check(method, n) {
      await p.click("#" + method);
      A.equal(await t("#error"), "");
      A.match(await t("aside .line"), new RegExp("阳遁" + n + "局"));
      A.equal(
        await p.$eval("#" + method, n => n.getAttribute("aria-pressed")),
        "true"
      );
      const cells = await p.$$eval(".grid [data-palace]", items =>
        items.map(x => x.innerText)
      );
      A.equal(cells.length, 8);
      return cells.join("");
    }
    async function verify() {
      const boards = new Set();
      for (const [id, n] of [
        ["yinpan", 8],
        ["zhirun", 6],
        ["chaibu", 2],
      ])
        boards.add(await check(id, n));
      A.equal(boards.size, 3);
    }
    const fit = async () =>
      A.deepEqual(
        await p.evaluate(() =>
          [
            ...document.querySelectorAll(
              "body,main,header,.grid,.cell,.switch,#roles,.choice,#settings,.period,.wrap"
            ),
          ]
            .filter(el => el.offsetWidth && el.scrollWidth > el.clientWidth + 1)
            .map(el => el.className || el.id || el.tagName)
        ),
        []
      );
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 920 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.click("#compare");
      await verify();
      await fit();
      await p.click("#yinpan");
      await set("#time", "2006-03-17T20:45");
      await p.click("#rank");
      await p.click("#timing summary");
      A.match(await t("#timing"), /岗位与平台.*坤二宫.*未、申.*丑、寅/);
      A.match(await t("article"), /岗位原宫坤二见马星/);
      await fit();
      await p.click("#chaibu");
      A.equal(await p.$("#timing"), null);
      await p.click("#yinpan");
      await p.click("#dictionary summary");
      await set("#search", "天蓬");
      A.match(await t("#symbolList"), /天蓬/);
      await set("#search", "");
      await p.select("#group", "天干");
      A.equal(await p.$$eval("#symbolList .entry", x => x.length), 10);
      await p.click("#dictionary summary");
      await p.click("#auxBox summary");
      await set("#auxVal", "戊午");
      A.match(await t("#auxResult"), /戊午/);
      await p.select("#kind", "number");
      await set("#auxVal", "12");
      A(await t("#auxResult"));
      await p.click("#auxBox summary");
      await p.click("#space");
      A.match(await t("article"), /未指定可见座位/);
      await p.select("#seat", "左后");
      A.match(await t("article"), /左后/);
      await p.click("#sport");
      A.equal(await t("#error"), "");
      await p.click("#study");
      await p.select("#target", "spouse");
      A.match(await t("#error"), /是否在场/);
      await p.select("#targetHere", "away");
      await p.click("#auxBox summary");
      A.equal(await p.$eval("#auxVal", el => el.value), "");
      await p.select("#kind", "seat");
      A.match(await t("#auxResult"), /配偶不在场/);
      await p.select("#targetHere", "here");
      await p.select("#auxSeat", "左前");
      A.match(await t("#auxResult"), /巽四/);
      await p.select("#targetHere", "away");
      await p.click("#auxBox summary");
      await p.click("#love");
      A(await p.$eval("#partner", el => el.hidden));
      A(await p.$eval("#anchorLabel", el => el.hidden));
      A.match(await t("#roles"), /原日干/);
      await p.click("input[name=presence][value=away]");
      await p.click("#job");
      A.match(await t("#roles"), /原月干/);
      await fit();
      await p.click("input[name=presence][value=here]");
      await p.click("#study");
      await p.select("#target", "son");
      A(await t("#error"));
      A.equal(await t("main"), "");
      await p.select("#anchor", "female");
      await p.select("#targetHere", "away");
      await p.select("#studyMode", "exam");
      A.equal(await t("#error"), "");
      A.match(await t("main"), /儿子/);
      await fit();
      await p.select("#target", "self");
      await p.select("#relation", "solo");
      A.match(await t("#readerRole"), /不另定位/);
      await p.select("#relation", "ordinary");
      await p.click("#goods");
      await p.select("#trade", "competition");
      A.match(await t("article"), /竞争|两家/);
      await p.click("#job");
      await p.select("#industry", "property");
      await p.click('[data-palace="4"]');
      A.match(await t("#palaceInfo"), /巽四/);
      await p.click("#lifeMode");
      A.equal(await t("main"), "");
      await p.click("#lifeCompare");
      await verify();
      await fit();
      await p.click("#natalExample");
      A.match(await t("aside"), /阳遁4局/);
      A.equal(await p.$$eval(".period", xs => xs.length), 5);
      A.match(await t("article"), /日干壬在震三宫/);
      await fit();
      if (process.env.QIMEN_PREVIEW) {
        await p.evaluate(() => window.scrollTo(0, 0));
        await p.screenshot({
          path: process.env.QIMEN_PREVIEW + "/natal-" + width + ".png",
        });
      }
      await set("#birthday", "2024-02-07T12:00");
      A.match(await t("aside"), /阳遁6局/);
      await set("#birthday", "2025-02-01T12:00");
      A.match(await t("aside"), /阳遁9局/);
      await set("#birthday", "2024-12-22T18:00");
      await p.click("#zhirun");
      A.match(await t("aside"), /闰大雪下元/);
      await p.click("#chaibu");
      A.match(await t("aside"), /冬至下元/);
      await p.select("#solar", "true");
      A(await t("#error"));
      await set("#longitude", "87.6");
      A.match(await t("article"), /真太阳时/);
      await p.click("#clear");
      A.equal(await t("main"), "");
      await p.click("#askMode");
      A.equal(await t("#error"), "");
      await fit();
      console.log(
        width,
        "问事和生时三法、亲属、词典、方位、年命、交节、闰节、真太阳时和错误恢复通过"
      );
    }
    A.deepEqual(errors, []);
  } finally {
    await b.close();
  }
})();
