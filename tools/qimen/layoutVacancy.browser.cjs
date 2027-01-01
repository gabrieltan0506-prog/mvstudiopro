const A = require("node:assert/strict");
const { launch } = require("puppeteer");
const { pathToFileURL } = require("node:url");

(async () => {
  const browser = await launch({
    headless: "shell",
    args: ["--disable-background-networking"],
  });
  try {
    const p = await browser.newPage(),
      errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.setOfflineMode(true);
    const set = (s, v) =>
      p.$eval(
        s,
        (n, value) => {
          n.value = value;
          n.dispatchEvent(new Event("input", { bubbles: true }));
        },
        v
      );
    const audit = "#layoutAudit .layout-audit ",
      picker = audit + "select[aria-label]";
    const site = "#siteLayout ",
      confirm = site + ".opposite-check + label input";
    const warning = ".layout-remedy:not([open]) > summary strong";
    const visible = s =>
      p.$$eval(s + warning, els =>
        els.filter(e => e.getClientRects().length).map(e => e.innerText)
      );
    // 选印不带展开的逐宫明细，须单独核对印件中的对宫说明。
    const checkSummary = async (direction, expected) => {
      const summary = await p.$$eval(
        "#pairDetail > p",
        ns => ns.find(n => n.textContent.includes("的对宫")).textContent
      );
      const printed = await p.$eval("#pairDetail .print-trial", button => {
        const print = window.print;
        let lines;
        try {
          window.print = () => {
            lines = Array.from(
              document.querySelectorAll("#print-scroll .pair-role .pair-limit"),
              n => n.textContent
            );
          };
          button.click();
        } finally {
          window.print = print;
        }
        return lines;
      });
      A.equal(printed.length, 2);
      const line = printed.find(v => v.includes("对宫" + direction));
      A.ok(line);
      A.ok(summary.includes(line.slice(line.indexOf("对宫"))));
      A.match(line, expected);
      A.equal(await p.$("#print-scroll"), null);
    };
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 920 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.click("#yinpan");
      await p.click("#money");
      await p.select("#moneyMode", "business");
      // 只检查东北开门的对宫。西北等其他对宫仍按各自条件处理。
      await p.click("#manual > summary");
      for (const [when, ju, delta, matching] of [
        [
          "2027-01-05T04:55",
          3,
          -3,
          /杜门取巳，用申合巳.*白虎取乙.*葫芦或烧乙奇符.*转宫后不拆/,
        ],
        ["2027-02-05T06:55", 2, 0, /杜门取巳，用申合巳.*真空.*填实.*不另催坤/],
      ]) {
        await set("#time", when);
        await p.click("#pairRun");
        await p.click('#pairResult [data-ju="' + ju + '"]');
        await p.click('#pairResult [data-delta="' + delta + '"]');
        await checkSummary("西南", matching);
        const notes = await p.$eval(
          '#pairDetail .layout-remedy [data-position="2"]',
          node => node.textContent
        );
        A.match(notes, matching);
        A.doesNotMatch(notes, /空亡只标不解|不与移星换斗并用|拿出|先拆/);
      }
      // 日时互为对宫，东北既是对宫也是取用方。转向变化后按本盘位置重核。
      await set("#time", "2033-04-01T20:17:41");
      await p.select("#manualJu", "2");
      await p.click("#pairRun");
      await p.click('#pairResult [data-ju="2"]');
      for (const delta of [-2, 2]) {
        await p.click(`#pairResult [data-delta="${delta}"]`);
        await checkSummary("东北", /先解庚击刑.*兼作取用方.*不按单空补物/);
        const notices = await visible("#pairDetail ");
        A.equal(notices.length, 1);
        A.match(
          notices[0],
          /东北兼作取用方.*冲空亡.*先化解庚击刑.*核清前不摆放/
        );
        const both = '#pairDetail .layout-remedy [data-position="8"]';
        A.equal((await p.$$(both)).length, 1);
        A.match(
          await p.$eval(both, n => n.textContent),
          /对宫兼取用方.*只标不解.*本方兼空，先处理庚击刑，不按单空补物/
        );
        A.equal(await p.$("#pairDetail .shift-place"), null);
        await p.click('#pairResult [data-delta="0"]');
        A.deepEqual(await visible("#pairDetail "), []);
      }
      await p.click('#pairResult [data-delta="-1"]');
      await checkSummary("正东", /兼作取用方.*单空须核同一件实物/);
      const row = '#pairDetail .layout-remedy [data-position="3"]';
      await p.click("#pairDetail .layout-remedy summary");
      A.match(
        await p.$eval(row, n => n.innerText),
        /本方单空.*先处理对宫门迫.*暗干丙.*同一件.*先不补物/
      );
      A.deepEqual(await visible("#pairDetail "), []);
      await p.click('#pairResult [data-ju="3"]');
      await p.click('#pairResult [data-delta="1"]');
      await checkSummary(
        "正东",
        /先解戊击刑.*空亡只标不解.*转宫后不拆，原物留在原处$/
      );
      A.match(
        await p.$eval('#pairDetail [data-position="3"]', n => n.textContent),
        /对宫空亡只标不解/
      );
      A.deepEqual(await visible("#pairDetail "), []);
      A.doesNotMatch(
        await p.$eval(row, n => n.textContent),
        /本方单空|本方兼空|同一件/
      );
      await p.click("#manual > summary");
      await set("#time", "2032-02-09T00:55:15");
      await p.click("#manual > summary");
      await p.select("#manualJu", "4");
      await p.click("#pairRun");
      await p.click('#pairResult [data-ju="4"]');
      await p.click('#pairResult [data-delta="0"]');
      A.match(
        (await visible("#pairDetail ")).join(""),
        /西南.*空亡.*先化解己击刑/
      );
      await set("#layoutMonth", "2032-02");
      await p.click("#layoutMonthRun");
      await p.waitForSelector(audit + "summary");
      await p.click(audit + "summary");
      await p.select(
        audit + ".audit-filters:first-of-type label:nth-child(3) select",
        "2032-02-01"
      );
      const choose = async step => {
        const id = await p.$eval(
          picker,
          (sel, step) =>
            [...sel.options].find(
              o =>
                o.text.includes("12:55") &&
                o.text.includes("3局") &&
                o.text.includes(step)
            )?.value,
          step
        );
        A.notEqual(id, undefined);
        await p.select(picker, id);
      };
      await choose("原位");
      const messages = await visible(audit);
      A.equal(messages.length, 1);
      A.match(messages[0], /正东.*空亡.*先化解戊击刑/);
      await choose("顺转1宫");
      A.deepEqual(await visible(audit), []);
      await choose("原位");
      await set(audit + "input[type=time]", "13:04:11");
      await p.click(audit + ".audit-use");
      await p.waitForSelector("#shift[open]");
      await p.click("#shiftSite");
      A.deepEqual(await visible(site), messages);
      A.equal(await p.$(site + "textarea"), null);
      await p.click(confirm);
      A.deepEqual(await visible(site), messages);
      A.equal(await p.$(site + ".shift-place input"), null);
      await set(site + "textarea", "现场记录");
      A.doesNotMatch(
        await p.$eval(site + ".shift-place", n => n.innerText),
        /另取同类|摆虎/
      );
      A.ok(
        await p.$eval(
          site + ".layout-remedy",
          n => n.scrollWidth <= n.clientWidth + 1
        )
      );
      await p.emulateMediaType("print");
      A.deepEqual(await visible(site), []);
      await p.emulateMediaType("screen");
      await p.click(confirm);
      A.equal(await p.$(site + "textarea"), null);
      await p.click(confirm);
      A.equal(await p.$eval(site + "textarea", n => n.value), "");
      A.deepEqual(errors, []);
      console.log(
        width,
        "分宫寄干、同宫原位、顺转清理、现场对宫撤回与打印隔离通过"
      );
    }
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
