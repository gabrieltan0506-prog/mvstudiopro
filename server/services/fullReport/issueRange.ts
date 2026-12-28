import { basisInRange } from "./engine/phaseBasis";
import { relevantAction } from "../../../shared/fullReportView";
import { clipMonthNotes } from "./engine/birthMonth";
import type { Report } from "./report";

export { relevantAction };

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
  const clip = (basis: string[], period: typeof m | typeof year) =>
    basisInRange(
      basis,
      { start, endExclusive: period.endExclusive },
      remaining(period.phases).length === 1
    );
  const current = {
    ...m,
    start,
    phases: remaining(m.phases),
    // 纸本和阅读端共用原始换段日期，裁去旧运段前先核对提示。
    action: relevantAction(m, start),
    basis: clip(clipMonthNotes(m.basis, start), m),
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
      i
        ? y
        : {
            ...y,
            basis: clip(y.basis, year),
            ...(y.birthReading
              ? {
                  birthReading: {
                    ...y.birthReading,
                    rows: remaining(y.birthReading.rows),
                  },
                }
              : {}),
          }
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
  const scoped =
    visible.length === 1 ? basisInRange(basis, visible[0], true) : basis;
  return scoped.filter(line => {
    const label = line.replace(/^提前見/, "提前见").replace(/^當令/, "当令");
    if (
      dropped.some(p => tag(p) === label) &&
      !visible.some(p => tag(p) === label)
    )
      return false;
    return !Array.from(line.matchAll(/(?<!大)[運运](.)/g)).some(([, c]) =>
      removed.has(c)
    );
  });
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
