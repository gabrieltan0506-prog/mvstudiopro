const A = require("node:assert/strict");
const { launch } = require("puppeteer");
const { pathToFileURL } = require("node:url");

(async () => {
  const b = await launch({
    headless: "shell",
    args: ["--disable-background-networking", "--disable-sync"],
  });
  try {
    const p = await b.newPage(),
      errors = [];
    await p.setOfflineMode(true);
    p.on("pageerror", e => errors.push(e.message));
    const box = ".rank-record",
      select = box + " select",
      day = box + " input[type=date]",
      clock = box + " input[type=time]",
      seconds = box + " input[type=text]";
    const set = (s, v) =>
      p.$eval(
        s,
        (el, value) => {
          el.value = value;
          el.dispatchEvent(new Event("input", { bubbles: true }));
          el.dispatchEvent(new Event("change", { bubbles: true }));
        },
        v
      );
    const text = s => p.$eval(s, e => e.textContent);
    const result = () => text(box + " [aria-live]");
    // 小暑交节前打开页面，模拟停留后回到当前页。
    const tick = ms =>
      p.evaluate(ms => {
        window.realNow ??= Date.now;
        Date.now =
          ms === null
            ? window.realNow
            : () => Date.parse("2006-07-07T13:51:23+08:00") + ms;
        document.dispatchEvent(new Event("visibilitychange"));
      }, ms);
    const open = async (title, roles, crossTerm = false) => {
      await p.click(".rank-schedule > summary");
      await p.waitForSelector(".rank-slot", { timeout: 2500 });
      const summary = await p.evaluateHandle(
        t =>
          [...document.querySelectorAll(".rank-schedule section")]
            .find(e => e.querySelector("b").textContent.startsWith(t))
            ?.querySelector(".rank-slot summary"),
        title
      );
      A.ok(summary.asElement(), title);
      await summary.asElement().click();
      if (crossTerm) {
        await p.waitForSelector(".rank-slot figure", { timeout: 2500 });
        await tick(47);
        A.equal(await p.$(box), null);
        await tick(48);
        await tick(49);
        A.equal((await p.$$(box)).length, 1);
        await tick(null);
      }
      await p.waitForSelector(select, { timeout: 2500 });
      A.deepEqual(
        await p.$eval(select, e => [...e.options].map(o => o.value)),
        ["", ...roles]
      );
      A.equal(await p.$(day), null);
    };
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 915 });
      await p.goto(pathToFileURL(process.argv[2]).href);
      await p.click("#yinpan");
      await p.click("#rank");
      await tick(-1000);
      await set("#time", "2006-03-17T20:45");
      const original = await text(".grid");
      await open("乙未月", ["post", "boss"], true);
      await p.select(select, "post");
      await set(day, "2006-07-07");
      A.match(await result(), /岗位调整记录仅部分时段/);
      await set(clock, "13:51");
      A.match(await result(), /仅部分时段/);
      await p.type(seconds, "2");
      A.match(await result(), /两位秒数/);
      await p.type(seconds, "3");
      A.match(await result(), /不重合/);
      await set(seconds, "24");
      A.match(await result(), /落在本段/);
      const appointment = box + ' [data-event="岗位任命"]',
        duty = box + ' [data-event="实际履职"]';
      A.equal((await p.$$(day)).length, 3);
      await set(appointment + " input[type=date]", "2006-08-07");
      A.match(
        await text(appointment + " [aria-live]"),
        /岗位任命记录仅部分时段/
      );
      A.equal(await text(duty + " [aria-live]"), "");
      await set(appointment + " input[type=time]", "23:40");
      await set(appointment + " input[type=text]", "42");
      await set(duty + " input[type=date]", "2006-08-07");
      await set(duty + " input[type=time]", "23:40");
      await set(duty + " input[type=text]", "43");
      A.match(
        await text(appointment + " [aria-live]"),
        /岗位任命记录落在本段.*实际履职另核/
      );
      A.match(await text(duty + " [aria-live]"), /实际履职记录与本段不重合/);
      A.match(await result(), /岗位调整记录落在本段/);
      A.ok(await p.$eval(box, e => e.scrollWidth <= e.clientWidth + 1));
      await p.emulateMediaType("print");
      A.equal(await p.$eval(duty, e => e.offsetWidth), 0);
      await p.emulateMediaType("screen");
      await p.select(select, "boss");
      A.equal(await p.$(appointment + "," + duty), null);
      A.equal((await p.$$(day)).length, 1);
      A.equal(await result(), "");
      A.equal(await p.$eval(day, e => e.value), "");
      A.ok(await p.$eval(seconds, e => e.disabled));
      await set(day, "2006-07-15");
      A.match(await result(), /上级提名记录落在本段.*不代表已获任命/);
      A.equal(await text(".grid"), original);
      A.ok(await p.$eval(box, e => e.scrollWidth <= e.clientWidth + 1));
      await p.emulateMediaType("print");
      A.equal(await p.$eval(box, e => e.offsetWidth), 0);
      await p.emulateMediaType("screen");
      await p.select("#timingRole", "2");
      A.equal(await p.$(box), null);
      await open("乙未月", ["post", "boss"]);
      await set("#time", "2007-02-27T09:34");
      await open("壬子月", ["self", "peer"]);
      const source = ".rank-schedule .rank-source";
      A.match(
        await text(source),
        /直属主管九月.*兑宫地盘为癸.*天盘癸在乾.*年底工作变动.*子年填坎.*未见/
      );
      A.match(await text(select), /同级或直属主管/);
      await p.select(select, "peer");
      const record = name => box + ' [data-event="' + name + '"]';
      const dateOf = name => record(name) + " input[type=date]";
      const statusOf = name => text(record(name) + " [aria-live]");
      await set(dateOf("直属主管变动"), "2007-12-21");
      A.match(await statusOf("直属主管变动"), /落在本段.*不推定有人接替/);
      await set(dateOf("同级人员变动"), "2007-09-21");
      A.match(await statusOf("同级人员变动"), /不重合.*不推定此人参与竞争/);
      A.equal(await statusOf("接替人动向"), "");
      await p.select(select, "self");
      A.equal(await p.$(record("直属主管变动")), null);
      await set(dateOf("当事人工作变动"), "2007-12-15");
      A.match(await statusOf("当事人工作变动"), /落在本段.*不代表正式职级改变/);
      A.equal(await statusOf("正式职级变动"), "");
      const row = ".rank-schedule section:has(.rank-slot[open])";
      const same = await p.$(row + ' [data-rank-role="self"]');
      await same.click();
      A.equal(
        await p.evaluate(() => document.activeElement.dataset.palace),
        "1"
      );
      A.equal(await p.$eval(".rank-schedule", e => e.open), true);
      A.equal(
        await p.$eval(dateOf("当事人工作变动"), e => e.value),
        "2007-12-15"
      );
      A.match(await statusOf("当事人工作变动"), /落在本段.*不代表正式职级改变/);
      A.ok(await p.$eval(box, e => e.scrollWidth <= e.clientWidth + 1));
      await p.emulateMediaType("print");
      A.equal(await p.$eval(source, e => e.offsetHeight), 0);
      await p.emulateMediaType("screen");
      // 同宫不同人仍须重算，撤下的旧按钮不能把人切回去。
      await p.click(row + ' [data-rank-role="peer"]');
      await same.evaluate(e => e.click());
      A.equal(await p.$(box), null);
      A.notEqual(await p.$eval("#timingRole", e => e.value), "0");
      A.equal(await p.$eval(".rank-schedule", e => e.open), false);
      await set("#time", "2007-02-27T09:34:01");
      await open("壬子月", ["self", "peer"]);
      A.equal(await p.$(source), null);
      await set("#time", "2007-05-14T09:36");
      await open("己酉月", ["peer"]);
      A.match(
        await text(source),
        /离岗.*酉月填兑.*沟通期限.*八月回访.*未说明任命或交接/
      );
      await p.select(select, "peer");
      A.match(await text(box), /仅在已知此人涉及接替时填写/);
      await set(day, "2007-09-08");
      A.match(await result(), /接替人动向记录仅部分时段/);
      await p.select("#timingDirection", "past");
      A.equal(await p.$(box), null);
      await open("乙巳月", ["self"]);
      await p.select(select, "self");
      await set(day, "2007-05-14");
      A.match(await result(), /正式职级变动记录落在本段.*无法确定先后/);
      await set(clock, "09:35");
      A.match(await result(), /仅作回看/);
      await set(day, "2099-12-31");
      A.match(await result(), /尚未到/);
      await p.select("#timingUnit", "day");
      A.equal(await p.$(box), null);
      await set("#time", "2006-03-17T20:45");
      await p.select("#target", "mother");
      await p.select("#anchor", "male");
      A.equal(await p.$(".rank-schedule,.rank-record"), null);
      await tick(-1000);
      // 同盘代问母亲，人岗同干。没有多人合表，只核当事人的两类已知记录。
      await p.select("#targetHere", "away");
      A.equal(await p.$(".rank-schedule"), null);
      const guide = "#timingResult [data-work-route]";
      A.match(
        await text(guide),
        /母亲不在场.*坤二宫.*远空参看坎一宫.*人岗同干/
      );
      const slot = ".when-group .rank-slot";
      const first = '#timingResult [data-rank-start="2006-07-07T13:51:23.048"]';
      await tick(47);
      A.equal(await p.$(first + " + .rank-slot"), null);
      await tick(48);
      A.equal((await p.$$(slot)).length, 1);
      await tick(null);
      A.equal((await p.$$(slot)).length, 4);
      A.match(await text(slot + " summary"), /乙未月.*母亲/);
      await p.click(slot + " summary");
      await p.waitForSelector(day, { timeout: 2500 });
      A.equal(await p.$(select), null);
      A.deepEqual(
        await p.$$eval(box + " [data-event]", ns =>
          ns.map(n => n.dataset.event)
        ),
        ["正式职级变动", "当事人工作变动"]
      );
      A.doesNotMatch(await text(slot), /上级提名|岗位调整|原文没有后续任命/);
      await set(dateOf("当事人工作变动"), "2006-07-07");
      await set(record("当事人工作变动") + " input[type=time]", "13:51");
      const second = record("当事人工作变动") + " input[type=text]";
      await set(second, "23");
      A.match(await statusOf("当事人工作变动"), /不重合/);
      await set(second, "24");
      A.match(await statusOf("当事人工作变动"), /落在本段.*不代表正式职级改变/);
      A.equal(await statusOf("正式职级变动"), "");
      await set(day, "2006-08-08");
      A.match(await result(), /正式职级变动记录与本段不重合/);
      const jump = '[data-review-palace="1"]';
      const old = await p.$(jump);
      await old.click();
      A.match(await text("#palaceInfo h3"), /坎一/);
      await p.click(slot + ' [data-review-palace="2"]');
      A.match(await text("#palaceInfo h3"), /坤二/);
      await tick(null);
      A.equal((await p.$$(box)).length, 1);
      A.equal(await p.$eval(second, e => e.value), "24");
      await old.click();
      await p.click("#timingResult button.when-period");
      A.match(await text("#palaceInfo h3"), /坤二/);
      A.equal(await p.$eval(second, e => e.value), "24");
      A.ok(await p.$eval(slot, e => e.scrollWidth <= e.clientWidth + 1));
      await p.emulateMediaType("print");
      A.equal(await p.$eval(slot, e => e.offsetWidth), 0);
      await p.emulateMediaType("screen");
      await p.select("#targetHere", "here");
      A.match(await text(guide), /近空参看巽四宫/);
      A.equal(await p.$(box), null);
      await old.evaluate(e => e.click());
      A.match(await text("#palaceInfo h3"), /坤二/);
      // 换干后时干岗位只供定位，候选回到儿子原宫。
      await set("#time", "2009-04-18T10:01");
      await p.select("#target", "son");
      await p.select("#anchor", "female");
      await p.select("#targetHere", "away");
      A.match(
        await text(guide),
        /儿子不在场.*丙.*兑七宫.*岗位看时干丁.*离九宫/
      );
      await p.click('[data-review-palace="9"]');
      A.match(await text("#palaceInfo h3"), /离九/);
      await p.click("#timingResult button.when-period");
      A.match(await text("#palaceInfo h3"), /兑七/);
      A.equal((await p.$$("#timingRole option")).length, 1);
      await p.select("#timingDirection", "past");
      await p.click(slot + " summary");
      await p.waitForSelector(day, { timeout: 2500 });
      await set(day, "2099-12-31");
      A.match(await result(), /尚未到/);
      await p.click("#job");
      A.equal(await p.$(".rank-slot,.rank-record"), null);
      A.match(await text(guide), /兑七宫.*岗位看时干丁.*离九宫/);
      A.match(await text("#jobReview"), /兑七宫/);
      await p.select("#target", "self");
      await p.click("#love");
      A.equal(await p.$(".rank-record"), null);
      A.deepEqual(errors, []);
      console.log(
        width,
        "升迁四角色九项分段回验、换人清空、原盘与打印隔离通过"
      );
    }
  } finally {
    await b.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
