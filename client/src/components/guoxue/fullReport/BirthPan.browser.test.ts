import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "esbuild";
import { launch } from "puppeteer";
import { expect, it } from "vitest";
import { buildBaziChart, birthYinSeed } from "@shared/bazi";
import { yinPractice } from "@shared/qimenPractice";
import type { QimenMethod } from "@shared/qimenMethod";
import { checkLibraries } from "../../../../../server/services/fullReport/dossier";
import { createFullReport } from "../../../../../server/services/fullReport/report";
import { interactiveView } from "../../../../../server/services/fullReport/interactive";

function issue(method: QimenMethod) {
  const library = (key: string) =>
    JSON.parse(
      readFileSync(
        resolve("server/services/fullReport", key, key + ".json"),
        "utf8"
      )
    );
  const chart = buildBaziChart({
    year: 2021,
    month: 8,
    day: 19,
    hour: 22,
    minute: 56,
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
      birthPan: { subjectId, seed: birthYinSeed(chart, method) },
      pillars: chart.pillarNames.map(k => chart.pillars[k].ganzhi),
      luck: chart.luck.steps.map(l => ({
        step: l.step,
        start: l.startLocal.slice(0, 10),
        pillar: l.ganzhi,
      })),
    },
    checkLibraries(library("seasons"), library("prevention"))
  );
  return interactiveView(report, { issueDay: "2026-12-26" });
}

it("会员年页按签发时段切换依据和应对，童限不漏支，旧档不补盘", async () => {
  const bundle = await build({
    stdin: {
      resolveDir: process.cwd(),
      loader: "tsx",
      contents: `
      import React from "react";
      import { createRoot } from "react-dom/client";
      import { Reader } from "./client/src/components/guoxue/fullReport/Reader";
      createRoot(document.querySelector("main")).render(<Reader view={window.sample} today="2026-12-26" onAsk={()=>{}}/>);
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
    const mount = async (view: ReturnType<typeof issue>, width: number) => {
      await page.setViewport({ width, height: 900 });
      await page.setContent(
        '<!doctype html><meta charset="utf-8"><main></main>'
      );
      await page.evaluate(sample => {
        Object.assign(window, { sample });
      }, view);
      await page.addStyleTag({
        content: bundle.outputFiles.find(f => f.path.endsWith(".css"))!.text,
      });
      await page.addScriptTag({
        content: bundle.outputFiles.find(f => f.path.endsWith(".js"))!.text,
      });
      await page.waitForSelector(".fr-reader nav", { timeout: 4000 });
    };
    for (const [method, width] of [
      ["yinpan", 320],
      ["zhirun", 800],
      ["chaibu", 1100],
    ] as const) {
      const view = issue(method);
      await mount(view, width);
      const yin = method === "yinpan";
      const rows = view.years.find(y => y.year === 2027)!.birthReading!.rows;
      expect(rows.map(r => r.start)).toEqual(["2027-02-04", "2027-11-24"]);
      await page.select(".rr-birth-pan select", "2027");
      const controls = ".rr-pan-row button";
      await page.waitForSelector(controls, { timeout: 3000 });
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
          evidence: row.evidence,
          detail: row.detail,
          positions: row.active.length,
          cells: 9,
          outer: yin ? 8 : 0,
          overflow: false,
        });
        expect(result.detail?.includes("化解建议")).toBe(yin);
      }
      expect(Boolean(await page.$(".rr-birth-pan .rr-practice"))).toBe(yin);
      if (yin) {
        await page.click(".rr-birth-pan .rr-practice summary");
        const practice = await page.$eval(
          ".rr-birth-pan .rr-practice",
          el => (el as HTMLElement).innerText
        );
        for (const line of yinPractice["zh-Hans"])
          expect(practice).toContain(line);
        expect(practice).toMatch(/滴水观音.*不必丢弃/);
        expect(practice).toMatch(/原方.*诸葛亮像/);
        expect(practice).toMatch(/现场起局.*原物保留.*新物/);
        await page.click(".fr-reader nav button:nth-child(4)");
        expect(await page.$eval(".rr-pan-advice p", p => p.textContent)).toBe(
          rows[0].detail
        );
        await page.click(".fr-reader nav button:nth-child(2)");
        await page.click(".rr-birth-jump");
        expect(await page.$(".rr-nine")).not.toBeNull();
        for (const y of view.years) {
          delete y.birthReading!.grid;
          for (const r of y.birthReading!.rows) delete r.palaces;
        }
        await mount(view, 390);
        expect(await page.$(".rr-nine")).toBeNull();
        expect(
          await page.$eval(".rr-birth-pan", el => el.textContent)
        ).toContain(view.years[0].birthReading!.rows[0].detail);
      }
    }
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
}, 30000);
