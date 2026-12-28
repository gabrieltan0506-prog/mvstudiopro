const { launch } = require("puppeteer");
const A = require("node:assert/strict");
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
    const p = await browser.newPage();
    const errors = [];
    p.on("pageerror", e => errors.push(e.message));
    p.on("request", r => {
      if (!["file:", "data:"].includes(new URL(r.url()).protocol))
        errors.push(r.url().slice(0, 60));
    });
    const setTime = t =>
      p.$eval(
        "#time",
        (e, v) => {
          e.value = v;
          e.dispatchEvent(new Event("input", { bubbles: true }));
        },
        t
      );
    const cell = 'main .grid [data-palace="9"]';
    const read = s => p.$eval(s, e => e.innerText);
    async function check(s, yes) {
      const text = await read(s);
      A.equal(text.split("转看犯错").length - 1, Number(yes), s);
      if (yes) A.match(text, /辛主变革，在离九宫击刑，转看犯错/);
    }
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 930 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.click("#yinpan");
      await p.click("#rank");
      // 合成甲申时。寅冲申与丑冲未分列，未空不把申也标为空。
      await setTime("2015-01-09T16:16");
      await p.click('main .grid [data-palace="8"]');
      const pair = "#palaceInfo .branch-pair";
      await p.click(pair + " summary");
      A.match(
        await read(pair),
        /东北艮八宫.*丑寅.*西南坤二宫.*未申.*旬空落在未.*己击刑.*先核实并化解同宫的击刑/s
      );
      A.match(await read(pair), /时支申.*寅冲申.*巳合申.*时干甲随值符.*震三/s);
      A.match(await read(pair), /申刑寅/);
      A.doesNotMatch(await read(pair), /申空|摆放|吉时|放款/);
      A.ok(await p.$eval(pair, n => n.scrollWidth <= n.clientWidth + 1));
      const jump = await p.$(pair + " button");
      await jump.click();
      A.match(await read("#palaceInfo h3"), /坤二/);
      A.ok(await p.$("[data-punishment=己]"));
      const review = "#palaceInfo [data-punishment=己]";
      A.match(
        await p.$eval(review, e => e.textContent),
        /先化解己击刑.*另按现场局试转宫/s
      );
      await p.click("#mode input[value=away]+span");
      await p.click('main .grid [data-palace="2"]');
      await p.click(review + " summary");
      A.match(await read(review), /先化解己击刑.*遥测只讨论拆或补/s);
      A.doesNotMatch(await read(review), /试转宫/);
      await p.select(review + " select", "add");
      A.match(await read(review), /按己的刑位取合/);
      await p.click("#mode input[value=here]+span");
      await p.click('main .grid [data-palace="2"]');
      A.equal(await p.$eval(review + " select", e => e.value), "");
      A.match(await p.$eval(review, e => e.textContent), /另按现场局试转宫/);
      await p.click("#health");
      await p.click(cell);
      A.equal(await p.$(pair), null);
      await p.click("#rank");
      await p.click(cell);
      await jump.evaluate(n => n.click());
      A.match(await read("#palaceInfo h3"), /离九/);
      await p.emulateMediaType("print");
      A.equal(await p.$eval(pair, n => getComputedStyle(n).display), "none");
      await p.emulateMediaType("screen");
      await p.click("#lifeMode");
      await p.click("#natalExample");
      await p.click(cell);
      A.equal(await p.$(pair), null);
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.click("#yinpan");
      await p.click("#rank");
      for (const [time, sky, earth, slots, source] of [
        ["2032-03-02T18:29", "己", "辛刑", [1], /地盘辛见击刑/],
        ["2032-04-25T16:29", "辛刑戊", "丙", [0, 3], /击刑：天盘寄干辛/],
        ["2028-01-02T12:00", "辛刑", "辛刑", [1], /击刑：天盘辛/],
        // 这里求测人确实在离九宫，但辛仅在隐干，不参与刑墓。
        ["2028-01-01T18:00", "乙", "己", [0], /常排隐干辛丁/],
      ]) {
        await setTime(time);
        const yes = sky.includes("辛") || earth.includes("辛");
        await check("article .lead", yes);
        await p.click(cell);
        await check("#palaceInfo", yes);
        A.match(await read("#palaceInfo"), source);
        const planes = await p.$$eval(cell + " [data-plane]", nodes =>
          nodes.map(n =>
            [n.firstElementChild, n.lastElementChild]
              .map(e => e.textContent)
              .join("")
          )
        );
        A.deepEqual(planes, [sky, earth]);
        const roles = await p.$$eval("#timingRole option", ns =>
          ns.map(e => e.textContent)
        );
        A.deepEqual(
          roles.flatMap((s, i) => (s.includes("离九宫") ? [i] : [])),
          slots
        );
        for (const i of roles.keys()) {
          await p.select("#timingRole", String(i));
          await check("#timingResult .when-analysis", yes && slots.includes(i));
          if (!slots.includes(i)) continue;
          const button = "#timingResult .when-period";
          A.equal(await p.$eval(button, e => e.dataset.return), "9");
          await p.click('main .grid [data-palace="1"]');
          await check("#palaceInfo", false);
          await p.click(button);
          A.match(await read("#palaceInfo h3"), /离九/);
          await check("#palaceInfo", yes);
        }
      }
      for (const [when, n, stems] of [
        ["2028-01-01T04:00", 2, "己"],
        ["2028-01-01T08:00", 3, "戊"],
        ["2028-01-01T14:00", 8, "庚"],
        ["2028-01-09T02:00", 4, "壬癸"],
        ["2028-01-07T08:00", 4, "癸壬"],
      ]) {
        await setTime(when);
        await p.click('main .grid [data-palace="' + n + '"]');
        A.equal(
          await p.$$eval("#palaceInfo [data-punishment]", nodes =>
            nodes.map(e => e.dataset.punishment).join("")
          ),
          stems
        );
        for (const stem of stems) {
          if (stem === "壬") {
            const info = await read("#palaceInfo");
            A.match(info, /单选拆法.*移出东南.*不拆管线.*拆与补不同时做/);
            A.doesNotMatch(info, /八字年柱|东南同摆/);
          }
          const scope = '[data-punishment="' + stem + '"]';
          await p.click(scope + " summary");
          A.equal(await read(scope + " [aria-live]"), "");
          for (const state of ["absent", "remove", "clear", "add"]) {
            await p.select(scope + " select", state);
            const result = await read(scope + " [aria-live]");
            A.doesNotMatch(result, /羊摆件|小首饰|转看犯错/);
            if (state === "absent")
              A.equal(
                result.includes("保留原位，无须添物。饮料取癸，不计入壬击刑"),
                stem === "壬"
              );
            if (state === "add")
              A.ok(result.includes("按" + stem + "的刑位取合"));
            else A.doesNotMatch(result, /取合/);
          }
        }
      }
      await setTime("2032-03-02T18:29");
      await check("article .lead", true);
      await p.click(cell);
      await p.click("[data-punishment=辛] summary");
      const step = () => read("[data-punishment=辛] [aria-live]");
      A.equal(await step(), "");
      for (const [state, words] of [
        ["absent", /找不到对应物/],
        ["remove", /小首饰或珠串拿出正南范围.*不必拆散或丢弃/],
        ["add", /拆不干净.*羊摆件.*午未相合.*仍标击刑/],
        ["clear", /不再补物/],
      ]) {
        await p.select("[data-punishment=辛] select", state);
        A.match(await step(), words);
        if (state !== "add") A.doesNotMatch(await step(), /羊摆件/);
        A.ok(await p.$(cell + ' [data-stem="辛"]+.qf-harm'));
      }
      await p.click('main .grid [data-palace="1"]');
      A.equal(await p.$("[data-punishment=辛]"), null);
      await p.click(cell);
      A.equal(await p.$eval("[data-punishment=辛] select", e => e.value), "");
      await p.click("#health");
      await p.click(cell);
      A.equal(await p.$("[data-punishment=辛]"), null);
      await p.click("#rank");
      for (const method of ["chaibu", "zhirun"]) {
        await p.click("#" + method);
        A.equal(
          await p.$eval(
            cell + ' [data-plane="sky"] [data-stem]',
            e => e.dataset.stem
          ),
          "辛"
        );
        A.equal(await p.$(cell + ' [data-stem="辛"]+.qf-harm'), null);
        await p.click(cell);
        await check("article .lead", false);
        await check("#palaceInfo", false);
        A.equal(await p.$("#timingRole"), null);
        A.equal(await p.$(pair), null);
      }
      await p.click("#yinpan");
      await check("article .lead", true);
      A.deepEqual(errors, []);
      console.log(
        width,
        "六仪击刑、壬癸同宫各自核物、升迁主判、点宫、按角色取期与回看，天地主寄同字一次，隐干与三法隔离通过"
      );
    }
  } finally {
    await browser.close();
  }
})();
