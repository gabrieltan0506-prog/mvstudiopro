const { launch } = require("puppeteer");
const { pathToFileURL } = require("node:url");
const A = require("node:assert/strict");

(async () => {
  const b = await launch({
    headless: "shell",
    args: ["--disable-background-networking"],
  });
  try {
    const p = await b.newPage(),
      errors = [];
    p.on("pageerror", e => errors.push(e.message));
    p.on("request", r => {
      if (!["data:", "file:"].includes(new URL(r.url()).protocol))
        errors.push(r.url());
    });
    await p.setOfflineMode(true);
    const text = s => p.$eval(s, n => n.textContent);
    const selection = () =>
      p.evaluate(() =>
        ["#electCount", "#electMatches", "#electDetail"].map(
          k => document.querySelector(k).innerHTML
        )
      );
    const set = (selector, value) =>
      p.$eval(
        selector,
        (node, val) => {
          node.value = val;
          node.dispatchEvent(new Event("input", { bubbles: true }));
        },
        value
      );
    const box = "#electGods";
    const open = async () => {
      const original = await selection();
      await p.click(box + " > summary");
      await p.waitForSelector(box + " div", { timeout: 3000 });
      A.deepEqual(await selection(), original);
      A.equal(await p.$(box + " :is(button,input,select,a,svg)"), null);
      A.ok(await p.$eval(box, n => n.scrollWidth <= n.clientWidth + 1));
      return text(box);
    };
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 910 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.click("#yinpan");
      await p.click("#money");
      await p.select("#moneyMode", "business");
      A.match(await text("#election > summary"), /^奇门催运纳吉/);
      await p.click("#election > summary");
      await p.select("#electRange", "month");
      for (const [month, topic, expected, day, inTable] of [
        [
          "2027-01",
          "work",
          /2027-01-10 08:55–10:55 · 正西 · 向上级汇报天盘腾蛇 · 不取.*?地盘判格 · 单盘见格（重诈），不入选.*?取舍不同 · 天盘查蛇剔除/,
          "2027-01-10",
          false,
        ],
        [
          "2027-01",
          "business",
          /2027-01-28 20:55–22:55 · 正西 · 细定经营方案、安排长期分工天盘九地 · 单盘见格（重诈），不入选修造慎用 · 不取（未同时见开门、天辅、九地及丁奇）/,
          "2027-01-28",
          false,
        ],
        [
          "2026-08",
          "business",
          /2026-08-10 16:55–18:55 · 东北 · 核对投资项目与出资条件天盘六合 · 合筛选条件（青龙回首）.*?修造慎用 · 合筛选条件（青龙回首）.*?实选取青龙回首/,
          "2026-08-10",
          true,
        ],
        [
          "2027-09",
          "work",
          /2027-09-05 20:55–22:55 · 正西 · 预约拜见领导.*?天盘白虎 · 不取（兑七休门临白虎）地盘判格 · 单盘见格（三奇之灵（吉道清灵）），不入选.*?双盘查白虎剔除/,
          "2027-09-05",
          false,
        ],
        [
          "2027-07",
          "work",
          /2027-07-03 16:55–18:55 · 正西 · 向上级汇报天盘玄武 · 合筛选条件（青龙转光）地盘判格 · 合筛选条件（三奇之灵（吉道清灵））.*?同取异格 · 实选取三奇之灵（吉道清灵）/,
          "2027-07-03",
          true,
        ],
        [
          "2027-02",
          "launch",
          /2027-02-04 00:55–02:55 · 东北.*?天盘九天 · 合筛选条件（三奇之灵（吉道清灵））地盘判格 · 合筛选条件（重诈）.*?同取异格 · 实选取重诈/,
          "2027-02-04",
          true,
        ],
        [
          "2026-12",
          "business",
          /2026-12-28 12:55–14:55 · 东北.*?天盘玄武 · 合筛选条件（青龙回首） · 开门临玄武，只核出资条件，另查资料真伪地盘判格 · 合筛选条件（青龙回首） · 开门戊加丙，只核出资条件旬首辛 · 同取同格 · 实选取青龙回首/,
          "2026-12-28",
          true,
        ],
        [
          "2065-06",
          "business",
          /2065-06-21 02:33–.*?天盘九地 · 合筛选条件（青龙回首） · 开门戊加丙，只核出资条件地盘判格 · 合筛选条件（青龙回首） · 开门戊加丙，只核出资条件旬首庚 · 同取同格 · 实选取青龙回首/,
          "2065-06-21",
          true,
        ],
        [
          "2027-04",
          "work",
          /2027-04-04 10:55.*?修造慎用.*?旬首癸入中寄坤（推算）.*?实选取星随月转/,
          "2027-04-04",
          true,
        ],
      ]) {
        await p.select("#electTopic", topic);
        await set("#electMonth", month);
        A.equal(await p.$(box), null);
        await p.click("#electRun");
        const detail = await open();
        const lines = await p.$$eval(box + " p b", heads =>
          heads.map(e => e.parentElement.textContent)
        );
        A.match(lines.join("\n"), expected);
        const blocked = lines.filter(t =>
          /双盘查(蛇|白虎)剔除$|未入选$/.test(t)
        );
        for (const line of blocked) {
          A.match(line, /单盘见格（.+?），不入选/);
          A.doesNotMatch(line, /合筛选条件|只核出资条件|另查资料真伪|实选取/);
        }
        if (topic === "business") {
          A.match(
            detail,
            /阳七局乙卯时天盘临腾蛇，开门所在坎一宫又逢空亡.*阴一局庚寅时星伏吟、门反吟/
          );
          if (month === "2027-01")
            A.match(
              detail,
              /2027-01-17 12:55–14:55 · 东北.*?天盘玄武 · 合筛选条件（青龙回首） · 开门临玄武，只核出资条件，另查资料真伪地盘判格/
            );
          A.doesNotMatch(
            await text("#electMatches"),
            /细定经营|长期分工|另查资料真伪/
          );
        } else A.doesNotMatch(detail, /经营规划只供复核/);
        A.equal((await text("#electMatches")).includes(day), inTable, day);
        const legend = {
          "2027-02-04": /东北 · 开门.*图中天盘九天.*重诈.*天盘乙、开门/s,
          "2027-07-03": /正西 · 休门.*图中天盘玄武.*吉道清灵.*天盘丁、休门/s,
          "2026-12-28": /东北 · 开门.*图中天盘玄武.*青龙回首.*逐盘审定/s,
        }[day];
        if (legend) {
          const index = await p.$$eval(
            "#electMatches button",
            (buttons, day) =>
              buttons.findIndex(b => b.textContent.includes(day)),
            day
          );
          A.ok(index >= 0);
          await (await p.$$("#electMatches button"))[index].click();
          const zoom = "#electDetail .scroll-closeup";
          const sheet = () =>
            p.$eval("#electDetail .scroll-sheet svg", e => e.outerHTML);
          const before = await sheet();
          await p.click(zoom + " summary");
          const note = await text(zoom + " .elect-legend");
          A.match(note, legend);
          A.doesNotMatch(
            note,
            /地盘(?:值符|腾蛇|太阴|六合|白虎|玄武|九地|九天)/
          );
          A.match(note, /取用方已核两盘/);
          const sky = await p.$eval(
            zoom + " .is-target .qf-god",
            e => e.firstChild.textContent
          );
          A.ok(note.includes("图中天盘" + sky));
          A.ok(
            await p.$eval(
              zoom,
              e => e.offsetHeight && e.scrollWidth <= e.clientWidth + 1
            )
          );
          A.equal(await sheet(), before);
          A.doesNotMatch(before, /图中天盘|取用方两盘/);
        }
        A.doesNotMatch(
          await text("#electDetail"),
          /八神分源|W22|W27|另查资料真伪/
        );
      }
      const review = "#electLaunchReview";
      A.equal(await p.$(review), null);
      await p.select("#electTopic", "launch");
      for (const [month, total, fit, taken] of [
        ["2027-02", 338, 47, 1],
        ["2027-06", 362, 43, 0],
        ["2027-07", 374, 42, 0],
        ["2027-08", 374, 38, 1],
      ]) {
        await set("#electMonth", month);
        A.equal(await p.$(review), null);
        await p.click("#electRun");
        const original = await selection();
        A.ok(await p.$(review), "开店逐段筛选说明");
        await p.click(review + " > summary");
        const label = await text(review);
        A.ok(
          label.includes(
            `共查 ${total} 段，时干临开门 ${fit} 段，入选 ${taken} 段`
          )
        );
        A.match(label, /W24 第 3565 段.*问局.*W27 第 1859–1860 段/);
        const rejected = await p.$$eval(review + " li", rows =>
          rows.reduce((sum, n) => sum + parseInt(n.textContent, 10), 0)
        );
        A.equal(rejected, fit - taken);
        if (month === "2027-06") {
          A.match(label, /5 段 · 门反吟/);
          A.match(label, /2 段 · 天刑、艮八开门天盘临腾蛇/);
        }
        if (month === "2027-07") {
          A.match(
            label,
            /不取 · 2027-07-20 00:00 · 阴遁5局.*丙子时.*东北.*真诈.*五不遇时.*艮八开门丁入墓/
          );
        }
        if (month === "2027-08") {
          A.doesNotMatch(label, /阴遁5局.*丙子时/);
          A.match(
            label,
            /不取 · 2027-08-12 04:55 · 阴遁3局.*乙卯时.*正北.*重诈.*坎一开门空亡.*三奇受制/
          );
        }
        A.equal(await p.$eval("#electPrint", e => e.hidden), !taken);
        A.equal(await p.$$eval("#electMatches button", e => e.length), taken);
        A.equal(await p.$(review + " :is(button,input,select,a,svg)"), null);
        A.ok(await p.$eval(review, n => n.scrollWidth <= n.clientWidth + 1));
        A.deepEqual(await selection(), original);
      }
      await p.emulateMediaType("print");
      A.equal(await p.$eval(box, e => e.getClientRects().length), 0);
      A.equal(await p.$eval(review, e => e.getClientRects().length), 0);
      await p.emulateMediaType("screen");
      for (const topic of ["guide", "renovation"]) {
        await p.select("#electTopic", topic);
        await p.click("#electRun");
        A.equal(await p.$(box), null);
        A.equal(await p.$(review), null);
        A.equal(await text("#electError"), "");
      }
      console.log(
        width,
        "普通三题、双向异判、异格、审定和入中寄坤推算通过，导出及装修隔离"
      );
    }
    A.deepEqual(errors, []);
  } finally {
    await b.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
