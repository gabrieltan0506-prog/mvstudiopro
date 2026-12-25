import { buildBaziChart } from "../../../../shared/bazi";
import { interactiveView } from "../interactive";
import { createFullReport } from "../report";
import { updateWeeklyPlan } from "../weekly";
import { describe, expect, it } from "vitest";
import { seasonKitchen } from "./seasonKitchen";
import { menuTaste } from "../menuTaste";
import { scheduleNote } from "../plans";
import { createWeeklyPlan, weekMenu, weeklyView } from "../weekly";
import { libraries } from "../issue";
import { factsFor } from "../chatFacts";
import { interfaceText } from "../language";
import type { WeeklyPlan } from "../../../../shared/fullReportWeekly";

const cycle = {
  term: "冬至",
  year: 0 as const,
  main: 4,
  partner: 0,
  use: "制" as const,
};
const profile = { tone: 1, accent: 1, cycles: [cycle] };
const get = (v: string) =>
  seasonKitchen("冬至", 0, profile, undefined, menuTaste(v));
describe("节气菜汤的口味、理由与限制", () => {
  it("用量和做法随口味变化，否定或混杂的补充不当成饮食选择", () => {
    const mild = get("口味：清淡"),
      sour = get("口味：酸香");
    expect(mild.ingredients).toContain("蔥花2克");
    expect(sour.ingredients).toContain("米醋3毫升");
    expect(sour.method).toMatch(/黑豆.+豆苗.+米醋/);
    expect(sour.reason).toMatch(/水制火.+黑豆.+豌豆苗.+微酸/);
    expect(menuTaste("不喜欢微辣")).toBeUndefined();
    expect(menuTaste("口味：蒜香，但我还没决定\n口味：清淡")).toBeUndefined();
    expect(menuTaste("口味：蒜香 不接受这类口味")).toBeUndefined();
    expect(scheduleNote("口味：微辣")).toBeUndefined();
    expect(scheduleNote("希望在午休\n口味：薑香")).toBe(
      scheduleNote("希望在午休")
    );
  });
  it("按盘取用影响选菜，审定过的依据落在对应节气，不泄漏到别盘", () => {
    const reviewed = { ...cycle, basis: "本段測試理由。" };
    const first = seasonKitchen("冬至", 0, { ...profile, cycles: [reviewed] });
    const second = seasonKitchen("冬至", 0, {
      ...profile,
      cycles: [{ ...cycle, main: 3, partner: 4, use: "洩" }],
    });
    expect(first.reason).toContain("本段測試理由");
    expect(second.reason).not.toContain("本段測試理由");
    expect(second.reason).toContain("金洩土");
    expect(second.ingredients).not.toEqual(first.ingredients);
    expect(second.method).not.toEqual(first.method);
  });
  it("周表与问答取同菜、理由和用量，过敏时两端都隐藏", () => {
    const lib = libraries(),
      subjectId = "meal-taste-001";
    const create = (supplement: string) =>
      createWeeklyPlan({
        subjectId,
        lib,
        start: "2026-12-23",
        endExclusive: "2027-12-23",
        answers: { subjectId, values: { supplement } },
      });
    const facts = (plan: WeeklyPlan) =>
      factsFor(
        {
          scope: "weekly",
          requestId: "test-request",
          conversationId: "test-conversation",
          reference: { week: 1 },
          question: "口味和选材？",
          confirmedPoints: 0,
        },
        { plan, points: 0 },
        false
      );
    const plan = create("口味：酸香");
    const menu = weekMenu(plan, plan.weeks[0])[0].meal;
    const guide = weeklyView(plan, lib).guides![0].meal!;
    expect(guide.method).toContain(interfaceText(menu.reason));
    expect(guide.ingredients).toContain("米醋");
    expect(facts(plan)[0].text).toContain(interfaceText(menu.reason));
    const allergy = create("口味：酸香\n豆类过敏");
    expect(weekMenu(allergy, allergy.weeks[0])).toEqual([]);
    expect(weeklyView(allergy, lib).guides!.every(t => !t.meal)).toBe(true);
    expect(facts(allergy).some(v => v.sources[0].id.startsWith("menu-"))).toBe(
      false
    );
  });
});
it("读者选鱼、牛肉、香菇与粤式汤后，月历、周表及两处问答同菜，限制优先并可恢复", async () => {
  const lib = libraries(),
    subjectId = "test-reader-menu-012";
  const chart = buildBaziChart({
    year: 1991,
    month: 8,
    day: 19,
    hour: 10,
    minute: 0,
    gender: "female",
    timezoneOffsetMinutes: 480,
    trueSolarTime: false,
    autoChinaDst: false,
  });
  const input = {
    subjectId,
    pillars: Object.values(chart.pillars).map(p => p.ganzhi),
    luck: chart.luck.steps.map(l => ({
      start: l.startLocal.slice(0, 10),
      pillar: l.ganzhi,
    })),
    startMonth: "2026-12",
  };
  const values = {
    supplement: "口味：清淡\n喜爱食材：鱼、牛肉、香菇\n喜爱汤品：粤式汤",
  };
  const reader = { role: "user" as const, subjectId };
  const report = createFullReport(reader, input, lib, { subjectId, values });
  const plan = createWeeklyPlan({
    subjectId,
    lib,
    start: "2026-12-23",
    endExclusive: "2027-12-23",
    kitchen: report.kitchen,
    answers: { subjectId, values },
  });
  const guide = weeklyView(plan, lib).guides![0].meal!;
  const view = interactiveView(report);
  const menu = weekMenu(plan, plan.weeks[0])[0].meal;
  const day = view.wellness.find(
    t => t.start <= "2026-12-23" && t.endExclusive > "2026-12-23"
  );
  expect(day?.menu).toEqual(guide);
  expect(menu.dish).toContain("滾湯");
  expect(menu.ingredients).toMatch(/魚片|牛肉片/);
  expect(guide.method).toContain(interfaceText(menu.reason));
  const facts = (scope: "weekly" | "wellness", which: WeeklyPlan) =>
    factsFor(
      {
        scope,
        requestId: "test-request",
        conversationId: "test-conversation",
        reference: scope === "weekly" ? { week: 1 } : { month: "2026-12" },
        question: "吃什么菜？",
        confirmedPoints: 0,
      },
      { report, plan: which, points: 0 },
      false
    );
  for (const scope of ["weekly", "wellness"] as const) {
    const list = facts(scope, plan);
    expect(
      list.some(
        f =>
          f.text.includes(guide.dish) &&
          f.text.includes(interfaceText(menu.reason))
      )
    ).toBe(true);
  }
  const change = (p: WeeklyPlan, supplement: string) =>
    updateWeeklyPlan({
      subjectId,
      lib,
      plan: p,
      event: {
        type: "preferences",
        week: 1,
        revision: p.revision,
        values: { supplement },
      },
    });
  const blocked = await change(plan, "鱼类过敏");
  const updated = await change(blocked, values.supplement);
  expect(updated.answers.supplement).toContain("鱼类过敏");
  expect(weekMenu(updated, updated.weeks[0])).toEqual([]);
  expect(weeklyView(updated, lib).guides!.every(g => !g.meal)).toBe(true);
  for (const scope of ["weekly", "wellness"] as const)
    expect(facts(scope, updated).some(f => f.text.includes(guide.dish))).toBe(
      false
    );
  const cleared = await change(updated, "");
  expect(weekMenu(cleared, cleared.weeks[0])[0].meal.dish).not.toEqual(
    menu.dish
  );
}, 30000);
