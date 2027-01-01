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
    const fit = async () =>
      A.deepEqual(
        await p.$$eval(
          "body,#openingCase,#openingTime,#openingResult,.schedule-pair,#timingForm,.when-pick,.when-group,#electMatches button,.elec-panel",
          nodes =>
            nodes
              .filter(n => n.clientWidth && n.scrollWidth > n.clientWidth + 1)
              .map(n => n.id || n.className || n.tagName)
        ),
        []
      );
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 920 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.click("#yinpan");
      await p.click("#money");
      await set("time", "2007-10-05T12:00");
      await p.click('main [data-palace="3"]');
      const voidPanel = "#palaceInfo .void-example";
      await p.click(voidPanel + " summary");
      await p.waitForSelector(voidPanel + " table");
      A.match(
        await text(voidPanel),
        /九星天蓬天辅天蓬.*天盘丁丁丁.*地盘壬壬壬.*暗干戊辛戊.*实务取象/s
      );
      A.equal((await p.$$(voidPanel + " [data-slot]")).length, 18);
      A.ok(await p.$eval(voidPanel, n => n.scrollWidth <= n.clientWidth + 1));
      const review = voidPanel + " .void-check";
      const item = review + " input[type=text]";
      await p.focus(item);
      await p.keyboard.sendCharacter("\u200b\u2060");
      A.equal(await p.$(review + " input[type=checkbox]:enabled"), null);
      await p.keyboard.sendCharacter("\u2800");
      A.equal(await p.$(review + " input[type=checkbox]:enabled"), null);
      await p.$eval(item, e => e.select());
      await p.keyboard.sendCharacter("\u2801\u2800灯具");
      const tick = async label =>
        p.$eval(
          review,
          (node, s) =>
            Array.from(node.querySelectorAll("label"))
              .find(el => el.textContent.includes(s))
              .querySelector("input")
              .click(),
          label
        );
      await tick("莲蓬造型");
      await tick("香菇等菌类");
      A.match(await text(review), /取象不足/);
      await tick("香菇等菌类");
      await tick("丁 · 灯");
      await tick("已在现场");
      A.ok((await text(review)).includes("\u2801\u2800灯具"));
      A.match(await text(review), /正东原方候选/);
      await p.type(item, "甲");
      A.equal((await p.$$(review + " input:checked")).length, 0);
      A.doesNotMatch(await text(review), /原方候选/);
      await fit();
      await set("time", "2007-12-06T10:00");
      await p.click('main [data-palace="6"]');
      await p.click(voidPanel + " summary");
      await p.waitForSelector(review);
      A.match(await text(review), /对宫东南.*门迫、壬击刑.*保留原状/s);
      A.equal(await p.$(review + " input"), null);
      A.match(await text(voidPanel), /九星天蓬天辅天辅.*暗干戊辛辛/s);
      await fit();
      await set("time", "2007-10-05T12:00");
      await p.click('main [data-palace="8"]');
      A.equal(await p.$(voidPanel), null);
      await p.click("#health");
      await p.click('main [data-palace="3"]');
      A.equal(await p.$(voidPanel), null);
      await p.click("#money");
      await set("time", "2020-01-19T22:00");
      const press = await p.$('main [data-palace][aria-label*="门迫"]');
      A.ok(press);
      await press.click();
      const form = "#palaceInfo [data-pressure]";
      await p.click(form + " summary");
      A.match(await text(form), /地支六合.*门取(.)，用.合\1.*原盘仍标门迫/s);
      await p.select(form + " select", "固定设施");
      A.match(await text(form), /保留原状.*门迫仍在/);
      await p.click("#chaibu");
      A.equal(await p.$(form), null);
      A.doesNotMatch(await text("#palaceInfo"), /地支六合 ·/);
      await p.click("#yinpan");
      const opening = "#openingCase select",
        marks = "#openingCase .review-key";
      await set("time", "2026-01-02T20:00");
      await p.click("#openingCase summary");
      A.equal((await p.$$(opening + " option")).length, 61);
      A.equal(await p.$(marks), null);
      await p.select(opening, "戊午");
      A.match(
        await text("#openingCase"),
        /开门宫克年命宫.*生门宫生年命宫.*并存/s
      );
      A.match(await text(marks), /年命戊午 · 正东/);
      A.equal((await p.$$("#openingCase [data-slot]")).length, 9);
      await set("openingTime", "2026-01-02T19:59");
      A.equal(await p.$(marks), null);
      A.match(await text("#openingResult"), /早于问事/);
      await set("openingTime", "2026-01-14T22:54");
      A.match(await text(marks), /拟日戊子/);
      await set("openingTime", "2026-01-14T22:55");
      A.match(await text(marks), /拟日己丑/);
      A.match(await text(marks), /拟时甲子/);
      await set("openingTime", "2026-01-15T00:55");
      A.match(await text(marks), /拟日己丑、拟时乙丑 · 东北/);
      A.equal((await p.$$("#openingResult .schedule-pair")).length, 4);
      A.match(
        await text("#openingResult h4"),
        / · 奇门催运纳吉整局不取（星反吟、五不遇时） · 普通开店未入选（离九开门地盘临白虎） · 时神朱雀剔除$/
      );
      A.match(await text("#openingResult"), /乙克戊/);
      await fit();
      await p.select(opening, "乙亥");
      A.match(await text("#openingCase"), /开门宫生年命宫/);
      A.doesNotMatch(await text("#openingResult"), /乙克戊/);
      await set("openingTime", "");
      A.equal(await p.$("#openingResult h4"), null);
      A.doesNotMatch(await text(marks), /拟时|拟日/);
      A.match(await text(marks), /年命乙亥/);
      A.doesNotMatch(await text(marks), /戊午/);
      await p.select(opening, "");
      A.equal(await p.$(marks), null);
      await set("time", "2026-01-03T12:00");
      await p.click("#openingCase summary");
      await p.select(opening, "甲子");
      A.match(await text("#openingCase"), /甲随值符.*休门宫生年命宫/);
      await set("time", "2026-01-07T14:00");
      A.equal(await p.$(marks), null);
      A.equal(await p.$eval(opening, n => n.value), "");
      await p.click("#zhirun");
      A.equal(await p.$("#openingCase"), null);
      await p.click("#yinpan");
      await set("time", "2005-08-03T15:34");
      await p.select("#moneyMode", "loan");
      A.equal(await p.$("#openingCase"), null);
      A.match(
        await text(".lead"),
        /问事时间 2005-08-03 15:34.*借款复盘.*实际到账/s
      );
      A.equal(await p.$("#timing"), null);
      A.equal(await p.$eval("#election", el => el.hidden), true);
      for (const selector of [
        "#loanReview button:first-child",
        "#loanReview button:last-child",
      ]) {
        const palace = (await text(selector)).split(" · ").at(-1);
        await p.click(selector);
        A.ok((await text("#palaceInfo")).includes(palace));
      }
      for (const [time, match] of [
        ["2026-01-01T06:00", /使克符.*待审定.*W27/s],
        ["2026-01-17T16:00", /符生使.*待审定.*值符临死门/s],
        ["2026-01-02T14:00", /符生使.*仍要核对/s],
        ["2026-01-03T18:00", /比和.*排除比和/s],
      ]) {
        await set("time", time);
        A.match(await text(".lead"), match);
        A.equal((await p.$$(".lead .review-board [data-slot]")).length, 9);
        A.match(await text(".lead .review-key"), /出借方.*借款方/);
        A.equal(await p.$("#timing"), null);
        await fit();
      }
      for (const [time, harm] of [
        ["2020-01-02T08:00", "己击刑"],
        ["2020-01-15T14:00", "甲入墓"],
        ["2020-01-19T22:00", "门迫"],
      ]) {
        await set("time", time);
        const loan = await text(".lead");
        A.ok(loan.includes(harm));
        A.match(loan, /不以吉论.*W21、W22 同文.*W27 第九期笔记/s);
        A.doesNotMatch(loan, /顺象/);
        await fit();
      }
      await set("time", "2020-01-03T18:00");
      A.match(await text(".lead"), /待审定.*庚加乙.*日格、时格.*一处庚格候选/s);
      A.equal(await p.$eval("#loanDirection", e => e.value), "");
      await p.click("#paymentRecord summary");
      const fillStage = (index, value) =>
        p.$$eval(
          "#paymentRecord input[type=date],#paymentRecord input[type=time]",
          (els, i, v) => {
            els[i].value = v;
            els[i].dispatchEvent(new Event("input", { bubbles: true }));
          },
          index,
          value
        );
      const receipts = "#paymentRecord [aria-live]";
      await fillStage(0, "2020-01-02");
      A.match(
        await text(receipts),
        /已登记递件，未填写受理记录.*首次递件.*问前/s
      );
      await fillStage(2, "2020-01-03");
      A.match(
        await text(receipts),
        /已登记受理，批准与到账另核.*没有实收记录.*确认受理/s
      );
      A.equal((await p.$$("#paymentRecord [data-slot]")).length, 18);
      await fit();
      await p.click("#paymentRecord button");
      A.equal(await text(receipts), "");
      await fillStage(4, "2020-01-03");
      A.match(
        await text(receipts),
        /没有实收记录.*与问时同日.*22:55 前.*22:55 起/s
      );
      A.equal((await p.$$("#paymentRecord [data-slot]")).length, 9);
      await fillStage(5, "22:55");
      await fillStage(8, "2020-01-04");
      await fillStage(10, "2020-01-02");
      A.match(await text(receipts), /记录顺序.*通知晚于到账/);
      A.equal((await p.$$("#paymentRecord [data-slot]")).length, 27);
      await fillStage(10, "2020-01-05");
      A.match(
        await text(receipts),
        /已登记借入款到账.*口头承诺.*放款通知.*实际到账/s
      );
      A.equal((await p.$$("#paymentRecord [data-slot]")).length, 27);
      A.equal(await p.$("#timing"), null);
      await fit();
      await p.emulateMediaType("print");
      A.equal(
        await p.$eval("#paymentRecord", e => getComputedStyle(e).display),
        "none"
      );
      await p.emulateMediaType("screen");
      await p.click("#paymentRecord button");
      A.equal(await text(receipts), "");
      await fillStage(4, "2020-01-03");
      await p.select("#moneyMode", "repayment");
      A.equal(await text(receipts), "");
      await p.click("#paymentRecord summary");
      const undated = "#paymentRecord select";
      const receiptDate = "#paymentRecord input[type=date]";
      await p.select(undated, "unknown");
      A.match(await text(receipts), /已登记收回款项.*日期不详.*不排日支/s);
      A.equal((await p.$$("#paymentRecord [data-slot]")).length, 0);
      A.equal((await p.$$(receiptDate + ":disabled")).length, 1);
      await fillStage(0, "2020-01-03");
      A.equal((await p.$$("#paymentRecord [data-slot]")).length, 9);
      A.match(await text(receipts), /对方回复.*实际收回 · 日期不详/s);
      await fit();
      await p.emulateMediaType("print");
      A.equal(
        await p.$eval("#paymentRecord", e => getComputedStyle(e).display),
        "none"
      );
      await p.emulateMediaType("screen");
      await p.click("#paymentRecord button");
      A.equal(await text(receipts), "");
      A.equal(await p.$eval(undated, n => n.value), "");
      A.equal((await p.$$(receiptDate + ":disabled")).length, 0);
      await fillStage(2, "2020-01-05");
      await fillStage(4, "2020-01-04");
      A.match(await text(receipts), /是否全部收回另核.*约定还款.*实际收回/s);
      A.equal(await p.$eval(undated, n => n.disabled), true);
      await fillStage(4, "");
      await p.select(undated, "unknown");
      await p.select("#moneyMode", "loan");
      A.equal(await text(receipts), "");
      A.equal(await p.$(undated), null);
      await p.select("#loanDirection", "1");
      A.match(
        await text(".lead"),
        /地盘辛为主，天盘壬为客。主干地生天。.*寄干/s
      );
      A.match(await text(".lead .review-key"), /借款方、实方 · 正北/);
      A.match(await text("#palaceInfo"), /坎一宫/);
      await p.select("#loanDirection", "2");
      A.match(await text(".lead"), /西南 · 地盘壬.*空亡.*不以吉论/s);
      A.equal((await p.$$(".lead .review-board [data-slot]")).length, 9);
      await fit();
      await p.select("#loanDirection", "");
      A.doesNotMatch(await text(".lead .review-key"), /实方/);
      A.doesNotMatch(await text(".lead"), /本位天/);
      for (const [hour, first, second] of [
        ["02", "地生天", "天克地"],
        ["10", "天克地", "地生天"],
      ]) {
        await set("time", "2025-03-11T" + hour + ":01");
        await p.select("#loanDirection", "8");
        const line = await text(".lead");
        A.ok(line.includes("主干" + first + "。"));
        A.match(
          line,
          new RegExp("本位天任土.*" + second + "。两法不同，分列待核")
        );
        await fit();
      }
      await p.select("#loanDirection", "3");
      await set("time", "2020-01-03T08:00");
      A.equal(await p.$eval("#loanDirection", e => e.value), "");
      A.doesNotMatch(await text(".lead .review-key"), /实方/);
      A.match(await text(".lead"), /符生使.*本段列为顺象/s);
      A.doesNotMatch(await text(".lead"), /不以吉论/);
      await set("time", "2005-08-03T15:34");
      await fit();
      for (const m of ["zhirun", "chaibu"]) {
        await p.click("#" + m);
        A.equal(
          await p.$("#loanReview,#loanDirection,.lead .review-board"),
          null
        );
        A.match(await text(".lead"), /不套用阴盘借款例/);
      }
      await p.click("#yinpan");
      await p.click("#goods");
      A.equal(await p.$("#loanReview"), null);
      await p.click("#money");
      await p.select("#moneyMode", "business");
      A.equal(await p.$("#loanReview"), null);
      A.match(await text("#timing"), /W21.*W22/);
      A.match(await text("main"), /资金与生门同宫。天英属火，星生门/);
      A.match(await text("main"), /天英仅限表演、唱歌等演艺行业取财，本盘不取/);
      await p.select("#financeSector", "performingArts");
      A.match(await text("main"), /本盘取天英为财星/);
      await p.select("#financeSector", "general");
      A.doesNotMatch(await text("main"), /本盘取天英为财星/);
      A.match(await text("#timingResult"), /坤二.*戊加丙.*未记录实际到账日期/s);
      for (const [unit, first] of [
        ["year", "乙未"],
        ["month", "癸未"],
        ["day", "己未"],
        ["hour", "壬申"],
      ]) {
        await p.select("#timingUnit", unit);
        A.ok((await text(".when-period strong")).startsWith(first));
        await fit();
      }
      await p.select("#timingDirection", "past");
      A.match(await text("#timingResult"), /2005-08-03 12:55/);
      await set("time", "2027-01-05T06:00");
      A.match(await text("#timingResult"), /天盘寄戊与生门/);
      await set("time", "2027-01-17T22:00");
      A.doesNotMatch(await text("#timing"), /对宫冲动/);
      await p.select("#timingUnit", "hour");
      A.match(
        await text("#timingResult"),
        /马星.*迟象.*己亥时（当期）冲实、甲辰时填实/s
      );
      await p.select("#timingDirection", "past");
      A.match(await text("#timingResult"), /癸巳时填实、己亥时（当期）冲实/);
      await fit();
      await set("time", "2027-01-01T12:00");
      A.doesNotMatch(await text("#timingResult"), /马星|迟象|冲实/);
      await p.click("#zhirun");
      A.equal(await p.$("#timingResult"), null);
      await p.click("#yinpan");
      await set("time", "2027-01-03T10:00");
      A.equal(await p.$("#timingResult"), null);
      A.match(await text("main"), /天柱属金，门生星.*分宫.*不合推/);
      await p.click("#election summary");
      await p.select("#electTopic", "work");
      // 旧版本会把这两张西南休门列为正例，按日与整月均须撤回。
      for (const [range, date, time] of [
        ["days", "2027-05-24", "08:55"],
        ["month", "2027-02-03", "18:55"],
      ]) {
        await p.select("#electRange", range);
        if (range === "days") {
          await set("time", date + "T" + time);
          await set("electDays", "1");
        } else await set("electMonth", date.slice(0, 7));
        await p.click("#electRun");
        A.equal(await text("#electError"), "");
        const list = await text("#electMatches");
        // 按起时核对撤回项，不能用某一时段的结束时刻代替。
        A.ok(
          !(
            await p.$$eval("#electMatches button b", ns =>
              ns.map(n => n.textContent)
            )
          ).some(t => t.includes("西南"))
        );
        A.ok(
          !(
            await p.$$eval("#electMatches button", ns =>
              ns.map(n => n.textContent)
            )
          ).some(t => t.includes(date) && t.includes(time + "–"))
        );
        if (range === "month") {
          A.doesNotMatch(list, /本人|比和|同宫|我生|生我|interaction/);
          // 2月1日丑时乙癸在乾六，虽见休门真诈也撤回。3日两项乙奇受制同理。
          for (const [row, period] of [
            [0, 1],
            [0, 7],
            [2, 3],
            [2, 9],
          ]) {
            A.equal(
              await p.$(
                `#electMatches button[data-row="${row}"][data-period="${period}"]`
              ),
              null
            );
          }
          // 16 日卯时休门无地盘好格。14 日真诈，1 日改判休诈并保留同方合列。
          A.equal(
            await p.$('#electMatches button[data-row="15"][data-period="3"]'),
            null
          );
          for (const [row, period, n, label] of [
            [13, 8, 7, /2027-02-14.*14:55.*正西.*生门.*真诈.*宜向上级汇报/s],
            [
              0,
              10,
              7,
              /2027-02-01.*18:55.*正西.*休门.*丙加丁.*休诈.*宜向上级汇报、预约拜见领导、休闲、求贵人缘、求姻缘/s,
            ],
          ]) {
            const sel = `#electMatches button[data-row="${row}"][data-period="${period}"][data-n="${n}"]`;
            A.match(await text(sel), label);
            await p.click(sel);
            A.equal(
              await p.$eval("#electDetail .is-target", e => +e.dataset.n),
              n
            );
            A.match(await text("#electDetail .is-target"), /取用/);
            A.doesNotMatch(await text("#electDetail .scroll-closeup"), /本人/);
          }
        }
      }
      await p.select("#electTopic", "business");
      for (const [range, date, time, what, direction, pattern] of [
        [
          "days",
          "2027-01-17",
          "13:47",
          "核对投资项目与出资条件",
          "东北",
          "青龙回首",
        ],
        [
          "month",
          "2027-06-11",
          "12:55",
          "核对投资项目与出资条件",
          "东北",
          "青龙回首",
        ],
      ]) {
        await p.select("#electRange", range);
        if (range === "days") {
          await set("time", date + "T" + time);
          await set("electDays", "1");
        } else await set("electMonth", date.slice(0, 7));
        await p.click("#electRun");
        A.equal(await text("#electError"), "");
        const buttons = await p.$$("#electMatches button");
        A.equal(buttons.length, range === "days" ? 1 : 3);
        A.doesNotMatch(await text("#electMatches"), /2027-01-05|本人/);
        const style = () =>
          p.$eval("#electDetail svg[data-scroll-title]", s => [
            s.dataset.format || "landscape",
            s.querySelector("[data-target]").dataset.target,
            s.querySelectorAll("[data-palace]").length,
            s.querySelectorAll("[data-rim]").length,
          ]);
        if (range === "month") {
          await buttons[2].click();
          // 含青龙耀明，不能自动套用青龙、重诈专属配版。
          A.equal(await p.$('#electStyle option[value="paired"]'), null);
          await p.select("#electStyle", "fan");
          A.deepEqual(await style(), ["fan", "9", 9, 8]);
          A.match(
            await text("#electDetail .elec-heading"),
            /06-29.*04:55.*06:55.*青龙耀明/s
          );
        }
        const matches = [];
        for (const hit of buttons) {
          const t = await hit.evaluate(n => n.textContent);
          if ([date, time, direction, pattern].every(x => t.includes(x)))
            matches.push(hit);
        }
        A.equal(matches.length, 1);
        await matches[0].click();
        if (range === "month") {
          A.deepEqual(await style(), ["fan", "8", 9, 8]);
          await p.select("#sheetStyle", "landscape");
          A.deepEqual(await style(), ["landscape", "8", 9, 8]);
          await buttons[2].click();
          A.deepEqual(await style(), ["fan", "9", 9, 8]);
          const pages = await p.evaluate(() => {
            const print = window.print;
            let data;
            try {
              window.print = () => {
                data = [...document.querySelectorAll("#print-scroll svg")].map(
                  s => s.dataset.format || "landscape"
                );
              };
              document.querySelector("#electPrint").click();
            } finally {
              window.print = print;
            }
            return data;
          });
          A.deepEqual(pages, ["fan", "landscape", "fan"]);
          await matches[0].click();
          A.equal(await p.$eval("#sheetStyle", n => n.value), "landscape");
          await fit();
          await p.click("#resetSheets");
          A.deepEqual(await style(), ["fan", "8", 9, 8]);
          await p.select("#electStyle", "landscape");
          A.deepEqual(await style(), ["landscape", "8", 9, 8]);
          await p.select("#electStyle", "fan");
          await p.select("#sheetStyle", "red");
          A.deepEqual(await style(), ["red", "8", 9, 8]);
        }
        const purpose = "宜" + what;
        A.equal(
          await text("#electMatches [aria-pressed=true] strong"),
          purpose
        );
        A.equal(await text("#electDetail [data-purpose]"), purpose);
        A.ok(
          await p.$eval(
            "#electDetail [data-purpose] text",
            n => n.getComputedTextLength() < 520
          )
        );
        await fit();
        const print = await p.evaluate(() => {
          const prev = window.print;
          let out;
          window.print = () => {
            out = Array.from(
              document.querySelectorAll("#print-scroll svg"),
              svg => [svg.dataset.format || "landscape", svg.textContent]
            );
          };
          try {
            document.querySelector("#electPrint").click();
            return out;
          } finally {
            window.print = prev;
          }
        });
        A.equal(print.length, buttons.length);
        A.deepEqual(
          print.map(x => x[0]),
          range === "month" ? ["fan", "red", "fan"] : ["landscape"]
        );
        if (range === "month") {
          A.match(print[2][1], /青龙耀明/);
          A.match(print[1][1], /青龙回首/);
        }
        A.equal(
          print
            .map(x => x[1])
            .filter(
              t =>
                t.includes(time) &&
                t.includes(purpose) &&
                t.includes(
                  date.slice(0, 4) +
                    " 年 " +
                    Number(date.slice(5, 7)) +
                    " 月 " +
                    Number(date.slice(8)) +
                    " 日"
                )
            ).length,
          1
        );
        A.equal(await p.$("#print-scroll"), null);
      }
      A.deepEqual(errors, []);
      console.log(
        width,
        "借款双方原宫、财运四尺度、过期清空、西南休门剔除、按日起点、单张换版及混排合印通过"
      );
    }
  } finally {
    await b.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
