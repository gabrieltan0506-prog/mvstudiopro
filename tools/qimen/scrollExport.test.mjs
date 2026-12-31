import A from "node:assert/strict";
import { readFileSync } from "node:fs";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { launch } from "puppeteer";
import { electionCalendar } from "./election.mjs";
import { activities } from "./electionItems.mjs";
import { electionView } from "./electionView.mjs";

// 浏览器打印中断可直接重试。重新查询会建立新册，旧按钮不得再出图。
async function checkPrintRetry(page) {
  await page.$eval("#electMonth", el => {
    el.value = "2027-02";
    el.dispatchEvent(new Event("input"));
  });
  for (const topic of ["work", "guide"]) {
    await page.select("#electTopic", topic);
    await page.click("#electRun");
    const batch = topic === "work";
    if (batch) {
      await page.select("#electStyle", "fan");
      await page.select("#sheetStyle", "red");
      await page.click("#electMatches button:nth-child(2)");
      await page.select("#sheetStyle", "landscape");
    }
    const result = await page.$eval(
      batch ? "#electPrint" : "#guidePrint",
      button => {
        const title = document.title;
        const error = document.querySelector("#electError");
        const clean = () =>
          !document.querySelector("#print-scroll") && document.title === title;
        const attempts = [],
          titles = [];
        let content;
        window.print = () => {
          const sheet = document.querySelector("#print-scroll");
          titles.push(document.title);
          attempts.push(sheet.innerHTML);
          content = [...sheet.children].map(el =>
            el.matches("svg")
              ? el.dataset.format || "landscape"
              : el.textContent
          );
          if (attempts.length === 1) throw Error("模拟打印中断");
        };
        button.click();
        const failed = clean() && error.textContent;
        button.click();
        const retried = clean() && !error.textContent;
        document.querySelector("#electRun").click();
        button.click();
        return {
          failed,
          retried,
          titles,
          same: attempts.length === 2 && attempts[0] === attempts[1],
          reset: document.querySelector("#resetSheets")?.hidden,
          content,
        };
      }
    );
    A.match(result.failed, /直接重试.*重新查询/);
    A.ok(result.retried && result.same);
    if (batch) {
      A.match(result.failed, /重新查询会重置配版/);
      A.ok(result.reset);
      A.match(result.titles[0], /逐张配版-联横扇/);
      A.equal(result.titles[0], result.titles[1]);
      A.deepEqual(result.content.slice(0, 3), ["red", "landscape", "fan"]);
    } else {
      A.doesNotMatch(result.failed, /配版/);
      A.match(result.content[0], /2027 年 2 月/);
      A.match(result.content[0], /北京时间，不含结束时刻/);
      const title =
        "吉日吉时-首段2027-02-01_1855-2055-末段2027-02-24_0055-0255";
      A.deepEqual(result.titles, [title, title]);
    }
  }
}

