const { launch } = require("puppeteer"),
  A = require("node:assert/strict");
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
        errors.push(r.url());
    });
    await p.setOfflineMode(true);
    const set = (s, v) =>
      p.$eval(
        s,
        (e, v) => {
          e.value = v;
          e.dispatchEvent(new Event("input", { bubbles: true }));
        },
        v
      );
    const text = s => p.$eval(s, e => e.innerText);
    const value = s => p.$eval(s, e => e.value);
    const year = "#openingCase select",
      run = "#openingBatch button",
      list = "#openingRows",
      row = list + " button",
      time = "#openingTime",
      month = "#openingMonth";
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 940 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.click("#yinpan");
      await p.click("#money");
      await p.select("#moneyMode", "business");
      await set("#time", "2027-01-01T00:00");
      await p.click("#openingCase summary");
      A.equal(await p.$eval(run, e => e.disabled), true);
      const example = "#openingExample";
      await p.click(example + " summary");
      await p.waitForSelector(example + " figcaption", { timeout: 3000 });
      const book = await text(example);
      A.match(book, /2007-06-06 11:26.*丁亥 丙午 辛未 甲午.*阳遁8局/);
      A.match(book, /只记属羊.*未给完整年命/);
      A.match(book, /中格印辛.*复排显示丁/);
      A.equal(await text(example + ' [data-slot="5"]'), "丁");
      A.equal((book.match(/普通开店 0 段/g) || []).length, 5);
      A.match(book, /2007-07-19 甲寅 · 首选/);
      A.match(book, /09:00–10:55 辛巳 · 星反吟.*10:55–11:00 壬午/s);
      A.equal(await value(year), "");
      A.equal(await value(time), "");
      A.equal(await value(month), "2027-01");
      A.equal(await text(list), "");
      A.equal(await p.$(example + " :is(input,select,button)"), null);
      A.deepEqual(
        await p.$$eval("#openingExample,#openingExample > *", ns =>
          ns
            .filter(n => n.clientWidth && n.scrollWidth > n.clientWidth + 1)
            .map(n => n.tagName)
        ),
        []
      );

      await p.select(year, "戊午");
      const limits = "#openingResult .opening-limits";
      const originLimits = await text(limits);
      A.match(originLimits, /原问盘.*日干庚、生门.*坎一宫门迫/s);
      A.match(originLimits, /年命戊午.*震三宫戊击刑/);
      A.match(originLimits, /开门.*兑七宫空亡、临腾蛇/);
      A.doesNotMatch(originLimits, /拟日|拟时|普通开店取/);
      // 原生拟办时间半填、再删空时 value 均为空，可能都没有 input 事件。
      const incomplete = async () => {
        A.deepEqual(await p.$eval(time, e => [e.value, e.validity.badInput]), [
          "",
          true,
        ]);
        A.equal(await text("#openingResult"), "请填完整的拟办时间。");
        A.equal(await p.$("#openingResult figure"), null);
      };
      await p.focus(time);
      await p.keyboard.press("1");
      await incomplete();
      await p.select(year, "");
      A.equal(await text("#openingResult"), "");
      await p.select(year, "戊午");
      await p.focus(time);
      await p.keyboard.press("1");
      await incomplete();
      await p.keyboard.press("Backspace");
      A.match(await text("#openingResult .review-key"), /年命戊午/);
      await set(month, "2027-02");
      await p.click(run);
      A.equal((await p.$$(row)).length, 1);
      A.match(await text(list), /拟日对年命 干克.*拟时对年命 干克/s);
      await p.focus(time);
      await p.keyboard.down("1");
      await p.focus(year);
      await p.keyboard.up("1");
      await incomplete();
      await p.click(row);
      await p.focus(time);
      await p.focus(year);
      A.equal(await p.$eval(row, e => e.getAttribute("aria-pressed")), "true");
      A.equal(await value(time), "2027-02-04T00:55");
      const marked = await text(limits);
      A.match(marked, /拟日甲寅、拟时乙丑.*艮八宫门迫、悖格（丙加地盘值符）/);
      A.equal(marked.match(/艮八宫/g)?.length, 1);
      A.match(await text("#openingResult .opening-gate"), /东北开门.*重诈/);
      await set(time, "");
      A.equal(await text(limits), originLimits);
      await p.click(row);
      A.equal(await text(example), book);
      A.doesNotMatch(await text("#openingResult"), /2007-06-06|五个寅日/);
      A.match(await text("#openingResult figcaption"), /2027-01-01 00:00/);
      A.match(await text("#openingResult .review-key"), /年命戊午/);
      A.equal((await p.$$("#openingResult .schedule-pair")).length, 4);
      A.deepEqual(
        await p.$$eval(
          "body,#openingCase,#openingBatch,#openingRows,#openingCase button,#openingCase input,.schedule-pair",
          nodes =>
            nodes
              .filter(e => e.clientWidth && e.scrollWidth > e.clientWidth + 1)
              .map(e => e.id || e.className)
        ),
        []
      );
      if (process.argv[3])
        await (
          await p.$("#openingCase")
        ).screenshot({ path: process.argv[3] + "/month" + width + ".png" });
      await p.emulateMediaType("print");
      A.equal(
        await p.$eval("#openingCase", e => getComputedStyle(e).display),
        "none"
      );
      await p.emulateMediaType("screen");
      const previous = await p.$(row);
      await p.select(year, "甲子");
      A.equal(await text(example), book);
      A.equal(await text(list), "");
      A.equal(await value(time), "");
      A.doesNotMatch(await text(limits), /年命戊午|拟日|拟时/);
      await previous.evaluate(e => e.click());
      A.equal(await value(time), "");
      await p.click(run);
      A.doesNotMatch(await text(list), /对年命/);
      await p.click(row);
      await set(month, "2027-01");
      await p.click(run);
      A.equal(await p.$(row), null);
      await set(time, "2027-01-25T00:55");
      A.match(await text("#openingResult h4"), /太白入荧/);
      await set(time, "2027-01-05T06:55:31");
      A.equal(await p.$(row + '[aria-pressed="true"]'), null);
      A.doesNotMatch(await text(list), /2027-01-05/);
      const heading = "#openingResult h4";
      const gate = "#openingResult .opening-gate";
      A.match(
        await text(gate),
        /正北开门 · 天盘腾蛇 · 修造慎用 · 普通开店不取/
      );
      A.match(
        await text(heading),
        /此日已审定不取.*星伏吟.*坎一开门天盘临腾蛇.*时神六吉·金匮/
      );
      await set(time, "2027-01-02T14:55");
      A.match(
        await text(heading),
        /艮八开门天盘临白虎、庚击刑.*主干为庚.*天刑剔除/
      );
      A.doesNotMatch(await text(heading), /星伏吟|审定不取|坎一开门/);
      A.match(await text(gate), /普通开店不取/);
      A.equal((await p.$$("#openingResult .schedule-pair")).length, 4);
      A.ok(await p.$eval(heading, e => e.scrollWidth <= e.clientWidth + 1));
      await set(time, "2027-01-06T02:55");
      A.match(await text(heading), /三奇受制，火入水乡不取/);
      A.doesNotMatch(await text(heading), /主干为庚|天刑剔除/);
      A.match(await text(gate), /普通开店不取/);
      await set(time, "2027-01-04T04:24:17");
      A.match(
        await text(heading),
        /奇门催运纳吉整局不取.*星伏吟、门伏吟.*时神六吉·金匮/
      );
      A.doesNotMatch(await text(list), /2027-01-04 02:55/);
      await set(time, "2027-01-07T08:24:17");
      const mixed = await text(heading);
      A.match(mixed, /奇门催运纳吉整局不取.*门反吟、五不遇时.*时神六吉·青龙/);
      A.equal(mixed.split("五不遇时").length, 2);
      A.ok(await p.$eval(heading, e => e.scrollWidth <= e.clientWidth + 1));
      for (const [stamp, expected] of [
        ["2027-01-01T02:55:17", /星反吟.*普通开店未入选（离九开门地盘临白虎）/],
        ["2027-01-04T08:55", /门伏吟.*普通开店未入选（开门不取西北）/],
        ["2027-01-08T00:55", /星伏吟.*普通开店未入选（缺少同宫好格局）/],
        ["2027-01-05T00:55", /此日已审定不取/],
      ]) {
        await set(time, stamp);
        A.match(await text(heading), expected);
        A.match(await text(gate), /普通开店不取/);
        A.doesNotMatch(await text(gate), /真诈|重诈|本段至/);
        A.ok(await p.$eval(heading, e => e.scrollWidth <= e.clientWidth + 1));
      }
      A.match(await text(heading), /普通开店未入选（庚加丙，太白入荧不取）/);
      await set(time, "2027-01-05T02:55:31");
      A.match(await text(heading), /此日已审定不取.*天刑剔除/);
      await set(time, "2027-01-25T00:55");
      A.doesNotMatch(await text(heading), /此日已审定不取|整局不取/);
      A.match(await text(heading), /2027-01-25 00:55.*太白入荧.*时神玄武慎用/);
      await set(time, "2027-02-15T09:15");
      A.equal(await p.$(row + '[aria-pressed="true"]'), null);
      await set(month, "2027-06");
      A.equal(await value(time), "2027-02-15T09:15");
      await p.click(run);
      A.match(await text(list), /没有普通开店候选/);
      await set(month, "2026-12");
      await p.click(run);
      A.match(await text(list), /早于问事/);
      const origin = "#openingOrigin";
      for (const [when, marks] of [
        ["2027-01-25T16:55:21", "门伏吟"],
        ["2027-01-26T22:55:21", "星反吟"],
        ["2027-02-02T22:55:21", "星伏吟"],
        ["2027-01-27T06:55:21", "门反吟、五不遇时"],
      ]) {
        await set("#time", when);
        await p.click("#openingCase summary");
        await p.select(year, "壬午");
        A.ok((await text(origin)).includes("原问局见" + marks + "。"));
        await set(time, "2027-02-04T00:55");
        A.doesNotMatch(await text(heading), /整局不取|伏吟|反吟/);
        A.match(await text(origin), /按实务取原问.*时.*(六冲|六合).*查.日/);
        await set(month, "2027-02");
        await p.click(run);
        A.ok((await text(origin)).includes(marks));
        A.ok(await p.$eval(origin, e => e.scrollWidth <= e.clientWidth + 1));
        await p.select(year, "");
        A.equal(await p.$(origin), null);
      }
      for (const [when, birth, date, expected] of [
        ["2027-01-05T08:12:38", "丙寅", "2027-02-24", /辰时.*六冲.*戌日/],
        ["2027-01-08T10:12:38", "乙丑", "2027-03-06", /巳时.*六合.*申日/],
      ]) {
        await set("#time", when);
        await p.click("#openingCase summary");
        await p.select(year, birth);
        await set(month, date.slice(0, 7));
        await p.click(run);
        A.match(await text(origin), expected);
        if (date === "2027-02-24") {
          A.equal(await p.$("#openingPick"), null);
          await set(time, date + "T00:55");
          A.match(await text(heading), /太白入荧/);
          continue;
        }
        A.ok((await text("#openingPick")).includes(date));
        await p.click("#openingPick");
        A.match(await text("#openingResult"), /符合原问时支取日条件/);
        A.equal(await value("#time"), when);
        A.ok(
          await p.$eval("#openingPick", e => e.scrollWidth <= e.clientWidth + 1)
        );
      }
      await p.select(year, "丙寅");
      A.equal(await p.$("#openingPick"), null);
      await p.click(run);
      A.match(await text(list), /拟日对年命 支冲.*拟日甲申，符合/s);
      A.equal(await p.$("#openingPick"), null);
      await set("#time", "2027-10-21T00:12:38");
      await p.click("#openingCase summary");
      await p.select(year, "甲戌");
      await set(month, "2028-01");
      await p.click(run);
      A.match(await text(origin), /先冲开伏吟.*午日.*丑日仅供对照/s);
      A.equal(await p.$("#openingPick"), null);
      await set(time, "2028-01-22T12:55");
      A.match(await text(heading), /乙加己/);
      A.match(await text("#openingResult"), /拟日丙午，符合/);
      // 同为午日，六吉、符合冲日也不能取代开店所需的干格复核。
      await set(time, "2028-01-10T14:55:15");
      A.match(await text("#openingResult"), /拟日甲午，符合/);
      A.match(
        await text(heading),
        /普通开店未入选（己加辛，游魂入墓不取）.*时神六吉·青龙/
      );
      A.doesNotMatch(await text(heading), /本月开业首选|奇门催运纳吉六吉/);
      A.equal(await p.$(row + '[aria-pressed="true"]'), null);
      A.equal(await p.$("#openingPick"), null);
      await set("#time", "2027-08-23T05:16:47");
      await p.click("#openingCase summary");
      await p.select(year, "癸酉");
      await set(month, "2028-04");
      await p.click(run);
      A.match(await text(origin), /先冲开伏吟.*酉日.*戌日仅供对照/s);
      await set(time, "2028-04-19T00:55");
      A.match(await text("#openingResult"), /甲戌，仅合原问时支，未冲开伏吟/);
      A.equal(await p.$("#openingPick"), null);
      // 首选来自同一月表，点选回查不改原问。手填与换月不能冒充首选。
      await set("#time", "2026-12-27T12:31:24");
      await p.click("#openingCase summary");
      await p.select(year, "丙寅");
      A.equal(await p.$(origin), null);
      await set(month, "2027-02");
      await p.click(run);
      const pick = "#openingPick";
      A.match(
        await text(pick),
        /开业首选.*2027-02-04 00:55–02:55.*东北.*年命/s
      );
      A.equal((await p.$$(row)).length, 1);
      A.equal(await value(time), "");
      await p.click(pick);
      A.equal(await value(time), "2027-02-04T00:55");
      A.equal(await value("#time"), "2026-12-27T12:31:24");
      A.match(await text(heading), /本月开业首选/);
      A.match(await text(pick), /时神六吉·明堂.*天盘九天/s);
      A.doesNotMatch(await text(list), /2027-02-24/);
      A.match(
        await text(gate),
        /拟办时盘 · 东北开门 · 天盘九天 · 普通开店取重诈/
      );
      A.match(await text(gate), /本段至 02:55，不含截止时刻/);
      const support = "#openingResult .opening-support";
      A.doesNotMatch(await text(list), /拟日甲戌落乾六宫，未能生扶或比和/);
      await set(time, "2027-02-24T00:55");
      A.match(await text(gate), /正北开门 · 天盘六合 · 普通开店不取/);
      A.match(await text(heading), /太白入荧/);
      A.match(
        await text(support),
        /拟日甲戌落乾六宫，未能生扶或比和.*拟时乙丑落艮八宫与年命宫比和/
      );
      A.doesNotMatch(await text(heading), /本月开业首选/);
      await set(time, "2027-02-06T12:55");
      A.doesNotMatch(await text(gate), /普通开店取地遁/);
      A.match(await text(heading), /乙加己.*朱雀剔除/);
      A.doesNotMatch(await text(support), /甲戌|未能/);
      A.doesNotMatch(await text(heading), /本月开业首选/);
      await set(month, "2027-06");
      A.equal(await p.$(pick), null);
      await p.click(run);
      A.match(await text(list), /没有普通开店候选/);
      A.equal(await p.$(pick), null);
      await set("#time", "2031-05-05T04:01");
      await p.click("#openingCase summary");
      await p.select(year, "壬戌");
      await p.click(run);
      A.equal((await p.$$(row)).length, 2);
      A.match(
        await text(row),
        /开业首选.*2031-05-24.*开门落坎一宫，生年命所在的震三宫/s
      );
      A.ok(await p.$eval(pick, e => e.scrollWidth <= e.clientWidth + 1));
      const alternative = row + ":not(#openingPick)";
      A.match(
        await text(alternative),
        /拟日甲寅落艮八宫与日干宫同宫.*拟时乙丑落艮八宫与日干宫同宫.*更多项生扶或比和年命/
      );
      await p.click(alternative);
      A.match(await text(support), /拟日甲寅落艮八宫与日干宫同宫/);
      A.ok(await p.$eval(support, e => e.scrollWidth <= e.clientWidth + 1));
      A.doesNotMatch(await text(heading), /本月开业首选/);
      const oldPick = await p.$(pick);
      await p.click(pick);
      A.equal(await value(time), "2031-05-24T00:55");
      await set("#auxVal", "壬子");
      A.equal(await p.$(pick), null);
      A.equal(await value(time), "");
      await oldPick.evaluate(e => e.click());
      A.equal(await value(time), "");
      A.equal(await p.$(gate), null);
      await p.click(run);
      A.equal(await text(list), "");
      A.match(await text("#openingYearWarning"), /年支不一致/);
      await set("#auxVal", "壬戌");
      await p.click(run);
      A.match(await text(pick), /天德/);
      await p.emulateMediaType("print");
      A.equal(await p.$eval(pick, e => e.getClientRects().length), 0);
      await p.emulateMediaType("screen");
      await p.select(year, "");
      A.equal(await p.$(pick), null);
      await set("#auxVal", "");
      await set("#time", "2027-01-01T08:00");
      A.equal(await p.$(example + " figure"), null);
      await p.click("#openingCase summary");
      await p.select(year, "戊午");
      await set(month, "2027-02");
      await p.click(run);
      const hint = "#openingResult .gen-branches";
      A.equal((await p.$$(list + " .gen-branches")).length, 1);
      const buttons = await p.$$(row);
      await set(time, "2027-02-06T12:55");
      A.match(await text(hint), /原盘开门入艮墓 · 未时/);
      A.match(await text("#openingResult"), /乙克戊/);
      A.match(
        await text('#openingResult [data-slot="2"] .qf-note'),
        /拟时乙未/
      );
      await buttons[0].click();
      A.match(await text(hint), /不逢未申/);
      await set(time, "2027-02-09T14:55");
      A.match(await text(hint), /未日、申时/);
      A.match(
        await text('#openingResult [data-slot="2"] .qf-note'),
        /拟日己未、拟时.+申/
      );
      A.deepEqual(
        await p.$$eval("#openingCase,#openingRows button,#openingResult", ns =>
          ns.filter(n => n.scrollWidth > n.clientWidth + 1).map(n => n.id)
        ),
        []
      );
      if (process.argv[3])
        await (
          await p.$("#openingCase")
        ).screenshot({ path: process.argv[3] + "/gen" + width + ".png" });
      await set(time, "");
      A.equal(await p.$(hint), null);
      A.equal(await p.$(gate), null);
      await set("#time", "1939-12-01T12:10");
      await p.click("#openingCase summary");
      await p.select(year, "甲戌");
      await set(month, "1974-06");
      await p.click(run);
      A.match(await text(list), /1974-06-22 00:55–02:37:43/);
      await set(time, "1974-06-22T02:37:42");
      A.match(
        await text(gate),
        /东北开门.*取重诈.*本段至 02:37:43，不含截止时刻/
      );
      A.doesNotMatch(await text(heading), /本月开业首选/);
      A.ok(await p.$eval(gate, n => n.scrollWidth <= n.clientWidth + 1));
      await set(time, "1974-06-22T02:37:43");
      A.match(await text(gate), /正西开门.*普通开店不取/);
      A.doesNotMatch(await text(gate), /本段至|重诈/);
      for (const [stamp, expected] of [
        ["1939-12-23T02:05:50", /正东开门 · 天盘腾蛇 · 普通开店不取/],
        ["1939-12-23T02:05:51", /正北开门 · 天盘六合 · 普通开店不取/],
        ["2026-01-03T16:15", /正西开门 · 天盘腾蛇 · 普通开店不取/],
        ["2027-01-01T02:15", /西南开门 · 天盘值符 · 修造慎用 · 普通开店不取/],
      ]) {
        await set(time, stamp);
        A.match(await text(gate), expected);
        A.doesNotMatch(await text(heading), /本月开业首选/);
        A.ok(await p.$eval(gate, n => n.scrollWidth <= n.clientWidth + 1));
      }
      A.match(await text(heading), /坤二开门空亡、己击刑、甲入墓/);
      await set(time, "2027-02-09T08:55");
      A.match(await text(heading), /兑七开门天盘临腾蛇、悖格（丙加年干丁）/);
      A.doesNotMatch(await text(heading), /坤二开门|甲入墓|本月开业首选/);
      A.ok(await p.$eval(heading, n => n.scrollWidth <= n.clientWidth + 1));
      await set("#time", "2027-02-04T02:54");
      await p.click("#openingCase summary");
      await p.select(year, "甲子");
      await p.click(run);
      A.match(await text(list), /02:54–02:55/);
      A.equal((await p.$$(row)).length, 1);
      // 问盘和手填都保留秒。月候选仍取整分，不能被问时的秒数错设为无效。
      const asked = "2068-03-20T02:47:29";
      await set("#time", asked);
      await p.click("#openingCase summary");
      await p.select(year, "甲子");
      await p.click(run);
      const split = await p.$$(row);
      A.equal(split.length, 2);
      A.match(await split[0].evaluate(el => el.textContent), /02:48–02:48:43/);
      for (const [i, start] of ["02:48", "02:49"].entries()) {
        await split[i].click();
        A.equal(await value(time), "2068-03-20T" + start);
        A.equal(await p.$eval(time, e => e.validationMessage), "");
        A.match(await text("#openingResult h4"), /玄武慎用/);
        A.equal(await value("#time"), asked);
      }
      await set(time, "2068-03-20T02:47:28");
      A.match(await text("#openingResult"), /早于问事时间/);
      await set(time, asked);
      A.match(await text("#openingResult h4"), /02:47:29/);
      A.equal(await p.$(row + '[aria-pressed="true"]'), null);
      await set(time, "2099-12-31T23:59:59");
      A.equal(await p.$eval(time, e => e.validationMessage), "");
      A.match(await text("#openingResult h4"), /23:59:59/);
      A.match(await text("#openingResult figcaption"), /2068-03-20 02:47:29/);
      await p.select("#target", "mother");
      A.equal(await p.$("#openingCase"), null);
      await p.select("#target", "self");
      await p.click("input[name=presence][value=away]");
      A.equal(await p.$("#openingCase"), null);
      await p.click("input[name=presence][value=here]");
      await p.click("#chaibu");
      A.equal(await p.$("#openingCase"), null);
      await p.click("#yinpan");
      A.equal(await value(year), "");
      A.deepEqual(errors, []);
      console.log(
        width,
        "开业原例、整月开店、回看原盘、干支冲克、截段、换人、手填和打印隔离通过"
      );
    }
  } finally {
    await b.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
