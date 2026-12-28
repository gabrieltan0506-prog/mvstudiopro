const { launch } = require("puppeteer"),
  A = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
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
    const text = s => p.$eval(s, e => e.textContent),
      value = s => p.$eval(s, e => e.value);
    const home = "#householder",
      partner = "[name=partner]:checked",
      aux = "#auxVal";
    const absent = async () => {
      A.equal(await value(partner), "away");
      A.equal(await value(home), "");
      A.equal(await value(aux), "");
      A.doesNotMatch(await text("#roles"), /姐姐代开口/);
      A.match(await text("article .lead"), /伴侣不在场/);
      A.match(
        await text("article"),
        /伴侣（当事人原干的合干）取辛，落巽四宫。.*按远空转到坤二宫/
      );
    };
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 940 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.click("#yinpan");
      await set("#time", "2005-12-08T16:00");
      await p.click("#auxBox > summary");
      for (const [topic, id, client, other] of [
        ["money", "husband", "丈夫", "妻子"],
        ["rank", "wife", "妻子", "丈夫"],
      ]) {
        await p.click("#" + topic);
        await p.select(home, id);
        await set(aux, "甲子");
        A.ok((await text("#auxWho")).includes(client));
        await p.click("#love");
        A.equal(await value(partner), "here");
        A.equal(await value(home), id);
        A.equal(await value(aux), "甲子");
        A.ok(
          (await text("#roles")).includes(
            "姐姐代开口，" + client + "主事，问" + client
          )
        );
        A.match(await text("article .lead"), /伴侣在场/);
        A.ok(
          (await text("article")).includes(
            other + "（当事人原干的合干）取辛，落巽四宫。"
          )
        );
        A.match(await text("article"), /按近空转到兑七宫/);
        await p.select("#timingRole", "1");
        A.equal(await text("#timingRole option:checked"), other + " · 巽四宫");
        A.match(await text("#timingResult"), /填实 辰、巳/);
        await p.select("#timingDirection", "past");
        await p.click("[name=partner][value=away] + span");
        await absent();
        A.equal(await value("#timingRole"), "0");
        A.equal(await value("#timingDirection"), "future");
        await p.click("#job");
        await p.click("#love");
        await absent();
      }
      // 问时暂缺时保留明确的上门选择，补时后再起盘。
      await p.click("#goods");
      await p.select(home, "wife");
      await set("#time", "");
      await p.click("#love");
      A.match(await text("#error"), /请填完整的北京时间/);
      A.equal(await p.$("article"), null);
      await set("#time", "2005-12-08T16:00");
      A.equal(await value(home), "wife");
      A.equal(await value(partner), "here");
      await p.click("[name=partner][value=away] + span");
      await absent();

      // 进入感情前撤销上门主事者或换法，不把早先的夫妻在场带入一般问事。
      for (const action of ["clear", "method", "target", "remote"]) {
        await p.click("#job");
        await p.select(home, "wife");
        await set(aux, "甲子");
        if (action === "clear") await p.select(home, "");
        if (action === "method") {
          await p.click("#chaibu");
          await p.click("#yinpan");
        }
        if (action === "target") {
          await p.select("#target", "spouse");
          await p.select("#target", "self");
        }
        if (action === "remote") {
          await p.click("[name=presence][value=away] + span");
          await p.click("[name=presence][value=here] + span");
        }
        await p.click("#love");
        await absent();
      }
      await p.click("#money");
      await p.select("#target", "spouse");
      await p.select("#targetHere", "here");
      await p.select(home, "wife");
      await set(aux, "庚午");
      await p.click("#love");
      A.equal(await p.$eval("#partner", e => e.hidden), true);
      A.equal(await value(partner), "away");
      A.equal(await value(aux), "庚午");
      A.match(await text("#roles"), /妻子主事，问丈夫.*近空.*巽四宫.*兑七宫/);
      await p.select("#target", "self");
      await absent();
      A.deepEqual(errors, []);
      console.log(
        width,
        "本人同场切题保留上门主事者，近远空及应期原宫、撤销、换法、离场和配偶代问通过"
      );
    }
  } finally {
    await b.close();
  }
})();
