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
    p.on("request", r => {
      if (!/^(file|data):/.test(r.url())) errors.push("意外外部请求");
    });
    await p.setOfflineMode(true);
    const set = (id, value) =>
      p.$eval(
        id,
        (el, v) => {
          el.value = v;
          el.dispatchEvent(new Event("input", { bubbles: true }));
        },
        value
      );
    const record = async (stage, mode, id, value) => {
      await p.select("#studyModePick", mode);
      await set(id, value);
      await p.select("#examComparison select", stage);
      await p.click("#examComparison [data-record]");
      A.equal(
        await p.$eval("#examComparison [role=alert]", e => e.textContent),
        ""
      );
    };
    const rows = "#examComparison [data-records]";
    const parts = () =>
      p.$$eval("#studyResult > div", nodes =>
        nodes.map(n => [
          n.querySelector(".review-row").textContent.slice(0, 2),
          n.textContent.includes("记录在上表时段之外"),
        ])
      );
    const both = [
      ["乙未", true],
      ["丙申", false],
    ];
    for (const width of [320, 390, 1280]) {
      await p.setViewport({ width, height: 980 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.click("#yinpan");
      await p.click("#study");
      await p.select("#studyMode", "exam");
      // 问时所在的立春年早于逐年表下界时，表里只有次年。
      await p.select("#target", "son");
      await p.select("#anchor", "female");
      await p.select("#targetHere", "away");
      const text = id => p.$eval(id, n => n.innerText);
      const lower = /逐年表从 1901 年立春开始/;
      await set("#time", "1901-02-04T19:39:57");
      A.match(await text("#calendarReview"), lower);
      A.match(await text(".study-span"), /1901 辛丑 · 次年/);
      await set("#time", "1901-02-04T19:39:58");
      A.doesNotMatch(await text("#calendarReview"), lower);
      A.match(await text(".study-span"), /1901 辛丑 · 当年/);
      // W09 ¶5367–5383。仅一年可回看时没有独立的历年回顾区。
      await set("#time", "1902-02-05T01:38:16");
      A.equal(await p.$("#studyHistory"), null);
      await p.click("#studyFamily summary");
      A.doesNotMatch(await text("#studyFamily"), /与上方回顾有重叠/);
      await set("#time", "1903-02-05T07:31:24");
      A.match(await text("#studyHistory summary"), /回看 1901 至 1902/);
      await p.click("#studyFamily summary");
      A.match(await text("#studyFamily"), /与上方回顾有重叠/);
      console.log(width, "学业立春年下界与亲子回顾说明通过");
      await p.select("#target", "self");
      await set("#time", "2020-03-10T10:08");
      // 逐年表起于丙申。上一年乙未同落坤宫，只有前一段超出范围。
      await p.click("#studyHistory summary");
      await p.click('#studyHistory [data-year="2016"]');
      A.deepEqual(await parts(), [both[1]]);
      await p.click("#examComparison summary");
      await record("exam", "minute", "#studyMinute", "2016-02-04T17:46");
      A.deepEqual(await parts(), both);
      await record("notice", "time", "#studyTime", "2016-02-04T17:46:08");
      await p.click(rows + " button");
      A.deepEqual(await parts(), [both[0]]);
      A.match(
        await p.$eval("#studyResult", n => n.textContent),
        /缩小范围.*17:46:00 至 2016-02-04 17:46:09/s
      );
      A.equal(await p.$(".study-span[data-selected]"), null);
      await record("feedback", "month", "#studyMonth", "2016-02");
      A.deepEqual(await parts(), both);
      await p.click(rows + " button");
      await p.click(rows + ' [aria-label="移除收到录取通知"]');
      A.deepEqual(await parts(), both);
      A.equal((await p.$$(".study-span [aria-pressed=true]")).length, 1);
      A.ok(await p.$eval("#studyResult", n => n.scrollWidth <= n.clientWidth));
      console.log(width, "学业立春同宫跨表、收件收窄、回访与恢复通过");
    }
    A.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