// 小寒切开同一时辰。月柱不同，但日期、时柱、方位和横批均相同。
async function checkSplitNames(browser) {
  const app = await build({
    entryPoints: [fileURLToPath(new URL("./ui.mjs", import.meta.url))],
    bundle: true,
    write: false,
  });
  const page = await browser.newPage();
  await page.setOfflineMode(true);
  const html = readFileSync(new URL("./shell.html", import.meta.url), "utf8");
  await page.setContent(
    html.replace("APP_HERE", () => app.outputFiles[0].text)
  );
  await page.click("#election summary");
  await page.select("#electRange", "month");
  await page.select("#electTopic", "work");
  await page.$eval("#electMonth", el => {
    el.value = "2006-03";
    el.dispatchEvent(new Event("input"));
  });
  await page.click("#electRun");
  const hits = await page.$$('#electMatches button[data-row="5"]');
  A.equal(hits.length, 2);
  const names = new Set();
  for (const [i, [range, month, ready]] of [
    ["0055-012839", "庚寅", "00:25"],
    ["0129-0255", "辛卯", "00:59"],
  ].entries()) {
    await hits[i].click();
    const result = await page.evaluate(async () => {
      let image, title;
      HTMLAnchorElement.prototype.click = function () {
        image = this.download;
      };
      window.print = () => {
        title = document.title;
      };
      await document.querySelector("[data-save-scroll]").onclick();
      document.querySelector("[data-print-scroll]").click();
      const svg = document.querySelector("#electDetail .scroll-sheet svg");
      return {
        image,
        title,
        heading: svg.dataset.scrollTitle,
        label: svg.getAttribute("aria-label"),
        text: svg.textContent.replace(/\s/g, ""),
        route: svg.querySelector("[data-departure]").textContent,
      };
    });
    A.equal(result.heading, "春雷启户-长风送帆");
    A.ok(result.label.includes(i === 0 ? "01:28:39" : "02:55"));
    A.ok(result.text.includes("丙戌年" + month + "月甲午日乙丑时"));
    A.ok(result.route.includes(ready + " 到目的地西南侧"));
    A.equal(
      result.title,
      result.heading +
        "-2006-03-06-乙丑时-" +
        range +
        "-东北开门-宜安排下属工作"
    );
    names.add(result.image);
    A.equal(result.image, result.title + ".png");
  }
  A.equal(names.size, 2);
  const failure = await page.evaluate(async () => {
    const save = document.querySelector("[data-save-scroll]");
    const print = document.querySelector("[data-print-scroll]");
    const message = () => document.querySelector(".scroll-status").textContent;
    const title = document.title;
    let url;
    HTMLAnchorElement.prototype.click = function () {
      url = this.href;
      throw Error("模拟下载中断");
    };
    await save.onclick();
    const download = message();
    const released =
      !!url &&
      (await fetch(url).then(
        () => false,
        () => true
      ));
    window.print = () => {
      throw Error("模拟打印中断");
    };
    print.click();
    const single = message();
    const clean =
      !document.querySelector("#print-scroll") && document.title === title;
    document.querySelector("#electPrint").click();
    const batch = document.querySelector("#electError").textContent;
    window.print = () => {};
    print.click();
    return { download, released, single, batch, clean, retried: message() };
  });
  A.match(failure.download, /图片未能导出/);
  A.match(failure.single, /单张未能打印/);
  A.match(failure.batch, /合册未能打印/);
  A.ok(failure.released && failure.clean);
  A.equal(failure.retried, "");
  await page.select("#electStyle", "fan");
  A.equal(await page.$eval("#electError", e => e.textContent), "");
  // 同日同时同方，工作和开店不能重名。编码期间若改用途，旧回调不得继续下载。
  await page.$eval("#electMonth", el => {
    el.value = "2027-01";
    el.dispatchEvent(new Event("input"));
  });
  await page.click("#electRun");
  const switched = await page.evaluate(async () => {
    const $ = s => document.querySelector(s);
    const images = [],
      printed = [];
    HTMLAnchorElement.prototype.click = function () {
      images.push(this.download);
    };
    window.print = () => printed.push(document.title);
    const save = () => $("[data-save-scroll]").onclick();
    const print = () => $("[data-print-scroll]").click();
    await save();
    print();
    const encode = HTMLCanvasElement.prototype.toBlob;
    const encoded = new Promise(resolve => {
      HTMLCanvasElement.prototype.toBlob = function (done, type) {
        encode.call(this, blob => resolve(() => done(blob)), type);
      };
    });
    const pending = save();
    const finish = await encoded;
    HTMLCanvasElement.prototype.toBlob = encode;
    $("#electTopic").value = "launch";
    $("#electTopic").dispatchEvent(new Event("change"));
    $("#electRun").click();
    finish();
    await pending;
    await save();
    print();
    return { images, printed };
  });
  A.match(switched.printed[0], /2027-01-25.*正北开门-宜安排下属工作/);
  A.match(switched.printed[1], /2027-01-25.*正北开门-宜开店营业/);
  A.deepEqual(
    switched.images,
    switched.printed.map(s => s + ".png")
  );
  await checkPrintRetry(page);
  await checkRouteNames(page);
  await checkGuideNames(page);
  // 按日查询同一时辰，问时仅差一秒便可能少一个可用整分。
  await page.select("#electTopic", "work");
  for (const [time, stamp] of [
    ["17:56:01", "1757-182601"],
    ["18:26:01", "1827-1855"],
    ["18:27:00", "1827-1855"],
    ["18:27:01", "1828-1855"],
  ]) {
    const title = await page.evaluate(time => {
      const when = document.querySelector("#time");
      when.value = "1956-11-07T" + time;
      when.dispatchEvent(new Event("input", { bubbles: true }));
      document.querySelector("#electRun").click();
      let result;
      window.print = () => (result = document.title);
      document.querySelector("#electPrint").click();
      return result;
    }, time);
    A.ok(title.includes("首段1956-11-07_" + stamp + "-"), title);
  }
  await page.close();
  console.log("惊蛰同宫两段的高清图及单张打印题名各自带起止时分");
}

