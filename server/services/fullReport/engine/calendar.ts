import { periodFrom } from "../period";
import {
  ganzhiFromIndex,
  getSolarTermsOfYear,
  yearGanzhiIndex,
  type RawPillar,
} from "../../../../shared/bazi";
import { parseGanzhi } from "../../../../shared/bazi/fromPillars";

export type LuckStep = {
  step?: number;
  start: string;
  pillar: string;
  /** 原盘交运瞬间所属的立春年。旧签发只保存日期。 */
  transitionYear?: number;
};
export type Phase = {
  start: string;
  endExclusive: string;
  luck: string;
  active: string;
  early: boolean;
};
export type CalendarInput = {
  startMonth: string;
  pillars?: readonly string[];
  luck: readonly LuckStep[];
  locale?: "zh-Hant" | "zh-Hans";
};

const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const text = ({ stem, branch }: RawPillar) => stem + branch;
const names: Record<string, string> = {
  惊蛰: "驚蟄",
  谷雨: "穀雨",
  小满: "小滿",
  芒种: "芒種",
  处暑: "處暑",
};
export function shiftYear(date: string, n: number) {
  const y = Number(date.slice(0, 4)) + n;
  const shifted = y + date.slice(4);
  return iso(Date.parse(shifted)) === shifted ? shifted : y + "-02-28";
}

// 原盘以第一步交运日为锚点，每次累加十年。旧表可能从非闰年的 2 月 28 日顺延。
export function luckEnd(steps: readonly LuckStep[], i: number) {
  if (steps[i + 1]) return steps[i + 1].start;
  const anchored =
    steps[0].step === 1 ||
    steps.every((s, j) => s.start === shiftYear(steps[0].start, 10 * j));
  return anchored
    ? shiftYear(steps[0].start, 10 * (i + 1))
    : shiftYear(steps[i].start, 10);
}

function phasesFor(
  steps: readonly LuckStep[],
  start: string,
  end: string,
  month?: string
) {
  const cuts = new Set([start, end]);
  const schedule = steps.map((s, index) => {
    let onset = s.start;
    if (index > 0) {
      const y = Number(s.start.slice(0, 4));
      // 旧单没有交运时刻，不回推。新单即使同日交运也可能分属两个流年。
      const transitionYear =
        s.transitionYear ??
        y -
          Number(s.start < getSolarTermsOfYear(y)[2].beijingTime.slice(0, 10));
      const priorYear = transitionYear - 1;
      const annual = text(ganzhiFromIndex(yearGanzhiIndex(priorYear)));
      if (s.pillar[0] === annual[0] || s.pillar[1] === annual[1])
        onset = getSolarTermsOfYear(priorYear)[2].beijingTime.slice(0, 10);
    }
    const half = shiftYear(s.start, 5);
    const expires = luckEnd(steps, index);
    for (const cut of [onset, s.start, half, expires])
      if (start < cut && cut < end) cuts.add(cut);
    return { ...s, onset, half, expires };
  });
  const sorted = Array.from(cuts).sort();
  return sorted.slice(0, -1).map((date, i): Phase => {
    const active = schedule
      .filter(s => s.onset <= date && date < s.expires)
      .pop();
    // 取法总则第43条。童限干支一起参与一次评分，交运日开始按首运分段。
    if (!active && month && date < steps[0].start)
      return {
        start: date,
        endExclusive: sorted[i + 1],
        luck: month,
        active: month,
        early: false,
      };
    if (!active) throw new Error("大運表未覆蓋全部流月");
    return {
      start: date,
      endExclusive: sorted[i + 1],
      luck: active.pillar,
      active: active.pillar[date < active.half ? 0 : 1],
      early: date < active.start,
    };
  });
}

