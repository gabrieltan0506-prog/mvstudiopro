import { expect, it } from "vitest";
import { kitchenProfile } from "./report";
import { screening } from "./personalCare";
import { seasonKitchen } from "./book/seasonKitchen";
import {
  createWeeklyPlan,
  weekMenu,
  weeklyView,
  updateWeeklyPlan,
} from "./weekly";
import { libraries } from "./issue";
import { factsFor } from "./chatFacts";
import { interfaceText } from "./language";
const lib = libraries(),
  subjectId = "test-care-001";
const kitchen = kitchenProfile({
  subjectId,
  startMonth: "2026-12",
  pillars: ["乙丑", "丙寅", "丙辰", "壬辰"],
  luck: [],
  ageAtIssue: 54,
});
const create = () =>
  createWeeklyPlan({
    subjectId,
    start: "2026-12-23",
    endExclusive: "2027-12-23",
    lib,
    kitchen,
  });
it("同一节气按日干与月令选主菜和配菜，两年仍有48道主菜，年龄不决定食谱", () => {
  const dishes = new Set<string>();
  const style = { ...kitchen, tone: 3 };
  let different = 0;
  for (const t of lib.seasons.terms)
    for (const n of [0, 1] as const) {
      const m = seasonKitchen(t.nameCN, n, kitchen);
      dishes.add(m.dish);
      if (m.dish !== seasonKitchen(t.nameCN, n, style).dish) different++;
      expect(m).toEqual(seasonKitchen(t.nameCN, n, { ...kitchen, age: 26 }));
      expect(
        seasonKitchen(t.nameCN, n, kitchen, "plant").ingredients
      ).not.toContain("蛋");
      expect(seasonKitchen(t.nameCN, n, kitchen, "seasonal")).toEqual(
        seasonKitchen(t.nameCN, n)
      );
    }
  expect(dishes.size).toBe(48);
  expect(different).toBeGreaterThan(0);
});
it("跨节周、第二年开头、网页与每周菜谱问答一致；限制覆盖菜式和替换", async () => {
  const plan = create(),
    view = weeklyView(plan, lib);
  for (const week of plan.weeks) {
    const menus = weekMenu(plan, week);
    expect(menus).toHaveLength(week.terms.length);
    for (const t of menus) {
      const g = view.guides!.find(
        g => g.start <= t.start && t.start < g.endExclusive
      )!;
      expect(g.meal?.ingredients).toBe(interfaceText(t.meal.ingredients));
    }
  }
  const facts = (p: typeof plan) =>
    factsFor(
      {
        scope: "weekly",
        requestId: "test-request",
        conversationId: "test-conversation",
        reference: { week: 1 },
        question: "吃什么菜？",
        confirmedPoints: 0,
      },
      { plan: p, points: 0 },
      false
    );
  expect(facts(plan)[0].text).toContain(view.guides![0].meal!.dish);
  const restricted = await updateWeeklyPlan({
    plan,
    subjectId,
    lib,
    event: {
      week: 1,
      revision: 0,
      type: "preferences",
      values: { restrictFood: "yes" },
    },
  });
  expect(restricted.kitchen).toEqual(kitchen);
  expect(weeklyView(restricted, lib).guides!.every(g => !g.meal)).toBe(true);
  expect(facts(restricted).some(v => v.sources[0].id.startsWith("menu-"))).toBe(
    false
  );
  expect(view).not.toHaveProperty("kitchen");
});
it("仅按已证实年龄给出筛查提示", () => {
  expect(screening().join()).not.toMatch(/血壓|腸鏡/);
  expect(screening(17).join()).toContain("兒科");
  expect(screening(39).join()).toContain("三至五年");
  expect(screening(40).join()).toContain("過去一年");
  expect(screening(44).join()).not.toContain("腸鏡");
  expect(screening(45).join()).toContain("腸鏡");
  expect(screening(76).join()).not.toContain("腸鏡");
});

it("跨节周按日引用对应的穿衣内容，单问衣着不附菜谱", () => {
  const plan = create();
  const view = weeklyView(plan, lib);
  const cross = plan.weeks.filter(w => w.terms.length === 2);
  expect(cross.length).toBeGreaterThan(0);
  for (const week of cross) {
    for (const term of week.terms) {
      const rows = factsFor(
        {
          scope: "weekly",
          requestId: "test-request",
          conversationId: "test-conversation",
          reference: { week: week.index, date: term.start },
          question: "這天穿什麼？",
          confirmedPoints: 0,
        },
        { plan, points: 0 },
        false
      );
      const guide = view.guides!.find(
        g => g.start <= term.start && term.start < g.endExclusive
      )!;
      expect(
        rows.filter(r => r.sources[0].id.startsWith("wear-"))
      ).toHaveLength(1);
      expect(rows[0].text).toBe(term.name + "：" + guide.clothing);
      expect(rows.some(r => r.sources[0].id.startsWith("menu-"))).toBe(false);
    }
  }
});
