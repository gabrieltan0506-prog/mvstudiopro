import { toSimplifiedChinese } from "../simplifiedChinese";
import { clipMonthNotes } from "./engine/birthMonth";
import { monthlyHandoff } from "./engine/monthlyGuidance";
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
    // 纸本和阅读端共用原始换段日期，裁去旧运段前先核对提示。
    action: relevantAction(m, start),
    basis: clipMonthNotes(m.basis, start),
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

type Phase = Report["annualPeriods"][number]["phases"][number];
// 只查原始依据里明确标注的运位。同字若是年、月、日、时原局或流年，仍予保留。
export function visibleBasis(
  basis: string[],
  phases: readonly Phase[],
  visible: readonly Phase[]
) {
  if (phases.length === visible.length) return basis;
  const dropped = phases.filter(
    p =>
      !visible.some(v => p.start < v.endExclusive && p.endExclusive > v.start)
  );
  const removed = new Set(
    dropped
      .flatMap(p => Array.from(p.active))
      .filter(c => !visible.some(v => v.active.includes(c)))
  );
  const tag = (p: Phase) => (p.early ? "提前见" : "当令") + p.active;
  return basis.filter(line => {
    const label = line.replace(/^提前見/, "提前见").replace(/^當令/, "当令");
    if (
      dropped.some(p => tag(p) === label) &&
      !visible.some(p => tag(p) === label)
    )
      return false;
    return !Array.from(line.matchAll(/(?<!大)[運运](.)/gu)).some(([, c]) =>
      removed.has(c)
    );
  });
}

export function relevantAction(
  month: Pick<Report["months"][number], "phases" | "action">,
  start: string
) {
  // 恰在换段日开书时，原句中的换段日已成为可见首日。当天保留，次日起不再提示。
  const phrase = (changes: readonly Phase[]) => {
    const original = monthlyHandoff(changes);
    return month.action.includes("换段时")
      ? toSimplifiedChinese(original)
      : original;
  };
  const changes = month.action.includes(phrase(month.phases))
    ? month.phases
    : month.phases.slice(1);
  if (!changes.some(p => p.start < start)) return month.action;
  return month.action.replace(
    phrase(changes),
    phrase(changes.filter(p => p.start >= start))
  );
}

// 会员阅读和问答另需筛去已不在可见运段内的推导依据。
export function readingFromIssueDay(d: Report, start: string) {
  const visible = fromIssueDay(d, start);
  const before = d.months[0],
    month = visible.months[0];
  if (before.phases.length === month.phases.length) return visible;
  const first = visible.years[0];
  return {
    ...visible,
    months: [
      {
        ...month,
        basis: visibleBasis(month.basis, before.phases, month.phases),
      },
      ...visible.months.slice(1),
    ],
    years: [
      {
        ...first,
        basis: visibleBasis(
          first.basis,
          d.annualPeriods[0].phases,
          visible.annualPeriods[0].phases
        ),
      },
      ...visible.years.slice(1),
    ],
  };
}
