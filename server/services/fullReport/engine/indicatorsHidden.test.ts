import { expect, it } from "vitest";
import { natalOf } from "./structure";
import { observe, type Observation } from "./indicators";

const hidden = (o: Observation) => o.hits.filter(h => h.text.includes("暗合"));

it("大运和流年分别看原局，流月与流日不再列暗合", () => {
  const chart = natalOf(["戊辰", "甲寅", "壬午", "戊申"]);
  const luck = observe(chart, "luck", "辛亥", [], "亥");
  const annual = observe(chart, "annual", "己丑", [luck.external]);
  expect(hidden(luck).map(h => h.text)).toEqual(["運亥與日午暗合"]);
  expect(hidden(annual).map(h => h.text)).toEqual(["流年丑與月寅暗合"]);
  expect(hidden(observe(chart, "monthFlow", "辛亥", [annual.external]))).toEqual([]);
  expect(hidden(observe(chart, "daily", "己丑"))).toEqual([]);
  expect(hidden(observe(chart, "annual", "丙午", [luck.external]))).toEqual([]);
});

it("岁运的子与原局巳按一组暗合计算", () => {
  const chart = natalOf(["戊辰", "甲寅", "乙巳", "辛巳"]);
  const hit = hidden(observe(chart, "annual", "庚子"));
  expect(hit.map(h => h.text)).toEqual(["流年子與日巳暗合", "流年子與時巳暗合"]);
});

it("卯运同时穿子、合戌、破两午，按柱位保留，未当令的卯不参与", () => {
  const n = natalOf(["丙午", "戊戌", "甲子", "庚午"]);
  const evidence = (active: string) =>
    new Set(observe(n, "luck", "丁卯", [], active).hits.map(h => h.text));
  const branch = evidence("卯");
  for (const label of ["運卯穿日子", "運卯合月戌", "運卯破年午", "運卯破時午"])
    expect(branch.has(label)).toBe(true);
  expect(Array.from(evidence("丁")).some(t => t.includes("運卯"))).toBe(false);
});
