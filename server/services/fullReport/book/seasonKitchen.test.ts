import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { seasonKitchen, seasonKitchenSources } from "./seasonKitchen";
import { interfaceText } from "../language";
import { periodFrom } from "../period";
import { verifySeasons } from "../seasons/verify";

const { terms } = verifySeasons(
  JSON.parse(
    readFileSync(new URL("../seasons/seasons.json", import.meta.url), "utf8")
  )
);
it("按實際交節順序每月一菜一湯，兩年48道，繁簡名對應相同", () => {
  for (const start of ["2026-12", "2027-02", "2027-09"]) {
    const seen = new Set<string>();
    for (const [i, m] of Array.from(periodFrom(start).slice(0, 24).entries())) {
      for (const [position, t] of Array.from(m.terms.entries())) {
        const entry = terms.find(v => v.longitude === t.longitude)!;
        const occurrence = i < 12 ? 0 : 1;
        const recipe = seasonKitchen(t.name, occurrence);
        expect(recipe).toEqual(seasonKitchen(entry.name, occurrence));
        expect(recipe.dish.endsWith("湯")).toBe(position === 1);
        expect(seen.has(recipe.dish)).toBe(false);
        seen.add(recipe.dish);
      }
    }
    expect(seen.size).toBe(48);
  }
});
it("每道包含作息、衣物、單人份用量、步驟和替代，沒有醫療宣稱或來源網址", () => {
  for (const t of terms) {
    const a = seasonKitchen(t.name, 0),
      b = seasonKitchen(t.name, 1);
    expect(a.clothing).not.toBe(b.clothing);
    expect(a.routine).not.toBe(b.routine);
    for (const r of [a, b]) {
      expect(r.ingredients).toMatch(/^1人份｜/);
      for (const part of r.ingredients.split("｜")[1].split("、"))
        expect(part).toMatch(/^.+[1-9]\d*(克|毫升|個|顆)$/);
      expect(r.alternative).toMatch(/[1-9]\d*(克|毫升|個|顆)/);
      expect(r.clothing).toMatch(/衣|鞋|衫|帽|褲|袖|襪|靴|外套|風|披|層/);
      expect(r.method).toMatch(/炒|蒸|煮|煎|燜/);
      if (r.dish.endsWith("湯")) expect(r.ingredients).toMatch(/水\d+毫升/);
      if (r.ingredients.includes("雞蛋"))
        expect(r.method).toMatch(/全熟|熟透|完全凝固/);
      for (const value of Object.values(r)) {
        expect(value.trim().length).toBeGreaterThan(2);
        expect(value.length).toBeLessThanOrEqual(55);
        expect(value).not.toMatch(/治療|祛濕|補腎|排毒|用藥|https?:/);
        expect(interfaceText(value)).not.toMatch(
          /[湯鍋蘿燜緊濕燒著裡乾換處薑]/
        );
      }
    }
  }
  expect(
    Object.values(seasonKitchenSources).filter(v => v.startsWith("https://"))
  ).toHaveLength(6);
});
it("未知節氣或第三年不退回首年，回傳資料彼此隔離", () => {
  for (const name of ["", "春", "__proto__", "constructor", "立秋 "])
    expect(() => seasonKitchen(name, 0)).toThrow(/節氣/);
  expect(() => seasonKitchen("立秋", 2 as 0)).toThrow(/年份/);
  const current = seasonKitchen("白露", 1);
  current.dish = "改動";
  expect(seasonKitchen("白露", 1).dish).toBe("芝麻蒸茄子");
});