// 立冬交节后不再保留旧段。题名只取表中时段，不写最初发问的秒数。
async function checkGuideNames(page) {
  await page.select("#electRange", "days");
  await page.select("#electTopic", "guide");
  await page.$eval("#electDays", el => {
    el.value = "1";
    el.dispatchEvent(new Event("input"));
  });
  for (const [time, label] of [
    [
      "1956-11-07T17:56:01",
      "首段1956-11-07_1757-182601-末段1956-11-07_1827-1855",
    ],
    ["1956-11-07T18:26:01", "1956-11-07_1827-1855"],
    ["2047-02-04T05:47:49", null],
  ]) {
    const printed = await page.evaluate(time => {
      const when = document.querySelector("#time");
      when.value = time;
      when.dispatchEvent(new Event("input", { bubbles: true }));
      document.querySelector("#electRun").click();
      let title;
      window.print = () => {
        title = document.title;
      };
      const button = document.querySelector("#guidePrint");
      if (!button) return document.querySelector("#electOutput").textContent;
      button.click();
      return title;
    }, time);
    A.equal(
      printed,
      label ? "吉日吉时-" + label : "这段时间暂无可列的吉日吉时"
    );
  }
}

// 春分前后两张图都须提前到场，工作册另有一张须预留路程。相同提示只入册名一次。
async function checkRouteNames(page) {
  for (const [time, topic, suffix] of [
    ["2035-04-20T12:24:59", "business", ""],
    ["2035-04-20T13:47:59", "business", "-转向须提前-转向请预留路程"],
    ["2042-02-18T20:24:59", "business", null],
    ["2042-02-18T20:54:59", "business", null],
    ["2068-03-20T02:47:29", "launch", "-转向须提前"],
    ["2068-03-20T02:47:29", "work", "-转向须提前-转向请预留路程"],
  ]) {
    await page.$eval(
      "#time",
      (el, v) => {
        el.value = v;
        el.dispatchEvent(new Event("input", { bubbles: true }));
      },
      time
    );
    await page.select("#electRange", "days");
    await page.select("#electTopic", topic);
    await page.$eval("#electDays", el => {
      el.value = "1";
      el.dispatchEvent(new Event("input"));
    });
    await page.click("#electRun");
    if (suffix === null) {
      A.equal(await page.$("[data-save-scroll],[data-print-scroll]"), null);
      A.ok(await page.$eval("#electPrint", e => e.hidden));
      continue;
    }
    await page.select("#electStyle", "fan");
    const result = await page.evaluate(async () => {
      const titles = [];
      HTMLAnchorElement.prototype.click = function () {
        titles.push(this.download);
      };
      window.print = () => titles.push(document.title);
      await document.querySelector("[data-save-scroll]").onclick();
      document.querySelector("[data-print-scroll]").click();
      document.querySelector("#electPrint").click();
      return titles;
    });
    const [file, title, book] = result;
    A.equal(file, title + ".png");
    if (suffix) A.ok(title.endsWith("-转向须提前-青花折扇"));
    else A.doesNotMatch(title, /转向/);
    A.ok(book.endsWith("吉时吉方" + suffix + "-青花折扇"), book);
  }
}

