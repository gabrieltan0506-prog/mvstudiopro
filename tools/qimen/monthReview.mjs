import { gainToolsOf } from "../../shared/bazi/gainTools.ts";
import { monthSpanOf } from "../../shared/bazi/timing.ts";
import { formatLocal } from "../../shared/bazi/solarTerms.ts";
import { capitalAndSales, branchMatch } from "../../shared/bazi/yinBusiness.ts";
import { marker } from "../../server/services/fullReport/engine/markers.ts";
import { branchPalace } from "./chart.mjs";
import { cashLayers, supported, canReview } from "./cashReview.mjs";

function workHits(...layers) {
  return [
    ...new Set(
      layers.flatMap(x =>
        x.hits.filter(h => h.area === "work").map(h => h.text)
      )
    ),
  ];
}

// 起点取交节后首个整秒。运段由原引擎按实际区间标出覆盖月份，不能按公历月归组。
const instant = ms => formatLocal(Math.ceil(ms / 1000) * 1000, 480);
export function reviewMonths(b, pan, years, now = Date.now()) {
  if (!canReview(pan, years, b)) return [];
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
      // 年界的运段由 luckSegmentInfos 按最近秒表示。其余交节按毫秒核覆盖，
      // 不能把缺少首尾段的月份自动延长为整月。
      const left =
        no === 1
          ? formatLocal(m.start, 480)
          : formatLocal(Math.floor(m.start / 1000) * 1000, 480);
      const right = no === 12 ? formatLocal(m.end, 480) : end;
      const complete =
        segments[0]?.from <= left &&
        segments.at(-1)?.to >= right &&
        segments.every(
          (s, i) =>
            s.from &&
            s.to &&
            s.from < s.to &&
            (!i || segments[i - 1].to === s.from)
        );
      // 首运跨节月只列交运后的分层依据。童限、估算段、缺失区间均不补算。
      const [child, first] = segments;
      const partial =
        segments.length === 2 &&
        child.monthAsLuck &&
        !child.luck &&
        !child.approximate &&
        child.to === first.from &&
        supported(first) &&
        first.luck.step === 1 &&
        first.half === "stem" &&
        !first.earlyEntry &&
        first.from >= start &&
        first.from < end;
      if (
        m.start < b.timeBasis.utcMs ||
        !complete ||
        (!partial && !segments.every(supported))
      ) {
        rows.push({ ...base, reason: "未覆盖完整运段" });
        continue;
      }
      const active = partial ? [first] : segments;
      const parts = active.map((s, i) => ({
        ...cashLayers(b, s, y.annual, pillar),
        active: s.luck[s.half],
        from: !partial && i === 0 ? start : s.from,
        to: i === active.length - 1 ? end : s.to,
      }));
      // 与 monthReading 共用命书原始色阶。另列月层及运段差异，不把奇门同宫计成第二票。
      const level = marker(
        "money",
        parts.flatMap(p => [p.luck, p.annual]),
        parts[0].monthly
      ).level;
      const phases = parts.map(p => {
        const { layers, trace } = p;
        const signs = new Set(
          p.monthly.hits.filter(h => h.area === "work").map(h => h.sign)
        );
        return {
          from: p.from,
          to: p.to,
          layers,
          trace,
          level: marker("money", [p.luck, p.annual], p.monthly).level,
          active: p.active,
          work: {
            background: marker("work", [p.luck, p.annual]).level,
            month: p.monthly.vector.work,
            monthOpposed: signs.has(-1) && signs.has(1),
            level: marker("work", [p.luck, p.annual], p.monthly).level,
            backgroundHits: workHits(p.luck, p.annual),
            monthHits: workHits(p.monthly),
          },
        };
      });
      const split = phases.some(p => p.level !== level);
      // 交节后不足一秒即换运时，原综合和分段判定保留，明细只列可核的整秒区间。
      // 整月只要含首运前进气试算，就不拿综合方向与实绩比对。按日查租金仍逐段取用。
      const firstTrial = phases.some(p => p.layers[0].firstTrial);
      const short = phases.find(p => p.from === p.to);
      rows.push({
        ...base,
        level,
        ...(firstTrial ? { firstTrial: true } : {}),
        ...(partial ? { partial: true } : {}),
        ...(short
          ? { subsecond: { constraint: short.layers[0].constraint } }
          : {}),
        phases: short ? phases.filter(p => p.from < p.to) : phases,
        split,
        reason: firstTrial
          ? "含首运前进气试算，不计整月实绩" +
            (m.end > now ? "，节月尚未结束" : "")
          : partial
            ? "仅核交运后 " + first.from + " 起，不计整月实绩"
            : m.end > now
              ? "节月尚未结束"
              : "",
      });
    }
  }
  return rows;
}

