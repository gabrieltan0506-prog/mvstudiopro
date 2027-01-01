import type { Observation } from "./indicators";

type Span = { start: string; endExclusive: string };
const dated = /^(\d{4}-\d\d-\d\d) 至 (\d{4}-\d\d-\d\d) · (.+)$/;
const lastDay = (end: string) =>
  new Date(Date.parse(end) - 86400000).toISOString().slice(0, 10);

// 总则 11、12、156。运字会改变酉戌燥湿，即使原句只写流年与原局。
// 只标出各段实际不同的年、月依据。直接写出运字的条目仍由原有运位筛选。
export function datePhaseHits(
  basis: string[],
  groups: { phase: Span; sources: Observation[] }[]
) {
  if (groups.length < 2) return basis;
  const rows = groups.map(({ phase, sources }) => ({
    phase,
    hits: new Set(sources.flatMap(o => o.hits.map(h => h.text))),
  }));
  return basis.flatMap(line => {
    const seen = rows.filter(r => r.hits.has(line));
    if (!seen.length || seen.length === rows.length) return [line];
    return seen.map(
      ({ phase }) =>
        phase.start + " 至 " + lastDay(phase.endExclusive) + " · " + line
    );
  });
}

// 保留跨段的日期提示。仅核一个运段时只交给原判式该段的原文。
export function basisInRange(
  basis: readonly string[],
  window: Span,
  single: boolean
) {
  return basis.flatMap(line => {
    const match = dated.exec(line);
    if (!match) return [line];
    const [, start, end, text] = match;
    if (start >= window.endExclusive || end < window.start) return [];
    if (single) return [text];
    return [start < window.start ? window.start + line.slice(10) : line];
  });
}