// 書內按當地曆日日末歸月，另存實際交節時刻以供查詢。避免伺服器時區影響日期。
export type EngineScope = "basic" | "extended";
export function buildCalendar(
  { startMonth, luck, locale, pillars }: CalendarInput,
  scope: EngineScope = "extended"
) {
  if (scope !== "basic" && scope !== "extended") throw Error("不明命書範圍");
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(startMonth))
    throw new Error("流月格式不正確");
  const firstYear = +startMonth.slice(0, 4);
  if (firstYear < 1901 || firstYear > 2093) throw new Error("超出節氣核算年代");
  if (!Array.isArray(luck) || !luck.length) throw new Error("缺交運日期");
  let direction = 0;
  let anchored = true,
    legacy = luck[0].step === undefined;
  const firstStep = luck[0].step ?? 1;
  luck.forEach((s, i) => {
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(s.start) ||
      !Number.isFinite(Date.parse(s.start)) ||
      iso(Date.parse(s.start)) !== s.start
    )
      throw new Error("交運日期無效");
    if (
      s.step !== undefined &&
      (!Number.isSafeInteger(s.step) || s.step < 1 || s.step !== firstStep + i)
    )
      throw Error("交運表不連續");
    if (
      (s.transitionYear === undefined) !==
      (luck[0].transitionYear === undefined)
    )
      throw Error("交運流年記錄不全");
    if (s.transitionYear !== undefined) {
      // 出生时差范围为 UTC−12 到 UTC+14。只校验该公历日可能覆盖的流年，不推测时分。
      const y = Number(s.start.slice(0, 4));
      const term = getSolarTermsOfYear(y)[2].utcMs;
      const day = Date.parse(s.start);
      const earliest = day - 14 * 3600000;
      const end = day + 36 * 3600000;
      if (
        !(
          (s.transitionYear === y - 1 && earliest < term) ||
          (s.transitionYear === y && end > term)
        )
      )
        throw Error("交運流年與日期不符");
    }
    const current = parseGanzhi(s.pillar);
    if (text(current) !== s.pillar) throw new Error("大運干支無效");
    if (i > 0) {
      const previous = luck[i - 1];
      anchored &&= s.start === shiftYear(luck[0].start, i * 10);
      legacy &&= s.start === shiftYear(previous.start, 10);
      const move =
        (current.index - parseGanzhi(previous.pillar).index + 60) % 60;
      if (
        (!anchored && !legacy) ||
        ![1, 59].includes(move) ||
        (direction && direction !== move)
      )
        throw new Error("交運表不連續");
      direction = move;
    }
  });
  const periods = periodFrom(startMonth);
  const first = periods[0].year;
  let month: string | undefined;
  if (
    periods[0].start < luck[0].start &&
    luck[0].step === 1 &&
    pillars?.length === 4
  ) {
    month = pillars[1];
    const origin = parseGanzhi(month);
    const move = (parseGanzhi(luck[0].pillar).index - origin.index + 60) % 60;
    if (
      text(origin) !== month ||
      ![1, 59].includes(move) ||
      (direction && direction !== move) ||
      luck[0].start > shiftYear(periods[0].start, 11)
    )
      throw Error("首運與月柱不符");
  }
  // 基础版只校验五年所需的运段。第 25 月起只有年界和运界，不生成月读与日分。
  return periods
    .filter(m => scope === "extended" || m.year < first + 5)
    .map(m => ({
      ...m,
      phases: phasesFor(luck, m.start, m.endExclusive, month),
      terms: m.terms.map(t => ({
        ...t,
        name: locale === "zh-Hant" ? (names[t.name] ?? t.name) : t.name,
      })),
    }));
}
export type CalendarMonth = ReturnType<typeof buildCalendar>[number];

export function annualPeriodsOf(calendar: CalendarMonth[]) {
  const groups: Array<{
    year: number;
    start: string;
    endExclusive: string;
    phases: Phase[];
  }> = [];
  for (const m of calendar) {
    if (groups.at(-1)?.year !== m.year)
      groups.push({
        year: m.year,
        start: m.start,
        endExclusive: m.endExclusive,
        phases: [],
      });
    const g = groups.at(-1)!;
    g.endExclusive = m.endExclusive;
    for (const p of m.phases) {
      const prior = g.phases.at(-1);
      if (
        prior &&
        prior.endExclusive === p.start &&
        prior.luck === p.luck &&
        prior.active === p.active &&
        prior.early === p.early
      )
        prior.endExclusive = p.endExclusive;
      else g.phases.push({ ...p });
    }
  }
  return groups;
}
