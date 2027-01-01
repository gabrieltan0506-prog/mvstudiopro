const { launch } = require("puppeteer");
const A = require("node:assert/strict");
const { pathToFileURL } = require("node:url");

(async () => {
  const b = await launch({
    headless: "shell",
    args: ["--disable-background-networking", "--disable-sync"],
  });
  try {
    const p = await b.newPage();
    const errors = [];
    await p.setOfflineMode(true);
    p.on("pageerror", e => errors.push(e.message));
    const text = selector => p.$eval(selector, e => e.textContent);
    const setTime = t =>
      p.$eval(
        "#time",
        (el, v) => {
          el.value = v;
          el.dispatchEvent(new Event("input", { bubbles: true }));
        },
        t
      );
    const open = async (topic, t, unit, direction) => {
      await p.click("#" + topic);
      await setTime(t);
      await p.select("#timingUnit", unit);
      await p.select("#timingDirection", direction);
      A.equal(await p.$(".schedule-limit"), null);
      const box = "." + topic + "-schedule";
      await p.click(box + "> summary");
      await p.waitForSelector(box + "> p", { timeout: 2500 });
      A.ok(await p.$eval(box, e => e.scrollWidth <= e.clientWidth + 1));
    };
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 930 });
      await p.goto(pathToFileURL(process.argv[2]).href);
      await p.click("#yinpan");
      for (const [topic, date, unit, direction, role, expected, rows] of [
        [
          "rank",
          "1902-03-10",
          "month",
          "past",
          "peer",
          "同级或直属主管填实 1 段，冲动 2 段。",
          3,
        ],
        [
          "rank",
          "2085-03-10",
          "year",
          "future",
          "boss",
          "上级填实 1 段，冲动 1 段。",
          2,
        ],
        [
          "love",
          "1902-03-19",
          "month",
          "past",
          "partner",
          "伴侣填实 1 段，冲动 1 段。",
          2,
        ],
        [
          "love",
          "2098-03-14",
          "month",
          "future",
          "partner",
          "伴侣填实 2 段，冲动 1 段。",
          3,
        ],
      ]) {
        await open(topic, date + "T08:12", unit, direction);
        const note = await text(".schedule-limit");
        A.equal(
          note,
          "已到历法边界，仅列出 1901 至 2099 年内的完整区间。" + expected
        );
        const button = "[data-" + topic + "-role='" + role + "']";
        A.equal((await p.$$(button)).length, rows);
        await p.click(button);
        A.equal(await p.$(".schedule-limit"), null);
        A.match(await text("#timingResult"), /已到历法边界/);
      }
      await open("rank", "1901-01-01T02:12", "hour", "past");
      A.match(
        await text(".schedule-limit"),
        /岗位与平台没有完整的冲填候选。上级填实 0 段，冲动 1 段/
      );
      await open("rank", "1901-01-12T08:12", "month", "past");
      A.match(
        await text(".schedule-limit"),
        /同级或直属主管填实 0 段，冲实 1 段/
      );
      await open("love", "1901-01-02T08:12", "day", "past");
      A.match(await text(".schedule-limit"), /此方向没有完整的冲填候选/);
      A.equal(await p.$("[data-love-role]"), null);
      await setTime("1901-01-01T00:00");
      A.match(await text("#timingResult"), /查询当期跨出/);
      A.equal(await p.$(".love-schedule,.schedule-limit"), null);
      for (const topic of ["love", "rank"]) {
        await open(topic, "2007-04-15T15:41", "month", "future");
        A.equal(await p.$(".schedule-limit"), null);
        A.equal(
          (await p.$$("[data-" + topic + "-role]")).length,
          topic === "rank" ? 16 : 8
        );
      }
      await p.click("#job");
      A.equal(await p.$(".rank-schedule,.love-schedule,.schedule-limit"), null);
      A.deepEqual(errors, []);
      console.log(
        width,
        "升迁与感情的单人截断、同宫计数、全空、当期越界和满额切题通过"
      );
    }
  } finally {
    await b.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
