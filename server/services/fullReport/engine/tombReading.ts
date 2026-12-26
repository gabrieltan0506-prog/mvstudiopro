import {
  weiXuDirection,
  type Stem,
  type PositionedPillar,
} from "../../../../shared/bazi";
import type { Natal } from "./structure";

type Chart = Natal["details"];
const places = ["year", "month", "day", "hour"] as const;

// 用柱位还原旧订单，不能把历史 links 的字序当成施力方向。
export function tombReading(a: Chart) {
  const pillars: PositionedPillar[] = a.cards.map((c, i) => ({
    position: places[i],
    branch: c.branch,
    stem: c.pillar[0] as Stem,
  }));
  const links = (kind: string, chars: string) =>
    a.links.flatMap(l => {
      if (!l.label.startsWith(kind) || l.chars.length !== 2) return [];
      const pair = l.chars.join("");
      if (pair !== chars && pair !== chars[1] + chars[0]) return [];
      const [i, j] = l.positions.map((p, k) =>
        a.cards.findIndex(c => c.name === p && c.branch === l.chars[k])
      );
      return i < 0 || j < 0
        ? []
        : [pair === chars ? { wei: i, other: j } : { wei: j, other: i }];
    });
  const pairs = links("刑", "未戌").map(({ wei, other }) => {
    const dir = weiXuDirection(pillars[wei], pillars[other], pillars);
    const from = places.findIndex(p => p === dir.from);
    return {
      wei,
      xu: other,
      from,
      to: from < 0 ? -1 : from === wei ? other : wei,
    };
  });
  if (!pairs.length) return;
  const strong = pairs.every(p => p.from === p.wei)
    ? "未"
    : pairs.every(p => p.from === p.xu)
      ? "戌"
      : "";
  const tied = pairs.some(p =>
    a.links.some(
      l => l.label === "自合" && l.positions[0] === a.cards[p.xu].name
    )
  );
  const direction =
    strong === "未"
      ? "未較強，未中丁火制戌中辛金。"
      : strong === "戌"
        ? "戌較強，戌中辛金制未中乙木。"
        : "未戌相刑，未見一方穩佔上風。";
  const tip =
    direction +
    (tied ? "戌雖有本柱自合，仍與未相刑。" : "") +
    "兩邊都有消耗，先核對要求再動手，免得返工。";
  const water = links("穿", "未子").filter(w =>
    pairs.some(p => p.wei === w.wei)
  );
  const gap = water.length && water.every(w => Math.abs(w.wei - w.other) > 1);
  const harm = water.length
    ? (gap ? "隔柱先看輕。" : "") +
      "子水強時，未中丁火受制" +
      (strong === "未" ? "，制辛的力道會減弱" : "") +
      "。未強則土制子水。不能直接把未的分量減半。"
    : "";
  return { pairs, tip, harm, strong };
}

// 大运只用当令字。流年和运各自引动原局，不将两者互刑，也不以流月单独断开库。
export function tombPeriod(
  a: Chart,
  pillar: string,
  phases: readonly { start: string; active: string }[],
  date?: string
) {
  const reading = tombReading(a);
  if (!reading) return "";
  const { harm, strong } = reading;
  const parts = phases.flatMap((p, i) => {
    if (date && (date < p.start || phases[i + 1]?.start <= date)) return [];
    const active = p.active;
    const year = pillar[1];
    const seen = (b: string) => year === b || active.includes(b);
    const notes: string[] = [];
    if (seen("未") || seen("戌")) {
      if (strong === "未")
        notes.push(
          seen("未")
            ? "未再臨，丁火制辛，留意因標準不同而返工"
            : "戌再臨，原有的刑又被牽動，先對齊兩邊的期限"
        );
      else if (strong === "戌")
        notes.push(
          seen("戌")
            ? "戌再臨，原局戌制未的作用更明顯"
            : "未再臨，要重看戌中辛對未中乙的影響"
        );
      else notes.push("未戌再相刑，先核對兩邊的要求");
    }
    if (harm && (seen("子") || seen("未"))) {
      notes.push(
        seen("子")
          ? "子未穿加重，若水勢轉強，未中丁火受制"
          : "子未穿加重，留意臨時開支"
      );
    }
    if (!notes.length) return [];
    return [
      (phases.length > 1 ? p.start + "起，" : "") +
        (active.length === 2 ? "月柱代運" : "運看") +
        active +
        "，流年" +
        pillar +
        "。" +
        notes.join("。") +
        "。",
    ];
  });
  return parts.join("");
}
