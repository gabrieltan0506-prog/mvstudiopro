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
    const open = async (title, roles) => {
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
      await set("#time", "2006-03-17T20:45");
      const original = await text(".grid");
      await open("乙未月", ["post", "boss"]);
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
      A.ok(await p.$eval(box, e => e.scrollWidth <= e.clientWidth + 1));
      await p.emulateMediaType("print");
      A.equal(await p.$eval(source, e => e.offsetHeight), 0);
      await p.emulateMediaType("screen");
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
