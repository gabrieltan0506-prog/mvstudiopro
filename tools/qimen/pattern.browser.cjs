const { launch } = require("puppeteer");
const A = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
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
    const set = (s, v) =>
      p.$eval(
        s,
        (e, v) => {
          e.value = v;
          e.dispatchEvent(new Event("input", { bubbles: true }));
        },
        v
      );
    const text = s => p.$eval(s, n => n.textContent);
    const fit = async () =>
      A.deepEqual(
        await p.$$eval(
          "body,#patternBook,#patternItems,.pattern-item,.palace-names,#patternLocate,#patternLocate .review-key,.hidden-comparison figure,.hidden-center,.hidden-sources figure,.hidden-tables [data-flight]",
          ns =>
            ns
              .filter(n => n.clientWidth && n.scrollWidth > n.clientWidth + 1)
              .map(n => [n.className, n.scrollWidth, n.clientWidth])
        ),
        []
      );
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 920 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.click("#yinpan");
      await set("#time", "2026-01-01T00:00");
      await p.click('[data-palace="2"]');
      await p.click(".palace-names summary");
      A.deepEqual(
        await p.$$eval(".palace-names .pattern-item", ns =>
          ns.map(n => n.dataset.pair)
        ),
        ["丙丙", "丙己", "己丙", "己己"]
      );
      A.match(await text('[data-review="本宫"]'), /天寄己、地寄己.*悖格/s);
      A.match(await text('[data-review="全盘"]'), /星伏吟/);
      A.match(
        await text(".palace-names summary .warn"),
        /不以吉论.*空亡.*己击刑.*甲入墓/
      );
      A.equal((await p.$$(".palace-names .warn")).length, 1);
      await p.click("#patternBook summary");
      await p.waitForSelector("#patternItems .pattern-item");
      A.equal((await p.$$("#patternItems .pattern-item")).length, 130);
      for (const [word, pair, excerpt] of [
        ["賊必去", "丙庚", /荧入太白.*原注「贼必去」.*W27 ¶1035/s],
        ["賊必來", "庚丙", /太白入荧.*原注「贼必来」.*W27 ¶1034/s],
      ]) {
        await set("#patternQuery", word);
        A.equal((await p.$$("#patternItems .pattern-item")).length, 1);
        A.match(
          await text('#patternItems [data-pair="' + pair + '"]'),
          excerpt
        );
        A.match(
          await text("#patternLocate"),
          new RegExp(pair[0] + "加" + pair[1])
        );
        A.doesNotMatch(await text("#patternItems"), /又名 贼必/);
        await fit();
      }
      await set("#patternQuery", "丙己");
      A.match(
        await text("#patternLocate .warn"),
        /坤二宫.*不以吉论.*空亡.*己击刑/
      );
      A.equal((await p.$$("#patternLocate .warn")).length, 1);
      A.doesNotMatch(await text("#patternLocate figure"), /不以吉论/);
      await set("#patternQuery", "丁丁");
      A.equal(await p.$("#patternLocate .warn"), null);
      await fit();
      for (const [term, exp] of [
        ["辛＋戊", /困龙被伤/],
        ["庚加丁", /亭亭之格.*破格.*W36 ¶773/s],
        ["青龍回首", /戊加丙.*青龙返首/s],
      ]) {
        await set("#patternQuery", term);
        A.match(await text("#patternItems"), exp);
        A.equal((await p.$$("#patternItems .pattern-item")).length, 1);
        A.equal(await p.$eval(".palace-names", n => n.open), true);
      }
      await set("#patternQuery", "");
      await p.select("#patternBook select", "extra");
      A.equal((await p.$$("#patternItems .pattern-item")).length, 49);
      const directory = "#patternLocate select";
      const options = await p.$$eval(directory + " optgroup option", ns =>
        ns.map(n => [n.value, n.text, n.parentNode.label])
      );
      A.equal(options.length, 49);
      A.equal(new Set(options.map(x => x[1])).size, 49);
      A.deepEqual(
        options.filter(x => x[2] === "合称和别名").map(x => x[1]),
        ["庚格", "伏干格"]
      );
      for (const [value, title, group] of options) {
        await p.select(directory, value);
        const actual = await text("#patternLocate > div");
        A.ok(actual.includes("问事原盘 · " + title), title);
        if (group === "原盘未见") A.match(actual, /原盘未见/);
        if (group === "原盘已见") A.doesNotMatch(actual, /原盘未见/);
        if (group === "仅见异文") A.match(actual, /异文待核/);
      }
      await p.select(directory, "");
      A.equal(await text("#patternLocate > div"), "");
      await fit();

      await set("#time", "2006-03-04T09:34");
      A.match(
        await text("aside [data-hidden-repeat]"),
        /寄后才同宫.*坤二宫暗干己/
      );
      await set("#patternQuery", "暗幹伏吟");
      A.match(
        await text("#patternLocate"),
        /寄坤前值符在中五，值使在坤二，寄后才同宫/
      );
      await fit();
      await set("#time", "2026-01-03T20:00");
      await set("#patternQuery", "三奇受制");
      A.equal((await p.$$("#patternItems .pattern-item")).length, 2);
      A.equal(await p.$("#patternLocate figure"), null);
      for (const [choice, n] of [
        ["0", "3"],
        ["1", "7"],
      ]) {
        await p.select("#patternLocate select", choice);
        A.deepEqual(
          await p.$$eval("#patternLocate [data-tone][data-slot]", cells =>
            cells.map(e => e.dataset.slot)
          ),
          [n]
        );
        if (n === "3")
          A.match(await text("#patternLocate .warn"), /震三宫.*空亡.*门迫/);
        else A.equal(await p.$("#patternLocate .warn"), null);
        await fit();
      }
      await set("#time", "2026-01-01T18:00");
      for (const [term, label, expected] of [
        [
          "庚格",
          "岁格、日格、时格",
          /合称.*W22.*W12.*弟子整理.*W36.*他书.*W27/s,
        ],
        ["伏幹格", "日格", /别名.*W22.*W36/s],
        ["背格", "", /悖格.*W27 ¶1267.*¶1952.*悖格之误/s],
        ["暗幹伏吟", "", /用户实务.*W26.*W21.*W09/s],
      ]) {
        await set("#patternQuery", term);
        A.match(await text("#patternLocate"), expected);
        const marks = await p.$$eval(
          "#patternLocate [data-tone][data-slot]",
          els =>
            els.map(e => [
              e.dataset.slot,
              e.querySelector(".qf-note").textContent,
            ])
        );
        A.deepEqual(marks, label ? [["3", label + " · 正东"]] : []);
        const cases = "#patternLocate [data-geng-cases]";
        if (term === "庚格") {
          const before = await text(".grid");
          await p.click(cases + " summary");
          await p.waitForSelector(cases + " [data-replay]", { timeout: 3000 });
          A.match(
            await text(cases),
            /存折.*壬是月干.*寻车.*壬是时干.*寄干.*不另定应期/s
          );
          A.deepEqual(
            await p.$$eval(cases + " [data-replay]", nodes =>
              nodes.map(n => n.textContent)
            ),
            [
              "道家阴盘奇门 · 阴5局 · 乾六宫 · 天庚，地乙",
              "置闰法 · 阴9局 · 坤二宫 · 天庚，地丙（寄壬）",
              "拆补法 · 阴1局 · 乾六宫 · 天庚，地壬",
              "道家阴盘奇门 · 阴8局 · 巽四宫 · 天庚，地壬",
              "置闰法 · 阴7局 · 震三宫 · 天癸（寄庚），地壬",
              "拆补法 · 阴9局 · 坤二宫 · 天庚，地丙（寄壬）",
            ]
          );
          A.equal(await text(".grid"), before);
          A.equal(await p.$eval("#time", n => n.value), "2026-01-01T18:00");
          await p.emulateMediaType("print");
          A.equal(await p.$eval(cases, n => n.offsetWidth), 0);
          await p.emulateMediaType("screen");
        } else A.equal(await p.$(cases), null);
        await fit();
      }
      const stock = "#patternLocate [data-stock-patterns]";
      const rows = () =>
        p.$$eval(stock + " p", ns => ns.map(n => n.textContent));
      const key = "#patternLocate .review-key button";
      const active = () =>
        p.$eval(".grid [aria-current=true]", n => n.dataset.palace);
      const back = async (slot, name, expected) => {
        const target = key + '[data-review-palace="' + slot + '"]';
        A.equal(
          await p.$eval(target, n => n.getAttribute("aria-controls")),
          "palaceInfo"
        );
        const time = await p.$eval("#time", n => n.value);
        await p.click(target);
        A.equal(await active(), slot);
        A.ok(
          await p.$eval(
            "#palaceInfo .palace-names",
            el =>
              el.open && el.querySelector("summary") === document.activeElement
          )
        );
        A.match(await text("#palaceInfo h3"), name);
        A.match(
          await p.$eval("#palaceInfo .palace-names", el => el.innerText),
          expected
        );
        A.equal(await p.$eval("#time", n => n.value), time);
      };
      await set("#time", "2030-01-02T16:00");
      await p.select("#patternBook select", "pairs");
      await set("#patternQuery", "飛宮格");
      A.match(await text(key), /天寄 · 地盘 · 正西/);
      const oldKey = await p.$(key);
      await back("7", /兑七宫/, /飞宫格/);
      await set("#time", "2030-01-01T06:00");
      await p.select("#patternBook select", "extra");
      await set("#patternQuery", "刑格悖格");
      await back("9", /离九宫/, /悖格/);
      await oldKey.evaluate(n => n.click());
      A.equal(await active(), "9");
      A.match(await text(stock), /W27 ¶1956.*六式不全是悖格/s);
      const stockButtons = () =>
        p.$$eval(stock + " button", ns => ns.map(n => n.textContent));
      A.equal((await rows()).filter(s => s.endsWith("未见")).length, 6);
      A.deepEqual(await stockButtons(), []);
      A.ok(await p.$('#patternLocate [data-tone][data-slot="9"]'));
      await set("#time", "2030-01-01T16:00");
      A.match((await rows())[3], /丙加癸.*离九宫/);
      A.deepEqual(await stockButtons(), ["核对坤二宫干对", "核对离九宫干对"]);
      const oldStock = await p.$(stock + " button:last-child");
      await oldStock.click();
      A.equal(await active(), "9");
      A.ok(await p.$('#palaceInfo .palace-names[open] [data-pair="丙癸"]'));
      A.ok(await p.$('#patternLocate [data-tone][data-slot="2"]'));
      A.equal(await p.$('#patternLocate [data-tone][data-slot="9"]'), null);
      await set("#time", "2030-01-05T16:00");
      A.equal(await p.$("#patternLocate figure"), null);
      A.match(await text("#patternLocate"), /悖格（W22、W15）.*原盘未见/);
      A.match((await rows())[2], /丙加丙.*巽四宫/);
      A.deepEqual(await stockButtons(), ["核对巽四宫干对"]);
      await p.click(stock + " button");
      A.equal(await active(), "4");
      A.ok(await p.$('#palaceInfo .palace-names[open] [data-pair="丙丙"]'));
      await oldStock.evaluate(el => el.click());
      A.equal(await active(), "4");
      await fit();
      A.equal(await p.$(key), null);
      await set("#time", "2030-01-03T00:00");
      A.match((await rows())[0], /坤二宫.*天寄.*地盘旬首壬/);
      A.match((await rows())[1], /坤二宫.*天盘值符.*地寄丙/);
      A.match((await rows())[2], /坤二宫.*天寄.*地寄/);
      A.deepEqual(await stockButtons(), ["核对坤二宫干对"]);
      await p.click(stock + " button");
      A.equal(await active(), "2");
      A.ok(await p.$('#palaceInfo .palace-names[open] [data-pair="丙丙"]'));
      A.equal(
        (await p.$$('#patternLocate [data-tone][data-slot="2"]')).length,
        1
      );
      await fit();
      await set("#patternQuery", "背格");
      A.equal(
        (await p.$$('#patternLocate [data-tone][data-slot="2"]')).length,
        1
      );
      A.deepEqual(await stockButtons(), ["核对坤二宫干对"]);
      A.match(await text("#patternLocate"), /悖格.*¶1952.*悖格之误/s);
      await set("#patternQuery", "庚格");
      await set("#time", "2026-01-01T16:00");
      A.match(await text("#patternLocate"), /原盘未见/);
      A.equal(await p.$("#patternLocate figure"), null);
      await set("#patternQuery", "暗干伏吟");
      A.match(
        await text("#patternLocate"),
        /全盘.*值符、值使盘面同见坤二.*W26.*旬首庚入中/s
      );
      const comparisons = () =>
        p.$$eval("#patternLocate .hidden-comparison figure", fs =>
          fs.map(f => {
            const center = f.querySelector('[data-slot="5"]');
            const marker = center.querySelector(".hidden-center");
            const stems = [1, 8, 3, 4, 9, 2, 7, 6].map(n => {
              const e = f.querySelector('[data-outer="' + n + '"]');
              return e.getAttribute("aria-label") === "暗干" + e.textContent
                ? e.textContent
                : "错误";
            });
            return [
              center.textContent.replace(marker.textContent, ""),
              marker.textContent,
              stems.join(""),
            ];
          })
        );
      A.deepEqual(await comparisons(), [
        ["庚", "暗干 庚", "丙癸戊己丁乙壬辛"],
        ["庚", "不入中", "丙癸戊己丁乙庚壬辛"],
      ]);
      await set("#time", "2006-01-09T15:17");
      const mainReading = "aside [data-hidden-repeat]";
      A.match(await text(mainReading), /暗干伏吟.*旬首癸入中.*兑七宫暗干丙/);
      A.doesNotMatch(await text(mainReading), /星伏吟|门伏吟|全伏吟/);
      A.match(await text("#patternLocate"), /全盘.*旬首癸入中.*兑七宫暗干丙/s);
      A.deepEqual(await comparisons(), [
        ["戊", "暗干 癸", "己乙辛壬戊庚丙丁"],
        ["戊", "暗干 庚", "丙癸戊己丁乙壬辛"],
        ["戊", "不入中", "癸辛丙乙壬丁戊庚己"],
      ]);
      A.deepEqual(
        await p.$$eval("#patternLocate .hidden-comparison figcaption", ns =>
          ns.map(n => n.textContent)
        ),
        ["主判 · W26 旬首入中", "对照 · W21 时干入中", "对照 · W09 常排"]
      );
      A.equal(await text('.grid [data-outer="7"]'), "丙");
      await fit();
      await set("#time", "2005-12-05T15:25");
      A.deepEqual(await comparisons(), [
        ["辛", "暗干 癸", "戊庚丙丁己乙辛壬"],
        ["辛", "暗干 庚", "丁乙壬辛丙癸戊己"],
        ["辛", "不入中", "丙戊癸壬乙丁辛己庚"],
      ]);
      await fit();
      for (const [at, expect, count] of [
        ["2006-03-04T09:34", /坤二宫顺飞.*不取暗干伏吟/, 2],
        ["2005-11-18T09:50", /中五宫逆飞.*不取暗干伏吟/, 2],
        ["2005-12-25T17:15", /中五宫顺飞.*排列不变/, 3],
        ["2007-06-18T21:17", /坤二宫顺飞.*以癸入中重排/, 3],
      ]) {
        await set("#time", at);
        A.match(await text("#patternLocate"), /全盘.*坤二.*按 W26 取旬首/s);
        const sel = "#patternLocate .flight-review";
        A.match(await text(sel), expect);
        await p.click(sel + " summary");
        A.equal((await p.$$(sel + " [data-flight]")).length, 9);
        A.equal((await p.$$(sel + " [data-stem]")).length, 9 * count);
        await fit();
        if (width === 320 && count === 3 && process.argv[3])
          await (
            await p.$(sel)
          ).screenshot({ path: process.argv[3] + "/flight320.png" });
      }
      await set("#time", "2005-11-18T09:45");
      const main = await text(".grid");
      const sources = "#patternLocate .hidden-sources";
      await p.click(sources + " summary");
      await p.waitForSelector(sources + " figure");
      A.match(await text(sources), /09:10.*09:45.*09:50.*10:56.*甲午.*阴八局/s);
      const plates = await p.$$eval(sources + " figure", nodes =>
        nodes.map(n => [
          n.querySelector('[data-slot="5"]').textContent,
          n.querySelector('[data-outer="2"]').textContent,
          n.querySelector('[data-slot="2"] .qf-bird').textContent,
        ])
      );
      A.deepEqual(plates, [
        ["癸", "乙", "禽"],
        ["", "癸庚", "禽"],
      ]);
      A.equal(await text(".grid"), main);
      A.match(await text(sources), /仅本例.*不改当前盘/);
      const tables = "#patternLocate .hidden-tables";
      await p.click(tables + ">summary");
      await p.waitForSelector(tables + " [data-flight]");
      const note = await text(tables);
      A.match(
        note,
        /2007-06-13 19:35.*置闰法阳9局相符.*2007-06-18 19:32.*置闰法阴9局有别.*拆补法阳6局相符/s
      );
      A.equal(note.match(/时干入中 9 宫，旬首入中 0 宫/g)?.length, 2);
      A.deepEqual(
        await p.$$eval(tables + ' [data-flight="5"]', nodes =>
          nodes.map(n => n.lastChild.textContent)
        ),
        ["癸·壬·壬·癸", "乙·壬·壬·癸"]
      );
      A.equal((await p.$$(tables + " [data-flight]")).length, 18);
      A.equal(await text(".grid"), main);
      await fit();
      await p.emulateMediaType("print");
      for (const panel of [sources, tables])
        A.equal(await p.$eval(panel, n => getComputedStyle(n).display), "none");
      await p.emulateMediaType("screen");
      await set("#time", "2005-11-18T10:56");
      A.equal(await p.$(sources + " figure"), null);
      A.equal(await p.$(tables + " [data-flight]"), null);
      A.deepEqual(await comparisons(), [
        ["辛", "暗干 辛", "丙戊癸壬乙丁己庚"],
        ["辛", "不入中", "丙戊癸壬乙丁辛己庚"],
      ]);
      await set("#time", "2006-06-09T18:20");
      A.equal(await p.$(mainReading), null);
      A.equal(await p.$(".flight-review"), null);
      A.deepEqual(await comparisons(), []);
      A.match(await text("#patternLocate"), /暗干伏吟.*原盘未见/);
      await set("#patternQuery", "門伏吟");
      A.deepEqual(await comparisons(), [["己", "暗干 戊", "癸辛丙乙壬丁庚己"]]);
      A.match(await text("#patternLocate"), /W14.*旬首入中.*W18.*常排/s);
      A.equal(await text('#patternLocate figure [data-outer="3"]'), "戊");
      await fit();
      if (process.argv[3])
        await (
          await p.$("#patternLocate")
        ).screenshot({ path: process.argv[3] + "/door" + width + ".png" });
      await set("#time", "2009-04-07T19:05");
      A.equal(await text('#patternLocate figure [data-outer="1"]'), "己壬");
      A.equal((await comparisons()).length, 1);
      await set("#time", "2006-07-28T21:41");
      A.deepEqual(await comparisons(), []);
      await set("#patternQuery", "暗干伏吟");
      await set("#time", "2026-01-01T06:00");
      A.deepEqual(await comparisons(), []);
      for (const [query, source] of [
        ["三奇得使", /W22.*六组.*W36.*同宫.*待验/s],
        ["玉女守門", /W22.*六个时柱.*主干丁.*寄丁/s],
        ["天顯時格", /W22.*己庚辛壬癸.*W15.*甲乙丙丁戊.*奇门催运纳吉/s],
        ["時干入墓", /W22.*丙戌.*丁丑.*W21.*未宫.*不改/s],
        ["三奇入墓", /W09.*乙在乾.*W24.*乙在坤.*W22.*第十讲/s],
      ]) {
        await set("#patternQuery", query);
        A.match(await text("#patternLocate"), source);
        A.equal((await p.$$("#patternItems .pattern-item")).length, 1);
        await fit();
      }
      A.doesNotMatch(await text("#patternLocate"), /未宫|六个时柱/);
      A.match(await text("#patternLocate"), /异文待核.*乾六.*乙在乾不入墓/s);
      A.equal(await p.$('#patternLocate [data-tone][data-slot="6"]'), null);
      for (const [when, query, condition] of [
        [
          "2009-04-10T11:26",
          "三奇得使",
          /正南.*乙加戊.*值使休门.*六组内.*W35/s,
        ],
        [
          "2007-03-20T11:15",
          "玉女守門",
          /西南.*戊午时.*地盘主干丁.*六例内.*W35/s,
        ],
      ]) {
        await set("#time", when);
        await set("#patternQuery", query);
        const result = await text("#patternLocate");
        A.match(result, /异文待核/);
        A.match(result, condition);
        A.equal(await p.$("#patternLocate [data-tone]"), null);
        await fit();
      }
      await set("#patternQuery", "五不遇時");
      A.match(await text("#patternItems"), /五不遇时/);
      await p.select("#patternBook select", "all");
      await set("#time", "2028-01-08T12:00");
      for (const word of ["雲遁", "龍逃走", "乙辛"]) {
        await set("#patternQuery", word);
        A.match(
          await text("#patternLocate"),
          /乾六宫主干乙加辛.*云遁.*青龙逃走.*木入金乡.*奇门催运纳吉不取/
        );
        A.equal(await p.$("#patternLocate .warn"), null);
      }
      await set("#time", "2028-01-05T12:00");
      A.match(await text("#patternLocate .warn"), /震三宫.*门迫/);
      A.match(await text("#patternLocate"), /震三宫主干乙加辛.*云遁.*青龙逃走/);
      await fit();
      await set("#time", "2028-01-14T16:00");
      A.match(await text("#patternLocate"), /地寄/);
      A.doesNotMatch(await text("#patternLocate"), /云遁/);
      await set("#patternQuery", "无此名称");
      A.equal(await text("#patternItems"), "");
      await p.click("#patternBook summary");
      await set("#time", "2026-01-02T22:00");
      await p.click('[data-palace="1"]');
      await p.click(".palace-names summary");
      A.match(await text(".palace-names"), /云遁.*青龙逃走/s);
      await fit();
      for (const [when, room, scope, expected] of [
        ["2026-01-01T04:00", 3, "本宫", /庚加丁，本宫为破格/],
        ["2026-01-01T10:00", 1, "全盘", /五不遇时.*辛克日干乙/s],
        ["2026-01-07T02:00", 8, "异文待核", /时干入墓.*盘面不加墓/s],
        ["2026-01-05T04:00", 3, "本宫", /三奇得使.*值使休门同宫/s],
        ["2009-04-10T11:26", 9, "异文待核", /三奇得使.*乙加戊.*W35 ¶584/s],
        ["2007-03-20T11:15", 2, "异文待核", /玉女守门.*戊午.*W35 ¶586/s],
      ]) {
        await set("#time", when);
        await p.click('[data-palace="' + room + '"]');
        await p.click(".palace-names summary");
        A.match(await text('[data-review="' + scope + '"]'), expected);
        await fit();
      }
      await set("#time", "2006-01-09T15:17");
      await p.click('[data-palace="7"]');
      await p.click(".palace-names summary");
      A.match(await text('[data-review="全盘"]'), /暗干伏吟.*兑七宫暗干丙/s);
      A.doesNotMatch(await text('[data-review="全盘"]'), /星伏吟|门伏吟/);
      await p.click("#zhirun");
      A.equal(await p.$(".palace-names"), null);
      await p.click("#lifeMode");
      await p.click("#natalExample");
      await p.click('[data-palace="3"]');
      A.ok((await text(".palace-names")).includes("天盘"));
      A.ok((await p.$$(".palace-names [data-review]")).length);
      await p.click('[data-palace="8"]');
      A.match(await text(".palace-names summary"), /艮八宫.*不以吉论.*丁入墓/);
      await p.click("#chaibu");
      A.equal(await p.$(".palace-names"), null);
      A.deepEqual(errors, []);
      console.log(
        width,
        "130 条查名，主寄四组、本宫全盘与异文、同宫两说、生时问事切换和三法隔离通过"
      );
    }

    // 沿用最后的窄屏视口，用全新页面检查格名是否始终对应当前原盘。
    await p.goto(
      pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
    );
    const query = word => set("#patternQuery", word);
    const view = "#patternLocate";
    const noBoard = async () =>
      A.equal(await p.$("#patternLocate figure,#patternLocate .warn"), null);
    async function marked(title, n, label) {
      A.equal(await text(view + " figcaption"), title);
      A.equal((await p.$$(view + " [data-slot]")).length, 9);
      const labels = await p.$$eval(view + " [data-slot][data-tone]", cells =>
        cells.map(c => [
          Number(c.dataset.slot),
          c.querySelector(".qf-note").textContent,
        ])
      );
      A.deepEqual(labels, [[n, label]]);
      const faces = selector =>
        p.$$eval(selector, cells =>
          cells.map(c => [
            c.dataset.slot,
            ...Array.from(
              c.querySelectorAll(".qf-god,.qf-line"),
              x => x.textContent
            ),
          ])
        );
      A.deepEqual(
        await faces(view + ' [data-slot]:not([data-slot="5"])'),
        await faces(".grid [data-palace]")
      );
      await fit();
    }
    await p.click("#yinpan");
    await p.click("#patternBook summary");
    for (const [time, n, queryWord, expected] of [
      ["2027-09-06T15:23", 6, "青龍返首", /遇墓迫，投资例受限/],
      ["2027-09-06T17:23", 7, "龍回首", /寄干配对，不套用投资例/],
      ["2027-09-02T15:23", 2, "戊＋丙", /本宫受阻不取/],
      ["2027-09-06T11:23", 4, "青龙回首", /仍需核实条件/],
    ]) {
      await set("#time", time);
      await p.click('.grid [data-palace="' + n + '"]');
      await query(queryWord);
      A.equal(await p.$eval(".palace-names", e => e.open), false);
      A.match(await text(".palace-names summary"), expected);
      A.match(await text(view), expected);
      A.equal(!!(await p.$("#patternLocate .warn")), n === 2 || n === 6);
      await fit();
    }
    await query("丙戊");
    A.doesNotMatch(await text(view), /投资例/);
    for (const [time, term, warning] of [
      ["2027-04-01T03:31", "吉道清靈", /巽四宫.*不以吉论.*门迫/],
      ["2027-04-01T07:31", "歡儀", /乾六宫.*不以吉论.*丙入墓/],
      ["2027-04-01T09:31", "休詐", /离九宫.*不以吉论.*门迫/],
      ["2027-04-15T11:31", "雲遁", /震三宫.*不以吉论.*门迫/],
    ]) {
      await set("#time", time);
      await query(term);
      A.match(await text("#patternLocate .warn"), warning);
      await fit();
    }
    await p.select("#patternBook select", "extra");
    await set("#time", "2027-04-01T11:31");
    await query("破格");
    await noBoard();
    A.match(await text(view), /破格 · 原盘未见/);
    await query("賊格");
    A.match(await text(view), /主干庚加丙，本宫为贼格/);
    await set("#time", "2027-04-01T01:31");
    await query("全伏吟");
    await noBoard();
    A.match(await text(view), /全伏 · 原盘未见/);
    await query("門伏吟");
    A.match(await text(view), /全盘 · 门伏吟/);
    await p.select("#patternBook select", "all");
    await p.click("#patternBook summary");
    await set("#time", "2026-03-15T17:30");
    await p.click("#patternBook summary");
    await query("己庚");
    await marked("问事原盘 · 己加庚", 2, "天盘 · 地盘 · 西南");
    A.match(await text("#patternLocate .warn"), /坤二宫.*不以吉论.*己击刑/);
    await query("己");
    await noBoard();
    const picker = view + " select";
    const choice = await p.$eval(
      picker,
      el =>
        Array.from(el.options).find(o => o.textContent.startsWith("己加癸"))
          .value
    );
    await p.select(picker, choice);
    await marked("问事原盘 · 己加癸", 2, "天盘 · 地寄 · 西南");
    await p.select(picker, "");
    await noBoard();
    for (const [time, term, title, slot, label] of [
      ["2026-03-15T17:30", "己庚", "己加庚", 2, "天盘 · 地盘 · 西南"],
      ["2030-01-01T06:00", "悖格", "悖格（W22、W15）", 9, "本宫 · 正南"],
    ]) {
      await set("#time", time);
      await query(term);
      for (const id of ["manual", "shift", "election"]) {
        await p.click('.grid [data-palace="1"]');
        await p.$eval("#" + id, box => {
          const old = document.querySelector(
            "#patternLocate [data-review-palace]"
          );
          box.open = true;
          old.click();
        });
        A.equal(
          await p.$eval(".grid [aria-current=true]", n => n.dataset.palace),
          "1"
        );
        // 择吉打开后先隐藏整区，等待 toggle 真正撤图。
        await p.waitForFunction(
          () => !document.querySelector("#patternLocate figure")
        );
        await noBoard();
        A.equal(await p.$("[data-stock-patterns]"), null);
        await p.click("#" + id + " summary");
        await p.waitForSelector(view + " figure", { visible: true });
        A.equal(Boolean(await p.$("[data-stock-patterns]")), term === "悖格");
      }
      for (const id of ["zhirun", "chaibu"]) {
        await p.click("#" + id);
        await noBoard();
        A.equal(await p.$("[data-stock-patterns]"), null);
      }
      await p.click("#yinpan");
      await marked("问事原盘 · " + title, slot, label);
      A.equal(Boolean(await p.$("[data-stock-patterns]")), term === "悖格");
      await set("#time", "");
      await noBoard();
      A.equal(await p.$("[data-stock-patterns]"), null);
    }
    await p.click("#lifeMode");
    // 两种例盘均不得沿用上一位使用者隐藏的时差与出生地经度。
    for (const sample of ["#natalExample", "#lifeCompare"]) {
      await set("#zone", "fixed");
      await set("#offset", "345");
      await set("#solar", "true");
      await set("#longitude", "87.123465");
      await p.click(sample);
      A.equal(await p.$eval("#offset", el => el.value), "480");
      A.equal(await p.$eval("#longitude", el => el.value), "");
    }
    await query("悖格");
    A.equal(await p.$("[data-stock-patterns]"), null);
    await query("乙己");
    await marked("生时原盘 · 乙加己", 9, "天盘 · 地盘 · 正南");
    A.equal(await p.$("#patternLocate [data-review-palace]"), null);
    A.equal(await p.$("#patternLocate .warn"), null);
    await query("辛癸");
    await marked("生时原盘 · 辛加癸", 4, "天盘 · 地盘 · 东南");
    A.match(await text("#patternLocate .warn"), /巽四宫.*不以吉论.*癸击刑/);
    await query("癸戊");
    await marked("生时原盘 · 癸加戊", 8, "天盘 · 地盘 · 东北");
    A.match(await text("#patternLocate .warn"), /艮八宫.*不以吉论.*空亡.*门迫/);
    await set("#birthday", "2006-01-09T15:17");
    A.match(await text("aside [data-hidden-repeat]"), /暗干伏吟.*兑七宫暗干丙/);
    for (const method of ["zhirun", "chaibu"]) {
      await p.click("#" + method);
      A.equal(await p.$("aside [data-hidden-repeat]"), null);
    }
    await p.click("#yinpan");
    await query("暗干伏吟");
    A.match(await text(view), /生时原盘.*全盘.*兑七宫暗干丙/s);
    A.equal(await text('.grid [data-outer="7"]'), "丙");
    A.equal((await p.$$(view + " .hidden-comparison figure")).length, 3);
    A.equal(await p.$(view + " .flight-review"), null);
    await p.click("#clear");
    await noBoard();
    A.deepEqual(errors, []);
    console.log("格名反查：窄屏多选、原盘逐宫对照、换法与空值撤图通过");
  } finally {
    await b.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
