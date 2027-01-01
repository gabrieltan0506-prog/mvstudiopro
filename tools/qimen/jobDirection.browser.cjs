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
    const at = t =>
      p.$eval(
        "#time",
        (input, t) => {
          input.value = t;
          input.dispatchEvent(new Event("input", { bubbles: true }));
        },
        t
      );
    const text = s => p.$eval(s, e => e.textContent);
    const note = async () => {
      const parts = await p.$$eval("#timingResult .when-analysis p", nodes =>
        nodes.map(n => n.textContent).filter(s => s.startsWith("求职地利 ·"))
      );
      A.equal(parts.length, 1);
      A.doesNotMatch(parts[0], /吉方|首选|录用日期|undefined/);
      A.ok(
        await p.$eval("#timingResult", e => e.scrollWidth <= e.clientWidth + 1)
      );
      return parts[0];
    };
    const role = () => text('#roles [data-route="focus"]');
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 920 });
      await p.goto(pathToFileURL(process.argv[2]).href);
      await p.click("#yinpan");
      await p.click("#job");
      await at("2026-04-09T09:27");
      A.match(await note(), /兑七宫对应正西.*原宫未见四害/);
      await at("2026-04-10T13:27");
      A.match(await note(), /兑七宫对应正西.*门迫.*不直接取该方/);
      await p.click("[name=presence][value=away]");
      A.match(await note(), /离九宫对应正南.*原宫未见四害/);
      await p.click("[name=presence][value=here]");
      await at("2007-07-07T16:14");
      await p.select("#target", "son");
      await p.select("#anchor", "female");
      await p.select("#targetHere", "here");
      A.match(await role(), /近空.*震三宫/);
      const home = await note();
      A.match(home, /艮八宫对应东北.*空亡.*正北、正南、正西/);
      await p.select("#timingDirection", "past");
      A.equal(await note(), home);
      await p.select("#targetHere", "away");
      A.match(await role(), /远空.*乾六宫/);
      A.equal(await note(), home);
      await p.select("#industry", "finance");
      A.equal(await note(), home);
      await p.click("#timingResult .when-period");
      A.match(await text("#palaceInfo h3"), /艮八/);
      await p.select("#target", "mother");
      await p.select("#targetHere", "away");
      A.match(await note(), /巽四宫对应东南.*壬击刑/);
      for (const other of ["chaibu", "zhirun", "yinpan"]) {
        await p.click("#" + other);
        if (other !== "yinpan") A.doesNotMatch(await text("main"), /求职地利/);
      }
      await p.click("#rank");
      A.doesNotMatch(await text("main"), /求职地利/);
      console.log(width, "求职原宫、换人换题、近远空、转宫与行业隔离通过");
    }
    A.deepEqual(errors, []);
  } finally {
    await b.close();
  }
})();
