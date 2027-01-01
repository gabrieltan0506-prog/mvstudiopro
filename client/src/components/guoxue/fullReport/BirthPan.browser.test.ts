import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "esbuild";
import { launch } from "puppeteer";
import { expect, it } from "vitest";
import { buildBaziChart, birthYinSeed } from "@shared/bazi";
import type { QimenMethod } from "@shared/qimenMethod";
import { checkLibraries } from "../../../../../server/services/fullReport/dossier";
import { createFullReport } from "../../../../../server/services/fullReport/report";
import { interactiveView } from "../../../../../server/services/fullReport/interactive";

function issue(
  method: QimenMethod,
  scope: "basic" | "extended" = "basic",
  late: boolean | "work" = false
) {
  const library = (key: string) =>
    JSON.parse(
      readFileSync(
        resolve("server/services/fullReport", key, key + ".json"),
        "utf8"
      )
    );
  const chart = buildBaziChart({
    ...(late === "work"
      ? { year: 1991, month: 8, day: 19, hour: 10, minute: 0 }
      : late
        ? { year: 1971, month: 1, day: 15, hour: 9, minute: 16 }
        : { year: 2021, month: 8, day: 19, hour: 22, minute: 56 }),
    gender: "female",
    timezoneOffsetMinutes: 480,
    trueSolarTime: false,
    autoChinaDst: true,
  });
  const subjectId = "reader-test";
  const report = createFullReport(
    { role: "user", subjectId },
    {
      subjectId,
      startMonth: "2026-12",
      ...(late === "work" ? { ageAtIssue: 35 } : {}),
      birthPan: { subjectId, seed: birthYinSeed(chart, method) },
      pillars: chart.pillarNames.map(k => chart.pillars[k].ganzhi),
      luck: chart.luck.steps.map(l => ({
        step: l.step,
        start: l.startLocal.slice(0, 10),
        pillar: l.ganzhi,
      })),
    },
    checkLibraries(library("seasons"), library("prevention")),
    undefined,
    undefined,
    undefined,
    scope
  );
  return interactiveView(report, {
    issueDay: "2026-12-26",
    extendedAuthorized: scope === "extended",
  });
}

