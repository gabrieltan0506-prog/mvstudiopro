import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { buildBaziChart } from "../../../../shared/bazi";
import { checkLibraries } from "../dossier";
import { createFullReport } from "../report";
import { guardMap, guardStyle } from "./guardMap";
import { pageHtml } from "./page";

function sample(day: number) {
  const chart = buildBaziChart({
    year: 1991,
    month: 8,
    day,
    hour: 10,
    minute: 0,
    gender: "female",
    timezoneOffsetMinutes: 480,
    trueSolarTime: false,
    autoChinaDst: false,
  });
  const read = (name: string) =>
    JSON.parse(
      readFileSync(
        new URL("../" + name + "/" + name + ".json", import.meta.url),
        "utf8"
      )
    );
  const subjectId = "sample-guard-map";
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
    checkLibraries(read("seasons"), read("prevention"))
  );
}

it("源頭與護衛各自從左右指向本字，標明位置，並列同類", () => {
  const report = sample(1);
  const page = guardMap(report);
  expect(page.id).toBe("guard-map");
  expect(page.part).toBe("Ⅱ");
  const rows = page.body.split('class="gm-grid gm-route"').slice(1);
  expect(rows).toHaveLength(5);
  expect(rows[0]).toMatch(
    /年干辛.*gm-arrow.*gm-center.*癸.*gm-arrow.*月干乙.*日支卯.*護癸/
  );
  expect(rows[3]).toMatch(/未.*年支、月支.*年干辛.*護未/);
  expect(guardStyle).toContain(
    ".gm-arrow:nth-child(5){transform:rotate(180deg)}"
  );
  expect(guardStyle).not.toContain("font-family");
  const sc = pageHtml(page, 5, "zh-Hans");
  const tc = pageHtml(page, 5, "zh-Hant");
  expect(sc).toContain("出处 · 源头 · 护卫");
  expect(tc).toContain("出處 · 源頭 · 護衛");
  expect(sc).not.toMatch(
    /sample-guard-map|源頭|護衛|藏干裡|規則|undefined|NaN/
  );
});

it("同字出處和另見根分欄，不在缺席的財位畫箭頭", () => {
  const page = guardMap(sample(19));
  const rows = page.body.split('class="gm-grid gm-route"').slice(1);
  expect(rows[2]).toContain("未見本字");
  expect(rows[2]).not.toContain("gm-arrow");
  expect(page.body).toMatch(
    /自身 · 辛<\/b><div><span>日支酉<\/span><\/div><div><span>月支申/
  );
  expect(page.body).toMatch(/gm-out" style="width:100%".*<strong>50<\/strong>/);
  expect(page.body).toMatch(/gm-in" style="width:2%".*<strong>1<\/strong>/);
  expect(page.body).not.toContain("你的根在家外");
});

it("拒絕把另一盤的對象帶入正文", () => {
  const report = sample(12);
  report.analysis.sources = sample(17).analysis.sources;
  expect(() => guardMap(report)).toThrow("護衛圖本字與命盤不符");
});
