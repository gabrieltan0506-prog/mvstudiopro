import { ganzhiFromIndex } from "../../../shared/bazi/constants";
import {
  dayGanzhiIndex,
  monthPillarFromYearStem,
  yearGanzhiIndex,
} from "../../../shared/bazi/pillars";
import { getSolarTermsOfYear } from "../../../shared/bazi/solarTerms";
import { toSimplifiedChinese } from "../simplifiedChinese";

export const MONTH_COUNT = 73;
export const TIME_ZONE = "Asia/Shanghai";
const dayMs = 86_400_000;
const pair = ({ stem, branch }: { stem: string; branch: string }) =>
  stem + branch;
const iso = (value: string) => value.replace(" ", "T") + "+08:00";

// 歸月按交節所在的北京民用日，保留交節時刻供書中對照。日期加減不用主機時區。
export function periodFrom(startMonth: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(startMonth)) throw Error("起始月份無效");
  const first = Number(startMonth.slice(0, 4));
  const terms = Array.from({ length: 8 }, (_, i) =>
    getSolarTermsOfYear(first + i)
  ).flat();
  const offset = terms.findIndex(
    t => t.isJie && t.beijingTime.startsWith(startMonth)
  );
  if (offset < 0) throw Error("缺起始交節");
  return Array.from({ length: MONTH_COUNT }, (_, i) => {
    const [a, b, c] = terms.slice(offset + 2 * i, offset + 2 * i + 3);
    if (!a.monthBranch || b.isJie || !c.isJie) throw Error("交節序列不全");
    const id = a.beijingTime.slice(0, 7);
    const year = Number(id.slice(0, 4)) - Number(id.endsWith("-01"));
    const yp = ganzhiFromIndex(yearGanzhiIndex(year));
    const start = a.beijingTime.slice(0, 10),
      endExclusive = c.beijingTime.slice(0, 10);
    const days = [];
    for (
      let ms = Date.parse(start);
      ms < Date.parse(endExclusive);
      ms += dayMs
    ) {
      const d = new Date(ms);
      const ix = dayGanzhiIndex(
        d.getUTCFullYear(),
        d.getUTCMonth() + 1,
        d.getUTCDate()
      );
      days.push({
        date: d.toISOString().slice(0, 10),
        pillar: pair(ganzhiFromIndex(ix)),
      });
    }
    return {
      id,
      year,
      yearPillar: pair(yp),
      pillar: pair(monthPillarFromYearStem(yp.stem, a.monthBranch)),
      start,
      endExclusive,
      startAt: iso(a.beijingTime),
      endAt: iso(c.beijingTime),
      terms: [a, b].map(t => ({
        name: t.name,
        at: iso(t.beijingTime),
        longitude: t.longitude,
      })),
      days,
    };
  });
}

type Period = ReturnType<typeof periodFrom>[number];
type MonthForCheck = Omit<Period, "year" | "terms" | "days"> & {
  terms: { name: string; at: string }[];
  days: { date: string; pillar: string; score: number | null }[];
  phases: { start: string; endExclusive: string }[];
};

export class MissingScoreError extends Error {}

// 不猜補、截短或用零代替未得分。個別缺項保留在內部審稿，禁止匯出完整本。
export function verifyPeriod(
  startMonth: string,
  months: MonthForCheck[],
  count: 24 | 73 = MONTH_COUNT
) {
  const expected = periodFrom(startMonth).slice(0, count);
  let missing: string | undefined;
  if (months.length !== expected.length) throw Error("流月數目不符");
  for (const [i, m] of Array.from(months.entries())) {
    const p = expected[i];
    for (const key of [
      "id",
      "start",
      "endExclusive",
      "startAt",
      "endAt",
      "pillar",
      "yearPillar",
    ] as const) {
      if (m[key] !== p[key]) throw Error(p.id + " 月界或干支不符 " + key);
    }
    if (
      m.terms.length !== 2 ||
      p.terms.some(
        (t, j) =>
          m.terms[j].at !== t.at ||
          toSimplifiedChinese(m.terms[j].name) !== t.name
      )
    )
      throw Error(p.id + " 節氣不符");
    let at = m.start;
    for (const phase of m.phases) {
      if (
        at !== phase.start ||
        at >= phase.endExclusive ||
        !p.days.some(d => d.date === at)
      )
        throw Error(p.id + " 運段銜接錯誤");
      at = phase.endExclusive;
    }
    if (at !== m.endExclusive) throw Error(p.id + " 運段缺漏");
    if (m.days.length !== p.days.length) throw Error(p.id + " 日數不符");
    p.days.forEach((d, j) => {
      const actual = m.days[j];
      if (d.date !== actual.date || d.pillar !== actual.pillar)
        throw Error(d.date + " 流日錯位");
      if (actual.score === null) {
        missing ??= d.date;
        return;
      }
      if (
        !Number.isInteger(actual.score) ||
        actual.score < 0 ||
        actual.score > 100
      )
        throw Error(d.date + " 缺少可核對的總分");
    });
  }
  // 只有整段日期、干支和其余分数都通过校验，旧单才可转到原件阅读。
  if (missing) throw new MissingScoreError(missing + " 缺少可核對的總分");
  return expected;
}
