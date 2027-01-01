import type { Branch } from "./bazi/constants";
import { BRANCH_SIX_COMBINES } from "./bazi/relations";
import { doorPressure } from "./bazi/yinMarks";

// 《陰盤奇門》第23页，地支符合八门。谭博第十五讲例九另见景门取午。
// 门的原支不随盘转。实际落宫只用来重判门迫，不用落宫的地支取合。
const origins = new Map<string, Branch>([
  ["休", "子"],
  ["生", "寅"],
  ["伤", "卯"],
  ["杜", "巳"],
  ["景", "午"],
  ["死", "申"],
  ["惊", "酉"],
  ["开", "亥"],
]);

export function pressureCombination(n: number, door: string) {
  const origin = origins.get(door);
  if (
    !origin ||
    !Number.isInteger(n) ||
    n < 1 ||
    n > 9 ||
    !doorPressure(n, door)
  )
    return null;
  for (const [a, b] of BRANCH_SIX_COMBINES) {
    if (origin !== a && origin !== b) continue;
    const partner = origin === a ? b : a;
    const label = door + "门取" + origin + "，用" + partner + "合" + origin;
    return { origin, partner, label };
  }
  return null;
}

export function pressureGuidance(
  n: number,
  door: string,
  opposite?: { sky: string; ground: string }
) {
  const pair = pressureCombination(n, door);
  if (!pair) return "";
  // 丁加戊只看巽宫的天、地主干，寄干不能单独成格。
  const protect =
    n === 6 && opposite?.sky[0] === "丁" && opposite.ground[0] === "戊"
      ? "保留巽宫丁加戊。"
      : "只处理本门，保留对宫原物。";
  return (
    "地支六合 · " + pair.label + "。" + protect + "原盘仍标门迫，其他四害另核。"
  );
}
