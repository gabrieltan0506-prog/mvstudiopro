import {
  cuisines,
  foods,
  flavors,
  soups,
  type MealCuisine,
  type MealFood,
  type MealSoup,
} from "../../../shared/fullReportMealOptions";
import { toSimplifiedChinese } from "../simplifiedChinese";

// 补充栏原文只留在原有私密字段。只把明确选择的白名单值传入食谱。
export type MenuTaste = Exclude<(typeof flavors)[number], "姜香"> | "薑香";
export type MenuProfile = {
  taste?: MenuTaste;
  fish: boolean;
  beef: boolean;
  mushroom: boolean;
  cantonese: boolean;
  foods?: MealFood[];
  cuisine?: MealCuisine;
  soup?: MealSoup;
};
type Choice =
  | { key: "taste"; value: MenuTaste }
  | { key: "foods"; value: MealFood[] }
  | { key: "cuisine"; value: MealCuisine }
  | { key: "soup"; value: MealSoup };
function choice(raw: string): Choice | undefined {
  const value = toSimplifiedChinese(
    raw
      .trim()
      .normalize("NFKC")
      .replace(/[。!]$/, "")
  );
  const tag = /^(口味(?:偏好)?|喜爱食材|喜爱汤品|喜爱菜系):\s*(.+)$/.exec(
    value
  );
  if (tag?.[1] === "喜爱菜系") {
    const cuisine = cuisines.find(s => s === tag[2]);
    return cuisine ? { key: "cuisine", value: cuisine } : undefined;
  }
  if (tag?.[1] === "喜爱汤品") {
    const soup = soups.find(s => s === tag[2]);
    return soup ? { key: "soup", value: soup } : undefined;
  }
  if (tag?.[1] === "喜爱食材") {
    const list = tag[2].split("、").map(f => f.trim());
    const selected = foods.filter(f => list.includes(f));
    return selected.length === list.length
      ? { key: "foods", value: selected }
      : undefined;
  }
  const taste = tag?.[2] ?? /^我?(?:偏爱|喜欢|偏好)\s*(.+)$/.exec(value)?.[1];
  const flavor = flavors.find(f => f === taste);
  return flavor
    ? { key: "taste", value: flavor === "姜香" ? "薑香" : flavor }
    : undefined;
}
const parts = (text: string) =>
  text
    .split(/[\n，,；;]/)
    .map(v => v.trim())
    .filter(Boolean);
export function menuProfile(text = ""): MenuProfile | undefined {
  const picks = parts(text)
    .map(choice)
    .filter((v): v is Choice => v !== undefined);
  if (!picks.length || new Set(picks.map(v => v.key)).size !== picks.length)
    return undefined;
  const selected = picks.find(v => v.key === "foods")?.value ?? [];
  const soup = picks.find(v => v.key === "soup")?.value;
  const cuisine = picks.find(v => v.key === "cuisine")?.value;
  const regional =
    !!cuisine ||
    !!(soup && soup !== "粤式汤") ||
    selected.some(f => !["鱼", "牛肉", "香菇"].includes(f));
  return {
    taste: picks.find(v => v.key === "taste")?.value,
    fish: selected.includes("鱼"),
    beef: selected.includes("牛肉"),
    mushroom: selected.includes("香菇"),
    cantonese: soup === "粤式汤",
    // 旧问卷的三种食材与粤式汤保留原已审菜谱和排印结果。
    ...(regional ? { foods: selected, cuisine, soup } : {}),
  };
}
export function menuTaste(text = ""): MenuTaste | undefined {
  return menuProfile(text)?.taste;
}
export function withoutTaste(text: string) {
  if (!menuProfile(text)) return text;
  return parts(text)
    .filter(s => !choice(s))
    .join("，");
}
// 仅修改偏好时保留旧时段、过敏说明与未改的偏好。显式清空或整段替换仍由问卷原逻辑处理。
export function mergeMenuChoices(
  previous: string | undefined,
  next: string | undefined
) {
  if (next === undefined) return previous;
  if (!previous || !menuProfile(next) || withoutTaste(next)) return next;
  const keys = new Set(parts(next).map(s => choice(s)?.key));
  const rest = parts(previous).filter(s => !keys.has(choice(s)?.key));
  return [...rest, next].join("\n");
}