it("会员年页按签发时段切换岁运对照，童限不漏支，旧档不补盘", async () => {
  const bundle = await build({
    stdin: {
      resolveDir: process.cwd(),
      loader: "tsx",
      contents: `
      import React from "react";
      import { createRoot } from "react-dom/client";
      import { Reader } from "./client/src/components/guoxue/fullReport/Reader";
      import { ReadingChat } from "./client/src/components/guoxue/fullReport/ReadingChat";
      function Preview() {
        const [ref, ask] = React.useState();
        return <>
          <Reader view={window.sample} printedPages={window.pages} today="2026-12-26" onAsk={ask}/>
          {ref && <ReadingChat
            reading={{view:window.sample,pages:window.pages,recent:[],plan:{weeks:[{index:1,start:"2026-12-26",end:"2027-01-01"},{index:2,start:"2027-01-02",end:"2027-01-08"}]},today:"2026-12-26"}}
            initial={ref} points={0} close={()=>ask(undefined)}
            api={{chat:{ mutate:async ({request})=>{
              window.sent=request.reference;
              return {status:"refused",provider:"local",answer:"仅核对引用范围",sources:[],alert:"none"};
            }}}} />}
        </>;
      }
      createRoot(document.querySelector("main")).render(<Preview/>);
    `,
    },
    outdir: "dist",
    write: false,
    bundle: true,
    platform: "browser",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  const browser = await launch({
    headless: "shell",
    args: ["--disable-background-networking"],
  });
  try {
    const page = await browser.newPage();
    const errors: string[] = [];
    await page.setOfflineMode(true);
    page.on("pageerror", err => errors.push(String(err)));
    page.on("request", req => {
      if (/^https?:/.test(req.url())) errors.push(req.url());
    });
    const mount = async (
      view: ReturnType<typeof issue>,
      width: number,
      birthPage = true
    ) => {
      await page.setViewport({ width, height: 900 });
      await page.setContent(
        '<!doctype html><meta charset="utf-8"><main></main>'
      );
      await page.evaluate(
        (sample, pages) => {
          crypto.randomUUID ??= () => "00000000-0000-4000-8000-000000000001";
          Object.assign(window, { sample, pages });
        },
        view,
        view.pages ? view.pages.alerts + Number(birthPage) : 0
      );
      await page.addStyleTag({
        content: bundle.outputFiles.find(f => f.path.endsWith(".css"))!.text,
      });
      await page.addScriptTag({
        content: bundle.outputFiles.find(f => f.path.endsWith(".js"))!.text,
      });
      await page.waitForSelector(".fr-reader nav", { timeout: 4000 });
    };
    const nav = (n: number) =>
      page.click(".fr-reader nav button:nth-child(" + n + ")");
    const readDay = () => page.$eval(".rr-direct input", el => el.value);
    const active = () =>
      page.$eval(".rr-pan-row [aria-pressed=true] span", el => el.textContent);
    for (const [method, width] of [
      ["yinpan", 320],
      ["zhirun", 800],
      ["chaibu", 1100],
    ] as const) {
      const view = issue(method);
      await mount(view, width);
      const yin = method === "yinpan";
      const compare = ".rr-birth-pan [data-pillar-difference]";
      const readDifference = () =>
        page.$$eval(compare, nodes => nodes.map(n => n.textContent));
      const expected = yin
        ? [
            "日柱、时柱不同，以下按奇门分项核对。八字日柱己亥、时柱乙亥，奇门日柱庚子、时柱丙子。",
          ]
        : [];
      await nav(1);
      const phases = await page.$$eval(".rr-phase span", nodes =>
        nodes.map(n => n.textContent)
      );
      expect(phases[0]).toContain("2026-12-26 至 2027-02-03");
      expect(
        await page.$eval(
          ".rr-phase",
          el => el.scrollWidth <= el.clientWidth + 1
        )
      ).toBe(true);
      await nav(2);
      expect(
        await page.$$eval(".rr-detail .rr-phase span", nodes =>
          nodes.map(n => n.textContent)
        )
      ).toEqual(["2026-12-26 至 2027-01-04　月柱代运 丙申"]);
      await nav(4);
      expect(await readDifference()).toEqual(expected);
      const rows = view.years.find(y => y.year === 2027)!.birthReading!.rows;
      expect(rows.map(r => r.start)).toEqual(["2027-02-04", "2027-11-24"]);
      await page.select(".rr-birth-pan select", "2027");
      const controls = ".rr-pan-row button";
      await page.waitForSelector(controls, { timeout: 3000 });
      expect(await readDifference()).toEqual(expected);
      for (const i of [0, 1, 0]) {
        const row = rows[i];
        await (await page.$$(controls))[i].click();
        const result = await page.$eval(".rr-birth-pan", pan => {
          const reading = pan.querySelector(".rr-pan-reading")!;
          return {
            connected:
              pan
                .querySelector('[aria-pressed="true"]')
                ?.getAttribute("aria-controls") === reading.id,
            heading: reading.querySelector(".rr-pan-advice h4")?.textContent,
            evidence: reading.querySelector("p")?.textContent,
            detail: reading.querySelector(".rr-pan-advice p")?.textContent,
            positions: pan.querySelectorAll("[data-luck-tag]").length,
            cells: pan.querySelectorAll("[data-qimen-palace]").length,
            outer: pan.querySelectorAll("[data-outer]").length,
            overflow: pan.scrollWidth > pan.clientWidth + 1,
          };
        });
        expect(result).toEqual({
          connected: true,
          heading: "本段岁运对照",
          evidence: row.evidence,
          detail: row.detail,
          positions: row.active.length,
          cells: 9,
          outer: yin ? 8 : 0,
          overflow: false,
        });
        expect(result.detail?.trim()).toBeTruthy();
      }
      expect(await page.$(".rr-birth-pan .rr-practice")).toBeNull();
      if (yin) {
        await page.click(".fr-reader nav button:nth-child(4)");
        expect(await page.$eval(".rr-pan-advice p", p => p.textContent)).toBe(
          rows[0].detail
        );
        // 命盘与年度都能更换流年。转去节月时须沿用同一流年。
        for (const [sample, width] of [
          [view, 320],
          [issue("yinpan", "extended"), 1100],
        ] as const) {
          if (sample !== view) {
            await mount(sample, width);
            await page.click(".fr-reader nav button:nth-child(4)");
          }
          for (const year of [2028, 2029, 2028]) {
            await page.select(".rr-birth-pan select", String(year));
            const target = sample.months.find(m => m.year === year);
            if (year === 2029 && sample.scope === "basic") {
              // 24 个节月之外仍有流年页，不得借用其他年份的节月。
              expect(target).toBeUndefined();
              await page.click(".fr-reader nav button:nth-child(1)");
              expect(
                await page.$eval(".rr-detail", el => el.textContent)
              ).toContain("本年只列年度安排");
              expect(await page.$(".rr-month-links")).toBeNull();
            } else {
              expect(target).toBeDefined();
              await page.click(".fr-reader nav button:nth-child(2)");
              expect(
                await page.$eval(".rr-picker select", el => el.value)
              ).toBe(target!.id);
              await page.click(".rr-birth-jump");
            }
            expect(
              await page.$eval(".rr-birth-pan select", el => el.value)
            ).toBe(String(year));
            expect(await readDifference()).toEqual(expected);
            await page.click(".fr-reader nav button:nth-child(4)");
          }
          await page.select(".rr-birth-pan select", "2027");
          await (await page.$$(controls))[1].click();
          await nav(2);
          expect(await page.$eval(".rr-picker select", el => el.value)).toBe(
            "2027-11"
          );
          expect(
            await page.$$eval(".rr-detail .rr-phase span", nodes =>
              nodes.map(n => n.textContent)
            )
          ).toEqual([
            "2027-11-07 至 2027-11-23　月柱代运 丙申",
            "2027-11-24 至 2027-12-06　丁酉运 · 看丁",
          ]);
          expect(
            await page.$eval(
              ".rr-detail .rr-phase",
              el => el.scrollWidth <= el.clientWidth + 1
            )
          ).toBe(true);
          await nav(3);
          expect(await readDay()).toBe("2027-11-24");
          // 趋势柱与日格共用五档，普通档沿用印本中灰色。
          const bars = await page.evaluate(() => {
            const cells = Array.from(
              document.querySelectorAll(".rr-calendar button")
            );
            return Array.from(
              document.querySelectorAll(".rr-trend button i"),
              (bar, i) => {
                const cell = cells[i];
                return {
                  color: getComputedStyle(bar).backgroundColor,
                  expected: cell.classList.contains("rr-bin2")
                    ? "rgb(145, 158, 158)"
                    : getComputedStyle(cell).backgroundColor,
                };
              }
            );
          });
          expect(bars).toHaveLength(
            sample.months.find(m => m.id === "2027-11")!.days.length
          );
          expect(bars.map(b => b.color)).toEqual(bars.map(b => b.expected));
          const visibleDay = () =>
            page.$eval(".rr-dates", list => {
              const row = list.querySelector('button[aria-pressed="true"]')!;
              const { top, bottom } = row.getBoundingClientRect();
              return top >=
                list.firstElementChild!.getBoundingClientRect().bottom &&
                bottom <= list.getBoundingClientRect().bottom
                ? row.firstElementChild?.textContent
                : null;
            });
          await page.click(".rr-switch button:last-child");
          expect(await visibleDay()).toBe("2027-11-24");
          await page.click('button[aria-label="下一节月"]');
          expect(await visibleDay()).toBe("2027-12-07");
          await page.focus(".rr-dates button");
          await page.keyboard.press("Tab");
          await page.$eval(".rr-dates", list => {
            list.scrollTop = 40;
          });
          await page.keyboard.down("Shift");
          await page.keyboard.press("Tab");
          await page.keyboard.up("Shift");
          expect(await visibleDay()).toBe("2027-12-07");
          expect(await readDay()).toBe("2027-12-07");
          await page.click(".rr-switch button:first-child");
          await page.select(".rr-picker select", "2027-11");
          await page.click('button.rr-day[aria-label^="2027-11-24"]');
          expect(await page.$(".rr-detail .rr-phase")).toBeNull();
          if (sample.scope === "basic") {
            // 同一本书来回切日，换段提醒到当天为止。整月原文始终保留。
            const notice = "11 月 24 日换段时，重排还没做完的事。";
            const month = sample.months.find(m => m.id === "2027-11")!;
            expect(month.action).toContain(notice);
            for (const d of [24, 25, 23, 25]) {
              const date = "2027-11-" + d;
              await page.click('button.rr-day[aria-label^="' + date + '"]');
              expect(await readDay()).toBe(date);
              const action = await page.$eval(
                ".rr-detail",
                el =>
                  Array.from(el.querySelectorAll("h4")).find(
                    h => h.textContent === "本节月的安排"
                  )?.nextElementSibling?.textContent
              );
              expect(action, date).toBe(
                d > 24 ? month.action.replace(notice, "") : month.action
              );
            }
            await nav(2);
            expect(
              await page.$eval(".rr-detail", el => el.textContent)
            ).toContain(month.action);
            await nav(3);
          }
          await page.$eval(".rr-direct input", el => {
            Object.getOwnPropertyDescriptor(
              HTMLInputElement.prototype,
              "value"
            )!.set!.call(el, "2028-01-03");
            el.dispatchEvent(new Event("input", { bubbles: true }));
          });
          await page.click(".rr-birth-jump");
          expect(await active()).toContain("2027-11-24");
          await nav(3);
          expect(await readDay()).toBe("2028-01-03");
          await nav(4);
        }
        expect(await page.$(".rr-nine")).not.toBeNull();
        // 只签发落宫事实时，阅读器不能从排法或四害自行补断。
        const plain = structuredClone(view);
        const first = plain.years[0].birthReading!.rows[0];
        first.detail = "本段仅列当令字及年干、年支的落宫。";
        await mount(plain, 320);
        expect(await page.$eval(".rr-pan-advice p", p => p.textContent)).toBe(
          first.detail
        );
        expect(
          await page.$eval(".rr-birth-pan", el => el.textContent)
        ).not.toMatch(/本段吉凶与应对|王氏调理取法|化解建议/);
        for (const y of view.years) {
          delete y.birthReading!.grid;
          for (const r of y.birthReading!.rows) delete r.palaces;
        }
        await mount(view, 390);
        expect(await readDifference()).toEqual([]);
        expect(await page.$(".rr-nine")).toBeNull();
        expect(
          await page.$eval(".rr-birth-pan", el => el.textContent)
        ).toContain(view.years[0].birthReading!.rows[0].detail);
        for (const y of view.years) delete y.birthReading;
        await mount(view, 390);
        expect(await page.$(".rr-birth-pan,.rr-birth-jump")).toBeNull();
      }
    }
    // 2028年末段落在基本版逐月范围之外，仍可看年度原盘，不能跳到前段日历。
    for (const scope of ["basic", "extended"] as const) {
      const sample = issue("yinpan", scope, true);
      const askPhase = ".rr-pan-advice button";
      await mount(sample, 390, false);
      expect(await page.$(askPhase)).toBeNull();
      await mount(sample, 320);
      await page.select(".rr-birth-pan select", "2028");
      await (await page.$$(".rr-pan-row button"))[1].click();
      await nav(4);
      expect(await active()).toContain("2029-01-22");
      if (scope === "extended") expect(await page.$(askPhase)).toBeNull();
      if (scope === "basic") {
        await page.click(askPhase);
        const source = 'dialog select[aria-label="引用页或月份"]';
        expect(
          await page.$eval(source, el => el.selectedOptions[0].textContent)
        ).toContain("第 39 页 · 生时奇门");
        const phaseLabel = () =>
          page.$eval("dialog .rd-phase", el => el.textContent);
        expect(await phaseLabel()).toBe("2028 流年 · 2029-01-22 至 2029-02-02");
        await page.select(source, "y2028");
        expect(await page.$("dialog .rd-phase")).toBeNull();
        await page.select(source, "phase");
        expect(await phaseLabel()).toBe("2028 流年 · 2029-01-22 至 2029-02-02");
        await page.select('dialog select[aria-label="提问范围"]', "wellness");
        expect(await page.$eval(source, el => el.value)).toBe("");
        expect(await page.$("dialog .rd-phase")).toBeNull();
        const pages = sample.pages!;
        expect(
          await page.$$eval(source + ' option[value^="p"]', options =>
            options.map(el => Number(el.getAttribute("value")!.slice(1)))
          )
        ).toEqual([...Object.values(pages.months), pages.alerts - 1]);
        await page.click('[aria-label="关闭问答"]');
        expect(
          await page.$$eval(".fr-reader nav button:disabled", nodes =>
            nodes.map(n => n.textContent)
          )
        ).toEqual(["节月", "日历"]);
        expect(
          await page.$eval(".fr-reader [role=status]", el => el.textContent)
        ).toContain("节月和日历范围");
        await nav(1);
        expect(await active()).toContain("2029-01-22");
        await (await page.$$(".rr-pan-row button"))[0].click();
        expect(await page.$(".fr-reader nav button:disabled")).toBeNull();
        await (await page.$$(".rr-pan-row button"))[1].click();
        await page.click(".fr-reader [role=status] button");
        expect(await page.$eval(".rr-picker select", el => el.value)).toBe(
          "2028-11"
        );
        expect(await page.$(".fr-reader nav button:disabled")).toBeNull();
      } else {
        await nav(3);
        expect(await readDay()).toBe("2029-01-22");
      }
      await page.click(".rr-week .rr-heading button");
      expect(await readDay()).toBe("2026-12-26");
      expect(await page.$(".fr-reader nav button:disabled")).toBeNull();
    }
    for (const scope of ["basic", "extended"] as const) {
      const sample = issue("yinpan", scope, "work");
      await mount(sample, scope === "basic" ? 320 : 1100);
      await nav(2);
      const text = () => page.$eval(".rr-detail", el => el.textContent);
      for (const [id, phrase] of [
        ["2027-03", "八字与奇门均见岗位阻力"],
        ["2027-04", "奇门单看岗位有阻力"],
      ]) {
        await page.select(".rr-picker select", id);
        expect(await text()).toContain(phrase);
        expect(
          await page.$eval(
            ".rr-detail",
            el => el.scrollWidth <= el.clientWidth + 1
          )
        ).toBe(true);
      }
      await page.select(".rr-picker select", "2028-04");
      expect(await text()).toContain("先查周转款的可用余额");
      await nav(3);
      expect(await text()).not.toContain("可用余额");
      expect(await text()).not.toContain("奇门");
      // 从日历查看月度口径后，应能直接回到同一日，不能把整月当作当天提交。
      const date = await readDay();
      await page.click(".rr-detail .rr-ask");
      const source = 'dialog select[aria-label="引用页或月份"]';
      await page.waitForSelector(source);
      await page.select(source, "m2028-04");
      expect(await page.$eval(source, e => e.value)).toBe("m2028-04");
      const draft = "dialog textarea";
      await page.type(draft, "本月適不適");
      expect(await page.$("dialog footer [role=alert]")).not.toBeNull();
      await page.type(draft, "合開業？");
      expect(await page.$("dialog footer [role=alert]")).toBeNull();
      await page.click("dialog .rd-btn.primary");
      expect(await page.$eval(draft, el => el.readOnly)).toBe(true);
      await page.click("dialog .rd-head button");
      await page.type(draft, "身体不适，合同怎么办");
      await page.$eval(draft, el => el.select());
      await page.type(draft, "本月适不适合开业？");
      expect(await page.$("dialog .rd-btn.primary")).toBeNull();
      await page.click("dialog .rd-head button");
      expect(await page.$("dialog footer [role=alert]")).toBeNull();
      await page.select(source, "d" + date);
      expect(await page.$eval(source, e => e.value)).toBe("d" + date);
      expect(
        await page.$eval(source, e => e.selectedOptions[0].textContent)
      ).toContain("八字");
      const range = 'dialog select[aria-label="提问范围"]';
      const week = 'dialog select[aria-label="周次"]';
      await page.select(range, "weekly");
      expect(await page.$eval(week, el => el.value)).toBe("");
      await page.type("dialog textarea", "当天呢？");
      expect(
        await page.$eval("dialog .rd-btn.primary", el =>
          el.matches(":disabled")
        )
      ).toBe(true);
      await page.select(range, "report");
      await page.type("dialog textarea", "这一天呢？");
      await page.click("dialog .rd-btn.primary");
      await page.click("dialog .rd-btn.primary");
      await page.waitForFunction(
        (d: string) => Reflect.get(window, "sent")?.date === d,
        { timeout: 3000 },
        date
      );
      const request = await page.evaluate(() => Reflect.get(window, "sent"));
      const month = sample.months.find(m => m.id === "2028-04")!;
      expect(request).toEqual({
        date,
        month: month.id,
        year: month.year,
        ...(sample.pages ? { page: sample.pages.months[month.id] } : {}),
      });
      await page.click('[aria-label="关闭问答"]');
      await nav(2);
      await page.select(".rr-picker select", "2027-05");
      expect(await text()).not.toContain("奇门");
    }
    // 从交节当天查周菜单必须带日期。明确改查整周时才能去掉日期。
    await mount(issue("yinpan"), 390);
    await nav(3);
    const day = "2027-01-05";
    await page.select(".rr-picker select", "2027-01");
    await page.click('button.rr-day[aria-label^="' + day + '"]');
    await page.click(".rr-detail .rr-ask");
    await page.select('dialog select[aria-label="提问范围"]', "weekly");
    const picker = 'dialog select[aria-label="周次"]';
    expect(await page.$eval(picker, el => el.value)).toBe("d" + day);
    for (const target of ["2", "d" + day]) {
      await page.select(picker, target);
      await page.type("dialog textarea", "菜汤怎么做？");
      await page.click("dialog .rd-btn.primary");
      await page.click("dialog .rd-btn.primary");
      await page.waitForSelector(".rd-feed article", { timeout: 3000 });
      expect(await page.evaluate(() => Reflect.get(window, "sent"))).toEqual(
        target === "2" ? { week: 2 } : { week: 2, date: day }
      );
    }
    // 同页可查全部年份，也可从月页返回最初选定的流年。
    const book = issue("yinpan");
    await mount(book, 320);
    const jump = 'select[aria-label="按书页定位"]';
    const group = '[aria-label="逐年核对清单"]';
    const checklist = group + " button";
    await page.select(jump, "agenda");
    expect(
      await page.$eval(group, el => el.scrollHeight <= el.clientHeight)
    ).toBe(true);
    const rows = await page.$$eval(checklist, items =>
      items.map(item =>
        Array.from(item.querySelectorAll("span"), el => el.textContent)
      )
    );
    expect(rows).toEqual(
      book.years.map(y => [
        `${y.year} ${y.pillar}${y.start} 起`,
        `${y.home.label}。${y.work.label}，${y.money.label}。`,
      ])
    );
    await page.click(".rr-split .rr-ask");
    expect(
      await page.$eval(
        'dialog select[aria-label="引用页或月份"]',
        el => el.value
      )
    ).toBe("p" + book.pages!.alerts);
    await page.click('[aria-label="关闭问答"]');
    await (await page.$$(checklist)).at(-1)!.click();
    const year = book.years.at(-1)!.year;
    expect(await page.$eval(jump, el => el.value)).toBe("y" + year);
    await page.select(".rr-birth-pan select", String(year));
    const source = 'dialog select[aria-label="引用页或月份"]';
    for (const [button, number] of [
      [".rr-detail .rr-ask", book.pages!.actions],
      [".rr-detail .rr-link", book.pages!.annual],
    ] as const) {
      await page.click(button);
      const original = await page.$eval(source, el => el.value);
      const submit = async () => {
        await page.click("dialog .rd-btn.primary");
        expect(await page.$eval(source, el => el.matches(":disabled"))).toBe(
          true
        );
        await page.click("dialog .rd-btn.primary");
        await page.waitForSelector(".rd-feed > article", { timeout: 3000 });
        return page.evaluate(() => Reflect.get(window, "sent"));
      };
      await page.select(source, "p" + number);
      await page.type("dialog textarea", "各年怎么安排？");
      expect(await submit()).toEqual({ page: number });
      await page.select(source, "m" + book.months.at(-1)!.id);
      await page.type("dialog textarea", "这一年呢？");
      await page.select(source, original);
      expect(await page.$(".rd-feed > article")).toBeNull();
      expect(
        await page.$eval(source, el => el.selectedOptions[0].textContent)
      ).toContain(String(year));
      expect(await page.$eval("dialog textarea", el => el.value)).toBe(
        "这一年呢？"
      );
      expect(await submit()).toEqual({ page: number, year });
      await page.click('[aria-label="关闭问答"]');
    }
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
}, 30000);
