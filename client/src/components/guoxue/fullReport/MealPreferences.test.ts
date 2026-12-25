import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { weeklyAnswers } from "@shared/fullReportWeekly";
import {
  MealPreferences,
  mealAnswers,
  mealError,
  purchaseMeal,
} from "./MealPreferences";
import {
  menuProfile,
  mergeMenuChoices,
} from "../../../../../server/services/fullReport/menuTaste";
import { hideMenu } from "../../../../../server/services/fullReport/plans";

it("不预选，原有年龄、时段及其他隐私不回显", () => {
  const html = renderToStaticMarkup(
    React.createElement(MealPreferences, {
      draft: {},
      hasSupplement: true,
      onChange: () => {
        throw Error("渲染不应提交");
      },
    })
  );
  for (const word of [
    "口味",
    "食材",
    "过敏",
    "忌口",
    "粤式汤",
    "其他偏好",
    "未选项保留",
  ])
    expect(html).toContain(word);
  expect(html).not.toContain('checked=""');
  expect(mealAnswers({})).toEqual({});
  expect(mergeMenuChoices("午休", mealAnswers({}).supplement)).toBe("午休");
});

it("每项单独可选，完整选择能进入菜单引擎，不改变过敏优先级", () => {
  for (const flavor of ["清淡", "姜香", "蒜香", "酸香", "微辣"] as const) {
    const set = weeklyAnswers.parse(
      mealAnswers({
        flavor,
        foods: ["鱼", "牛肉", "香菇"],
        soup: "粤式汤",
        menuStyle: "steam",
        restrictFood: "yes",
      })
    );
    expect(set.menuStyle).toBe("steam");
    expect(menuProfile(set.supplement)).toEqual({
      taste: flavor.replace("姜", "薑"),
      fish: true,
      beef: true,
      mushroom: true,
      cantonese: true,
    });
    expect(hideMenu(set)).toBe(true);
  }
  const supplement = mealAnswers({ foods: ["鱼"] }).supplement;
  const combined = mergeMenuChoices(
    "牛肉过敏\n口味：酸香\n喜爱食材：牛肉",
    supplement
  );
  expect(menuProfile(combined)).toMatchObject({
    fish: true,
    beef: false,
    taste: "酸香",
  });
  expect(hideMenu({ supplement: combined })).toBe(true);
  expect(
    menuProfile(mealAnswers({ soup: "粤式汤" }).supplement)?.cantonese
  ).toBe(true);
});
it("补充保留其他自由文字，叠加后不可超长，防止重复口味使选择失效", () => {
  expect(mealError({ note: "我爱吃面，方便午休" })).toBe("");
  expect(mealError({ note: "a".repeat(2000), soup: "粤式汤" })).toContain(
    "2000"
  );
  expect(mealError({ note: "午休\n口味：酸香", flavor: "清淡" })).toContain(
    "选项"
  );
  expect(mealError({ note: "我喜欢酸香", flavor: "清淡" })).toContain("选项");
});

import { cuisines, foods, soups } from "@shared/fullReportMealOptions";
import { purchaseSchema } from "@shared/fullReportOrder";

it("首购不预设答案，不收病史文字，食材与菜系覆盖服务端枚举", () => {
  const html = renderToStaticMarkup(
    React.createElement(MealPreferences, {
      draft: {},
      purchase: true,
      onChange: () => {
        throw Error("渲染不应提交");
      },
    })
  );
  expect(html).toContain("有食物过敏吗？");
  expect(html).toContain("有忌口或医嘱饮食限制吗？");
  expect(html).not.toContain("textarea");
  expect(html).not.toContain('checked=""');
  expect(foods.length).toBeGreaterThanOrEqual(20);
  expect(cuisines.length).toBeGreaterThanOrEqual(10);
  for (const item of [...cuisines, ...foods, ...soups])
    expect(html).toContain(item);
  expect(purchaseMeal({}, false)).toBeUndefined();
  expect(purchaseMeal({ allergy: "no" }, false)).toBeUndefined();
  expect(
    purchaseMeal({ note: "不应保存", flavor: "清淡", foods: ["鸡肉"] }, true)
  ).toEqual({ restrictFood: "skip" });
});

it("首购过敏和忌口独立询问，只传合并值，优先保留已知限制", () => {
  for (const allergy of ["yes", "no", "skip"] as const) {
    for (const avoidance of ["yes", "no", "skip"] as const) {
      const limited = allergy === "yes" || avoidance === "yes";
      const answers = purchaseMeal(
        { allergy, avoidance, note: "原文绝不传" },
        false
      );
      expect(answers).toEqual({
        restrictFood: limited
          ? "yes"
          : allergy === "no" && avoidance === "no"
            ? "no"
            : "skip",
      });
      expect(purchaseMeal({ allergy, avoidance }, true)).toEqual({
        restrictFood: limited ? "yes" : "skip",
      });
      expect(hideMenu(answers!)).toBe(limited);
    }
  }
  expect(mealAnswers({ restrictFood: "yes", allergy: "no" }).restrictFood).toBe(
    "yes"
  );
  expect(
    mealAnswers({ restrictFood: "yes", avoidance: "skip", allergy: "no" })
      .restrictFood
  ).toBe("yes");
  expect(
    mealAnswers({ restrictFood: "yes", avoidance: "no", allergy: "no" })
      .restrictFood
  ).toBe("no");
});

it.each(["ordinary", "personal", "commission"])(
  "首购 %s 所选食材菜系与汤品可被后端识别",
  edition => {
    for (const cuisine of cuisines) {
      const meal = purchaseMeal(
        {
          flavor: "酸香",
          foods: [...foods],
          menuStyle: "steam",
          cuisine,
          soup: "菌菇汤",
          allergy: "no",
          avoidance: "no",
          note: "不传文字",
        },
        false
      );
      const result = purchaseSchema.parse({
        product: "book",
        edition,
        requestId: "00000000-0000-4000-8000-000000000001",
        confirm: true,
        confirmedPoints: 500,
        profile: {
          gender: "female",
          birth: { year: 1991, month: 8, day: 19, hour: 10, minute: 0 },
          bornInMainlandChina: true,
        },
        meal,
      });
      if (result.product !== "book") throw Error("首购产品错误");
      expect(result.meal).toEqual(meal);
      expect(result.meal?.supplement).not.toContain("不传文字");
      expect(menuProfile(result.meal?.supplement)).toMatchObject({
        foods,
        cuisine,
        soup: "菌菇汤",
        taste: "酸香",
      });
      expect(hideMenu(result.meal!)).toBe(false);
    }
  }
);
