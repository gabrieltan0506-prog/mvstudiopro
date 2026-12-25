import { periodFrom } from "../period";
import {
  ganzhiFromIndex,
  getSolarTermsOfYear,
  yearGanzhiIndex,
  type RawPillar,
} from "../../../../shared/bazi";
import { parseGanzhi } from "../../../../shared/bazi/fromPillars";

export type LuckStep = { start: string; pillar: string };
export type Phase = {
  start: string;
  endExclusive: string;
  luck: string;
  active: string;
  early: boolean;
};
export type CalendarInput = {
  startMonth: string;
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

function phasesFor(steps: readonly LuckStep[], start: string, end: string) {
  const cuts = new Set([start, end]);
  const schedule = steps.map((s, index) => {
    const next = steps[index + 1];
    let onset = s.start;
    if (index > 0) {
      const y = Number(s.start.slice(0, 4));
      const priorYear =
        y -
        Number(s.start < getSolarTermsOfYear(y)[2].beijingTime.slice(0, 10)) -
        1;
      const annual = text(ganzhiFromIndex(yearGanzhiIndex(priorYear)));
      if (s.pillar[0] === annual[0] || s.pillar[1] === annual[1])
        onset = getSolarTermsOfYear(priorYear)[2].beijingTime.slice(0, 10);
    }
    const half = shiftYear(s.start, 5);
    const expires = next?.start ?? shiftYear(s.start, 10);
    for (const cut of [onset, s.start, half, expires])
      if (start < cut && cut < end) cuts.add(cut);
    return { ...s, onset, half, expires };
  });
  const sorted = Array.from(cuts).sort();
  return sorted.slice(0, -1).map((date, i): Phase => {
    const active = schedule
      .filter(s => s.onset <= date && date < s.expires)
      .pop();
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
  { startMonth, luck, locale }: CalendarInput,
  scope: EngineScope = "extended"
) {
  if (scope !== "basic" && scope !== "extended") throw Error("不明命書範圍");
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(startMonth))
    throw new Error("流月格式不正確");
  const firstYear = +startMonth.slice(0, 4);
  if (firstYear < 1901 || firstYear > 2093) throw new Error("超出節氣核算年代");
  if (!Array.isArray(luck) || !luck.length) throw new Error("缺交運日期");
  let direction = 0;
  luck.forEach((s, i) => {
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(s.start) ||
      !Number.isFinite(Date.parse(s.start)) ||
      iso(Date.parse(s.start)) !== s.start
    )
      throw new Error("交運日期無效");
    const current = parseGanzhi(s.pillar);
    if (text(current) !== s.pillar) throw new Error("大運干支無效");
    if (i > 0) {
      const previous = luck[i - 1];
      const move =
        (current.index - parseGanzhi(previous.pillar).index + 60) % 60;
      if (
        s.start !== shiftYear(previous.start, 10) ||
        ![1, 59].includes(move) ||
        (direction && direction !== move)
      )
        throw new Error("交運表不連續");
      direction = move;
    }
  });
  const periods = periodFrom(startMonth);
  const first = periods[0].year;
  // 基础版只校验五年所需的运段。第 25 月起只有年界和运界，不生成月读与日分。
  return periods
    .filter(m => scope === "extended" || m.year < first + 5)
    .map(m => ({
      ...m,
      phases: phasesFor(luck, m.start, m.endExclusive),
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
