const A = require("node:assert/strict");
const { launch } = require("puppeteer");
const { pathToFileURL } = require("node:url");

(async () => {
  const b = await launch({
    headless: "shell",
    args: ["--disable-background-networking"],
  });
  try {
    const p = await b.newPage(),
      errors = [];
    await p.setOfflineMode(true);
    p.on("pageerror", e => errors.push(e.message));
    const caseBox = "#timingResult .job-variant";
    const absent = async () => A.equal(await p.$(caseBox), null);
    const text = selector => p.$eval(selector, e => e.textContent);
    const time = "2007-01-08T11:52";
    const set = value =>
      p.$eval(
        "#time",
        (e, v) => {
          e.value = v;
          e.dispatchEvent(new Event("input", { bubbles: true }));
        },
        value
      );
    const panel = "#jobReview";
    const result = () => text(panel + " [aria-live]");
    const enter = (type, value) =>
      p.$eval(
        panel + " input[type=" + type + "]",
        (el, v) => {
          el.value = v;
          el.dispatchEvent(new Event("input", { bubbles: true }));
          el.dispatchEvent(new Event("change", { bubbles: true }));
        },
        value
      );
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 910 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.click("#yinpan");
      await p.click("#job");
      await set(time);
      const key = n => '#timingResult [data-review-palace="' + n + '"]';
      const guide = "#timingResult [data-work-route]";
      const selected = () => p.$eval(".grid .current", e => e.dataset.palace);
      const board = await text(".grid");
      A.ok(await p.$(panel), "需要区分往后求职与离职回查");
      A.match(
        await text(panel),
        /问后求职.*坤二宫.*辛丑月.*2007-01-08 11:52.*壬寅月.*2007-03-06 07:17:59.506/s
      );
      A.doesNotMatch(await text(panel), /2007-01-06|丁未月|戊申月/);
      A.match(await text("#timingResult > .when-group"), /丁未/);
      await enter("date", "2007-01-08");
      A.match(await result(), /部分重合/);
      await enter("time", "11:51");
      A.match(await result(), /早于问时/);
      await enter("time", "11:52");
      A.match(await result(), /辛丑月/);
      await enter("date", "2007-02-04");
      A.match(await result(), /辛丑月或壬寅月.*落在.*跨交节/);
      // 岗位恰在对宫。回看岗位不能改动本人候选或交节当分钟的记录。
      const overlap = await result();
      A.match(await text(key(8)), /对宫冲动.*岗位时干丙/);
      await p.focus(key(8));
      await p.keyboard.press("Enter");
      A.equal(await selected(), "8");
      A.equal(await result(), overlap);
      await p.click(key(2));
      A.equal(await selected(), "2");
      A.equal(await result(), overlap);
      A.doesNotMatch(await result(), /部分重合/);
      await enter("date", "2007-03-06");
      await enter("time", "07:17");
      A.match(await result(), /部分重合/);
      await enter("text", "59");
      A.match(await result(), /壬寅月.*落在/);
      await enter("time", "07:18");
      A.match(await result(), /未落入/);
      await enter("date", "2099-12-31");
      A.match(await result(), /尚未到/);
      A.ok(
        await p.$eval(
          panel,
          n => n.offsetHeight && n.scrollWidth <= n.clientWidth + 1
        )
      );
      A.match(await text(caseBox + " summary"), /离职、求职与原定期限/);
      await p.click(caseBox + " summary");
      A.match(
        await text(caseBox),
        /往后看.*2007 年未、申月.*3月6日之前.*惊蛰.*07:17:59.506.*未记实际录用结果.*保留异文/
      );
      const notes = await p.$$eval(".when-analysis p", els =>
        els.map(e => e.textContent)
      );
      const geography = notes.filter(s => s.startsWith("求职地利 ·"));
      A.equal(geography.length, 1);
      A.match(geography[0], /坤二宫对应西南.*己击刑、甲入墓.*未见四害的方位/);
      A.doesNotMatch(geography[0], /壬击刑|壬入墓|未记实际录用|录用年份/);
      A.doesNotMatch(
        notes.filter(s => s !== geography[0]).join(""),
        /入墓|未记实际录用|录用年份/
      );
      A.equal(await p.$(".rank-variant"), null);
      A.equal(await text(".grid"), board);
      A.ok(
        await p.$eval(
          caseBox,
          n => n.offsetHeight && n.scrollWidth <= n.clientWidth + 1
        )
      );
      await p.emulateMediaType("print");
      A.equal(await p.$eval(caseBox, n => n.offsetHeight), 0);
      A.equal(await p.$eval(panel, n => n.offsetHeight), 0);
      await p.emulateMediaType("screen");
      await p.select("#timingDirection", "past");
      A.equal(await result(), "");
      A.match(await text(panel), /离职回查.*坤二宫.*丙申月.*乙未月/s);
      await enter("date", "2006-08-08");
      A.match(await result(), /丙申月.*落在/);
      A.match(await text(caseBox), /往前查 2006 年未、申月/);
      A.doesNotMatch(await text(caseBox), /往后看/);
      await p.click("[name=presence][value=away]+span");
      await absent();
      A.equal(await result(), "");
      A.match(await text(panel), /问后求职.*震三宫.*酉月/s);
      A.match(await text(guide), /远空参看艮八宫.*只按求测人原宫取期/);
      A.match(await text(key(8)), /岗位时干丙.*远空参看/);
      const oldPost = await p.$(key(8));
      await oldPost.click();
      A.equal(await selected(), "8");
      await p.click("#timingResult .when-period");
      A.equal(await selected(), "3");
      await p.select("#timingDirection", "past");
      A.match(await text(panel), /离职回查.*震三宫.*卯月/s);
      A.doesNotMatch(await text(panel), /丙申月/);
      A.match(await text("#timingResult"), /震三宫.*遥测/s);
      await p.click("[name=presence][value=here]+span");
      await p.select("#relation", "solo");
      await absent();
      A.match(await text("#timingResult"), /坤二宫.*自占/s);
      A.match(await text(key(2)), /求测人壬原宫/);
      await p.click(key(2));
      await oldPost.evaluate(el => el.click());
      A.equal(await selected(), "2");
      await set("2024-02-10T00:00");
      A.match(await text(guide), /伏吟近转参看震三宫.*人岗同干/);
      A.match(await text(key(8)), /求测人甲原宫.*岗位时干甲/);
      A.equal((await p.$$(key(8))).length, 1);
      await p.click(key(3));
      A.equal(await selected(), "3");
      await p.click("#timingResult .when-period");
      A.equal(await selected(), "8");
      await p.select("#relation", "ordinary");
      await set(time + ":01");
      await absent();
      await set(time);
      A.ok(await p.$(caseBox));
      await set("2007-01-01T14:05:17");
      await p.select("#timingDirection", "past");
      A.match(await text(panel), /庚子月.*至 2007-01-01 14:05:17/s);
      await enter("date", "2007-01-01");
      await enter("time", "14:05");
      A.match(await result(), /部分重合/);
      await enter("text", "17");
      A.match(await result(), /不早于问时/);
      // 三种身份分别用同一晚换日前后的问局。记录钟点不能替换原求测时支。
      const marks = () =>
        p.$$eval("#jobReview [data-clash]", es => es.map(e => e.textContent));
      for (const [mode, date] of [
        ["面测", "2007-09-06"],
        ["遥测", "2007-07-27"],
        ["母问儿子", "2007-06-23"],
      ]) {
        if (mode === "遥测") await p.click("[name=presence][value=away]+span");
        if (mode === "母问儿子") {
          await p.click("[name=presence][value=here]+span");
          await p.select("#target", "son");
          await p.select("#anchor", "female");
          await p.select("#targetHere", "here");
        }
        await set(date + "T22:54");
        await p.select("#timingDirection", "future");
        A.deepEqual(await marks(), ["巳冲原问亥时"]);
        await enter("date", "2008-05-05");
        A.match(await result(), /丙辰月或丁巳月.*无法确定/);
        A.doesNotMatch(await result(), /冲原问/);
        await enter("date", "2008-06-05");
        await enter("time", "15:11");
        A.match(await result(), /仅部分重合/);
        A.doesNotMatch(await result(), /冲原问/);
        await enter("text", "52");
        A.match(await result(), /丁巳月.*落在.*巳冲原问亥时/);
        await enter("text", "53");
        A.match(await result(), /未落入/);
        A.doesNotMatch(await result(), /冲原问/);
        await set(date + "T22:55");
        A.equal(await result(), "");
        A.deepEqual(await marks(), ["午冲原问子时", "午冲原问子时"]);
        if (mode === "母问儿子") {
          await enter("date", date);
          A.match(await result(), /仅部分重合/);
          A.doesNotMatch(await result(), /冲原问/);
          await enter("time", "22:54");
          A.match(await result(), /早于问时/);
          await enter("time", "22:55");
          A.match(await result(), /丙午月.*午冲原问子时/);
          await p.select("#targetHere", "away");
          A.deepEqual(await marks(), ["午冲原问子时", "午冲原问子时"]);
          A.equal(await result(), "");
        }
        A.ok(await p.$eval(panel, e => e.scrollWidth <= e.clientWidth + 1));
        await p.select("#timingDirection", "past");
        A.deepEqual(await marks(), []);
        A.doesNotMatch(await text(panel), /冲原问/);
      }
      await p.select("#target", "self");
      await set("2099-12-01T08:30");
      A.match(await text(panel), /历法范围内无可核时段/);
      A.equal(await p.$(panel + " input"), null);
      await p.click("#chaibu");
      A.equal(await p.$(panel), null);
      await absent();
      await p.click("#zhirun");
      A.equal(await p.$(panel), null);
      await absent();
      await p.click("#yinpan");
      await p.click("#rank");
      A.equal(await p.$(panel), null);
      await set("2007-04-15T15:41");
      await absent();
      A.match(await text(".rank-variant summary"), /原书异文.*乾宫己加戊/);
      A.equal(await text("#error"), "");
      console.log(
        width,
        "离职回查、求职期限、遥测、自占、换秒、三法和升迁异文隔离通过"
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
