const A = require("node:assert/strict");
const { launch } = require("puppeteer");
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
      if (!/^(file|data):/.test(r.url())) errors.push("外联");
    });
    const set = (id, value) =>
      p.$eval(
        id,
        (e, v) => {
          e.value = v;
          e.dispatchEvent(new Event("input", { bubbles: true }));
        },
        value
      );
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 950 });
      await p.goto(pathToFileURL(process.argv[2]).href);
      await p.click("#lifeMode");
      await p.select("#gender", "female");
      await set("#birthday", "2018-09-12T10:00");
      await set("#since", "2020");
      const first = await p.$eval(".period", year =>
        Array.from(year.querySelectorAll(":scope > .segment"), el => [
          el.querySelector(":scope > b").textContent,
          el.querySelector(":scope > small").textContent,
        ])
      );
      A.deepEqual(
        first.map(v => v[0]),
        ["未交运 · 月柱辛酉代运", "庚申大运 · 正式交运"]
      );
      A.match(first[0][1], /至 2020-02-29 22:00:00$/);
      A.match(first[1][1], /^2020-02-29 22:00:00 至/);
      await set("#since", "2021");
      A.doesNotMatch(
        await p.$eval(".period", el => el.textContent),
        /辛酉代运|正式交运/
      );
      for (const [gender, birthday, since, expected] of [
        ["male", "1960-01-01T00:17", "1960", "首运前 · 月柱代运"],
        ["female", "1961-02-02T01:17", "1979", "岁运分看 · 各项依据不同"],
        ["female", "1961-02-02T01:17", "1980", "岁运分看 · 奇门单项"],
        ["female", "1963-04-04T03:17", "2014", "岁运分看 · 八字单项"],
        ["male", "1964-05-05T04:17", "2027", "岁运原盘 · 分项核对"],
        ["male", "1962-03-03T02:17", "1998", "岁运合参 · 感情沟通受限"],
      ]) {
        await p.select("#gender", gender);
        await set("#birthday", birthday);
        await set("#since", since);
        const headings = await p.$eval(".period", el =>
          Array.from(
            el.querySelectorAll(".year-guidance>strong"),
            n => n.textContent
          )
        );
        A.ok(headings.includes(expected), since + " " + headings);
      }
      await p.select("#gender", "male");
      await set("#birthday", "1975-02-14T12:00");
      await set("#since", "2027");
      const rel = await p.$(".period .relationship-check");
      await (await rel.$("summary")).click();
      A.match(
        await rel.evaluate(el => el.textContent),
        /酉为桃花支.*冲年支卯.*年见印.*奇门原宫/s
      );
      A.equal((await rel.$$("[data-slot]")).length, 9);
      A.ok(await rel.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
      await set("#birthday", "1975-02-20T12:00");
      await set("#since", "2050");
      const lookup = await p.$(".period .monthly-outlook");
      await (await lookup.$("summary")).click();
      const monthPick = await lookup.waitForSelector("select");
      await monthPick.select("3");
      const phases = await lookup.$$(".monthly-part");
      A.equal(phases.length, 2);
      for (const [i, part] of phases.entries()) {
        await (await part.$(".term-spans summary")).click();
        const block = await part.$eval(".term-spans", e => e.textContent);
        A.match(block, /前后各三天.*不增列应期/s);
        if (i === 0) {
          A.match(block, /立夏 · 交节/);
          A.doesNotMatch(block, /小满|芒种/);
        } else {
          A.match(block, /小满 · 中气.*芒种 · 交节/s);
          A.doesNotMatch(block, /立夏/);
        }
        A.ok(
          await part.$eval(
            ".term-spans",
            el => el.scrollWidth <= el.clientWidth + 1
          )
        );
      }
      await monthPick.select("11");
      A.match(
        await lookup.$eval(".term-spans", el => el.textContent),
        /小寒.*大寒.*立春/s
      );
      A.equal(await lookup.$(".term-spans[open]"), null);
      for (const [gender, birth, y, first, next, before, after] of [
        [
          "female",
          "1976-06-10T17:17",
          "2026",
          "庚",
          "辛",
          /东北.*先化解庚击刑/,
          /正南.*辛击刑/,
        ],
        [
          "male",
          "1975-02-01T12:00",
          "2031",
          "辛",
          "己",
          /正南.*饰品、钥匙.*4860/,
          /西南.*绳索、线团.*4812/,
        ],
        [
          "male",
          "1975-06-17T16:00",
          "2032",
          "壬",
          "癸",
          /东南.*被子、窗帘.*4886/,
          /东南.*茶、饮品.*4912/,
        ],
      ]) {
        await p.select("#gender", gender);
        await set("#birthday", birth);
        await set("#since", y);
        const period = await p.$(".period");
        const panels = await period.$$(".period-environment");
        const env = panels[first === "辛" ? 1 : 0];
        if (first === "辛")
          A.equal(await panels[0].$("[data-check-stem]"), null);
        await (await env.$("summary")).click();
        const read = sel => env.$eval(sel, el => el.textContent);
        A.match(await read(".check-instruction"), before);
        const select = await env.$("select");
        const pick = label =>
          select.evaluate((el, label) => {
            el.value = [...el.options].find(o => o.text === label).value;
            el.dispatchEvent(new Event("change"));
          }, label);
        await pick("拆后复核仍有残留");
        if (first === "辛") A.match(await read("[aria-live]"), /羊摆件/);
        const change = async stem => {
          await (await env.$('[data-check-stem="' + stem + '"]')).click();
          A.equal(
            await env.$eval(
              '[aria-pressed="true"]',
              el => el.dataset.checkStem
            ),
            stem
          );
          A.equal(await select.evaluate(el => el.selectedIndex), 0);
          A.equal(await read("[aria-live]"), "先确定方向与物件。");
          A.ok(await env.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
        };
        await change(next);
        A.match(await read(".check-instruction"), after);
        A.doesNotMatch(await read(".check-instruction"), /冲空亡/);
        await pick("固定设施");
        A.match(await read("[aria-live]"), /不拆改/);
        await pick("拆后复核仍有残留");
        A.equal((await read("[aria-live]")).includes("羊摆件"), next === "辛");
        await change(first);
        A.match(await read(".check-instruction"), before);
      }
      for (const [stamp, y, title, patterns] of [
        [
          "1975-02-01",
          "2028",
          "经营受限",
          [/生门 · 西南.*己击刑/, /资金戊 · 正东.*戊击刑.*环境取象/],
        ],
        [
          "1975-02-02",
          "2026",
          "岗位压力",
          [/岗位 · 西北.*丙入墓/, /年支午 · 正南.*辛击刑/],
        ],
        [
          "1975-02-02",
          "2030",
          "感情沟通受限",
          [/本人 · 东南.*癸击刑/, /年支戌 · 西北.*丙入墓/],
        ],
        ["1975-02-02", "2032", "感情沟通", []],
        ["1976-02-21", "2028", "经营受限", [/生门、资金戊 · 西北.*丙入墓/]],
      ]) {
        await set("#birthday", stamp + "T12:00");
        await set("#since", y);
        const result = await p.$eval(
          ".period",
          (el, title) =>
            Array.from(el.querySelectorAll(".joint-topic"))
              .filter(t => t.querySelector("h4").textContent === title)
              .map(t =>
                Array.from(t.querySelectorAll(".joint-site"), n => [
                  n.textContent,
                  n.scrollWidth - n.clientWidth,
                ])
              ),
          title
        );
        A.ok(result.length, stamp + " " + y + " " + title);
        A.equal(result[0].length, patterns.length);
        for (const [i, pattern] of patterns.entries()) {
          A.match(result[0][i][0], pattern);
          A.ok(result[0][i][1] <= 1);
        }
      }
      for (const [birth, y, topic, no, expected, sites] of [
        [
          "1976-02-15",
          "2036",
          "cash",
          8,
          /资金戊.*正东.*先化解戊击刑.*银行实收/s,
          ["3"],
        ],
        ["1976-02-11", "2036", "work", 8, /岗位.*正东/s, ["3"]],
        ["1976-02-10", "2036", "work", 8, /岗位.*正西/s, ["7"]],
        [
          "1975-02-20",
          "2041",
          "work",
          12,
          /偏印.*明印受冲克.*东北.*门迫.*书面授权/s,
          ["8"],
        ],
        ["1975-02-19", "2041", "work", 12, /暂不合断.*不据此布置/s, []],
        [
          "1975-02-23",
          "2029",
          "cash",
          8,
          /正财.*戊击刑.*生门.*空亡/s,
          ["3", "7"],
        ],
        ["1977-02-23", "2040", "cash", 7, /西南.*东北.*出墓复核/s, ["2", "8"]],
      ]) {
        await set("#birthday", birth + "T12:00");
        await set("#since", y);
        const period = await p.$(".period");
        const button = await period.$(
          "[data-" + topic + '-month="' + no + '"] button'
        );
        A.ok(button, birth);
        await button.evaluate(el => (el.closest("details").open = true));
        await button.click();
        const part = await period.$('.monthly-part[aria-current="true"]');
        A.match(
          await part.$eval(".month-response", el => el.textContent),
          expected
        );
        A.deepEqual(
          await part.$$eval(".month-response [data-site]", els =>
            els.map(el => el.dataset.site)
          ),
          sites
        );
        A.equal(
          await part.$eval(".month-response>b", n => n.textContent),
          "八字应期 · 本段核对"
        );
        A.equal(await part.$('[data-care="' + topic + '"]'), null);
        if (birth === "1976-02-11") {
          A.match(
            await part.$eval(".monthly-care", n => n.textContent),
            /收支.*资金戊与上项同在正东，核对一次即可/s
          );
          A.equal((await part.$$('[data-site="3"]')).length, 1);
        }
        if (birth === "1976-02-10") {
          A.match(
            await part.$eval(".monthly-care", n => n.textContent),
            /不另定应期.*收支.*资金戊.*正东/s
          );
          A.deepEqual(
            await part.$$eval(".monthly-care [data-site]", ns =>
              ns.map(n => n.dataset.site)
            ),
            ["3"]
          );
          A.equal(await part.$(".monthly-care [data-response]"), null);
        }
        A.equal(
          (await part.$$("details[open]")).length,
          Number(!!sites.length)
        );
        A.equal((await period.$$(".monthly-outlook [data-slot]")).length, 9);
        A.deepEqual(
          await period.$$eval(
            ".month-response,.month-response details,.monthly-outlook",
            els =>
              els
                .filter(e => e.scrollWidth > e.clientWidth + 1)
                .map(e => e.className)
          ),
          []
        );
        await (await period.$(".monthly-outlook select")).select("0");
        A.equal(await period.$(".monthly-part[aria-current]"), null);
        A.equal(await period.$(".month-response"), null);
      }
      for (const [stamp, since, index] of [
        ["1975-02-10T16:00", "2032", "0"],
        ["1980-02-04T16:00", "2039", "8"],
        ["1976-02-21T12:00", "2027", "2"],
      ]) {
        await set("#birthday", stamp);
        await set("#since", since);
        const panel = await p.$(".period .monthly-outlook");
        await (await panel.$("summary")).click();
        const choice = await panel.waitForSelector("select");
        await choice.select(index);
        A.equal((await panel.$$("[data-slot]")).length, 9);
        A.match(
          await panel.$eval(".monthly-care", n => n.textContent),
          /本月应对.*不另定应期/s
        );
        const labels = await panel.$eval(".review-key", n => n.textContent);
        if (index === "0") {
          A.match(labels, /岁运支援/);
          await (await panel.$(".month-funding summary")).click();
          A.match(
            await panel.$eval(".month-funding", n => n.textContent),
            /天辅.*腾蛇.*天英.*经营收入/s
          );
          A.equal(await panel.$("[data-site]"), null);
        } else if (index === "8") {
          A.equal((await panel.$$(".monthly-part")).length, 2);
          A.doesNotMatch(labels, /岁运支援/);
          A.match(
            await panel.$eval(
              ".monthly-part .month-funding",
              n => n.textContent
            ),
            /年干己/
          );
        } else {
          A.deepEqual(
            await panel.$$eval("[data-site]", els =>
              els.map(e => e.dataset.site)
            ),
            ["6"]
          );
          await (await panel.$(".monthly-care details summary")).click();
          A.match(
            await panel.$eval(".monthly-care", n => n.textContent),
            /岗位、资金戊、生门.*西北/
          );
        }
        A.deepEqual(
          await panel.$$eval(
            ".monthly-care,.month-funding,.review-board",
            els =>
              els
                .filter(e => e.scrollWidth > e.clientWidth + 1)
                .map(e => e.className)
          ),
          []
        );
        await choice.select("1");
        A.equal(await panel.$(".month-funding"), null);
        A.doesNotMatch(
          await panel.$eval(".review-key", n => n.textContent),
          /岁运支援/
        );
      }
      await p.select("#gender", "female");
      for (const [birth, since, index, direction] of [
        ["1975-02-16T08:23", "2037", "6", "阻力"],
        ["1976-02-27T04:23", "2043", "10", "助力"],
      ]) {
        await set("#birthday", birth);
        await set("#since", since);
        const panel = await p.$(".monthly-outlook");
        await (await panel.$("summary")).click();
        const choice = await panel.waitForSelector("select");
        await choice.select(index);
        const text = await panel.evaluate(n => n.textContent);
        A.match(
          text,
          new RegExp("八字流月正负并见.*奇门单看岗位有" + direction, "s")
        );
        A.doesNotMatch(text, /本月事业合参|仅奇门见工作阻力/);
        if (direction === "阻力") A.match(text, /流月申冲月寅.*流月戊合日癸/s);
        await choice.select("0");
        A.doesNotMatch(
          await panel.evaluate(n => n.textContent),
          /流月申冲月寅/
        );
        A.ok(await panel.evaluate(n => n.scrollWidth <= n.clientWidth + 1));
      }
      await p.select("#gender", "male");
      await set("#birthday", "1975-02-09T23:26");
      A.equal(
        await p.$eval(".period .year-guidance>strong", n => n.textContent),
        "四柱有别 · 分项核对"
      );
      A.equal(
        await p.$(
          ".month-response,.month-funding,.monthly-care,[data-work-month] button,[data-cash-month] button"
        ),
        null
      );
      A.deepEqual(errors, []);
      console.log(
        width,
        "生时原盘、岗位分歧、收支分宫、支援方、三项同宫、交互换月与异柱隔离通过"
      );
    }
  } finally {
    await b.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
