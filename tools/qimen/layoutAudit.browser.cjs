const A = require("node:assert/strict"),
  { launch } = require("puppeteer"),
  { pathToFileURL } = require("node:url");
// 打印中断不能吞掉选印计数或按钮名称。原选择可直接重试。
async function checkRetry(page, host, button, pages) {
  const result = await page.$eval(
    host,
    (el, label) => {
      const btn = [...el.querySelectorAll("button")].find(b =>
        b.textContent.startsWith(label)
      );
      const title = document.title,
        print = window.print;
      const before = el.textContent;
      const clean = () =>
        document.title === title && !document.querySelector("#print-scroll");
      let count;
      try {
        window.print = () => {
          throw Error("模拟打印中断");
        };
        btn.click();
        const error = el.querySelector(':scope > [role="alert"]')?.textContent;
        const failedCleanly = clean() && btn.textContent.startsWith(label);
        window.print = () => {
          count = document.querySelector("#print-scroll").children.length;
        };
        btn.click();
        return [
          !!error,
          failedCleanly,
          count,
          clean(),
          el.textContent === before,
        ];
      } finally {
        window.print = print;
      }
    },
    button
  );
  A.deepEqual(result, [true, true, pages, true, true], button);
}
// 在同一轮点击中模拟旧按钮迟到。两个入口同时展开时均不得出印件。
async function checkSwitch(page, selector, labels) {
  const jobs = await page.$eval(
    selector,
    (panel, prefixes) => {
      const buttons = prefixes.map(name =>
        [...panel.querySelectorAll("button")].find(b =>
          b.textContent.startsWith(name)
        )
      );
      const original = window.print;
      const jobs = [];
      try {
        window.print = () => jobs.push(document.title);
        for (const id of ["election", "shift"]) {
          const tab = document.querySelector("#" + id + " > summary");
          tab.click();
          if (
            !tab.parentElement.open ||
            !document.querySelector("#manual").open
          )
            throw Error("未覆盖两个入口同时展开");
          for (const button of buttons) {
            if (button.hidden || button.disabled) throw Error("未覆盖有效选印");
            button.click();
          }
          tab.click();
        }
        return jobs;
      } finally {
        window.print = original;
      }
    },
    labels
  );
  A.deepEqual(jobs, []);
}
(async () => {
  const b = await launch({
    headless: "shell",
    args: ["--disable-background-networking"],
  });
  try {
    const p = await b.newPage(),
      errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.setOfflineMode(true);
    const set = (id, value) =>
      p.$eval(
        id,
        (el, value) => {
          el.value = value;
          el.dispatchEvent(new Event("input", { bubbles: true }));
        },
        value
      );
    const root = "#layoutAudit ",
      panel = root + ".layout-audit ",
      page = panel + ".audit-sheet",
      text = sel => p.$eval(sel, n => n.textContent);
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 980 });
      await p.goto(pathToFileURL(process.argv[2]).href);
      // 单盘对照也可能有主干吉格。门向不合时不能给出实摆建议。
      await set("#time", "2028-04-20T20:55");
      await p.click("#manual > summary");
      await p.click("#pairRun");
      await p.click('#pairResult [data-ju="5"]');
      await p.click('#pairResult [data-delta="-1"]');
      const printTrial = () =>
        p.$eval("#pairDetail .print-trial", button => {
          const print = window.print;
          let sheet;
          try {
            window.print = () => {
              sheet = document.querySelector("#print-scroll").textContent;
            };
            button.click();
            return sheet;
          } finally {
            window.print = print;
          }
        });
      const trial = await printTrial();
      A.match(
        trial,
        /顺转7宫.*单盘对照.*奇仪顺遂.*推动合作，协调上下关系.*日宫休门方位不合.*时宫伤门不取/s
      );
      A.doesNotMatch(trial, /可用于/);
      A.match(trial, /开局 2028-04-20 20:55–22:55（不含结束时刻）/);
      // 主格按主干。悖格另查寄干，选印没有展开明细，也要分清天寄、地寄。
      for (const [time, ju, expected] of [
        [
          "2027-12-26T02:55",
          8,
          /时干.*正西.*地寄丁.*丙＋辛.*时宫悖格（丙加年干丁）/s,
        ],
        [
          "2027-06-01T00:00",
          3,
          /通关.*正西惊门（不取）.*地寄庚.*悖格（丙加地盘值符）/s,
        ],
        [
          "2027-06-03T00:00",
          7,
          /正西.*天寄丙、地寄丙.*壬＋壬.*悖格（天盘值符加丙）/s,
        ],
      ]) {
        await set("#time", time);
        await p.click("#pairRun");
        await p.click('#pairResult [data-ju="' + ju + '"]');
        await p.click('#pairResult [data-delta="1"]');
        const paper = await printTrial();
        A.match(paper, expected);
        A.doesNotMatch(paper, /背格|貝格|贝格/);
      }
      // 正西日宫、正南时宫。只留其中一方时，两张印件须指出不同的受限方。
      await set("#time", "2030-01-10T00:55");
      const place = n =>
        '#layoutPlan .plan-directions input[value="' + n + '"]';
      for (const n of [7, 9]) {
        await p.click(place(n));
        await p.click("#pairRun");
        await p.click('#pairResult [data-ju="4"]');
        await p.click('#pairResult [data-delta="1"]');
        const flags = await p.$eval("#pairDetail .print-trial", btn => {
          const original = window.print;
          let result;
          try {
            window.print = () => {
              result = [
                ...document.querySelectorAll("#print-scroll .pair-role"),
              ].map(el => el.textContent.includes("不在可摆放方位"));
            };
            btn.click();
            return result;
          } finally {
            window.print = original;
          }
        });
        A.deepEqual(flags, [n !== 7, n !== 9]);
        await p.click(place(n));
        A.equal(await p.$("#pairDetail"), null);
      }
      await set("#time", "2027-01-09T10:55");
      await p.waitForSelector("#layoutMonthRun", { visible: true });
      for (const n of [3, 4, 6, 7])
        await p.click('.plan-directions input[value="' + n + '"]');
      await p.click("#layoutMonthRun");
      await p.waitForSelector(panel + "summary");
      await p.click(panel + "summary");
      await p.waitForSelector(page);
      const unchanged = await p.$eval(panel, el => {
        const tab = document.querySelector("#shift > summary");
        const checkbox = document.querySelector(
          "#layoutMonthResult input[type=checkbox]"
        );
        const pick = el.querySelector("select[aria-label]");
        const keep = [...el.querySelectorAll("button")].find(
          b => b.textContent === "加入选印"
        );
        const next = [...el.querySelectorAll("button")].find(
          b => b.textContent === "下一盘"
        );
        if (!checkbox.checked || keep.disabled || next.disabled)
          throw Error("未覆盖可选方案");
        const state = () => [
          checkbox.checked,
          pick.value,
          keep.textContent,
          document.querySelector("#layoutMonthPrint").textContent,
        ];
        const before = state();
        tab.click();
        keep.click();
        next.click();
        checkbox.click();
        tab.click();
        return [before, state()];
      });
      A.deepEqual(unchanged[0], unchanged[1]);
      if (width === 1280) {
        await checkSwitch(p, "#layoutMonthResult", ["打印或保存"]);
        await checkSwitch(p, panel, ["打印本盘", "选印吉格", "打印转宫对照"]);
        await checkRetry(p, "#layoutMonthResult", "打印或保存", 6);
        await checkRetry(p, panel, "打印本盘", 1);
        await checkRetry(p, panel, "选印吉格", 48);
        await checkRetry(p, panel, "打印转宫对照", 6);
      }
      const filter = async (i, value) =>
        p.select(
          panel +
            ".audit-filters:first-of-type label:nth-child(" +
            i +
            ") select",
          value
        );
      const button = label =>
        p.$eval(
          panel,
          (el, s) =>
            [...el.querySelectorAll("button")]
              .find(x => x.textContent.startsWith(s))
              .click(),
          label
        );
      // 日期筛选后仍在同一盘，不能把过界的开局时间悄悄换回时段起点。
      const clock = panel + "input[type=time]";
      const original = await text(page);
      const day = await p.$eval(
        panel + "select[aria-label]",
        el => el.selectedOptions[0].text.match(/2027-01-\d{2}/)[0]
      );
      const stale = await p.$(panel + ".audit-use");
      await set(clock, "23:59:41");
      await p.click(panel + ".audit-use");
      A.match(await text(panel), /请填入所选时段内的北京时间，不含结束时刻/);
      for (const date of [day, ""]) {
        await filter(3, date);
        A.equal(await text(page), original);
        A.equal(await p.$eval(clock, el => el.value), "23:59:41");
        A.match(await text(panel), /请填入所选时段内的北京时间，不含结束时刻/);
      }
      await set(clock, (await p.$eval(clock, el => el.min)) + ":45");
      await button("下一盘");
      A.notEqual(await text(page), original);
      await stale.evaluate(el => el.click());
      A.equal(await p.$("#shift[open]"), null);
      await button("上一盘");
      A.equal(await text(page), original);
      A.doesNotMatch(
        await text(panel),
        /请填入所选时段内的北京时间，不含结束时刻/
      );
      A.equal(await p.$eval(clock, el => el.value === el.min), true);
      await filter(1, "青龙回首");
      await filter(4, "starOnly");
      A.match(await text(panel), /当前显示 0 盘/);
      A.equal(await p.$(page + "," + clock), null);
      await filter(1, "");
      await filter(4, "");
      A.equal(await text(page), original);
      await p.evaluate(() => {
        window.parts = [];
        window.print = () => {
          window.parts.push(document.querySelector("#print-scroll").innerHTML);
        };
      });
      A.equal((await p.$$(page + " .pair-face [data-slot]")).length, 9);
      A.match(await text(page + " .pair-name"), /星奇朱雀|青龙转光|青龙回首/);
      await button("打印转宫对照");
      const proof = await p.evaluate(() => {
        const doc = new DOMParser().parseFromString(
          window.parts.pop(),
          "text/html"
        );
        return [...doc.querySelectorAll(".turn-sheet")].map(el => [
          el.querySelectorAll("[data-slot]").length,
          el.textContent,
        ]);
      });
      A.deepEqual(
        proof.map(x => x[0]),
        [27, 27, 27, 27, 18, 27]
      );
      for (const [, body] of proof) {
        A.match(body, /开局 .*九天内布完.*22:55 前，跨遁沿用开局盘/s);
        A.doesNotMatch(body, /按实际时间复盘/);
      }
      A.equal(proof.filter(([, s]) => s.includes("空亡只标不解")).length, 3);
      A.match(
        proof[1][1],
        /01.*原局.*02.*自选.*西北生门.*丙入墓.*东南.*癸击刑.*顺转7宫.*正西生门.*青龙回首.*正东.*无四害/s
      );
      await button("选印吉格");
      await filter(4, "short");
      A.match(await text(panel), /打印单宫九宫盘 · 6 盘/);
      await filter(4, "single");
      await button("打印单宫九宫盘");
      await filter(4, "old");
      await button("打印旧选对照");
      A.equal(await p.$("#print-scroll"), null);
      A.match(await text(panel + "summary"), /48 盘/);
      await filter(4, "ready");
      await filter(5, "raw");
      A.match(await text(page), /原局阳遁3局/s);
      await filter(5, "turn");
      A.match(await text(page), /原局阳遁.*顺转/s);
      await filter(5, "");
      await filter(6, "many");
      A.match(await text(page), /取用[3-9]格/);
      await filter(6, "two");
      A.match(await text(page), /取用2格/);
      await filter(6, "");
      await filter(4, "starOnly");
      A.match(await text(page), /天心临用神|生助生门|生门生天/);
      await filter(4, "");
      const focus = async (name, date, scope, re, expect) => {
        await filter(1, name);
        await filter(3, date);
        await filter(4, scope);
        const selector = panel + "select[aria-label]";
        const value = await p.$eval(
          selector,
          (s, re) =>
            [...s.options].find(o => new RegExp(re).test(o.text))?.value,
          re
        );
        A.notEqual(value, undefined, await text(selector));
        await p.select(selector, value);
        A.match(await text(page), expect);
        A.ok(await p.$eval(panel, e => e.scrollWidth <= e.clientWidth + 1));
        await button("加入选印");
      };
      await focus(
        "玉女守门",
        "2027-01-02",
        "hurt",
        "00:00.*6局.*顺转5宫",
        /玉女守门.*金生水、水生木.*正北伤门/s
      );
      await focus(
        "飞鸟跌穴",
        "2027-01-06",
        "conflict",
        "18:55.*4局.*顺转3宫",
        /飞鸟跌穴.*正北杜门.*悖格/s
      );
      await focus(
        "奇游禄位",
        "2027-01-08",
        "out",
        "12:55.*6局.*原位",
        /正南生门.*辛击刑.*正北.*门迫.*奇游禄位/s
      );
      A.doesNotMatch(await text(page + " .pair-explain"), /可用于/);
      await button("打印自选");
      A.ok(
        await p.evaluate(() => window.parts.every(s => !s.includes("可用于")))
      );
      // 整月方位外仍可选印作对照，但不能带入现场。
      A.equal(await p.$(panel + ".audit-use"), null);
      const outside = await p.$$eval(page + " .pair-role", nodes =>
        nodes.map(n => n.textContent.includes("不在可摆放方位"))
      );
      A.ok(outside.includes(true));
      // 选印页无展开明细，须保留本宫限制、通关和对宫。
      const { bridges, flags, deadline } = await p.evaluate(() => {
        const doc = new DOMParser().parseFromString(
          window.parts.at(-1),
          "text/html"
        );
        const last = doc.querySelector("article:last-child");
        return {
          flags: [...last.querySelectorAll(".pair-role")].map(n =>
            n.textContent.includes("不在可摆放方位")
          ),
          deadline: last.querySelector(".layout-deadline").textContent,
          bridges: [...doc.querySelectorAll(".pair-bridge p")].map(
            n => n.textContent
          ),
        };
      });
      A.deepEqual(flags, outside);
      A.equal(deadline, "九天内布完 · 2027-01-16 22:55 前");
      A.ok(
        bridges.some(s => /正北伤门.*不取.*不在可摆方位.*对宫正南/.test(s)),
        bridges.join(" / ")
      );
      for (const s of bridges) A.match(s, /门（.+）.*对宫.{2}：/);
      A.deepEqual(
        await p.evaluate(() =>
          window.parts.map(s => (s.match(/<article/g) || []).length)
        ),
        [48, 84, 18, 3]
      );
      A.ok(
        await p.evaluate(() =>
          window.parts.every(s => !s.includes("layout-remedy"))
        )
      );
      if (width === 1280 && process.argv[3]) {
        await p.evaluate(() => {
          window.single = window.parts.splice(1, 1)[0];
          window.previous = window.parts.splice(1);
        });
        for (const [at, ju, delta] of [
          ["2026-12-28T12:55", 1, 0],
          ["2026-12-28T12:55", 7, 0],
          ["2026-12-29T12:55", 3, 4],
          ["2026-12-30T10:55", 8, -1],
          ["2027-01-17T12:55", 7, 0],
          ["2027-01-28T20:55", 7, 0],
          ["2027-02-01T18:55", 1, 0],
        ]) {
          await set("#time", at);
          await p.evaluate(() => {
            for (const x of document.querySelectorAll(".plan-directions input"))
              if (x.checked !== ["3", "4", "6", "7"].includes(x.value))
                x.click();
          });
          await p.click("#pairRun");
          await p.click('#pairResult [data-ju="' + ju + '"]');
          await p.click('#pairResult [data-delta="' + delta + '"]');
          await p.click("#pairResult .print-trial");
          A.ok(
            await p.evaluate(
              at => window.parts.at(-1).includes(at.replace("T", " ")),
              at
            )
          );
        }
        await p.evaluate(() => {
          const book = document.createElement("div");
          book.id = "print-scroll";
          window.previous.push(...window.parts.splice(1));
          book.innerHTML = window.parts.join("");
          document.body.append(book);
        });
        await p.emulateMediaType("print");
        A.deepEqual(
          await p.$$eval("#print-scroll .layout-sheet", rows =>
            rows
              .map((x, i) => [
                i,
                x.scrollHeight - x.clientHeight,
                x.scrollWidth - x.clientWidth,
              ])
              .filter(x => x[1] > 0 || x[2] > 0)
          ),
          []
        );
        await p.pdf({
          path: process.argv[3],
          printBackground: true,
          preferCSSPageSize: true,
        });
        if (process.argv[4]) {
          await p.evaluate(
            () =>
              (document.querySelector("#print-scroll").innerHTML =
                window.single)
          );
          A.ok(
            await p.$$eval("#print-scroll .layout-sheet", rs =>
              rs.every(
                x =>
                  x.scrollHeight <= x.clientHeight &&
                  x.scrollWidth <= x.clientWidth
              )
            )
          );
          await p.pdf({
            path: process.argv[4],
            printBackground: true,
            preferCSSPageSize: true,
          });
        }
        if (process.argv[5]) {
          await p.evaluate(() => {
            document.querySelector("#print-scroll").innerHTML =
              window.previous.join("");
          });
          await p.pdf({
            path: process.argv[5],
            printBackground: true,
            preferCSSPageSize: true,
          });
        }
        await p.evaluate(() =>
          document.querySelector("#print-scroll").remove()
        );
        await p.emulateMediaType("screen");
      }
      if (width !== 1280) {
        await filter(1, "");
        await filter(4, "ready");
        const id = panel + "select[aria-label]";
        const choose = async re => {
          const value = await p.$eval(
            id,
            (el, re) =>
              [...el.options].find(o => new RegExp(re).test(o.text))?.value,
            re
          );
          A.notEqual(value, undefined);
          await p.select(id, value);
        };
        const checklist = page + " .layout-remedy";
        const order = () =>
          p.$$eval(checklist + " section", els =>
            els.map(e => Number(e.dataset.position))
          );
        await filter(3, "2027-01-09");
        await choose("8局.*原位");
        A.deepEqual(await order(), [4, 6]);
        await p.click(checklist + " summary");
        A.match(await text(checklist), /东南.*癸.*西北.*丙/s);
        A.ok(await p.$eval(checklist, n => n.scrollWidth <= n.clientWidth + 1));
        await choose("8局.*顺转7宫");
        A.deepEqual(await order(), []);
        await filter(3, "2027-01-08");
        await choose("3局.*顺转4宫");
        A.deepEqual(await order(), [3]);
        A.match(await text(checklist), /正东.*空亡/s);
        await choose("3局.*顺转5宫.*四害待解");
        await set(panel + "input[type=time]", "23:59");
        await p.click(panel + ".audit-use");
        A.match(await text(panel), /请填入所选时段内的北京时间，不含结束时刻/);
        const minute = await p.$eval(panel + "input[type=time]", n => n.min);
        await set(panel + "input[type=time]", minute + ":00");
        await p.click(panel + ".audit-use");
        await p.waitForSelector("#shift[open]");
        A.match(await text("#siteLayout"), /四害待解/);
        A.match(await text("#siteLayout .layout-remedy"), /东南.*壬/s);
        await p.click("#shiftSite");
        const confirm = "#siteLayout .opposite-check + label input";
        A.equal(await p.$("#siteLayout textarea"), null);
        await p.click(confirm);
        await p.type("#siteLayout textarea", "复核");
        await p.click(confirm);
        A.equal(await p.$("#siteLayout textarea"), null);
        await p.click(confirm);
        A.equal(await p.$eval("#siteLayout textarea", e => e.value), "");
        A.match(await text("#siteLayout"), /四害待解/);
      } else await p.click('.plan-directions input[value="3"]');
      A.equal(await p.$(page), null);
      A.deepEqual(errors, []);
      // 不限方位。日时都成格仍须查通关，不能跳过两个受限土方只登记日时。
      await p.goto(pathToFileURL(process.argv[2]).href);
      await set("#time", "2027-01-06T00:55");
      await p.click("#manual > summary");
      await p.click("#pairRun");
      await p.click('#pairResult [data-ju="4"]');
      const detail = "#pairDetail ";
      A.match(
        await text(detail + '[data-bridge="9"]'),
        /木生火、火生土.*正南休门.*门迫.*先解再核/s
      );
      await p.click('#pairResult [data-delta="1"]');
      A.equal(await p.$(detail + '[data-bridge="9"]'), null);
      const faces = await p.$$eval(detail + "[data-bridge]", els =>
        els.map(el => el.textContent.replace(/^通关对照 · /, ""))
      );
      A.equal(faces.length, 2);
      A.match(faces[0], /东北景门.*悖格.*西南.*空亡只标不解.*不取/s);
      A.match(faces[1], /西南休门.*休门受制.*东北.*丁入墓.*不取/s);
      await p.click("#layoutMonthRun");
      await p.waitForSelector(panel + "summary");
      await p.click(panel + "summary");
      await p.waitForSelector(page);
      await filter(3, "2027-01-06");
      const option = panel + "select[aria-label]";
      const value = await p.$eval(
        option,
        el =>
          [...el.options].find(x => /00:55.*4局.*顺转1宫/.test(x.text))?.value
      );
      A.notEqual(value, undefined);
      await p.select(option, value);
      for (const face of faces) A.ok((await text(page)).includes(face));
      await set(panel + "input[type=time]", "01:02:37");
      await p.click(panel + ".audit-use");
      await p.waitForSelector("#shift[open]");
      A.match(await text("#shiftNote"), /01:02:37/);
      A.match(
        await text("#siteLayout .bridge-hold"),
        /日时两宫相克.*未找到合适的通关宫/
      );
      await p.click("#shiftSite");
      A.equal(await p.$("#siteLayout textarea"), null);
      A.match(await text("#siteLayout"), /东北景门.*西南休门.*仅供对照/s);
      A.ok(
        await p.$eval("#siteLayout", el => el.scrollWidth <= el.clientWidth + 1)
      );
      A.deepEqual(errors, []);
      // 对宫刑墓兼空。即便现场勾选已处理，原局和转后的限制仍须列在登记处。
      if (width === 320) {
        await p.goto(pathToFileURL(process.argv[2]).href);
        await set("#time", "2029-12-02T00:00");
        await p.click("#manual > summary");
        await p.click("#layoutMonthRun");
        await p.waitForSelector(panel + "summary");
        await p.click(panel + "summary");
        await p.waitForSelector(page);
        await filter(3, "2029-12-02");
        const id = await p.$eval(
          option,
          el =>
            [...el.options].find(x => /06:55.*9局.*顺转5宫/.test(x.text))?.value
        );
        A.notEqual(id, undefined);
        await p.select(option, id);
        A.match(await text(page), /先解己击刑、乙入墓，再复核；空亡只标不解/);
        await set(clock, "08:54:59");
        await p.click(panel + ".audit-use");
        await p.waitForSelector("#shift[open]");
        await p.click("#shiftSite");
        const confirm = "#siteLayout .opposite-check + label input";
        const notes = "#siteLayout .shift-place";
        A.equal(await p.$(notes), null);
        await p.click(confirm);
        A.match(
          await text(notes),
          /原局五不遇时.*转后星反吟.*转后门伏吟.*日时宫腾蛇.*暂不摆放/
        );
        await set(notes + " textarea", "现场记录");
        await p.click(confirm);
        A.equal(await p.$(notes), null);
        await p.click(confirm);
        A.equal(await p.$eval(notes + " textarea", el => el.value), "");
        A.match(await text(notes), /暂不摆放/);
        const detached = await p.$(confirm);
        await p.select("#shiftJu", "1");
        await detached.evaluate(el => {
          el.checked = true;
          el.dispatchEvent(new Event("input", { bubbles: true }));
        });
        A.equal(await p.$(notes), null);
        A.deepEqual(errors, []);
      }
      if (width === 1280) {
        await p.goto(pathToFileURL(process.argv[2]).href);
        await set("#time", "2026-12-30T10:55");
        await p.click("#manual > summary");
        for (const n of [3, 4, 6, 7])
          await p.click('.plan-directions input[value="' + n + '"]');
        await p.click("#pairRun");
        await p.click('#pairResult [data-ju="8"]');
        await p.click('#pairResult [data-delta="-1"]');
        await checkSwitch(p, "#pairDetail", ["打印此盘", "打印转宫对照"]);
        await checkRetry(p, "#pairDetail", "打印此盘", 1);
        await checkRetry(p, "#pairDetail", "打印转宫对照", 1);
        // 模拟切换时方后才送达的旧点击，不能改写复核页或带回旧问时。
        const stale = await p.$$(
          '#pairResult [data-layout-hit="8/0"], #pairResult [data-ju="8"], #pairResult [data-delta="-1"]'
        );
        A.equal(stale.length, 3);
        await set("#time", "2027-01-06T00:55");
        await p.click("#pairRun");
        await p.click('#pairResult [data-ju="4"]');
        const current = await text("#pairDetail");
        for (const btn of stale) {
          await btn.evaluate(el => el.click());
          A.equal(await text("#pairDetail"), current);
        }
        await set("#time", "2026-10-01T09:48");
        await p.click("#planRun");
        const old = await p.$("#layoutPlan .plan-list button");
        await p.click('#layoutPlan .plan-directions input[value="4"]');
        await old.evaluate(el => el.click());
        A.equal(await text("#planBoard"), "");
        A.deepEqual(errors, []);
      }
      console.log(width, "星格并列、通关、选印与换向清除通过");
    }
  } finally {
    await b.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
