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
    const text = s => p.$eval(s, n => n.textContent);
    const set = (s, v) =>
      p.$eval(
        s,
        (e, v) => {
          e.value = v;
          e.dispatchEvent(new Event("input", { bubbles: true }));
        },
        v
      );
    const fit = async () =>
      A.deepEqual(
        await p.$$eval(
          "body,#calendarReview,#timingForm,.when-group,.when-period,.study-span,.study-variant,#studyTime,.review-row,.when-pick,#sportCase,#meetingCase,.elec-board,[data-slot]",
          ns =>
            ns
              .filter(n => n.clientWidth && n.scrollWidth > n.clientWidth + 1)
              .map(n => [
                n.id || n.className || n.tagName,
                n.scrollWidth,
                n.clientWidth,
              ])
        ),
        []
      );
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 930 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.click("#yinpan");
      await p.click("#study");
      A.equal((await p.$$("#sub option")).length, 12);
      await p.select("#sub", "数学");
      await set("#time", "2024-05-03T12:55");
      A.match(await text("main"), /任务同干.*学科对照见坤二宫甲入墓/s);
      A.doesNotMatch(await text("main"), /有基础|壬入墓/);
      await p.select("#studyMode", "exam");
      await set("#time", "2027-01-08T00:00");
      A.match(
        await text("article"),
        /考生原宫临玄武，宫内见门迫、戊击刑.*思路中断/s
      );
      await fit();
      await set("#time", "2024-05-01T00:55");
      A.match(
        await text("main"),
        /学科对照见艮八宫庚击刑，离九宫辛击刑，不据生克判为强项.*考试对照见艮八宫庚击刑，兑七宫空亡、门迫/s
      );
      A.doesNotMatch(await text("main"), /有基础|壬击刑/);
      // 同样数学壬在离九，学生与学科无害，考试宫的限制只归考试。
      await set("#time", "2024-05-24T12:55");
      A.match(
        await text("main"),
        /数学取壬，原在离九宫。有基础.*考试对照见坎一宫空亡、门迫/s
      );
      A.doesNotMatch(await text("main"), /学科对照见|离九宫辛击刑/);
      await p.select("#sub", "体育");
      await set("#time", "2024-05-07T04:55");
      A.match(await text("main"), /马星.*巽四宫癸击刑/s);
      await fit();
      // 同校竞争者仅限本人普通面问。问时原宫不随所查年月移动。
      await set("#time", "2006-04-20T10:00");
      const originalTime = await p.$eval("#time", n => n.value);
      await p.click("#peerExample summary");
      await p.waitForSelector("#peerExample figure");
      A.match(
        await text("#peerExample"),
        /10:11.*13 段.*纸本问时复排 · 己巳时 08:55 至 10:55 前.*门迫、门反吟.*正西外圈丙壬.*未记当选结果/
      );
      A.equal((await p.$$("#peerExample [data-slot]")).length, 9);
      A.equal(await text('#peerExample [data-outer="9"]'), "丁");
      A.match(await text('#peerExample [data-slot="9"]'), /六合.*天任.*休门迫/);
      A.equal(await p.$eval("#time", n => n.value), originalTime);
      await fit();
      if (process.argv[3])
        await (
          await p.$("#peerExample")
        ).screenshot({ path: process.argv[3] + "/peer-" + width + ".png" });
      await p.emulateMediaType("print");
      A.equal(
        await p.$eval("#peerExample", n => getComputedStyle(n).display),
        "none"
      );
      await p.emulateMediaType("screen");
      await p.click("#peerExample summary");
      await p.click("#studyPeer");
      A.match(await text(".peer-reading"), /月干壬.*坎一宫水克离九宫火/);
      A.match(
        await text("#studyResult .review-key"),
        /同校竞争者·月干壬.*正北/
      );
      await p.click("#studyTeacher");
      A.match(await text("#studyResult"), /班主任与同校竞争者同宫/);
      A.equal((await p.$$("#studyResult [data-tone][data-slot]")).length, 3);
      await p.select("#studyModePick", "year");
      await set("#studyYear", "2008");
      A.match(await text(".teacher-reading"), /年支与问时年干同宫/);
      A.equal(
        (await text("#studyResult")).split("坎一宫水克离九宫火").length,
        2
      );
      await p.click("#studyTeacher");
      A.match(await text(".peer-reading"), /年支与问时月干同宫/);
      await set("#studyYear", "200");
      A.equal(await p.$("#studyResult figure"), null);
      await p.select("#studyModePick", "month");
      await set("#studyMonth", "2007-12");
      A.equal((await p.$$("#studyResult .peer-reading")).length, 2);
      A.match(await text("#studyResult"), /月支与问时月干同宫/);
      await fit();
      await p.click("#studyTeacher");
      await p.click("#studyPeer");
      A.equal(await p.$(".peer-reading"), null);
      A.ok(await p.$(".teacher-reading"));
      // 同结构测试时间，仅核日癸在乾、年丁在离，并非原案问时。
      await set("#time", "2007-02-08T11:00");
      await p.select("#studyModePick", "month");
      await set("#studyMonth", "2027-06");
      A.match(await text("#studyResult"), /交芒种.*月支巳.*月支午/s);
      A.equal((await p.$$("#studyResult [data-slot]")).length, 18);
      const monthRows = await p.$$("#studyResult .review-row");
      A.equal(monthRows.length, 4);
      await monthRows[3].click();
      A.equal(
        await p.$eval("[data-palace].current", e => e.dataset.palace),
        "9"
      );
      await fit();
      const stages = "#examComparison";
      const records = stages + " [data-records]";
      await p.click(stages + " summary");
      A.match(await text(stages), /11:14.*6 月 8 日考试.*8 月回访.*收件日不详/);
      A.equal(await text(records), "");
      const saveStage = async key => {
        await p.select(stages + " select", key);
        await p.click(stages + " [data-record]");
      };
      await saveStage("exam");
      await p.select("#studyModePick", "date");
      await set("#studyDate", "2027-05-12");
      await saveStage("scores");
      A.match(await text(stages + " [role=alert]"), /早于考试/);
      A.doesNotMatch(await text(records), /公布成绩/);
      await set("#studyDate", "2027-06-27");
      await saveStage("scores");
      await p.select("#studyModePick", "month");
      await set("#studyMonth", "2027-08");
      await saveStage("feedback");
      A.match(await text(records), /考试.*交芒种.*公布成绩.*回访.*交立秋/s);
      A.doesNotMatch(await text(records), /收到录取通知/);
      A.equal((await p.$$(records + " [data-slot]")).length, 9);
      await p.click(records + " button");
      A.equal(await p.$eval("#studyMonth", n => n.value), "2027-06");
      A.equal((await p.$$("#studyResult [data-slot]")).length, 18);
      await fit();
      if (width === 320 && process.argv[3])
        await (
          await p.$(stages)
        ).screenshot({ path: process.argv[3] + "/stages320.png" });
      await p.emulateMediaType("print");
      A.equal(await p.$eval(stages, n => getComputedStyle(n).display), "none");
      await p.emulateMediaType("screen");
      await p.click(stages + ' [aria-label="移除回访"]');
      A.doesNotMatch(await text(records), /回访/);
      await p.click(stages + " [data-clear]");
      A.equal(await text(records), "");
      await saveStage("notice");
      A.match(await text(records), /收到录取通知.*2027-06/);
      await set("#studyMonth", "2027-07");
      await saveStage("notice");
      A.doesNotMatch(await text(records), /2027-06/);
      A.match(await text(records), /2027-07/);
      await p.click(stages + " [data-clear]");
      await p.select("#studyModePick", "date");
      await set("#studyDate", "2027-06-08");
      await saveStage("exam");
      await p.select("#studyModePick", "month");
      await set("#studyMonth", "2027-06");
      await saveStage("scores");
      A.match(await text(records), /公布成绩.*午月.*缩小范围/s);
      A.doesNotMatch(await text(records), /巳月/);
      A.equal((await p.$$("#studyResult [data-slot]")).length, 9);
      // 改选回访不继承成绩的先后限制，也不直接记入或更改上方输入。
      await p.select(stages + " select", "feedback");
      A.doesNotMatch(await text(records), /回访/);
      A.match(await text("#studyResult"), /月支巳.*月支午/s);
      await p.click(stages + " [data-record]");
      await p.select(stages + " select", "scores");
      A.match(await text("#studyResult"), /公布成绩.*月支午/s);
      A.doesNotMatch(await text("#studyResult"), /月支巳/);
      await p.select(stages + " select", "exam");
      A.equal(await p.$eval("#studyMonth", n => n.value), "2027-06");
      A.match(await text("#studyResult"), /月支巳.*月支午/s);
      await p.click(stages + ' [aria-label="移除回访"]');
      await p.click(records + " button");
      await p.click(records + " .when-pick:nth-of-type(2) button");
      A.match(await text("#studyResult"), /公布成绩.*2027-06-08.*月支午/s);
      A.doesNotMatch(await text("#studyResult"), /月支巳/);
      await fit();
      if (width === 390 && process.argv[3])
        await (
          await p.$(stages)
        ).screenshot({ path: process.argv[3] + "/narrow390.png" });
      await p.click(stages + ' [aria-label="移除考试"]');
      A.match(await text(records), /巳月.*午月/s);
      A.equal((await p.$$("#studyResult [data-slot]")).length, 18);
      await p.click(stages + " [data-clear]");
      await p.click(stages + " summary");
      await set("#studyMonth", "2027-02");
      A.match(
        await text("#studyResult"),
        /交立春.*丙午年.*月支丑.*丁未年.*月支寅/s
      );
      A.equal(await p.$("#studyResult [aria-current=true]"), null);
      await p.select("#studyModePick", "year");
      A.equal(await text("#studyResult"), "");
      await set("#studyYear", "2007");
      A.equal(await p.$(".teacher-reading"), null);
      await p.click("#studyTeacher");
      A.match(await text("#studyResult .review-key"), /班主任·年干丁.*正南/);
      A.match(await text(".teacher-reading"), /离九宫火克乾六宫金.*辛击刑/);
      await set("#studyYear", "2014");
      A.match(await text(".teacher-reading"), /问时年干丁.*年支与问时年干同宫/);
      A.match(
        await text("#studyResult .review-key"),
        /年支午.*班主任·年干丁.*正南/
      );
      await fit();
      await p.click("#studyTeacher");
      A.doesNotMatch(await text("#studyResult"), /班主任/);
      await p.click('[name="presence"][value="away"] + span');
      A.equal(
        await p.$("#studyTeacher,#studyPeer,.peer-reading,#peerExample"),
        null
      );
      A.equal(await text(records), "");
      await p.click('[name="presence"][value="here"] + span');
      // 同宫的两个年份分别可选。立春日未给时刻时，两段都保留，回看只标当前一行。
      {
        await set("#time", "2007-04-27T13:17");
        await p.mouse.move(1, 1);
        const picked = () =>
          p.$$eval(".study-span button[aria-pressed=true]", ns =>
            ns.map(n => n.textContent.slice(0, 4))
          );
        const latest = "#studyResult button[aria-current=true]";
        const press = async (button, key, n) => {
          await button.focus();
          await p.keyboard.press(key);
          A.equal(
            await p.$eval(
              ".grid .current",
              el => document.activeElement === el && el.dataset.palace
            ),
            n
          );
          A.ok(
            (await text("#palaceInfo h3")).startsWith(
              n === "6" ? "乾六宫" : "坎一宫"
            )
          );
        };
        const years = await p.$$(".study-span button");
        for (const [i, year, pillar] of [
          [4, "2007", "丁亥"],
          [3, "2006", "丙戌"],
        ]) {
          await press(years[i], i === 4 ? "Enter" : "Space", "6");
          A.deepEqual(await picked(), [year]);
          A.equal(await p.$eval("#studyYear", n => n.value), year);
          A.ok((await text("#studyResult figcaption")).includes(pillar));
          const styles = await p.$$eval(
            ".study-span[data-selected] button",
            ns =>
              ns.map(n => {
                const s = getComputedStyle(n);
                return [
                  s.backgroundColor,
                  s.color,
                  s.fontWeight,
                  s.boxShadow,
                  s.borderLeftColor,
                ];
              })
          );
          A.equal(styles.length, 2);
          A.notDeepEqual(styles[0], styles[1]);
        }
        await p.select("#studyModePick", "date");
        for (const [date, expected, palaces] of [
          ["2007-04-28", ["2007"], ["6"]],
          ["2007-02-04", ["2006", "2007"], ["6", "6"]],
          ["2008-02-04", ["2007", "2008"], ["6", "1"]],
        ]) {
          await set("#studyDate", date);
          A.deepEqual(await picked(), expected);
          const entries = await p.$$("#studyResult button.review-row");
          A.equal(entries.length, expected.length * 2);
          const rows = entries.filter((_, i) => i % 2 === 0);
          if (expected.length === 2)
            A.match(
              await text("#studyResult"),
              /年柱与月柱同时更换.*月支丑.*月支寅/s
            );
          if (rows.length === 2) A.equal(await p.$(latest), null);
          for (const i of rows.length === 1 ? [0] : [1, 0, 1]) {
            await press(rows[i], i ? "Space" : "Enter", palaces[i]);
            A.equal((await p.$$(latest)).length, 1);
            A.equal(
              await rows[i].evaluate(n => n.getAttribute("aria-current")),
              "true"
            );
            A.deepEqual(await picked(), expected);
            A.equal(
              (await p.$$("#studyResult figcaption")).length,
              expected.length
            );
          }
          await fit();
        }
        await set("#studyDate", "2027-06-06");
        A.match(
          await text("#studyResult"),
          /交芒种，换月不换年.*月支巳.*月支午/s
        );
        await fit();
        await p.select("#studyMode", "subject");
        A.equal(await p.$("#studyResult,.study-span"), null);
        await p.select("#studyMode", "exam");
        A.equal(await text("#studyResult"), "");
        A.deepEqual(await picked(), []);
      }
      await p.select("#studyMode", "subject");
      await set("#time", "2007-02-08T10:55");
      await p.select("#sub", "英语");
      A.match(
        await text("main"),
        /英语取天英星、外盘辛，落兑七宫。门迫。同宫只作一条线索/
      );
      A.match(await text('[data-palace="7"]'), /英语/);
      await p.click("#zhirun");
      A.doesNotMatch(await text("main"), /外盘辛|外盘庚/);
      await p.click("#yinpan");
      await p.select("#sub", "政治");
      A.match(await text("main"), /甲随值符在乾六宫，丙在坤二宫/);
      await fit();
      await p.select("#sub", "体育");
      A.match(await text("main"), /马星在坤二宫/);
      await p.select("#sub", "经济");
      A.match(await text("main"), /经济取戊/);
      A.doesNotMatch(await text("main"), /政治取甲|体育取马星/);
      await p.select("#sub", "数学");
      await p.select("#target", "son");
      await p.select("#anchor", "female");
      await p.select("#targetHere", "away");
      await set("#time", "2027-02-05T17:33");
      A.match(
        await text("article .lead"),
        /数学取壬，原在离九宫。学生原在震三宫，转宫后两者同参震三宫/
      );
      A.match(await text("article"), /取法依据\s+W09 ¶5218.*W18/);
      await p.select("#targetHere", "here");
      A.doesNotMatch(await text("article .lead"), /两者同参/);
      await p.select("#targetHere", "away");
      await p.select("#anchor", "male");
      await set("#time", "2006-05-14T14:08");
      A.equal(await p.$("#studyChoice"), null);
      await p.select("#studyMode", "exam");
      await p.click(stages + " summary");
      await p.select("#studyModePick", "time");
      await set("#studyTime", "2027-06-08T09:00:01");
      await saveStage("exam");
      A.match(await text(records + " .review-key"), /孩子.*正西/);
      await p.click(stages + " summary");
      await p.click("#studyChoice summary");
      A.equal((await p.$$("#studyChoice [data-slot]")).length, 18);
      A.match(
        await text("#studyChoice"),
        /考生.*正西.*教材原例.*考生壬.*正东.*天盘乙.*东南.*未记最终录取结果/s
      );
      await fit();
      A.match(await text("article"), /考生原宫兑七，天辅在离九宫/);
      A.match(await text("#calendarReview"), /年支与天辅同宫.*2002 壬午/s);
      await p.click("#studyHistory summary");
      A.match(
        await text("#studyHistory"),
        /14:08.*上午.*三年前.*2002 壬午.*2003 癸未/
      );
      await p.click('#studyHistory [data-year="2002"]');
      A.equal(await p.$eval(".grid .current", x => x.dataset.palace), "9");
      A.match(
        await text("#studyResult .study-reading"),
        /午填实离九宫.*九天.*天辅.*杜门.*技术.*离九宫火克兑七宫金/s
      );
      A.doesNotMatch(
        await text("#studyResult .study-reading"),
        /录取|考上|必然/
      );
      A.match(
        await text("#studyResult .review-key"),
        /孩子.*正西.*年支午、天辅参考.*正南/s
      );
      A.equal((await p.$$("#studyResult .review-key span")).length, 2);
      await p.click('#studyHistory [data-year="2003"]');
      A.equal(await p.$eval(".grid .current", x => x.dataset.palace), "2");
      A.doesNotMatch(await text("#studyResult .study-reading"), /技术/);
      A.match(await text("#studyResult .study-reading"), /不以吉论/);
      A.equal((await p.$$("#studyResult .review-key span")).length, 3);
      await fit();
      await p.select("#studyMode", "subject");
      A.doesNotMatch(await text("#calendarReview"), /年支与天辅同宫|三年前/);
      await p.select("#anchor", "female");
      await set("#time", "2007-03-20T16:55");
      A.match(
        await text("#calendarReview"),
        /孩子取庚.*2003 癸未.*2004 甲申.*2005 乙酉.*2006 丙戌/s
      );
      A.deepEqual(
        await p.$$eval(".review-row", ns => ns.map(n => n.dataset.review)),
        ["2", "2", "7", "6", "6", "1"]
      );
      A.equal(await p.$(".study-variant"), null);
      A.match(
        await text(".study-span"),
        /未、申连续两年同宫.*2003 癸未.*2004 甲申/s
      );
      await p.click("#studyHistory summary");
      A.match(
        await text("#studyHistory"),
        /2003.*2006.*4 年.*3 宫.*未、申.*西南.*酉.*正西.*戌.*西北/s
      );
      A.equal((await p.$$("#studyHistory [data-slot]")).length, 9);
      A.match(
        await text("#studyHistory .history-lines"),
        /坤二.*门迫.*兑七.*门迫.*乾六.*丙入墓/s
      );
      A.doesNotMatch(await text("#studyHistory"), /2007|2008/);
      await p.click('#studyHistory [data-year="2004"]');
      A.match(await text("#studyResult"), /甲申年/);
      A.equal(await p.$eval(".grid .current", n => n.dataset.palace), "2");
      await p.click("#studyFamily summary");
      A.equal((await p.$$("#studyFamily [data-slot]")).length, 9);
      A.match(
        await text("#studyFamily"),
        /孩子宫克来问者宫.*2006 丙戌、2007 丁亥.*乾六宫.*天芮、死门.*临马星.*丙入墓/s
      );
      await p.click('#studyFamily [data-year="2007"]');
      A.match(await text("#studyResult"), /丁亥年/);
      A.equal(await p.$eval(".grid .current", n => n.dataset.palace), "6");
      await fit();
      await p.click("#studyFamily summary");
      await p.click('[data-review="7"]');
      A.equal(await p.$eval(".grid .current", n => n.dataset.palace), "7");
      await fit();
      await p.select("#target", "daughter");
      await p.select("#targetHere", "away");
      await set("#time", "2011-04-13T11:09");
      await p.select("#studyMode", "exam");
      await p.click("#studyChoice summary");
      const actual = "#studyChoice > figure",
        source = "#studyChoice .school-examples",
        selectCase = source + " select";
      A.equal(await p.$eval(selectCase, e => e.value), "daughter");
      A.match(
        await text(actual + " .review-key"),
        /考生戊、来问者戊 · 正东.*天盘癸 · 正西/
      );
      A.equal(await text(actual + ' [data-outer="3"]'), "辛");
      A.equal(await text(source + ' [data-outer="3"]'), "丙");
      A.equal(await text(source + ' [data-outer="2"]'), "丁戊");
      A.match(
        await text(source),
        /2011 年.*值符、天冲、伤门.*未记最终录取结果/s
      );
      await fit();
      if (process.argv[3])
        await (
          await p.$("#studyChoice")
        ).screenshot({ path: process.argv[3] + "/family" + width + ".png" });
      await p.emulateMediaType("print");
      A.equal(await p.$eval(source, e => getComputedStyle(e).display), "none");
      await p.emulateMediaType("screen");
      const prior = await p.$eval(actual, e => e.outerHTML);
      const edge = source + ' [data-outer="3"]',
        toggle = source + " button";
      const sourceBoard = source + " .review-board";
      const sourceBefore = await p.$eval(sourceBoard, e => e.outerHTML);
      await p.click(toggle);
      A.equal(await text(edge), "癸");
      A.match(await text(source), /常排暗干.*回看|回看.*常排暗干/s);
      await p.click(toggle);
      A.equal(await p.$eval(sourceBoard, e => e.outerHTML), sourceBefore);
      await p.select(selectCase, "son");
      A.equal(await text(edge), "丙");
      A.equal(await text(source + ' [data-outer="2"]'), "丁");
      A.match(await text(source), /原图暗干.*旬首.*地盘干己/);
      A.match(await text(source + ' [data-slot="5"]'), /己/);
      await fit();
      if (process.argv[3])
        await (
          await p.$(source)
        ).screenshot({ path: process.argv[3] + "/hidden" + width + ".png" });
      await p.click(toggle);
      A.equal(await text(edge), "戊");
      A.equal(await p.$eval(edge, n => n.getAttribute("aria-label")), "暗干戊");
      A.match(await text(source), /2006 年.*时干癸换壬/s);
      A.doesNotMatch(await text(source), /2011 年/);
      await p.select("#studyModePick", "date");
      await set("#studyDate", "2011-06-08");
      await p.click(stages + " summary");
      await saveStage("exam");
      const earlierRecords = await text(records);
      A.match(earlierRecords, /考试 · 2011-06-08/);
      A.doesNotMatch(earlierRecords, /收到录取通知/);
      await p.select(selectCase, "phone");
      A.match(
        await text(source),
        /2007 年.*考生庚.*日干戊.*下午五点以后.*调整环境.*已被录取.*未给出/s
      );
      A.equal(await text(source + ' [data-slot="5"]'), "");
      A.equal(await text(source + ' [data-outer="2"]'), "丙壬");
      await p.click(toggle);
      A.equal(await text(source + ' [data-slot="5"]'), "丙");
      A.equal(await text(source + ' [data-outer="2"]'), "壬丙");
      await p.click(toggle);
      A.equal(await text(source + ' [data-outer="2"]'), "丙壬");
      A.equal(await text(records), earlierRecords);
      await fit();
      await p.select(selectCase, "daughter");
      A.doesNotMatch(await text(source), /已被录取/);
      A.equal(await p.$eval(actual, e => e.outerHTML), prior);
      await p.click('[name="presence"][value="away"] + span');
      await p.select("#anchor", "female");
      await p.click("#studyChoice summary");
      A.match(
        await text(actual + " .review-key"),
        /考生戊 · 正东.*来问者壬 · 东北/
      );
      await p.click('[name="presence"][value="here"] + span');
      await p.select("#anchor", "female");
      await p.select("#studyMode", "subject");
      A.equal(await p.$("#studyChoice"), null);
      await set("#time", "2006-05-14T14:00");
      await p.click("#studyTransition summary");
      await p.click("#studyTransition button");
      A.equal(await p.$eval("#studyYear", e => e.value), "2008");
      A.equal(await p.$(".study-span[data-selected]"), null);
      A.match(await text("#studyResult"), /戊子年.*正北/);
      A.doesNotMatch(await text("#studyResult .review-key"), /月支/);
      await set("#time", "2099-06-01T12:00");
      A.match(await text("#studyTransition"), /超出历法范围/);
      A.equal(await p.$("#studyTransition button"), null);
      await set("#time", "2007-04-27T14:16");
      A.match(await text("#calendarReview"), /孩子取乙.*2008 戊子 · 次年正北/s);
      await p.click("#studyTransition summary");
      A.match(
        await text("#studyTransition"),
        /2006 丙戌、2007 丁亥.*乾六.*2008-02-04 19:00:27.*坎一.*14:16.*三个月后/s
      );
      A.equal((await p.$$("#studyTransition [data-slot]")).length, 9);
      await p.click("#studyTransition button");
      A.match(await text("#studyResult"), /戊子年.*正北/);
      A.doesNotMatch(await text("#studyResult .review-key"), /月支/);
      A.equal(await p.$eval(".grid .current", e => e.dataset.palace), "1");
      await fit();
      await p.select("#studyModePick", "time");
      await p.click(".study-variant summary");
      A.match(
        await text(".study-variant"),
        /5297.*乙入乾墓.*第十讲.*乙入坤墓/s
      );
      A.equal((await p.$$(".study-span")).length, 4);
      const chosen = ".study-span[data-selected]";
      await set("#studyTime", "2008-02-04T19:00:26");
      A.match(
        await text(chosen),
        /戌、亥连续两年同宫.*2006 丙戌.*2007 丁亥.*至 2008-02-04 19:00:27/s
      );
      A.match(await text("#studyResult"), /丁亥年.*分宫.*西北/);
      A.match(await text("#studyResult .review-key"), /月支丑/);
      await p.click("#studyResult button");
      A.equal(await p.$eval(".grid .current", x => x.dataset.palace), "6");
      await set("#studyTime", "2008-02-04T19:00:27");
      A.equal((await p.$$(chosen)).length, 1);
      A.match(await text(chosen), /2008 戊子.*2008-02-04 19:00:27 至/s);
      A.equal(await p.$(".grid .current"), null);
      A.equal(await text("#palaceInfo"), "");
      A.match(await text("#studyResult"), /戊子年.*正北/);
      A.match(await text("#studyResult .review-key"), /月支寅/);
      await set("#studyTime", "2005-08-10T17:22");
      A.match(await text("#studyResult"), /乙酉年.*同宫.*正西/);
      await fit();
      await set("#studyTime", "1993-08-01T17:30");
      A.equal(await p.$(chosen), null);
      A.match(await text("#studyResult"), /癸酉年.*同宫.*时段之外/s);
      await set("#studyTime", "");
      A.equal(await text("#studyResult"), "");
      const pick = v => p.select("#studyModePick", v);
      const key = "#studyResult .review-key";
      const board = () =>
        p.$$eval("#studyResult [data-slot]", slots =>
          slots.map(cell => {
            const copy = cell.cloneNode(true);
            copy.querySelector(".qf-note")?.remove();
            return [cell.dataset.slot, copy.innerHTML];
          })
        );
      await pick("year");
      A.equal(await p.$eval("#studyTime", n => n.parentElement.hidden), true);
      await set("#studyYear", "2008");
      A.match(await text(chosen), /2008 戊子/);
      A.match(await text("#studyResult"), /2008-02-04 19:00:27 至/);
      A.match(await text(key), /孩子.*正西.*年支子.*正北/s);
      const original = await board();
      A.equal(original.length, 9);
      await fit();
      await p.click("#studyResult button");
      A.equal(await p.$eval(".grid .current", n => n.dataset.palace), "1");
      await set("#studyYear", "2002");
      A.match(
        await text("#studyResult .study-reading"),
        /午填实离九宫，玄武、天芮、开门/
      );
      A.doesNotMatch(await text("#studyResult .study-reading"), /技术|天辅/);
      A.equal(await p.$(chosen), null);
      A.equal(await p.$(".grid .current"), null);
      A.match(await text("#studyResult"), /壬午年.*时段之外.*年支午.*正南/s);
      A.deepEqual(await board(), original);
      await set("#studyYear", "2100");
      A.match(await text("#studyResult"), /1901 至 2099/);
      A.equal(await p.$(key), null);
      await set("#studyYear", "");
      A.equal(await text("#studyResult"), "");
      await set("#studyYear", "2005");
      A.equal((await p.$$(key + " span")).length, 1);
      await pick("pillar");
      A.equal(await p.$eval("#studyYear", n => n.value), "");
      A.equal(await p.$(chosen), null);
      A.equal(await text("#studyResult"), "");
      A.equal((await p.$$("#studyPillar option")).length, 61);
      await p.select("#studyPillar", "乙酉");
      A.match(await text(key), /孩子、年支酉.*正西/);
      A.equal((await p.$$(key + " span")).length, 1);
      A.equal(await p.$(chosen), null);
      A.match(await text("#studyResult"), /不指定年份/);
      A.doesNotMatch(await text("#studyResult"), /2005|时段之外/);
      A.deepEqual(await board(), original);
      await fit();
      await p.select("#studyPillar", "");
      A.equal(await text("#studyResult"), "");
      await p.select("#studyPillar", "甲午");
      await pick("time");
      A.equal(await p.$eval("#studyPillar", n => n.value), "");
      A.equal(await text("#studyResult"), "");
      await set("#studyTime", "2008-02-04T19:00:26");
      A.deepEqual(await board(), original);
      A.match(await text(key), /年支亥.*西北/);
      await pick("year");
      A.equal(await p.$eval("#studyTime", n => n.value), "");
      await set("#studyYear", "2008");
      await fit();
      await set("#time", "2024-05-27T12:55");
      A.equal(await p.$(".study-variant"), null);
      await pick("year");
      await set("#studyYear", "2030");
      A.match(
        await text("#studyResult"),
        /庚戌年.*时段之外.*孩子原宫坤二宫见门迫、乙入墓.*乙入乾墓/s
      );
      await p.click("#studyResult .study-variant summary");
      await fit();
      await set("#studyYear", "2024");
      A.equal(await p.$(".study-variant"), null);
      A.match(
        await text("#studyResult"),
        /孩子原宫坤二宫见门迫、乙入墓.*年支所到的巽四宫见空亡/s
      );
      await set("#studyYear", "2027");
      A.equal((await text("#studyResult")).match(/乙入墓/g)?.length, 1);
      A.match(await text(key), /孩子、年支未.*西南/);
      await p.select("#target", "self");
      A.equal(await p.$("#studyChoice"), null);
      A.equal(await p.$("#calendarReview"), null);
      await p.click("#space");
      await set("#time", "2028-04-04T11:30");
      const noSeatTime = async () => {
        A.equal(await p.$("#timingForm,#timingResult,#timing"), null);
        A.equal(await p.$eval("#seat", e => e.value), "");
      };
      await noSeatTime();
      await p.select("#seat", "右后");
      await p.click("#auxBox summary");
      await p.select("#kind", "seat");
      await p.select("#auxSeat", "fixed");
      const fixedSeat = async () => {
        for (const id of ["#auxSeat", "#seat"])
          A.equal(await p.$eval(id, e => e.value), "fixed");
        A.match(await text("#auxResult"), /固定座位.*W27/);
        A.match(await text("article .lead"), /固定座位/);
        A.equal(await p.$("#timingResult"), null);
        A.ok(await p.$("#meetingDate"));
        await fit();
      };
      await fixedSeat();
      await p.select("#seat", "前");
      A.match(await text("#timingResult"), /预测师前方/);
      A.equal(await text("#auxResult"), "");
      await p.select("#seat", "fixed");
      await fixedSeat();
      await p.select("#auxSeat", "后");
      await noSeatTime();
      A.match(await text("#auxResult"), /后方看坎一宫/);
      await p.click("#auxBox summary");
      await p.select("#seat", "右后");
      // 两处可各自对照，辅助定位不改座位应期，也不影响会议实方。
      const seatTiming = await text("#timingResult");
      const seatConflict = async () => {
        const note = await text("#seatWarning");
        A.match(note, /方位页选了右后方，辅助定位选了左前方.*应期仍按右后方/);
        A.ok((await text("#auxResult")).includes(note));
        A.match(await text("#auxResult"), /左前方看巽四宫/);
        A.equal(await text("#timingResult"), seatTiming);
        await fit();
      };
      await p.click("#auxBox summary");
      await p.select("#auxSeat", "左前");
      await seatConflict();
      await p.select("#auxSeat", "右后");
      A.equal(await p.$("#seatWarning"), null);
      await p.select("#auxSeat", "左前");
      await p.select("#kind", "year");
      A.equal(await p.$("#seatWarning"), null);
      await p.select("#kind", "seat");
      await p.click("#auxBox summary");
      await seatConflict();
      const keySeat = "#timingResult .review-key";
      A.match(await text(keySeat), /填实 戌、亥 · 右后方.*辰、巳 · 左前方/);
      const seatJump = await p.$(keySeat + ' [data-review-palace="4"]');
      await seatJump.press("Enter");
      A.equal(await p.$eval(".grid .current", e => e.dataset.palace), "4");
      await p.click(keySeat + ' [data-review-palace="6"]');
      A.equal(await p.$eval(".grid .current", e => e.dataset.palace), "6");
      const seatMonth = await text("#timingResult");
      A.match(seatMonth, /预测师右后方.*乾六宫.*乙卯月/s);
      A.match(seatMonth, /本宫填实.*壬戌.*2028-10-08 02:08:18\.926/s);
      A.match(seatMonth, /对宫冲实.*丙辰.*2028-04-04 14:02:59\.066/s);
      A.match(seatMonth, /不能当作会议实方/);
      A.equal((await p.$$("#timingResult [data-slot]")).length, 9);
      await fit();
      await set("#meetingDate", "2028-04-04");
      A.equal(await text("#meetingResult"), "");
      await p.select("#meetingDirection", "2");
      A.match(await text("#meetingResult"), /己未日 · 填实西南/);
      A.equal(await text("#timingResult"), seatMonth);
      await p.select("#timingUnit", "hour");
      A.match(await text("#timingResult"), /当期为庚午时.*22:55/s);
      await seatJump.evaluate(e => e.click());
      A.equal(await p.$eval(".grid .current", e => e.dataset.palace), "6");
      A.match(await text("#meetingResult"), /己未日 · 填实西南/);
      await fit();
      await p.select("#seat", "");
      await noSeatTime();
      await p.select("#seat", "前");
      A.match(await text("#timingResult"), /预测师前方.*离九宫/s);
      await p.select("#relation", "solo");
      await noSeatTime();
      await p.select("#relation", "ordinary");
      await p.select("#seat", "右后");
      A.equal(await text("#timingResult"), seatMonth);
      await p.click('[name="presence"][value="away"] + span');
      await noSeatTime();
      await p.click('[name="presence"][value="here"] + span');
      await noSeatTime();
      await p.select("#seat", "右后");
      A.equal(await text("#timingResult"), seatMonth);
      await p.select("#target", "mother");
      await noSeatTime();
      await p.select("#targetHere", "here");
      A.equal(await p.$("#friendReview"), null);
      await p.select("#seat", "右后");
      A.equal(await p.$("#timingResult"), null);
      await p.select("#target", "self");
      await noSeatTime();
      // W21 同年朋友的年干只看当下问盘，不拿课堂原文落点替代用户的近远取法。
      const wording = "#friendReview label:first-child select",
        stem = "#friendReview label:last-child select",
        friend = () => text("#friendReview p");
      const friendMarks = () =>
        p.$$eval("#friendReview [data-slot][data-tone]", cells =>
          cells
            .sort((a, b) => a.dataset.tone - b.dataset.tone)
            .map(e => [
              Number(e.dataset.slot),
              e.querySelector(".qf-note").textContent,
            ])
        );
      await set("#time", "2005-11-27T15:34");
      await p.click("#friendReview summary");
      A.equal(await p.$("#friendReview figure"), null);
      A.match(await friend(), /按在场看.*暂不定宫/);
      await p.select(stem, "甲");
      A.match(await friend(), /甲随值符.*艮八宫.*伏吟近转.*震三宫/);
      A.deepEqual(await friendMarks(), [
        [8, "年干甲 · 东北"],
        [3, "伏吟近转 · 正东"],
      ]);
      const friendPan = () =>
        p.$$eval("#friendReview [data-slot]", nodes =>
          nodes.map(n => {
            const copy = n.cloneNode(true);
            copy.querySelector(".qf-note")?.remove();
            return copy.textContent;
          })
        );
      const firstPan = await friendPan();
      A.equal(firstPan.length, 9);
      for (const mode of ["absent", "proxy"]) {
        await p.select(wording, mode);
        A.match(await friend(), /按不在场看.*艮八宫.*伏吟远转.*乾六宫/);
        A.deepEqual(await friendMarks(), [
          [8, "年干甲 · 东北"],
          [6, "伏吟远转 · 西北"],
        ]);
        A.deepEqual(await friendPan(), firstPan);
      }
      await p.select(stem, "壬");
      A.match(await friend(), /乾六宫.*离九宫.*到此为止/);
      A.deepEqual(await friendMarks(), [
        [6, "年干壬 · 西北"],
        [9, "伏吟远转 · 正南"],
      ]);
      await fit();
      await set("#time", "2007-04-24T18:55");
      A.match(await friend(), /按在场看.*暂不定宫/);
      await set("#meetingDate", "2007-05-15");
      A.equal(await text("#meetingResult"), "");
      await p.select("#meetingDirection", "7");
      A.match(await text("#meetingResult"), /己酉日 · 填实正西/);
      await set("#meetingClock", "22:54");
      A.match(await text("#meetingResult"), /己酉日 · 填实正西/);
      await p.click("#meetingResult button");
      A.match(await text("#meetingResult .review-key"), /实方、日支酉 · 正西/);
      const beforeCase = await text("#meetingResult");
      const currentChart = await text(".grid");
      await p.click("#friendReview summary");
      await p.select(stem, "戊");
      A.match(await friend(), /艮八宫.*近空.*震三宫/);
      A.deepEqual(await friendMarks(), [
        [8, "年干戊 · 东北"],
        [3, "近空 · 正东"],
      ]);
      await p.select(wording, "proxy");
      A.match(await friend(), /艮八宫.*远空.*乾六宫/);
      A.deepEqual(await friendMarks(), [
        [8, "年干戊 · 东北"],
        [6, "远空 · 西北"],
      ]);
      await p.select(stem, "庚");
      A.match(await friend(), /乾六宫.*仍看原宫/);
      A.deepEqual(await friendMarks(), [[6, "年干庚 · 西北"]]);
      await p.select(stem, "");
      A.match(await friend(), /按不在场看.*暂不定宫/);
      A.equal(await p.$("#friendReview figure"), null);
      await noSeatTime();
      A.equal(await p.$eval("#seatCases", el => el.open), false);
      await p.click("#seatCases summary");
      A.equal(await p.$("#seatCases [data-review-palace]"), null);
      A.match(
        await text("#seatCases"),
        /来问者乙 · 左后方.*来问者癸 · 右后方/s
      );
      const boards = await p.$$eval("#seatCases figure", figs =>
        figs.map(fig => [
          fig.querySelectorAll("[data-slot]").length,
          ...Array.from(
            fig.querySelectorAll("[data-slot][data-tone]"),
            el =>
              el.dataset.slot +
              ":" +
              el.querySelector(".qf-note").textContent.split(" · ")[0]
          ).sort(),
        ])
      );
      A.deepEqual(boards, [
        [9, "2:本人乙", "3:姐姐丙", "4:月干丁", "8:另看"],
        [9, "6:姐姐甲", "8:来问者乙", "9:另看"],
        [9, "3:先看", "6:来问者癸", "8:再看", "9:朋友壬"],
      ]);
      A.match(
        await text("#seatCases"),
        /星门全伏吟.*14:00 仅为未时试排.*16:00 仅为申时试排/s
      );
      A.match(
        await text("#seatCases"),
        /W21 ¶145–146.*甲午辛.*¶157.*戊辛.*¶167.*W26 ¶355.*值符戊.*主干辛、寄干戊/s
      );
      A.match(
        await text("#seatCases"),
        /W26 ¶389.*离九.*震三.*艮八.*¶446.*震三.*离九.*乾六.*与近表一致.*不能从转向倒推/s
      );
      const fig = i => "#seatCases figure:nth-of-type(" + i + ")";
      A.equal((await p.$$("#seatCases [data-playing]")).length, 0);
      for (const i of [1, 3]) {
        const select = fig(i) + " [data-friend-case]";
        const result = fig(i) + " [aria-live]";
        A.match(
          await text(result),
          i === 1
            ? /原题按朋友在场。艮八伏吟近转，参看震三/
            : /原题按朋友在场。离九不空.*仍看离九/
        );
        for (const v of ["proxy", "absent"]) {
          await p.select(select, v);
          A.match(
            await text(result),
            i === 1
              ? /假设朋友不在场。艮八伏吟远转，参看乾六/
              : /假设朋友不在场。离九不空.*仍看离九/
          );
          A.match(await text(fig(4 - i) + " [aria-live]"), /原题按朋友在场/);
        }
        await p.select(select, "about");
        A.match(await text(result), /原题按朋友在场/);
      }
      for (const [i, step, end] of [
        [1, "8-6", 6],
        [1, "6-9", 9],
        [2, "6-9", 9],
        [3, "9-3", 3],
        [3, "3-8", 8],
      ]) {
        const selector = fig(i) + ' [data-seat-step="' + step + '"]';
        await p.click(selector);
        const move = await p.$eval(selector, b => [
          Array.from(
            b.closest("figure").querySelectorAll("[data-playing]"),
            e => Number(e.dataset.slot)
          ),
          b.parentElement.nextElementSibling.textContent,
          b.getAttribute("aria-pressed"),
        ]);
        A.deepEqual(move[0], [end]);
        A.match(move[1], /与远表一致/);
        A.equal(move[2], "true");
        await fit();
      }
      await fit();
      await p.emulateMediaType("print");
      A.equal(
        await p.$eval("#seatCases", e => getComputedStyle(e).display),
        "none"
      );
      A.equal(
        await p.$eval("#friendReview", e => getComputedStyle(e).display),
        "none"
      );
      await p.emulateMediaType("screen");
      await p.click("#seatCases summary");
      A.match(await friend(), /按不在场看.*暂不定宫/);
      A.equal(await text("#meetingResult"), beforeCase);
      A.equal(await text(".grid"), currentChart);
      A.equal(await p.$eval(".grid .current", el => el.dataset.palace), "7");
      await p.click("#meetingCase summary");
      const selected = () =>
        p.$$eval("#meetingCase [data-playing]", els =>
          els.map(x => x.dataset.slot)
        );
      A.equal((await p.$$("#meetingCase [data-slot]")).length, 9);
      const meetingSource = await text("#meetingCase");
      A.match(
        meetingSource,
        /邢总的员工大会.*2007-04-24 19:10.*W09 .*未记问事分钟.*419–420页/
      );
      A.match(
        meetingSource,
        /苏总的中层扩大会议.*2007-04-24 19:04.*369–371页.*未给公历日期.*平台在兑.*时干壬在坎.*丁加戊/
      );
      A.match(
        meetingSource,
        /图中格留白.*丙壬.*复排.*中格丙.*壬丙.*W26.*主判为庚/
      );
      A.equal(await text('#meetingCase [data-slot="5"]'), "丙");
      A.equal(await text('#meetingCase [data-outer="2"]'), "庚");
      A.equal(await p.$eval("#time", e => e.value), "2007-04-24T18:55");
      A.deepEqual(await selected(), ["9"]);
      A.match(
        await text("[data-meeting-note]"),
        /丙午日 · 午填实正南.*2007-05-11 22:55 至 2007-05-12 22:55.*地盘庚/
      );
      A.match(
        await text("[data-meeting-gods]"),
        /正南标“天”.*天盘为九天.*地盘为太阴/
      );
      await p.click("#meetingGods > summary");
      const tableRows = await p.$$eval("#meetingGods table", tables =>
        tables.map(t =>
          Array.from(t.tBodies[0].rows, r =>
            Array.from(r.cells, v => v.textContent)
          )
        )
      );
      A.deepEqual(
        tableRows.map(t => t.length),
        [8, 8]
      );
      A.deepEqual(tableRows[0][4], ["正西", "蛇", "腾蛇", "白虎"]);
      A.deepEqual(tableRows[1][1], ["正南", "腾蛇", "腾蛇", "值符"]);
      A.deepEqual(tableRows[1][2], ["西南", "值符", "值符", "九天"]);
      A.match(
        await text("#meetingGods"),
        /第五期择吉课.*2005-08-01 9时.*只记九时.*时干乙入中.*旬首壬在离九.*两张原问图保留原注.*奇门催运纳吉.*天盘见腾蛇或任一盘见白虎即剔除该时方，修造慎用只作提醒.*所有涉及八神的格均按地盘判断/s
      );
      A.doesNotMatch(await text("#meetingGods"), /仍待裁定/);
      A.equal(await p.$("#meetingGods button,#meetingGods input"), null);
      await p.emulateMediaType("print");
      for (const s of ["#meetingGods", "[data-meeting-gods]"])
        A.equal(await p.$eval(s, e => e.offsetWidth), 0);
      await p.emulateMediaType("screen");
      await fit();
      await p.click('[data-purpose="7"]');
      A.deepEqual(await selected(), ["7"]);
      A.match(
        await text("[data-meeting-note]"),
        /己酉日 · 酉填实正西.*图为丁加戊，正文为戊加戊.*杜门、腾蛇/
      );
      A.match(
        await text("[data-meeting-gods]"),
        /正西标“蛇”.*天盘为腾蛇.*地盘为白虎/
      );
      A.equal(await text(".grid"), currentChart);
      A.equal(await p.$eval("#time", e => e.value), "2007-04-24T18:55");
      A.equal(await text("#meetingResult"), beforeCase);
      A.equal(await p.$eval(".grid .current", x => x.dataset.palace), "7");
      await fit();
      if (process.argv[3])
        await (
          await p.$("#meetingCase")
        ).screenshot({ path: process.argv[3] + "/meeting-" + width + ".png" });
      await p.click('[data-purpose="9"]');
      A.deepEqual(await selected(), ["9"]);
      await p.click("#meetingCase summary");
      await set("#meetingClock", "22:55");
      A.match(
        await text("#meetingResult"),
        /已换次日日柱.*庚戌日 · 未填实正西/
      );
      A.equal(await p.$(".grid .current"), null);
      await p.click("#meetingResult button");
      A.equal(await p.$eval(".grid .current", x => x.dataset.palace), "6");
      await fit();
      await set("#meetingClock", "");
      A.match(await text("#meetingResult"), /己酉日 · 填实正西/);
      await set("#meetingDate", "2007-05-12");
      A.match(await text("#meetingResult"), /丙午日 · 未填实正西/);
      await p.click("#meetingCycle summary");
      A.match(await text("#meetingCycle"), /2007-05-15 · 己酉日/);
      await p.click("#meetingCycle button");
      A.equal(await p.$eval(".grid .current", x => x.dataset.palace), "7");
      await set("#meetingClock", "22:55");
      A.equal(await p.$(".grid .current"), null);
      await p.click("#meetingCycle summary");
      A.match(await text("#meetingCycle"), /2007-05-14 · 己酉日/);
      A.doesNotMatch(await text("#meetingCycle button"), /2007-05-15/);
      A.match(
        await text("#meetingCycle small"),
        /2007-05-14 22:55 至 2007-05-15 22:55/
      );
      await fit();
      await set("#meetingClock", "");
      await p.select("#meetingDirection", "6");
      await p.click("#meetingCycle summary");
      A.match(
        await text("#meetingCycle"),
        /2007-05-16 · 庚戌日.*2007-05-17 · 辛亥日/s
      );
      await p.click("#meetingCycle button:last-of-type");
      A.equal(await p.$eval(".grid .current", x => x.dataset.palace), "6");
      await fit();
      await p.select("#meetingDirection", "");
      A.equal(await p.$("#meetingCycle,.grid .current"), null);
      await p.select("#meetingDirection", "9");
      A.match(await text("#meetingResult"), /丙午日 · 填实正南/);
      await p.click("#meetingResult button");
      A.match(await text("#palaceInfo"), /离九/);
      await fit();
      await set("#meetingDate", "");
      A.equal(await text("#meetingResult"), "");
      await set("#time", "2031-09-15T00:02");
      await set("#meetingDate", "2031-09-15");
      await p.select("#meetingDirection", "9");
      A.match(await text("#meetingResult"), /填实正南.*离九宫门迫，不以吉论/s);
      await p.select("#meetingDirection", "");
      A.equal(await text("#meetingResult"), "");
      await p.click("#sport");
      A.equal(await p.$("#meetingCase,#seatCases,#friendReview"), null);
      await set("#time", "2031-09-13T18:02");
      A.equal(await text("#target option:checked"), "本人（参赛一方）");
      A.match(
        await text("#contestRound"),
        /乾六宫丙入墓，艮八宫丁入墓。原宫受限，不计助力/
      );
      await p.select("#relation", "solo");
      A.equal(
        await text("#relation option:checked"),
        "预测师自占（双方均未到场）"
      );
      A.doesNotMatch(await text("#contestRound"), /原宫受限|乾六宫丙入墓/);
      const beforeBid = await text("#contestRound");
      await p.click("#bidCases summary");
      await p.waitForSelector("#bidCases [data-slot]");
      for (const [i, pattern] of [
        /近空转离九宫.*远空转艮八宫/,
        /马星在坤二宫/,
        /景门受迫/,
        /11＋1＋15＋6＝33.*不计应期命中/,
        /正文时刻与图中乙巳时/,
        /表头已过 10:55/,
      ].entries()) {
        await p.select("#bidCases select", String(i));
        A.match(await text("#bidCases"), pattern);
        A.equal((await p.$$("#bidCases [data-slot]")).length, i === 3 ? 27 : 9);
        A.equal((await p.$$("#bidCases .bid-day")).length, Number(i === 3));
        if (i !== 3) A.doesNotMatch(await text("#bidCases"), /W06 电话取法/);
        if (i === 3) {
          A.match(
            await text("#bidCases"),
            /原图 · 阳七局.*远转乾六宫，与我方同宫。申日冲实标事原宫.*阴盘复排 · 阳六局.*远转艮八宫，与我方分宫。申日未直接冲填标事原宫/
          );
          A.match(
            await text("#bidCases"),
            /W14 第 986–987 段.*W06 第 409、414 段.*分歧待核/
          );
          A.match(
            await text("#bidCases"),
            /当晚获讯.*22:55.*无法确认.*三法.*乙在震三宫/
          );
          const paper = "#bidCases .bid-day>div:nth-child(2) ";
          A.match(
            await text(paper.trim()),
            /纸页 278 · 阳七局.*远转乾六宫，与我方同宫。申日冲实标事原宫/
          );
          A.equal(await text(paper + '[data-slot="5"]'), "");
          A.equal(await text(paper + '[data-outer="1"]'), "壬丙");
          A.equal(await text(paper + '[data-outer="2"]'), "癸");
          A.equal(await text(paper + '[data-slot="6"] .qf-bird'), "禽");
          const source = "#bidCases .bid-day>div:first-child ";
          A.match(
            await text(source.trim()),
            /W14 原例.*我方壬在乾六宫.*W06 电话取法.*我方庚在兑七宫.*与对手同宫/
          );
          A.match(
            await text("#bidCases .bid-day>div:last-child"),
            /W14 原例.*我方壬在坤二宫.*W06 电话取法.*我方庚在兑七宫.*与双方分宫/
          );
          A.match(
            await text(source + '[data-slot="6"] .qf-note'),
            /我方、远转/
          );
          A.equal(await text(source + '[data-slot="5"]'), "己");
          A.equal(await text(source + '[data-outer="2"]'), "丙");
          A.equal((await p.$$(source + ".qf-void")).length, 2);
          A.equal(await text(source + '[data-slot="6"] .qf-bird'), "禽");
          A.equal(
            await p.$$eval("#bidCases .qf-harm", nodes =>
              nodes.every(
                n =>
                  n.getBoundingClientRect().bottom <=
                  n.closest("[data-slot]").getBoundingClientRect().bottom
              )
            ),
            true
          );
          const stacked = await p.$$eval(
            "#bidCases figure",
            ns =>
              ns[1].getBoundingClientRect().top >
              ns[0].getBoundingClientRect().bottom
          );
          A.equal(stacked, width < 1280);
          if (process.argv[3])
            await (
              await p.$("#bidCases")
            ).screenshot({
              path: process.argv[3] + "/bid-day-" + width + ".png",
            });
        }
        A.equal(
          (await p.$$("#bidCases [data-slot][data-tone]")).length,
          [5, 3, 2, 12, 0, 0][i]
        );
        A.equal(await text("#contestRound"), beforeBid);
        await fit();
        if (i === 0 && width === 320 && process.argv[3])
          await (
            await p.$("#bidCases")
          ).screenshot({ path: process.argv[3] + "/bid320.png" });
      }
      await p.emulateMediaType("print");
      A.equal(
        await p.$eval("#bidCases", n => getComputedStyle(n).display),
        "none"
      );
      await p.emulateMediaType("screen");
      await p.select("#contestNear", "second");
      A.match(await text("#contestRound"), /原宫受限/);
      await p.select("#contestNear", "equal");
      A.doesNotMatch(await text("#contestRound"), /原宫受限/);
      await fit();
      await p.select("#relation", "ordinary");
      await set("#time", "2005-10-02T19:17");
      A.equal(await p.$("#contestNear"), null);
      A.match(await text("article .lead"), /震三宫木克坤二宫土/);
      A.doesNotMatch(await text("article .lead"), /离九|坎一/);
      A.match(await text("#contestRound"), /震三宫木克坤二宫土/);
      A.equal((await p.$$("#contestRound [data-slot]")).length, 9);
      A.equal((await p.$$("#contestRound .review-key span")).length, 2);
      await p.select("#relation", "solo");
      A.equal((await p.$$("#contestRound button")).length, 1);
      A.match(await text("#contestRound"), /暂不分主客/);
      A.equal((await p.$$("#contestRound .review-key span")).length, 1);
      await p.select("#contestNear", "first");
      A.match(
        await text("#contestRound"),
        /第一方（近场一方） · 日己.*第二方（远场一方） · 月乙.*观众 · 时甲.*赛场与日干同宫/s
      );
      await p.click("#contestRound button");
      A.equal(await p.$eval(".grid .current", n => n.dataset.palace), "3");
      await p.select("#contestNear", "equal");
      A.equal(await p.$(".grid .current"), null);
      A.equal((await p.$$("#contestRound button")).length, 1);
      await p.select("#contestNear", "second");
      A.match(
        await text("#contestRound"),
        /第二方（近场一方） · 日己.*第一方（远场一方） · 月乙/s
      );
      await p.click("#contestRound button:nth-child(2)");
      const current = () => p.$eval(".grid .current", n => n.dataset.palace);
      A.equal(await current(), "2");
      await p.click("#sportCase summary");
      A.match(await text("#sportCase summary"), /19:17.*时间冲突/);
      A.match(await text("#sportCase [data-case-time]"), /不计入赛前应期验证/);
      const active = () =>
        p.$$eval("#sportCase [data-playing]", els =>
          els.map(n => n.dataset.n).sort()
        );
      A.equal((await p.$$("#sportCase [data-slot]")).length, 9);
      A.match(await text('#sportCase [data-n="3"]'), /主队 · 观众/);
      A.doesNotMatch(await text('#sportCase [data-n="1"]'), /客转入/);
      A.deepEqual(await active(), ["2", "3"]);
      A.match(await text("#sportCase .case-legend"), /客队 · 西南/);
      await p.click('[data-stage="late"]');
      A.deepEqual(await active(), ["1", "3"]);
      A.match(
        await text("#sportCase .case-legend"),
        /主队与观众 · 正东.*客队转入 · 正北/
      );
      await fit();
      if (process.argv[3])
        await (
          await p.$("#sportCase")
        ).screenshot({ path: process.argv[3] + "/late-" + width + ".png" });
      A.equal(await current(), "2");
      A.match(await text('#sportCase [data-n="1"]'), /客转入/);
      A.match(
        await text("#sportCase [data-play]:not([hidden])"),
        /坎一宫水生震三宫木/
      );
      await p.click('[data-stage="open"]');
      A.deepEqual(await active(), ["2", "3"]);
      A.equal(await current(), "2");
      await fit();
      if (process.argv[3])
        await p
          .$("#sportCase")
          .then(n =>
            n.screenshot({ path: process.argv[3] + "/sport-" + width + ".png" })
          );
      await set("#time", "2005-10-02T19:18");
      A.equal(await p.$eval("#contestNear", n => n.value), "unknown");
      A.equal(await p.$("#sportCase[open]"), null);
      A.equal(await p.$("#bidCases[open]"), null);
      await p.click("#chaibu");
      A.equal(await p.$("#calendarReview"), null);
      await p.click("#yinpan");
      await p.click("#health");
      A.equal(await text("#relation option:checked"), "预测师自占");
      A.equal(await text("#target option:checked"), "本人");
      A.equal(await p.$("#calendarReview,#timingResult"), null);
      A.deepEqual(errors, []);
      console.log(
        width,
        "学业分段、立春前后一秒、表外同支、异文隔离、座位冲填与换人清空、会议换日换方、主客原盘、他法及健康清空通过"
      );
    }
  } finally {
    await b.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
