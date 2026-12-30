const { launch } = require("puppeteer"),
  { pathToFileURL } = require("node:url"),
  A = require("node:assert/strict");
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
    const t = sel => p.$eval(sel, n => n.textContent);
    const set = (id, value) =>
      p.$eval(
        id,
        (e, v) => {
          e.value = v;
          e.dispatchEvent(new Event("input"));
        },
        value
      );
    async function check(method, n) {
      await p.click("#" + method);
      A.equal(await t("#error"), "");
      A.match(await t("aside details"), new RegExp("阳遁" + n + "局"));
      A.equal(
        await p.$eval("#" + method, n => n.getAttribute("aria-pressed")),
        "true"
      );
      const cells = await p.$$eval(".grid [data-palace]", items =>
        items.map(x => x.innerText)
      );
      A.equal(cells.length, 8);
      return cells.join("");
    }
    async function verify() {
      const boards = new Set();
      for (const [id, n] of [
        ["yinpan", 8],
        ["zhirun", 6],
        ["chaibu", 2],
      ])
        boards.add(await check(id, n));
      A.equal(boards.size, 3);
    }
    const fit = async () =>
      A.deepEqual(
        await p.evaluate(() =>
          [
            ...document.querySelectorAll(
              "body,main,header,.grid,.cell,.switch,#roles,.choice,#settings,.period,.wrap,#election,#electMatches button,.elec-panel,.elec-board,.elec-board>div"
            ),
          ]
            .filter(el => el.offsetWidth && el.scrollWidth > el.clientWidth + 1)
            .map(el => el.className || el.id || el.tagName)
        ),
        []
      );
    async function timingBoard(n, palace, label, reference) {
      const fig = "#timingResult figure";
      A.equal((await p.$$(fig)).length, 1);
      A.equal((await p.$$(fig + " [data-slot]")).length, 9);
      A.deepEqual(
        await p.$$eval(fig + " [data-slot][data-tone]", cells =>
          cells.map(el => Number(el.dataset.slot)).sort()
        ),
        [n, 10 - n, ...(reference ? [reference] : [])].sort()
      );
      A.match(await t(fig + ' [data-slot="' + n + '"] .qf-note'), /填实/);
      A.match(await t(fig + ' [data-slot="' + (10 - n) + '"] .qf-note'), label);
      A.equal(
        await p.$eval('.grid [aria-current="true"]', el => el.dataset.palace),
        String(n)
      );
      A.ok((await t("#palaceInfo h3")).startsWith(palace));
    }
    async function checkElection() {
      const visible = () => p.$eval("#election", el => !!el.offsetWidth);
      const value = sel => p.$eval(sel, el => el.value);
      const cleared = async () => {
        A.equal(await t("#electOutput"), "");
        A.equal(await p.$("#electStyle, #electPrint, #electDetail"), null);
      };
      const current = '#electDetail [data-board="period"]';
      // 只把指定的研习说明正文分开检查。保留标题、全部候选、明细及印版文字。
      const selectionText = async selector =>
        p.$eval(selector, root => {
          const copy = root.cloneNode(true);
          for (const id of ["electLaunchReview", "electProjectSources"]) {
            const box = copy.querySelector("details#" + id + ":not([open])");
            if (box) box.replaceWith(box.querySelector("summary"));
          }
          return copy.textContent;
        });
      const simplified = async () => {
        A.equal(await p.$eval("main", el => el.offsetWidth), 0);
        A.equal(
          await p.$(
            '#electDay,#electPeriod,#electOutput [data-board="origin"],#electOutput .harm'
          ),
          null
        );
        A.doesNotMatch(
          await selectionText("#election"),
          /伏吟|反吟|五不遇|筛查|临[腾螣]蛇|[腾螣]蛇不取|阴遁|阳遁|[0-9一二三四五六七八九]局|庚加庚|四害|空亡|击刑|入墓|门迫|未通过|不取|中性|问时局|预排局|原局|复核|未判定|W[0-9]{2}|¶|undefined|NaN/
        );
      };
      const run = async () => {
        await p.click("#electRun");
        A.equal(await t("#electError"), "");
      };
      await set("#time", "2026-12-26T11:30");
      A.ok(await visible());
      await p.click("#election summary");
      A.equal(await value("#electDays"), "11");
      const buttons = "#electMatches button";
      // 二月样本含己加乙与丙加月干两处撤回，2月11日申时目标主干庚不取，2月6日戌时虽为寄庚，地盘临蛇不取。
      await set("#time", "2026-02-06T00:00");
      await set("#electDays", "23");
      // 固定三类实际时方、目标格局和其他宫腾蛇的位置，避免同日多项互相替代。
      // prettier-ignore
      const hits = {
        work: [
          [0, 7, 1, 3, "12:55", "14:55", "正北", "坎一", "开门", "安排下属工作", "地遁"],
          [9, 11, 7, 8, "20:55", "22:55", "正西", "兑七", "生门", "向上级汇报", "三奇之灵（吉道清灵）"],
          [13, 1, 8, 4, "00:55", "02:55", "东北", "艮八", "开门", "安排下属工作", "重诈"],
          [13, 3, 7, 4, "04:55", "06:55", "正西", "兑七", "生门", "向上级汇报", "三奇之灵（吉道清灵）"],
          [15, 10, 7, 1, "18:55", "20:55", "正西", "兑七", "开门", "向上级汇报", "真诈"],
          [16, 2, 9, 4, "02:55", "04:55", "正南", "离九", "生门", "向上级汇报", "三奇之灵（吉道清灵）"],
          [17, 3, 7, 2, "04:55", "06:55", "正西", "兑七", "开门", "向上级汇报", "三奇之灵（吉道清灵）"],
          [17, 10, 7, 4, "18:55", "20:55", "正西", "兑七", "开门", "向上级汇报", "休诈"],
          [21, 6, 9, 1, "10:55", "12:55", "正南", "离九", "生门", "向上级汇报、安排下属工作", "真诈"],
        ],
        launch: [
          [0, 7, 1, 3, "12:55", "14:55", "正北", "坎一", "开门", "开店营业", "地遁"],
          [13, 1, 8, 4, "00:55", "02:55", "东北", "艮八", "开门", "开店营业", "重诈"],
        ],
        business: [
          [0, 4, 7, 8, "06:55", "08:55", "正西", "兑七", "生门", "核算经营中的资本与利润", "星门相生"],
          [10, 7, 8, 2, "12:55", "14:55", "东北", "艮八", "开门", "核对投资项目与出资条件", "青龙回首"],
        ],
      };
      for (const [topic, expected] of Object.entries(hits)) {
        await p.select("#electTopic", topic);
        await cleared();
        await run();
        A.equal(await p.$$eval(buttons, xs => xs.length), expected.length);
        const review = "#electLaunchReview";
        const sources = "#electProjectSources";
        A.equal(!!(await p.$(review)), topic === "launch");
        A.equal(!!(await p.$(sources)), topic !== "work");
        if (topic === "launch")
          A.match(
            await t(review),
            /共查 276 段，时干临开门 35 段，入选 2 段.*W24.*W27/s
          );
        if (topic !== "work")
          A.match(
            await t(sources),
            /签约或启动.*双盘查蛇.*仅保留出处，普通择吉不采用/s
          );
        A.equal(
          await p.$(":is(#electLaunchReview,#electProjectSources)[open]"),
          null
        );
        A.equal(await p.$(`${buttons}[data-row="5"][data-period="8"]`), null);
        A.equal(await p.$(buttons + '[data-row="0"][data-period="10"]'), null);
        A.equal(await p.$(buttons + '[data-row="10"][data-period="3"]'), null);
        // 2 月 18 日未时天刑，旧表南方生门、真诈也要剔除。
        A.equal(await p.$(`${buttons}[data-row="12"][data-period="8"]`), null);
        // 2 月 22 日零时戊加辛，不能靠星门相生重新进入候选。
        A.equal(
          await p.$(`${buttons}[data-row="16"][data-period="0"][data-n="9"]`),
          null
        );
        // 2月22日巳时乙加辛，虽有生门与云遁之名也不自动取用。
        A.doesNotMatch(
          await t("#electMatches"),
          /本人|比和|生我|我生|同宫|interaction/
        );
        A.equal(
          await p.$(`${buttons}[data-row="16"][data-period="6"][data-n="6"]`),
          null
        );
        for (const [
          index,
          [
            row,
            period,
            n,
            snake,
            start,
            end,
            direction,
            palace,
            door,
            use,
            pattern,
          ],
        ] of expected.entries()) {
          const selector = `${buttons}:nth-child(${index + 1})[data-row="${row}"][data-period="${period}"][data-n="${n}"]`;
          const date = new Date(Date.UTC(2026, 1, 6 + row))
            .toISOString()
            .slice(0, 10);
          const label = await t(selector);
          A.ok(!label.includes(palace));
          for (const piece of [
            date,
            start,
            end,
            direction,
            door,
            use,
            "宜",
            "加",
            pattern,
          ])
            A.ok(label.includes(piece), label);
          A.doesNotMatch(label, /伤门|杜门|死门|惊门|景门|[腾騰螣]蛇/);
          A.doesNotMatch(
            label,
            /[乙丙丁戊己庚辛壬癸]{2}加|加[乙丙丁戊己庚辛壬癸]{2}/
          );
          if (topic === "work" && row === 9 && period === 11)
            A.match(label, /丙加辛，天盘寄己/);
          if (index === 0)
            A.equal(
              await p.$eval(selector, el => el.getAttribute("aria-pressed")),
              "true"
            );
          await p.click(selector);
          A.equal(
            await p.$eval(selector, el => el.getAttribute("aria-pressed")),
            "true"
          );
          A.equal(
            await p.$$eval(
              buttons + '[aria-pressed="true"]',
              els => els.length
            ),
            1
          );
          A.deepEqual(
            await p.$$eval("#electDetail .elec-board > [data-n]", xs =>
              xs.map(e => +e.dataset.n)
            ),
            [4, 9, 2, 3, 5, 7, 8, 1, 6]
          );
          A.deepEqual(
            await p.$$eval(current + " .is-target", xs =>
              xs.map(e => +e.dataset.n)
            ),
            [n]
          );
          const sheet = current + " .scroll-sheet svg";
          A.deepEqual(
            await p.$eval(sheet, svg => [
              svg.dataset.theme,
              +svg.querySelector("[data-target]").dataset.target,
              svg.querySelectorAll("[data-palace]").length,
              svg.querySelectorAll("[data-rim]").length,
            ]),
            [{ 开门: "金水", 生门: "土金", 休门: "水木" }[door], n, 9, 8]
          );
          await p.click(current + " .scroll-closeup summary");
          A.ok(
            await p.$eval(current + " .elec-board", el => el.offsetHeight > 0)
          );
          const heading = await t(current + " .elec-heading");
          for (const piece of [date, start, end, direction, door, use])
            A.ok(heading.includes(piece), heading);
          const target = await t(current + " .is-target");
          const departure = await t(current + " .departure");
          for (const piece of [
            "出发安排",
            start,
            "向" + direction + "出发",
            "30 分钟",
          ])
            A.ok(departure.includes(piece), departure);
          A.deepEqual(
            await p.$$eval(
              current + " .elec-board > div:not([data-n='5'])",
              nodes =>
                nodes
                  .filter(
                    x =>
                      !x.querySelector(".qf-god") ||
                      !x.querySelector("[data-plane=sky] [data-stem]") ||
                      !x.querySelector("[data-plane=ground] [data-stem]")
                  )
                  .map(x => x.dataset.n)
            ),
            []
          );
          A.match(await t(current + " [data-n='5']"), /^[乙丙丁戊己庚辛壬癸]$/);
          A.equal(
            await p.$$eval(current + " [data-outer]", xs => xs.length),
            8
          );
          A.doesNotMatch(
            await t(current + " .elec-board"),
            /坎一|坤二|震三|巽四|中五|乾六|兑七|艮八|离九/
          );
          A.doesNotMatch(await t(current + " .scroll-closeup"), /本人/);
          const stems = await p.$$eval(
            current + " .is-target [data-plane=sky] [data-stem]",
            els =>
              els
                .map(e => e.textContent)
                .reverse()
                .join("")
          );
          A.doesNotMatch(stems, /^庚/);
          if (topic === "work" && row === 9 && period === 11)
            A.match(stems, /^丙己/);
          A.doesNotMatch(target, /[腾騰螣]蛇/);
          A.match(
            await t(`${current} [data-n="${snake}"] .qf-god`),
            /[腾騰螣]蛇/
          );
          for (const piece of [door, "取用"])
            A.ok(target.includes(piece), target);
          await simplified();
          await fit();
        }
      }
      A.deepEqual(
        await p.$$eval("#electTopic option", ns => ns.map(n => n.textContent)),
        [
          "人生指引 · 吉日吉时",
          "工作、休闲、贵人缘与姻缘",
          "开店营业",
          "经营与出资核对",
          "签约",
          "项目启动",
          "装修开工",
        ]
      );
      // 7月29日卯时目标临蛇，8月4日酉时正东木克生门土，均不取。8月12日未时他宫临蛇不妨碍取正西。
      await p.select("#electTopic", "work");
      await set("#time", "2026-07-29T04:55");
      await set("#electDays", "15");
      await cleared();
      await run();
      A.deepEqual(
        await p.$$eval(buttons, nodes =>
          nodes.map(n => [+n.dataset.row, +n.dataset.period, +n.dataset.n])
        ),
        [
          [4, 8, 9],
          [4, 9, 7],
          [9, 4, 6],
          [14, 7, 7],
        ]
      );
      A.match(
        await t(buttons + ":last-child"),
        /2026-08-12.*12:55.*正西.*生门.*向上级汇报/s
      );
      await simplified();
      await fit();
      // 跨年十一天，工作有新项，开店不留旧盘，12月28日经营同一时方只列一张。
      await set("#time", "2026-12-26T11:30");
      await cleared();
      await set("#electDays", "11");
      for (const topic of Object.keys(hits)) {
        await p.select("#electTopic", topic);
        await cleared();
        await run();
        A.doesNotMatch(await t("#electMatches"), /2027-01-05|本人/);
        if (topic === "work") {
          A.equal((await p.$$(buttons)).length, 2);
          // 零点新段独立核对，原表 28 日休门缺地盘好格。
          A.doesNotMatch(await t("#electMatches"), /2026-12-30|2026-12-28/);
          A.match(
            await t(buttons + ":first-child"),
            /2026-12-27.*20:55.*正西.*生门.*吉道清灵/s
          );
          A.match(
            await t(buttons + ":last-child"),
            /2027-01-03.*00:00.*东北.*开门.*吉道清灵/s
          );
          A.equal(
            await t("#electScope"),
            "本次只查向上级汇报、与直属主管或同事沟通、安排下属工作、预约拜见领导、休闲、求贵人缘、求姻缘。时段按北京时间，不含结束时刻。"
          );
          await simplified();
          await fit();
          continue;
        }
        if (topic === "business") {
          A.equal((await p.$$(buttons)).length, 1);
          A.match(
            await t(buttons),
            /2026-12-28.*乙未时.*12:55–14:55.*东北.*开门.*戊加丙.*青龙回首.*洽谈投资/s
          );
          A.equal(
            await p.$eval("#electDetail .is-target", e => e.dataset.n),
            "8"
          );
          const lines = await p.$$eval(current + " [data-line]", els =>
            els.map(el => el.textContent)
          );
          A.deepEqual(lines, ["北斗垂光临玉户", "青龙回首启金门"]);
          const heading = await t(current + " .elec-heading");
          A.ok(await p.$eval("#electStyle", n => n.offsetWidth > 0));
          for (const format of ["red", "fan", "landscape"]) {
            await p.select("#electStyle", format);
            A.equal(await t(current + " .elec-heading"), heading);
            A.deepEqual(
              await p.$eval(current + " .scroll-sheet svg", svg => {
                const box = svg.getBoundingClientRect();
                return [
                  svg.dataset.format || "landscape",
                  svg.dataset.scrollTitle,
                  svg.querySelector("[data-target]").dataset.target,
                  svg.querySelectorAll("[data-palace]").length,
                  svg.querySelectorAll("[data-rim]").length,
                  [...svg.querySelectorAll("[data-line]")].map(
                    e => e.textContent
                  ),
                  [...svg.querySelectorAll("text")]
                    .filter(e => {
                      const r = e.getBoundingClientRect();
                      return (
                        r.left < box.left - 1 ||
                        r.top < box.top - 1 ||
                        r.right > box.right + 1 ||
                        r.bottom > box.bottom + 1
                      );
                    })
                    .map(e => e.textContent),
                ];
              }),
              [
                format,
                format === "fan" ? "一扇春光-万里前程" : "奇门开泰-万象呈祥",
                "8",
                9,
                8,
                lines,
                [],
              ]
            );
            await fit();
          }
          A.ok(await p.$(current + " [data-save-scroll]"));
          A.ok(await p.$(current + " [data-print-scroll]"));
          A.doesNotMatch(
            await selectionText("#electOutput"),
            /01-05|四害|悖格|门迫|击刑|入墓|空亡/
          );
          await fit();
          continue;
        }
        A.equal(await t("#electMatches"), "");
        A.equal(await p.$(buttons), null);
        A.equal(await t("#electDetail"), "");
        A.equal(await p.$("#electOutput .elec-board"), null);
        A.match(await t("#electOutput"), /暂无.*吉时/);
        A.match(
          await t("#electScope"),
          /^本次只查开店营业。开店营业与开业仪式分开。本人开业年命.*签约和项目启动请在“查看内容”中分别选择，按普通通则筛备选。实际到账只查应期。.*本盘项目应期/
        );
        A.ok(await p.$eval("#electPrint", n => n.hidden));
        A.equal(await p.$eval("#electStyle", n => n.offsetWidth), 0);
        await simplified();
        await fit();
      }
      await p.select("#electRange", "month");
      await cleared();
      A.equal(await value("#electMonth"), "2026-12");
      await set("#electMonth", "2027-01");
      await p.select("#electTopic", "work");
      await run();
      A.equal((await p.$$(buttons)).length, 3);
      A.doesNotMatch(await t("#electMatches"), /2027-01-13/);
      A.doesNotMatch(await t("#electMatches"), /2027-01-05|本人/);
      await set("#electMonth", "2026-02");
      await cleared();
      await run();
      A.ok(
        await p.$$eval(
          buttons,
          nodes =>
            nodes.length === 10 &&
            ["2026-02-06", "2026-02-19"].every(date =>
              nodes.some(n => n.textContent.includes(date))
            )
        )
      );
      await fit();
      A.match(await t(buttons + ":first-child"), /乙加丁，天盘寄庚/);
      const second = buttons + '[data-row="18"][data-period="3"][data-n="7"]';
      await p.click(second);
      const picked = await t(current + " .elec-heading");
      await p.select("#electStyle", "fan");
      A.equal(await t(current + " .elec-heading"), picked);
      A.equal(
        await p.$eval(second, b => b.getAttribute("aria-pressed")),
        "true"
      );
      await p.evaluate(() => {
        const print = window.print;
        window.print = () => {
          window.printedBook = {
            title: document.title,
            formats: [...document.querySelectorAll("#print-scroll svg")].map(
              svg => svg.dataset.format
            ),
          };
        };
        try {
          document.querySelector("#electPrint").click();
        } finally {
          window.print = print;
        }
      });
      const printed = await p.evaluate(() => window.printedBook);
      A.match(printed.title, /^2026-02-工作/);
      A.match(printed.title, /青花折扇$/);
      A.deepEqual(
        printed.formats,
        await p.$$eval(buttons, nodes => nodes.map(() => "fan"))
      );
      A.equal(await p.$("#print-scroll"), null);
      // 旧表三张开业候选均有火入水乡。撤去预览与整册印版。
      await set("#electMonth", "2034-03");
      await p.select("#electTopic", "launch");
      await run();
      A.equal((await p.$$(buttons)).length, 0);
      A.equal(await p.$("#electDetail svg, #print-scroll"), null);
      A.ok(await p.$eval("#electPrint", n => n.hidden));
      await set("#electMonth", "2027-03");
      for (const [topic, label] of [
        ["launch", "开店营业"],
        ["business", "经营与出资核对"],
      ]) {
        await p.select("#electTopic", topic);
        await run();
        A.equal(await t("#electTopic option:checked"), label);
        A.match(
          await t("#electScope"),
          /签约和项目启动请在“查看内容”中分别选择，按普通通则筛备选。实际到账只查应期。.*原问时间.*财运 → 经营周转 → 本盘项目应期/
        );
        if (topic === "business")
          A.match(
            await t("#electScope"),
            /。细定经营方案、安排长期分工暂无可选时段.*八神对照.*不选收款时间/
          );
        A.doesNotMatch(
          await t("#electMatches"),
          /签约|项目启动|收款|到账|开业/
        );
        const title = await p.title();
        // 打印预览取消后也须恢复原标题、撤掉印版，下一张不能沿用上一册。
        const [single, book] = await p.evaluate(() => {
          const previous = window.print;
          let result;
          window.print = () => {
            result = {
              name: document.title,
              pages: document.querySelectorAll("#print-scroll svg").length,
            };
          };
          try {
            return ["[data-print-scroll]", "#electPrint"].map(selector => {
              result = null;
              document.querySelector(selector).click();
              return {
                ...result,
                restored: document.title,
                cleared: !document.querySelector("#print-scroll"),
              };
            });
          } finally {
            window.print = previous;
          }
        });
        for (const entry of [single, book]) {
          A.equal(entry.restored, title);
          A.ok(entry.cleared);
          A.doesNotMatch(entry.name, /签约|项目启动|收款/);
        }
        A.equal(single.pages, 1);
        A.match(single.name, /2027-03-\d{2}-/);
        A.equal(book.pages, topic === "business" ? 1 : 3);
        if (topic === "business")
          A.doesNotMatch(await t("#electMatches"), /2027-03-29/);
        A.ok(book.name.startsWith("2027-03-" + label + "-吉时吉方"));
      }
      await p.select("#electTopic", "work");
      await set("#electMonth", "");
      await cleared();
      await p.click("#electRun");
      A.match(await t("#electError"), /有效月份/);
      await p.select("#electRange", "days");
      await cleared();
      A.equal(await value("#electDays"), "11");
      // 旧控件值无法匹配现行选项时，不回落到其他题目或默认日历。
      for (const [field, invalid, valid, cue] of [
        ["#electTopic", "开业、签约与项目启动", "work", /查看内容/],
        ["#electRange", "obsolete", "days", /查询范围/],
      ]) {
        await set(field, invalid);
        await p.click("#electRun");
        A.match(await t("#electError"), cue);
        A.equal(await t("#electOutput"), "");
        await p.select(field, valid);
        await cleared();
      }
      await set("#electDays", "32");
      await cleared();
      await p.click("#electRun");
      A.ok(await t("#electError"));
      await set("#electDays", "1");
      await run();
      await set("#time", "2026-12-26T22:55");
      await cleared();
      await run();
      A.equal(await p.$("#electOutput .elec-board"), null);
      await simplified();
      await p.click("input[name=presence][value=away]");
      A.ok(!(await visible()));
      await cleared();
      await p.select("#relation", "solo");
      A.ok(await visible());
      await run();
      await p.select("#target", "son");
      A.ok(!(await visible()));
      await cleared();
      await p.select("#target", "self");
      await p.select("#relation", "ordinary");
      await p.click("input[name=presence][value=here]");
      await run();
      await p.click("#chaibu");
      A.ok(!(await visible()));
      await cleared();
      await p.click("#zhirun");
      A.ok(!(await visible()));
      await p.click("#yinpan");
      A.ok(await visible());
      // 题目及问事入口不能被仍展开的择吉页挡住。
      for (const action of ["#love", "#love", "#askMode"]) {
        await p.click(action);
        A.equal(await p.$eval("#election", el => el.open), false);
        A.ok(await p.$eval("main", el => el.offsetWidth > 0));
        await p.click("#election summary");
      }
      await p.click("#lifeMode");
      await p.click("#askMode");
      A.equal(await p.$eval("#election", el => el.open), false);
      A.ok(await p.$eval("main", el => el.offsetWidth > 0));
    }
    // 分栏刚生效和手机窄屏，东北杜门仍须独立标迫，值符甲只标墓。
    await p.goto(
      pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
    );
    await set("#time", "2026-12-26T14:14");
    const ne = 'main .grid [data-slot="8"]';
    A.equal(await t(ne + ' [data-symbol="杜"]'), "杜门");
    A.equal(await t(ne + ' [data-plane="ground"] .qf-harm'), "迫");
    A.equal(await t("main .grid .qf-god .qf-harm"), "墓");
    A.equal(await t("main .grid .qf-void"), "○");
    // 杜门在西南遇到地盘寄干时，迫贴杜门，刑贴己干，互不覆盖。
    for (const [dt, slot] of [
      ["2026-12-26T14:14", 8],
      ["2026-12-28T12:55", 2],
      ["2027-01-05T20:55", 2],
      ["2027-01-05T22:10", 2],
    ]) {
      await set("#time", dt);
      const target = 'main .grid [data-slot="' + slot + '"]';
      A.equal(await t(target + ' [data-symbol="杜"]+.qf-harm'), "迫");
      if (slot === 2) {
        A.equal(await t(target + ' [data-stem="己"]+.qf-harm'), "刑");
        A.equal(
          await t('main .grid [data-slot="7"] [data-symbol="景"]+.qf-harm'),
          "迫"
        );
      }
      for (const width of [320, 390, 861]) {
        await p.setViewport({ width, height: 920 });
        A.deepEqual(
          await p.$$eval("main .grid .qf-harm", nodes =>
            nodes
              .filter(n => {
                const box = n.closest("[data-slot]").getBoundingClientRect(),
                  r = n.getBoundingClientRect();
                return (
                  !r.width ||
                  (n.previousElementSibling?.hasAttribute("data-symbol") &&
                    r.top <
                      n.previousElementSibling.getBoundingClientRect().bottom -
                        2) ||
                  !r.height ||
                  r.bottom > box.bottom + 0.5 ||
                  r.left < box.left - 0.5 ||
                  r.right > box.right + 0.5
                );
              })
              .map(n => n.textContent)
          ),
          []
        );
      }
    }
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 920 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await checkElection();
      await p.click("#compare");
      await verify();
      await fit();
      await p.click("#yinpan");
      await p.click("#job");
      await set("#time", "2007-01-08T11:52");
      A.equal(await p.$("#timingUnit, #timingRole"), null);
      A.match(await t("#timing"), /求职只查当事人原宫的节月/);
      await timingBoard(2, "坤二", /对宫冲动 丑、寅/);
      A.match(
        await t("#timingResult"),
        /取坤二宫.*面测确定求职者.*未、申.*丑、寅.*辛丑 · 当期.*2007-03-06 07:17:59.506/s
      );
      await p.select("#timingDirection", "past");
      A.match(await t("#timingResult"), /2006-07-07 13:51/);
      await p.click("input[name=presence][value=away]");
      A.match(
        await t("#timingResult"),
        /取震三宫.*遥测.*合用.*卯填实震三宫.*酉临兑七/s
      );
      await p.click("input[name=presence][value=here]");
      await p.select("#target", "son");
      await p.select("#anchor", "female");
      A.match(await t("#roles"), /儿子在场/);
      A.match(await t("#timingResult"), /取离九宫.*午填实离九宫/s);
      await p.select("#targetHere", "away");
      A.match(
        await t("#timingResult"),
        /取离九宫.*六亲代问.*合用.*午填实离九宫/s
      );
      await fit();
      await p.select("#target", "self");
      await p.select("#anchor", "");
      await p.click("#chaibu");
      A.equal(await p.$("#timingResult"), null);
      await p.click("#yinpan");
      await set("#time", "2006-03-17T20:45");
      await p.click("#rank");
      await p.select("#timingRole", "1");
      A.match(
        await t("#timingResult"),
        /岗位与平台.*坤二宫.*本宫填实 · 未、申.*对宫冲实 · 丑、寅.*冲实坤二宫/s
      );
      A.equal(await p.$$eval(".when-period", nodes => nodes.length), 4);
      await timingBoard(2, "坤二", /对宫冲实 丑、寅/);
      A.match(await t("#timingResult"), /2006-07-/);
      await p.select("#timingDirection", "past");
      A.match(await t("#timingResult"), /2005-07-/);
      await p.select("#timingUnit", "year");
      A.match(await t("#timingResult"), /2003-02-/);
      await p.select("#timingUnit", "day");
      A.match(await t("#timingResult"), /22:55/);
      await p.select("#timingUnit", "hour");
      A.match(await t("#timingResult"), /当期为.戌时/);
      await timingBoard(2, "坤二", /对宫冲实 丑、寅/);
      A.match(await t("#timingResult"), /00:55/);
      await p.select("#timingRole", "0");
      A.doesNotMatch(await t("#timingResult"), /岗位与平台/);
      await timingBoard(6, "乾六", /对宫冲动 辰、巳/);
      await fit();
      await set("#time", "2006-03-17T20:46");
      A.equal(await p.$eval("#timingDirection", n => n.value), "future");
      await p.click("#timing summary");
      A.match(await t("#timing"), /岗位与平台.*坤二宫.*未、申.*丑、寅/);
      A.match(await t("article"), /岗位原宫坤二见马星/);
      await fit();
      await p.click("#chaibu");
      A.equal(await p.$("#timing"), null);
      await p.click("#yinpan");
      await set("#time", "2005-11-18T09:10");
      await p.click("#love");
      await p.select("#timingUnit", "year");
      A.match(await t("#timingResult"), /冲实离九宫/);
      const joined = await t(".love-years");
      A.match(joined, /丙戌.*乾六.*巽四.*丁亥.*戊子.*冲实本人原宫离九/s);
      A.match(await t("#timingResult"), /对宫冲实 · 子/);
      A.match(await t("#timing"), /对宫冲实看子/);
      await fit();
      await p.select("#timingRole", "1");
      A.equal(await t("#timingRole option:checked"), "伴侣 · 巽四宫");
      A.equal(await t(".love-years"), joined);
      A.match(await t("#timingResult"), /对宫冲动 · 戌、亥/);
      // 伴侣辛在巽四不空。全伏吟另看坤二，不能按坤空改成冲实。
      await timingBoard(4, "巽四", /对宫冲动 戌、亥/, 2);
      A.match(
        await t("#timingResult [data-love-route]"),
        /伏吟远转参看坤二宫。原宫不空.*冲填仍看巽四宫/
      );
      A.match(
        await t('#timingResult [data-slot="2"] .qf-note'),
        /伴侣伏吟远转参看/
      );
      A.ok(await p.$eval("#timingRole", n => n.scrollWidth <= n.clientWidth));
      A.match(
        await t("#timingResult"),
        /伴侣（当事人原干的合干）取巽四宫.*本人因空亡转宫后与对方原宫对冲/s
      );
      await p.select("#timingUnit", "month");
      A.doesNotMatch(await t("#timingResult"), /与对方原宫对冲/);
      A.equal(await p.$(".love-years"), null);
      await set("#time", "2007-06-01T15:12");
      await p.select("#timingUnit", "year");
      A.equal(await p.$(".love-years"), null);
      await fit();
      await set("#time", "2006-03-17T20:46");
      await p.click("#rank");
      await p.click("#dictionary > summary");
      const originalPalace = await t("#palaceInfo");
      await set("#search", "庚");
      await p.click("#gengSources > summary");
      A.match(
        await t("#gengSources"),
        /W01.*白虎、庚、死门、门迫、击刑.*W03.*戊.*W22.*W15.*W24.*白虎、庚、天芮.*W26/s
      );
      A.equal(await t("#palaceInfo"), originalPalace);
      await fit();
      await p.emulateMediaType("print");
      A.equal(await p.$eval("#gengSources", el => el.offsetWidth), 0);
      await p.emulateMediaType("screen");
      for (const word of ["大件物品", "大象", "冰箱", "资金"]) {
        await set("#search", word);
        A.match(
          await p.$eval("#symbolList", n => n.textContent),
          /戊.*资金.*冰箱.*W27.*实务补充.*大件物品、大象/s
        );
      }
      await set("#search", "饮料");
      A.ok(await p.$eval("#gengSources", el => el.hidden && !el.open));
      A.match(await t("#symbolList"), /癸.*饮料.*不取壬/s);
      A.doesNotMatch(await t("#symbolList"), /壬　天干/);
      await set("#search", "天蓬");
      A.match(await t("#symbolList"), /天蓬/);
      await set("#search", "");
      await p.select("#group", "天干");
      A.equal(await p.$$eval("#symbolList .entry", x => x.length), 10);
      await p.click("#dictionary > summary");
      await p.click("#auxBox summary");
      await set("#auxVal", "戊午");
      A.match(await t("#auxResult"), /戊午/);
      await p.select("#kind", "number");
      await set("#auxVal", "12");
      A(await t("#auxResult"));
      await p.click("#auxBox summary");
      await p.click("#space");
      A.match(await t("article"), /未指定可见座位/);
      await p.select("#seat", "左后");
      A.match(await t("article"), /左后/);
      await p.click("#auxBox summary");
      await p.select("#kind", "seat");
      await p.select("#auxSeat", "左前");
      A.match(await t("#auxResult"), /巽四/);
      const clearedSeats = async () => {
        for (const sel of ["#seat", "#auxSeat"])
          A.equal(await p.$eval(sel, e => e.value), "");
        A.equal(await p.$("#timingResult"), null);
      };
      await p.select("#relation", "solo");
      await clearedSeats();
      A.match(await t("article .lead"), /自占本人/);
      A.match(await t("#auxResult"), /自占本人/);
      A.equal(await p.$eval("#seat", e => e.parentNode.hidden), true);
      A.equal(await p.$eval("#auxSeat", e => e.hidden), true);
      await p.select("#target", "spouse");
      await p.select("#targetHere", "here");
      await clearedSeats();
      A.equal(await p.$eval("#seat", e => e.parentNode.hidden), false);
      A.equal(await p.$eval("#auxSeat", e => e.hidden), false);
      await p.select("#seat", "右后");
      await p.select("#auxSeat", "前");
      A.match(await t("article .lead"), /右后方看乾六宫/);
      A.match(await t("#auxResult"), /前方看离九宫/);
      A.match(await t("#seatWarning"), /方位页选了右后方，辅助定位选了前方/);
      A.doesNotMatch(await t("#seatWarning"), /应期/);
      A.equal(await p.$("#timingResult"), null);
      await p.select("#targetHere", "away");
      await clearedSeats();
      A.equal(await p.$("#seatWarning"), null);
      A.match(await t("#auxResult"), /配偶不在场/);
      await p.select("#target", "self");
      await p.select("#relation", "ordinary");
      await clearedSeats();
      A.equal(await t("#auxResult"), "");
      A.match(await t("article .lead"), /未指定可见座位/);
      await p.select("#kind", "number");
      await p.click("#auxBox summary");
      await p.click("#sport");
      A.equal(await t("#error"), "");
      await p.click("#study");
      await p.select("#target", "spouse");
      A.equal(await t("#error"), "");
      A.match(await t("#roles"), /配偶在场/);
      await p.select("#targetHere", "");
      A.match(await t("#error"), /是否在场/);
      await p.select("#targetHere", "away");
      await p.click("#auxBox summary");
      A.equal(await p.$eval("#auxVal", el => el.value), "");
      await p.select("#kind", "seat");
      A.match(await t("#auxResult"), /配偶不在场/);
      await p.select("#targetHere", "here");
      await p.select("#auxSeat", "左前");
      A.match(await t("#auxResult"), /巽四/);
      await p.select("#targetHere", "away");
      await p.click("#auxBox summary");
      await p.click("#love");
      A(await p.$eval("#partner", el => el.hidden));
      await p.select("#timingRole", "1");
      A.match(await t("#timingRole option:checked"), /^来问者 · .+宫$/);
      A.match(await t("#timingResult"), /来问者（配偶的另一方）取/);
      A(await p.$eval("#anchorLabel", el => el.hidden));
      A.match(await t("#roles"), /原日干/);
      await p.click("input[name=presence][value=away]");
      await p.click("#job");
      A.match(await t("#roles"), /原月干/);
      await fit();
      await p.click("input[name=presence][value=here]");
      await p.click("#study");
      await p.select("#target", "son");
      A(await t("#error"));
      A.equal(await t("main"), "");
      await p.select("#anchor", "female");
      await p.select("#targetHere", "away");
      await p.select("#studyMode", "exam");
      A.equal(await t("#error"), "");
      A.match(await t("main"), /儿子/);
      await fit();
      await p.select("#target", "self");
      await p.select("#relation", "solo");
      A.match(await t("#readerRole"), /不另定位/);
      await p.select("#relation", "ordinary");
      await p.click("#goods");
      await p.select("#trade", "single");
      A.match(await t("#timingResult .when-analysis"), /时干原宫/);
      A.match(await t("#timingResult .when-overlap"), /月日同支对照.*月.*日/s);
      A.match(await t("#timingResult .when-period small"), /填实/);
      await p.select("#timingUnit", "year");
      A.equal(await p.$(".when-overlap"), null);
      await p.select("#trade", "competition");
      A.equal(await p.$("#timingResult"), null);
      A.match(await t("article"), /竞争|两家/);
      await p.click("#job");
      await p.select("#industry", "property");
      await p.click('[data-palace="4"]');
      A.match(await t("#palaceInfo"), /巽四/);
      await p.click("#lifeMode");
      A.equal(await t("main"), "");
      await p.click("#lifeCompare");
      await verify();
      await fit();
      await p.click("#natalExample");
      A.match(await t("aside"), /阳遁4局/);
      A.equal(await p.$$eval(".period", xs => xs.length), 5);
      A.match(await t("article"), /日干壬在震三宫/);
      A.equal(
        (await p.$$(".segment")).length,
        (await p.$$(".work-check")).length
      );
      for (const [area, expected] of [
        ["year-guidance", ["本人", "事情", "运", "年干", "年支"]],
        ["work-check", ["本人", "岗位", "年支"]],
        ["cash-check", ["资金戊", "生门", "年支"]],
        ["relationship-check", ["本人", "合干", "年支"]],
      ]) {
        const groups = await p.$$eval(
          ".segment ." + area + " .review-board",
          els =>
            els.map(e => [
              e.querySelectorAll("[data-slot]").length,
              e.querySelector(".review-key").textContent,
            ])
        );
        A.equal(groups.length, (await p.$$(".segment")).length);
        for (const [count, key] of groups) {
          A.equal(count, 9);
          for (const label of expected) A.ok(key.includes(label), key);
        }
      }
      await p.click(".cash-check summary");
      await p.click(".relationship-check summary");
      A.match(await t(".cash-check"), /食伤生财.*天盘戊.*生门.*交付.*入账/s);
      A.match(
        await t(".relationship-check"),
        /原局夫妻星.*当令运.*流年.*奇门原宫.*合干/s
      );
      A.doesNotMatch(
        await t(".relationship-check"),
        /undefined|NaN|必然|大概率/
      );
      await p.click(".birth-timing summary");
      A.match(
        await t(".birth-timing"),
        /工作与岗位.*明印.*时干.*八字节月复核/s
      );
      A.doesNotMatch(await t(".birth-timing"), /NaN|undefined|大概率|必然/);
      await fit();
      A.match(await t(".year-guidance"), /年干.*年支.*趋避与化解/s);
      A.equal(
        await p.$$eval(
          ".segment",
          nodes =>
            nodes.filter(
              n => !n.querySelector(".year-guidance strong")?.textContent
            ).length
        ),
        0
      );
      if (width < 860)
        A.ok(
          await p.evaluate(
            () =>
              document.querySelector("aside").getBoundingClientRect().top <
              document.querySelector(".period").getBoundingClientRect().top
          )
        );
      await fit();
      if (process.env.QIMEN_PREVIEW) {
        await p.evaluate(() => window.scrollTo(0, 0));
        await p.screenshot({
          path: process.env.QIMEN_PREVIEW + "/natal-" + width + ".png",
        });
      }
      const env = ".period-environment";
      A.equal(await p.$(env), null);
      await set("#birthday", "1980-12-24T13:26");
      await p.click(env + " summary");
      A.match(
        await t(env),
        /本段先核正南.*马氏.*年支.*辛击刑.*王氏.*九天内办妥.*一百天内不动/s
      );
      const changeSite = async (label, expected) => {
        const val = await p.$eval(
          env + " select",
          (el, label) =>
            [...el.options].find(o => o.textContent === label).value,
          label
        );
        await p.select(env + " select", val);
        A.match(await t(env + " [aria-live]"), expected);
      };
      await changeSite("没有对应物", /先不动/);
      await changeSite("固定设施", /不拆改/);
      await changeSite("已拆净", /不再补物/);
      await changeSite("拆后复核仍有残留", /正南放羊摆件/);
      A.equal(
        await p.$eval(
          ".period:nth-of-type(3) .period-environment select",
          el => el.selectedIndex
        ),
        0
      );
      await fit();
      await p.click("article .practice summary");
      A.match(
        await t("article .practice"),
        /不必丢弃.*诸葛亮像.*电脑.*水晶球.*原物保留/s
      );
      await fit();
      await set("#birthday", "1993-01-01T06:17");
      await set("#since", "2021");
      A.equal(await p.$eval(env, el => el.open), false);
      A.match(await t(".year-guidance"), /本人宫受限，不以吉论.*乾六宫丙入墓/);
      A.doesNotMatch(await t(".year-guidance"), /壬入墓|生助本人|偏吉/);
      await set("#birthday", "1985-07-07T18:27");
      await set("#since", "2022");
      A.match(await t(".work-check"), /岗位宫受限，分看.*岗位宫受限：空亡/);
      A.doesNotMatch(await t(".work-check"), /有助有阻|，生平台宫/);
      await p.click(".birth-timing summary");
      await fit();
      await p.click("#natalExample");
      await set("#birthday", "2024-02-07T12:00");
      A.match(await t("aside"), /阳遁6局/);
      A.equal(await p.$(".relationship-check"), null);
      await set("#birthday", "2025-02-01T12:00");
      A.match(await t("aside"), /阳遁9局/);
      await set("#birthday", "2024-12-22T18:00");
      await p.click("#zhirun");
      A.match(await t("aside"), /闰大雪下元/);
      A.equal(await p.$(".work-check,.cash-check,.relationship-check"), null);
      A.ok(await p.$(".birth-timing"));
      A.equal(await p.$("article .practice,.period-environment"), null);
      await p.click("#chaibu");
      A.match(await t("aside"), /冬至下元/);
      A.equal(await p.$(".work-check,.cash-check,.relationship-check"), null);
      await p.select("#solar", "true");
      A(await t("#error"));
      await set("#longitude", "87.6");
      A.match(await t("article"), /真太阳时/);
      for (const [id, valid] of [
        ["#zone", "china"],
        ["#solar", "true"],
      ]) {
        await set(id, "legacy");
        A.match(await t("#error"), /出生时制与时辰依据/);
        A.equal(await t("main"), "");
        await p.select(id, valid);
        A.match(await t("article"), /真太阳时/);
      }
      await p.click("#clear");
      A.equal(await t("main"), "");
      await p.click("#askMode");
      A.equal(await t("#error"), "");
      await fit();
      console.log(
        width,
        "入选吉时、方位与九宫、问事和生时三法、亲属、词典、方位、年命、交节、闰节、真太阳时和错误恢复通过"
      );
    }
    A.deepEqual(errors, []);
  } finally {
    await b.close();
  }
})();
