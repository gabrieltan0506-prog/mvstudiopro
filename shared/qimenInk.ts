import { STEM_ELEMENT, type Stem } from "./bazi/constants";

// 王氏署名书 W09 第 953–955 段。道家阴盘天禽随值符，五行属土另见 W36 第 433 段。
export const phaseInk = {
  水: "#4983fc",
  金: "#ff9f00",
  土: "#e77905",
  木: "#10b34b",
  火: "#ff422d",
} as const;
type Phase = keyof typeof phaseInk;
export const doorPhase: Readonly<Record<string, Phase>> = {
  休: "水",
  生: "土",
  伤: "木",
  杜: "木",
  景: "火",
  死: "土",
  惊: "金",
  开: "金",
};
export const starPhase: Readonly<Record<string, Phase>> = {
  蓬: "水",
  任: "土",
  冲: "木",
  辅: "木",
  英: "火",
  芮: "土",
  柱: "金",
  心: "金",
  禽: "土",
};
// 盘面参照用户给出的 2026-12-26 截图，神色独立于门、星及干。
export const godInk: Readonly<Record<string, string>> = {
  值符: phaseInk.土,
  腾蛇: phaseInk.火,
  太阴: phaseInk.金,
  六合: phaseInk.木,
  白虎: phaseInk.金,
  玄武: phaseInk.水,
  九地: phaseInk.土,
  九天: phaseInk.金,
};
export function symbolStyle(name: string) {
  const phase =
    doorPhase[name] ?? starPhase[name] ?? STEM_ELEMENT[name as Stem];
  if (!phaseInk[phase]) throw Error("星门五行不明");
  return { color: phaseInk[phase], fontWeight: 400 };
}
export function symbolCss(name: string) {
  return `color:${symbolStyle(name).color};font-weight:400`;
}

// 每个寄干独立取色。只把天干表中的单字写进盘面，避免将外部文本当作标签。
export function stemChars(value: string) {
  const chars = Array.from(value);
  if (!chars.length || chars.some(c => !STEM_ELEMENT[c as Stem]))
    throw Error("天地盘天干不明");
  return chars;
}

export function coloredStems(value: string) {
  return stemChars(value)
    .map(c => `<span data-stem="${c}" style="${symbolCss(c)}">${c}</span>`)
    .join("");
}
