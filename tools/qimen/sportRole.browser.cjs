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
    const visible = () => p.$eval("#sportRole", e => e.checkVisibility());
    const value = () => p.$eval("#sportRole", e => e.value);
    const observe = () => p.select("#sportRole", "spectator");
    const participant = async () => {
      A.ok(await visible());
      A.equal(await value(), "participant");
      A.ok(await p.$("#contestRound"));
      A.equal(await p.$("#contestNear"), null);
      A.match(await text("#target option:checked"), /参赛一方/);
      A.match(await text("#contestRound"), /来问一方.*对手/s);
    };
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 880 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.click("#yinpan");
      await p.click("#sport");
      // 同一分钟内的短赛。开赛当秒算赛中，终场当秒只作赛后复盘。
      const minute = "2025-10-16T10:00";
      await set("time", minute + ":30");
      await set("contestStart", minute + ":45");
      await set("contestEnd", minute + ":50");
      A.match(await text("#contestPhase"), /赛前提问/);
      for (const id of ["#contestStart", "#contestEnd"]) {
        A.ok(await p.$eval(id, e => e.validity.valid));
        await p.focus(id);
        for (let i = 0; i < 5; i++) await p.keyboard.press("ArrowRight");
        await p.keyboard.press("ArrowUp");
        A.equal(
          await p.$eval(id, e => e.value),
          minute + (id === "#contestStart" ? ":46" : ":51")
        );
      }
      await set("contestStart", minute + ":30");
      A.match(await text("#contestPhase"), /赛中提问/);
      await set("contestEnd", minute + ":30");
      A.match(await text("#contestPhase"), /必须晚于/);
      await set("contestStart", minute + ":29");
      A.match(await text("#contestPhase"), /赛后提问/);
      const timeOf = id => p.$eval(id, n => [n.value, n.step]);
      await p.click("#startMinute");
      A.deepEqual(await timeOf("#contestStart"), [minute, "60"]);
      A.match(await text("#contestPhase"), /赛后提问/);
      await p.click("#endMinute");
      A.match(await text("#contestPhase"), /赛前、赛中、赛后/);
      await p.click("#startMinute");
      A.deepEqual(await timeOf("#contestStart"), [minute + ":29", "1"]);
      A.match(await text("#contestPhase"), /赛中、赛后/);
      await p.click("#endMinute");
      A.deepEqual(await timeOf("#contestEnd"), [minute + ":30", "1"]);
      A.match(await text("#contestPhase"), /赛后提问/);
      await p.click("#startMinute");
      await set("contestEnd", minute + ":31");
      A.match(await text("#contestPhase"), /^赛中提问/);
      await set("contestEnd", minute + ":32");
      A.match(await text("#contestPhase"), /赛前、赛中/);
      await set("contestEnd", "");
      A.match(await text("#contestPhase"), /无法确认是否为赛前/);
      await set("contestStart", "2025-10-16T09:59");
      await p.click("#startMinute");
      A.deepEqual(await timeOf("#contestStart"), ["2025-10-16T09:59", "1"]);
      await p.click("#endMinute");
      await observe();
      A.equal(await p.$("#contestClock input:checked"), null);
      A.equal(await text("#contestPhase"), "");
      await set("time", "2026-01-01T00:00:01");
      await set("contestStart", "2025-12-31T23:59:59");
      await set("contestEnd", "2026-01-01T00:00:02");
      A.match(await text("#contestPhase"), /赛中提问/);
      await p.select("#sportRole", "participant");
      await set("time", "2005-10-02T19:17");
      await participant();
      const future = new Date().getUTCFullYear() + 2 + "-01-01T00:01";
      await set("contestStart", future);
      A.match(await text("#contestPhase"), /开赛尚未/);
      await observe();
      A.equal(await text("#contestPhase"), "");
      A.match(await text("#target option:checked"), /旁观者/);
      A.match(await text(".lead"), /不把旁观者当作主队/);
      A.equal(await p.$("#contestNear,#contestRound,#timing"), null);
      A.doesNotMatch(await text("#roles"), /自占|对手/);
      await set("contestStart", "2005-10-02T19:18");
      A.match(await text("#contestPhase"), /赛前提问/);
      await set("contestStart", "2005-10-02T19:17");
      A.match(await text("#contestPhase"), /终场未核实/);
      await set("contestEnd", future);
      A.match(await text("#contestPhase"), /终场尚未/);
      await set("contestEnd", "");
      A.match(await text("#contestPhase"), /终场未核实/);
      await set("contestEnd", "2005-10-02T19:16");
      A.match(await text("#contestPhase"), /必须晚于/);
      await set("contestEnd", "2005-10-02T19:18");
      A.match(await text("#contestPhase"), /赛中提问/);
      await p.click("#sportCase summary");
      const stageText = () =>
        p.$eval("#sportCase [data-play]:not([hidden])", n => n.innerText);
      A.match(
        await text("#sportCase [data-case-time]"),
        /不计入赛前应期验证.*17:31.*早于教材问时/
      );
      A.match(await stageText(), /16:22.*0 比 1/s);
      A.doesNotMatch(await stageText(), /1 比 3/);
      const current = () => p.$eval(".grid .current", n => n.dataset.palace);
      const original = await current();
      await p.click("#sportCase [data-stage=late]");
      A.ok(
        await p.$eval(
          "#sportCase [data-play=late]",
          n => !n.hidden && n.innerText.includes("坤转至坎")
        )
      );
      A.match(await stageText(), /17:31.*1 比 3.*没有发生逆转/s);
      A.doesNotMatch(await stageText(), /0 比 1/);
      A.equal(await current(), original);
      A.deepEqual(
        await p.$$eval(
          "body,#settings,#sportRole,#calendarReview,#sportCase",
          els =>
            els
              .filter(n => n.scrollWidth > n.clientWidth + 1)
              .map(n => n.id || n.tagName)
        ),
        []
      );
      await p.select("#relation", "solo");
      A.ok(!(await visible()));
      A.ok(await p.$("#contestNear"));
      A.equal(await text("#contestPhase"), "");
      A.equal(await value(), "participant");
      await p.select("#relation", "ordinary");
      await participant();
      await observe();
      await p.click("input[name=presence][value=away]");
      A.ok(!(await visible()));
      A.equal(await p.$("#sportCase,#contestRound,#contestClock"), null);
      await p.click("input[name=presence][value=here]");
      await participant();
      await observe();
      await p.select("#target", "spouse");
      A.equal(await p.$("#sportCase"), null);
      A.ok(!(await visible()));
      await p.select("#target", "self");
      await participant();
      await observe();
      await p.click("#chaibu");
      A.ok(!(await visible()));
      A.equal(await p.$("#sportCase"), null);
      await p.click("#yinpan");
      await participant();
      await observe();
      await p.click("#money");
      A.ok(!(await visible()));
      A.equal(await p.$("#sportCase"), null);
      await p.click("#sport");
      await participant();
      await observe();
      await set("contestStart", "2005-10-02T19:12");
      await p.click("#dispute");
      A.ok(!(await visible()));
      A.equal(await p.$("#sportCase,#contestRound,#contestClock"), null);
      await p.click("#sport");
      await participant();
      A.equal(await text("#contestPhase"), "");
      await observe();
      await p.click("#lifeMode");
      await p.click("#askMode");
      await participant();
      await observe();
      await p.click("#compare");
      await participant();
      await observe();
      await set("sportRole", "obsolete");
      A.match(await text("#error"), /竞赛来问身份/);
      A.equal(await text("main"), "");
      await p.select("#sportRole", "participant");
      await participant();
      A.equal(await text("#error"), "");
      A.deepEqual(errors, []);
      console.log("sportRole OK", width);
    }
  } finally {
    await b.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
