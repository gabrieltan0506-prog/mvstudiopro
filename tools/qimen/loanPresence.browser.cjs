const { launch } = require("puppeteer");
const { pathToFileURL } = require("node:url");
const A = require("node:assert/strict");

// 合成时刻。个人四害及转宫只用于该人，借入仍以值符、值使原宫为准。
const samples = [
  [
    "2021-01-23T06:08",
    4,
    1,
    "值符和值使均不空",
    /辛.*离九宫逢空.*近空参看乾六宫/,
    /己.*兑七宫不空/,
    ["辛击刑", ""],
  ],
  [
    "2022-03-23T06:08",
    4,
    9,
    "值符和值使均不空",
    /乙.*坤二宫逢空.*近空参看巽四宫.*个人转入值符所在宫/,
    /癸.*艮八宫不空/,
    ["入墓", ""],
  ],
  [
    "2022-02-20T02:08",
    7,
    9,
    "值符和值使均不空",
    /甲随值符.*兑七宫不空/,
    /壬.*乾六宫逢空.*远空参看离九宫.*个人转入值使所在宫/,
    ["", "门迫"],
  ],
  [
    "2021-01-01T22:08",
    2,
    8,
    "仅值符落空",
    /己.*坤二宫逢空.*近空参看巽四宫/,
    /戊.*兑七宫逢空.*远空参看巽四宫/,
  ],
  [
    "2021-01-03T02:08",
    8,
    2,
    "仅值使落空",
    /辛.*坤二宫逢空.*近空参看巽四宫/,
    /戊.*巽四宫不空/,
  ],
  [
    "2021-01-06T20:08",
    2,
    2,
    "值符和值使均空",
    /甲随值符.*坤二宫逢空.*近空参看巽四宫/,
    /己.*坤二宫逢空.*远空参看坎一宫/,
  ],
  [
    "2021-01-02T08:08",
    2,
    7,
    "值符和值使均空",
    /庚.*震三宫不空/,
    /戊.*艮八宫不空/,
  ],
];
const palaces = [
  "",
  "坎一",
  "坤二",
  "震三",
  "巽四",
  "",
  "乾六",
  "兑七",
  "艮八",
  "离九",
];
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
    await p.setOfflineMode(true);
    const time = v =>
      p.$eval(
        "#time",
        (n, v) => {
          n.value = v;
          n.dispatchEvent(new Event("input", { bubbles: true }));
        },
        v
      );
    const text = s => p.$eval(s, n => n.textContent);
    const face = here =>
      p.click("input[name=presence][value=" + (here ? "here" : "away") + "]");
    const check = async (s, expected) =>
      A.ok((await text(s)).includes(expected), s + " 应含 " + expected);
    const party = async (child, role, n) => {
      const btn = "#loanReview button:" + child + "-child";
      await check(btn, role + " · " + palaces[n] + "宫");
      await check(
        '.lead > .review-board [data-slot="' + n + '"] .qf-note',
        role.split(" · ")[0]
      );
      await p.click(btn);
      await check("#palaceInfo", palaces[n] + "宫");
    };
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 930 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.click("#yinpan");
      await p.click("#money");
      await p.select("#moneyMode", "loan");
      for (const [at, lender, borrower, vacancy, near, far, harms] of samples) {
        await time(at);
        let initial;
        for (const here of [true, false]) {
          await face(here);
          await check("#clientRole", here ? "求测人 · 日干" : "求测人 · 月干");
          await check("#readerRole", here ? "预测师 · 月干" : "预测师 · 日干");
          const line = await text("article > section #loanRoles");
          A.match(line, here ? /面测.*求测人在场/ : /遥测.*求测人不在场/);
          A.match(line, here ? near : far, at);
          A.ok(line.includes(vacancy), at);
          A.equal(line.includes("符使同宫"), lender === borrower, at);
          const route = await text('#roles [data-route="focus"]');
          const markers = /[坎坤震巽乾兑艮离][一二三四六七八九]宫/g;
          A.deepEqual(route.match(markers), line.match(markers), at);
          A.deepEqual(route.match(/近空|远空/g), line.match(/近空|远空/g), at);
          A.equal(line.includes("宫逢空"), route.includes("逢空，"), at);
          const detail = await text(".lead > p");
          if (harms) {
            const mark = harms[here ? 0 : 1];
            const card = await text("article .row b");
            if (mark) A.ok(card.includes(mark), at);
            else A.doesNotMatch(card, /击刑|入墓|门迫|空亡/, at);
            A.doesNotMatch(detail, /击刑|入墓|门迫|落空/, at);
          }
          if (here) initial = detail;
          else A.equal(detail, initial, at);
          await party("first", "出借方 · 值符", lender);
          await party("last", "借款方 · 值使", borrower);
          A.equal(await text("#loanRoles"), line);
          A.equal(await p.$("#timing"), null);
          A.ok(
            await p.$eval(
              "#loanRoles",
              n => n.offsetWidth > 0 && n.scrollWidth <= n.clientWidth + 1
            )
          );
        }
      }
      await time("2027-01-08T08:00");
      const panel = "#loanComparison";
      await check(panel + " summary", "值符坤二宫");
      A.match(
        await text(".lead > p"),
        /值符临悖格.*丙加地盘值符.*天盘值符加丙/
      );
      // 格名与出处均归到悖格。借入查值符原宫，股票对照查全盘。
      await p.click("#patternBook summary");
      await p.waitForSelector("#patternItems .pattern-item", { visible: true });
      const search = value =>
        p.$eval(
          "#patternQuery",
          (n, value) => {
            n.value = value;
            n.dispatchEvent(new Event("input", { bubbles: true }));
          },
          value
        );
      const jump = '#patternLocate button[aria-controls="loanComparison"]';
      const locate = () => text("#patternLocate");
      await search("W27 第 1267 段");
      const oldJump = await p.$(jump);
      A.ok(oldJump);
      for (const q of [
        "W27 ¶1952",
        "W27 第1956段",
        "W27 ¶1264–1268、¶1952、¶1956",
        "悖格",
        "背格",
        "貝格",
        "贝格",
        "背格(原字)",
      ]) {
        await search(q);
        A.equal((await p.$$("#patternItems .pattern-item")).length, 1);
        A.equal(await text("#patternItems b"), "悖格");
        A.equal(await p.$("#patternLocate select"), null);
        A.ok(await p.$(jump));
        A.equal((await p.$$("[data-stock-patterns] p")).length, 6);
        A.ok(await p.$('#patternLocate [data-tone][data-slot="2"]'));
        A.match(await locate(), /本次借入只核值符所在的坤二宫，该宫见悖格/);
      }
      await oldJump.evaluate(n => n.click());
      A.equal(await p.$eval(panel, n => n.open), false);
      await search("W27 ¶1264–126");
      A.equal(await p.$(jump), null);
      A.equal(await p.$("#patternItems .pattern-item"), null);
      await search("悖格");
      const previous = await p.$(jump);
      A.ok(previous);
      await p.click(jump);
      A.ok(
        await p.$eval(
          panel,
          n => n.open && n.querySelector("summary") === document.activeElement
        )
      );
      const rows = () =>
        p.$$eval("#loanComparison li", ns => ns.map(n => n.innerText));
      const first = await rows();
      A.equal(first.length, 6);
      A.match(first[0], /丙加符.*天寄.*地盘旬首壬/);
      A.match(first[1], /符加丙.*天盘值符.*地寄丙/);
      A.match(first[2], /丙加丙.*天寄.*地寄/);
      A.match(await text(panel), /用户实务.*W27.*1956.*1267.*悖格校读/s);
      await p.select("#loanDirection", "9");
      A.deepEqual(await rows(), first);
      A.ok(await p.$eval(panel, e => e.scrollWidth <= e.clientWidth + 1));
      await time("2030-01-01T16:00");
      await previous.evaluate(n => n.click());
      A.ok(await p.$eval(panel, n => !n.open));
      await p.click(jump);
      A.match((await rows())[3], /丙加癸.*未见/);
      A.doesNotMatch(await text(panel), /离九宫|地寄丙|批核成功/);
      await time("2020-03-18T04:00");
      A.match(await text(".lead > p"), /待审定.*值符临悖格.*丙加时干戊/);
      A.match(await text(panel + " summary"), /均未见/);
      A.match(await locate(), /巽四宫，该宫见悖格/);
      await time("2020-01-04T02:00");
      A.doesNotMatch(await text(".lead > p"), /值符临悖格/);
      A.match(await text(panel + " summary"), /庚加己/);
      A.match(await locate(), /坎一宫，该宫未见悖格/);
      A.doesNotMatch(await locate(), /其他宫的悖格/);
      await time("2020-01-01T00:00");
      A.ok(await p.$('#patternLocate [data-tone][data-slot="3"]'));
      A.match(
        await locate(),
        /离九宫，该宫未见悖格。其他宫的悖格不计入借入判断/
      );
      A.doesNotMatch(await text(".lead > p"), /值符临悖格/);
      // 在场的儿子和遥测来问者分开取用，切回本人不残留亲属。
      await time("2023-01-02T20:08");
      await p.select("#target", "son");
      A.equal(await p.$("#loanRoles"), null);
      await p.select("#anchor", "female");
      await p.select("#targetHere", "here");
      A.match(
        await text("#loanRoles"),
        /遥测.*儿子在场.*丁落坤二宫逢空.*近空参看巽四宫.*仅值使落空/
      );
      A.match(
        await text('#roles [data-route="client"]'),
        /来问者不在场.*壬.*远空.*离九宫 → 震三宫/
      );
      await p.select("#target", "self");
      A.match(
        await text("#loanRoles"),
        /求测人不在场.*壬落离九宫逢空.*远空参看震三宫.*仅值使落空/
      );
      for (const mode of ["chaibu", "zhirun"]) {
        await p.click("#" + mode);
        A.equal(await p.$(jump), null);
        A.equal(await p.$("#loanRoles,#loanReview,#loanComparison"), null);
      }
      await p.click("#yinpan");
      await p.select("#moneyMode", "repayment");
      A.doesNotMatch(await locate(), /本次借入只核/);
      A.equal(await p.$(jump), null);
      A.equal(await p.$("#loanRoles,#loanReview,#loanComparison"), null);
      await p.select("#moneyMode", "loan");
      A.ok(await p.$("#loanRoles"));
      A.ok(await p.$(jump));
      await p.click("#lifeMode");
      A.equal(await p.$(jump), null);
      A.equal(
        await p.$("#roles [data-route],#loanRoles,#loanReview,#loanComparison"),
        null
      );
      A.deepEqual(errors, []);
      console.log(width, "借入面遥、个人与符使原宫、母子分读及切换通过");
    }
  } finally {
    await browser.close();
  }
})();
