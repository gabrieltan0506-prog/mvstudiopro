import { describe, expect, it } from "vitest";
import {
  cuisines,
  flavors,
  foods,
  soups,
} from "../../../../shared/fullReportMealOptions";
import { menuProfile } from "../menuTaste";
import { hideMenu, scheduleNote } from "../plans";
import { seasonKitchen } from "./seasonKitchen";
import { interfaceText } from "../language";
import { weeklyView, createWeeklyPlan } from "../weekly";
import { libraries } from "../issue";

const example = (text: string, term = "立冬") =>
  seasonKitchen(term, 0, undefined, undefined, menuProfile(text));
const all = "喜爱食材：" + foods.join("、");
describe("不同饮食偏好落入实际菜谱", () => {
  it("每种食材能独立选用，改份量、工序与选材理由，整组选项不会误判忌口", () => {
    expect(hideMenu({ supplement: all })).toBe(false);
    expect(scheduleNote(all)).toBeUndefined();
    const meals = foods.map(f => {
      const text = "喜爱食材：" + f;
      expect(menuProfile(text)).toBeDefined();
      const m = example(text);
      expect(interfaceText(m.dish + m.ingredients)).toContain(
        f === "土豆" ? "马铃薯" : f
      );
      expect(m.ingredients).toMatch(/^1人份｜/);
      expect(m.method).toMatch(/煮|炒|蒸|燜/);
      expect(m.reason.length).toBeGreaterThan(10);
      return m;
    });
    expect(new Set(meals.map(m => m.ingredients)).size).toBe(foods.length);
    expect(new Set(meals.map(m => m.reason)).size).toBe(foods.length);
  });
  it("十个菜系带来各自用料和做法，五种口味与汤品可独立选择", () => {
    const dishes = cuisines.map(c => {
      const m = example("喜爱菜系：" + c + "\n喜爱食材：鸡肉");
      expect(interfaceText(m.reason)).toContain(c);
      expect(m.method).toContain("75℃");
      return m;
    });
    for (const k of ["dish", "ingredients", "method"] as const)
      expect(new Set(dishes.map(d => d[k])).size).toBe(cuisines.length);
    const broth = soups.map(s =>
      example("喜爱汤品：" + s + "\n喜爱食材：虾仁", "冬至")
    );
    for (const k of ["dish", "method", "reason"] as const)
      expect(new Set(broth.map(d => d[k])).size).toBe(soups.length);
    const tastes = flavors.map(f => example("口味：" + f + "\n喜爱食材：菠菜"));
    expect(new Set(tastes.map(d => d.ingredients)).size).toBe(flavors.length);
  });
  it("繁简一致，取用与换运不丢，长文字和限制不上菜名", () => {
    const note = "喜愛菜系：魯菜\n喜愛食材：蝦仁、雞蛋、鷹嘴豆\n喜愛湯品：濃湯";
    expect(menuProfile(note)).toEqual(
      menuProfile(
        "喜爱菜系：鲁菜\n喜爱食材：虾仁、鸡蛋、鹰嘴豆\n喜爱汤品：浓汤"
      )
    );
    const c = {
      term: "芒種",
      year: 0 as const,
      use: "補" as const,
      main: 0,
      partner: 4,
      change: { date: "2027-06-10", main: 3, partner: 4 },
      basis: "木弱取水生木。",
    };
    const m = seasonKitchen(
      "芒种",
      0,
      { tone: 1, accent: 0, cycles: [c] },
      undefined,
      menuProfile(note)
    );
    expect(m.alternative).toContain("6月10日起");
    expect(m.reason).toContain(c.basis);
    const lib = libraries(),
      subjectId = "regional-menu-check";
    const create = (supplement: string) =>
      weeklyView(
        createWeeklyPlan({
          subjectId,
          lib,
          start: "2027-01-01",
          endExclusive: "2028-01-01",
          answers: { subjectId, values: { supplement } },
        }),
        lib
      );
    const view = create(note + "\nTEST-PRIVATE");
    expect(JSON.stringify(view)).not.toContain("TEST-PRIVATE");
    expect(view.guides?.some(g => g.meal?.method.includes("鲁菜"))).toBe(true);
    expect(create(note + "\n鸡蛋过敏").guides?.every(g => !g.meal)).toBe(true);
  });
});
it("蔬食优先于荤食偏好，替换也不带鱼肉蛋；汤与热菜均有清楚的刀工和熟度", () => {
  const prefs = menuProfile(
    "喜爱食材：鸡蛋、鱼、牛肉、鸡肉、猪肉、虾仁、羊肉、毛豆\n喜爱菜系：粤菜\n喜爱汤品：清汤"
  );
  for (const term of ["大雪", "冬至", "小暑", "处暑", "芒种"]) {
    const m = seasonKitchen(term, 0, undefined, "plant", prefs);
    expect(m.ingredients).toContain("熟毛豆仁");
    expect(m.ingredients + m.alternative + m.dish).not.toMatch(/魚|肉|蛋|蝦/);
    expect(m.method).not.toMatch(/undefined|，，|、，/);
    expect(m.method).toMatch(/熟透/);
  }
  const egg = example("喜爱食材：鸡蛋\n喜爱汤品：浓汤", "冬至");
  expect(egg.method).toMatch(/雞蛋打散.+淋蛋液.+凝固/);
  const clear = example("喜爱食材：虾仁\n喜爱汤品：清汤", "冬至");
  expect(clear.method).toMatch(/撇沫.+75℃/);
});