// 月层与综合分列。财项正负并见时，不能以合计方向代替原始两向。
export function monthComparison(row) {
  if (!row.phases?.length) return null;
  const layers = row.phases.map(({ layers: [, , m] }) =>
    m.opposed
      ? "正负并见"
      : !m.hits.length
        ? "无直接财项"
        : m.level > 0
          ? "偏正"
          : m.level < 0
            ? "偏负"
            : "中性"
  );
  return {
    monthly: new Set(layers).size === 1 ? layers[0] : layers.join(" → "),
    capital: row.capital ?? "非同宫也非对宫",
    sales: row.sales ?? "非同宫也非对宫",
  };
}

export const monthOutcomes = {
  unknown: "未核实",
  gain: "净增",
  loss: "净减",
  even: "持平",
};
// 展示层保留原命书分数，受牵制的正项不作为净增判断。跨运段只记一份实绩。
export function constrainedMonth(row) {
  return (
    row.level > 0 &&
    (!!row.subsecond?.constraint ||
      row.phases?.some(p => p.layers[0].constraint))
  );
}
// 单段只看本段当令，不继承相邻运段或不足一秒的旧段。原色阶保留供复核。
export function cashReading(row, prefix) {
  return constrainedMonth(row)
    ? "财路受牵制，结余未定"
    : prefix + (row.level > 0 ? "偏正" : row.level < 0 ? "偏负" : "中性");
}
export function phaseReading(phase, prefix = "") {
  return cashReading({ level: phase.level, phases: [phase] }, prefix);
}
export function monthResult(row, actual) {
  if (!Object.hasOwn(monthOutcomes, actual)) throw Error("请核对整月实绩");
  if (row.reason || actual === "unknown") return "";
  if (row.split) return "分段不同";
  if (!row.level || constrainedMonth(row)) return "无明确方向";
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

// 总则第20、31、68条。原局做功与岁运财项分开，不把途径强弱折算成到账比例。
export function wealthRoutes(b) {
  return gainToolsOf(b)
    .filter(x => x.target === "wealth")
    .map(x => {
      const way = x.way === "合" && x.noteZh.includes("暗合") ? "暗合" : x.way;
      const path = x.byZh + way + x.toZh;
      const status = !x.holds
        ? "不作本人得财的依据"
        : x.gainZh === "完整得到"
          ? "路径成立"
          : "路径有条件";
      const notes = [status];
      if (x.force !== "不看力量") notes.push(x.force);
      if (x.flags.includes("已生到家再制合主辛苦"))
        notes.push("同一财星另有食伤来生");
      if (x.flags.includes("外面的强取易有纠纷"))
        notes.push("财在年月，日时缺少生财的字");
      return { path, holds: x.holds, note: notes.join("，") };
    })
    .sort((a, b) => Number(b.holds) - Number(a.holds));
}

// 连续节月的同一组运年依据只展示一次。运段有别时不合并，同月实绩仍只记一次。
export function monthBases(rows) {
  const ranges = [];
  for (const row of rows) {
    if (row.reason) continue;
    for (const p of row.phases) {
      const [luck, annual] = p.layers;
      const prev = ranges.at(-1);
      if (
        prev &&
        prev.to === p.from &&
        JSON.stringify([prev.luck, prev.annual]) ===
          JSON.stringify([luck, annual])
      ) {
        prev.to = p.to;
        continue;
      }
      ranges.push({
        from: p.from,
        to: p.to,
        luck,
        annual,
        level: Math.sign(luck.level + annual.level),
      });
    }
  }
  return ranges;
}
