import { buildBaziChart, type BaziChart, type BaziInput } from "./chart";
import { addMonthsClamped } from "./luck";
import { getSolarTermsOfYear } from "./solarTerms";

// 最后一个流年还要核下一流年是否交运、是否提前进气。不能以最后一步的公历年号代替时刻。
export function coversLuckThrough(chart: BaziChart, through: number) {
  const last = chart.luck.steps.at(-1);
  if (!last || !Number.isInteger(through) || through > 2099) return false;
  if (last.endYear > through + 1) return true;
  if (!last.startLocal || last.endYear < through) return false;
  const local = Date.parse(last.startLocal.replace(" ", "T") + "Z");
  if (!Number.isFinite(local)) return false;
  const end =
    addMonthsClamped(local, 120) -
    chart.timeBasis.timezoneOffsetMinutes * 60_000;
  return end >= getSolarTermsOfYear(through + 2)[2].utcMs;
}

// 只对本次新排的完整出生资料补步。旧表不反推，原有的步数足够时不重排。
export function chartWithLuckReserve(
  input: BaziInput,
  through: number | ((base: BaziChart) => number)
) {
  const base = buildBaziChart(input);
  const year = typeof through === "number" ? through : through(base);
  if (coversLuckThrough(base, year)) return base;
  if (year > 2099 || !Number.isInteger(year)) return null;
  const first = base.luck.steps[0];
  const luckSteps = Math.min(
    20,
    Math.floor((year + 2 - first.startYear) / 10) + 1
  );
  const full = buildBaziChart({ ...input, luckSteps });
  return coversLuckThrough(full, year) ? full : null;
}
