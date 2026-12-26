import { monthSpanOf } from "../../shared/bazi/timing.ts";
import { formatLocal } from "../../shared/bazi/solarTerms.ts";
import { capitalAndSales, branchMatch } from "../../shared/bazi/yinBusiness.ts";
import { marker } from "../../server/services/fullReport/engine/markers.ts";
import { branchPalace } from "./chart.mjs";
import { cashLayers, supported, canReview } from "./cashReview.mjs";

// 起点取交节后首个整秒。运段由原引擎按实际区间标出覆盖月份，不能按公历月归组。
const instant = ms => formatLocal(Math.ceil(ms / 1000) * 1000, 480);
export function reviewMonths(b, pan, years, now = Date.now()) {
  if (!canReview(pan, years)) return [];
  const rows = [];
  const { capital, sales } = capitalAndSales(pan);
  for (const y of years) {
    for (let no = 1; no <= 12; no++) {
      const m = monthSpanOf(y.year, no);
      const start = instant(m.start),
        end = instant(m.end);
      const segments = y.segments.filter(s => s.monthNos.includes(no));
      const id = y.year + "-" + String(no).padStart(2, "0");
      const pillar = m.stem + m.branch;
      const n = branchPalace(m.branch);
      const base = {
        id,
        year: y.year,
        pillar,
        start,
        end,
        startJie: m.startJie,
        endJie: m.endJie,
        n,
        capital: branchMatch(n, capital.n),
        sales: branchMatch(n, sales.n),
      };
      if (
        m.start < b.timeBasis.utcMs ||
        !segments.length ||
        !segments.every(supported)
      ) {
        rows.push({ ...base, reason: "未覆盖完整运段" });
        continue;
      }
      const parts = segments.map((s, i) => ({
        ...cashLayers(b, s, y.annual, pillar),
        from: i === 0 ? start : s.from,
        to: i === segments.length - 1 ? end : s.to,
      }));
      // 与 monthReading 共用命书原始色阶。另列月层及运段差异，不把奇门同宫计成第二票。
      const level = marker(
        "money",
        parts.flatMap(p => [p.luck, p.annual]),
        parts[0].monthly
      ).level;
      const phases = parts.map(p => {
        const { layers, trace } = p;
        return {
          from: p.from,
          to: p.to,
          layers,
          trace,
          level: marker("money", [p.luck, p.annual], p.monthly).level,
        };
      });
      const split = phases.some(p => p.level !== level);
      rows.push({
        ...base,
        level,
        phases,
        split,
        reason: m.end > now ? "节月尚未结束" : "",
      });
    }
  }
  return rows;
}

export const monthOutcomes = {
  unknown: "未核实",
  gain: "净增",
  loss: "净减",
  even: "持平",
};
export function monthResult(row, actual) {
  if (!Object.hasOwn(monthOutcomes, actual)) throw Error("请核对整月实绩");
  if (row.reason || actual === "unknown") return "";
  if (row.split) return "分段不同";
  if (!row.level) return "无明确方向";
  return (row.level === 1 && actual === "gain") ||
    (row.level === -1 && actual === "loss")
    ? "方向相合"
    : "方向不符";
}

// 同一节月只有一个实绩入口。未判方向、分段不同均保留在有实绩的分母中。
export function monthSummary(rows, results) {
  const totals = {
    available: 0,
    known: 0,
    match: 0,
    miss: 0,
    neutral: 0,
    split: 0,
  };
  for (const row of rows) {
    if (row.reason) continue;
    totals.available++;
    const outcome = monthResult(row, results.get(row.id) ?? "unknown");
    if (!outcome) continue;
    totals.known++;
    totals[
      {
        方向相合: "match",
        方向不符: "miss",
        无明确方向: "neutral",
        分段不同: "split",
      }[outcome]
    ]++;
  }
  return totals;
}

// 解释原有色阶的来源，不添加权重。先看月层本身，再与该段当令运及年比较。
export function monthEvidence([luck, annual, month]) {
  const base = Math.sign(luck.level + annual.level);
  const source = base
    ? "综合方向取自" +
      [luck, annual]
        .filter(l => l.level === base)
        .map(l => l.label)
        .join("、")
    : luck.level
      ? "运年方向相反"
      : "运年均无明确方向";
  const state = month.opposed
    ? "月内正负并见"
    : !month.hits.length
      ? "月内无直接财项"
      : !month.level
        ? "月内只有中性关系"
        : !base
          ? "仅月层给出方向"
          : month.level === base
            ? "月层方向一致"
            : "月层方向相反";
  return { source, state };
}
export function monthEvidenceGroups(rows) {
  const groups = new Map();
  for (const row of rows) {
    if (row.reason) continue;
    const types = new Set(row.phases.map(p => monthEvidence(p.layers).state));
    const key = types.size > 1 ? "各段依据不同" : [...types][0];
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row.pillar);
  }
  return groups;
}
