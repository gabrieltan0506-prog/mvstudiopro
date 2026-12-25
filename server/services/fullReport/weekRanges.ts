import type { WeeklyWeek } from "../../../shared/fullReportWeekly";

type Limits = { diet: boolean; activity: boolean };

// 週末日包含當天，閱讀區間不含結尾。只切分已確認調整的日期，不回寫原始節氣。
export function applyWeekLimits<
  T extends { start: string; endExclusive: string },
>(
  ranges: T[],
  weeks: WeeklyWeek[],
  limitsFor: (week: WeeklyWeek) => Limits,
  adjust: (part: T, week: WeeklyWeek, limits: Limits) => void
): T[] {
  const changes = weeks.flatMap(week => {
    const limits = limitsFor(week);
    if (!limits.diet && !limits.activity) return [];
    const end = new Date(Date.parse(week.end) + 86400000)
      .toISOString()
      .slice(0, 10);
    return [{ week, limits, end }];
  });
  if (!changes.length) return ranges;
  return ranges.flatMap(range => {
    const parts: T[] = [];
    let cursor = range.start;
    for (const { week, limits, end } of changes) {
      if (end <= cursor) continue;
      if (week.start >= range.endExclusive) break;
      if (week.start > cursor) {
        parts.push({ ...range, start: cursor, endExclusive: week.start });
        cursor = week.start;
      }
      const endExclusive = end < range.endExclusive ? end : range.endExclusive;
      const part = { ...range, start: cursor, endExclusive };
      adjust(part, week, limits);
      parts.push(part);
      cursor = endExclusive;
      if (cursor === range.endExclusive) break;
    }
    if (cursor < range.endExclusive) parts.push({ ...range, start: cursor });
    return parts;
  });
}
