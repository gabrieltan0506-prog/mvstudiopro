import { expect, it } from "vitest";
import { cantoneseKitchen } from "./cantoneseKitchen";
import { menuProfile } from "../menuTaste";

const profile = menuProfile(
  "口味：清淡\n喜愛食材：魚、牛肉、香菇\n喜愛湯品：粵式湯"
)!;
const params = {
  year: 1,
  term: "清明",
  main: 2,
  partner: 0,
  use: "平",
  basis: "木土配色。",
  profile,
};
it("熟毛豆後鋪、粵湯依偏好及時間另選火候", () => {
  const steam = cantoneseKitchen(params)!;
  expect(steam.method).toContain("南瓜先蒸熱，再鋪熟毛豆");
  const slow = { ...params, term: "霜降", main: 3, partner: 2 };
  expect(cantoneseKitchen(slow)?.dish).toBe("白蘿蔔栗子牛腱湯");
  expect(cantoneseKitchen({ ...slow, style: "quick" })?.dish).toContain(
    "牛肉片滾湯"
  );
  const plant = cantoneseKitchen({ ...slow, style: "plant" })!;
  expect(plant.ingredients + plant.method + plant.reason).not.toMatch(/魚|牛/);
});
it("黑木耳保留切法，配菜分開下鍋", () => {
  const dish = cantoneseKitchen({
    ...params,
    year: 0,
    term: "小寒",
    main: 4,
    partner: 0,
    use: "制",
  })!;
  expect(dish.method).toContain("萵筍切斜片");
  expect(dish.method).toContain("先炒熟木耳");
});
