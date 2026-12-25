import {
  selfCombineOf,
  selfCombineAffection,
  SEAL_FOOD_SELF_COMBINE_NOTE_ZH,
  type Stem,
} from "../../../../shared/bazi";
import type { Natal } from "./structure";

type Chart = Natal["details"];
const columns = ["year", "month", "day", "hour"] as const;

// 舊訂單和新排盤都從已生效的原局關係讀取。自合看同柱藏干，取財官仍由 gainTools 判定。
export function selfNotes(a: Chart) {
  return a.cards.flatMap((card, i) => {
    if (
      !a.links.some(
        l =>
          l.label === "自合" &&
          l.positions.length === 2 &&
          l.positions.every(p => p === card.name) &&
          l.chars.join("") === card.pillar
      )
    )
      return [];
    const stem = card.pillar[0] as Stem;
    const hit = selfCombineOf(stem, card.branch);
    const hidden = card.hidden.find(h => h.stem === hit?.hiddenStem);
    if (!hit || !hidden) throw Error("自合與本柱藏干不符");
    const info = selfCombineAffection(a.cards[2].pillar[0] as Stem, {
      position: columns[i],
      ganzhi: card.pillar,
      stem,
      hiddenStem: hit.hiddenStem,
    });
    const pair = info.pairZh
      .replaceAll("伤", "傷")
      .replaceAll("财", "財")
      .replaceAll("杀", "殺");
    const title = card.name + "柱" + card.pillar + "自合";
    const detail =
      card.name +
      "干" +
      stem +
      "（" +
      card.god +
      "）合本柱" +
      card.branch +
      "中" +
      hidden.stem +
      "（" +
      hidden.god +
      "）。";
    const gain = a.routes.findIndex(
      r =>
        r.way === "合" &&
        r.by.startsWith(card.name + "干") &&
        r.to.startsWith(card.name + "支") &&
        r.to.includes("中藏")
    );
    const sealFood = info.noteZh === SEAL_FOOD_SELF_COMBINE_NOTE_ZH;
    const meaning = sealFood
      ? pair +
        "，合則有情。學來的方法能幫你把判斷說清楚，靠的是學問和口碑，這一合不另算收入。"
      : gain >= 0
        ? pair +
          "。合的是" +
          hidden.stem +
          "，能取到什麼還要看同一支中藏的財官。"
        : pair + "。兩者在同一柱裡相連，不能單憑這一合就斷定能得財或得職位。";
    return [
      { i, title, detail, meaning, gain, sealFood, partner: hidden.stem },
    ];
  });
}

// “家中孤字”和印合食伤的贵气分开看，不能把自合写成新增的财路或改动配色锚点。
export function sealTalent(a: Chart) {
  return selfNotes(a)
    .filter(n => n.sealFood)
    .map(n => n.title + "，貴在能把所學講出自己的見解，靠學問與談吐建立口碑。")
    .join("");
}
