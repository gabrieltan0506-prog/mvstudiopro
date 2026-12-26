import type { projectYinPeriod } from "./yinBirth";
import type { YinPan } from "./yinPan";
import { palaceLabels } from "./yinMarks";

type Projection = ReturnType<typeof projectYinPeriod>;

// 以时干宫为岗位。年干或年支单独成向，运字只复核有无反向作用。
export function platformState(pan: YinPan, points: readonly Projection[]) {
  const first = points[0];
  if (!first || pan.method !== "yinpan" || "manual" in pan) return "silent";
  const { self, platform, yearStem, yearBranch } = first;
  if (self === platform) return "shared";
  const annual = [yearStem, yearBranch];
  const all = [...annual, ...points.flatMap(p => (p.luck ? [p.luck] : []))];
  const blocked = (n: number) =>
    palaceLabels(n, pan.cells[n], pan.chief).length > 0;
  const help = (p: Projection["yearStem"]) =>
    p.toPlatform === "生我" && !blocked(p.n);
  const push = (p: Projection["yearStem"]) =>
    p.toPlatform === "克我" || p.n + platform === 10;
  const mixed = all.some(push) && all.some(help);
  if (blocked(platform) && (mixed || annual.some(help))) return "limited";
  if (mixed) return "mixed";
  if (annual.some(push)) return "pressure";
  return annual.some(help) ? "help" : "silent";
}
