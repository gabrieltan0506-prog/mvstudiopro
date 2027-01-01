const { launch } = require("puppeteer");
const { pathToFileURL } = require("node:url");
const A = require("node:assert/strict");

(async () => {
  const browser = await launch({
    headless: "shell",
    args: ["--disable-background-networking", "--disable-sync"],
  });
  try {
    const p = await browser.newPage(),
      errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.setOfflineMode(true);
    const value = s => p.$eval(s, e => e.value),
      text = s => p.$eval(s, e => e.textContent);
    const select = (s, v) => p.select("#" + s, v);
    const click = s => p.click("#" + s);
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 940 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.$eval("#time", el => {
        el.value = "2026-02-11T09:00";
        el.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await select("target", "son");
      let cases = 0;
      for (const method of ["yinpan", "chaibu", "zhirun"]) {
        await click(method);
        for (const topic of [
          "study",
          "job",
          "rank",
          "money",
          "goods",
          "space",
          "sport",
          "health",
          "love",
        ]) {
          await click(topic);
          for (const caller of ["here", "away"]) {
            await p.click("[name=presence][value=" + caller + "] + span");
            for (const target of ["away", "here"]) {
              await select("anchor", "female");
              await select("targetHere", target);
              const rel = target === "away" ? "peer" : "ordinary";
              await select("relation", rel);
              A.equal(
                await value("#targetHere"),
                target,
                method + topic + caller
              );
              A.equal(await text("#roles"), "");
              await select("anchor", "female");
              A.equal(await text("#targetHereLabel"), "儿子是否在场？");
              const roles = await text("#roles");
              A.ok(
                roles.includes(
                  (caller === "here" ? "面测" : "遥测") +
                    " · 儿子" +
                    (target === "here" ? "在场" : "不在场")
                ),
                roles || (await text("#error"))
              );
              A.ok(
                roles.includes(
                  caller === "here" ? "来问者在场" : "来问者不在场"
                ),
                roles
              );
              if (method === "yinpan" && caller === "here") {
                A.match(
                  roles,
                  target === "away"
                    ? /儿子（癸）.*远空.*坤二宫 → 坎一宫/
                    : /儿子（癸）.*近空.*坤二宫 → 巽四宫/
                );
                A.match(roles, /来问者在场（丙）.*近空.*离九宫 → 乾六宫/);
              }
              cases++;
            }
          }
        }
      }
      A.equal(cases, 108);
      await select("targetHere", "");
      await select("relation", "junior");
      await select("anchor", "male");
      A.equal(await value("#targetHere"), "");
      A.equal(await text("#roles"), "");
      await select("targetHere", "away");
      await select("target", "daughter");
      A.equal(await value("#targetHere"), "here");
      A.equal(await text("#targetHereLabel"), "女儿是否在场？");
      await select("targetHere", "away");
      await select("relation", "solo");
      A.equal(await value("#targetHere"), "here");
      await select("relation", "ordinary");
      await click("yinpan");
      await click("health");
      await select("target", "friendFemale");
      for (const wording of ["proxy", "absent", "about"]) {
        await select("friendMode", wording);
        await select("relation", "peer");
        await select("anchor", "female");
        A.equal(await value("#friendMode"), wording);
        A.ok(
          (await text("#roles")).includes(
            "平辈朋友（女）" + (wording === "about" ? "在场" : "不在场")
          )
        );
        await select("relation", "ordinary");
      }
      A.deepEqual(errors, []);
      console.log(
        width,
        cases,
        "三法九题分别确认来问者与所问者、换人、自占和朋友问法通过"
      );
    }
  } finally {
    await browser.close();
  }
})();
