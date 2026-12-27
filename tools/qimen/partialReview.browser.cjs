const A = require("node:assert/strict");
const { launch } = require("puppeteer");
const { pathToFileURL } = require("node:url");

// 原生日期与时间从空白开始键入，半填期间不能沿用旧结果。
(async () => {
  const browser = await launch({
    headless: "shell",
    args: ["--disable-background-networking", "--disable-sync"],
  });
  try {
    const p = await browser.newPage(),
      errors = [];
    await p.setOfflineMode(true);
    p.on("pageerror", e => errors.push(e.message));
    const text = s => p.$eval(s, e => e.textContent);
    const value = s => p.$eval(s, e => e.value);
    const set = (s, v) =>
      p.$eval(
        s,
        (e, v) => {
          e.value = v;
          e.dispatchEvent(new Event("input", { bubbles: true }));
        },
        v
      );
    const begin = async s => {
      await p.focus(s);
      await p.keyboard.press("1");
      A.deepEqual(
        await p.$eval(s, e => [e.value, e.validity.badInput]),
        ["", true],
        s
      );
    };
    const erase = async s => {
      await p.keyboard.press("Backspace");
      A.deepEqual(
        await p.$eval(s, e => [e.value, e.validity.badInput]),
        ["", false],
        s
      );
    };
    const toggle = async (s, result, re) => {
      const before = await text(result);
      A.ok(before.length);
      await begin(s);
      A.match(await text(result), re);
      A.equal(await p.$(result + " figure"), null);
      await erase(s);
      A.equal(await text(result), before);
    };
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 940 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.click("#yinpan");
      await p.click("#space");
      await set("#time", "2024-03-01T12:30");
      await set("#meetingDate", "2024-03-02");
      await p.select("#meetingDirection", "7");
      A.match(await text("#meetingResult"), /12:00/);
      await toggle("#meetingClock", "#meetingResult", /^请填完整的会议时间$/);
      await p.click("#sport");
      const phase = "#contestPhase";
      await set("#contestEnd", "2024-03-01T13:00");
      await toggle("#contestStart", phase, /^请填写完整的北京时间$/);
      await set("#contestStart", "2024-03-01T12:25");
      await set("#contestEnd", "");
      A.match(await text(phase), /终场未核实/);
      await toggle("#contestEnd", phase, /^请填写完整的北京时间$/);
      await p.click("#bidReview summary");
      const status = "#bidReview [aria-live]";
      const opening = "#bidReview .when-pick:nth-of-type(1) input";
      const notice = "#bidReview .when-pick:nth-of-type(2) input";
      for (const [active, blank] of [
        [opening, notice],
        [notice, opening],
      ]) {
        await set(active + "[type=date]", "2024-03-02");
        A.match(await text(status), /22:55 前.*22:55 起/s);
        for (const s of [active + "[type=time]", blank + "[type=date]"])
          await toggle(s, status, /^请核对日期和时间$/);
        A.match(await text(phase), /终场未核实/);
        await set(active + "[type=date]", "");
      }
      await p.click("#lifeMode");
      await p.click("#natalExample");
      await set("#since", "2018");
      await p.click("#cashReview summary");
      const date = "#ledgerDate",
        clock = "#ledgerClock",
        outcome = "#ledgerOutcome",
        result = "#ledgerResult",
        rows = "#ledgerRows",
        add = result + ">button";
      await set(date, "2020-06-17");
      await p.select(outcome, "gain");
      const old = await p.$(add);
      A.match(await text(result), /正午参照/);
      await begin(clock);
      A.equal(await value(outcome), "unknown");
      A.equal(await p.$(add), null);
      A.match(await text(result), /^请填完整的时间或留空$/);
      await old.evaluate(e => e.click());
      A.equal(await text(rows), "");
      await erase(clock);
      A.match(await text(result), /正午参照/);
      A.equal(await p.$(add), null);
      await p.select(outcome, "gain");
      await p.click(add);
      const saved = await text(rows);
      A.match(saved, /共1笔/);
      // 半填时直接回看一笔缺时记录。回填没有 input，再次半填也要撤下结果。
      await begin(clock);
      await p.click(rows + " .when-period button");
      A.match(await text(result), /正午参照/);
      A.equal(await p.$eval(add, e => e.disabled), true);
      await begin(clock);
      A.equal(await p.$(add), null);
      A.equal(await text(rows), saved);
      await erase(clock);
      await set(clock, "22:55:01");
      A.match(await text(result), /22:55:01/);
      A.equal(await text(rows), saved);
      A.deepEqual(errors, []);
      console.log(
        width,
        "会议、赛程、开标获讯与收支逐笔半填、删空、失效按钮及回填通过"
      );
    }
  } finally {
    await browser.close();
  }
})();
