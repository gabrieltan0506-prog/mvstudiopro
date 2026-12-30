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
    const current = () => p.$eval(".grid .current", e => e.dataset.palace);
    const text = s => p.$eval(s, e => e.textContent);
    const jump = async (button, n, key) => {
      A.ok(button);
      const old = String(10 - Number(n));
      await p.click('.grid [data-palace="' + old + '"]');
      A.equal(await current(), old);
      const before = await p.$eval("#time", e => e.value);
      A.equal(await button.evaluate(e => e.dataset.return), n);
      A.match(await button.evaluate(e => e.textContent), /回看.+原宫 · .+宫/);
      if (key) {
        await button.focus();
        await p.keyboard.press(key);
      } else await button.click();
      A.equal(await current(), n);
      A.equal(
        await p.$eval(".grid .current", e => document.activeElement === e),
        true
      );
      A.equal(await p.$eval("#time", e => e.value), before);
    };
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 930 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.click("#yinpan");
      await p.click("#rank");
      for (const [stamp, month] of [
        ["2026-02-04T04:02:01", "己丑"],
        ["2026-02-04T04:02:02", "庚寅"],
      ]) {
        const actual = await p.evaluate(t => {
          const now = Date.now;
          try {
            Date.now = () => Date.parse(t + "+08:00");
            document.querySelector("#now").click();
            const field = document.querySelector("#time");
            return [
              field.value,
              field.validity.valid,
              document.documentElement.scrollWidth <= innerWidth + 1,
            ];
          } finally {
            Date.now = now;
          }
        }, stamp);
        A.deepEqual(actual, [stamp, true, true]);
        A.ok(
          (await text("#timingResult")).includes("问事当期为" + month + "月")
        );
      }
      await setTime("2026-01-01T22:54:59");
      const note = "#timingResult [data-hour-clash]";
      A.ok(await p.$(note));
      A.match(await text(note), /原问亥时.*巳冲亥/);
      await setTime("2026-01-01T22:55:00");
      await p.select("#timingUnit", "day");
      A.match(await text(note), /原问子时.*午冲子/);
      A.equal((await p.$$(".when-period [data-clash]")).length, 0);
      await p.select("#timingRole", "1");
      A.match(await text(note), /离九宫空亡.*午填实/);
      A.equal((await p.$$(".when-period [data-clash]")).length, 2);
      await p.click(".rank-schedule summary");
      await p.waitForSelector(".rank-schedule section");
      A.equal((await p.$$(".rank-schedule [data-clash]")).length, 2);
      await p.select("#timingDirection", "past");
      A.equal(await p.$(note + ", #timingResult [data-clash]"), null);
      await p.select("#timingDirection", "future");
      await p.select("#timingUnit", "month");
      A.match(await text(note), /原问子时.*午冲子/);
      A.equal(await p.$eval("html", e => e.scrollWidth), width);
      // 模拟换题后才送达的旧下拉事件。同一问时的座位不能覆盖资金宫。
      await setTime("2005-08-03T15:34");
      await p.click("#space");
      await p.select("#seat", "右后");
      const oldSeat = await p.$("#timingUnit");
      const lateChange = el =>
        el.evaluate(n =>
          n.dispatchEvent(new Event("change", { bubbles: true }))
        );
      await p.click("#money");
      const cash = await text("#timingResult");
      A.match(cash, /资金与生门.*坤二宫/s);
      await lateChange(oldSeat);
      A.equal(await text("#timingResult"), cash);
      await jump(await p.$("#timingResult button.when-period"), "2");
      // 来问者与资金同为戊。母亲面问儿子，资金随儿子在场情况参看。
      await setTime("2024-01-05T02:00");
      await p.select("#target", "son");
      await p.select("#anchor", "female");
      await p.select("#targetHere", "here");
      const route = "#timingResult [data-money-route]";
      const key = n => '#timingResult [data-review-palace="' + n + '"]';
      A.match(await text(key(8)), /天盘寄戊与生门/);
      A.match(await text(route), /儿子在场.*近空参看震三宫.*转入宫也空/);
      const nearCash = await p.$(key(3));
      const periods = () =>
        p.$$eval("#timingResult .when-period", list =>
          list.map(e => [e.dataset.return, e.textContent])
        );
      const origin = await periods();
      A.equal(origin.length, 4);
      A.ok(origin.every(([n]) => n === "8"));
      A.match(await text(key(2)), /冲实 未、申/);
      A.match(await text("#timingResult"), /未冲原问丑时/);
      await p.select("#targetHere", "away");
      A.match(await text(route), /儿子不在场.*远空参看乾六宫/);
      A.equal(await p.$(key(3)), null);
      await p.focus(key(6));
      await p.keyboard.press("Space");
      await nearCash.evaluate(el => el.click());
      A.equal(await current(), "6");
      A.deepEqual(await periods(), origin);
      await p.click(key(2));
      A.equal(await current(), "2");
      await jump(await p.$("#timingResult button.when-period"), "8");
      await p.select("#target", "self");
      await setTime("2024-02-10T00:00");
      A.match(await text(route), /伏吟近转参看震三宫/);
      await p.click("input[name=presence][value=away]");
      A.match(await text(route), /伏吟远转参看乾六宫.*原宫不空/);
      A.match(await text(key(2)), /冲动 未、申/);
      await p.click("input[name=presence][value=here]");
      await p.click("#paymentRecord summary");
      const paid = (await p.$$("#paymentRecord .when-pick")).at(-1);
      await paid.$eval("input[type=date]", e => {
        e.value = "2024-02-11";
        e.dispatchEvent(new Event("input", { bubbles: true }));
      });
      const receipt = "#paymentRecord [aria-live]";
      const before = await text(receipt);
      A.match(before, /2024-02-11/);
      await p.click(key(3));
      A.equal(await current(), "3");
      A.equal(await text(receipt), before);
      await setTime("2024-02-11T10:00");
      A.equal(await p.$(route), null);
      await setTime("2005-08-03T15:34");
      const oldMoney = await p.$("#timingUnit");
      await p.click("input[name=presence][value=away]");
      await p.click("#space");
      await lateChange(oldMoney);
      A.equal(await p.$("#timingResult"), null);
      await p.click("input[name=presence][value=here]");
      A.deepEqual(errors, []);
      for (const [topic, time] of [
        ["rank", "2000-02-29T22:54"],
        ["love", "1986-12-31T22:55"],
        ["money", "2005-08-03T15:34"],
        ["goods", "2005-11-17T09:51"],
        ["space", "1904-12-31T11:14"],
        ["space", "2025-05-05T01:44"],
        ["job", "2096-02-29T10:55"],
      ]) {
        await p.click("#" + topic);
        await setTime(time);
        if (topic === "goods") {
          await p.select("#trade", "single");
          await p.click("#shipment > summary");
          await p.waitForSelector("#shipment [data-batch]");
          A.match(
            await text("#shipment"),
            /乾六 → 离九 → 艮八 → 兑七.*戊子月 · 冲动.*12 月 5 日.*后三批未见回报/s
          );
          await p.click("#shipment details summary");
          A.match(
            await text("#shipment details"),
            /原断 12 月 8 日前.*12 月 6 日来电.*12 月 5 日.*22:55 前为丁亥月癸亥日.*22:55 起为丁亥月甲子日.*未记启运时刻.*不能确认/s
          );
          A.equal((await p.$$("#shipment [data-slot]")).length, 9);
          for (const [i, n] of ["6", "9", "8", "7"].entries()) {
            await p.click('#shipment [data-batch="' + (i + 1) + '"]');
            A.equal(await current(), n);
          }
          A.ok(
            await p.$eval("#shipment", e => e.scrollWidth <= e.clientWidth + 1)
          );
          await setTime("2026-01-01T18:00");
          await p.click("#shipment > summary");
          await p.waitForSelector("#shipment .when-pick button");
          A.equal(await p.$("#shipment [data-batch]"), null);
          A.doesNotMatch(await text("#shipment"), /12 月 5 日/);
          const forks = await p.$$("#shipment .when-pick button");
          A.equal(forks.length, 2);
          for (const [i, stem] of ["丙", "己"].entries()) {
            A.ok(
              (await forks[i].evaluate(e => e.textContent)).includes(
                stem + "坎一"
              )
            );
            await forks[i].click();
            A.ok(
              (await text('#shipment [data-batch="2"]')).includes("地盘" + stem)
            );
            A.equal((await p.$$("#shipment [data-slot]")).length, 9);
            A.ok(
              await p.$eval(
                "#shipment",
                e => e.scrollWidth <= e.clientWidth + 1
              )
            );
          }
          await setTime(time);
          await p.select("#trade", "competition");
          A.equal(await p.$("#shipment"), null);
          await p.select("#trade", "single");
          A.equal(await p.$("#shipment [data-batch]"), null);
        }
        if (topic === "money") await p.select("#moneyMode", "business");
        if (topic === "space") {
          await p.select("#seat", "右后");
          if (time === "2025-05-05T01:44") {
            const notes = await text(".when-analysis");
            A.match(notes, /填实的提示较强，对宫冲实的提示较弱/);
            A.match(notes, /迟象.*马星/);
          }
        }
        const n = await p.$eval(
          '#timingResult [data-tone="5"][data-slot]',
          e => e.dataset.slot
        );
        const groups = await p.$$("#timingResult > .when-group");
        A.equal(groups.length, topic === "goods" ? 3 : 2);
        for (const [i, g] of groups.entries()) {
          const button = await g.$("button.when-period");
          A.ok(button);
          const trigger = await button.evaluate(e => e.textContent);
          A.match(trigger, [/填实/, /冲实|冲动/, /月 · .+日/][i]);
          await jump(button, n, [null, "Enter", "Space"][i]);
        }
        A.deepEqual(
          await p.$$eval("body,#timingResult,#timingResult .when-period", els =>
            els
              .filter(e => e.scrollWidth > e.clientWidth + 1)
              .map(e => e.className)
          ),
          []
        );
      }
      // W21 ¶1591 和 W09 ¶3634、3942。问时落在填实期内，两方向共用当期。
      for (const [topic, t, id, next, previous] of [
        ["money", "2005-08-03T15:34", "0", "甲申", "壬申"],
        ["goods", "2005-11-17T09:51", "0", "戊戌", "丙戌"],
        ["rank", "2007-02-27T09:34", "1", "癸丑", "辛丑"],
      ]) {
        await p.click("#" + topic);
        await setTime(t);
        await p.select("#timingRole", id);
        const fills = () =>
          p.$$eval("#timingResult > .when-group", xs =>
            Array.from(xs[0].querySelectorAll("button"), x => x.textContent)
          );
        const currentRows = await fills();
        A.match(currentRows[0], /当期/);
        A.ok(currentRows[1].startsWith(next));
        await p.select("#timingDirection", "past");
        const pastRows = await fills();
        // 巳时问货，亥月填实亦冲原问时支。只在往后看附注，前后保持同一当期。
        if (topic === "goods") {
          A.match(currentRows[0], /亥填实乾六宫亥冲原问巳时/);
          A.equal(await p.$(".when-overlap [data-clash]"), null);
          A.equal(pastRows[0], currentRows[0].replace("亥冲原问巳时", ""));
        } else A.equal(pastRows[0], currentRows[0]);
        A.ok(pastRows[1].startsWith(previous));
        if (topic === "money")
          A.match(
            await text(".when-analysis"),
            /戊寅月冲动、癸未月（当期）填实/
          );
        A.match(await text("#timingResult"), /前后.*同一整段.*由近到远/);
        await p.select("#timingDirection", "future");
        A.deepEqual(await fills(), currentRows);
        if (topic === "goods") {
          const joined = ".when-overlap button";
          for (const [unit, days] of [
            ["month", ["辛亥", "癸亥"]],
            ["day", ["辛亥"]],
          ]) {
            await p.select("#timingUnit", unit);
            A.deepEqual(
              await p.$$eval(joined, ns =>
                ns
                  .filter(e => e.querySelector("[data-clash]"))
                  .map(e => e.querySelector("strong").textContent)
              ),
              days.map(day => "丁亥月 · " + day + "日亥冲原问巳时")
            );
            await jump(await p.$(joined), "6", "Enter");
            await p.select("#timingDirection", "past");
            A.equal(await p.$(".when-overlap [data-clash]"), null);
            await p.select("#timingDirection", "future");
          }
        }
      }
      await p.click("#love");
      await setTime("2005-11-18T09:10");
      await p.select("#timingUnit", "year");
      const sources = ".love-years [data-year-source]";
      A.match(
        await text(".when-analysis"),
        /十一.*往事.*未见后续婚讯.*09:10.*09:45.*09:50.*10:56.*甲午/
      );
      await p.select("#timingDirection", "past");
      A.equal(await p.$("#timingResult [data-year-source]"), null);
      await p.select("#timingDirection", "future");
      const verifyRole = async (id, n) => {
        A.deepEqual(
          await p.$$eval(sources, els =>
            els.map(el => el.textContent.split(" · ")[0])
          ),
          ["原断", "原断", "原断", "历法推算"]
        );
        const personal = "#timingResult > .when-group [data-year-source]";
        A.deepEqual(
          await p.$$eval(personal, els =>
            els.map(e => e.textContent.split(" · ")[0])
          ),
          ["历法推算", "历法推算", "原断", id === "0" ? "历法推算" : "原断"]
        );
        A.ok(
          await p.$eval(".love-years", e => e.scrollWidth <= e.clientWidth + 1)
        );
        A.equal(await p.$eval("#timingRole", e => e.value), id);
        A.equal(await p.$eval("#timingUnit", e => e.value), "year");
        A.equal(
          await p.$eval(
            '#timingResult [data-tone="5"][data-slot]',
            e => e.dataset.slot
          ),
          n
        );
        A.equal((await text(note)).includes("离九宫空亡"), n === "9");
      };
      for (const id of ["0", "1"]) {
        await p.select("#timingRole", id);
        const oldPartner = await p.$('.love-years button[data-return="4"]');
        await jump(oldPartner, "4", "Space");
        await verifyRole("1", "4");
        await jump(
          await p.$('.love-years button[data-return="9"]'),
          "9",
          "Enter"
        );
        await oldPartner.evaluate(el => el.click());
        await verifyRole("0", "9");
        A.equal(await current(), "9");
      }
      const compareLove = async (length, n) => {
        await p.click(".love-schedule summary");
        await p.waitForSelector(".love-schedule section");
        A.equal((await p.$$(".love-schedule section")).length, length);
        const evidence = ".love-schedule [data-year-source]";
        if (await p.$(sources)) {
          const rows = await p.$$eval(evidence, els =>
            els.map(el => el.textContent)
          );
          A.equal(rows.length, 8);
          A.match(rows[2], /^原断.*未见成婚回访/);
          A.ok(rows.slice(3).every(s => s.startsWith("历法推算")));
        } else A.equal(await p.$("#timingResult [data-year-source]"), null);
        A.equal((await p.$$(".love-schedule [data-slot]")).length, 9);
        A.equal((await p.$$(".love-schedule [data-love-role]")).length, 8);
        A.ok(
          await p.$eval(
            ".love-schedule",
            el => el.scrollWidth <= el.clientWidth + 1
          )
        );
        await p.click('.love-schedule [data-love-role="partner"]');
        A.equal(await current(), n);
        A.equal(await p.$eval("#timingRole", s => s.value), "1");
        A.equal(await p.$(".love-schedule section"), null);
      };
      await compareLove(8, "4");
      // 自占与姐姐代开口仍以日干起算，但不能沿用本人面问的异例。
      const oldLove = await p.$("#timingUnit");
      const generalLove = async () => {
        await p.select("#timingUnit", "year");
        await lateChange(oldLove);
        for (const id of ["0", "1"]) {
          await p.select("#timingRole", id);
          A.equal(await p.$(".love-years"), null);
          A.doesNotMatch(await text(".when-analysis"), /¶3152|¶3163/);
          A.equal((await p.$$("#timingResult > .when-group button")).length, 4);
        }
        await compareLove(8, "4");
      };
      await p.select("#relation", "solo");
      await generalLove();
      await p.select("#relation", "ordinary");
      await p.click('input[name="partner"][value="here"]');
      await p.select("#householder", "wife");
      await generalLove();
      await p.select("#householder", "");
      await p.select("#timingUnit", "year");
      A.equal((await p.$$(".love-years button")).length, 4);
      await p.click('input[name="partner"][value="away"]');
      await p.click("#rank");
      A.equal(await p.$(".love-schedule"), null);
      await setTime("1901-01-18T09:35");
      await p.select("#timingRole", "1");
      A.equal(await current(), "9");
      await p.select("#timingUnit", "year");
      await p.select("#timingRole", "0");
      A.match(await text("#timingResult"), /跨出/);
      A.equal(await p.$("#timingResult button"), null);
      A.equal(await current(), "7");
      A.match(await text("#palaceInfo h3"), /兑七/);
      await p.select("#timingUnit", "hour");
      // 恢复到时辰后，图例与时段分别回看对宫、取期原宫。
      await p.focus('#timingResult [data-review-palace="3"]');
      await p.keyboard.press("Enter");
      A.equal(await current(), "3");
      await jump(await p.$("#timingResult button.when-period"), "7", "Space");
      // W-V31 巳时与 W09 ¶2919 申时。转后同宫不合并两人的原宫。
      await p.click("#love");
      const single = "#timingResult > [data-love-route]";
      const both = ".love-schedule [data-love-route]";
      const pair = async () => {
        await p.click(".love-schedule summary");
        await p.waitForSelector(both);
        return text(both);
      };
      await setTime("2006-06-27T10:00");
      await p.select("#timingRole", "1");
      A.match(
        await text(single),
        /伴侣不在场.*艮八宫.*远空参看乾六宫.*冲填仍看艮八宫/
      );
      A.match(await pair(), /两人原宫不同，转后同看乾六宫/);
      const ref = await p.$('.love-schedule [data-review-palace="6"]');
      A.match(
        await ref.evaluate(e => e.textContent),
        /求测人丁原宫、伴侣远空参看/
      );
      await ref.focus();
      await p.keyboard.press("Enter");
      A.equal(await current(), "6");
      A.equal(await p.$eval("#timingRole", el => el.value), "1");
      await jump(await p.$("#timingResult .when-period"), "8");
      await p.click(".love-schedule summary");
      await ref.evaluate(el => el.click());
      A.equal(await current(), "8");
      await setTime("2006-06-27T16:40");
      await p.select("#timingRole", "1");
      await ref.evaluate(el => el.click());
      A.equal(await current(), "1");
      A.match(await text(single), /取壬，原在坎一宫，直接看原宫/);
      A.doesNotMatch(await pair(), /远空|乾六/);
      // 同宫分转、再空止、伏吟转入空宫分别复核。
      await setTime("2026-01-01T15:27");
      A.match(await pair(), /近空参看巽四宫.*远空参看坎一宫.*冲填只算一组/);
      A.equal((await p.$$(".love-schedule section")).length, 4);
      A.equal((await p.$$(".love-schedule [data-review-palace]")).length, 3);
      await p.click('.love-schedule [data-love-role="partner"]');
      A.equal(await current(), "2");
      A.match(await text(single), /伴侣不在场.*坤二宫.*远空参看坎一宫/);
      await setTime("2026-01-03T23:27");
      await p.select("#timingRole", "1");
      A.match(
        await text(single),
        /远空参看艮八宫。转入宫也空，到此为止.*冲填仍看震三宫/
      );
      await setTime("2026-01-04T03:27");
      await p.select("#timingRole", "1");
      A.match(
        await text(single),
        /伏吟远转参看坎一宫。原宫不空.*冲填仍看坤二宫/
      );
      A.match(await text("#timingResult .review-key"), /对宫冲动/);
      // 本人的伴侣在场，不能替新对象的伴侣回答。近空、远空均回原宫。
      await p.click("#love");
      await setTime("2025-08-01T13:41");
      const near = "input[name=partner][value=here]";
      await p.click(near);
      await p.select("#target", "son");
      await p.select("#anchor", "male");
      await p.select("#targetHere", "away");
      A.equal(await p.$eval(near, e => e.checked), false);
      A.match(await text("#partner legend"), /儿子的伴侣/);
      A.match(await text("#presenceNote"), /同来.*离开.*回来.*不在场/);
      A.equal(await p.$eval("#presenceNote", e => e.hidden), false);
      await compareLove(4, "3");
      await p.select("#timingRole", "0");
      for (const turn of ["远空转到艮八", "近空转到离九"]) {
        if (turn.startsWith("近")) {
          const old = await p.$("#timingRole");
          await p.click(near);
          await lateChange(old);
          A.equal(await current(), "3");
          A.equal(await p.$eval("#timingRole", e => e.value), "1");
          A.equal(await p.$eval("#timingUnit", e => e.value), "year");
          A.equal(await p.$eval("#timingDirection", e => e.value), "past");
          A.equal(await p.$(note), null);
        } else {
          await p.select("#timingRole", "1");
          await p.select("#timingUnit", "year");
          await p.select("#timingDirection", "past");
        }
        A.match(
          await text("article"),
          new RegExp("伴侣（当事人原干的合干）取辛，落震三宫.*?" + turn)
        );
        await jump(await p.$("#timingResult button.when-period"), "3", "Enter");
      }
      // 儿子与伴侣的宫位相对。只改儿子到场，仍查伴侣，换人则重置。
      const history = await text("#timingResult");
      await p.select("#targetHere", "here");
      A.equal(await current(), "3");
      A.equal(await text("#timingResult"), history);
      await p.select("#target", "spouse");
      A.match(await text("#roles"), /配偶在场/);
      A.equal(await p.$eval("#timingRole", e => e.value), "0");
      await p.select("#targetHere", "");
      A.equal(await p.$("#timingResult"), null);
      await p.select("#target", "self");
      A.equal(await p.$eval(near, e => e.checked), false);
      A.equal(await text("#partner legend"), "伴侣是否在场？");
      A.equal(await p.$eval("#timingRole", e => e.value), "0");
      A.equal(await p.$eval("#timingUnit", e => e.value), "month");
      A.equal(await p.$eval("#timingDirection", e => e.value), "future");
      await p.click("#space");
      A.equal(await p.$eval("#presenceNote", e => e.hidden), true);
      await p.select("#seat", "右后");
      A.ok(await p.$('#timingResult button[data-return="6"]'));
      await p.click("input[name=presence][value=away]");
      await p.click("input[name=presence][value=here]");
      A.equal(await p.$("#timingResult"), null);
      A.deepEqual(
        await p.$$eval("body,#settings", els =>
          els.filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.id)
        ),
        []
      );
      // 换来问关系后默认儿子在场，性别仍须核实，不能沿用前一人的伴侣状态。
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.click("#yinpan");
      await p.click("#love");
      await setTime("2027-01-28T14:00");
      const reset = async () => {
        A.equal(await p.$eval("#targetHere", e => e.value), "here");
        A.equal(await p.$eval(near, e => e.checked), false);
        if (await p.$eval("#anchor", e => e.value)) {
          A.match(await text("#roles"), /儿子在场/);
          A.ok(await p.$("#timingResult"));
        } else {
          A.match(await text("#error"), /性别/);
          A.equal(await p.$("#timingResult"), null);
        }
      };
      await p.select("#target", "son");
      await p.select("#anchor", "female");
      await p.select("#targetHere", "here");
      await p.click(near);
      await jump(await p.$("#timingResult button.when-period"), "7");
      await p.select("#relation", "solo");
      await p.select("#anchor", "male");
      await reset();
      for (const [presence, turn] of [
        ["away", "艮八"],
        ["here", "离九"],
      ]) {
        await p.select("#targetHere", presence);
        A.ok((await text("#roles")).includes("震三宫 → " + turn));
        await jump(await p.$("#timingResult button.when-period"), "3");
      }
      await p.click(near);
      await p.select("#relation", "ordinary");
      await reset();
      await p.click("[name=presence][value=away]");
      await p.select("#anchor", "male");
      await reset();
      await p.select("#targetHere", "away");
      A.match(await text("#roles"), /遥测/);
      await p.select("#target", "self");
      await p.click(near);
      await p.select("#relation", "solo");
      A.equal(await p.$eval(near, e => e.checked), false);
      A.deepEqual(errors, []);
      console.log(width, "六题候选、两人原宫、跨界换人及键鼠复焦通过");
    }
  } finally {
    await browser.close();
  }
})();
