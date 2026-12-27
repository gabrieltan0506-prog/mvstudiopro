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
    const p = await b.newPage();
    const errors = [];
    p.on("pageerror", e => errors.push(e.message));
    p.on("request", r => {
      if (!["file:", "data:"].includes(new URL(r.url()).protocol))
        errors.push("外部请求");
    });
    const set = (s, v) =>
      p.$eval(
        s,
        (el, value) => {
          el.value = value;
          el.dispatchEvent(new Event("input", { bubbles: true }));
        },
        v
      );
    const text = s => p.$eval(s, n => n.textContent);
    const fit = async () =>
      A.deepEqual(
        await p.$$eval(
          "body,#monthReview,.month-basis,.month-entry,.month-bazi,.month-qimen,.month-entry details,.month-tools,.month-summary",
          nodes =>
            nodes
              .filter(n => n.clientWidth && n.scrollWidth > n.clientWidth + 1)
              .map(n => n.id || n.className || n.tagName)
        ),
        []
      );
    const yearly = ".month-tools select",
      trigger = ".month-tools button",
      first = ".month-entry select",
      report = ".month-summary";
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 950 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.click("#lifeMode");
      await set("#birthday", "1975-02-20T12:00");
      await p.select("#gender", "male");
      await set("#since", "2050");
      const outlook = ".period .monthly-outlook";
      await p.click(outlook + " summary");
      await p.waitForSelector(outlook + " select");
      const selectMonth = async (i, index) => {
        const panels = await p.$$(outlook);
        const panel = panels[i];
        if (!(await panel.evaluate(e => e.open)))
          await (await panel.$("summary")).click();
        const choice = await panel.waitForSelector("select");
        await choice.select(String(index));
        A.equal((await panel.$$("[data-slot]")).length, 9);
        A.equal(
          await panel.evaluate(n => n.scrollWidth > n.clientWidth + 1),
          false
        );
        return panel.$$eval("[data-work-source]", els =>
          els.map(e => e.dataset.workSource)
        );
      };
      A.deepEqual(await selectMonth(2, 1), ["同向"]);
      const check = (await p.$$(outlook))[2];
      const lines = await check.$$eval(".monthly-part>small", nodes =>
        nodes.map(n => n.textContent)
      );
      A.equal(lines.length, 2);
      A.match(lines[0], /八字流月 · 偏负.*流月卯/);
      A.match(lines[1], /八字运年背景 · 偏正.*流年壬/);
      A.doesNotMatch(lines[1], /流月/);
      A.match(
        await check.$eval("[data-work-source]", n => n.textContent),
        /本月事业合参/
      );
      A.deepEqual(await selectMonth(0, 1), ["同向"]);
      A.deepEqual(await selectMonth(0, 3), ["奇门", "奇门"]);
      const readings = () =>
        p.$$eval(".period .monthly-outlook", panels =>
          Array.from(
            panels[0].querySelectorAll(".monthly-part"),
            part => part.textContent
          )
        );
      const [before, after] = await readings();
      A.match(before, /运年与流月综合偏正/);
      A.doesNotMatch(before, /财路受牵制/);
      A.match(after, /财路受牵制，结余未定.*合住原局的乙印/);
      A.doesNotMatch(after, /运年与流月综合偏正/);
      A.deepEqual(await selectMonth(0, 4), ["八字"]);
      A.match((await readings())[0], /财路受牵制，结余未定/);
      await selectMonth(0, 2);
      A.doesNotMatch((await readings())[0], /财路受牵制/);
      A.deepEqual(await selectMonth(1, 2), ["分歧"]);
      A.match(await text('[data-work-source="分歧"]'), /暂不合断/);
      A.doesNotMatch(await text('[data-work-source="分歧"]'), /合参/);
      await selectMonth(1, 0);
      A.equal(await p.$('[data-work-source="分歧"]'), null);
      // 岁运中的财星与受制的乙印，均只回看同年、同月、同一正式运段。
      const jump = "[data-cash-month] button";
      const current = ".monthly-part[aria-current=true]";
      for (const [day, yr, no, start, expected] of [
        ["25", "2041", 12, "2042-01-19 12:00:00", /与生门宫对宫.*空亡/],
        [
          "09",
          "2050",
          3,
          "2050-04-04 22:02:58",
          /同一乙印再逢合.*与资金宫对宫.*空亡.*庚击刑/,
        ],
      ]) {
        await set("#birthday", "1975-02-" + day + "T12:00");
        await set("#since", yr);
        const panel = await p.$(".period");
        const action = await panel.$(jump);
        A.ok(action);
        A.match(
          await action.evaluate(n => n.closest("li").textContent),
          expected
        );
        await action.evaluate(n => (n.closest("details").open = true));
        await action.click();
        const sel = await panel.$(".monthly-outlook select");
        A.equal(await sel.evaluate(el => el.selectedIndex), no - 1);
        A.equal((await panel.$$(".monthly-outlook [data-slot]")).length, 9);
        A.equal((await p.$$(current)).length, 1);
        A.ok((await text(current)).includes(start));
        if (day === "25") {
          A.equal((await panel.$$(".monthly-part")).length, 2);
          A.equal(
            await panel.$(".monthly-part:first-of-type[aria-current]"),
            null
          );
        } else {
          A.match(
            await panel.$eval(".cash-check", e => e.textContent),
            /财路受牵制.*运庚又合原局乙印/
          );
          A.match(await text(current), /乙印/);
        }
        await fit();
        await sel.select("0");
        A.equal(await p.$(current), null);
        await action.click();
        A.ok((await text(current)).includes(start));
      }
      await set("#birthday", "1975-02-09T23:26");
      A.equal(await p.$(jump + "," + current), null);
      // 月支所在宫无害，实际相对的是资金、生门或其共用宫。
      for (const [birth, sex, year, month, warning] of [
        ["1967-07-16T18:07", "female", "1994", 9, "生门宫见空亡"],
        ["1974-12-11T23:14", "male", "2001", 5, "资金宫见门迫"],
        ["1975-05-03T04:11", "female", "2002", 8, "资金与生门共用宫见戊击刑"],
      ]) {
        await set("#birthday", birth);
        await p.select("#gender", sex);
        await set("#since", year);
        await p.click("#monthReview summary");
        await p.waitForSelector(first);
        await p.select(yearly, year);
        await p.click(trigger);
        const rows = await p.$$(".month-entry");
        // 地盘丁寄戊的坤二无刑墓，未申两月不借用其他宫位的警示。
        if (birth === "1975-05-03T04:11") {
          for (const i of [5, 6]) {
            const line = await rows[i].$(".month-qimen");
            A.ok(
              (await line.evaluate(el => el.innerText)).includes(
                "月支" + (i === 5 ? "未" : "申") + "落坤二宫"
              )
            );
            A.equal(await line.$("strong"), null);
          }
        }
        const row = rows[month - 1];
        A.match(await row.$eval(".month-bazi", e => e.textContent), /综合偏正/);
        A.equal(
          await row.$eval(".month-qimen strong", e => e.textContent),
          " · 对宫的" + warning + "，不以吉论"
        );
        await fit();
      }
      await set("#birthday", "2002-01-11T10:17");
      await p.select("#gender", "female");
      await set("#since", "2009");
      await p.click("#monthReview summary");
      await p.waitForSelector(first);
      await p.select(yearly, "2009");
      await p.click(trigger);
      const crossed = await p.$$eval(".month-entry", rows =>
        rows.map(row => ({
          disabled: row.querySelector("select").disabled,
          summary: row.querySelector(".month-bazi")?.textContent,
          text: row.textContent,
        }))
      );
      A.equal(crossed.length, 12);
      A.ok(crossed.slice(0, 10).every(x => x.disabled && !x.summary));
      A.ok(crossed[10].disabled);
      A.match(
        crossed[10].text,
        /仅核交运后 2010-01-01 00:17:00 起，不计整月实绩/
      );
      A.match(crossed[10].summary, /交运后综合/);
      A.equal(crossed[11].disabled, false);
      await fit();
      await p.click("#natalExample");
      await set("#since", "2018");
      await p.click("#monthReview summary");
      await p.waitForSelector(first);
      await p.select(yearly, "2020");
      A.equal((await p.$$(".month-entry")).length, 12);
      A.equal(await text(report), "");
      A.equal(await p.$(".month-entry details,.month-bazi,.month-qimen"), null);
      await p.click(".year-facts summary");
      await p.select(".year-facts select", "没有赚到钱");
      await p.select(".year-facts label:nth-of-type(3) select", "均未办成");
      A.match(await text(".year-facts p"), /没有赚到钱.*均未办成/);
      A.equal(await p.$eval(first, n => n.value), "unknown");
      const cycle = '.year-facts select[aria-label="房租缴付周期"]';
      const rent = '.year-facts select[aria-label="房租资金"]';
      const start = '.year-facts select[aria-label="本轮首个缴租月"]';
      const day = '.year-facts select[aria-label="固定缴租日"]';
      const expiry = '.year-facts input[aria-label="租约到期日"]';
      const ends = value =>
        p.$eval(
          expiry,
          (el, date) => {
            el.value = date;
            el.dispatchEvent(new Event("change", { bubbles: true }));
          },
          value
        );
      await p.select(cycle, "按季");
      await p.select(start, "03");
      await ends("2021-05-31");
      await p.select(rent, "每次都要借钱");
      const savings = '.year-facts select[aria-label="年度积蓄"]';
      await p.select(savings, "没存下钱");
      A.equal(await text(report), "");
      await p.click(trigger);
      A.match(await text(report), /已核实 0 \/ 12.*暂无相合比例/s);
      A.match(
        await text(".rent-review"),
        /2020 年实际周转持续吃紧.*按季付房租.*每次都需要借款.*没有存下钱/s
      );
      A.match(await text(".year-facts p"), /贷款申请 均未办成/);
      const summaries = () =>
        p.$$eval(".quarterly-rent summary", nodes =>
          nodes.map(n => n.textContent)
        );
      A.deepEqual(await summaries(), [
        ...["03", "06", "09", "12"].map(
          m => "2020-" + m + " · 回看 · 借款缴租"
        ),
        "2021-03 · 回看",
        "2021-06 · 续租才缴",
      ]);
      A.equal(
        (await p.$$(".quarterly-rent .review-board [data-slot]")).length,
        54
      );
      await p.focus(expiry);
      await p.keyboard.press("Backspace");
      A.equal(await p.$eval(expiry, el => el.validity.badInput), true);
      A.deepEqual(await summaries(), []);
      await p.click(trigger);
      await p.click(trigger);
      A.match(await text(".quarterly-rent"), /请补全租约到期日/);
      await p.select(yearly, "2019");
      A.equal(await p.$eval(".year-facts button", el => el.hidden), true);
      await p.select(yearly, "2020");
      await p.click(trigger);
      A.deepEqual(await summaries(), []);
      await p.click(".year-facts button");
      A.equal((await summaries()).length, 4);
      await p.focus(expiry);
      await p.keyboard.press("1");
      A.deepEqual(await summaries(), []);
      await p.keyboard.press("Backspace");
      A.equal((await summaries()).length, 4);
      await ends("2021-05-31");
      await p.select(day, "01");
      A.deepEqual(await summaries(), [
        ...["03", "06", "09", "12"].map(
          m => "2020-" + m + "-01 · 回看 · 借款缴租"
        ),
        "2021-03-01 · 回看",
        "2021-06-01 · 续租才缴",
      ]);
      A.equal((await p.$$(".quarterly-rent details small")).length, 6);
      A.match(await text(".quarterly-rent details"), /缴租日 · 戊寅月/);
      await p.select(day, "31");
      A.match(await text(".quarterly-rent"), /没有31日/);
      await p.select(day, "01");
      await p.click(".quarterly-rent summary");
      await fit();
      await p.select(rent, "偶尔要借钱");
      A.ok(await p.$(".quarterly-rent details[open]"));
      A.doesNotMatch((await summaries()).join(""), /借款缴租/);
      await ends("2019-01-01");
      A.match(await text(".quarterly-rent"), /早于/);
      A.deepEqual(await summaries(), []);
      await ends("2021-05-31");
      A.match(await text(".rent-review"), /有过房租周转缺口/);
      await p.select(rent, "自行支付");
      A.equal(await p.$(".rent-review"), null);
      await p.select(rent, "每次都要借钱");
      A.match(
        await text(".year-savings"),
        /2020 年没有存下钱.*不计入任何一个月/
      );
      A.equal(await p.$eval(first, n => n.value), "unknown");
      await p.click(trigger);
      await p.select(first, "loss");
      await p.click(trigger);
      A.match(await text(report), /已核实 1 \/ 12.*净减 1.*已核实 1 \/ 60/s);
      A.match(await text(".month-source"), /运年|综合方向取自/);
      A.match(await text(report), /月内|月层/);
      A.match(
        await text(report),
        /实绩只与原命书综合财项对照.*不能独立判定净收支/
      );
      const readRows = () =>
        p.$$eval(".month-entry", rows => rows.map(r => r.innerText));
      const visible = await readRows();
      A.equal(await p.$(".month-entry details[open]"), null);
      for (const line of visible) {
        A.match(
          line,
          /八字月层财项 · (正负并见|无直接财项|偏正|偏负|中性).*原命书综合/
        );
        A.match(
          line,
          /奇门月支.落.+宫 · 与资金宫(同宫|对宫|非同宫也非对宫) · 与生门(同宫|对宫|非同宫也非对宫)/
        );
      }
      A.match(visible[0], /实绩与原命书综合/);
      A.doesNotMatch(visible[1], /实绩与原命书综合/);
      const pairs = () =>
        p.$$eval(".month-bazi,.month-qimen", els =>
          els.map(el => el.innerText)
        );
      const initial = await pairs();
      A.equal(initial.length, 24);
      const warnings = await p.$$eval(".month-qimen", rows =>
        rows.map(r => r.querySelector("strong")?.textContent ?? "")
      );
      A.deepEqual(warnings, [
        " · 丁入墓，不以吉论",
        "",
        " · 空亡、门迫，不以吉论",
        " · 空亡、门迫，不以吉论",
        "",
        " · 己击刑，不以吉论",
        " · 己击刑，不以吉论",
        "",
        "",
        "",
        "",
        " · 丁入墓，不以吉论",
      ]);
      A.match(initial[11], /月支未落坤二宫.*己击刑/);
      A.match(initial[13], /月支申落坤二宫.*己击刑/);
      A.doesNotMatch(initial.join(""), /[子丑寅卯辰巳午未申酉戌亥](入墓|击刑)/);
      A.doesNotMatch(await text(".month-bazi"), /不以吉论/);
      await p.click(trigger);
      A.equal(await p.$(".month-bazi,.month-qimen"), null);
      await p.click(trigger);
      A.deepEqual(await pairs(), initial);
      await p.click(".month-basis summary");
      A.match(await text(".month-basis"), /原局做功.*大运.*流年.*合计/s);
      const originalBasis = await text(".month-basis");
      await p.select(".year-facts select", "赚到钱");
      A.equal(await p.$(".month-discrepancy"), null);
      A.match(await text(".year-savings"), /财项偏正不能说明积蓄增加/);
      for (const value of ["存下了钱", "记不清", "未记录"]) {
        await p.select(savings, value);
        A.equal(await p.$(".year-savings"), null);
        A.match(await text(report), /已核实 1 \/ 12.*净减 1/s);
      }
      await p.select(savings, "没存下钱");
      A.equal(await text(".month-basis"), originalBasis);
      A.ok(await p.$(".month-basis[open]"));
      await p.select(".year-facts select", "没有赚到钱");
      A.match(await text(report), /已核实 1 \/ 12.*净减 1/s);
      await fit();
      const original = await text(".month-entry details");
      await p.select(first, "gain");
      A.equal(await text(".month-entry details"), original);
      A.deepEqual(await pairs(), initial);
      A.match(await text(report), /净增 1，净减 0/);
      await p.click(".month-entry details summary");
      A.equal(
        (await p.$$(".month-entry:first-child .review-board [data-slot]"))
          .length,
        9
      );
      A.match(
        await text(".month-entry:first-child .review-key"),
        /月支.*资金戊.*生门|月支.*生门.*资金戊/
      );
      await p.click(".month-entry details button");
      A.ok(
        (await text("#palaceInfo")).includes(
          (await text(".month-entry details button")).split(" · ")[1]
        )
      );
      await fit();
      if (process.argv[3])
        await (
          await p.$(".month-entry")
        ).screenshot({ path: process.argv[3] + "/month-" + width + ".png" });
      await p.select(yearly, "2019");
      A.equal(await text(".year-facts p"), "");
      A.equal(await p.$eval(savings, n => n.value), "未记录");
      A.equal(await p.$eval(rent, n => n.value), "未记录");
      A.equal(await p.$(".rent-review"), null);
      A.equal(await p.$(".month-basis,.month-discrepancy"), null);
      A.equal(await p.$(".month-entry details,.month-bazi,.month-qimen"), null);
      await p.click(trigger);
      A.match(await text(report), /已核实 0 \/ 12.*已核实 1 \/ 60/s);
      // 合成盘在节月中途换段，只有当天应同时显示两个当令段。
      await p.select(cycle, "按季");
      await p.select(start, "11");
      for (const date of ["27", "28", "29"]) {
        await p.select(day, date);
        const detail = await text(".quarterly-rent details");
        A.equal(detail.includes("换段前"), date === "28");
        A.equal(detail.includes("11-28 19:26:00 起"), date === "28");
        A.equal(
          (detail.match(/八字月层/g) || []).length,
          date === "28" ? 2 : 1
        );
      }
      await p.select(yearly, "2020");
      A.match(await text(".year-facts p"), /均未办成.*年度积蓄 没存下钱/);
      A.equal(await p.$eval(first, n => n.value), "gain");
      await p.select(first, "unknown");
      await p.click(trigger);
      A.match(await text(report), /暂无相合比例/);
      A.equal((await summaries()).length, 6);
      await p.select(cycle, "按月");
      A.equal(await p.$(".quarterly-rent"), null);
      A.equal(await p.$eval(start, n => n.value), "");
      A.equal(await p.$eval(expiry, n => n.value), "");
      A.equal(await p.$eval(day, n => n.value), "");
      await p.select(first, "even");
      await p.click("#cashReview summary");
      A.equal(await text("#ledgerRows"), "");
      const visibleReviews = () =>
        p.$$eval("#cashReview, #monthReview", els =>
          els.map(el => el.offsetWidth > 0)
        );
      await p.emulateMediaType("print");
      A.deepEqual(await visibleReviews(), [false, false]);
      A.ok(await p.$eval("#palaceInfo", el => el.offsetWidth > 0));
      await p.emulateMediaType("screen");
      A.deepEqual(await visibleReviews(), [true, true]);
      A.equal(await p.$eval(first, n => n.value), "even");
      await p.click("#zhirun");
      A.equal(await p.$("#monthReview"), null);
      await p.click("#yinpan");
      await p.click("#monthReview summary");
      await p.waitForSelector(first);
      await p.click(trigger);
      A.match(await text(report), /已核实 0 \/ 60/);
      A.equal(await p.$eval(savings, n => n.value), "未记录");
      A.equal(await p.$eval(rent, n => n.value), "未记录");
      A.equal(await p.$(".rent-review"), null);
      await p.select(yearly, "2018");
      await p.select(cycle, "按季");
      await p.select(start, "01");
      await p.click(trigger);
      A.equal((await p.$$(".quarterly-rent .review-board")).length, 4);
      A.match(await text(report), /已核实 0 \/ 60/);
      // 跨交节不必折叠重开。旧下拉框的迟到事件不能覆盖新一轮填写。
      const at = time =>
        p.evaluate(t => {
          Date.now = () => Date.parse("2020-03-05T" + t + "+08:00");
        }, time);
      await at("10:56:53");
      await p.click("#natalExample");
      await set("#since", "2018");
      await p.click("#monthReview summary");
      await p.waitForSelector(first);
      await p.select(yearly, "2020");
      const firstClosed = () => p.$eval(first, el => el.disabled);
      A.equal(await firstClosed(), true);
      await at("10:56:54");
      await p.click(trigger);
      A.equal(await firstClosed(), false);
      A.equal(await p.$eval(first, el => el.value), "unknown");
      await p.select(first, "even");
      const oldMonth = await p.$(first);
      await p.select(yearly, "2019");
      await oldMonth.evaluate(el => {
        el.value = "gain";
        el.dispatchEvent(new Event("change", { bubbles: true }));
      });
      await p.select(yearly, "2020");
      A.equal(await p.$eval(first, el => el.value), "even");
      await p.click(trigger);
      A.match(await text(report), /已核实 1 \/ 25/);
      await fit();
      await p.click("#askMode");
      A.equal(await p.$("#monthReview"), null);
      A.deepEqual(errors, []);
      console.log(width, "整月录入、盲填、跨年、复查宫位、清除、未外联通过");
    }
  } finally {
    await b.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
