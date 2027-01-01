import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { buildBaziChart } from "../../../../shared/bazi";
import { checkLibraries } from "../dossier";
import { createFullReport } from "../report";
import { natalOf } from "../engine/structure";
import { guardMap, guardStyle, lanes } from "./guardMap";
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

it("同字出处和另见根分栏，财藏未中仍有护卫", () => {
  const page = guardMap(sample(19));
  const rows = page.body.split('class="gm-grid gm-route"').slice(1);
  expect(rows[2]).toContain("年支未藏乙");
  expect(rows[2]).toContain("年支未藏丁");
  expect(rows[2]).toContain("gm-arrow");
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

it("护卫列出四支藏干，明藏并见、只有藏干和全无分开", () => {
  const report = sample(1);
  const read = (pillars: string[]) => {
    Object.assign(report.analysis, natalOf(pillars).details);
    return lanes(report);
  };
  const wood = read(["乙丑", "戊寅", "壬戌", "癸卯"]);
  expect(wood[1].target.map(t => t.char)).toEqual(["乙", "甲"]);
  expect(wood[1].guard).toMatchObject({names: ["月支寅藏丙", "日支戌藏丁"], state: "藏干，力量弱"});
  expect(wood[2].target.map(t => t.char)).toEqual(["丙", "丁"]);
  const metal = read(["乙卯", "己卯", "乙巳", "丁亥"]);
  expect(metal[2].guard.names).toEqual(["日支巳藏庚"]);
  expect(metal[1].guard.names).toContain("日支巳藏戊");
  const fire = read(["癸酉", "壬戌", "壬午", "丙午"]);
  expect(fire[0].guard.names).toEqual([]);
  report.annualPeriods[0].phases[0].luck = "乙卯";
  report.years[0].pillar = "丁未";
  const key = guardMap(report).body;
  expect(key).toContain("乙卯運補乙、卯");
  expect(key).toContain("未藏乙（藏干，力量弱）");
  expect(key).toContain("可護壬、生丙");
  const absent = guardMap(report).body.split('class="gm-grid gm-route"')[2];
  expect(absent).toContain("未見本字");
  expect(absent).not.toContain("gm-arrow");
  expect(fire[2].guard.names).toEqual(["月支戌", "日支午藏己", "時支午藏己"]);
});
