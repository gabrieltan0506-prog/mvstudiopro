import type { Level, Observation, Marker } from "./indicators";

type Area = keyof Observation["vector"];
const levels: Record<Area, [string, string, string]> = {
  work: ["先穩交付", "確認權責", "書面定約"],
  money: ["核實支出", "分筆對帳", "落實收款"],
  capacity: ["預留替手", "核對工時", "善用支援"],
  home: ["留意家務", "確認行程", "共同安排"],
};
export function marker(
  area: Area,
  main: Observation[],
  sub?: Observation
): Marker {
  const base = main.reduce((sum, p) => sum + p.vector[area], 0);
  const level = Math.sign(base || sub?.vector[area] || 0) as Level;
  return { level, label: levels[area][level + 1] };
}
