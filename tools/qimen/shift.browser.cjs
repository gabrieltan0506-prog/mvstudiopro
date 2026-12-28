const { launch } = require("puppeteer");
const A = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
(async () => {
  const browser = await launch({
    headless: "shell",
    args: ["--disable-background-networking", "--disable-sync"],
  });
  try {
    const p = await browser.newPage();
    const errors = [];
    p.on("request", r => {
      if (!/^(file:|data:)/.test(r.url())) errors.push("external");
    });
    p.on("pageerror", e => errors.push(e.message));
    const set = t =>
      p.$eval(
        "#time",
        (node, time) => {
          node.value = time;
          node.dispatchEvent(new Event("input", { bubbles: true }));
        },
        t
      );
    const txt = sel => p.$eval(sel, e => e.innerText);
    const disabled = id => p.$eval(id, e => e.disabled);
    const cleared = async () => {
      A.equal(await txt("#shiftResult"), "");
      A.ok(await disabled("#shiftRun"));
    };
    const inside = async () =>
      A.deepEqual(
        await p.evaluate(() =>
          Array.from(document.querySelectorAll("html,#shift,#shift *"))
            .filter(
              e =>
                e.clientWidth &&
                !e.closest(".qf-note") &&
                e.scrollWidth > e.clientWidth + 3
            )
            .map(e => e.id || e.tagName)
        ),
        []
      );
    const run = async () => {
      await p.click("#shiftSite");
      A.ok(await disabled("#shiftRun"));
      A.ok(!(await disabled("#shiftGood")));
      await p.click("#shiftGood");
      await p.click("#shiftRun");
    };
    const confirmOpposite = async expected => {
      const check = "#shiftResult .opposite-check + label input";
      A.match(await txt("#shiftResult .opposite-check"), expected);
      A.equal(await p.$("#shiftResult .shift-place"), null);
      A.equal(await p.$eval(check, e => e.checked), false);
      await p.click(check);
      A.ok(await p.$("#shiftResult .shift-place"));
    };
    const picks = () =>
      p.$$eval("#shiftResult .shift-list button", xs =>
        xs.map(x => x.textContent)
      );
    // 按坎、艮、震、巽、离、坤、兑、乾读外沿。暗干连同寄干转动，空亡和马星守原方。
    const checkRim = async (selector, delta) => {
      const ring = [1, 8, 3, 4, 9, 2, 7, 6];
      const stems = ["丁", "乙庚", "壬", "辛", "丙", "癸", "戊", "己"];
      const state = await p.$eval(
        selector,
        (el, order) => ({
          rim: order.map(
            n => el.querySelector('[data-outer="' + n + '"]').textContent
          ),
          voids: [...el.querySelectorAll(".qf-void")]
            .map(v => Number(v.closest("[data-slot]").dataset.slot))
            .sort(),
          horse: [...el.querySelectorAll("[data-horse]")].map(v =>
            Number(v.dataset.horse)
          ),
        }),
        ring
      );
      A.deepEqual(state, {
        rim: ring.map((_, i) => stems[(i - delta + 8) % 8]),
        voids: [3, 8],
        horse: [4],
      });
    };
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 940 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.click("#shift > summary");
      // 七个转向都不可用，回原位核拆补，不把试转的四害带回来。
      await set("2027-01-14T12:05:19");
      await run();
      const home = "#shiftResult .layout-remedy";
      const failed = "#shiftResult .shift-rejected";
      A.match(await txt("#shiftResult"), /没有可取.*原位.*东北.*先化解庚击刑/s);
      await p.click(home + " summary");
      A.deepEqual(
        await p.$$eval(home + " section", ns =>
          ns.map(n => n.dataset.position)
        ),
        ["2", "8"]
      );
      A.match(
        await txt(home),
        /西南.*门迫.*乙入墓.*东北.*地盘庚击刑.*本方兼空/s
      );
      await p.click(failed + " summary");
      const why = await p.$$eval(failed + " li", ns =>
        ns.map(n => n.textContent)
      );
      A.equal(why.length, 7);
      A.match(why[0], /顺转1宫.*开门.*限方.*戊击刑/);
      A.match(why[1], /顺转2宫.*星反吟.*门反吟/);
      A.match(why[4], /顺转5宫.*正西.*时宫未生本人宫/);
      A.equal(
        await p.$(
          "#shiftResult textarea,#shiftResult input,#shiftResult button"
        ),
        null
      );
      await p.click("#shiftRun");
      A.ok(await p.$(home + "[open]"));
      await inside();
      await p.emulateMediaType("print");
      for (const sel of [home, failed])
        A.equal(await p.$eval(sel, e => e.offsetWidth), 0);
      await p.emulateMediaType("screen");
      await p.click("#shiftGood");
      await cleared();
      await set("2027-01-02T14:05:19");
      await p.select("#shiftJu", "2");
      await run();
      await p.click(home + " summary");
      A.match(
        await txt(home),
        /西北.*丙入墓.*东南.*本方单空.*先处理对宫丙入墓.*暗干(?!未定).+同一件.*先不补物/s
      );
      A.equal(await p.$("#shiftResult textarea"), null);
      await p.select("#shiftJu", "");
      await cleared();
      // 现场核物只看转前的宫，兼查寄干，日时同宫不重复。
      // 原正东、东北同见辛的旧例，对转后地盘乙落坤入墓，不能再给布置建议。
      await set("2029-05-12T22:37");
      await p.select("#shiftFocus", "day");
      await run();
      A.deepEqual(await picks(), []);
      A.match(
        await txt("#shiftResult"),
        /没有可取.*预选其他时间.*到现场开局.*九天内跨遁仍用开局盘/
      );
      A.equal(await p.$(".shift-place"), null);
      for (const [when, focus, directions, pending] of [
        ["2029-07-08T06", "day", "正西", /正东.*戊击刑/],
        ["2029-07-26T04", "day", "东南", /东北.*门迫、庚击刑、丁入墓/],
        ["2026-06-25T22", "hour", "西南、东南", /正东.*戊击刑/],
        ["2029-10-28T00", "day", "正北", /东南.*癸击刑/],
        ["2029-01-04T02", "hour", ""],
      ]) {
        await set(when + ":37");
        await p.select("#shiftFocus", focus);
        await run();
        if (pending) await confirmOpposite(pending);
        else A.ok(await p.$("#shiftResult .shift-place"));
        const labels = await p.$$eval('.shift-place [data-source="马4"]', es =>
          es.map(e => e.textContent.split("。")[0])
        );
        A.deepEqual(
          labels,
          directions ? ["原宫见辛的方位为" + directions] : []
        );
        await inside();
      }
      await set("2027-01-28T14:00");
      A.equal(await p.$("#shiftPurpose,[data-special-door]"), null);
      A.doesNotMatch(await txt("#shift"), /讨债|抓贼|躲人|诉讼/);
      await cleared();
      A.match(await txt("#shiftNote"), /丁未日.*丁未时.*只看一宫/);
      A.equal(await p.$eval("#shiftFocus", e => e.offsetWidth), 0);
      A.ok(await disabled("#shiftGood"));
      await run();
      A.deepEqual(await picks(), [
        "顺转5宫 · 乾六（西北） · 先解对宫",
        "顺转4宫 · 兑七（正西）",
      ]);
      // 同一轮改开择吉时，不能靠旧确认解锁物件框。
      await p.$eval("#shiftResult .opposite-check + label input", check => {
        const tab = document.querySelector("#election > summary");
        tab.click();
        check.click();
        tab.click();
      });
      A.equal(
        await p.$(
          "#shiftResult textarea,#shiftResult .opposite-check + label input:checked"
        ),
        null
      );
      await confirmOpposite(/东南.*壬击刑/);
      const cell = "#shiftResult h4 + .elec-board .is-target";
      A.equal(await p.$eval(cell, e => e.dataset.n), "6");
      A.match(await txt(cell), /本人·事情/);
      await p.click("#shiftResult .turn-compare summary");
      A.match(
        await txt("#shiftResult .turn-compare"),
        /日时同宫.*休门.*转前.*正东震三.*转后.*西北乾六/s
      );
      A.match(
        await txt("#shiftResult .transfer-schedule"),
        /九天内办妥.*一百天内不动.*未规定期满必撤/
      );
      const item = "#shiftResult .shift-place textarea";
      A.equal((await p.$$(item)).length, 1);
      A.match(await txt('.shift-place [data-source="马5"]'), /谁常用.*M-V21/s);
      A.equal(await p.$('.shift-place [data-source="马4"]'), null);
      const active = '#shiftResult .shift-list button[aria-pressed="true"]';
      const verified = "#shiftResult .shift-place input[type=checkbox]";
      A.ok(await disabled(verified));
      await p.focus(item);
      await p.keyboard.sendCharacter("\u200b\u2060");
      A.ok(await disabled(verified));
      await p.keyboard.sendCharacter("\u2800");
      A.ok(await disabled(verified));
      await p.$eval(item, e => e.select());
      await p.type(item, "test<em>");
      A.doesNotMatch(await txt(".shift-place"), /另取同类/);
      await p.$eval(verified, check => {
        const tab = document.querySelector("#manual > summary");
        tab.click();
        check.click();
        document
          .querySelector("#shiftResult .shift-list button:last-child")
          .click();
        tab.click();
      });
      A.equal(await p.$eval(verified, e => e.checked), false);
      A.equal(await p.$eval(item, e => e.value), "test<em>");
      await p.focus(verified);
      await p.keyboard.press("Space");
      await p.click(active);
      await p.emulateMediaType("print");
      A.equal(await p.$eval(".shift-place", e => e.offsetWidth), 0);
      A.ok(await p.$eval(cell, e => e.offsetWidth));
      await p.emulateMediaType("screen");
      A.equal(await p.$eval(item, e => e.value), "test<em>");
      A.match(
        await txt(".shift-place"),
        /正东的「test<em>」留在原处。.*放在西北/
      );
      A.equal(await p.$(".shift-place em"), null);
      await p.click("#shiftResult .before summary");
      A.equal(
        await p.$eval("#shiftResult .before .is-target", e => e.dataset.n),
        "3"
      );
      A.match(await txt("#shiftResult .before .is-target"), /休门/);
      const trial = "#shiftResult h4 + .elec-board";
      await checkRim("#shiftResult .before .elec-board", 0);
      await checkRim(trial, -3);
      await inside();
      await p.click("#shiftResult .shift-list button:last-child");
      A.match(await txt("#shiftResult .opposite-check"), /正东.*空亡只标不解/);
      A.equal(await p.$("#shiftResult .opposite-check + label input"), null);
      await checkRim(trial, 4);
      await checkRim("#shiftResult .before .elec-board", 0);
      A.equal(await p.$eval(cell, e => e.dataset.n), "7");
      A.equal(await p.$eval(item, e => e.value), "");
      A.ok(await disabled(verified));
      await p.type(item, "现场乙物");
      await p.click(verified);
      await p.click(verified);
      A.doesNotMatch(await txt(".shift-place"), /另取同类/);
      await p.click("#shiftRun");
      A.equal(await p.$eval(cell, e => e.dataset.n), "7");
      A.equal(await p.$eval(item, e => e.value), "现场乙物");
      A.match(await txt(".shift-place"), /正东 → 正西/);
      A.match(await txt(cell), /休门/);
      A.deepEqual(
        await p.$$eval(cell + " [data-stem]", els =>
          els.map(e => e.textContent)
        ),
        ["丁", "戊"]
      );
      await inside();
      await p.click("#shiftGood");
      await cleared();
      await set("2026-12-28T20:00");
      await p.click("#shiftSite");
      A.match(await txt("#shiftNote"), /己加乙/);
      A.ok(await disabled("#shiftGood"));
      await cleared();
      await set("2026-07-31T00:00");
      await cleared();
      await run();
      A.deepEqual(await picks(), ["顺转7宫 · 乾六（西北） · 先解对宫"]);
      A.match(await txt("#shiftResult"), /事情宫生本人宫/);
      await confirmOpposite(/正南.*辛击刑.*空亡只标不解.*东南.*癸击刑/);
      // 值使随转入坎一时，不能再按新起局的坎一取法颠倒这组暗干。
      A.equal(
        await p.$eval(
          '#shiftResult .before [data-outer="8"]',
          n => n.textContent
        ),
        "辛戊"
      );
      A.equal(await txt(trial + ' [data-outer="1"]'), "辛戊");
      A.equal((await p.$$(item)).length, 2);
      const [person, task] = await p.$$(item);
      await person.type("甲物");
      A.doesNotMatch(await txt(".shift-place"), /另取同类/);
      await task.type("  ");
      await p.keyboard.sendCharacter("\u200b\u200e");
      A.ok(await disabled(verified));
      await p.keyboard.sendCharacter("\u2800");
      A.ok(await disabled(verified));
      await task.evaluate(e => e.select());
      await task.type("  ");
      A.doesNotMatch(await txt(".shift-place"), /另取同类/);
      A.ok(await disabled(verified));
      await task.type("乙物");
      A.doesNotMatch(await txt(".shift-place"), /另取同类/);
      await p.click(verified);
      await p.click("#shiftRun");
      A.deepEqual(await p.$$eval(item, es => es.map(e => e.value.trim())), [
        "甲物",
        "乙物",
      ]);
      await p.click(active);
      A.equal((await txt(".shift-place")).split("另取同类").length, 3);
      await person.press("End");
      await person.press("Backspace");
      A.equal(await p.$eval(verified, el => el.checked), false);
      A.doesNotMatch(await txt(".shift-place"), /另取同类/);
      await person.press("Backspace");
      A.ok(await disabled(verified));
      A.doesNotMatch(await txt(".shift-place"), /另取同类/);
      A.doesNotMatch(await txt(".shift-place"), /undefined|object Object/);
      A.match(await txt(cell), /生门[\s\S]*事情/);
      await inside();
      await p.select("#shiftFocus", "day");
      await cleared();
      await set("2026-01-01T04:00");
      await p.click("#shiftSite");
      A.match(await txt("#shiftNote"), /腾蛇/);
      await cleared();
      await set("2026-01-03T04:00");
      await p.select("#shiftFocus", "day");
      await run();
      A.match(
        await txt("#shiftResult"),
        /没有可取.*预选其他时间.*到现场开局.*九天内跨遁仍用开局盘/
      );
      await p.click("#shiftSite");
      await cleared();
      await set("2026-02-14T10:00");
      await p.click("#shiftSite");
      A.match(await txt("#shiftNote"), /己加乙/);
      await cleared();
      await set("2026-05-01T18:00");
      await run();
      A.deepEqual(await picks(), [
        "顺转5宫 · 艮八（东北） · 先解对宫",
        "顺转4宫 · 坎一（正北）",
      ]);
      // 代问会撤销本人布局。旧列表上的迟发点击不能再读取已撤下的布局用盘。
      const staleTurn = await p.$("#shiftResult .shift-list button:last-child");
      await p.select("#target", "mother");
      A.ok(await p.$eval("#shift", e => e.hidden));
      await staleTurn.evaluate(e => e.click());
      await cleared();
      A.deepEqual(errors, []);
      await p.select("#target", "self");
      await set("2026-08-11T14:00");
      await cleared();
      await p.click("#shiftSite");
      A.match(await txt("#shiftNote"), /景门中性/);
      A.ok(await disabled("#shiftRun"));
      await p.click("#shiftGood");
      await p.click("#shiftRun");
      A.deepEqual(await picks(), ["顺转1宫 · 巽四（东南） · 先解对宫"]);
      A.match(await txt(cell), /景门/);
      await inside();
      await p.click("#zhirun");
      A.ok(await p.$eval("#shift", e => e.hidden));
      await cleared();
      await p.click("#yinpan");
      await cleared();
      await p.click("label:has(input[name=presence][value=away])");
      A.ok(await p.$eval("#shift", e => e.hidden));
      await cleared();
      await p.click("label:has(input[name=presence][value=here])");
      await p.click("#lifeMode");
      A.ok(await p.$eval("#shift", e => e.hidden));
      await cleared();
      console.log(width, "同宫与双宫、限方、原盘、撤销、现场切换和空结果通过");
    }
    A.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