const bundle = await build({
  entryPoints: [fileURLToPath(new URL("./scrollExport.mjs", import.meta.url))],
  bundle: true,
  format: "esm",
  write: false,
});
const moduleUrl =
  "data:text/javascript;charset=utf-8," +
  encodeURIComponent(bundle.outputFiles[0].text);
const style = readFileSync(
  new URL("./shell.html", import.meta.url),
  "utf8"
).match(/<style>[\s\S]*?<\/style>/)[0];
const browser = await launch({
  headless: "shell",
  args: ["--disable-background-networking"],
});
try {
  await checkSplitNames(browser);
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(String(e)));
  page.on("request", r => {
    if (/^https?:/.test(r.url())) errors.push(r.url());
  });
  await page.setOfflineMode(true);

  for (const [layout, tag, width, height] of [
    ["landscape", "", 3564, 2520],
    ["red", "-朱联金门", 2520, 3564],
    ["fan", "-青花折扇", 2520, 3564],
  ]) {
    await page.setContent(
      "<!doctype html><title>奇门研习</title><main></main>"
    );
    const vertical = layout !== "landscape";
    const entries = [];
    for (const [time, originalTitle, route] of [
      [
        "2026-12-28T12:55",
        "奇门开泰-万象呈祥",
        "12:25 到目的地西南侧，停约 30 分钟再往东北",
      ],
      [
        "2027-02-01T18:55",
        "云归远岫-大地安宁",
        "18:25 到目的地东侧，停约 30 分钟再往正西",
      ],
      [
        "2027-06-29T04:55",
        "天心布暖-紫气新生",
        "04:25 到目的地北侧，停约 30 分钟再往正南",
      ],
      [
        "2027-07-03T16:55",
        "星河入梦-静水流深",
        "16:25 到目的地东侧，停约 30 分钟再往正西",
      ],
    ]) {
      const row = electionCalendar(time, 1).rows[0],
        period = row.periods[0];
      const item = period.check[0] ?? period.reviewed[0],
        cell = period.board.cells[item.n];
      const title =
        layout === "fan" && cell.door === "开"
          ? "一扇春光-万里前程"
          : originalTitle;
      const purpose = "宜" + activities(period, item);
      entries.push({
        row,
        index: period.check.indexOf(item),
        title,
        route,
        purpose,
        details: ["天盘" + cell.god, "地盘" + cell.earthGod, item.pattern],
      });
      const suffix = [
        row.date,
        period.hour + "时",
        item.direction + cell.door + "门",
      ].join("-");
      const result = await page.evaluate(
        async (url, html, name) => {
          const { bindScrollExport } = await import(url);
          const root = document.querySelector("main");
          root.innerHTML = html;
          bindScrollExport(root, name);
          const svg = root.querySelector(".scroll-sheet svg"),
            save = root.querySelector("[data-save-scroll]"),
            print = root.querySelector("[data-print-scroll]");
          const result = {
            label: svg.getAttribute("aria-label"),
            departure: svg.querySelector("[data-departure]").textContent,
            downloads: 0,
          };
          // 只截住浏览器的落盘和打印对话框，SVG 解码、画布及 PNG 编码走实际导出。
          HTMLAnchorElement.prototype.click = function () {
            result.downloads++;
            result.filename = this.download;
            result.href = this.href;
          };
          window.print = () => {
            result.printed = document.title;
            result.same = document
              .querySelector("#print-scroll svg")
              .isEqualNode(svg);
          };
          await document.fonts.ready;
          result.purpose = [...svg.querySelectorAll("[data-purpose] text")].map(
            t => {
              const { x, y, width, height } = t.getBBox();
              return {
                content: t.textContent,
                size: Number(t.getAttribute("font-size")),
                x,
                y,
                width,
                height,
              };
            }
          );
          // 横卷的山脊不能穿过宜事文字，包括休门合列时的第二行。
          const ink = svg.querySelector("[data-purpose]").getBBox();
          const ridges = [...svg.querySelectorAll(":scope > polygon")];
          result.ridgeTop = Math.min(
            ...ridges.flatMap(r =>
              [...r.points]
                .filter(p => p.x >= ink.x - 4 && p.x <= ink.x + ink.width + 4)
                .map(p => p.y)
            )
          );
          result.routeTop = svg
            .querySelector("[data-departure] text")
            .getBBox().y;
          result.palaces = svg.querySelectorAll("[data-palace]").length;
          result.rim = svg.querySelectorAll("[data-rim]").length;
          result.ids = svg.querySelectorAll("[id]").length;
          result.broken = !!svg.outerHTML.match(/NaN|undefined/);
          print.click();
          result.clean = !document.querySelector("#print-scroll");
          result.restored = document.title;
          await save.onclick();
          result.error = root.querySelector(".scroll-status").textContent;
          if (result.href) {
            const blob = await (await fetch(result.href)).blob();
            const bitmap = await createImageBitmap(blob);
            result.picture = [blob.type, bitmap.width, bitmap.height];
            bitmap.close();
          }
          const pending = save.onclick();
          root.replaceChildren();
          await pending;
          result.disabled = save.disabled;
          return result;
        },
        moduleUrl,
        electionView(row, period, item, layout),
        suffix
      );
      A.ok(
        result.label.startsWith(
          title.replace("-", " · ") + "　" + item.direction + cell.door + "门，"
        )
      );
      A.ok(
        result.label.includes(purpose) &&
          result.label.includes(result.departure)
      );
      if (period.board.hourGod.label)
        A.ok(result.label.includes(period.board.hourGod.label));
      for (const word of entries.at(-1).details)
        A.ok(result.label.includes(word), word);
      entries.at(-1).label = result.label;
      A.ok(result.departure.includes(route), result.departure);
      A.equal(result.purpose.map(t => t.content).join(""), purpose);
      if (time === "2027-07-03T16:55")
        A.equal(result.purpose.length, vertical ? 1 : 2);
      for (const [i, line] of result.purpose.entries()) {
        A.ok(
          line.size >= 25 &&
            line.width > 0 &&
            line.width <= (vertical ? 716 : 505),
          JSON.stringify(line)
        );
        A.ok(
          line.y + line.height < (result.purpose[i + 1]?.y ?? result.routeTop),
          JSON.stringify(result.purpose)
        );
        if (!vertical)
          A.ok(
            Number.isFinite(result.ridgeTop) &&
              line.y + line.height < result.ridgeTop,
            JSON.stringify({ line, ridgeTop: result.ridgeTop })
          );
        if (i > 0) A.ok(result.purpose[i - 1].content.endsWith("、"));
      }
      A.equal(result.palaces, 9);
      A.equal(result.rim, 8);
      A.equal(result.ids, 0);
      A.equal(result.broken, false);
      A.equal(result.error, "");
      A.deepEqual(result.picture, ["image/png", width, height]);
      const printName = [title, suffix, purpose].join("-") + tag;
      A.equal(result.filename, printName + ".png");
      A.equal(result.printed, printName);
      A.equal(result.downloads, 1);
      A.equal(result.disabled, false);
      A.ok(result.same && result.clean);
      A.equal(result.restored, "奇门研习");
    }
    for (const mixed of [false, true]) {
      await page.setContent(
        "<!doctype html><title>奇门研习</title>" +
          style +
          "<main>不应入册</main>"
      );
      const book = await page.evaluate(
        async (url, rows, layout, mixed) => {
          const { printScrollBook } = await import(url);
          const items = rows.map(({ row, index }) => {
            const period = row.periods[0];
            return {
              row,
              period,
              item: index < 0 ? period.reviewed[0] : period.check[index],
            };
          });
          const name = "三门时方分册";
          let calls = 0,
            sheet,
            title;
          window.print = () => {
            calls++;
            sheet = document.querySelector("#print-scroll");
            title = document.title;
            printScrollBook(items, name, layout);
          };
          printScrollBook([], name, layout);
          let rejected = false;
          try {
            printScrollBook(
              [items[0], { ...items[1], item: items[2].item }],
              name,
              layout
            );
          } catch {
            rejected = true;
          }
          // 仍在原数组里的旧事项也须拦下整册，正常条目随后能重试。
          const stale = structuredClone(items[1]);
          stale.item.name = "其他时辰的事项";
          let staleRejected = false;
          try {
            printScrollBook([items[0], stale], name, layout);
          } catch (e) {
            staleRejected =
              e.message.includes("已入选") &&
              calls === 0 &&
              !document.querySelector("#print-scroll");
          }
          if (mixed)
            items[1].sheetStyle = layout === "landscape" ? "red" : "landscape";
          printScrollBook(items, name, layout);
          const restored = () =>
            document.title === "奇门研习" &&
            !document.querySelector("#print-scroll");
          const clean = restored();
          window.print = () => {
            throw Error("模拟打印失败");
          };
          let recovered = false;
          try {
            printScrollBook(items, name, layout);
          } catch (e) {
            recovered = e.message === "模拟打印失败" && restored();
          }
          // 复用实际打印时截取的矢量节点，在无头浏览器里交给 PDF 打印后端。
          document.body.append(sheet);
          return {
            rejected,
            staleRejected,
            recovered,
            calls,
            title,
            clean,
            ids: sheet.querySelectorAll("[id]").length,
            titles: [...sheet.children].map(svg => svg.dataset.scrollTitle),
          };
        },
        moduleUrl,
        entries,
        layout,
        mixed
      );
      A.deepEqual(book, {
        rejected: true,
        staleRejected: true,
        recovered: true,
        calls: 1,
        title:
          "三门时方分册" +
          (mixed
            ? "-逐张配版-" +
              { landscape: "横联横横", red: "联横联联", fan: "扇横扇扇" }[
                layout
              ]
            : tag),
        clean: true,
        ids: 0,
        titles: entries.map(e => e.title),
      });
      const pdf = await getDocument({
        data: await page.pdf({
          preferCSSPageSize: true,
          printBackground: true,
        }),
        useSystemFonts: true,
      }).promise;
      try {
        A.equal(pdf.numPages, entries.length);
        for (const [i, { row, title, route, purpose }] of entries.entries()) {
          const printed = await pdf.getPage(i + 1);
          const tree = await printed.getStructTree();
          const figures = node =>
            node.role === "Figure"
              ? [node.alt]
              : (node.children ?? []).flatMap(figures);
          A.deepEqual(figures(tree), [entries[i].label]);
          const portrait = mixed && i === 1 ? !vertical : vertical;
          A.ok(
            Math.abs(printed.view[2] - (portrait ? 595 : 842)) < 2 &&
              Math.abs(printed.view[3] - (portrait ? 842 : 595)) < 2
          );
          const text = (await printed.getTextContent()).items
            .map(t => t.str)
            .join("")
            .replace(/\s/g, "");
          for (const word of [
            ...title.split("-"),
            row.periods[0].hour + "时",
            row.periods[0].start,
          ])
            A.ok(text.includes(word), word + " " + text);
          // 部分 PDF 字体把“目”映射成康熙部首“⽬”。统一兼容字形后核对整段路线。
          A.ok(
            text
              .normalize("NFKC")
              .includes(route.replace(/\s/g, "").normalize("NFKC")),
            text
          );
          A.ok(
            text.normalize("NFKC").includes(purpose.normalize("NFKC")),
            text
          );
          for (const word of entries[i].details)
            A.ok(text.normalize("NFKC").includes(word.normalize("NFKC")), word);
          A.ok(!text.includes("不应入册"));
        }
      } finally {
        await pdf.destroy();
      }
    }
    A.deepEqual(errors, []);
    console.log(
      layout,
      width,
      height,
      "三门PNG、单张打印副本、四页A4纸向、顺序与文字、失效与异常恢复通过"
    );
  }
} finally {
  await browser.close();
}
