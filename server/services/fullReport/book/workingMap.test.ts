import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { buildBaziChart } from "../../../../shared/bazi";
import { checkLibraries } from "../dossier";
import { createFullReport } from "../report";
import { workingMap } from "./workingMap";
import { pageHtml } from "./page";

const read = (name: string) =>
  JSON.parse(
    readFileSync(
      new URL("../" + name + "/" + name + ".json", import.meta.url),
      "utf8"
    )
  );
const lib = checkLibraries(read("seasons"), read("prevention"));
function chartOf(year: number, month: number, day: number, hour: number) {
  const chart = buildBaziChart({
    year,
    month,
    day,
    hour,
    minute: 0,
    gender: "female",
    timezoneOffsetMinutes: 480,
    trueSolarTime: false,
    autoChinaDst: false,
  });
  const subjectId = "sample-working-map";
  return createFullReport(
    { subjectId, role: "user" },
    {
      subjectId,
      pillars: Object.values(chart.pillars).map(p => p.ganzhi),
      luck: chart.luck.steps.map(l => ({
        start: l.startLocal.slice(0, 10),
        pillar: l.ganzhi,
      })),
      startMonth: "2026-12",
    },
    lib
  );
}

it("月時跨柱弧線的圖註避開家裡標題", () => {
  const { body } = workingMap(chartOf(1988, 4, 11, 6));
  expect(body).toMatch(/x="577" y="34"[^>]*>④ 合/);
  expect(body).toMatch(/x="811" y="37"[^>]*>家裡 · 日 時/);
});

it("官生印再生身，同一編號串起兩段並在表中完整讀回", () => {
  const report = chartOf(1988, 3, 25, 5);
  const page = workingMap(report);
  expect(page.body.match(/>① 生<\/text>/g)).toHaveLength(2);
  expect(page.body).toContain("時支卯（七殺） → 時干丁（偏印） → 日干己");
  expect(pageHtml(page, 4, "zh-Hans", true)).toContain(
    "时支卯（七杀） → 时干丁（偏印） → 日干己"
  );
});

it("十一條路逐條入表，保留自合的藏干及各項結果", () => {
  const report = chartOf(1993, 9, 4, 2);
  expect(report.analysis.routes).toHaveLength(11);
  const { body } = workingMap(report);
  expect(body).toContain("wm-table wm-dense");
  expect(body).toContain("日干戊 → 日支子中藏癸");
  expect(body.match(/class="wm-row"/g)).toHaveLength(12);
  const outcomes = Array.from(
    body.matchAll(/<div><b>([^<]+)。<\/b>/g),
    m => m[1]
  );
  expect(outcomes).toEqual(report.analysis.routes.map(r => r.result));
});
