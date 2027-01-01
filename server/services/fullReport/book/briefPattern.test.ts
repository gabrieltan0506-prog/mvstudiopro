import { describe, expect, it } from "vitest";
import { natalOf } from "../engine/structure";
import { annualPeriodsOf, buildCalendar } from "../engine/calendar";
import { language } from "../dossier";
import { pattern, patternSummary } from "./briefPattern";

const annualPeriods = annualPeriodsOf(
  buildCalendar(
    {
      startMonth: "2028-12",
      luck: [{ start: "2024-05-05", pillar: "庚戌" }],
    },
    "basic"
  )
);
const chart = (source: string) => ({
  analysis: natalOf(source.split(" ")).details,
  annualPeriods,
});
const plain = (s: string) => s.replace(/<[^>]*>/g, "");
describe("格局主兼分列，取官沿用原局引擎", () => {
  it("同一格名可來自不同月令，合官獨立列為取官法", () => {
    const a = chart("丁酉 丙午 丁巳 壬寅");
    const b = chart("壬申 乙巳 丁亥 戊申");
    expect(patternSummary(a)).toContain("建祿用官為主。丁壬相合");
    expect(patternSummary(a)).not.toContain("傷官生財");
    expect(patternSummary(b)).toContain(
      "建祿用官為主，兼傷官生財。丁壬相合，官來合身。"
    );
    const page = plain(pattern(b));
    expect(page).toContain("取官法　官來合身");
    expect(page).not.toMatch(/兼格.{0,5}官來合身|合官格|兼格二/);
    expect(page).toContain("月干乙是偏印，虛透");
    expect(page).toContain("2029-05-05 起　看戌");
    expect(page).toContain("戌為燥土火庫");
    expect(page).toContain("庚來合乙");
    for (const name of ["李知府", "金狀元", "梁丞相"])
      expect(page).toContain(name);
    expect(language("zh-Hans")(page)).toContain("建禄用官为主，兼伤官生财");
  });
  it("正官格、食神格與印有根者不套用虛透和合官", () => {
    const seal = patternSummary(chart("乙卯 丁亥 丁未 庚戌"));
    expect(seal).toContain("正官格為主");
    expect(seal).toContain("在地支有根");
    expect(seal).not.toMatch(/虛透|合身/);
    expect(patternSummary(chart("丁未 癸卯 癸亥 癸丑"))).toContain(
      "食神格為主，兼食神生財"
    );
  });
  it("官殺並透時不套用祿劫用官", () => {
    const text = patternSummary(chart("癸酉 丁巳 丁亥 壬寅"));
    expect(text).not.toContain("建祿用官");
    expect(text).toContain("官殺並透");
  });
});

it("印合本柱伤官且护官时，主格与两项兼格同时进入格局页和问答", () => {
  const d = chart("丙戌 乙未 戊戌 壬子");
  for (const text of [patternSummary(d), plain(pattern(d))]) {
    expect(text).toContain("傷官配印為主，兼時上偏財、魁罡日");
    expect(text).toContain("丙合戌中辛");
    expect(text).not.toMatch(/建祿用官|化出水|財生官，官生印/);
    expect(language("zh-Hans")(text)).toContain(
      "伤官配印为主，兼时上偏财、魁罡日"
    );
  }
  const independent = chart("丙戌 乙未 戊戌 壬子");
  independent.analysis.links = independent.analysis.links.filter(
    l => l.label !== "自合"
  );
  expect(patternSummary(independent)).not.toContain("傷官配印");
  expect(patternSummary(chart("丙戌 壬辰 戊戌 壬子"))).not.toContain(
    "傷官配印"
  );
});

it("以交运和下一步大运的日期标全起讫，不能拿出书月当起点", () => {
  const luck = [
    { start: "2026-11-04", pillar: "丁酉" },
    { start: "2036-11-04", pillar: "戊戌" },
  ];
  const d = {
    ...chart("丙戌 乙未 戊戌 壬子"),
    annualPeriods: annualPeriodsOf(
      buildCalendar({ startMonth: "2026-12", luck }, "basic")
    ),
  };
  expect(plain(pattern(d, luck))).toContain(
    "丁酉大運　2026-11-04 至 2036-11-03"
  );
  expect(plain(pattern(d, luck))).toContain("2026-11-04 起　看丁");
  expect(plain(pattern(d, luck))).toContain("2031-11-04 起　看酉");
  expect(plain(pattern(d, luck))).not.toContain("2026-12-07 起　看丁");
});

it("进气跨立春后同一字正式交运，格局页分列日期但不重复写建议", () => {
  const luck = [
    { start: "2007-07-01", pillar: "癸未" },
    { start: "2017-07-01", pillar: "甲申" },
  ];
  const page = (startMonth: string) =>
    plain(
      pattern(
        {
          ...chart("丙戌 乙未 戊戌 壬子"),
          annualPeriods: annualPeriodsOf(
            buildCalendar({ startMonth, luck }, "basic")
          ),
        },
        luck
      )
    );
  const early = page("2016-12");
  expect(early).toContain("2016-12-07 起　提前看甲");
  expect(early).toContain("2017-07-01 交運看甲");
  expect(page("2015-12")).toContain("2017-07-01 交運看甲");
  const formal = page("2017-08");
  expect(formal).not.toContain("提前看甲");
  expect(formal).toContain("2017-07-01 起　看甲");
});
