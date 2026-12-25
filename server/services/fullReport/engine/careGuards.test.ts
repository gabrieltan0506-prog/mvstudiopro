import { it, expect } from "vitest";
import { careGuards } from "./careGuards";
import { natalOf } from "./structure";
function sample(pillars: string, active = "戌", luck = "庚戌", year = "癸丑") {
  return careGuards(natalOf(pillars.split(" ")), year, {
    start: "2026-12-23",
    active,
    luck,
  });
}
it("藏殺與正官不當七殺透干，印受合不能單斷", () => {
  const a = sample("壬子 乙巳 丁酉 庚戌", "庚", "庚戌", "丙午");
  expect(a.hidden).toEqual(["年子"]);
  expect(a.affected).toEqual(["月乙"]);
  expect(a.routes).toEqual([]);
  expect(a.review).toBe(false);
});
it("食神能制與食神受合分開", () => {
  const chart = "辛酉 辛卯 丁酉 己酉";
  const a = sample(chart),
    b = sample(chart, "甲", "甲戌");
  expect(a.routes[0].food).toEqual(["時己"]);
  expect(a.review).toBe(false);
  expect(b.affected).toContain("時己");
  expect(b.routes[0].food).toEqual([]);
  expect(b.review).toBe(true);
});
it("運段換字後重查有根的印，無印但無殺不據此發警示", () => {
  const chart = "乙卯 乙酉 丁酉 辛亥";
  expect(sample(chart, "庚").review).toBe(true);
  expect(sample(chart).routes[0].seal).toContain("月乙");
  expect(sample(chart).review).toBe(false);
  expect(sample(chart).routes[0].contested).toContain("月乙");
  expect(sample(chart).branchReview).toBe(true);
  expect(sample("辛酉 辛卯 丁酉 辛亥", "戌", "庚戌", "壬寅").review).toBe(
    false
  );
});
const book = "庚子 辛巳 丁酉 戊申";
it("未透七殺仍查支中本氣、餘氣與根祿", () => {
  const a = sample(book, "庚", "庚戌", "丙午");
  expect(a.routes).toEqual([]);
  expect(a.branchReview).toBe(true);
  expect(a.branch.routes[0]).toMatchObject({
    source: "年子藏癸",
    atRoot: true,
    visible: false,
    constrained: ["流年午藏己"],
  });
  const b = sample(book, "戌", "庚戌", "壬辰");
  expect(b.hidden).toContain("流年辰");
  expect(b.branch.buried).toContainEqual(
    expect.objectContaining({ order: 2, role: "七杀", stem: "癸" })
  );
});
it("換運段只換當令字，歲運不互刑，未中食印受牽", () => {
  const before = sample(book, "庚", "庚戌", "丁未"),
    after = sample(book, "戌", "庚戌", "丁未");
  expect(before.branch.routes[0].constrained).toEqual([
    "流年未藏己",
    "流年未藏乙",
  ]);
  expect(before.branch.events.map(e => e.chars)).toEqual(["子未"]);
  expect(after.branch.events.map(e => e.chars)).toEqual(["子未", "酉戌"]);
  expect(after.branch.buried.filter(s => s.at === "luck")).toHaveLength(3);
  expect(before.branch.buried.some(s => s.at === "luck")).toBe(false);
});
it("合不當化，酉戌按條件，酉酉不自刑", () => {
  const events = (y: string) =>
    sample(book, "戌", "庚戌", y).branch.events.map(e => e.chars + e.kind);
  expect(events("戊申")).toEqual(["子申halfCombine", "巳申sixCombine"]);
  expect(events("己酉")).toEqual(["巳酉halfCombine"]);
  expect(events("庚戌").filter(s => s === "酉戌harm")).toHaveLength(2);
  expect(
    sample("壬子 乙巳 丁未 戊申", "戌", "庚戌", "丙午").branch.events.some(
      e => e.kind === "punishment"
    )
  ).toBe(true);
});
