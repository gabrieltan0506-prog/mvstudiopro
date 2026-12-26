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
              "body,main,header,.grid,.cell,.switch,#roles,.choice,#settings,.period,.wrap,#election,#electMatches button,.elec-panel,.elec-board,.elec-board>div"
            ),
          ]
            .filter(el => el.offsetWidth && el.scrollWidth > el.clientWidth + 1)
            .map(el => el.className || el.id || el.tagName)
        ),
        []
      );
    async function checkElection() {
      const visible = () => p.$eval("#election", el => !!el.offsetWidth);
      const value = sel => p.$eval(sel, el => el.value);
      const cleared = async () => A.equal(await t("#electOutput"), "");
      const current = '#electDetail [data-board="period"]';
      const simplified = async () => {
        A.equal(await p.$eval("main", el => el.offsetWidth), 0);
        A.equal(
          await p.$(
            '#electDay,#electPeriod,#electOutput [data-board="origin"],#electOutput .harm'
          ),
          null
        );
        A.doesNotMatch(
          await t("#election"),
          /四害|空亡|击刑|入墓|门迫|未通过|不取|中性|问时局|预排局|原局|复核|未判定|W[0-9]{2}|¶|undefined|NaN/
        );
      };
      const run = async () => {
        await p.click("#electRun");
        A.equal(await t("#electError"), "");
      };
      await set("#time", "2026-12-26T11:30");
      A.ok(await visible());
      await p.click("#election summary");
      A.equal(await value("#electDays"), "11");
      await p.select("#electTopic", "work");
      await run();
      // 同时段两种用途分别指向不同宫位。交小寒后的亥时只从22:10列出。
      const hits = [
        [3, 1, 7, "00:55", "02:55", "正西", "兑七", "休门", "主管"],
        [3, 2, 2, "02:55", "04:55", "西南", "坤二", "休门", "主管"],
        [4, 0, 7, "00:00", "00:55", "正西", "兑七", "生门", "主管"],
        [4, 0, 9, "00:00", "00:55", "正南", "离九", "开门", "下属"],
        [5, 8, 2, "14:55", "16:55", "西南", "坤二", "开门", "主管"],
        [6, 7, 8, "12:55", "14:55", "东北", "艮八", "生门", "下属"],
        [7, 2, 3, "02:55", "04:55", "正东", "震三", "休门", "主管"],
        [8, 3, 6, "04:55", "06:55", "西北", "乾六", "开门", "主管"],
        [10, 12, 4, "22:10", "22:55", "东南", "巽四", "生门", "主管"],
      ];
      const buttons = "#electMatches button";
      A.equal(await p.$$eval(buttons, xs => xs.length), hits.length);
      for (const [
        row,
        period,
        n,
        start,
        end,
        direction,
        palace,
        door,
        use,
      ] of hits) {
        const selector = `${buttons}[data-row="${row}"][data-period="${period}"][data-n="${n}"]`;
        const date = new Date(Date.UTC(2026, 11, 26 + row))
          .toISOString()
          .slice(0, 10);
        const label = await t(selector);
        for (const piece of [
          date,
          start,
          end,
          direction,
          palace,
          door,
          use,
          "宜",
          "加",
          "本人",
        ])
          A.ok(label.includes(piece), label);
        A.doesNotMatch(label, /伤门|杜门|死门|惊门|景门/);
        if (row === 5)
          for (const piece of ["腾蛇", "天柱", "庚", "丁戊"])
            A.ok(label.includes(piece), label);
        if (row !== 3 || period !== 1) await p.click(selector);
        A.equal(
          await p.$eval(selector, el => el.getAttribute("aria-pressed")),
          "true"
        );
        A.equal(
          await p.$$eval(buttons + '[aria-pressed="true"]', els => els.length),
          1
        );
        A.deepEqual(
          await p.$$eval("#electDetail .elec-board > [data-n]", xs =>
            xs.map(e => +e.dataset.n)
          ),
          [4, 9, 2, 3, 5, 7, 8, 1, 6]
        );
        A.deepEqual(
          await p.$$eval(current + " .is-target", xs =>
            xs.map(e => +e.dataset.n)
          ),
          [n]
        );
        const heading = await t(current + " .elec-heading");
        for (const piece of [date, start, end, direction, door, use])
          A.ok(heading.includes(piece), heading);
        const target = await t(current + " .is-target");
        for (const piece of [direction, palace, door])
          A.ok(target.includes(piece), target);
        await simplified();
        await fit();
      }
      for (const topic of ["launch", "business"]) {
        await p.select("#electTopic", topic);
        await cleared();
        await run();
        A.equal(await p.$("#electMatches button"), null);
        A.equal(await p.$("#electOutput .elec-board"), null);
        A.match(await t("#electOutput"), /暂无.*吉时/);
        await simplified();
      }
      await set("#electDays", "32");
      await cleared();
      await p.click("#electRun");
      A.ok(await t("#electError"));
      await set("#electDays", "1");
      await run();
      await set("#time", "2026-12-26T22:55");
      await cleared();
      await run();
      A.equal(await p.$("#electOutput .elec-board"), null);
      await simplified();
      await p.click("input[name=presence][value=away]");
      A.ok(!(await visible()));
      await cleared();
      await p.select("#relation", "solo");
      A.ok(await visible());
      await run();
      await p.select("#target", "son");
      A.ok(!(await visible()));
      await cleared();
      await p.select("#target", "self");
      await p.select("#relation", "ordinary");
      await p.click("input[name=presence][value=here]");
      await run();
      await p.click("#chaibu");
      A.ok(!(await visible()));
      await cleared();
      await p.click("#zhirun");
      A.ok(!(await visible()));
      await p.click("#yinpan");
      A.ok(await visible());
      await p.click("#election summary");
      A.ok(await p.$eval("main", el => el.offsetWidth > 0));
    }
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 920 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await checkElection();
      await p.click("#compare");
      await verify();
      await fit();
      await p.click("#yinpan");
      await set("#time", "2006-03-17T20:45");
      await p.click("#rank");
      await p.select("#timingRole", "1");
      A.match(
        await t("#timingResult"),
        /岗位与平台.*坤二宫.*本宫填实 · 未、申.*对宫冲动 · 丑、寅/s
      );
      A.equal(await p.$$eval(".when-period", nodes => nodes.length), 4);
      A.match(await t("#timingResult"), /2006-07-/);
      await p.select("#timingDirection", "past");
      A.match(await t("#timingResult"), /2005-07-/);
      await p.select("#timingUnit", "year");
      A.match(await t("#timingResult"), /2003-02-/);
      await p.select("#timingUnit", "day");
      A.match(await t("#timingResult"), /22:55/);
      await p.select("#timingUnit", "hour");
      A.match(await t("#timingResult"), /当期为.戌时/);
      A.match(await t("#timingResult"), /00:55/);
      await p.select("#timingRole", "0");
      A.doesNotMatch(await t("#timingResult"), /岗位与平台/);
      await fit();
      await set("#time", "2006-03-17T20:46");
      A.equal(await p.$eval("#timingDirection", n => n.value), "future");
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
      if (width < 860)
        A.ok(
          await p.evaluate(
            () =>
              document.querySelector("aside").getBoundingClientRect().top <
              document.querySelector(".period").getBoundingClientRect().top
          )
        );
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
        "入选吉时、方位与九宫、问事和生时三法、亲属、词典、方位、年命、交节、闰节、真太阳时和错误恢复通过"
      );
    }
    A.deepEqual(errors, []);
  } finally {
    await b.close();
  }
})();
