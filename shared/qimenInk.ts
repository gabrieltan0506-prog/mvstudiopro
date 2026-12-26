// 王氏署名书 W09 第 953–955 段。道家阴盘天禽随值符，五行属土另见 W36 第 433 段。
export const phaseInk = {
  水: "#174f91",
  金: "#775600",
  土: "#873f1e",
  木: "#126044",
  火: "#ad2330",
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
export function symbolInk(name: string) {
  const phase = doorPhase[name] ?? starPhase[name];
  if (!phaseInk[phase]) throw Error("星门五行不明");
  return phaseInk[phase];
}
