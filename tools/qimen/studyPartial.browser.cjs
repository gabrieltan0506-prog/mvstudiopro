const { launch } = require("puppeteer");
const A = require("node:assert/strict");
const { pathToFileURL } = require("node:url");

(async () => {
  const browser = await launch({
    headless: "shell",
    args: ["--disable-background-networking", "--disable-sync"],
  });
  try {
    const p = await browser.newPage(),
      errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.setOfflineMode(true);
    const set = (s, value) =>
      p.$eval(
        s,
        (e, v) => {
          e.value = v;
          e.dispatchEvent(new Event("input", { bubbles: true }));
        },
        value
      );
    const text = s => p.$eval(s, e => e.textContent);
    const stages = "#examComparison";
    const records = stages + " [data-records]";
    const press = async (s, key) => {
      await p.focus(s);
      await p.keyboard.press(key);
      A.deepEqual(await p.$eval(s, e => [e.value, e.validity.badInput]), [
        "",
        key === "1",
      ]);
    };
    for (const width of [390, 768, 1440]) {
      await p.setViewport({ width, height: 980 });
      await p.goto(pathToFileURL(process.argv[2]).href);
      await p.click("#yinpan");
      await p.click("#study");
      await p.select("#studyMode", "exam");
      await set("#time", "2027-01-08T00:00");
      await p.click("#studyPeer");
      await p.click(stages + " summary");
      for (const field of ["Time", "Date", "Month"]) {
        const s = "#study" + field;
        await p.select("#studyModePick", field.toLowerCase());
        A.match(await text("#studyResult"), /同校竞争者/);
        await press(s, "1");
        A.equal(await text("#studyResult"), "");
        await press(s, "Backspace");
        A.match(await text("#studyResult"), /学业原局.*同校竞争者/s);
        await press(s, "1");
        await p.click("#studyTeacher");
        A.equal(await text("#studyResult"), "");
        await p.click(stages + " [data-record]");
        A.match(await text(stages + " [role=alert]"), /本次未记入/);
        A.equal(await text(records), "");
      }
      // 半填切换和程序回填都不能影响下一次原生键入的状态判断。
      await p.select("#studyModePick", "date");
      await set("#studyDate", "2027-06-08");
      await p.click(stages + " [data-record]");
      await p.select("#studyModePick", "month");
      await press("#studyMonth", "1");
      A.equal(await text("#studyResult"), "");
      await set("#studyMonth", "2027-06");
      await p.select(stages + " select", "scores");
      await p.click(stages + " [data-record]");
      await p.select("#studyModePick", "time");
      await press("#studyTime", "1");
      await p.click(records + " .when-pick:nth-of-type(2) button");
      A.equal(await p.$eval("#studyMonth", e => e.value), "2027-06");
      A.match(await text("#studyResult"), /公布成绩.*月支午/s);
      A.doesNotMatch(await text("#studyResult"), /月支巳/);
      await set("#time", "2027-01-08T00:01");
      A.equal(await text(records), "");
      A.equal(await text("#studyResult"), "");
      console.log(width, "学业半填、删空、切换、成绩回填与换盘通过");
    }
    A.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
