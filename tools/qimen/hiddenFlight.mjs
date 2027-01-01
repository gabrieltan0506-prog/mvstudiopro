import { beforeHost } from "./hiddenOrigin.mjs";
import { hiddenVariants } from "../../shared/bazi/yinHidden.ts";
import { palace } from "./chart.mjs";

// W27 ¶634–635 按宫数飞布，与 W09 的外八宫转排分开。
// 寄坤之前的值使落点按原盘记录取，坤宫只取本位地干，中干只计一次。
export function hiddenFlight(c) {
  if (
    c?.method !== "yinpan" ||
    c.purpose !== "question" ||
    c.manual ||
    !c.time ||
    c.chief !== c.gate ||
    c.cells[1].shiftedOuter !== undefined
  )
    return null;
  const origin =
    c.gate === 2 ? beforeHost(c) : { chief: c.chief, gate: c.gate };
  if (!origin) return null;
  const { gate } = origin;
  const { first } = hiddenVariants(c, 5, c.head);
  const rows = Array.from({ length: 9 }, (_, i) => {
    const n = i + 1;
    // 让值使位对应时干，沿用同一个阳顺阴逆的九干序列。
    const offset = (n - gate + 9) % 9;
    const before = hiddenVariants(c, 1 + ((4 + offset) % 9), c.head).a;
    const ground = n === 5 ? c.center : c.cells[n].ground[0];
    return { n, ground, before };
  });
  const count = rows.filter(r => r.ground === r.before).length;
  if (
    rows[origin.chief - 1].ground !== first ||
    new Set(rows.map(r => r.ground)).size !== 9 ||
    (count !== 0 && count !== 9)
  )
    return null;
  const matched = count === 9;
  const after = matched
    ? rows.map(r => hiddenVariants(c, r.n, c.head).a)
    : null;
  const source =
    c.pillars[3][0] === "甲" ? "甲时按旬首所遁" + first : "时干" + first;
  const note =
    "W27 第 634–635 段 · " +
    source +
    "从" +
    palace(gate) +
    "宫" +
    (c.dun === "阳" ? "顺" : "逆") +
    "飞。" +
    (matched
      ? "九宫暗干与地盘逐一相同，按此法取暗干伏吟。" +
        (gate === 5
          ? "已从中宫起飞，入中后排列不变。"
          : "以" + first + "入中重排。")
      : "九宫暗干与地盘均不同。仅寄后同宫，按此法不取暗干伏吟。") +
    (c.gate === 2 ? "寄前取位是本页复核约定。" : "");
  return { gate, rows, matched, after, note };
}
