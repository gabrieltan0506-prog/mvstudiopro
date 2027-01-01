const A = require("node:assert/strict");
const { launch } = require("puppeteer");
const { pathToFileURL } = require("node:url");
(async () => {
  const browser = await launch({
    headless: "shell",
    args: [
      "--disable-background-networking",
      "--disable-sync",
      "--no-first-run",
    ],
  });
  try {
    const p = await browser.newPage(),
      errors = [];
    p.on("pageerror", e => errors.push(e.message));
    p.on("request", r => {
      if (!["file:", "data:"].includes(new URL(r.url()).protocol))
        errors.push(r.url());
    });
    await p.setOfflineMode(true);
    const set = (s, v) =>
      p.$eval(
        s,
        (e, v) => {
          e.value = v;
          e.dispatchEvent(new Event("input", { bubbles: true }));
        },
        v
      );
    const txt = () => p.$eval("#pastResult", e => e.textContent);
    const open = () => p.click("#pastCalendar summary");
    const fit = async () =>
      A.deepEqual(
        await p.$$eval(
          "body,#pastCalendar,#pastResult,#pastCalendar input,#pastCalendar select,#pastCalendar figure,#pastCalendar [data-slot]",
          nodes =>
            nodes
              .filter(n => n.clientWidth && n.scrollWidth > n.clientWidth + 1)
              .map(n => n.id || n.className)
        ),
        []
      );
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 960 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.click("#yinpan");
      await p.click("#health");
      await set("#time", "2005-05-24T10:00");
      await p.select("#target", "friendMale");
      A.match(await p.$eval("#error", el => el.textContent), /来问者性别/);
      await p.select("#anchor", "male");
      const focus = () =>
        p.$eval('#roles [data-route="focus"]', el => el.textContent);
      A.match(await focus(), /平辈朋友（男）（庚）.*艮八宫 → 震三宫/);
      await open();
      await set("#pastYear", "2004");
      const prior = await txt();
      await p.select("#pastUnit", "ago");
      await set("#pastAgo", "1");
      A.equal(await txt(), prior);
      await set("#pastAgo", "0");
      A.equal(await p.$("#pastResult figure"), null);
      await set("#pastAgo", "1");
      await p.click("#pastSource > summary");
      await p.waitForSelector("#pastSource figure", { timeout: 3000 });
      const source = await p.$eval("#pastSource", e => e.innerText);
      A.match(source, /2006-05-14 14:08.*1999 己卯.*2000 庚辰/s);
      A.match(source, /卯.*冲兑.*辰.*巽/s);
      A.equal((await p.$$("#pastSource [data-slot]")).length, 9);
      A.equal(await txt(), prior);
      await fit();
      await p.emulateMediaType("print");
      A.equal(await p.$eval("#pastSource", e => e.getClientRects().length), 0);
      await p.emulateMediaType("screen");
      await p.select("#pastUnit", "year");
      A.equal(await p.$eval("#pastAgo", e => e.value), "");
      await set("#pastYear", "2004");

      A.match(prior, /平辈朋友（男）在场，艮八宫按近空参看震三宫/);
      A.match(prior, /平辈朋友（男）取庚.*东北.*年支申落西南，对宫相冲/s);
      await fit();
      for (const wording of ["proxy", "absent"]) {
        await p.select("#friendMode", wording);
        A.match(await focus(), /艮八宫 → 乾六宫/);
        A.equal(await txt(), "");
        await open();
        await set("#pastYear", "2004");
        A.equal(
          await txt(),
          prior.replace(
            "在场，艮八宫按近空参看震三宫",
            "不在场，艮八宫按远空参看乾六宫"
          )
        );
      }
      await p.select("#target", "friendFemale");
      A.equal(await p.$eval("#friendMode", el => el.value), "about");
      A.match(await focus(), /平辈朋友（女）（辛）震三宫/);
      A.equal(await txt(), "");
      await p.click("#job");
      A.equal(
        await p.$("#target option[value=friendMale],#pastCalendar"),
        null
      );
      A.equal(await p.$eval("#target", el => el.value), "self");
      await p.click("#health");
      await set("#time", "2007-03-17T11:48");
      await p.select("#target", "mother");
      await p.select("#anchor", "female");
      await p.select("#targetHere", "away");
      await open();
      A.equal(await txt(), "");
      await set("#pastYear", "2004");
      A.match(
        await txt(),
        /母亲取壬.*东北.*时干壬同宫.*甲申年.*年支申落西南，对宫相冲/s
      );
      const recorded = await txt();
      A.match(
        recorded,
        /单凭宫位不能确定年份.*讲者提到“04年”.*两年多.*另记回访/s
      );
      A.match(recorded, /2003 癸未.*2004 甲申.*同在坤宫.*未独立报出年月/s);
      A.doesNotMatch(recorded, /发病|病情|治疗|应期|用药/);
      A.equal((await p.$$("#pastResult [data-slot]")).length, 9);
      A.equal(
        await p.$("#timing,#timingForm,#calendarReview,#guidePrint"),
        null
      );
      await fit();
      if (process.argv[3])
        await (
          await p.$("#pastCalendar")
        ).screenshot({ path: process.argv[3] + "/review" + width + ".png" });
      await set("#pastYear", "2003");
      A.match(await txt(), /癸未年.*年支未落西南，对宫相冲.*本年仅作同宫比照/s);
      A.match(await txt(), /盘面比照.*2003 癸未.*2004 甲申.*同在坤宫/s);
      A.doesNotMatch(await txt(), /04年|两年多|原例对读|W09|另记回访/);
      A.equal((await p.$$("#pastResult figure")).length, 1);
      await fit();
      await set("#pastYear", "2005");
      A.doesNotMatch(await txt(), /另记回访/);
      const rangeOption = '#pastUnit option[value="range"]';
      const range = async (from, to) => {
        A.ok(await p.$(rangeOption));
        await p.select("#pastUnit", "range");
        A.equal(await txt(), "");
        await set("#pastFrom", from);
        A.equal(await txt(), "");
        await set("#pastTo", to);
        return txt();
      };
      const pair = await range("2002", "2005");
      A.match(
        pair,
        /母亲取壬.*时干壬同宫.*2003 癸未、2004 甲申.*用户实务.*W09/s
      );
      A.doesNotMatch(
        pair,
        /2002 壬午|2005 乙酉|两年多|原例对读|本月跨节|发病|病情|治疗|应期/
      );
      A.equal((await p.$$("#pastResult figure")).length, 1);
      await fit();
      await p.emulateMediaType("print");
      A.equal(await p.$eval("#pastResult", e => e.getClientRects().length), 0);
      await p.emulateMediaType("screen");
      await set("#pastFrom", "2004");
      A.match(await txt(), /2004 甲申/);
      A.doesNotMatch(await txt(), /2003|癸未/);
      await set("#pastFrom", "2005");
      A.match(await txt(), /没有未年或申年/);
      await set("#pastFrom", "2006");
      A.match(await txt(), /起始立春年/);
      await set("#pastTo", "2007");
      A.match(await txt(), /已经结束/);
      await set("#pastTo", "200");
      A.equal(await txt(), "");
      await p.select("#pastUnit", "ago");
      await set("#pastAgo", "3");
      A.equal(await txt(), recorded);
      await set("#time", "2007-03-17T11:48:01");
      A.equal(await txt(), "");
      await open();
      await set("#pastYear", "2004");
      A.doesNotMatch(await txt(), /另记回访/);
      await set("#time", "2007-03-17T11:48");
      // W09 同盘女儿与母亲同干同宫，换人仍需清除并重新核对。
      await p.select("#target", "daughter");
      A.match(await p.$eval("#roles", e => e.textContent), /女儿在场/);
      A.equal(await txt(), "");
      await p.select("#targetHere", "");
      A.equal(await p.$("#pastCalendar"), null);
      await p.select("#targetHere", "away");
      A.equal(await txt(), "");
      await open();
      A.equal(await p.$(rangeOption), null);
      await set("#pastYear", "2004");
      A.match(await txt(), /女儿取壬.*年支申落西南/s);
      A.doesNotMatch(await txt(), /母亲|另记回访/);
      await p.select("#target", "mother");
      await p.select("#targetHere", "away");
      for (const minute of ["34", "39"]) {
        await set("#time", "2005-12-28T19:" + minute);
        A.equal(await txt(), "");
        await open();
        await set("#pastYear", "1997");
        A.match(
          await txt(),
          /母亲取庚.*丁丑年.*年支丑落东北，在别宫.*W14.*19:39.*地盘庚.*艮.*W21.*19:34/s
        );
        A.doesNotMatch(await txt(), /发病|病情|手术|治疗|应期|调理|用药/);
        A.match(await txt(), /1997 丁丑.*1998 戊寅.*同在艮宫.*仅作同宫比照/s);
        const caption = () =>
          p.$eval("#pastResult figcaption", e => e.textContent);
        const title =
          minute === "39"
            ? "丁丑年 · W14 19:39 记地盘取年"
            : "丁丑年 · W21 19:34 未记地盘取年步骤";
        A.equal(await caption(), title);
        const labels = n =>
          p.$eval(
            '#pastResult [data-slot="' + n + '"] .qf-note',
            e => e.textContent
          );
        A.match(await labels(9), /母亲原宫.*天盘庚/);
        A.match(await labels(8), /年支丑.*地盘庚/);
        await p.select("#pastUnit", "ago");
        await set("#pastAgo", "8");
        A.equal(await caption(), title);
        await p.select("#pastUnit", "year");
        await set("#pastYear", "1997");
        await fit();
        await set("#pastYear", "1998");
        A.match(
          await txt(),
          /戊寅年.*年支寅落东北，在别宫.*盘面比照.*1997 丁丑.*1998 戊寅.*天盘庚在离.*地盘庚在艮/s
        );
        A.doesNotMatch(await txt(), /W14|W21|原例对读|反馈|回应/);
        A.equal(await caption(), "戊寅年");
        A.doesNotMatch(await labels(8), /地盘庚/);
        A.equal((await p.$$("#pastResult figure")).length, 1);
        await fit();
        await set("#pastYear", "1985");
        A.doesNotMatch(await txt(), /W14|W21|盘面比照/);
        await set("#time", "2005-12-28T19:" + minute + ":01");
        await open();
        await set("#pastYear", "1997");
        A.equal(await caption(), "丁丑年");
        A.doesNotMatch(await txt(), /原例对读|W14|W21/);
      }
      A.equal(await p.$(rangeOption), null);
      // 女士面问，母亲与时干同艮逢空。转参随母亲，年支仍核原宫。
      await set("#time", "2018-01-16T20:00");
      for (const [presence, path] of [
        ["here", "母亲在场，艮八宫按近空参看震三宫"],
        ["away", "母亲不在场，艮八宫按远空参看乾六宫"],
      ]) {
        await p.select("#targetHere", presence);
        A.equal(await txt(), "");
        await open();
        await set("#pastYear", "2004");
        const year = await txt();
        A.ok(year.includes(path));
        A.match(year, /年支申落西南，对宫相冲/);
        const result = await range("2002", "2005");
        A.ok(result.includes(path));
        A.match(result, /仍按.*艮八宫.*2003 癸未、2004 甲申/s);
        for (const text of [year, result]) {
          A.equal((text.match(/参看/g) ?? []).length, 1);
          A.doesNotMatch(text, /时干从|另记回访|原例对读/);
        }
        const note = n =>
          p.$eval(
            '#pastResult [data-slot="' + n + '"] .qf-note',
            e => e.textContent
          );
        A.match(await note(8), /母亲原宫.*时干壬/);
        A.match(await note(2), /年支未.*年支申/);
        await fit();
      }
      await set("#time", "2018-01-18T00:00");
      await open();
      // 公历一月还在上一立春年，2017 尚不能算已结束。
      A.match(await range("2014", "2017"), /已经结束/);
      await set("#pastTo", "2016");
      A.match(await txt(), /时干丙异干同宫.*2015 乙未、2016 丙申/s);
      A.doesNotMatch(await txt(), /2003|2004|另记回访|两年多|近空|远空/);
      await fit();
      // 同一问时由面测切为遥测。旧宫的迟到点击既不能操作空盘，也不能换掉新宫。
      const oldCell = await p.$('.grid [data-palace="4"]');
      const lateClick = () => oldCell.evaluate(e => e.click());
      await p.click('input[name="presence"][value="away"]');
      A.equal(await p.$("#pastCalendar,.grid [data-palace]"), null);
      await lateClick();
      await p.select("#anchor", "female");
      A.equal(await p.$(rangeOption), null);
      await p.click('.grid [data-palace="7"]');
      await lateClick();
      A.equal(await p.$eval(".grid .current", e => e.dataset.palace), "7");
      A.match(await p.$eval("#palaceInfo", e => e.textContent), /^兑七宫/);
      await p.click('input[name="presence"][value="here"]');
      await p.select("#anchor", "female");
      A.equal(await txt(), "");
      await open();
      A.match(
        await range("2003", "2016"),
        /2003 癸未、2004 甲申、2015 乙未、2016 丙申/
      );
      await lateClick();
      A.deepEqual(errors, []);
      await p.click("#chaibu");
      A.equal(await p.$("#pastCalendar"), null);
      await p.click("#yinpan");
      await open();
      A.equal(await txt(), "");
      A.equal(await p.$eval("#pastFrom", e => e.value), "");
      await set("#time", "2018-01-04T20:00");
      await p.select("#anchor", "male");
      A.equal(await p.$(rangeOption), null);
      await p.select("#anchor", "female");
      await set("#time", "2005-02-04T01:43:00");
      A.equal(await p.$(rangeOption), null);
      await set("#time", "2005-02-04T01:43:01");
      await open();
      A.match(await range("2003", "2004"), /2003 癸未、2004 甲申/);
      await set("#time", "2005-02-04T01:43:00");
      A.equal(await p.$(rangeOption), null);
      A.equal(await txt(), "");
      await set("#time", "2005-12-28T19:35");
      await open();
      await set("#pastYear", "1997");
      A.doesNotMatch(await txt(), /W14|W21/);
      await set("#pastYear", "1998");
      A.doesNotMatch(await txt(), /W14|W21|盘面比照/);
      await set("#time", "2007-03-17T11:48");
      await open();
      await p.select("#pastUnit", "month");
      A.equal(await txt(), "");
      await set("#pastMonth", "2004-07");
      A.equal((await p.$$("#pastResult figure")).length, 2);
      A.match(
        await txt(),
        /年支申、月支未落西南，对宫相冲。年月同宫，只计一处/
      );
      A.doesNotMatch(
        await txt(),
        /发病|病情|手术|治疗|应期|推断|调理|用药|另记回访/
      );
      await fit();
      await p.emulateMediaType("print");
      A.equal(
        await p.$eval("#pastCalendar", n => getComputedStyle(n).display),
        "none"
      );
      await p.emulateMediaType("screen");
      const switchToJie = async () => {
        await p.select("#pastUnit", "jie");
        A.equal(await txt(), "");
        A.equal(await p.$eval("#pastJieYear", e => e.value), "");
        A.equal(await p.$eval("#pastJie", e => e.value), "");
        A.ok(await p.$eval("#pastJie", e => e.disabled));
      };
      const known = async (year, month) => {
        await set("#pastJieYear", year);
        A.equal(await txt(), "");
        A.equal(await p.$eval("#pastJie", e => e.value), "");
        await p.select("#pastJie", month);
      };
      await switchToJie();
      A.equal(await p.$eval("#pastMonth", e => e.value), "");
      await known("2004", "未");
      A.match(
        await txt(),
        /小暑 2004-07-07.*立秋 2004-08-07.*甲申年.*辛未月.*年支申、月支未.*对宫相冲/s
      );
      A.equal((await p.$$("#pastResult figure")).length, 1);
      A.doesNotMatch(
        await txt(),
        /发病|病情|手术|治疗|应期|推断|另记回访|两年多|原例对读/
      );
      await fit();
      await p.select("#pastJie", "丑");
      A.match(await txt(), /小寒 2005-01-05.*立春 2005-02-04.*甲申年.*丁丑月/s);
      await known("2007", "卯");
      A.match(await txt(), /已经结束/);
      A.equal(await p.$("#pastResult figure"), null);
      await p.select("#pastJie", "寅");
      A.match(await txt(), /立春 2007-02-04.*惊蛰 2007-03-06.*丁亥年.*壬寅月/s);
      await p.emulateMediaType("print");
      A.equal(await p.$eval("#pastResult", e => e.offsetWidth), 0);
      await p.emulateMediaType("screen");
      await set("#pastJieYear", "200");
      A.equal(await txt(), "");
      A.ok(await p.$eval("#pastJie", e => e.disabled));
      await known("2004", "未");
      await open();
      await p.waitForFunction(
        () => !document.querySelector("#pastResult").textContent
      );
      A.equal(await p.$eval("#pastJieYear", e => e.value), "");
      await open();
      await p.select("#pastUnit", "month");
      A.equal(await txt(), "");
      await set("#pastMonth", "2007-03");
      A.match(await txt(), /已经结束/);
      A.equal(await p.$("#pastResult figure"), null);
      await set("#pastMonth", "2004-02");
      A.match(await txt(), /癸未年.*甲申年/s);
      await open();
      await p.waitForFunction(
        () => !document.querySelector("#pastResult").textContent
      );
      A.equal(await p.$eval("#pastMonth", e => e.value), "");
      await open();
      await set("#pastMonth", "2004-07");
      await p.select("#target", "father");
      A.match(await p.$eval("#roles", e => e.textContent), /父亲在场/);
      A.equal(await txt(), "");
      await p.select("#targetHere", "");
      A.equal(await p.$("#pastCalendar"), null);
      A.match(await p.$eval("#error", e => e.textContent), /在场/);
      await p.select("#targetHere", "away");
      A.equal(await txt(), "");
      await open();
      await set("#pastYear", "2004");
      A.match(await txt(), /父亲取丁.*西北.*年支申落西南，在别宫/s);
      await p.select("#target", "son");
      await p.select("#targetHere", "away");
      await open();
      await set("#pastYear", "2004");
      A.match(
        await p.$eval("article .lead", e => e.textContent),
        /儿子由时干壬换取癸，原在离九宫。时干壬在艮八宫/
      );
      A.match(
        await txt(),
        /儿子取癸.*正南.*时干壬在艮八宫.*年支申落西南，在别宫/s
      );
      A.equal((await p.$$("#pastResult [data-slot][data-tone]")).length, 3);
      const cell = n =>
        p.$eval('#pastResult [data-slot="' + n + '"]', e => e.textContent);
      A.match(await cell(8), /迫.*时干壬/s);
      A.match(await cell(9), /儿子原宫/);
      A.doesNotMatch(await cell(9), /迫|时干壬/);
      await fit();
      await set("#time", "");
      A.equal(await p.$("#pastCalendar"), null);
      await set("#time", "2007-03-17T11:48");
      for (const method of ["zhirun", "chaibu"]) {
        await p.click("#" + method);
        A.equal(await p.$("#pastCalendar"), null);
      }
      await p.click("#yinpan");
      A.equal(await txt(), "");
      // W09 ¶2710–2733。本人按月干，不能只凭丁在坎就带入原例。
      await p.select("#target", "self");
      await p.click('[name="presence"][value="away"]+span');
      await set("#time", "2007-08-02T10:50:00");
      const checkYear = async () => {
        A.equal(await txt(), "");
        await open();
        await set("#pastYear", "2006");
        return txt();
      };
      const remote = await checkYear();
      A.match(
        remote,
        /求测人取丁.*戌落西北，在别宫.*月干复排.*丁在坎一.*丙在巽四.*去年.*未注明历法/s
      );
      A.doesNotMatch(remote, /对宫相冲|发病|手术|诊断|应期/);
      await fit();
      await p.select("#pastUnit", "ago");
      await set("#pastAgo", "1");
      A.equal(await txt(), remote);
      await set("#pastAgo", "2");
      A.doesNotMatch(await txt(), /2733/);
      await p.select("#pastUnit", "month");
      await set("#pastMonth", "2006-08");
      A.doesNotMatch(await txt(), /2733/);
      await set("#time", "2007-08-02T10:50:01");
      A.doesNotMatch(await checkYear(), /2733/);
      await set("#time", "2007-08-02T10:50");
      for (const relation of ["senior", "junior", "solo", "ordinary"]) {
        await p.select("#relation", relation);
        const answer = await checkYear();
        A.equal(answer.includes("2733"), relation === "ordinary");
      }
      await p.select("#anchor", "male");
      await p.select("#target", "daughter");
      await p.select("#targetHere", "away");
      const daughter = await checkYear();
      A.match(daughter, /女儿取丁.*正北/s);
      A.doesNotMatch(daughter, /2733/);
      await p.select("#target", "self");
      await p.click('[name="presence"][value="here"]+span');
      A.doesNotMatch(await checkYear(), /2733/);
      // 月末子时盘面相同，重新起问后可核的完整月份仍须按新时间判断。
      for (const [at, allowed] of [
        ["2007-03-31T23:59:59", false],
        ["2007-04-01T00:00:00", true],
        ["2007-03-31T23:59:59", false],
      ]) {
        await set("#time", at);
        A.equal(await txt(), "");
        await open();
        await p.select("#pastUnit", "month");
        A.equal(await p.$eval("#pastMonth", e => e.value), "");
        await set("#pastMonth", "2007-03");
        A.match(await txt(), allowed ? /本月跨节/ : /已经结束/);
        A.equal((await p.$$("#pastResult figure")).length, allowed ? 2 : 0);
      }
      await p.click("#job");
      A.equal(await p.$("#pastCalendar"), null);
      A.deepEqual(errors, []);
      console.log(
        width,
        "问母、问父、问子分宫及门迫归属、按年及按月、立春、已过时间、换题清空、打印和方法隔离通过"
      );
    }
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
