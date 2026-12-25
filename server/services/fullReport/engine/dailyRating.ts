import type { DayTrace } from "./dayAdvice";

const knots = [
  [0, 1],
  [5, 1.5],
  [15, 2.5],
  [30, 3],
  [45, 3.5],
  [55, 4.5],
  [60, 5],
] as const;
const areas = ["capacity", "money", "work", "home"] as const;
// 固定一轮六十甲子作参照，不受出书日截断或选取的月份影响。
export function dailyRating(
  cycle: readonly number[],
  layers: DayTrace["layers"],
  student: boolean
) {
  if (cycle.length !== 60 || cycle.some(v => !Number.isFinite(v)))
    throw Error("流日基準缺漏");
  const { luck, annual, month, day } = layers;
  const value = day.balance;
  const rank = cycle.reduce(
    (r, v) => r + (v < value ? 1 : v === value ? 0.5 : 0),
    0
  );
  const index = knots.findIndex(([hi], i) => i > 0 && rank <= hi);
  const [a, lo] = knots[index - 1],
    [b, hi] = knots[index];
  let base = lo + ((rank - a) * (hi - lo)) / (b - a);
  if (value <= 0) base = Math.min(3.4, base);
  if (!Object.values(day.vector).some(Boolean)) base = 3;
  let echo = 0;
  const signals: string[] = [];
  const labels = {
    capacity: "支援",
    money: "財運",
    work: student ? "學業" : "事業",
    home: "家庭",
  };
  for (const area of areas) {
    const direction = day.vector[area];
    if (!direction || month.vector[area] !== direction) continue;
    const major = [luck.vector[area], annual.vector[area]];
    if (!major.includes(direction) || major.some(n => n === -direction))
      continue;
    echo += direction;
    const facts = new Set(
      day.hits
        .filter(h => h.area === area && h.sign === direction)
        .map(h => h.text)
    );
    const has = (s: string) => Array.from(facts).some(h => h.includes(s));
    const both = [day.external.stem, day.external.branch].every(c =>
      has("流日" + c)
    );
    if (
      major.every(n => n === direction) ||
      both ||
      (facts.size > 1 && has("重見原局"))
    )
      signals.push(labels[area] + (direction > 0 ? "＋" : "－"));
  }
  const scaled = base * 10 + Math.max(-2, Math.min(2, echo));
  return {
    score:
      Math.min(50, Math.max(10, Math.round(Number(scaled.toFixed(8))))) / 10,
    signals,
  };
}
