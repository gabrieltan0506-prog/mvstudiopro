import { describe, it, expect } from "vitest";
import {
  menuProfile,
  menuTaste,
  mergeMenuChoices,
  withoutTaste,
} from "./menuTaste";

describe("读者自选饮食偏好", () => {
  const traditional = "口味：清淡\n喜愛食材：魚、牛肉、香菇\n喜愛湯品：粵式湯";
  const simplified = "口味：清淡\n喜爱食材：鱼、牛肉、香菇\n喜爱汤品：粤式汤";
  it("通过有限选项传递偏好，繁简一致，不携带原文", () => {
    const expected = {
      taste: "清淡",
      fish: true,
      beef: true,
      mushroom: true,
      cantonese: true,
    };
    expect(menuProfile(traditional)).toEqual(expected);
    expect(menuProfile(simplified)).toEqual(expected);
    expect(menuProfile(simplified + "\nTEST-PRIVATE-NOTE")).toEqual(expected);
    expect(withoutTaste(traditional)).toBe("");
    expect(withoutTaste("我只方便午休\n" + simplified)).toBe("我只方便午休");
  });
  it("允许只填一项，不将否定、重复和未提供的偏好当成选择", () => {
    expect(menuProfile("喜爱食材：鱼")).toEqual({
      fish: true,
      beef: false,
      mushroom: false,
      cantonese: false,
    });
    expect(menuProfile("喜愛湯品：粵式湯")).toEqual({
      fish: false,
      beef: false,
      mushroom: false,
      cantonese: true,
    });
    expect(menuTaste("口味：姜香")).toBe("薑香");
    expect(menuProfile("喜愛食材：魚、牛肉")).toMatchObject({
      fish: true,
      beef: true,
      mushroom: false,
    });
    expect(menuProfile("喜愛食材：不要魚")).toBeUndefined();
    expect(menuProfile("喜愛湯品：不要粵式湯")).toBeUndefined();
    expect(menuProfile("口味：微辣\n口味：清淡")).toBeUndefined();
    expect(menuProfile(undefined)).toBeUndefined();
  });
  it("仅选偏好不抹掉未改部分、旧时段或过敏信息，整段替换与清除沿用原逻辑", () => {
    const prior = "魚類過敏\n只方便午休\n口味：薑香\n喜愛食材：香菇";
    const next = mergeMenuChoices(prior, "口味：清淡\n喜爱汤品：粤式汤");
    expect(next).toMatch(/魚類過敏\n只方便午休/);
    expect(menuProfile(next)).toMatchObject({
      taste: "清淡",
      fish: false,
      mushroom: true,
      cantonese: true,
    });
    expect(mergeMenuChoices(prior, undefined)).toBe(prior);
    expect(mergeMenuChoices(prior, "")).toBe("");
    expect(mergeMenuChoices(prior, "只方便上午\n口味：微辣")).toBe(
      "只方便上午\n口味：微辣"
    );
  });
});
