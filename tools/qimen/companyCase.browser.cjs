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
    const box = "#companyCase";
    const open = async () => {
      await p.click(box + " summary");
      await p.waitForSelector(box + " figure", { timeout: 3500 });
      A.equal(await p.$eval("#companyYear", e => e.value), "");
      A.equal(await result(), "");
    };
    const result = () => text(box + " [aria-live]");
    const platform = async t => {
      await set("#time", t);
      await open();
      await set("#companyYear", "2008");
      const annual = await result();
      const grid = await text(".grid");
      const section = "#companyPlatform";
      A.equal(await p.$(section + " figure"), null);
      await p.click(section + " summary");
      await p.waitForSelector(section + " figure", { timeout: 2500 });
      A.equal((await p.$$(section + " [data-slot]")).length, 9);
      A.equal(await text(".grid"), grid);
      A.equal(await result(), annual);
      A.ok(await p.$eval(section, e => e.scrollWidth <= e.clientWidth + 1));
      return text(section);
    };
    const absent = async () => A.equal(await p.$(box), null);
    const text = s => p.$eval(s, e => e.textContent);
    const set = (s, v) =>
      p.$eval(
        s,
        (e, v) => {
          e.value = v;
          e.dispatchEvent(new Event("input", { bubbles: true }));
        },
        v
      );
    const state = () =>
      p.evaluate(() => [
        document.querySelector("#time").value,
        document.querySelector("#paymentRecord input").value,
        document.querySelector("#paymentRecord [aria-live]").textContent,
        document.querySelector(".grid").textContent,
        document.querySelector("#projectTiming").textContent,
      ]);
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 910 });
      await p.goto(pathToFileURL(process.argv[2]).href);
      await p.click("#yinpan");
      await p.click("#money");
      await p.select("#moneyMode", "business");
      await set("#time", "2020-02-04T15:00:01");
      await p.click("#paymentRecord summary");
      await set("#paymentRecord input", "2020-02-05");
      const before = await state();
      A.equal(before[1], "2020-02-05");
      A.ok(before[2]);
      A.equal(await p.$(box + " figure"), null);
      await open();
      A.equal((await p.$$(box + " [data-slot]")).length, 9);
      const body = await text(box);
      A.match(body, /14:39.*13:59.*2007-07-04.*丁亥 丙午 己亥 辛未/s);
      A.match(
        body,
        /复排乾宫标记为空亡.*壬子月.*2007-12-07 20:14:01.651.*2008-01-06 07:24:49.208/s
      );
      A.match(
        body,
        /流年亥在乾.*子年填坎冲离.*戊子年.*2008-02-04 19:00:26.142.*未记子月经营结果/s
      );
      A.match(await text(box + " .review-key"), /日己.*翻戊.*子冲原宫/s);
      await set("#companyYear", "2008");
      A.match(await result(), /面测取日干.*2008-02-04 19:00:26.142/);
      await set("#companyYear", "2");
      A.match(await result(), /四位立春年/);
      A.doesNotMatch(await result(), /戊子年/);
      await set("#companyYear", "");
      A.equal(await result(), "");
      A.deepEqual(await state(), before);
      A.deepEqual(
        await p.$$eval("#companyCase,#companyCase figure", els =>
          els.filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.tagName)
        ),
        []
      );
      await p.emulateMediaType("print");
      A.equal(await p.$eval(box, e => getComputedStyle(e).display), "none");
      await p.emulateMediaType("screen");
      for (const other of ["loan", "repayment", "investment", "transfer"]) {
        await p.select("#moneyMode", other);
        await absent();
      }
      await p.select("#moneyMode", "business");
      A.equal(await p.$eval(box, e => e.open), false);
      await p.select("#target", "spouse");
      await p.select("#targetHere", "away");
      await absent();
      await p.select("#target", "self");
      await set("#time", "2007-07-04T13:59");
      await open();
      await set("#companyYear", "2008");
      A.match(
        await result(),
        /面测取日干己.*离九宫.*子到坎一宫.*冲动经营者原宫.*同为子冲离/
      );
      await p.click("input[name=presence][value=away]");
      await open();
      await set("#companyYear", "2008");
      A.match(await result(), /遥测取月干丙.*坎一宫.*填实经营者原宫.*条件不同/);
      await set("#time", "2007-04-13T11:56");
      await open();
      A.match(
        await text(box + " figure"),
        /2007-04-13 11:56.*丁亥 甲辰 丁丑 丙午/
      );
      A.match(await text(box + " .review-key"), /月甲.*符壬.*时丙.*子冲离/);
      A.doesNotMatch(await text(box), /海南|人员调整/);
      await set("#companyYear", "2008");
      A.match(
        await result(),
        /遥测取月干甲随值符.*离九宫.*冲动经营者原宫.*同为子冲离/
      );
      A.ok(await p.$eval(box, e => e.scrollWidth <= e.clientWidth + 1));
      await set("#time", "2026-04-06T17:36");
      await open();
      await set("#companyYear", "2032");
      A.match(
        await result(),
        /原宫空亡.*远空参看震三宫.*子到坎一宫.*冲实经营者原宫/
      );
      await set("#companyYear", "2035");
      A.match(await result(), /卯到震三宫.*未冲填经营者原宫/);
      A.match(
        await platform("2007-07-20T09:01"),
        /时干辛.*兑七宫.*远空参看巽四宫.*兑七宫地盘丁.*天盘丁在离九宫/s
      );
      A.match(
        await platform("2026-04-08T08:03"),
        /时干甲随值符.*与经营者同宫.*远空参看艮八宫.*止于此宫.*天盘壬仍在原宫/s
      );
      await p.select("#relation", "peer");
      await absent();
      await p.select("#relation", "ordinary");
      await p.click("input[name=presence][value=here]");
      await set("#time", "2026-04-08T11:36");
      await open();
      await set("#companyYear", "2035");
      A.match(
        await result(),
        /艮八宫.*近空参看震三宫.*止于此宫.*未冲填经营者原宫/
      );
      A.match(
        await platform("2007-07-20T09:01"),
        /时干辛.*兑七宫.*近空参看坎一宫.*兑七宫地盘丁.*天盘丁在离九宫/s
      );
      A.match(await result(), /日干乙.*巽四宫.*子到坎一宫.*未冲填经营者原宫/);
      A.match(
        await platform("2026-04-01T16:03"),
        /伏吟近转参看坎一宫.*天盘庚仍在原宫/s
      );
      const paired = await platform("2026-04-02T10:03");
      A.match(paired, /地盘乙、庚.*天盘乙、庚在艮八宫/);
      A.equal(paired.match(/后续翻宫 ·/g).length, 1);
      await p.emulateMediaType("print");
      A.equal(await p.$eval("#companyPlatform", e => e.offsetWidth), 0);
      await p.emulateMediaType("screen");
      await p.select("#relation", "solo");
      await absent();
      await p.select("#relation", "ordinary");
      A.ok(await p.$(box));
      for (const method of ["chaibu", "zhirun"]) {
        await p.click("#" + method);
        await absent();
      }
      await p.click("#yinpan");
      await p.click("#goods");
      await absent();
      await p.select("#trade", "competition");
      const compare = async () => {
        const original = await text(".grid");
        A.equal(await p.$eval(box, e => e.open), false);
        await p.click(box + " summary");
        await p.waitForSelector(box + " figure", { timeout: 2500 });
        A.equal((await p.$$(box + " [data-slot]")).length, 9);
        A.equal(
          await p.$("#companyYear,#companyPlatform,#shipment,#timingResult"),
          null
        );
        A.equal(await text(".grid"), original);
        A.ok(await p.$eval(box, e => e.scrollWidth <= e.clientWidth + 1));
        return text(box);
      };
      await set("#time", "2007-04-13T11:56");
      A.match(
        await compare(),
        /面测取日干丁.*对手甲随值符在离九宫.*地盘丙翻至天盘艮八宫/s
      );
      await p.click("input[name=presence][value=away]");
      const remote = await compare();
      A.match(
        remote,
        /遥测取月干甲.*我方取丙，对方取己.*对手丁在兑七宫。地盘癸翻至天盘巽四宫.*市场丙在艮八宫，原宫空亡。地盘丁翻至天盘兑七宫/s
      );
      A.match(remote, /W06 第 414 段.*4537 段.*以甲说我方产品/);
      A.doesNotMatch(remote, /第二家公司|子冲离|对手甲随值符/);
      await set("#time", "2026-04-05T10:03");
      const joint = await compare();
      A.match(joint, /对手己、市场己同在坤二宫。地盘癸、乙翻至天盘离九宫/);
      A.equal((joint.match(/翻至天盘/g) || []).length, 1);
      await set("#time", "2026-04-08T08:03");
      A.match(
        await compare(),
        /两家企业同宫.*对手壬、市场甲随值符同在震三宫.*地盘壬翻至天盘仍在原宫/s
      );
      await p.emulateMediaType("print");
      A.equal(await p.$eval(box, e => getComputedStyle(e).display), "none");
      await p.emulateMediaType("screen");
      await p.select("#target", "son");
      await absent();
      await p.select("#target", "self");
      await p.select("#relation", "peer");
      await absent();
      await p.select("#relation", "ordinary");
      await p.select("#trade", "single");
      await absent();
      A.deepEqual(errors, []);
      console.log(
        width,
        "两企业同盘、月年分源、产品竞争与市场首翻、原问记录与打印隔离通过"
      );
    }
  } finally {
    await b.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
