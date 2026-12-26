const { launch } = require("puppeteer");
const { pathToFileURL } = require("node:url");
const A = require("node:assert/strict");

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
    const set = (id, v) =>
      p.$eval(
        "#" + id,
        (n, v) => {
          n.value = v;
          n.dispatchEvent(new Event("input"));
        },
        v
      );
    const text = s => p.$eval(s, n => n.textContent);
    const fit = async () =>
      A.deepEqual(
        await p.$$eval(
          "body,#timingForm,.when-pick,.when-group,#electMatches button,.elec-panel",
          nodes =>
            nodes
              .filter(n => n.clientWidth && n.scrollWidth > n.clientWidth + 1)
              .map(n => n.id || n.className || n.tagName)
        ),
        []
      );
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 920 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.click("#yinpan");
      await p.click("#money");
      await set("time", "2005-08-03T15:34");
      A.match(await text("#timing"), /W21.*W22/);
      A.match(await text("#timingResult"), /坤二.*戊加丙.*未记录实际到账日期/s);
      for (const [unit, first] of [
        ["year", "乙未"],
        ["month", "癸未"],
        ["day", "己未"],
        ["hour", "壬申"],
      ]) {
        await p.select("#timingUnit", unit);
        A.ok((await text(".when-period strong")).startsWith(first));
        await fit();
      }
      await p.select("#timingDirection", "past");
      A.match(await text("#timingResult"), /2005-08-03 12:55/);
      await set("time", "2027-01-17T22:00");
      await p.select("#timingUnit", "hour");
      A.match(
        await text("#timingResult"),
        /马星.*迟象.*己亥时（当期）冲实、甲辰时填实/s
      );
      await p.select("#timingDirection", "past");
      A.match(await text("#timingResult"), /癸巳时填实、己亥时（当期）冲实/);
      await fit();
      await set("time", "2027-01-01T12:00");
      A.doesNotMatch(await text("#timingResult"), /马星|迟象|冲实/);
      await p.click("#zhirun");
      A.equal(await p.$("#timingResult"), null);
      await p.click("#yinpan");
      await set("time", "2027-01-03T10:00");
      A.equal(await p.$("#timingResult"), null);
      A.match(await text("main"), /分宫.*不合推/);
      await p.click("#election summary");
      await p.select("#electTopic", "work");
      for (const [range, date, time, what] of [
        [
          "days",
          "2027-05-24",
          "08:55",
          "向上级汇报、安排下属工作、预约拜见领导",
        ],
        ["month", "2027-02-03", "18:55", "向上级汇报、预约拜见领导"],
      ]) {
        await p.select("#electRange", range);
        if (range === "days") {
          await set("time", date + "T" + time);
          await set("electDays", "1");
        } else await set("electMonth", date.slice(0, 7));
        await p.click("#electRun");
        A.equal(await text("#electError"), "");
        const buttons = await p.$$("#electMatches button");
        const matches = [];
        for (const hit of buttons) {
          const t = await hit.evaluate(n => n.textContent);
          if ([date, time, "西南"].every(x => t.includes(x))) matches.push(hit);
        }
        A.equal(matches.length, 1);
        await matches[0].click();
        const purpose = "宜" + what;
        A.equal(
          await text("#electMatches [aria-pressed=true] strong"),
          purpose
        );
        A.equal(await text("#electDetail [data-purpose]"), purpose);
        A.ok(
          await p.$eval(
            "#electDetail [data-purpose] text",
            n => n.getComputedTextLength() < 520
          )
        );
        await fit();
        const print = await p.evaluate(() => {
          const prev = window.print;
          let out;
          window.print = () => {
            out = Array.from(
              document.querySelectorAll("#print-scroll svg"),
              svg => svg.textContent
            );
          };
          try {
            document.querySelector("#electPrint").click();
            return out;
          } finally {
            window.print = prev;
          }
        });
        A.equal(print.length, buttons.length);
        A.equal(
          print.filter(
            t =>
              t.includes(time) &&
              t.includes(purpose) &&
              t.includes(
                date.slice(0, 4) +
                  " 年 " +
                  Number(date.slice(5, 7)) +
                  " 月 " +
                  Number(date.slice(8)) +
                  " 日"
              )
          ).length,
          1
        );
        A.equal(await p.$("#print-scroll"), null);
      }
      A.deepEqual(errors, []);
      console.log(
        width,
        "财运四尺度、过期清空、按日三项、整月两项合卷与打印内容通过"
      );
    }
  } finally {
    await b.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
