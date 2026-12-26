import type { Report } from "./report";

// 先校验完整节月，再按订单的北京出书日裁切。不随重读日期推进。
export function fromIssueDay(d: Report, start: string): Report {
  const m = d.months[0],
    year = d.annualPeriods[0];
  if (!m.days.some(day => day.date === start))
    throw Error("出書日不在首個節月內");
  if (start === m.start) return d;
  const remaining = <T extends { start: string; endExclusive: string }>(
    parts: T[]
  ) =>
    parts
      .filter(p => p.endExclusive > start)
      .map(p => (p.start < start ? { ...p, start } : p));
  const current = {
    ...m,
    start,
    phases: remaining(m.phases),
    days: m.days.filter(t => t.date >= start),
    attention: m.attention
      .filter(a => a.end >= start)
      .map(a => (a.start < start ? { ...a, start } : a)),
    appointments: m.appointments?.filter(a => a.date >= start),
    terms: m.terms.filter(
      (_, i) => !m.terms[i + 1] || m.terms[i + 1].at.slice(0, 10) > start
    ),
  };
  return {
    ...d,
    months: [current, ...d.months.slice(1)],
    years: d.years.map((y, i) =>
      i === 0 && y.birthReading
        ? {
            ...y,
            birthReading: {
              ...y.birthReading,
              rows: remaining(y.birthReading.rows),
            },
          }
        : y
    ),
    annualPeriods: [
      { ...year, start, phases: remaining(year.phases) },
      ...d.annualPeriods.slice(1),
    ],
  };
}
