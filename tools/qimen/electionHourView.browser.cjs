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
    for (const width of [1280, 390, 320]) {
      await p.setViewport({ width, height: 930 });
      await p.goto(
        pathToFileURL(process.argv[2] || "dist/qimen/index.html").href
      );
      await p.click("#yinpan");
      await p.click("#money");
      await p.select("#moneyMode", "business");
      await p.click("#election > summary");
      await p.select("#electRange", "month");
      const month = v =>
        p.$eval(
          "#electMonth",
          (el, v) => {
            el.value = v;
            el.dispatchEvent(new Event("input", { bubbles: true }));
          },
          v
        );
      await month("2027-02");
      const results = await p.evaluate(() => {
        const q = s => document.querySelector(s),
          all = s => [...document.querySelectorAll(s)];
        const choose = (id, val) => {
          q(id).value = val;
          q(id).dispatchEvent(new Event("change", { bubbles: true }));
        };
        const fit = () => {
          for (const el of all(
            "#electOutput,#electMatches button,.elec-heading,.guide-times"
          ))
            if (el.scrollWidth > el.clientWidth + 1)
              throw Error(
                "择吉超宽 " +
                  el.tagName +
                  ":" +
                  el.scrollWidth +
                  "/" +
                  el.clientWidth
              );
        };
        const sheets = () =>
          all("#print-scroll > svg").map(
            svg =>
              svg.textContent.match(/六吉·..|[朱玄][雀武]慎用/)?.[0] || "缺注"
          );
        let printed, guide;
        window.print = () => {
          printed = sheets();
          guide = q("#print-scroll .guide-times")?.outerHTML;
        };
        const seen = {};
        for (const topic of ["work", "launch", "business"]) {
          choose("#electTopic", topic);
          q("#electRun").click();
          const hits = all("#electMatches button");
          if (!q("#electScope").textContent.includes("北京时间，不含结束时刻"))
            throw Error("月表缺少截止说明");
          const notes = hits.map(
            hit => hit.querySelector(".hour-good,.hour-warning").textContent
          );
          for (const style of ["landscape", "red", "fan"]) {
            choose("#electStyle", style);
            for (const [n, hit] of hits.entries()) {
              hit.click();
              fit();
              const note = notes[n],
                svg = q("#electDetail .scroll-sheet svg");
              if (
                q(".elec-heading .hour-good,.elec-heading .hour-warning")
                  .textContent !== note
              )
                throw Error("明细时神不一致");
              const label = [...svg.querySelectorAll("text")].find(el =>
                el.textContent.includes(note)
              );
              const box = label.getBBox();
              const [left, right] =
                style === "landscape"
                  ? [50, 940]
                  : style === "red"
                    ? [210, 990]
                    : [170, 1030];
              const date = [...svg.querySelectorAll("text")]
                .find(el => el.textContent.includes("不含结束时刻"))
                .getBBox();
              if (!date.width || date.x < left || date.x + date.width > right)
                throw Error(
                  "日期越界 " +
                    style +
                    " " +
                    JSON.stringify([date.x, date.width])
                );
              if (!box.width || box.x < left || box.x + box.width > right)
                throw Error(
                  "四柱越界 " + style + " " + JSON.stringify([box.x, box.width])
                );
              q("[data-print-scroll]").click();
              if (printed?.length !== 1 || printed[0] !== note)
                throw Error("单张时神不一致");
              printed = null;
            }
            q("#electPrint").click();
            if (JSON.stringify(notes) !== JSON.stringify(printed))
              throw Error("合印时神不一致");
            printed = null;
          }
          seen[topic] = notes;
        }
        choose("#electTopic", "guide");
        q("#electRun").click();
        fit();
        const table = q("#electOutput .guide-times").outerHTML;
        q("#guidePrint").click();
        if (!table || guide !== table || q("#print-scroll"))
          throw Error("指引印本未还原");
        seen.guide = all("#electOutput .guide-times small").map(
          el => el.textContent
        );
        return seen;
      });
      A.deepEqual(results, {
        work: ["六吉·金匮", "六吉·司命", "六吉·明堂", "六吉·青龙", "六吉·明堂"],
        launch: ["六吉·明堂"],
        business: ["六吉·玉堂", "六吉·玉堂"],
        guide: [
          "六吉·金匮",
          "六吉·司命",
          "六吉·明堂",
          "六吉·玉堂",
          "修造慎用",
          "六吉·青龙",
          "六吉·玉堂",
          "六吉·明堂",
          "修造慎用",
        ],
      });
      await month("2025-01");
      for (const topic of ["work", "guide"]) {
        await p.select("#electTopic", topic);
        await p.click("#electRun");
        const list = await p.$eval("#electOutput", e => e.textContent);
        A.doesNotMatch(list, /朱雀慎用|2025-01-01|1 月 1 日/);
        A.doesNotMatch(list, /2025-01-30|1 月 30 日/);
      }
      // 同日两段带不同提醒。并排时钟点齐顶，窄屏换行时下一段须在提醒下方。
      await month("2025-06");
      await p.click("#electRun");
      const [first, second] = await p.$$eval(
        "#electOutput .guide-times tbody tr",
        rows => {
          const row = rows.find(
            r => r.cells[0].textContent === "2025 年 6 月 4 日"
          );
          return [...row.querySelectorAll("td span")].map(el => {
            const { top, left, bottom } = el.getBoundingClientRect();
            return { top, left, bottom, text: el.textContent };
          });
        }
      );
      A.equal(first.text, "00:55–02:55 玄武慎用");
      A.equal(second.text, "02:55–04:55 六吉·司命");
      if (second.left > first.left) A.equal(first.top, second.top);
      else A.ok(second.top >= first.bottom);
      // 双位月日遇交节，最长的时段还要标秒。朱联的内沿为 198 和 1002。
      await month("1956-11");
      await p.select("#electTopic", "work");
      await p.click("#electRun");
      await p.$eval("#electMatches", list =>
        [...list.children]
          .find(
            el =>
              el.textContent.includes("1956-11-07") &&
              el.textContent.includes("16:55–18:26:01")
          )
          .click()
      );
      for (const [style, left, right] of [
        ["landscape", 50, 940],
        ["red", 210, 990],
        ["fan", 170, 1030],
      ]) {
        await p.select("#electStyle", style);
        const stamp = await p.$eval("#electDetail .scroll-sheet svg", svg => {
          const text = [...svg.querySelectorAll("text")].find(el =>
            el.textContent.includes("18:26:01")
          );
          const box = text.getBBox();
          return {
            text: text.textContent,
            left: box.x,
            right: box.x + box.width,
            label: svg.getAttribute("aria-label"),
          };
        });
        A.match(stamp.text, /北京时间 16:55 – 18:26:01（不含结束时刻）/);
        A.ok(stamp.label.includes(stamp.text));
        A.ok(
          stamp.left >= left &&
            stamp.right <= right &&
            stamp.right > stamp.left,
          style + JSON.stringify(stamp)
        );
      }
      // 卡片、明细、九宫图例和打印页共用干格主名。天地盘对照仍用原判式。
      await month("2027-07");
      await p.select("#electTopic", "work");
      await p.click("#electRun");
      await p.$eval("#electMatches", list =>
        [...list.children]
          .find(el => el.textContent.includes("2027-07-03"))
          .click()
      );
      for (const style of ["landscape", "red", "fan"]) {
        await p.select("#electStyle", style);
        const check = await p.evaluate(async () => {
          await document.fonts.ready;
          const names = [
            ...document.querySelectorAll(
              '#electMatches [aria-pressed="true"] .elect-pattern, #electDetail .elect-pattern'
            ),
          ].map(el => [
            el.firstChild.textContent.trim(),
            el.querySelector("small").textContent,
            parseFloat(getComputedStyle(el.querySelector("small")).fontSize) <
              parseFloat(getComputedStyle(el).fontSize),
          ]);
          const svg = document.querySelector("#electDetail .scroll-sheet svg");
          const group = svg.querySelector("[data-pattern]");
          const [a, b] = [...group.querySelectorAll("text")].map(t =>
            t.getBBox()
          );
          const purpose = svg.querySelector("[data-purpose]").getBBox();
          let same = false;
          window.print = () => {
            same = [
              ...document.querySelectorAll("#print-scroll svg [data-pattern]"),
            ].some(g => g.isEqualNode(group));
          };
          document.querySelector("#electPrint").click();
          return {
            names,
            same,
            separate: a.y + a.height <= b.y && b.y + b.height < purpose.y,
            left: b.x,
            right: b.x + b.width,
          };
        });
        A.deepEqual(
          check.names,
          Array(3).fill(["青龙转光", "· 三奇之灵（吉道清灵）", true])
        );
        A.ok(check.same && check.separate, style + JSON.stringify(check));
        const [min, max] = {
          landscape: [1150, 1500],
          red: [210, 990],
          fan: [805, 1145],
        }[style];
        A.ok(check.left >= min && check.right <= max);
      }
      A.deepEqual(errors, []);
      console.log(
        width,
        "三类三条、三版单印与合印、指引表两段时神及旧天刑撤回通过"
      );
    }
  } finally {
    await browser.close();
  }
})();
